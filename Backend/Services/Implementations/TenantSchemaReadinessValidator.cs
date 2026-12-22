using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using MySqlConnector;
using SMS.Api.Data;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Services.Implementations
{
    public sealed class TenantSchemaReadinessValidator : ITenantSchemaReadinessValidator
    {
        private static readonly Regex DisplayWidthRegex = new(@"\b(tinyint|smallint|mediumint|int|bigint)\(\d+\)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex CharsetCollateRegex = new(@"\s+(character\s+set|charset|collate)\s+\S+", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex CharsetIntroducerRegex = new(@"_utf8mb[34]", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private sealed record ActualColumnInfo(
            string ColumnType,
            bool IsNullable,
            bool HasDefault,
            string Extra,
            string GenerationExpression);

        private sealed class ActualIndexInfo
        {
            public bool IsUnique { get; set; }
            public List<string> Columns { get; } = new();
        }

        private sealed class ActualFkInfo
        {
            public string ReferencedTable { get; set; } = string.Empty;
            public string UpdateRule { get; set; } = string.Empty;
            public string DeleteRule { get; set; } = string.Empty;
            public List<string> Columns { get; } = new();
            public List<string> ReferencedColumns { get; } = new();
        }

        private sealed record ActualCheckInfo(string CheckClause, bool Enforced);

        public Task<TenantSchemaReadinessResult> ValidateAsync(
            AppDbContext tenantDb,
            string databaseName,
            CancellationToken ct = default)
            => ValidateDbContextAsync(tenantDb, databaseName, ct);

        public Task<TenantSchemaReadinessResult> ValidateMasterAsync(
            TenantStoreDbContext masterDb,
            string databaseName,
            CancellationToken ct = default)
            => ValidateDbContextAsync(masterDb, databaseName, ct);

        public async Task<SchemaComparisonReport> CompareDetailedAsync(
            AppDbContext tenantDb,
            string databaseName,
            CancellationToken ct = default)
        {
            var report = new SchemaComparisonReport { DatabaseName = databaseName };
            report.Readiness = await ValidateDbContextAsync(tenantDb, databaseName, ct);

            var relationalModel = tenantDb.GetService<IDesignTimeModel>().Model.GetRelationalModel();
            var sqlGen = tenantDb.GetService<IMigrationsSqlGenerator>();
            var conn = (MySqlConnection)tenantDb.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(ct);

            try
            {
                var actualTables = await LoadTablesAsync(conn, databaseName, ct);
                var actualColumns = await LoadColumnsAsync(conn, databaseName, ct);
                var expectedTables = relationalModel.Tables.ToDictionary(t => t.Name, StringComparer.OrdinalIgnoreCase);

                // Extra tables (never auto-dropped)
                foreach (var actualTable in actualTables.Keys.OrderBy(x => x, StringComparer.OrdinalIgnoreCase))
                {
                    if (string.Equals(actualTable, "__EFMigrationsHistory", StringComparison.OrdinalIgnoreCase))
                        continue;
                    if (!expectedTables.ContainsKey(actualTable))
                    {
                        report.ExtraTablesInDatabase.Add(actualTable);
                        report.PlannedOperations.Add(new PlannedSchemaOperation
                        {
                            TargetDatabase = databaseName,
                            Category = "DestructiveOrManual",
                            ObjectName = actualTable,
                            Description = $"Extra table '{actualTable}' exists in database but not in EF Core model. Dropping requires explicit approval.",
                            IsDestructive = true,
                            RequiresApproval = true
                        });
                    }
                }

                // Extra columns (never auto-dropped)
                foreach (var table in relationalModel.Tables)
                {
                    if (!actualColumns.TryGetValue(table.Name, out var cols)) continue;
                    var expectedCols = table.Columns.Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
                    foreach (var actualCol in cols.Keys.OrderBy(x => x, StringComparer.OrdinalIgnoreCase))
                    {
                        if (!expectedCols.Contains(actualCol))
                        {
                            var fullCol = $"{table.Name}.{actualCol}";
                            report.ExtraColumnsInDatabase.Add(fullCol);
                            report.PlannedOperations.Add(new PlannedSchemaOperation
                            {
                                TargetDatabase = databaseName,
                                Category = "DestructiveOrManual",
                                ObjectName = fullCol,
                                Description = $"Extra column '{fullCol}' exists in database but not in EF Core model. Dropping requires explicit approval.",
                                IsDestructive = true,
                                RequiresApproval = true
                            });
                        }
                    }
                }

                // Migration history inspection
                bool historyExists = actualTables.ContainsKey("__EFMigrationsHistory");
                if (actualTables.Count > 0 && !historyExists)
                {
                    report.HistoryInconsistencies.Add("__EFMigrationsHistory table is missing on a non-empty database.");
                }

                if (historyExists)
                {
                    try
                    {
                        report.AppliedMigrations = (await tenantDb.Database.GetAppliedMigrationsAsync(ct)).ToList();
                        report.PendingMigrations = (await tenantDb.Database.GetPendingMigrationsAsync(ct)).ToList();
                    }
                    catch (Exception ex)
                    {
                        report.HistoryInconsistencies.Add($"Failed to query migration history: {ex.Message}");
                    }
                }
                else
                {
                    report.PendingMigrations = tenantDb.Database.GetMigrations().ToList();
                }

                if (historyExists && report.PendingMigrations.Count == 0 && !report.Readiness.IsReady)
                {
                    report.HistoryInconsistencies.Add(
                        $"__EFMigrationsHistory reports 0 pending migrations, but {report.Readiness.TotalIssuesCount} schema diff(s) remain.");
                }

                // Plan safe additive CreateTable operations
                foreach (var missingTableName in report.Readiness.MissingTables)
                {
                    if (!expectedTables.TryGetValue(missingTableName, out var table)) continue;
                    var createOp = BuildCreateTableOperation(table);
                    var cmds = sqlGen.Generate(new[] { createOp }, tenantDb.Model);
                    var sql = string.Join(";\n", cmds.Select(c => c.CommandText.TrimEnd(';', ' ', '\r', '\n'))) + ";";
                    report.PlannedOperations.Add(new PlannedSchemaOperation
                    {
                        TargetDatabase = databaseName,
                        Category = "CreateTable",
                        ObjectName = missingTableName,
                        Description = $"Create missing table '{missingTableName}'.",
                        Sql = sql
                    });
                }

                // Plan safe additive AddColumn operations
                foreach (var missingCol in report.Readiness.MissingColumns)
                {
                    var parts = missingCol.Split('.', 2);
                    if (parts.Length != 2 || !expectedTables.TryGetValue(parts[0], out var table)) continue;
                    var col = table.Columns.FirstOrDefault(c => string.Equals(c.Name, parts[1], StringComparison.OrdinalIgnoreCase));
                    if (col == null) continue;
                    var addColOp = BuildAddColumnOperation(table, col);
                    var cmds = sqlGen.Generate(new[] { addColOp }, tenantDb.Model);
                    var sql = string.Join(";\n", cmds.Select(c => c.CommandText.TrimEnd(';', ' ', '\r', '\n'))) + ";";
                    report.PlannedOperations.Add(new PlannedSchemaOperation
                    {
                        TargetDatabase = databaseName,
                        Category = "AddColumn",
                        ObjectName = missingCol,
                        Description = $"Add missing column '{missingCol}'.",
                        Sql = sql
                    });
                }

                // Flag incompatible columns as requiring manual review / approval
                foreach (var incompat in report.Readiness.IncompatibleColumns)
                {
                    report.PlannedOperations.Add(new PlannedSchemaOperation
                    {
                        TargetDatabase = databaseName,
                        Category = "DestructiveOrManual",
                        ObjectName = incompat,
                        Description = $"Incompatible column/table definition requires reviewed migration: {incompat}",
                        IsDestructive = true,
                        RequiresApproval = true
                    });
                }

                // Plan missing indexes (with duplicate prerequisite check for unique indexes)
                foreach (var missingIdx in report.Readiness.MissingIndexes)
                {
                    var tableName = missingIdx.Split('.', 2)[0];
                    var idxName = missingIdx.Split('.', 2)[1].Split(' ', 2)[0];
                    if (!expectedTables.TryGetValue(tableName, out var table)) continue;
                    var idx = table.Indexes.FirstOrDefault(i => string.Equals(i.Name, idxName, StringComparison.OrdinalIgnoreCase));
                    if (idx == null) continue;

                    bool prereqOk = true;
                    string? prereqErr = null;
                    if (idx.IsUnique && actualTables.ContainsKey(table.Name))
                    {
                        var dupCount = await CountDuplicateIndexKeysAsync(conn, table.Name, idx.Columns.Select(c => c.Name).ToList(), ct);
                        if (dupCount > 0)
                        {
                            prereqOk = false;
                            prereqErr = $"Found {dupCount} duplicate key group(s) in `{table.Name}` ({string.Join(", ", idx.Columns.Select(c => c.Name))}).";
                            report.DuplicateViolations.Add(prereqErr);
                        }
                    }

                    var createIdxOp = new CreateIndexOperation
                    {
                        Name = idx.Name,
                        Table = table.Name,
                        Schema = table.Schema,
                        Columns = idx.Columns.Select(c => c.Name).ToArray(),
                        IsUnique = idx.IsUnique
                    };
                    var cmds = sqlGen.Generate(new[] { createIdxOp }, tenantDb.Model);
                    var sql = string.Join(";\n", cmds.Select(c => c.CommandText.TrimEnd(';', ' ', '\r', '\n'))) + ";";
                    report.PlannedOperations.Add(new PlannedSchemaOperation
                    {
                        TargetDatabase = databaseName,
                        Category = "AddIndex",
                        ObjectName = $"{table.Name}.{idx.Name}",
                        Description = $"Create missing {(idx.IsUnique ? "UNIQUE " : "")}index '{idx.Name}' on '{table.Name}'.",
                        Sql = sql,
                        PrerequisitePassed = prereqOk,
                        PrerequisiteFailure = prereqErr,
                        RequiresApproval = !prereqOk
                    });
                }

                // Plan missing foreign keys (with orphan prerequisite check)
                foreach (var missingFk in report.Readiness.MissingForeignKeys)
                {
                    var tableName = missingFk.Split('.', 2)[0];
                    var fkName = missingFk.Split('.', 2)[1].Split(' ', 2)[0];
                    if (!expectedTables.TryGetValue(tableName, out var table)) continue;
                    var fk = table.ForeignKeyConstraints.FirstOrDefault(f => string.Equals(f.Name, fkName, StringComparison.OrdinalIgnoreCase));
                    if (fk == null) continue;

                    bool prereqOk = true;
                    string? prereqErr = null;
                    if (actualTables.ContainsKey(table.Name) && actualTables.ContainsKey(fk.PrincipalTable.Name))
                    {
                        var orphanCount = await CountOrphanRowsAsync(
                            conn,
                            table.Name,
                            fk.Columns.Select(c => c.Name).ToList(),
                            fk.PrincipalTable.Name,
                            fk.PrincipalColumns.Select(c => c.Name).ToList(),
                            ct);
                        if (orphanCount > 0)
                        {
                            prereqOk = false;
                            prereqErr = $"Found {orphanCount} orphaned row(s) in `{table.Name}` referencing `{fk.PrincipalTable.Name}` for FK `{fk.Name}`.";
                            report.OrphanViolations.Add(prereqErr);
                        }
                    }

                    var addFkOp = new AddForeignKeyOperation
                    {
                        Name = fk.Name,
                        Table = table.Name,
                        Schema = table.Schema,
                        Columns = fk.Columns.Select(c => c.Name).ToArray(),
                        PrincipalTable = fk.PrincipalTable.Name,
                        PrincipalSchema = fk.PrincipalTable.Schema,
                        PrincipalColumns = fk.PrincipalColumns.Select(c => c.Name).ToArray(),
                        OnDelete = fk.OnDeleteAction
                    };
                    var cmds = sqlGen.Generate(new[] { addFkOp }, tenantDb.Model);
                    var sql = string.Join(";\n", cmds.Select(c => c.CommandText.TrimEnd(';', ' ', '\r', '\n'))) + ";";
                    report.PlannedOperations.Add(new PlannedSchemaOperation
                    {
                        TargetDatabase = databaseName,
                        Category = "AddForeignKey",
                        ObjectName = $"{table.Name}.{fk.Name}",
                        Description = $"Add missing foreign key '{fk.Name}' on '{table.Name}' -> '{fk.PrincipalTable.Name}'.",
                        Sql = sql,
                        PrerequisitePassed = prereqOk,
                        PrerequisiteFailure = prereqErr,
                        RequiresApproval = !prereqOk
                    });
                }

                // Missing constraints (PK / Check)
                foreach (var missingConstraint in report.Readiness.MissingConstraints)
                {
                    report.PlannedOperations.Add(new PlannedSchemaOperation
                    {
                        TargetDatabase = databaseName,
                        Category = "DestructiveOrManual",
                        ObjectName = missingConstraint,
                        Description = $"Missing constraint requires reviewed migration: {missingConstraint}",
                        IsDestructive = true,
                        RequiresApproval = true
                    });
                }
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }

            return report;
        }

        private async Task<TenantSchemaReadinessResult> ValidateDbContextAsync(
            DbContext dbContext,
            string databaseName,
            CancellationToken ct)
        {
            var result = new TenantSchemaReadinessResult();
            var relationalModel = dbContext.GetService<IDesignTimeModel>().Model.GetRelationalModel();

            var conn = (MySqlConnection)dbContext.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose)
            {
                await conn.OpenAsync(ct);
            }

            try
            {
                var actualTables = await LoadTablesAsync(conn, databaseName, ct);
                var actualColumns = await LoadColumnsAsync(conn, databaseName, ct);
                var actualIndexes = await LoadIndexesAsync(conn, databaseName, ct);
                var actualFks = await LoadForeignKeysAsync(conn, databaseName, ct);
                var actualChecks = await LoadCheckConstraintsAsync(conn, databaseName, ct);

                foreach (var table in relationalModel.Tables)
                {
                    if (!actualTables.TryGetValue(table.Name, out var actualEngine))
                    {
                        result.MissingTables.Add(table.Name);
                        continue;
                    }

                    if (!string.Equals(actualEngine, "InnoDB", StringComparison.OrdinalIgnoreCase))
                    {
                        result.IncompatibleColumns.Add(
                            $"{table.Name} (storage engine expected 'InnoDB', actual '{actualEngine}')");
                    }

                    actualColumns.TryGetValue(table.Name, out var tableCols);
                    tableCols ??= new Dictionary<string, ActualColumnInfo>(StringComparer.OrdinalIgnoreCase);

                    foreach (var col in table.Columns)
                    {
                        if (!tableCols.TryGetValue(col.Name, out var actualCol))
                        {
                            result.MissingColumns.Add($"{table.Name}.{col.Name}");
                            continue;
                        }

                        var isGenerated = !string.IsNullOrWhiteSpace(col.ComputedColumnSql);
                        if (!isGenerated && col.IsNullable != actualCol.IsNullable)
                        {
                            result.IncompatibleColumns.Add(
                                $"{table.Name}.{col.Name} (nullability expected {(col.IsNullable ? "NULL" : "NOT NULL")}, actual {(actualCol.IsNullable ? "NULL" : "NOT NULL")})");
                        }

                        var expectedType = NormalizeStoreType(col.StoreType);
                        var actualType = NormalizeStoreType(actualCol.ColumnType);
                        if (!string.Equals(expectedType, actualType, StringComparison.OrdinalIgnoreCase))
                        {
                            result.IncompatibleColumns.Add(
                                $"{table.Name}.{col.Name} (type expected '{expectedType}', actual '{actualType}')");
                        }

                        var requiresDefault = col.DefaultValue != null || !string.IsNullOrWhiteSpace(col.DefaultValueSql);
                        if (requiresDefault && !actualCol.HasDefault)
                        {
                            result.IncompatibleColumns.Add(
                                $"{table.Name}.{col.Name} (missing required DEFAULT value)");
                        }

                        var isSingleIntIdentityPk =
                            table.PrimaryKey?.Columns.Count == 1 &&
                            ReferenceEquals(table.PrimaryKey.Columns[0], col) &&
                            col.PropertyMappings.Any(m => m.Property.ValueGenerated == ValueGenerated.OnAdd) &&
                            (expectedType == "int" || expectedType == "bigint" || expectedType == "smallint");
                        if (isSingleIntIdentityPk &&
                            !actualCol.Extra.Contains("auto_increment", StringComparison.OrdinalIgnoreCase))
                        {
                            result.IncompatibleColumns.Add(
                                $"{table.Name}.{col.Name} (missing required AUTO_INCREMENT)");
                        }

                        if (isGenerated)
                        {
                            if (!actualCol.Extra.Contains("GENERATED", StringComparison.OrdinalIgnoreCase))
                            {
                                result.IncompatibleColumns.Add(
                                    $"{table.Name}.{col.Name} (expected GENERATED column)");
                            }
                            else
                            {
                                var expectedExpr = NormalizeSqlExpression(col.ComputedColumnSql!);
                                var actualExpr = NormalizeSqlExpression(actualCol.GenerationExpression);
                                if (!string.Equals(expectedExpr, actualExpr, StringComparison.Ordinal))
                                {
                                    result.IncompatibleColumns.Add(
                                        $"{table.Name}.{col.Name} (generated expression expected '{col.ComputedColumnSql}', actual '{actualCol.GenerationExpression}')");
                                }
                            }
                        }
                    }

                    actualIndexes.TryGetValue(table.Name, out var tableIdx);
                    tableIdx ??= new Dictionary<string, ActualIndexInfo>(StringComparer.OrdinalIgnoreCase);

                    if (table.PrimaryKey != null)
                    {
                        var expectedPkCols = table.PrimaryKey.Columns.Select(c => c.Name).ToList();
                        if (!tableIdx.TryGetValue("PRIMARY", out var actualPk) ||
                            !actualPk.Columns.SequenceEqual(expectedPkCols, StringComparer.OrdinalIgnoreCase))
                        {
                            result.MissingConstraints.Add($"{table.Name}.{table.PrimaryKey.Name} (PRIMARY KEY)");
                        }
                    }

                    foreach (var uc in table.UniqueConstraints.Where(u => !u.GetIsPrimaryKey()))
                    {
                        var expectedCols = uc.Columns.Select(c => c.Name).ToList();
                        if (!HasMatchingIndex(tableIdx, uc.Name, isUnique: true, expectedCols))
                        {
                            result.MissingIndexes.Add($"{table.Name}.{uc.Name} (UNIQUE)");
                        }
                    }

                    foreach (var idx in table.Indexes)
                    {
                        var expectedCols = idx.Columns.Select(c => c.Name).ToList();
                        if (!HasMatchingIndex(tableIdx, idx.Name, idx.IsUnique, expectedCols))
                        {
                            result.MissingIndexes.Add($"{table.Name}.{idx.Name}");
                        }
                    }

                    actualFks.TryGetValue(table.Name, out var tableFks);
                    tableFks ??= new Dictionary<string, ActualFkInfo>(StringComparer.OrdinalIgnoreCase);

                    foreach (var fk in table.ForeignKeyConstraints)
                    {
                        var expectedCols = fk.Columns.Select(c => c.Name).ToList();
                        var expectedRefCols = fk.PrincipalColumns.Select(c => c.Name).ToList();

                        ActualFkInfo? matchedFk = null;
                        if (tableFks.TryGetValue(fk.Name, out var byName))
                        {
                            matchedFk = byName;
                        }
                        else
                        {
                            matchedFk = tableFks.Values.FirstOrDefault(a =>
                                string.Equals(a.ReferencedTable, fk.PrincipalTable.Name, StringComparison.OrdinalIgnoreCase) &&
                                a.Columns.SequenceEqual(expectedCols, StringComparer.OrdinalIgnoreCase) &&
                                a.ReferencedColumns.SequenceEqual(expectedRefCols, StringComparer.OrdinalIgnoreCase));
                        }

                        if (matchedFk == null)
                        {
                            result.MissingForeignKeys.Add($"{table.Name}.{fk.Name}");
                        }
                        else if (!IsReferentialActionCompatible(fk.OnDeleteAction, matchedFk.DeleteRule))
                        {
                            result.MissingForeignKeys.Add(
                                $"{table.Name}.{fk.Name} (DELETE_RULE expected '{fk.OnDeleteAction}', actual '{matchedFk.DeleteRule}')");
                        }
                    }

                    actualChecks.TryGetValue(table.Name, out var tableChecks);
                    tableChecks ??= new Dictionary<string, ActualCheckInfo>(StringComparer.OrdinalIgnoreCase);

                    foreach (var chk in table.CheckConstraints)
                    {
                        if (string.IsNullOrEmpty(chk.Name) || !tableChecks.TryGetValue(chk.Name, out var actualChk))
                        {
                            result.MissingConstraints.Add($"{table.Name}.{chk.Name} (CHECK)");
                            continue;
                        }

                        if (!actualChk.Enforced)
                        {
                            result.MissingConstraints.Add($"{table.Name}.{chk.Name} (CHECK not ENFORCED)");
                        }

                        var expectedClause = NormalizeCheckExpression(chk.Sql);
                        var actualClause = NormalizeCheckExpression(actualChk.CheckClause);
                        if (!actualClause.Contains(expectedClause, StringComparison.Ordinal))
                        {
                            result.MissingConstraints.Add(
                                $"{table.Name}.{chk.Name} (CHECK expression mismatch: expected '{expectedClause}', actual '{actualClause}')");
                        }
                    }
                }
            }
            finally
            {
                if (shouldClose)
                {
                    await conn.CloseAsync();
                }
            }

            return result;
        }

        private static bool IsReferentialActionCompatible(ReferentialAction expected, string actualRule)
        {
            var actual = actualRule.Trim().ToUpperInvariant();
            return expected switch
            {
                ReferentialAction.Cascade => actual == "CASCADE",
                ReferentialAction.SetNull => actual == "SET NULL",
                ReferentialAction.SetDefault => actual == "SET DEFAULT",
                ReferentialAction.Restrict or ReferentialAction.NoAction => actual is "RESTRICT" or "NO ACTION",
                _ => true
            };
        }

        internal static string NormalizeCheckExpression(string sql) =>
            NormalizeSqlExpression(sql).Replace("(", string.Empty).Replace(")", string.Empty);

        internal static string NormalizeSqlExpression(string sql)
        {
            var s = CharsetIntroducerRegex.Replace(sql, string.Empty);
            s = s.Replace("\\'", "'")
                 .Replace("`", string.Empty)
                 .Replace(" ", string.Empty)
                 .Replace("\r", string.Empty)
                 .Replace("\n", string.Empty)
                 .Replace("\t", string.Empty)
                 .ToLowerInvariant();
            while (s.StartsWith('(') && s.EndsWith(')') && s.Length >= 2)
            {
                s = s[1..^1];
            }
            return s;
        }

        private static bool HasMatchingIndex(
            Dictionary<string, ActualIndexInfo> tableIndexes,
            string expectedName,
            bool isUnique,
            List<string> expectedColumns)
        {
            if (tableIndexes.TryGetValue(expectedName, out var byName) &&
                byName.IsUnique == isUnique &&
                byName.Columns.SequenceEqual(expectedColumns, StringComparer.OrdinalIgnoreCase))
            {
                return true;
            }

            return tableIndexes.Values.Any(idx =>
                idx.IsUnique == isUnique &&
                idx.Columns.SequenceEqual(expectedColumns, StringComparer.OrdinalIgnoreCase));
        }

        internal static string NormalizeStoreType(string storeType)
        {
            var s = storeType.Trim().ToLowerInvariant();
            s = CharsetCollateRegex.Replace(s, string.Empty);
            s = DisplayWidthRegex.Replace(s, m =>
                string.Equals(m.Groups[1].Value, "tinyint", StringComparison.OrdinalIgnoreCase) &&
                m.Value.EndsWith("(1)", StringComparison.Ordinal)
                    ? "tinyint(1)"
                    : m.Groups[1].Value.ToLowerInvariant());
            return Regex.Replace(s, @"\s+", " ").Trim();
        }

        private static async Task<Dictionary<string, string>> LoadTablesAsync(MySqlConnection conn, string dbName, CancellationToken ct)
        {
            var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            await using var cmd = new MySqlCommand(@"
SELECT TABLE_NAME, COALESCE(ENGINE, '')
FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_SCHEMA = @db AND TABLE_TYPE = 'BASE TABLE';", conn);
            cmd.Parameters.AddWithValue("@db", dbName);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                map[r.GetString(0)] = r.GetString(1);
            }
            return map;
        }

        private static async Task<Dictionary<string, Dictionary<string, ActualColumnInfo>>> LoadColumnsAsync(
            MySqlConnection conn, string dbName, CancellationToken ct)
        {
            var map = new Dictionary<string, Dictionary<string, ActualColumnInfo>>(StringComparer.OrdinalIgnoreCase);
            await using var cmd = new MySqlCommand(@"
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA, COALESCE(GENERATION_EXPRESSION, '')
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = @db;", conn);
            cmd.Parameters.AddWithValue("@db", dbName);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                var table = r.GetString(0);
                var col = r.GetString(1);
                var colType = r.GetString(2);
                var isNullable = string.Equals(r.GetString(3), "YES", StringComparison.OrdinalIgnoreCase);
                var hasDefault = !r.IsDBNull(4);
                var extra = r.IsDBNull(5) ? string.Empty : r.GetString(5);
                var genExpr = r.IsDBNull(6) ? string.Empty : r.GetString(6);

                if (!map.TryGetValue(table, out var cols))
                {
                    cols = new Dictionary<string, ActualColumnInfo>(StringComparer.OrdinalIgnoreCase);
                    map[table] = cols;
                }
                cols[col] = new ActualColumnInfo(colType, isNullable, hasDefault, extra, genExpr);
            }
            return map;
        }

        private static async Task<Dictionary<string, Dictionary<string, ActualIndexInfo>>> LoadIndexesAsync(
            MySqlConnection conn, string dbName, CancellationToken ct)
        {
            var map = new Dictionary<string, Dictionary<string, ActualIndexInfo>>(StringComparer.OrdinalIgnoreCase);
            await using var cmd = new MySqlCommand(@"
SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, COLUMN_NAME
FROM INFORMATION_SCHEMA.STATISTICS
WHERE TABLE_SCHEMA = @db
ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;", conn);
            cmd.Parameters.AddWithValue("@db", dbName);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                var table = r.GetString(0);
                var idxName = r.GetString(1);
                var isUnique = r.GetInt64(2) == 0;
                var colName = r.IsDBNull(3) ? string.Empty : r.GetString(3);

                if (!map.TryGetValue(table, out var idxs))
                {
                    idxs = new Dictionary<string, ActualIndexInfo>(StringComparer.OrdinalIgnoreCase);
                    map[table] = idxs;
                }
                if (!idxs.TryGetValue(idxName, out var info))
                {
                    info = new ActualIndexInfo { IsUnique = isUnique };
                    idxs[idxName] = info;
                }
                if (!string.IsNullOrEmpty(colName))
                {
                    info.Columns.Add(colName);
                }
            }
            return map;
        }

        private static async Task<Dictionary<string, Dictionary<string, ActualFkInfo>>> LoadForeignKeysAsync(
            MySqlConnection conn, string dbName, CancellationToken ct)
        {
            var map = new Dictionary<string, Dictionary<string, ActualFkInfo>>(StringComparer.OrdinalIgnoreCase);
            await using var cmd = new MySqlCommand(@"
SELECT rc.TABLE_NAME, rc.CONSTRAINT_NAME, kcu.COLUMN_NAME, rc.REFERENCED_TABLE_NAME, kcu.REFERENCED_COLUMN_NAME, rc.UPDATE_RULE, rc.DELETE_RULE
FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS rc
JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
  ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
 AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
 AND rc.TABLE_NAME = kcu.TABLE_NAME
WHERE rc.CONSTRAINT_SCHEMA = @db
ORDER BY rc.TABLE_NAME, rc.CONSTRAINT_NAME, kcu.ORDINAL_POSITION;", conn);
            cmd.Parameters.AddWithValue("@db", dbName);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                var table = r.GetString(0);
                var fkName = r.GetString(1);
                var colName = r.GetString(2);
                var refTable = r.GetString(3);
                var refCol = r.GetString(4);
                var updateRule = r.GetString(5);
                var deleteRule = r.GetString(6);

                if (!map.TryGetValue(table, out var fks))
                {
                    fks = new Dictionary<string, ActualFkInfo>(StringComparer.OrdinalIgnoreCase);
                    map[table] = fks;
                }
                if (!fks.TryGetValue(fkName, out var info))
                {
                    info = new ActualFkInfo
                    {
                        ReferencedTable = refTable,
                        UpdateRule = updateRule,
                        DeleteRule = deleteRule
                    };
                    fks[fkName] = info;
                }
                info.Columns.Add(colName);
                info.ReferencedColumns.Add(refCol);
            }
            return map;
        }

        private static async Task<Dictionary<string, Dictionary<string, ActualCheckInfo>>> LoadCheckConstraintsAsync(
            MySqlConnection conn, string dbName, CancellationToken ct)
        {
            var map = new Dictionary<string, Dictionary<string, ActualCheckInfo>>(StringComparer.OrdinalIgnoreCase);
            await using var cmd = new MySqlCommand(@"
SELECT tc.TABLE_NAME, cc.CONSTRAINT_NAME, cc.CHECK_CLAUSE, tc.ENFORCED
FROM INFORMATION_SCHEMA.CHECK_CONSTRAINTS cc
JOIN INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
  ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
 AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
WHERE cc.CONSTRAINT_SCHEMA = @db
  AND tc.CONSTRAINT_TYPE = 'CHECK';", conn);
            cmd.Parameters.AddWithValue("@db", dbName);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                var table = r.GetString(0);
                var chkName = r.GetString(1);
                var clause = r.GetString(2);
                var enforced = string.Equals(r.GetString(3), "YES", StringComparison.OrdinalIgnoreCase);

                if (!map.TryGetValue(table, out var checks))
                {
                    checks = new Dictionary<string, ActualCheckInfo>(StringComparer.OrdinalIgnoreCase);
                    map[table] = checks;
                }
                checks[chkName] = new ActualCheckInfo(clause, enforced);
            }
            return map;
        }

        private static CreateTableOperation BuildCreateTableOperation(ITable table)
        {
            var op = new CreateTableOperation
            {
                Name = table.Name,
                Schema = table.Schema
            };

            foreach (var col in table.Columns)
            {
                op.Columns.Add(BuildAddColumnOperation(table, col));
            }

            if (table.PrimaryKey != null)
            {
                op.PrimaryKey = new AddPrimaryKeyOperation
                {
                    Name = table.PrimaryKey.Name,
                    Table = table.Name,
                    Schema = table.Schema,
                    Columns = table.PrimaryKey.Columns.Select(c => c.Name).ToArray()
                };
            }

            foreach (var fk in table.ForeignKeyConstraints)
            {
                op.ForeignKeys.Add(new AddForeignKeyOperation
                {
                    Name = fk.Name,
                    Table = table.Name,
                    Schema = table.Schema,
                    Columns = fk.Columns.Select(c => c.Name).ToArray(),
                    PrincipalTable = fk.PrincipalTable.Name,
                    PrincipalSchema = fk.PrincipalTable.Schema,
                    PrincipalColumns = fk.PrincipalColumns.Select(c => c.Name).ToArray(),
                    OnDelete = fk.OnDeleteAction
                });
            }

            foreach (var chk in table.CheckConstraints)
            {
                op.CheckConstraints.Add(new AddCheckConstraintOperation
                {
                    Name = chk.Name ?? string.Empty,
                    Table = table.Name,
                    Schema = table.Schema,
                    Sql = chk.Sql
                });
            }

            return op;
        }

        private static AddColumnOperation BuildAddColumnOperation(ITable table, IColumn col)
        {
            var firstMapping = col.PropertyMappings.FirstOrDefault();
            var clrType = firstMapping?.Property.ClrType ?? typeof(string);
            var addOp = new AddColumnOperation
            {
                Name = col.Name,
                Table = table.Name,
                Schema = table.Schema,
                ClrType = clrType,
                ColumnType = col.StoreType,
                IsNullable = col.IsNullable,
                DefaultValue = col.DefaultValue,
                DefaultValueSql = col.DefaultValueSql,
                ComputedColumnSql = col.ComputedColumnSql,
                IsStored = col.IsStored
            };
            if (col.PropertyMappings.Any(m => m.Property.ValueGenerated == ValueGenerated.OnAdd) &&
                (clrType == typeof(int) || clrType == typeof(long) || clrType == typeof(short)))
            {
                addOp["MySql:ValueGenerationStrategy"] = col["MySql:ValueGenerationStrategy"]
                    ?? Microsoft.EntityFrameworkCore.Metadata.MySqlValueGenerationStrategy.IdentityColumn;
            }
            return addOp;
        }

        private static async Task<long> CountDuplicateIndexKeysAsync(
            MySqlConnection conn,
            string tableName,
            List<string> columns,
            CancellationToken ct)
        {
            if (columns.Count == 0) return 0;
            var colList = string.Join(", ", columns.Select(c => $"`{c.Replace("`", "")}`"));
            var notNull = string.Join(" AND ", columns.Select(c => $"`{c.Replace("`", "")}` IS NOT NULL"));
            var sql = $"SELECT COUNT(*) FROM (SELECT 1 FROM `{tableName.Replace("`", "")}` WHERE {notNull} GROUP BY {colList} HAVING COUNT(*) > 1) AS dups;";
            await using var cmd = new MySqlCommand(sql, conn);
            return Convert.ToInt64(await cmd.ExecuteScalarAsync(ct));
        }

        private static async Task<long> CountOrphanRowsAsync(
            MySqlConnection conn,
            string childTable,
            List<string> childCols,
            string parentTable,
            List<string> parentCols,
            CancellationToken ct)
        {
            if (childCols.Count == 0 || childCols.Count != parentCols.Count) return 0;
            var joinCond = string.Join(" AND ", childCols.Zip(parentCols, (c, p) => $"c.`{c.Replace("`", "")}` = p.`{p.Replace("`", "")}`"));
            var childNotNull = string.Join(" AND ", childCols.Select(c => $"c.`{c.Replace("`", "")}` IS NOT NULL"));
            var parentIsNull = $"p.`{parentCols[0].Replace("`", "")}` IS NULL";
            var sql = $"SELECT COUNT(*) FROM `{childTable.Replace("`", "")}` c LEFT JOIN `{parentTable.Replace("`", "")}` p ON {joinCond} WHERE {childNotNull} AND {parentIsNull};";
            await using var cmd = new MySqlCommand(sql, conn);
            return Convert.ToInt64(await cmd.ExecuteScalarAsync(ct));
        }
    }
}

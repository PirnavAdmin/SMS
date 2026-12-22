using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using MySqlConnector;
using SMS.Api.Data;
using SMS.Api.Models;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Rbac;

namespace SMS.Api.Services.Implementations
{
    public sealed class ProductionMigrationService : IProductionMigrationService
    {
        private const string PreRbacBaselineMigrationId = "20260814053948_AddRemainingModules";
        private const string LegacyBrokenMigrationId = "20260804061018_AddTeacherUpdates";

        private readonly TenantStoreDbContext _tenantStore;
        private readonly ITenantConnectionResolver _connectionResolver;
        private readonly ITenantSchemaReadinessValidator _validator;
        private readonly IRbacTenantBackfillService _rbacBackfill;
        private readonly IConfiguration _configuration;
        private readonly ILogger<ProductionMigrationService> _logger;

        public ProductionMigrationService(
            TenantStoreDbContext tenantStore,
            ITenantConnectionResolver connectionResolver,
            ITenantSchemaReadinessValidator validator,
            IRbacTenantBackfillService rbacBackfill,
            IConfiguration configuration,
            ILogger<ProductionMigrationService> logger)
        {
            _tenantStore = tenantStore;
            _connectionResolver = connectionResolver;
            _validator = validator;
            _rbacBackfill = rbacBackfill;
            _configuration = configuration;
            _logger = logger;
        }

        public async Task<ProductionMigrationRunResult> ExecuteAsync(
            MigrationExecutionMode mode,
            string? targetDatabaseFilter = null,
            CancellationToken ct = default)
        {
            var runResult = new ProductionMigrationRunResult { Mode = mode };

            // 1. Validate / Migrate Master Database
            runResult.MasterResult = await ProcessMasterAsync(mode, ct);
            if (!runResult.MasterResult.Succeeded && mode == MigrationExecutionMode.Apply)
            {
                runResult.OverallSuccess = false;
                runResult.Summary = $"Master database migration failed: {runResult.MasterResult.ErrorMessage}";
                return runResult;
            }

            // 2. Discover all active / registered tenants dynamically
            var tenants = await _tenantStore.AppTenants
                .AsNoTracking()
                .OrderBy(t => t.Id)
                .ToListAsync(ct);

            if (tenants.Count == 0)
            {
                tenants.Add(new AppTenantInfo
                {
                    Id = "tenant-default",
                    Identifier = "default",
                    CompanyName = "Default Institution",
                    IsActive = true,
                    ProvisioningStatus = "Completed"
                });
            }

            // Group tenants by actual physical target database
            var groupedByDb = new Dictionary<string, (string ConnStr, List<AppTenantInfo> Tenants)>(StringComparer.OrdinalIgnoreCase);
            foreach (var tenant in tenants)
            {
                var connStr = ResolveMigrationConnectionString(tenant);
                var dbName = new MySqlConnectionStringBuilder(connStr).Database;
                if (string.IsNullOrWhiteSpace(dbName)) continue;

                if (!string.IsNullOrWhiteSpace(targetDatabaseFilter) &&
                    !string.Equals(dbName, targetDatabaseFilter.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                if (!groupedByDb.TryGetValue(dbName, out var entry))
                {
                    entry = (connStr, new List<AppTenantInfo>());
                    groupedByDb[dbName] = entry;
                }
                entry.Tenants.Add(tenant);
            }

            foreach (var kv in groupedByDb.OrderBy(k => k.Key, StringComparer.OrdinalIgnoreCase))
            {
                var dbName = kv.Key;
                var (connStr, dbTenants) = kv.Value;
                var tenantResult = await ProcessTenantDatabaseAsync(mode, dbName, connStr, dbTenants, ct);
                runResult.TenantResults.Add(tenantResult);
            }

            var allSucceeded = runResult.MasterResult.Succeeded && runResult.TenantResults.All(t => t.Succeeded);
            var allReady = runResult.MasterResult.IsSchemaReady && runResult.TenantResults.All(t => t.IsSchemaReady);

            runResult.OverallSuccess = mode == MigrationExecutionMode.Validate || mode == MigrationExecutionMode.Plan
                ? runResult.MasterResult.Reachable && runResult.TenantResults.All(t => t.Reachable)
                : allSucceeded && allReady;

            var readyCount = runResult.TenantResults.Count(t => t.IsSchemaReady);
            runResult.Summary =
                $"Mode={mode} | MasterReady={runResult.MasterResult.IsSchemaReady} | TenantsReady={readyCount}/{runResult.TenantResults.Count}";

            return runResult;
        }

        private async Task<DatabaseMigrationTargetResult> ProcessMasterAsync(
            MigrationExecutionMode mode,
            CancellationToken ct)
        {
            var masterConnStr = GetMigrationMasterConnectionString();
            var dbName = new MySqlConnectionStringBuilder(masterConnStr).Database ?? string.Empty;
            var result = new DatabaseMigrationTargetResult
            {
                TargetType = "Master",
                DatabaseName = dbName
            };

            try
            {
                await using var conn = new MySqlConnection(masterConnStr);
                await conn.OpenAsync(ct);

                await using (var verifyCmd = new MySqlCommand("SELECT DATABASE();", conn))
                {
                    var actualDb = Convert.ToString(await verifyCmd.ExecuteScalarAsync(ct));
                    if (!string.Equals(actualDb, dbName, StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidOperationException($"Connected database '{actualDb}' does not match expected '{dbName}'.");
                    }
                }

                result.Reachable = true;

                if (mode == MigrationExecutionMode.Apply)
                {
                    var lockName = MySqlTenantDatabaseProvisioner.BuildAdvisoryLockName($"master_{dbName}");
                    await AcquireLockAsync(conn, lockName, dbName, ct);
                    try
                    {
                        await EnsureMasterTablesAsync(conn, ct);
                    }
                    finally
                    {
                        await ReleaseLockAsync(conn, lockName);
                    }
                }

                var optionsBuilder = new DbContextOptionsBuilder<TenantStoreDbContext>();
                optionsBuilder.UseMySql(masterConnStr, new MySqlServerVersion(new Version(8, 0, 30)));
                await using var masterDb = new TenantStoreDbContext(optionsBuilder.Options);

                var readiness = await _validator.ValidateMasterAsync(masterDb, dbName, ct);
                result.IsSchemaReady = readiness.IsReady;
                result.Succeeded = mode == MigrationExecutionMode.Apply ? readiness.IsReady : true;
                if (!readiness.IsReady)
                {
                    result.ErrorMessage = readiness.BuildDiagnosticSummary();
                }
            }
            catch (Exception ex)
            {
                result.Reachable = false;
                result.Succeeded = false;
                result.ErrorMessage = SanitizeError(ex.Message);
                _logger.LogError(ex, "[ProductionMigration] Master database check failed for {Database}.", dbName);
            }

            return result;
        }

        private async Task<DatabaseMigrationTargetResult> ProcessTenantDatabaseAsync(
            MigrationExecutionMode mode,
            string dbName,
            string connStr,
            List<AppTenantInfo> tenants,
            CancellationToken ct)
        {
            var result = new DatabaseMigrationTargetResult
            {
                TargetType = "Tenant",
                DatabaseName = dbName,
                TenantIds = tenants.Where(t => !string.IsNullOrWhiteSpace(t.Id)).Select(t => t.Id!).ToList()
            };

            var primaryTenant = tenants.First();
            var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
            optionsBuilder.UseMySql(
                connStr,
                new MySqlServerVersion(new Version(8, 0, 30)),
                mysql => mysql.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)
                    .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery));

            try
            {
                await using var verifyConn = new MySqlConnection(connStr);
                await verifyConn.OpenAsync(ct);
                await using (var verifyCmd = new MySqlCommand("SELECT DATABASE();", verifyConn))
                {
                    var actualDb = Convert.ToString(await verifyCmd.ExecuteScalarAsync(ct));
                    if (!string.Equals(actualDb, dbName, StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidOperationException($"Connected database '{actualDb}' does not match expected '{dbName}'.");
                    }
                }
                result.Reachable = true;

                await using var tenantDb = new AppDbContext(new StaticMultiTenantAccessor(primaryTenant), optionsBuilder.Options);

                if (mode != MigrationExecutionMode.Apply)
                {
                    var comparison = await _validator.CompareDetailedAsync(tenantDb, dbName, ct);
                    result.Comparison = comparison;
                    result.IsSchemaReady = comparison.Readiness.IsReady;
                    result.SkippedApprovalRequiredCount = comparison.PlannedOperations.Count(o => o.RequiresApproval || o.IsDestructive);
                    result.Succeeded = true;
                    return result;
                }

                // Apply mode with MySQL advisory lock
                var lockName = MySqlTenantDatabaseProvisioner.BuildAdvisoryLockName(dbName);
                await AcquireLockAsync(verifyConn, lockName, dbName, ct);
                try
                {
                    var (tableCount, historyExists) = await InspectDatabaseAsync(verifyConn, dbName, ct);

                    if (tableCount == 0 && !historyExists)
                    {
                        // Fresh empty database: use PreRbacBaselineDbContext + MigrateAsync for RBAC and newer migrations
                        var baselineCmds = PreRbacBaselineDbContext.GenerateBaselineCommands(primaryTenant, connStr);
                        foreach (var sql in baselineCmds)
                        {
                            await using var ddl = new MySqlCommand(sql, verifyConn);
                            await ddl.ExecuteNonQueryAsync(ct);
                            result.AppliedOperationsCount++;
                        }

                        var allMigrations = tenantDb.Database.GetMigrations().ToList();
                        var cutoffIdx = allMigrations.FindIndex(m => string.Equals(m, PreRbacBaselineMigrationId, StringComparison.Ordinal));
                        if (cutoffIdx >= 0)
                        {
                            await EnsureHistoryTableAsync(verifyConn, ct);
                            var productVersion = typeof(DbContext).Assembly.GetName().Version?.ToString(3) ?? "8.0.18";
                            foreach (var mid in allMigrations.Take(cutoffIdx + 1))
                            {
                                await using var ins = new MySqlCommand(
                                    "INSERT IGNORE INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`) VALUES (@id, @ver);",
                                    verifyConn);
                                ins.Parameters.AddWithValue("@id", mid);
                                ins.Parameters.AddWithValue("@ver", productVersion);
                                await ins.ExecuteNonQueryAsync(ct);
                            }
                        }

                        await tenantDb.Database.MigrateAsync(ct);
                        result.AppliedOperationsCount++;
                    }
                    else
                    {
                        // Existing database: check pending migrations safely
                        var pending = historyExists
                            ? (await tenantDb.Database.GetPendingMigrationsAsync(ct)).ToList()
                            : new List<string>();

                        if (pending.Count > 0 && !pending.Contains(LegacyBrokenMigrationId, StringComparer.OrdinalIgnoreCase))
                        {
                            await tenantDb.Database.MigrateAsync(ct);
                            result.AppliedOperationsCount += pending.Count;
                        }
                    }

                    // Compare and apply ONLY safe additive operations whose prerequisites passed
                    var comparison = await _validator.CompareDetailedAsync(tenantDb, dbName, ct);
                    foreach (var op in comparison.PlannedOperations)
                    {
                        if (op.IsDestructive || op.RequiresApproval || !op.PrerequisitePassed || string.IsNullOrWhiteSpace(op.Sql))
                        {
                            if (op.IsDestructive || op.RequiresApproval || !op.PrerequisitePassed)
                            {
                                result.SkippedApprovalRequiredCount++;
                            }
                            continue;
                        }

                        await using var cmd = new MySqlCommand(op.Sql, verifyConn);
                        await cmd.ExecuteNonQueryAsync(ct);
                        result.AppliedOperationsCount++;
                    }

                    // Synchronize RBAC catalog and backfill for each tenant sharing this DB (preserves existing users/roles/overrides/scopes)
                    foreach (var tenant in tenants)
                    {
                        if (string.IsNullOrWhiteSpace(tenant.Id)) continue;
                        await using var scopedTenantDb = new AppDbContext(new StaticMultiTenantAccessor(tenant), optionsBuilder.Options);
                        await _rbacBackfill.BackfillTenantAsync(scopedTenantDb, tenant.Id, ct);
                    }

                    // Final post-apply readiness verification
                    var finalComparison = await _validator.CompareDetailedAsync(tenantDb, dbName, ct);
                    result.Comparison = finalComparison;
                    result.IsSchemaReady = finalComparison.Readiness.IsReady;
                    result.Succeeded = finalComparison.Readiness.IsReady;
                    if (!finalComparison.Readiness.IsReady)
                    {
                        result.ErrorMessage = finalComparison.Readiness.BuildDiagnosticSummary();
                    }

                    await LogTenantMigrationOutcomeAsync(tenants, result.Succeeded, result.ErrorMessage, ct);
                }
                finally
                {
                    await ReleaseLockAsync(verifyConn, lockName);
                }
            }
            catch (Exception ex)
            {
                result.Succeeded = false;
                result.IsSchemaReady = false;
                result.ErrorMessage = SanitizeError(ex.Message);
                _logger.LogError(ex, "[ProductionMigration] Migration failed for database {Database}.", dbName);
                await LogTenantMigrationOutcomeAsync(tenants, false, result.ErrorMessage, CancellationToken.None);
            }

            return result;
        }

        private string GetMigrationMasterConnectionString()
        {
            var envMigration = Environment.GetEnvironmentVariable("MYSQL_MIGRATION_CONN");
            if (!string.IsNullOrWhiteSpace(envMigration))
                return envMigration;

            return _configuration.GetConnectionString("DefaultConnection")
                ?? throw new InvalidOperationException("Connection string 'DefaultConnection' not found.");
        }

        private string ResolveMigrationConnectionString(AppTenantInfo tenant)
        {
            if (string.IsNullOrWhiteSpace(tenant.DatabaseName))
            {
                return GetMigrationMasterConnectionString();
            }

            var envMigration = Environment.GetEnvironmentVariable("MYSQL_MIGRATION_CONN");
            if (!string.IsNullOrWhiteSpace(envMigration))
            {
                var builder = new MySqlConnectionStringBuilder(envMigration) { Database = tenant.DatabaseName };
                return builder.ConnectionString;
            }

            return _connectionResolver.BuildTenantDatabaseConnectionString(tenant.DatabaseName, tenant.ConnectionConfigRef);
        }

        private static async Task EnsureMasterTablesAsync(MySqlConnection conn, CancellationToken ct)
        {
            await using var cmd = new MySqlCommand(@"
CREATE TABLE IF NOT EXISTS `app_tenants` (
    `Id` varchar(64) NOT NULL,
    `Identifier` varchar(64) NOT NULL,
    `Name` varchar(200) NULL,
    `ConnectionString` longtext NULL,
    `CompanyName` varchar(200) NOT NULL,
    `PrimaryColor` varchar(30) NULL DEFAULT '#0284c7',
    `LogoUrl` varchar(500) NULL DEFAULT '',
    `IsActive` tinyint(1) NOT NULL DEFAULT 1,
    `ApplicationType` varchar(30) NOT NULL DEFAULT 'SMS',
    `DatabaseName` varchar(64) NULL,
    `ConnectionConfigRef` varchar(64) NOT NULL DEFAULT 'DefaultTenantServer',
    `ProvisioningStatus` varchar(30) NOT NULL DEFAULT 'Completed',
    `SchemaVersion` varchar(120) NULL,
    `FailureStage` varchar(64) NULL,
    `FailureMessage` varchar(500) NULL,
    `RetryCount` int NOT NULL DEFAULT 0,
    `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `UpdatedAt` datetime(6) NULL,
    PRIMARY KEY (`Id`),
    UNIQUE KEY `IX_app_tenants_Identifier` (`Identifier`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `tenant_provisioning_logs` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `TenantId` varchar(64) NOT NULL,
    `SchoolId` int NULL,
    `Stage` varchar(64) NOT NULL,
    `Status` varchar(30) NOT NULL,
    `Message` varchar(1000) NOT NULL,
    `TriggeredByUserId` int NULL,
    `TriggeredByName` varchar(150) NULL,
    `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`Id`),
    KEY `IX_tenant_provisioning_logs_TenantId_CreatedAt` (`TenantId`, `CreatedAt`),
    KEY `IX_tenant_provisioning_logs_SchoolId_CreatedAt` (`SchoolId`, `CreatedAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;", conn);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        private static async Task EnsureHistoryTableAsync(MySqlConnection conn, CancellationToken ct)
        {
            await using var cmd = new MySqlCommand(@"
CREATE TABLE IF NOT EXISTS `__EFMigrationsHistory` (
    `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
    `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK___EFMigrationsHistory` PRIMARY KEY (`MigrationId`)
) CHARACTER SET=utf8mb4;", conn);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        private static async Task<(int TableCount, bool HistoryExists)> InspectDatabaseAsync(
            MySqlConnection conn,
            string dbName,
            CancellationToken ct)
        {
            await using var cmd = new MySqlCommand(@"
SELECT
  COUNT(*) AS TotalTables,
  COALESCE(SUM(CASE WHEN LOWER(TABLE_NAME) = '__efmigrationshistory' THEN 1 ELSE 0 END), 0) AS HistoryCount
FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_SCHEMA = @dbName AND TABLE_TYPE = 'BASE TABLE';", conn);
            cmd.Parameters.AddWithValue("@dbName", dbName);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                return (Convert.ToInt32(r["TotalTables"]), Convert.ToInt32(r["HistoryCount"]) > 0);
            }
            return (0, false);
        }

        private static async Task AcquireLockAsync(MySqlConnection conn, string lockName, string dbName, CancellationToken ct)
        {
            await using var cmd = new MySqlCommand("SELECT GET_LOCK(@lockName, 60);", conn)
            {
                CommandTimeout = 90
            };
            cmd.Parameters.AddWithValue("@lockName", lockName);
            var acquired = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
            if (acquired != 1)
            {
                throw new TimeoutException($"Timed out waiting for migration lock on '{dbName}'.");
            }
        }

        private static async Task ReleaseLockAsync(MySqlConnection conn, string lockName)
        {
            try
            {
                await using var cmd = new MySqlCommand("SELECT RELEASE_LOCK(@lockName);", conn);
                cmd.Parameters.AddWithValue("@lockName", lockName);
                await cmd.ExecuteScalarAsync(CancellationToken.None);
            }
            catch { }
        }

        private async Task LogTenantMigrationOutcomeAsync(
            List<AppTenantInfo> tenants,
            bool succeeded,
            string? message,
            CancellationToken ct)
        {
            try
            {
                foreach (var t in tenants)
                {
                    if (string.IsNullOrWhiteSpace(t.Id)) continue;
                    _tenantStore.TenantProvisioningLogs.Add(new TenantProvisioningLog
                    {
                        TenantId = t.Id,
                        Stage = "ProductionMigration",
                        Status = succeeded ? "Succeeded" : "Failed",
                        Message = (succeeded ? "Migration and schema readiness verified." : (message ?? "Migration failed.")),
                        TriggeredByName = "ProductionMigrationService",
                        CreatedAt = DateTime.UtcNow
                    });
                }
                await _tenantStore.SaveChangesAsync(ct);
            }
            catch { }
        }

        private static string SanitizeError(string message)
        {
            if (string.IsNullOrWhiteSpace(message)) return "Unknown database error.";
            return message.Length > 480 ? message.Substring(0, 480) : message;
        }

        private sealed class StaticMultiTenantAccessor : IMultiTenantContextAccessor<AppTenantInfo>, IMultiTenantContextAccessor
        {
            private readonly IMultiTenantContext<AppTenantInfo> _context;
            public StaticMultiTenantAccessor(AppTenantInfo tenant)
            {
                _context = new MultiTenantContext<AppTenantInfo> { TenantInfo = tenant };
            }
            public IMultiTenantContext<AppTenantInfo> MultiTenantContext => _context;
            IMultiTenantContext IMultiTenantContextAccessor.MultiTenantContext => _context;
        }
    }
}

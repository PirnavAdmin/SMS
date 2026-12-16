using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using MySqlConnector;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Rbac;

namespace SMS.Api.Services.Implementations
{
    public class MySqlTenantDatabaseProvisioner : ITenantDatabaseProvisioner
    {
        private static readonly Regex SafeDbRegex = new(@"^[a-z][a-z0-9_]{2,63}$", RegexOptions.Compiled);
        private static readonly string[] CoreRoles =
        {
            "SuperAdmin", "CompanyAdmin", "Admin", "Principal", "Teacher",
            "Hostel Warden", "Transport Manager", "Driver", "Librarian",
            "Accountant", "HR", "Receptionist", "Sports HOD", "Sports Coach",
            "Canteen Staff", "Doctor", "Nurse", "Medical Staff",
            "Staff", "Student", "Parent"
        };

        private readonly TenantStoreDbContext _tenantStore;
        private readonly AppDbContext _masterDb;
        private readonly ITenantConnectionResolver _connectionResolver;
        private readonly IRbacTenantBackfillService _rbacBackfill;
        private readonly ITenantSchemaReadinessValidator _readinessValidator;
        private readonly ILogger<MySqlTenantDatabaseProvisioner> _logger;

        public MySqlTenantDatabaseProvisioner(
            TenantStoreDbContext tenantStore,
            AppDbContext masterDb,
            ITenantConnectionResolver connectionResolver,
            IRbacTenantBackfillService rbacBackfill,
            ILogger<MySqlTenantDatabaseProvisioner> logger,
            ITenantSchemaReadinessValidator? readinessValidator = null)
        {
            _tenantStore = tenantStore;
            _masterDb = masterDb;
            _connectionResolver = connectionResolver;
            _rbacBackfill = rbacBackfill;
            _logger = logger;
            _readinessValidator = readinessValidator ?? new TenantSchemaReadinessValidator();
        }

        public async Task ProvisionTenantAsync(
            string tenantId,
            int? triggeredByUserId = null,
            string? triggeredByName = null,
            CancellationToken ct = default)
        {
            var tenant = await _tenantStore.AppTenants.FirstOrDefaultAsync(t => t.Id == tenantId, ct);
            if (tenant == null)
            {
                _logger.LogWarning("[TenantProvisioner] Tenant {TenantId} not found in app_tenants.", tenantId);
                return;
            }

            if (string.Equals(tenant.ProvisioningStatus, "Completed", StringComparison.OrdinalIgnoreCase) && tenant.IsActive)
            {
                _logger.LogInformation("[TenantProvisioner] Tenant {Identifier} ({TenantId}) is already provisioned.", tenant.Identifier, tenantId);
                return;
            }

            var school = await _masterDb.Schools
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(s => s.SchoolCode.ToLower() == (tenant.Identifier ?? "").ToLower(), ct);

            string currentStage = "Validation";

            try
            {
                // Stage 1: Validate & ensure safe unique database name
                tenant.ProvisioningStatus = "Provisioning";
                tenant.FailureStage = null;
                tenant.FailureMessage = null;
                tenant.UpdatedAt = DateTime.UtcNow;
                await _tenantStore.SaveChangesAsync(ct);

                if (string.IsNullOrWhiteSpace(tenant.DatabaseName))
                {
                    var baseDbName = _connectionResolver.BuildSafeDatabaseName(
                        tenant.ApplicationType,
                        tenant.Identifier ?? "tenant",
                        tenant.CompanyName);
                    tenant.DatabaseName = await EnsureUniqueDatabaseNameAsync(baseDbName, tenant.Id!, ct);
                    await _tenantStore.SaveChangesAsync(ct);
                }

                if (!SafeDbRegex.IsMatch(tenant.DatabaseName))
                {
                    throw new InvalidOperationException("Generated database name failed safety validation.");
                }

                await AddLogAsync(tenant.Id!, school?.SchoolId, "Provisioning", "InProgress",
                    $"Starting database provisioning for '{tenant.CompanyName}' ({tenant.ApplicationType}) -> `{tenant.DatabaseName}`.",
                    triggeredByUserId, triggeredByName, ct);

                // Stage 2: Create MySQL Database idempotently
                currentStage = "DatabaseCreation";
                await CreateDatabaseIfNotExistsAsync(tenant.DatabaseName, ct);

                tenant.ProvisioningStatus = "DatabaseCreated";
                tenant.UpdatedAt = DateTime.UtcNow;
                await _tenantStore.SaveChangesAsync(ct);

                await AddLogAsync(tenant.Id!, school?.SchoolId, "DatabaseCreation", "Succeeded",
                    $"MySQL database `{tenant.DatabaseName}` verified/created.",
                    triggeredByUserId, triggeredByName, ct);

                // Stage 3: Apply EF Core Migrations for the tenant's ApplicationType
                currentStage = "Migrations";
                tenant.ProvisioningStatus = "Migrating";
                tenant.UpdatedAt = DateTime.UtcNow;
                await _tenantStore.SaveChangesAsync(ct);

                var tenantConnStr = _connectionResolver.BuildTenantDatabaseConnectionString(
                    tenant.DatabaseName,
                    tenant.ConnectionConfigRef);

                var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
                optionsBuilder.UseMySql(
                    tenantConnStr,
                    new MySqlServerVersion(new Version(8, 0, 30)),
                    mysqlOptions => mysqlOptions
                        .EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)
                        .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery));

                await using var tenantDb = new AppDbContext(tenant, optionsBuilder.Options);

                // Apply verified pre-RBAC baseline on brand-new empty databases, then run real EF Core MigrateAsync()
                // for 20261210034521_AddDynamicRbacSchema and all subsequent migrations.
                await ApplyMigrationsWithLockAsync(tenantDb, tenant, tenantConnStr, ct);

                var appliedMigrations = (await tenantDb.Database.GetAppliedMigrationsAsync(ct)).ToList();
                var latestSchema = appliedMigrations.LastOrDefault() ?? "Initial";

                await AddLogAsync(tenant.Id!, school?.SchoolId, "Migrations", "Succeeded",
                    $"Applied {appliedMigrations.Count} EF Core migration(s) for {tenant.ApplicationType}. Schema: {latestSchema}.",
                    triggeredByUserId, triggeredByName, ct);

                // Stage 3b: Validate physical database schema readiness (do not rely solely on 0 pending migrations)
                currentStage = "SchemaValidation";
                var readiness = await _readinessValidator.ValidateAsync(tenantDb, tenant.DatabaseName, ct);
                if (!readiness.IsReady)
                {
                    throw new InvalidOperationException(
                        $"Tenant database '{tenant.DatabaseName}' failed schema readiness validation: {readiness.BuildDiagnosticSummary()}");
                }

                // Stage 4: Initialize tenant database baseline records (roles, school, initial admin)
                currentStage = "TenantInitialization";
                await InitializeTenantBaselineAsync(tenantDb, tenant, school, ct);
                await _rbacBackfill.BackfillTenantAsync(tenantDb, tenant.Id!, ct);

                // Stage 5: Mark Tenant & Master School Active
                currentStage = "Activation";
                tenant.SchemaVersion = latestSchema;
                tenant.ProvisioningStatus = "Completed";
                tenant.IsActive = true;
                tenant.FailureStage = null;
                tenant.FailureMessage = null;
                tenant.UpdatedAt = DateTime.UtcNow;
                await _tenantStore.SaveChangesAsync(ct);

                if (school != null)
                {
                    school.Status = "Active";
                    school.UpdatedAt = DateTime.UtcNow;
                    await _masterDb.SaveChangesAsync(ct);
                }

                await AddLogAsync(tenant.Id!, school?.SchoolId, "Completed", "Succeeded",
                    $"Institution '{tenant.CompanyName}' is Active and ready on database `{tenant.DatabaseName}`.",
                    triggeredByUserId, triggeredByName, ct);

                _logger.LogInformation(
                    "[TenantProvisioner] Completed provisioning for {Identifier} ({AppType}) -> {DbName} (Schema: {Schema})",
                    tenant.Identifier, tenant.ApplicationType, tenant.DatabaseName, latestSchema);
            }
            catch (Exception ex)
            {
                var safeError = SanitizeErrorMessage(ex.Message);
                _logger.LogError(ex,
                    "[TenantProvisioner] Failed at stage {Stage} for tenant {Identifier} ({TenantId}).",
                    currentStage, tenant.Identifier, tenant.Id);

                tenant.ProvisioningStatus = "Failed";
                tenant.IsActive = false;
                tenant.FailureStage = currentStage;
                tenant.FailureMessage = safeError;
                tenant.UpdatedAt = DateTime.UtcNow;
                await _tenantStore.SaveChangesAsync(CancellationToken.None);

                if (school != null)
                {
                    school.Status = "Failed";
                    school.UpdatedAt = DateTime.UtcNow;
                    await _masterDb.SaveChangesAsync(CancellationToken.None);
                }

                await AddLogAsync(tenant.Id!, school?.SchoolId, currentStage, "Failed",
                    $"Provisioning failed at {currentStage}: {safeError}",
                    triggeredByUserId, triggeredByName, CancellationToken.None);
            }
        }

        public async Task<TenantDatabaseHealthDto> CheckTenantHealthAsync(AppTenantInfo tenant, CancellationToken ct = default)
        {
            var result = new TenantDatabaseHealthDto
            {
                DatabaseName = tenant.DatabaseName,
                ApplicationType = tenant.ApplicationType,
                ProvisioningStatus = tenant.ProvisioningStatus,
                CheckedAt = DateTime.UtcNow
            };

            if (string.IsNullOrWhiteSpace(tenant.DatabaseName))
            {
                result.IsReachable = string.Equals(tenant.ProvisioningStatus, "Completed", StringComparison.OrdinalIgnoreCase);
                result.CurrentSchemaVersion = tenant.SchemaVersion ?? "SharedMaster";
                result.Message = "Legacy tenant sharing default master database.";
                return result;
            }

            try
            {
                var connStr = _connectionResolver.BuildTenantDatabaseConnectionString(tenant.DatabaseName, tenant.ConnectionConfigRef);
                await using var conn = new MySqlConnection(connStr);
                await conn.OpenAsync(ct);
                await using (var cmd = new MySqlCommand("SELECT 1;", conn))
                {
                    await cmd.ExecuteScalarAsync(ct);
                }

                var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
                optionsBuilder.UseMySql(connStr, new MySqlServerVersion(new Version(8, 0, 30)));
                await using var tenantDb = new AppDbContext(tenant, optionsBuilder.Options);

                var applied = (await tenantDb.Database.GetAppliedMigrationsAsync(ct)).ToList();
                var pending = (await tenantDb.Database.GetPendingMigrationsAsync(ct)).ToList();
                var readiness = await _readinessValidator.ValidateAsync(tenantDb, tenant.DatabaseName, ct);

                result.IsReachable = true;
                result.IsSchemaReady = readiness.IsReady;
                result.CurrentSchemaVersion = applied.LastOrDefault() ?? tenant.SchemaVersion;
                result.PendingMigrationsCount = pending.Count;
                result.MissingSchemaObjectsCount = readiness.TotalIssuesCount;
                result.SchemaDiagnostics = readiness.IsReady ? null : readiness.BuildDiagnosticSummary();
                result.Message = pending.Count == 0
                    ? (readiness.IsReady
                        ? "Tenant database is online and schema is up to date."
                        : $"Tenant database has 0 pending migration(s) but failed schema readiness validation ({readiness.TotalIssuesCount} issue(s)): {readiness.BuildDiagnosticSummary()}")
                    : $"Tenant database is online with {pending.Count} pending migration(s).";
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "[TenantHealthCheck] Failed health check for tenant {Identifier}.", tenant.Identifier);
                result.IsReachable = false;
                result.Message = $"Tenant database unreachable: {SanitizeErrorMessage(ex.Message)}";
            }

            return result;
        }

        private async Task<string> EnsureUniqueDatabaseNameAsync(string baseDbName, string currentTenantId, CancellationToken ct)
        {
            var existingInMaster = await _tenantStore.AppTenants
                .Where(t => t.Id != currentTenantId && t.DatabaseName != null)
                .Select(t => t.DatabaseName!)
                .ToListAsync(ct);

            var taken = new HashSet<string>(existingInMaster, StringComparer.OrdinalIgnoreCase);

            var adminConnStr = _connectionResolver.BuildProvisioningAdminConnectionString();
            await using var conn = new MySqlConnection(adminConnStr);
            await conn.OpenAsync(ct);

            var candidate = baseDbName;
            for (int suffix = 1; suffix <= 50; suffix++)
            {
                if (!taken.Contains(candidate))
                {
                    await using var cmd = new MySqlCommand(
                        "SELECT COUNT(1) FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = @dbName;", conn);
                    cmd.Parameters.AddWithValue("@dbName", candidate);
                    var count = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
                    if (count == 0)
                    {
                        return candidate;
                    }
                }

                var suffixStr = $"_{suffix + 1}";
                var maxBaseLen = Math.Max(3, 64 - suffixStr.Length);
                var trimmed = baseDbName.Length > maxBaseLen ? baseDbName.Substring(0, maxBaseLen).TrimEnd('_') : baseDbName;
                candidate = $"{trimmed}{suffixStr}";
            }

            return $"{baseDbName.Substring(0, Math.Min(48, baseDbName.Length))}_{Guid.NewGuid().ToString("N").Substring(0, 8)}";
        }

        private const string PreRbacBaselineMigrationId = "20260814053948_AddRemainingModules";

        public static string BuildAdvisoryLockName(string databaseName)
        {
            var canonical = databaseName.Trim().ToLowerInvariant();
            var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(canonical));
            var hex = Convert.ToHexString(hashBytes).ToLowerInvariant();
            return $"sms_prov_{hex[..55]}";
        }

        private async Task ApplyMigrationsWithLockAsync(
            AppDbContext tenantDb,
            AppTenantInfo tenant,
            string tenantConnStr,
            CancellationToken ct)
        {
            var dbName = tenant.DatabaseName!;
            if (!SafeDbRegex.IsMatch(dbName))
            {
                throw new InvalidOperationException("Unsafe database identifier rejected.");
            }

            var lockName = BuildAdvisoryLockName(dbName);

            var adminConnStr = _connectionResolver.BuildProvisioningAdminConnectionString();
            await using var lockConn = new MySqlConnection(adminConnStr);
            await lockConn.OpenAsync(ct);

            await using (var lockCmd = new MySqlCommand("SELECT GET_LOCK(@lockName, 60);", lockConn))
            {
                lockCmd.Parameters.AddWithValue("@lockName", lockName);
                var lockResult = Convert.ToInt32(await lockCmd.ExecuteScalarAsync(ct));
                if (lockResult != 1)
                {
                    throw new TimeoutException($"Timed out waiting for provisioning lock on database '{dbName}'.");
                }
            }

            try
            {
                // Re-read tenant status inside the lock to avoid acting on stale pre-lock state.
                var latestTenant = await _tenantStore.AppTenants
                    .AsNoTracking()
                    .FirstOrDefaultAsync(t => t.Id == tenant.Id, ct);
                if (latestTenant != null &&
                    string.Equals(latestTenant.ProvisioningStatus, "Completed", StringComparison.OrdinalIgnoreCase) &&
                    latestTenant.IsActive)
                {
                    _logger.LogInformation(
                        "[TenantProvisioner] Tenant {Identifier} ({TenantId}) completed provisioning while waiting for lock on `{DbName}`.",
                        tenant.Identifier, tenant.Id, dbName);
                    return;
                }

                var (tableCount, historyExists) = await InspectDatabaseStateAsync(lockConn, dbName, ct);

                if (tableCount > 0 && !historyExists)
                {
                    _logger.LogError(
                        "[TenantProvisioner] Refusing automatic reset: database `{DbName}` contains {TableCount} table(s) without __EFMigrationsHistory. Manual inspection and recovery are required.",
                        dbName, tableCount);
                    throw new InvalidOperationException(
                        $"Database '{dbName}' already contains {tableCount} table(s) without __EFMigrationsHistory. Automatic database reset is disabled to prevent data loss; manual recovery is required.");
                }

                if (tableCount == 0 && !historyExists)
                {
                    _logger.LogInformation(
                        "[TenantProvisioner] Applying verified pre-RBAC baseline ({BaselineMigration}) to empty database `{DbName}`.",
                        PreRbacBaselineMigrationId, dbName);

                    var baselineCommands = PreRbacBaselineDbContext.GenerateBaselineCommands(tenant, tenantConnStr);
                    await using var baselineConn = new MySqlConnection(tenantConnStr);
                    await baselineConn.OpenAsync(ct);

                    foreach (var sql in baselineCommands)
                    {
                        await using var ddlCmd = new MySqlCommand(sql, baselineConn);
                        await ddlCmd.ExecuteNonQueryAsync(ct);
                    }

                    // Record pre-RBAC migrations in __EFMigrationsHistory ONLY after the baseline DDL succeeded completely.
                    var allMigrations = tenantDb.Database.GetMigrations().ToList();
                    var baselineCutoffIndex = allMigrations.FindIndex(m =>
                        string.Equals(m, PreRbacBaselineMigrationId, StringComparison.Ordinal));
                    if (baselineCutoffIndex < 0)
                    {
                        throw new InvalidOperationException(
                            $"Baseline migration '{PreRbacBaselineMigrationId}' was not found in EF Core migration assembly.");
                    }

                    var preRbacMigrations = allMigrations.Take(baselineCutoffIndex + 1).ToList();

                    await using (var histTableCmd = new MySqlCommand(@"
CREATE TABLE IF NOT EXISTS `__EFMigrationsHistory` (
    `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
    `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK___EFMigrationsHistory` PRIMARY KEY (`MigrationId`)
) CHARACTER SET=utf8mb4;", baselineConn))
                    {
                        await histTableCmd.ExecuteNonQueryAsync(ct);
                    }

                    var productVersion = typeof(DbContext).Assembly.GetName().Version?.ToString(3) ?? "8.0.18";
                    foreach (var migrationId in preRbacMigrations)
                    {
                        await using var insertCmd = new MySqlCommand(
                            "INSERT INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`) VALUES (@id, @ver);",
                            baselineConn);
                        insertCmd.Parameters.AddWithValue("@id", migrationId);
                        insertCmd.Parameters.AddWithValue("@ver", productVersion);
                        await insertCmd.ExecuteNonQueryAsync(ct);
                    }
                }

                // Run real EF Core MigrateAsync() for 20261210034521_AddDynamicRbacSchema and all subsequent migrations
                // (or all pending migrations on existing tenant databases).
                await tenantDb.Database.MigrateAsync(ct);
            }
            finally
            {
                try
                {
                    await using var releaseCmd = new MySqlCommand("SELECT RELEASE_LOCK(@lockName);", lockConn);
                    releaseCmd.Parameters.AddWithValue("@lockName", lockName);
                    await releaseCmd.ExecuteScalarAsync(CancellationToken.None);
                }
                catch
                {
                    // Best-effort lock release; session close also releases GET_LOCK.
                }
            }
        }

        private static async Task<(int TableCount, bool HistoryExists)> InspectDatabaseStateAsync(
            MySqlConnection conn,
            string dbName,
            CancellationToken ct)
        {
            await using var cmd = new MySqlCommand(@"
SELECT
    COUNT(*) AS TableCount,
    COALESCE(SUM(CASE WHEN TABLE_NAME = '__EFMigrationsHistory' THEN 1 ELSE 0 END), 0) AS HistoryCount
FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_SCHEMA = @dbName;", conn);
            cmd.Parameters.AddWithValue("@dbName", dbName);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                var tableCount = Convert.ToInt32(reader["TableCount"]);
                var historyCount = Convert.ToInt32(reader["HistoryCount"]);
                return (tableCount, historyCount > 0);
            }

            return (0, false);
        }

        private async Task CreateDatabaseIfNotExistsAsync(string databaseName, CancellationToken ct)
        {
            if (!SafeDbRegex.IsMatch(databaseName))
            {
                throw new InvalidOperationException("Unsafe database identifier rejected.");
            }

            var adminConnStr = _connectionResolver.BuildProvisioningAdminConnectionString();
            await using var conn = new MySqlConnection(adminConnStr);
            await conn.OpenAsync(ct);

            // databaseName has already been strictly validated against ^[a-z][a-z0-9_]{2,63}$
            var sql = $"CREATE DATABASE IF NOT EXISTS `{databaseName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;";
            await using var cmd = new MySqlCommand(sql, conn);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        private async Task InitializeTenantBaselineAsync(
            AppDbContext tenantDb,
            AppTenantInfo tenant,
            School? masterSchool,
            CancellationToken ct)
        {
            // 1. Ensure roles exist inside the new tenant database
            var existingRoleNames = await tenantDb.Roles
                .Select(r => r.RoleName)
                .ToListAsync(ct);
            var existingSet = new HashSet<string>(existingRoleNames, StringComparer.OrdinalIgnoreCase);

            foreach (var roleName in CoreRoles)
            {
                if (!existingSet.Contains(roleName))
                {
                    tenantDb.Roles.Add(new Role { RoleName = roleName });
                }
            }
            await tenantDb.SaveChangesAsync(ct);

            // 2. Mirror School record into Tenant DB if missing
            if (masterSchool != null)
            {
                var tenantSchool = await tenantDb.Schools
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(s => s.SchoolCode == masterSchool.SchoolCode, ct);

                if (tenantSchool == null)
                {
                    tenantSchool = new School
                    {
                        SchoolName = masterSchool.SchoolName,
                        SchoolCode = masterSchool.SchoolCode,
                        Address = masterSchool.Address,
                        Phone = masterSchool.Phone,
                        Email = masterSchool.Email,
                        Website = masterSchool.Website,
                        PrincipalName = masterSchool.PrincipalName,
                        Status = "Active",
                        ApplicationType = tenant.ApplicationType,
                        CreatedAt = masterSchool.CreatedAt
                    };
                    tenantDb.Schools.Add(tenantSchool);
                    await tenantDb.SaveChangesAsync(ct);
                }

                // 3. Mirror Admin & User credentials into Tenant DB if missing
                var masterAdmin = await _masterDb.Admins
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(a => a.SchoolId == masterSchool.SchoolId, ct);

                var adminRole = await tenantDb.Roles.FirstOrDefaultAsync(r => r.RoleName == "Admin", ct);

                if (masterAdmin != null && !await tenantDb.Admins.IgnoreQueryFilters().AnyAsync(a => a.Email == masterAdmin.Email, ct))
                {
                    var clonedAdmin = new Admin
                    {
                        FullName = masterAdmin.FullName,
                        Email = masterAdmin.Email,
                        MobileNumber = masterAdmin.MobileNumber,
                        PasswordHash = masterAdmin.PasswordHash,
                        Role = masterAdmin.Role,
                        SchoolId = tenantSchool.SchoolId,
                        IsEmailVerified = true,
                        IsMobileVerified = true,
                        CreatedAt = masterAdmin.CreatedAt
                    };
                    if (adminRole != null) clonedAdmin.Roles.Add(adminRole);
                    tenantDb.Admins.Add(clonedAdmin);
                }

                var masterUser = await _masterDb.Users
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(u => u.SchoolId == masterSchool.SchoolId && u.Role == "Admin", ct);

                if (masterUser != null && !await tenantDb.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == masterUser.Email, ct))
                {
                    var clonedUser = new User
                    {
                        FullName = masterUser.FullName,
                        Email = masterUser.Email,
                        MobileNumber = masterUser.MobileNumber,
                        PasswordHash = masterUser.PasswordHash,
                        Role = masterUser.Role,
                        SchoolId = tenantSchool.SchoolId,
                        IsEmailVerified = true,
                        IsMobileVerified = true,
                        CreatedAt = masterUser.CreatedAt
                    };
                    if (adminRole != null) clonedUser.Roles.Add(adminRole);
                    tenantDb.Users.Add(clonedUser);
                }

                // 4. Mirror default SchoolSettings if missing
                if (!await tenantDb.SchoolSettings.IgnoreQueryFilters().AnyAsync(ct))
                {
                    tenantDb.SchoolSettings.Add(new SchoolSettings
                    {
                        SchoolName = masterSchool.SchoolName,
                        Address = masterSchool.Address ?? string.Empty,
                        Phone = masterSchool.Phone ?? string.Empty,
                        Email = masterSchool.Email ?? string.Empty,
                        Website = masterSchool.Website ?? string.Empty,
                        PrincipalName = masterSchool.PrincipalName ?? string.Empty,
                        LogoUrl = tenant.LogoUrl ?? string.Empty
                    });
                }

                await tenantDb.SaveChangesAsync(ct);
            }
        }

        private async Task AddLogAsync(
            string tenantId,
            int? schoolId,
            string stage,
            string status,
            string message,
            int? triggeredByUserId,
            string? triggeredByName,
            CancellationToken ct)
        {
            _tenantStore.TenantProvisioningLogs.Add(new TenantProvisioningLog
            {
                TenantId = tenantId,
                SchoolId = schoolId,
                Stage = stage,
                Status = status,
                Message = message.Length > 990 ? message.Substring(0, 990) : message,
                TriggeredByUserId = triggeredByUserId,
                TriggeredByName = triggeredByName,
                CreatedAt = DateTime.UtcNow
            });
            await _tenantStore.SaveChangesAsync(ct);
        }

        private static string SanitizeErrorMessage(string? message)
        {
            if (string.IsNullOrWhiteSpace(message)) return "Unknown provisioning error.";
            var cleaned = Regex.Replace(message, @"(Password|Pwd|User Id|Uid)=[^;]+", "$1=***", RegexOptions.IgnoreCase);
            return cleaned.Length > 450 ? cleaned.Substring(0, 450) : cleaned;
        }
    }
}

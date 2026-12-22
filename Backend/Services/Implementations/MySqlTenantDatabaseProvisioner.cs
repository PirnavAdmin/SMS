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
        private readonly ILogger<MySqlTenantDatabaseProvisioner> _logger;

        public static string BuildAdvisoryLockName(string databaseName)
        {
            var canonical = databaseName.Trim().ToLowerInvariant();
            var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(canonical));
            var hex = Convert.ToHexString(hashBytes).ToLowerInvariant();
            return $"sms_prov_{hex[..55]}";
        }

        public MySqlTenantDatabaseProvisioner(
            TenantStoreDbContext tenantStore,
            AppDbContext masterDb,
            ITenantConnectionResolver connectionResolver,
            ILogger<MySqlTenantDatabaseProvisioner> logger)
        {
            _tenantStore = tenantStore;
            _masterDb = masterDb;
            _connectionResolver = connectionResolver;
            _logger = logger;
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

                // Apply schema safely: on an empty database use GenerateCreateScript() to avoid historical 20260804061018_AddTeacherUpdates PK-drop error.
                await using (var checkConn = new MySqlConnection(tenantConnStr))
                {
                    await checkConn.OpenAsync(ct);
                    await using var tblCmd = new MySqlCommand(
                        "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_TYPE = 'BASE TABLE';",
                        checkConn);
                    tblCmd.Parameters.AddWithValue("@db", tenant.DatabaseName);
                    var tableCount = Convert.ToInt32(await tblCmd.ExecuteScalarAsync(ct));

                    if (tableCount == 0)
                    {
                        var createSql = tenantDb.Database.GenerateCreateScript();
                        await using (var ddlCmd = new MySqlCommand(createSql, checkConn) { CommandTimeout = 120 })
                        {
                            await ddlCmd.ExecuteNonQueryAsync(ct);
                        }

                        await using (var histCmd = new MySqlCommand(@"
CREATE TABLE IF NOT EXISTS `__EFMigrationsHistory` (
    `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
    `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK___EFMigrationsHistory` PRIMARY KEY (`MigrationId`)
) CHARACTER SET=utf8mb4;", checkConn))
                        {
                            await histCmd.ExecuteNonQueryAsync(ct);
                        }

                        var ver = typeof(DbContext).Assembly.GetName().Version?.ToString(3) ?? "8.0.18";
                        foreach (var mid in tenantDb.Database.GetMigrations())
                        {
                            await using var insCmd = new MySqlCommand(
                                "INSERT IGNORE INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`) VALUES (@id, @ver);",
                                checkConn);
                            insCmd.Parameters.AddWithValue("@id", mid);
                            insCmd.Parameters.AddWithValue("@ver", ver);
                            await insCmd.ExecuteNonQueryAsync(ct);
                        }
                    }
                    else
                    {
                        var pending = (await tenantDb.Database.GetPendingMigrationsAsync(ct)).ToList();
                        if (pending.Count > 0 && !pending.Contains("20260804061018_AddTeacherUpdates", StringComparer.OrdinalIgnoreCase))
                        {
                            await tenantDb.Database.MigrateAsync(ct);
                        }
                    }
                }

                var appliedMigrations = (await tenantDb.Database.GetAppliedMigrationsAsync(ct)).ToList();
                var latestSchema = appliedMigrations.LastOrDefault() ?? "Initial";

                await AddLogAsync(tenant.Id!, school?.SchoolId, "Migrations", "Succeeded",
                    $"Applied {appliedMigrations.Count} EF Core migration(s) for {tenant.ApplicationType}. Schema: {latestSchema}.",
                    triggeredByUserId, triggeredByName, ct);

                // Stage 4: Initialize tenant database baseline records (roles, school, initial admin)
                currentStage = "TenantInitialization";
                await InitializeTenantBaselineAsync(tenantDb, tenant, school, ct);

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

                result.IsReachable = true;
                result.CurrentSchemaVersion = applied.LastOrDefault() ?? tenant.SchemaVersion;
                result.PendingMigrationsCount = pending.Count;
                result.Message = pending.Count == 0
                    ? "Tenant database is online and schema is up to date."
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

using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using MySqlConnector;
using SMS.Api.Data;
using SMS.Api.Models;
using SMS.Api.Services.Implementations;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Rbac;
using Xunit;

namespace SMS.Api.Tests.Rbac;

public sealed class ProductionMigrationReadinessTests : IAsyncLifetime
{
    private readonly List<string> _disposableDbs = new();
    private string _adminConnStr = string.Empty;

    public async Task InitializeAsync()
    {
        var host = Environment.GetEnvironmentVariable("MYSQL_TEST_HOST") ?? "127.0.0.1";
        var port = Environment.GetEnvironmentVariable("MYSQL_TEST_PORT") ?? "3306";
        var user = Environment.GetEnvironmentVariable("MYSQL_TEST_USER") ?? "root";
        var pwd = Environment.GetEnvironmentVariable("MYSQL_TEST_PASSWORD") ?? "root";
        _adminConnStr = $"Server={host};Port={port};User={user};Password={pwd};";

        await using var conn = new MySqlConnection(_adminConnStr);
        await conn.OpenAsync();
    }

    public async Task DisposeAsync()
    {
        await using var conn = new MySqlConnection(_adminConnStr);
        await conn.OpenAsync();
        foreach (var db in _disposableDbs)
        {
            await using var cmd = new MySqlCommand($"DROP DATABASE IF EXISTS `{db}`;", conn);
            await cmd.ExecuteNonQueryAsync();
        }
    }

    private async Task<string> CreateDisposableDbAsync(string prefix = "sms_mig_test")
    {
        var dbName = $"{prefix}_{Guid.NewGuid():N}"[..28];
        _disposableDbs.Add(dbName);
        await using var conn = new MySqlConnection(_adminConnStr);
        await conn.OpenAsync();
        await using var cmd = new MySqlCommand($"CREATE DATABASE `{dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;", conn);
        await cmd.ExecuteNonQueryAsync();
        return dbName;
    }

    private string BuildDbConn(string dbName) => $"{_adminConnStr}Database={dbName};";

    private IConfiguration BuildConfig(string masterDbName)
    {
        return new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = BuildDbConn(masterDbName),
                ["ConnectionStrings:ProvisioningConnection"] = _adminConnStr,
                ["Rbac:EnforcementMode"] = "Hybrid"
            })
            .Build();
    }

    private static AppDbContext CreateAppDb(string connStr, AppTenantInfo tenant)
    {
        var opts = new DbContextOptionsBuilder<AppDbContext>()
            .UseMySql(connStr, new MySqlServerVersion(new Version(8, 0, 30)))
            .Options;
        return new AppDbContext(new TestTenantAccessor(tenant), opts);
    }

    private static TenantStoreDbContext CreateMasterDb(string connStr)
    {
        var opts = new DbContextOptionsBuilder<TenantStoreDbContext>()
            .UseMySql(connStr, new MySqlServerVersion(new Version(8, 0, 30)))
            .Options;
        return new TenantStoreDbContext(opts);
    }

    [Fact]
    public async Task FreshTenantProvisioning_EmptyDb_SucceedsWithoutMockDataAndPassesReadiness()
    {
        var masterDbName = await CreateDisposableDbAsync("sms_mig_m");
        var tenantDbName = await CreateDisposableDbAsync("sms_mig_t");
        var masterConn = BuildDbConn(masterDbName);
        var config = BuildConfig(masterDbName);

        await using (var mConn = new MySqlConnection(masterConn))
        {
            await mConn.OpenAsync();
            foreach (var sql in PreRbacBaselineDbContext.GenerateBaselineCommands(
                new AppTenantInfo { Id = "tenant-default", Identifier = "default", CompanyName = "Master" }, masterConn))
            {
                await using var c = new MySqlCommand(sql, mConn);
                await c.ExecuteNonQueryAsync();
            }
            await using var masterDb = CreateMasterDb(masterConn);
            var masterScript = masterDb.Database.GenerateCreateScript();
            await using var mScriptCmd = new MySqlCommand(masterScript, mConn);
            await mScriptCmd.ExecuteNonQueryAsync();
        }

        var tenant = new AppTenantInfo
        {
            Id = "tenant-fresh-01",
            Identifier = "fresh01",
            Name = "Fresh School",
            CompanyName = "Fresh School",
            DatabaseName = tenantDbName,
            ApplicationType = "SMS",
            ProvisioningStatus = "Pending",
            IsActive = false
        };

        await using (var masterDb = CreateMasterDb(masterConn))
        {
            masterDb.AppTenants.Add(tenant);
            await masterDb.SaveChangesAsync();
        }

        await using var masterDbForProv = CreateMasterDb(masterConn);
        await using var masterAppDb = CreateAppDb(masterConn, tenant);
        var resolver = new TenantConnectionResolver(config);
        var validator = new TenantSchemaReadinessValidator();
        var catalogSync = new RbacCatalogSyncService();
        var backfill = new RbacTenantBackfillService(catalogSync);

        var provisioner = new MySqlTenantDatabaseProvisioner(
            masterDbForProv,
            masterAppDb,
            resolver,
            backfill,
            NullLogger<MySqlTenantDatabaseProvisioner>.Instance,
            validator);

        await provisioner.ProvisionTenantAsync(tenant.Id!);

        await using var verifyMaster = CreateMasterDb(masterConn);
        var savedTenant = await verifyMaster.AppTenants.AsNoTracking().FirstAsync(t => t.Id == tenant.Id);
        Assert.Equal("Completed", savedTenant.ProvisioningStatus);
        Assert.True(savedTenant.IsActive);

        await using var tenantDb = CreateAppDb(BuildDbConn(tenantDbName), tenant);
        var readiness = await validator.ValidateAsync(tenantDb, tenantDbName);
        Assert.True(readiness.IsReady, readiness.BuildDiagnosticSummary());

        // Verify zero mock business data inserted
        Assert.Equal(0, await tenantDb.Students.IgnoreQueryFilters().CountAsync());
        Assert.Equal(0, await tenantDb.Staff.IgnoreQueryFilters().CountAsync());
        Assert.Equal(0, await tenantDb.Admissions.IgnoreQueryFilters().CountAsync());
    }

    [Fact]
    public async Task ProductionMigration_ValidatePlanApply_UpgradesMissingRbacColumnsIndexesAndPreservesData()
    {
        var masterDbName = await CreateDisposableDbAsync("sms_mig_m2");
        var tenantDbName = await CreateDisposableDbAsync("sms_mig_t2");
        var masterConn = BuildDbConn(masterDbName);
        var tenantConn = BuildDbConn(tenantDbName);
        var config = BuildConfig(masterDbName);

        var tenant = new AppTenantInfo
        {
            Id = "tenant-upg-01",
            Identifier = "upg01",
            Name = "Upgrade School",
            CompanyName = "Upgrade School",
            DatabaseName = tenantDbName,
            ApplicationType = "SMS",
            ProvisioningStatus = "Completed",
            IsActive = true
        };

        // 1. Seed pre-RBAC schema + existing business records
        var baselineCmds = PreRbacBaselineDbContext.GenerateBaselineCommands(tenant, tenantConn);
        await using (var tConn = new MySqlConnection(tenantConn))
        {
            await tConn.OpenAsync();
            foreach (var sql in baselineCmds)
            {
                await using var cmd = new MySqlCommand(sql, tConn);
                await cmd.ExecuteNonQueryAsync();
            }

            // Record pre-RBAC history up to 20260814053948_AddRemainingModules
            await using (var hist = new MySqlCommand(@"
CREATE TABLE `__EFMigrationsHistory` (
    `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
    `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
    PRIMARY KEY (`MigrationId`)
) CHARACTER SET=utf8mb4;", tConn))
            {
                await hist.ExecuteNonQueryAsync();
            }

            await using var tenantDbSeed = CreateAppDb(tenantConn, tenant);
            var allMigs = tenantDbSeed.Database.GetMigrations().ToList();
            var cutoff = allMigs.FindIndex(m => m == "20260814053948_AddRemainingModules");
            foreach (var m in allMigs.Take(cutoff + 1))
            {
                await using var ins = new MySqlCommand(
                    "INSERT INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`) VALUES (@id, '8.0.18');", tConn);
                ins.Parameters.AddWithValue("@id", m);
                await ins.ExecuteNonQueryAsync();
            }

            // Insert existing business records via EF Core + Extra unmapped table
            tenantDbSeed.Branches.Add(new Branch
            {
                TenantId = "tenant-upg-01",
                BranchName = "Main Campus",
                BranchCode = "MAIN"
            });
            tenantDbSeed.Users.Add(new User
            {
                TenantId = "tenant-upg-01",
                FullName = "Existing Admin",
                Email = "existing@upg.edu",
                MobileNumber = "9998887776",
                PasswordHash = "$2a$11$preservedhashvalue",
                Role = "Admin",
                IsEmailVerified = true,
                IsMobileVerified = true
            });
            await tenantDbSeed.SaveChangesAsync();
            await using (var extraCmd = new MySqlCommand(
                "CREATE TABLE `legacy_custom_notes` (`Id` int NOT NULL PRIMARY KEY, `Note` varchar(100) NULL);", tConn))
            {
                await extraCmd.ExecuteNonQueryAsync();
            }
        }

        // Register tenant in master DB
        await using (var mDb = CreateMasterDb(masterConn))
        {
            await mDb.Database.EnsureCreatedAsync();
            mDb.AppTenants.Add(tenant);
            await mDb.SaveChangesAsync();
        }

        await using var masterDbSvc = CreateMasterDb(masterConn);
        var resolver = new TenantConnectionResolver(config);
        var validator = new TenantSchemaReadinessValidator();
        var catalogSync = new RbacCatalogSyncService();
        var backfill = new RbacTenantBackfillService(catalogSync);
        var migService = new ProductionMigrationService(
            masterDbSvc,
            resolver,
            validator,
            backfill,
            config,
            NullLogger<ProductionMigrationService>.Instance);

        // 2. Validate mode (read-only) detects missing RBAC + extra table
        var valRes = await migService.ExecuteAsync(MigrationExecutionMode.Validate);
        Assert.True(valRes.OverallSuccess);
        var tVal = Assert.Single(valRes.TenantResults);
        Assert.False(tVal.IsSchemaReady);
        Assert.Contains("rbac_principals", tVal.Comparison!.Readiness.MissingTables);
        Assert.Contains("legacy_custom_notes", tVal.Comparison.ExtraTablesInDatabase);

        // 3. Plan mode marks extra table as RequiresApproval / IsDestructive
        var planRes = await migService.ExecuteAsync(MigrationExecutionMode.Plan);
        var tPlan = Assert.Single(planRes.TenantResults);
        Assert.Contains(tPlan.Comparison!.PlannedOperations,
            o => o.ObjectName == "legacy_custom_notes" && o.IsDestructive && o.RequiresApproval);

        // 4. Apply mode upgrades schema safely without dropping legacy_custom_notes or modifying user/branch data
        var applyRes = await migService.ExecuteAsync(MigrationExecutionMode.Apply);
        Assert.True(applyRes.OverallSuccess, applyRes.Summary);
        var tApply = Assert.Single(applyRes.TenantResults);
        Assert.True(tApply.IsSchemaReady, tApply.ErrorMessage);

        // 5. Repeated Apply is idempotent
        var apply2 = await migService.ExecuteAsync(MigrationExecutionMode.Apply);
        Assert.True(apply2.OverallSuccess);
        Assert.Equal(0, Assert.Single(apply2.TenantResults).AppliedOperationsCount);

        // 6. Verify existing business data & extra table preserved
        await using (var verifyConn = new MySqlConnection(tenantConn))
        {
            await verifyConn.OpenAsync();
            await using var chkUser = new MySqlCommand("SELECT PasswordHash FROM `users` WHERE Email = 'existing@upg.edu';", verifyConn);
            Assert.Equal("$2a$11$preservedhashvalue", Convert.ToString(await chkUser.ExecuteScalarAsync()));

            await using var chkExtra = new MySqlCommand("SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'legacy_custom_notes';", verifyConn);
            chkExtra.Parameters.AddWithValue("@db", tenantDbName);
            Assert.Equal(1L, Convert.ToInt64(await chkExtra.ExecuteScalarAsync()));
        }
    }

    [Fact]
    public async Task ConcurrentMigrationAndDuplicatePrerequisiteCheck_HandledSafely()
    {
        var masterDbName = await CreateDisposableDbAsync("sms_mig_m3");
        var tenantDbName = await CreateDisposableDbAsync("sms_mig_t3");
        var masterConn = BuildDbConn(masterDbName);
        var tenantConn = BuildDbConn(tenantDbName);
        var config = BuildConfig(masterDbName);

        var tenant = new AppTenantInfo
        {
            Id = "tenant-conc-01",
            Identifier = "conc01",
            Name = "Concurrent School",
            CompanyName = "Concurrent School",
            DatabaseName = tenantDbName,
            ApplicationType = "SMS",
            ProvisioningStatus = "Completed",
            IsActive = true
        };

        await using (var mDb = CreateMasterDb(masterConn))
        {
            await mDb.Database.EnsureCreatedAsync();
            mDb.AppTenants.Add(tenant);
            await mDb.SaveChangesAsync();
        }

        // Run two concurrent Apply executions on empty DB
        var t1 = Task.Run(async () =>
        {
            await using var m = CreateMasterDb(masterConn);
            var svc = new ProductionMigrationService(
                m,
                new TenantConnectionResolver(config),
                new TenantSchemaReadinessValidator(),
                new RbacTenantBackfillService(new RbacCatalogSyncService()),
                config,
                NullLogger<ProductionMigrationService>.Instance);
            return await svc.ExecuteAsync(MigrationExecutionMode.Apply);
        });

        var t2 = Task.Run(async () =>
        {
            await using var m = CreateMasterDb(masterConn);
            var svc = new ProductionMigrationService(
                m,
                new TenantConnectionResolver(config),
                new TenantSchemaReadinessValidator(),
                new RbacTenantBackfillService(new RbacCatalogSyncService()),
                config,
                NullLogger<ProductionMigrationService>.Instance);
            return await svc.ExecuteAsync(MigrationExecutionMode.Apply);
        });

        var results = await Task.WhenAll(t1, t2);
        Assert.All(results, r => Assert.True(r.OverallSuccess, $"{r.Summary} | Err={r.TenantResults.FirstOrDefault()?.ErrorMessage}"));

        // Drop a unique index on rbac_roles, insert duplicates, and verify CompareDetailedAsync blocks auto-creation
        await using (var conn = new MySqlConnection(tenantConn))
        {
            await conn.OpenAsync();
            await using (var dropIdx = new MySqlCommand("ALTER TABLE `rbac_roles` DROP INDEX `UX_rbac_roles_tenant_code`;", conn))
            {
                await dropIdx.ExecuteNonQueryAsync();
            }
            await using (var insDup = new MySqlCommand(@"
INSERT INTO `rbac_roles` (`TenantId`, `RoleCode`, `RoleName`, `IsSystemTemplate`, `IsActive`, `IsDeleted`, `RowVersion`, `CreatedAt`, `UpdatedAt`)
VALUES ('tenant-conc-01', 'dup_role', 'Dup Role 1', 0, 1, 0, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
       ('tenant-conc-01', 'dup_role', 'Dup Role 2', 0, 1, 0, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));", conn))
            {
                await insDup.ExecuteNonQueryAsync();
            }
        }

        await using (var tenantDb = CreateAppDb(tenantConn, tenant))
        {
            var validator = new TenantSchemaReadinessValidator();
            var cmp = await validator.CompareDetailedAsync(tenantDb, tenantDbName);
            Assert.NotEmpty(cmp.DuplicateViolations);
            Assert.Contains(cmp.PlannedOperations,
                o => o.ObjectName == "rbac_roles.UX_rbac_roles_tenant_code" && !o.PrerequisitePassed && o.RequiresApproval);
        }
    }

    private sealed class TestTenantAccessor : IMultiTenantContextAccessor<AppTenantInfo>, IMultiTenantContextAccessor
    {
        private readonly IMultiTenantContext<AppTenantInfo> _context;
        public TestTenantAccessor(AppTenantInfo tenant)
        {
            _context = new MultiTenantContext<AppTenantInfo> { TenantInfo = tenant };
        }
        public IMultiTenantContext<AppTenantInfo> MultiTenantContext => _context;
        IMultiTenantContext IMultiTenantContextAccessor.MultiTenantContext => _context;
    }
}

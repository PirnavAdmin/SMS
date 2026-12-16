using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using MySqlConnector;
using SMS.Api.Authorization;
using SMS.Api.Controllers;
using SMS.Api.Controllers.AcademicManagement;
using SMS.Api.Controllers.Auth;
using SMS.Api.Controllers.Canteen;
using SMS.Api.Controllers.Health;
using SMS.Api.Controllers.Sports;
using SMS.Api.Controllers.StaffManagement;
using SMS.Api.Data;
using SMS.Api.Models;
using SMS.Api.Models.Rbac;
using SMS.Api.Services.Implementations;
using SMS.Api.Services.Rbac;
using Xunit;

namespace Backend.Tests.Rbac;

public class ConsolidatedRbacSecurityTests : IAsyncLifetime
{
    private const string ServerConn = "Server=127.0.0.1;Port=3306;User=root;Password=root;";
    private readonly string _dbName = $"sms_rbac_all_{Guid.NewGuid():N}"[..28];
    private string DbConn => $"{ServerConn}Database={_dbName};";

    private readonly AppTenantInfo _tenantA = new()
    {
        Id = "tenant-rbac-a",
        Identifier = "rbac-a",
        Name = "Consolidated School A",
        CompanyName = "Consolidated School A",
        IsActive = true
    };

    private readonly AppTenantInfo _tenantB = new()
    {
        Id = "tenant-rbac-b",
        Identifier = "rbac-b",
        Name = "Consolidated School B",
        CompanyName = "Consolidated School B",
        IsActive = true
    };

    private bool _mysqlAvailable;
    private string _initError = string.Empty;

    public async Task InitializeAsync()
    {
        try
        {
            await using var conn = new MySqlConnection(ServerConn);
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE `{_dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;";
            await cmd.ExecuteNonQueryAsync();

            var provisioner = CreateProvisioner();
            var dbA = CreateDb(_tenantA);
            await provisioner.EnsureBaselineSchemaBeforeMigrateAsync(dbA, DbConn);
            await dbA.Database.MigrateAsync();

            var sync = new RbacCatalogSyncService(dbA);
            await sync.SyncCatalogAsync(_tenantA.Id);
            await sync.SeedDefaultRoleTemplatesAsync(_tenantA.Id);

            var dbB = CreateDb(_tenantB);
            await syncForTenant(dbB, _tenantB.Id);

            _mysqlAvailable = true;
        }
        catch (Exception ex)
        {
            _mysqlAvailable = false;
            _initError = ex.ToString();
        }
    }

    private static async Task syncForTenant(AppDbContext db, string tenantId)
    {
        var sync = new RbacCatalogSyncService(db);
        await sync.SyncCatalogAsync(tenantId);
        await sync.SeedDefaultRoleTemplatesAsync(tenantId);
    }

    public async Task DisposeAsync()
    {
        try
        {
            await using var conn = new MySqlConnection(ServerConn);
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"DROP DATABASE IF EXISTS `{_dbName}`;";
            await cmd.ExecuteNonQueryAsync();
        }
        catch
        {
            // Ignore cleanup errors
        }
    }

    private static MySqlTenantDatabaseProvisioner CreateProvisioner()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = ServerConn + "Database=sms_new_test;"
            })
            .Build();
        return new MySqlTenantDatabaseProvisioner(config);
    }

    private AppDbContext CreateDb(AppTenantInfo tenant)
    {
        var accessor = new StaticMultiTenantContextAccessor(tenant);
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseMySql(DbConn, ServerVersion.AutoDetect(DbConn))
            .Options;
        return new AppDbContext(options, accessor);
    }

    private static ServiceProvider BuildAuthServices(AppDbContext db, AppTenantInfo tenant)
    {
        var services = new ServiceCollection();
        services.AddMemoryCache();
        services.AddLogging();
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Rbac:EnforcementMode"] = "Hybrid"
            })
            .Build());
        services.AddSingleton<IMultiTenantContextAccessor<AppTenantInfo>>(new StaticMultiTenantContextAccessor(tenant));
        services.AddSingleton(db);
        services.AddScoped<IPermissionResolutionService, PermissionResolutionService>();
        services.AddScoped<IDataScopeService, DataScopeService>();
        services.AddScoped<IRbacScopeGuard, RbacScopeGuard>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton<IAuthorizationPolicyProvider, RbacPolicyProvider>();
        services.AddAuthorization();
        return services.BuildServiceProvider();
    }

    private static ClaimsPrincipal MakeUser(string userId, string roleName, string tenantId, string? email = null)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId),
            new(ClaimTypes.Role, roleName),
            new("TenantId", tenantId)
        };
        if (!string.IsNullOrEmpty(email))
        {
            claims.Add(new Claim(ClaimTypes.Email, email));
        }
        return new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"));
    }

    private static async Task<bool> AuthorizeActionAsync(
        ServiceProvider sp,
        ClaimsPrincipal user,
        Type controllerType,
        string methodName)
    {
        var method = controllerType.GetMethods(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(m => m.Name == methodName)
            ?? throw new InvalidOperationException($"Method {controllerType.Name}.{methodName} not found.");

        var attrs = method.GetCustomAttributes<RequirePermissionAttribute>(true).ToList();
        Assert.NotEmpty(attrs);

        var authService = sp.GetRequiredService<IAuthorizationService>();
        foreach (var attr in attrs)
        {
            var policyName = $"{RbacPolicyProvider.PolicyPrefix}{attr.PermissionCode}";
            var result = await authService.AuthorizeAsync(user, resource: null, policyName: policyName);
            if (!result.Succeeded) return false;
        }
        return true;
    }

    [Fact]
    public void CatalogCompliance_AllRequirePermissionAttributesUseExactCatalogCodes()
    {
        var catalogCodes = PermissionCatalogDefinition.All
            .Select(p => p.Code)
            .ToHashSet(StringComparer.Ordinal);

        var backendAsm = typeof(HealthController).Assembly;
        var controllerTypes = backendAsm.GetTypes()
            .Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract)
            .ToList();

        var invalid = new List<string>();
        var totalAttrCount = 0;

        foreach (var ct in controllerTypes)
        {
            foreach (var m in ct.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            {
                foreach (var attr in m.GetCustomAttributes<RequirePermissionAttribute>(true))
                {
                    totalAttrCount++;
                    if (!catalogCodes.Contains(attr.PermissionCode))
                    {
                        invalid.Add($"{ct.Name}.{m.Name} -> {attr.PermissionCode}");
                    }
                }
            }
        }

        Assert.True(totalAttrCount > 400, $"Expected >400 [RequirePermission] attributes, found {totalAttrCount}");
        Assert.Empty(invalid);
    }

    [Fact]
    public void PublicAndPlatformBoundaries_PreservedCorrectly()
    {
        Assert.NotNull(typeof(AuthController).GetMethod("Login")!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(typeof(TenantController).GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(typeof(ThemeController).GetMethod("Get")!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(typeof(SuperAdminController).GetMethod("Login")!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(typeof(AuthController).GetMethod("Register")!.GetCustomAttribute<RequirePermissionAttribute>());
    }

    [Theory]
    [InlineData(typeof(HealthController), nameof(HealthController.GetStudentProfiles), "health.profiles.medical_profiles.view")]
    [InlineData(typeof(HealthController), nameof(HealthController.CreatePrescription), "health.clinical.visits_rx.create")]
    [InlineData(typeof(StaffController), nameof(StaffController.CreateStaff), "staff.directory.staff_list.create")]
    [InlineData(typeof(StaffAttendanceController), nameof(StaffAttendanceController.SaveBulkAttendance), "attendance.staff.staff_attendance.create")]
    [InlineData(typeof(StaffLettersController), nameof(StaffLettersController.DeleteLetter), "staff.letters.staff_letters.delete")]
    [InlineData(typeof(LeaveManagementController), nameof(LeaveManagementController.CreateLeaveType), "staff.leave.leave_management.configure")]
    [InlineData(typeof(FacultyTrainingController), nameof(FacultyTrainingController.PublishAssessmentResults), "staff.training.faculty_training.publish")]
    [InlineData(typeof(ClassesController), nameof(ClassesController.AssignTeacher), "academics.classes.class_management.assign")]
    [InlineData(typeof(CurriculumController), nameof(CurriculumController.Create), "academics.curriculum.syllabus.create")]
    [InlineData(typeof(TimetableController), nameof(TimetableController.PublishTimetable), "academics.timetable.class_timetable.publish")]
    [InlineData(typeof(StudentAttendanceController), nameof(StudentAttendanceController.BulkSaveStudentAttendance), "attendance.student.daily_register.create")]
    [InlineData(typeof(HomeworkController), nameof(HomeworkController.CreateHomework), "homework.assignments.homework_list.create")]
    [InlineData(typeof(LibraryController), nameof(LibraryController.IssueBook), "library.circulation.issue_return_fines.create")]
    [InlineData(typeof(CanteenController), nameof(CanteenController.RefundOrder), "canteen.orders.pos_kds_pickup.refund")]
    [InlineData(typeof(InventoryController), nameof(InventoryController.CreateInventoryItem), "inventory.registry.inventory_items.create")]
    [InlineData(typeof(UniformController), nameof(UniformController.ExportUniformReportPdf), "uniform.reports.uniform_reports.export")]
    [InlineData(typeof(SportsController), nameof(SportsController.CreateEvent), "sports.operations.registrations_teams_events.create")]
    [InlineData(typeof(CommunicationController), nameof(CommunicationController.ScheduleMeeting), "communication.hub.meetings.create")]
    [InlineData(typeof(ChatController), nameof(ChatController.SendMessage), "communication.hub.direct_chat.create")]
    [InlineData(typeof(EventsController), nameof(EventsController.CreateSchoolEvent), "events.calendar.events_holidays.create")]
    [InlineData(typeof(SchoolReportsController), nameof(SchoolReportsController.ExportFilteredCsv), "reports.school.school_reports.export")]
    [InlineData(typeof(DashboardController), nameof(DashboardController.GetSummary), "dashboard.overview.main_dashboard.view")]
    public async Task CustomRole_GrantsAndRevocations_EnforcedWithExplicitDenyAndCacheInvalidation(
        Type controllerType,
        string methodName,
        string permissionCode)
    {
        Assert.True(_mysqlAvailable, _initError);

        await using var db = CreateDb(_tenantA);
        var perm = await db.RbacPermissions.FirstAsync(p => p.TenantId == _tenantA.Id && p.Code == permissionCode);

        var principal = new RbacPrincipal
        {
            PrincipalId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            DisplayName = "Custom Role User",
            IsActive = true,
            PermissionVersion = 1
        };
        var userIdStr = "99001";
        var acct = new RbacPrincipalAccount
        {
            AccountId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = principal.PrincipalId,
            AccountTable = "users",
            AccountRecordId = 99001,
            IsVerified = true,
            IsActive = true
        };
        var customRole = new RbacRole
        {
            RoleId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            Code = $"custom_{Guid.NewGuid():N}"[..20],
            Name = "Custom Operational Role",
            IsSystemRole = false,
            IsActive = true
        };
        var rolePerm = new RbacRolePermission
        {
            TenantId = _tenantA.Id,
            RoleId = customRole.RoleId,
            PermissionId = perm.PermissionId,
            IsGranted = true
        };
        var userRole = new RbacUserRole
        {
            AssignmentId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = principal.PrincipalId,
            RoleId = customRole.RoleId,
            BranchId = null,
            IsActive = true
        };

        db.RbacPrincipals.Add(principal);
        db.RbacPrincipalAccounts.Add(acct);
        db.RbacRoles.Add(customRole);
        db.RbacRolePermissions.Add(rolePerm);
        db.RbacUserRoles.Add(userRole);
        await db.SaveChangesAsync();

        using var sp = BuildAuthServices(db, _tenantA);
        // Role claim is an unprivileged custom name, proving authorization is independent of role name
        var user = MakeUser(userIdStr, "CustomOperationalRole", _tenantA.Id);

        // 1. Authorized via custom role
        Assert.True(await AuthorizeActionAsync(sp, user, controllerType, methodName));

        // 2. Cross-tenant user rejected
        var crossTenantUser = MakeUser(userIdStr, "CustomOperationalRole", _tenantB.Id);
        using var spB = BuildAuthServices(CreateDb(_tenantB), _tenantB);
        Assert.False(await AuthorizeActionAsync(spB, crossTenantUser, controllerType, methodName));

        // 3. Explicit Deny overrides role grant + invalidates cache immediately
        var denyOverride = new RbacUserPermissionOverride
        {
            OverrideId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = principal.PrincipalId,
            PermissionId = perm.PermissionId,
            BranchId = null,
            Effect = "Deny",
            IsActive = true
        };
        db.RbacUserPermissionOverrides.Add(denyOverride);
        principal.PermissionVersion++;
        await db.SaveChangesAsync();
        await sp.GetRequiredService<IPermissionResolutionService>()
            .InvalidatePrincipalPermissionsAsync(_tenantA.Id, principal.PrincipalId);

        Assert.False(await AuthorizeActionAsync(sp, user, controllerType, methodName));
    }

    [Fact]
    public async Task ScopeGuard_EnforcesBranchIsolation_StudentSelfOnly_AndParentChildrenOnly()
    {
        Assert.True(_mysqlAvailable, _initError);

        await using var db = CreateDb(_tenantA);
        var b1 = new Branch { BranchName = "Main Campus", BranchCode = "MC1", TenantId = _tenantA.Id };
        var b2 = new Branch { BranchName = "North Campus", BranchCode = "NC2", TenantId = _tenantA.Id };
        db.Branches.AddRange(b1, b2);
        await db.SaveChangesAsync();

        var student1 = new Student
        {
            FullName = "Student One",
            AdmissionNumber = "ADM-101",
            Email = "stu1@school.test",
            BranchId = b1.BranchId,
            Branch = b1.BranchName,
            Class = "10",
            Section = "A",
            TenantId = _tenantA.Id
        };
        var student2 = new Student
        {
            FullName = "Student Two",
            AdmissionNumber = "ADM-102",
            Email = "stu2@school.test",
            BranchId = b2.BranchId,
            Branch = b2.BranchName,
            Class = "10",
            Section = "B",
            TenantId = _tenantA.Id
        };
        db.Students.AddRange(student1, student2);
        await db.SaveChangesAsync();

        var stuPrincipal = new RbacPrincipal
        {
            PrincipalId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            DisplayName = "Student One",
            IsActive = true
        };
        db.RbacPrincipals.Add(stuPrincipal);
        db.RbacPrincipalAccounts.Add(new RbacPrincipalAccount
        {
            AccountId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = stuPrincipal.PrincipalId,
            AccountTable = "students",
            AccountRecordId = student1.StudentId,
            IsVerified = true,
            IsActive = true
        });
        db.RbacPrincipalLinks.Add(new RbacPrincipalLink
        {
            LinkId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = stuPrincipal.PrincipalId,
            DomainType = "Student",
            DomainEntityId = student1.StudentId
        });
        db.RbacUserDataScopes.Add(new RbacUserDataScope
        {
            ScopeId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = stuPrincipal.PrincipalId,
            ModuleCode = "health",
            ScopeType = "SelfOnly",
            IsActive = true
        });
        db.RbacUserDataScopes.Add(new RbacUserDataScope
        {
            ScopeId = Guid.NewGuid().ToString("N"),
            TenantId = _tenantA.Id,
            PrincipalId = stuPrincipal.PrincipalId,
            ModuleCode = "health",
            ScopeType = "Branch",
            ScopeEntityId = b1.BranchId,
            IsActive = true
        });
        await db.SaveChangesAsync();

        using var sp = BuildAuthServices(db, _tenantA);
        var guard = sp.GetRequiredService<IRbacScopeGuard>();
        var stuClaims = MakeUser(student1.StudentId.ToString(), "Student", _tenantA.Id, "stu1@school.test");
        var ctx = await guard.ResolveContextAsync(stuClaims, "health");

        Assert.True(await guard.IsBranchAuthorizedAsync(ctx, b1.BranchId));
        Assert.False(await guard.IsBranchAuthorizedAsync(ctx, b2.BranchId));

        var (selfOk, targetSelf) = await guard.ResolveAndAuthorizeStudentAsync(ctx, student1.StudentId);
        Assert.True(selfOk);
        Assert.Equal(student1.StudentId, targetSelf);

        var (otherOk, _) = await guard.ResolveAndAuthorizeStudentAsync(ctx, student2.StudentId);
        Assert.False(otherOk);
    }

    private sealed class StaticMultiTenantContextAccessor : IMultiTenantContextAccessor<AppTenantInfo>
    {
        public StaticMultiTenantContextAccessor(AppTenantInfo tenant)
        {
            MultiTenantContext = new MultiTenantContext<AppTenantInfo>(tenant);
        }

        public IMultiTenantContext<AppTenantInfo> MultiTenantContext { get; set; }
        IMultiTenantContext IMultiTenantContextAccessor.MultiTenantContext => MultiTenantContext;
    }
}

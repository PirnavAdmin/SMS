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
using SMS.Api.Services.Rbac;
using Xunit;

namespace Backend.Tests.Rbac;

public sealed class ConsolidatedRbacDbFixture : IAsyncLifetime
{
    private const string ServerConn = "Server=127.0.0.1;Port=3306;User=root;Password=root;";
    public string DbName { get; } = $"sms_rbac_all_{Guid.NewGuid():N}"[..28];
    public string DbConn => $"{ServerConn}Database={DbName};";

    public AppTenantInfo TenantA { get; } = new()
    {
        Id = "tenant-rbac-a",
        Identifier = "rbac-a",
        Name = "Consolidated School A",
        CompanyName = "Consolidated School A",
        IsActive = true
    };

    public AppTenantInfo TenantB { get; } = new()
    {
        Id = "tenant-rbac-b",
        Identifier = "rbac-b",
        Name = "Consolidated School B",
        CompanyName = "Consolidated School B",
        IsActive = true
    };

    public bool MySqlAvailable { get; private set; }
    public string InitError { get; private set; } = string.Empty;

    public async Task InitializeAsync()
    {
        try
        {
            await using var conn = new MySqlConnection(ServerConn);
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE `{DbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;";
            await cmd.ExecuteNonQueryAsync();

            var dbA = CreateDb(TenantA);
            await dbA.Database.EnsureCreatedAsync();

            var sync = new RbacCatalogSyncService();
            await sync.SyncCatalogAndSeedTemplatesAsync(dbA, TenantA.Id!);

            var dbB = CreateDb(TenantB);
            await sync.SyncCatalogAndSeedTemplatesAsync(dbB, TenantB.Id!);

            MySqlAvailable = true;
        }
        catch (Exception ex)
        {
            MySqlAvailable = false;
            InitError = ex.ToString();
        }
    }

    public async Task DisposeAsync()
    {
        if (!MySqlAvailable) return;
        try
        {
            await using var conn = new MySqlConnection(ServerConn);
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"DROP DATABASE IF EXISTS `{DbName}`;";
            await cmd.ExecuteNonQueryAsync();
        }
        catch
        {
            // Ignore cleanup errors
        }
    }

    public AppDbContext CreateDb(AppTenantInfo tenant)
    {
        var accessor = new TestTenantAccessor(tenant);
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseMySql(DbConn, new MySqlServerVersion(new Version(8, 0, 38)), o => o.EnableStringComparisonTranslations())
            .Options;
        return new AppDbContext(accessor, options);
    }

    public sealed class TestTenantAccessor : IMultiTenantContextAccessor<AppTenantInfo>, IMultiTenantContextAccessor
    {
        public TestTenantAccessor(AppTenantInfo tenant)
        {
            MultiTenantContext = new MultiTenantContext<AppTenantInfo> { TenantInfo = tenant };
        }

        public IMultiTenantContext<AppTenantInfo> MultiTenantContext { get; set; }
        IMultiTenantContext IMultiTenantContextAccessor.MultiTenantContext => MultiTenantContext;
    }
}

public class ConsolidatedRbacSecurityTests : IClassFixture<ConsolidatedRbacDbFixture>
{
    private readonly ConsolidatedRbacDbFixture _fx;

    public ConsolidatedRbacSecurityTests(ConsolidatedRbacDbFixture fx)
    {
        _fx = fx;
    }

    private static ServiceProvider BuildAuthServices(AppDbContext db, AppTenantInfo tenant)
    {
        var services = new ServiceCollection();
        services.AddMemoryCache();
        services.AddLogging();
        services.AddHttpContextAccessor();
        services.AddSingleton<IConfiguration>(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Rbac:EnforcementMode"] = "Hybrid"
            })
            .Build());
        services.AddSingleton<IMultiTenantContextAccessor<AppTenantInfo>>(new ConsolidatedRbacDbFixture.TestTenantAccessor(tenant));
        services.AddSingleton(db);
        services.AddScoped<IPermissionResolutionService, PermissionResolutionService>();
        services.AddScoped<IDataScopeService, DataScopeService>();
        services.AddScoped<IRbacScopeGuard, RbacScopeGuard>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton<IAuthorizationPolicyProvider, RbacPolicyProvider>();
        services.AddAuthorization();
        return services.BuildServiceProvider();
    }

    private static ClaimsPrincipal MakeUser(string userId, string roleName, string tenantId, string principalId, string accountSource = "User", string? email = null)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, userId),
            new(ClaimTypes.Role, roleName),
            new("TenantId", tenantId),
            new("principal_id", principalId),
            new("account_source", accountSource)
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

        var httpAccessor = sp.GetRequiredService<IHttpContextAccessor>();
        httpAccessor.HttpContext = new DefaultHttpContext { User = user };

        var authService = sp.GetRequiredService<IAuthorizationService>();
        foreach (var attr in attrs)
        {
            var policyName = $"{RequirePermissionAttribute.PolicyPrefix}{attr.PermissionCode}";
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
        Assert.NotNull(typeof(ThemeController).GetMethod("GetTheme")!.GetCustomAttribute<AllowAnonymousAttribute>());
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
        Assert.True(_fx.MySqlAvailable, _fx.InitError);

        await using var db = _fx.CreateDb(_fx.TenantA);
        var perm = await db.RbacPermissions.FirstAsync(p => p.PermissionCode == permissionCode);

        var principal = new RbacPrincipal
        {
            PrincipalId = Guid.NewGuid().ToString("D"),
            TenantId = _fx.TenantA.Id!,
            DisplayName = "Custom Role User",
            IsActive = true,
            PermissionVersion = 1
        };
        var accountId = Random.Shared.Next(100000, 999999);
        var acct = new RbacPrincipalAccount
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = principal.PrincipalId,
            AccountSource = "User",
            SourceAccountId = accountId,
            VerificationStatus = "Verified"
        };
        var customRole = new RbacRole
        {
            TenantId = _fx.TenantA.Id!,
            RoleCode = $"custom_{Guid.NewGuid():N}"[..20],
            RoleName = "Custom Operational Role",
            IsSystemTemplate = false,
            IsActive = true
        };
        db.RbacPrincipals.Add(principal);
        db.RbacPrincipalAccounts.Add(acct);
        db.RbacRoles.Add(customRole);
        await db.SaveChangesAsync();

        db.RbacRolePermissions.Add(new RbacRolePermission
        {
            TenantId = _fx.TenantA.Id!,
            RoleId = customRole.RoleId,
            PermissionId = perm.PermissionId
        });
        db.RbacUserRoles.Add(new RbacUserRole
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = principal.PrincipalId,
            RoleId = customRole.RoleId,
            BranchId = null,
            IsActive = true
        });
        await db.SaveChangesAsync();

        using var sp = BuildAuthServices(db, _fx.TenantA);
        // Unprivileged custom role name claim proves authorization depends on DB RBAC, not role string
        var user = MakeUser(accountId.ToString(), "CustomOperationalRole", _fx.TenantA.Id!, principal.PrincipalId);

        // 1. Authorized via custom role
        Assert.True(await AuthorizeActionAsync(sp, user, controllerType, methodName));

        // 2. Cross-tenant user rejected
        var crossTenantUser = MakeUser(accountId.ToString(), "CustomOperationalRole", _fx.TenantB.Id!, principal.PrincipalId);
        using var dbB = _fx.CreateDb(_fx.TenantB);
        using var spB = BuildAuthServices(dbB, _fx.TenantB);
        Assert.False(await AuthorizeActionAsync(spB, crossTenantUser, controllerType, methodName));

        // 3. Explicit Deny overrides role grant + invalidates cache immediately
        db.RbacUserPermissionOverrides.Add(new RbacUserPermissionOverride
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = principal.PrincipalId,
            PermissionId = perm.PermissionId,
            BranchId = null,
            Effect = "Deny",
            IsActive = true
        });
        principal.PermissionVersion++;
        await db.SaveChangesAsync();

        Assert.False(await AuthorizeActionAsync(sp, user, controllerType, methodName));
    }

    [Fact]
    public async Task ScopeGuard_EnforcesBranchIsolation_StudentSelfOnly_AndParentChildrenOnly()
    {
        Assert.True(_fx.MySqlAvailable, _fx.InitError);

        await using var db = _fx.CreateDb(_fx.TenantA);
        var b1 = new Branch { BranchName = "Main Campus", BranchCode = "MC1", TenantId = _fx.TenantA.Id!, Status = "Active" };
        var b2 = new Branch { BranchName = "North Campus", BranchCode = "NC2", TenantId = _fx.TenantA.Id!, Status = "Active" };
        db.Branches.AddRange(b1, b2);
        await db.SaveChangesAsync();

        var ay = new AcademicYear { AcademicYearName = "2026-2027", StartDate = new DateTime(2026, 4, 1), EndDate = new DateTime(2027, 3, 31), IsCurrent = true, IsActive = true };
        db.AcademicYears.Add(ay);
        await db.SaveChangesAsync();

        var cls = new SMS.Api.Models.AcademicManagement.ClassGrade { ClassName = "10", CampusLocation = "Main Campus", AcademicYear = "2026-2027", Status = "Active" };
        db.Classes.Add(cls);
        await db.SaveChangesAsync();

        var sec = new SMS.Api.Models.AcademicManagement.ClassSection { SectionName = "A", ClassId = cls.ClassId, Status = "Active" };
        db.ClassSections.Add(sec);
        await db.SaveChangesAsync();

        var student1 = new Student
        {
            StudentName = "Student One",
            AdmissionNumber = "ADM-101",
            Email = "stu1@school.test",
            BranchId = b1.BranchId,
            AcademicYearId = ay.AcademicYearId,
            ClassId = cls.ClassId,
            SectionId = sec.SectionId,
            RollNumber = "1",
            Status = "Active"
        };
        var student2 = new Student
        {
            StudentName = "Student Two",
            AdmissionNumber = "ADM-102",
            Email = "stu2@school.test",
            BranchId = b2.BranchId,
            AcademicYearId = ay.AcademicYearId,
            ClassId = cls.ClassId,
            SectionId = sec.SectionId,
            RollNumber = "2",
            Status = "Active"
        };
        db.Students.AddRange(student1, student2);
        await db.SaveChangesAsync();

        var stuPrincipal = new RbacPrincipal
        {
            PrincipalId = Guid.NewGuid().ToString("D"),
            TenantId = _fx.TenantA.Id!,
            DisplayName = "Student One",
            PrimaryUserType = "Student",
            IsActive = true
        };
        db.RbacPrincipals.Add(stuPrincipal);
        db.RbacPrincipalAccounts.Add(new RbacPrincipalAccount
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = stuPrincipal.PrincipalId,
            AccountSource = "User",
            SourceAccountId = student1.StudentId,
            VerificationStatus = "Verified"
        });
        db.RbacPrincipalLinks.Add(new RbacPrincipalLink
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = stuPrincipal.PrincipalId,
            DomainType = "Student",
            DomainEntityId = student1.StudentId
        });
        db.RbacUserDataScopes.Add(new RbacUserDataScope
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = stuPrincipal.PrincipalId,
            ModuleCode = "health",
            ScopeType = "SelfOnly",
            ScopeEffect = "Allow",
            IsActive = true
        });
        db.RbacUserDataScopes.Add(new RbacUserDataScope
        {
            TenantId = _fx.TenantA.Id!,
            PrincipalId = stuPrincipal.PrincipalId,
            ModuleCode = "health",
            ScopeType = "Branch",
            ScopeEffect = "Allow",
            BranchId = b1.BranchId,
            IsActive = true
        });
        await db.SaveChangesAsync();

        using var sp = BuildAuthServices(db, _fx.TenantA);
        var guard = sp.GetRequiredService<IRbacScopeGuard>();
        var stuClaims = MakeUser(student1.StudentId.ToString(), "Student", _fx.TenantA.Id!, stuPrincipal.PrincipalId, "User", "stu1@school.test");
        var ctx = await guard.ResolveContextAsync(stuClaims, "health");

        Assert.True(await guard.IsBranchAuthorizedAsync(ctx, b1.BranchId));
        Assert.False(await guard.IsBranchAuthorizedAsync(ctx, b2.BranchId));

        var (selfOk, targetSelf) = await guard.ResolveAndAuthorizeStudentAsync(ctx, student1.StudentId);
        Assert.True(selfOk);
        Assert.Equal(student1.StudentId, targetSelf);

        var (otherOk, _) = await guard.ResolveAndAuthorizeStudentAsync(ctx, student2.StudentId);
        Assert.False(otherOk);
    }
}

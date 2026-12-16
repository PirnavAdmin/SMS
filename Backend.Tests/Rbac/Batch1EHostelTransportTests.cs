using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Authentication;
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
using SMS.Api.Controllers.Auth;
using SMS.Api.Controllers.Transport;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Models.Rbac;
using SMS.Api.Repositories.Implementations;
using SMS.Api.Services.Implementations;
using SMS.Api.Services.Rbac;
using Xunit;

namespace Backend.Tests.Rbac;

public class Batch1EHostelTransportTests : IAsyncLifetime
{
    private const string ServerConn = "Server=127.0.0.1;Port=3306;User=root;Password=root;";
    private readonly string _dbName = $"sms_rbac_b1e_{Guid.NewGuid():N}"[..28];
    private string DbConn => $"{ServerConn}Database={_dbName};";

    private readonly AppTenantInfo _tenantA = new()
    {
        Id = "tenant-b1e-a",
        Identifier = "b1e-a",
        Name = "Batch1E School A",
        CompanyName = "Batch1E School A",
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
            _mysqlAvailable = true;

            await using var db = CreateDbContext(_tenantA);
            await db.Database.EnsureCreatedAsync();
        }
        catch (Exception ex)
        {
            _initError = ex.ToString();
            _mysqlAvailable = false;
        }
    }

    public async Task DisposeAsync()
    {
        if (!_mysqlAvailable) return;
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

    private sealed class TestTenantAccessor : IMultiTenantContextAccessor<AppTenantInfo>, IMultiTenantContextAccessor
    {
        public TestTenantAccessor(AppTenantInfo tenant)
        {
            MultiTenantContext = new MultiTenantContext<AppTenantInfo> { TenantInfo = tenant };
        }

        public IMultiTenantContext<AppTenantInfo> MultiTenantContext { get; set; }
        IMultiTenantContext IMultiTenantContextAccessor.MultiTenantContext => MultiTenantContext;
    }

    private AppDbContext CreateDbContext(AppTenantInfo tenant)
    {
        var opts = new DbContextOptionsBuilder<AppDbContext>()
            .UseMySql(DbConn, new MySqlServerVersion(new Version(8, 0, 38)), o => o.EnableStringComparisonTranslations())
            .Options;
        return new AppDbContext(new TestTenantAccessor(tenant), opts);
    }

    private static IConfiguration BuildHybridConfig() =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Rbac:EnforcementMode"] = "Hybrid"
            })
            .Build();

    private static ClaimsPrincipal BuildPrincipal(string tenantId, string principalId, int accountId, string roleClaim = "Staff", string accountSource = "User")
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, accountId.ToString()),
            new("TenantId", tenantId),
            new("principal_id", principalId),
            new("account_source", accountSource),
            new(ClaimTypes.Role, roleClaim)
        };
        return new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"));
    }

    [Fact]
    public void Batch1E_01_AllHostelAndTransportControllers_UseValidCatalogPermissionsWithoutHardcodedRoles()
    {
        var catalogCodes = PermissionCatalogDefinition.All.Select(p => p.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var controllerTypes = new[]
        {
            typeof(HostelController),
            typeof(HostelsController),
            typeof(StudentHostelController),
            typeof(StudentTransportController),
            typeof(TransportDashboardController),
            typeof(TransportOperationsController),
            typeof(TransportRoutesController),
            typeof(PickupPointController),
            typeof(TransportVehicleController),
            typeof(TransportDriverController),
            typeof(TransportAttendantController),
            typeof(TransportVehicleAssignmentController),
            typeof(StudentTransportAssignmentController),
            typeof(VehicleMaintenanceController),
            typeof(TransportLookupsController),
            typeof(TransportReportController)
        };

        var httpAttrTypes = new[]
        {
            typeof(HttpGetAttribute),
            typeof(HttpPostAttribute),
            typeof(HttpPutAttribute),
            typeof(HttpPatchAttribute),
            typeof(HttpDeleteAttribute)
        };

        foreach (var ctrl in controllerTypes)
        {
            var classAuth = ctrl.GetCustomAttributes<AuthorizeAttribute>(inherit: true).ToList();
            Assert.DoesNotContain(classAuth, a => !string.IsNullOrWhiteSpace(a.Roles));

            var actions = ctrl.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly)
                .Where(m => httpAttrTypes.Any(ht => m.GetCustomAttributes(ht, inherit: false).Any()))
                .ToList();

            Assert.NotEmpty(actions);

            foreach (var action in actions)
            {
                var authAttrs = action.GetCustomAttributes<AuthorizeAttribute>(inherit: false).ToList();
                Assert.DoesNotContain(authAttrs, a => !string.IsNullOrWhiteSpace(a.Roles));

                var reqPerms = action.GetCustomAttributes<RequirePermissionAttribute>(inherit: false).ToList();
                var isDynamicOutpass = ctrl == typeof(HostelController) &&
                    action.Name == nameof(HostelController.UpdateOutpassStatus);

                Assert.True(reqPerms.Count > 0 || isDynamicOutpass,
                    $"{ctrl.Name}.{action.Name} is missing [RequirePermission]");

                foreach (var req in reqPerms)
                {
                    Assert.DoesNotContain("*", req.PermissionCode);
                    Assert.Contains(req.PermissionCode, catalogCodes);
                }
            }
        }
    }

    [Fact]
    public async Task Batch1E_02_Hostel_WardenAssignmentScope_AdminSeparation_And_Revocation()
    {
        Assert.True(_mysqlAvailable, _initError);

        await using var db = CreateDbContext(_tenantA);
        var sync = new RbacCatalogSyncService();
        await sync.SyncCatalogAndSeedTemplatesAsync(db, _tenantA.Id!);

        db.Branches.Add(new Branch { BranchId = 1, TenantId = _tenantA.Id!, BranchName = "Main Campus", BranchCode = "MAIN", Status = "Active" });
        db.HostelBlocks.AddRange(
            new HostelBlock { HostelId = 1, HostelName = "Block A", HostelType = "Boys", Status = "Active" },
            new HostelBlock { HostelId = 2, HostelName = "Block B", HostelType = "Girls", Status = "Active" }
        );
        var wardenRow = new HostelWarden { WardenId = 10, HostelId = 1, WardenName = "Warden A" };
        db.HostelWardens.Add(wardenRow);

        var adminRole = await db.RbacRoles.FirstAsync(r => r.TenantId == _tenantA.Id! && r.RoleCode == "institution_admin");
        var wardenRole = await db.RbacRoles.FirstAsync(r => r.TenantId == _tenantA.Id! && r.RoleCode == "hostel_warden");

        db.RbacPrincipals.AddRange(
            new RbacPrincipal { PrincipalId = "pr-inst-admin", TenantId = _tenantA.Id!, DisplayName = "Inst Admin", PrimaryUserType = "Admin", IsActive = true },
            new RbacPrincipal { PrincipalId = "pr-warden-a", TenantId = _tenantA.Id!, DisplayName = "Warden A", PrimaryUserType = "Warden", IsActive = true }
        );
        db.RbacPrincipalAccounts.AddRange(
            new RbacPrincipalAccount { TenantId = _tenantA.Id!, PrincipalId = "pr-inst-admin", AccountSource = "Admin", SourceAccountId = 1001, VerificationStatus = "Verified" },
            new RbacPrincipalAccount { TenantId = _tenantA.Id!, PrincipalId = "pr-warden-a", AccountSource = "User", SourceAccountId = 1002, VerificationStatus = "Verified" }
        );
        db.RbacPrincipalLinks.Add(new RbacPrincipalLink { TenantId = _tenantA.Id!, PrincipalId = "pr-warden-a", DomainType = "HostelWarden", DomainEntityId = 10 });
        db.RbacUserRoles.AddRange(
            new RbacUserRole { TenantId = _tenantA.Id!, PrincipalId = "pr-inst-admin", RoleId = adminRole.RoleId, IsActive = true },
            new RbacUserRole { TenantId = _tenantA.Id!, PrincipalId = "pr-warden-a", RoleId = wardenRole.RoleId, IsActive = true }
        );
        db.RbacUserDataScopes.AddRange(
            new RbacUserDataScope { TenantId = _tenantA.Id!, PrincipalId = "pr-inst-admin", ScopeType = "AllBranches", ScopeEffect = "Allow", IsActive = true },
            new RbacUserDataScope { TenantId = _tenantA.Id!, PrincipalId = "pr-warden-a", ScopeType = "Branch", ScopeEffect = "Allow", BranchId = 1, IsActive = true }
        );
        await db.SaveChangesAsync();

        var accessor = new TestTenantAccessor(_tenantA);
        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(BuildHybridConfig());
        services.AddMemoryCache();
        var httpAccessor = new HttpContextAccessor();
        services.AddSingleton<IHttpContextAccessor>(httpAccessor);
        services.AddSingleton<IMultiTenantContextAccessor<AppTenantInfo>>(accessor);
        services.AddSingleton<IMultiTenantContextAccessor>(accessor);
        services.AddSingleton(db);
        services.AddScoped<IPermissionResolutionService, PermissionResolutionService>();
        services.AddScoped<IDataScopeService, DataScopeService>();
        services.AddScoped<IRbacScopeGuard, RbacScopeGuard>();
        services.AddSingleton<IAuthorizationPolicyProvider, RbacPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddLogging();
        services.AddSingleton<IAuthenticationService, StubAuthService>();
        services.AddAuthorization();
        using var sp = services.BuildServiceProvider();

        var authMiddleware = new AuthorizationMiddleware(
            nextCtx => { nextCtx.Response.StatusCode = StatusCodes.Status200OK; return Task.CompletedTask; },
            sp.GetRequiredService<IAuthorizationPolicyProvider>(),
            sp);

        async Task<int> InvokeAsync(MethodInfo method, ClaimsPrincipal? user)
        {
            using var scope = sp.CreateScope();
            var ctx = new DefaultHttpContext { RequestServices = scope.ServiceProvider };
            if (user != null) ctx.User = user;
            ctx.SetEndpoint(new Endpoint(_ => Task.CompletedTask, new EndpointMetadataCollection(method.GetCustomAttributes(inherit: true).ToArray()), method.Name));
            httpAccessor.HttpContext = ctx;
            await authMiddleware.Invoke(ctx);
            return ctx.Response.StatusCode;
        }

        var adminUser = BuildPrincipal(_tenantA.Id!, "pr-inst-admin", 1001, "Admin", "Admin");
        var wardenUser = BuildPrincipal(_tenantA.Id!, "pr-warden-a", 1002, "Hostel Warden");

        // Institution Admin CANNOT perform Warden-only roll_call.create (Batch 0 separation)
        var rollCallMethod = typeof(HostelsController).GetMethod(nameof(HostelsController.SaveNightAttendanceRollCall))!;
        Assert.Equal(StatusCodes.Status401Unauthorized, await InvokeAsync(rollCallMethod, null));
        Assert.Equal(StatusCodes.Status403Forbidden, await InvokeAsync(rollCallMethod, adminUser));
        Assert.Equal(StatusCodes.Status200OK, await InvokeAsync(rollCallMethod, wardenUser));

        // Warden resource scope: Block 1 allowed, Block 2 denied, zero mutations on 403
        using var scope2 = sp.CreateScope();
        var guard = scope2.ServiceProvider.GetRequiredService<IRbacScopeGuard>();
        var wardenCtx = await guard.ResolveContextAsync(wardenUser, "hostel");
        Assert.True(await guard.IsHostelResourceAuthorizedAsync(wardenCtx, 1));
        Assert.False(await guard.IsHostelResourceAuthorizedAsync(wardenCtx, 2));

        var hostelService = new HostelService(new HostelRepository(db), new SchoolRepository(db), db);
        var hostelsCtrl = new HostelsController(hostelService, guard)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = wardenUser } }
        };
        Assert.IsType<OkObjectResult>(await hostelsCtrl.GetHostelBlockById(1));
        Assert.IsType<ForbidResult>(await hostelsCtrl.GetHostelBlockById(2));
        Assert.IsType<ForbidResult>(await hostelsCtrl.UpdateHostelBlock(2, new CreateHostelBlockDto { HostelName = "Hacked B" }));
        Assert.Equal("Block B", (await db.HostelBlocks.AsNoTracking().FirstAsync(h => h.HostelId == 2)).HostelName);

        // Removing warden assignment immediately fails closed on Block 1
        db.HostelWardens.Remove(wardenRow);
        await db.SaveChangesAsync();
        var wardenCtxAfter = await guard.ResolveContextAsync(wardenUser, "hostel");
        Assert.False(await guard.IsHostelResourceAuthorizedAsync(wardenCtxAfter, 1));
        Assert.IsType<ForbidResult>(await hostelsCtrl.GetHostelBlockById(1));
    }

    [Fact]
    public async Task Batch1E_03_Transport_DriverAttendantScope_GpsFiltering_And_StudentParentOwnership()
    {
        Assert.True(_mysqlAvailable, _initError);

        await using var db = CreateDbContext(_tenantA);
        var sync = new RbacCatalogSyncService();
        await sync.SyncCatalogAndSeedTemplatesAsync(db, _tenantA.Id!);

        db.Branches.Add(new Branch { BranchId = 1, TenantId = _tenantA.Id!, BranchName = "Main Campus", BranchCode = "MAIN", Status = "Active" });
        db.AcademicYears.Add(new AcademicYear { AcademicYearId = 1, AcademicYearName = "2026-2027", StartDate = new DateTime(2026, 4, 1), EndDate = new DateTime(2027, 3, 31), IsCurrent = true, IsActive = true });
        db.Classes.Add(new ClassGrade { ClassId = 1, ClassName = "Grade 8", CampusLocation = "Main Campus", AcademicYear = "2026-2027", Status = "Active" });
        db.ClassSections.Add(new ClassSection { SectionId = 1, SectionName = "A", ClassId = 1, Status = "Active" });
        db.Students.AddRange(
            new Student { StudentId = 501, BranchId = 1, AcademicYearId = 1, ClassId = 1, SectionId = 1, StudentName = "Stu 501", AdmissionNumber = "ADM-501", RollNumber = "1", Status = "Active" },
            new Student { StudentId = 502, BranchId = 1, AcademicYearId = 1, ClassId = 1, SectionId = 1, StudentName = "Stu 502", AdmissionNumber = "ADM-502", RollNumber = "2", Status = "Active" }
        );
        db.Users.Add(new User { UserId = 601, TenantId = _tenantA.Id!, FullName = "Parent 601", Email = "p601@test.com", PasswordHash = "h", Role = "Parent" });
        var mapping = new ParentStudentMapping { ParentUserId = 601, StudentId = 501, Status = "Active" };
        db.ParentStudentMappings.Add(mapping);

        db.TransportVehicles.AddRange(
            new TransportVehicle { VehicleId = 101, VehicleNumber = "BUS-101", RegistrationNumber = "KA01-101", VehicleType = "Bus", Capacity = 40 },
            new TransportVehicle { VehicleId = 102, VehicleNumber = "BUS-102", RegistrationNumber = "KA01-102", VehicleType = "Bus", Capacity = 40 }
        );
        db.TransportRoutes.AddRange(
            new TransportRoute { RouteId = 201, RouteName = "Route North", RouteCode = "RT-N" },
            new TransportRoute { RouteId = 202, RouteName = "Route South", RouteCode = "RT-S" }
        );
        db.TransportDrivers.Add(new TransportDriver { DriverId = 301, DriverName = "Driver A", LicenceNumber = "DL-301", AssignedVehicleId = 101 });
        db.TransportAttendants.Add(new TransportAttendant { AttendantId = 401, AttendantName = "Attendant A", MobileNumber = "9000000002" });
        var vehAssign = new TransportVehicleAssignment { AssignmentId = 701, RouteId = 201, VehicleId = 101, DriverId = 301, AttendantId = 401, Status = true, IsDeleted = false };
        db.TransportVehicleAssignments.Add(vehAssign);

        var driverRole = await db.RbacRoles.FirstAsync(r => r.TenantId == _tenantA.Id! && r.RoleCode == "driver");
        db.RbacPrincipals.AddRange(
            new RbacPrincipal { PrincipalId = "pr-driver-301", TenantId = _tenantA.Id!, DisplayName = "Driver A", PrimaryUserType = "Driver", IsActive = true },
            new RbacPrincipal { PrincipalId = "pr-attendant-401", TenantId = _tenantA.Id!, DisplayName = "Attendant A", PrimaryUserType = "Staff", IsActive = true },
            new RbacPrincipal { PrincipalId = "pr-parent-601", TenantId = _tenantA.Id!, DisplayName = "Parent 601", PrimaryUserType = "Parent", IsActive = true },
            new RbacPrincipal { PrincipalId = "pr-stu-501", TenantId = _tenantA.Id!, DisplayName = "Stu 501", PrimaryUserType = "Student", IsActive = true }
        );
        db.RbacPrincipalAccounts.AddRange(
            new RbacPrincipalAccount { TenantId = _tenantA.Id!, PrincipalId = "pr-driver-301", AccountSource = "User", SourceAccountId = 1101, VerificationStatus = "Verified" },
            new RbacPrincipalAccount { TenantId = _tenantA.Id!, PrincipalId = "pr-attendant-401", AccountSource = "User", SourceAccountId = 1102, VerificationStatus = "Verified" },
            new RbacPrincipalAccount { TenantId = _tenantA.Id!, PrincipalId = "pr-parent-601", AccountSource = "User", SourceAccountId = 601, VerificationStatus = "Verified" },
            new RbacPrincipalAccount { TenantId = _tenantA.Id!, PrincipalId = "pr-stu-501", AccountSource = "User", SourceAccountId = 1103, VerificationStatus = "Verified" }
        );
        db.RbacPrincipalLinks.AddRange(
            new RbacPrincipalLink { TenantId = _tenantA.Id!, PrincipalId = "pr-driver-301", DomainType = "TransportDriver", DomainEntityId = 301 },
            new RbacPrincipalLink { TenantId = _tenantA.Id!, PrincipalId = "pr-attendant-401", DomainType = "TransportAttendant", DomainEntityId = 401 },
            new RbacPrincipalLink { TenantId = _tenantA.Id!, PrincipalId = "pr-stu-501", DomainType = "Student", DomainEntityId = 501 }
        );
        db.RbacUserRoles.Add(new RbacUserRole { TenantId = _tenantA.Id!, PrincipalId = "pr-driver-301", RoleId = driverRole.RoleId, IsActive = true });
        db.RbacUserDataScopes.AddRange(
            new RbacUserDataScope { TenantId = _tenantA.Id!, PrincipalId = "pr-driver-301", ScopeType = "Branch", ScopeEffect = "Allow", BranchId = 1, IsActive = true },
            new RbacUserDataScope { TenantId = _tenantA.Id!, PrincipalId = "pr-attendant-401", ScopeType = "Branch", ScopeEffect = "Allow", BranchId = 1, IsActive = true },
            new RbacUserDataScope { TenantId = _tenantA.Id!, PrincipalId = "pr-parent-601", ScopeType = "ChildrenOnly", ScopeEffect = "Allow", IsActive = true },
            new RbacUserDataScope { TenantId = _tenantA.Id!, PrincipalId = "pr-stu-501", ScopeType = "SelfOnly", ScopeEffect = "Allow", IsActive = true }
        );
        await db.SaveChangesAsync();

        using var cache = new MemoryCache(new MemoryCacheOptions());
        var accessor = new TestTenantAccessor(_tenantA);
        var dataScope = new DataScopeService(db);
        var permService = new PermissionResolutionService(db, cache, dataScope);
        var guard = new RbacScopeGuard(db, accessor, permService, dataScope);

        var driverUser = BuildPrincipal(_tenantA.Id!, "pr-driver-301", 1101, "Driver");
        var attendantUser = BuildPrincipal(_tenantA.Id!, "pr-attendant-401", 1102, "Staff");
        var parentUser = BuildPrincipal(_tenantA.Id!, "pr-parent-601", 601, "Parent");
        var stuUser = BuildPrincipal(_tenantA.Id!, "pr-stu-501", 1103, "Student");

        // 1. Driver & Attendant assignment-based scope
        var driverCtx = await guard.ResolveContextAsync(driverUser, "transport");
        Assert.True(await guard.IsTransportRouteAuthorizedAsync(driverCtx, 201));
        Assert.False(await guard.IsTransportRouteAuthorizedAsync(driverCtx, 202));
        Assert.True(await guard.IsTransportVehicleAuthorizedAsync(driverCtx, 101));
        Assert.False(await guard.IsTransportVehicleAuthorizedAsync(driverCtx, 102));

        var attCtx = await guard.ResolveContextAsync(attendantUser, "transport");
        Assert.True(await guard.IsTransportRouteAuthorizedAsync(attCtx, 201));
        Assert.False(await guard.IsTransportRouteAuthorizedAsync(attCtx, 202));

        // GPS tracking returns ONLY assigned Vehicle 101 for Driver A
        var opsCtrl = new TransportOperationsController(db, null!, guard)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = driverUser } }
        };
        var gpsRes = Assert.IsType<OkObjectResult>(await opsCtrl.GetGpsTracking(null));
        var gpsData = (IEnumerable<SMS.Api.Dtos.Transport.Operations.GpsVehicleTrackingDto>)gpsRes.Value!.GetType().GetProperty("data")!.GetValue(gpsRes.Value)!;
        var gpsList = gpsData.ToList();
        Assert.Single(gpsList);
        Assert.Equal(101, gpsList[0].VehicleId);

        // Revoking vehicle assignment immediately denies Attendant A
        vehAssign.Status = false;
        await db.SaveChangesAsync();
        var attCtxAfter = await guard.ResolveContextAsync(attendantUser, "transport");
        Assert.False(await guard.IsTransportRouteAuthorizedAsync(attCtxAfter, 201));

        // 2. Student SelfOnly & Parent ChildrenOnly on StudentHostelController & StudentTransportController
        var stuHostelCtrl = new StudentHostelController(new StudentHostelService(db), guard)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = stuUser } }
        };
        Assert.IsType<OkObjectResult>(await stuHostelCtrl.GetStudentHostelDetails(501));
        Assert.IsType<ForbidResult>(await stuHostelCtrl.GetStudentHostelDetails(502));

        var stuTransCtrl = new StudentTransportController(new StudentTransportService(db), guard)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = parentUser } }
        };
        Assert.IsType<OkObjectResult>(await stuTransCtrl.GetStudentTransportDetails(501));
        Assert.IsType<ForbidResult>(await stuTransCtrl.GetStudentTransportDetails(502));

        // Revoking ParentStudentMapping denies linked child 501
        mapping.Status = "Inactive";
        await db.SaveChangesAsync();
        Assert.IsType<ForbidResult>(await stuTransCtrl.GetStudentTransportDetails(501));
    }

    private sealed class StubAuthService : IAuthenticationService
    {
        public Task<AuthenticateResult> AuthenticateAsync(HttpContext context, string? scheme)
            => Task.FromResult(AuthenticateResult.NoResult());

        public Task ChallengeAsync(HttpContext context, string? scheme, AuthenticationProperties? properties)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        }

        public Task ForbidAsync(HttpContext context, string? scheme, AuthenticationProperties? properties)
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        }

        public Task SignInAsync(HttpContext context, string? scheme, ClaimsPrincipal principal, AuthenticationProperties? properties)
            => Task.CompletedTask;

        public Task SignOutAsync(HttpContext context, string? scheme, AuthenticationProperties? properties)
            => Task.CompletedTask;
    }
}

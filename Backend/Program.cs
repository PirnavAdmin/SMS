using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using SMS.Api.Data;
using SMS.Api.Middleware;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Repositories.Interfaces;
using SMS.Api.Services.Implementations;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Interfaces.StaffManagement;
using SMS.Api.Services.Implementations.StaffManagement;
using SMS.Api.Repositories.Implementations;
using SMS.Api.Repositories.Interfaces.Examination;
using SMS.Api.Repositories.Implementations.Examination;
using SMS.Api.Services.Interfaces.Examination;
using SMS.Api.Services.Implementations.Examination;
using SMS.Api.Services.Implementations.AcademicManagement;
using SMS.Api.Services.Ai;
using SMS.Api.Services.Ai.Interfaces;
using SMS.Api.Services.Ai.Knowledge;
using SMS.Api.Services.Ai.Providers;
using SMS.Api.Services.Ai.Tools;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 52428800; // 50 MB for document uploads
});

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod()
              .WithExposedHeaders("Content-Disposition", "X-Branch-Id", "X-Academic-Year-Id", "X-User-Role", "X-Tenant-ID");
    });
});

// =========================================================
// 1. DATABASE CONNECTION & MULTI-TENANCY CONFIGURATION
// =========================================================

var connectionString =
    builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "Connection string 'DefaultConnection' not found.");

// Tenant Provisioning & Dynamic Connection Resolution
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient("HealthS3");
builder.Services.AddScoped<SMS.Api.Services.Health.HealthSecurityFilter>();
if (string.Equals(builder.Configuration["HealthStorage:Provider"], "S3", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddScoped<SMS.Api.Services.Health.IMedicalFileStorage, SMS.Api.Services.Health.S3MedicalFileStorage>();
}
else
{
    builder.Services.AddScoped<SMS.Api.Services.Health.IMedicalFileStorage, SMS.Api.Services.Health.LocalMedicalFileStorage>();
}

builder.Services.AddSingleton<ITenantConnectionResolver, TenantConnectionResolver>();
builder.Services.AddSingleton<ITenantProvisioningQueue, TenantProvisioningQueue>();
builder.Services.AddScoped<ITenantDatabaseProvisioner, MySqlTenantDatabaseProvisioner>();
builder.Services.AddHostedService<TenantProvisioningWorker>();

// Tenant Store Database Context (Always Master Database)
builder.Services.AddDbContext<TenantStoreDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 0, 30)),
        mysqlOptions => mysqlOptions
            .EnableRetryOnFailure(
                maxRetryCount: 3,
                maxRetryDelay: TimeSpan.FromSeconds(5),
                errorNumbersToAdd: null)
            .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)));

// Finbuckle Multi-Tenant Configuration
builder.Services.AddMultiTenant<AppTenantInfo>()
    .WithHostStrategy("__tenant__.*")
    .WithHeaderStrategy("X-Tenant-ID")
    .WithEFCoreStore<TenantStoreDbContext, AppTenantInfo>();

builder.Services.AddDbContext<AppDbContext>((serviceProvider, options) =>
{
    var tenantAccessor = serviceProvider.GetService<Finbuckle.MultiTenant.Abstractions.IMultiTenantContextAccessor<AppTenantInfo>>();
    var connectionResolver = serviceProvider.GetRequiredService<ITenantConnectionResolver>();
    var effectiveConnStr = connectionResolver.ResolveRuntimeConnectionString(tenantAccessor?.MultiTenantContext?.TenantInfo);

    options.UseMySql(
        effectiveConnStr,
        new MySqlServerVersion(new Version(8, 0, 30)),
        mysqlOptions => mysqlOptions
            .EnableRetryOnFailure(
                maxRetryCount: 3,
                maxRetryDelay: TimeSpan.FromSeconds(5),
                errorNumbersToAdd: null)
            .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery));
});

// =========================================================
// 2. DEPENDENCY INJECTION
// =========================================================

builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IAdminRepository, AdminRepository>();
builder.Services.AddScoped<ISuperAdminRepository, SuperAdminRepository>();
builder.Services.AddScoped<ISuperAdminService, SuperAdminService>();
builder.Services.AddScoped<IOtpRepository, OtpRepository>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IOtpService, OtpService>();

// Parent Portal
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.Parent.IParentRepository, SMS.Api.Repositories.Implementations.Parent.ParentRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.Parent.IParentService, SMS.Api.Services.Implementations.Parent.ParentService>();

// Transport Route
builder.Services.AddScoped<ITransportRouteRepository,TransportRouteRepository>();

builder.Services.AddScoped<ITransportRouteService,TransportRouteService>();

// Pickup Point
builder.Services.AddScoped<IPickupPointRepository,PickupPointRepository>();

builder.Services.AddScoped<IPickupPointService,PickupPointService>();

// Transport Vehicle
builder.Services.AddScoped<ITransportVehicleRepository,TransportVehicleRepository>();

builder.Services.AddScoped<ITransportVehicleService,TransportVehicleService>();

// Transport Driver
builder.Services.AddScoped<ITransportDriverRepository,TransportDriverRepository>();

builder.Services.AddScoped<ITransportDriverService,TransportDriverService>();

// Transport Attendant
builder.Services.AddScoped<ITransportAttendantRepository,TransportAttendantRepository>();

builder.Services.AddScoped<ITransportAttendantService,TransportAttendantService>();

// Vehicle Assignment
builder.Services.AddScoped<ITransportVehicleAssignmentRepository,TransportVehicleAssignmentRepository>();

builder.Services.AddScoped<ITransportVehicleAssignmentService,TransportVehicleAssignmentService>();

// Student Transport Assignment
builder.Services.AddScoped<IStudentTransportAssignmentRepository,StudentTransportAssignmentRepository>();
builder.Services.AddScoped<IStudentTransportAssignmentService,StudentTransportAssignmentService>();
builder.Services.AddScoped<IStudentTransportService, StudentTransportService>();

// Vehicle Maintenance
builder.Services.AddScoped<IVehicleMaintenanceRepository,VehicleMaintenanceRepository>();

builder.Services.AddScoped<IVehicleMaintenanceService,VehicleMaintenanceService>();

// Examination New
builder.Services.AddScoped<IExamNewRepository, ExamNewRepository>();
builder.Services.AddScoped<IExamNewService, ExamNewService>();
builder.Services.AddScoped<IExamScheduleRepository, ExamScheduleRepository>();
builder.Services.AddScoped<IExamScheduleService, ExamScheduleService>();
builder.Services.AddScoped<IExamMarksEntryRepository, ExamMarksEntryRepository>();
builder.Services.AddScoped<IExamMarksEntryService, ExamMarksEntryService>();
builder.Services.AddScoped<IExamResultsReportsRepository, ExamResultsReportsRepository>();
builder.Services.AddScoped<IExamResultsReportsService, ExamResultsReportsService>();
builder.Services.AddScoped<IExamGradingScaleRepository, ExamGradingScaleRepository>();
builder.Services.AddScoped<IExamGradingScaleService, ExamGradingScaleService>();

// Transport Dashboard
builder.Services.AddScoped<ITransportDashboardRepository,TransportDashboardRepository>();

builder.Services.AddScoped<ITransportDashboardService,TransportDashboardService>();

// Transport Reports
builder.Services.AddScoped<ITransportReportRepository,TransportReportRepository>();

builder.Services.AddScoped<ITransportReportService,TransportReportService>();
// Teacher Student Attendance Entry
builder.Services.AddScoped<ITeacherStudentAttendanceRepository,TeacherStudentAttendanceRepository>();

builder.Services.AddScoped<ITeacherStudentAttendanceService,TeacherStudentAttendanceService>();

// Student Attendance Service and Repository
builder.Services.AddScoped<IStudentAttendanceRepository, StudentAttendanceRepository>();
builder.Services.AddScoped<IStudentAttendanceService, StudentAttendanceService>();


// Academic and School Management
builder.Services.AddScoped<ISchoolRepository, SchoolRepository>();

builder.Services.AddScoped<ISchoolService, SchoolService>();
builder.Services.AddScoped<IStaffService, StaffService>();
builder.Services.AddScoped<IEmailNotificationService, EmailNotificationService>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.Sports.ISportsIncidentNotificationService, SMS.Api.Services.Implementations.Sports.SportsIncidentNotificationService>();

// Transport Management
builder.Services.AddScoped<ITransportRepository, TransportRepository>();
builder.Services.AddScoped<ITransportService, TransportService>();

// Hostel ERP Module
builder.Services.AddScoped<IHostelRepository, HostelRepository>();
builder.Services.AddScoped<IHostelService, HostelService>();
builder.Services.AddScoped<IStudentHostelService, StudentHostelService>();

// Uniform Management Module
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.IUniformRepository, SMS.Api.Repositories.Implementations.UniformRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.IUniformService, SMS.Api.Services.Implementations.UniformService>();

// Finance Management Module
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.FinanceManagement.IFinanceRepository, SMS.Api.Repositories.Implementations.FinanceManagement.FinanceRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.FinanceManagement.IFinanceService, SMS.Api.Services.Implementations.FinanceManagement.FinanceService>();
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.FinanceManagement.IFeeCollectionRepository, SMS.Api.Repositories.Implementations.FinanceManagement.FeeCollectionRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.FinanceManagement.IFeeCollectionService, SMS.Api.Services.Implementations.FinanceManagement.FeeCollectionService>();
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.FinanceManagement.IFinanceMasterRepository, SMS.Api.Repositories.Implementations.FinanceManagement.FinanceMasterRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.FinanceManagement.IFinanceMasterService, SMS.Api.Services.Implementations.FinanceManagement.FinanceMasterService>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.IFeeService, SMS.Api.Services.Implementations.FeeService>();

// Class Timetable Module
builder.Services.AddScoped<ITimetableRepository, TimetableRepository>();
builder.Services.AddScoped<IAcademicYearService, AcademicYearService>();
builder.Services.AddScoped<ITimetableValidationService, TimetableValidationService>();
builder.Services.AddScoped<ITimetableIntegrityValidator, TimetableIntegrityValidator>();
builder.Services.AddScoped<ITimetableGenerationService, TimetableGenerationService>();
builder.Services.AddScoped<ITimetableService, TimetableService>();
builder.Services.AddScoped<ITeacherSubstitutionService, TeacherSubstitutionService>();

// Teacher Dashboard & Profile Module
builder.Services.AddScoped<ITeacherDashboardRepository, TeacherDashboardRepository>();
builder.Services.AddScoped<ITeacherDashboardService, TeacherDashboardService>();
builder.Services.AddScoped<ITeacherAttendanceRepository, TeacherAttendanceRepository>();
builder.Services.AddScoped<ITeacherAttendanceService, TeacherAttendanceService>();
builder.Services.AddScoped<ITeacherProfileRepository, TeacherProfileRepository>();
builder.Services.AddScoped<ITeacherProfileService, TeacherProfileService>();

// Faculty Development & Staff Training Module
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.IFacultyTrainingRepository, SMS.Api.Repositories.Implementations.FacultyTrainingRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.IFacultyTrainingService, SMS.Api.Services.Implementations.FacultyTrainingService>();

// Executive Dashboard Analytics Module
builder.Services.AddScoped<SMS.Api.Services.Interfaces.Dashboard.IDashboardService, SMS.Api.Services.Implementations.Dashboard.DashboardService>();

// Settings and School Branding Module
builder.Services.AddScoped<SMS.Api.Repositories.Interfaces.Settings.ISettingsRepository, SMS.Api.Repositories.Implementations.Settings.SettingsRepository>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.Settings.ISettingsService, SMS.Api.Services.Implementations.Settings.SettingsService>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.IBackupService, SMS.Api.Services.Implementations.BackupService>();
builder.Services.AddScoped<SMS.Api.Services.Interfaces.ILibraryService, SMS.Api.Services.Implementations.LibraryService>();

// =========================================================
// AI SCHOOL ERP ASSISTANT SERVICES & TOOLS [TEMPORARILY COMMENTED OUT]
// =========================================================
/*
builder.Services.AddHttpClient();
builder.Services.AddSingleton<IErpKnowledgeCatalog, ErpKnowledgeCatalog>();
builder.Services.AddSingleton<UniversalIntentEngine>();
builder.Services.AddScoped<DeterministicAiEngine>();
builder.Services.AddScoped<GeminiAiProvider>();

// 1. Student Management
builder.Services.AddScoped<IAiTool, StudentOverviewTool>();
builder.Services.AddScoped<IAiTool, StudentSearchTool>();
builder.Services.AddScoped<IAiTool, StudentDetailsTool>();

// 2. Parent Management
builder.Services.AddScoped<IAiTool, ParentChildrenProfileTool>();

// 3. Teacher and Staff Management
builder.Services.AddScoped<IAiTool, AdminStaffDirectoryTool>();

// 4. Admissions
builder.Services.AddScoped<IAiTool, AdmissionSummaryTool>();
builder.Services.AddScoped<IAiTool, AdmissionApplicationsTool>();

// 5. Academic Management
builder.Services.AddScoped<IAiTool, AdminClassesTool>();

// 6. Attendance
builder.Services.AddScoped<IAiTool, AttendanceDailySummaryTool>();
builder.Services.AddScoped<IAiTool, AttendanceClassSummaryTool>();

// 7. Finance & Fee Management
builder.Services.AddScoped<IAiTool, FeeStudentProfileTool>();
builder.Services.AddScoped<IAiTool, FeeCollectionStatsTool>();
builder.Services.AddScoped<IAiTool, FeeDefaultersTool>();
builder.Services.AddScoped<IAiTool, FeeCompareCollectionsTool>();

// 8. Transport Management
builder.Services.AddScoped<IAiTool, TransportFleetTool>();
builder.Services.AddScoped<IAiTool, TransportStudentAssignmentsTool>();

// 9. Hostel Management
builder.Services.AddScoped<IAiTool, HostelOccupancyOverviewTool>();
builder.Services.AddScoped<IAiTool, HostelRoomAvailabilityTool>();

// 10. Examination & Results
builder.Services.AddScoped<IAiTool, ExamStudentResultsTool>();
builder.Services.AddScoped<IAiTool, ExamScheduleTool>();

// 11. Library Management
builder.Services.AddScoped<IAiTool, LibraryCatalogTool>();

// 12. Timetable Management
builder.Services.AddScoped<IAiTool, TimetableScheduleTool>();

// 13. Uniform Management
builder.Services.AddScoped<IAiTool, UniformStockOverviewTool>();

// 14. Organization & School Overview
builder.Services.AddScoped<IAiTool, SchoolOverviewTool>();

// Authorized Two-Phase Confirmation Write Actions
builder.Services.AddScoped<IAiTool, ActionCreateAnnouncementTool>();
builder.Services.AddScoped<IAiTool, ActionScheduleMeetingTool>();

builder.Services.AddHttpClient("AiPlatform", client =>
{
    client.Timeout = TimeSpan.FromSeconds(60);
});
builder.Services.AddScoped<AiContextTokenService>();
builder.Services.AddScoped<IAiPlatformProxyService, AiPlatformProxyService>();
builder.Services.AddScoped<AiService>();
builder.Services.AddScoped<IAiService, HybridAiService>();
*/

builder.Services.AddHttpContextAccessor();

// =========================================================
// 3. JWT AUTHENTICATION
// =========================================================

var jwtKey = builder.Configuration["Jwt:Key"]
    ?? throw new InvalidOperationException(
        "Jwt:Key is missing in appsettings.json.");

var jwtIssuer = builder.Configuration["Jwt:Issuer"]
    ?? throw new InvalidOperationException(
        "Jwt:Issuer is missing in appsettings.json.");

var jwtAudience = builder.Configuration["Jwt:Audience"]
    ?? throw new InvalidOperationException(
        "Jwt:Audience is missing in appsettings.json.");

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters =
            new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidateAudience = true,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,

                ValidIssuer = jwtIssuer,
                ValidAudience = jwtAudience,

                IssuerSigningKey = new SymmetricSecurityKey(
                    Encoding.UTF8.GetBytes(jwtKey)),

                RoleClaimType = System.Security.Claims.ClaimTypes.Role,
                NameClaimType = System.Security.Claims.ClaimTypes.Name,
                ClockSkew = TimeSpan.Zero
            };
    });

builder.Services.AddAuthorization();

// =========================================================
// 4. CONTROLLERS AND SWAGGER
// =========================================================

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy =
            System.Text.Json.JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.PropertyNameCaseInsensitive = true;
        options.JsonSerializerOptions.NumberHandling =
            System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString;
        options.JsonSerializerOptions.ReferenceHandler =
            System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
    });

builder.Services.AddEndpointsApiExplorer();

builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc(
        "v1",
        new OpenApiInfo
        {
            Title = "SMS.Api",
            Version = "v1"
        });

    options.AddSecurityDefinition(
        "Bearer",
        new OpenApiSecurityScheme
        {
            Name = "Authorization",
            Type = SecuritySchemeType.Http,
            Scheme = "Bearer",
            BearerFormat = "JWT",
            In = ParameterLocation.Header,
            Description =
                "Enter the JWT token without writing the word Bearer."
        });

    options.AddSecurityRequirement(
        new OpenApiSecurityRequirement
        {
            {
                new OpenApiSecurityScheme
                {
                    Reference = new OpenApiReference
                    {
                        Type = ReferenceType.SecurityScheme,
                        Id = "Bearer"
                    }
                },
                Array.Empty<string>()
            }
        });

    options.CustomSchemaIds(type => type.FullName);
    options.ResolveConflictingActions(
        apiDescriptions => apiDescriptions.First());
});

var app = builder.Build();

// =========================================================
// 5. MIDDLEWARE PIPELINE
// =========================================================

app.UseForwardedHeaders(new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
});

app.UseCors();

// Multi-Tenancy Resolution and Inactive Tenant Blocking
app.UseMultiTenant();
app.UseMiddleware<TenantActiveValidationMiddleware>();

app.UseMiddleware<ExceptionMiddleware>();

// Enable Static Files (for uploads, branding logos, and documents)
var contentTypeProvider = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".webp"] = "image/webp";
contentTypeProvider.Mappings[".svg"] = "image/svg+xml";
contentTypeProvider.Mappings[".png"] = "image/png";
contentTypeProvider.Mappings[".jpg"] = "image/jpeg";
contentTypeProvider.Mappings[".jpeg"] = "image/jpeg";

var contentRootUploads = Path.Combine(builder.Environment.ContentRootPath, "uploads");
if (Directory.Exists(contentRootUploads))
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(contentRootUploads),
        RequestPath = "/uploads",
        ContentTypeProvider = contentTypeProvider
    });
}

app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = contentTypeProvider
});

// Fallback Middleware for Missing Upload Images (prevents 404 console errors for missing avatars/branding images)
app.Use(async (context, next) =>
{
    await next();
    if (context.Response.StatusCode == 404 && context.Request.Path.Value != null && context.Request.Path.Value.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
    {
        var reqPath = context.Request.Path.Value.ToLowerInvariant();
        if (reqPath.Contains("/profile") || reqPath.Contains("/avatar") || reqPath.EndsWith(".jpg") || reqPath.EndsWith(".png") || reqPath.EndsWith(".jpeg") || reqPath.EndsWith(".webp") || reqPath.EndsWith(".svg"))
        {
            context.Response.StatusCode = 200;
            context.Response.ContentType = "image/svg+xml";
            string fallbackSvg = @"<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128' viewBox='0 0 128 128'>
                <rect width='128' height='128' rx='64' fill='#e2e8f0'/>
                <circle cx='64' cy='48' r='24' fill='#94a3b8'/>
                <path d='M24 108c0-22.091 17.909-40 40-40s40 17.909 40 40' fill='#94a3b8'/>
            </svg>";
            await context.Response.WriteAsync(fallbackSvg);
        }
    }
});

// Enable Swagger UI unconditionally
app.UseSwagger();
app.UseSwaggerUI();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// =========================================================
// 6. APPLY MIGRATIONS AND SEED DATABASE
// =========================================================

using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;

    try
    {
        var context =
            services.GetRequiredService<AppDbContext>();

        // Check if database is reachable before running DDL and migrations
        bool isDbReachable = false;
        try
        {
            var dbConnection = Microsoft.EntityFrameworkCore.RelationalDatabaseFacadeExtensions.GetDbConnection(context.Database);
            var connStr = dbConnection.ConnectionString;
            if (!connStr.Contains("Connection Timeout", StringComparison.OrdinalIgnoreCase) && !connStr.Contains("Connect Timeout", StringComparison.OrdinalIgnoreCase))
            {
                connStr += ";Connection Timeout=2;";
            }
            using var conn = new MySqlConnector.MySqlConnection(connStr);
            conn.Open();
            isDbReachable = true;
            conn.Close();
        }
        catch (Exception ex)
        {
            var logger = services.GetRequiredService<ILogger<Program>>();
            logger.LogWarning($"[Database Connection Check] Database is unreachable. Skipping migrations and seeds. Error: {ex.Message}");
        }

        if (isDbReachable)
        {
            // Ensure Tenant Store and Default Tenant are Created
            try
            {
                var tenantStore = services.GetRequiredService<TenantStoreDbContext>();
                tenantStore.Database.ExecuteSqlRaw(@"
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
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                ");

                var masterSchemaAdditions = new (string Table, string Column, string Definition)[]
                {
                    ("app_tenants", "ApplicationType", "varchar(30) NOT NULL DEFAULT 'SMS'"),
                    ("app_tenants", "DatabaseName", "varchar(64) NULL"),
                    ("app_tenants", "ConnectionConfigRef", "varchar(64) NOT NULL DEFAULT 'DefaultTenantServer'"),
                    ("app_tenants", "ProvisioningStatus", "varchar(30) NOT NULL DEFAULT 'Completed'"),
                    ("app_tenants", "SchemaVersion", "varchar(120) NULL"),
                    ("app_tenants", "FailureStage", "varchar(64) NULL"),
                    ("app_tenants", "FailureMessage", "varchar(500) NULL"),
                    ("app_tenants", "RetryCount", "int NOT NULL DEFAULT 0"),
                    ("schools", "ApplicationType", "varchar(30) NOT NULL DEFAULT 'SMS'"),
                    ("Schools", "ApplicationType", "varchar(30) NOT NULL DEFAULT 'SMS'")
                };
                var masterConn = tenantStore.Database.GetDbConnection();
                if (masterConn.State != System.Data.ConnectionState.Open)
                    masterConn.Open();
                foreach (var (table, column, definition) in masterSchemaAdditions)
                {
                    try
                    {
                        using var checkCmd = masterConn.CreateCommand();
                        checkCmd.CommandText = @"
                            SELECT
                                (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl),
                                (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = @col);";
                        var pTbl = checkCmd.CreateParameter(); pTbl.ParameterName = "@tbl"; pTbl.Value = table; checkCmd.Parameters.Add(pTbl);
                        var pCol = checkCmd.CreateParameter(); pCol.ParameterName = "@col"; pCol.Value = column; checkCmd.Parameters.Add(pCol);
                        using var rdr = checkCmd.ExecuteReader();
                        if (rdr.Read() && Convert.ToInt32(rdr.GetValue(0)) > 0 && Convert.ToInt32(rdr.GetValue(1)) == 0)
                        {
                            rdr.Close();
                            tenantStore.Database.ExecuteSqlRaw($"ALTER TABLE `{table}` ADD COLUMN `{column}` {definition};");
                        }
                    }
                    catch { }
                }

                var defaultTenant = tenantStore.AppTenants.FirstOrDefault(t => t.Id == "tenant-default" || t.Identifier == "default");
                if (defaultTenant == null)
                {
                    defaultTenant = new AppTenantInfo
                    {
                        Id = "tenant-default",
                        Identifier = "default",
                        Name = "Pirnav Educational Institutions",
                        CompanyName = "Pirnav Educational Institutions",
                        PrimaryColor = "#0284c7",
                        LogoUrl = "/pirnav-school-logo.png",
                        IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    };
                    tenantStore.AppTenants.Add(defaultTenant);
                    tenantStore.SaveChanges();
                }

                // Initialize MultiTenantContext for startup so background/seeding queries don't throw NullReferenceException
                var tenantSetter = services.GetService<IMultiTenantContextSetter>();
                if (tenantSetter != null)
                {
                    var mtContext = new MultiTenantContext<AppTenantInfo>
                    {
                        TenantInfo = defaultTenant
                    };
                    tenantSetter.MultiTenantContext = mtContext;
                }
            }
            catch (Exception ex)
            {
                var logger = services.GetRequiredService<ILogger<Program>>();
                logger.LogWarning($"[TenantStore Setup] Warning during tenant initialization: {ex.Message}");
            }

            // Ensure EF Core Database and Schema are Created
            try { context.Database.EnsureCreated(); } catch { }

            try
            {
                context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `platform_company_profile` (
                        `Id` int NOT NULL AUTO_INCREMENT,
                        `CompanyName` varchar(200) NOT NULL,
                        `Tagline` varchar(300) NULL,
                        `LogoUrl` longtext NULL,
                        `Address` varchar(500) NULL,
                        `SupportEmail` varchar(150) NULL,
                        `SupportPhone` varchar(50) NULL,
                        `WebsiteUrl` varchar(250) NULL,
                        `PrimaryColor` varchar(30) NULL DEFAULT '#0284c7',
                        `UpdatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                        PRIMARY KEY (`Id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                ");

                /* [TEMPORARILY COMMENTED OUT - AI Chatbot tables]
                context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `ai_conversations` (
                        `id` varchar(64) NOT NULL,
                        `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                        `user_id` int NOT NULL,
                        `user_role` varchar(50) NOT NULL DEFAULT 'Admin',
                        `title` varchar(255) NOT NULL DEFAULT 'New Conversation',
                        `school_id` int NULL,
                        `branch_id` int NULL,
                        `academic_year_id` int NULL,
                        `is_pinned` tinyint(1) NOT NULL DEFAULT 0,
                        `is_deleted` tinyint(1) NOT NULL DEFAULT 0,
                        `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                        PRIMARY KEY (`id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `ai_chat_messages` (
                        `id` varchar(64) NOT NULL,
                        `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                        `conversation_id` varchar(64) NOT NULL,
                        `sender` varchar(20) NOT NULL DEFAULT 'user',
                        `content` longtext NOT NULL,
                        `tool_calls_json` longtext NULL,
                        `visual_type` varchar(50) NULL,
                        `visual_data_json` longtext NULL,
                        `pending_action_json` longtext NULL,
                        `is_action_executed` tinyint(1) NULL,
                        `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `PRIMARY KEY` (`id`),
                        KEY `IX_ai_chat_messages_conv` (`conversation_id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                ");
                */

                context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `subscription_packages` (
                        `Id` varchar(100) NOT NULL,
                        `Name` varchar(200) NOT NULL,
                        `Tagline` varchar(500) NULL,
                        `MonthlyPrice` decimal(18,2) NOT NULL DEFAULT 0.00,
                        `YearlyPrice` decimal(18,2) NOT NULL DEFAULT 0.00,
                        `Currency` varchar(20) NOT NULL DEFAULT 'INR',
                        `MaxStudents` int NOT NULL DEFAULT 0,
                        `MaxStaff` int NOT NULL DEFAULT 0,
                        `MaxBranches` int NOT NULL DEFAULT 0,
                        `StorageGb` int NOT NULL DEFAULT 0,
                        `IsPopular` tinyint(1) NOT NULL DEFAULT 0,
                        `Status` varchar(50) NOT NULL DEFAULT 'Active',
                        `FeaturesJson` longtext NULL,
                        `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `UpdatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                        PRIMARY KEY (`Id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                ");

                /* [TEMPORARILY COMMENTED OUT - AI Chatbot tables duplicate]
                context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `ai_conversations` (
                        `id` varchar(64) NOT NULL,
                        `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                        `user_id` int NOT NULL,
                        `user_role` varchar(50) NOT NULL DEFAULT 'Admin',
                        `title` varchar(255) NOT NULL DEFAULT 'New Conversation',
                        `school_id` int NULL,
                        `branch_id` int NULL,
                        `academic_year_id` int NULL,
                        `is_pinned` tinyint(1) NOT NULL DEFAULT 0,
                        `is_deleted` tinyint(1) NOT NULL DEFAULT 0,
                        `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                        PRIMARY KEY (`id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `ai_chat_messages` (
                        `id` varchar(64) NOT NULL,
                        `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                        `conversation_id` varchar(64) NOT NULL,
                        `sender` varchar(20) NOT NULL DEFAULT 'user',
                        `content` longtext NOT NULL,
                        `tool_calls_json` longtext NULL,
                        `visual_type` varchar(50) NULL,
                        `visual_data_json` longtext NULL,
                        `pending_action_json` longtext NULL,
                        `is_action_executed` tinyint(1) NULL,
                        `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        PRIMARY KEY (`id`),
                        KEY `IX_ai_chat_messages_conv` (`conversation_id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                ");
                */
            }
            catch { }

            // Dynamic Database Table Renaming & Schema Upgrades
            try
            {
                var dbConnection = Microsoft.EntityFrameworkCore.RelationalDatabaseFacadeExtensions.GetDbConnection(context.Database);
                var dbName = dbConnection.Database;
                var wasOpen = dbConnection.State == System.Data.ConnectionState.Open;
                if (!wasOpen) dbConnection.Open();

                // Upgrade all multi-tenant tables to add TenantId column and default to tenant-default
                var multiTenantTables = new[]
                {
                    "users", "admins", "schools", "schoolsettings", "branches", "departments",
                    "subjects", "staff", "students", "admissions", "admission_applications", "application_drafts",
                    "academic_years", "classes", "class_sections", "homeworks",
                    "class_subject_mappings", "teacher_assignments", "teacher_subject_assignments",
                    "timetable_headers", "timetable_slots", "employee_assessment_candidates",
                    "employee_salary_assignments", "faculty_training_participations",
                    "leave_applications", "staff_attendances", "staff_documents",
                    "staff_experiences", "staff_qualifications", "teacher_attendance_corrections",
                    "teacher_substitutions", "homework_submissions"
                };

                foreach (var tbl in multiTenantTables)
                {
                    try
                    {
                        using var cmd = dbConnection.CreateCommand();
                        cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = '{tbl}';";
                        var tExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                        if (tExists > 0)
                        {
                            cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = '{tbl}' AND COLUMN_NAME = 'TenantId';";
                            var cExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                            if (cExists == 0)
                            {
                                cmd.CommandText = $"ALTER TABLE `{tbl}` ADD COLUMN `TenantId` varchar(64) NULL;";
                                cmd.ExecuteNonQuery();
                                cmd.CommandText = $"UPDATE `{tbl}` SET `TenantId` = 'tenant-default' WHERE `TenantId` IS NULL;";
                                cmd.ExecuteNonQuery();
                                System.Console.WriteLine($"[Database Schema Upgrade] Added column `TenantId` to `{tbl}`.");
                            }
                        }
                    }
                    catch (System.Exception ex)
                    {
                        System.Console.WriteLine($"[Database Schema Upgrade Warning] Could not ensure TenantId on `{tbl}`: {ex.Message}");
                    }
                }

            var tablesToRename = new System.Collections.Generic.Dictionary<string, string>
            {
                { "UserRoles", "user_roles" },
                { "Users", "users" },
                { "Roles", "roles" },
                { "Staff", "staff" },
                { "Classes", "classes" },
                { "Circulars", "circulars" },
                { "Meetings", "meetings" },
                { "SchoolEvents", "school_events" },
                { "PayrollConfigs", "payroll_configs" },
                { "SalaryComponents", "salary_components" },
                { "SalaryStructures", "salary_structures" },
                { "SalaryStructureItems", "salary_structure_items" },
                { "EmployeeSalaryAssignments", "employee_salary_assignments" },
                { "Payslips", "payslips" },
                { "ExamSchedules", "exam_schedules" },
                { "ExamInvigilatorAssignments", "exam_invigilator_assignments" },
                { "QuestionPapers", "question_papers" },
                { "ExamMarks", "exam_marks" },
                { "GradeConfigurations", "grade_configurations" },
                { "ExamResults", "exam_results" },
                { "ExamMasters", "exam_masters" },
                { "ExamClasses", "exam_classes" },
                { "admissions", "students" },
                { "Admissions", "students" },
                { "admissionapplications", "admission_applications" },
                { "AdmissionApplications", "admission_applications" },
                { "transport_vehicle_maintenance", "transport_vehicle_maintenances" },
                { "OtpVerifications", "otp_verifications" },
                { "StaffDocuments", "staff_documents" },
                { "StaffAttendances", "staff_attendances" },
                { "LeaveTypeConfigs", "leave_type_configs" },
                { "LeaveApplications", "leave_applications" },
                { "HolidayCalendars", "holiday_calendars" },
                { "Homeworks", "homeworks" },
                { "HomeworkSubmissions", "homework_submissions" }
            };

            /*
            foreach (var kvp in tablesToRename)
            {
                var oldTable = kvp.Key;
                var newTable = kvp.Value;
                if (string.Equals(oldTable, newTable, System.StringComparison.Ordinal)) continue;

                using (var cmd = dbConnection.CreateCommand())
                {
                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = '{oldTable}';";
                    var oldExists = System.Convert.ToInt32(cmd.ExecuteScalar());

                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = '{newTable}';";
                    var newExists = System.Convert.ToInt32(cmd.ExecuteScalar());

                    if (oldExists > 0 && newExists == 0)
                    {
                        cmd.CommandText = $"RENAME TABLE `{oldTable}` TO `{newTable}`;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine($"[Database Schema Upgrade] Renamed table `{oldTable}` to `{newTable}`.");
                    }
                }
            }
            */

            // Upgrade/Recreate the admission applications auto-registration number trigger
            using (var cmd = dbConnection.CreateCommand())
            {
                try
                {
                    cmd.CommandText = "DROP TRIGGER IF EXISTS `trg_admissionapplications_before_insert`;";
                    cmd.ExecuteNonQuery();

                    cmd.CommandText = "DROP TRIGGER IF EXISTS `trg_admission_applications_before_insert`;"; cmd.ExecuteNonQuery(); /*
                    cmd.ExecuteNonQuery();

                    cmd.CommandText = @"
                        CREATE TRIGGER `trg_admission_applications_before_insert` BEFORE INSERT ON `admission_applications`
                        FOR EACH ROW
                        BEGIN
                            DECLARE max_num INT;
                            SELECT COALESCE(MAX(CAST(SUBSTRING(RegistrationNo, 5) AS UNSIGNED)), 1000)
                            INTO max_num
                            FROM `admission_applications`
                            WHERE RegistrationNo LIKE 'REG-%';
                            SET NEW.RegistrationNo = CONCAT('REG-', max_num + 1);
                        END;";
                    cmd.ExecuteNonQuery();
                    */ System.Console.WriteLine("[Database Schema Upgrade] Dropped legacy REG- triggers successfully.");
                }
                catch (System.Exception ex)
                {
                    System.Console.WriteLine($"[Database Trigger Upgrade Warning] {ex.Message}");
                }
            }

            // Upgrade staff_attendances table to add InTime and OutTime columns if they don't exist
            using (var cmd = dbConnection.CreateCommand())
            {
                try
                {
                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'staff_attendances' AND COLUMN_NAME = 'InTime';";
                    var inTimeExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (inTimeExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `staff_attendances` ADD COLUMN `InTime` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `InTime` to `staff_attendances`.");
                    }

                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'staff_attendances' AND COLUMN_NAME = 'OutTime';";
                    var outTimeExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (outTimeExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `staff_attendances` ADD COLUMN `OutTime` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `OutTime` to `staff_attendances`.");
                    }

                    // Upgrade payslips table to add detailed breakdown and attendance deduction columns if not exist
                    var payslipCols = new (string col, string colType)[]
                    {
                        ("EmpId", "longtext NULL"),
                        ("EmployeeCategory", "longtext NULL"),
                        ("Branch", "longtext NULL"),
                        ("LeaveDeduction", "decimal(18,2) NOT NULL DEFAULT 0.00"),
                        ("LopDeduction", "decimal(18,2) NOT NULL DEFAULT 0.00"),
                        ("EarningsJson", "longtext NULL"),
                        ("DeductionsJson", "longtext NULL"),
                        ("LeaveDetailsJson", "longtext NULL"),
                        ("BankAccount", "longtext NULL"),
                        ("DisbursedDate", "longtext NULL"),
                        ("PaymentDate", "longtext NULL")
                    };

                    foreach (var (col, colType) in payslipCols)
                    {
                        cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'payslips' AND COLUMN_NAME = '{col}';";
                        var exists = System.Convert.ToInt32(cmd.ExecuteScalar());
                        if (exists == 0)
                        {
                            cmd.CommandText = $"ALTER TABLE `payslips` ADD COLUMN `{col}` {colType};";
                            cmd.ExecuteNonQuery();
                            System.Console.WriteLine($"[Database Schema Upgrade] Added column `{col}` to `payslips`.");
                        }
                    }

                    // Upgrade SchoolSettings table to add IdSequenceSettingsJson column if not exists
                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'SchoolSettings' AND COLUMN_NAME = 'IdSequenceSettingsJson';";
                    var idSeqExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (idSeqExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `SchoolSettings` ADD COLUMN `IdSequenceSettingsJson` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `IdSequenceSettingsJson` to `SchoolSettings`.");
                    }

                    // Upgrade SchoolSettings table to add BoardType column if not exists
                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'SchoolSettings' AND COLUMN_NAME = 'BoardType';";
                    var boardTypeExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (boardTypeExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `SchoolSettings` ADD COLUMN `BoardType` varchar(100) NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `BoardType` to `SchoolSettings`.");
                    }

                    // Upgrade SchoolSettings table to add UserProfileJson column if not exists
                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'SchoolSettings' AND COLUMN_NAME = 'UserProfileJson';";
                    var userProfExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (userProfExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `SchoolSettings` ADD COLUMN `UserProfileJson` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `UserProfileJson` to `SchoolSettings`.");
                    }

                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'SchoolSettings' AND COLUMN_NAME = 'FinanceSettingsJson';";
                    var finSettingsExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (finSettingsExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `SchoolSettings` ADD COLUMN `FinanceSettingsJson` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `FinanceSettingsJson` to `SchoolSettings`.");
                    }

                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'SchoolSettings' AND COLUMN_NAME = 'ThemeSettingsJson';";
                    var themeSettingsExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (themeSettingsExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `SchoolSettings` ADD COLUMN `ThemeSettingsJson` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `ThemeSettingsJson` to `SchoolSettings`.");
                    }

                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'SchoolSettings' AND COLUMN_NAME = 'IdCardTemplatesJson';";
                    var idCardTemplatesExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                    if (idCardTemplatesExists == 0)
                    {
                        cmd.CommandText = "ALTER TABLE `SchoolSettings` ADD COLUMN `IdCardTemplatesJson` longtext NULL;";
                        cmd.ExecuteNonQuery();
                        System.Console.WriteLine("[Database Schema Upgrade] Added column `IdCardTemplatesJson` to `SchoolSettings`.");
                    }

                    // Upgrade admins table to add Avatar column if not exists
                    try
                    {
                        cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'admins' AND COLUMN_NAME = 'Avatar';";
                        var adminAvatarExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                        if (adminAvatarExists == 0)
                        {
                            cmd.CommandText = "ALTER TABLE `admins` ADD COLUMN `Avatar` text NULL;";
                            cmd.ExecuteNonQuery();
                            System.Console.WriteLine("[Database Schema Upgrade] Added column `Avatar` to `admins`.");
                        }
                    }
                    catch { }

                    // Upgrade users table to add Avatar column if not exists
                    try
                    {
                        cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'users' AND COLUMN_NAME = 'Avatar';";
                        var userAvatarExists = System.Convert.ToInt32(cmd.ExecuteScalar());
                        if (userAvatarExists == 0)
                        {
                            cmd.CommandText = "ALTER TABLE `users` ADD COLUMN `Avatar` text NULL;";
                            cmd.ExecuteNonQuery();
                            System.Console.WriteLine("[Database Schema Upgrade] Added column `Avatar` to `users`.");
                        }
                    }
                    catch { }

                    // Ensure users.SchoolId foreign key has ON DELETE SET NULL to avoid delete school constraint failure
                    try
                    {
                        cmd.CommandText = $"SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = 'users' AND COLUMN_NAME = 'SchoolId' AND REFERENCED_TABLE_NAME = 'schools' LIMIT 1;";
                        var userFkObj = cmd.ExecuteScalar();
                        if (userFkObj != null && userFkObj != System.DBNull.Value)
                        {
                            var userFkName = userFkObj.ToString();
                            if (!string.IsNullOrEmpty(userFkName))
                            {
                                cmd.CommandText = $"ALTER TABLE `users` DROP FOREIGN KEY `{userFkName}`;";
                                cmd.ExecuteNonQuery();
                                cmd.CommandText = "ALTER TABLE `users` ADD CONSTRAINT `FK_users_schools_SchoolId` FOREIGN KEY (`SchoolId`) REFERENCES `schools` (`SchoolId`) ON DELETE SET NULL;";
                                cmd.ExecuteNonQuery();
                                System.Console.WriteLine("[Database Schema Upgrade] Updated `FK_users_schools_SchoolId` with ON DELETE SET NULL.");
                            }
                        }
                    }
                    catch { }

                    // Automatic Multi-Tenant Column Upgrade: ensure TenantId exists on all tables
                    try
                    {
                        cmd.CommandText = $"SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_TYPE = 'BASE TABLE';";
                        var existingTables = new System.Collections.Generic.List<string>();
                        using (var reader = cmd.ExecuteReader())
                        {
                            while (reader.Read())
                            {
                                existingTables.Add(reader.GetString(0));
                            }
                        }

                        foreach (var targetTable in existingTables)
                        {
                            if (targetTable.StartsWith("__", StringComparison.OrdinalIgnoreCase)) continue;
                            try
                            {
                                cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{dbName}' AND TABLE_NAME = '{targetTable}' AND COLUMN_NAME = 'TenantId';";
                                var hasCol = System.Convert.ToInt32(cmd.ExecuteScalar());
                                if (hasCol == 0)
                                {
                                    cmd.CommandText = $"ALTER TABLE `{targetTable}` ADD COLUMN `TenantId` varchar(64) NULL DEFAULT 'tenant-default';";
                                    cmd.ExecuteNonQuery();
                                    System.Console.WriteLine($"[Database Schema Upgrade] Added column `TenantId` to `{targetTable}`.");
                                }
                                cmd.CommandText = $"UPDATE `{targetTable}` SET `TenantId` = 'tenant-default' WHERE `TenantId` IS NULL OR `TenantId` = '';";
                                cmd.ExecuteNonQuery();
                            }
                            catch (System.Exception exCol)
                            {
                                System.Console.WriteLine($"[Database Schema Upgrade Warning for {targetTable}.TenantId] {exCol.Message}");
                            }
                        }
                    }
                    catch (System.Exception ex)
                    {
                        System.Console.WriteLine($"[Database Multi-Tenant Upgrade Warning] {ex.Message}");
                    }
                }
                catch (System.Exception ex)
                {
                    System.Console.WriteLine($"[Database Columns Upgrade Warning] {ex.Message}");
                }
            }

            if (!wasOpen) dbConnection.Close();
        }
        catch (System.Exception ex)
        {
            System.Console.WriteLine($"[Database Schema Upgrade Error] {ex.Message}");
        }

        // Safe Schema Auto-Initialization for Core, Transport, Hostel & Timetable Modules
        var tableSqls = new[]
        {
            @"CREATE TABLE IF NOT EXISTS `SchoolSettings` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `SchoolName` varchar(250) NOT NULL DEFAULT 'Pirnav Educational Institutions',
                `Tagline` varchar(250) NULL DEFAULT 'Empowering Minds, Shaping Tomorrow',
                `Address` text NULL,
                `Phone` varchar(50) NULL DEFAULT '+91 9123456789',
                `Email` varchar(100) NULL DEFAULT 'contact@pirnavschools.edu',
                `Website` varchar(150) NULL DEFAULT 'https://pirnavschools.edu',
                `PrincipalName` varchar(150) NULL DEFAULT 'Dr. Eleanor Vance',
                `LogoUrl` text NULL,
                `LogoFormat` varchar(20) NOT NULL DEFAULT 'PNG',
                `CampusesJson` longtext NULL,
                `CertificateTemplatesJson` longtext NULL,
                `IdCardTemplatesJson` longtext NULL,
                `IdSequenceSettingsJson` longtext NULL,
                `ThemeSettingsJson` longtext NULL,
                `UpdatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `automated_id_formats` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `FormatKey` varchar(100) NOT NULL,
                `Name` varchar(150) NOT NULL,
                `Prefix` varchar(50) NOT NULL DEFAULT '',
                `StartNo` int NOT NULL DEFAULT 1,
                `Padding` int NOT NULL DEFAULT 4,
                `IncludeYear` tinyint(1) NOT NULL DEFAULT 1,
                `Separator` varchar(10) NOT NULL DEFAULT '-',
                `Position` varchar(20) NOT NULL DEFAULT 'start',
                `IsCustom` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`),
                UNIQUE KEY `ux_automated_id_key` (`FormatKey`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `branches` (
                `BranchId` int NOT NULL AUTO_INCREMENT,
                `BranchName` varchar(150) NOT NULL,
                `BranchCode` varchar(50) NOT NULL DEFAULT '',
                `Address` varchar(500) NULL,
                `Phone` varchar(50) NULL,
                `Email` varchar(100) NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                PRIMARY KEY (`BranchId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `departments` (
                `DepartmentId` int NOT NULL AUTO_INCREMENT,
                `DepartmentName` varchar(150) NOT NULL,
                `DepartmentCode` varchar(50) NOT NULL,
                `Description` varchar(500) NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`DepartmentId`),
                UNIQUE KEY `ux_departments_code` (`DepartmentCode`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `subjects` (
                `SubjectId` int NOT NULL AUTO_INCREMENT,
                `SubjectCode` varchar(50) NOT NULL,
                `SubjectName` varchar(150) NOT NULL,
                `CourseCode` varchar(50) NULL,
                `DepartmentId` int NOT NULL DEFAULT 1,
                PRIMARY KEY (`SubjectId`),
                UNIQUE KEY `ux_subjects_code` (`SubjectCode`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `classes` (
                `id` int NOT NULL AUTO_INCREMENT,
                `ClassName` varchar(100) NULL,
                `CampusLocation` varchar(100) NULL,
                `AcademicYear` varchar(20) NOT NULL DEFAULT '2026-2027',
                `DisplayOrder` int NULL,
                `status` varchar(20) NOT NULL DEFAULT 'Active',
                `remarks` longtext NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` datetime(6) NULL,
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `class_sections` (
                `SectionId` int NOT NULL AUTO_INCREMENT,
                `AcademicClassId` int NOT NULL,
                `SectionName` varchar(50) NOT NULL,
                `ClassTeacherId` int NULL,
                PRIMARY KEY (`SectionId`),
                UNIQUE KEY `ux_class_sections_class_name` (`AcademicClassId`, `SectionName`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `class_curriculum_subjects` (
                `ClassId` int NOT NULL,
                `SubjectId` int NOT NULL,
                PRIMARY KEY (`ClassId`, `SubjectId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `class_subject_mappings` (
                `id` int NOT NULL AUTO_INCREMENT,
                `class_id` int NOT NULL,
                `subject_id` int NOT NULL,
                `weekly_periods` int NOT NULL DEFAULT 5,
                PRIMARY KEY (`id`),
                UNIQUE KEY `uk_class_subject` (`class_id`, `subject_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `staff` (
                `StaffId` int NOT NULL AUTO_INCREMENT,
                `EmployeeId` varchar(50) NOT NULL,
                `FirstName` varchar(100) NOT NULL,
                `LastName` varchar(100) NOT NULL,
                `Email` varchar(150) NULL,
                `Phone` varchar(20) NULL,
                `Designation` varchar(100) NULL,
                `Department` varchar(100) NULL,
                `MonthlySalary` decimal(18,2) NOT NULL DEFAULT 0,
                `DateOfBirth` datetime NULL,
                `IsActive` tinyint(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (`StaffId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_vehicles` (
                `VehicleId` bigint NOT NULL AUTO_INCREMENT,
                `VehicleNumber` varchar(50) NOT NULL,
                `RegistrationNumber` varchar(50) NOT NULL,
                `VehicleName` varchar(100) NOT NULL DEFAULT '',
                `VehicleType` varchar(50) NOT NULL DEFAULT 'Bus',
                `Manufacturer` varchar(100) NOT NULL DEFAULT '',
                `Model` varchar(100) NOT NULL DEFAULT '',
                `InsuranceNumber` varchar(100) NOT NULL DEFAULT '',
                `InsuranceExpiry` datetime(6) NULL,
                `PollutionExpiry` datetime(6) NULL,
                `FitnessExpiry` datetime(6) NULL,
                `Capacity` int NOT NULL DEFAULT 40,
                `IsAC` tinyint(1) NOT NULL DEFAULT 1,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` bigint NULL,
                `UpdatedBy` bigint NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`VehicleId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_routes` (
                `RouteId` bigint NOT NULL AUTO_INCREMENT,
                `RouteCode` varchar(30) NOT NULL,
                `RouteName` varchar(150) NOT NULL,
                `StartLocation` varchar(150) NOT NULL DEFAULT '',
                `EndLocation` varchar(150) NOT NULL DEFAULT '',
                `PickupPoint` varchar(255) NULL,
                `DropPoint` varchar(255) NULL,
                `DistanceKm` decimal(10,2) NOT NULL DEFAULT 0,
                `EstimatedDurationMinutes` int NOT NULL DEFAULT 30,
                `Description` varchar(500) NULL,
                `MonthlyFee` decimal(18,2) NOT NULL DEFAULT 0,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` bigint NULL,
                `UpdatedBy` bigint NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                `VehicleId` bigint NULL,
                PRIMARY KEY (`RouteId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_drivers` (
                `DriverId` bigint NOT NULL AUTO_INCREMENT,
                `DriverName` varchar(100) NULL,
                `EmployeeId` varchar(50) NULL,
                `LicenceNumber` varchar(50) NULL,
                `LicenceExpiry` datetime(6) NULL,
                `MobileNumber` varchar(20) NULL,
                `AlternateMobileNumber` varchar(20) NULL DEFAULT '',
                `Email` varchar(150) NULL,
                `Address` varchar(255) NULL DEFAULT '',
                `BloodGroup` varchar(10) NULL DEFAULT '',
                `EmergencyContactName` varchar(100) NULL DEFAULT '',
                `EmergencyContactNumber` varchar(20) NULL DEFAULT '',
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` bigint NULL,
                `UpdatedBy` bigint NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                `AssignedVehicleId` bigint NULL,
                PRIMARY KEY (`DriverId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_driver_documents` (
                `Id` bigint NOT NULL AUTO_INCREMENT,
                `DriverId` varchar(100) NOT NULL,
                `DocumentCategory` varchar(100) NULL,
                `DocumentNumber` varchar(100) NULL,
                `IssueDate` varchar(50) NULL,
                `ExpiryDate` varchar(50) NULL,
                `BadgeNumber` varchar(100) NULL,
                `Status` varchar(50) NOT NULL DEFAULT 'Verified',
                `FileName` varchar(255) NULL,
                `FileUrl` varchar(500) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`Id`),
                KEY `ix_driver_id` (`DriverId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_pickup_points` (
                `PickupPointId` bigint NOT NULL AUTO_INCREMENT,
                `RouteId` bigint NOT NULL,
                `PickupPointName` varchar(150) NOT NULL,
                `Landmark` varchar(250) NULL,
                `SequenceNo` int NOT NULL DEFAULT 1,
                `PickupTime` time NOT NULL DEFAULT '00:00:00',
                `DistanceFromStart` decimal(10,2) NOT NULL DEFAULT 0,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` bigint NULL,
                `UpdatedBy` bigint NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`PickupPointId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_vehicle_assignments` (
                `AssignmentId` bigint NOT NULL AUTO_INCREMENT,
                `RouteId` bigint NOT NULL,
                `VehicleId` bigint NOT NULL,
                `DriverId` bigint NOT NULL,
                `EffectiveFrom` datetime(6) NOT NULL,
                `EffectiveTo` datetime(6) NULL,
                `Shift` varchar(20) NULL,
                `Remarks` varchar(255) NULL,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`AssignmentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `student_promotion_histories` (
                `id` int NOT NULL AUTO_INCREMENT,
                `student_id` int NOT NULL,
                `admission_no` varchar(50) NOT NULL,
                `student_name` varchar(150) NOT NULL,
                `from_academic_year` varchar(50) NOT NULL,
                `to_academic_year` varchar(50) NOT NULL,
                `from_class` varchar(50) NOT NULL,
                `to_class` varchar(50) NOT NULL,
                `from_section` varchar(20) NOT NULL,
                `to_section` varchar(20) NOT NULL,
                `overall_pct` decimal(5,2) NOT NULL DEFAULT 0.00,
                `grade` varchar(10) NOT NULL DEFAULT 'A',
                `final_result` varchar(20) NOT NULL DEFAULT 'PASS',
                `status` varchar(30) NOT NULL DEFAULT 'Promoted',
                `remarks` varchar(255) NULL,
                `promotion_date` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `student_transport_assignments` (
                `StudentTransportAssignmentId` bigint NOT NULL AUTO_INCREMENT,
                `AdmissionNo` varchar(50) NOT NULL DEFAULT '',
                `StudentId` bigint NULL,
                `RouteId` bigint NOT NULL,
                `PickupPointId` bigint NOT NULL,
                `VehicleAssignmentId` bigint NOT NULL,
                `TransportType` varchar(20) NOT NULL DEFAULT 'AC',
                `EffectiveFrom` datetime(6) NOT NULL,
                `EffectiveTo` datetime(6) NULL,
                `Remarks` varchar(255) NULL,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`StudentTransportAssignmentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_attendants` (
                `AttendantId` bigint NOT NULL AUTO_INCREMENT,
                `AttendantName` varchar(150) NOT NULL,
                `MobileNumber` varchar(30) NOT NULL,
                `EmployeeId` varchar(50) NULL,
                `Gender` varchar(20) NULL,
                `BranchName` varchar(100) NULL,
                `AlternateMobileNumber` varchar(30) NULL,
                `Address` varchar(255) NULL,
                `BloodGroup` varchar(10) NULL,
                `EmergencyContactName` varchar(150) NULL,
                `EmergencyContactNumber` varchar(30) NULL,
                `AssignedVehicleId` bigint NULL,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` bigint NULL,
                `UpdatedBy` bigint NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`AttendantId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `TransportAttendants` (
                `AttendantId` bigint NOT NULL AUTO_INCREMENT,
                `AttendantName` varchar(150) NOT NULL,
                `MobileNumber` varchar(30) NOT NULL,
                `EmployeeId` varchar(50) NULL,
                `Gender` varchar(20) NULL,
                `BranchName` varchar(100) NULL,
                `AlternateMobileNumber` varchar(30) NULL,
                `Address` varchar(255) NULL,
                `BloodGroup` varchar(10) NULL,
                `EmergencyContactName` varchar(150) NULL,
                `EmergencyContactNumber` varchar(30) NULL,
                `AssignedVehicleId` bigint NULL,
                `Status` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` bigint NULL,
                `UpdatedBy` bigint NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`AttendantId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `transport_vehicle_maintenances` (
                `maintenance_id` bigint NOT NULL AUTO_INCREMENT,
                `vehicle_id` bigint NOT NULL,
                `service_type` varchar(150) NOT NULL,
                `service_date` date NOT NULL,
                `cost` decimal(12,2) NOT NULL DEFAULT 0,
                `vendor_center` varchar(150) NULL,
                `next_service_due` date NULL,
                `remarks` varchar(500) NULL,
                `status` tinyint(1) NOT NULL DEFAULT 1,
                `is_deleted` tinyint(1) NOT NULL DEFAULT 0,
                `created_by` bigint NULL,
                `updated_by` bigint NULL,
                `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `updated_at` datetime(6) NULL,
                PRIMARY KEY (`maintenance_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `hostel_blocks` (
                `HostelId` int NOT NULL AUTO_INCREMENT,
                `HostelName` varchar(150) NOT NULL,
                `HostelCode` varchar(50) NOT NULL,
                `HostelType` varchar(50) NOT NULL DEFAULT 'Boys Hostel',
                `total_floors` int NOT NULL DEFAULT 1,
                `WardenName` varchar(150) NULL,
                `PrimaryMobileNumber` varchar(20) NULL,
                `AlternateMobileNumber` varchar(20) NULL,
                `Email` varchar(150) NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `Address` varchar(500) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`HostelId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `room_type_configs` (
                `RoomTypeId` int NOT NULL AUTO_INCREMENT,
                `RoomTypeSpecification` varchar(150) NOT NULL,
                `BedCapacity` int NOT NULL DEFAULT 1,
                `AcType` varchar(20) NOT NULL DEFAULT 'AC',
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `Description` varchar(500) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`RoomTypeId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `room_masters` (
                `RoomId` int NOT NULL AUTO_INCREMENT,
                `HostelId` int NOT NULL,
                `RoomTypeId` int NOT NULL,
                `FloorLevel` varchar(50) NOT NULL DEFAULT '1st Floor',
                `RoomNumber` varchar(50) NOT NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`RoomId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `hostel_wardens` (
                `WardenId` int NOT NULL AUTO_INCREMENT,
                `HostelId` int NOT NULL,
                `WardenName` varchar(150) NOT NULL,
                `MobileNumber` varchar(20) NOT NULL,
                `AlternateMobile` varchar(20) NULL,
                `EmailAddress` varchar(150) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`WardenId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `student_bed_allocations` (
                `AllocationId` int NOT NULL AUTO_INCREMENT,
                `RegistrationNo` varchar(100) NULL,
                `StudentName` varchar(150) NULL,
                `StudentId` int NULL,
                `HostelId` int NOT NULL,
                `RoomId` int NOT NULL,
                `BedNumber` varchar(50) NOT NULL,
                `JoiningDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`AllocationId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `hostel_attendances` (
                `AttendanceId` bigint NOT NULL AUTO_INCREMENT,
                `AllocationId` int NOT NULL,
                `Date` datetime(6) NOT NULL,
                `CurfewStatus` varchar(20) NOT NULL DEFAULT 'Present',
                `Remarks` varchar(255) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`AttendanceId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `hostel_outpasses` (
                `id` int NOT NULL AUTO_INCREMENT,
                `student_id` int NOT NULL,
                `student_name` varchar(200) NOT NULL,
                `admission_no` varchar(50) NULL,
                `hostel_name` varchar(100) NULL,
                `room_number` varchar(50) NULL,
                `request_type` varchar(50) NOT NULL DEFAULT 'Local Outpass',
                `reason` longtext NULL,
                `out_date` datetime(6) NOT NULL,
                `expected_return_date` datetime(6) NOT NULL,
                `actual_return_date` datetime(6) NULL,
                `status` varchar(30) NOT NULL DEFAULT 'Pending Approval',
                `approved_by` varchar(150) NULL,
                `remarks` longtext NULL,
                `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `hostel_transfer_vacate_requests` (
                `id` int NOT NULL AUTO_INCREMENT,
                `student_id` int NOT NULL,
                `student_name` varchar(200) NOT NULL,
                `admission_no` varchar(50) NULL,
                `action_type` varchar(50) NOT NULL DEFAULT 'Room Transfer',
                `current_room` varchar(150) NULL,
                `destination_hostel_id` int NULL,
                `destination_hostel_name` varchar(150) NULL,
                `destination_room_id` int NULL,
                `destination_room_number` varchar(50) NULL,
                `destination_bed_number` varchar(50) NULL,
                `reason` longtext NULL,
                `status` varchar(30) NOT NULL DEFAULT 'Approved',
                `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `staff_attendances` (
                `StaffAttendanceId` int NOT NULL AUTO_INCREMENT,
                `StaffId` int NOT NULL,
                `Date` datetime(6) NOT NULL,
                `Status` varchar(50) NOT NULL DEFAULT 'Present',
                `AcademicYear` varchar(50) NULL DEFAULT '2026-2027',
                `Branch` varchar(100) NULL,
                `Department` varchar(100) NULL,
                `Designation` varchar(100) NULL,
                `Remarks` varchar(500) NULL,
                `InTime` varchar(50) NULL,
                `OutTime` varchar(50) NULL,
                PRIMARY KEY (`StaffAttendanceId`),
                KEY `ix_staff_attendances_staff_id` (`StaffId`),
                UNIQUE KEY `ux_staff_attendances_staff_date` (`StaffId`, `Date`),
                CONSTRAINT `fk_staff_attendances_staff` FOREIGN KEY (`StaffId`) REFERENCES `staff` (`StaffId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `librarian_attendances` (
                `AttendanceId` INT NOT NULL AUTO_INCREMENT,
                `Date` DATETIME(6) NOT NULL,
                `StaffName` VARCHAR(255) NOT NULL,
                `EmployeeCode` VARCHAR(100) NOT NULL DEFAULT '',
                `ShiftDetails` VARCHAR(255) NULL,
                `CheckInTime` VARCHAR(50) NULL,
                `CheckOutTime` VARCHAR(50) NULL,
                `TotalHours` DOUBLE NOT NULL DEFAULT 0,
                `Status` VARCHAR(50) NOT NULL DEFAULT '',
                `DutyRemarks` LONGTEXT NULL,
                PRIMARY KEY (`AttendanceId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `period_settings` (
                `PeriodId` int NOT NULL AUTO_INCREMENT,
                `PeriodName` varchar(100) NOT NULL,
                `StartTime` time NOT NULL,
                `EndTime` time NOT NULL,
                `PeriodType` varchar(50) NOT NULL DEFAULT 'Teaching Period',
                `DisplayOrder` int NOT NULL DEFAULT 1,
                `IsActive` tinyint(1) NOT NULL DEFAULT 1,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`PeriodId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `teacher_subject_assignments` (
                `AssignmentId` int NOT NULL AUTO_INCREMENT,
                `ClassId` int NOT NULL,
                `SectionId` int NOT NULL,
                `SubjectId` int NOT NULL,
                `StaffId` int NOT NULL,
                PRIMARY KEY (`AssignmentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `timetable_headers` (
                `HeaderId` int NOT NULL AUTO_INCREMENT,
                `AcademicYear` varchar(50) NOT NULL DEFAULT '2026-2027',
                `BranchName` varchar(100) NULL,
                `ClassId` int NOT NULL,
                `SectionId` int NOT NULL,
                `Status` varchar(30) NOT NULL DEFAULT 'Draft',
                `IncludeSaturday` tinyint(1) NOT NULL DEFAULT 1,
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` datetime NULL,
                PRIMARY KEY (`HeaderId`),
                UNIQUE KEY `ux_timetable_header_class_sec_year` (`ClassId`, `SectionId`, `AcademicYear`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `timetable_slots` (
                `SlotId` int NOT NULL AUTO_INCREMENT,
                `HeaderId` int NOT NULL,
                `PeriodId` int NULL,
                `DayOfWeek` varchar(20) NOT NULL,
                `StartTime` time NOT NULL,
                `EndTime` time NOT NULL,
                `SubjectId` int NOT NULL,
                `TeacherId` int NOT NULL,
                `RoomNo` varchar(50) NULL,
                PRIMARY KEY (`SlotId`),
                KEY `ix_timetable_slot_teacher` (`TeacherId`, `DayOfWeek`, `StartTime`, `EndTime`),
                KEY `ix_timetable_slot_room` (`RoomNo`, `DayOfWeek`, `StartTime`, `EndTime`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `teacher_substitutions` (
                `SubstitutionId` int NOT NULL AUTO_INCREMENT,
                `Date` datetime NOT NULL,
                `DayOfWeek` varchar(20) NOT NULL,
                `SlotId` int NULL,
                `PeriodId` int NULL,
                `PeriodName` varchar(50) NULL,
                `StartTime` time NOT NULL,
                `EndTime` time NOT NULL,
                `ClassId` int NULL,
                `ClassName` varchar(50) NULL,
                `SectionId` int NULL,
                `SectionName` varchar(50) NULL,
                `SubjectId` int NULL,
                `SubjectName` varchar(100) NULL,
                `OriginalTeacherId` int NOT NULL,
                `OriginalTeacherName` varchar(100) NULL,
                `SubstituteTeacherId` int NOT NULL,
                `SubstituteTeacherName` varchar(100) NULL,
                `RoomNo` varchar(50) NULL,
                `Reason` varchar(150) NULL,
                `LeaveApplicationId` int NULL,
                `Status` varchar(30) NOT NULL DEFAULT 'Assigned',
                `Remarks` varchar(255) NULL,
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `CreatedBy` varchar(100) NULL,
                `AcademicYear` varchar(50) NULL,
                `BranchName` varchar(100) NULL,
                PRIMARY KEY (`SubstitutionId`),
                KEY `ix_sub_date_substitute` (`Date`, `SubstituteTeacherId`),
                KEY `ix_sub_date_original` (`Date`, `OriginalTeacherId`),
                KEY `ix_sub_date_status` (`Date`, `Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `schools` (
                `SchoolId` int NOT NULL AUTO_INCREMENT,
                `SchoolName` varchar(200) NOT NULL,
                `SchoolCode` varchar(50) NOT NULL,
                `Address` varchar(500) NULL,
                `Phone` varchar(50) NULL,
                `Email` varchar(150) NULL,
                `Website` varchar(150) NULL,
                `PrincipalName` varchar(100) NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` datetime NULL,
                PRIMARY KEY (`SchoolId`),
                UNIQUE KEY `ux_schools_code` (`SchoolCode`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `audit_logs` (
                `AuditLogId` int NOT NULL AUTO_INCREMENT,
                `UserId` int NULL,
                `UserName` varchar(150) NULL,
                `UserRole` varchar(50) NULL,
                `Action` varchar(100) NOT NULL,
                `Details` text NOT NULL,
                `IpAddress` varchar(50) NULL,
                `Timestamp` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `SchoolId` int NULL,
                PRIMARY KEY (`AuditLogId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `system_notifications` (
                `NotificationId` int NOT NULL AUTO_INCREMENT,
                `Title` varchar(200) NOT NULL,
                `Message` text NOT NULL,
                `Type` varchar(50) NOT NULL DEFAULT 'Info',
                `IsRead` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `SchoolId` int NULL,
                PRIMARY KEY (`NotificationId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `leave_type_configs` (
                `LeaveTypeId` int NOT NULL AUTO_INCREMENT,
                `Name` varchar(150) NOT NULL,
                `Code` varchar(50) NOT NULL,
                `AnnualAllowance` int NOT NULL DEFAULT 10,
                `CarryForward` tinyint(1) NOT NULL DEFAULT 0,
                `MaxConsecutiveDays` int NOT NULL DEFAULT 3,
                `RequiresAttachment` tinyint(1) NOT NULL DEFAULT 0,
                `IsPaid` tinyint(1) NOT NULL DEFAULT 1,
                `Status` varchar(50) NOT NULL DEFAULT 'Active',
                PRIMARY KEY (`LeaveTypeId`),
                UNIQUE KEY `ux_leave_type_configs_code` (`Code`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `leave_applications` (
                `LeaveApplicationId` int NOT NULL AUTO_INCREMENT,
                `StaffId` int NOT NULL,
                `LeaveTypeId` int NOT NULL,
                `FromDate` datetime(6) NOT NULL,
                `ToDate` datetime(6) NOT NULL,
                `IsHalfDay` tinyint(1) NOT NULL DEFAULT 0,
                `RequestedDays` int NOT NULL DEFAULT 1,
                `Reason` text NOT NULL,
                `AppliedDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `Status` varchar(50) NOT NULL DEFAULT 'Pending',
                PRIMARY KEY (`LeaveApplicationId`),
                KEY `ix_leave_applications_staff_id` (`StaffId`),
                KEY `ix_leave_applications_type_id` (`LeaveTypeId`),
                CONSTRAINT `fk_leave_applications_staff` FOREIGN KEY (`StaffId`) REFERENCES `staff` (`StaffId`) ON DELETE CASCADE,
                CONSTRAINT `fk_leave_applications_type` FOREIGN KEY (`LeaveTypeId`) REFERENCES `leave_type_configs` (`LeaveTypeId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `salary_structures` (
                `StructureId` int NOT NULL AUTO_INCREMENT,
                `StructureCode` varchar(50) NOT NULL,
                `StructureName` varchar(150) NOT NULL,
                `Branch` varchar(150) NULL,
                `Department` varchar(150) NOT NULL DEFAULT 'General',
                `Designation` varchar(150) NOT NULL DEFAULT 'Teacher',
                `StaffCategory` varchar(150) NOT NULL DEFAULT 'Teacher',
                `EmploymentType` varchar(150) NOT NULL DEFAULT 'Full-time',
                `EffectiveDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `Status` varchar(50) NOT NULL DEFAULT 'Active',
                `Notes` text NULL,
                `MonthlyGrossSalary` decimal(18,2) NOT NULL DEFAULT 0,
                `AssignedEmployeesCount` int NOT NULL DEFAULT 0,
                `PayrollFrequency` varchar(50) NOT NULL DEFAULT 'Monthly',
                `SalaryPaymentDay` varchar(50) NULL DEFAULT '5',
                `PfApplicable` tinyint(1) NOT NULL DEFAULT 0,
                `PfPercentage` decimal(5,2) NOT NULL DEFAULT 0,
                `EsiApplicable` tinyint(1) NOT NULL DEFAULT 0,
                `EsiPercentage` decimal(5,2) NOT NULL DEFAULT 0,
                `ProfessionalTaxApplicable` tinyint(1) NOT NULL DEFAULT 0,
                `ProfessionalTaxAmount` decimal(18,2) NOT NULL DEFAULT 0,
                `RoundOffRule` varchar(50) NOT NULL DEFAULT 'No Round Off',
                PRIMARY KEY (`StructureId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `salary_structure_items` (
                `ItemId` int NOT NULL AUTO_INCREMENT,
                `StructureId` int NOT NULL,
                `ComponentName` varchar(150) NOT NULL,
                `ComponentType` varchar(50) NOT NULL DEFAULT 'Earning',
                `Amount` decimal(18,2) NOT NULL DEFAULT 0,
                PRIMARY KEY (`ItemId`),
                CONSTRAINT `fk_structure_items_structure` FOREIGN KEY (`StructureId`) REFERENCES `salary_structures` (`StructureId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `employee_salary_assignments` (
                `AssignmentId` int NOT NULL AUTO_INCREMENT,
                `StaffId` int NOT NULL,
                `StructureId` int NOT NULL,
                `Status` varchar(50) NOT NULL DEFAULT 'Active',
                `EffectiveDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `AssignedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `Reason` varchar(255) NULL,
                `SalaryOverride` tinyint(1) NOT NULL DEFAULT 0,
                `OverrideBasicSalary` decimal(18,2) NULL,
                `OverrideAllowances` decimal(18,2) NULL,
                `OverrideDeductions` decimal(18,2) NULL,
                `OverrideNetSalary` decimal(18,2) NULL,
                `UpdatedBy` varchar(150) NULL,
                `UpdatedAt` datetime NULL,
                PRIMARY KEY (`AssignmentId`),
                CONSTRAINT `fk_salary_assignments_staff` FOREIGN KEY (`StaffId`) REFERENCES `staff` (`StaffId`) ON DELETE CASCADE,
                CONSTRAINT `fk_salary_assignments_structure` FOREIGN KEY (`StructureId`) REFERENCES `salary_structures` (`StructureId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `admins` (
                `AdminId` int NOT NULL AUTO_INCREMENT,
                `FullName` varchar(150) NOT NULL,
                `Email` varchar(150) NULL,
                `MobileNumber` varchar(20) NOT NULL,
                `PasswordHash` varchar(255) NOT NULL,
                `Role` varchar(50) NOT NULL DEFAULT 'Admin',
                `IsEmailVerified` tinyint(1) NOT NULL DEFAULT 0,
                `IsMobileVerified` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `SchoolId` int NULL,
                PRIMARY KEY (`AdminId`),
                UNIQUE KEY `ux_admins_mobile` (`MobileNumber`),
                CONSTRAINT `fk_admins_school` FOREIGN KEY (`SchoolId`) REFERENCES `schools` (`SchoolId`) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `admin_roles_junction` (
                `AdminId` int NOT NULL,
                `RoleId` int NOT NULL,
                PRIMARY KEY (`AdminId`, `RoleId`),
                CONSTRAINT `fk_admin_roles_admin` FOREIGN KEY (`AdminId`) REFERENCES `admins` (`AdminId`) ON DELETE CASCADE,
                CONSTRAINT `fk_admin_roles_role` FOREIGN KEY (`RoleId`) REFERENCES `roles` (`RoleId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `staff_documents` (
                `StaffDocumentId` int NOT NULL AUTO_INCREMENT,
                `StaffId` int NOT NULL,
                `DocumentType` varchar(100) NOT NULL,
                `FileUrl` varchar(500) NULL,
                `IsRequired` tinyint(1) NOT NULL DEFAULT 1,
                `Status` varchar(50) NOT NULL DEFAULT 'Missing',
                `UploadedAt` datetime NULL,
                PRIMARY KEY (`StaffDocumentId`),
                CONSTRAINT `fk_staff_documents_staff` FOREIGN KEY (`StaffId`) REFERENCES `staff` (`StaffId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `new_examinations` (
                `exam_id` int NOT NULL AUTO_INCREMENT,
                `exam_name` varchar(200) NOT NULL,
                `assessment_type` varchar(100) NULL,
                `academic_term` varchar(100) NULL,
                `start_date` date NULL,
                `end_date` date NULL,
                `applicable_classes` varchar(500) NULL,
                `status` varchar(30) NOT NULL DEFAULT 'Draft',
                `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`exam_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `new_exam_subject_configs` (
                `config_id` int NOT NULL AUTO_INCREMENT,
                `exam_id` int NOT NULL,
                `class_name` varchar(100) NULL,
                `subject_code` varchar(50) NULL,
                `subject_name` varchar(150) NULL,
                `is_active` tinyint(1) NOT NULL DEFAULT 1,
                `max_marks` decimal(10,2) NOT NULL DEFAULT 100.00,
                `pass_marks` decimal(10,2) NOT NULL DEFAULT 35.00,
                PRIMARY KEY (`config_id`),
                CONSTRAINT `fk_new_exam_subject_configs_exam` FOREIGN KEY (`exam_id`) REFERENCES `new_examinations` (`exam_id`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `new_exam_timetable_slots` (
                `slot_id` int NOT NULL AUTO_INCREMENT,
                `exam_id` int NOT NULL,
                `class_name` varchar(100) NULL,
                `section_name` varchar(100) NULL,
                `subject_code` varchar(50) NULL,
                `subject_name` varchar(150) NULL,
                `total_marks` int NOT NULL DEFAULT 100,
                `exam_date` date NULL,
                `time_slot` varchar(100) NULL,
                `duration` varchar(50) NULL,
                `room_hall` varchar(100) NULL,
                `invigilator_faculty` varchar(150) NULL,
                `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`slot_id`),
                CONSTRAINT `fk_new_exam_timetable_slots_exam` FOREIGN KEY (`exam_id`) REFERENCES `new_examinations` (`exam_id`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `homeworks` (
                `HomeworkId` int NOT NULL AUTO_INCREMENT,
                `ClassName` varchar(150) NOT NULL DEFAULT 'Class 10-A',
                `ClassRoom` varchar(150) NOT NULL DEFAULT 'Class 10-A',
                `SubjectName` varchar(150) NOT NULL DEFAULT 'Mathematics',
                `Title` varchar(255) NOT NULL DEFAULT 'Homework',
                `Topic` varchar(255) NULL,
                `Description` longtext NULL,
                `DueDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `PublishedTo` varchar(100) NOT NULL DEFAULT 'Entire Class',
                `Status` varchar(50) NOT NULL DEFAULT 'PUBLISHED',
                `AttachmentFileName` varchar(255) NULL,
                `AttachmentUrl` varchar(500) NULL,
                `TeacherName` varchar(150) NOT NULL DEFAULT 'Teacher',
                `SubmissionsCount` int NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`HomeworkId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `homework_submissions` (
                `SubmissionId` int NOT NULL AUTO_INCREMENT,
                `HomeworkId` int NOT NULL,
                `StudentId` int NOT NULL,
                `StudentName` varchar(200) NOT NULL DEFAULT '',
                `SubmissionDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `AttachmentUrl` varchar(500) NULL,
                `Status` varchar(50) NOT NULL DEFAULT 'Submitted',
                `MarksObtained` decimal(10,2) NULL,
                `Feedback` longtext NULL,
                PRIMARY KEY (`SubmissionId`),
                CONSTRAINT `fk_hw_submissions_homework` FOREIGN KEY (`HomeworkId`) REFERENCES `homeworks` (`HomeworkId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `payroll_runs` (
                `Id` INT AUTO_INCREMENT PRIMARY KEY,
                `EmployeeId` VARCHAR(100) NOT NULL,
                `EmployeeName` VARCHAR(255) NULL,
                `EmpId` VARCHAR(100) NULL,
                `Branch` VARCHAR(255) NULL,
                `Department` VARCHAR(255) NULL,
                `EmployeeCategory` VARCHAR(100) NULL,
                `PayrollMonth` VARCHAR(100) NOT NULL,
                `GrossSalary` DECIMAL(18,2) NOT NULL,
                `LeaveDeduction` DECIMAL(18,2) NOT NULL,
                `OtherDeductions` DECIMAL(18,2) NOT NULL,
                `NetSalary` DECIMAL(18,2) NOT NULL,
                `Status` VARCHAR(100) NOT NULL DEFAULT 'Pending',
                `SalaryStructureId` VARCHAR(100) NULL,
                `ConfigurationId` VARCHAR(100) NULL,
                `EarningsJson` LONGTEXT NULL,
                `DeductionsJson` LONGTEXT NULL,
                `LeaveDetailsJson` LONGTEXT NULL,
                `ManualAdjustmentsJson` LONGTEXT NULL,
                `Notes` TEXT NULL,
                `ProcessedDate` VARCHAR(100) NULL,
                `LockedDate` VARCHAR(100) NULL,
                `PaymentDate` VARCHAR(100) NULL,
                `WorkflowStage` VARCHAR(100) NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `staff_letters` (
                `Id` varchar(100) NOT NULL,
                `LetterNumber` varchar(100) NOT NULL,
                `LetterType` varchar(50) NOT NULL DEFAULT 'offer',
                `StaffId` varchar(50) NULL,
                `StaffEmpId` varchar(50) NULL,
                `StaffName` varchar(200) NOT NULL,
                `Designation` varchar(150) NULL,
                `Department` varchar(150) NULL,
                `Branch` varchar(150) NULL,
                `IssueDate` varchar(50) NULL,
                `GeneratedBy` varchar(150) NULL,
                `Status` varchar(50) NULL DEFAULT 'Issued',
                `PayloadJson` longtext NULL,
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `global_letter_settings` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `SignatoryName` varchar(200) NULL,
                `SignatoryTitle` varchar(200) NULL,
                `ProbationMonths` int NOT NULL DEFAULT 6,
                `NoticePeriodDays` int NOT NULL DEFAULT 30,
                `SignatureImageUrl` longtext NULL,
                `SealImageUrl` longtext NULL,
                `MasterTermsJson` longtext NULL,
                `UpdatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `uniform_fee_configs` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `ClassName` varchar(100) NOT NULL,
                `PackageOrItemName` varchar(200) NOT NULL,
                `Gender` varchar(50) NULL DEFAULT 'Unisex',
                `AcademicYear` varchar(50) NULL DEFAULT '2026-2027',
                `Branch` varchar(100) NULL,
                `UniformItemId` varchar(50) NULL,
                `FeePlan` varchar(50) NULL DEFAULT 'Annual',
                `FeeAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `EffectiveFrom` varchar(50) NULL,
                `Status` varchar(50) NULL DEFAULT 'Active',
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` datetime NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `ConcessionRules` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `Name` varchar(150) NOT NULL,
                `Code` varchar(50) NOT NULL,
                `Type` varchar(50) NOT NULL DEFAULT 'Discount',
                `DiscountType` varchar(50) NOT NULL DEFAULT 'Percentage',
                `Value` decimal(18,2) NOT NULL DEFAULT 0.00,
                `ApplicableFeeHeadId` int NULL,
                `Status` varchar(50) NOT NULL DEFAULT 'Active',
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `StudentConcessions` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `StudentId` int NOT NULL,
                `AdmissionNo` varchar(100) NOT NULL DEFAULT '',
                `ConcessionRuleId` int NOT NULL,
                `AcademicYearId` int NOT NULL DEFAULT 1,
                `ApprovedAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `Status` varchar(50) NOT NULL DEFAULT 'Active',
                `AppliedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `Remarks` text NULL,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `FeeCharges` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `StudentId` int NOT NULL,
                `AdmissionNo` varchar(100) NOT NULL DEFAULT '',
                `AcademicYearId` int NOT NULL DEFAULT 1,
                `BranchId` int NOT NULL DEFAULT 1,
                `FeeHeadId` int NOT NULL,
                `FeeStructureId` int NULL,
                `TermName` varchar(100) NOT NULL DEFAULT '',
                `DueDate` datetime NOT NULL,
                `OriginalAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `DiscountAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `ScholarshipAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `FineAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `NetAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `PaidAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `OutstandingAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `Status` varchar(50) NOT NULL DEFAULT 'Pending',
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `PaymentAllocations` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `PaymentId` int NOT NULL,
                `FeeChargeId` int NOT NULL,
                `AllocatedAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `AllocatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

            @"CREATE TABLE IF NOT EXISTS `application_drafts` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL,
                `FormType` varchar(50) NOT NULL,
                `DraftKey` varchar(100) NOT NULL DEFAULT 'default',
                `UserId` varchar(100) NULL,
                `UserName` varchar(150) NULL,
                `Branch` varchar(100) NULL,
                `AcademicYear` varchar(50) NULL,
                `ApplicantName` varchar(250) NULL,
                `CurrentStep` int NOT NULL DEFAULT 1,
                `FormData` longtext NOT NULL,
                `Status` varchar(50) NOT NULL DEFAULT 'Draft',
                `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`Id`),
                KEY `ix_draft_form_user` (`FormType`, `UserId`),
                KEY `ix_draft_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `curriculum_syllabi` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `Title` varchar(200) NOT NULL,
                `ClassName` varchar(60) NOT NULL,
                `SectionName` varchar(40) NOT NULL DEFAULT '',
                `SubjectName` varchar(120) NOT NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `BranchName` varchar(100) NOT NULL DEFAULT '',
                `Board` varchar(60) NOT NULL DEFAULT '',
                `Term` varchar(60) NOT NULL DEFAULT '',
                `Description` longtext NULL,
                `Status` varchar(30) NOT NULL DEFAULT 'Published',
                `TotalUnits` int NOT NULL DEFAULT 0,
                `CompletedUnits` int NOT NULL DEFAULT 0,
                `CreatedByName` varchar(120) NULL,
                `CreatedByRole` varchar(60) NULL,
                `CreatedByUserId` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`Id`),
                KEY `ix_curriculum_tenant_class_year` (`TenantId`, `ClassName`, `AcademicYear`),
                KEY `ix_curriculum_subject` (`SubjectName`),
                KEY `ix_curriculum_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `curriculum_units` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `SyllabusId` int NOT NULL,
                `UnitNumber` int NOT NULL DEFAULT 1,
                `UnitTitle` varchar(200) NOT NULL,
                `Topics` longtext NULL,
                `LearningObjectives` longtext NULL,
                `ReferenceMaterials` longtext NULL,
                `EstimatedHours` int NOT NULL DEFAULT 4,
                `TargetMonth` varchar(40) NULL,
                `CompletionStatus` varchar(30) NOT NULL DEFAULT 'Pending',
                `CompletedDate` datetime(6) NULL,
                `DisplayOrder` int NOT NULL DEFAULT 0,
                PRIMARY KEY (`Id`),
                KEY `ix_curriculum_unit_syllabus` (`SyllabusId`),
                KEY `ix_curriculum_unit_status` (`CompletionStatus`),
                CONSTRAINT `fk_curriculum_unit_syllabus` FOREIGN KEY (`SyllabusId`) REFERENCES `curriculum_syllabi` (`Id`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_master` (
                `SportId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `SportCode` varchar(40) NOT NULL,
                `SportName` varchar(120) NOT NULL,
                `SportCategory` varchar(30) NOT NULL DEFAULT 'Team',
                `SportType` varchar(30) NOT NULL DEFAULT 'Outdoor',
                `Description` longtext NULL,
                `MinPlayers` int NOT NULL DEFAULT 1,
                `MaxPlayers` int NOT NULL DEFAULT 15,
                `GenderEligibility` varchar(20) NOT NULL DEFAULT 'Both',
                `AgeGroup` varchar(60) NULL,
                `RequiredEquipmentJson` longtext NULL,
                `ImageUrl` longtext NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`SportId`),
                KEY `ix_sports_master_code` (`SportCode`),
                KEY `ix_sports_master_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_coaches` (
                `CoachId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `CoachCode` varchar(40) NOT NULL,
                `StaffId` int NULL,
                `EmployeeId` varchar(50) NULL,
                `CoachName` varchar(150) NOT NULL,
                `Department` varchar(150) NOT NULL DEFAULT 'Physical Education & Sports Department',
                `Designation` varchar(120) NOT NULL DEFAULT 'Sports Coach',
                `SportSpecializationJson` longtext NULL,
                `Certifications` varchar(350) NULL,
                `AssignedSportIdsJson` longtext NULL,
                `Qualification` varchar(250) NULL,
                `Experience` varchar(100) NULL,
                `ContactNumber` varchar(30) NULL,
                `Email` varchar(150) NULL,
                `AssignedClassesJson` longtext NULL,
                `AssignedClassIdsJson` longtext NULL,
                `EmploymentType` varchar(30) NOT NULL DEFAULT 'Permanent',
                `JoiningDate` datetime(6) NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`CoachId`),
                KEY `ix_sports_coaches_code` (`CoachCode`),
                KEY `ix_sports_coaches_staff` (`StaffId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_registrations` (
                `RegistrationId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `RegistrationCode` varchar(40) NOT NULL,
                `AcademicYearId` int NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `StudentId` int NOT NULL,
                `SportId` int NOT NULL,
                `RegistrationDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `ParticipationCategory` varchar(80) NULL,
                `SkillLevel` varchar(30) NOT NULL DEFAULT 'Beginner',
                `PreviousExperience` longtext NULL,
                `PreviousAchievements` longtext NULL,
                `MedicalFitnessStatus` varchar(60) NOT NULL DEFAULT 'Fit',
                `MedicalCertificateUrl` longtext NULL,
                `MedicalRestrictions` longtext NULL,
                `EmergencyContact` varchar(150) NULL,
                `FitnessAssessmentDate` datetime(6) NULL,
                `ParentConsent` tinyint(1) NOT NULL DEFAULT 0,
                `ConsentStatus` varchar(20) NOT NULL DEFAULT 'Pending',
                `ConsentDate` datetime(6) NULL,
                `ConsentDocumentUrl` longtext NULL,
                `AssignedCoachId` int NULL,
                `RegistrationStatus` varchar(20) NOT NULL DEFAULT 'Pending',
                `Remarks` longtext NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`RegistrationId`),
                KEY `ix_sports_reg_lookup` (`StudentId`, `SportId`, `AcademicYear`),
                KEY `ix_sports_reg_status` (`RegistrationStatus`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_teams` (
                `TeamId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `TeamCode` varchar(40) NOT NULL,
                `TeamName` varchar(150) NOT NULL,
                `AcademicYearId` int NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `SportId` int NOT NULL,
                `TeamCategory` varchar(20) NOT NULL DEFAULT 'Boys',
                `ClassGroup` varchar(80) NULL,
                `Section` varchar(40) NULL,
                `AgeCategory` varchar(50) NULL,
                `CaptainStudentId` int NULL,
                `ViceCaptainStudentId` int NULL,
                `AssignedCoachId` int NULL,
                `MaxTeamSize` int NOT NULL DEFAULT 15,
                `FormationDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `TeamStatus` varchar(20) NOT NULL DEFAULT 'Active',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`TeamId`),
                KEY `ix_sports_teams_sport` (`SportId`),
                KEY `ix_sports_teams_ay` (`AcademicYear`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_team_members` (
                `TeamMemberId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `TeamId` int NOT NULL,
                `StudentId` int NOT NULL,
                `Position` varchar(80) NULL,
                `JerseyNumber` varchar(20) NULL,
                `MemberRole` varchar(30) NOT NULL DEFAULT 'Player',
                `FitnessStatus` varchar(30) NOT NULL DEFAULT 'Fit',
                `JoinedDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`TeamMemberId`),
                KEY `ix_sports_tm_team_student` (`TeamId`, `StudentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_events` (
                `EventId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `EventCode` varchar(40) NOT NULL,
                `EventName` varchar(200) NOT NULL,
                `AcademicYearId` int NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `EventType` varchar(40) NOT NULL DEFAULT 'Tournament',
                `SportId` int NOT NULL,
                `CompetitionLevel` varchar(40) NOT NULL DEFAULT 'Intra-School',
                `EventDate` datetime(6) NOT NULL,
                `StartTime` varchar(30) NOT NULL DEFAULT '',
                `EndTime` varchar(30) NOT NULL DEFAULT '',
                `Venue` varchar(150) NOT NULL DEFAULT '',
                `EligibleClassesJson` longtext NULL,
                `GenderCategory` varchar(20) NOT NULL DEFAULT 'Both',
                `AgeCategory` varchar(50) NULL,
                `MaxParticipants` int NOT NULL DEFAULT 100,
                `RegistrationStartDate` datetime(6) NULL,
                `RegistrationDeadline` datetime(6) NULL,
                `EventCoordinator` varchar(150) NULL,
                `ParticipatingSchoolsJson` longtext NULL,
                `WinnerName` varchar(150) NULL,
                `RunnerUpName` varchar(150) NULL,
                `AssignedCoachId` int NULL,
                `EventDescription` longtext NULL,
                `EventStatus` varchar(30) NOT NULL DEFAULT 'Upcoming',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`EventId`),
                KEY `ix_sports_events_date` (`EventDate`),
                KEY `ix_sports_events_status` (`EventStatus`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_event_participants` (
                `ParticipantId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `EventId` int NOT NULL,
                `ParticipantType` varchar(20) NOT NULL DEFAULT 'Individual',
                `StudentId` int NULL,
                `TeamId` int NULL,
                `MatchRound` varchar(100) NULL,
                `RegistrationDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `AttendanceStatus` varchar(20) NOT NULL DEFAULT 'Registered',
                `Remarks` longtext NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`ParticipantId`),
                KEY `ix_sports_ep_event` (`EventId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_timetables` (
                `TimetableId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `TimetableCode` varchar(40) NOT NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `SportId` int NOT NULL,
                `ClassId` int NULL,
                `ClassName` varchar(80) NULL,
                `SectionId` int NULL,
                `SectionName` varchar(40) NULL,
                `CoachId` int NULL,
                `DayOfWeek` varchar(20) NOT NULL DEFAULT 'Monday',
                `StartTime` varchar(20) NOT NULL,
                `EndTime` varchar(20) NOT NULL,
                `GroundVenue` varchar(150) NOT NULL,
                `SessionType` varchar(30) NOT NULL DEFAULT 'Practice',
                `MaxStudents` int NOT NULL DEFAULT 30,
                `Remarks` longtext NULL,
                `Status` varchar(20) NOT NULL DEFAULT 'Active',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`TimetableId`),
                KEY `ix_sports_tt_ay_day` (`AcademicYear`, `DayOfWeek`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_attendances` (
                `AttendanceId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `AttendanceCode` varchar(40) NOT NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `AttendanceDate` datetime(6) NOT NULL,
                `SportId` int NOT NULL,
                `SessionType` varchar(30) NOT NULL DEFAULT 'Practice',
                `TimetableId` int NULL,
                `EventId` int NULL,
                `CoachId` int NULL,
                `ClassName` varchar(80) NULL,
                `SectionName` varchar(40) NULL,
                `StudentId` int NOT NULL,
                `AttendanceStatus` varchar(20) NOT NULL DEFAULT 'Present',
                `Remarks` longtext NULL,
                `MarkedBy` varchar(120) NULL,
                `MarkedByRole` varchar(60) NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`AttendanceId`),
                KEY `ix_sports_att_date_sport` (`AttendanceDate`, `SportId`, `StudentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_results` (
                `ResultId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `ResultCode` varchar(40) NOT NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `EventId` int NOT NULL,
                `SportId` int NOT NULL,
                `CompetitionLevel` varchar(40) NOT NULL DEFAULT 'Intra-School',
                `CompetitionCategory` varchar(80) NULL,
                `ParticipantType` varchar(20) NOT NULL DEFAULT 'Individual',
                `StudentId` int NULL,
                `TeamId` int NULL,
                `MatchRound` varchar(80) NULL,
                `Score` varchar(120) NULL,
                `Position` varchar(30) NOT NULL DEFAULT 'Participation',
                `MedalType` varchar(20) NOT NULL DEFAULT 'None',
                `AchievementTitle` varchar(200) NULL,
                `AchievementDescription` longtext NULL,
                `AchievementDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `CertificateNumber` varchar(80) NULL,
                `CertificateFileUrl` longtext NULL,
                `Remarks` longtext NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`ResultId`),
                KEY `ix_sports_results_event` (`EventId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_achievements` (
                `AchievementId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `ResultId` int NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `EventId` int NULL,
                `SportId` int NOT NULL,
                `StudentId` int NOT NULL,
                `TeamId` int NULL,
                `CompetitionLevel` varchar(40) NOT NULL DEFAULT 'Intra-School',
                `Position` varchar(30) NOT NULL DEFAULT 'Participation',
                `MedalType` varchar(20) NOT NULL DEFAULT 'None',
                `AchievementTitle` varchar(200) NOT NULL,
                `AchievementDescription` longtext NULL,
                `AchievementDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `CertificateNumber` varchar(80) NULL,
                `CertificateFileUrl` longtext NULL,
                `Remarks` longtext NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`AchievementId`),
                KEY `ix_sports_ach_student` (`StudentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_equipments` (
                `EquipmentId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `EquipmentCode` varchar(40) NOT NULL,
                `EquipmentName` varchar(150) NOT NULL,
                `SportId` int NULL,
                `SportCategory` varchar(80) NULL,
                `EquipmentType` varchar(80) NULL,
                `TotalQuantity` int NOT NULL DEFAULT 0,
                `AvailableQuantity` int NOT NULL DEFAULT 0,
                `DamagedQuantity` int NOT NULL DEFAULT 0,
                `LostQuantity` int NOT NULL DEFAULT 0,
                `PurchaseDate` datetime(6) NULL,
                `PurchaseCost` decimal(18,2) NOT NULL DEFAULT 0.00,
                `SupplierName` varchar(150) NULL,
                `StorageLocation` varchar(150) NULL,
                `EquipmentCondition` varchar(30) NOT NULL DEFAULT 'Good',
                `AssignedCoachId` int NULL,
                `Status` varchar(30) NOT NULL DEFAULT 'Active',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`EquipmentId`),
                KEY `ix_sports_eq_code` (`EquipmentCode`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_equipment_transactions` (
                `TransactionId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `TransactionCode` varchar(40) NOT NULL,
                `EquipmentId` int NOT NULL,
                `TransactionType` varchar(30) NOT NULL DEFAULT 'Issue',
                `Quantity` int NOT NULL DEFAULT 1,
                `CoachId` int NULL,
                `IssuedToName` varchar(150) NULL,
                `IssuedDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `ExpectedReturnDate` datetime(6) NULL,
                `ReturnedDate` datetime(6) NULL,
                `ConditionOnReturn` varchar(40) NULL,
                `ReturnedQuantity` int NOT NULL DEFAULT 0,
                `DamagedQuantity` int NOT NULL DEFAULT 0,
                `LostQuantity` int NOT NULL DEFAULT 0,
                `Remarks` longtext NULL,
                `HandledBy` varchar(120) NULL,
                `Status` varchar(30) NOT NULL DEFAULT 'Issued',
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`TransactionId`),
                KEY `ix_sports_eq_tx_eq` (`EquipmentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_competition_matches` (
                `MatchId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `MatchCode` varchar(40) NOT NULL,
                `EventId` int NOT NULL,
                `MatchTitle` varchar(150) NOT NULL,
                `MatchRound` varchar(80) NULL,
                `OpponentSchool` varchar(150) NULL,
                `OpponentDetails` longtext NULL,
                `TeamId` int NULL,
                `MatchDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `MatchTime` varchar(30) NULL,
                `Venue` varchar(150) NULL,
                `TeamScore` varchar(60) NULL,
                `OpponentScore` varchar(60) NULL,
                `WinnerName` varchar(150) NULL,
                `RunnerUpName` varchar(150) NULL,
                `Status` varchar(30) NOT NULL DEFAULT 'Scheduled',
                `Remarks` longtext NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`MatchId`),
                KEY `ix_sports_match_event` (`EventId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `sports_incidents` (
                `IncidentId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `IncidentCode` varchar(40) NOT NULL,
                `AcademicYear` varchar(40) NOT NULL,
                `StudentId` int NOT NULL,
                `SportId` int NOT NULL,
                `EventId` int NULL,
                `TimetableId` int NULL,
                `IncidentDateTime` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `InjuryDescription` longtext NOT NULL,
                `InjuryType` varchar(60) NOT NULL DEFAULT 'Sprain',
                `Severity` varchar(30) NOT NULL DEFAULT 'Minor',
                `FirstAidProvided` tinyint(1) NOT NULL DEFAULT 0,
                `FirstAidDetails` longtext NULL,
                `HospitalReferral` tinyint(1) NOT NULL DEFAULT 0,
                `HospitalDetails` longtext NULL,
                `ParentNotified` tinyint(1) NOT NULL DEFAULT 0,
                `ParentNotifiedAt` datetime(6) NULL,
                `RecoveryStatus` varchar(40) NOT NULL DEFAULT 'Under Observation',
                `FollowUpRemarks` longtext NULL,
                `ReportedBy` varchar(120) NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`IncidentId`),
                KEY `ix_sports_incident_student` (`StudentId`),
                KEY `ix_sports_incident_date` (`IncidentDateTime`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_outlets` (
                `OutletId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `Code` varchar(30) NOT NULL,
                `Name` varchar(120) NOT NULL,
                `Location` varchar(200) NULL,
                `OpenTime` varchar(15) NOT NULL DEFAULT '',
                `CloseTime` varchar(15) NOT NULL DEFAULT '',
                `FssaiLicenseNo` varchar(60) NULL,
                `FssaiValidTill` datetime(6) NULL,
                `ContactNumber` varchar(30) NULL,
                `Status` varchar(20) NOT NULL DEFAULT '',
                `IsOrderAcceptanceEnabled` tinyint(1) NOT NULL DEFAULT 0,
                `WorkingDaysJson` longtext NULL,
                `AssignedStaffJson` longtext NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedBy` varchar(120) NULL,
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`OutletId`),
                KEY `ix_canteen_outlets_code` (`Code`),
                KEY `ix_canteen_outlets_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_categories` (
                `CategoryId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `Name` varchar(120) NOT NULL,
                `Description` longtext NULL,
                `DisplayOrder` int NOT NULL DEFAULT 0,
                `Status` varchar(20) NOT NULL DEFAULT '',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`CategoryId`),
                KEY `ix_canteen_categories_order` (`DisplayOrder`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_menu_items` (
                `MenuItemId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OutletId` int NOT NULL,
                `CategoryId` int NOT NULL,
                `Code` varchar(40) NOT NULL,
                `Name` varchar(150) NOT NULL,
                `Description` longtext NULL,
                `FoodType` varchar(20) NOT NULL DEFAULT '',
                `Price` decimal(18,2) NOT NULL DEFAULT 0.00,
                `DailyCapacity` int NOT NULL DEFAULT 0,
                `RemainingCapacity` int NOT NULL DEFAULT 0,
                `LastResetDate` datetime(6) NULL,
                `Availability` varchar(25) NOT NULL DEFAULT '',
                `Status` varchar(20) NOT NULL DEFAULT '',
                `PublicationStatus` varchar(25) NOT NULL DEFAULT '',
                `ServingSize` varchar(60) NULL,
                `Calories` varchar(60) NULL,
                `ImageUrl` longtext NULL,
                `AllergensJson` longtext NULL,
                `WorkingDaysJson` longtext NULL,
                `StartTime` varchar(15) NULL,
                `EndTime` varchar(15) NULL,
                `HistoricalOrderCount` int NOT NULL DEFAULT 0,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`MenuItemId`),
                KEY `ix_canteen_menu_code` (`Code`),
                KEY `ix_canteen_menu_outlet` (`OutletId`),
                KEY `ix_canteen_menu_category` (`CategoryId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_orders` (
                `OrderId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OrderCode` varchar(50) NOT NULL,
                `Token` varchar(20) NOT NULL,
                `OutletId` int NOT NULL,
                `OrderType` varchar(30) NOT NULL DEFAULT '',
                `CustomerName` varchar(120) NOT NULL,
                `CustomerRole` varchar(40) NOT NULL DEFAULT '',
                `StudentId` int NULL,
                `StaffId` int NULL,
                `ReferenceNo` varchar(50) NULL,
                `Department` varchar(100) NULL,
                `CustomerPhone` varchar(30) NULL,
                `CustomerEmail` varchar(120) NULL,
                `Subtotal` decimal(18,2) NOT NULL DEFAULT 0.00,
                `TaxAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `PackagingFee` decimal(18,2) NOT NULL DEFAULT 0.00,
                `TotalAmount` decimal(18,2) NOT NULL DEFAULT 0.00,
                `PaymentMethod` varchar(30) NOT NULL DEFAULT '',
                `PaymentStatus` varchar(20) NOT NULL DEFAULT '',
                `Status` varchar(30) NOT NULL DEFAULT '',
                `CancellationReason` longtext NULL,
                `Notes` longtext NULL,
                `PrepStartedAt` datetime(6) NULL,
                `PrepCompletedAt` datetime(6) NULL,
                `PrepDurationSeconds` int NULL,
                `VerifiedAt` datetime(6) NULL,
                `VerifiedBy` varchar(120) NULL,
                `OrderDate` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`OrderId`),
                KEY `ix_canteen_orders_code` (`OrderCode`),
                KEY `ix_canteen_orders_token` (`Token`),
                KEY `ix_canteen_orders_status` (`Status`),
                KEY `ix_canteen_orders_date` (`OrderDate`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_order_items` (
                `OrderItemId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OrderId` int NOT NULL,
                `MenuItemId` int NOT NULL,
                `ItemName` varchar(150) NOT NULL,
                `CategoryId` int NULL,
                `CategoryName` varchar(100) NULL,
                `VariantName` varchar(100) NULL,
                `UnitPrice` decimal(18,2) NOT NULL DEFAULT 0.00,
                `Quantity` int NOT NULL DEFAULT 0,
                `TotalPrice` decimal(18,2) NOT NULL DEFAULT 0.00,
                PRIMARY KEY (`OrderItemId`),
                KEY `ix_canteen_oi_order` (`OrderId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_order_timelines` (
                `TimelineId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OrderId` int NOT NULL,
                `Status` varchar(30) NOT NULL,
                `Note` varchar(500) NULL,
                `OperatorName` varchar(120) NULL,
                `Timestamp` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`TimelineId`),
                KEY `ix_canteen_tl_order` (`OrderId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_inventory_items` (
                `ItemId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OutletId` int NULL,
                `StoreType` varchar(20) NOT NULL DEFAULT '',
                `ItemCode` varchar(40) NOT NULL,
                `IngredientName` varchar(120) NOT NULL,
                `Category` varchar(60) NOT NULL DEFAULT '',
                `AvailableQuantity` decimal(18,2) NOT NULL DEFAULT 0.00,
                `Unit` varchar(25) NOT NULL DEFAULT '',
                `ReorderLevel` decimal(18,2) NOT NULL DEFAULT 0.00,
                `CostPerUnit` decimal(18,2) NOT NULL DEFAULT 0.00,
                `BatchNumber` varchar(60) NULL,
                `ExpiryDate` datetime(6) NULL,
                `SupplierName` varchar(120) NULL,
                `Status` varchar(30) NOT NULL DEFAULT '',
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` datetime(6) NULL,
                PRIMARY KEY (`ItemId`),
                KEY `ix_canteen_inv_outlet` (`OutletId`),
                KEY `ix_canteen_inv_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_stock_movements` (
                `MovementId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `ItemId` int NOT NULL,
                `OutletId` int NULL,
                `MovementType` varchar(30) NOT NULL DEFAULT '',
                `Quantity` decimal(18,2) NOT NULL DEFAULT 0.00,
                `BalanceAfter` decimal(18,2) NOT NULL DEFAULT 0.00,
                `BatchNumber` varchar(60) NULL,
                `ExpiryDate` datetime(6) NULL,
                `Reference` varchar(60) NULL,
                `Reason` varchar(500) NOT NULL,
                `PerformedBy` varchar(120) NOT NULL DEFAULT '',
                `DateTime` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                PRIMARY KEY (`MovementId`),
                KEY `ix_canteen_mov_item` (`ItemId`),
                KEY `ix_canteen_mov_date` (`DateTime`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_stock_requests` (
                `RequestId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `RequestCode` varchar(40) NOT NULL,
                `OutletId` int NOT NULL,
                `ItemId` int NULL,
                `ItemCode` varchar(50) NULL,
                `ItemName` varchar(120) NOT NULL,
                `Category` varchar(60) NOT NULL DEFAULT '',
                `RequestedQuantity` decimal(18,2) NOT NULL DEFAULT 0.00,
                `IssuedQuantity` decimal(18,2) NULL,
                `Unit` varchar(25) NOT NULL DEFAULT '',
                `Urgency` varchar(25) NOT NULL DEFAULT '',
                `Status` varchar(30) NOT NULL DEFAULT '',
                `Notes` longtext NULL,
                `AdminNotes` longtext NULL,
                `RejectionReason` longtext NULL,
                `RequiredByDate` datetime(6) NULL,
                `RequestedBy` varchar(120) NOT NULL DEFAULT '',
                `DispatchedBy` varchar(120) NULL,
                `ReceivedBy` varchar(120) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `DispatchedAt` datetime(6) NULL,
                `ReceivedAt` datetime(6) NULL,
                `UpdatedAt` datetime(6) NULL,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`RequestId`),
                KEY `ix_canteen_sr_outlet` (`OutletId`),
                KEY `ix_canteen_sr_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_feedback` (
                `FeedbackId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OutletId` int NULL,
                `OrderCode` varchar(50) NULL,
                `CustomerName` varchar(120) NOT NULL,
                `CustomerRole` varchar(40) NOT NULL DEFAULT '',
                `Rating` int NOT NULL DEFAULT 0,
                `Category` varchar(60) NOT NULL DEFAULT '',
                `Subject` varchar(180) NOT NULL,
                `Message` longtext NOT NULL,
                `Status` varchar(25) NOT NULL DEFAULT '',
                `ResolutionNote` longtext NULL,
                `ResolvedBy` varchar(120) NULL,
                `ResolvedAt` datetime(6) NULL,
                `CreatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `IsDeleted` tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (`FeedbackId`),
                KEY `ix_canteen_fb_status` (`Status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `canteen_settings` (
                `SettingId` int NOT NULL AUTO_INCREMENT,
                `TenantId` varchar(64) NULL DEFAULT 'tenant-default',
                `OutletId` int NULL,
                `GstPercentage` decimal(10,2) NOT NULL DEFAULT 0.00,
                `PackagingFee` decimal(18,2) NOT NULL DEFAULT 0.00,
                `AutoExpireUnpaidMinutes` int NOT NULL DEFAULT 0,
                `PickupHoldMinutes` int NOT NULL DEFAULT 0,
                `CancellationPolicy` varchar(50) NOT NULL DEFAULT '',
                `UpiVpa` varchar(120) NULL,
                `MerchantName` varchar(150) NULL,
                `AllowUpi` tinyint(1) NOT NULL DEFAULT 0,
                `AllowCards` tinyint(1) NOT NULL DEFAULT 0,
                `AllowWallet` tinyint(1) NOT NULL DEFAULT 0,
                `AllowCash` tinyint(1) NOT NULL DEFAULT 0,
                `BranchId` int NULL,
                `BranchName` varchar(120) NULL,
                `UpdatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`SettingId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;"
        };

        foreach (var sql in tableSqls)
        {
            try
            {
                context.Database.ExecuteSqlRaw(sql);
            }
            catch { }
        }

        try
        {
            context.Database.ExecuteSqlRaw(@"
                INSERT INTO `automated_id_formats` (`FormatKey`, `Name`, `Prefix`, `StartNo`, `Padding`, `IncludeYear`, `Separator`, `Position`, `IsCustom`)
                VALUES 
                ('student', 'Student ID', '', 0, 0, 1, '', '', 0),
                ('teaching', 'Teaching Staff ID', '', 0, 0, 1, '', '', 0),
                ('non-teaching', 'Non-Teaching Staff ID', '', 0, 0, 1, '', '', 0),
                ('admission', 'Admission No', '', 0, 0, 1, '', '', 0)
                ON DUPLICATE KEY UPDATE `FormatKey`=`FormatKey`;");
        }
        catch { }

        void EnsureColumnExists(string table, string column, string columnDef)
        {
            try
            {
                var conn = context.Database.GetDbConnection();
                bool closeConn = false;
                if (conn.State != System.Data.ConnectionState.Open)
                {
                    conn.Open();
                    closeConn = true;
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = '{table.ToLower()}' AND LOWER(COLUMN_NAME) = '{column.ToLower()}';";
                    var count = Convert.ToInt32(cmd.ExecuteScalar());
                    if (count == 0)
                    {
                        cmd.CommandText = $"ALTER TABLE `{table}` ADD COLUMN `{column}` {columnDef};";
                        cmd.ExecuteNonQuery();
                    }
                }

                if (closeConn) conn.Close();
            }
            catch { }
        }

                void EnsureColumnWidened(string table, string column, string columnDef)
        {
            try
            {
                var conn = context.Database.GetDbConnection();
                bool closeConn = false;
                if (conn.State != System.Data.ConnectionState.Open)
                {
                    conn.Open();
                    closeConn = true;
                }

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = $"ALTER TABLE {table} MODIFY COLUMN {column} {columnDef};";
                    cmd.ExecuteNonQuery();
                }

                if (closeConn) conn.Close();
            }
            catch { }
        }

        EnsureColumnExists("platform_company_profile", "Address", "varchar(500) NULL");
        EnsureColumnExists("payroll_configs", "LeaveRulesJson", "LONGTEXT NULL");
        EnsureColumnExists("payroll_configs", "AttendanceRulesJson", "LONGTEXT NULL");
        EnsureColumnExists("payroll_configs", "DeductionRulesJson", "LONGTEXT NULL");
        EnsureColumnExists("payroll_configs", "CycleJson", "LONGTEXT NULL");
        EnsureColumnExists("payroll_configs", "OvertimeJson", "LONGTEXT NULL");
        EnsureColumnExists("uniform_types", "IncludedItemsJson", "LONGTEXT NULL");
        EnsureColumnExists("uniform_sizes", "ShoulderSpec", "VARCHAR(50) NULL");

        EnsureColumnExists("sports_coaches", "Certifications", "VARCHAR(350) NULL");
        EnsureColumnExists("sports_coaches", "AssignedSportIdsJson", "LONGTEXT NULL");
        EnsureColumnExists("sports_coaches", "AssignedClassIdsJson", "LONGTEXT NULL");
        EnsureColumnExists("sports_registrations", "MedicalCertificateUrl", "LONGTEXT NULL");
        EnsureColumnExists("sports_registrations", "MedicalRestrictions", "LONGTEXT NULL");
        EnsureColumnExists("sports_registrations", "EmergencyContact", "VARCHAR(150) NULL");
        EnsureColumnExists("sports_registrations", "FitnessAssessmentDate", "datetime(6) NULL");
        EnsureColumnExists("sports_registrations", "ConsentStatus", "VARCHAR(20) NOT NULL DEFAULT 'Pending'");
        EnsureColumnExists("sports_registrations", "ConsentDate", "datetime(6) NULL");
        EnsureColumnExists("sports_registrations", "ConsentDocumentUrl", "LONGTEXT NULL");
        EnsureColumnExists("sports_events", "ParticipatingSchoolsJson", "LONGTEXT NULL");
        EnsureColumnExists("sports_events", "WinnerName", "VARCHAR(150) NULL");
        EnsureColumnExists("sports_events", "RunnerUpName", "VARCHAR(150) NULL");
        EnsureColumnExists("sports_equipments", "LostQuantity", "int NOT NULL DEFAULT 0");
        EnsureColumnExists("sports_equipment_transactions", "LostQuantity", "int NOT NULL DEFAULT 0");

        EnsureColumnExists("transport_drivers", "EmployeeId", "varchar(50) NULL");
        EnsureColumnExists("transport_drivers", "Email", "varchar(150) NULL");
        EnsureColumnExists("transport_drivers", "AlternateMobileNumber", "varchar(20) NULL DEFAULT ''");
        EnsureColumnExists("transport_drivers", "Address", "varchar(255) NULL DEFAULT ''");
        EnsureColumnExists("transport_drivers", "BloodGroup", "varchar(10) NULL DEFAULT ''");
        EnsureColumnExists("transport_drivers", "EmergencyContactName", "varchar(100) NULL DEFAULT ''");
        EnsureColumnExists("transport_drivers", "EmergencyContactNumber", "varchar(20) NULL DEFAULT ''");
        EnsureColumnExists("transport_drivers", "AssignedVehicleId", "bigint NULL");

        EnsureColumnExists("branches", "BranchName", "varchar(150) NOT NULL");
        EnsureColumnExists("branches", "BranchCode", "varchar(50) NOT NULL DEFAULT ''");
        EnsureColumnExists("branches", "Address", "varchar(500) NULL");
        EnsureColumnExists("branches", "Phone", "varchar(50) NULL");
        EnsureColumnExists("branches", "Email", "varchar(100) NULL");
        EnsureColumnExists("branches", "Status", "varchar(20) NOT NULL DEFAULT 'Active'");

        EnsureColumnExists("Branches", "BranchName", "varchar(150) NOT NULL");
        EnsureColumnExists("Branches", "BranchCode", "varchar(50) NOT NULL DEFAULT ''");
        EnsureColumnExists("Branches", "Address", "varchar(500) NULL");
        EnsureColumnExists("Branches", "Phone", "varchar(50) NULL");
        EnsureColumnExists("Branches", "Email", "varchar(100) NULL");
        EnsureColumnExists("Branches", "Status", "varchar(20) NOT NULL DEFAULT 'Active'");

        try
        {
            var conn = context.Database.GetDbConnection();
            bool closeConn = false;
            if (conn.State != System.Data.ConnectionState.Open) { conn.Open(); closeConn = true; }
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "UPDATE `branches` SET `BranchCode` = CONCAT('BR-', `BranchId`) WHERE `BranchCode` IS NULL OR `BranchCode` = '';";
                cmd.ExecuteNonQuery();
            }
            if (closeConn) conn.Close();
        }
        catch { }

        void EnsureColumnRenamed(string table, string oldColumn, string newColumn, string columnDef)
        {
            // Already migrated
        }

        EnsureColumnRenamed("classes", "ClassId", "id", "int NOT NULL AUTO_INCREMENT");
        EnsureColumnRenamed("classes", "Status", "status", "varchar(20) NOT NULL DEFAULT 'Active'");
        EnsureColumnRenamed("classes", "Remarks", "remarks", "longtext NULL");
        EnsureColumnRenamed("classes", "UpdatedAt", "updated_at", "datetime(6) NULL");

        EnsureColumnExists("classes", "id", "int NOT NULL AUTO_INCREMENT");
        EnsureColumnExists("classes", "ClassName", "varchar(100) NULL");
        EnsureColumnExists("classes", "CampusLocation", "varchar(100) NULL");
        EnsureColumnExists("classes", "AcademicYear", "varchar(20) NOT NULL DEFAULT '2026-2027'");
        EnsureColumnExists("classes", "DisplayOrder", "int NULL");
        EnsureColumnExists("classes", "status", "varchar(20) NOT NULL DEFAULT 'Active'");
        EnsureColumnExists("classes", "remarks", "longtext NULL");
        EnsureColumnExists("classes", "CreatedAt", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists("classes", "updated_at", "datetime(6) NULL");

        EnsureColumnExists("Subjects", "DepartmentId", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("subjects", "DepartmentId", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("transport_routes", "VehicleId", "bigint NULL");
        EnsureColumnExists("transport_routes", "PickupPoint", "varchar(255) NULL");
        EnsureColumnExists("transport_routes", "DropPoint", "varchar(255) NULL");
        EnsureColumnExists("transport_routes", "RouteName", "varchar(150) NULL");
        EnsureColumnExists("transport_routes", "RouteCode", "varchar(30) NULL");
        EnsureColumnExists("transport_routes", "IsDeleted", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("transport_drivers", "EmployeeId", "varchar(50) NULL");
        EnsureColumnExists("transport_drivers", "LicenceNumber", "varchar(50) NULL");
        EnsureColumnExists("transport_drivers", "LicenceExpiry", "datetime(6) NULL");
        EnsureColumnExists("transport_drivers", "AlternateMobileNumber", "varchar(20) NULL");
        EnsureColumnExists("transport_drivers", "Email", "varchar(100) NULL");
        EnsureColumnExists("transport_drivers", "Address", "varchar(255) NULL");
        EnsureColumnExists("transport_drivers", "BloodGroup", "varchar(10) NULL");
        EnsureColumnExists("transport_drivers", "EmergencyContactName", "varchar(100) NULL");
        EnsureColumnExists("transport_drivers", "EmergencyContactNumber", "varchar(20) NULL");
        EnsureColumnExists("transport_drivers", "AssignedVehicleId", "bigint NULL");
        EnsureColumnExists("transport_drivers", "IsDeleted", "tinyint(1) NOT NULL DEFAULT 0");
// =========================================================
// FINANCE MANAGEMENT
// =========================================================

        EnsureColumnExists("transport_attendants", "EmployeeId", "varchar(100) NULL");
        EnsureColumnExists("transport_attendants", "Gender", "varchar(50) NULL");
        EnsureColumnExists("transport_attendants", "BranchName", "varchar(255) NULL");
        EnsureColumnExists("transport_attendants", "AlternateMobileNumber", "varchar(100) NULL");
        EnsureColumnExists("transport_attendants", "Address", "text NULL");
        EnsureColumnExists("transport_attendants", "BloodGroup", "varchar(20) NULL");
        EnsureColumnExists("transport_attendants", "EmergencyContactName", "varchar(255) NULL");
        EnsureColumnExists("transport_attendants", "EmergencyContactNumber", "varchar(100) NULL");
        EnsureColumnExists("transport_attendants", "AssignedVehicleId", "bigint NULL");

        EnsureColumnWidened("transport_attendants", "MobileNumber", "varchar(100) NOT NULL");
        EnsureColumnWidened("transport_attendants", "AlternateMobileNumber", "varchar(100) NULL");
        EnsureColumnWidened("transport_attendants", "EmergencyContactNumber", "varchar(100) NULL");
        EnsureColumnWidened("transport_attendants", "Address", "text NULL");
        EnsureColumnWidened("transport_attendants", "AttendantName", "varchar(255) NOT NULL");
        EnsureColumnWidened("transport_attendants", "BranchName", "varchar(255) NULL");
        EnsureColumnWidened("transport_attendants", "EmployeeId", "varchar(100) NULL");
        EnsureColumnWidened("transport_attendants", "EmergencyContactName", "varchar(255) NULL");

        EnsureColumnWidened("transport_drivers", "MobileNumber", "varchar(100) NULL");
        EnsureColumnWidened("transport_drivers", "AlternateMobileNumber", "varchar(100) NULL");
        EnsureColumnWidened("transport_drivers", "EmergencyContactNumber", "varchar(100) NULL");
        EnsureColumnWidened("transport_drivers", "DriverName", "varchar(255) NULL");
        EnsureColumnWidened("transport_drivers", "EmployeeId", "varchar(100) NULL");
        EnsureColumnExists("transport_pickup_points", "DropTime", "time(6) NOT NULL DEFAULT '16:15:00'");
        EnsureColumnExists("transport_pickup_points", "PickupTime", "time(6) NOT NULL DEFAULT '07:30:00'");
        EnsureColumnExists("transport_pickup_points", "Landmark", "varchar(250) NULL");
        EnsureColumnExists("transport_pickup_points", "SequenceNo", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("transport_pickup_points", "DistanceFromStart", "decimal(10,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists("transport_pickup_points", "MonthlyFee", "decimal(10,2) NOT NULL DEFAULT 1200.00");
        EnsureColumnExists("transport_pickup_points", "IsDeleted", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("transport_vehicle_assignments", "AttendantId", "bigint NULL");
        EnsureColumnExists("transport_vehicle_assignments", "BranchName", "varchar(100) NULL");
        EnsureColumnExists("transport_vehicle_assignments", "AcademicYear", "varchar(50) NULL");
        EnsureColumnExists("transport_vehicle_assignments", "MorningTripTime", "varchar(50) NULL");
        EnsureColumnExists("transport_vehicle_assignments", "EveningTripTime", "varchar(50) NULL");
        EnsureColumnExists("transport_vehicle_assignments", "AssignmentDate", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists("transport_vehicle_assignments", "Shift", "varchar(20) NULL");
        EnsureColumnExists("transport_vehicle_assignments", "IsDeleted", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("student_transport_assignments", "Remarks", "varchar(255) NULL");
        EnsureColumnExists("student_transport_assignments", "IsDeleted", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("hostel_wardens", "StaffId", "int NULL");
        EnsureColumnExists("admission_applications", "StudentType", "varchar(50) NOT NULL DEFAULT 'Day Scholar'");
        EnsureColumnExists("admission_applications", "AllocatedBedId", "varchar(50) NULL");
        EnsureColumnExists("admission_applications", "IsDeleted", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("admission_applications", "AdmissionNo", "varchar(100) NULL");
        EnsureColumnExists("admission_applications", "HostelSecurityDepositPaid", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("admission_applications", "SecurityDepositAmount", "decimal(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists("admission_applications", "SecurityDepositReceiptNo", "varchar(100) NULL");
        EnsureColumnExists("admission_applications", "AcademicYear", "varchar(100) NULL");
        EnsureColumnExists("admission_applications", "AdmissionFeePaid", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("admission_applications", "AdmissionFeeAmount", "decimal(18,2) NULL");
        EnsureColumnExists("admission_applications", "AdmissionFeeReceiptNo", "varchar(100) NULL");
        EnsureColumnExists("dynamicfeestructures", "PaymentRequirement", "varchar(100) NOT NULL DEFAULT 'Pay After Enrollment'");
        EnsureColumnExists("dynamicfeestructures", "PreEnrollmentAmount", "decimal(18,2) NOT NULL DEFAULT 0.00");
        EnsureColumnExists("admissions", "academic_year", "varchar(100) NULL");
        EnsureColumnExists("admission_applications", "BranchName", "varchar(100) NULL");
        EnsureColumnExists("admissions", "academic_year", "varchar(100) NULL");
        EnsureColumnExists("uniform_fee_configs", "Branch", "varchar(100) NULL");
        EnsureColumnExists("uniform_fee_configs", "UniformItemId", "varchar(50) NULL");
        EnsureColumnExists("uniform_fee_configs", "FeePlan", "varchar(50) NULL DEFAULT 'Annual'");
        EnsureColumnExists("uniform_fee_configs", "EffectiveFrom", "varchar(50) NULL");
        EnsureColumnExists("uniform_fee_configs", "UpdatedAt", "datetime NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP");
        EnsureColumnExists("student_bed_allocations", "RegistrationNo", "varchar(100) NULL");
        EnsureColumnExists("student_bed_allocations", "StudentName", "varchar(150) NULL");
        EnsureColumnExists("student_bed_allocations", "StudentId", "int NULL");
        EnsureColumnExists("student_transport_assignments", "AdmissionNo", "varchar(50) NOT NULL DEFAULT ''");
        EnsureColumnExists("student_transport_assignments", "StudentId", "bigint NULL");
        EnsureColumnExists("transport_routes", "Description", "varchar(500) NULL");

        EnsureColumnExists("departments", "DepartmentName", "varchar(150) NULL");
        EnsureColumnExists("departments", "DepartmentCode", "varchar(50) NULL");
        EnsureColumnExists("departments", "Description", "varchar(500) NULL");
        EnsureColumnExists("departments", "Status", "varchar(20) NOT NULL DEFAULT 'Active'");
        EnsureColumnExists("departments", "HeadOfDepartment", "varchar(150) NULL");
        EnsureColumnExists("departments", "head_of_department", "varchar(150) NULL");
        EnsureColumnExists("departments", "Category", "varchar(50) NULL DEFAULT 'Teaching'");
        EnsureColumnExists("departments", "category", "varchar(50) NULL DEFAULT 'Teaching'");
        EnsureColumnExists("departments", "CreatedDate", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");

        EnsureColumnExists("circulars", "Title", "varchar(255) NOT NULL DEFAULT ''");
        EnsureColumnExists("circulars", "Category", "varchar(100) NULL DEFAULT 'SPORTS • ALL'");
        EnsureColumnExists("circulars", "Content", "text NULL");
        EnsureColumnExists("circulars", "TargetAudience", "varchar(100) NULL DEFAULT 'ALL'");
        EnsureColumnExists("circulars", "CreatedDate", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists("circulars", "Author", "varchar(150) NULL DEFAULT 'School Administration'");
        EnsureColumnExists("circulars", "DeliveredCount", "int NOT NULL DEFAULT 1420");
        EnsureColumnExists("circulars", "IsPinned", "tinyint(1) NOT NULL DEFAULT 0");
        EnsureColumnExists("circulars", "SmsSent", "tinyint(1) NOT NULL DEFAULT 1");
        EnsureColumnExists("circulars", "EmailSent", "tinyint(1) NOT NULL DEFAULT 1");
        EnsureColumnExists("circulars", "PushDelivered", "tinyint(1) NOT NULL DEFAULT 1");

        EnsureColumnExists("meetings", "MeetingAudience", "varchar(100) NULL DEFAULT 'Individual Meeting'");
        EnsureColumnExists("meetings", "ParticipantType", "varchar(50) NULL DEFAULT 'Parent'");
        EnsureColumnExists("meetings", "ParticipantName", "varchar(150) NULL");
        EnsureColumnExists("meetings", "ParticipantPhone", "varchar(30) NULL");
        EnsureColumnExists("meetings", "WardStudentName", "varchar(150) NULL");
        EnsureColumnExists("meetings", "WardAdmissionNo", "varchar(50) NULL");
        EnsureColumnExists("meetings", "WardClass", "varchar(50) NULL");
        EnsureColumnExists("meetings", "MeetingTitle", "varchar(255) NOT NULL DEFAULT ''");
        EnsureColumnExists("meetings", "Agenda", "text NULL");
        EnsureColumnExists("meetings", "MeetingMode", "varchar(50) NULL DEFAULT 'In-Person'");
        EnsureColumnExists("meetings", "Building", "varchar(150) NULL DEFAULT 'Academic Block A'");
        EnsureColumnExists("meetings", "Floor", "varchar(50) NULL DEFAULT '1st Floor'");
        EnsureColumnExists("meetings", "MeetingRoom", "varchar(150) NULL DEFAULT 'Conference Room 102'");
        EnsureColumnExists("meetings", "RoomCapacity", "int NOT NULL DEFAULT 15");
        EnsureColumnExists("meetings", "OnlineMeetingUrl", "varchar(500) NULL");
        EnsureColumnExists("meetings", "MeetingDate", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists("meetings", "StartTime", "varchar(20) NULL DEFAULT '10:00'");
        EnsureColumnExists("meetings", "EndTime", "varchar(20) NULL DEFAULT '10:30'");
        EnsureColumnExists("meetings", "MeetingStatus", "varchar(50) NULL DEFAULT 'SCHEDULED'");
        EnsureColumnExists("meetings", "Priority", "varchar(50) NULL DEFAULT 'Normal'");
        EnsureColumnExists("meetings", "AttendancePolicy", "varchar(50) NULL DEFAULT 'Mandatory'");
        EnsureColumnExists("meetings", "Recurrence", "varchar(100) NULL DEFAULT 'None (One-time)'");
        EnsureColumnExists("meetings", "TotalRecipients", "int NOT NULL DEFAULT 47");
        EnsureColumnExists("meetings", "OrganizerName", "varchar(150) NULL DEFAULT 'Administrator'");
        EnsureColumnExists("meetings", "OrganizerRole", "varchar(50) NULL DEFAULT 'Admin'");
        EnsureColumnExists("hostel_blocks", "HostelName", "varchar(150) NULL");
        EnsureColumnExists("hostel_blocks", "hostel_name", "varchar(150) NULL");
        EnsureColumnExists("hostel_blocks", "HostelCode", "varchar(50) NULL");
        EnsureColumnExists("hostel_blocks", "hostel_code", "varchar(50) NULL");
        EnsureColumnExists("hostel_blocks", "HostelType", "varchar(50) NULL DEFAULT 'Boys Hostel'");
        EnsureColumnExists("hostel_blocks", "hostel_type", "varchar(50) NULL DEFAULT 'Boys Hostel'");
        EnsureColumnExists("hostel_blocks", "TotalFloors", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("hostel_blocks", "total_floors", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("hostel_blocks", "WardenName", "varchar(150) NULL");
        EnsureColumnExists("hostel_blocks", "warden_name", "varchar(150) NULL");
        EnsureColumnExists("hostel_blocks", "PrimaryMobileNumber", "varchar(20) NULL");
        EnsureColumnExists("hostel_blocks", "primary_mobile_number", "varchar(20) NULL");
        EnsureColumnExists("hostel_blocks", "AlternateMobileNumber", "varchar(20) NULL");
        EnsureColumnExists("hostel_blocks", "alternate_mobile_number", "varchar(20) NULL");
        EnsureColumnExists("hostel_blocks", "Email", "varchar(150) NULL");
        EnsureColumnExists("hostel_blocks", "email", "varchar(150) NULL");
        EnsureColumnExists("hostel_blocks", "Status", "varchar(20) NULL DEFAULT 'Active'");
        EnsureColumnExists("hostel_blocks", "status", "varchar(20) NULL DEFAULT 'Active'");
        EnsureColumnExists("hostel_blocks", "Address", "varchar(500) NULL");
        EnsureColumnExists("hostel_blocks", "address", "varchar(500) NULL");
        EnsureColumnExists("hostel_blocks", "CreatedAt", "datetime(6) NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists("hostel_blocks", "created_at", "datetime(6) NULL DEFAULT CURRENT_TIMESTAMP(6)");

        EnsureColumnExists("room_type_configs", "room_type_specification", "varchar(150) NULL");
        EnsureColumnExists("room_type_configs", "bed_capacity", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("room_type_configs", "ac_type", "varchar(20) NULL DEFAULT 'Non-AC'");
        EnsureColumnExists("room_type_configs", "status", "varchar(20) NULL DEFAULT 'Active'");
        EnsureColumnExists("room_type_configs", "description", "varchar(500) NULL");
        EnsureColumnExists("room_type_configs", "layout_note", "varchar(255) NULL");

        EnsureColumnExists("room_masters", "hostel_id", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("room_masters", "room_type_id", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("room_masters", "floor_level", "varchar(50) NULL");
        EnsureColumnExists("room_masters", "room_number", "varchar(50) NULL");
        EnsureColumnExists("room_masters", "status", "varchar(20) NULL DEFAULT 'Available'");

        EnsureColumnExists("hostel_wardens", "hostel_id", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("hostel_wardens", "staff_id", "int NULL");
        EnsureColumnExists("hostel_wardens", "warden_name", "varchar(150) NULL");
        EnsureColumnExists("hostel_wardens", "mobile_number", "varchar(20) NULL");
        EnsureColumnExists("hostel_wardens", "floor_level", "varchar(50) NULL");

        EnsureColumnExists("student_bed_allocations", "hostel_id", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("student_bed_allocations", "room_id", "int NOT NULL DEFAULT 1");
        EnsureColumnExists("student_bed_allocations", "bed_number", "varchar(50) NULL");
        EnsureColumnExists("student_bed_allocations", "joining_date", "datetime(6) NULL");
        EnsureColumnExists("student_bed_allocations", "status", "varchar(30) NULL DEFAULT 'Active'");
        EnsureColumnExists("transport_routes", "MinRangeKm", "decimal(18,2) NOT NULL DEFAULT 5.00");
        EnsureColumnExists("transport_routes", "NonAcBaseFare", "decimal(18,2) NOT NULL DEFAULT 1000.00");
        EnsureColumnExists("transport_routes", "NonAcRatePerKm", "decimal(18,2) NOT NULL DEFAULT 100.00");
        EnsureColumnExists("transport_routes", "AcBaseFare", "decimal(18,2) NOT NULL DEFAULT 1200.00");
        EnsureColumnExists("transport_routes", "AcRatePerKm", "decimal(18,2) NOT NULL DEFAULT 150.00");
        EnsureColumnExists("departments", "Category", "varchar(50) NULL DEFAULT 'Teaching'");
        EnsureColumnExists("departments", "category", "varchar(50) NULL DEFAULT 'Teaching'");
        EnsureColumnExists("departments", "HeadOfDepartment", "varchar(150) NULL");
        EnsureColumnExists("departments", "head_of_department", "varchar(150) NULL");

        // Homework table: ClassRoom column missing from MySQL but present in EF Core model
        EnsureColumnExists("homeworks", "ClassRoom", "varchar(150) NOT NULL DEFAULT 'Class 10-A'");
        EnsureColumnExists("homeworks", "ClassName", "varchar(150) NOT NULL DEFAULT 'Class 10-A'");
        EnsureColumnExists("homeworks", "SubjectName", "varchar(150) NOT NULL DEFAULT 'Mathematics'");
        EnsureColumnExists("homeworks", "Title", "varchar(255) NOT NULL DEFAULT 'Homework'");
        EnsureColumnExists("homeworks", "Topic", "varchar(255) NULL");
        EnsureColumnExists("homeworks", "Description", "longtext NULL");
        EnsureColumnExists("homeworks", "DueDate", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        EnsureColumnExists("homeworks", "PublishedTo", "varchar(100) NOT NULL DEFAULT 'Entire Class'");
        EnsureColumnExists("homeworks", "Status", "varchar(50) NOT NULL DEFAULT 'PUBLISHED'");
        EnsureColumnExists("homeworks", "AttachmentFileName", "varchar(255) NULL");
        EnsureColumnExists("homeworks", "AttachmentUrl", "varchar(500) NULL");
        EnsureColumnExists("homeworks", "TeacherName", "varchar(150) NOT NULL DEFAULT 'Teacher'");
        EnsureColumnExists("homeworks", "SubmissionsCount", "int NOT NULL DEFAULT 0");
        EnsureColumnExists("homeworks", "CreatedAt", "datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");

        EnsureColumnExists("users", "SchoolId", "int NULL");

        var staffTables = new[] { "staff" };
        foreach (var tbl in staffTables)
        {
            EnsureColumnExists(tbl, "AccountHolderName", "varchar(150) NULL");
            EnsureColumnExists(tbl, "AccountNumber", "varchar(50) NULL");
            EnsureColumnExists(tbl, "BankName", "varchar(150) NULL");
            EnsureColumnExists(tbl, "BranchName", "varchar(150) NULL");
            EnsureColumnExists(tbl, "IfscCode", "varchar(50) NULL");
            EnsureColumnExists(tbl, "UpiId", "varchar(100) NULL");
            EnsureColumnExists(tbl, "Gender", "varchar(20) NULL");
            EnsureColumnExists(tbl, "ResidentialAddress", "varchar(500) NULL");
            EnsureColumnExists(tbl, "EmployeeCategory", "varchar(100) NULL");
            EnsureColumnExists(tbl, "JoiningDate", "datetime NULL");
            EnsureColumnExists(tbl, "Qualification", "varchar(150) NULL");
            EnsureColumnExists(tbl, "PrimarySubject", "varchar(150) NULL");
            EnsureColumnExists(tbl, "Specialization", "varchar(150) NULL");
            EnsureColumnExists(tbl, "SystemRole", "varchar(100) NULL");
            EnsureColumnExists(tbl, "CasualLeaveBalance", "int NOT NULL DEFAULT 10");
            EnsureColumnExists(tbl, "SickLeaveBalance", "int NOT NULL DEFAULT 10");
            EnsureColumnExists(tbl, "EarnedLeaveBalance", "int NOT NULL DEFAULT 15");
            EnsureColumnExists(tbl, "GrossSalary", "decimal(18,2) NULL");
            EnsureColumnExists(tbl, "NetSalary", "decimal(18,2) NULL");
            EnsureColumnExists(tbl, "SalaryStructureId", "int NULL");
            EnsureColumnExists(tbl, "SalaryStructureName", "varchar(150) NULL");
            EnsureColumnExists(tbl, "SalaryStructureEffectiveDate", "datetime NULL");
        }

        try
        {
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `FirstName` = '' WHERE `FirstName` IS NULL;");
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `LastName` = '' WHERE `LastName` IS NULL;");
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `Email` = '' WHERE `Email` IS NULL;");
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `EmployeeId` = CONCAT('EMP', `StaffId`) WHERE `EmployeeId` IS NULL OR `EmployeeId` = '';");
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `EmployeeCategory` = 'Non-Teaching Staff' WHERE `Designation` LIKE '%Warden%' OR `Designation` LIKE '%Driver%' OR `Designation` LIKE '%Security%';");
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `EmployeeCategory` = 'Teaching Staff' WHERE (`EmployeeCategory` IS NULL OR `EmployeeCategory` = '') AND (`Designation` LIKE '%Teacher%' OR `Designation` LIKE '%Faculty%' OR `Designation` LIKE '%Professor%' OR `Designation` LIKE '%Lead%' OR `Designation` LIKE '%Mathematics%' OR `Designation` LIKE '%Science%');");
            context.Database.ExecuteSqlRaw("UPDATE `staff` SET `EmployeeCategory` = 'Non-Teaching Staff' WHERE `EmployeeCategory` IS NULL OR `EmployeeCategory` = '';");
            context.Database.ExecuteSqlRaw("UPDATE `subjects` SET `SubjectCode` = CONCAT('SUB', `SubjectId`) WHERE `SubjectCode` IS NULL OR `SubjectCode` = '';");
            context.Database.ExecuteSqlRaw("UPDATE `subjects` SET `SubjectName` = 'General Subject' WHERE `SubjectName` IS NULL OR `SubjectName` = '';");
        }
        catch { }

        try
        {
            EnsureColumnExists("otp_verifications", "UserId", "int NULL");
            EnsureColumnExists("otp_verifications", "AdminId", "int NULL");
            
            bool constraintExists = false;
            try
            {
                var conn = Microsoft.EntityFrameworkCore.RelationalDatabaseFacadeExtensions.GetDbConnection(context.Database);
                bool closeConn = false;
                if (conn.State != System.Data.ConnectionState.Open)
                {
                    conn.Open();
                    closeConn = true;
                }
                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_otp_admins' AND CONSTRAINT_TYPE = 'FOREIGN KEY';";
                    var result = cmd.ExecuteScalar();
                    if (result != null && Convert.ToInt32(result) > 0)
                    {
                        constraintExists = true;
                    }
                }
                if (closeConn)
                {
                    conn.Close();
                }
            }
            catch { }

            if (!constraintExists)
            {
                try { context.Database.ExecuteSqlRaw("ALTER TABLE `otp_verifications` ADD CONSTRAINT `fk_otp_admins` FOREIGN KEY (`AdminId`) REFERENCES `admins` (`AdminId`) ON DELETE CASCADE;"); } catch { }
            }

            context.Database.ExecuteSqlRaw(@"
                INSERT INTO `admins` (`FullName`, `Email`, `MobileNumber`, `PasswordHash`, `Role`, `IsEmailVerified`, `IsMobileVerified`, `CreatedAt`, `SchoolId`)
                SELECT `FullName`, `Email`, `MobileNumber`, `PasswordHash`, 'Admin', `IsEmailVerified`, `IsMobileVerified`, `CreatedAt`, `SchoolId`
                FROM `users`
                WHERE `Role` = 'Admin' AND `MobileNumber` NOT IN (SELECT `MobileNumber` FROM `admins`);");

            context.Database.ExecuteSqlRaw(@"
                INSERT INTO `admin_roles_junction` (`AdminId`, `RoleId`)
                SELECT a.`AdminId`, ur.`RoleId`
                FROM `user_roles` ur
                JOIN `users` u ON u.`UserId` = ur.`UserId`
                JOIN `admins` a ON a.`MobileNumber` = u.`MobileNumber`
                WHERE u.`Role` = 'Admin' AND NOT EXISTS (
                    SELECT 1 FROM `admin_roles_junction` arj WHERE arj.`AdminId` = a.`AdminId` AND arj.`RoleId` = ur.`RoleId`
                );");

            context.Database.ExecuteSqlRaw(@"
                DELETE ur
                FROM `user_roles` ur
                JOIN `users` u ON u.`UserId` = ur.`UserId`
                WHERE u.`Role` = 'Admin';");

            try
            {
                context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `faculty_workshops` (
                      `id` INT AUTO_INCREMENT PRIMARY KEY,
                      `title` VARCHAR(200) NOT NULL,
                      `description` TEXT NULL,
                      `trainer_name` VARCHAR(100) NULL,
                      `organization` VARCHAR(150) NULL,
                      `venue` VARCHAR(100) NULL,
                      `start_date` DATETIME NULL,
                      `end_date` DATETIME NULL,
                      `start_time` VARCHAR(20) DEFAULT '10:00 AM',
                      `end_time` VARCHAR(20) DEFAULT '04:00 PM',
                      `category` VARCHAR(50) NOT NULL DEFAULT 'Pedagogy',
                      `target_role_type` VARCHAR(100) NULL,
                      `branch` VARCHAR(100) NULL,
                      `status` VARCHAR(20) NOT NULL DEFAULT 'Scheduled',
                      `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `employee_competency_assessments` (
                      `id` INT AUTO_INCREMENT PRIMARY KEY,
                      `assessment_name` VARCHAR(200) NOT NULL,
                      `assessment_type` VARCHAR(100) NOT NULL DEFAULT 'Subject Knowledge Test',
                      `assessment_category` VARCHAR(100) NOT NULL DEFAULT 'Knowledge',
                      `total_marks` INT NOT NULL DEFAULT 100,
                      `passing_marks` INT NOT NULL DEFAULT 70,
                      `grading_scheme` VARCHAR(100) NOT NULL DEFAULT 'Letter Grade',
                      `description` TEXT NULL,
                      `assessment_instructions` TEXT NULL,
                      `employee_type_filter` VARCHAR(100) NULL,
                      `branch_filter` VARCHAR(100) NULL,
                      `department_filter` VARCHAR(100) NULL,
                      `designation_filter` VARCHAR(100) NULL,
                      `scheduled_date` DATETIME NULL,
                      `start_time` VARCHAR(20) NULL,
                      `end_time` VARCHAR(20) NULL,
                      `venue` VARCHAR(100) NULL,
                      `assessment_mode` VARCHAR(50) NULL,
                      `main_evaluator` VARCHAR(100) NULL,
                      `co_evaluator` VARCHAR(100) NULL,
                      `notify_participants` TINYINT(1) NOT NULL DEFAULT 1,
                      `add_to_calendar` TINYINT(1) NOT NULL DEFAULT 1,
                      `auto_certificates` TINYINT(1) NOT NULL DEFAULT 1,
                      `publish_immediately` TINYINT(1) NOT NULL DEFAULT 1,
                      `candidates_count` INT NOT NULL DEFAULT 0,
                      `status` VARCHAR(20) NOT NULL DEFAULT 'Pending',
                      `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `faculty_training_participations` (
                      `id` INT AUTO_INCREMENT PRIMARY KEY,
                      `workshop_id` INT NOT NULL,
                      `staff_id` INT NOT NULL,
                      `registration_status` VARCHAR(20) NOT NULL DEFAULT 'Registered',
                      `assessment_score` DECIMAL(5,2) NULL,
                      `certificate_issued` TINYINT(1) NOT NULL DEFAULT 0,
                      `certificate_number` VARCHAR(100) NULL,
                      `issued_date` DATETIME NULL
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `employee_assessment_candidates` (
                      `id` INT AUTO_INCREMENT PRIMARY KEY,
                      `assessment_id` INT NOT NULL,
                      `staff_id` INT NOT NULL,
                      `status` VARCHAR(20) NOT NULL DEFAULT 'Assigned',
                      `score` DECIMAL(5,2) NULL,
                      `grade` VARCHAR(10) NULL,
                      `remarks` TEXT NULL,
                      `certificate_issued` TINYINT(1) NOT NULL DEFAULT 0,
                      `certificate_number` VARCHAR(100) NULL,
                      `issued_date` DATETIME NULL
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `feepayments` (
                      `id` INT AUTO_INCREMENT PRIMARY KEY,
                      `receipt_no` VARCHAR(50) NULL,
                      `student_id` VARCHAR(50) NULL,
                      `amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `discount_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `fine_amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `transport_fee` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `transaction_id` VARCHAR(100) NULL,
                      `payment_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                      `payment_method` VARCHAR(50) NULL,
                      `status` VARCHAR(50) NOT NULL DEFAULT 'Completed'
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `studentfeeassignments` (
                      `Id` INT AUTO_INCREMENT PRIMARY KEY,
                      `StudentId` VARCHAR(50) NOT NULL,
                      `DynamicFeeStructureId` INT NULL,
                      `TotalAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `PaidAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `DueAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `Status` VARCHAR(50) NOT NULL DEFAULT 'Active',
                      `FeePolicy` VARCHAR(255) NULL
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `student_fee_assignments` (
                      `Id` INT AUTO_INCREMENT PRIMARY KEY,
                      `StudentId` VARCHAR(50) NOT NULL,
                      `DynamicFeeStructureId` INT NULL,
                      `TotalAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `PaidAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `DueAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                      `Status` VARCHAR(50) NOT NULL DEFAULT 'Active',
                      `FeePolicy` VARCHAR(255) NULL
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                    CREATE TABLE IF NOT EXISTS `school_events` (
                      `EventId` INT AUTO_INCREMENT PRIMARY KEY,
                      `Title` VARCHAR(250) NOT NULL,
                      `Category` VARCHAR(100) NULL,
                      `StartDate` DATETIME NOT NULL,
                      `EndDate` DATETIME NULL,
                      `Description` TEXT NULL,
                      `Status` VARCHAR(50) NOT NULL DEFAULT 'Active'
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                ");
            }
            catch (System.Exception ex)
            {
                System.Console.WriteLine($"[Database Migration Warning] {ex.Message}");
            }


        }
        catch (System.Exception ex)
        {
            System.Console.WriteLine($"[Database Migration Warning] {ex.Message}");
        }

        var defaultRoles = new[]
        {
            new Role { RoleName = "Super Admin", Description = "System Owner" },
            new Role { RoleName = "SuperAdmin", Description = "System Owner" },
            new Role { RoleName = "Admin", Description = "School Administrator" },
            new Role { RoleName = "Principal", Description = "School Principal / Headmaster" },
            new Role { RoleName = "Teacher", Description = "Teacher / Faculty" },
            new Role { RoleName = "Hostel Warden", Description = "Hostel Warden / Supervisor" },
            new Role { RoleName = "Transport Manager", Description = "Transport Manager / Fleet Incharge" },
            new Role { RoleName = "Driver", Description = "School Bus Driver / Attendant" },
            new Role { RoleName = "Librarian", Description = "Library Incharge" },
            new Role { RoleName = "Accountant", Description = "Finance / Accounts Manager" },
            new Role { RoleName = "HR", Description = "Human Resources Manager" },
            new Role { RoleName = "Receptionist", Description = "Front Desk / Receptionist" },
            new Role { RoleName = "Sports HOD", Description = "Head of Physical Education & Sports" },
            new Role { RoleName = "Sports Coach", Description = "Physical Education / Sports Coach" },
            new Role { RoleName = "Staff", Description = "General Non-Teaching Staff" },
            new Role { RoleName = "Student", Description = "Student Account" },
            new Role { RoleName = "Parent", Description = "Parent / Guardian" }
        };

        foreach (var role in defaultRoles)
        {
            var roleExists = await context.Roles.AnyAsync(
                x => x.RoleName == role.RoleName);

            if (!roleExists)
            {
                await context.Roles.AddAsync(role);
            }
        }

        await context.SaveChangesAsync();

        // Standardize any legacy user roles in users table
        try
        {
            var allUsers = await context.Users.IgnoreQueryFilters().ToListAsync();
            foreach (var u in allUsers)
            {
                var normRole = SMS.Api.Helpers.RoleHelper.NormalizeRoleName(u.Role);
                if (u.Role != normRole)
                {
                    u.Role = normRole;
                }
            }
            await context.SaveChangesAsync();
        }
        catch { }

        var superAdminRole =
            await context.Roles.FirstOrDefaultAsync(
                x => x.RoleName == "SuperAdmin" || x.RoleName == "Super Admin");

        var adminRole =
            await context.Roles.FirstOrDefaultAsync(
                x => x.RoleName == "Admin");

        // =================================================
        // SEED ADMIN USER
        // =================================================

        const string adminEmail = "admin@pirnavschools.com";
        const string adminMobile = "9876543210";

        try
        {
            await context.Database.ExecuteSqlRawAsync("UPDATE `admins` SET `TenantId` = 'tenant-default' WHERE `TenantId` IS NULL OR `TenantId` = '';");
            await context.Database.ExecuteSqlRawAsync("UPDATE `users` SET `TenantId` = 'tenant-default' WHERE `TenantId` IS NULL OR `TenantId` = '';");
        }
        catch { }

        var existingAdmin = await context.Admins.IgnoreQueryFilters().FirstOrDefaultAsync(
            a => (a.Email != null && a.Email.ToLower() == adminEmail) ||
                 a.MobileNumber == adminMobile);

        string adminPasswordHash = existingAdmin != null && !string.IsNullOrWhiteSpace(existingAdmin.PasswordHash)
            ? existingAdmin.PasswordHash
            : BCrypt.Net.BCrypt.HashPassword(SMS.Api.Helpers.PasswordHelper.GenerateDynamicPassword());

        var adminUser =
            await context.Users
                .IgnoreQueryFilters()
                .Include(x => x.Roles)
                .FirstOrDefaultAsync(
                    x => (x.Email != null && x.Email.ToLower() == adminEmail) ||
                         x.MobileNumber == adminMobile);

        if (adminUser == null)
        {
            adminUser = new User
            {
                TenantId = "tenant-default",
                FullName = existingAdmin?.FullName ?? "Dr. Eleanor Vance",
                Email = adminEmail,
                MobileNumber = adminMobile,
                PasswordHash = adminPasswordHash,
                Role = "Admin",
                IsEmailVerified = true,
                IsMobileVerified = true,
                CreatedAt = DateTime.UtcNow
            };

            if (adminRole != null)
            {
                adminUser.Roles.Add(adminRole);
            }

            if (superAdminRole != null)
            {
                adminUser.Roles.Add(superAdminRole);
            }

            await context.Users.AddAsync(adminUser);
        }
        else
        {
            adminUser.FullName = existingAdmin?.FullName ?? adminUser.FullName;
            adminUser.Email = adminEmail;
            adminUser.MobileNumber = adminMobile;
            if (string.IsNullOrWhiteSpace(adminUser.PasswordHash))
            {
                adminUser.PasswordHash = adminPasswordHash;
            }
            adminUser.Role = "Admin";
            adminUser.IsEmailVerified = true;
            adminUser.IsMobileVerified = true;
            if (string.IsNullOrWhiteSpace(adminUser.TenantId))
            {
                adminUser.TenantId = "tenant-default";
            }

            if (adminRole != null && adminUser.Roles.All(x => x.RoleName != "Admin"))
            {
                adminUser.Roles.Add(adminRole);
            }

            if (superAdminRole != null && adminUser.Roles.All(x => x.RoleName != "SuperAdmin"))
            {
                adminUser.Roles.Add(superAdminRole);
            }
        }

        await context.SaveChangesAsync();

        // Mock portal users seeder removed - users are managed directly in the database.
        // Mock data seeders removed — data is managed directly through the database. }

        // Mock admission applications seeder removed - admissions are managed directly through the system.


        // =================================================
        // SYNC: ADMISSIONS → STUDENTS (startup heal)
        // Ensures the `students` table is populated from the `admissions`
        // table so that attendance, hostel, and library modules work correctly.
        // Runs in its own try-catch so a missing table never crashes seeding.
        // =================================================
        try
        {
            // Verify prerequisite tables exist before querying them
            var conn = context.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open)
                await conn.OpenAsync();

            bool tablesReady = false;
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = @"
                    SELECT COUNT(*) FROM information_schema.tables
                    WHERE table_schema = DATABASE()
                    AND table_name IN ('academic_years', 'branches', 'students', 'admissions', 'class_sections')";
                var count = Convert.ToInt32(await cmd.ExecuteScalarAsync());
                tablesReady = count >= 5;
            }

            if (tablesReady)
            {
                var defaultBranch = await context.Branches.IgnoreQueryFilters().OrderBy(b => b.BranchId).FirstOrDefaultAsync();
                var defaultAcademicYear = await context.AcademicYears.IgnoreQueryFilters().OrderBy(y => y.AcademicYearId).FirstOrDefaultAsync();

                if (defaultBranch != null && defaultAcademicYear != null)
                {
                    // 1. Sync all applications from admission_applications to admissions table
                    var allApps = await context.AdmissionApplications
                        .IgnoreQueryFilters()
                        .OrderBy(a => a.Id)
                        .ToListAsync();

                    var branches = await context.Branches.IgnoreQueryFilters().ToListAsync();
                    var allClasses = await context.Classes.IgnoreQueryFilters().ToListAsync();

                    // Find max existing ADM number from students and applications
                    var existingAdmNumbers = await context.Students
                        .IgnoreQueryFilters()
                        .Where(s => s.AdmissionNumber != null && s.AdmissionNumber.StartsWith("ADM-"))
                        .Select(s => s.AdmissionNumber!)
                        .ToListAsync();

                    var existingAppAdmNumbers = await context.AdmissionApplications
                        .IgnoreQueryFilters()
                        .Where(a => a.AdmissionNo != null && a.AdmissionNo.StartsWith("ADM-"))
                        .Select(a => a.AdmissionNo!)
                        .ToListAsync();

                    int currentMaxAdm = 0;
                    foreach (var adm in existingAdmNumbers.Concat(existingAppAdmNumbers))
                    {
                        var matches = System.Text.RegularExpressions.Regex.Matches(adm, @"\d+");
                        foreach (System.Text.RegularExpressions.Match m in matches)
                        {
                            if (int.TryParse(m.Value, out int v) && (v < 2020 || v > 2035) && v > currentMaxAdm)
                            {
                                currentMaxAdm = v;
                            }
                        }
                    }

                    foreach (var admApp in allApps)
                    {
                        bool isEnrolled = admApp.Status == "Enrolled" || admApp.Status == "Active";
                        if (isEnrolled && (string.IsNullOrWhiteSpace(admApp.AdmissionNo) || admApp.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase)))
                        {
                            currentMaxAdm++;
                            admApp.AdmissionNo = $"ADM-{DateTime.UtcNow.Year}-{currentMaxAdm:D4}";
                        }

                        string effectiveAppNo = isEnrolled && !string.IsNullOrWhiteSpace(admApp.AdmissionNo)
                            ? admApp.AdmissionNo
                            : (admApp.RegistrationNo ?? "");

                        var existingAdmission = await context.Admissions
                            .IgnoreQueryFilters()
                            .FirstOrDefaultAsync(a => a.ApplicationNo == admApp.RegistrationNo || 
                                (!string.IsNullOrEmpty(admApp.AdmissionNo) && a.ApplicationNo == admApp.AdmissionNo));

                        var appBranch = branches.Find(b => b.BranchName.ToLower() == (admApp.BranchName ?? "").ToLower()) ?? defaultBranch;
                        bool isAppDeleted = admApp.IsDeleted || admApp.Status == "Deleted";

                        int? targetClassId = allClasses.FirstOrDefault()?.ClassId;
                        if (admApp.AppliedClassId.HasValue && admApp.AppliedClassId.Value > 0 && allClasses.Any(c => c.ClassId == admApp.AppliedClassId.Value))
                        {
                            targetClassId = admApp.AppliedClassId.Value;
                        }
                        else if (admApp.AppliedClass != null && !string.IsNullOrWhiteSpace(admApp.AppliedClass.ClassName))
                        {
                            var normalized = admApp.AppliedClass.ClassName.Trim().ToLower();
                            var matchedClass = allClasses.FirstOrDefault(c => 
                                (!string.IsNullOrEmpty(c.ClassName) && c.ClassName.Trim().ToLower() == normalized) ||
                                (!string.IsNullOrEmpty(c.ClassName) && (normalized == c.ClassName.Trim().ToLower().Replace("class ", "") || normalized == $"class {c.ClassName.Trim().ToLower()}"))
                            ) ?? allClasses.FirstOrDefault(c => 
                                !string.IsNullOrEmpty(c.ClassName) && (normalized.Contains(c.ClassName.Trim().ToLower()) || c.ClassName.Trim().ToLower().Contains(normalized))
                            );
                            if (matchedClass != null)
                            {
                                targetClassId = matchedClass.ClassId;
                            }
                        }

                        if (existingAdmission == null)
                        {
                            if (!isAppDeleted && (admApp.Status == "Enrolled" || admApp.Status == "Active"))
                            {
                                var newAdmission = new Admission
                                {
                                    ApplicationNo = effectiveAppNo,
                                    StudentName = $"{admApp.FirstName} {admApp.LastName}".Trim(),
                                    Dob = admApp.DateOfBirth,
                                    Gender = admApp.Gender,
                                    FatherName = admApp.FatherName,
                                    FatherMobile = admApp.FatherContact,
                                    BloodGroup = admApp.BloodGroup,
                                    Caste = admApp.Caste,
                                    BranchId = appBranch.BranchId,
                                    AcademicYear = admApp.AcademicYear,
                                    ClassId = targetClassId,
                                    SectionLetter = null,
                                    AdmissionType = "Regular",
                                    Status = admApp.Status ?? "",
                                    IsDeleted = false,
                                    CreatedDate = DateTime.UtcNow
                                };
                                await context.Admissions.AddAsync(newAdmission);
                            }
                        }
                        else
                        {
                            existingAdmission.ApplicationNo = effectiveAppNo;
                            existingAdmission.BranchId = appBranch.BranchId;
                            if (!string.IsNullOrWhiteSpace(admApp.AcademicYear))
                            {
                                existingAdmission.AcademicYear = admApp.AcademicYear;
                            }
                            existingAdmission.ClassId = targetClassId;
                            existingAdmission.Status = admApp.Status ?? "";
                            existingAdmission.IsDeleted = isAppDeleted;
                        }
                    }
                    await context.SaveChangesAsync();

                    // 2. Sync from admissions to students table with IgnoreQueryFilters
                    var activeAdmissions = await context.Admissions
                        .IgnoreQueryFilters()
                        .Where(a => !a.IsDeleted && (a.Status == "Enrolled" || a.Status == "Active"))
                        .ToListAsync();

                    foreach (var admission in activeAdmissions)
                    {
                        if (admission.ClassId == null)
                            continue;

                        ClassSection? sectionObj = null;
                        if (!string.IsNullOrEmpty(admission.SectionLetter))
                        {
                            sectionObj = await context.ClassSections
                                .IgnoreQueryFilters()
                                .FirstOrDefaultAsync(s => s.ClassId == admission.ClassId && s.SectionName.ToLower() == admission.SectionLetter.ToLower());
                        }

                        if (sectionObj == null)
                        {
                            sectionObj = await context.ClassSections
                                .IgnoreQueryFilters()
                                .FirstOrDefaultAsync(s => s.ClassId == admission.ClassId);
                        }
                        if (sectionObj == null) continue;

                        var existing = await context.Students
                            .IgnoreQueryFilters()
                            .FirstOrDefaultAsync(s => s.AdmissionNumber == admission.ApplicationNo || 
                                (s.StudentName.ToLower() == (admission.StudentName ?? "").ToLower().Trim() && s.FatherMobile == admission.FatherMobile));

                        if (existing != null)
                        {
                            if (!string.IsNullOrWhiteSpace(admission.ApplicationNo) && admission.ApplicationNo.StartsWith("ADM-", StringComparison.OrdinalIgnoreCase))
                            {
                                existing.AdmissionNumber = admission.ApplicationNo;
                            }
                            existing.ClassId = admission.ClassId.Value;
                            existing.SectionId = sectionObj.SectionId;
                            existing.RollNumber = admission.RollNo ?? existing.RollNumber;
                            existing.BranchId = (int)admission.BranchId;
                            existing.Status = "Active";
                            existing.IsDeleted = false;
                        }
                        else
                        {
                            var candidateRoll = admission.RollNo ?? $"R-{admission.AdmissionId}";
                            var rollTaken = await context.Students.IgnoreQueryFilters().AnyAsync(s =>
                                s.AcademicYearId == defaultAcademicYear.AcademicYearId &&
                                s.ClassId == admission.ClassId.Value &&
                                s.SectionId == sectionObj.SectionId &&
                                s.RollNumber == candidateRoll)
                                || context.Students.Local.Any(s =>
                                    s.AcademicYearId == defaultAcademicYear.AcademicYearId &&
                                    s.ClassId == admission.ClassId.Value &&
                                    s.SectionId == sectionObj.SectionId &&
                                    s.RollNumber == candidateRoll);
                            if (rollTaken)
                            {
                                candidateRoll = $"R-{admission.AdmissionId}";
                            }

                            var student = new Student
                            {
                                AdmissionNumber = admission.ApplicationNo ?? $"ADM-{admission.AdmissionId}",
                                RollNumber = candidateRoll,
                                StudentName = admission.StudentName ?? string.Empty,
                                DateOfBirth = admission.Dob,
                                Gender = admission.Gender,
                                FatherName = admission.FatherName,
                                FatherMobile = admission.FatherMobile,
                                BranchId = (int)admission.BranchId,
                                AcademicYearId = defaultAcademicYear.AcademicYearId,
                                ClassId = admission.ClassId.Value,
                                SectionId = sectionObj.SectionId,
                                Status = "Active",
                                IsDeleted = false,
                                CreatedAt = DateTime.UtcNow
                            };
                            await context.Students.AddAsync(student);
                        }
                    }

                    // 3. Deactivate students whose applications are Deleted or Rejected
                    var nonEnrolledApps = await context.AdmissionApplications
                        .IgnoreQueryFilters()
                        .Where(a => a.IsDeleted || a.Status == "Deleted" || a.Status == "Rejected" || a.Status == "Pending")
                        .ToListAsync();

                    foreach (var nonApp in nonEnrolledApps)
                    {
                        var matchingStudent = await context.Students
                            .IgnoreQueryFilters()
                            .FirstOrDefaultAsync(s => s.AdmissionNumber == nonApp.RegistrationNo);

                        if (matchingStudent != null && nonApp.Status != "Enrolled")
                        {
                            matchingStudent.Status = "Inactive";
                            matchingStudent.IsDeleted = true;
                        }
                    }

                    try
                    {
                        // Ensure all enrolled applications and student records share the canonical dynamic Student ID
                        var enrolledAppsToSync = await context.AdmissionApplications
                            .IgnoreQueryFilters()
                            .Where(a => !a.IsDeleted && (a.Status == "Enrolled" || a.Status == "Admitted") && !string.IsNullOrWhiteSpace(a.RegistrationNo) && !a.RegistrationNo.StartsWith("REG-"))
                            .ToListAsync();
                        foreach (var appItem in enrolledAppsToSync)
                        {
                            var matchedStudent = await context.Students
                                .IgnoreQueryFilters()
                                .FirstOrDefaultAsync(s => s.AdmissionNumber == appItem.AdmissionNo || 
                                                          (s.FatherMobile == appItem.FatherContact && s.StudentName == $"{appItem.FirstName} {appItem.LastName}".Trim()));
                            if (matchedStudent != null && matchedStudent.RollNumber != appItem.RegistrationNo)
                            {
                                matchedStudent.RollNumber = appItem.RegistrationNo ?? string.Empty;
                            }
                        }

                        // 5. Clean up any previously generated IDs that literally contain the "none" separator (e.g. 2026ADnone0001 -> 2026AD0001)
                        static string CleanNoneSep(string? idVal) =>
                            string.IsNullOrEmpty(idVal)
                                ? idVal ?? string.Empty
                                : System.Text.RegularExpressions.Regex.Replace(idVal, @"(?<=[A-Za-z0-9])none(?=[0-9])", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

                        var appsWithNone = await context.AdmissionApplications
                            .IgnoreQueryFilters()
                            .Where(a => (a.AdmissionNo != null && a.AdmissionNo.Contains("none")) || (a.RegistrationNo != null && a.RegistrationNo.Contains("none")))
                            .ToListAsync();
                        foreach (var a in appsWithNone)
                        {
                            if (!string.IsNullOrEmpty(a.AdmissionNo)) a.AdmissionNo = CleanNoneSep(a.AdmissionNo);
                            if (!string.IsNullOrEmpty(a.RegistrationNo)) a.RegistrationNo = CleanNoneSep(a.RegistrationNo);
                        }

                        var admWithNone = await context.Admissions
                            .IgnoreQueryFilters()
                            .Where(a => (a.ApplicationNo != null && a.ApplicationNo.Contains("none")) || (a.RollNo != null && a.RollNo.Contains("none")))
                            .ToListAsync();
                        foreach (var a in admWithNone)
                        {
                            if (!string.IsNullOrEmpty(a.ApplicationNo)) a.ApplicationNo = CleanNoneSep(a.ApplicationNo);
                            if (!string.IsNullOrEmpty(a.RollNo)) a.RollNo = CleanNoneSep(a.RollNo);
                        }

                        var studentsWithNone = await context.Students
                            .IgnoreQueryFilters()
                            .Where(s => (s.AdmissionNumber != null && s.AdmissionNumber.Contains("none")) || (s.RollNumber != null && s.RollNumber.Contains("none")))
                            .ToListAsync();
                        foreach (var s in studentsWithNone)
                        {
                            if (!string.IsNullOrEmpty(s.AdmissionNumber)) s.AdmissionNumber = CleanNoneSep(s.AdmissionNumber);
                            if (!string.IsNullOrEmpty(s.RollNumber)) s.RollNumber = CleanNoneSep(s.RollNumber);
                        }

                        var staffWithNone = await context.Staff
                            .IgnoreQueryFilters()
                            .Where(s => s.EmployeeId != null && s.EmployeeId.Contains("none"))
                            .ToListAsync();
                        foreach (var s in staffWithNone)
                        {
                            if (!string.IsNullOrEmpty(s.EmployeeId)) s.EmployeeId = CleanNoneSep(s.EmployeeId);
                        }

                        await context.SaveChangesAsync();
                    }
                    catch (Exception ex)
                    {
                        context.ChangeTracker.Clear();
                        Console.WriteLine($"[Startup Sync] Note: Student sync completed with note: {ex.Message}");
                    }

                    // 4. Migrate any legacy REG-% records on enrolled applications to dynamic Student IDs from Settings
                    try
                    {
                        var settingsService = services.GetService<SMS.Api.Services.Interfaces.Settings.ISettingsService>();
                        var enrolledWithReg = await context.AdmissionApplications
                            .IgnoreQueryFilters()
                            .Where(a => !a.IsDeleted && (a.Status == "Enrolled" || a.Status == "Admitted") && a.RegistrationNo != null && a.RegistrationNo.StartsWith("REG-"))
                            .ToListAsync();

                        foreach (var appItem in enrolledWithReg)
                        {
                            string newStudentId = "";
                            if (settingsService != null)
                            {
                                try
                                {
                                    var gen = await settingsService.GenerateNextIdAsync("student");
                                    newStudentId = gen?.NextId ?? "";
                                }
                                catch { }
                            }
                            if (string.IsNullOrWhiteSpace(newStudentId))
                            {
                                newStudentId = $"STU-{DateTime.UtcNow.Year}-1001";
                            }

                            var matchedStudent = await context.Students
                                .IgnoreQueryFilters()
                                .FirstOrDefaultAsync(s => s.AdmissionNumber == appItem.AdmissionNo || 
                                                          s.RollNumber == appItem.RegistrationNo ||
                                                          (s.FatherMobile == appItem.FatherContact && s.StudentName == $"{appItem.FirstName} {appItem.LastName}".Trim()));

                            appItem.RegistrationNo = newStudentId;
                            if (matchedStudent != null)
                            {
                                matchedStudent.RollNumber = newStudentId;
                                if (string.IsNullOrWhiteSpace(matchedStudent.AdmissionNumber) || matchedStudent.AdmissionNumber.StartsWith("REG-"))
                                {
                                    matchedStudent.AdmissionNumber = appItem.AdmissionNo ?? string.Empty;
                                }
                            }

                            var studentRole = await context.Roles.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.RoleName == "Student");
                            var sName = matchedStudent?.StudentName ?? $"{appItem.FirstName} {appItem.LastName}".Trim();
                            var existingU = await context.Users.IgnoreQueryFilters().Include(u => u.Roles).FirstOrDefaultAsync(u =>
                                u.Role == "Student" && (
                                    u.MobileNumber == newStudentId ||
                                    (u.Email != null && u.Email.ToLower().StartsWith(newStudentId.ToLower() + "@")) ||
                                    (u.FullName != null && u.FullName.ToLower() == sName.ToLower())
                                )
                            );

                            if (existingU != null)
                            {
                                existingU.FullName = sName;
                                existingU.MobileNumber = newStudentId;
                                existingU.Email = $"{newStudentId.ToLowerInvariant()}@school.internal";
                                if (string.IsNullOrWhiteSpace(existingU.PasswordHash))
                                {
                                    existingU.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newStudentId);
                                }
                            }
                            else
                            {
                                var newU = new User
                                {
                                    TenantId = "tenant-default",
                                    FullName = sName,
                                    Email = $"{newStudentId.ToLowerInvariant()}@school.internal",
                                    MobileNumber = newStudentId,
                                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(newStudentId),
                                    Role = "Student",
                                    IsEmailVerified = true,
                                    IsMobileVerified = true,
                                    CreatedAt = DateTime.UtcNow
                                };
                                if (studentRole != null) newU.Roles.Add(studentRole);
                                await context.Users.AddAsync(newU);
                            }
                        }

                        var nonEnrolledWithReg = await context.AdmissionApplications
                            .IgnoreQueryFilters()
                            .Where(a => a.RegistrationNo != null && a.RegistrationNo.StartsWith("REG-") && a.Status != "Enrolled" && a.Status != "Admitted")
                            .ToListAsync();
                        foreach (var nonApp in nonEnrolledWithReg)
                        {
                            nonApp.RegistrationNo = null;
                        }

                        // Ensure all enrolled applications and student records share the canonical dynamic Student ID
                        var enrolledAppsToSync = await context.AdmissionApplications
                            .IgnoreQueryFilters()
                            .Where(a => !a.IsDeleted && (a.Status == "Enrolled" || a.Status == "Admitted") && !string.IsNullOrWhiteSpace(a.RegistrationNo) && !a.RegistrationNo.StartsWith("REG-"))
                            .ToListAsync();
                        foreach (var appItem in enrolledAppsToSync)
                        {
                            var matchedStudent = await context.Students
                                .IgnoreQueryFilters()
                                .FirstOrDefaultAsync(s => s.AdmissionNumber == appItem.AdmissionNo || 
                                                          (s.FatherMobile == appItem.FatherContact && s.StudentName == $"{appItem.FirstName} {appItem.LastName}".Trim()));
                            if (matchedStudent != null && matchedStudent.RollNumber != appItem.RegistrationNo)
                            {
                                matchedStudent.RollNumber = appItem.RegistrationNo ?? string.Empty;
                            }
                        }

                        // 5. Clean up any previously generated IDs that literally contain the "none" separator (e.g. 2026ADnone0001 -> 2026AD0001)
                        static string CleanNoneSep(string? idVal) =>
                            string.IsNullOrEmpty(idVal)
                                ? idVal ?? string.Empty
                                : System.Text.RegularExpressions.Regex.Replace(idVal, @"(?<=[A-Za-z0-9])none(?=[0-9])", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

                        var appsWithNone = await context.AdmissionApplications
                            .IgnoreQueryFilters()
                            .Where(a => (a.AdmissionNo != null && a.AdmissionNo.Contains("none")) || (a.RegistrationNo != null && a.RegistrationNo.Contains("none")))
                            .ToListAsync();
                        foreach (var a in appsWithNone)
                        {
                            if (!string.IsNullOrEmpty(a.AdmissionNo)) a.AdmissionNo = CleanNoneSep(a.AdmissionNo);
                            if (!string.IsNullOrEmpty(a.RegistrationNo)) a.RegistrationNo = CleanNoneSep(a.RegistrationNo);
                        }

                        var admWithNone = await context.Admissions
                            .IgnoreQueryFilters()
                            .Where(a => (a.ApplicationNo != null && a.ApplicationNo.Contains("none")) || (a.RollNo != null && a.RollNo.Contains("none")))
                            .ToListAsync();
                        foreach (var a in admWithNone)
                        {
                            if (!string.IsNullOrEmpty(a.ApplicationNo)) a.ApplicationNo = CleanNoneSep(a.ApplicationNo);
                            if (!string.IsNullOrEmpty(a.RollNo)) a.RollNo = CleanNoneSep(a.RollNo);
                        }

                        var studentsWithNone = await context.Students
                            .IgnoreQueryFilters()
                            .Where(s => (s.AdmissionNumber != null && s.AdmissionNumber.Contains("none")) || (s.RollNumber != null && s.RollNumber.Contains("none")))
                            .ToListAsync();
                        foreach (var s in studentsWithNone)
                        {
                            if (!string.IsNullOrEmpty(s.AdmissionNumber)) s.AdmissionNumber = CleanNoneSep(s.AdmissionNumber);
                            if (!string.IsNullOrEmpty(s.RollNumber)) s.RollNumber = CleanNoneSep(s.RollNumber);
                        }

                        var staffWithNone = await context.Staff
                            .IgnoreQueryFilters()
                            .Where(s => s.EmployeeId != null && s.EmployeeId.Contains("none"))
                            .ToListAsync();
                        foreach (var s in staffWithNone)
                        {
                            if (!string.IsNullOrEmpty(s.EmployeeId)) s.EmployeeId = CleanNoneSep(s.EmployeeId);
                        }

                        await context.SaveChangesAsync();
                    }
                    catch (Exception ex)
                    {
                        context.ChangeTracker.Clear();
                        Console.WriteLine($"[Startup Migration Note] Student ID migration completed with note: {ex.Message}");
                    }
                }
            }
            else
            {
                var logger = services.GetRequiredService<ILogger<Program>>();
                logger.LogWarning("Admissions→Students sync skipped: one or more required tables do not exist yet. Will sync on next startup after migrations.");
            }
        }
        catch (Exception syncEx)
        {
            var logger = services.GetRequiredService<ILogger<Program>>();
            logger.LogWarning(syncEx, "Admissions→Students startup sync failed. This is non-fatal — sync will retry on next startup.");
        }

        // Mock period settings, leave types, and salary structures seeders removed — managed directly through the database.

        // --- BACKFILL: Sync existing staff into users table for login ---
        try
        {
            var existingStaff = await context.Staff.IgnoreQueryFilters().ToListAsync();
            foreach (var stf in existingStaff)
            {
                var isTeach = (stf.EmployeeCategory ?? "").ToLower().Contains("teach");
                var role = isTeach ? "Teacher" : (!string.IsNullOrWhiteSpace(stf.Designation) ? stf.Designation : "Staff");
                var name = $"{stf.FirstName} {stf.LastName}".Trim();
                var phone = !string.IsNullOrWhiteSpace(stf.Phone) ? stf.Phone.Trim() : (!string.IsNullOrWhiteSpace(stf.AlternateMobile) ? stf.AlternateMobile.Trim() : $"STF{stf.StaffId}");

                var userExists = await context.Users.IgnoreQueryFilters().AnyAsync(u =>
                    (!string.IsNullOrWhiteSpace(stf.Email) && u.Email != null && u.Email.ToLower() == stf.Email.ToLower()) ||
                    (!string.IsNullOrWhiteSpace(phone) && u.MobileNumber == phone));

                if (!userExists)
                {
                    var dynamicStaffPass = SMS.Api.Helpers.PasswordHelper.GenerateDynamicPassword();
                    context.Users.Add(new User
                    {
                        TenantId = "tenant-default",
                        FullName = name,
                        Email = stf.Email,
                        MobileNumber = phone,
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword(dynamicStaffPass),
                        Role = role,
                        IsEmailVerified = true,
                        IsMobileVerified = true,
                        CreatedAt = DateTime.UtcNow,
                        SchoolId = null
                    });
                }
            }

            // Mock staff sync removed - staff are managed directly through the database.

            await context.SaveChangesAsync();
        }
        catch (Exception syncEx)
        {
            context.ChangeTracker.Clear();
            Console.WriteLine($"[Startup Backfill] Error syncing staff/users: {syncEx.Message}");
        }

        try
        {
            const string createPhysicalTableSql = @"
                CREATE TABLE IF NOT EXISTS `subject_teacher_allocations` (
                    `id` VARCHAR(50) NOT NULL PRIMARY KEY,
                    `class_name` VARCHAR(100) NOT NULL,
                    `section` VARCHAR(50) NOT NULL,
                    `subject_name` VARCHAR(100) NULL,
                    `teacher_name` VARCHAR(150) NOT NULL,
                    `role` VARCHAR(50) NOT NULL,
                    `status` VARCHAR(50) NOT NULL DEFAULT 'Active'
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;";
            await context.Database.ExecuteSqlRawAsync(createPhysicalTableSql);

            var activeAssignments = await context.TeacherAssignments
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Include(ta => ta.ClassGrade)
                .Include(ta => ta.Subject)
                .Include(ta => ta.Teacher)
                .ToListAsync();

            var allocs = activeAssignments.Select(ta => new SubjectTeacherAllocation
            {
                Id = $"TA-{ta.Id}",
                ClassName = ta.ClassGrade?.ClassName ?? "",
                Section = ta.SectionLetter,
                SubjectName = ta.Subject?.SubjectName ?? "",
                TeacherName = ta.Teacher != null ? $"{ta.Teacher.FirstName} {ta.Teacher.LastName}".Trim() : "",
                Role = ta.Role ?? "Subject Teacher",
                Status = ta.Status ?? "Active"
            }).ToList();

            await context.Database.ExecuteSqlRawAsync("DELETE FROM `subject_teacher_allocations`;");
            await context.SubjectTeacherAllocations.AddRangeAsync(allocs);
            await context.SaveChangesAsync();

            Console.WriteLine($"[Database Table] Synchronized {allocs.Count} records into physical table `subject_teacher_allocations` in MySQL.");
        }
        catch (Exception tblEx)
        {
            Console.WriteLine($"[Database Table] Note: {tblEx.Message}");
        }

        // --- CLEAN SLATE: Wipe dummy/test finance database records ---
        try
        {
            await context.Database.ExecuteSqlRawAsync(@"
                CREATE TABLE IF NOT EXISTS `feeheads` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `Code` VARCHAR(50) NOT NULL DEFAULT '',
                    `Name` VARCHAR(255) NOT NULL DEFAULT '',
                    `Description` LONGTEXT NULL,
                    `Category` VARCHAR(100) NOT NULL DEFAULT 'Tuition',
                    `Frequency` VARCHAR(50) NOT NULL DEFAULT 'Monthly',
                    `DefaultAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Mandatory` TINYINT(1) NOT NULL DEFAULT 1,
                    `IsRefundable` TINYINT(1) NOT NULL DEFAULT 0,
                    `IsTaxable` TINYINT(1) NOT NULL DEFAULT 0,
                    `TaxPercentage` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `DisplayOrder` INT NOT NULL DEFAULT 1,
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Active'
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            ");

            var feeDbConn = Microsoft.EntityFrameworkCore.RelationalDatabaseFacadeExtensions.GetDbConnection(context.Database);
            var feeDbName = feeDbConn.Database;
            var feeWasOpen = feeDbConn.State == System.Data.ConnectionState.Open;
            if (!feeWasOpen) await feeDbConn.OpenAsync();

            var feeHeadColsCheck = new (string colName, string colDef)[]
            {
                ("Code", "VARCHAR(50) NOT NULL DEFAULT ''"),
                ("DefaultAmount", "DECIMAL(18,2) NOT NULL DEFAULT 0.00"),
                ("Mandatory", "TINYINT(1) NOT NULL DEFAULT 1"),
                ("IsTaxable", "TINYINT(1) NOT NULL DEFAULT 0"),
                ("TaxPercentage", "DECIMAL(18,2) NOT NULL DEFAULT 0.00"),
                ("DisplayOrder", "INT NOT NULL DEFAULT 1"),
                ("Status", "VARCHAR(50) NOT NULL DEFAULT 'Active'"),
                ("hostel_config_json", "LONGTEXT NULL")
            };

            foreach (var (colName, colDef) in feeHeadColsCheck)
            {
                using var cmd = feeDbConn.CreateCommand();
                cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{feeDbName}' AND TABLE_NAME = 'feeheads' AND COLUMN_NAME = '{colName}';";
                var colExists = Convert.ToInt32(await cmd.ExecuteScalarAsync());
                if (colExists == 0)
                {
                    cmd.CommandText = $"ALTER TABLE `feeheads` ADD COLUMN `{colName}` {colDef};";
                    await cmd.ExecuteNonQueryAsync();
                }
            }

            if (!feeWasOpen) await feeDbConn.CloseAsync();

            await context.Database.ExecuteSqlRawAsync(@"

                CREATE TABLE IF NOT EXISTS `dynamicfeestructures` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `AcademicYear` VARCHAR(50) NOT NULL,
                    `Branch` VARCHAR(100) NOT NULL,
                    `ClassName` VARCHAR(100) NOT NULL,
                    `FeePolicy` VARCHAR(50) NOT NULL DEFAULT 'Full Annual Fee',
                    `TotalAmount` DECIMAL(18,2) NOT NULL DEFAULT 0,
                    `PaymentRequirement` VARCHAR(100) NOT NULL DEFAULT 'Pay After Enrollment',
                    `PreEnrollmentAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `items_json` LONGTEXT NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `studentfeeassignments` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `StudentId` INT NOT NULL,
                    `DynamicFeeStructureId` INT NOT NULL,
                    `AcademicYear` VARCHAR(50) NOT NULL,
                    `TotalAmount` DECIMAL(18,2) NOT NULL DEFAULT 0,
                    `AssignedDate` DATETIME NOT NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `feepayments` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `ReceiptNo` VARCHAR(100) NOT NULL,
                    `StudentId` VARCHAR(50) NOT NULL,
                    `Amount` DECIMAL(18,2) NOT NULL DEFAULT 0,
                    `DiscountAmount` DECIMAL(18,2) NOT NULL DEFAULT 0,
                    `FineAmount` DECIMAL(18,2) NOT NULL DEFAULT 0,
                    `TransportFee` DECIMAL(18,2) NOT NULL DEFAULT 0,
                    `TransactionId` VARCHAR(100) NOT NULL DEFAULT '',
                    `PaymentDate` DATETIME NOT NULL,
                    `PaymentMethod` VARCHAR(50) NOT NULL DEFAULT 'Cash',
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Completed',
                    `TermName` VARCHAR(255) NULL,
                    `FeeHeadName` VARCHAR(255) NULL,
                    `Remarks` LONGTEXT NULL,
                    `PaidItemsJson` LONGTEXT NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `fee_schedules` (
                    `Id` VARCHAR(100) NOT NULL PRIMARY KEY,
                    `AcademicYear` VARCHAR(50) NOT NULL,
                    `NumberOfTerms` INT NOT NULL DEFAULT 4,
                    `DueDateOffsetDays` INT NOT NULL DEFAULT 45,
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Published',
                    `AnnualDueDate` VARCHAR(50) NOT NULL DEFAULT '2026-04-15',
                    `OneTimeDueDate` VARCHAR(50) NOT NULL DEFAULT '2026-04-15',
                    `ApplySameDayToAllMonths` TINYINT(1) NOT NULL DEFAULT 1,
                    `MonthlyDueDay` INT NOT NULL DEFAULT 5,
                    `terms_json` LONGTEXT NULL,
                    `monthly_config_json` LONGTEXT NULL,
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY `uk_fee_schedules_ay` (`AcademicYear`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `fee_schedule_terms` (
                    `Id` VARCHAR(100) NOT NULL PRIMARY KEY,
                    `FeeScheduleId` VARCHAR(100) NOT NULL,
                    `Sequence` INT NOT NULL DEFAULT 1,
                    `TermName` VARCHAR(100) NOT NULL,
                    `StartDate` VARCHAR(50) NOT NULL,
                    `EndDate` VARCHAR(50) NOT NULL,
                    `DueDate` VARCHAR(50) NOT NULL,
                    `DueDateMode` VARCHAR(20) NOT NULL DEFAULT 'AUTO',
                    `DueDateOffsetDays` INT NOT NULL DEFAULT 45,
                    `PercentageShare` DECIMAL(5,2) NOT NULL DEFAULT 25.00,
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_fst_feeschedule` (`FeeScheduleId`),
                    CONSTRAINT `fk_fst_feeschedule` FOREIGN KEY (`FeeScheduleId`) REFERENCES `fee_schedules` (`Id`) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `fee_schedule_monthly_dates` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `FeeScheduleId` VARCHAR(100) NOT NULL,
                    `MonthIndex` INT NOT NULL,
                    `MonthName` VARCHAR(50) NOT NULL,
                    `DueDate` VARCHAR(50) NOT NULL,
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_fsmd_feeschedule` (`FeeScheduleId`),
                    CONSTRAINT `fk_fsmd_feeschedule` FOREIGN KEY (`FeeScheduleId`) REFERENCES `fee_schedules` (`Id`) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `scholarships` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `Name` VARCHAR(150) NOT NULL,
                    `Code` VARCHAR(50) NOT NULL UNIQUE,
                    `Type` VARCHAR(50) NOT NULL DEFAULT 'Merit',
                    `DiscountType` VARCHAR(30) NOT NULL DEFAULT 'Percentage',
                    `Percentage` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                    `FixedAmount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                    `ApplicableFeeHeadIdsJson` LONGTEXT NULL,
                    `ApplicableClassesJson` LONGTEXT NULL,
                    `StartDate` VARCHAR(30) NOT NULL DEFAULT '2026-04-01',
                    `EndDate` VARCHAR(30) NOT NULL DEFAULT '2027-03-31',
                    `Eligibility` VARCHAR(255) NULL,
                    `Description` LONGTEXT NULL,
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `student_scholarships` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `StudentId` VARCHAR(50) NOT NULL,
                    `StudentName` VARCHAR(150) NOT NULL,
                    `AdmissionNo` VARCHAR(50) NULL,
                    `ClassName` VARCHAR(50) NULL,
                    `Section` VARCHAR(20) NULL,
                    `ScholarshipId` INT NOT NULL,
                    `ScholarshipName` VARCHAR(150) NOT NULL,
                    `ScholarshipCode` VARCHAR(50) NOT NULL,
                    `DiscountType` VARCHAR(30) NOT NULL DEFAULT 'Percentage',
                    `DiscountValue` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                    `AppliedDate` VARCHAR(30) NOT NULL,
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `discounts` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `Name` VARCHAR(150) NOT NULL,
                    `Code` VARCHAR(50) NOT NULL UNIQUE,
                    `Type` VARCHAR(50) NOT NULL DEFAULT 'Sibling Discount',
                    `Mode` VARCHAR(30) NOT NULL DEFAULT 'Percentage',
                    `Value` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                    `Description` LONGTEXT NULL,
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `student_discounts` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `StudentId` VARCHAR(50) NOT NULL,
                    `StudentName` VARCHAR(150) NOT NULL,
                    `AdmissionNo` VARCHAR(50) NULL,
                    `ClassName` VARCHAR(50) NULL,
                    `Section` VARCHAR(20) NULL,
                    `DiscountId` INT NOT NULL,
                    `DiscountName` VARCHAR(150) NOT NULL,
                    `DiscountCode` VARCHAR(50) NOT NULL,
                    `Mode` VARCHAR(30) NOT NULL DEFAULT 'Percentage',
                    `Value` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                    `AppliedDate` VARCHAR(30) NOT NULL,
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `financial_budgets` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `CategoryName` VARCHAR(150) NOT NULL,
                    `Department` VARCHAR(100) NULL,
                    `AcademicYear` VARCHAR(50) NOT NULL,
                    `Branch` VARCHAR(100) NOT NULL,
                    `BranchId` INT NULL,
                    `AllocatedAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `hostel_fee_configs` (
                    `Id` INT AUTO_INCREMENT PRIMARY KEY,
                    `HostelId` VARCHAR(50) NOT NULL,
                    `HostelName` VARCHAR(150) NOT NULL DEFAULT '',
                    `RoomTypeId` VARCHAR(50) NOT NULL DEFAULT '',
                    `RoomTypeName` VARCHAR(150) NOT NULL DEFAULT '',
                    `RoomId` VARCHAR(50) NULL,
                    `RoomNo` VARCHAR(50) NOT NULL DEFAULT 'All Rooms',
                    `AcType` VARCHAR(30) NOT NULL DEFAULT 'All',
                    `SharingType` VARCHAR(50) NOT NULL DEFAULT 'All',
                    `StartClass` VARCHAR(50) NULL,
                    `EndClass` VARCHAR(50) NULL,
                    `ClassRange` VARCHAR(100) NULL,
                    `ApplicableClasses` TEXT NULL,
                    `AcademicYear` VARCHAR(50) NOT NULL DEFAULT '2025-2026',
                    `Branch` VARCHAR(100) NOT NULL DEFAULT '',
                    `FeePlan` VARCHAR(50) NOT NULL DEFAULT 'Annual',
                    `HostelFee` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `SecurityDeposit` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `ApplicableTermsJson` TEXT NULL,
                    `EffectiveFrom` VARCHAR(30) NOT NULL DEFAULT '',
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                -- Ensure default standard hostel configurations exist if table is empty
                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-1', 'Single Sharing', 'All Rooms', 'Non-AC', 'Single', '2026-2027', 'All', 'Annual', 35000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Single' AND `AcType` = 'Non-AC');

                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-1', 'Single Sharing (AC)', 'All Rooms', 'AC', 'Single', '2026-2027', 'All', 'Annual', 45000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Single' AND `AcType` = 'AC');

                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-2', 'Two Sharing', 'All Rooms', 'Non-AC', 'Two Sharing', '2026-2027', 'All', 'Annual', 30000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Two Sharing' AND `AcType` = 'Non-AC');

                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-2', 'Two Sharing (AC)', 'All Rooms', 'AC', 'Two Sharing', '2026-2027', 'All', 'Annual', 40000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Two Sharing' AND `AcType` = 'AC');

                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-3', 'Three Sharing', 'All Rooms', 'Non-AC', 'Three Sharing', '2026-2027', 'All', 'Annual', 25000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Three Sharing' AND `AcType` = 'Non-AC');

                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-4', 'Four Sharing', 'All Rooms', 'Non-AC', 'Four Sharing', '2026-2027', 'All', 'Annual', 20000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Four Sharing' AND `AcType` = 'Non-AC');

                INSERT INTO `hostel_fee_configs` 
                (`HostelId`, `HostelName`, `RoomTypeId`, `RoomTypeName`, `RoomNo`, `AcType`, `SharingType`, `AcademicYear`, `Branch`, `FeePlan`, `HostelFee`, `SecurityDeposit`, `EffectiveFrom`, `Status`)
                SELECT 'HST-1', 'Campus Residence Block A', 'RT-5', 'Dormitory', 'All Rooms', 'Non-AC', 'Dormitory', '2026-2027', 'All', 'Annual', 18000.00, 5000.00, '2026-06-01', 'Active'
                FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `hostel_fee_configs` WHERE `SharingType` = 'Dormitory');

                CREATE TABLE IF NOT EXISTS `financialaccounts` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `Name` VARCHAR(255) NOT NULL DEFAULT '',
                    `Type` VARCHAR(50) NOT NULL DEFAULT 'Bank',
                    `BankName` VARCHAR(255) NOT NULL DEFAULT '',
                    `AccountNumberMasked` VARCHAR(100) NOT NULL DEFAULT '',
                    `OpeningBalance` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `CurrentBalance` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Active'
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `expenses` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `ExpenseNo` VARCHAR(100) NOT NULL DEFAULT '',
                    `Date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `Category` VARCHAR(255) NOT NULL DEFAULT '',
                    `Vendor` VARCHAR(255) NOT NULL DEFAULT '',
                    `Description` LONGTEXT NULL,
                    `Amount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `FinancialAccountId` INT NULL,
                    `PaymentMethod` VARCHAR(50) NOT NULL DEFAULT 'Cash',
                    `ReferenceNo` VARCHAR(100) NOT NULL DEFAULT '',
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Approved',
                    `AcademicYearId` INT NOT NULL DEFAULT 0,
                    `BranchId` INT NOT NULL DEFAULT 0,
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `ledgerentries` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TransactionDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `TransactionType` VARCHAR(100) NOT NULL DEFAULT 'Fee Payment',
                    `ReferenceNo` VARCHAR(100) NOT NULL DEFAULT '',
                    `FinancialAccountId` INT NULL,
                    `StudentId` INT NULL,
                    `AdmissionNo` VARCHAR(100) NOT NULL DEFAULT '',
                    `Debit` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Credit` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Balance` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Particulars` LONGTEXT NULL,
                    `Category` VARCHAR(100) NOT NULL DEFAULT 'Income',
                    `AcademicYearId` INT NOT NULL DEFAULT 0,
                    `BranchId` INT NOT NULL DEFAULT 0
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `financial_categories` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `Name` VARCHAR(150) NOT NULL,
                    `Type` VARCHAR(30) NOT NULL DEFAULT 'Income',
                    `SourceModule` VARCHAR(100) NOT NULL DEFAULT 'Manual',
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `IsSystem` TINYINT(1) NOT NULL DEFAULT 0,
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `fine_rules` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `RuleName` VARCHAR(150) NOT NULL,
                    `DueDate` VARCHAR(30) NOT NULL DEFAULT '2026-08-15',
                    `GraceDays` INT NOT NULL DEFAULT 5,
                    `FineType` VARCHAR(50) NOT NULL DEFAULT 'Daily Fine',
                    `DailyFine` DECIMAL(18,2) NOT NULL DEFAULT 50.00,
                    `FixedFine` DECIMAL(18,2) NOT NULL DEFAULT 200.00,
                    `MaximumFine` DECIMAL(18,2) NOT NULL DEFAULT 1500.00,
                    `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `fee_refund_requests` (
                    `Id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `RefundNo` VARCHAR(100) NOT NULL,
                    `ReceiptNo` VARCHAR(100) NOT NULL DEFAULT '',
                    `StudentId` INT NOT NULL DEFAULT 0,
                    `AdmissionNo` VARCHAR(100) NOT NULL DEFAULT '',
                    `StudentName` VARCHAR(150) NOT NULL DEFAULT '',
                    `ClassName` VARCHAR(100) NOT NULL DEFAULT '',
                    `Section` VARCHAR(50) NOT NULL DEFAULT '',
                    `RefundAmount` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                    `Reason` VARCHAR(500) NOT NULL DEFAULT '',
                    `Status` VARCHAR(50) NOT NULL DEFAULT 'Pending',
                    `RequestedBy` VARCHAR(150) NOT NULL DEFAULT 'Admin',
                    `ApprovedBy` VARCHAR(150) NOT NULL DEFAULT '',
                    `RequestedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `ProcessedDate` DATETIME NULL,
                    `PaymentMode` VARCHAR(50) NOT NULL DEFAULT 'Bank Transfer',
                    `Remarks` VARCHAR(500) NOT NULL DEFAULT ''
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `student_health_profiles` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `student_id` INT NOT NULL,
                    `blood_group` VARCHAR(15) NOT NULL DEFAULT 'Unknown',
                    `blood_group_status` VARCHAR(30) NOT NULL DEFAULT 'Unknown',
                    `known_allergies` VARCHAR(1000) NULL,
                    `existing_medical_conditions` VARCHAR(1500) NULL,
                    `chronic_conditions` VARCHAR(1000) NULL,
                    `dietary_restrictions` VARCHAR(500) NULL,
                    `emergency_contact_name` VARCHAR(150) NULL,
                    `emergency_contact_phone` VARCHAR(30) NULL,
                    `emergency_contact_relation` VARCHAR(60) NULL,
                    `classroom_safety_alert` VARCHAR(500) NULL,
                    `share_safety_alert_with_teachers` TINYINT(1) NOT NULL DEFAULT 0,
                    `parent_consent_required` TINYINT(1) NOT NULL DEFAULT 1,
                    `branch_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    `created_by` VARCHAR(150) NULL,
                    `updated_by` VARCHAR(150) NULL,
                    INDEX `idx_shp_student` (`TenantId`, `student_id`),
                    INDEX `idx_shp_branch` (`TenantId`, `branch_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `staff_health_profiles` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `staff_id` INT NOT NULL,
                    `blood_group` VARCHAR(15) NOT NULL DEFAULT 'Unknown',
                    `blood_group_status` VARCHAR(30) NOT NULL DEFAULT 'Unknown',
                    `height_cm` DECIMAL(6,2) NULL,
                    `weight_kg` DECIMAL(6,2) NULL,
                    `bmi` DECIMAL(5,2) NULL,
                    `known_allergies` VARCHAR(1000) NULL,
                    `existing_medical_info` VARCHAR(1500) NULL,
                    `emergency_contact_name` VARCHAR(150) NULL,
                    `emergency_contact_phone` VARCHAR(30) NULL,
                    `branch_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    `created_by` VARCHAR(150) NULL,
                    `updated_by` VARCHAR(150) NULL,
                    INDEX `idx_sthp_staff` (`TenantId`, `staff_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `health_measurements` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `height_cm` DECIMAL(6,2) NOT NULL,
                    `weight_kg` DECIMAL(6,2) NOT NULL,
                    `bmi` DECIMAL(5,2) NOT NULL,
                    `growth_reference_category` VARCHAR(80) NULL,
                    `measurement_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `recorded_by` VARCHAR(150) NULL,
                    `source` VARCHAR(40) NOT NULL DEFAULT 'Manual',
                    `notes` VARCHAR(500) NULL,
                    `branch_id` INT NULL,
                    `academic_year_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_hm_person` (`TenantId`, `person_type`, `student_id`, `staff_id`, `measurement_date`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `infirmary_visits` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `visit_code` VARCHAR(40) NOT NULL,
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `visit_date_time` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `complaint_category` VARCHAR(100) NOT NULL DEFAULT 'General',
                    `symptoms` VARCHAR(1500) NULL,
                    `injury_details` VARCHAR(1000) NULL,
                    `temperature` VARCHAR(30) NULL,
                    `blood_pressure` VARCHAR(30) NULL,
                    `pulse` VARCHAR(30) NULL,
                    `oxygen_saturation` VARCHAR(30) NULL,
                    `height_cm` DECIMAL(6,2) NULL,
                    `weight_kg` DECIMAL(6,2) NULL,
                    `assessment_notes` VARCHAR(1500) NULL,
                    `treatment` VARCHAR(1500) NULL,
                    `first_aid` VARCHAR(1000) NULL,
                    `medicine_administered` VARCHAR(1000) NULL,
                    `parent_contacted` TINYINT(1) NOT NULL DEFAULT 0,
                    `parent_contact_status` VARCHAR(60) NOT NULL DEFAULT 'Not Required',
                    `doctor_referral_required` TINYINT(1) NOT NULL DEFAULT 0,
                    `visit_outcome` VARCHAR(120) NOT NULL DEFAULT 'Returned to Class',
                    `discharge_time` DATETIME NULL,
                    `attending_medical_staff` VARCHAR(150) NULL,
                    `attending_user_id` INT NULL,
                    `branch_id` INT NULL,
                    `academic_year_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_iv_person` (`TenantId`, `person_type`, `student_id`, `staff_id`),
                    INDEX `idx_iv_date` (`TenantId`, `branch_id`, `visit_date_time`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `infirmary_medication_records` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `visit_id` INT NOT NULL,
                    `medicine_name` VARCHAR(180) NOT NULL,
                    `dosage` VARCHAR(80) NULL,
                    `route` VARCHAR(60) NULL,
                    `frequency` VARCHAR(80) NULL,
                    `administered_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `administered_by` VARCHAR(150) NULL,
                    `notes` VARCHAR(500) NULL,
                    `branch_id` INT NULL,
                    INDEX `idx_imr_visit` (`TenantId`, `visit_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `infirmary_referrals` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `visit_id` INT NULL,
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `referred_to_hospital` VARCHAR(200) NOT NULL,
                    `doctor_name` VARCHAR(150) NULL,
                    `reason` VARCHAR(1000) NULL,
                    `urgency` VARCHAR(30) NOT NULL DEFAULT 'Routine',
                    `referral_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `status` VARCHAR(40) NOT NULL DEFAULT 'Pending',
                    `follow_up_notes` VARCHAR(1000) NULL,
                    `branch_id` INT NULL,
                    `academic_year_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_ir_person` (`TenantId`, `branch_id`, `student_id`, `staff_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `medical_prescriptions` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `prescription_code` VARCHAR(40) NOT NULL,
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `related_visit_id` INT NULL,
                    `doctor_name` VARCHAR(150) NOT NULL,
                    `doctor_registration_no` VARCHAR(100) NULL,
                    `prescription_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `diagnosis` VARCHAR(1500) NULL,
                    `document_url` VARCHAR(500) NULL,
                    `document_name` VARCHAR(255) NULL,
                    `version` INT NOT NULL DEFAULT 1,
                    `parent_prescription_id` INT NULL,
                    `follow_up_date` DATETIME NULL,
                    `created_by_user_id` INT NULL,
                    `created_by_name` VARCHAR(150) NULL,
                    `created_by_role` VARCHAR(60) NULL,
                    `modified_by_user_id` INT NULL,
                    `modified_by_name` VARCHAR(150) NULL,
                    `branch_id` INT NULL,
                    `academic_year_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_mp_person` (`TenantId`, `person_type`, `student_id`, `staff_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `medical_prescription_items` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `prescription_id` INT NOT NULL,
                    `medicine_name` VARCHAR(180) NOT NULL,
                    `dosage` VARCHAR(80) NULL,
                    `route` VARCHAR(60) NULL,
                    `frequency` VARCHAR(80) NULL,
                    `duration` VARCHAR(80) NULL,
                    `instructions` VARCHAR(500) NULL,
                    INDEX `idx_mpi_rx` (`TenantId`, `prescription_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `medical_documents` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `related_visit_id` INT NULL,
                    `related_prescription_id` INT NULL,
                    `document_type` VARCHAR(60) NOT NULL DEFAULT 'Medical Report',
                    `title` VARCHAR(200) NOT NULL,
                    `file_url` VARCHAR(500) NOT NULL,
                    `file_name` VARCHAR(255) NULL,
                    `content_type` VARCHAR(100) NULL,
                    `file_size_bytes` BIGINT NOT NULL DEFAULT 0,
                    `is_confidential` TINYINT(1) NOT NULL DEFAULT 1,
                    `uploaded_by_user_id` INT NULL,
                    `uploaded_by_name` VARCHAR(150) NULL,
                    `branch_id` INT NULL,
                    `uploaded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_md_person` (`TenantId`, `person_type`, `student_id`, `staff_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `health_checkup_schedules` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `examination_name` VARCHAR(180) NOT NULL,
                    `description` VARCHAR(1000) NULL,
                    `examination_type` VARCHAR(80) NOT NULL DEFAULT 'General Physical Examination',
                    `target_classes` VARCHAR(500) NULL,
                    `target_audience` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `frequency_type` VARCHAR(30) NOT NULL DEFAULT 'OneTime',
                    `custom_interval_days` INT NULL,
                    `scheduled_date` DATETIME NOT NULL,
                    `start_date` DATETIME NULL,
                    `end_date` DATETIME NULL,
                    `assigned_medical_staff` VARCHAR(150) NULL,
                    `location` VARCHAR(150) NULL,
                    `requires_parent_consent` TINYINT(1) NOT NULL DEFAULT 0,
                    `notify_parents` TINYINT(1) NOT NULL DEFAULT 1,
                    `status` VARCHAR(30) NOT NULL DEFAULT 'Scheduled',
                    `next_auto_generate_date` DATETIME NULL,
                    `branch_id` INT NULL,
                    `academic_year_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_hcs_branch` (`TenantId`, `branch_id`, `scheduled_date`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `health_checkup_consents` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `schedule_id` INT NOT NULL,
                    `student_id` INT NOT NULL,
                    `parent_user_id` INT NULL,
                    `consent_status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
                    `responded_at` DATETIME NULL,
                    `remarks` VARCHAR(500) NULL,
                    `branch_id` INT NULL,
                    INDEX `idx_hcc_sched` (`TenantId`, `schedule_id`, `student_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `health_checkup_results` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `schedule_id` INT NOT NULL,
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `examination_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `height_cm` DECIMAL(6,2) NULL,
                    `weight_kg` DECIMAL(6,2) NULL,
                    `bmi` DECIMAL(5,2) NULL,
                    `blood_pressure` VARCHAR(30) NULL,
                    `vision_result` VARCHAR(300) NULL,
                    `dental_result` VARCHAR(300) NULL,
                    `hearing_result` VARCHAR(300) NULL,
                    `general_observations` VARCHAR(1000) NULL,
                    `doctors_findings` VARCHAR(1500) NULL,
                    `recommendations` VARCHAR(1500) NULL,
                    `follow_up_required` TINYINT(1) NOT NULL DEFAULT 0,
                    `next_checkup_date` DATETIME NULL,
                    `examiner_name` VARCHAR(150) NULL,
                    `examiner_role` VARCHAR(60) NULL,
                    `status` VARCHAR(30) NOT NULL DEFAULT 'Completed',
                    `branch_id` INT NULL,
                    `academic_year_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_hcr_sched` (`TenantId`, `schedule_id`, `student_id`, `staff_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `health_follow_up_appointments` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `person_type` VARCHAR(20) NOT NULL DEFAULT 'Student',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `related_visit_id` INT NULL,
                    `related_checkup_result_id` INT NULL,
                    `related_prescription_id` INT NULL,
                    `scheduled_date` DATETIME NOT NULL,
                    `reason` VARCHAR(500) NULL,
                    `assigned_doctor` VARCHAR(150) NULL,
                    `status` VARCHAR(30) NOT NULL DEFAULT 'Scheduled',
                    `notes` VARCHAR(1000) NULL,
                    `branch_id` INT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_hfua_person` (`TenantId`, `person_type`, `student_id`, `staff_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `infirmary_parent_notifications` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `student_id` INT NULL,
                    `staff_id` INT NULL,
                    `parent_user_id` INT NULL,
                    `related_visit_id` INT NULL,
                    `related_checkup_id` INT NULL,
                    `related_prescription_id` INT NULL,
                    `notification_type` VARCHAR(60) NOT NULL DEFAULT 'InfirmaryVisit',
                    `channel` VARCHAR(30) NOT NULL DEFAULT 'InApp',
                    `title` VARCHAR(200) NOT NULL,
                    `message` VARCHAR(2000) NOT NULL,
                    `delivery_status` VARCHAR(30) NOT NULL DEFAULT 'Sent',
                    `dedup_key` VARCHAR(160) NULL,
                    `sent_by_user_id` INT NULL,
                    `is_read` TINYINT(1) NOT NULL DEFAULT 0,
                    `branch_id` INT NULL,
                    `sent_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_ipn_parent` (`TenantId`, `parent_user_id`, `student_id`),
                    INDEX `idx_ipn_dedup` (`TenantId`, `dedup_key`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

                CREATE TABLE IF NOT EXISTS `health_module_settings` (
                    `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    `TenantId` VARCHAR(64) NOT NULL DEFAULT 'tenant-default',
                    `branch_id` INT NULL,
                    `notify_parent_on_infirmary_visit` TINYINT(1) NOT NULL DEFAULT 1,
                    `show_treatment_to_parent` TINYINT(1) NOT NULL DEFAULT 1,
                    `show_medicines_to_parent` TINYINT(1) NOT NULL DEFAULT 1,
                    `allow_teacher_health_alerts` TINYINT(1) NOT NULL DEFAULT 1,
                    `require_consent_for_checkups` TINYINT(1) NOT NULL DEFAULT 0,
                    `default_checkup_reminder_days` INT NOT NULL DEFAULT 7,
                    `auto_generate_recurring_checkups` TINYINT(1) NOT NULL DEFAULT 1,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_hms_branch` (`TenantId`, `branch_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            ");

            if (!feeWasOpen) await feeDbConn.OpenAsync();

            var feeScheduleCols = new (string table, string colName, string colDef)[]
            {
                ("fee_schedules", "DueDateOffsetDays", "INT NOT NULL DEFAULT 45"),
                ("fee_schedule_terms", "DueDateMode", "VARCHAR(20) NOT NULL DEFAULT 'AUTO'"),
                ("fee_schedule_terms", "DueDateOffsetDays", "INT NOT NULL DEFAULT 45"),
                ("hostel_fee_configs", "AcType", "VARCHAR(30) NOT NULL DEFAULT 'All'"),
                ("hostel_fee_configs", "SharingType", "VARCHAR(50) NOT NULL DEFAULT 'All'"),
                ("hostel_fee_configs", "StartClass", "VARCHAR(50) NULL"),
                ("hostel_fee_configs", "EndClass", "VARCHAR(50) NULL"),
                ("hostel_fee_configs", "ClassRange", "VARCHAR(100) NULL"),
                ("hostel_fee_configs", "ApplicableClasses", "TEXT NULL"),
                ("hostel_fee_configs", "ApplicableTermsJson", "TEXT NULL"),
                ("hostel_fee_configs", "AcademicYear", "VARCHAR(50) NOT NULL DEFAULT '2025-2026'"),
                ("hostel_fee_configs", "Branch", "VARCHAR(100) NOT NULL DEFAULT ''"),
                ("feepayments", "TermName", "VARCHAR(255) NULL"),
                ("feepayments", "FeeHeadName", "VARCHAR(255) NULL"),
                ("feepayments", "Remarks", "LONGTEXT NULL"),
                ("feepayments", "PaidItemsJson", "LONGTEXT NULL")
            };

            foreach (var (table, colName, colDef) in feeScheduleCols)
            {
                using var cmd = feeDbConn.CreateCommand();
                cmd.CommandText = $"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '{feeDbName}' AND TABLE_NAME = '{table}' AND COLUMN_NAME = '{colName}';";
                var colExists = Convert.ToInt32(await cmd.ExecuteScalarAsync());
                if (colExists == 0)
                {
                    cmd.CommandText = $"ALTER TABLE `{table}` ADD COLUMN `{colName}` {colDef};";
                    await cmd.ExecuteNonQueryAsync();
                }
            }

            if (!feeWasOpen) await feeDbConn.CloseAsync();

            Console.WriteLine("[Finance Init] Verified finance tables in MySQL database.");
        }
        catch (Exception finEx)
        {
            Console.WriteLine($"[Finance Init] Note: {finEx.Message}");
        }
      }
    }
    catch (Exception exception)
    {
        var logger =
            services.GetRequiredService<
                ILogger<Program>>();

        logger.LogError(
            exception,
            "An error occurred while migrating or seeding the database.");
    }
}

app.Run();

using System;
using System.Collections.Generic;
using System.IO;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Dtos.Auth;
using SMS.Api.Exceptions;
using SMS.Api.Models;
using SMS.Api.Repositories.Interfaces;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Rbac;
using Microsoft.EntityFrameworkCore;

namespace SMS.Api.Services.Implementations;

public class SuperAdminService : ISuperAdminService
{
    private readonly ISuperAdminRepository _saRepository;
    private readonly IUserRepository _userRepository;
    private readonly IConfiguration _config;
    private readonly TenantStoreDbContext? _tenantStore;
    private readonly IEmailNotificationService? _emailService;
    private readonly AppDbContext? _dbContext;
    private readonly IRbacTenantBackfillService? _rbacBackfill;
    private readonly ITenantProvisioningQueue? _provisioningQueue;
    private readonly ITenantConnectionResolver? _connectionResolver;

    public SuperAdminService(
        ISuperAdminRepository saRepository,
        IUserRepository userRepository,
        IConfiguration config,
        TenantStoreDbContext? tenantStore = null,
        IEmailNotificationService? emailService = null,
        AppDbContext? dbContext = null,
        IRbacTenantBackfillService? rbacBackfill = null,
        ITenantProvisioningQueue? provisioningQueue = null,
        ITenantConnectionResolver? connectionResolver = null)
    {
        _saRepository = saRepository;
        _userRepository = userRepository;
        _config = config;
        _tenantStore = tenantStore;
        _emailService = emailService;
        _dbContext = dbContext;
        _rbacBackfill = rbacBackfill;
        _provisioningQueue = provisioningQueue;
        _connectionResolver = connectionResolver;
    }

    // --- Authentication & Super Admin Account Management ---

    public async Task<int> GetSuperAdminCountAsync()
    {
        return await _saRepository.GetSuperAdminCountAsync();
    }

    public async Task<SuperAdminResponseDto> CreateSuperAdminAsync(SuperAdminCreateDto dto, int? requestedByUserId = null)
    {
        var cleanEmail = dto.Email.Trim().ToLower();
        var cleanMobile = dto.MobileNumber.Trim();

        if (await _saRepository.AdminEmailExistsAsync(cleanEmail) || await _saRepository.UserExistsAsync(cleanEmail, cleanMobile))
            throw new AppException($"Account with email '{dto.Email}' or mobile number '{dto.MobileNumber}' already exists.", HttpStatusCode.Conflict);

        var superAdminRole = await _saRepository.GetRoleByNameAsync("SuperAdmin")
            ?? await _saRepository.GetRoleByNameAsync("Super Admin");

        var superAdminRoleSpace = await _saRepository.GetRoleByNameAsync("Super Admin");

        var admin = new Admin
        {
            FullName = dto.FullName.Trim(),
            Email = cleanEmail,
            MobileNumber = cleanMobile,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            Role = "SuperAdmin",
            TenantId = "tenant-default",
            IsEmailVerified = true,
            IsMobileVerified = true,
            CreatedAt = DateTime.UtcNow
        };

        if (superAdminRole != null)
        {
            admin.Roles.Add(superAdminRole);
        }
        if (superAdminRoleSpace != null && superAdminRoleSpace.RoleId != superAdminRole?.RoleId)
        {
            admin.Roles.Add(superAdminRoleSpace);
        }

        await _saRepository.AddAdminAsync(admin);
        await _saRepository.SaveChangesAsync();

        var requester = requestedByUserId.HasValue ? await _saRepository.GetAdminByIdAsync(requestedByUserId.Value) : null;
        await LogActivityAsync(
            requestedByUserId ?? admin.AdminId,
            requester?.FullName ?? admin.FullName,
            "SuperAdmin",
            "Create SuperAdmin",
            $"Created new Super Admin: {admin.FullName} ({admin.Email})");

        return new SuperAdminResponseDto
        {
            UserId = admin.AdminId,
            FullName = admin.FullName,
            Email = admin.Email ?? string.Empty,
            MobileNumber = admin.MobileNumber,
            Role = admin.Role,
            CreatedAt = admin.CreatedAt
        };
    }

    public async Task<AuthResponseDto> SuperAdminLoginAsync(LoginRequestDto dto)
    {
        var identifier = dto.EmailOrPhone.Trim();
        var lower = identifier.ToLowerInvariant();
        var admin = _dbContext != null
            ? await _dbContext.Admins
                .IgnoreQueryFilters()
                .Include(a => a.Roles)
                .FirstOrDefaultAsync(a =>
                    (a.Email != null && a.Email.ToLower() == lower) ||
                    a.MobileNumber == identifier)
            : null;

        if (admin == null)
            throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);

        var passwordMatches = BCrypt.Net.BCrypt.Verify(dto.Password, admin.PasswordHash);
        if (!passwordMatches)
            throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);

        var roles = admin.Roles != null ? admin.Roles.Select(r => r.RoleName).ToList() : new List<string>();
        if (!string.IsNullOrEmpty(admin.Role)) roles.Add(admin.Role);
        roles = roles.Distinct().ToList();

        bool isSuperAdmin = roles.Any(r => r.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                                           r.Equals("Super Admin", StringComparison.OrdinalIgnoreCase));

        if (!isSuperAdmin)
            throw new AppException("Access denied. Authorized for Super Admin only.", HttpStatusCode.Forbidden);

        if (!roles.Contains("SuperAdmin")) roles.Add("SuperAdmin");
        if (!roles.Contains("Super Admin")) roles.Add("Super Admin");

        var token = GenerateJwtTokenForAdmin(admin, roles);

        await LogActivityAsync(admin.AdminId, admin.FullName, "SuperAdmin", "Login", "Super Admin logged in successfully.");

        return new AuthResponseDto(admin.AdminId, admin.FullName, token, roles, admin.Email, admin.MobileNumber, admin.Avatar, string.Empty);
    }

    public async Task<AuthResponseDto> RefreshTokenAsync(string token)
    {
        var tokenHandler = new JwtSecurityTokenHandler();
        var key = Encoding.UTF8.GetBytes(_config["Jwt:Key"]!);

        try
        {
            var issuer = _config["Jwt:Issuer"];
            var audience = _config["Jwt:Audience"];
            tokenHandler.ValidateToken(token, new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(key),
                ValidateIssuer = !string.IsNullOrWhiteSpace(issuer),
                ValidIssuer = issuer,
                ValidateAudience = !string.IsNullOrWhiteSpace(audience),
                ValidAudience = audience,
                ValidateLifetime = true,
                ClockSkew = TimeSpan.Zero
            }, out SecurityToken validatedToken);

            var jwtToken = (JwtSecurityToken)validatedToken;
            var userIdStr = jwtToken.Claims.First(x => x.Type == ClaimTypes.NameIdentifier || x.Type == "sub").Value;
            var adminId = int.Parse(userIdStr);
            var admin = _dbContext != null
                ? await _dbContext.Admins.IgnoreQueryFilters().Include(a => a.Roles).FirstOrDefaultAsync(a => a.AdminId == adminId)
                : await _saRepository.GetAdminByIdAsync(adminId);

            if (admin == null)
                throw new AppException("Super Admin not found.", HttpStatusCode.NotFound);

            var roles = admin.Roles.Select(r => r.RoleName).ToList();
            if (!string.IsNullOrEmpty(admin.Role)) roles.Add(admin.Role);
            roles = roles.Distinct().ToList();

            bool isSuperAdmin = roles.Any(r => r.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                                               r.Equals("Super Admin", StringComparison.OrdinalIgnoreCase));
            if (!isSuperAdmin)
                throw new AppException("Access denied. Authorized for Super Admin only.", HttpStatusCode.Forbidden);

            if (!roles.Contains("SuperAdmin")) roles.Add("SuperAdmin");
            if (!roles.Contains("Super Admin")) roles.Add("Super Admin");

            var newToken = GenerateJwtTokenForAdmin(admin, roles);
            return new AuthResponseDto(admin.AdminId, admin.FullName, newToken, roles, admin.Email, admin.MobileNumber, admin.Avatar, string.Empty);
        }
        catch (AppException)
        {
            throw;
        }
        catch (Exception)
        {
            throw new AppException("Invalid or expired token.", HttpStatusCode.Unauthorized);
        }
    }

    public async Task LogoutAsync(int userId)
    {
        var user = await _userRepository.GetByIdAsync(userId);
        if (user != null)
        {
            await LogActivityAsync(user.UserId, user.FullName, user.Role, "Logout", "User logged out.");
        }
    }

    // --- Dashboard Summary ---

    public async Task<SuperAdminDashboardSummaryDto> GetDashboardSummaryAsync()
    {
        var schools = await _saRepository.GetSchoolsAsync(null);
        var admins = await _saRepository.GetAdminsAsync(null);

        int totalSchools = schools.Count;
        int activeSchools = schools.Count(s => s.Status.Equals("Active", StringComparison.OrdinalIgnoreCase));
        int inactiveSchools = totalSchools - activeSchools;

        int totalAdmins = admins.Count;
        int totalTeachers = await _saRepository.GetCountByRoleAsync("Teacher");
        int totalStudents = await _saRepository.GetCountByRoleAsync("Student");
        int totalParents = await _saRepository.GetCountByRoleAsync("Parent");
        int totalStaff = await _saRepository.GetCountByRoleAsync("Staff");
        int totalUsers = await _saRepository.GetTotalUsersCountAsync();

        // Recent schools (top 5)
        var recentSchools = schools.Take(5).Select(s => MapToSchoolResponseDto(s, admins)).ToList();

        // Growth Monthly
        var growth = await _saRepository.GetSchoolGrowthMonthlyAsync();
        var growthList = growth.Select(g => new GrowthAnalyticsDto { Month = g.Key, Count = g.Value }).ToList();

        // School wise user counts
        var schoolWiseStats = new List<SchoolUsersSummaryDto>();
        foreach (var school in schools)
        {
            int sAdmins = admins.Count(a => a.SchoolId == school.SchoolId);
            int sTeachers = await _saRepository.GetCountByRoleAsync("Teacher", school.SchoolId);
            int sStudents = await _saRepository.GetCountByRoleAsync("Student", school.SchoolId);
            int sParents = await _saRepository.GetCountByRoleAsync("Parent", school.SchoolId);
            int sStaff = await _saRepository.GetCountByRoleAsync("Staff", school.SchoolId);
            int sTotal = await _saRepository.GetTotalUsersCountAsync(school.SchoolId);

            schoolWiseStats.Add(new SchoolUsersSummaryDto
            {
                SchoolId = school.SchoolId,
                SchoolName = school.SchoolName,
                SchoolCode = school.SchoolCode,
                AdminsCount = sAdmins,
                TeachersCount = sTeachers,
                StudentsCount = sStudents,
                ParentsCount = sParents,
                StaffCount = sStaff,
                TotalUsers = sTotal
            });
        }

        return new SuperAdminDashboardSummaryDto
        {
            TotalSchools = totalSchools,
            ActiveSchools = activeSchools,
            InactiveSchools = inactiveSchools,
            TotalAdmins = totalAdmins,
            TotalTeachers = totalTeachers,
            TotalStudents = totalStudents,
            TotalParents = totalParents,
            TotalStaff = totalStaff,
            TotalUsers = totalUsers,
            RecentSchools = recentSchools,
            GrowthAnalytics = growthList,
            SchoolWiseUserStats = schoolWiseStats
        };
    }

    // --- School Management ---

    public async Task<SchoolResponseDto> CreateSchoolAsync(SchoolCreateDto dto, int requestedByUserId)
    {
        var existing = await _saRepository.GetSchoolByCodeAsync(dto.SchoolCode.Trim());
        if (existing != null)
            throw new AppException($"School with code '{dto.SchoolCode}' already exists.", HttpStatusCode.Conflict);

        var school = new School
        {
            SchoolName = dto.SchoolName.Trim(),
            SchoolCode = dto.SchoolCode.Trim().ToUpper(),
            Address = dto.Address,
            Phone = dto.Phone,
            Email = dto.Email,
            Website = dto.Website,
            PrincipalName = dto.PrincipalName,
            Status = "Active",
            CreatedAt = DateTime.UtcNow
        };

        await _saRepository.AddSchoolAsync(school);
        await _saRepository.SaveChangesAsync();

        string? createdTenantId = null;
        if (_tenantStore != null)
        {
            try
            {
                var cleanSlug = dto.SchoolCode.Trim().ToLower();
                var dbName = _connectionResolver?.BuildSafeDatabaseName("SMS", cleanSlug, school.SchoolName);
                createdTenantId = Guid.NewGuid().ToString("N");
                var tenant = new AppTenantInfo
                {
                    Id = createdTenantId,
                    Identifier = cleanSlug,
                    Name = school.SchoolName,
                    CompanyName = school.SchoolName,
                    PrimaryColor = "#0284c7",
                    DatabaseName = dbName,
                    ApplicationType = "SMS",
                    ProvisioningStatus = _provisioningQueue != null ? "Pending" : "Completed",
                    IsActive = _provisioningQueue == null,
                    CreatedAt = DateTime.UtcNow
                };
                await _tenantStore.AppTenants.AddAsync(tenant);
                await _tenantStore.SaveChangesAsync();
            }
            catch { createdTenantId = null; }
        }

        var adminUser = await _userRepository.GetByIdAsync(requestedByUserId);
        if (!string.IsNullOrWhiteSpace(createdTenantId) && _provisioningQueue != null)
        {
            await _provisioningQueue.EnqueueAsync(createdTenantId, requestedByUserId, adminUser?.FullName ?? "SuperAdmin");
        }
        await LogActivityAsync(requestedByUserId, adminUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Create School", $"Created school: {school.SchoolName} ({school.SchoolCode})");

        return MapToSchoolResponseDto(school, new List<Admin>());
    }

    public async Task<InstitutionRegisterResponseDto> RegisterInstitutionAsync(InstitutionRegisterDto dto, int requestedByUserId)
    {
        var cleanCode = dto.SchoolCode.Trim().ToLower();
        var existingSchool = await _saRepository.GetSchoolByCodeAsync(cleanCode);
        if (existingSchool != null)
        {
            throw new AppException($"The subdomain code '{cleanCode}' is already taken by another institution. Please choose a different subdomain.", HttpStatusCode.Conflict);
        }

        var cleanEmail = dto.Email.Trim().ToLower();
        if (await _saRepository.AdminEmailExistsAsync(cleanEmail))
        {
            throw new AppException($"The administrator email '{cleanEmail}' is already registered in the system. Please use a different email.", HttpStatusCode.Conflict);
        }

        var existingUser = await _userRepository.GetByIdentifierAsync(cleanEmail);
        if (existingUser != null)
        {
            throw new AppException($"An account with email '{cleanEmail}' already exists. Please use a unique administrator email.", HttpStatusCode.Conflict);
        }

        // 1. Create School Entity
        var school = new School
        {
            SchoolName = dto.SchoolName.Trim(),
            SchoolCode = cleanCode.ToUpper(),
            Address = dto.Address?.Trim(),
            Phone = dto.Phone?.Trim(),
            Email = cleanEmail,
            Website = dto.Website?.Trim(),
            PrincipalName = dto.PrincipalName?.Trim(),
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
            CreatedAt = DateTime.UtcNow
        };

        await _saRepository.AddSchoolAsync(school);
        await _saRepository.SaveChangesAsync();

        string? tenantId = null;
        if (_tenantStore != null)
        {
            try
            {
                tenantId = Guid.NewGuid().ToString("N");
                var dbName = _connectionResolver?.BuildSafeDatabaseName("SMS", cleanCode, school.SchoolName);
                var tenant = new AppTenantInfo
                {
                    Id = tenantId,
                    Identifier = cleanCode,
                    Name = school.SchoolName,
                    CompanyName = school.SchoolName,
                    PrimaryColor = "#0284c7",
                    DatabaseName = dbName,
                    ApplicationType = "SMS",
                    ProvisioningStatus = _provisioningQueue != null ? "Pending" : "Completed",
                    IsActive = _provisioningQueue == null && school.Status == "Active",
                    CreatedAt = DateTime.UtcNow
                };
                await _tenantStore.AppTenants.AddAsync(tenant);
                await _tenantStore.SaveChangesAsync();
            }
            catch { }
        }

        // 2. Create School Admin Entity
        var adminRole = await _saRepository.GetRoleByNameAsync("Admin")
            ?? throw new AppException("Role 'Admin' not configured in DB.", HttpStatusCode.InternalServerError);

        var adminFullName = !string.IsNullOrWhiteSpace(dto.PrincipalName)
            ? dto.PrincipalName.Trim()
            : $"{school.SchoolName} Administrator";

        var admin = new Admin
        {
            FullName = adminFullName,
            Email = cleanEmail,
            MobileNumber = dto.Phone?.Trim() ?? string.Empty,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            Role = "Admin",
            SchoolId = school.SchoolId,
            TenantId = tenantId,
            IsEmailVerified = true,
            IsMobileVerified = true,
            CreatedAt = DateTime.UtcNow
        };
        admin.Roles.Add(adminRole);

        await _saRepository.AddAdminAsync(admin);

        await _saRepository.SaveChangesAsync();

        var adminUser = await _userRepository.GetByIdAsync(requestedByUserId);
        if (!string.IsNullOrWhiteSpace(tenantId) && _provisioningQueue != null)
        {
            await _provisioningQueue.EnqueueAsync(tenantId, requestedByUserId, adminUser?.FullName ?? "SuperAdmin");
        }
        else if (!string.IsNullOrWhiteSpace(tenantId) && _dbContext != null && _rbacBackfill != null)
        {
            try
            {
                await _rbacBackfill.BackfillTenantAsync(_dbContext, tenantId);
            }
            catch { }
        }

        // 3. Log Audit Activity
        await LogActivityAsync(
            requestedByUserId,
            adminUser?.FullName ?? "SuperAdmin",
            "SuperAdmin",
            "Register Institution",
            $"Registered institution '{school.SchoolName}' ({cleanCode}) and created administrator '{cleanEmail}'."
        );

        var schoolDto = MapToSchoolResponseDto(school, new List<Admin> { admin });

        return new InstitutionRegisterResponseDto
        {
            School = schoolDto,
            Admin = new AdminResponseDto
            {
                UserId = admin.AdminId,
                FullName = admin.FullName,
                Email = admin.Email ?? cleanEmail,
                MobileNumber = admin.MobileNumber,
                SchoolId = school.SchoolId,
                SchoolName = school.SchoolName,
                Role = "Admin",
                CreatedAt = admin.CreatedAt
            },
            LoginUrl = "/#login",
            TemporaryPassword = dto.Password
        };
    }

    public async Task<List<PackagePlanDto>> GetPackagesAsync()
    {
        try
        {
            var dbEntities = await _saRepository.GetSubscriptionPackagesAsync();
            if (dbEntities != null && dbEntities.Count > 0)
            {
                return dbEntities.Select(MapEntityToDto).ToList();
            }
        }
        catch { }

        return new List<PackagePlanDto>();
    }

    public async Task<List<PackagePlanDto>> SavePackagesAsync(List<PackagePlanDto> packages)
    {
        if (packages == null) packages = new List<PackagePlanDto>();

        var entities = packages.Select(dto =>
        {
            var id = string.IsNullOrWhiteSpace(dto.Id) ? $"plan-{Guid.NewGuid():N}" : dto.Id.Trim();
            var featJson = JsonSerializer.Serialize(dto.Features ?? new List<string>());

            return new SubscriptionPackage
            {
                Id = id,
                Name = dto.Name?.Trim() ?? string.Empty,
                Tagline = dto.Tagline?.Trim() ?? string.Empty,
                MonthlyPrice = dto.MonthlyPrice,
                YearlyPrice = dto.YearlyPrice,
                Currency = string.IsNullOrWhiteSpace(dto.Currency) ? "INR" : dto.Currency.Trim(),
                MaxStudents = dto.MaxStudents,
                MaxStaff = dto.MaxStaff,
                MaxBranches = dto.MaxBranches,
                StorageGb = dto.StorageGb,
                IsPopular = dto.IsPopular,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim(),
                FeaturesJson = featJson,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
        }).ToList();

        var savedEntities = await _saRepository.SaveSubscriptionPackagesAsync(entities);
        return savedEntities.Select(MapEntityToDto).ToList();
    }

    private static PackagePlanDto MapEntityToDto(SubscriptionPackage entity)
    {
        List<string> features;
        try
        {
            features = JsonSerializer.Deserialize<List<string>>(entity.FeaturesJson ?? "[]") ?? new List<string>();
        }
        catch
        {
            features = new List<string>();
        }

        return new PackagePlanDto
        {
            Id = entity.Id,
            Name = entity.Name,
            Tagline = entity.Tagline,
            MonthlyPrice = entity.MonthlyPrice,
            YearlyPrice = entity.YearlyPrice,
            Currency = entity.Currency,
            MaxStudents = entity.MaxStudents,
            MaxStaff = entity.MaxStaff,
            MaxBranches = entity.MaxBranches,
            StorageGb = entity.StorageGb,
            IsPopular = entity.IsPopular,
            Status = entity.Status,
            Features = features
        };
    }

    public async Task<SchoolResponseDto> UpdateSchoolAsync(int schoolId, SchoolUpdateDto dto, int requestedByUserId)
    {
        var school = await _saRepository.GetSchoolByIdAsync(schoolId)
            ?? throw new NotFoundException($"School with ID '{schoolId}' not found.");

        school.SchoolName = dto.SchoolName.Trim();
        school.Address = dto.Address;
        school.Phone = dto.Phone;
        school.Email = dto.Email;
        school.Website = dto.Website;
        school.PrincipalName = dto.PrincipalName;
        school.Status = dto.Status;
        school.UpdatedAt = DateTime.UtcNow;

        await _saRepository.SaveChangesAsync();

        var adminUser = await _userRepository.GetByIdAsync(requestedByUserId);
        await LogActivityAsync(requestedByUserId, adminUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Update School", $"Updated school: {school.SchoolName}");

        var admins = await _saRepository.GetAdminsAsync(null);
        return MapToSchoolResponseDto(school, admins);
    }

    public async Task DeleteSchoolAsync(int schoolId, int requestedByUserId)
    {
        var school = await _saRepository.GetSchoolByIdAsync(schoolId)
            ?? throw new NotFoundException($"School with ID '{schoolId}' not found.");

        string? tenantId = null;
        if (_tenantStore != null)
        {
            try
            {
                var sCode = school.SchoolCode.Trim().ToLower();
                var tenant = await _tenantStore.AppTenants.FirstOrDefaultAsync(t => (t.Identifier != null && t.Identifier.ToLower() == sCode) || t.Name == school.SchoolName);
                if (tenant != null)
                {
                    tenantId = tenant.Id;
                    _tenantStore.AppTenants.Remove(tenant);
                    await _tenantStore.SaveChangesAsync();
                }
            }
            catch { }
        }

        await _saRepository.DeleteSchoolCascadeAsync(schoolId, tenantId);

        var adminUser = await _userRepository.GetByIdAsync(requestedByUserId);
        await LogActivityAsync(requestedByUserId, adminUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Delete School", $"Deleted school: {school.SchoolName}");
    }

    public async Task<SchoolResponseDto> ToggleSchoolStatusAsync(int schoolId, string status, int requestedByUserId)
    {
        var school = await _saRepository.GetSchoolByIdAsync(schoolId)
            ?? throw new NotFoundException($"School with ID '{schoolId}' not found.");

        school.Status = status;
        school.UpdatedAt = DateTime.UtcNow;

        await _saRepository.SaveChangesAsync();

        if (_tenantStore != null)
        {
            try
            {
                var sCode = school.SchoolCode.Trim().ToLower();
                var tenant = await _tenantStore.AppTenants.FirstOrDefaultAsync(t => (t.Identifier != null && t.Identifier.ToLower() == sCode) || t.Name == school.SchoolName);
                if (tenant != null)
                {
                    tenant.IsActive = (status == "Active");
                    tenant.UpdatedAt = DateTime.UtcNow;
                    await _tenantStore.SaveChangesAsync();
                }
            }
            catch { }
        }

        var adminUser = await _userRepository.GetByIdAsync(requestedByUserId);
        await LogActivityAsync(requestedByUserId, adminUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Toggle School Status", $"Toggled school: {school.SchoolName} to {status}");

        var admins = await _saRepository.GetAdminsAsync(null);
        return MapToSchoolResponseDto(school, admins);
    }

    public async Task<SchoolResponseDto> GetSchoolByIdAsync(int schoolId)
    {
        var school = await _saRepository.GetSchoolByIdAsync(schoolId)
            ?? throw new NotFoundException($"School with ID '{schoolId}' not found.");

        var admins = await _saRepository.GetAdminsAsync(null);
        return MapToSchoolResponseDto(school, admins);
    }

    public async Task<List<SchoolResponseDto>> GetAllSchoolsAsync(string? search)
    {
        var schools = await _saRepository.GetSchoolsAsync(search);
        var admins = await _saRepository.GetAdminsAsync(null);
        return schools.Select(s => MapToSchoolResponseDto(s, admins)).ToList();
    }

    public async Task<SchoolUsersSummaryDto> GetSchoolUsersSummaryAsync(int schoolId)
    {
        var school = await _saRepository.GetSchoolByIdAsync(schoolId)
            ?? throw new NotFoundException($"School with ID '{schoolId}' not found.");

        int sAdmins = await _saRepository.GetCountByRoleAsync("Admin", schoolId);
        int sTeachers = await _saRepository.GetCountByRoleAsync("Teacher", schoolId);
        int sStudents = await _saRepository.GetCountByRoleAsync("Student", schoolId);
        int sParents = await _saRepository.GetCountByRoleAsync("Parent", schoolId);
        int sStaff = await _saRepository.GetCountByRoleAsync("Staff", schoolId);
        int sTotal = await _saRepository.GetTotalUsersCountAsync(schoolId);

        return new SchoolUsersSummaryDto
        {
            SchoolId = school.SchoolId,
            SchoolName = school.SchoolName,
            SchoolCode = school.SchoolCode,
            AdminsCount = sAdmins,
            TeachersCount = sTeachers,
            StudentsCount = sStudents,
            ParentsCount = sParents,
            StaffCount = sStaff,
            TotalUsers = sTotal
        };
    }

    // --- Admin Management ---

    public async Task<AdminResponseDto> CreateAdminAsync(AdminCreateDto dto, int requestedByUserId)
    {
        var school = await _saRepository.GetSchoolByIdAsync(dto.SchoolId)
            ?? throw new NotFoundException($"School with ID '{dto.SchoolId}' not found.");

        var adminRole = await _saRepository.GetRoleByNameAsync("Admin")
            ?? throw new AppException("Role 'Admin' not configured in DB.", HttpStatusCode.InternalServerError);

        string? tenantId = null;
        if (_tenantStore != null)
        {
            var sCode = school.SchoolCode.Trim().ToLower();
            var tenant = await _tenantStore.AppTenants.FirstOrDefaultAsync(t => (t.Identifier != null && t.Identifier.ToLower() == sCode) || t.Name == school.SchoolName);
            if (tenant == null)
            {
                tenant = new AppTenantInfo
                {
                    Id = Guid.NewGuid().ToString("N"),
                    Identifier = sCode,
                    Name = school.SchoolName,
                    CompanyName = school.SchoolName,
                    PrimaryColor = "#0284c7",
                    IsActive = school.Status == "Active",
                    CreatedAt = DateTime.UtcNow
                };
                await _tenantStore.AppTenants.AddAsync(tenant);
                await _tenantStore.SaveChangesAsync();
            }
            else if (tenant.Identifier != sCode)
            {
                tenant.Identifier = sCode;
                tenant.UpdatedAt = DateTime.UtcNow;
                await _tenantStore.SaveChangesAsync();
            }
            tenantId = tenant.Id;
        }

        // Check if an admin record already exists for this school
        var allAdmins = await _saRepository.GetAdminsAsync(null);
        var existingAdmin = allAdmins.FirstOrDefault(a => a.SchoolId == school.SchoolId);

        // Check uniqueness of email and mobile for other institutions
        var cleanEmail = dto.Email.Trim().ToLower();
        var cleanPhone = dto.MobileNumber.Trim();

        var emailTaken = allAdmins.Any(a => a.Email != null && a.Email.ToLower() == cleanEmail && a.AdminId != (existingAdmin?.AdminId ?? 0));
        if (emailTaken)
            throw new AppException($"User with email '{dto.Email}' already exists for another institution.", HttpStatusCode.Conflict);

        var phoneTaken = allAdmins.Any(a => a.MobileNumber == cleanPhone && a.AdminId != (existingAdmin?.AdminId ?? 0));
        if (phoneTaken)
            throw new AppException($"User with mobile number '{cleanPhone}' already exists for another institution.", HttpStatusCode.Conflict);

        Admin admin;
        if (existingAdmin != null)
        {
            existingAdmin.FullName = dto.FullName.Trim();
            existingAdmin.Email = cleanEmail;
            existingAdmin.MobileNumber = cleanPhone;
            existingAdmin.PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password);
            existingAdmin.Role = "Admin";
            existingAdmin.TenantId = tenantId;
            if (existingAdmin.Roles.All(r => r.RoleName != "Admin"))
            {
                existingAdmin.Roles.Add(adminRole);
            }
            admin = existingAdmin;
        }
        else
        {
            admin = new Admin
            {
                FullName = dto.FullName.Trim(),
                Email = cleanEmail,
                MobileNumber = cleanPhone,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
                Role = "Admin",
                SchoolId = school.SchoolId,
                TenantId = tenantId,
                IsEmailVerified = true,
                IsMobileVerified = true,
                CreatedAt = DateTime.UtcNow
            };
            admin.Roles.Add(adminRole);
            await _saRepository.AddAdminAsync(admin);
        }

        await _saRepository.SaveChangesAsync();

        await SyncAdminToTenantDatabaseAsync(admin, school, tenantId);

        var saUser = await _userRepository.GetByIdAsync(requestedByUserId);
        await LogActivityAsync(requestedByUserId, saUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Create Admin", $"Created admin user: {admin.FullName} for school: {school.SchoolName}");

        return MapToAdminResponseDto(admin);
    }

    public async Task<AdminResponseDto> UpdateAdminAsync(int adminId, AdminUpdateDto dto, int requestedByUserId)
    {
        var admin = await _saRepository.GetAdminByIdAsync(adminId)
            ?? throw new NotFoundException($"Admin with ID '{adminId}' not found.");

        if (await _saRepository.AdminEmailExistsAsync(dto.Email.Trim(), adminId))
            throw new AppException($"User with email '{dto.Email}' already exists.", HttpStatusCode.Conflict);

        admin.FullName = dto.FullName.Trim();
        admin.Email = dto.Email.Trim().ToLower();
        admin.MobileNumber = dto.MobileNumber.Trim();
        
        if (dto.AssignedSchoolId.HasValue)
        {
            var school = await _saRepository.GetSchoolByIdAsync(dto.AssignedSchoolId.Value)
                ?? throw new NotFoundException($"School with ID '{dto.AssignedSchoolId.Value}' not found.");
            admin.SchoolId = school.SchoolId;
        }

        await _saRepository.SaveChangesAsync();

        if (admin.SchoolId.HasValue)
        {
            var school = await _saRepository.GetSchoolByIdAsync(admin.SchoolId.Value);
            if (school != null) await SyncAdminToTenantDatabaseAsync(admin, school, admin.TenantId);
        }

        var saUser = await _userRepository.GetByIdAsync(requestedByUserId);
        await LogActivityAsync(requestedByUserId, saUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Update Admin", $"Updated admin: {admin.FullName}");

        return MapToAdminResponseDto(admin);
    }

    public async Task ResetAdminPasswordAsync(int adminId, string newPassword, int requestedByUserId)
    {
        var admin = await _saRepository.GetAdminByIdAsync(adminId)
            ?? throw new NotFoundException($"Admin with ID '{adminId}' not found.");

        var newPasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);
        admin.PasswordHash = newPasswordHash;
        await _saRepository.SaveChangesAsync();

        if (!string.IsNullOrEmpty(admin.Email))
        {
            var userByEmail = await _userRepository.GetByIdentifierAsync(admin.Email);
            if (userByEmail != null)
            {
                await _userRepository.UpdatePasswordAsync(userByEmail.UserId, newPasswordHash);
            }
        }

        if (!string.IsNullOrEmpty(admin.MobileNumber))
        {
            var userByPhone = await _userRepository.GetByIdentifierAsync(admin.MobileNumber);
            if (userByPhone != null)
            {
                await _userRepository.UpdatePasswordAsync(userByPhone.UserId, newPasswordHash);
            }
        }

        var saUser = await _userRepository.GetByIdAsync(requestedByUserId);
        await LogActivityAsync(requestedByUserId, saUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Reset Admin Password", $"Reset password for admin user: {admin.FullName}");
    }

    private async Task SyncAdminToTenantDatabaseAsync(Admin masterAdmin, School school, string? tenantId)
    {
        if (string.IsNullOrWhiteSpace(tenantId)) return;
        try
        {
            var tenant = _tenantStore != null
                ? await _tenantStore.AppTenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId)
                : null;

            if (tenant != null &&
                !string.IsNullOrWhiteSpace(tenant.DatabaseName) &&
                string.Equals(tenant.ProvisioningStatus, "Completed", StringComparison.OrdinalIgnoreCase) &&
                _connectionResolver != null)
            {
                var connStr = _connectionResolver.BuildTenantDatabaseConnectionString(tenant.DatabaseName, tenant.ConnectionConfigRef);
                var opts = new DbContextOptionsBuilder<AppDbContext>()
                    .UseMySql(connStr, new MySqlServerVersion(new Version(8, 0, 30)))
                    .Options;
                await using var tenantDb = new AppDbContext(tenant, opts);
                var tenantSchool = await tenantDb.Schools.IgnoreQueryFilters()
                    .FirstOrDefaultAsync(s => s.SchoolCode == school.SchoolCode);
                var tenantAdminRole = await tenantDb.Roles.FirstOrDefaultAsync(r => r.RoleName == "Admin");

                var targetAdmin = await tenantDb.Admins.IgnoreQueryFilters()
                    .Include(a => a.Roles)
                    .FirstOrDefaultAsync(a =>
                        (masterAdmin.Email != null && a.Email != null && a.Email.ToLower() == masterAdmin.Email.ToLower()) ||
                        (!string.IsNullOrEmpty(masterAdmin.MobileNumber) && a.MobileNumber == masterAdmin.MobileNumber));

                if (targetAdmin == null)
                {
                    targetAdmin = new Admin
                    {
                        TenantId = tenant.Id,
                        FullName = masterAdmin.FullName,
                        Email = masterAdmin.Email,
                        MobileNumber = masterAdmin.MobileNumber,
                        PasswordHash = masterAdmin.PasswordHash,
                        Role = "Admin",
                        SchoolId = tenantSchool?.SchoolId,
                        IsEmailVerified = true,
                        IsMobileVerified = true,
                        CreatedAt = masterAdmin.CreatedAt
                    };
                    if (tenantAdminRole != null) targetAdmin.Roles.Add(tenantAdminRole);
                    tenantDb.Admins.Add(targetAdmin);
                }
                else
                {
                    targetAdmin.FullName = masterAdmin.FullName;
                    targetAdmin.Email = masterAdmin.Email;
                    targetAdmin.MobileNumber = masterAdmin.MobileNumber;
                    targetAdmin.PasswordHash = masterAdmin.PasswordHash;
                    targetAdmin.Role = "Admin";
                    targetAdmin.TenantId = tenant.Id;
                    if (tenantAdminRole != null && targetAdmin.Roles.All(r => r.RoleName != "Admin"))
                    {
                        targetAdmin.Roles.Add(tenantAdminRole);
                    }
                }
                await tenantDb.SaveChangesAsync();
                if (_rbacBackfill != null)
                {
                    await _rbacBackfill.BackfillTenantAsync(tenantDb, tenant.Id!);
                }
            }
            else if (_dbContext != null && _rbacBackfill != null)
            {
                await _rbacBackfill.BackfillTenantAsync(_dbContext, tenantId);
            }
        }
        catch { }
    }

    public async Task<List<AdminResponseDto>> GetAdminsAsync(string? search)
    {
        var admins = await _saRepository.GetAdminsAsync(search);
        return admins.Select(MapToAdminResponseDto).ToList();
    }

    // --- User Statistics ---

    public async Task<UserStatisticsDto> GetUserStatisticsAsync()
    {
        var schools = await _saRepository.GetSchoolsAsync(null);
        var admins = await _saRepository.GetAdminsAsync(null);

        int totalTeachers = await _saRepository.GetCountByRoleAsync("Teacher");
        int totalStudents = await _saRepository.GetCountByRoleAsync("Student");
        int totalParents = await _saRepository.GetCountByRoleAsync("Parent");
        int totalStaff = await _saRepository.GetCountByRoleAsync("Staff");
        int totalUsers = await _saRepository.GetTotalUsersCountAsync();

        var schoolWiseCounts = new List<SchoolUsersSummaryDto>();
        foreach (var school in schools)
        {
            int sAdmins = admins.Count(a => a.SchoolId == school.SchoolId);
            int sTeachers = await _saRepository.GetCountByRoleAsync("Teacher", school.SchoolId);
            int sStudents = await _saRepository.GetCountByRoleAsync("Student", school.SchoolId);
            int sParents = await _saRepository.GetCountByRoleAsync("Parent", school.SchoolId);
            int sStaff = await _saRepository.GetCountByRoleAsync("Staff", school.SchoolId);
            int sTotal = await _saRepository.GetTotalUsersCountAsync(school.SchoolId);

            schoolWiseCounts.Add(new SchoolUsersSummaryDto
            {
                SchoolId = school.SchoolId,
                SchoolName = school.SchoolName,
                SchoolCode = school.SchoolCode,
                AdminsCount = sAdmins,
                TeachersCount = sTeachers,
                StudentsCount = sStudents,
                ParentsCount = sParents,
                StaffCount = sStaff,
                TotalUsers = sTotal
            });
        }

        return new UserStatisticsDto
        {
            TotalUsers = totalUsers,
            TeachersCount = totalTeachers,
            StudentsCount = totalStudents,
            ParentsCount = totalParents,
            StaffCount = totalStaff,
            SchoolWiseCounts = schoolWiseCounts
        };
    }

    // --- Audit & Monitoring ---

    public async Task<List<AuditLogResponseDto>> GetAuditLogsAsync(int? schoolId = null, int limit = 100)
    {
        var logs = await _saRepository.GetAuditLogsAsync(schoolId, limit);
        var schools = await _saRepository.GetSchoolsAsync(null);

        return logs.Select(l => new AuditLogResponseDto
        {
            AuditLogId = l.AuditLogId,
            UserId = l.UserId,
            UserName = l.UserName,
            UserRole = l.UserRole,
            Action = l.Action,
            Details = l.Details,
            IpAddress = l.IpAddress,
            Timestamp = l.Timestamp,
            SchoolId = l.SchoolId,
            SchoolName = schools.FirstOrDefault(s => s.SchoolId == l.SchoolId)?.SchoolName
        }).ToList();
    }

    public async Task<List<SystemNotificationResponseDto>> GetNotificationsAsync(int? schoolId = null)
    {
        var notifications = await _saRepository.GetNotificationsAsync(schoolId);
        var schools = await _saRepository.GetSchoolsAsync(null);

        return notifications.Select(n => new SystemNotificationResponseDto
        {
            NotificationId = n.NotificationId,
            Title = n.Title,
            Message = n.Message,
            Type = n.Type,
            IsRead = n.IsRead,
            CreatedAt = n.CreatedAt,
            SchoolId = n.SchoolId,
            SchoolName = schools.FirstOrDefault(s => s.SchoolId == n.SchoolId)?.SchoolName
        }).ToList();
    }

    // --- Private Helper Methods ---

    private async Task LogActivityAsync(int userId, string? userName, string? userRole, string action, string details)
    {
        var log = new AuditLog
        {
            UserId = userId,
            UserName = userName,
            UserRole = userRole,
            Action = action,
            Details = details,
            Timestamp = DateTime.UtcNow
        };
        await _saRepository.AddAuditLogAsync(log);
        await _saRepository.SaveChangesAsync();
    }

    private SchoolResponseDto MapToSchoolResponseDto(School school, List<Admin> admins)
    {
        int adminsCount = admins.Count(a => a.SchoolId == school.SchoolId);
        
        return new SchoolResponseDto
        {
            SchoolId = school.SchoolId,
            SchoolName = school.SchoolName,
            SchoolCode = school.SchoolCode,
            Address = school.Address,
            Phone = school.Phone,
            Email = school.Email,
            Website = school.Website,
            PrincipalName = school.PrincipalName,
            Status = school.Status,
            CreatedAt = school.CreatedAt,
            AdminsCount = adminsCount,
            TeachersCount = school.Users?.Count(u => u.Role == "Teacher" || u.Roles.Any(r => r.RoleName == "Teacher")) ?? 0,
            StudentsCount = school.Users?.Count(u => u.Role == "Student" || u.Roles.Any(r => r.RoleName == "Student")) ?? 0,
            ParentsCount = school.Users?.Count(u => u.Role == "Parent" || u.Roles.Any(r => r.RoleName == "Parent")) ?? 0,
            StaffCount = school.Users?.Count(u => u.Role == "Staff" || u.Roles.Any(r => r.RoleName == "Staff")) ?? 0,
            TotalUsersCount = school.Users?.Count ?? 0
        };
    }

    private AdminResponseDto MapToAdminResponseDto(Admin admin)
    {
        return new AdminResponseDto
        {
            UserId = admin.AdminId,
            FullName = admin.FullName ?? string.Empty,
            Email = admin.Email ?? string.Empty,
            MobileNumber = admin.MobileNumber ?? string.Empty,
            SchoolId = admin.SchoolId,
            SchoolName = admin.School?.SchoolName,
            Role = admin.Role ?? "Admin",
            CreatedAt = admin.CreatedAt
        };
    }

    private string GenerateJwtTokenForAdmin(Admin admin, List<string> roles)
    {
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, admin.AdminId.ToString()),
            new Claim(ClaimTypes.Name, admin.FullName ?? string.Empty),
            new Claim(ClaimTypes.MobilePhone, admin.MobileNumber ?? string.Empty),
            new Claim("account_source", "Admin")
        };

        if (!string.IsNullOrEmpty(admin.Email))
            claims.Add(new Claim(ClaimTypes.Email, admin.Email));

        if (admin.SchoolId.HasValue)
            claims.Add(new Claim("schoolId", admin.SchoolId.Value.ToString()));

        var effectiveTenantId = string.IsNullOrWhiteSpace(admin.TenantId) ? "tenant-default" : admin.TenantId;
        claims.Add(new Claim("TenantId", effectiveTenantId));
        claims.Add(new Claim("tenant", effectiveTenantId));

        foreach (var role in roles)
            claims.Add(new Claim(ClaimTypes.Role, role));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]!));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"],
            audience: _config["Jwt:Audience"],
            claims: claims,
            expires: DateTime.UtcNow.AddDays(7),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    // --- Platform Company Profile & Branding ---

    public async Task<PlatformCompanyProfileDto> GetCompanyProfileAsync()
    {
        var profile = await _saRepository.GetCompanyProfileAsync();
        return new PlatformCompanyProfileDto
        {
            Id = profile.Id,
            CompanyName = profile.CompanyName,
            Tagline = profile.Tagline,
            LogoUrl = profile.LogoUrl,
            Address = profile.Address,
            SupportEmail = profile.SupportEmail,
            SupportPhone = profile.SupportPhone,
            WebsiteUrl = profile.WebsiteUrl,
            PrimaryColor = profile.PrimaryColor,
            UpdatedAt = profile.UpdatedAt
        };
    }

    public async Task<PlatformCompanyProfileDto> UpdateCompanyProfileAsync(PlatformCompanyProfileDto dto, int? requestedByUserId = null)
    {
        var model = new PlatformCompanyProfile
        {
            Id = dto.Id > 0 ? dto.Id : 1,
            CompanyName = dto.CompanyName?.Trim() ?? string.Empty,
            Tagline = dto.Tagline?.Trim() ?? string.Empty,
            LogoUrl = dto.LogoUrl?.Trim() ?? string.Empty,
            Address = dto.Address?.Trim() ?? string.Empty,
            SupportEmail = dto.SupportEmail?.Trim() ?? string.Empty,
            SupportPhone = dto.SupportPhone?.Trim() ?? string.Empty,
            WebsiteUrl = dto.WebsiteUrl?.Trim() ?? string.Empty,
            PrimaryColor = string.IsNullOrWhiteSpace(dto.PrimaryColor) ? "#0284c7" : dto.PrimaryColor.Trim(),
            UpdatedAt = DateTime.UtcNow
        };

        var updated = await _saRepository.UpdateCompanyProfileAsync(model);

        if (requestedByUserId.HasValue && requestedByUserId.Value > 0)
        {
            try
            {
                var adminUser = await _userRepository.GetByIdAsync(requestedByUserId.Value);
                await LogActivityAsync(requestedByUserId.Value, adminUser?.FullName ?? "SuperAdmin", "SuperAdmin", "Update Company Profile", $"Updated platform company branding: {updated.CompanyName}");
            }
            catch { }
        }

        return new PlatformCompanyProfileDto
        {
            Id = updated.Id,
            CompanyName = updated.CompanyName,
            Tagline = updated.Tagline,
            LogoUrl = updated.LogoUrl,
            Address = updated.Address,
            SupportEmail = updated.SupportEmail,
            SupportPhone = updated.SupportPhone,
            WebsiteUrl = updated.WebsiteUrl,
            PrimaryColor = updated.PrimaryColor,
            UpdatedAt = updated.UpdatedAt
        };
    }

    public async Task<string> UploadCompanyLogoFileAsync(Microsoft.AspNetCore.Http.IFormFile file)
    {
        if (file == null || file.Length == 0)
            throw new ArgumentException("No file was uploaded.");

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var allowedExtensions = new[] { ".png", ".jpg", ".jpeg", ".webp", ".svg" };
        if (Array.IndexOf(allowedExtensions, ext) < 0)
        {
            ext = ".png";
        }

        var fileName = $"company-logo-{DateTime.UtcNow.Ticks}{ext}";

        var webRoot = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
        var uploadFolder = Path.Combine(webRoot, "uploads", "platform");
        Directory.CreateDirectory(uploadFolder);
        var filePath = Path.Combine(uploadFolder, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        try
        {
            var frontendUploadFolder = Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "..", "Frontend", "school-management-system", "public", "uploads", "platform"));
            Directory.CreateDirectory(frontendUploadFolder);
            var frontendFilePath = Path.Combine(frontendUploadFolder, fileName);
            using (var stream = new FileStream(frontendFilePath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }
        }
        catch { }

        var logoUrl = $"/uploads/platform/{fileName}";

        var profile = await _saRepository.GetCompanyProfileAsync();
        profile.LogoUrl = logoUrl;
        profile.UpdatedAt = DateTime.UtcNow;
        await _saRepository.UpdateCompanyProfileAsync(profile);

        return logoUrl;
    }

    // --- Public Demo Requests ---

    public async Task<DemoRequestResponseDto> SubmitDemoRequestAsync(DemoRequestCreateDto dto)
    {
        var payload = new DemoRequestResponseDto
        {
            FullName = dto.FullName.Trim(),
            SchoolName = dto.SchoolName.Trim(),
            Email = dto.Email.Trim(),
            Phone = dto.Phone.Trim(),
            UserRole = string.IsNullOrWhiteSpace(dto.UserRole) ? "School Administrator" : dto.UserRole.Trim(),
            PreferredDate = dto.PreferredDate?.Trim() ?? string.Empty,
            PreferredTimeSlot = string.IsNullOrWhiteSpace(dto.PreferredTimeSlot) ? "Morning (9 AM - 12 PM)" : dto.PreferredTimeSlot.Trim(),
            Notes = dto.Notes?.Trim() ?? string.Empty,
            Status = "Open",
            CreatedAt = DateTime.UtcNow
        };

        var notification = new SystemNotification
        {
            Title = $"Demo Request: {payload.SchoolName}",
            Message = JsonSerializer.Serialize(payload),
            Type = "DemoRequest",
            IsRead = false,
            CreatedAt = payload.CreatedAt,
            SchoolId = null
        };

        await _saRepository.AddNotificationAsync(notification);
        await _saRepository.SaveChangesAsync();

        payload.Id = notification.NotificationId;
        payload.ReferenceNo = $"DEMO-{notification.NotificationId:D4}";
        notification.Message = JsonSerializer.Serialize(payload);
        await _saRepository.SaveChangesAsync();

        try
        {
            await LogActivityAsync(
                0,
                payload.FullName,
                "PublicVisitor",
                "Book a Demo",
                $"Demo requested for {payload.SchoolName} ({payload.Email}, {payload.Phone}) - Ref {payload.ReferenceNo}");
        }
        catch { }

        if (_emailService != null)
        {
            try
            {
                var profile = await _saRepository.GetCompanyProfileAsync();
                payload.EmailSent = await _emailService.SendDemoRequestNotificationAsync(
                    payload,
                    profile?.SupportEmail,
                    profile?.CompanyName);
            }
            catch { }
        }

        return payload;
    }

    public async Task<List<DemoRequestResponseDto>> GetDemoRequestsAsync()
    {
        var notifications = await _saRepository.GetNotificationsAsync(null);
        var list = new List<DemoRequestResponseDto>();

        foreach (var n in notifications.Where(x => string.Equals(x.Type, "DemoRequest", StringComparison.OrdinalIgnoreCase)))
        {
            DemoRequestResponseDto? parsed = null;
            try
            {
                parsed = JsonSerializer.Deserialize<DemoRequestResponseDto>(n.Message);
            }
            catch { }

            if (parsed != null)
            {
                parsed.Id = n.NotificationId;
                if (string.IsNullOrWhiteSpace(parsed.ReferenceNo))
                    parsed.ReferenceNo = $"DEMO-{n.NotificationId:D4}";
                if (n.IsRead && parsed.Status == "Open")
                    parsed.Status = "Resolved";
                parsed.CreatedAt = n.CreatedAt;
                list.Add(parsed);
            }
        }

        return list;
    }

    public async Task<DemoRequestResponseDto> UpdateDemoRequestStatusAsync(int id, string status)
    {
        var notification = await _saRepository.GetNotificationByIdAsync(id);
        if (notification == null || !string.Equals(notification.Type, "DemoRequest", StringComparison.OrdinalIgnoreCase))
            throw new AppException($"Demo request with ID {id} was not found.", HttpStatusCode.NotFound);

        DemoRequestResponseDto? parsed = null;
        try
        {
            parsed = JsonSerializer.Deserialize<DemoRequestResponseDto>(notification.Message);
        }
        catch { }

        parsed ??= new DemoRequestResponseDto
        {
            Id = notification.NotificationId,
            ReferenceNo = $"DEMO-{notification.NotificationId:D4}",
            SchoolName = notification.Title.Replace("Demo Request:", "").Trim(),
            CreatedAt = notification.CreatedAt
        };

        var cleanStatus = string.IsNullOrWhiteSpace(status) ? "Resolved" : status.Trim();
        parsed.Status = cleanStatus;
        notification.Message = JsonSerializer.Serialize(parsed);
        notification.IsRead = string.Equals(cleanStatus, "Resolved", StringComparison.OrdinalIgnoreCase);

        await _saRepository.SaveChangesAsync();
        return parsed;
    }
}

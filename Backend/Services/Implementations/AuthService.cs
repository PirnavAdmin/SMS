using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Net;
using System.Security.Claims;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using Finbuckle.MultiTenant;
using SMS.Api.Data;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Dtos.Auth;
using SMS.Api.Exceptions;
using SMS.Api.Models;
using SMS.Api.Repositories.Interfaces;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Services.Implementations
{
    public class AuthService : IAuthService
    {
        private readonly IUserRepository _userRepository;
        private readonly IAdminRepository _adminRepository;
        private readonly IConfiguration _config;
        private readonly AppDbContext _dbContext;
        private readonly IMultiTenantContextAccessor<AppTenantInfo>? _tenantAccessor;
        private readonly TenantStoreDbContext? _tenantStore;

        public AuthService(
            IUserRepository userRepository,
            IAdminRepository adminRepository,
            IConfiguration config,
            AppDbContext dbContext,
            IMultiTenantContextAccessor<AppTenantInfo>? tenantAccessor = null,
            TenantStoreDbContext? tenantStore = null)
        {
            _userRepository = userRepository;
            _adminRepository = adminRepository;
            _config = config;
            _dbContext = dbContext;
            _tenantAccessor = tenantAccessor;
            _tenantStore = tenantStore;
        }

        private string? ResolveTenantSlug(string effectiveTenantId, AppTenantInfo? currentTenant)
        {
            if (currentTenant != null &&
                string.Equals(currentTenant.Id, effectiveTenantId, StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(currentTenant.Identifier))
            {
                return currentTenant.Identifier;
            }

            if (_tenantStore != null && !string.IsNullOrWhiteSpace(effectiveTenantId))
            {
                var slug = _tenantStore.AppTenants
                    .AsNoTracking()
                    .Where(t => t.Id == effectiveTenantId)
                    .Select(t => t.Identifier)
                    .FirstOrDefault();
                if (!string.IsNullOrEmpty(slug))
                    return slug;
            }

            if (string.Equals(effectiveTenantId, "tenant-default", StringComparison.OrdinalIgnoreCase))
                return "default";

            return currentTenant?.Identifier;
        }

        public async Task<AuthResponseDto> RegisterAsync(RegisterRequestDto dto)
        {
            var role = await _userRepository.GetRoleByIdAsync(dto.RoleId)
                ?? throw new AppException("Invalid Role ID specified.", HttpStatusCode.BadRequest);

            bool isAlreadyExists = await _userRepository.ExistsAsync(dto.MobileNumber, dto.Email)
                || await _adminRepository.ExistsAsync(dto.MobileNumber, dto.Email);

            if (isAlreadyExists)
                throw new AppException("User with provided Email or Mobile Number already exists.", HttpStatusCode.Conflict);

            var passwordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password);

            // Admins and SuperAdmins are stored exclusively in the admins table; all other users are stored in the users table
            if (role.RoleName.Equals("Admin", StringComparison.OrdinalIgnoreCase) ||
                role.RoleName.Equals("CompanyAdmin", StringComparison.OrdinalIgnoreCase) ||
                role.RoleName.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                role.RoleName.Equals("Super Admin", StringComparison.OrdinalIgnoreCase))
            {
                bool isSaRole = role.RoleName.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                                role.RoleName.Equals("Super Admin", StringComparison.OrdinalIgnoreCase);
                var admin = new Admin
                {
                    FullName = dto.FullName,
                    Email = dto.Email,
                    MobileNumber = dto.MobileNumber,
                    PasswordHash = passwordHash,
                    Role = isSaRole ? "SuperAdmin" : "Admin",
                    IsEmailVerified = true,
                    IsMobileVerified = true,
                    CreatedAt = DateTime.UtcNow
                };
                admin.Roles.Add(role);
                await _adminRepository.AddAsync(admin);
                await _adminRepository.SaveChangesAsync();

                var adminRoles = isSaRole
                    ? new List<string> { "SuperAdmin", "Super Admin" }
                    : new List<string> { "Admin" };
                var adminToken = GenerateJwtTokenForAdmin(admin, adminRoles);
                return new AuthResponseDto(admin.AdminId, admin.FullName, adminToken, adminRoles, admin.Email, admin.MobileNumber, admin.Avatar, string.Empty);
            }

            var user = new User
            {
                FullName = dto.FullName,
                Email = dto.Email,
                MobileNumber = dto.MobileNumber,
                PasswordHash = passwordHash,
                Role = role.RoleName,
                IsEmailVerified = true,
                IsMobileVerified = true,
                CreatedAt = DateTime.UtcNow
            };

            user.Roles.Add(role);
            await _userRepository.AddAsync(user);
            await _userRepository.SaveChangesAsync();

            var rolesList = GetUserRolesList(user);
            if (rolesList.Count == 0) rolesList = new List<string> { role.RoleName };
            var token = GenerateJwtToken(user, rolesList);

            return new AuthResponseDto(user.UserId, user.FullName, token, rolesList, user.Email, user.MobileNumber, user.Avatar, string.Empty);
        }

        public async Task<AuthResponseDto> LoginAsync(LoginRequestDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.EmailOrPhone) || string.IsNullOrWhiteSpace(dto.Password))
            {
                throw new AppException("Email/Mobile Number and Password are required.", HttpStatusCode.BadRequest);
            }

            // --- Multi-Tenant Security & Active Check ---
            var currentTenant = _tenantAccessor?.MultiTenantContext?.TenantInfo;
            if (currentTenant != null && !currentTenant.IsActive)
            {
                throw new AppException($"Client company '{currentTenant.CompanyName}' is currently deactivated. Please contact the platform Super Administrator.", HttpStatusCode.Forbidden);
            }

            var identifier = dto.EmailOrPhone.Trim();
            var lower = identifier.ToLowerInvariant();
            var digitsOnly = new string(identifier.Where(char.IsDigit).ToArray());

            bool VerifyPassword(string? hash, string plainPassword)
            {
                if (string.IsNullOrEmpty(hash) || string.IsNullOrEmpty(plainPassword)) return false;
                try
                {
                    if (hash.StartsWith("$2"))
                    {
                        return BCrypt.Net.BCrypt.Verify(plainPassword, hash);
                    }
                }
                catch { }

                return false;
            }

            var portal = (dto.Portal ?? "").Trim();

            async Task<AuthResponseDto?> TryAdminAsync()
            {
                var admin = await _adminRepository.GetByIdentifierAsync(identifier);
                if (admin != null && currentTenant != null)
                {
                    var adminTenantId = string.IsNullOrWhiteSpace(admin.TenantId) ? "tenant-default" : admin.TenantId;
                    if (!string.Equals(adminTenantId, currentTenant.Id, StringComparison.OrdinalIgnoreCase))
                    {
                        admin = null;
                    }
                }
                if (admin != null)
                {
                    bool passwordMatches = VerifyPassword(admin.PasswordHash, dto.Password);
                    if (!passwordMatches)
                    {
                        // Check if corresponding User record has valid password
                        var linkedUser = await _dbContext.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u =>
                            (u.Email != null && admin.Email != null && u.Email.ToLower() == admin.Email.ToLower()) ||
                            (u.MobileNumber != null && u.MobileNumber == admin.MobileNumber));
                        if (linkedUser != null && VerifyPassword(linkedUser.PasswordHash, dto.Password))
                        {
                            passwordMatches = true;
                            admin.PasswordHash = linkedUser.PasswordHash;
                            try { await _adminRepository.SaveChangesAsync(); } catch { }
                        }
                    }

                    if (passwordMatches)
                    {
                        // Keep linked User record in sync
                        var linkedUser = await _dbContext.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u =>
                            (u.Email != null && admin.Email != null && u.Email.ToLower() == admin.Email.ToLower()) ||
                            (u.MobileNumber != null && u.MobileNumber == admin.MobileNumber));
                        if (linkedUser != null && linkedUser.PasswordHash != admin.PasswordHash)
                        {
                            linkedUser.PasswordHash = admin.PasswordHash;
                            try { await _dbContext.SaveChangesAsync(); } catch { }
                        }

                        var rolesList = GetAdminRolesList(admin);
                        if (rolesList.Count == 0) rolesList = new List<string> { "Admin" };
                        var token = GenerateJwtTokenForAdmin(admin, rolesList);
                        return new AuthResponseDto(
                            admin.AdminId,
                            admin.FullName,
                            token,
                            rolesList,
                            admin.Email,
                            admin.MobileNumber,
                            admin.Avatar,
                            string.Empty);
                    }
                    else if (string.Equals(portal, "Admin", StringComparison.OrdinalIgnoreCase))
                    {
                        throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
                    }
                }
                return null;
            }

            async Task<AuthResponseDto?> TryStudentAsync()
            {
                var student = await _dbContext.Students
                    .AsNoTracking()
                    .Include(s => s.Branch)
                    .Include(s => s.ClassGrade)
                    .Include(s => s.ClassSection)
                    .FirstOrDefaultAsync(s => 
                        s.AdmissionNumber.ToLower() == lower ||
                        s.RollNumber.ToLower() == lower ||
                        (s.Email != null && s.Email.ToLower() == lower) ||
                        s.MobileNumber == identifier ||
                        (!string.Equals(portal, "Parent", StringComparison.OrdinalIgnoreCase) && s.FatherMobile == identifier) ||
                        (digitsOnly.Length >= 10 && (
                            (s.MobileNumber != null && s.MobileNumber.EndsWith(digitsOnly)) ||
                            (!string.Equals(portal, "Parent", StringComparison.OrdinalIgnoreCase) && s.FatherMobile != null && s.FatherMobile.EndsWith(digitsOnly))
                        ))
                    );

                if (student != null)
                {
                    var linkedUser = await _dbContext.Users
                        .Include(u => u.Roles)
                        .FirstOrDefaultAsync(u => 
                            (u.Role == "Student" || (u.Role != "Parent" && u.Role != "Admin" && u.Role != "Teacher" && u.Role != "Driver")) &&
                            ((u.Email != null && (
                                (!string.IsNullOrEmpty(student.Email) && u.Email.ToLower() == student.Email.ToLower()) ||
                                (!string.IsNullOrEmpty(student.RollNumber) && (u.Email.ToLower() == student.RollNumber.ToLower() || u.Email.ToLower().StartsWith(student.RollNumber.ToLower() + "@"))) ||
                                (!string.IsNullOrEmpty(student.AdmissionNumber) && (u.Email.ToLower() == student.AdmissionNumber.ToLower() || u.Email.ToLower().StartsWith(student.AdmissionNumber.ToLower() + "@")))
                            )) ||
                             (u.MobileNumber != null && (
                                (!string.IsNullOrEmpty(student.RollNumber) && u.MobileNumber == student.RollNumber) ||
                                (!string.IsNullOrEmpty(student.AdmissionNumber) && u.MobileNumber == student.AdmissionNumber) ||
                                (student.MobileNumber != null && u.MobileNumber == student.MobileNumber) ||
                                (student.FatherMobile != null && u.MobileNumber == student.FatherMobile) ||
                                (digitsOnly.Length >= 10 && u.MobileNumber.EndsWith(digitsOnly))
                            )) ||
                             (u.FullName != null && student.StudentName != null && u.FullName.ToLower() == student.StudentName.ToLower()))
                        );

                    bool passValid = false;
                    if (linkedUser != null && !string.IsNullOrEmpty(linkedUser.PasswordHash))
                    {
                        passValid = VerifyPassword(linkedUser.PasswordHash, dto.Password);
                    }
                    else if (linkedUser == null || string.IsNullOrEmpty(linkedUser.PasswordHash))
                    {
                        // Initial first-time student onboarding if no password hash has been established yet
                        if ((!string.IsNullOrEmpty(student.RollNumber) && string.Equals(dto.Password.Trim(), student.RollNumber.Trim(), StringComparison.OrdinalIgnoreCase)) ||
                            (!string.IsNullOrEmpty(student.AdmissionNumber) && string.Equals(dto.Password.Trim(), student.AdmissionNumber.Trim(), StringComparison.OrdinalIgnoreCase)))
                        {
                            passValid = true;
                            if (linkedUser != null)
                            {
                                linkedUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password.Trim());
                                try { await _dbContext.SaveChangesAsync(); } catch { }
                            }
                        }
                    }

                    if (passValid)
                    {
                        if (linkedUser == null)
                        {
                            var sRole = await _dbContext.Roles.FirstOrDefaultAsync(r => r.RoleName == "Student");
                            linkedUser = new User
                            {
                                FullName = student.StudentName,
                                Email = student.Email ?? $"{student.RollNumber.ToLowerInvariant()}@school.internal",
                                MobileNumber = student.MobileNumber ?? student.RollNumber,
                                PasswordHash = BCrypt.Net.BCrypt.HashPassword(student.RollNumber),
                                Role = "Student",
                                IsEmailVerified = true,
                                IsMobileVerified = true,
                                CreatedAt = DateTime.UtcNow
                            };
                            if (sRole != null) linkedUser.Roles.Add(sRole);
                            await _dbContext.Users.AddAsync(linkedUser);
                            try { await _dbContext.SaveChangesAsync(); } catch { }
                        }

                        var studentUser = new User
                        {
                            UserId = linkedUser.UserId,
                            FullName = student.StudentName,
                            Email = linkedUser.Email ?? student.Email,
                            MobileNumber = linkedUser.MobileNumber ?? student.MobileNumber ?? student.FatherMobile ?? "",
                            Role = "Student"
                        };
                        var studentRoles = new List<string> { "Student" };
                        var sToken = GenerateJwtToken(studentUser, studentRoles);

                        return new AuthResponseDto(
                            student.StudentId,
                            student.StudentName,
                            sToken,
                            studentRoles,
                            linkedUser.Email ?? student.Email,
                            linkedUser.MobileNumber ?? student.MobileNumber ?? student.FatherMobile,
                            linkedUser.Avatar,
                            student.Branch?.BranchName ?? string.Empty,
                            EmployeeId: student.RollNumber,
                            StaffId: null,
                            StudentId: student.StudentId,
                            AdmissionNo: student.AdmissionNumber,
                            RollNo: student.RollNumber,
                            ClassName: student.ClassGrade?.ClassName,
                            Section: student.ClassSection?.SectionName);
                    }
                }
                return null;
            }

            async Task<AuthResponseDto?> TryDriverAsync()
            {
                var driver = await _dbContext.TransportDrivers
                    .AsNoTracking()
                    .FirstOrDefaultAsync(d => 
                        (!string.IsNullOrEmpty(d.EmployeeId) && d.EmployeeId.ToLower() == lower) ||
                        (!string.IsNullOrEmpty(d.LicenceNumber) && d.LicenceNumber.ToLower() == lower) ||
                        (!string.IsNullOrEmpty(d.Email) && d.Email.ToLower() == lower) ||
                        d.MobileNumber == identifier ||
                        (digitsOnly.Length >= 10 && d.MobileNumber != null && d.MobileNumber.EndsWith(digitsOnly))
                    );

                if (driver != null)
                {
                    var linkedUser = await _dbContext.Users
                        .FirstOrDefaultAsync(u => 
                            (u.Email != null && driver.Email != null && u.Email.ToLower() == driver.Email.ToLower()) ||
                            (u.MobileNumber != null && driver.MobileNumber != null && (u.MobileNumber == driver.MobileNumber || (digitsOnly.Length >= 10 && u.MobileNumber.EndsWith(digitsOnly)))) ||
                            (u.Role == "Driver" && u.FullName != null && u.FullName.ToLower() == (driver.DriverName ?? "").ToLower())
                        );

                    bool passValid = linkedUser != null && !string.IsNullOrEmpty(linkedUser.PasswordHash) && VerifyPassword(linkedUser.PasswordHash, dto.Password);

                    if (passValid && linkedUser != null)
                    {
                        var driverName = !string.IsNullOrWhiteSpace(driver.DriverName) ? driver.DriverName : linkedUser.FullName;
                        if (linkedUser.FullName != driverName)
                        {
                            linkedUser.FullName = driverName;
                            try { await _dbContext.SaveChangesAsync(); } catch { }
                        }

                        var driverUser = new User
                        {
                            UserId = linkedUser.UserId,
                            FullName = driverName,
                            Email = linkedUser.Email ?? driver.Email,
                            MobileNumber = linkedUser.MobileNumber ?? driver.MobileNumber ?? "",
                            Role = "Driver"
                        };
                        var driverRoles = new List<string> { "Driver" };
                        var dToken = GenerateJwtToken(driverUser, driverRoles);

                        return new AuthResponseDto(
                            driverUser.UserId,
                            driverName,
                            dToken,
                            driverRoles,
                            linkedUser.Email ?? driver.Email,
                            linkedUser.MobileNumber ?? driver.MobileNumber,
                            linkedUser.Avatar,
                            string.Empty);
                    }
                }
                return null;
            }

            async Task<AuthResponseDto?> TryStaffAsync(string? targetRole = null)
            {
                var staffQuery = _dbContext.Staff.AsNoTracking().Where(s => 
                    (!string.IsNullOrEmpty(s.EmployeeId) && s.EmployeeId.ToLower() == lower) ||
                    (!string.IsNullOrEmpty(s.Email) && s.Email.ToLower() == lower) ||
                    s.Phone == identifier ||
                    (digitsOnly.Length >= 10 && s.Phone != null && s.Phone.EndsWith(digitsOnly))
                );

                if (!string.IsNullOrEmpty(targetRole))
                {
                    var trLower = targetRole.ToLower();
                    staffQuery = staffQuery.Where(s => 
                        (s.Designation != null && s.Designation.ToLower().Contains(trLower)) ||
                        (s.EmployeeCategory != null && s.EmployeeCategory.ToLower().Contains(trLower)) ||
                        (s.SystemRole != null && s.SystemRole.ToLower().Contains(trLower))
                    );
                }

                var staffMember = await staffQuery.FirstOrDefaultAsync();
                if (staffMember != null)
                {
                    var linkedUser = await _dbContext.Users
                        .FirstOrDefaultAsync(u => 
                            (u.Email != null && staffMember.Email != null && u.Email.ToLower() == staffMember.Email.ToLower()) ||
                            (u.MobileNumber != null && staffMember.Phone != null && (u.MobileNumber == staffMember.Phone || (digitsOnly.Length >= 10 && u.MobileNumber.EndsWith(digitsOnly)))) ||
                            (!string.IsNullOrEmpty(staffMember.EmployeeId) && (u.MobileNumber == staffMember.EmployeeId || (u.Email != null && u.Email.ToLower() == staffMember.EmployeeId.ToLower()))) ||
                            (u.FullName != null && u.FullName.ToLower() == $"{staffMember.FirstName} {staffMember.LastName}".Trim().ToLower())
                        );

                    bool passValid = false;
                    if (linkedUser != null && !string.IsNullOrEmpty(linkedUser.PasswordHash))
                    {
                        passValid = VerifyPassword(linkedUser.PasswordHash, dto.Password);
                    }
                    else if (linkedUser == null || string.IsNullOrEmpty(linkedUser.PasswordHash))
                    {
                        // Initial first-time staff onboarding if no password hash has been established yet
                        if (!string.IsNullOrEmpty(staffMember.EmployeeId) && string.Equals(dto.Password.Trim(), staffMember.EmployeeId.Trim(), StringComparison.OrdinalIgnoreCase))
                        {
                            passValid = true;
                            if (linkedUser != null)
                            {
                                linkedUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password.Trim());
                                try { await _dbContext.SaveChangesAsync(); } catch { }
                            }
                        }
                    }

                    if (passValid)
                    {
                        string staffFullName = $"{staffMember.FirstName} {staffMember.LastName}".Trim();
                        if (string.IsNullOrWhiteSpace(staffFullName) && linkedUser != null && !string.IsNullOrWhiteSpace(linkedUser.FullName)) staffFullName = linkedUser.FullName;

                        string resolvedRole = SMS.Api.Helpers.RoleHelper.NormalizeRoleName(
                            !string.IsNullOrWhiteSpace(staffMember.SystemRole) ? staffMember.SystemRole : staffMember.Designation,
                            staffMember.EmployeeCategory,
                            staffMember.Department);
                        if (resolvedRole == SMS.Api.Helpers.RoleHelper.Staff && !string.IsNullOrWhiteSpace(targetRole))
                            resolvedRole = targetRole;
                        else if (resolvedRole == SMS.Api.Helpers.RoleHelper.Staff && linkedUser != null && !string.IsNullOrEmpty(linkedUser.Role))
                            resolvedRole = linkedUser.Role;

                        if (linkedUser == null)
                        {
                            var sRole = await _dbContext.Roles.FirstOrDefaultAsync(r => r.RoleName == resolvedRole);
                            var safeEmpId = !string.IsNullOrWhiteSpace(staffMember.EmployeeId) ? staffMember.EmployeeId : $"STF{staffMember.StaffId}";
                            linkedUser = new User
                            {
                                FullName = staffFullName,
                                Email = staffMember.Email ?? $"{safeEmpId.ToLowerInvariant()}@school.internal",
                                MobileNumber = !string.IsNullOrWhiteSpace(staffMember.Phone) ? staffMember.Phone : safeEmpId,
                                PasswordHash = BCrypt.Net.BCrypt.HashPassword(safeEmpId),
                                Role = resolvedRole,
                                IsEmailVerified = true,
                                IsMobileVerified = true,
                                CreatedAt = DateTime.UtcNow
                            };
                            if (sRole != null) linkedUser.Roles.Add(sRole);
                            await _dbContext.Users.AddAsync(linkedUser);
                            try { await _dbContext.SaveChangesAsync(); } catch { }
                        }
                        else if (linkedUser.FullName != staffFullName)
                        {
                            linkedUser.FullName = staffFullName;
                            try { await _dbContext.SaveChangesAsync(); } catch { }
                        }

                        var staffUser = new User
                        {
                            UserId = linkedUser.UserId,
                            FullName = staffFullName,
                            Email = linkedUser.Email ?? staffMember.Email,
                            MobileNumber = linkedUser.MobileNumber ?? staffMember.Phone ?? "",
                            Role = resolvedRole
                        };
                        var staffRoles = new List<string> { resolvedRole };
                        var stToken = GenerateJwtToken(staffUser, staffRoles, staffMember.StaffId, staffMember.EmployeeId);

                        return new AuthResponseDto(
                            staffUser.UserId,
                            staffFullName,
                            stToken,
                            staffRoles,
                            linkedUser.Email ?? staffMember.Email,
                            linkedUser.MobileNumber ?? staffMember.Phone,
                            staffMember.ProfilePhoto ?? linkedUser.Avatar,
                            staffMember.BranchName ?? string.Empty,
                            staffMember.EmployeeId,
                            staffMember.StaffId,
                            Designation: staffMember.Designation,
                            Department: staffMember.Department,
                            EmployeeCategory: staffMember.EmployeeCategory);
                    }
                }
                return null;
            }

            async Task<AuthResponseDto?> TryWardenAsync()
            {
                var warden = await _dbContext.HostelWardens
                    .Include(w => w.Staff)
                    .FirstOrDefaultAsync(w => (w.EmailAddress != null && w.EmailAddress.ToLower() == lower)
                                           || w.MobileNumber == identifier
                                           || (digitsOnly.Length >= 10 && w.MobileNumber != null && w.MobileNumber.EndsWith(digitsOnly))
                                           || (w.Staff != null && ((w.Staff.Email != null && w.Staff.Email.ToLower() == lower) || w.Staff.Phone == identifier || (digitsOnly.Length >= 10 && w.Staff.Phone != null && w.Staff.Phone.EndsWith(digitsOnly)))));
                if (warden != null)
                {
                    var linkedUser = await _dbContext.Users
                        .FirstOrDefaultAsync(u => 
                            (u.Email != null && warden.EmailAddress != null && u.Email.ToLower() == warden.EmailAddress.ToLower()) ||
                            (u.MobileNumber != null && warden.MobileNumber != null && (u.MobileNumber == warden.MobileNumber || (digitsOnly.Length >= 10 && u.MobileNumber.EndsWith(digitsOnly)))) ||
                            (u.Role == "Hostel Warden" && u.FullName != null && u.FullName.ToLower() == (warden.WardenName ?? "").ToLower())
                        );

                    bool passValid = linkedUser != null && !string.IsNullOrEmpty(linkedUser.PasswordHash) && VerifyPassword(linkedUser.PasswordHash, dto.Password);

                    if (passValid && linkedUser != null)
                    {
                        var wardenRoles = new List<string> { "Hostel Warden" };
                        string? wardenName = !string.IsNullOrWhiteSpace(warden.WardenName) 
                            ? warden.WardenName 
                            : (warden.Staff != null ? $"{warden.Staff.FirstName} {warden.Staff.LastName}".Trim() : linkedUser.FullName);

                        var wardenToken = GenerateJwtToken(linkedUser, wardenRoles);
                        return new AuthResponseDto(
                            linkedUser.UserId,
                            wardenName,
                            wardenToken,
                            wardenRoles,
                            linkedUser.Email ?? warden.EmailAddress,
                            linkedUser.MobileNumber ?? warden.MobileNumber,
                            linkedUser.Avatar,
                            string.Empty);
                    }
                }
                return null;
            }

            async Task<AuthResponseDto?> TryParentAsync()
            {
                // 1. Authoritative lookup: Look for user in users table with role Parent
                var parentUser = await _dbContext.Users
                    .FirstOrDefaultAsync(u => (u.Role == "Parent" || u.Role == "Parent / Guardian") && (
                        (u.Email != null && u.Email.ToLower() == lower) ||
                        u.MobileNumber == identifier ||
                        (digitsOnly.Length >= 10 && u.MobileNumber != null && u.MobileNumber.EndsWith(digitsOnly))
                    ));

                if (parentUser != null)
                {
                    bool passValid = !string.IsNullOrEmpty(parentUser.PasswordHash) && VerifyPassword(parentUser.PasswordHash, dto.Password);
                    if (passValid)
                    {
                        var parentRoles = new List<string> { "Parent" };
                        var pToken = GenerateJwtToken(parentUser, parentRoles);
                        return new AuthResponseDto(
                            parentUser.UserId,
                            parentUser.FullName,
                            pToken,
                            parentRoles,
                            parentUser.Email,
                            parentUser.MobileNumber,
                            parentUser.Avatar,
                            string.Empty
                        );
                    }
                    else
                    {
                        // Account found by authoritative identifier, but password was incorrect! Fail securely immediately.
                        throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
                    }
                }

                // 2. Authoritative ParentStudentMapping lookup if parent signed in via student contact
                var mappedStudent = await _dbContext.Students
                    .AsNoTracking()
                    .Include(s => s.Branch)
                    .FirstOrDefaultAsync(s => 
                        s.FatherMobile == identifier || 
                        s.MotherMobile == identifier ||
                        (digitsOnly.Length >= 10 && (
                            (s.FatherMobile != null && s.FatherMobile.EndsWith(digitsOnly)) || 
                            (s.MotherMobile != null && s.MotherMobile.EndsWith(digitsOnly))
                        ))
                    );

                if (mappedStudent != null)
                {
                    var mapping = await _dbContext.ParentStudentMappings
                        .AsNoTracking()
                        .Include(m => m.ParentUser)
                        .FirstOrDefaultAsync(m => m.StudentId == mappedStudent.StudentId && m.ParentUser != null && (
                            m.ParentUser.MobileNumber == identifier ||
                            (m.ParentUser.Email != null && m.ParentUser.Email.ToLower() == lower) ||
                            (digitsOnly.Length >= 10 && m.ParentUser.MobileNumber != null && m.ParentUser.MobileNumber.EndsWith(digitsOnly))
                        ));

                    if (mapping?.ParentUser != null)
                    {
                        bool passValid = !string.IsNullOrEmpty(mapping.ParentUser.PasswordHash) && VerifyPassword(mapping.ParentUser.PasswordHash, dto.Password);
                        if (passValid)
                        {
                            var parentRoles = new List<string> { "Parent" };
                            var pToken = GenerateJwtToken(mapping.ParentUser, parentRoles);
                            return new AuthResponseDto(
                                mapping.ParentUser.UserId,
                                mapping.ParentUser.FullName,
                                pToken,
                                parentRoles,
                                mapping.ParentUser.Email ?? mappedStudent.Email,
                                mapping.ParentUser.MobileNumber ?? mappedStudent.FatherMobile ?? mappedStudent.MotherMobile,
                                mapping.ParentUser.Avatar,
                                mappedStudent.Branch?.BranchName ?? string.Empty
                            );
                        }
                        else
                        {
                            throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
                        }
                    }
                }

                if (string.Equals(portal, "Parent", StringComparison.OrdinalIgnoreCase))
                {
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
                }

                return null;
            }
            async Task<AuthResponseDto?> TryUserAsync(string? targetRole = null)
            {
                var userQuery = _dbContext.Users.Include(u => u.Roles).AsQueryable();
                if (!string.IsNullOrEmpty(targetRole))
                {
                    userQuery = userQuery.Where(u => u.Role == targetRole);
                }

                var user = await userQuery.FirstOrDefaultAsync(u => 
                    (u.Email != null && u.Email.ToLower() == lower) ||
                    u.MobileNumber == identifier ||
                    (digitsOnly.Length >= 10 && u.MobileNumber != null && u.MobileNumber.EndsWith(digitsOnly))
                );

                if (user == null && (string.IsNullOrEmpty(targetRole) || targetRole == "Student"))
                {
                    var matchedStudent = await _dbContext.Students.AsNoTracking()
                        .FirstOrDefaultAsync(s => s.RollNumber.ToLower() == lower || s.AdmissionNumber.ToLower() == lower);
                    if (matchedStudent != null)
                    {
                        user = await userQuery.FirstOrDefaultAsync(u =>
                            u.Role == "Student" && (
                                (u.FullName != null && matchedStudent.StudentName != null && u.FullName.ToLower() == matchedStudent.StudentName.ToLower()) ||
                                (!string.IsNullOrEmpty(matchedStudent.Email) && u.Email != null && u.Email.ToLower() == matchedStudent.Email.ToLower()) ||
                                (!string.IsNullOrEmpty(matchedStudent.MobileNumber) && u.MobileNumber == matchedStudent.MobileNumber) ||
                                (u.MobileNumber == matchedStudent.RollNumber) ||
                                (u.Email != null && (u.Email.ToLower() == matchedStudent.RollNumber.ToLower() || u.Email.ToLower().StartsWith(matchedStudent.RollNumber.ToLower() + "@")))
                            )
                        );
                    }
                }

                if (user != null)
                {
                    bool userPasswordMatches = !string.IsNullOrEmpty(user.PasswordHash) && VerifyPassword(user.PasswordHash, dto.Password);
                    if (userPasswordMatches)
                    {
                        var userRolesList = GetUserRolesList(user);
                        if (userRolesList.Count == 0)
                        {
                            userRolesList = new List<string> { !string.IsNullOrEmpty(user.Role) ? user.Role : "Student" };
                        }

                        string? fullName = user.FullName;
                        int userId = user.UserId;

                        var primaryRole = userRolesList.FirstOrDefault() ?? user.Role ?? "";
                        if (primaryRole.Equals("Student", StringComparison.OrdinalIgnoreCase))
                        {
                            var matchedStudent = await _dbContext.Students.FirstOrDefaultAsync(s => 
                                (s.Email != null && user.Email != null && s.Email.ToLower() == user.Email.ToLower()) ||
                                (!string.IsNullOrEmpty(s.RollNumber) && (user.MobileNumber == s.RollNumber || (user.Email != null && user.Email.ToLower().StartsWith(s.RollNumber.ToLower() + "@")))) ||
                                (s.MobileNumber != null && user.MobileNumber != null && (s.MobileNumber == user.MobileNumber || (digitsOnly.Length >= 10 && s.MobileNumber.EndsWith(digitsOnly)))) ||
                                (s.StudentName != null && user.FullName != null && s.StudentName.ToLower() == user.FullName.ToLower()));
                            if (matchedStudent != null)
                            {
                                fullName = matchedStudent.StudentName;
                                userId = matchedStudent.StudentId;
                            }
                        }
                        else if (primaryRole.Equals("Driver", StringComparison.OrdinalIgnoreCase))
                        {
                            var matchedDriver = await _dbContext.TransportDrivers.FirstOrDefaultAsync(d => 
                                (d.Email != null && user.Email != null && d.Email.ToLower() == user.Email.ToLower()) ||
                                (d.MobileNumber != null && user.MobileNumber != null && (d.MobileNumber == user.MobileNumber || (digitsOnly.Length >= 10 && d.MobileNumber.EndsWith(digitsOnly)))) ||
                                (d.DriverName != null && user.FullName != null && d.DriverName.ToLower() == user.FullName.ToLower()));
                            if (matchedDriver != null && !string.IsNullOrWhiteSpace(matchedDriver.DriverName))
                            {
                                fullName = matchedDriver.DriverName;
                            }
                        }
                        Staff? matchedStaff = null;
                        if (!primaryRole.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) &&
                            !primaryRole.Equals("Super Admin", StringComparison.OrdinalIgnoreCase) &&
                            !primaryRole.Equals("Admin", StringComparison.OrdinalIgnoreCase) &&
                            !primaryRole.Equals("Student", StringComparison.OrdinalIgnoreCase) &&
                            !primaryRole.Equals("Parent", StringComparison.OrdinalIgnoreCase) &&
                            !primaryRole.Equals("Driver", StringComparison.OrdinalIgnoreCase))
                        {
                            matchedStaff = await FindMatchingStaffAsync(user.Email, user.MobileNumber, user.FullName, digitsOnly);
                            if (matchedStaff != null)
                            {
                                string sName = $"{matchedStaff.FirstName} {matchedStaff.LastName}".Trim();
                                if (!string.IsNullOrWhiteSpace(sName)) fullName = sName;

                                var staffNormalizedRole = SMS.Api.Helpers.RoleHelper.NormalizeRoleName(
                                    matchedStaff.Designation,
                                    matchedStaff.EmployeeCategory,
                                    matchedStaff.Department);
                                var isNonTeachingStaff = (matchedStaff.EmployeeCategory ?? "").ToLowerInvariant().Contains("non-teach");
                                var shouldPromoteToCanteen =
                                    string.Equals(staffNormalizedRole, SMS.Api.Helpers.RoleHelper.CanteenStaff, StringComparison.OrdinalIgnoreCase) &&
                                    !string.Equals(primaryRole, SMS.Api.Helpers.RoleHelper.CanteenStaff, StringComparison.OrdinalIgnoreCase);
                                var shouldHealNonTeachingTeacher =
                                    isNonTeachingStaff &&
                                    primaryRole.Equals("Teacher", StringComparison.OrdinalIgnoreCase) &&
                                    !string.Equals(staffNormalizedRole, "Teacher", StringComparison.OrdinalIgnoreCase);
                                if (shouldPromoteToCanteen || shouldHealNonTeachingTeacher)
                                {
                                    user.Role = staffNormalizedRole;
                                    user.Roles.Clear();
                                    var targetRoleEntity = await _dbContext.Roles.FirstOrDefaultAsync(r => r.RoleName == staffNormalizedRole);
                                    if (targetRoleEntity != null) user.Roles.Add(targetRoleEntity);
                                    userRolesList = new List<string> { staffNormalizedRole };
                                    try { await _dbContext.SaveChangesAsync(); } catch { }
                                }
                                else if (string.Equals(staffNormalizedRole, SMS.Api.Helpers.RoleHelper.CanteenStaff, StringComparison.OrdinalIgnoreCase))
                                {
                                    userRolesList = new List<string> { staffNormalizedRole };
                                }
                            }
                        }

                        var userToken = GenerateJwtToken(
                            user,
                            userRolesList,
                            matchedStaff?.StaffId,
                            matchedStaff?.EmployeeId);

                        return new AuthResponseDto(
                            userId,
                            fullName,
                            userToken,
                            userRolesList,
                            user.Email,
                            user.MobileNumber,
                            matchedStaff?.ProfilePhoto ?? user.Avatar,
                            matchedStaff?.BranchName ?? string.Empty,
                            EmployeeId: matchedStaff?.EmployeeId,
                            StaffId: matchedStaff?.StaffId,
                            Designation: matchedStaff?.Designation,
                            Department: matchedStaff?.Department,
                            EmployeeCategory: matchedStaff?.EmployeeCategory);
                    }
                }
                return null;
            }

            async Task<AuthResponseDto?> TrySuperAdminAsync()
            {
                var saAdmin = await _dbContext.Admins
                    .IgnoreQueryFilters()
                    .Include(a => a.Roles)
                    .FirstOrDefaultAsync(a =>
                        (a.Email != null && a.Email.ToLower() == lower) ||
                        a.MobileNumber == identifier ||
                        (digitsOnly.Length >= 10 && a.MobileNumber != null && a.MobileNumber.EndsWith(digitsOnly))
                    );

                if (saAdmin != null)
                {
                    bool isSuperAdmin = saAdmin.Role == "SuperAdmin" || saAdmin.Role == "Super Admin" ||
                                        (saAdmin.Roles != null && saAdmin.Roles.Any(r => r.RoleName == "SuperAdmin" || r.RoleName == "Super Admin"));

                    if (isSuperAdmin && VerifyPassword(saAdmin.PasswordHash, dto.Password))
                    {
                        var saRoles = saAdmin.Roles != null ? saAdmin.Roles.Select(r => r.RoleName).ToList() : new List<string>();
                        if (!saRoles.Contains("SuperAdmin")) saRoles.Add("SuperAdmin");
                        if (!saRoles.Contains("Super Admin")) saRoles.Add("Super Admin");

                        var token = GenerateJwtTokenForAdmin(saAdmin, saRoles);
                        return new AuthResponseDto(
                            saAdmin.AdminId,
                            saAdmin.FullName,
                            token,
                            saRoles,
                            saAdmin.Email,
                            saAdmin.MobileNumber,
                            saAdmin.Avatar,
                            string.Empty
                        );
                    }
                }
                return null;
            }

            AuthResponseDto? result = null;

            if (string.Equals(portal, "SuperAdmin", StringComparison.OrdinalIgnoreCase) || string.Equals(portal, "Super Admin", StringComparison.OrdinalIgnoreCase))
            {
                result = await TrySuperAdminAsync();
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Admin", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryAdminAsync();
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Parent", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryParentAsync();
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Driver", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryDriverAsync() ?? await TryUserAsync("Driver") ?? await TryStaffAsync("Driver");
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Student", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryStudentAsync() ?? await TryUserAsync("Student");
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Teacher", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryStaffAsync("Teacher") ?? await TryUserAsync("Teacher");
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Librarian", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryStaffAsync("Librarian") ?? await TryUserAsync("Librarian");
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Accountant", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryStaffAsync("Accountant") ?? await TryUserAsync("Accountant");
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }
            else if (string.Equals(portal, "Hostel Warden", StringComparison.OrdinalIgnoreCase) || string.Equals(portal, "Warden", StringComparison.OrdinalIgnoreCase))
            {
                result = await TryWardenAsync() ?? await TryStaffAsync("Hostel Warden") ?? await TryUserAsync("Hostel Warden");
                if (result == null)
                    throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
            }

            // Fallback for generic login (when no portal was specified)
            if (result == null)
            {
                // 0. Check if user is a root Super Admin across all tenants
                result = await TrySuperAdminAsync();
            }

            if (result == null)
            {
                // 1. Direct check in Users table scoped to the active tenant
                var directUser = await _dbContext.Users
                    .Include(u => u.Roles)
                    .FirstOrDefaultAsync(u =>
                        (u.Email != null && u.Email.ToLower() == lower) ||
                        u.MobileNumber == identifier ||
                        (digitsOnly.Length >= 10 && u.MobileNumber != null && u.MobileNumber.EndsWith(digitsOnly))
                    );

                if (directUser != null && currentTenant != null)
                {
                    var userTenantId = string.IsNullOrWhiteSpace(directUser.TenantId) ? "tenant-default" : directUser.TenantId;
                    if (!string.Equals(userTenantId, currentTenant.Id, StringComparison.OrdinalIgnoreCase))
                    {
                        directUser = null;
                    }
                }

                if (directUser != null)
                {
                    bool passValid = !string.IsNullOrEmpty(directUser.PasswordHash) && VerifyPassword(directUser.PasswordHash, dto.Password);
                    if (!passValid)
                    {
                        var adminMatch = await _adminRepository.GetByIdentifierAsync(identifier);
                        if (adminMatch != null && VerifyPassword(adminMatch.PasswordHash, dto.Password))
                        {
                            passValid = true;
                            directUser.PasswordHash = adminMatch.PasswordHash;
                            try { await _dbContext.SaveChangesAsync(); } catch { }
                        }
                    }

                    if (!passValid)
                    {
                        // Direct authoritative user was found, but password was incorrect! Fail securely.
                        throw new AppException("Invalid email/mobile number or password.", HttpStatusCode.Unauthorized);
                    }

                    if (passValid)
                    {
                        var adminMatch = await _adminRepository.GetByIdentifierAsync(identifier);
                        if (adminMatch != null && adminMatch.PasswordHash != directUser.PasswordHash)
                        {
                            adminMatch.PasswordHash = directUser.PasswordHash;
                            try { await _adminRepository.SaveChangesAsync(); } catch { }
                        }
                    }

                    if (directUser.Role == "Parent" || directUser.Role == "Parent / Guardian")
                    {
                        var parentRoles = new List<string> { "Parent" };
                        var pToken = GenerateJwtToken(directUser, parentRoles);
                        return new AuthResponseDto(
                            directUser.UserId,
                            directUser.FullName,
                            pToken,
                            parentRoles,
                            directUser.Email,
                            directUser.MobileNumber,
                            directUser.Avatar,
                            string.Empty
                        );
                    }

                    if (string.Equals(directUser.Role, "Student", StringComparison.OrdinalIgnoreCase))
                    {
                        var studentRoles = new List<string> { "Student" };
                        var studentEntity = await _dbContext.Students
                            .AsNoTracking()
                            .Include(s => s.Branch)
                            .Include(s => s.ClassGrade)
                            .Include(s => s.ClassSection)
                            .FirstOrDefaultAsync(s =>
                                (!string.IsNullOrEmpty(directUser.MobileNumber) && (s.RollNumber == directUser.MobileNumber || s.AdmissionNumber == directUser.MobileNumber || s.MobileNumber == directUser.MobileNumber)) ||
                                (!string.IsNullOrEmpty(directUser.Email) && (s.Email == directUser.Email || (s.RollNumber != null && directUser.Email.ToLower().StartsWith(s.RollNumber.ToLower() + "@")) || (s.AdmissionNumber != null && directUser.Email.ToLower().StartsWith(s.AdmissionNumber.ToLower() + "@")))) ||
                                (s.StudentName != null && directUser.FullName != null && s.StudentName.ToLower() == directUser.FullName.ToLower())
                            );

                        if (studentEntity != null)
                        {
                            var sToken = GenerateJwtToken(directUser, studentRoles);
                            return new AuthResponseDto(
                                studentEntity.StudentId,
                                studentEntity.StudentName,
                                sToken,
                                studentRoles,
                                directUser.Email ?? studentEntity.Email,
                                directUser.MobileNumber ?? studentEntity.RollNumber ?? studentEntity.MobileNumber,
                                directUser.Avatar,
                                studentEntity.Branch?.BranchName ?? string.Empty,
                                EmployeeId: studentEntity.RollNumber,
                                StaffId: null,
                                StudentId: studentEntity.StudentId,
                                AdmissionNo: studentEntity.AdmissionNumber,
                                RollNo: studentEntity.RollNumber,
                                ClassName: studentEntity.ClassGrade?.ClassName,
                                Section: studentEntity.ClassSection?.SectionName
                            );
                        }

                        var admissionApp = await _dbContext.AdmissionApplications
                            .AsNoTracking()
                            .Include(a => a.AppliedClass)
                            .FirstOrDefaultAsync(a =>
                                (!string.IsNullOrEmpty(directUser.MobileNumber) && (a.RegistrationNo == directUser.MobileNumber || a.AdmissionNo == directUser.MobileNumber)) ||
                                (!string.IsNullOrEmpty(directUser.Email) && (a.ParentEmail == directUser.Email || (a.RegistrationNo != null && directUser.Email.ToLower().StartsWith(a.RegistrationNo.ToLower() + "@")))) ||
                                (directUser.FullName != null && ((a.FirstName + " " + a.LastName).Trim().ToLower() == directUser.FullName.ToLower()))
                            );

                        if (admissionApp != null)
                        {
                            var sToken = GenerateJwtToken(directUser, studentRoles);
                            return new AuthResponseDto(
                                admissionApp.Id,
                                $"{admissionApp.FirstName} {admissionApp.LastName}".Trim(),
                                sToken,
                                studentRoles,
                                directUser.Email ?? admissionApp.ParentEmail,
                                directUser.MobileNumber ?? admissionApp.RegistrationNo ?? admissionApp.FatherContact,
                                directUser.Avatar,
                                admissionApp.BranchName ?? string.Empty,
                                EmployeeId: admissionApp.RegistrationNo,
                                StaffId: null,
                                StudentId: admissionApp.Id,
                                AdmissionNo: admissionApp.AdmissionNo,
                                RollNo: admissionApp.RegistrationNo,
                                ClassName: admissionApp.AppliedClass?.ClassName,
                                Section: "A"
                            );
                        }
                    }

                    var userRolesList = GetUserRolesList(directUser);
                    if (userRolesList.Count == 0)
                    {
                        userRolesList = new List<string> { !string.IsNullOrEmpty(directUser.Role) ? directUser.Role : "Student" };
                    }

                    var directPrimaryRole = userRolesList.FirstOrDefault() ?? directUser.Role ?? "";
                    Staff? matchedDirectStaff = null;
                    string? directFullName = directUser.FullName;

                    if (!directPrimaryRole.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) &&
                        !directPrimaryRole.Equals("Super Admin", StringComparison.OrdinalIgnoreCase) &&
                        !directPrimaryRole.Equals("Admin", StringComparison.OrdinalIgnoreCase) &&
                        !directPrimaryRole.Equals("Student", StringComparison.OrdinalIgnoreCase) &&
                        !directPrimaryRole.Equals("Parent", StringComparison.OrdinalIgnoreCase) &&
                        !directPrimaryRole.Equals("Driver", StringComparison.OrdinalIgnoreCase))
                    {
                        matchedDirectStaff = await FindMatchingStaffAsync(directUser.Email, directUser.MobileNumber, directUser.FullName, digitsOnly);
                        if (matchedDirectStaff != null)
                        {
                            string sName = $"{matchedDirectStaff.FirstName} {matchedDirectStaff.LastName}".Trim();
                            if (!string.IsNullOrWhiteSpace(sName)) directFullName = sName;

                            var staffNormalizedRole = SMS.Api.Helpers.RoleHelper.NormalizeRoleName(
                                matchedDirectStaff.Designation,
                                matchedDirectStaff.EmployeeCategory,
                                matchedDirectStaff.Department);
                            var isNonTeachingStaff = (matchedDirectStaff.EmployeeCategory ?? "").ToLowerInvariant().Contains("non-teach");
                            var shouldPromoteToCanteen =
                                string.Equals(staffNormalizedRole, SMS.Api.Helpers.RoleHelper.CanteenStaff, StringComparison.OrdinalIgnoreCase) &&
                                !string.Equals(directPrimaryRole, SMS.Api.Helpers.RoleHelper.CanteenStaff, StringComparison.OrdinalIgnoreCase);
                            var shouldHealNonTeachingTeacher =
                                isNonTeachingStaff &&
                                directPrimaryRole.Equals("Teacher", StringComparison.OrdinalIgnoreCase) &&
                                !string.Equals(staffNormalizedRole, "Teacher", StringComparison.OrdinalIgnoreCase);
                            if (shouldPromoteToCanteen || shouldHealNonTeachingTeacher)
                            {
                                directUser.Role = staffNormalizedRole;
                                directUser.Roles.Clear();
                                var targetRoleEntity = await _dbContext.Roles.FirstOrDefaultAsync(r => r.RoleName == staffNormalizedRole);
                                if (targetRoleEntity != null) directUser.Roles.Add(targetRoleEntity);
                                userRolesList = new List<string> { staffNormalizedRole };
                                try { await _dbContext.SaveChangesAsync(); } catch { }
                            }
                            else if (string.Equals(staffNormalizedRole, SMS.Api.Helpers.RoleHelper.CanteenStaff, StringComparison.OrdinalIgnoreCase))
                            {
                                userRolesList = new List<string> { staffNormalizedRole };
                            }
                        }
                    }

                    var userToken = GenerateJwtToken(
                        directUser,
                        userRolesList,
                        matchedDirectStaff?.StaffId,
                        matchedDirectStaff?.EmployeeId);
                    return new AuthResponseDto(
                        directUser.UserId,
                        directFullName,
                        userToken,
                        userRolesList,
                        directUser.Email,
                        directUser.MobileNumber,
                        matchedDirectStaff?.ProfilePhoto ?? directUser.Avatar,
                        matchedDirectStaff?.BranchName ?? string.Empty,
                        EmployeeId: matchedDirectStaff?.EmployeeId,
                        StaffId: matchedDirectStaff?.StaffId,
                        Designation: matchedDirectStaff?.Designation,
                        Department: matchedDirectStaff?.Department,
                        EmployeeCategory: matchedDirectStaff?.EmployeeCategory
                    );
                }

                // 2. Direct check in Admins table
                result = await TryAdminAsync();

                // 3. Check entity-specific fallbacks (Parent mappings, Student credentials, Driver, Staff, Warden)
                if (result == null)
                {
                    result = await TryParentAsync()
                          ?? await TryStudentAsync()
                          ?? await TryDriverAsync()
                          ?? await TryStaffAsync()
                          ?? await TryWardenAsync();
                }
            }

            if (result != null)
            {
                return result;
            }

            throw new AppException(
                "Invalid email/mobile number or password.",
                HttpStatusCode.Unauthorized);
        }

        private static string GetPortalRole(string portal)
        {
            return portal.Trim().ToLowerInvariant() switch
            {
                "admin" => "Admin",
                "employee" => "Teacher",
                "teacher" => "Teacher",
                "student" => "Student",
                "parent" => "Parent",
                "warden" => "Hostel Warden",
                "hostel warden" => "Hostel Warden",
                "hostelwarden" => "Hostel Warden",

                _ => throw new AppException(
                    "Invalid login portal.",
                    HttpStatusCode.BadRequest)
            };
        }

        private async Task<Staff?> FindMatchingStaffAsync(string? email, string? mobileOrEmpId, string? fullName, string digitsOnly)
        {
            var cleanEmail = email?.Trim().ToLowerInvariant();
            var cleanMobile = mobileOrEmpId?.Trim();
            var cleanMobileLower = cleanMobile?.ToLowerInvariant();
            var cleanName = fullName?.Trim().ToLowerInvariant();

            return await _dbContext.Staff
                .AsNoTracking()
                .FirstOrDefaultAsync(s =>
                    (!string.IsNullOrEmpty(cleanEmail) && s.Email != null && s.Email.ToLower() == cleanEmail) ||
                    (!string.IsNullOrEmpty(cleanMobileLower) && s.EmployeeId != null && s.EmployeeId.ToLower() == cleanMobileLower) ||
                    (!string.IsNullOrEmpty(cleanMobile) && s.Phone != null && (s.Phone == cleanMobile || (digitsOnly.Length >= 10 && s.Phone.EndsWith(digitsOnly)))) ||
                    (!string.IsNullOrEmpty(cleanName) && ((s.FirstName ?? "") + " " + (s.LastName ?? "")).Trim().ToLower() == cleanName));
        }

        private List<string> GetUserRolesList(User user)
        {
            var rolesList = new List<string>();

            if (user.Roles != null && user.Roles.Any())
            {
                rolesList.AddRange(user.Roles.Select(r => SMS.Api.Helpers.RoleHelper.NormalizeRoleName(r.RoleName)));
            }

            if (!string.IsNullOrEmpty(user.Role))
            {
                rolesList.Add(SMS.Api.Helpers.RoleHelper.NormalizeRoleName(user.Role));
            }

            return rolesList.Distinct().ToList();
        }

        private List<string> GetAdminRolesList(Admin admin)
        {
            var rolesList = new List<string>();

            if (admin.Roles != null && admin.Roles.Any())
            {
                rolesList.AddRange(admin.Roles.Select(r => SMS.Api.Helpers.RoleHelper.NormalizeRoleName(r.RoleName)));
            }

            if (!string.IsNullOrEmpty(admin.Role))
            {
                rolesList.Add(SMS.Api.Helpers.RoleHelper.NormalizeRoleName(admin.Role));
            }

            return rolesList.Distinct().ToList();
        }

        private string GenerateJwtToken(User user, List<string> roles, int? staffId = null, string? employeeId = null)
        {
            var claims = new List<Claim>
            {
                new Claim(ClaimTypes.NameIdentifier, user.UserId.ToString()),
                new Claim(ClaimTypes.Name, user.FullName ?? string.Empty),
                new Claim(ClaimTypes.MobilePhone, user.MobileNumber ?? "")
            };

            if (!string.IsNullOrEmpty(user.Email))
                claims.Add(new Claim(ClaimTypes.Email, user.Email));

            if (user.SchoolId.HasValue)
                claims.Add(new Claim("schoolId", user.SchoolId.Value.ToString()));

            var currentTenant = _tenantAccessor?.MultiTenantContext?.TenantInfo;
            var effectiveTenantId = !string.IsNullOrWhiteSpace(user.TenantId)
                ? user.TenantId
                : (currentTenant?.Id ?? "tenant-default");
            if (!string.IsNullOrEmpty(effectiveTenantId))
            {
                claims.Add(new Claim("TenantId", effectiveTenantId));
                claims.Add(new Claim("tenant", effectiveTenantId));
            }
            claims.Add(new Claim("account_source", "User"));
            var principalId = ResolveOrCreatePrincipalIdSync(effectiveTenantId, "User", user.UserId, user.FullName, user.Role);
            if (!string.IsNullOrEmpty(principalId))
            {
                claims.Add(new Claim("principal_id", principalId));
            }
            var tenantSlug = ResolveTenantSlug(effectiveTenantId, currentTenant);
            if (!string.IsNullOrEmpty(tenantSlug))
            {
                claims.Add(new Claim("tenant_slug", tenantSlug));
            }

            if (staffId.HasValue && staffId.Value > 0)
            {
                claims.Add(new Claim("StaffId", staffId.Value.ToString()));
                claims.Add(new Claim("staff_id", staffId.Value.ToString()));
            }

            if (!string.IsNullOrEmpty(employeeId))
            {
                claims.Add(new Claim("EmployeeId", employeeId));
            }

            foreach (var role in roles)
            {
                claims.Add(new Claim(ClaimTypes.Role, role));
                if (role.Equals("Super Admin", StringComparison.OrdinalIgnoreCase))
                    claims.Add(new Claim(ClaimTypes.Role, "SuperAdmin"));
                else if (role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase))
                    claims.Add(new Claim(ClaimTypes.Role, "Super Admin"));
            }

            var keyStr = _config["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key is missing in configuration.");
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(keyStr));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: _config["Jwt:Issuer"] ?? "SMS_NEW_API",
                audience: _config["Jwt:Audience"] ?? "SMS_NEW_Client",
                claims: claims,
                expires: DateTime.UtcNow.AddHours(8),
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        private string GenerateJwtTokenForAdmin(Admin admin, List<string> roles)
        {
            var claims = new List<Claim>
            {
                new Claim(ClaimTypes.NameIdentifier, admin.AdminId.ToString()),
                new Claim(ClaimTypes.Name, admin.FullName ?? string.Empty),
                new Claim(ClaimTypes.MobilePhone, admin.MobileNumber ?? string.Empty)
            };

            if (!string.IsNullOrEmpty(admin.Email))
                claims.Add(new Claim(ClaimTypes.Email, admin.Email));

            if (admin.SchoolId.HasValue)
                claims.Add(new Claim("schoolId", admin.SchoolId.Value.ToString()));

            var currentTenant = _tenantAccessor?.MultiTenantContext?.TenantInfo;
            var effectiveTenantId = !string.IsNullOrWhiteSpace(admin.TenantId)
                ? admin.TenantId
                : (currentTenant?.Id ?? "tenant-default");
            if (!string.IsNullOrEmpty(effectiveTenantId))
            {
                claims.Add(new Claim("TenantId", effectiveTenantId));
                claims.Add(new Claim("tenant", effectiveTenantId));
            }
            claims.Add(new Claim("account_source", "Admin"));
            var principalId = ResolveOrCreatePrincipalIdSync(effectiveTenantId, "Admin", admin.AdminId, admin.FullName, admin.Role);
            if (!string.IsNullOrEmpty(principalId))
            {
                claims.Add(new Claim("principal_id", principalId));
            }
            var adminTenantSlug = ResolveTenantSlug(effectiveTenantId, currentTenant);
            if (!string.IsNullOrEmpty(adminTenantSlug))
            {
                claims.Add(new Claim("tenant_slug", adminTenantSlug));
            }

            foreach (var role in roles)
            {
                claims.Add(new Claim(ClaimTypes.Role, role));
                if (role.Equals("Super Admin", StringComparison.OrdinalIgnoreCase))
                    claims.Add(new Claim(ClaimTypes.Role, "SuperAdmin"));
                else if (role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase))
                    claims.Add(new Claim(ClaimTypes.Role, "Super Admin"));
            }

            var keyStr = _config["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key is missing in configuration.");
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(keyStr));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: _config["Jwt:Issuer"] ?? "SMS_NEW_API",
                audience: _config["Jwt:Audience"] ?? "SMS_NEW_Client",
                claims: claims,
                expires: DateTime.UtcNow.AddHours(8),
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        private string? ResolveOrCreatePrincipalIdSync(string tenantId, string accountSource, int sourceAccountId, string? displayName, string? userType)
        {
            try
            {
                var existing = _dbContext.RbacPrincipalAccounts
                    .IgnoreQueryFilters()
                    .Where(a => a.TenantId == tenantId && a.AccountSource == accountSource && a.SourceAccountId == sourceAccountId)
                    .Select(a => a.PrincipalId)
                    .FirstOrDefault();

                if (!string.IsNullOrEmpty(existing))
                {
                    EnsureAdminPrincipalBaselineSync(tenantId, existing, accountSource, userType);
                    return existing;
                }

                var principalId = Guid.NewGuid().ToString("D");
                _dbContext.RbacPrincipals.Add(new SMS.Api.Models.Rbac.RbacPrincipal
                {
                    PrincipalId = principalId,
                    TenantId = tenantId,
                    DisplayName = string.IsNullOrWhiteSpace(displayName) ? $"{accountSource} #{sourceAccountId}" : displayName.Trim(),
                    PrimaryUserType = string.IsNullOrWhiteSpace(userType) ? "Staff" : userType.Trim(),
                    PermissionVersion = 1,
                    RowVersion = 1,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                _dbContext.RbacPrincipalAccounts.Add(new SMS.Api.Models.Rbac.RbacPrincipalAccount
                {
                    TenantId = tenantId,
                    PrincipalId = principalId,
                    AccountSource = accountSource,
                    SourceAccountId = sourceAccountId,
                    IsPrimaryLogin = true,
                    VerificationStatus = "Verified",
                    VerifiedAt = DateTime.UtcNow,
                    CreatedAt = DateTime.UtcNow
                });
                _dbContext.SaveChanges();
                EnsureAdminPrincipalBaselineSync(tenantId, principalId, accountSource, userType);
                return principalId;
            }
            catch
            {
                return null;
            }
        }

        private void EnsureAdminPrincipalBaselineSync(string tenantId, string principalId, string accountSource, string? userType)
        {
            if (!string.Equals(accountSource, "Admin", StringComparison.OrdinalIgnoreCase)) return;
            if (string.Equals(userType, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(userType, "Super Admin", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            try
            {
                bool hasAnyRole = _dbContext.RbacUserRoles
                    .IgnoreQueryFilters()
                    .Any(ur => ur.TenantId == tenantId && ur.PrincipalId == principalId && ur.IsActive);
                bool hasAnyOverride = _dbContext.RbacUserPermissionOverrides
                    .IgnoreQueryFilters()
                    .Any(o => o.TenantId == tenantId && o.PrincipalId == principalId && o.IsActive);

                if (hasAnyRole || hasAnyOverride) return;

                var instAdminRole = _dbContext.RbacRoles
                    .IgnoreQueryFilters()
                    .FirstOrDefault(r => r.TenantId == tenantId && r.RoleCode == "institution_admin" && r.IsActive && !r.IsDeleted);

                if (instAdminRole == null)
                {
                    new SMS.Api.Services.Rbac.RbacCatalogSyncService()
                        .SyncCatalogAndSeedTemplatesAsync(_dbContext, tenantId)
                        .GetAwaiter()
                        .GetResult();
                    instAdminRole = _dbContext.RbacRoles
                        .IgnoreQueryFilters()
                        .FirstOrDefault(r => r.TenantId == tenantId && r.RoleCode == "institution_admin" && r.IsActive && !r.IsDeleted);
                }

                if (instAdminRole != null)
                {
                    _dbContext.RbacUserRoles.Add(new SMS.Api.Models.Rbac.RbacUserRole
                    {
                        TenantId = tenantId,
                        PrincipalId = principalId,
                        RoleId = instAdminRole.RoleId,
                        IsActive = true,
                        AssignedAt = DateTime.UtcNow
                    });
                }

                foreach (var scopeType in new[] { "AllBranches", "AllClasses", "AllSubjects" })
                {
                    bool scopeExists = _dbContext.RbacUserDataScopes
                        .IgnoreQueryFilters()
                        .Any(s => s.TenantId == tenantId && s.PrincipalId == principalId && s.ScopeType == scopeType && s.IsActive);
                    if (!scopeExists)
                    {
                        _dbContext.RbacUserDataScopes.Add(new SMS.Api.Models.Rbac.RbacUserDataScope
                        {
                            TenantId = tenantId,
                            PrincipalId = principalId,
                            ScopeType = scopeType,
                            ScopeEffect = "Allow",
                            IsActive = true,
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                }

                _dbContext.SaveChanges();
            }
            catch { }
        }

        public async Task<bool> ChangePasswordAsync(ChangePasswordRequestDto dto, string? userEmailFromToken = null, string? userIdFromToken = null, string? userNameFromToken = null, string? userRoleFromToken = null)
        {
            if (dto == null)
                throw new AppException("Invalid request payload.", HttpStatusCode.BadRequest);

            if (string.IsNullOrWhiteSpace(dto.OldPassword))
                throw new AppException("Current password is required.", HttpStatusCode.BadRequest);

            if (string.IsNullOrWhiteSpace(dto.NewPassword))
                throw new AppException("New password is required.", HttpStatusCode.BadRequest);

            if (dto.NewPassword.Length < 6)
                throw new AppException("New password must be at least 6 characters long.", HttpStatusCode.BadRequest);

            if (dto.NewPassword != dto.ConfirmPassword)
                throw new AppException("New password and confirmation password do not match.", HttpStatusCode.BadRequest);

            if (dto.NewPassword == dto.OldPassword)
                throw new AppException("New password cannot be the same as the old password.", HttpStatusCode.BadRequest);

            bool VerifyPass(string? hash, string plainPassword)
            {
                if (string.IsNullOrEmpty(hash) || string.IsNullOrEmpty(plainPassword)) return false;
                try
                {
                    if (hash.StartsWith("$2"))
                    {
                        return BCrypt.Net.BCrypt.Verify(plainPassword, hash);
                    }
                }
                catch { }

                return false;
            }

            User? user = null;
            Admin? admin = null;

            // 1. Authoritative lookup by validated JWT ID claim (Universal for ALL user roles)
            if (int.TryParse(userIdFromToken, out int parsedId) && parsedId > 0)
            {
                user = await _dbContext.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.UserId == parsedId);
                if (user == null)
                {
                    admin = await _dbContext.Admins.IgnoreQueryFilters().FirstOrDefaultAsync(a => a.AdminId == parsedId);
                }
            }

            // 2. Fallback to validated token email claim if ID was missing or not found
            if (user == null && admin == null && !string.IsNullOrWhiteSpace(userEmailFromToken))
            {
                var lowerEmail = userEmailFromToken.Trim().ToLowerInvariant();
                user = await _dbContext.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == lowerEmail);
                if (user == null)
                {
                    admin = await _dbContext.Admins.IgnoreQueryFilters().FirstOrDefaultAsync(a => a.Email != null && a.Email.ToLower() == lowerEmail);
                }
            }

            // Cross-synchronize: if user exists and has a corresponding record in Admins with the same email, link both
            if (user != null && admin == null && !string.IsNullOrWhiteSpace(user.Email))
            {
                var lowerEmail = user.Email.Trim().ToLowerInvariant();
                admin = await _dbContext.Admins.IgnoreQueryFilters().FirstOrDefaultAsync(a => a.Email != null && a.Email.ToLower() == lowerEmail);
            }
            else if (admin != null && user == null && !string.IsNullOrWhiteSpace(admin.Email))
            {
                var lowerEmail = admin.Email.Trim().ToLowerInvariant();
                user = await _dbContext.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == lowerEmail);
            }

            if (user == null && admin == null)
            {
                throw new AppException("User account not found. Please log in again.", HttpStatusCode.NotFound);
            }

            // Verify current password against matched account (Universal for ALL user roles)
            bool oldPasswordValid = false;
            if (user != null && !string.IsNullOrEmpty(user.PasswordHash) && VerifyPass(user.PasswordHash, dto.OldPassword))
            {
                oldPasswordValid = true;
            }
            if (!oldPasswordValid && admin != null && !string.IsNullOrEmpty(admin.PasswordHash) && VerifyPass(admin.PasswordHash, dto.OldPassword))
            {
                oldPasswordValid = true;
            }

            if (!oldPasswordValid)
            {
                throw new AppException("Incorrect current password. Please try again.", HttpStatusCode.BadRequest);
            }

            // Hash new password exactly once
            var newPasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.NewPassword);

            // Update user record if found
            if (user != null)
            {
                user.PasswordHash = newPasswordHash;
                _dbContext.Entry(user).Property(u => u.PasswordHash).IsModified = true;
            }

            // Update admin record if found
            if (admin != null)
            {
                admin.PasswordHash = newPasswordHash;
                _dbContext.Entry(admin).Property(a => a.PasswordHash).IsModified = true;
            }

            await _dbContext.SaveChangesAsync();

            return true;
        }
    }
}

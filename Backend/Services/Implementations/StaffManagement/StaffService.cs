namespace SMS.Api.Services.Implementations.StaffManagement;

using SMS.Api.Services.Interfaces.StaffManagement;
using SMS.Api.Repositories.Interfaces;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Exceptions;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

using SMS.Api.Services.Interfaces;

public class StaffService : IStaffService
{
    private readonly ISchoolRepository _schoolRepository;
    private readonly AppDbContext _context;
    private readonly IEmailNotificationService _emailNotificationService;
    private readonly SMS.Api.Services.Interfaces.Settings.ISettingsService _settingsService;

    public StaffService(
        ISchoolRepository schoolRepository,
        AppDbContext context,
        IEmailNotificationService emailNotificationService,
        SMS.Api.Services.Interfaces.Settings.ISettingsService settingsService)
    {
        _schoolRepository = schoolRepository;
        _context = context;
        _emailNotificationService = emailNotificationService;
        _settingsService = settingsService;
    }

    public async Task<string> GetNextEmployeeIdAsync(string? category = null)
    {
        bool isTeaching = string.IsNullOrWhiteSpace(category) || 
                          category.Equals("Teaching Staff", StringComparison.OrdinalIgnoreCase) || 
                          category.Equals("Teacher", StringComparison.OrdinalIgnoreCase);

        string? candidate = null;
        try
        {
            var genResult = await _settingsService.GenerateNextIdAsync(isTeaching ? "teaching" : "non-teaching");
            if (genResult != null && !string.IsNullOrWhiteSpace(genResult.NextId))
            {
                candidate = genResult.NextId;
            }
        }
        catch { }

        List<string> existingIds;
        try
        {
            existingIds = await _schoolRepository.GetAllEmployeeIdsAsync();
        }
        catch
        {
            existingIds = await _context.Staff
                .Where(s => s.EmployeeId != null)
                .Select(s => s.EmployeeId!)
                .ToListAsync();
        }

        var existingSet = new HashSet<string>(existingIds, StringComparer.OrdinalIgnoreCase);

        if (!string.IsNullOrWhiteSpace(candidate) && !existingSet.Contains(candidate))
        {
            return candidate;
        }

        try
        {
            var config = await _settingsService.GetIdSequenceSettingsAsync();
            string prefix = isTeaching ? config.TeachingIdPrefix : config.NonTeachingIdPrefix;
            int startNo = isTeaching ? config.TeachingIdStartNo : config.NonTeachingIdStartNo;
            int padding = isTeaching ? config.TeachingIdPadding : config.NonTeachingIdPadding;
            bool includeYear = isTeaching ? config.TeachingIdIncludeYear : config.NonTeachingIdIncludeYear;
            string separator = isTeaching ? config.TeachingIdSeparator : config.NonTeachingIdSeparator;
            string position = isTeaching ? config.TeachingIdPosition : config.NonTeachingIdPosition;

            if (string.IsNullOrWhiteSpace(prefix)) prefix = isTeaching ? "TCH" : "NTS";
            if (startNo <= 0) startNo = 1;

            int maxNumber = 0;
            foreach (var id in existingIds)
            {
                if (string.IsNullOrWhiteSpace(id)) continue;
                var matches = System.Text.RegularExpressions.Regex.Matches(id, @"\d+");
                foreach (System.Text.RegularExpressions.Match m in matches)
                {
                    if (int.TryParse(m.Value, out int val))
                    {
                        if (matches.Count > 1 && val >= 2020 && val <= 2035) continue;
                        if (val > maxNumber) maxNumber = val;
                    }
                }
            }

            int nextNumber = Math.Max(startNo, maxNumber + 1);
            string genId = FormatStaffId(prefix, nextNumber, padding, includeYear, separator, position);
            while (existingSet.Contains(genId))
            {
                nextNumber++;
                genId = FormatStaffId(prefix, nextNumber, padding, includeYear, separator, position);
            }
            return genId;
        }
        catch
        {
            int maxNumber = 0;
            string prefix = isTeaching ? "TCH" : "NTS";

            foreach (var id in existingIds)
            {
                if (string.IsNullOrWhiteSpace(id)) continue;
                var match = System.Text.RegularExpressions.Regex.Match(id, @"\d+$");
                if (match.Success && int.TryParse(match.Value, out int num))
                {
                    if (num > maxNumber) maxNumber = num;
                }
            }

            int nextNumber = maxNumber + 1;
            string finalId = $"{prefix}-{DateTime.UtcNow.Year}-{nextNumber:D4}";
            while (existingSet.Contains(finalId))
            {
                nextNumber++;
                finalId = $"{prefix}-{DateTime.UtcNow.Year}-{nextNumber:D4}";
            }
            return finalId;
        }
    }

    private static string FormatStaffId(string prefix, int sequenceNumber, int padding, bool includeYear, string separator, string position)
    {
        var cleanPrefix = (prefix ?? string.Empty).Trim().ToUpperInvariant();
        var sep = separator ?? "-";
        var yearStr = includeYear ? DateTime.UtcNow.Year.ToString() : string.Empty;
        var paddedSeq = sequenceNumber.ToString().PadLeft(padding > 0 ? padding : 4, '0');

        var parts = new List<string>();
        var pos = (position ?? "start").ToLowerInvariant();

        if (pos == "middle")
        {
            if (!string.IsNullOrEmpty(yearStr)) parts.Add(yearStr);
            if (!string.IsNullOrEmpty(cleanPrefix)) parts.Add(cleanPrefix);
            parts.Add(paddedSeq);
        }
        else if (pos == "end")
        {
            if (!string.IsNullOrEmpty(yearStr)) parts.Add(yearStr);
            parts.Add(paddedSeq);
            if (!string.IsNullOrEmpty(cleanPrefix)) parts.Add(cleanPrefix);
        }
        else
        {
            if (!string.IsNullOrEmpty(cleanPrefix)) parts.Add(cleanPrefix);
            if (!string.IsNullOrEmpty(yearStr)) parts.Add(yearStr);
            parts.Add(paddedSeq);
        }

        return string.Join(sep, parts.Where(p => !string.IsNullOrEmpty(p)));
    }

    public async Task<List<StaffResponseDto>> GetAllStaffAsync(string? search, string? department, string? branch = null)
    {
        var list = await _schoolRepository.GetAllStaffAsync(search, department, branch);

        // Self-heal any legacy duplicate Employee IDs in database
        var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        bool anyHealed = false;
        foreach (var staffMember in list.OrderBy(s => s.StaffId))
        {
            if (!string.IsNullOrWhiteSpace(staffMember.EmployeeId))
            {
                if (seenIds.Contains(staffMember.EmployeeId))
                {
                    var newEmpId = await GetNextEmployeeIdAsync(staffMember.EmployeeCategory);
                    staffMember.EmployeeId = newEmpId;
                    _context.Entry(staffMember).Property(x => x.EmployeeId).IsModified = true;
                    anyHealed = true;
                }
                seenIds.Add(staffMember.EmployeeId);
            }
        }

        if (anyHealed)
        {
            try { await _context.SaveChangesAsync(); } catch { }
        }

        return list.Select(s => MapToStaffResponseDto(s)).ToList();
    }

    public async Task<StaffResponseDto> GetStaffByIdAsync(int id)
    {
        var staff = await _schoolRepository.GetStaffByIdAsync(id)
            ?? throw new NotFoundException($"Staff member with ID '{id}' not found.");
        return MapToStaffResponseDto(staff);
    }

    public async Task<List<StaffDropdownDto>> GetTeachersForDropdownAsync(string? search)
    {
        var list = await _schoolRepository.GetTeachersForDropdownAsync(search);
        return list.Select(t => new StaffDropdownDto
        {
            StaffId = t.StaffId,
            EmployeeId = t.EmployeeId ?? "",
            FullName = $"{t.FirstName} {t.LastName}".Trim(),
            Designation = t.Designation ?? "",
            Department = t.Department ?? ""
        }).ToList();
    }

    public async Task<List<TeacherDto>> GetAllTeachersAsync(string? search, string? subject)
    {
        var list = await _schoolRepository.GetAllTeachersAsync(search, subject);
        return list.Select(s => MapToTeacherDto(s)).ToList();
    }

    public async Task<TeacherDto?> GetTeacherByIdAsync(int id)
    {
        var staff = await _schoolRepository.GetStaffByIdAsync(id);
        if (staff != null) return MapToTeacherDto(staff);
        return null;
    }

    private static TeacherDto MapToTeacherDto(Staff s)
    {
        string subjectName = !string.IsNullOrWhiteSpace(s.PrimarySubject) ? s.PrimarySubject : (!string.IsNullOrWhiteSpace(s.Department) ? s.Department : "General");
        string subjectCode = ExtractSubjectCode(subjectName, s.Specialization);
        // BUG-016 FIX: use the dedicated IsClassTeacherEligible flag, not a Designation string guess
        bool isClassTeacher = s.IsClassTeacherEligible == true;

        return new TeacherDto
        {
            Id = s.StaffId,
            EmployeeId = s.EmployeeId ?? "",
            FirstName = s.FirstName ?? "",
            LastName = s.LastName ?? "",
            Subject = subjectName,
            SubjectCode = subjectCode,
            Phone = s.Phone ?? "",
            Email = s.Email ?? "",
            Designation = s.Designation ?? "Teacher",
            Department = s.Department ?? "",
            Qualification = s.Qualification ?? "",
            IsClassTeacher = isClassTeacher,
            IsActive = s.IsActive ?? true
        };
    }

    private static string ExtractSubjectCode(string subject, string? specialization)
    {
        // BUG-015 FIX: derive a reasonable code from the actual subject name rather than
        // only handling a hard-coded list that gives every non-listed subject "SUB-100".
        var subLower = subject.ToLower();
        if (subLower.Contains("math")) return "MAT-101";
        if (subLower.Contains("physic")) return "PHY-102";
        if (subLower.Contains("english")) return "ENG-103";
        if (subLower.Contains("chem")) return "CHE-104";
        if (subLower.Contains("computer") || subLower.Contains(" cs")) return "CS-105";
        if (subLower.Contains("physical ed") || subLower.Contains("sports") || subLower == "pe") return "PE-106";
        if (subLower.Contains("bio")) return "BIO-107";
        if (subLower.Contains("history")) return "HIS-108";
        if (subLower.Contains("geograph")) return "GEO-109";
        if (subLower.Contains("econom")) return "ECO-110";
        if (subLower.Contains("hindi")) return "HIN-111";
        if (subLower.Contains("social")) return "SST-112";

        // Generic fallback: first 3 uppercase letters of subject name + sequential code
        var prefix = new string(subject.Where(char.IsLetter).Take(3).ToArray()).ToUpper();
        return string.IsNullOrEmpty(prefix) ? "GEN-100" : $"{prefix}-100";
    }

    public async Task<StaffResponseDto> CreateStaffAsync(StaffCreateDto dto)
    {
        bool isTeaching = string.IsNullOrWhiteSpace(dto.EmployeeCategory) || 
                          dto.EmployeeCategory.Equals("Teaching Staff", StringComparison.OrdinalIgnoreCase) || 
                          dto.EmployeeCategory.Equals("Teacher", StringComparison.OrdinalIgnoreCase);

        string effectiveCategory = isTeaching ? "Teaching Staff" : "Non-Teaching Staff";

        var empId = !string.IsNullOrWhiteSpace(dto.EmployeeId) 
            ? dto.EmployeeId.Trim() 
            : await GetNextEmployeeIdAsync(effectiveCategory);

        var isDuplicateEmpId = await _context.Staff
            .AnyAsync(s => s.EmployeeId != null && s.EmployeeId.ToLower() == empId.ToLower());
        if (isDuplicateEmpId)
        {
            empId = await GetNextEmployeeIdAsync(effectiveCategory);
        }

        var staff = new Staff
        {
            EmployeeId = empId,
            EmployeeCategory = effectiveCategory,
            FirstName = dto.FirstName,
            MiddleName = dto.MiddleName,
            LastName = dto.LastName,
            Email = string.IsNullOrWhiteSpace(dto.Email) ? null : dto.Email,
            Phone = dto.Phone,
            AlternateMobile = dto.AlternateMobile,
            Gender = dto.Gender,
            ResidentialAddress = dto.ResidentialAddress,
            BloodGroup = dto.BloodGroup,
            AadhaarNumber = dto.AadhaarNumber,
            PanNumber = dto.PanNumber,
            PresentAddress = dto.PresentAddress,
            PermanentAddress = dto.PermanentAddress,
            City = dto.City,
            State = dto.State,
            PinCode = dto.PinCode,
            Designation = dto.Designation,
            Department = dto.Department,
            SystemRole = dto.SystemRole,
            Qualification = dto.Qualification,
            EmploymentType = dto.EmploymentType,
            ReportingManager = dto.ReportingManager,
            AcademicYear = dto.AcademicYear,
            IsClassTeacherEligible = dto.IsClassTeacherEligible,
            PrimarySubject = dto.PrimarySubject,
            Specialization = dto.Specialization,
            MonthlySalary = dto.MonthlySalary,
            SalaryStructureId = dto.SalaryStructureId,
            SalaryStructureName = dto.SalaryStructureName,
            AccountHolderName = dto.AccountHolderName,
            AccountNumber = dto.AccountNumber,
            BankName = dto.BankName,
            BranchName = dto.BranchName,
            IfscCode = dto.IfscCode,
            UpiId = dto.UpiId,
            IsActive = dto.IsActive ?? true
        };

        SalaryStructure? assignedStructure = null;
        if (dto.SalaryStructureId.HasValue && dto.SalaryStructureId.Value > 0)
        {
            assignedStructure = await _context.SalaryStructures
                .Include(s => s.Items)
                .FirstOrDefaultAsync(s => s.StructureId == dto.SalaryStructureId.Value);

            if (assignedStructure != null)
            {
                staff.SalaryStructureId = assignedStructure.StructureId;
                staff.SalaryStructureName = assignedStructure.StructureName;
                staff.SalaryStructureEffectiveDate = DateTime.UtcNow.Date;

                decimal structureDeductions = 0;
                foreach (var item in assignedStructure.Items)
                {
                    if (item.ComponentType.Equals("Deduction", StringComparison.OrdinalIgnoreCase))
                        structureDeductions += item.Amount;
                }

                staff.GrossSalary = assignedStructure.MonthlyGrossSalary;
                staff.MonthlySalary = assignedStructure.MonthlyGrossSalary;
                staff.NetSalary = Math.Max(0, assignedStructure.MonthlyGrossSalary - structureDeductions);
            }
        }

        // Initialize leave balances dynamically from configured leave types in database
        try
        {
            var leaveConfigs = await _context.LeaveTypeConfigs.AsNoTracking().ToListAsync();
            var cl = leaveConfigs.FirstOrDefault(l => (l.Code != null && l.Code.ToUpper().Contains("CL")) || (l.Name != null && l.Name.ToUpper().Contains("CASUAL")));
            var sl = leaveConfigs.FirstOrDefault(l => (l.Code != null && l.Code.ToUpper().Contains("SL")) || (l.Name != null && l.Name.ToUpper().Contains("SICK")));
            var el = leaveConfigs.FirstOrDefault(l => (l.Code != null && (l.Code.ToUpper().Contains("PL") || l.Code.ToUpper().Contains("EL"))) || (l.Name != null && (l.Name.ToUpper().Contains("EARNED") || l.Name.ToUpper().Contains("PAID"))));
            staff.CasualLeaveBalance = cl?.AnnualAllowance ?? 0;
            staff.SickLeaveBalance = sl?.AnnualAllowance ?? 0;
            staff.EarnedLeaveBalance = el?.AnnualAllowance ?? 0;
        }
        catch
        {
            // Fallback to 0 if table not yet initialized
            staff.CasualLeaveBalance = 0;
            staff.SickLeaveBalance = 0;
            staff.EarnedLeaveBalance = 0;
        }

        if (DateTime.TryParse(dto.DateOfBirth, out var parsedDob)) staff.DateOfBirth = parsedDob;
        if (DateTime.TryParse(dto.JoiningDate, out var parsedJoining)) staff.JoiningDate = parsedJoining;

        if (dto.Qualifications != null)
        {
            foreach (var q in dto.Qualifications)
            {
                staff.Qualifications.Add(new StaffQualification
                {
                    QualificationDegree = q.QualificationDegree,
                    SpecializationSubject = q.SpecializationSubject,
                    InstitutionCollege = q.InstitutionCollege,
                    BoardUniversity = q.BoardUniversity,
                    PassingYear = q.PassingYear,
                    PercentageCgpa = q.PercentageCgpa
                });
            }
        }

        if (dto.ExperienceRecords != null)
        {
            foreach (var e in dto.ExperienceRecords)
            {
                DateTime? fromDate = DateTime.TryParse(e.FromDate, out var fd) ? fd : null;
                DateTime? toDate = DateTime.TryParse(e.ToDate, out var td) ? td : null;
                staff.ExperienceRecords.Add(new StaffExperience
                {
                    PreviousOrganization = e.PreviousOrganization,
                    DesignationHeld = e.DesignationHeld,
                    FromDate = fromDate,
                    ToDate = toDate,
                    TotalExperience = e.TotalExperience,
                    ReasonForLeaving = e.ReasonForLeaving
                });
            }
        }

        if (dto.Documents != null)
        {
            foreach (var d in dto.Documents)
            {
                var docType = !string.IsNullOrWhiteSpace(d.DocumentType) 
                    ? d.DocumentType 
                    : (!string.IsNullOrWhiteSpace(d.DocumentTitle) ? d.DocumentTitle : "Document");

                staff.Documents.Add(new StaffDocument
                {
                    DocumentType = docType,
                    FileUrl = d.FileUrl,
                    IsRequired = d.IsRequired,
                    Status = string.IsNullOrWhiteSpace(d.Status) ? "Attached" : d.Status,
                    UploadedAt = DateTime.TryParse(d.UploadedAt, out var ua) ? ua : DateTime.UtcNow
                });
            }
        }

        await _schoolRepository.AddStaffAsync(staff);
        await _schoolRepository.SaveChangesAsync();

        if (assignedStructure != null)
        {
            var assignment = new EmployeeSalaryAssignment
            {
                StaffId = staff.StaffId,
                StructureId = assignedStructure.StructureId,
                Status = "Active",
                EffectiveDate = DateTime.UtcNow.Date,
                AssignedDate = DateTime.UtcNow.Date,
                SalaryOverride = false,
                UpdatedAt = DateTime.UtcNow
            };
            await _context.EmployeeSalaryAssignments.AddAsync(assignment);
            assignedStructure.AssignedEmployeesCount++;
            await _context.SaveChangesAsync();
        }

        await SyncTeacherAssignmentsAsync(staff.StaffId, dto.AssignedClasses, dto.AssignedSubjects);

        // Sync staff into users table for authentication (credentials: id = id and password = id)
        try
        {
            var userRole = SMS.Api.Helpers.RoleHelper.NormalizeRoleName(staff.Designation, staff.EmployeeCategory, staff.Department);
            var fullName = $"{staff.FirstName} {staff.LastName}".Trim();
            var mobileNo = !string.IsNullOrWhiteSpace(staff.Phone) ? staff.Phone.Trim() : (!string.IsNullOrWhiteSpace(staff.AlternateMobile) ? staff.AlternateMobile.Trim() : staff.EmployeeId);

            var existingUser = await _context.Users.FirstOrDefaultAsync(u => 
                (!string.IsNullOrWhiteSpace(staff.EmployeeId) && (u.MobileNumber == staff.EmployeeId || (u.Email != null && u.Email.ToLower() == staff.EmployeeId.ToLower()))) ||
                (!string.IsNullOrWhiteSpace(staff.Email) && u.Email != null && u.Email.ToLower() == staff.Email.ToLower()) ||
                (!string.IsNullOrWhiteSpace(mobileNo) && u.MobileNumber == mobileNo));

            string staffPassword = staff.EmployeeId; // Requirement: id = id and password = id

            if (existingUser == null)
            {
                var newUser = new User
                {
                    FullName = fullName,
                    Email = staff.Email,
                    MobileNumber = !string.IsNullOrWhiteSpace(mobileNo) ? mobileNo : staff.EmployeeId,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(staffPassword),
                    Role = userRole,
                    IsEmailVerified = true,
                    IsMobileVerified = true,
                    CreatedAt = DateTime.UtcNow,
                    SchoolId = null
                };
                await _context.Users.AddAsync(newUser);
                await _context.SaveChangesAsync();
            }
            else
            {
                existingUser.FullName = fullName;
                existingUser.Role = userRole;
                if (!string.IsNullOrWhiteSpace(staff.Email)) existingUser.Email = staff.Email;
                if (string.IsNullOrWhiteSpace(existingUser.PasswordHash))
                {
                    existingUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(staffPassword);
                }
                await _context.SaveChangesAsync();
            }

            // Retrieve school settings dynamically for email branding
            string? schoolName = null;
            try
            {
                var schoolSettings = await _context.SchoolSettings.AsNoTracking().FirstOrDefaultAsync();
                if (schoolSettings != null && !string.IsNullOrWhiteSpace(schoolSettings.SchoolName))
                {
                    schoolName = schoolSettings.SchoolName;
                }
            }
            catch { }

            // Send official welcome credentials email to staff with Teaching / Non-Teaching ID and password = ID
            if (!string.IsNullOrWhiteSpace(staff.Email) && staff.Email.Contains('@'))
            {
                _ = Task.Run(async () =>
                {
                    try
                    {
                        await _emailNotificationService.SendStaffWelcomeEmailAsync(
                            recipientEmail: staff.Email!,
                            recipientName: fullName,
                            employeeId: staff.EmployeeId,
                            employeeCategory: staff.EmployeeCategory,
                            designation: staff.Designation,
                            department: staff.Department,
                            portalUrl: null,
                            schoolName: schoolName);
                    }
                    catch (Exception exMail)
                    {
                        Console.WriteLine($"[StaffService] Failed to send staff welcome email: {exMail.Message}");
                    }
                });
            }
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[StaffService] Failed to auto-create user or send welcome email: {ex.Message}");
        }

        return MapToStaffResponseDto(staff);
    }

    public async Task<StaffResponseDto> UpdateStaffAsync(int id, StaffCreateDto dto)
    {
        var staff = await _schoolRepository.GetStaffByIdAsync(id)
            ?? throw new NotFoundException($"Staff member with ID '{id}' not found.");

        if (!string.IsNullOrWhiteSpace(dto.EmployeeId))
        {
            var trimmedEmpId = dto.EmployeeId.Trim();
            var isDuplicateEmpId = await _context.Staff
                .AnyAsync(s => s.StaffId != id && s.EmployeeId != null && s.EmployeeId.ToLower() == trimmedEmpId.ToLower());
            if (isDuplicateEmpId)
            {
                throw new BadRequestException("Employee ID already exists. Please use a unique Employee ID.");
            }
            staff.EmployeeId = trimmedEmpId;
        }

        var oldEmail = staff.Email;
        var oldPhone = staff.Phone;
        var oldAlternateMobile = staff.AlternateMobile;
        var oldFullName = $"{staff.FirstName} {staff.LastName}".Trim();

        if (!string.IsNullOrWhiteSpace(dto.EmployeeCategory)) staff.EmployeeCategory = dto.EmployeeCategory;
    if (!string.IsNullOrWhiteSpace(dto.ProfilePhoto)) staff.ProfilePhoto = dto.ProfilePhoto;
    else if (!string.IsNullOrWhiteSpace(dto.Avatar)) staff.ProfilePhoto = dto.Avatar;
    if (!string.IsNullOrWhiteSpace(dto.BranchName)) staff.BranchName = dto.BranchName;
    else if (!string.IsNullOrWhiteSpace(dto.Branch)) staff.BranchName = dto.Branch;
        staff.FirstName = dto.FirstName;
        staff.MiddleName = dto.MiddleName;
        staff.LastName = dto.LastName;
        staff.Email = string.IsNullOrWhiteSpace(dto.Email) ? null : dto.Email;
        staff.Phone = dto.Phone;
        staff.AlternateMobile = dto.AlternateMobile;
        if (dto.Gender != null) staff.Gender = dto.Gender;
        if (dto.ResidentialAddress != null) staff.ResidentialAddress = dto.ResidentialAddress;
        staff.BloodGroup = dto.BloodGroup;
        staff.AadhaarNumber = dto.AadhaarNumber;
        staff.PanNumber = dto.PanNumber;
        staff.PresentAddress = dto.PresentAddress;
        staff.PermanentAddress = dto.PermanentAddress;
        staff.City = dto.City;
        staff.State = dto.State;
        staff.PinCode = dto.PinCode;
        staff.Designation = dto.Designation;
        staff.Department = dto.Department;
        if (dto.SystemRole != null) staff.SystemRole = dto.SystemRole;
        if (dto.Qualification != null) staff.Qualification = dto.Qualification;
        staff.EmploymentType = dto.EmploymentType;
        staff.ReportingManager = dto.ReportingManager;
        staff.AcademicYear = dto.AcademicYear;
        staff.IsClassTeacherEligible = dto.IsClassTeacherEligible;
        if (dto.IsActive.HasValue) staff.IsActive = dto.IsActive.Value;
        if (dto.PrimarySubject != null) staff.PrimarySubject = dto.PrimarySubject;
        if (dto.Specialization != null) staff.Specialization = dto.Specialization;
        staff.MonthlySalary = dto.MonthlySalary;

        if (dto.SalaryStructureId.HasValue && dto.SalaryStructureId.Value > 0 && dto.SalaryStructureId != staff.SalaryStructureId)
        {
            var newStructure = await _context.SalaryStructures
                .Include(s => s.Items)
                .FirstOrDefaultAsync(s => s.StructureId == dto.SalaryStructureId.Value);

            if (newStructure != null)
            {
                staff.SalaryStructureId = newStructure.StructureId;
                staff.SalaryStructureName = newStructure.StructureName;
                staff.SalaryStructureEffectiveDate = DateTime.UtcNow.Date;

                decimal structureDeductions = 0;
                foreach (var item in newStructure.Items)
                {
                    if (item.ComponentType.Equals("Deduction", StringComparison.OrdinalIgnoreCase))
                        structureDeductions += item.Amount;
                }

                staff.GrossSalary = newStructure.MonthlyGrossSalary;
                staff.MonthlySalary = newStructure.MonthlyGrossSalary;
                staff.NetSalary = Math.Max(0, newStructure.MonthlyGrossSalary - structureDeductions);

                var prevActive = await _context.EmployeeSalaryAssignments
                    .Where(a => a.StaffId == staff.StaffId && a.Status == "Active")
                    .ToListAsync();
                foreach (var p in prevActive) p.Status = "Inactive";

                var assignment = new EmployeeSalaryAssignment
                {
                    StaffId = staff.StaffId,
                    StructureId = newStructure.StructureId,
                    Status = "Active",
                    EffectiveDate = DateTime.UtcNow.Date,
                    AssignedDate = DateTime.UtcNow.Date,
                    SalaryOverride = false,
                    UpdatedAt = DateTime.UtcNow
                };
                await _context.EmployeeSalaryAssignments.AddAsync(assignment);
                newStructure.AssignedEmployeesCount++;
            }
        }
        else if (dto.SalaryStructureId.HasValue && dto.SalaryStructureId.Value == 0 && staff.SalaryStructureId.HasValue)
        {
            var prevActive = await _context.EmployeeSalaryAssignments
                .Where(a => a.StaffId == staff.StaffId && a.Status == "Active")
                .ToListAsync();
            foreach (var p in prevActive) p.Status = "Inactive";

            staff.SalaryStructureId = null;
            staff.SalaryStructureName = null;
            staff.SalaryStructureEffectiveDate = null;
            staff.GrossSalary = dto.MonthlySalary;
            staff.MonthlySalary = dto.MonthlySalary;
            staff.NetSalary = dto.MonthlySalary;
        }

        if (dto.AccountHolderName != null) staff.AccountHolderName = dto.AccountHolderName;
        if (dto.AccountNumber != null) staff.AccountNumber = dto.AccountNumber;
        if (dto.BankName != null) staff.BankName = dto.BankName;
        if (dto.BranchName != null) staff.BranchName = dto.BranchName;
        if (dto.IfscCode != null) staff.IfscCode = dto.IfscCode;
        if (dto.UpiId != null) staff.UpiId = dto.UpiId;

        if (DateTime.TryParse(dto.DateOfBirth, out var parsedDob)) staff.DateOfBirth = parsedDob;
        if (DateTime.TryParse(dto.JoiningDate, out var parsedJoining)) staff.JoiningDate = parsedJoining;

        // Sync Qualifications
        staff.Qualifications.Clear();
        if (dto.Qualifications != null)
        {
            foreach (var q in dto.Qualifications)
            {
                staff.Qualifications.Add(new StaffQualification
                {
                    QualificationDegree = q.QualificationDegree,
                    SpecializationSubject = q.SpecializationSubject,
                    InstitutionCollege = q.InstitutionCollege,
                    BoardUniversity = q.BoardUniversity,
                    PassingYear = q.PassingYear,
                    PercentageCgpa = q.PercentageCgpa
                });
            }
        }

        // Sync Experience Records
        staff.ExperienceRecords.Clear();
        if (dto.ExperienceRecords != null)
        {
            foreach (var e in dto.ExperienceRecords)
            {
                DateTime? fromDate = DateTime.TryParse(e.FromDate, out var fd) ? fd : null;
                DateTime? toDate = DateTime.TryParse(e.ToDate, out var td) ? td : null;
                staff.ExperienceRecords.Add(new StaffExperience
                {
                    PreviousOrganization = e.PreviousOrganization,
                    DesignationHeld = e.DesignationHeld,
                    FromDate = fromDate,
                    ToDate = toDate,
                    TotalExperience = e.TotalExperience,
                    ReasonForLeaving = e.ReasonForLeaving
                });
            }
        }

        // Sync Documents
        staff.Documents.Clear();
        var photoDoc = dto.Documents?.FirstOrDefault(d => 
            (!string.IsNullOrWhiteSpace(d.DocumentType) && (d.DocumentType.Contains("Photo") || d.DocumentType.Contains("Profile Picture"))) ||
            (!string.IsNullOrWhiteSpace(d.DocumentTitle) && (d.DocumentTitle.Contains("Photo") || d.DocumentTitle.Contains("Profile Picture"))));
        if (photoDoc != null && !string.IsNullOrWhiteSpace(photoDoc.FileUrl))
        {
            staff.ProfilePhoto = photoDoc.FileUrl;
        }
        if (dto.Documents != null)
        {
            foreach (var d in dto.Documents)
            {
                var docType = !string.IsNullOrWhiteSpace(d.DocumentType) 
                    ? d.DocumentType 
                    : (!string.IsNullOrWhiteSpace(d.DocumentTitle) ? d.DocumentTitle : "Document");

                staff.Documents.Add(new StaffDocument
                {
                    DocumentType = docType,
                    FileUrl = d.FileUrl,
                    IsRequired = d.IsRequired,
                    Status = string.IsNullOrWhiteSpace(d.Status) ? "Attached" : d.Status,
                    UploadedAt = DateTime.TryParse(d.UploadedAt, out var ua) ? ua : DateTime.UtcNow
                });
            }
        }

        await _schoolRepository.SaveChangesAsync();
        await SyncTeacherAssignmentsAsync(staff.StaffId, dto.AssignedClasses, dto.AssignedSubjects);

        // Sync staff updates into users table
        try
        {
            var userRole = SMS.Api.Helpers.RoleHelper.NormalizeRoleName(staff.Designation, staff.EmployeeCategory, staff.Department);
            var fullName = $"{staff.FirstName} {staff.LastName}".Trim();
            var mobileNo = !string.IsNullOrWhiteSpace(staff.Phone) ? staff.Phone.Trim() : (!string.IsNullOrWhiteSpace(staff.AlternateMobile) ? staff.AlternateMobile.Trim() : $"STF{staff.StaffId}");

            var existingUser = await _context.Users.FirstOrDefaultAsync(u => 
                (!string.IsNullOrWhiteSpace(oldEmail) && u.Email != null && u.Email.ToLower() == oldEmail.ToLower()) ||
                (!string.IsNullOrWhiteSpace(staff.Email) && u.Email != null && u.Email.ToLower() == staff.Email.ToLower()) ||
                (!string.IsNullOrWhiteSpace(oldPhone) && u.MobileNumber == oldPhone.Trim()) ||
                (!string.IsNullOrWhiteSpace(mobileNo) && u.MobileNumber == mobileNo) ||
                (!string.IsNullOrWhiteSpace(oldFullName) && u.FullName != null && u.FullName.ToLower() == oldFullName.ToLower()));

            if (existingUser != null)
            {
                existingUser.FullName = fullName;
                existingUser.Role = userRole;
                if (!string.IsNullOrWhiteSpace(staff.Email)) existingUser.Email = staff.Email;
                if (!string.IsNullOrWhiteSpace(mobileNo)) existingUser.MobileNumber = mobileNo;
                await _context.SaveChangesAsync();
            }
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[StaffService] Failed to sync user on update: {ex.Message}");
        }

        return MapToStaffResponseDto(staff);
    }

    public async Task<StaffResponseDto> UpdateStaffStatusAsync(int id, StaffStatusPatchDto dto)
    {
        var staff = await _schoolRepository.GetStaffByIdAsync(id)
            ?? throw new NotFoundException($"Staff member with ID '{id}' not found.");

        if (dto.IsActive.HasValue)
        {
            staff.IsActive = dto.IsActive.Value;
        }
        else if (!string.IsNullOrWhiteSpace(dto.Status))
        {
            staff.IsActive = !dto.Status.Equals("Inactive", StringComparison.OrdinalIgnoreCase);
        }

        await _schoolRepository.SaveChangesAsync();
        return MapToStaffResponseDto(staff);
    }

    public async Task<bool> DeleteStaffAsync(int id)
    {
        var staff = await _schoolRepository.GetStaffByIdAsync(id)
            ?? throw new NotFoundException($"Staff member with ID '{id}' not found.");

        // Clean up workload assignments first to prevent foreign key errors
        var existingTa = await _context.TeacherAssignments.Where(a => a.TeacherId == id).ToListAsync();
        if (existingTa.Any())
        {
            _context.TeacherAssignments.RemoveRange(existingTa);
        }

        var existingTsa = await _context.TeacherSubjectAssignments.Where(a => a.StaffId == id).ToListAsync();
        if (existingTsa.Any())
        {
            _context.TeacherSubjectAssignments.RemoveRange(existingTsa);
        }

        _schoolRepository.RemoveStaff(staff);
        await _schoolRepository.SaveChangesAsync();
        return true;
    }

    public async Task<DailyAttendanceSummaryDto> GetDailyAttendanceSummaryAsync(string date, string? department)
    {
        DateTime parsedDate = DateTime.TryParse(date, out var d) ? d : DateTime.UtcNow.Date;
        var attendances = await _schoolRepository.GetStaffAttendanceAsync(parsedDate, department);
        var allStaff = await _schoolRepository.GetAllStaffAsync(null, department);

        int total = allStaff.Count;
        int present = attendances.Count(a => a.Status.Equals("Present", StringComparison.OrdinalIgnoreCase));
        int absent = attendances.Count(a => a.Status.Equals("Absent", StringComparison.OrdinalIgnoreCase));
        int onLeave = attendances.Count(a => a.Status.Equals("On Leave", StringComparison.OrdinalIgnoreCase));
        int halfDay = attendances.Count(a => a.Status.Equals("Half Day", StringComparison.OrdinalIgnoreCase));

        double rate = total > 0 ? Math.Round(((double)present / total) * 100, 1) : 0;

        var holidays = await _schoolRepository.GetAllHolidaysAsync();
        var matchedHoliday = holidays.FirstOrDefault(h => parsedDate.Date >= h.FromDate.Date && parsedDate.Date <= h.ToDate.Date);

        return new DailyAttendanceSummaryDto
        {
            TotalStaff = total,
            PresentCount = present,
            AbsentCount = absent,
            OnLeaveCount = onLeave,
            HalfDayCount = halfDay,
            PresenceRatePercentage = rate,
            HolidayAlert = matchedHoliday != null ? $"Selected date is configured as a school holiday: {matchedHoliday.Name} ({matchedHoliday.Type} Holiday). Attendance is read-only unless overridden." : null
        };
    }

    public async Task<List<StaffAttendanceResponseDto>> GetDailyAttendanceAsync(string date, string? department)
    {
        DateTime parsedDate = DateTime.TryParse(date, out var d) ? d : DateTime.UtcNow.Date;
        var attendances = await _schoolRepository.GetStaffAttendanceAsync(parsedDate, department);

        return attendances.Select(a => new StaffAttendanceResponseDto
        {
            StaffAttendanceId = a.StaffAttendanceId,
            StaffId = a.StaffId,
            EmployeeId = a.Staff?.EmployeeId ?? string.Empty,
            FullName = a.Staff != null ? $"{a.Staff.FirstName} {a.Staff.LastName}".Trim() : string.Empty,
            Date = a.Date.ToString("yyyy-MM-dd"),
            Status = a.Status,
            Department = a.Department,
            Designation = a.Designation,
            Remarks = a.Remarks,
            InTime = a.InTime,
            OutTime = a.OutTime
        }).ToList();
    }

    public async Task<List<StaffAttendanceResponseDto>> GetMonthlyAttendanceAsync(int month, int year, string? department)
    {
        var attendances = await _schoolRepository.GetStaffAttendanceMonthlyAsync(month, year, department);

        return attendances.Select(a => new StaffAttendanceResponseDto
        {
            StaffAttendanceId = a.StaffAttendanceId,
            StaffId = a.StaffId,
            EmployeeId = a.Staff?.EmployeeId ?? string.Empty,
            FullName = a.Staff != null ? $"{a.Staff.FirstName} {a.Staff.LastName}".Trim() : string.Empty,
            Date = a.Date.ToString("yyyy-MM-dd"),
            Status = a.Status,
            Department = a.Department,
            Designation = a.Designation,
            Remarks = a.Remarks,
            InTime = a.InTime,
            OutTime = a.OutTime
        }).ToList();
    }

    public async Task<bool> SaveBulkAttendanceAsync(BulkAttendanceDto dto)
    {
        DateTime parsedDate = DateTime.TryParse(dto.Date, out var d) ? d : DateTime.UtcNow.Date;

        var existingAttendances = await _context.StaffAttendances
            .Where(sa => sa.Date.Date == parsedDate.Date)
            .ToListAsync();

        var existingMap = existingAttendances
            .GroupBy(a => a.StaffId)
            .ToDictionary(g => g.Key, g => g.First());

        foreach (var rec in dto.Records)
        {
            var staff = await _schoolRepository.GetStaffByIdAsync(rec.StaffId);
            if (staff == null)
            {
                var staffIdStr = rec.StaffId.ToString();
                staff = await _context.Staff.FirstOrDefaultAsync(s =>
                    s.StaffId == rec.StaffId ||
                    (s.EmployeeId != null && (s.EmployeeId == staffIdStr || s.EmployeeId.EndsWith(staffIdStr))));
            }
            if (staff == null) continue;

            int targetStaffId = staff.StaffId;

            if (existingMap.TryGetValue(targetStaffId, out var existing))
            {
                existing.Status = rec.Status;
                existing.Remarks = rec.Remarks;
                existing.InTime = rec.InTime;
                existing.OutTime = rec.OutTime;
                existing.Department = staff.Department;
                existing.Designation = staff.Designation;
                if (dto.AcademicYear != null) existing.AcademicYear = dto.AcademicYear;
                if (dto.Branch != null) existing.Branch = dto.Branch;
            }
            else
            {
                var newRec = new StaffAttendance
                {
                    StaffId = targetStaffId,
                    Date = parsedDate,
                    Status = rec.Status,
                    AcademicYear = dto.AcademicYear ?? "2026-2027",
                    Branch = dto.Branch ?? staff.BranchName ?? string.Empty,
                    Department = staff.Department,
                    Designation = staff.Designation,
                    Remarks = rec.Remarks,
                    InTime = rec.InTime,
                    OutTime = rec.OutTime
                };
                await _context.StaffAttendances.AddAsync(newRec);
                existingMap[targetStaffId] = newRec;
            }
        }

        await _context.SaveChangesAsync();
        return true;
    }

    private StaffResponseDto MapToStaffResponseDto(Staff s)
    {
        var assignments = _context.TeacherAssignments
            .Where(a => a.TeacherId == s.StaffId && a.Role == "Subject Teacher")
            .Include(a => a.ClassGrade)
            .Include(a => a.Subject)
            .ToList();

        var assignedClasses = assignments
            .Where(a => a.ClassGrade != null)
            .Select(a => $"{a.ClassGrade.ClassName}-{a.SectionLetter}")
            .Distinct()
            .ToList();

        var assignedSubjects = assignments
            .Where(a => a.Subject != null && !string.IsNullOrEmpty(a.Subject.SubjectName))
            .Select(a => a.Subject!.SubjectName!)
            .Distinct()
            .ToList();

        return new StaffResponseDto
        {
            StaffId = s.StaffId,
            EmployeeId = s.EmployeeId ?? "",
            EmployeeCategory = s.EmployeeCategory ?? "",
            FirstName = s.FirstName ?? "",
            MiddleName = s.MiddleName,
            LastName = s.LastName ?? "",
            Email = s.Email ?? "",
            Phone = s.Phone,
            AlternateMobile = s.AlternateMobile,
            Gender = s.Gender,
            DateOfBirth = s.DateOfBirth?.ToString("yyyy-MM-dd"),
            BloodGroup = s.BloodGroup,
            ResidentialAddress = s.ResidentialAddress,
            AadhaarNumber = s.AadhaarNumber,
            PanNumber = s.PanNumber,
            PresentAddress = s.PresentAddress,
            PermanentAddress = s.PermanentAddress,
            City = s.City,
            State = s.State,
            PinCode = s.PinCode,
            Designation = s.Designation ?? "",
            Department = s.Department ?? "",
            SystemRole = s.SystemRole,
            JoiningDate = s.JoiningDate?.ToString("yyyy-MM-dd"),
            Qualification = s.Qualification,
            EmploymentType = s.EmploymentType,
            ReportingManager = s.ReportingManager,
            AcademicYear = s.AcademicYear,
            IsClassTeacherEligible = s.IsClassTeacherEligible,
            PrimarySubject = s.PrimarySubject,
            Specialization = s.Specialization,
            MonthlySalary = s.MonthlySalary ?? 0m,
            SalaryStructureId = s.SalaryStructureId,
            SalaryStructureName = s.SalaryStructureName,
            SalaryStructureEffectiveDate = s.SalaryStructureEffectiveDate?.ToString("yyyy-MM-dd"),
            GrossSalary = s.GrossSalary ?? s.MonthlySalary ?? 0m,
            ProfilePhoto = s.ProfilePhoto ?? s.Documents.FirstOrDefault(d => d.DocumentType.Contains("Photo") || d.DocumentType.Contains("Profile"))?.FileUrl,
            Avatar = s.ProfilePhoto ?? s.Documents.FirstOrDefault(d => d.DocumentType.Contains("Photo") || d.DocumentType.Contains("Profile"))?.FileUrl,
                        Branch = s.BranchName ?? "",
            NetSalary = s.NetSalary ?? s.MonthlySalary ?? 0m,
            AccountHolderName = s.AccountHolderName,
            AccountNumber = s.AccountNumber,
            BankName = s.BankName,
            BranchName = s.BranchName,
            IfscCode = s.IfscCode,
            UpiId = s.UpiId,
            IsActive = s.IsActive ?? true,
            Qualifications = s.Qualifications.Select(q => new StaffQualificationDto
            {
                Id = q.Id,
                QualificationDegree = q.QualificationDegree,
                SpecializationSubject = q.SpecializationSubject,
                InstitutionCollege = q.InstitutionCollege,
                BoardUniversity = q.BoardUniversity,
                PassingYear = q.PassingYear,
                PercentageCgpa = q.PercentageCgpa
            }).ToList(),
            ExperienceRecords = s.ExperienceRecords.Select(e => new StaffExperienceDto
            {
                Id = e.Id,
                PreviousOrganization = e.PreviousOrganization,
                DesignationHeld = e.DesignationHeld,
                FromDate = e.FromDate?.ToString("yyyy-MM-dd"),
                ToDate = e.ToDate?.ToString("yyyy-MM-dd"),
                TotalExperience = e.TotalExperience,
                ReasonForLeaving = e.ReasonForLeaving
            }).ToList(),
            Documents = s.Documents.Select(d => new StaffDocumentDto
            {
                StaffDocumentId = d.StaffDocumentId,
                StaffId = d.StaffId,
                DocumentType = d.DocumentType,
                DocumentTitle = d.DocumentType,
                FileUrl = d.FileUrl,
                IsRequired = d.IsRequired,
                Status = d.Status,
                UploadedAt = d.UploadedAt?.ToString("yyyy-MM-dd HH:mm:ss")
            }).ToList(),
            AssignedClasses = assignedClasses,
            AssignedSubjects = assignedSubjects
        };
    }

    private async Task SyncTeacherAssignmentsAsync(int staffId, List<string> classes, List<string> subjects)
    {
        // 1. Delete existing assignments for this staff member
        var existingTa = await _context.TeacherAssignments.Where(a => a.TeacherId == staffId).ToListAsync();
        if (existingTa.Any())
        {
            _context.TeacherAssignments.RemoveRange(existingTa);
        }

        var existingTsa = await _context.TeacherSubjectAssignments.Where(a => a.StaffId == staffId).ToListAsync();
        if (existingTsa.Any())
        {
            _context.TeacherSubjectAssignments.RemoveRange(existingTsa);
        }

        await _context.SaveChangesAsync();

        if (classes == null || !classes.Any())
        {
            return;
        }

        var staff = await _context.Staff.FindAsync(staffId);
        if (staff == null) return;

        var resolvedSubjects = subjects != null ? new List<string>(subjects) : new List<string>();
        if (!resolvedSubjects.Any())
        {
            if (!string.IsNullOrWhiteSpace(staff.PrimarySubject)) resolvedSubjects.Add(staff.PrimarySubject.Trim());
            if (!string.IsNullOrWhiteSpace(staff.Specialization)) resolvedSubjects.Add(staff.Specialization.Trim());
        }

        bool isClassTeacherEligible = staff.IsClassTeacherEligible == true ||
                                     (staff.Designation != null && staff.Designation.Contains("Class Teacher", StringComparison.OrdinalIgnoreCase));

        // 2. Parse and map each class and section combination
        foreach (var classStr in classes)
        {
            if (string.IsNullOrWhiteSpace(classStr)) continue;

            string className = classStr.Trim();
            string sectionLetter = "A"; // default fallback

            if (classStr.Contains("-"))
            {
                var parts = classStr.Split('-');
                className = parts[0].Trim();
                sectionLetter = parts[1].Trim();
            }

            var cleanClassName = className.ToLower().Replace("class", "").Trim();
            var classGrade = await _context.Classes
                .FirstOrDefaultAsync(cg => cg.ClassName != null && 
                    (cg.ClassName.ToLower() == className.ToLower() || 
                     cg.ClassName.ToLower().Replace("class", "").Trim() == cleanClassName));

            if (classGrade == null) continue;

            var classSection = await _context.ClassSections
                .FirstOrDefaultAsync(cs => cs.ClassId == classGrade.ClassId && cs.SectionName.ToLower() == sectionLetter.ToLower());

            int sectionId = classSection?.SectionId ?? 0;

            // If teacher is eligible/designated as Class Teacher, create or update Class Teacher assignment for this section
            if (isClassTeacherEligible)
            {
                var existingCt = await _context.TeacherAssignments
                    .FirstOrDefaultAsync(a => a.ClassId == classGrade.ClassId && a.SectionLetter.ToLower() == sectionLetter.ToLower() && a.Role == "Class Teacher");

                var ctSubjectId = (await _context.ClassSubjectMappings
                    .Where(sm => sm.ClassId == classGrade.ClassId)
                    .Select(sm => (int?)sm.SubjectId)
                    .FirstOrDefaultAsync()) ?? (await _context.Subjects.Select(s => (int?)s.SubjectId).FirstOrDefaultAsync()) ?? 1;

                if (existingCt != null)
                {
                    existingCt.TeacherId = staffId;
                    existingCt.Status = "Active";
                    if (existingCt.SubjectId <= 0) existingCt.SubjectId = ctSubjectId;
                }
                else
                {
                    var ctAssignment = new TeacherAssignment
                    {
                        ClassId = classGrade.ClassId,
                        SectionLetter = sectionLetter,
                        SubjectId = ctSubjectId,
                        TeacherId = staffId,
                        Role = "Class Teacher",
                        Status = "Active"
                    };
                    await _context.TeacherAssignments.AddAsync(ctAssignment);
                }
            }

            // If no subjects were selected, pick from class curriculum
            var activeClassSubjects = new List<string>(resolvedSubjects);
            if (!activeClassSubjects.Any())
            {
                var curriculumSubs = await _context.ClassSubjectMappings
                    .Where(csm => csm.ClassId == classGrade.ClassId)
                    .Include(csm => csm.Subject)
                    .Select(csm => csm.Subject.SubjectName)
                    .Where(sn => sn != null)
                    .ToListAsync();

                if (curriculumSubs.Any())
                {
                    activeClassSubjects.AddRange(curriculumSubs.Cast<string>());
                }
            }

            foreach (var subjectStr in activeClassSubjects)
            {
                if (string.IsNullOrWhiteSpace(subjectStr)) continue;

                var subject = await _context.Subjects
                    .FirstOrDefaultAsync(s => (s.SubjectName != null && s.SubjectName.ToLower() == subjectStr.ToLower()) || (s.SubjectCode != null && s.SubjectCode.ToLower() == subjectStr.ToLower()));

                if (subject == null) continue;

                // Check if an existing assignment exists for this class/section/subject/role
                var existingTaForSub = await _context.TeacherAssignments
                    .FirstOrDefaultAsync(a => a.ClassId == classGrade.ClassId && 
                                              a.SectionLetter.ToLower() == sectionLetter.ToLower() && 
                                              a.SubjectId == subject.SubjectId && 
                                              a.Role == "Subject Teacher");

                if (existingTaForSub != null)
                {
                    existingTaForSub.TeacherId = staffId;
                    existingTaForSub.Status = "Active";
                }
                else
                {
                    var ta = new TeacherAssignment
                    {
                        ClassId = classGrade.ClassId,
                        SectionLetter = sectionLetter,
                        SubjectId = subject.SubjectId,
                        TeacherId = staffId,
                        Role = "Subject Teacher",
                        Status = "Active"
                    };
                    await _context.TeacherAssignments.AddAsync(ta);
                }

                // Create or update schedule subject assignment (if section exists)
                if (sectionId > 0)
                {
                    var existingTsaForSub = await _context.TeacherSubjectAssignments
                        .FirstOrDefaultAsync(tsa => tsa.ClassId == classGrade.ClassId && 
                                                    tsa.SectionId == sectionId && 
                                                    tsa.SubjectId == subject.SubjectId);

                    if (existingTsaForSub != null)
                    {
                        existingTsaForSub.StaffId = staffId;
                    }
                    else
                    {
                        var tsa = new TeacherSubjectAssignment
                        {
                            ClassId = classGrade.ClassId,
                            SectionId = sectionId,
                            SubjectId = subject.SubjectId,
                            StaffId = staffId
                        };
                        await _context.TeacherSubjectAssignments.AddAsync(tsa);
                    }
                }
            }
        }

        await _context.SaveChangesAsync();
    }
}

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos.Health;
using SMS.Api.Helpers;
using SMS.Api.Models;
using SMS.Api.Models.Health;
using SMS.Api.Services.Health;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers.Health;

[ApiController]
[Route("api/health")]
[Authorize]
[ServiceFilter(typeof(HealthSecurityFilter))]
[Tags("School Health & Infirmary Management")]
public class HealthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IWebHostEnvironment _env;
    private readonly IMedicalFileStorage _fileStorage;
    private readonly IConfiguration? _config;
    private readonly IEmailNotificationService? _emailService;

    public HealthController(
        AppDbContext db,
        IWebHostEnvironment env,
        IMedicalFileStorage? fileStorage = null,
        IConfiguration? config = null,
        IEmailNotificationService? emailService = null)
    {
        _db = db;
        _env = env;
        _fileStorage = fileStorage ?? new LocalMedicalFileStorage(env);
        _config = config;
        _emailService = emailService;
    }

    #region Auth, Branch & Audit Helpers

    private int? GetUserId()
    {
        var raw = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                  ?? User.FindFirst("UserId")?.Value
                  ?? User.FindFirst("id")?.Value;
        return int.TryParse(raw, out var id) ? id : null;
    }

    private string GetUserName() =>
        User.FindFirst(ClaimTypes.Name)?.Value
        ?? User.FindFirst("name")?.Value
        ?? "System User";

    private async Task<string> ResolveCurrentUserDisplayNameAsync()
    {
        var claimName = User.FindFirst(ClaimTypes.Name)?.Value
                        ?? User.FindFirst("name")?.Value;
        if (!string.IsNullOrWhiteSpace(claimName))
            return claimName.Trim();

        var uid = GetUserId();
        if (uid.HasValue)
        {
            var dbName = await _db.Users.AsNoTracking()
                .Where(u => u.UserId == uid.Value)
                .Select(u => u.FullName)
                .FirstOrDefaultAsync();
            if (!string.IsNullOrWhiteSpace(dbName))
                return dbName.Trim();
        }

        return User.FindFirst(ClaimTypes.Email)?.Value ?? "System User";
    }

    private string GetUserRole()
    {
        var raw = User.FindFirst(ClaimTypes.Role)?.Value
                  ?? User.FindFirst("role")?.Value
                  ?? string.Empty;
        return RoleHelper.NormalizeRoleName(raw);
    }

    private int? GetBranchId()
    {
        if (HttpContext?.Items != null && HttpContext.Items.TryGetValue(HealthSecurityFilter.AuthorizedBranchItemKey, out var val))
        {
            return val as int?;
        }
        return null;
    }

    private int? GetAcademicYearId()
    {
        var q = Request.Query["academicYearId"].FirstOrDefault();
        if (int.TryParse(q, out var qId) && qId > 0) return qId;
        var h = Request.Headers["X-Academic-Year-Id"].FirstOrDefault();
        return int.TryParse(h, out var hId) && hId > 0 ? hId : null;
    }

    private bool IsMedicalStaff()
    {
        var r = GetUserRole();
        return r == RoleHelper.Doctor || r == RoleHelper.Nurse || r == RoleHelper.MedicalStaff;
    }

    private bool IsHealthAdminOrMedicalOverseer()
    {
        var r = GetUserRole();
        return IsMedicalStaff()
               || r == RoleHelper.SuperAdmin
               || r == RoleHelper.CompanyAdmin
               || r == RoleHelper.Admin
               || r == RoleHelper.Principal;
    }

    private async Task<string?> ResolveCurrentDoctorDisplayNameAsync()
    {
        var claimName = User.FindFirst(ClaimTypes.Name)?.Value ?? User.FindFirst("name")?.Value;
        if (!string.IsNullOrWhiteSpace(claimName))
            return claimName.Trim();

        var uid = GetUserId();
        if (uid.HasValue)
        {
            var dbName = await _db.Users.AsNoTracking()
                .Where(u => u.UserId == uid.Value)
                .Select(u => u.FullName)
                .FirstOrDefaultAsync();
            if (!string.IsNullOrWhiteSpace(dbName))
                return dbName.Trim();
        }

        var email = User.FindFirst(ClaimTypes.Email)?.Value;
        if (!string.IsNullOrWhiteSpace(email))
        {
            var em = email.Trim().ToLowerInvariant();
            var staffName = await _db.Staff.AsNoTracking()
                .Where(s => s.Email != null && s.Email.ToLower() == em)
                .Select(s => (s.FirstName + " " + s.LastName).Trim())
                .FirstOrDefaultAsync();
            if (!string.IsNullOrWhiteSpace(staffName))
                return staffName;
        }

        return null;
    }

    private bool IsHealthAdminOrPrincipal()
    {
        if (HttpContext?.GetEndpoint()?.Metadata.GetMetadata<SMS.Api.Authorization.RequirePermissionAttribute>() != null)
            return true;
        var r = GetUserRole();
        return IsMedicalStaff()
               || r == RoleHelper.SuperAdmin
               || r == RoleHelper.CompanyAdmin
               || r == RoleHelper.Admin
               || r == RoleHelper.Principal;
    }

    private bool CanPrescribe() => IsMedicalStaff();

    private async Task<int?> ResolveCurrentStudentIdAsync()
    {
        var email = User.FindFirst(ClaimTypes.Email)?.Value;
        var phone = User.FindFirst(ClaimTypes.MobilePhone)?.Value;
        var branchId = GetBranchId();

        var query = _db.Students.AsNoTracking().Where(s => !s.IsDeleted);
        if (branchId.HasValue) query = query.Where(s => s.BranchId == branchId.Value);

        if (!string.IsNullOrWhiteSpace(email))
        {
            var byEmail = await query.Where(s => s.Email == email).Select(s => (int?)s.StudentId).FirstOrDefaultAsync();
            if (byEmail.HasValue) return byEmail;
        }
        if (!string.IsNullOrWhiteSpace(phone))
        {
            var byPhone = await query.Where(s => s.MobileNumber == phone || s.FatherMobile == phone || s.MotherMobile == phone)
                .Select(s => (int?)s.StudentId).FirstOrDefaultAsync();
            if (byPhone.HasValue) return byPhone;
        }
        return null;
    }

    private async Task<List<int>> ResolveParentStudentIdsAsync()
    {
        var userId = GetUserId();
        if (!userId.HasValue) return new List<int>();
        return await _db.ParentStudentMappings
            .AsNoTracking()
            .Where(m => m.ParentUserId == userId.Value && m.Status == "Active")
            .Select(m => m.StudentId)
            .Distinct()
            .ToListAsync();
    }

    private async Task<int?> ResolveCurrentStaffIdAsync()
    {
        var claimStaff = User.GetStaffId();
        if (claimStaff.HasValue) return claimStaff;

        var email = User.FindFirst(ClaimTypes.Email)?.Value;
        if (!string.IsNullOrWhiteSpace(email))
        {
            return await _db.Staff.AsNoTracking()
                .Where(s => s.Email == email && s.IsActive == true)
                .Select(s => (int?)s.StaffId)
                .FirstOrDefaultAsync();
        }
        return null;
    }

    private async Task<bool> CanAccessStudentAsync(int studentId)
    {
        if (IsHealthAdminOrPrincipal()) return true;
        var role = GetUserRole();
        if (role == RoleHelper.Student)
        {
            var ownId = await ResolveCurrentStudentIdAsync();
            return ownId == studentId;
        }
        if (role == RoleHelper.Parent)
        {
            var wardIds = await ResolveParentStudentIdsAsync();
            return wardIds.Contains(studentId);
        }
        return false;
    }

    private async Task<bool> CanAccessStaffAsync(int staffId)
    {
        if (IsHealthAdminOrPrincipal()) return true;
        var ownStaffId = await ResolveCurrentStaffIdAsync();
        return ownStaffId == staffId;
    }

    private bool IsFeatureFlagEnabled(bool dbFlag, string configKey)
        => dbFlag || (_config != null && bool.TryParse(_config[$"HealthSettings:Features:{configKey}"], out var v) && v);

    private async Task<string?> GetKnownAllergiesAsync(string personType, int? studentId, int? staffId)
    {
        if (personType == "Student" && studentId.HasValue)
        {
            return await _db.StudentHealthProfiles.AsNoTracking()
                .Where(p => p.StudentId == studentId.Value)
                .Select(p => p.KnownAllergies)
                .FirstOrDefaultAsync();
        }
        if (personType == "Staff" && staffId.HasValue)
        {
            return await _db.StaffHealthProfiles.AsNoTracking()
                .Where(p => p.StaffId == staffId.Value)
                .Select(p => p.KnownAllergies)
                .FirstOrDefaultAsync();
        }
        return null;
    }

    private async Task<double> ResolvePersonAgeYearsAsync(string personType, int? studentId, int? staffId)
    {
        if (personType == "Student" && studentId.HasValue)
        {
            var dob = await _db.Students.AsNoTracking()
                .Where(s => s.StudentId == studentId.Value)
                .Select(s => s.DateOfBirth)
                .FirstOrDefaultAsync();
            if (dob.HasValue) return Math.Max(0, (DateTime.UtcNow - dob.Value).TotalDays / 365.2425);
            return 10.0;
        }
        return 30.0;
    }

    private async Task LogHealthAuditAsync(string action, string details)
    {
        var branchId = GetBranchId();
        var enrichedDetails = branchId.HasValue
            ? $"BranchId={branchId.Value}; {details}"
            : details;
        if (enrichedDetails.Length > 500)
            enrichedDetails = enrichedDetails.Substring(0, 500);

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = GetUserId(),
            UserName = GetUserName(),
            UserRole = GetUserRole(),
            Action = action,
            Details = enrichedDetails,
            IpAddress = HttpContext?.Connection?.RemoteIpAddress?.ToString(),
            Timestamp = DateTime.UtcNow
        });
        await _db.SaveChangesAsync();
    }

    private Task LogHealthReadAuditAsync(string action, string details) =>
        LogHealthAuditAsync(action, details);

    private TimeZoneInfo GetSchoolTimeZone()
    {
        var tzId = _config?["HealthSettings:TimeZone"] ?? "Asia/Kolkata";
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(tzId);
        }
        catch
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById("India Standard Time"); }
            catch { return TimeZoneInfo.Utc; }
        }
    }

    private (DateTime SchoolToday, DateTime UtcDayStart, DateTime UtcDayEnd) GetSchoolTodayUtcRange()
    {
        var tz = GetSchoolTimeZone();
        var schoolNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        var localStart = schoolNow.Date;
        var localEnd = localStart.AddDays(1);
        return (
            localStart,
            TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(localStart, DateTimeKind.Unspecified), tz),
            TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(localEnd, DateTimeKind.Unspecified), tz)
        );
    }

    private async Task ExecuteInTransactionAsync(Func<Task> work)
    {
        if (_db.Database.IsRelational())
        {
            var strategy = _db.Database.CreateExecutionStrategy();
            await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();
                try
                {
                    await work();
                    await tx.CommitAsync();
                }
                catch
                {
                    await tx.RollbackAsync();
                    throw;
                }
            });
        }
        else
        {
            await work();
        }
    }

    private async Task<string> GenerateSafeVisitCodeAsync(int? branchId, int schoolYear)
    {
        var prefix = branchId.HasValue ? $"INF-B{branchId.Value}-{schoolYear}-" : $"INF-{schoolYear}-";
        var existing = await _db.InfirmaryVisits.AsNoTracking()
            .Where(v => v.VisitCode.StartsWith(prefix))
            .OrderByDescending(v => v.Id)
            .Select(v => v.VisitCode)
            .FirstOrDefaultAsync();

        var nextSeq = 1;
        if (!string.IsNullOrWhiteSpace(existing))
        {
            var tail = existing.Substring(prefix.Length);
            if (int.TryParse(tail, out var parsed)) nextSeq = parsed + 1;
        }
        return $"{prefix}{nextSeq:D4}";
    }

    private async Task<string> GenerateSafePrescriptionCodeAsync(int? branchId, int schoolYear)
    {
        var prefix = branchId.HasValue ? $"RX-B{branchId.Value}-{schoolYear}-" : $"RX-{schoolYear}-";
        var existing = await _db.MedicalPrescriptions.AsNoTracking()
            .Where(p => p.PrescriptionCode.StartsWith(prefix))
            .OrderByDescending(p => p.Id)
            .Select(p => p.PrescriptionCode)
            .FirstOrDefaultAsync();

        var nextSeq = 1;
        if (!string.IsNullOrWhiteSpace(existing))
        {
            var tail = existing.Substring(prefix.Length);
            if (int.TryParse(tail, out var parsed)) nextSeq = parsed + 1;
        }
        return $"{prefix}{nextSeq:D4}";
    }

    private static MedicalDocumentResponseDto ToDocumentDto(MedicalDocument d) => new()
    {
        Id = d.Id,
        PersonType = d.PersonType,
        StudentId = d.StudentId,
        StaffId = d.StaffId,
        RelatedVisitId = d.RelatedVisitId,
        RelatedPrescriptionId = d.RelatedPrescriptionId,
        DocumentType = d.DocumentType,
        Title = d.Title,
        FileUrl = d.FileUrl,
        FileName = d.FileName,
        ContentType = d.ContentType,
        FileSizeBytes = d.FileSizeBytes,
        IsConfidential = d.IsConfidential,
        UploadedByName = d.UploadedByName,
        BranchId = d.BranchId,
        UploadedAt = d.UploadedAt
    };

    private async Task<HealthModuleSettings> GetOrCreateSettingsAsync(int? branchId)
    {
        var settings = await _db.HealthModuleSettings
            .FirstOrDefaultAsync(s => s.BranchId == branchId);
        if (settings != null) return settings;

        settings = new HealthModuleSettings { BranchId = branchId };
        _db.HealthModuleSettings.Add(settings);
        await _db.SaveChangesAsync();
        return settings;
    }

    #endregion

    #region Student & Staff Health Profiles

    [HttpGet("students")]
    [RequirePermission("health.profiles.medical_profiles.view")]
    public async Task<IActionResult> GetStudentProfiles(
        [FromQuery] string? search = null,
        [FromQuery] string? bloodGroup = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var studentQuery = _db.Students.AsNoTracking().Where(s => !s.IsDeleted);
        if (branchId.HasValue) studentQuery = studentQuery.Where(s => s.BranchId == branchId.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            studentQuery = studentQuery.Where(s =>
                s.StudentName.ToLower().Contains(term) ||
                s.AdmissionNumber.ToLower().Contains(term) ||
                s.RollNumber.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(bloodGroup) && bloodGroup != "All")
        {
            var bgLower = bloodGroup.Trim().ToLower();
            studentQuery = studentQuery.Where(s =>
                _db.StudentHealthProfiles.Any(p => p.StudentId == s.StudentId && p.BloodGroup.ToLower() == bgLower));
        }

        var total = await studentQuery.CountAsync();
        var students = await studentQuery
            .OrderBy(s => s.StudentName)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(s => new
            {
                s.StudentId,
                s.StudentName,
                s.AdmissionNumber,
                s.RollNumber,
                s.ClassId,
                s.SectionId,
                s.DateOfBirth,
                s.Gender,
                s.FatherName,
                s.FatherMobile,
                s.MotherName,
                s.MotherMobile,
                s.MobileNumber,
                s.BranchId
            })
            .ToListAsync();

        var classIds = students.Select(s => s.ClassId).Distinct().ToList();
        var sectionIds = students.Select(s => s.SectionId).Distinct().ToList();
        var classNames = classIds.Count > 0
            ? await _db.Classes.AsNoTracking().Where(c => classIds.Contains(c.ClassId)).ToDictionaryAsync(c => c.ClassId, c => c.ClassName ?? string.Empty)
            : new Dictionary<int, string>();
        var sectionNames = sectionIds.Count > 0
            ? await _db.ClassSections.AsNoTracking().Where(sec => sectionIds.Contains(sec.SectionId)).ToDictionaryAsync(sec => sec.SectionId, sec => sec.SectionName)
            : new Dictionary<int, string>();

        var studentIds = students.Select(s => s.StudentId).ToList();
        var profiles = await _db.StudentHealthProfiles.AsNoTracking()
            .Where(p => studentIds.Contains(p.StudentId))
            .ToDictionaryAsync(p => p.StudentId);

        var latestMeasurements = await _db.HealthMeasurements.AsNoTracking()
            .Where(m => m.PersonType == "Student" && m.StudentId.HasValue && studentIds.Contains(m.StudentId.Value))
            .OrderByDescending(m => m.MeasurementDate)
            .ToListAsync();

        var measByStudent = latestMeasurements
            .GroupBy(m => m.StudentId!.Value)
            .ToDictionary(g => g.Key, g => g.First());

        var rows = students.Select(s =>
        {
            profiles.TryGetValue(s.StudentId, out var p);
            measByStudent.TryGetValue(s.StudentId, out var m);
            return new
            {
                s.StudentId,
                s.StudentName,
                s.AdmissionNumber,
                s.RollNumber,
                ClassName = classNames.TryGetValue(s.ClassId, out var cn) ? cn : "",
                SectionName = sectionNames.TryGetValue(s.SectionId, out var sn) ? sn : "",
                s.DateOfBirth,
                s.Gender,
                ParentName = s.FatherName ?? s.MotherName ?? "",
                ParentPhone = s.FatherMobile ?? s.MotherMobile ?? s.MobileNumber ?? "",
                HasProfile = p != null,
                BloodGroup = p?.BloodGroup ?? "Unknown",
                BloodGroupStatus = p?.BloodGroupStatus ?? "Unknown",
                p?.KnownAllergies,
                p?.ExistingMedicalConditions,
                p?.ChronicConditions,
                p?.DietaryRestrictions,
                EmergencyContactName = p?.EmergencyContactName ?? s.FatherName ?? s.MotherName,
                EmergencyContactPhone = p?.EmergencyContactPhone ?? s.FatherMobile ?? s.MotherMobile ?? s.MobileNumber,
                p?.EmergencyContactRelation,
                p?.ClassroomSafetyAlert,
                p?.ShareSafetyAlertWithTeachers,
                LatestHeightCm = m?.HeightCm,
                LatestWeightKg = m?.WeightKg,
                LatestBmi = m?.Bmi,
                GrowthReferenceCategory = m?.GrowthReferenceCategory,
                LastMeasuredAt = m?.MeasurementDate,
                s.BranchId
            };
        });

        var list = rows.Cast<object>().ToList();
        await LogHealthReadAuditAsync("HEALTH_STUDENTS_LIST", $"filters=[search={!string.IsNullOrWhiteSpace(search)},bloodGroup={bloodGroup ?? "All"}], page={page}, count={list.Count}, total={total}");
        return Ok(new PagedResultDto<object> { Items = list, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpGet("students/{studentId:int}")]
    [RequirePermission("health.profiles.medical_profiles.view")]
    public async Task<IActionResult> GetStudentHealthDetail(int studentId)
    {
        if (!await CanAccessStudentAsync(studentId)) return Forbid();
        var branchId = GetBranchId();

        var student = await _db.Students.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StudentId == studentId && !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value));

        if (student == null) return NotFound(new { message = "Student not found in active branch." });

        var className = await _db.Classes.AsNoTracking()
            .Where(c => c.ClassId == student.ClassId)
            .Select(c => c.ClassName)
            .FirstOrDefaultAsync() ?? "";
        var sectionName = await _db.ClassSections.AsNoTracking()
            .Where(sec => sec.SectionId == student.SectionId)
            .Select(sec => sec.SectionName)
            .FirstOrDefaultAsync() ?? "";

        var profile = await _db.StudentHealthProfiles.AsNoTracking()
            .FirstOrDefaultAsync(p => p.StudentId == studentId);

        var measurements = await _db.HealthMeasurements.AsNoTracking()
            .Where(m => m.PersonType == "Student" && m.StudentId == studentId)
            .OrderByDescending(m => m.MeasurementDate)
            .ToListAsync();

        var visits = await _db.InfirmaryVisits.AsNoTracking()
            .Where(v => v.PersonType == "Student" && v.StudentId == studentId)
            .OrderByDescending(v => v.VisitDateTime)
            .ToListAsync();

        var prescriptions = await _db.MedicalPrescriptions.AsNoTracking()
            .Include(p => p.Items)
            .Where(p => p.PersonType == "Student" && p.StudentId == studentId)
            .OrderByDescending(p => p.PrescriptionDate)
            .ToListAsync();

        var checkupResults = await _db.HealthCheckupResults.AsNoTracking()
            .Where(r => r.PersonType == "Student" && r.StudentId == studentId)
            .OrderByDescending(r => r.ExaminationDate)
            .ToListAsync();

        var referrals = await _db.InfirmaryReferrals.AsNoTracking()
            .Where(r => r.PersonType == "Student" && r.StudentId == studentId)
            .OrderByDescending(r => r.ReferralDate)
            .ToListAsync();

        var documents = await _db.MedicalDocuments.AsNoTracking()
            .Where(d => d.PersonType == "Student" && d.StudentId == studentId)
            .OrderByDescending(d => d.UploadedAt)
            .ToListAsync();

        var followUpsRaw = await _db.HealthFollowUpAppointments.AsNoTracking()
            .Where(f => f.PersonType == "Student" && f.StudentId == studentId)
            .OrderBy(f => f.ScheduledDate)
            .ToListAsync();
        var followUps = await EnrichFollowUpsWithMeetingLinksAsync(followUpsRaw);

        // Apply disclosure policy when accessed by Parent
        var role = GetUserRole();
        if (role == RoleHelper.Parent)
        {
            var settings = await GetOrCreateSettingsAsync(student.BranchId);
            if (!settings.ShowTreatmentToParent)
            {
                visits = visits.Select(v =>
                {
                    v.Treatment = null;
                    v.FirstAid = null;
                    v.AssessmentNotes = null;
                    return v;
                }).ToList();
            }
            if (!settings.ShowMedicinesToParent)
            {
                visits = visits.Select(v =>
                {
                    v.MedicineAdministered = null;
                    return v;
                }).ToList();
            }
        }

        await LogHealthAuditAsync("HEALTH_PROFILE_VIEW", $"Viewed health profile for StudentId={studentId}");

        return Ok(new
        {
            student = new
            {
                student.StudentId,
                student.StudentName,
                student.AdmissionNumber,
                student.RollNumber,
                ClassName = className,
                SectionName = sectionName,
                student.DateOfBirth,
                student.Gender,
                student.FatherName,
                student.FatherMobile,
                student.MotherName,
                student.MotherMobile,
                student.Email,
                student.MobileNumber,
                student.BranchId
            },
            profile = profile ?? new StudentHealthProfile
            {
                StudentId = studentId,
                BloodGroup = "Unknown",
                BloodGroupStatus = "Unknown",
                EmergencyContactName = student.FatherName ?? student.MotherName,
                EmergencyContactPhone = student.FatherMobile ?? student.MotherMobile ?? student.MobileNumber,
                BranchId = student.BranchId
            },
            measurements,
            visits,
            prescriptions,
            checkupResults,
            referrals,
            documents,
            followUps
        });
    }

    [HttpPost("students/profile")]
    [RequirePermission("health.profiles.medical_profiles.edit")]
    public async Task<IActionResult> UpsertStudentProfile([FromBody] StudentHealthProfileUpsertDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();

        var student = await _db.Students.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StudentId == dto.StudentId && !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value));
        if (student == null) return NotFound(new { message = "Student not found in active branch." });

        var profile = await _db.StudentHealthProfiles.FirstOrDefaultAsync(p => p.StudentId == dto.StudentId);
        var isNew = profile == null;
        if (profile == null)
        {
            profile = new StudentHealthProfile
            {
                StudentId = dto.StudentId,
                BranchId = student.BranchId,
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _db.StudentHealthProfiles.Add(profile);
        }

        profile.BloodGroup = string.IsNullOrWhiteSpace(dto.BloodGroup) ? "Unknown" : dto.BloodGroup.Trim();
        profile.BloodGroupStatus = profile.BloodGroup == "Unknown"
            ? "Unknown"
            : string.IsNullOrWhiteSpace(dto.BloodGroupStatus) ? "Not Verified" : dto.BloodGroupStatus.Trim();
        profile.KnownAllergies = dto.KnownAllergies;
        profile.ExistingMedicalConditions = dto.ExistingMedicalConditions;
        profile.ChronicConditions = dto.ChronicConditions;
        profile.DietaryRestrictions = dto.DietaryRestrictions;
        profile.EmergencyContactName = dto.EmergencyContactName;
        profile.EmergencyContactPhone = dto.EmergencyContactPhone;
        profile.EmergencyContactRelation = dto.EmergencyContactRelation;
        profile.ClassroomSafetyAlert = dto.ClassroomSafetyAlert;
        profile.ShareSafetyAlertWithTeachers = dto.ShareSafetyAlertWithTeachers;
        profile.ParentConsentRequired = dto.ParentConsentRequired;
        profile.UpdatedBy = GetUserName();
        profile.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        await LogHealthAuditAsync(isNew ? "HEALTH_PROFILE_CREATE" : "HEALTH_PROFILE_UPDATE",
            $"StudentId={dto.StudentId}, BloodGroup={profile.BloodGroup} ({profile.BloodGroupStatus})");

        return Ok(profile);
    }

    [HttpGet("staff")]
    [RequirePermission("health.profiles.medical_profiles.view")]
    public async Task<IActionResult> GetStaffProfiles(
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var staffQuery = _db.Staff.AsNoTracking().Where(s => s.IsActive == true);
        if (branchId.HasValue)
        {
            var bName = await _db.Branches.AsNoTracking()
                .Where(b => b.BranchId == branchId.Value)
                .Select(b => b.BranchName)
                .FirstOrDefaultAsync();
            if (!string.IsNullOrWhiteSpace(bName))
                staffQuery = staffQuery.Where(s => s.BranchName != null && s.BranchName.ToLower() == bName.Trim().ToLower());
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            staffQuery = staffQuery.Where(s =>
                ((s.FirstName ?? "") + " " + (s.LastName ?? "")).ToLower().Contains(term) ||
                (s.EmployeeId ?? "").ToLower().Contains(term) ||
                (s.Department ?? "").ToLower().Contains(term));
        }

        var total = await staffQuery.CountAsync();
        var staffList = await staffQuery.OrderBy(s => s.FirstName)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        var staffIds = staffList.Select(s => s.StaffId).ToList();

        var profiles = await _db.StaffHealthProfiles.AsNoTracking()
            .Where(p => staffIds.Contains(p.StaffId))
            .ToDictionaryAsync(p => p.StaffId);

        var rows = staffList.Select(s =>
        {
            profiles.TryGetValue(s.StaffId, out var p);
            return new
            {
                s.StaffId,
                s.EmployeeId,
                FullName = $"{s.FirstName} {s.LastName}".Trim(),
                s.Designation,
                s.Department,
                s.EmployeeCategory,
                s.Email,
                s.Phone,
                BloodGroup = p?.BloodGroup ?? (string.IsNullOrWhiteSpace(s.BloodGroup) ? "Unknown" : s.BloodGroup),
                BloodGroupStatus = p?.BloodGroupStatus ?? (string.IsNullOrWhiteSpace(s.BloodGroup) ? "Unknown" : "Not Verified"),
                p?.HeightCm,
                p?.WeightKg,
                p?.Bmi,
                p?.KnownAllergies,
                p?.ExistingMedicalInfo,
                p?.EmergencyContactName,
                p?.EmergencyContactPhone,
                HasProfile = p != null
            };
        });

        var staffProfileList = rows.Cast<object>().ToList();
        await LogHealthReadAuditAsync("HEALTH_STAFF_LIST", $"filters=[search={!string.IsNullOrWhiteSpace(search)}], page={page}, count={staffProfileList.Count}, total={total}");
        return Ok(new PagedResultDto<object> { Items = staffProfileList, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpGet("staff/{staffId:int}")]
    [RequirePermission("health.profiles.medical_profiles.view")]
    public async Task<IActionResult> GetStaffHealthDetail(int staffId)
    {
        if (!await CanAccessStaffAsync(staffId)) return Forbid();
        var branchId = GetBranchId();

        var staff = await _db.Staff.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StaffId == staffId);
        if (staff == null) return NotFound(new { message = "Staff member not found." });

        var profile = await _db.StaffHealthProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.StaffId == staffId);
        var measurements = await _db.HealthMeasurements.AsNoTracking()
            .Where(m => m.PersonType == "Staff" && m.StaffId == staffId)
            .OrderByDescending(m => m.MeasurementDate)
            .ToListAsync();
        var visits = await _db.InfirmaryVisits.AsNoTracking()
            .Where(v => v.PersonType == "Staff" && v.StaffId == staffId)
            .OrderByDescending(v => v.VisitDateTime)
            .ToListAsync();
        var prescriptions = await _db.MedicalPrescriptions.AsNoTracking()
            .Include(p => p.Items)
            .Where(p => p.PersonType == "Staff" && p.StaffId == staffId)
            .OrderByDescending(p => p.PrescriptionDate)
            .ToListAsync();
        var checkupResults = await _db.HealthCheckupResults.AsNoTracking()
            .Where(r => r.PersonType == "Staff" && r.StaffId == staffId)
            .OrderByDescending(r => r.ExaminationDate)
            .ToListAsync();
        var documents = await _db.MedicalDocuments.AsNoTracking()
            .Where(d => d.PersonType == "Staff" && d.StaffId == staffId)
            .OrderByDescending(d => d.UploadedAt)
            .ToListAsync();
        var staffFollowUpsRaw = await _db.HealthFollowUpAppointments.AsNoTracking()
            .Where(f => f.PersonType == "Staff" && f.StaffId == staffId)
            .OrderBy(f => f.ScheduledDate)
            .ToListAsync();
        var followUps = await EnrichFollowUpsWithMeetingLinksAsync(staffFollowUpsRaw);

        await LogHealthAuditAsync("STAFF_HEALTH_VIEW", $"Viewed health profile for StaffId={staffId}");

        return Ok(new
        {
            staff = new
            {
                staff.StaffId,
                staff.EmployeeId,
                FullName = $"{staff.FirstName} {staff.LastName}".Trim(),
                staff.Designation,
                staff.Department,
                staff.Email,
                staff.Phone,
                staff.DateOfBirth,
                staff.Gender,
                BranchId = GetBranchId()
            },
            profile = profile ?? new StaffHealthProfile
            {
                StaffId = staffId,
                BloodGroup = string.IsNullOrWhiteSpace(staff.BloodGroup) ? "Unknown" : staff.BloodGroup,
                BloodGroupStatus = string.IsNullOrWhiteSpace(staff.BloodGroup) ? "Unknown" : "Not Verified",
                BranchId = GetBranchId()
            },
            measurements,
            visits,
            prescriptions,
            checkupResults,
            documents,
            followUps
        });
    }

    [HttpPost("staff/profile")]
    [RequirePermission("health.profiles.medical_profiles.edit")]
    public async Task<IActionResult> UpsertStaffProfile([FromBody] StaffHealthProfileUpsertDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();

        if (dto.HeightCm.HasValue && (dto.HeightCm.Value < 30m || dto.HeightCm.Value > 250m))
            return BadRequest(new { message = "Height must be in centimeters (30-250 cm)." });
        if (dto.WeightKg.HasValue && (dto.WeightKg.Value < 2m || dto.WeightKg.Value > 300m))
            return BadRequest(new { message = "Weight must be in kilograms (2-300 kg)." });

        var staff = await _db.Staff.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StaffId == dto.StaffId);
        if (staff == null) return NotFound(new { message = "Staff member not found." });

        var profile = await _db.StaffHealthProfiles.FirstOrDefaultAsync(p => p.StaffId == dto.StaffId);
        if (profile == null)
        {
            profile = new StaffHealthProfile
            {
                StaffId = dto.StaffId,
                BranchId = branchId,
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _db.StaffHealthProfiles.Add(profile);
        }

        var heightOrWeightChanged = profile.Id == 0 || profile.HeightCm != dto.HeightCm || profile.WeightKg != dto.WeightKg;
        profile.BloodGroup = string.IsNullOrWhiteSpace(dto.BloodGroup) ? "Unknown" : dto.BloodGroup.Trim();
        profile.BloodGroupStatus = profile.BloodGroup == "Unknown"
            ? "Unknown"
            : string.IsNullOrWhiteSpace(dto.BloodGroupStatus) ? "Not Verified" : dto.BloodGroupStatus.Trim();
        profile.HeightCm = dto.HeightCm;
        profile.WeightKg = dto.WeightKg;
        if (dto.HeightCm.HasValue && dto.WeightKg.HasValue && dto.HeightCm > 0 && dto.WeightKg > 0)
        {
            profile.Bmi = PediatricGrowthHelper.ComputeBmi(dto.HeightCm.Value, dto.WeightKg.Value);
        }
        else
        {
            profile.Bmi = null;
        }
        profile.KnownAllergies = dto.KnownAllergies;
        profile.ExistingMedicalInfo = dto.ExistingMedicalInfo;
        profile.EmergencyContactName = dto.EmergencyContactName;
        profile.EmergencyContactPhone = dto.EmergencyContactPhone;
        profile.UpdatedBy = GetUserName();
        profile.UpdatedAt = DateTime.UtcNow;

        if (dto.HeightCm.HasValue && dto.WeightKg.HasValue && dto.HeightCm > 0 && dto.WeightKg > 0 && profile.Bmi.HasValue)
        {
            var hasExistingMeasurement = await _db.HealthMeasurements.AsNoTracking()
                .AnyAsync(m => m.PersonType == "Staff" && m.StaffId == dto.StaffId);
            if (heightOrWeightChanged || !hasExistingMeasurement)
            {
                var settings = await GetOrCreateSettingsAsync(branchId);
                var useOfficialGrowth = IsFeatureFlagEnabled(settings.UseOfficialGrowthTables, "UseOfficialGrowthTables");
                var nowUtc = DateTime.UtcNow;
                var category = PediatricGrowthHelper.ClassifyGrowthReference(
                    profile.Bmi.Value, staff.DateOfBirth, staff.Gender, nowUtc, true, useOfficialGrowth);
                var recordedByName = await ResolveCurrentUserDisplayNameAsync();
                _db.HealthMeasurements.Add(new HealthMeasurement
                {
                    PersonType = "Staff",
                    StaffId = dto.StaffId,
                    HeightCm = dto.HeightCm.Value,
                    WeightKg = dto.WeightKg.Value,
                    Bmi = profile.Bmi.Value,
                    GrowthReferenceCategory = category,
                    MeasurementDate = nowUtc,
                    RecordedBy = recordedByName,
                    Source = "Staff Profile",
                    BranchId = branchId,
                    AcademicYearId = GetAcademicYearId(),
                    CreatedAt = nowUtc
                });
            }
        }

        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("STAFF_HEALTH_UPDATE", $"Updated StaffId={dto.StaffId}");

        return Ok(profile);
    }

    #endregion

    #region Measurements & Pediatric Growth

    [HttpGet("measurements")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetMeasurements(
        [FromQuery] string? personType = null,
        [FromQuery] int? studentId = null,
        [FromQuery] int? staffId = null,
        [FromQuery] string? healthStatus = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        var branchId = GetBranchId();
        var role = GetUserRole();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        if (!IsHealthAdminOrPrincipal())
        {
            if (role == RoleHelper.Student)
            {
                studentId = await ResolveCurrentStudentIdAsync();
                if (!studentId.HasValue) return Ok(new PagedResultDto<object> { Page = page, PageSize = pageSize });
                personType = "Student";
            }
            else if (role == RoleHelper.Parent)
            {
                var wardIds = await ResolveParentStudentIdsAsync();
                if (!studentId.HasValue || !wardIds.Contains(studentId.Value)) return Forbid();
                personType = "Student";
            }
            else
            {
                staffId = await ResolveCurrentStaffIdAsync();
                if (!staffId.HasValue) return Ok(new PagedResultDto<object> { Page = page, PageSize = pageSize });
                personType = "Staff";
            }
        }

        if ((string.IsNullOrWhiteSpace(personType) || personType.Equals("Staff", StringComparison.OrdinalIgnoreCase)) && !studentId.HasValue)
        {
            var missingStaffProfiles = await _db.StaffHealthProfiles.AsNoTracking()
                .Where(sp => sp.HeightCm.HasValue && sp.HeightCm > 0 && sp.WeightKg.HasValue && sp.WeightKg > 0
                    && (!branchId.HasValue || sp.BranchId == branchId.Value || sp.BranchId == null)
                    && (!staffId.HasValue || sp.StaffId == staffId.Value)
                    && !_db.HealthMeasurements.Any(m => m.PersonType == "Staff" && m.StaffId == sp.StaffId))
                .ToListAsync();

            if (missingStaffProfiles.Count > 0)
            {
                var missingIds = missingStaffProfiles.Select(x => x.StaffId).Distinct().ToList();
                var staffLookup = await _db.Staff.AsNoTracking()
                    .Where(s => missingIds.Contains(s.StaffId))
                    .ToDictionaryAsync(s => s.StaffId);
                var settings = await GetOrCreateSettingsAsync(branchId);
                var useOfficialGrowth = IsFeatureFlagEnabled(settings.UseOfficialGrowthTables, "UseOfficialGrowthTables");

                foreach (var sp in missingStaffProfiles)
                {
                    staffLookup.TryGetValue(sp.StaffId, out var sf);
                    var bmiVal = sp.Bmi ?? PediatricGrowthHelper.ComputeBmi(sp.HeightCm!.Value, sp.WeightKg!.Value);
                    var measDate = sp.UpdatedAt == default ? DateTime.UtcNow : sp.UpdatedAt;
                    var category = PediatricGrowthHelper.ClassifyGrowthReference(
                        bmiVal, sf?.DateOfBirth, sf?.Gender, measDate, true, useOfficialGrowth);
                    _db.HealthMeasurements.Add(new HealthMeasurement
                    {
                        PersonType = "Staff",
                        StaffId = sp.StaffId,
                        HeightCm = sp.HeightCm!.Value,
                        WeightKg = sp.WeightKg!.Value,
                        Bmi = bmiVal,
                        GrowthReferenceCategory = category,
                        MeasurementDate = measDate,
                        RecordedBy = string.IsNullOrWhiteSpace(sp.UpdatedBy) ? (sp.CreatedBy ?? "System") : sp.UpdatedBy,
                        Source = "Staff Profile",
                        BranchId = sp.BranchId ?? branchId,
                        AcademicYearId = GetAcademicYearId(),
                        CreatedAt = measDate
                    });
                }
                await _db.SaveChangesAsync();
            }
        }

        var query = _db.HealthMeasurements.AsNoTracking().AsQueryable();
        if (branchId.HasValue) query = query.Where(m => m.BranchId == branchId.Value);
        if (!string.IsNullOrWhiteSpace(personType)) query = query.Where(m => m.PersonType == personType);
        if (studentId.HasValue) query = query.Where(m => m.StudentId == studentId.Value);
        if (staffId.HasValue) query = query.Where(m => m.StaffId == staffId.Value);
        if (!string.IsNullOrWhiteSpace(healthStatus))
        {
            var hs = healthStatus.Trim().ToLowerInvariant();
            if (hs == "healthy")
                query = query.Where(m => m.GrowthReferenceCategory != null && m.GrowthReferenceCategory.ToLower().Contains("healthy"));
            else if (hs == "unhealthy" || hs == "needs-attention")
                query = query.Where(m => m.GrowthReferenceCategory != null && !m.GrowthReferenceCategory.ToLower().Contains("healthy") && m.GrowthReferenceCategory != "Not Assessed");
        }

        var total = await query.CountAsync();
        var list = await query.OrderByDescending(m => m.MeasurementDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        var sIds = list.Where(m => m.StudentId.HasValue).Select(m => m.StudentId!.Value).Distinct().ToList();
        var stIds = list.Where(m => m.StaffId.HasValue).Select(m => m.StaffId!.Value).Distinct().ToList();

        var studentMap = await _db.Students.AsNoTracking().Where(s => sIds.Contains(s.StudentId))
            .ToDictionaryAsync(s => s.StudentId, s => s.StudentName);
        var staffMap = await _db.Staff.AsNoTracking().Where(s => stIds.Contains(s.StaffId))
            .ToDictionaryAsync(s => s.StaffId, s => $"{s.FirstName} {s.LastName}".Trim());

        var result = list.Select(m => new
        {
            m.Id,
            m.PersonType,
            m.StudentId,
            m.StaffId,
            PersonName = m.PersonType == "Student" && m.StudentId.HasValue
                ? studentMap.GetValueOrDefault(m.StudentId.Value, $"Student #{m.StudentId}")
                : m.StaffId.HasValue ? staffMap.GetValueOrDefault(m.StaffId.Value, $"Staff #{m.StaffId}") : "",
            m.HeightCm,
            m.WeightKg,
            m.Bmi,
            m.GrowthReferenceCategory,
            m.MeasurementDate,
            m.RecordedBy,
            m.Source,
            m.Notes
        });

        var listResult = result.Cast<object>().ToList();
        await LogHealthReadAuditAsync("HEALTH_MEASUREMENTS_LIST", $"filters=[personType={personType ?? "All"},studentId={studentId?.ToString() ?? "All"},staffId={staffId?.ToString() ?? "All"}], page={page}, count={listResult.Count}, total={total}");
        return Ok(new PagedResultDto<object> { Items = listResult, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("measurements")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> RecordMeasurement([FromBody] HealthMeasurementCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        if (dto.HeightCm < 30m || dto.HeightCm > 250m || dto.WeightKg < 2m || dto.WeightKg > 300m)
            return BadRequest(new { message = "Height must be in centimeters (30-250 cm, e.g. 145) and Weight in kilograms (2-300 kg)." });

        var branchId = GetBranchId();
        var ayId = GetAcademicYearId();
        var settings = await GetOrCreateSettingsAsync(branchId);
        var useOfficialGrowth = IsFeatureFlagEnabled(settings.UseOfficialGrowthTables, "UseOfficialGrowthTables");
        var bmi = PediatricGrowthHelper.ComputeBmi(dto.HeightCm, dto.WeightKg);
        var measDate = dto.MeasurementDate ?? DateTime.UtcNow;

        string category;
        if (dto.PersonType == "Student" && dto.StudentId.HasValue)
        {
            var st = await _db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == dto.StudentId.Value && !s.IsDeleted);
            if (st == null) return NotFound(new { message = "Student not found." });
            category = PediatricGrowthHelper.ClassifyGrowthReference(bmi, st.DateOfBirth, st.Gender, measDate, false, useOfficialGrowth);
        }
        else if (dto.PersonType == "Staff" && dto.StaffId.HasValue)
        {
            var sf = await _db.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == dto.StaffId.Value);
            if (sf == null) return NotFound(new { message = "Staff member not found." });
            category = PediatricGrowthHelper.ClassifyGrowthReference(bmi, sf.DateOfBirth, sf.Gender, measDate, true, useOfficialGrowth);

            var sp = await _db.StaffHealthProfiles.FirstOrDefaultAsync(p => p.StaffId == dto.StaffId.Value);
            if (sp != null)
            {
                sp.HeightCm = dto.HeightCm;
                sp.WeightKg = dto.WeightKg;
                sp.Bmi = bmi;
                sp.UpdatedAt = DateTime.UtcNow;
            }
        }
        else
        {
            return BadRequest(new { message = "Valid StudentId or StaffId is required." });
        }

        var recordedByName = await ResolveCurrentUserDisplayNameAsync();
        var entity = new HealthMeasurement
        {
            PersonType = dto.PersonType,
            StudentId = dto.StudentId,
            StaffId = dto.StaffId,
            HeightCm = dto.HeightCm,
            WeightKg = dto.WeightKg,
            Bmi = bmi,
            GrowthReferenceCategory = category,
            MeasurementDate = measDate,
            RecordedBy = recordedByName,
            Source = string.IsNullOrWhiteSpace(dto.Source) ? "Manual" : dto.Source.Trim(),
            Notes = dto.Notes,
            BranchId = branchId,
            AcademicYearId = ayId,
            CreatedAt = DateTime.UtcNow
        };

        _db.HealthMeasurements.Add(entity);
        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("HEALTH_MEASUREMENT_CREATE", $"{dto.PersonType} ID={dto.StudentId ?? dto.StaffId}, BMI={bmi}");

        return Ok(entity);
    }

    #endregion

    #region Infirmary Visits, Medication, First Aid & Referrals

    [HttpGet("visits")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetInfirmaryVisits(
        [FromQuery] string? personType = null,
        [FromQuery] string? category = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = _db.InfirmaryVisits.AsNoTracking().AsQueryable();
        if (branchId.HasValue) query = query.Where(v => v.BranchId == branchId.Value);
        if (!string.IsNullOrWhiteSpace(personType) && personType != "All") query = query.Where(v => v.PersonType == personType);
        if (!string.IsNullOrWhiteSpace(category) && category != "All") query = query.Where(v => v.ComplaintCategory == category);
        if (fromDate.HasValue) query = query.Where(v => v.VisitDateTime >= fromDate.Value.Date);
        if (toDate.HasValue) query = query.Where(v => v.VisitDateTime <= toDate.Value.Date.AddDays(1).AddTicks(-1));

        var total = await query.CountAsync();
        var visits = await query.OrderByDescending(v => v.VisitDateTime)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        var sIds = visits.Where(v => v.StudentId.HasValue).Select(v => v.StudentId!.Value).Distinct().ToList();
        var stIds = visits.Where(v => v.StaffId.HasValue).Select(v => v.StaffId!.Value).Distinct().ToList();
        var visitIds = visits.Select(v => v.Id).ToList();

        var students = await _db.Students.AsNoTracking().Include(s => s.ClassGrade).Include(s => s.ClassSection)
            .Where(s => sIds.Contains(s.StudentId)).ToDictionaryAsync(s => s.StudentId);
        var staffs = await _db.Staff.AsNoTracking().Where(s => stIds.Contains(s.StaffId)).ToDictionaryAsync(s => s.StaffId);
        var meds = await _db.InfirmaryMedicationRecords.AsNoTracking().Where(m => visitIds.Contains(m.VisitId)).ToListAsync();
        var medsByVisit = meds.GroupBy(m => m.VisitId).ToDictionary(g => g.Key, g => g.ToList());

        var result = visits.Select(v =>
        {
            students.TryGetValue(v.StudentId ?? 0, out var st);
            staffs.TryGetValue(v.StaffId ?? 0, out var sf);
            medsByVisit.TryGetValue(v.Id, out var vMeds);
            return new
            {
                v.Id,
                v.VisitCode,
                v.PersonType,
                v.StudentId,
                v.StaffId,
                AdmissionNumber = st?.AdmissionNumber,
                RollNumber = st?.RollNumber,
                EmployeeId = sf?.EmployeeId,
                PatientName = v.PersonType == "Student" ? (st?.StudentName ?? $"Student #{v.StudentId}") : ($"{sf?.FirstName} {sf?.LastName}".Trim()),
                PatientMeta = v.PersonType == "Student"
                    ? $"{st?.ClassGrade?.ClassName} {st?.ClassSection?.SectionName}".Trim()
                    : (sf?.Designation ?? sf?.Department ?? "Staff"),
                v.VisitDateTime,
                v.ComplaintCategory,
                v.Symptoms,
                v.InjuryDetails,
                v.Temperature,
                v.BloodPressure,
                v.Pulse,
                v.OxygenSaturation,
                v.HeightCm,
                v.WeightKg,
                v.AssessmentNotes,
                v.Treatment,
                v.FirstAid,
                v.MedicineAdministered,
                v.ParentContacted,
                v.ParentContactStatus,
                v.DoctorReferralRequired,
                v.VisitOutcome,
                v.DischargeTime,
                v.AttendingMedicalStaff,
                Medications = vMeds ?? new List<InfirmaryMedicationRecord>()
            };
        });

        var visitList = result.Cast<object>().ToList();
        await LogHealthReadAuditAsync("HEALTH_VISITS_LIST", $"filters=[personType={personType ?? "All"},category={category ?? "All"}], page={page}, count={visitList.Count}, total={total}");
        return Ok(new PagedResultDto<object> { Items = visitList, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("visits")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> CreateInfirmaryVisit([FromBody] InfirmaryVisitCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        if (!ModelState.IsValid) return BadRequest(ModelState);
        var branchId = GetBranchId();
        var ayId = GetAcademicYearId();
        var (schoolToday, _, _) = GetSchoolTodayUtcRange();
        var settings = await GetOrCreateSettingsAsync(branchId);
        var allergyCheck = IsFeatureFlagEnabled(settings.AllergyCheckEnabled, "AllergyCheckEnabled");
        var abnormalVitalsCheck = IsFeatureFlagEnabled(settings.AbnormalVitalsCheckEnabled, "AbnormalVitalsCheckEnabled");
        var useOfficialGrowth = IsFeatureFlagEnabled(settings.UseOfficialGrowthTables, "UseOfficialGrowthTables");

        var medNames = new List<string?>();
        if (!string.IsNullOrWhiteSpace(dto.MedicineAdministered)) medNames.Add(dto.MedicineAdministered);
        if (dto.Medications != null) medNames.AddRange(dto.Medications.Select(m => m.MedicineName));

        var allergyConflicts = new List<string>();
        if (allergyCheck && medNames.Count > 0)
        {
            var knownAllergies = await GetKnownAllergiesAsync(dto.PersonType, dto.StudentId, dto.StaffId);
            allergyConflicts = HealthClinicalSafetyService.CheckAllergyConflicts(knownAllergies, medNames);
            if (allergyConflicts.Count > 0 && (!dto.OverrideAllergyWarning || string.IsNullOrWhiteSpace(dto.AllergyOverrideReason)))
            {
                return Conflict(new
                {
                    message = "Allergy conflict detected. Provide an explicit override reason to proceed.",
                    requiresOverride = true,
                    allergyWarnings = allergyConflicts
                });
            }
        }

        InfirmaryVisit? visit = null;
        for (int attempt = 0; attempt < 3; attempt++)
        {
            var visitCode = attempt == 0
                ? await GenerateSafeVisitCodeAsync(branchId, schoolToday.Year)
                : $"INF-{schoolToday.Year}-{Guid.NewGuid().ToString("N").Substring(0, 6).ToUpperInvariant()}";

            try
            {
                await ExecuteInTransactionAsync(async () =>
                {
                    visit = new InfirmaryVisit
                    {
                        VisitCode = visitCode,
                        PersonType = dto.PersonType,
                        StudentId = dto.StudentId,
                        StaffId = dto.StaffId,
                        VisitDateTime = dto.VisitDateTime ?? DateTime.UtcNow,
                        ComplaintCategory = dto.ComplaintCategory,
                        Symptoms = dto.Symptoms,
                        InjuryDetails = dto.InjuryDetails,
                        Temperature = dto.Temperature ?? (dto.TemperatureC.HasValue ? $"{dto.TemperatureC.Value} C" : null),
                        TemperatureC = dto.TemperatureC,
                        BloodPressure = dto.BloodPressure ?? (dto.Systolic.HasValue && dto.Diastolic.HasValue ? $"{dto.Systolic.Value}/{dto.Diastolic.Value}" : null),
                        Systolic = dto.Systolic,
                        Diastolic = dto.Diastolic,
                        Pulse = dto.Pulse ?? dto.PulseBpm?.ToString(),
                        PulseBpm = dto.PulseBpm,
                        OxygenSaturation = dto.OxygenSaturation ?? (dto.Spo2.HasValue ? $"{dto.Spo2.Value}%" : null),
                        Spo2 = dto.Spo2,
                        HeightCm = dto.HeightCm,
                        WeightKg = dto.WeightKg,
                        AssessmentNotes = dto.AssessmentNotes,
                        Treatment = dto.Treatment,
                        FirstAid = dto.FirstAid,
                        MedicineAdministered = dto.MedicineAdministered,
                        ParentContacted = dto.ParentContacted,
                        ParentContactStatus = dto.ParentContactStatus ?? (dto.ParentContacted ? "Contacted" : "Pending"),
                        DoctorReferralRequired = dto.DoctorReferralRequired,
                        VisitOutcome = dto.VisitOutcome ?? "Returned to Class",
                        DischargeTime = dto.DischargeTime,
                        AttendingMedicalStaff = GetUserName(),
                        AttendingUserId = GetUserId(),
                        BranchId = branchId,
                        AcademicYearId = ayId,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    };

                    _db.InfirmaryVisits.Add(visit);
                    await _db.SaveChangesAsync();

                    if (dto.Medications != null && dto.Medications.Count > 0)
                    {
                        foreach (var m in dto.Medications.Where(x => !string.IsNullOrWhiteSpace(x.MedicineName)))
                        {
                            _db.InfirmaryMedicationRecords.Add(new InfirmaryMedicationRecord
                            {
                                VisitId = visit.Id,
                                MedicineName = m.MedicineName,
                                Dosage = m.Dosage,
                                Route = m.Route,
                                Frequency = m.Frequency,
                                AdministeredAt = DateTime.UtcNow,
                                AdministeredBy = GetUserName(),
                                Notes = m.Notes,
                                BranchId = branchId,
                                AllergyWarningShown = allergyConflicts.Count > 0,
                                AllergyOverrideReason = allergyConflicts.Count > 0 ? dto.AllergyOverrideReason : null,
                                AllergyOverrideBy = allergyConflicts.Count > 0 ? GetUserName() : null
                            });
                        }
                        await _db.SaveChangesAsync();
                    }

                    // Auto-record measurement if height and weight were taken during visit
                    if (dto.HeightCm.HasValue && dto.WeightKg.HasValue && dto.HeightCm > 0 && dto.WeightKg > 0)
                    {
                        var bmi = PediatricGrowthHelper.ComputeBmi(dto.HeightCm.Value, dto.WeightKg.Value);
                        DateTime? dob = null;
                        string? gender = null;
                        if (dto.PersonType == "Student" && dto.StudentId.HasValue)
                        {
                            var st = await _db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == dto.StudentId.Value);
                            dob = st?.DateOfBirth;
                            gender = st?.Gender;
                        }
                        _db.HealthMeasurements.Add(new HealthMeasurement
                        {
                            PersonType = dto.PersonType,
                            StudentId = dto.StudentId,
                            StaffId = dto.StaffId,
                            HeightCm = dto.HeightCm.Value,
                            WeightKg = dto.WeightKg.Value,
                            Bmi = bmi,
                            GrowthReferenceCategory = PediatricGrowthHelper.ClassifyGrowthReference(bmi, dob, gender, visit.VisitDateTime, dto.PersonType == "Staff", useOfficialGrowth),
                            MeasurementDate = visit.VisitDateTime,
                            RecordedBy = GetUserName(),
                            Source = "Infirmary",
                            BranchId = branchId,
                            AcademicYearId = ayId
                        });
                        await _db.SaveChangesAsync();
                    }

                    // Auto-notify linked parent for student visit (deduplicated)
                    if (dto.PersonType == "Student" && dto.StudentId.HasValue && dto.AutoNotifyParent)
                    {
                        var settings = await GetOrCreateSettingsAsync(branchId);
                        if (settings.NotifyParentOnInfirmaryVisit)
                        {
                            await SendParentVisitNotificationInternalAsync(visit, null, "InApp");
                        }
                    }
                });
                break;
            }
            catch (DbUpdateException) when (attempt < 2)
            {
                _db.ChangeTracker.Clear();
            }
        }

        if (allergyConflicts.Count > 0)
        {
            await LogHealthAuditAsync("HEALTH_ALLERGY_OVERRIDE", $"Visit={visit!.VisitCode}; Reason={dto.AllergyOverrideReason}");
        }

        var abnormalAlerts = new List<string>();
        if (abnormalVitalsCheck)
        {
            var ageYears = await ResolvePersonAgeYearsAsync(dto.PersonType, dto.StudentId, dto.StaffId);
            abnormalAlerts = HealthClinicalSafetyService.EvaluateAbnormalVitals(
                ageYears, dto.TemperatureC, dto.Systolic, dto.Diastolic, dto.PulseBpm, dto.Spo2, settings.VitalThresholdsJson);
        }

        await LogHealthAuditAsync("INFIRMARY_VISIT_CREATE", $"Created visit {visit!.VisitCode} for {visit.PersonType} ID={visit.StudentId ?? visit.StaffId}");
        return Ok(new InfirmaryVisitResponseDto
        {
            Id = visit.Id,
            VisitCode = visit.VisitCode,
            PersonType = visit.PersonType,
            StudentId = visit.StudentId,
            StaffId = visit.StaffId,
            VisitDateTime = visit.VisitDateTime,
            ComplaintCategory = visit.ComplaintCategory,
            Symptoms = visit.Symptoms,
            InjuryDetails = visit.InjuryDetails,
            Temperature = visit.Temperature,
            TemperatureC = visit.TemperatureC,
            BloodPressure = visit.BloodPressure,
            Systolic = visit.Systolic,
            Diastolic = visit.Diastolic,
            Pulse = visit.Pulse,
            PulseBpm = visit.PulseBpm,
            OxygenSaturation = visit.OxygenSaturation,
            Spo2 = visit.Spo2,
            HeightCm = visit.HeightCm,
            WeightKg = visit.WeightKg,
            AssessmentNotes = visit.AssessmentNotes,
            Treatment = visit.Treatment,
            FirstAid = visit.FirstAid,
            MedicineAdministered = visit.MedicineAdministered,
            ParentContacted = visit.ParentContacted,
            ParentContactStatus = visit.ParentContactStatus,
            DoctorReferralRequired = visit.DoctorReferralRequired,
            VisitOutcome = visit.VisitOutcome,
            DischargeTime = visit.DischargeTime,
            AttendingMedicalStaff = visit.AttendingMedicalStaff,
            AbnormalVitalsAlerts = abnormalAlerts,
            PromptReferToDoctor = abnormalAlerts.Count > 0
        });
    }

    [HttpGet("medications")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetMedicationRecords([FromQuery] int page = 1, [FromQuery] int pageSize = 25)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _db.InfirmaryMedicationRecords.AsNoTracking().AsQueryable();
        if (branchId.HasValue) q = q.Where(m => m.BranchId == branchId.Value);
        var total = await q.CountAsync();
        var list = await q.OrderByDescending(m => m.AdministeredAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        await LogHealthReadAuditAsync("HEALTH_MEDICATIONS_LIST", $"page={page}, count={list.Count}, total={total}");
        return Ok(new PagedResultDto<InfirmaryMedicationRecord> { Items = list, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("medications")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> AddMedicationRecord([FromBody] MedicationAdminCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var settings = await GetOrCreateSettingsAsync(branchId);
        var allergyCheck = IsFeatureFlagEnabled(settings.AllergyCheckEnabled, "AllergyCheckEnabled");

        var visit = await _db.InfirmaryVisits.AsNoTracking().FirstOrDefaultAsync(v => v.Id == dto.VisitId);
        if (visit == null) return NotFound(new { message = "Infirmary visit not found." });

        var allergyConflicts = new List<string>();
        if (allergyCheck)
        {
            var knownAllergies = await GetKnownAllergiesAsync(visit.PersonType, visit.StudentId, visit.StaffId);
            allergyConflicts = HealthClinicalSafetyService.CheckAllergyConflicts(knownAllergies, new[] { dto.MedicineName });
            if (allergyConflicts.Count > 0 && (!dto.OverrideAllergyWarning || string.IsNullOrWhiteSpace(dto.AllergyOverrideReason)))
            {
                return Conflict(new
                {
                    message = "Allergy conflict detected. Provide an explicit override reason to proceed.",
                    requiresOverride = true,
                    allergyWarnings = allergyConflicts
                });
            }
        }

        var rec = new InfirmaryMedicationRecord
        {
            VisitId = dto.VisitId,
            MedicineName = dto.MedicineName,
            Dosage = dto.Dosage,
            Route = dto.Route,
            Frequency = dto.Frequency,
            AdministeredAt = DateTime.UtcNow,
            AdministeredBy = GetUserName(),
            Notes = dto.Notes,
            BranchId = branchId,
            AllergyWarningShown = allergyConflicts.Count > 0,
            AllergyOverrideReason = allergyConflicts.Count > 0 ? dto.AllergyOverrideReason : null,
            AllergyOverrideBy = allergyConflicts.Count > 0 ? GetUserName() : null
        };
        _db.InfirmaryMedicationRecords.Add(rec);
        await _db.SaveChangesAsync();
        if (allergyConflicts.Count > 0)
            await LogHealthAuditAsync("HEALTH_ALLERGY_OVERRIDE", $"Medication={dto.MedicineName}; VisitId={dto.VisitId}; Reason={dto.AllergyOverrideReason}");
        return Ok(rec);
    }

    [HttpGet("referrals")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetReferrals([FromQuery] int page = 1, [FromQuery] int pageSize = 25)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _db.InfirmaryReferrals.AsNoTracking().AsQueryable();
        if (branchId.HasValue) q = q.Where(r => r.BranchId == branchId.Value);
        var total = await q.CountAsync();
        var list = await q.OrderByDescending(r => r.ReferralDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        await LogHealthReadAuditAsync("HEALTH_REFERRALS_LIST", $"page={page}, count={list.Count}, total={total}");
        return Ok(new PagedResultDto<InfirmaryReferral> { Items = list, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("referrals")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> CreateReferral([FromBody] InfirmaryReferralCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var ayId = GetAcademicYearId();

        var entity = new InfirmaryReferral
        {
            VisitId = dto.VisitId,
            PersonType = dto.PersonType,
            StudentId = dto.StudentId,
            StaffId = dto.StaffId,
            ReferredToHospital = dto.ReferredToHospital,
            DoctorName = dto.DoctorName,
            Reason = dto.Reason,
            Urgency = dto.Urgency,
            ReferralDate = dto.ReferralDate ?? DateTime.UtcNow,
            Status = dto.Status ?? "Pending",
            FollowUpNotes = dto.FollowUpNotes,
            BranchId = branchId,
            AcademicYearId = ayId
        };
        _db.InfirmaryReferrals.Add(entity);
        await _db.SaveChangesAsync();

        if (dto.PersonType == "Student" && dto.StudentId.HasValue)
        {
            await CreateDeduplicatedNotificationAsync(
                dto.StudentId.Value,
                null,
                dto.VisitId,
                null,
                null,
                "MedicalReferral",
                "InApp",
                "Medical Referral Issued",
                $"Student referred to {dto.ReferredToHospital} ({dto.Urgency}). Reason: {dto.Reason}",
                $"REFERRAL:{entity.Id}");
        }

        await LogHealthAuditAsync("MEDICAL_REFERRAL_CREATE", $"Referral #{entity.Id} to {entity.ReferredToHospital}");
        return Ok(entity);
    }

    #endregion

    #region Prescriptions & Protected Medical Documents

    [HttpGet("prescriptions")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetPrescriptions(
        [FromQuery] int? studentId = null,
        [FromQuery] int? staffId = null,
        [FromQuery] string? healthStatus = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        var branchId = GetBranchId();
        var role = GetUserRole();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var q = _db.MedicalPrescriptions.AsNoTracking().Include(p => p.Items).AsQueryable();
        if (branchId.HasValue) q = q.Where(p => p.BranchId == branchId.Value);

        if (!IsHealthAdminOrPrincipal())
        {
            if (role == RoleHelper.Student)
            {
                var ownId = await ResolveCurrentStudentIdAsync();
                if (!ownId.HasValue) return Ok(new PagedResultDto<MedicalPrescription> { Page = page, PageSize = pageSize });
                q = q.Where(p => p.PersonType == "Student" && p.StudentId == ownId.Value);
            }
            else if (role == RoleHelper.Parent)
            {
                var wardIds = await ResolveParentStudentIdsAsync();
                q = q.Where(p => p.PersonType == "Student" && p.StudentId.HasValue && wardIds.Contains(p.StudentId.Value));
            }
            else
            {
                var ownStaffId = await ResolveCurrentStaffIdAsync();
                if (!ownStaffId.HasValue) return Ok(new PagedResultDto<MedicalPrescription> { Page = page, PageSize = pageSize });
                q = q.Where(p => p.PersonType == "Staff" && p.StaffId == ownStaffId.Value);
            }
        }
        else
        {
            if (studentId.HasValue) q = q.Where(p => p.PersonType == "Student" && p.StudentId == studentId.Value);
            if (staffId.HasValue) q = q.Where(p => p.PersonType == "Staff" && p.StaffId == staffId.Value);
        }

        var total = await q.CountAsync();
        var list = await q.OrderByDescending(p => p.PrescriptionDate).ThenByDescending(p => p.Version)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        await LogHealthAuditAsync("PRESCRIPTION_LIST_VIEW", $"page={page}, count={list.Count}, total={total}");
        return Ok(new PagedResultDto<MedicalPrescription> { Items = list, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("prescriptions")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> CreatePrescription([FromBody] PrescriptionCreateDto dto)
    {
        // Only qualified doctors or medical personnel (Doctor, Nurse, Medical Staff) can prescribe
        if (!CanPrescribe())
        {
            return StatusCode(403, new { message = "Only authorized doctors or qualified medical personnel can record or upload prescriptions." });
        }

        var branchId = GetBranchId();
        var ayId = GetAcademicYearId();
        var (schoolToday, _, _) = GetSchoolTodayUtcRange();
        var settings = await GetOrCreateSettingsAsync(branchId);
        var allergyCheck = IsFeatureFlagEnabled(settings.AllergyCheckEnabled, "AllergyCheckEnabled");

        var allergyConflicts = new List<string>();
        if (allergyCheck && dto.Items.Count > 0)
        {
            var knownAllergies = await GetKnownAllergiesAsync(dto.PersonType, dto.StudentId, dto.StaffId);
            allergyConflicts = HealthClinicalSafetyService.CheckAllergyConflicts(knownAllergies, dto.Items.Select(i => i.MedicineName));
            if (allergyConflicts.Count > 0 && (!dto.OverrideAllergyWarning || string.IsNullOrWhiteSpace(dto.AllergyOverrideReason)))
            {
                return Conflict(new
                {
                    message = "Allergy conflict detected in prescription. Provide an explicit override reason to proceed.",
                    requiresOverride = true,
                    allergyWarnings = allergyConflicts
                });
            }
        }

        var version = 1;
        if (dto.ParentPrescriptionId.HasValue)
        {
            var prevMax = await _db.MedicalPrescriptions
                .Where(p => p.Id == dto.ParentPrescriptionId.Value || p.ParentPrescriptionId == dto.ParentPrescriptionId.Value)
                .MaxAsync(p => (int?)p.Version) ?? 1;
            version = prevMax + 1;
        }

        MedicalPrescription? rx = null;
        for (int attempt = 0; attempt < 3; attempt++)
        {
            var rxCode = attempt == 0
                ? await GenerateSafePrescriptionCodeAsync(branchId, schoolToday.Year)
                : $"RX-{schoolToday.Year}-{Guid.NewGuid().ToString("N").Substring(0, 6).ToUpperInvariant()}";

            try
            {
                await ExecuteInTransactionAsync(async () =>
                {
                    rx = new MedicalPrescription
                    {
                        PrescriptionCode = rxCode,
                        PersonType = dto.PersonType,
                        StudentId = dto.StudentId,
                        StaffId = dto.StaffId,
                        RelatedVisitId = dto.RelatedVisitId,
                        DoctorName = string.IsNullOrWhiteSpace(dto.DoctorName) ? GetUserName() : dto.DoctorName,
                        DoctorRegistrationNo = dto.DoctorRegistrationNo,
                        PrescriptionDate = dto.PrescriptionDate ?? DateTime.UtcNow,
                        Diagnosis = dto.Diagnosis,
                        DocumentUrl = dto.DocumentUrl,
                        DocumentName = dto.DocumentName,
                        Version = version,
                        ParentPrescriptionId = dto.ParentPrescriptionId,
                        FollowUpDate = dto.FollowUpDate,
                        CreatedByUserId = GetUserId(),
                        CreatedByName = GetUserName(),
                        CreatedByRole = GetUserRole(),
                        ModifiedByUserId = GetUserId(),
                        ModifiedByName = GetUserName(),
                        BranchId = branchId,
                        AcademicYearId = ayId,
                        AllergyWarningShown = allergyConflicts.Count > 0,
                        AllergyOverrideReason = allergyConflicts.Count > 0 ? dto.AllergyOverrideReason : null,
                        AllergyOverrideBy = allergyConflicts.Count > 0 ? GetUserName() : null,
                        Items = dto.Items.Select(i => new MedicalPrescriptionItem
                        {
                            MedicineName = i.MedicineName,
                            Dosage = i.Dosage,
                            Route = i.Route,
                            Frequency = i.Frequency,
                            Duration = i.Duration,
                            Instructions = i.Instructions
                        }).ToList()
                    };

                    _db.MedicalPrescriptions.Add(rx);
                    await _db.SaveChangesAsync();

                    if (rx.FollowUpDate.HasValue)
                    {
                        _db.HealthFollowUpAppointments.Add(new HealthFollowUpAppointment
                        {
                            PersonType = rx.PersonType,
                            StudentId = rx.StudentId,
                            StaffId = rx.StaffId,
                            RelatedVisitId = rx.RelatedVisitId,
                            RelatedPrescriptionId = rx.Id,
                            ScheduledDate = rx.FollowUpDate.Value,
                            Reason = $"Prescription Follow-Up ({rx.PrescriptionCode})",
                            AssignedDoctor = rx.DoctorName,
                            Status = "Scheduled",
                            BranchId = branchId
                        });
                        await _db.SaveChangesAsync();
                    }

                    if (rx.PersonType == "Student" && rx.StudentId.HasValue)
                    {
                        await CreateDeduplicatedNotificationAsync(
                            rx.StudentId.Value,
                            null,
                            rx.RelatedVisitId,
                            null,
                            rx.Id,
                            "PrescriptionUploaded",
                            "InApp",
                            "New Prescription Recorded",
                            $"{rx.DoctorName} recorded prescription {rx.PrescriptionCode}.",
                            $"RX:{rx.Id}:v{rx.Version}");
                    }
                });
                break;
            }
            catch (DbUpdateException) when (attempt < 2)
            {
                _db.ChangeTracker.Clear();
            }
        }

        await LogHealthAuditAsync("PRESCRIPTION_CREATE", $"Created {rx!.PrescriptionCode} (v{rx.Version}) for {rx.PersonType} ID={rx.StudentId ?? rx.StaffId}");
        return Ok(rx);
    }

    [HttpGet("documents")]
    [RequirePermission("health.clinical.checkups_docs.view")]
    public async Task<IActionResult> GetMedicalDocuments(
        [FromQuery] int? studentId = null,
        [FromQuery] int? staffId = null,
        [FromQuery] string? healthStatus = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        var branchId = GetBranchId();
        var role = GetUserRole();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var q = _db.MedicalDocuments.AsNoTracking().AsQueryable();
        if (branchId.HasValue) q = q.Where(d => d.BranchId == branchId.Value);

        if (!IsHealthAdminOrPrincipal())
        {
            if (role == RoleHelper.Student)
            {
                var ownId = await ResolveCurrentStudentIdAsync();
                if (!ownId.HasValue) return Ok(new PagedResultDto<MedicalDocumentResponseDto> { Page = page, PageSize = pageSize });
                q = q.Where(d => d.PersonType == "Student" && d.StudentId == ownId.Value);
            }
            else if (role == RoleHelper.Parent)
            {
                var wardIds = await ResolveParentStudentIdsAsync();
                q = q.Where(d => d.PersonType == "Student" && d.StudentId.HasValue && wardIds.Contains(d.StudentId.Value));
            }
            else
            {
                var ownStaffId = await ResolveCurrentStaffIdAsync();
                if (!ownStaffId.HasValue) return Ok(new PagedResultDto<MedicalDocumentResponseDto> { Page = page, PageSize = pageSize });
                q = q.Where(d => d.PersonType == "Staff" && d.StaffId == ownStaffId.Value);
            }
        }
        else
        {
            if (studentId.HasValue) q = q.Where(d => d.PersonType == "Student" && d.StudentId == studentId.Value);
            if (staffId.HasValue) q = q.Where(d => d.PersonType == "Staff" && d.StaffId == staffId.Value);
        }

        var total = await q.CountAsync();
        var docs = (await q.OrderByDescending(d => d.UploadedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync())
            .Select(ToDocumentDto)
            .ToList();
        await LogHealthReadAuditAsync("HEALTH_DOCUMENTS_LIST", $"filters=[studentId={studentId?.ToString() ?? "All"},staffId={staffId?.ToString() ?? "All"}], page={page}, count={docs.Count}, total={total}");
        return Ok(new PagedResultDto<MedicalDocumentResponseDto> { Items = docs, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("documents/upload")]
    [Consumes("multipart/form-data")]
    [RequirePermission("health.clinical.checkups_docs.create")]
    public async Task<IActionResult> UploadMedicalDocument(
        IFormFile file,
        [FromForm] string personType = "Student",
        [FromForm] int? studentId = null,
        [FromForm] int? staffId = null,
        [FromForm] int? relatedVisitId = null,
        [FromForm] int? relatedPrescriptionId = null,
        [FromForm] string documentType = "Medical Report",
        [FromForm] string title = "Medical Document")
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        if (file == null || file.Length == 0) return BadRequest(new { message = "File is required." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var maxBytes = _config?.GetValue<long?>("HealthStorage:MaxFileSizeBytes") ?? (10 * 1024 * 1024);

        var headerBytes = new byte[12];
        int bytesRead;
        using (var peekStream = file.OpenReadStream())
        {
            bytesRead = await peekStream.ReadAsync(headerBytes, 0, headerBytes.Length);
        }

        var (isValid, canonicalContentType, validationError) = MedicalFileValidator.ValidateSignature(
            headerBytes, bytesRead, ext, file.Length, maxBytes);
        if (!isValid || canonicalContentType == null)
            return BadRequest(new { message = validationError ?? "Invalid medical document file." });

        string safeName;
        using (var uploadStream = file.OpenReadStream())
        {
            safeName = await _fileStorage.SaveAsync(uploadStream, ext, canonicalContentType);
        }

        var branchId = GetBranchId();
        var doc = new MedicalDocument
        {
            PersonType = personType,
            StudentId = studentId,
            StaffId = staffId,
            RelatedVisitId = relatedVisitId,
            RelatedPrescriptionId = relatedPrescriptionId,
            DocumentType = documentType,
            Title = string.IsNullOrWhiteSpace(title) ? Path.GetFileName(file.FileName) : title,
            FileUrl = $"/api/health/documents/file/{safeName}",
            FileName = Path.GetFileName(file.FileName),
            StoredFileName = safeName,
            ContentType = canonicalContentType,
            FileSizeBytes = file.Length,
            IsConfidential = true,
            UploadedByUserId = GetUserId(),
            UploadedByName = GetUserName(),
            BranchId = branchId,
            UploadedAt = DateTime.UtcNow
        };

        _db.MedicalDocuments.Add(doc);
        await _db.SaveChangesAsync();

        // Update FileUrl with protected ID download route
        doc.FileUrl = $"/api/health/documents/{doc.Id}/download";
        await _db.SaveChangesAsync();

        if (personType == "Student" && studentId.HasValue)
        {
            await CreateDeduplicatedNotificationAsync(
                studentId.Value,
                null,
                relatedVisitId,
                null,
                relatedPrescriptionId,
                "DocumentUploaded",
                "InApp",
                "Medical Document Uploaded",
                $"New {documentType} uploaded: {doc.Title}",
                $"DOC:{doc.Id}");
        }

        await LogHealthAuditAsync("MEDICAL_DOCUMENT_UPLOAD", $"Uploaded {doc.Title} (DocId={doc.Id})");
        return Ok(ToDocumentDto(doc));
    }

    [HttpGet("documents/{id:int}/download")]
    [RequirePermission("health.clinical.checkups_docs.view")]
    public async Task<IActionResult> DownloadMedicalDocument(int id)
    {
        var doc = await _db.MedicalDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id);
        if (doc == null) return NotFound();

        var allowed = doc.PersonType == "Student" && doc.StudentId.HasValue
            ? await CanAccessStudentAsync(doc.StudentId.Value)
            : doc.StaffId.HasValue && await CanAccessStaffAsync(doc.StaffId.Value);

        if (!allowed) return Forbid();

        var storedKey = !string.IsNullOrWhiteSpace(doc.StoredFileName)
            ? doc.StoredFileName
            : Path.GetFileName(doc.FileUrl);
        if (string.IsNullOrWhiteSpace(storedKey) || storedKey.Equals("download", StringComparison.OrdinalIgnoreCase))
            return NotFound(new { message = "Stored document file not found." });

        var safeStoredKey = Path.GetFileName(storedKey);
        var stream = await _fileStorage.OpenReadAsync(safeStoredKey);
        if (stream == null)
            return NotFound(new { message = "Stored document file not found." });

        await LogHealthAuditAsync("MEDICAL_DOCUMENT_DOWNLOAD", $"Downloaded DocId={id}, PersonType={doc.PersonType}, PersonId={doc.StudentId ?? doc.StaffId}");
        return File(stream, doc.ContentType ?? "application/octet-stream", doc.FileName ?? $"document-{id}");
    }

    #endregion

    #region Periodic Health Checkup Scheduler & Results

    [HttpGet("checkups/schedules")]
    [RequirePermission("health.clinical.checkups_docs.view")]
    public async Task<IActionResult> GetCheckupSchedules()
    {
        var branchId = GetBranchId();
        var q = _db.HealthCheckupSchedules.AsNoTracking().AsQueryable();
        if (branchId.HasValue) q = q.Where(s => s.BranchId == branchId.Value);

        var schedules = await q.OrderByDescending(s => s.ScheduledDate).ToListAsync();
        var results = await _db.HealthCheckupResults.AsNoTracking()
            .Where(r => !branchId.HasValue || r.BranchId == branchId.Value)
            .ToListAsync();
        var consents = await _db.HealthCheckupConsents.AsNoTracking()
            .Where(c => !branchId.HasValue || c.BranchId == branchId.Value)
            .ToListAsync();

        var studentCount = await _db.Students.CountAsync(s => !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value));

        var payload = schedules.Select(s =>
        {
            var sResults = results.Where(r => r.ScheduleId == s.Id).ToList();
            var completed = sResults.Count(r => r.Status == "Completed");
            var missed = sResults.Count(r => r.Status == "Missed");
            var pendingConsent = s.RequiresParentConsent
                ? Math.Max(0, studentCount - consents.Count(c => c.ScheduleId == s.Id && c.ConsentStatus == "Approved"))
                : 0;
            var isOverdue = s.Status != "Completed" && s.Status != "Cancelled" && s.ScheduledDate.Date < DateTime.UtcNow.Date;
            return new
            {
                s.Id,
                s.ExaminationName,
                s.Description,
                s.ExaminationType,
                s.TargetClasses,
                s.TargetAudience,
                s.FrequencyType,
                s.CustomIntervalDays,
                s.ScheduledDate,
                s.StartDate,
                s.EndDate,
                s.AssignedMedicalStaff,
                s.Location,
                s.RequiresParentConsent,
                s.NotifyParents,
                s.Status,
                s.NextAutoGenerateDate,
                TotalApplicable = studentCount,
                CompletedCount = completed,
                MissedCount = missed,
                PendingConsentCount = pendingConsent,
                DueCount = Math.Max(0, studentCount - completed - missed),
                IsOverdue = isOverdue
            };
        });

        var scheduleList = payload.ToList();
        await LogHealthReadAuditAsync("HEALTH_CHECKUP_SCHEDULES_LIST", $"count={scheduleList.Count}");
        return Ok(scheduleList);
    }

    [HttpPost("checkups/schedules")]
    [RequirePermission("health.clinical.checkups_docs.create")]
    public async Task<IActionResult> CreateCheckupSchedule([FromBody] CheckupScheduleCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var ayId = GetAcademicYearId();

        DateTime? nextAuto = dto.FrequencyType switch
        {
            "Quarterly" => dto.ScheduledDate.AddMonths(3),
            "SemiAnnual" => dto.ScheduledDate.AddMonths(6),
            "Annual" => dto.ScheduledDate.AddYears(1),
            "CustomDays" when dto.CustomIntervalDays.HasValue && dto.CustomIntervalDays.Value > 0
                => dto.ScheduledDate.AddDays(dto.CustomIntervalDays.Value),
            _ => null
        };

        var sched = new HealthCheckupSchedule
        {
            ExaminationName = dto.ExaminationName,
            Description = dto.Description,
            ExaminationType = dto.ExaminationType,
            TargetClasses = string.IsNullOrWhiteSpace(dto.TargetClasses) ? "ALL" : dto.TargetClasses,
            TargetAudience = dto.TargetAudience,
            FrequencyType = dto.FrequencyType,
            CustomIntervalDays = dto.CustomIntervalDays,
            ScheduledDate = dto.ScheduledDate,
            StartDate = dto.StartDate ?? dto.ScheduledDate,
            EndDate = dto.EndDate,
            AssignedMedicalStaff = dto.AssignedMedicalStaff ?? GetUserName(),
            Location = dto.Location ?? "School Health Infirmary",
            RequiresParentConsent = dto.RequiresParentConsent,
            NotifyParents = dto.NotifyParents,
            Status = "Scheduled",
            NextAutoGenerateDate = nextAuto,
            BranchId = branchId,
            AcademicYearId = ayId
        };

        _db.HealthCheckupSchedules.Add(sched);
        await _db.SaveChangesAsync();

        if (sched.NotifyParents && sched.TargetAudience != "Staff")
        {
            var students = await _db.Students.AsNoTracking()
                .Where(s => !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value))
                .Select(s => s.StudentId)
                .Take(200)
                .ToListAsync();

            foreach (var sid in students)
            {
                await CreateDeduplicatedNotificationAsync(
                    sid,
                    null,
                    null,
                    sched.Id,
                    null,
                    "UpcomingCheckup",
                    "InApp",
                    $"Upcoming Health Checkup: {sched.ExaminationName}",
                    $"Scheduled on {sched.ScheduledDate:dd MMM yyyy} at {sched.Location}.",
                    $"CHECKUP:{sched.Id}:S:{sid}");
            }
        }

        await LogHealthAuditAsync("CHECKUP_SCHEDULE_CREATE", $"Created schedule '{sched.ExaminationName}' ({sched.FrequencyType})");
        return Ok(sched);
    }

    [HttpPut("checkups/schedules/{id:int}")]
    [RequirePermission("health.clinical.checkups_docs.edit")]
    public async Task<IActionResult> UpdateCheckupSchedule(int id, [FromBody] CheckupScheduleCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var sched = await _db.HealthCheckupSchedules.FirstOrDefaultAsync(s => s.Id == id);
        if (sched == null) return NotFound();

        DateTime? nextAuto = dto.FrequencyType switch
        {
            "Quarterly" => dto.ScheduledDate.AddMonths(3),
            "SemiAnnual" => dto.ScheduledDate.AddMonths(6),
            "Annual" => dto.ScheduledDate.AddYears(1),
            "CustomDays" when dto.CustomIntervalDays.HasValue && dto.CustomIntervalDays.Value > 0
                => dto.ScheduledDate.AddDays(dto.CustomIntervalDays.Value),
            _ => null
        };

        sched.ExaminationName = dto.ExaminationName;
        sched.Description = dto.Description;
        sched.ExaminationType = dto.ExaminationType;
        sched.TargetClasses = string.IsNullOrWhiteSpace(dto.TargetClasses) ? "ALL" : dto.TargetClasses;
        sched.TargetAudience = dto.TargetAudience;
        sched.FrequencyType = dto.FrequencyType;
        sched.CustomIntervalDays = dto.CustomIntervalDays;
        sched.ScheduledDate = dto.ScheduledDate;
        sched.StartDate = dto.StartDate ?? dto.ScheduledDate;
        sched.EndDate = dto.EndDate;
        sched.Location = string.IsNullOrWhiteSpace(dto.Location) ? sched.Location : dto.Location;
        sched.RequiresParentConsent = dto.RequiresParentConsent;
        sched.NotifyParents = dto.NotifyParents;
        sched.NextAutoGenerateDate = nextAuto;
        sched.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("CHECKUP_SCHEDULE_UPDATE", $"Updated schedule #{id} '{sched.ExaminationName}' ({sched.ScheduledDate:yyyy-MM-dd})");
        return Ok(sched);
    }

    [HttpDelete("checkups/schedules/{id:int}")]
    [RequirePermission("health.clinical.checkups_docs.delete")]
    public async Task<IActionResult> DeleteCheckupSchedule(int id)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var sched = await _db.HealthCheckupSchedules.FirstOrDefaultAsync(s => s.Id == id);
        if (sched == null) return NotFound();

        var consents = await _db.HealthCheckupConsents.Where(c => c.ScheduleId == id).ToListAsync();
        if (consents.Count > 0) _db.HealthCheckupConsents.RemoveRange(consents);

        var results = await _db.HealthCheckupResults.Where(r => r.ScheduleId == id).ToListAsync();
        if (results.Count > 0) _db.HealthCheckupResults.RemoveRange(results);

        _db.HealthCheckupSchedules.Remove(sched);
        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("CHECKUP_SCHEDULE_DELETE", $"Deleted schedule #{id} '{sched.ExaminationName}'");
        return Ok(new { deleted = true, id });
    }

    [HttpPost("checkups/generate-upcoming")]
    [RequirePermission("health.clinical.checkups_docs.create")]
    public async Task<IActionResult> GenerateUpcomingSchedules()
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var today = DateTime.UtcNow.Date;

        var recurring = await _db.HealthCheckupSchedules
            .Where(s => (!branchId.HasValue || s.BranchId == branchId.Value)
                        && s.FrequencyType != "OneTime"
                        && s.NextAutoGenerateDate.HasValue
                        && s.NextAutoGenerateDate.Value.Date <= today.AddDays(30))
            .ToListAsync();

        var created = new List<HealthCheckupSchedule>();
        foreach (var s in recurring)
        {
            var nextDate = s.NextAutoGenerateDate!.Value;
            var exists = await _db.HealthCheckupSchedules.AnyAsync(x =>
                x.ExaminationName == s.ExaminationName && x.ScheduledDate.Date == nextDate.Date && x.BranchId == s.BranchId);
            if (exists) continue;

            DateTime? following = s.FrequencyType switch
            {
                "Quarterly" => nextDate.AddMonths(3),
                "SemiAnnual" => nextDate.AddMonths(6),
                "Annual" => nextDate.AddYears(1),
                "CustomDays" when s.CustomIntervalDays.HasValue && s.CustomIntervalDays.Value > 0
                    => nextDate.AddDays(s.CustomIntervalDays.Value),
                _ => null
            };

            var child = new HealthCheckupSchedule
            {
                ExaminationName = s.ExaminationName,
                Description = s.Description,
                ExaminationType = s.ExaminationType,
                TargetClasses = s.TargetClasses,
                TargetAudience = s.TargetAudience,
                FrequencyType = s.FrequencyType,
                CustomIntervalDays = s.CustomIntervalDays,
                ScheduledDate = nextDate,
                StartDate = nextDate,
                AssignedMedicalStaff = s.AssignedMedicalStaff,
                Location = s.Location,
                RequiresParentConsent = s.RequiresParentConsent,
                NotifyParents = s.NotifyParents,
                Status = "Scheduled",
                NextAutoGenerateDate = following,
                BranchId = s.BranchId,
                AcademicYearId = s.AcademicYearId
            };
            _db.HealthCheckupSchedules.Add(child);
            s.NextAutoGenerateDate = following;
            created.Add(child);
        }

        await _db.SaveChangesAsync();
        return Ok(new { generatedCount = created.Count, schedules = created });
    }

    [HttpGet("checkups/schedules/{scheduleId:int}/tracking")]
    [RequirePermission("health.clinical.checkups_docs.view")]
    public async Task<IActionResult> GetCheckupTracking(int scheduleId)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var sched = await _db.HealthCheckupSchedules.AsNoTracking().FirstOrDefaultAsync(s => s.Id == scheduleId);
        if (sched == null) return NotFound();

        var students = await _db.Students.AsNoTracking().Include(s => s.ClassGrade).Include(s => s.ClassSection)
            .Where(s => !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value))
            .OrderBy(s => s.StudentName)
            .Take(300)
            .ToListAsync();

        var results = await _db.HealthCheckupResults.AsNoTracking()
            .Where(r => r.ScheduleId == scheduleId && r.PersonType == "Student")
            .ToDictionaryAsync(r => r.StudentId ?? 0);

        var consents = await _db.HealthCheckupConsents.AsNoTracking()
            .Where(c => c.ScheduleId == scheduleId)
            .ToDictionaryAsync(c => c.StudentId);

        var isOverdue = sched.ScheduledDate.Date < DateTime.UtcNow.Date;
        var list = students.Select(s =>
        {
            results.TryGetValue(s.StudentId, out var res);
            consents.TryGetValue(s.StudentId, out var con);
            var trackingStatus = res?.Status == "Completed"
                ? "Completed"
                : res?.Status == "Missed"
                    ? "Missed"
                    : sched.RequiresParentConsent && con?.ConsentStatus != "Approved"
                        ? "AwaitingConsent"
                        : isOverdue ? "Overdue" : "Due";

            return new
            {
                s.StudentId,
                s.StudentName,
                s.AdmissionNumber,
                ClassName = s.ClassGrade?.ClassName ?? "",
                SectionName = s.ClassSection?.SectionName ?? "",
                ConsentStatus = con?.ConsentStatus ?? (sched.RequiresParentConsent ? "Pending" : "Not Required"),
                TrackingStatus = trackingStatus,
                Result = res
            };
        });

        var trackingList = list.ToList();
        await LogHealthReadAuditAsync("HEALTH_CHECKUP_TRACKING_VIEW", $"scheduleId={scheduleId}, count={trackingList.Count}");
        return Ok(trackingList);
    }

    [HttpPost("checkups/results")]
    [RequirePermission("health.clinical.checkups_docs.create")]
    public async Task<IActionResult> RecordCheckupResult([FromBody] CheckupResultCreateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var ayId = GetAcademicYearId();

        decimal? bmi = null;
        if (dto.HeightCm.HasValue && dto.WeightKg.HasValue && dto.HeightCm > 0 && dto.WeightKg > 0)
        {
            bmi = PediatricGrowthHelper.ComputeBmi(dto.HeightCm.Value, dto.WeightKg.Value);
        }

        var res = new HealthCheckupResult
        {
            ScheduleId = dto.ScheduleId,
            PersonType = dto.PersonType,
            StudentId = dto.StudentId,
            StaffId = dto.StaffId,
            ExaminationDate = dto.ExaminationDate ?? DateTime.UtcNow,
            HeightCm = dto.HeightCm,
            WeightKg = dto.WeightKg,
            Bmi = bmi,
            BloodPressure = dto.BloodPressure,
            VisionResult = dto.VisionResult,
            DentalResult = dto.DentalResult,
            HearingResult = dto.HearingResult,
            GeneralObservations = dto.GeneralObservations,
            DoctorsFindings = dto.DoctorsFindings,
            Recommendations = dto.Recommendations,
            FollowUpRequired = dto.FollowUpRequired,
            NextCheckupDate = dto.NextCheckupDate,
            ExaminerName = GetUserName(),
            ExaminerRole = GetUserRole(),
            Status = string.IsNullOrWhiteSpace(dto.Status) ? "Completed" : dto.Status.Trim(),
            BranchId = branchId,
            AcademicYearId = ayId
        };

        _db.HealthCheckupResults.Add(res);
        await _db.SaveChangesAsync();

        if (bmi.HasValue && dto.HeightCm.HasValue && dto.WeightKg.HasValue)
        {
            DateTime? dob = null;
            string? gender = null;
            if (dto.PersonType == "Student" && dto.StudentId.HasValue)
            {
                var st = await _db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == dto.StudentId.Value);
                dob = st?.DateOfBirth;
                gender = st?.Gender;
            }
            _db.HealthMeasurements.Add(new HealthMeasurement
            {
                PersonType = dto.PersonType,
                StudentId = dto.StudentId,
                StaffId = dto.StaffId,
                HeightCm = dto.HeightCm.Value,
                WeightKg = dto.WeightKg.Value,
                Bmi = bmi.Value,
                GrowthReferenceCategory = PediatricGrowthHelper.ClassifyGrowthReference(bmi.Value, dob, gender, res.ExaminationDate, dto.PersonType == "Staff"),
                MeasurementDate = res.ExaminationDate,
                RecordedBy = GetUserName(),
                Source = "Checkup",
                BranchId = branchId,
                AcademicYearId = ayId
            });
            await _db.SaveChangesAsync();
        }

        if (res.PersonType == "Student" && res.StudentId.HasValue)
        {
            await CreateDeduplicatedNotificationAsync(
                res.StudentId.Value,
                null,
                null,
                res.ScheduleId,
                null,
                "CheckupCompleted",
                "InApp",
                "Health Examination Result Available",
                $"Examination completed on {res.ExaminationDate:dd MMM yyyy}. {res.Recommendations}",
                $"RESULT:{res.Id}");
        }

        await LogHealthAuditAsync("CHECKUP_RESULT_CREATE", $"Recorded result #{res.Id} for ScheduleId={res.ScheduleId}");
        return Ok(res);
    }

    [HttpPost("checkups/consent")]
    public async Task<IActionResult> SubmitCheckupConsent([FromBody] CheckupConsentSubmitDto dto)
    {
        if (!await CanAccessStudentAsync(dto.StudentId)) return Forbid();
        var branchId = GetBranchId();

        var existing = await _db.HealthCheckupConsents
            .FirstOrDefaultAsync(c => c.ScheduleId == dto.ScheduleId && c.StudentId == dto.StudentId);

        if (existing == null)
        {
            existing = new HealthCheckupConsent
            {
                ScheduleId = dto.ScheduleId,
                StudentId = dto.StudentId,
                ParentUserId = GetUserId(),
                BranchId = branchId
            };
            _db.HealthCheckupConsents.Add(existing);
        }

        existing.ConsentStatus = dto.ConsentStatus;
        existing.Remarks = dto.Remarks;
        existing.RespondedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        await LogHealthAuditAsync("CHECKUP_CONSENT_SUBMIT", $"ScheduleId={dto.ScheduleId}, StudentId={dto.StudentId}, Status={dto.ConsentStatus}");
        return Ok(existing);
    }

    #endregion

    #region Parent Notifications & Existing Chat/Calling Integration

    [HttpGet("notifications")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetHealthNotifications(
        [FromQuery] int? studentId = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
    {
        var branchId = GetBranchId();
        var role = GetUserRole();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var q = _db.InfirmaryParentNotifications.AsNoTracking().AsQueryable();
        if (branchId.HasValue) q = q.Where(n => n.BranchId == branchId.Value);

        if (!IsHealthAdminOrMedicalOverseer())
        {
            if (role == RoleHelper.Parent)
            {
                var wardIds = await ResolveParentStudentIdsAsync();
                q = q.Where(n => n.StudentId.HasValue && wardIds.Contains(n.StudentId.Value));
            }
            else if (role == RoleHelper.Student)
            {
                var ownId = await ResolveCurrentStudentIdAsync();
                if (!ownId.HasValue) return Ok(new PagedResultDto<InfirmaryParentNotification> { Page = page, PageSize = pageSize });
                q = q.Where(n => n.StudentId == ownId.Value);
            }
            else
            {
                var ownStaffId = await ResolveCurrentStaffIdAsync();
                if (!ownStaffId.HasValue) return Ok(new PagedResultDto<InfirmaryParentNotification> { Page = page, PageSize = pageSize });
                q = q.Where(n => n.StaffId == ownStaffId.Value);
            }
        }
        else if (studentId.HasValue)
        {
            q = q.Where(n => n.StudentId == studentId.Value);
        }

        var total = await q.CountAsync();
        var list = await q.OrderByDescending(n => n.SentAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();
        await LogHealthReadAuditAsync("HEALTH_NOTIFICATIONS_LIST", $"filters=[studentId={studentId?.ToString() ?? "All"}], page={page}, count={list.Count}, total={total}");
        return Ok(new PagedResultDto<InfirmaryParentNotification> { Items = list, Total = total, Page = page, PageSize = pageSize });
    }

    [HttpPost("visits/{visitId:int}/notify-parent")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> NotifyParentForVisit(int visitId, [FromBody] VisitCommunicationDto? dto = null)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var visit = await _db.InfirmaryVisits.FirstOrDefaultAsync(v => v.Id == visitId);
        if (visit == null) return NotFound();

        var channel = string.IsNullOrWhiteSpace(dto?.Channel) ? "InApp" : dto!.Channel!.Trim();
        var notif = await SendParentVisitNotificationInternalAsync(visit, dto?.Message, channel);
        visit.ParentContacted = true;
        visit.ParentContactStatus = "Contacted";
        await _db.SaveChangesAsync();

        return Ok(notif);
    }

    [HttpPost("visits/{visitId:int}/chat")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> SendVisitChatToParent(int visitId, [FromBody] VisitCommunicationDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var visit = await _db.InfirmaryVisits.FirstOrDefaultAsync(v => v.Id == visitId);
        if (visit == null) return NotFound();
        if (!visit.StudentId.HasValue) return BadRequest(new { message = "Visit is not linked to a student." });

        var parentMapping = await _db.ParentStudentMappings.AsNoTracking()
            .Include(m => m.ParentUser)
            .Where(m => m.StudentId == visit.StudentId.Value && m.Status == "Active")
            .OrderByDescending(m => m.IsPrimaryContact)
            .FirstOrDefaultAsync();

        if (parentMapping?.ParentUser == null)
            return NotFound(new { message = "No linked parent user account found for this student." });

        var senderId = GetUserId()?.ToString() ?? "infirmary";
        var senderName = GetUserName();
        var senderRole = GetUserRole();
        var msgText = string.IsNullOrWhiteSpace(dto.Message)
            ? $"[Infirmary Visit {visit.VisitCode}] Complaint: {visit.ComplaintCategory}. Outcome: {visit.VisitOutcome}."
            : $"[Infirmary Visit {visit.VisitCode}] {dto.Message}";

        var chatMsg = new DirectChatMessage
        {
            SenderId = senderId,
            SenderName = senderName,
            SenderRole = senderRole,
            ReceiverId = parentMapping.ParentUser.UserId.ToString(),
            ReceiverName = string.IsNullOrWhiteSpace(parentMapping.ParentUser.FullName) ? "Parent / Guardian" : parentMapping.ParentUser.FullName,
            ReceiverRole = "Parent",
            MessageText = msgText,
            AttachmentUrl = dto.AttachmentUrl,
            AttachmentName = dto.AttachmentName,
            AttachmentType = !string.IsNullOrWhiteSpace(dto.AttachmentUrl) ? "application/pdf" : null,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };
        _db.DirectChatMessages.Add(chatMsg);

        visit.ParentContacted = true;
        visit.ParentContactStatus = "Contacted";
        await _db.SaveChangesAsync();

        await CreateDeduplicatedNotificationAsync(
            visit.StudentId.Value,
            parentMapping.ParentUserId,
            visit.Id,
            null,
            null,
            "ParentChat",
            "Chat",
            $"Infirmary Chat ({visit.VisitCode})",
            msgText,
            null);

        await LogHealthAuditAsync("INFIRMARY_PARENT_CHAT", $"Sent chat for VisitId={visitId} to ParentUserId={parentMapping.ParentUserId}");
        return Ok(new { success = true, chatMessage = chatMsg, receiverId = parentMapping.ParentUser.UserId.ToString() });
    }

    [HttpPost("visits/{visitId:int}/call")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> InitiateVisitCallToParent(int visitId, [FromBody] VisitCommunicationDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var visit = await _db.InfirmaryVisits.FirstOrDefaultAsync(v => v.Id == visitId);
        if (visit == null) return NotFound();
        if (!visit.StudentId.HasValue) return BadRequest(new { message = "Visit is not linked to a student." });

        var parentMapping = await _db.ParentStudentMappings.AsNoTracking()
            .Include(m => m.ParentUser)
            .Where(m => m.StudentId == visit.StudentId.Value && m.Status == "Active")
            .OrderByDescending(m => m.IsPrimaryContact)
            .FirstOrDefaultAsync();

        if (parentMapping?.ParentUser == null)
            return NotFound(new { message = "No linked parent user account found for this student." });

        var callType = string.Equals(dto.CallType, "video", StringComparison.OrdinalIgnoreCase) ? "video" : "audio";
        var roomSlug = $"SMS-INF-{visit.Id}-{Guid.NewGuid().ToString("N")[..8]}";
        var meetingUrl = $"https://meet.jit.si/{roomSlug}";

        var chatMsg = new DirectChatMessage
        {
            SenderId = GetUserId()?.ToString() ?? "infirmary",
            SenderName = GetUserName(),
            SenderRole = GetUserRole(),
            ReceiverId = parentMapping.ParentUser.UserId.ToString(),
            ReceiverName = string.IsNullOrWhiteSpace(parentMapping.ParentUser.FullName) ? "Parent / Guardian" : parentMapping.ParentUser.FullName,
            ReceiverRole = "Parent",
            MessageText = $"[Infirmary {callType.ToUpperInvariant()} Call - {visit.VisitCode}] Please join the medical call.",
            CallType = callType,
            CallMeetingUrl = meetingUrl,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };
        _db.DirectChatMessages.Add(chatMsg);

        visit.ParentContacted = true;
        visit.ParentContactStatus = "Contacted";
        await _db.SaveChangesAsync();

        await CreateDeduplicatedNotificationAsync(
            visit.StudentId.Value,
            parentMapping.ParentUserId,
            visit.Id,
            null,
            null,
            "ParentCall",
            "Call",
            $"Infirmary {callType} Call ({visit.VisitCode})",
            $"Call initiated with parent ({meetingUrl})",
            null);

        await LogHealthAuditAsync("INFIRMARY_PARENT_CALL", $"Initiated {callType} call for VisitId={visitId} -> {meetingUrl}");
        return Ok(new { success = true, callType, meetingUrl, chatMessage = chatMsg });
    }

    [HttpGet("visits/{visitId:int}/communication-history")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetVisitCommunicationHistory(int visitId)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var visit = await _db.InfirmaryVisits.AsNoTracking().FirstOrDefaultAsync(v => v.Id == visitId);
        if (visit == null) return NotFound();

        var notifs = await _db.InfirmaryParentNotifications.AsNoTracking()
            .Where(n => n.RelatedVisitId == visitId)
            .OrderByDescending(n => n.SentAt)
            .ToListAsync();
        await LogHealthReadAuditAsync("HEALTH_VISIT_COMMS_VIEW", $"VisitId={visitId}, PersonType={visit.PersonType}, PersonId={visit.StudentId ?? visit.StaffId}");

        var chats = await _db.DirectChatMessages.AsNoTracking()
            .Where(m => m.MessageText.Contains(visit.VisitCode))
            .OrderByDescending(m => m.CreatedAt)
            .ToListAsync();

        return Ok(new { notifications = notifs, chats });
    }

    private async Task<InfirmaryParentNotification?> SendParentVisitNotificationInternalAsync(InfirmaryVisit visit, string? customMessage, string channel)
    {
        if (!visit.StudentId.HasValue) return null;
        var parentMapping = await _db.ParentStudentMappings.AsNoTracking()
            .Where(m => m.StudentId == visit.StudentId.Value && m.Status == "Active")
            .OrderByDescending(m => m.IsPrimaryContact)
            .FirstOrDefaultAsync();

        var msg = string.IsNullOrWhiteSpace(customMessage)
            ? $"Infirmary Visit ({visit.VisitCode}): {visit.ComplaintCategory}. Outcome: {visit.VisitOutcome}."
            : customMessage;

        return await CreateDeduplicatedNotificationAsync(
            visit.StudentId.Value,
            parentMapping?.ParentUserId,
            visit.Id,
            null,
            null,
            "InfirmaryVisit",
            channel,
            $"Infirmary Visit Alert ({visit.VisitCode})",
            msg,
            $"VISIT:{visit.Id}:{channel}");
    }

    private async Task<InfirmaryParentNotification> CreateDeduplicatedNotificationAsync(
        int studentId,
        int? parentUserId,
        int? visitId,
        int? checkupId,
        int? prescriptionId,
        string type,
        string channel,
        string title,
        string message,
        string? dedupKey)
    {
        if (!string.IsNullOrWhiteSpace(dedupKey))
        {
            var existing = await _db.InfirmaryParentNotifications
                .FirstOrDefaultAsync(n => n.DedupKey == dedupKey);
            if (existing != null) return existing;
        }

        var dispatcher = HealthNotificationDispatcher.CreateDefault(_config);
        var phone = await _db.Students.AsNoTracking()
            .Where(s => s.StudentId == studentId)
            .Select(s => s.FatherMobile ?? s.MotherMobile ?? s.MobileNumber)
            .FirstOrDefaultAsync();
        var dispatchResult = await dispatcher.DispatchAsync(channel, new NotificationDispatchRequest
        {
            StudentId = studentId,
            RecipientPhone = phone,
            Title = title,
            Message = message
        });

        var branchId = GetBranchId();
        var notif = new InfirmaryParentNotification
        {
            StudentId = studentId,
            ParentUserId = parentUserId,
            RelatedVisitId = visitId,
            RelatedCheckupId = checkupId,
            RelatedPrescriptionId = prescriptionId,
            NotificationType = type,
            Channel = channel,
            DeliveryChannel = dispatchResult.Channel,
            Title = title,
            Message = message,
            DeliveryStatus = dispatchResult.Status,
            RetryCount = dispatchResult.RetryCount,
            LastError = dispatchResult.Error,
            DeliveredAt = dispatchResult.DeliveredAt,
            DedupKey = dedupKey,
            SentByUserId = GetUserId(),
            BranchId = branchId,
            SentAt = DateTime.UtcNow
        };
        _db.InfirmaryParentNotifications.Add(notif);

        await _db.SaveChangesAsync();
        return notif;
    }

    #endregion

    #region Restricted Teacher Classroom Safety Alerts & Self-Service Portals

    [HttpGet("teacher/safety-alerts")]
    public async Task<IActionResult> GetTeacherClassroomSafetyAlerts()
    {
        var branchId = GetBranchId();
        var settings = await GetOrCreateSettingsAsync(branchId);
        if (!settings.AllowTeacherHealthAlerts)
            return Ok(Array.Empty<object>());

        // Minimum necessary classroom safety info only — never prescriptions, diagnoses, or full records
        var alerts = await (from p in _db.StudentHealthProfiles.AsNoTracking()
                            join s in _db.Students.AsNoTracking().Include(x => x.ClassGrade).Include(x => x.ClassSection)
                                on p.StudentId equals s.StudentId
                            where !s.IsDeleted
                                  && p.ShareSafetyAlertWithTeachers
                                  && !string.IsNullOrEmpty(p.ClassroomSafetyAlert)
                                  && (!branchId.HasValue || s.BranchId == branchId.Value)
                            select new
                            {
                                s.StudentId,
                                s.StudentName,
                                ClassName = s.ClassGrade != null ? s.ClassGrade.ClassName : "",
                                SectionName = s.ClassSection != null ? s.ClassSection.SectionName : "",
                                p.ClassroomSafetyAlert
                            }).ToListAsync();

        await LogHealthReadAuditAsync("HEALTH_TEACHER_SAFETY_ALERTS_VIEW", $"count={alerts.Count}");
        return Ok(alerts);
    }

    [HttpPost("teacher/infirmary-requests")]
    public async Task<IActionResult> CreateTeacherInfirmaryRequest([FromBody] TeacherInfirmaryRequestCreateDto dto)
    {
        var role = GetUserRole();
        if (role != RoleHelper.Teacher && !IsHealthAdminOrPrincipal()) return Forbid();
        if (dto.StudentId <= 0 || string.IsNullOrWhiteSpace(dto.Reason))
            return BadRequest(new { message = "StudentId and Reason are required." });

        var branchId = GetBranchId();
        var student = await _db.Students.AsNoTracking()
            .FirstOrDefaultAsync(s => s.StudentId == dto.StudentId && !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value));
        if (student == null) return NotFound(new { message = "Student not found in active branch." });

        var req = new HealthInfirmaryRequest
        {
            BranchId = branchId ?? student.BranchId,
            StudentId = dto.StudentId,
            RequestedByUserId = GetUserId() ?? 0,
            RequestedByName = GetUserName(),
            Reason = dto.Reason.Trim(),
            Urgency = string.IsNullOrWhiteSpace(dto.Urgency) ? "Normal" : dto.Urgency.Trim(),
            Status = "Requested",
            LeftClassAt = dto.LeftClassAt ?? DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _db.HealthInfirmaryRequests.Add(req);
        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("TEACHER_INFIRMARY_REQUEST_CREATE", $"RequestId={req.Id}, StudentId={req.StudentId}, Urgency={req.Urgency}");
        return Ok(req);
    }

    [HttpGet("teacher/infirmary-requests")]
    public async Task<IActionResult> GetTeacherInfirmaryRequests([FromQuery] string? status = null)
    {
        var role = GetUserRole();
        if (role != RoleHelper.Teacher && !IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();

        var q = _db.HealthInfirmaryRequests.AsNoTracking()
            .Where(r => !branchId.HasValue || r.BranchId == branchId.Value);
        if (!string.IsNullOrWhiteSpace(status) && status != "All")
            q = q.Where(r => r.Status == status);

        var requests = await q.OrderByDescending(r => r.CreatedAt).Take(100).ToListAsync();
        var studentIds = requests.Select(r => r.StudentId).Distinct().ToList();
        var students = studentIds.Count > 0
            ? await _db.Students.AsNoTracking().Where(s => studentIds.Contains(s.StudentId))
                .ToDictionaryAsync(s => s.StudentId, s => s.StudentName)
            : new Dictionary<int, string>();
        var safetyAlerts = studentIds.Count > 0
            ? await _db.StudentHealthProfiles.AsNoTracking()
                .Where(p => studentIds.Contains(p.StudentId) && p.ShareSafetyAlertWithTeachers && p.ClassroomSafetyAlert != null)
                .ToDictionaryAsync(p => p.StudentId, p => p.ClassroomSafetyAlert)
            : new Dictionary<int, string?>();

        // Teachers see only student name, request status, timestamps, and shared classroom safety alert (no clinical notes).
        var result = requests.Select(r => new
        {
            r.Id,
            r.StudentId,
            StudentName = students.TryGetValue(r.StudentId, out var sn) ? sn : $"Student #{r.StudentId}",
            ClassroomSafetyAlert = safetyAlerts.TryGetValue(r.StudentId, out var alert) ? alert : null,
            r.RequestedByName,
            r.Reason,
            r.Urgency,
            r.Status,
            r.LeftClassAt,
            r.ReturnedToClassAt,
            r.VisitId,
            r.CreatedAt
        });

        return Ok(result);
    }

    [HttpPost("teacher/infirmary-requests/{id:int}/accept")]
    public async Task<IActionResult> AcceptTeacherInfirmaryRequest(int id)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var req = await _db.HealthInfirmaryRequests.FirstOrDefaultAsync(r => r.Id == id);
        if (req == null) return NotFound();
        if (req.VisitId.HasValue) return Ok(new { request = req, alreadyAccepted = true });

        var branchId = GetBranchId() ?? req.BranchId;
        var (schoolToday, _, _) = GetSchoolTodayUtcRange();
        var visitCode = await GenerateSafeVisitCodeAsync(branchId, schoolToday.Year);

        var visit = new InfirmaryVisit
        {
            VisitCode = visitCode,
            PersonType = "Student",
            StudentId = req.StudentId,
            VisitDateTime = DateTime.UtcNow,
            ComplaintCategory = "Teacher Referral",
            Symptoms = req.Reason,
            VisitOutcome = "Under Observation",
            ParentContactStatus = "Pending",
            AttendingMedicalStaff = GetUserName(),
            AttendingUserId = GetUserId(),
            BranchId = branchId,
            AcademicYearId = GetAcademicYearId(),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        await ExecuteInTransactionAsync(async () =>
        {
            _db.InfirmaryVisits.Add(visit);
            await _db.SaveChangesAsync();
            req.VisitId = visit.Id;
            req.Status = "InInfirmary";
            req.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        });

        await LogHealthAuditAsync("TEACHER_INFIRMARY_REQUEST_ACCEPT", $"RequestId={req.Id}, VisitCode={visit.VisitCode}");
        return Ok(new { request = req, visitId = visit.Id, visitCode = visit.VisitCode });
    }

    [HttpPost("teacher/infirmary-requests/{id:int}/return-to-class")]
    public async Task<IActionResult> MarkReturnedToClass(int id)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var req = await _db.HealthInfirmaryRequests.FirstOrDefaultAsync(r => r.Id == id);
        if (req == null) return NotFound();

        req.Status = "ReturnedToClass";
        req.ReturnedToClassAt = DateTime.UtcNow;
        req.UpdatedAt = DateTime.UtcNow;

        if (req.VisitId.HasValue)
        {
            var visit = await _db.InfirmaryVisits.FirstOrDefaultAsync(v => v.Id == req.VisitId.Value);
            if (visit != null)
            {
                visit.VisitOutcome = "Returned to Class";
                visit.DischargeTime = req.ReturnedToClassAt;
                visit.UpdatedAt = DateTime.UtcNow;
            }
        }

        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("TEACHER_INFIRMARY_REQUEST_RETURNED", $"RequestId={req.Id}, StudentId={req.StudentId}");
        return Ok(req);
    }

    [HttpGet("portal/me")]
    public async Task<IActionResult> GetMyHealthPortal([FromQuery] int? studentId = null)
    {
        var role = GetUserRole();
        if (role == RoleHelper.Student)
        {
            var ownId = await ResolveCurrentStudentIdAsync();
            if (!ownId.HasValue) return NotFound(new { message = "Student record not linked to your account." });
            return await GetStudentHealthDetail(ownId.Value);
        }
        if (role == RoleHelper.Parent)
        {
            var wardIds = await ResolveParentStudentIdsAsync();
            if (wardIds.Count == 0) return Ok(new { wards = Array.Empty<object>() });
            var targetId = studentId.HasValue && wardIds.Contains(studentId.Value) ? studentId.Value : wardIds[0];
            return await GetStudentHealthDetail(targetId);
        }
        var ownStaffId = await ResolveCurrentStaffIdAsync();
        if (!ownStaffId.HasValue) return NotFound(new { message = "Staff record not linked to your account." });
        return await GetStaffHealthDetail(ownStaffId.Value);
    }

    #endregion

    #region Settings, Dashboard KPIs/Charts & 16 Reports

    [HttpGet("settings")]
    [RequirePermission("health.admin.health_reports_settings.view")]
    public async Task<IActionResult> GetSettings()
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var settings = await GetOrCreateSettingsAsync(GetBranchId());
        await LogHealthReadAuditAsync("HEALTH_SETTINGS_VIEW", $"BranchId={settings.BranchId}");
        return Ok(settings);
    }

    [HttpPut("settings")]
    [RequirePermission("health.admin.health_reports_settings.edit")]
    public async Task<IActionResult> UpdateSettings([FromBody] HealthSettingsUpdateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var s = await GetOrCreateSettingsAsync(GetBranchId());
        s.NotifyParentOnInfirmaryVisit = dto.NotifyParentOnInfirmaryVisit;
        s.ShowTreatmentToParent = dto.ShowTreatmentToParent;
        s.ShowMedicinesToParent = dto.ShowMedicinesToParent;
        s.AllowTeacherHealthAlerts = dto.AllowTeacherHealthAlerts;
        s.RequireConsentForCheckups = dto.RequireConsentForCheckups;
        s.DefaultCheckupReminderDays = dto.DefaultCheckupReminderDays;
        s.AutoGenerateRecurringCheckups = dto.AutoGenerateRecurringCheckups;
        s.AllergyCheckEnabled = dto.AllergyCheckEnabled;
        s.AbnormalVitalsCheckEnabled = dto.AbnormalVitalsCheckEnabled;
        s.UseOfficialGrowthTables = dto.UseOfficialGrowthTables;
        s.VitalThresholdsJson = dto.VitalThresholdsJson;
        if (!string.IsNullOrWhiteSpace(dto.ThresholdsReviewedByDoctor))
        {
            s.ThresholdsReviewedByDoctor = dto.ThresholdsReviewedByDoctor.Trim();
            s.ThresholdsReviewedAt = DateTime.UtcNow;
        }
        s.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("HEALTH_SETTINGS_UPDATE", $"Updated health settings for BranchId={s.BranchId}");
        return Ok(s);
    }

    [HttpGet("dashboard")]
    [RequirePermission("health.dashboard.health_dashboard.view")]
    public async Task<IActionResult> GetDashboard([FromQuery] int days = 30)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var rangeDays = Math.Clamp(days, 1, 365);
        var (schoolToday, utcDayStart, utcDayEnd) = GetSchoolTodayUtcRange();
        var rangeStartUtc = utcDayStart.AddDays(-rangeDays);

        var visitsQ = _db.InfirmaryVisits.AsNoTracking()
            .Where(v => !branchId.HasValue || v.BranchId == branchId.Value);
        var visitsRangeQ = visitsQ.Where(v => v.VisitDateTime >= rangeStartUtc);

        var totalVisits = await visitsRangeQ.CountAsync();
        var todaysVisits = await visitsQ.CountAsync(v => v.VisitDateTime >= utcDayStart && v.VisitDateTime < utcDayEnd);

        var totalProfiles = await _db.StudentHealthProfiles.AsNoTracking()
            .CountAsync(p => !branchId.HasValue || p.BranchId == branchId.Value);

        var schedulesQ = _db.HealthCheckupSchedules.AsNoTracking()
            .Where(s => !branchId.HasValue || s.BranchId == branchId.Value);
        var dueSchedulesCount = await schedulesQ.CountAsync(s => s.Status == "Scheduled" && s.ScheduledDate >= schoolToday);
        var overdueSchedulesCount = await schedulesQ.CountAsync(s => s.Status != "Completed" && s.Status != "Cancelled" && s.ScheduledDate < schoolToday);

        var completedExaminations = await _db.HealthCheckupResults.AsNoTracking()
            .CountAsync(r => (!branchId.HasValue || r.BranchId == branchId.Value) && r.Status == "Completed");

        var consents = await _db.HealthCheckupConsents.AsNoTracking()
            .CountAsync(c => (!branchId.HasValue || c.BranchId == branchId.Value) && c.ConsentStatus == "Pending");

        var referralsQ = _db.InfirmaryReferrals.AsNoTracking()
            .Where(r => (!branchId.HasValue || r.BranchId == branchId.Value) && r.ReferralDate >= rangeStartUtc);
        var referralsCount = await referralsQ.CountAsync();

        var totalStudents = await _db.Students.AsNoTracking()
            .CountAsync(s => !s.IsDeleted && (!branchId.HasValue || s.BranchId == branchId.Value));

        var monthlyVisitsRaw = await visitsRangeQ
            .GroupBy(v => new { v.VisitDateTime.Year, v.VisitDateTime.Month })
            .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
            .Select(g => new { g.Key.Year, g.Key.Month, Count = g.Count() })
            .ToListAsync();
        var monthlyVisits = monthlyVisitsRaw
            .TakeLast(6)
            .Select(g => new { Label = $"{g.Year}-{g.Month:D2}", g.Count })
            .ToList();

        var commonComplaints = await visitsRangeQ
            .GroupBy(v => v.ComplaintCategory)
            .OrderByDescending(g => g.Count())
            .Take(6)
            .Select(g => new { Category = g.Key, Count = g.Count() })
            .ToListAsync();

        var firstAidCases = await visitsRangeQ
            .Where(v => v.FirstAid != null && v.FirstAid != "")
            .GroupBy(v => v.ComplaintCategory)
            .Select(g => new { Category = g.Key, Count = g.Count() })
            .ToListAsync();

        var referralTrends = await referralsQ
            .GroupBy(r => r.Urgency)
            .Select(g => new { Urgency = g.Key, Count = g.Count() })
            .ToListAsync();

        await LogHealthReadAuditAsync("HEALTH_DASHBOARD_VIEW", $"days={rangeDays}, visitsCount={totalVisits}, profilesCount={totalProfiles}");

        return Ok(new
        {
            kpis = new
            {
                totalInfirmaryVisits = totalVisits,
                todaysVisits,
                totalStudentsWithProfiles = totalProfiles,
                studentsDueForCheckups = dueSchedulesCount > 0 ? Math.Max(0, totalStudents - completedExaminations) : 0,
                overdueExaminations = overdueSchedulesCount,
                completedExaminations,
                pendingParentConsent = consents,
                hospitalReferrals = referralsCount
            },
            charts = new
            {
                monthlyVisits,
                commonComplaints,
                firstAidCases,
                referralTrends
            }
        });
    }

    [HttpGet("reports/{reportType}")]
    [RequirePermission("health.admin.health_reports_settings.view")]
    public async Task<IActionResult> GetReport(
        string reportType,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] string? bloodGroup = null,
        [FromQuery] string? visitCategory = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();
        var key = reportType.Trim().ToLowerInvariant();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var (schoolToday, _, _) = GetSchoolTodayUtcRange();

        await LogHealthAuditAsync("HEALTH_REPORT_VIEW", $"Generated report '{reportType}' (page={page}, pageSize={pageSize})");

        async Task<PagedResultDto<object>> PageAsync<TEntity>(IQueryable<TEntity> query) where TEntity : class
        {
            var total = await query.CountAsync();
            var items = await query.Skip((page - 1) * pageSize).Take(pageSize).Cast<object>().ToListAsync();
            return new PagedResultDto<object> { Items = items, Total = total, Page = page, PageSize = pageSize };
        }

        switch (key)
        {
            case "daily-register":
            case "monthly-infirmary":
            case "annual-infirmary":
            case "first-aid":
            {
                var q = _db.InfirmaryVisits.AsNoTracking().Where(v => !branchId.HasValue || v.BranchId == branchId.Value);
                if (key == "daily-register")
                {
                    var d = (fromDate ?? schoolToday).Date;
                    var dEnd = d.AddDays(1);
                    q = q.Where(v => v.VisitDateTime >= d && v.VisitDateTime < dEnd);
                }
                else
                {
                    if (fromDate.HasValue) q = q.Where(v => v.VisitDateTime >= fromDate.Value.Date);
                    if (toDate.HasValue) q = q.Where(v => v.VisitDateTime <= toDate.Value.Date.AddDays(1).AddTicks(-1));
                }
                if (key == "first-aid") q = q.Where(v => !string.IsNullOrEmpty(v.FirstAid));
                if (!string.IsNullOrWhiteSpace(visitCategory) && visitCategory != "All")
                    q = q.Where(v => v.ComplaintCategory == visitCategory);

                return Ok(await PageAsync(q.OrderByDescending(v => v.VisitDateTime)));
            }

            case "blood-group":
            {
                var q = _db.StudentHealthProfiles.AsNoTracking().Where(p => !branchId.HasValue || p.BranchId == branchId.Value);
                if (!string.IsNullOrWhiteSpace(bloodGroup) && bloodGroup != "All")
                    q = q.Where(p => p.BloodGroup == bloodGroup);
                var data = await q.GroupBy(p => new { p.BloodGroup, p.BloodGroupStatus })
                    .Select(g => new { g.Key.BloodGroup, g.Key.BloodGroupStatus, Count = g.Count() })
                    .ToListAsync();
                return Ok(new PagedResultDto<object>
                {
                    Items = data.Skip((page - 1) * pageSize).Take(pageSize).Cast<object>().ToList(),
                    Total = data.Count,
                    Page = page,
                    PageSize = pageSize
                });
            }

            case "growth":
            {
                var q = _db.HealthMeasurements.AsNoTracking().Where(m => !branchId.HasValue || m.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderByDescending(m => m.MeasurementDate)));
            }

            case "checkup-results":
            case "checkup-completion":
            {
                var q = _db.HealthCheckupResults.AsNoTracking().Where(r => !branchId.HasValue || r.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderByDescending(r => r.ExaminationDate)));
            }

            case "overdue-checkups":
            {
                var q = _db.HealthCheckupSchedules.AsNoTracking()
                    .Where(s => (!branchId.HasValue || s.BranchId == branchId.Value) && s.Status != "Completed" && s.ScheduledDate < schoolToday);
                return Ok(await PageAsync(q.OrderBy(s => s.ScheduledDate)));
            }

            case "medicines":
            {
                var q = _db.InfirmaryMedicationRecords.AsNoTracking().Where(m => !branchId.HasValue || m.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderByDescending(m => m.AdministeredAt)));
            }

            case "prescriptions":
            {
                var q = _db.MedicalPrescriptions.AsNoTracking().Include(p => p.Items).Where(p => !branchId.HasValue || p.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderByDescending(p => p.PrescriptionDate)));
            }

            case "referrals":
            {
                var q = _db.InfirmaryReferrals.AsNoTracking().Where(r => !branchId.HasValue || r.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderByDescending(r => r.ReferralDate)));
            }

            case "parent-notifications":
            {
                var q = _db.InfirmaryParentNotifications.AsNoTracking().Where(n => !branchId.HasValue || n.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderByDescending(n => n.SentAt)));
            }

            case "follow-ups":
            {
                var q = _db.HealthFollowUpAppointments.AsNoTracking().Where(f => !branchId.HasValue || f.BranchId == branchId.Value);
                return Ok(await PageAsync(q.OrderBy(f => f.ScheduledDate)));
            }

            default:
                return Ok(await PageAsync(_db.InfirmaryVisits.AsNoTracking()
                    .Where(v => !branchId.HasValue || v.BranchId == branchId.Value)
                    .OrderByDescending(v => v.VisitDateTime)));
        }
    }

    #endregion

    #region Doctors & Scheduled Appointments (Growth Referral Booking)

    private async Task<Dictionary<int, (string MeetingMode, string? OnlineMeetingUrl)>> ResolveMeetingLinksForAppointmentsAsync(IEnumerable<int> appointmentIds)
    {
        var idSet = appointmentIds.Distinct().ToHashSet();
        var map = new Dictionary<int, (string MeetingMode, string? OnlineMeetingUrl)>();
        if (idSet.Count == 0) return map;

        var meetings = await _db.Meetings.AsNoTracking()
            .Where(m => m.Agenda != null && m.Agenda.Contains("[APPT:"))
            .Select(m => new { m.Agenda, m.MeetingMode, m.OnlineMeetingUrl })
            .ToListAsync();

        foreach (var m in meetings)
        {
            if (string.IsNullOrWhiteSpace(m.Agenda)) continue;
            var start = m.Agenda.IndexOf("[APPT:", StringComparison.Ordinal);
            if (start < 0) continue;
            var end = m.Agenda.IndexOf(']', start);
            if (end <= start + 6) continue;
            if (int.TryParse(m.Agenda.Substring(start + 6, end - start - 6), out var apptId) && idSet.Contains(apptId))
            {
                map[apptId] = (m.MeetingMode ?? "In-Person", m.OnlineMeetingUrl);
            }
        }
        return map;
    }

    private async Task<List<object>> EnrichFollowUpsWithMeetingLinksAsync(List<HealthFollowUpAppointment> followUps)
    {
        var map = await ResolveMeetingLinksForAppointmentsAsync(followUps.Select(f => f.Id));
        return followUps.Select(f =>
        {
            map.TryGetValue(f.Id, out var mtg);
            return (object)new
            {
                f.Id,
                f.PersonType,
                f.StudentId,
                f.StaffId,
                f.ScheduledDate,
                f.Reason,
                f.AssignedDoctor,
                f.Status,
                f.Notes,
                f.CreatedAt,
                MeetingMode = mtg.MeetingMode ?? "In-Person",
                OnlineMeetingUrl = mtg.OnlineMeetingUrl
            };
        }).ToList();
    }

    [HttpGet("doctors")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetAvailableDoctors()
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var branchId = GetBranchId();

        var doctorUsers = await _db.Users.AsNoTracking()
            .Where(u => u.Role == "Doctor")
            .Select(u => new
            {
                UserId = (int?)u.UserId,
                FullName = u.FullName ?? string.Empty,
                Email = u.Email,
                Phone = u.MobileNumber,
                Designation = "Doctor"
            })
            .ToListAsync();

        var staffQuery = _db.Staff.AsNoTracking()
            .Where(s => s.IsActive == true &&
                        ((s.Designation != null && s.Designation.ToLower().Contains("doctor")) ||
                         (s.EmployeeCategory != null && s.EmployeeCategory.ToLower().Contains("doctor"))));
        if (branchId.HasValue)
        {
            var bName = await _db.Branches.AsNoTracking()
                .Where(b => b.BranchId == branchId.Value)
                .Select(b => b.BranchName)
                .FirstOrDefaultAsync();
            if (!string.IsNullOrWhiteSpace(bName))
                staffQuery = staffQuery.Where(s => s.BranchName != null && s.BranchName.ToLower() == bName.Trim().ToLower());
        }

        var doctorStaff = await staffQuery
            .Select(s => new
            {
                UserId = (int?)null,
                FullName = (s.FirstName + " " + s.LastName).Trim(),
                Email = s.Email,
                Phone = s.Phone,
                Designation = s.Designation ?? "Doctor"
            })
            .ToListAsync();

        var combined = doctorUsers
            .Concat(doctorStaff)
            .Where(d => !string.IsNullOrWhiteSpace(d.FullName))
            .GroupBy(d => d.Email?.ToLowerInvariant() ?? d.FullName.ToLowerInvariant())
            .Select(g => g.OrderByDescending(x => x.UserId.HasValue).First())
            .OrderBy(d => d.FullName)
            .ToList();

        return Ok(combined);
    }

    [HttpGet("appointments")]
    [RequirePermission("health.clinical.visits_rx.view")]
    public async Task<IActionResult> GetScheduledAppointments([FromQuery] string? status = null)
    {
        var branchId = GetBranchId();
        var role = GetUserRole();
        var q = _db.HealthFollowUpAppointments.AsNoTracking().AsQueryable();
        if (branchId.HasValue) q = q.Where(a => a.BranchId == branchId.Value);

        if (role == RoleHelper.Parent)
        {
            var wardIds = await ResolveParentStudentIdsAsync();
            q = q.Where(a => a.PersonType == "Student" && a.StudentId.HasValue && wardIds.Contains(a.StudentId.Value));
        }
        else if (role == RoleHelper.Student)
        {
            var sid = await ResolveCurrentStudentIdAsync();
            if (!sid.HasValue) return Ok(Array.Empty<object>());
            q = q.Where(a => a.PersonType == "Student" && a.StudentId == sid.Value);
        }
        else if (role == RoleHelper.Doctor)
        {
            var docName = await ResolveCurrentDoctorDisplayNameAsync();
            if (string.IsNullOrWhiteSpace(docName)) return Ok(Array.Empty<object>());
            var docLower = docName.ToLowerInvariant();
            q = q.Where(a => a.AssignedDoctor != null && a.AssignedDoctor.Trim().ToLower() == docLower);
        }
        else if (!IsHealthAdminOrMedicalOverseer())
        {
            var staffId = await ResolveCurrentStaffIdAsync();
            if (!staffId.HasValue) return Ok(Array.Empty<object>());
            q = q.Where(a => a.PersonType == "Staff" && a.StaffId == staffId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status) && status != "All")
            q = q.Where(a => a.Status == status);

        var items = await q.OrderBy(a => a.ScheduledDate).Take(200).ToListAsync();
        var sIds = items.Where(a => a.StudentId.HasValue).Select(a => a.StudentId!.Value).Distinct().ToList();
        var stIds = items.Where(a => a.StaffId.HasValue).Select(a => a.StaffId!.Value).Distinct().ToList();

        var studentMap = sIds.Count > 0
            ? await _db.Students.AsNoTracking().Where(s => sIds.Contains(s.StudentId))
                .ToDictionaryAsync(s => s.StudentId, s => new { s.StudentName, s.AdmissionNumber })
            : new Dictionary<int, dynamic>().ToDictionary(k => k.Key, k => new { StudentName = "", AdmissionNumber = "" });

        var staffMap = stIds.Count > 0
            ? await _db.Staff.AsNoTracking().Where(s => stIds.Contains(s.StaffId))
                .ToDictionaryAsync(s => s.StaffId, s => $"{s.FirstName} {s.LastName}".Trim())
            : new Dictionary<int, string>();

        var meetingMap = await ResolveMeetingLinksForAppointmentsAsync(items.Select(a => a.Id));
        var result = items.Select(a =>
        {
            meetingMap.TryGetValue(a.Id, out var mtg);
            return new
            {
                a.Id,
                a.PersonType,
                a.StudentId,
                a.StaffId,
                PersonName = a.PersonType == "Student" && a.StudentId.HasValue && studentMap.TryGetValue(a.StudentId.Value, out var st)
                    ? st.StudentName
                    : (a.StaffId.HasValue && staffMap.TryGetValue(a.StaffId.Value, out var sf) ? sf : "Unknown"),
                PersonCode = a.PersonType == "Student" && a.StudentId.HasValue && studentMap.TryGetValue(a.StudentId.Value, out var st2)
                    ? st2.AdmissionNumber
                    : "",
                a.ScheduledDate,
                a.Reason,
                a.AssignedDoctor,
                a.Status,
                a.Notes,
                a.CreatedAt,
                MeetingMode = string.IsNullOrWhiteSpace(mtg.MeetingMode) ? "In-Person" : mtg.MeetingMode,
                OnlineMeetingUrl = mtg.OnlineMeetingUrl
            };
        });

        await LogHealthReadAuditAsync("HEALTH_APPOINTMENTS_VIEW", $"count={items.Count}");
        return Ok(result);
    }

    [HttpPost("appointments/book-from-growth")]
    [RequirePermission("health.clinical.visits_rx.create")]
    public async Task<IActionResult> BookDoctorAppointmentFromGrowth([FromBody] BookDoctorAppointmentDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        if (string.IsNullOrWhiteSpace(dto.DoctorName))
            return BadRequest(new { message = "Doctor name is required." });

        var branchId = GetBranchId();
        var senderId = GetUserId()?.ToString() ?? "health-admin";
        var senderName = await ResolveCurrentUserDisplayNameAsync();
        var senderRole = GetUserRole();

        string patientName = "Patient";
        string? patientOrParentEmail = null;
        string? patientPhone = null;
        string? studentAdmissionNo = null;
        string? studentClassName = null;
        string? parentUserIdStr = null;
        int? parentUserIdInt = null;
        string parentDisplayName = "Parent / Guardian";

        if (dto.PersonType == "Student" && dto.StudentId.HasValue)
        {
            var student = await _db.Students.AsNoTracking()
                .FirstOrDefaultAsync(s => s.StudentId == dto.StudentId.Value && !s.IsDeleted);
            if (student == null) return NotFound(new { message = "Student not found." });
            patientName = student.StudentName;
            studentAdmissionNo = student.AdmissionNumber;
            studentClassName = student.ClassId > 0
                ? await _db.Classes.AsNoTracking().Where(c => c.ClassId == student.ClassId).Select(c => c.ClassName).FirstOrDefaultAsync()
                : null;
            patientPhone = student.FatherMobile ?? student.MotherMobile ?? student.MobileNumber;

            var parentMap = await _db.ParentStudentMappings.AsNoTracking()
                .Include(m => m.ParentUser)
                .Where(m => m.StudentId == student.StudentId && m.Status == "Active")
                .OrderByDescending(m => m.IsPrimaryContact)
                .FirstOrDefaultAsync();

            if (parentMap?.ParentUser != null)
            {
                parentUserIdInt = parentMap.ParentUser.UserId;
                parentUserIdStr = $"PAR-{student.StudentId}";
                parentDisplayName = string.IsNullOrWhiteSpace(parentMap.ParentUser.FullName) ? "Parent / Guardian" : parentMap.ParentUser.FullName;
                patientOrParentEmail = parentMap.ParentUser.Email;
                if (string.IsNullOrWhiteSpace(patientPhone))
                    patientPhone = parentMap.ParentUser.MobileNumber;
            }
            else
            {
                parentUserIdStr = $"PAR-{student.StudentId}";
            }
            if (string.IsNullOrWhiteSpace(patientOrParentEmail))
                patientOrParentEmail = student.Email;
        }
        else if (dto.PersonType == "Staff" && dto.StaffId.HasValue)
        {
            var staff = await _db.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == dto.StaffId.Value);
            if (staff == null) return NotFound(new { message = "Staff member not found." });
            patientName = $"{staff.FirstName} {staff.LastName}".Trim();
            parentDisplayName = patientName;
            patientOrParentEmail = staff.Email;
            patientPhone = staff.Phone;

            var staffEmailLower = staff.Email?.Trim().ToLowerInvariant();
            var staffUser = !string.IsNullOrWhiteSpace(staffEmailLower)
                ? await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == staffEmailLower)
                : null;
            parentUserIdStr = staffUser != null ? $"USR-{staffUser.UserId}" : $"TEA-{staff.StaffId}";
        }
        else
        {
            return BadRequest(new { message = "Valid StudentId or StaffId is required." });
        }

        var scheduledUtc = dto.ScheduledDate == default ? DateTime.UtcNow.AddDays(1) : dto.ScheduledDate;
        var appt = new HealthFollowUpAppointment
        {
            PersonType = dto.PersonType,
            StudentId = dto.StudentId,
            StaffId = dto.StaffId,
            ScheduledDate = scheduledUtc,
            Reason = string.IsNullOrWhiteSpace(dto.Reason) ? "Growth / BMI follow-up evaluation" : dto.Reason.Trim(),
            AssignedDoctor = dto.DoctorName.Trim(),
            Status = "Scheduled",
            Notes = dto.Notes,
            BranchId = branchId,
            CreatedAt = DateTime.UtcNow
        };
        _db.HealthFollowUpAppointments.Add(appt);
        await _db.SaveChangesAsync();

        var isVirtual = string.IsNullOrWhiteSpace(dto.AppointmentMode) ||
                        dto.AppointmentMode.Trim().Equals("Virtual", StringComparison.OrdinalIgnoreCase) ||
                        dto.AppointmentMode.Trim().Equals("Online", StringComparison.OrdinalIgnoreCase);
        var meetingUrl = isVirtual ? $"https://meet.jit.si/SMS-Health-{Guid.NewGuid().ToString("N")[..8]}" : null;

        var whenFormatted = scheduledUtc.ToString("dd MMM yyyy, hh:mm tt");
        var msgSummary = $"Doctor Appointment Scheduled for {patientName} with {appt.AssignedDoctor} on {whenFormatted}. Reason: {appt.Reason}.{(isVirtual ? $" Join Virtual Consultation: {meetingUrl}" : "")}";

        // 1. In-app message & notification to Parent (and Student) or Staff member
        bool parentMessaged = false;
        if (!string.IsNullOrWhiteSpace(parentUserIdStr))
        {
            _db.DirectChatMessages.Add(new DirectChatMessage
            {
                SenderId = senderId,
                SenderName = senderName,
                SenderRole = senderRole,
                ReceiverId = parentUserIdStr,
                ReceiverName = parentDisplayName,
                ReceiverRole = dto.PersonType == "Student" ? "Parent" : "Staff",
                MessageText = $"[Health & Wellness] {msgSummary}",
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            });
            parentMessaged = true;
        }

        if (dto.PersonType == "Student" && dto.StudentId.HasValue)
        {
            _db.DirectChatMessages.Add(new DirectChatMessage
            {
                SenderId = senderId,
                SenderName = senderName,
                SenderRole = senderRole,
                ReceiverId = $"STU-{dto.StudentId.Value}",
                ReceiverName = patientName,
                ReceiverRole = "Student",
                MessageText = $"[Health & Wellness] {msgSummary}",
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            });

            await CreateDeduplicatedNotificationAsync(
                dto.StudentId.Value,
                parentUserIdInt,
                null,
                null,
                null,
                "DoctorAppointment",
                "InApp",
                $"Doctor Appointment: {patientName}",
                msgSummary,
                $"APPT:{appt.Id}");
        }

        // 2. Resolve Doctor UserId / StaffId & Email and send in-app message
        User? doctorUser = null;
        if (dto.DoctorUserId.HasValue)
        {
            doctorUser = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == dto.DoctorUserId.Value);
        }
        if (doctorUser == null && !string.IsNullOrWhiteSpace(dto.DoctorEmail))
        {
            var em = dto.DoctorEmail.Trim().ToLowerInvariant();
            doctorUser = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == em);
        }
        if (doctorUser == null)
        {
            var dn = appt.AssignedDoctor.Trim().ToLowerInvariant();
            doctorUser = await _db.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.Role == "Doctor" && u.FullName != null && u.FullName.Trim().ToLower() == dn);
            if (doctorUser == null)
            {
                var partialMatches = await _db.Users.AsNoTracking()
                    .Where(u => u.Role == "Doctor" && u.FullName != null && u.FullName.ToLower().Contains(dn))
                    .Take(2)
                    .ToListAsync();
                if (partialMatches.Count == 1)
                    doctorUser = partialMatches[0];
            }
        }

        Staff? doctorStaff = null;
        if (doctorUser == null)
        {
            var docNameLower = appt.AssignedDoctor.ToLowerInvariant();
            var docEmailLower = dto.DoctorEmail?.Trim().ToLowerInvariant();
            doctorStaff = await _db.Staff.AsNoTracking().FirstOrDefaultAsync(s =>
                (!string.IsNullOrEmpty(docEmailLower) && s.Email != null && s.Email.ToLower() == docEmailLower) ||
                ((s.FirstName + " " + s.LastName).Trim().ToLower() == docNameLower));
        }

        var doctorReceiverId = doctorUser != null
            ? $"USR-{doctorUser.UserId}"
            : (doctorStaff != null ? $"TEA-{doctorStaff.StaffId}" : null);

        bool doctorMessaged = false;
        if (!string.IsNullOrWhiteSpace(doctorReceiverId))
        {
            _db.DirectChatMessages.Add(new DirectChatMessage
            {
                SenderId = senderId,
                SenderName = senderName,
                SenderRole = senderRole,
                ReceiverId = doctorReceiverId,
                ReceiverName = doctorUser?.FullName ?? appt.AssignedDoctor,
                ReceiverRole = "Doctor",
                MessageText = $"[New Appointment #{appt.Id}] {msgSummary}",
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            });
            doctorMessaged = true;
        }

        // 2b. Create Meeting in Communication Hub (Meetings & Schedules)
        _db.Meetings.Add(new Meeting
        {
            MeetingAudience = "Individual Meeting",
            ParticipantType = dto.PersonType == "Staff" ? "Staff" : "Parent",
            ParticipantName = $"{patientName} (Doctor: {appt.AssignedDoctor})",
            ParticipantPhone = patientPhone ?? string.Empty,
            WardStudentName = dto.PersonType == "Student" ? patientName : null,
            WardAdmissionNo = studentAdmissionNo,
            WardClass = studentClassName,
            MeetingTitle = $"Doctor Appointment: {patientName}",
            Agenda = $"[APPT:{appt.Id}] {appt.Reason}{(string.IsNullOrWhiteSpace(appt.Notes) ? "" : $" — {appt.Notes}")}",
            MeetingMode = isVirtual ? "Online" : "In-Person",
            OnlineMeetingUrl = meetingUrl,
            MeetingRoom = isVirtual ? "Virtual Consultation" : "Medical Room",
            MeetingDate = scheduledUtc.Date,
            StartTime = scheduledUtc.ToString("HH:mm"),
            EndTime = scheduledUtc.AddMinutes(30).ToString("HH:mm"),
            MeetingStatus = "SCHEDULED",
            Priority = "High",
            TotalRecipients = 2,
            OrganizerName = appt.AssignedDoctor,
            OrganizerRole = "Doctor",
            CreatedAt = DateTime.UtcNow
        });

        await _db.SaveChangesAsync();

        // 3. Send Emails to both Parent & Concerned Doctor
        bool parentEmailSent = false;
        bool doctorEmailSent = false;
        if (_emailService != null)
        {
            var htmlBody = $@"
                <div style=""font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;"">
                    <h2 style=""color:#1e293b;margin-top:0;"">Doctor Appointment Scheduled</h2>
                    <p><strong>Patient:</strong> {WebUtility.HtmlEncode(patientName)} ({WebUtility.HtmlEncode(dto.PersonType)})</p>
                    <p><strong>Doctor:</strong> {WebUtility.HtmlEncode(appt.AssignedDoctor)}</p>
                    <p><strong>Scheduled Date:</strong> {WebUtility.HtmlEncode(whenFormatted)}</p>
                    <p><strong>Reason:</strong> {WebUtility.HtmlEncode(appt.Reason ?? "-")}</p>
                    {(string.IsNullOrWhiteSpace(appt.Notes) ? "" : $"<p><strong>Notes:</strong> {WebUtility.HtmlEncode(appt.Notes)}</p>")}
                    <p style=""color:#64748b;font-size:12px;"">Scheduled by {WebUtility.HtmlEncode(senderName)} via Pirnav School Health &amp; Wellness.</p>
                </div>";

            if (!string.IsNullOrWhiteSpace(patientOrParentEmail))
            {
                parentEmailSent = await _emailService.SendHealthAlertEmailAsync(
                    patientOrParentEmail,
                    parentDisplayName,
                    $"Doctor Appointment Scheduled for {patientName}",
                    htmlBody);
            }

            var docEmail = doctorUser?.Email ?? dto.DoctorEmail;
            if (!string.IsNullOrWhiteSpace(docEmail))
            {
                doctorEmailSent = await _emailService.SendHealthAlertEmailAsync(
                    docEmail,
                    appt.AssignedDoctor,
                    $"New Health Appointment: {patientName} ({whenFormatted})",
                    htmlBody);
            }
        }

        // Individual doctor appointments are delivered strictly to the concerned
        // student/parent (or staff) and assigned doctor via DirectChatMessages,
        // InfirmaryParentNotifications, Meetings, and email — never as a broadcast Circular.
        await LogHealthAuditAsync("HEALTH_APPOINTMENT_BOOK", $"Booked AppointmentId={appt.Id} for {dto.PersonType} ID={dto.StudentId ?? dto.StaffId} with {appt.AssignedDoctor}");

        return Ok(new
        {
            appointment = appt,
            onlineMeetingUrl = meetingUrl,
            parentMessaged,
            parentEmailSent,
            doctorMessaged,
            doctorEmailSent
        });
    }

    [HttpPatch("appointments/{id:int}/status")]
    [RequirePermission("health.clinical.visits_rx.edit")]
    public async Task<IActionResult> UpdateAppointmentStatus(int id, [FromBody] AppointmentStatusUpdateDto dto)
    {
        if (!IsHealthAdminOrPrincipal()) return Forbid();
        var appt = await _db.HealthFollowUpAppointments.FirstOrDefaultAsync(a => a.Id == id);
        if (appt == null) return NotFound();

        appt.Status = string.IsNullOrWhiteSpace(dto.Status) ? appt.Status : dto.Status.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Notes)) appt.Notes = dto.Notes.Trim();
        await _db.SaveChangesAsync();
        await LogHealthAuditAsync("HEALTH_APPOINTMENT_STATUS", $"AppointmentId={id}, Status={appt.Status}");
        return Ok(appt);
    }

    #endregion
}

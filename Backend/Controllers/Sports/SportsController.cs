using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos.Sports;
using SMS.Api.Models;
using SMS.Api.Models.Sports;
using SMS.Api.Services.Interfaces.Parent;
using SMS.Api.Services.Interfaces.Sports;

namespace SMS.Api.Controllers.Sports
{
    [ApiController]
    [Route("api/sports")]
    [Route("api/v1/sports")]
    [Authorize]
    [Tags("Sports Management")]
    public class SportsController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IParentService _parentService;
        private readonly ISportsIncidentNotificationService? _incidentNotificationService;

        public SportsController(
            AppDbContext context,
            IParentService parentService,
            ISportsIncidentNotificationService? incidentNotificationService = null)
        {
            _context = context;
            _parentService = parentService;
            _incidentNotificationService = incidentNotificationService;
        }

        private string GetUserRole() =>
            User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? "Staff";

        private string GetUserName() =>
            User.FindFirst(ClaimTypes.Name)?.Value
            ?? User.FindFirst("name")?.Value
            ?? User.FindFirst(ClaimTypes.Email)?.Value
            ?? "System";

        private string GetUserEmail() =>
            User.FindFirst(ClaimTypes.Email)?.Value
            ?? User.FindFirst("email")?.Value
            ?? string.Empty;

        private bool TryGetAuthenticatedUserId(out int userId)
        {
            userId = 0;
            var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                        ?? User.FindFirst("id")?.Value
                        ?? User.FindFirst("sub")?.Value;
            return int.TryParse(claim, out userId) && userId > 0;
        }

        private bool IsFullSportsAdmin()
        {
            if (HttpContext?.GetEndpoint()?.Metadata.GetMetadata<RequirePermissionAttribute>() != null)
                return true;
            var r = GetUserRole().ToLowerInvariant().Replace("_", " ").Trim();
            return r == "superadmin" || r == "super admin" || r == "admin" || r == "school admin" || r == "principal" || r.Contains("sports hod") || r == "head of physical education";
        }

        private bool IsSportsCoachRole()
        {
            var r = GetUserRole().ToLowerInvariant().Replace("_", " ").Trim();
            return r.Contains("coach") || r.Contains("physical education") || r == "sports coordinator" || r == "yoga instructor";
        }

        private bool IsTeacherRole()
        {
            var r = GetUserRole().ToLowerInvariant().Replace("_", " ").Trim();
            return r == "teacher" || r == "faculty" || r == "class teacher";
        }

        private bool IsStudentRole() =>
            GetUserRole().Trim().Equals("Student", StringComparison.OrdinalIgnoreCase);

        private bool IsParentRole() =>
            GetUserRole().Trim().Equals("Parent", StringComparison.OrdinalIgnoreCase);

        private bool IsAdminOrCoach() => IsFullSportsAdmin() || IsSportsCoachRole();

        private static int GetNaturalClassRank(string? className)
        {
            var normalized = (className ?? string.Empty).Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(normalized)) return 9999;
            if (normalized.Contains("nursery") || normalized.Contains("play")) return 1;
            if (normalized.Contains("lkg") || normalized.Contains("pp1") || normalized.Contains("pre-kg") || normalized.Contains("pre kg")) return 2;
            if (normalized.Contains("ukg") || normalized.Contains("pp2") || normalized == "kg" || normalized.EndsWith(" kg")) return 3;

            var match = System.Text.RegularExpressions.Regex.Match(normalized, @"\d+");
            if (match.Success && int.TryParse(match.Value, out var gradeNum))
            {
                return 10 + gradeNum;
            }
            return 999;
        }

        private async Task<List<int>?> GetScopedStudentIdsAsync()
        {
            if (IsStudentRole())
            {
                if (!TryGetAuthenticatedUserId(out var uid)) return new List<int>();
                var sid = await _parentService.GetStudentIdForUserAsync(uid);
                return sid.HasValue ? new List<int> { sid.Value } : new List<int>();
            }
            if (IsParentRole())
            {
                if (!TryGetAuthenticatedUserId(out var uid)) return new List<int>();
                var children = await _parentService.GetChildrenByUserIdAsync(uid);
                return children.Select(c => c.StudentId).Distinct().ToList();
            }
            return null; // null means unrestricted (staff/coach/admin)
        }

        private async Task<bool> CanAccessStudentAsync(int studentId)
        {
            var scoped = await GetScopedStudentIdsAsync();
            if (scoped == null) return true;
            return scoped.Contains(studentId);
        }

        private async Task<CoachAssignment?> GetCurrentCoachProfileAsync()
        {
            var email = GetUserEmail();
            var name = GetUserName();
            if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(name)) return null;
            return await _context.CoachAssignments.AsNoTracking()
                .FirstOrDefaultAsync(c => !c.IsDeleted &&
                    ((!string.IsNullOrWhiteSpace(email) && c.Email != null && c.Email.ToLower() == email.ToLower()) ||
                     (!string.IsNullOrWhiteSpace(name) && c.CoachName.ToLower() == name.ToLower())));
        }

        private async Task<bool> IsTeacherAssignedToSportsAsync(int? sportId, string? className, int? timetableId)
        {
            if (IsAdminOrCoach()) return true;
            if (!IsTeacherRole()) return false;

            var email = GetUserEmail();
            var name = GetUserName();
            var staffMatch = await _context.Staff.AsNoTracking()
                .Where(s => s.IsActive != false &&
                    ((!string.IsNullOrWhiteSpace(email) && s.Email != null && s.Email.ToLower() == email.ToLower()) ||
                     (!string.IsNullOrWhiteSpace(name) && ((s.FirstName ?? "") + " " + (s.LastName ?? "")).Trim().ToLower() == name.ToLower())))
                .FirstOrDefaultAsync();

            if (staffMatch != null)
            {
                var coachLink = await _context.CoachAssignments.AsNoTracking()
                    .FirstOrDefaultAsync(c => !c.IsDeleted && c.StaffId == staffMatch.StaffId);
                if (coachLink != null) return true;
            }

            if (timetableId.HasValue)
            {
                var slot = await _context.SportsTimetables.AsNoTracking()
                    .FirstOrDefaultAsync(t => t.TimetableId == timetableId.Value && !t.IsDeleted);
                if (slot != null && !string.IsNullOrWhiteSpace(slot.ClassName))
                    className = slot.ClassName;
            }

            if (!string.IsNullOrWhiteSpace(className) && staffMatch != null)
            {
                var cls = await _context.Classes.AsNoTracking().FirstOrDefaultAsync(c => c.ClassName == className);
                if (cls != null)
                {
                    var teachesClass = await _context.TeacherAssignments.AsNoTracking()
                        .AnyAsync(tt => tt.ClassId == cls.ClassId && tt.TeacherId == staffMatch.StaffId);
                    if (teachesClass) return true;
                }
            }

            return false;
        }

        private static List<int> DeserializeIntList(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<int>();
            try
            {
                return JsonSerializer.Deserialize<List<int>>(json) ?? new List<int>();
            }
            catch
            {
                return new List<int>();
            }
        }

        private static string SerializeIntList(IEnumerable<int>? list) =>
            JsonSerializer.Serialize((list ?? Array.Empty<int>()).Where(x => x > 0).Distinct().ToList());

        /// <summary>
        /// Runs multi-step write operations inside EF Core's configured execution strategy so
        /// retrying strategies (such as MySqlRetryingExecutionStrategy) support explicit transactions.
        /// </summary>
        private async Task<IActionResult> ExecuteInTransactionAsync(Func<Task<IActionResult>> operation)
        {
            var strategy = _context.Database.CreateExecutionStrategy();
            return await strategy.ExecuteAsync(async () =>
            {
                _context.ChangeTracker.Clear();
                await using var tx = await _context.Database.BeginTransactionAsync();
                var result = await operation();
                if ((result is ObjectResult obj && obj.StatusCode.HasValue && obj.StatusCode.Value >= 400) ||
                    (result is StatusCodeResult statusRes && statusRes.StatusCode >= 400))
                {
                    await tx.RollbackAsync();
                    return result;
                }

                await tx.CommitAsync();
                return result;
            });
        }

        private string? ResolveBranch(string? branch)
        {
            var b = !string.IsNullOrWhiteSpace(branch)
                ? branch.Trim()
                : Request.Headers["X-Branch-Id"].FirstOrDefault()?.Trim();
            if (string.IsNullOrWhiteSpace(b) || b.Equals("All", StringComparison.OrdinalIgnoreCase) || b.Equals("All Branches", StringComparison.OrdinalIgnoreCase))
                return null;
            return b;
        }

        private string? ResolveAcademicYear(string? ay)
        {
            var val = !string.IsNullOrWhiteSpace(ay)
                ? ay.Trim()
                : Request.Headers["X-Academic-Year-Id"].FirstOrDefault()?.Trim();
            if (string.IsNullOrWhiteSpace(val) || val.Equals("All", StringComparison.OrdinalIgnoreCase))
                return null;
            return val;
        }

        private static List<string> DeserializeList(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<string>();
            try
            {
                return JsonSerializer.Deserialize<List<string>>(json) ?? new List<string>();
            }
            catch
            {
                return json.Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => s.Trim()).ToList();
            }
        }

        private static string SerializeList(IEnumerable<string>? list) =>
            JsonSerializer.Serialize((list ?? Array.Empty<string>()).Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToList());

        private static int ParseTimeToMinutes(string? timeStr)
        {
            if (string.IsNullOrWhiteSpace(timeStr)) return -1;
            var clean = timeStr.Trim();
            if (DateTime.TryParseExact(clean, new[] { "hh:mm tt", "h:mm tt", "HH:mm", "H:mm" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt))
            {
                return dt.Hour * 60 + dt.Minute;
            }
            return -1;
        }

        private static bool TimesOverlap(string s1, string e1, string s2, string e2)
        {
            var aStart = ParseTimeToMinutes(s1);
            var aEnd = ParseTimeToMinutes(e1);
            var bStart = ParseTimeToMinutes(s2);
            var bEnd = ParseTimeToMinutes(e2);
            if (aStart < 0 || aEnd < 0 || bStart < 0 || bEnd < 0) return false;
            return aStart < bEnd && aEnd > bStart;
        }

        private static string ComputeEquipmentStatus(int total, int available)
        {
            if (available <= 0) return "Out of Stock";
            if (total > 0 && available <= Math.Max(2, (int)Math.Ceiling(total * 0.2))) return "Low Stock";
            return "Active";
        }

        private static readonly System.Text.RegularExpressions.Regex SportsDepartmentWordRegex =
            new(@"\b(physical\s+education|phys\.?\s*ed\.?|sports?)\b",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);

        private static readonly HashSet<string> ExactSportsDeptCodes = new(StringComparer.OrdinalIgnoreCase)
        {
            "PE", "PES", "PED", "PHY-ED", "PHYED", "SPORTS", "SPT"
        };

        private static string? TruncateMax(string? value, int maxLength)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            var trimmed = value.Trim();
            return trimmed.Length <= maxLength ? trimmed : trimmed.Substring(0, maxLength);
        }

        private static readonly System.Text.RegularExpressions.Regex SportsSubjectWordRegex =
            new(@"\b(physical\s+education|phys\.?\s*ed\.?|sports?|p\.?\s*e\.?|p\.?\s*t\.?|games?|athletics|yoga|swimming)\b",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);

        private static int GetDaySortIndex(string? dayOfWeek) => (dayOfWeek ?? "").Trim().ToLowerInvariant() switch
        {
            "monday" => 1,
            "tuesday" => 2,
            "wednesday" => 3,
            "thursday" => 4,
            "friday" => 5,
            "saturday" => 6,
            "sunday" => 7,
            _ => 99
        };

        private static bool DateRangesOverlap(DateTime? aFrom, DateTime? aTo, DateTime? bFrom, DateTime? bTo)
        {
            if (!aFrom.HasValue && !aTo.HasValue) return true;
            if (!bFrom.HasValue && !bTo.HasValue) return true;

            var aStart = (aFrom ?? aTo)!.Value.Date;
            var aEnd = (aTo ?? aFrom)!.Value.Date;
            var bStart = (bFrom ?? bTo)!.Value.Date;
            var bEnd = (bTo ?? bFrom)!.Value.Date;

            return aStart <= bEnd && aEnd >= bStart;
        }

        private async Task<string?> FindTimetableConflictMessageAsync(UpsertTimetableDto dto, string? resolvedBranch, int? excludeTimetableId = null)
        {
            var existingSameDay = await _context.SportsTimetables.AsNoTracking()
                .Where(t => !t.IsDeleted
                    && (!excludeTimetableId.HasValue || t.TimetableId != excludeTimetableId.Value)
                    && t.Status == "Active"
                    && t.AcademicYear == dto.AcademicYear.Trim()
                    && t.DayOfWeek == dto.DayOfWeek
                    && (resolvedBranch == null || t.BranchName == null || t.BranchName == resolvedBranch))
                .ToListAsync();

            var newFrom = dto.IsTemporary ? dto.EffectiveFrom : null;
            var newTo = dto.IsTemporary ? (dto.EffectiveTo ?? dto.EffectiveFrom) : null;

            foreach (var slot in existingSameDay)
            {
                var slotFrom = slot.IsTemporary ? slot.EffectiveFrom : null;
                var slotTo = slot.IsTemporary ? (slot.EffectiveTo ?? slot.EffectiveFrom) : null;
                if (!DateRangesOverlap(newFrom, newTo, slotFrom, slotTo)) continue;
                if (!TimesOverlap(dto.StartTime, dto.EndTime, slot.StartTime, slot.EndTime)) continue;

                if (dto.CoachId.HasValue && slot.CoachId == dto.CoachId)
                    return $"Schedule conflict: Coach already assigned on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime}).";
                if (!string.IsNullOrWhiteSpace(dto.GroundVenue) && slot.GroundVenue.Equals(dto.GroundVenue.Trim(), StringComparison.OrdinalIgnoreCase))
                    return $"Venue conflict: {dto.GroundVenue} is already booked on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime}).";
                if (!string.IsNullOrWhiteSpace(dto.ClassName) && string.Equals(slot.ClassName, dto.ClassName.Trim(), StringComparison.OrdinalIgnoreCase) &&
                    (string.IsNullOrWhiteSpace(dto.SectionName) || string.IsNullOrWhiteSpace(slot.SectionName) || string.Equals(slot.SectionName, dto.SectionName.Trim(), StringComparison.OrdinalIgnoreCase)))
                    return $"Class schedule conflict: {dto.ClassName} {dto.SectionName ?? ""} already has a sports session on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime}).".Trim();
            }

            return null;
        }

        private static bool IsSportsOrPeDepartment(string? departmentName, string? departmentCode = null)
        {
            var code = (departmentCode ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(code) && ExactSportsDeptCodes.Contains(code))
            {
                return true;
            }

            if (string.IsNullOrWhiteSpace(departmentName)) return false;
            var name = departmentName.Trim();

            // Explicitly exclude non-sports departments that contain substrings like "sport" (e.g., "Transport")
            if (name.Contains("transport", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            return SportsDepartmentWordRegex.IsMatch(name);
        }

        private async Task<List<(int DepartmentId, string DepartmentName, string? DepartmentCode)>> GetConfiguredSportsDepartmentsAsync()
        {
            var activeDepts = await _context.Departments
                .AsNoTracking()
                .Where(d => (string.IsNullOrEmpty(d.Status) || d.Status.ToLower() == "active") && !string.IsNullOrWhiteSpace(d.DepartmentName))
                .Select(d => new { d.DepartmentId, d.DepartmentName, d.DepartmentCode })
                .ToListAsync();

            return activeDepts
                .Where(d => IsSportsOrPeDepartment(d.DepartmentName, d.DepartmentCode))
                .Select(d => (d.DepartmentId, d.DepartmentName.Trim(), d.DepartmentCode?.Trim()))
                .ToList();
        }

        private static bool IsSportsDepartmentStaff(string? department, IReadOnlySet<string> configuredSportsDeptNames)
        {
            if (string.IsNullOrWhiteSpace(department) || configuredSportsDeptNames.Count == 0)
            {
                return false;
            }

            var dept = department.Trim();
            return configuredSportsDeptNames.Contains(dept);
        }

        private static bool StaffMatchesBranch(string? staffBranch, string? branchFilter)
        {
            if (string.IsNullOrWhiteSpace(branchFilter)) return true;
            if (string.IsNullOrWhiteSpace(staffBranch)) return true;
            var sb = staffBranch.Trim().ToLowerInvariant();
            var bf = branchFilter.Trim().ToLowerInvariant();
            var bfBase = bf.Replace(" branch", "").Replace(" campus", "").Trim();
            return sb == bf || sb == bfBase || sb.Contains(bfBase) || bf.Contains(sb);
        }

        private static SportDto MapSportToDto(Sport s, int registeredCount = 0, int teamCount = 0) => new()
        {
            SportId = s.SportId,
            SportCode = s.SportCode,
            SportName = s.SportName,
            SportCategory = s.SportCategory,
            SportType = s.SportType,
            Description = s.Description,
            MinPlayers = s.MinPlayers,
            MaxPlayers = s.MaxPlayers,
            GenderEligibility = s.GenderEligibility,
            AgeGroup = s.AgeGroup,
            RequiredEquipment = DeserializeList(s.RequiredEquipmentJson),
            ImageUrl = s.ImageUrl,
            Status = s.Status,
            BranchName = s.BranchName,
            RegisteredCount = registeredCount,
            TeamCount = teamCount,
            CreatedAt = s.CreatedAt
        };

        private static CoachDto MapCoachFromStaff(CoachAssignment c, Staff staff, List<Sport> validSports, List<Models.AcademicManagement.ClassGrade> validClasses) => new()
        {
            CoachId = c.CoachId,
            CoachCode = c.CoachCode,
            StaffId = c.StaffId,
            EmployeeId = staff.EmployeeId,
            CoachName = c.CoachName,
            Department = c.Department,
            Designation = c.Designation,
            SportSpecialization = validSports.Select(s => s.SportName).ToList(),
            Certifications = c.Certifications,
            AssignedSportIds = validSports.Select(s => s.SportId).ToList(),
            Qualification = c.Qualification,
            Experience = c.Experience,
            ContactNumber = c.ContactNumber,
            Email = c.Email,
            AssignedClassIds = validClasses.Select(cls => cls.ClassId).ToList(),
            AssignedClasses = validClasses.Where(cls => !string.IsNullOrWhiteSpace(cls.ClassName)).Select(cls => cls.ClassName!.Trim()).ToList(),
            EmploymentType = c.EmploymentType,
            EmploymentStatus = staff.IsActive != false ? "Active" : "Inactive",
            IsStaffActive = staff.IsActive != false,
            JoiningDate = c.JoiningDate,
            Status = staff.IsActive != false ? c.Status : "Inactive",
            BranchName = c.BranchName
        };

        private static RegistrationDto MapRegistrationToDto(SportsRegistration r, bool canSeeMedical, int? eventApprovedCount = null) => new()
        {
            RegistrationId = r.RegistrationId,
            RegistrationCode = r.RegistrationCode,
            AcademicYear = r.AcademicYear,
            StudentId = r.StudentId,
            AdmissionNumber = r.Student?.AdmissionNumber ?? "",
            StudentName = r.Student?.StudentName ?? "",
            ClassName = r.Student?.ClassGrade?.ClassName ?? "",
            SectionName = r.Student?.ClassSection?.SectionName ?? "",
            Gender = r.Student?.Gender,
            DateOfBirth = r.Student?.DateOfBirth,
            SportId = r.SportId,
            SportName = r.Sport?.SportName ?? "",
            EventId = r.EventId,
            EventCode = r.Event?.EventCode,
            EventName = r.Event?.EventName,
            EventMaxParticipants = r.Event != null && string.Equals(r.Event.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase)
                ? null
                : r.Event?.MaxParticipants,
            EventApprovedCount = eventApprovedCount,
            RegistrationDate = r.RegistrationDate,
            ParticipationCategory = r.ParticipationCategory,
            SkillLevel = r.SkillLevel,
            PreviousExperience = r.PreviousExperience,
            PreviousAchievements = r.PreviousAchievements,
            MedicalFitnessStatus = r.MedicalFitnessStatus,
            MedicalCertificateUrl = canSeeMedical ? r.MedicalCertificateUrl : null,
            MedicalRestrictions = canSeeMedical ? r.MedicalRestrictions : null,
            EmergencyContact = canSeeMedical ? r.EmergencyContact : null,
            FitnessAssessmentDate = canSeeMedical ? r.FitnessAssessmentDate : null,
            ParentConsent = r.ParentConsent,
            ConsentStatus = r.ConsentStatus,
            ConsentDate = r.ConsentDate,
            ConsentDocumentUrl = r.ConsentDocumentUrl,
            AssignedCoachId = r.AssignedCoachId,
            AssignedCoachName = r.AssignedCoach?.CoachName,
            RegistrationStatus = r.RegistrationStatus,
            Remarks = r.Remarks,
            BranchName = r.BranchName
        };

        private IQueryable<SportsTeam> BuildTeamsQuery() => _context.SportsTeams
            .AsNoTracking()
            .Include(t => t.Sport)
            .Include(t => t.AssignedCoach)
            .Include(t => t.CaptainStudent)
            .Include(t => t.ViceCaptainStudent)
            .Include(t => t.Members.Where(m => !m.IsDeleted))
                .ThenInclude(m => m.Student).ThenInclude(st => st.ClassGrade)
            .Include(t => t.Members.Where(m => !m.IsDeleted))
                .ThenInclude(m => m.Student).ThenInclude(st => st.ClassSection)
            .Where(t => !t.IsDeleted);

        private static TeamDto MapTeamToDto(SportsTeam t, int achievementsCount = 0) => new()
        {
            TeamId = t.TeamId,
            TeamCode = t.TeamCode,
            TeamName = t.TeamName,
            AcademicYear = t.AcademicYear,
            SportId = t.SportId,
            SportName = t.Sport?.SportName ?? "",
            TeamCategory = t.TeamCategory,
            ClassGroup = t.ClassGroup,
            Section = t.Section,
            AgeCategory = t.AgeCategory,
            CaptainStudentId = t.CaptainStudentId,
            CaptainName = t.CaptainStudent?.StudentName,
            ViceCaptainStudentId = t.ViceCaptainStudentId,
            ViceCaptainName = t.ViceCaptainStudent?.StudentName,
            AssignedCoachId = t.AssignedCoachId,
            AssignedCoachName = t.AssignedCoach?.CoachName,
            MaxTeamSize = t.MaxTeamSize,
            FormationDate = t.FormationDate,
            TeamStatus = t.TeamStatus,
            BranchName = t.BranchName,
            MembersCount = t.Members.Count,
            AchievementsCount = achievementsCount,
            Members = t.Members.Select(m => new TeamMemberDto
            {
                TeamMemberId = m.TeamMemberId,
                StudentId = m.StudentId,
                AdmissionNumber = m.Student?.AdmissionNumber ?? "",
                StudentName = m.Student?.StudentName ?? "",
                ClassName = m.Student?.ClassGrade?.ClassName ?? "",
                SectionName = m.Student?.ClassSection?.SectionName ?? "",
                Gender = m.Student?.Gender,
                Position = m.Position,
                JerseyNumber = m.JerseyNumber,
                MemberRole = t.CaptainStudentId == m.StudentId ? "Captain" : t.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : "Player",
                FitnessStatus = m.FitnessStatus,
                JoinedDate = m.JoinedDate
            }).ToList()
        };

        private static SportsEventDto MapEventToDto(SportsEvent e) => new()
        {
            EventId = e.EventId,
            EventCode = e.EventCode,
            EventName = e.EventName,
            AcademicYear = e.AcademicYear,
            EventType = e.EventType,
            SportId = e.SportId,
            SportName = e.Sport?.SportName ?? "",
            CompetitionLevel = e.CompetitionLevel,
            ParticipantType = string.Equals(e.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase) ? "Team" : "Individual",
            EventDate = e.EventDate,
            StartTime = e.StartTime,
            EndTime = e.EndTime,
            Venue = e.Venue,
            EligibleClasses = DeserializeList(e.EligibleClassesJson),
            GenderCategory = e.GenderCategory,
            AgeCategory = e.AgeCategory,
            MaxParticipants = e.MaxParticipants,
            RegistrationStartDate = e.RegistrationStartDate,
            RegistrationDeadline = e.RegistrationDeadline,
            EventCoordinator = e.EventCoordinator,
            ParticipatingSchools = DeserializeList(e.ParticipatingSchoolsJson),
            WinnerName = e.WinnerName,
            RunnerUpName = e.RunnerUpName,
            MatchesCount = e.Matches.Count,
            AssignedCoachId = e.AssignedCoachId,
            AssignedCoachName = e.AssignedCoach?.CoachName,
            EventDescription = e.EventDescription,
            EventStatus = e.EventStatus,
            BranchName = e.BranchName,
            ParticipantsCount = e.Participants.Count
        };

        private static SportsTimetableDto MapTimetableToDto(SportsTimetable t) => new()
        {
            TimetableId = t.TimetableId,
            TimetableCode = t.TimetableCode,
            AcademicYear = t.AcademicYear,
            SportId = t.SportId,
            SportName = t.Sport?.SportName ?? "",
            ClassId = t.ClassId,
            ClassName = t.ClassName,
            SectionId = t.SectionId,
            SectionName = t.SectionName,
            CoachId = t.CoachId,
            CoachName = t.Coach?.CoachName,
            DayOfWeek = t.DayOfWeek,
            StartTime = t.StartTime,
            EndTime = t.EndTime,
            GroundVenue = t.GroundVenue,
            SessionType = t.SessionType,
            SessionTitle = t.SessionTitle,
            IsTemporary = t.IsTemporary,
            EffectiveFrom = t.EffectiveFrom,
            EffectiveTo = t.EffectiveTo,
            EventId = t.EventId,
            EventName = t.Event?.EventName,
            Source = "Temporary",
            IsReadOnly = false,
            MaxStudents = t.MaxStudents,
            Remarks = t.Remarks,
            Status = t.Status,
            BranchName = t.BranchName
        };

        private static SportsResultDto MapResultToDto(SportsResult r) => new()
        {
            ResultId = r.ResultId,
            ResultCode = r.ResultCode,
            AcademicYear = r.AcademicYear,
            EventId = r.EventId,
            EventName = r.Event?.EventName ?? "",
            EventStatus = r.Event?.EventStatus ?? "",
            SportId = r.SportId,
            SportName = r.Sport?.SportName ?? "",
            CompetitionLevel = r.CompetitionLevel,
            CompetitionCategory = r.CompetitionCategory,
            ParticipantType = r.ParticipantType,
            StudentId = r.StudentId,
            StudentName = r.Student?.StudentName,
            AdmissionNumber = r.Student?.AdmissionNumber,
            TeamId = r.TeamId,
            TeamName = r.Team?.TeamName,
            MatchRound = r.MatchRound,
            Score = r.Score,
            Position = r.Position,
            MedalType = r.MedalType,
            AchievementTitle = r.AchievementTitle,
            AchievementDescription = r.AchievementDescription,
            AchievementDate = r.AchievementDate,
            CertificateNumber = r.CertificateNumber,
            CertificateFileUrl = r.CertificateFileUrl,
            Remarks = r.Remarks
        };

        private static SportsEquipmentDto MapEquipmentToDto(SportsEquipment e) => new()
        {
            EquipmentId = e.EquipmentId,
            EquipmentCode = e.EquipmentCode,
            EquipmentName = e.EquipmentName,
            SportId = e.SportId,
            SportName = e.Sport?.SportName,
            SportCategory = e.SportCategory,
            EquipmentType = e.EquipmentType,
            TotalQuantity = e.TotalQuantity,
            AvailableQuantity = e.AvailableQuantity,
            IssuedQuantity = Math.Max(0, e.TotalQuantity - e.AvailableQuantity - e.DamagedQuantity - e.LostQuantity),
            DamagedQuantity = e.DamagedQuantity,
            LostQuantity = e.LostQuantity,
            PurchaseDate = e.PurchaseDate,
            PurchaseCost = e.PurchaseCost,
            SupplierName = e.SupplierName,
            StorageLocation = e.StorageLocation,
            EquipmentCondition = e.EquipmentCondition,
            AssignedCoachId = e.AssignedCoachId,
            AssignedCoachName = e.AssignedCoach?.CoachName,
            Status = e.Status,
            BranchName = e.BranchName
        };

        private static EquipmentTransactionDto MapEquipmentTransactionToDto(SportsEquipmentTransaction t) => new()
        {
            TransactionId = t.TransactionId,
            TransactionCode = t.TransactionCode,
            EquipmentId = t.EquipmentId,
            EquipmentName = t.Equipment?.EquipmentName ?? "",
            EquipmentCode = t.Equipment?.EquipmentCode ?? "",
            TransactionType = t.TransactionType,
            Quantity = t.Quantity,
            CoachId = t.CoachId,
            CoachName = t.Coach?.CoachName,
            IssuedToName = t.IssuedToName,
            IssuedDate = t.IssuedDate,
            ExpectedReturnDate = t.ExpectedReturnDate,
            ReturnedDate = t.ReturnedDate,
            ConditionOnReturn = t.ConditionOnReturn,
            ReturnedQuantity = t.ReturnedQuantity,
            DamagedQuantity = t.DamagedQuantity,
            LostQuantity = t.LostQuantity,
            Remarks = t.Remarks,
            HandledBy = t.HandledBy,
            Status = t.Status
        };

        private static SportsIncidentDto MapIncidentToDto(SportsIncident i) => new()
        {
            IncidentId = i.IncidentId,
            IncidentCode = i.IncidentCode,
            AcademicYear = i.AcademicYear,
            StudentId = i.StudentId,
            AdmissionNumber = i.Student?.AdmissionNumber ?? "",
            StudentName = i.Student?.StudentName ?? "",
            ClassName = i.Student?.ClassGrade?.ClassName ?? "",
            SectionName = i.Student?.ClassSection?.SectionName ?? "",
            SportId = i.SportId,
            SportName = i.Sport?.SportName ?? "",
            EventId = i.EventId,
            EventName = i.Event?.EventName,
            TimetableId = i.TimetableId,
            TimetableSummary = i.Timetable != null ? $"{i.Timetable.DayOfWeek} {i.Timetable.StartTime}" : null,
            IncidentDateTime = i.IncidentDateTime,
            InjuryDescription = i.InjuryDescription,
            InjuryType = i.InjuryType,
            Severity = i.Severity,
            FirstAidProvided = i.FirstAidProvided,
            FirstAidDetails = i.FirstAidDetails,
            HospitalReferral = i.HospitalReferral,
            HospitalDetails = i.HospitalDetails,
            ParentNotified = i.ParentNotified,
            ParentNotifiedAt = i.ParentNotifiedAt,
            RecoveryStatus = i.RecoveryStatus,
            FollowUpRemarks = i.FollowUpRemarks,
            ReportedBy = i.ReportedBy,
            BranchName = i.BranchName
        };

        private async Task<Dictionary<int, (string AdmissionNumber, string StudentName, string ClassName, string SectionName, string? Gender)>> LoadStudentInfoMapAsync(IEnumerable<int> studentIds)
        {
            var ids = studentIds.Where(id => id > 0).Distinct().ToList();
            if (ids.Count == 0) return new();

            var students = await _context.Students.AsNoTracking()
                .Where(s => ids.Contains(s.StudentId))
                .Select(s => new { s.StudentId, s.AdmissionNumber, s.StudentName, s.Gender, s.ClassId, s.SectionId })
                .ToListAsync();

            var classIds = students.Select(s => s.ClassId).Where(id => id > 0).Distinct().ToList();
            var sectionIds = students.Select(s => s.SectionId).Where(id => id > 0).Distinct().ToList();

            var classNames = classIds.Count > 0
                ? await _context.Classes.AsNoTracking().Where(c => classIds.Contains(c.ClassId)).ToDictionaryAsync(c => c.ClassId, c => c.ClassName ?? "")
                : new Dictionary<int, string>();
            var sectionNames = sectionIds.Count > 0
                ? await _context.ClassSections.AsNoTracking().Where(s => sectionIds.Contains(s.SectionId)).ToDictionaryAsync(s => s.SectionId, s => s.SectionName)
                : new Dictionary<int, string>();

            return students.ToDictionary(
                s => s.StudentId,
                s => (
                    s.AdmissionNumber,
                    s.StudentName,
                    classNames.GetValueOrDefault(s.ClassId, ""),
                    sectionNames.GetValueOrDefault(s.SectionId, ""),
                    s.Gender));
        }

        private async Task<RegistrationDto> BuildRegistrationDtoAsync(SportsRegistration r, bool canSeeMedical)
        {
            var studentMap = await LoadStudentInfoMapAsync(new[] { r.StudentId });
            studentMap.TryGetValue(r.StudentId, out var st);
            var dob = await _context.Students.AsNoTracking().Where(s => s.StudentId == r.StudentId).Select(s => s.DateOfBirth).FirstOrDefaultAsync();
            var sportName = await _context.Sports.AsNoTracking().Where(sp => sp.SportId == r.SportId).Select(sp => sp.SportName).FirstOrDefaultAsync() ?? "";
            var coachName = r.AssignedCoachId.HasValue
                ? await _context.CoachAssignments.AsNoTracking().Where(c => c.CoachId == r.AssignedCoachId.Value).Select(c => c.CoachName).FirstOrDefaultAsync()
                : null;
            SportsEvent? ev = null;
            int? eventApprovedCount = null;
            if (r.EventId.HasValue)
            {
                ev = await _context.SportsEvents.AsNoTracking().FirstOrDefaultAsync(e => e.EventId == r.EventId.Value && !e.IsDeleted);
                if (ev != null)
                {
                    eventApprovedCount = await GetEventApprovedParticipantCountAsync(ev.EventId);
                }
            }

            return new RegistrationDto
            {
                RegistrationId = r.RegistrationId,
                RegistrationCode = r.RegistrationCode,
                AcademicYear = r.AcademicYear,
                StudentId = r.StudentId,
                AdmissionNumber = st.AdmissionNumber ?? "",
                StudentName = st.StudentName ?? "",
                ClassName = st.ClassName ?? "",
                SectionName = st.SectionName ?? "",
                Gender = st.Gender,
                DateOfBirth = dob,
                SportId = r.SportId,
                SportName = sportName,
                EventId = r.EventId,
                EventCode = ev?.EventCode,
                EventName = ev?.EventName,
                EventMaxParticipants = ev != null && string.Equals(ev.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase)
                    ? null
                    : ev?.MaxParticipants,
                EventApprovedCount = eventApprovedCount,
                RegistrationDate = r.RegistrationDate,
                ParticipationCategory = r.ParticipationCategory,
                SkillLevel = r.SkillLevel,
                PreviousExperience = r.PreviousExperience,
                PreviousAchievements = r.PreviousAchievements,
                MedicalFitnessStatus = r.MedicalFitnessStatus,
                MedicalCertificateUrl = canSeeMedical ? r.MedicalCertificateUrl : null,
                MedicalRestrictions = canSeeMedical ? r.MedicalRestrictions : null,
                EmergencyContact = canSeeMedical ? r.EmergencyContact : null,
                FitnessAssessmentDate = canSeeMedical ? r.FitnessAssessmentDate : null,
                ParentConsent = r.ParentConsent,
                ConsentStatus = r.ConsentStatus,
                ConsentDate = r.ConsentDate,
                ConsentDocumentUrl = r.ConsentDocumentUrl,
                AssignedCoachId = r.AssignedCoachId,
                AssignedCoachName = coachName,
                RegistrationStatus = r.RegistrationStatus,
                Remarks = r.Remarks,
                BranchName = r.BranchName
            };
        }

        private async Task<TeamDto> BuildTeamDtoAsync(SportsTeam t, List<SportsTeamMember> members, string sportName)
        {
            var studentIds = members.Select(m => m.StudentId).ToList();
            if (t.CaptainStudentId.HasValue) studentIds.Add(t.CaptainStudentId.Value);
            if (t.ViceCaptainStudentId.HasValue) studentIds.Add(t.ViceCaptainStudentId.Value);
            var studentMap = await LoadStudentInfoMapAsync(studentIds);
            var coachName = t.AssignedCoachId.HasValue
                ? await _context.CoachAssignments.AsNoTracking().Where(c => c.CoachId == t.AssignedCoachId.Value).Select(c => c.CoachName).FirstOrDefaultAsync()
                : null;

            return new TeamDto
            {
                TeamId = t.TeamId,
                TeamCode = t.TeamCode,
                TeamName = t.TeamName,
                AcademicYear = t.AcademicYear,
                SportId = t.SportId,
                SportName = sportName,
                TeamCategory = t.TeamCategory,
                ClassGroup = t.ClassGroup,
                Section = t.Section,
                AgeCategory = t.AgeCategory,
                CaptainStudentId = t.CaptainStudentId,
                CaptainName = t.CaptainStudentId.HasValue && studentMap.TryGetValue(t.CaptainStudentId.Value, out var cap) ? cap.StudentName : null,
                ViceCaptainStudentId = t.ViceCaptainStudentId,
                ViceCaptainName = t.ViceCaptainStudentId.HasValue && studentMap.TryGetValue(t.ViceCaptainStudentId.Value, out var vc) ? vc.StudentName : null,
                AssignedCoachId = t.AssignedCoachId,
                AssignedCoachName = coachName,
                MaxTeamSize = t.MaxTeamSize,
                FormationDate = t.FormationDate,
                TeamStatus = t.TeamStatus,
                BranchName = t.BranchName,
                MembersCount = members.Count,
                AchievementsCount = 0,
                Members = members.Select(m =>
                {
                    studentMap.TryGetValue(m.StudentId, out var st);
                    return new TeamMemberDto
                    {
                        TeamMemberId = m.TeamMemberId,
                        StudentId = m.StudentId,
                        AdmissionNumber = st.AdmissionNumber ?? "",
                        StudentName = st.StudentName ?? "",
                        ClassName = st.ClassName ?? "",
                        SectionName = st.SectionName ?? "",
                        Gender = st.Gender,
                        Position = m.Position,
                        JerseyNumber = m.JerseyNumber,
                        MemberRole = t.CaptainStudentId == m.StudentId ? "Captain" : t.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : "Player",
                        FitnessStatus = m.FitnessStatus,
                        JoinedDate = m.JoinedDate
                    };
                }).ToList()
            };
        }

        // =========================================================
        // 1. LOOKUPS & IMAGE/CERTIFICATE UPLOAD
        // =========================================================

        [HttpGet("coaches/eligible-staff")]
        public async Task<IActionResult> GetEligibleCoachStaff([FromQuery] string? search = null, [FromQuery] string? branch = null)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var bFilter = ResolveBranch(branch);
            var configuredDepts = await GetConfiguredSportsDepartmentsAsync();
            if (configuredDepts.Count == 0)
            {
                return BadRequest(new
                {
                    success = false,
                    message = "Physical Education & Sports Department is not configured in Academic Departments. Please configure it first."
                });
            }

            var configuredNames = configuredDepts
                .Select(d => d.DepartmentName)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var activeStaff = await _context.Staff
                .AsNoTracking()
                .Where(s => s.IsActive == true && !string.IsNullOrWhiteSpace(s.Department))
                .OrderBy(s => s.FirstName)
                .ThenBy(s => s.LastName)
                .ToListAsync();

            var filtered = activeStaff
                .Where(s => IsSportsDepartmentStaff(s.Department, configuredNames) && StaffMatchesBranch(s.BranchName, bFilter))
                .Select(s => new
                {
                    staffId = s.StaffId,
                    employeeId = s.EmployeeId ?? "",
                    fullName = ((s.FirstName ?? "") + " " + (s.LastName ?? "")).Trim(),
                    department = s.Department ?? "",
                    designation = s.Designation ?? "",
                    qualification = s.Qualification ?? "",
                    phone = s.Phone ?? "",
                    email = s.Email ?? "",
                    employmentType = s.EmploymentType ?? "",
                    employmentStatus = "Active",
                    isActive = true,
                    branchName = s.BranchName ?? "",
                    joiningDate = s.JoiningDate
                });

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                filtered = filtered.Where(s =>
                    s.fullName.ToLowerInvariant().Contains(q) ||
                    s.employeeId.ToLowerInvariant().Contains(q));
            }

            return Ok(new
            {
                success = true,
                departments = configuredDepts.Select(d => new { departmentId = d.DepartmentId, departmentName = d.DepartmentName, departmentCode = d.DepartmentCode }),
                data = filtered.ToList()
            });
        }

        [HttpGet("lookups")]
        public async Task<IActionResult> GetLookups([FromQuery] string? branch = null, [FromQuery] string? academicYear = null)
        {
            var bFilter = ResolveBranch(branch);
            var ayFilter = ResolveAcademicYear(academicYear);

            var studentsQuery = _context.Students
                .AsNoTracking()
                .Include(s => s.ClassGrade)
                .Include(s => s.ClassSection)
                .Include(s => s.Branch)
                .Where(s => !s.IsDeleted && s.Status == "Active");

            if (!string.IsNullOrWhiteSpace(bFilter))
            {
                studentsQuery = studentsQuery.Where(s => s.Branch != null && s.Branch.BranchName == bFilter);
            }

            var scopedStudentIds = await GetScopedStudentIdsAsync();
            if (scopedStudentIds != null)
            {
                studentsQuery = studentsQuery.Where(s => scopedStudentIds.Contains(s.StudentId));
            }

            var students = await studentsQuery
                .OrderBy(s => s.StudentName)
                .Select(s => new
                {
                    studentId = s.StudentId,
                    admissionNumber = s.AdmissionNumber,
                    rollNumber = s.RollNumber,
                    studentName = s.StudentName,
                    gender = s.Gender,
                    dateOfBirth = s.DateOfBirth,
                    className = s.ClassGrade != null ? s.ClassGrade.ClassName : "",
                    sectionName = s.ClassSection != null ? s.ClassSection.SectionName : "",
                    branchName = s.Branch != null ? s.Branch.BranchName : "",
                    email = s.Email
                })
                .ToListAsync();

            var configuredSportsDeptsList = await GetConfiguredSportsDepartmentsAsync();
            var configuredSportsDepts = configuredSportsDeptsList
                .Select(d => d.DepartmentName)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var staff = (IsFullSportsAdmin() && configuredSportsDepts.Count > 0)
                ? (await _context.Staff
                    .AsNoTracking()
                    .Where(s => s.IsActive == true && !string.IsNullOrWhiteSpace(s.Department))
                    .OrderBy(s => s.FirstName)
                    .ToListAsync())
                    .Where(s => IsSportsDepartmentStaff(s.Department, configuredSportsDepts) && StaffMatchesBranch(s.BranchName, bFilter))
                    .Select(s => new
                    {
                        staffId = s.StaffId,
                        employeeId = s.EmployeeId,
                        fullName = ((s.FirstName ?? "") + " " + (s.LastName ?? "")).Trim(),
                        department = s.Department,
                        designation = s.Designation,
                        qualification = s.Qualification,
                        phone = s.Phone,
                        email = s.Email,
                        employmentType = s.EmploymentType,
                        employmentStatus = "Active",
                        isActive = true,
                        branchName = s.BranchName,
                        joiningDate = s.JoiningDate
                    })
                    .ToList()
                : new object[0].Select(_ => new
                {
                    staffId = 0,
                    employeeId = (string?)null,
                    fullName = "",
                    department = (string?)null,
                    designation = (string?)null,
                    qualification = (string?)null,
                    phone = (string?)null,
                    email = (string?)null,
                    employmentType = (string?)null,
                    employmentStatus = "Active",
                    isActive = true,
                    branchName = (string?)null,
                    joiningDate = (DateTime?)null
                }).ToList();

            var academicYears = await _context.AcademicYears
                .AsNoTracking()
                .Where(y => !y.IsDeleted && y.IsActive && !string.IsNullOrWhiteSpace(y.AcademicYearName))
                .OrderByDescending(y => y.IsCurrent)
                .ThenByDescending(y => y.AcademicYearName)
                .Select(y => y.AcademicYearName.Trim())
                .Distinct()
                .ToListAsync();

            var classesQuery = _context.Classes
                .AsNoTracking()
                .Where(c => c.Status == "Active" && !string.IsNullOrWhiteSpace(c.ClassName));

            if (!string.IsNullOrWhiteSpace(bFilter))
            {
                var cleanCampus = bFilter.ToLowerInvariant();
                classesQuery = classesQuery.Where(c => string.IsNullOrEmpty(c.CampusLocation) ||
                    c.CampusLocation.ToLower() == "all" ||
                    c.CampusLocation.ToLower() == "all branches" ||
                    c.CampusLocation.ToLower() == cleanCampus ||
                    c.CampusLocation.ToLower().Contains(cleanCampus));
            }

            if (!string.IsNullOrWhiteSpace(ayFilter))
            {
                var cleanYear = ayFilter.ToLowerInvariant().Replace(" ", "");
                var startYear = cleanYear.Length >= 4 ? cleanYear.Substring(0, 4) : cleanYear;
                classesQuery = classesQuery.Where(c => string.IsNullOrEmpty(c.AcademicYear) ||
                    c.AcademicYear.ToLower() == "all" ||
                    c.AcademicYear.ToLower().Replace(" ", "") == cleanYear ||
                    c.AcademicYear.ToLower().Replace(" ", "").Contains(cleanYear) ||
                    c.AcademicYear.StartsWith(startYear));
            }

            var classes = (await classesQuery
                .Select(c => new
                {
                    classId = c.ClassId,
                    className = c.ClassName!.Trim(),
                    academicYear = c.AcademicYear,
                    campusLocation = c.CampusLocation,
                    displayOrder = c.DisplayOrder
                })
                .ToListAsync())
                .OrderBy(c => c.displayOrder ?? int.MaxValue)
                .ThenBy(c => GetNaturalClassRank(c.className))
                .ThenBy(c => c.className, StringComparer.OrdinalIgnoreCase)
                .Select(c => new
                {
                    c.classId,
                    c.className,
                    c.academicYear,
                    c.campusLocation
                })
                .ToList();

            var sections = await _context.ClassSections
                .AsNoTracking()
                .Where(s => s.Status == "Active" && !string.IsNullOrWhiteSpace(s.SectionName))
                .OrderBy(s => s.SectionName)
                .Select(s => new { sectionId = s.SectionId, sectionName = s.SectionName.Trim(), classId = s.ClassId })
                .ToListAsync();

            var branches = await _context.Branches
                .AsNoTracking()
                .Where(b => b.Status == "Active" && !string.IsNullOrWhiteSpace(b.BranchName))
                .OrderBy(b => b.BranchName)
                .Select(b => b.BranchName.Trim())
                .Distinct()
                .ToListAsync();

            return Ok(new
            {
                success = true,
                data = new
                {
                    students,
                    staff,
                    academicYears,
                    classes,
                    sections,
                    branches
                }
            });
        }

        [HttpPost("upload")]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> UploadSportsFile([FromForm] IFormFile file, [FromForm] string folder = "general")
        {
            if (!IsAdminOrCoach() && !IsParentRole()) return Forbid();
            if (file == null || file.Length == 0) return BadRequest(new { success = false, message = "No file uploaded." });
            if (file.Length > 10 * 1024 * 1024) return BadRequest(new { success = false, message = "File size must not exceed 10 MB." });

            var cleanFolder = new string((folder ?? "general").Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
            if (string.IsNullOrWhiteSpace(cleanFolder)) cleanFolder = "general";

            var ext = Path.GetExtension(file.FileName);
            var safeName = $"{Guid.NewGuid():N}{ext}";
            var relDir = Path.Combine("uploads", "sports", cleanFolder);
            var fullDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", relDir);
            Directory.CreateDirectory(fullDir);

            var fullPath = Path.Combine(fullDir, safeName);
            await using (var stream = new FileStream(fullPath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            return Ok(new { success = true, url = $"/uploads/sports/{cleanFolder}/{safeName}" });
        }

        // =========================================================
        // 2. SPORTS DASHBOARD
        // =========================================================

        [HttpGet("dashboard")]
        [RequirePermission("sports.dashboard.sports_dashboard.view")]
        public async Task<IActionResult> GetDashboard([FromQuery] string? academicYear = null, [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var sports = await _context.Sports.AsNoTracking().Where(s => !s.IsDeleted && (br == null || s.BranchName == null || s.BranchName == br)).ToListAsync();
            var registrations = await _context.SportsRegistrations.AsNoTracking()
                .Include(r => r.Student).ThenInclude(st => st.ClassGrade)
                .Include(r => r.Sport)
                .Where(r => !r.IsDeleted && (ay == null || r.AcademicYear == ay) && (br == null || r.BranchName == null || r.BranchName == br))
                .ToListAsync();
            var teams = await _context.SportsTeams.AsNoTracking()
                .Include(t => t.Sport)
                .Include(t => t.Members.Where(m => !m.IsDeleted))
                .Where(t => !t.IsDeleted && (ay == null || t.AcademicYear == ay) && (br == null || t.BranchName == null || t.BranchName == br))
                .ToListAsync();
            var coaches = await _context.CoachAssignments.AsNoTracking()
                .Include(c => c.Staff)
                .Where(c => !c.IsDeleted && c.Status == "Active" && (c.Staff == null || c.Staff.IsActive != false) && (br == null || c.BranchName == null || c.BranchName == br))
                .ToListAsync();
            var events = await _context.SportsEvents.AsNoTracking()
                .Include(e => e.Sport)
                .Include(e => e.Participants.Where(p => !p.IsDeleted))
                .Where(e => !e.IsDeleted && (ay == null || e.AcademicYear == ay) && (br == null || e.BranchName == null || e.BranchName == br))
                .ToListAsync();
            var attendances = await _context.SportsAttendances.AsNoTracking()
                .Where(a => !a.IsDeleted && (ay == null || a.AcademicYear == ay) && (br == null || a.BranchName == null || a.BranchName == br))
                .ToListAsync();
            var achievements = await _context.SportsAchievements.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Student).ThenInclude(st => st.ClassGrade)
                .Include(a => a.Team)
                .Where(a => !a.IsDeleted && (ay == null || a.AcademicYear == ay) && (br == null || a.BranchName == null || a.BranchName == br))
                .ToListAsync();
            var equipment = await _context.SportsEquipments.AsNoTracking()
                .Where(e => !e.IsDeleted && (br == null || e.BranchName == null || e.BranchName == br))
                .ToListAsync();

            var approvedRegs = registrations.Where(r => r.RegistrationStatus == "Approved" || r.RegistrationStatus == "Pending").ToList();
            var presentCount = attendances.Count(a => a.AttendanceStatus == "Present" || a.AttendanceStatus == "Late");
            var attendancePct = attendances.Count > 0 ? Math.Round((double)presentCount * 100 / attendances.Count, 1) : 0;

            // Analytics
            var sportWiseParticipation = sports.Select(sp => new
            {
                sportId = sp.SportId,
                sportName = sp.SportName,
                count = registrations.Count(r => r.SportId == sp.SportId && r.RegistrationStatus != "Rejected")
            }).OrderByDescending(x => x.count).ToList();

            var classWiseParticipation = registrations
                .Where(r => r.RegistrationStatus != "Rejected")
                .GroupBy(r => r.Student?.ClassGrade?.ClassName ?? "Unassigned")
                .Select(g => new { className = g.Key, count = g.Select(x => x.StudentId).Distinct().Count() })
                .OrderBy(x => x.className)
                .ToList();

            var uniqueRegStudents = registrations
                .Where(r => r.RegistrationStatus != "Rejected" && r.Student != null)
                .GroupBy(r => r.StudentId)
                .Select(g => g.First().Student)
                .ToList();
            var boysCount = uniqueRegStudents.Count(s => (s.Gender ?? "").Equals("Male", StringComparison.OrdinalIgnoreCase) || (s.Gender ?? "").Equals("Boys", StringComparison.OrdinalIgnoreCase));
            var girlsCount = uniqueRegStudents.Count(s => (s.Gender ?? "").Equals("Female", StringComparison.OrdinalIgnoreCase) || (s.Gender ?? "").Equals("Girls", StringComparison.OrdinalIgnoreCase));

            var monthlyAttendance = attendances
                .GroupBy(a => new { a.AttendanceDate.Year, a.AttendanceDate.Month })
                .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
                .Select(g =>
                {
                    var tot = g.Count();
                    var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                    return new
                    {
                        month = new DateTime(g.Key.Year, g.Key.Month, 1).ToString("MMM yyyy", CultureInfo.InvariantCulture),
                        present = pres,
                        total = tot,
                        percentage = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                    };
                }).TakeLast(6).ToList();

            var eventParticipation = events
                .OrderByDescending(e => e.EventDate)
                .Take(8)
                .Select(e => new
                {
                    eventId = e.EventId,
                    eventName = e.EventName,
                    participants = e.Participants.Count,
                    maxParticipants = e.MaxParticipants
                }).ToList();

            var medalDistribution = new
            {
                gold = achievements.Count(a => a.MedalType == "Gold"),
                silver = achievements.Count(a => a.MedalType == "Silver"),
                bronze = achievements.Count(a => a.MedalType == "Bronze"),
                participation = achievements.Count(a => a.MedalType == "None")
            };

            var topStudents = achievements
                .GroupBy(a => a.StudentId)
                .Select(g => new
                {
                    studentId = g.Key,
                    studentName = g.First().Student?.StudentName ?? "Student",
                    className = g.First().Student?.ClassGrade?.ClassName ?? "",
                    totalAwards = g.Count(),
                    goldCount = g.Count(x => x.MedalType == "Gold"),
                    silverCount = g.Count(x => x.MedalType == "Silver"),
                    bronzeCount = g.Count(x => x.MedalType == "Bronze")
                })
                .OrderByDescending(x => x.goldCount * 3 + x.silverCount * 2 + x.bronzeCount + x.totalAwards)
                .Take(5)
                .ToList();

            var upcomingEvents = events
                .Where(e => e.EventStatus == "Upcoming" || e.EventStatus == "Ongoing")
                .OrderBy(e => e.EventDate)
                .Take(5)
                .Select(e => new
                {
                    e.EventId,
                    e.EventName,
                    sportName = e.Sport?.SportName ?? "",
                    e.EventDate,
                    e.StartTime,
                    e.Venue,
                    e.CompetitionLevel,
                    e.EventStatus,
                    participantsCount = e.Participants.Count
                }).ToList();

            var recentAchievements = achievements
                .OrderByDescending(a => a.AchievementDate)
                .Take(5)
                .Select(a => new
                {
                    a.AchievementId,
                    a.AchievementTitle,
                    studentName = a.Student?.StudentName ?? "",
                    sportName = a.Sport?.SportName ?? "",
                    a.MedalType,
                    a.Position,
                    a.CompetitionLevel,
                    a.AchievementDate
                }).ToList();

            var topTeams = teams
                .Select(t => new
                {
                    t.TeamId,
                    t.TeamName,
                    sportName = t.Sport?.SportName ?? "",
                    membersCount = t.Members.Count,
                    achievementsCount = achievements.Count(a => a.TeamId == t.TeamId)
                })
                .OrderByDescending(x => x.achievementsCount).ThenByDescending(x => x.membersCount)
                .Take(5)
                .ToList();

            var equipmentSummary = new
            {
                totalItems = equipment.Count,
                totalUnits = equipment.Sum(e => e.TotalQuantity),
                availableUnits = equipment.Sum(e => e.AvailableQuantity),
                damagedUnits = equipment.Sum(e => e.DamagedQuantity),
                lowStockItems = equipment.Where(e => e.Status == "Low Stock" || e.Status == "Out of Stock")
                    .Select(e => new { e.EquipmentId, e.EquipmentName, e.AvailableQuantity, e.TotalQuantity, e.Status })
                    .Take(5).ToList()
            };

            var recentActivities = registrations
                .OrderByDescending(r => r.CreatedAt)
                .Take(6)
                .Select(r => new
                {
                    type = "Registration",
                    title = $"{r.Student?.StudentName ?? "Student"} registered for {r.Sport?.SportName ?? "Sport"}",
                    status = r.RegistrationStatus,
                    date = r.CreatedAt
                }).ToList();

            return Ok(new
            {
                success = true,
                data = new
                {
                    summary = new
                    {
                        totalSports = sports.Count(s => s.Status == "Active"),
                        registeredStudents = approvedRegs.Select(r => r.StudentId).Distinct().Count(),
                        activeTeams = teams.Count(t => t.TeamStatus == "Active"),
                        totalCoaches = coaches.Count,
                        upcomingEvents = events.Count(e => e.EventStatus == "Upcoming" || e.EventStatus == "Ongoing"),
                        completedEvents = events.Count(e => e.EventStatus == "Completed"),
                        attendancePercentage = attendancePct,
                        totalAchievements = achievements.Count,
                        totalMedals = achievements.Count(a => a.MedalType == "Gold" || a.MedalType == "Silver" || a.MedalType == "Bronze"),
                        availableEquipment = equipmentSummary.availableUnits
                    },
                    analytics = new
                    {
                        sportWiseParticipation,
                        classWiseParticipation,
                        genderSplit = new { boys = boysCount, girls = girlsCount, other = Math.Max(0, uniqueRegStudents.Count - boysCount - girlsCount) },
                        monthlyAttendance,
                        eventParticipation,
                        medalDistribution,
                        topStudents,
                        coachStudentAllocation = coaches.Select(c =>
                        {
                            var coachRegStudents = registrations.Count(r => r.AssignedCoachId == c.CoachId && r.RegistrationStatus == "Approved");
                            var coachTeams = teams.Where(t => t.AssignedCoachId == c.CoachId && t.TeamStatus == "Active").ToList();
                            var teamMemberIds = coachTeams.SelectMany(t => t.Members.Select(m => m.StudentId)).Distinct().Count();
                            return new
                            {
                                coachId = c.CoachId,
                                coachName = c.CoachName,
                                designation = c.Designation,
                                registeredStudents = coachRegStudents,
                                teamPlayers = teamMemberIds,
                                activeTeams = coachTeams.Count
                            };
                        }).OrderByDescending(x => x.registeredStudents + x.teamPlayers).Take(8).ToList()
                    },
                    sections = new
                    {
                        upcomingEvents,
                        recentActivities,
                        recentAchievements,
                        topTeams,
                        equipmentSummary
                    }
                }
            });
        }

        // =========================================================
        // 3. SPORTS MASTER CRUD
        // =========================================================

        [HttpGet("disciplines")]
        [RequirePermission("sports.masters.disciplines_coaches.view")]
        public async Task<IActionResult> GetDisciplines(
            [FromQuery] string? search = null,
            [FromQuery] string? category = null,
            [FromQuery] string? type = null,
            [FromQuery] string? status = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var br = ResolveBranch(branch);
            var query = _context.Sports.AsNoTracking().Where(s => !s.IsDeleted);
            if (br != null) query = query.Where(s => s.BranchName == null || s.BranchName == br);
            if (!string.IsNullOrWhiteSpace(category) && category != "All") query = query.Where(s => s.SportCategory == category);
            if (!string.IsNullOrWhiteSpace(type) && type != "All") query = query.Where(s => s.SportType == type);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(s => s.Status == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(s => s.SportName.ToLower().Contains(q) || s.SportCode.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderBy(s => s.SportName)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();

            var sportIds = list.Select(s => s.SportId).ToList();
            var regCounts = await _context.SportsRegistrations.AsNoTracking()
                .Where(r => !r.IsDeleted && sportIds.Contains(r.SportId) && r.RegistrationStatus != "Rejected")
                .GroupBy(r => r.SportId)
                .Select(g => new { SportId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.SportId, x => x.Count);
            var teamCounts = await _context.SportsTeams.AsNoTracking()
                .Where(t => !t.IsDeleted && sportIds.Contains(t.SportId))
                .GroupBy(t => t.SportId)
                .Select(g => new { SportId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.SportId, x => x.Count);

            var data = list.Select(s => MapSportToDto(
                s,
                regCounts.GetValueOrDefault(s.SportId, 0),
                teamCounts.GetValueOrDefault(s.SportId, 0))).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("disciplines")]
        [RequirePermission("sports.masters.disciplines_coaches.create")]
        public async Task<IActionResult> CreateDiscipline([FromBody] UpsertSportDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var code = dto.SportCode.Trim().ToUpperInvariant();
            var exists = await _context.Sports.AnyAsync(s => !s.IsDeleted && s.SportCode.ToUpper() == code);
            if (exists) return Conflict(new { success = false, message = $"Sport Code '{code}' already exists." });

            var entity = new Sport
            {
                SportCode = code,
                SportName = dto.SportName.Trim(),
                SportCategory = dto.SportCategory,
                SportType = dto.SportType,
                Description = dto.Description?.Trim(),
                MinPlayers = Math.Max(1, dto.MinPlayers),
                MaxPlayers = Math.Max(Math.Max(1, dto.MinPlayers), dto.MaxPlayers),
                GenderEligibility = dto.GenderEligibility,
                AgeGroup = dto.AgeGroup?.Trim(),
                RequiredEquipmentJson = SerializeList(dto.RequiredEquipment),
                ImageUrl = dto.ImageUrl,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.Sports.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = MapSportToDto(entity), message = "Sport created successfully." });
        }

        [HttpPut("disciplines/{id:int}")]
        [RequirePermission("sports.masters.disciplines_coaches.edit")]
        public async Task<IActionResult> UpdateDiscipline(int id, [FromBody] UpsertSportDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == id && !s.IsDeleted);
            if (entity == null) return NotFound(new { success = false, message = "Sport not found." });

            var code = dto.SportCode.Trim().ToUpperInvariant();
            var duplicate = await _context.Sports.AnyAsync(s => !s.IsDeleted && s.SportId != id && s.SportCode.ToUpper() == code);
            if (duplicate) return Conflict(new { success = false, message = $"Sport Code '{code}' already exists." });

            entity.SportCode = code;
            entity.SportName = dto.SportName.Trim();
            entity.SportCategory = dto.SportCategory;
            entity.SportType = dto.SportType;
            entity.Description = dto.Description?.Trim();
            entity.MinPlayers = Math.Max(1, dto.MinPlayers);
            entity.MaxPlayers = Math.Max(entity.MinPlayers, dto.MaxPlayers);
            entity.GenderEligibility = dto.GenderEligibility;
            entity.AgeGroup = dto.AgeGroup?.Trim();
            entity.RequiredEquipmentJson = SerializeList(dto.RequiredEquipment);
            entity.ImageUrl = dto.ImageUrl;
            entity.Status = dto.Status;
            entity.BranchName = ResolveBranch(dto.BranchName) ?? entity.BranchName;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = MapSportToDto(entity), message = "Sport updated successfully." });
        }

        [HttpDelete("disciplines/{id:int}")]
        [RequirePermission("sports.masters.disciplines_coaches.delete")]
        public async Task<IActionResult> DeleteDiscipline(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == id && !s.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Sport deleted successfully." });
        }

        // =========================================================
        // 4. COACH MANAGEMENT
        // =========================================================

        [HttpGet("coaches")]
        [RequirePermission("sports.masters.disciplines_coaches.view")]
        public async Task<IActionResult> GetCoaches(
            [FromQuery] string? search = null,
            [FromQuery] string? designation = null,
            [FromQuery] string? sport = null,
            [FromQuery] string? status = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var br = ResolveBranch(branch);
            var query = _context.CoachAssignments
                .AsNoTracking()
                .Include(c => c.Staff)
                .Where(c => !c.IsDeleted);
            if (br != null) query = query.Where(c => c.BranchName == null || c.BranchName == br);

            var allEntities = await query.ToListAsync();
            var allSports = await _context.Sports.AsNoTracking().Where(s => !s.IsDeleted).ToListAsync();
            var allClasses = await _context.Classes.AsNoTracking().Where(c => !string.IsNullOrWhiteSpace(c.ClassName)).ToListAsync();

            var sportNameById = allSports.ToDictionary(s => s.SportId, s => s.SportName);
            var classNameById = allClasses.ToDictionary(c => c.ClassId, c => c.ClassName!.Trim());
            var classIdByName = allClasses
                .GroupBy(c => c.ClassName!.Trim(), StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().ClassId, StringComparer.OrdinalIgnoreCase);

            var projected = allEntities.Select(c =>
            {
                var st = c.Staff;
                var liveName = st != null
                    ? ((st.FirstName ?? "") + " " + (st.LastName ?? "")).Trim()
                    : c.CoachName;
                var liveEmpId = st?.EmployeeId ?? c.EmployeeId;
                var liveDept = !string.IsNullOrWhiteSpace(st?.Department) ? st.Department! : c.Department;
                var liveDesig = !string.IsNullOrWhiteSpace(st?.Designation) ? st.Designation! : c.Designation;
                var livePhone = st?.Phone ?? c.ContactNumber;
                var liveEmail = st?.Email ?? c.Email;
                var liveEmpType = !string.IsNullOrWhiteSpace(st?.EmploymentType) ? st.EmploymentType! : c.EmploymentType;
                var liveQual = st?.Qualification ?? c.Qualification;
                var liveJoinDate = st?.JoiningDate ?? c.JoiningDate;
                var isStaffActive = st == null ? c.Status == "Active" : st.IsActive != false;
                var employmentStatus = isStaffActive ? "Active" : "Inactive";
                var effectiveStatus = !isStaffActive ? "Inactive" : c.Status;

                var sportIds = DeserializeIntList(c.AssignedSportIdsJson);
                var sportNames = sportIds.Count > 0
                    ? sportIds.Select(id => sportNameById.GetValueOrDefault(id)).Where(n => !string.IsNullOrWhiteSpace(n)).Cast<string>().ToList()
                    : DeserializeList(c.SportSpecializationJson);
                if (sportNames.Count == 0)
                {
                    sportNames = DeserializeList(c.SportSpecializationJson);
                }

                var classIds = DeserializeIntList(c.AssignedClassIdsJson);
                var classNames = classIds.Count > 0
                    ? classIds.Select(id => classNameById.GetValueOrDefault(id)).Where(n => !string.IsNullOrWhiteSpace(n)).Cast<string>().ToList()
                    : DeserializeList(c.AssignedClassesJson);
                if (classIds.Count == 0 && classNames.Count > 0)
                {
                    classIds = classNames
                        .Select(n => classIdByName.TryGetValue(n, out var cid) ? cid : 0)
                        .Where(cid => cid > 0)
                        .Distinct()
                        .ToList();
                }

                return new
                {
                    Entity = c,
                    CoachName = liveName,
                    EmployeeId = liveEmpId,
                    Department = liveDept,
                    Designation = liveDesig,
                    ContactNumber = livePhone,
                    Email = liveEmail,
                    EmploymentType = liveEmpType,
                    EmploymentStatus = employmentStatus,
                    IsStaffActive = isStaffActive,
                    EffectiveStatus = effectiveStatus,
                    Qualification = liveQual,
                    JoiningDate = liveJoinDate,
                    SportIds = sportIds,
                    SportNames = sportNames,
                    ClassIds = classIds,
                    ClassNames = classNames
                };
            }).ToList();

            if (!string.IsNullOrWhiteSpace(designation) && designation != "All")
                projected = projected.Where(x => x.Designation.Equals(designation, StringComparison.OrdinalIgnoreCase)).ToList();
            if (!string.IsNullOrWhiteSpace(status) && status != "All")
                projected = projected.Where(x => x.EffectiveStatus.Equals(status, StringComparison.OrdinalIgnoreCase)).ToList();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                projected = projected.Where(x =>
                    x.CoachName.ToLowerInvariant().Contains(q) ||
                    x.Entity.CoachCode.ToLowerInvariant().Contains(q) ||
                    x.Designation.ToLowerInvariant().Contains(q) ||
                    (!string.IsNullOrWhiteSpace(x.EmployeeId) && x.EmployeeId.ToLowerInvariant().Contains(q))).ToList();
            }
            if (!string.IsNullOrWhiteSpace(sport) && sport != "All")
            {
                projected = projected.Where(x => x.SportNames.Any(sp => sp.Equals(sport, StringComparison.OrdinalIgnoreCase))).ToList();
            }

            projected = projected.OrderBy(x => x.CoachName).ToList();

            var total = projected.Count;
            var list = projected
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToList();
            var coachIds = list.Select(x => x.Entity.CoachId).ToList();

            var teams = await _context.SportsTeams.AsNoTracking()
                .Where(t => !t.IsDeleted && t.AssignedCoachId.HasValue && coachIds.Contains(t.AssignedCoachId.Value))
                .ToListAsync();
            var timetableCounts = await _context.SportsTimetables.AsNoTracking()
                .Where(tt => !tt.IsDeleted && tt.Status == "Active" && tt.CoachId.HasValue && coachIds.Contains(tt.CoachId.Value))
                .GroupBy(tt => tt.CoachId!.Value)
                .Select(g => new { CoachId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.CoachId, x => x.Count);

            var data = list.Select(x =>
            {
                var c = x.Entity;
                var assignedTeams = teams.Where(t => t.AssignedCoachId == c.CoachId).ToList();
                return new CoachDto
                {
                    CoachId = c.CoachId,
                    CoachCode = c.CoachCode,
                    StaffId = c.StaffId,
                    EmployeeId = x.EmployeeId,
                    CoachName = x.CoachName,
                    Department = x.Department,
                    Designation = x.Designation,
                    SportSpecialization = x.SportNames,
                    Certifications = c.Certifications,
                    AssignedSportIds = x.SportIds,
                    Qualification = x.Qualification,
                    Experience = c.Experience,
                    ContactNumber = x.ContactNumber,
                    Email = x.Email,
                    AssignedClassIds = x.ClassIds,
                    AssignedClasses = x.ClassNames,
                    AssignedTeams = assignedTeams.Select(t => t.TeamName).ToList(),
                    EmploymentType = x.EmploymentType,
                    EmploymentStatus = x.EmploymentStatus,
                    IsStaffActive = x.IsStaffActive,
                    JoiningDate = x.JoiningDate,
                    Status = x.EffectiveStatus,
                    BranchName = c.BranchName,
                    WeeklySessionsCount = timetableCounts.GetValueOrDefault(c.CoachId, 0),
                    ActiveTeamsCount = assignedTeams.Count(t => t.TeamStatus == "Active")
                };
            }).ToList();

            return Ok(new { success = true, data, total });
        }

        private async Task<(Staff? Staff, List<Sport> Sports, List<Models.AcademicManagement.ClassGrade> Classes, IActionResult? ErrorResult)>
            ValidateCoachAssignmentAsync(UpsertCoachDto dto, int? excludeCoachId = null)
        {
            if (!dto.StaffId.HasValue || dto.StaffId.Value <= 0)
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "Please select an existing Sports Department staff record from Staff Management." }));
            }

            var staff = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == dto.StaffId.Value);
            if (staff == null)
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "Selected staff member does not exist in Staff Management." }));
            }

            if (staff.IsActive != true)
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "Selected staff member is currently inactive in Staff Management and cannot be assigned as a coach." }));
            }

            var configuredSportsDeptsList = await GetConfiguredSportsDepartmentsAsync();
            if (configuredSportsDeptsList.Count == 0)
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "Physical Education & Sports Department is not configured in Academic Departments." }));
            }

            var configuredSportsDepts = configuredSportsDeptsList
                .Select(d => d.DepartmentName)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (!IsSportsDepartmentStaff(staff.Department, configuredSportsDepts))
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "Only active faculty members belonging to the Physical Education & Sports Department can be assigned as coaches." }));
            }

            var duplicateQuery = _context.CoachAssignments.AsNoTracking().Where(c => !c.IsDeleted && c.StaffId == staff.StaffId);
            if (excludeCoachId.HasValue)
            {
                duplicateQuery = duplicateQuery.Where(c => c.CoachId != excludeCoachId.Value);
            }
            if (await duplicateQuery.AnyAsync())
            {
                return (null, new(), new(), Conflict(new { success = false, message = "This staff member is already assigned in Coach Management." }));
            }

            var requestedSportIds = (dto.AssignedSportIds ?? new List<int>()).Where(id => id > 0).Distinct().ToList();
            if (requestedSportIds.Count == 0 && dto.SportSpecialization != null && dto.SportSpecialization.Count > 0)
            {
                var requestedNames = dto.SportSpecialization.Select(s => s.Trim().ToLowerInvariant()).ToHashSet();
                requestedSportIds = await _context.Sports.AsNoTracking()
                    .Where(s => !s.IsDeleted && (string.IsNullOrEmpty(s.Status) || s.Status.ToLower() == "active") && requestedNames.Contains(s.SportName.ToLower()))
                    .Select(s => s.SportId)
                    .ToListAsync();
            }

            if (requestedSportIds.Count == 0)
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "Please assign at least one active sport from Sports Master." }));
            }

            var validSports = await _context.Sports.AsNoTracking()
                .Where(s => !s.IsDeleted && (string.IsNullOrEmpty(s.Status) || s.Status.ToLower() == "active") && requestedSportIds.Contains(s.SportId))
                .OrderBy(s => s.SportName)
                .ToListAsync();

            if (validSports.Count != requestedSportIds.Count)
            {
                return (null, new(), new(), BadRequest(new { success = false, message = "One or more selected sports do not exist or are inactive in Sports Master." }));
            }

            var requestedClassIds = (dto.AssignedClassIds ?? new List<int>()).Where(id => id > 0).Distinct().ToList();
            var validClasses = new List<Models.AcademicManagement.ClassGrade>();
            if (requestedClassIds.Count > 0)
            {
                validClasses = await _context.Classes.AsNoTracking()
                    .Where(c => (string.IsNullOrEmpty(c.Status) || c.Status.ToLower() == "active") && requestedClassIds.Contains(c.ClassId))
                    .OrderBy(c => c.DisplayOrder ?? int.MaxValue)
                    .ThenBy(c => c.ClassName)
                    .ToListAsync();

                if (validClasses.Count != requestedClassIds.Count)
                {
                    return (null, new(), new(), BadRequest(new { success = false, message = "One or more selected classes do not exist or are inactive in Class Management." }));
                }
            }
            else if (dto.AssignedClasses != null && dto.AssignedClasses.Count > 0)
            {
                var cleanNames = dto.AssignedClasses.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n.Trim().ToLowerInvariant()).ToHashSet();
                validClasses = await _context.Classes.AsNoTracking()
                    .Where(c => (string.IsNullOrEmpty(c.Status) || c.Status.ToLower() == "active") && c.ClassName != null && cleanNames.Contains(c.ClassName.ToLower()))
                    .OrderBy(c => c.DisplayOrder ?? int.MaxValue)
                    .ThenBy(c => c.ClassName)
                    .ToListAsync();
            }

            return (staff, validSports, validClasses, null);
        }

        [HttpPost("coaches")]
        [RequirePermission("sports.masters.disciplines_coaches.create")]
        public async Task<IActionResult> CreateCoach([FromBody] UpsertCoachDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var (staff, validSports, validClasses, errorResult) = await ValidateCoachAssignmentAsync(dto);
            if (errorResult != null) return errorResult;

            var code = $"COACH-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}";
            var staffFullName = ((staff!.FirstName ?? "") + " " + (staff.LastName ?? "")).Trim();
            var resolvedName = string.IsNullOrWhiteSpace(staffFullName) ? (staff.EmployeeId ?? $"Staff #{staff.StaffId}") : staffFullName;
            var entity = new CoachAssignment
            {
                CoachCode = code,
                StaffId = staff.StaffId,
                EmployeeId = TruncateMax(staff.EmployeeId, 50),
                CoachName = TruncateMax(resolvedName, 150) ?? resolvedName,
                Department = TruncateMax(staff.Department, 150) ?? "Physical Education & Sports Department",
                Designation = TruncateMax(staff.Designation, 120) ?? "Sports Coach",
                SportSpecializationJson = SerializeList(validSports.Select(s => s.SportName)),
                Certifications = TruncateMax(dto.Certifications, 350),
                AssignedSportIdsJson = SerializeIntList(validSports.Select(s => s.SportId)),
                Qualification = TruncateMax(staff.Qualification, 250),
                Experience = TruncateMax(dto.Experience, 100),
                ContactNumber = TruncateMax(staff.Phone, 30),
                Email = TruncateMax(staff.Email, 150),
                AssignedClassIdsJson = SerializeIntList(validClasses.Select(c => c.ClassId)),
                AssignedClassesJson = SerializeList(validClasses.Select(c => c.ClassName ?? string.Empty)),
                EmploymentType = TruncateMax(staff.EmploymentType, 30) ?? "Permanent",
                JoiningDate = staff.JoiningDate,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim(),
                BranchName = TruncateMax(staff.BranchName, 120) ?? TruncateMax(ResolveBranch(dto.BranchName), 120),
                CreatedBy = TruncateMax(GetUserName(), 120),
                CreatedAt = DateTime.UtcNow
            };
            _context.CoachAssignments.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = MapCoachFromStaff(entity, staff, validSports, validClasses), message = "Coach assigned successfully." });
        }

        [HttpPut("coaches/{id:int}")]
        [RequirePermission("sports.masters.disciplines_coaches.edit")]
        public async Task<IActionResult> UpdateCoach(int id, [FromBody] UpsertCoachDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var entity = await _context.CoachAssignments.FirstOrDefaultAsync(c => c.CoachId == id && !c.IsDeleted);
            if (entity == null) return NotFound();

            var (staff, validSports, validClasses, errorResult) = await ValidateCoachAssignmentAsync(dto, id);
            if (errorResult != null) return errorResult;

            var staffFullName = ((staff!.FirstName ?? "") + " " + (staff.LastName ?? "")).Trim();
            var resolvedName = string.IsNullOrWhiteSpace(staffFullName) ? (staff.EmployeeId ?? $"Staff #{staff.StaffId}") : staffFullName;

            entity.StaffId = staff.StaffId;
            entity.EmployeeId = TruncateMax(staff.EmployeeId, 50);
            entity.CoachName = TruncateMax(resolvedName, 150) ?? resolvedName;
            entity.Department = TruncateMax(staff.Department, 150) ?? "Physical Education & Sports Department";
            entity.Designation = TruncateMax(staff.Designation, 120) ?? "Sports Coach";
            entity.SportSpecializationJson = SerializeList(validSports.Select(s => s.SportName));
            entity.Certifications = TruncateMax(dto.Certifications, 350);
            entity.AssignedSportIdsJson = SerializeIntList(validSports.Select(s => s.SportId));
            entity.Qualification = TruncateMax(staff.Qualification, 250);
            entity.Experience = TruncateMax(dto.Experience, 100);
            entity.ContactNumber = TruncateMax(staff.Phone, 30);
            entity.Email = TruncateMax(staff.Email, 150);
            entity.AssignedClassIdsJson = SerializeIntList(validClasses.Select(c => c.ClassId));
            entity.AssignedClassesJson = SerializeList(validClasses.Select(c => c.ClassName ?? string.Empty));
            entity.EmploymentType = TruncateMax(staff.EmploymentType, 30) ?? "Permanent";
            entity.JoiningDate = staff.JoiningDate;
            entity.BranchName = TruncateMax(staff.BranchName, 120) ?? entity.BranchName;
            entity.Status = string.IsNullOrWhiteSpace(dto.Status) ? entity.Status : dto.Status.Trim();
            entity.UpdatedBy = TruncateMax(GetUserName(), 120);
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = MapCoachFromStaff(entity, staff, validSports, validClasses), message = "Coach updated successfully." });
        }

        [HttpDelete("coaches/{id:int}")]
        [RequirePermission("sports.masters.disciplines_coaches.delete")]
        public async Task<IActionResult> DeleteCoach(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.CoachAssignments.FirstOrDefaultAsync(c => c.CoachId == id && !c.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Coach assignment removed." });
        }

        [HttpGet("coaches/{id:int}/workload")]
        [RequirePermission("sports.masters.disciplines_coaches.view")]
        public async Task<IActionResult> GetCoachWorkload(int id)
        {
            var coach = await _context.CoachAssignments.AsNoTracking().FirstOrDefaultAsync(c => c.CoachId == id && !c.IsDeleted);
            if (coach == null) return NotFound();
            var teams = await _context.SportsTeams.AsNoTracking().Include(t => t.Sport).Where(t => !t.IsDeleted && t.AssignedCoachId == id).Select(t => new { t.TeamId, t.TeamName, sportName = t.Sport.SportName, t.TeamStatus }).ToListAsync();
            var sessions = await _context.SportsTimetables.AsNoTracking().Include(tt => tt.Sport).Where(tt => !tt.IsDeleted && tt.CoachId == id).Select(tt => new { tt.TimetableId, sportName = tt.Sport.SportName, tt.DayOfWeek, tt.StartTime, tt.EndTime, tt.GroundVenue, tt.ClassName, tt.SectionName }).ToListAsync();
            var events = await _context.SportsEvents.AsNoTracking().Include(e => e.Sport).Where(e => !e.IsDeleted && e.AssignedCoachId == id).Select(e => new { e.EventId, e.EventName, e.EventDate, e.EventStatus }).ToListAsync();
            return Ok(new { success = true, data = new { coachName = coach.CoachName, teams, sessions, events } });
        }

        // =========================================================
        // 5. STUDENT SPORTS REGISTRATION
        // =========================================================

        [HttpGet("registrations")]
        [RequirePermission("sports.operations.registrations_teams_events.view")]
        public async Task<IActionResult> GetRegistrations(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? eventId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? section = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsRegistrations
                .AsNoTracking()
                .Include(r => r.Student)
                .Include(r => r.Sport)
                .Include(r => r.Event)
                .Include(r => r.AssignedCoach)
                .Where(r => !r.IsDeleted);

            if (ay != null) query = query.Where(r => r.AcademicYear == ay);
            if (br != null) query = query.Where(r => r.BranchName == null || r.BranchName == br);
            if (sportId.HasValue) query = query.Where(r => r.SportId == sportId.Value);
            if (eventId.HasValue) query = query.Where(r => r.EventId == eventId.Value);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(r => r.RegistrationStatus == status);
            if (!string.IsNullOrWhiteSpace(className) && className != "All")
            {
                var matchingClassIds = await _context.Classes.AsNoTracking()
                    .Where(c => c.ClassName == className)
                    .Select(c => c.ClassId)
                    .ToListAsync();
                query = query.Where(r => matchingClassIds.Contains(r.Student.ClassId));
            }
            if (!string.IsNullOrWhiteSpace(section) && section != "All")
            {
                var matchingSectionIds = await _context.ClassSections.AsNoTracking()
                    .Where(s => s.SectionName == section)
                    .Select(s => s.SectionId)
                    .ToListAsync();
                query = query.Where(r => matchingSectionIds.Contains(r.Student.SectionId));
            }

            var scopedIds = await GetScopedStudentIdsAsync();

            // Backfill legacy approved event participants that lack a corresponding SportsRegistrations record
            var participantSyncQuery = _context.SportsEventParticipants
                .Include(p => p.Event)
                .Where(p => !p.IsDeleted && p.StudentId.HasValue && p.Event != null && !p.Event.IsDeleted);
            if (scopedIds != null)
            {
                participantSyncQuery = participantSyncQuery.Where(p => p.StudentId.HasValue && scopedIds.Contains(p.StudentId.Value));
            }
            var approvedParticipants = await participantSyncQuery.ToListAsync();
            if (approvedParticipants.Count > 0)
            {
                var pStudentIds = approvedParticipants.Select(p => p.StudentId!.Value).Distinct().ToList();
                var pEventIds = approvedParticipants.Select(p => p.EventId).Distinct().ToList();
                var existingRegKeys = await _context.SportsRegistrations.AsNoTracking()
                    .Where(r => !r.IsDeleted && r.EventId.HasValue && pEventIds.Contains(r.EventId.Value) && pStudentIds.Contains(r.StudentId))
                    .Select(r => new { r.EventId, r.StudentId })
                    .ToListAsync();
                var keySet = existingRegKeys.Select(x => (x.EventId!.Value, x.StudentId)).ToHashSet();

                var addedAny = false;
                foreach (var p in approvedParticipants)
                {
                    var key = (p.EventId, p.StudentId!.Value);
                    if (!keySet.Contains(key) && p.Event != null)
                    {
                        keySet.Add(key);
                        _context.SportsRegistrations.Add(new SportsRegistration
                        {
                            RegistrationCode = $"SREG-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
                            AcademicYear = p.Event.AcademicYear,
                            StudentId = p.StudentId.Value,
                            SportId = p.Event.SportId,
                            EventId = p.EventId,
                            RegistrationDate = p.RegistrationDate,
                            ParticipationCategory = p.Event.EventName,
                            SkillLevel = "Beginner",
                            MedicalFitnessStatus = "Fit",
                            ParentConsent = true,
                            ConsentStatus = "Provided",
                            ConsentDate = p.RegistrationDate,
                            AssignedCoachId = p.Event.AssignedCoachId,
                            RegistrationStatus = "Approved",
                            Remarks = p.Remarks ?? $"Event Registration: {p.Event.EventName} ({p.Event.EventCode})",
                            BranchName = p.Event.BranchName,
                            CreatedBy = "System",
                            CreatedAt = p.RegistrationDate
                        });
                        addedAny = true;
                    }
                }
                if (addedAny)
                {
                    await _context.SaveChangesAsync();
                }
            }

            if (scopedIds != null)
            {
                query = query.Where(r => scopedIds.Contains(r.StudentId));
            }
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(r =>
                    r.RegistrationCode.ToLower().Contains(q) ||
                    r.Student.StudentName.ToLower().Contains(q) ||
                    r.Student.AdmissionNumber.ToLower().Contains(q) ||
                    r.Sport.SportName.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(r => r.CreatedAt)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();

            var canSeeMedical = IsAdminOrCoach() || scopedIds != null;
            var studentMap = await LoadStudentInfoMapAsync(list.Select(r => r.StudentId));
            var eventIds = list.Where(r => r.EventId.HasValue).Select(r => r.EventId!.Value).Distinct().ToList();
            var eventApprovedCounts = new Dictionary<int, int>();
            foreach (var eid in eventIds)
            {
                eventApprovedCounts[eid] = await GetEventApprovedParticipantCountAsync(eid);
            }
            var data = list.Select(r =>
            {
                var dto = MapRegistrationToDto(
                    r,
                    canSeeMedical,
                    r.EventId.HasValue && eventApprovedCounts.TryGetValue(r.EventId.Value, out var cnt) ? cnt : null);
                if (studentMap.TryGetValue(r.StudentId, out var stInfo))
                {
                    if (string.IsNullOrEmpty(dto.AdmissionNumber)) dto.AdmissionNumber = stInfo.AdmissionNumber;
                    if (string.IsNullOrEmpty(dto.StudentName)) dto.StudentName = stInfo.StudentName;
                    if (string.IsNullOrEmpty(dto.ClassName)) dto.ClassName = stInfo.ClassName;
                    if (string.IsNullOrEmpty(dto.SectionName)) dto.SectionName = stInfo.SectionName;
                    if (string.IsNullOrEmpty(dto.Gender)) dto.Gender = stInfo.Gender;
                }
                return dto;
            }).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpGet("registrations/student/{studentId:int}")]
        public async Task<IActionResult> GetStudentSportsHistory(int studentId)
        {
            if (!await CanAccessStudentAsync(studentId)) return Forbid();
            var canSeeMedical = IsAdminOrCoach() || IsStudentRole() || IsParentRole();

            var regs = await _context.SportsRegistrations.AsNoTracking()
                .Include(r => r.Sport)
                .Include(r => r.AssignedCoach)
                .Where(r => !r.IsDeleted && r.StudentId == studentId)
                .OrderByDescending(r => r.RegistrationDate)
                .Select(r => new
                {
                    r.RegistrationId,
                    r.RegistrationCode,
                    r.AcademicYear,
                    sportName = r.Sport.SportName,
                    r.SkillLevel,
                    r.RegistrationStatus,
                    r.MedicalFitnessStatus,
                    medicalRestrictions = canSeeMedical ? r.MedicalRestrictions : null,
                    emergencyContact = canSeeMedical ? r.EmergencyContact : null,
                    r.ParentConsent,
                    r.ConsentStatus,
                    r.ConsentDate,
                    coachName = r.AssignedCoach != null ? r.AssignedCoach.CoachName : null,
                    r.RegistrationDate
                }).ToListAsync();

            var achievements = await _context.SportsAchievements.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Event)
                .Where(a => !a.IsDeleted && a.StudentId == studentId)
                .OrderByDescending(a => a.AchievementDate)
                .Select(a => new
                {
                    a.AchievementId,
                    a.AchievementTitle,
                    sportName = a.Sport.SportName,
                    eventName = a.Event != null ? a.Event.EventName : "",
                    a.MedalType,
                    a.Position,
                    a.CompetitionLevel,
                    a.AchievementDate
                }).ToListAsync();

            var incidents = canSeeMedical
                ? await _context.SportsIncidents.AsNoTracking()
                    .Include(i => i.Sport)
                    .Where(i => !i.IsDeleted && i.StudentId == studentId)
                    .OrderByDescending(i => i.IncidentDateTime)
                    .Select(i => new
                    {
                        i.IncidentId,
                        i.IncidentCode,
                        sportName = i.Sport.SportName,
                        i.InjuryType,
                        i.Severity,
                        i.RecoveryStatus,
                        i.IncidentDateTime,
                        i.InjuryDescription
                    }).ToListAsync()
                : new[] { new { IncidentId = 0, IncidentCode = "", sportName = "", InjuryType = "", Severity = "", RecoveryStatus = "", IncidentDateTime = DateTime.MinValue, InjuryDescription = "" } }.Take(0).ToList();

            return Ok(new { success = true, data = new { registrations = regs, achievements, incidents } });
        }

        private async Task<int> GetEventApprovedParticipantCountAsync(int eventId, int? excludeStudentId = null)
        {
            var participantStudentIds = await _context.SportsEventParticipants.AsNoTracking()
                .Where(p => !p.IsDeleted && p.EventId == eventId && p.StudentId.HasValue
                    && (!excludeStudentId.HasValue || p.StudentId.Value != excludeStudentId.Value))
                .Select(p => p.StudentId!.Value)
                .ToListAsync();

            var teamParticipantCount = await _context.SportsEventParticipants.AsNoTracking()
                .CountAsync(p => !p.IsDeleted && p.EventId == eventId && !p.StudentId.HasValue);

            var approvedRegStudentIds = await _context.SportsRegistrations.AsNoTracking()
                .Where(r => !r.IsDeleted && r.EventId == eventId && r.RegistrationStatus == "Approved"
                    && (!excludeStudentId.HasValue || r.StudentId != excludeStudentId.Value))
                .Select(r => r.StudentId)
                .ToListAsync();

            return participantStudentIds.Union(approvedRegStudentIds).Distinct().Count() + teamParticipantCount;
        }

        private async Task<(bool Ok, string? ErrorMessage, Student? Student)> ValidateStudentEventEligibilityAsync(
            SportsEvent evt,
            int studentId,
            bool checkRegistrationWindow = true)
        {
            var student = await _context.Students.AsNoTracking()
                .Include(s => s.ClassGrade)
                .FirstOrDefaultAsync(s => s.StudentId == studentId && !s.IsDeleted);
            if (student == null)
                return (false, "Selected student does not exist.", null);

            if (evt.EventStatus == "Completed" || evt.EventStatus == "Cancelled")
                return (false, $"Cannot register participants when event status is {evt.EventStatus}.", student);

            if (checkRegistrationWindow)
            {
                var today = DateTime.UtcNow.Date;
                if (evt.RegistrationStartDate.HasValue && today < evt.RegistrationStartDate.Value.Date)
                    return (false, $"Registrations open on {evt.RegistrationStartDate.Value:dd-MMM-yyyy}.", student);
                if (evt.RegistrationDeadline.HasValue && today > evt.RegistrationDeadline.Value.Date)
                    return (false, $"Registration closed on {evt.RegistrationDeadline.Value:dd-MMM-yyyy}.", student);
            }

            var eligibleClasses = DeserializeList(evt.EligibleClassesJson);
            if (eligibleClasses.Count > 0)
            {
                var studentClassName = (student.ClassGrade?.ClassName ?? string.Empty).Trim();
                var isEligible = eligibleClasses.Any(c => string.Equals(c.Trim(), studentClassName, StringComparison.OrdinalIgnoreCase));
                if (!isEligible)
                {
                    return (false, $"Only students from eligible classes ({string.Join(", ", eligibleClasses)}) can register for {evt.EventName}.", student);
                }
            }

            return (true, null, student);
        }

        private async Task SyncEventParticipantStatusAsync(SportsRegistration reg, SportsEvent evt, string? matchRound = null)
        {
            if (string.Equals(evt.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            var existingParticipants = await _context.SportsEventParticipants
                .Where(p => !p.IsDeleted && p.EventId == evt.EventId && p.StudentId == reg.StudentId)
                .ToListAsync();

            if (reg.RegistrationStatus == "Approved")
            {
                if (existingParticipants.Count == 0)
                {
                    _context.SportsEventParticipants.Add(new SportsEventParticipant
                    {
                        EventId = evt.EventId,
                        ParticipantType = "Individual",
                        StudentId = reg.StudentId,
                        MatchRound = matchRound,
                        RegistrationDate = reg.RegistrationDate,
                        AttendanceStatus = "Registered",
                        Remarks = reg.Remarks
                    });
                }
            }
            else
            {
                foreach (var p in existingParticipants)
                {
                    p.IsDeleted = true;
                }
            }
        }

        [HttpPost("registrations")]
        [RequirePermission("sports.operations.registrations_teams_events.create")]
        public async Task<IActionResult> CreateRegistration([FromBody] UpsertRegistrationDto dto)
        {
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var isStudentOrParent = IsStudentRole() || IsParentRole();
            if (!IsAdminOrCoach() && !IsTeacherRole() && !isStudentOrParent) return Forbid();
            if (!await CanAccessStudentAsync(dto.StudentId)) return Forbid();

            var student = await _context.Students.AsNoTracking()
                .Include(s => s.ClassGrade)
                .FirstOrDefaultAsync(s => s.StudentId == dto.StudentId && !s.IsDeleted);
            if (student == null) return BadRequest(new { success = false, message = "Selected student does not exist." });
            var sport = await _context.Sports.AsNoTracking().FirstOrDefaultAsync(sp => sp.SportId == dto.SportId && !sp.IsDeleted);
            if (sport == null) return BadRequest(new { success = false, message = "Selected sport does not exist." });

            SportsEvent? linkedEvent = null;
            if (dto.EventId.HasValue)
            {
                linkedEvent = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == dto.EventId.Value && !e.IsDeleted);
                if (linkedEvent == null) return BadRequest(new { success = false, message = "Selected sports event does not exist." });

                var (ok, errMsg, _) = await ValidateStudentEventEligibilityAsync(linkedEvent, dto.StudentId);
                if (!ok) return BadRequest(new { success = false, message = errMsg });

                var duplicateEventReg = await _context.SportsRegistrations.AnyAsync(r =>
                    !r.IsDeleted && r.StudentId == dto.StudentId && r.EventId == dto.EventId.Value && r.RegistrationStatus != "Rejected");
                if (duplicateEventReg) return Conflict(new { success = false, message = $"{student.StudentName} is already registered for {linkedEvent.EventName}." });

                if (!string.Equals(linkedEvent.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase))
                {
                    var approvedCount = await GetEventApprovedParticipantCountAsync(linkedEvent.EventId);
                    if (approvedCount >= linkedEvent.MaxParticipants)
                        return BadRequest(new { success = false, message = $"Maximum participant limit ({linkedEvent.MaxParticipants}) for {linkedEvent.EventName} has already been reached." });
                }
            }
            else
            {
                var duplicate = await _context.SportsRegistrations.AnyAsync(r =>
                    !r.IsDeleted && r.StudentId == dto.StudentId && r.EventId == null && r.SportId == dto.SportId && r.AcademicYear == dto.AcademicYear.Trim());
                if (duplicate) return Conflict(new { success = false, message = $"{student.StudentName} is already registered for {sport.SportName} in {dto.AcademicYear}." });
            }

            // Always default consent cleanly; only explicit true Consent counts as Provided (Student role cannot self-grant parent consent)
            var consent = !IsStudentRole() && dto.ParentConsent;
            var consentStatus = consent ? "Provided" : (string.IsNullOrWhiteSpace(dto.ConsentStatus) ? "Pending" : dto.ConsentStatus);
            DateTime? consentDate = consent || consentStatus == "Declined" ? (dto.ConsentDate ?? DateTime.UtcNow) : null;

            // Registration must pass through Admin / Coach approval workflow
            var status = IsFullSportsAdmin() && (dto.RegistrationStatus == "Approved" || dto.RegistrationStatus == "Rejected")
                ? dto.RegistrationStatus
                : "Pending";

            var code = $"SREG-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(1000, 9999)}";
            var entity = new SportsRegistration
            {
                RegistrationCode = code,
                AcademicYear = dto.AcademicYear.Trim(),
                StudentId = dto.StudentId,
                SportId = linkedEvent != null ? linkedEvent.SportId : dto.SportId,
                EventId = linkedEvent?.EventId,
                RegistrationDate = dto.RegistrationDate ?? DateTime.UtcNow,
                ParticipationCategory = string.IsNullOrWhiteSpace(dto.ParticipationCategory) ? linkedEvent?.EventName : dto.ParticipationCategory.Trim(),
                SkillLevel = dto.SkillLevel,
                PreviousExperience = dto.PreviousExperience?.Trim(),
                PreviousAchievements = dto.PreviousAchievements?.Trim(),
                MedicalFitnessStatus = dto.MedicalFitnessStatus,
                MedicalCertificateUrl = dto.MedicalCertificateUrl,
                MedicalRestrictions = dto.MedicalRestrictions?.Trim(),
                EmergencyContact = dto.EmergencyContact?.Trim(),
                FitnessAssessmentDate = dto.FitnessAssessmentDate,
                ParentConsent = consent,
                ConsentStatus = consentStatus,
                ConsentDate = consentDate,
                ConsentDocumentUrl = dto.ConsentDocumentUrl,
                AssignedCoachId = dto.AssignedCoachId ?? linkedEvent?.AssignedCoachId,
                RegistrationStatus = status,
                Remarks = dto.Remarks?.Trim(),
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsRegistrations.Add(entity);
            if (linkedEvent != null && entity.RegistrationStatus == "Approved")
            {
                await SyncEventParticipantStatusAsync(entity, linkedEvent);
            }
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = await BuildRegistrationDtoAsync(entity, IsAdminOrCoach() || isStudentOrParent), message = "Student sports registration submitted." });
        }

        [HttpPut("registrations/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateRegistration(int id, [FromBody] UpsertRegistrationDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();

            var effectiveEventId = dto.EventId ?? entity.EventId;
            SportsEvent? linkedEvent = null;
            if (effectiveEventId.HasValue)
            {
                linkedEvent = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == effectiveEventId.Value && !e.IsDeleted);
                if (linkedEvent == null) return BadRequest(new { success = false, message = "Linked sports event does not exist." });

                var duplicateEvent = await _context.SportsRegistrations.AnyAsync(r =>
                    !r.IsDeleted && r.RegistrationId != id && r.StudentId == dto.StudentId && r.EventId == effectiveEventId.Value);
                if (duplicateEvent) return Conflict(new { success = false, message = "Duplicate registration exists for this student and event." });
            }
            else
            {
                var duplicate = await _context.SportsRegistrations.AnyAsync(r =>
                    !r.IsDeleted && r.RegistrationId != id && r.EventId == null && r.StudentId == dto.StudentId && r.SportId == dto.SportId && r.AcademicYear == dto.AcademicYear.Trim());
                if (duplicate) return Conflict(new { success = false, message = "Duplicate registration exists for this student, sport, and academic year." });
            }

            if (linkedEvent != null && !string.Equals(linkedEvent.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase) && IsAdminOrCoach() && dto.RegistrationStatus == "Approved")
            {
                var existingApproved = await GetEventApprovedParticipantCountAsync(linkedEvent.EventId, excludeStudentId: dto.StudentId);
                if (existingApproved >= linkedEvent.MaxParticipants)
                {
                    return BadRequest(new
                    {
                        success = false,
                        message = $"Cannot approve: event '{linkedEvent.EventName}' has reached its maximum limit of {linkedEvent.MaxParticipants} approved student(s)."
                    });
                }
            }

            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.StudentId = dto.StudentId;
            entity.SportId = linkedEvent != null ? linkedEvent.SportId : dto.SportId;
            entity.EventId = effectiveEventId;
            entity.ParticipationCategory = dto.ParticipationCategory?.Trim() ?? entity.ParticipationCategory;
            entity.SkillLevel = dto.SkillLevel;
            entity.PreviousExperience = dto.PreviousExperience?.Trim();
            entity.PreviousAchievements = dto.PreviousAchievements?.Trim();
            entity.MedicalFitnessStatus = dto.MedicalFitnessStatus;
            entity.MedicalCertificateUrl = dto.MedicalCertificateUrl ?? entity.MedicalCertificateUrl;
            entity.MedicalRestrictions = dto.MedicalRestrictions?.Trim();
            entity.EmergencyContact = dto.EmergencyContact?.Trim();
            entity.FitnessAssessmentDate = dto.FitnessAssessmentDate;
            if (dto.ParentConsent != entity.ParentConsent || (!string.IsNullOrWhiteSpace(dto.ConsentStatus) && dto.ConsentStatus != entity.ConsentStatus))
            {
                entity.ParentConsent = dto.ParentConsent;
                entity.ConsentStatus = dto.ParentConsent ? "Provided" : (string.IsNullOrWhiteSpace(dto.ConsentStatus) ? "Pending" : dto.ConsentStatus);
                entity.ConsentDate = dto.ParentConsent || entity.ConsentStatus == "Declined" ? (dto.ConsentDate ?? DateTime.UtcNow) : null;
            }
            if (!string.IsNullOrWhiteSpace(dto.ConsentDocumentUrl)) entity.ConsentDocumentUrl = dto.ConsentDocumentUrl;
            entity.AssignedCoachId = dto.AssignedCoachId;
            // Only Admins or Coaches can adjust status via workflow; disallow arbitrary bypass from unprivileged edits
            if (IsAdminOrCoach() && !string.IsNullOrWhiteSpace(dto.RegistrationStatus))
                entity.RegistrationStatus = dto.RegistrationStatus;
            entity.Remarks = dto.Remarks?.Trim();
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            if (linkedEvent != null)
            {
                await SyncEventParticipantStatusAsync(entity, linkedEvent);
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = await BuildRegistrationDtoAsync(entity, canSeeMedical: true), message = "Registration updated." });
        }

        [HttpPatch("registrations/{id:int}/status")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateRegistrationStatus(int id, [FromBody] UpdateRegistrationStatusDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();

            if (dto.Status == "Approved" && !entity.EventId.HasValue && !entity.ParentConsent)
                return BadRequest(new { success = false, message = "Parent / Guardian consent must be obtained before approving registration." });

            SportsEvent? linkedEvent = null;
            if (entity.EventId.HasValue)
            {
                linkedEvent = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == entity.EventId.Value && !e.IsDeleted);
                if (linkedEvent != null && !string.Equals(linkedEvent.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase) && dto.Status == "Approved")
                {
                    var existingApprovedCount = await GetEventApprovedParticipantCountAsync(linkedEvent.EventId, excludeStudentId: entity.StudentId);
                    if (existingApprovedCount >= linkedEvent.MaxParticipants)
                    {
                        return BadRequest(new
                        {
                            success = false,
                            message = $"Cannot approve: event '{linkedEvent.EventName}' allows a maximum of {linkedEvent.MaxParticipants} approved student(s), and all slots are filled."
                        });
                    }
                }
            }

            entity.RegistrationStatus = dto.Status;
            if (dto.AssignedCoachId.HasValue) entity.AssignedCoachId = dto.AssignedCoachId;
            if (dto.Remarks != null) entity.Remarks = dto.Remarks;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            if (linkedEvent != null)
            {
                await SyncEventParticipantStatusAsync(entity, linkedEvent);
            }

            await _context.SaveChangesAsync();
            return Ok(new
            {
                success = true,
                data = await BuildRegistrationDtoAsync(entity, canSeeMedical: true),
                message = $"Registration marked as {dto.Status}."
            });
        }

        [HttpPatch("registrations/{id:int}/consent")]
        public async Task<IActionResult> UpdateParentConsent(int id, [FromBody] ParentConsentActionDto dto)
        {
            var isAllowed = IsFullSportsAdmin() || IsParentRole();
            if (!isAllowed) return Forbid();

            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();
            if (!await CanAccessStudentAsync(entity.StudentId)) return Forbid();

            entity.ParentConsent = dto.ParentConsent;
            entity.ConsentStatus = dto.ParentConsent ? "Provided" : (string.IsNullOrWhiteSpace(dto.ConsentStatus) ? "Declined" : dto.ConsentStatus);
            entity.ConsentDate = DateTime.UtcNow;
            if (!string.IsNullOrWhiteSpace(dto.ConsentDocumentUrl)) entity.ConsentDocumentUrl = dto.ConsentDocumentUrl;
            if (!string.IsNullOrWhiteSpace(dto.Remarks)) entity.Remarks = dto.Remarks.Trim();
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = $"Parent consent marked as {entity.ConsentStatus}." });
        }

        [HttpDelete("registrations/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.delete")]
        public async Task<IActionResult> DeleteRegistration(int id)
        {
            var isFullAdmin = IsFullSportsAdmin();
            var isSelfCancelRole = IsAdminOrCoach() || IsTeacherRole() || IsStudentRole() || IsParentRole();
            if (!isFullAdmin && !isSelfCancelRole) return Forbid();

            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();

            if (!isFullAdmin)
            {
                if (!await CanAccessStudentAsync(entity.StudentId)) return Forbid();
                if (!entity.EventId.HasValue && entity.RegistrationStatus != "Pending")
                    return Forbid();
                if (entity.EventId.HasValue)
                {
                    var linkedEvent = await _context.SportsEvents.AsNoTracking()
                        .FirstOrDefaultAsync(e => e.EventId == entity.EventId.Value && !e.IsDeleted);
                    if (linkedEvent != null && linkedEvent.EventStatus == "Completed")
                        return BadRequest(new { success = false, message = "Cannot cancel registration after the event is completed." });
                }
            }

            entity.IsDeleted = true;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;
            if (entity.EventId.HasValue)
            {
                var linkedParticipants = await _context.SportsEventParticipants
                    .Where(p => !p.IsDeleted && p.EventId == entity.EventId.Value && p.StudentId == entity.StudentId)
                    .ToListAsync();
                foreach (var p in linkedParticipants)
                {
                    p.IsDeleted = true;
                }
            }
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Registration cancelled." });
        }

        // =========================================================
        // 6. TEAM MANAGEMENT
        // =========================================================

        [HttpGet("teams")]
        [RequirePermission("sports.operations.registrations_teams_events.view")]
        public async Task<IActionResult> GetTeams(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var scopedIds = await GetScopedStudentIdsAsync();

            var query = BuildTeamsQuery();

            if (ay != null) query = query.Where(t => t.AcademicYear == ay);
            if (br != null) query = query.Where(t => t.BranchName == null || t.BranchName == br);
            if (sportId.HasValue) query = query.Where(t => t.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(t => t.TeamStatus == status);
            if (scopedIds != null)
            {
                query = query.Where(t => t.Members.Any(m => !m.IsDeleted && scopedIds.Contains(m.StudentId)));
            }
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(t => t.TeamName.ToLower().Contains(q) || t.TeamCode.ToLower().Contains(q) || t.Sport.SportName.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(t => t.CreatedAt)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();
            var teamIds = list.Select(t => t.TeamId).ToList();
            var achCounts = await _context.SportsAchievements.AsNoTracking()
                .Where(a => !a.IsDeleted && a.TeamId.HasValue && teamIds.Contains(a.TeamId.Value))
                .GroupBy(a => a.TeamId!.Value)
                .Select(g => new { TeamId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.TeamId, x => x.Count);

            var data = list.Select(t => MapTeamToDto(t, achCounts.GetValueOrDefault(t.TeamId, 0))).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("teams")]
        [RequirePermission("sports.operations.registrations_teams_events.create")]
        public async Task<IActionResult> CreateTeam([FromBody] UpsertTeamDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var sport = await _context.Sports.AsNoTracking().FirstOrDefaultAsync(s => s.SportId == dto.SportId && !s.IsDeleted);
            if (sport == null) return BadRequest(new { success = false, message = "Selected sport does not exist." });

            if (dto.CaptainStudentId.HasValue && dto.ViceCaptainStudentId.HasValue && dto.CaptainStudentId.Value == dto.ViceCaptainStudentId.Value)
                return BadRequest(new { success = false, message = "Captain and Vice-Captain cannot be the same student." });

            var maxLimit = dto.MaxTeamSize > 0 ? dto.MaxTeamSize : sport.MaxPlayers;
            if (sport.MaxPlayers > 0 && maxLimit > sport.MaxPlayers)
            {
                return BadRequest(new { success = false, message = $"Maximum team size ({maxLimit}) exceeds Sports Master limit ({sport.MaxPlayers}) for {sport.SportName}." });
            }

            var distinctMembers = (dto.Members ?? new List<TeamMemberInputDto>()).GroupBy(x => x.StudentId).Select(g => g.First()).ToList();
            if (distinctMembers.Count > maxLimit)
            {
                return BadRequest(new { success = false, message = $"Selected members ({distinctMembers.Count}) exceed max team size ({maxLimit})." });
            }
            if (dto.CaptainStudentId.HasValue && !distinctMembers.Any(m => m.StudentId == dto.CaptainStudentId.Value))
                return BadRequest(new { success = false, message = "Team Captain must be part of the squad roster." });
            if (dto.ViceCaptainStudentId.HasValue && !distinctMembers.Any(m => m.StudentId == dto.ViceCaptainStudentId.Value))
                return BadRequest(new { success = false, message = "Team Vice-Captain must be part of the squad roster." });

            if (distinctMembers.Count > 0)
            {
                var ids = distinctMembers.Select(m => m.StudentId).ToList();
                var validCount = await _context.Students.CountAsync(s => !s.IsDeleted && ids.Contains(s.StudentId));
                if (validCount != ids.Count)
                    return BadRequest(new { success = false, message = "One or more selected students do not exist." });
            }

            return await ExecuteInTransactionAsync(async () =>
            {
                var team = new SportsTeam
                {
                    TeamCode = $"TEAM-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(100, 999)}",
                    TeamName = dto.TeamName.Trim(),
                    AcademicYear = dto.AcademicYear.Trim(),
                    SportId = dto.SportId,
                    TeamCategory = dto.TeamCategory,
                    ClassGroup = dto.ClassGroup?.Trim(),
                    Section = dto.Section?.Trim(),
                    AgeCategory = dto.AgeCategory?.Trim(),
                    CaptainStudentId = dto.CaptainStudentId,
                    ViceCaptainStudentId = dto.ViceCaptainStudentId,
                    AssignedCoachId = dto.AssignedCoachId,
                    MaxTeamSize = maxLimit,
                    FormationDate = dto.FormationDate ?? DateTime.UtcNow,
                    TeamStatus = dto.TeamStatus,
                    BranchName = ResolveBranch(dto.BranchName),
                    CreatedBy = GetUserName(),
                    CreatedAt = DateTime.UtcNow
                };
                _context.SportsTeams.Add(team);
                await _context.SaveChangesAsync();

                var createdMembers = new List<SportsTeamMember>();
                if (distinctMembers.Count > 0)
                {
                    foreach (var m in distinctMembers)
                    {
                        var member = new SportsTeamMember
                        {
                            TeamId = team.TeamId,
                            StudentId = m.StudentId,
                            Position = m.Position?.Trim() ?? "Player",
                            JerseyNumber = m.JerseyNumber?.Trim(),
                            MemberRole = team.CaptainStudentId == m.StudentId ? "Captain" : team.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : "Player",
                            FitnessStatus = m.FitnessStatus,
                            JoinedDate = DateTime.UtcNow,
                            Status = "Active"
                        };
                        _context.SportsTeamMembers.Add(member);
                        createdMembers.Add(member);
                    }
                    await _context.SaveChangesAsync();
                }

                return Ok(new { success = true, data = await BuildTeamDtoAsync(team, createdMembers, sport.SportName), message = "Team created successfully." });
            });
        }

        [HttpPut("teams/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateTeam(int id, [FromBody] UpsertTeamDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var team = await _context.SportsTeams.Include(t => t.Members.Where(m => !m.IsDeleted)).FirstOrDefaultAsync(t => t.TeamId == id && !t.IsDeleted);
            if (team == null) return NotFound();

            if (dto.CaptainStudentId.HasValue && dto.ViceCaptainStudentId.HasValue && dto.CaptainStudentId.Value == dto.ViceCaptainStudentId.Value)
                return BadRequest(new { success = false, message = "Captain and Vice-Captain cannot be the same student." });

            var sport = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == dto.SportId && !s.IsDeleted);
            if (sport != null && sport.MaxPlayers > 0 && dto.MaxTeamSize > sport.MaxPlayers)
            {
                return BadRequest(new { success = false, message = $"Max team size ({dto.MaxTeamSize}) cannot exceed Sports Master limit ({sport.MaxPlayers}) for {sport.SportName}." });
            }

            team.TeamName = dto.TeamName.Trim();
            team.AcademicYear = dto.AcademicYear.Trim();
            team.SportId = dto.SportId;
            team.TeamCategory = dto.TeamCategory;
            team.ClassGroup = dto.ClassGroup?.Trim();
            team.Section = dto.Section?.Trim();
            team.AgeCategory = dto.AgeCategory?.Trim();
            team.CaptainStudentId = dto.CaptainStudentId;
            team.ViceCaptainStudentId = dto.ViceCaptainStudentId;
            team.AssignedCoachId = dto.AssignedCoachId;
            team.MaxTeamSize = dto.MaxTeamSize > 0 ? dto.MaxTeamSize : team.MaxTeamSize;
            if (dto.FormationDate.HasValue) team.FormationDate = dto.FormationDate.Value;
            team.TeamStatus = dto.TeamStatus;
            team.UpdatedBy = GetUserName();
            team.UpdatedAt = DateTime.UtcNow;

            if (dto.Members != null)
            {
                var distinctMembers = dto.Members.GroupBy(x => x.StudentId).Select(g => g.First()).ToList();
                if (distinctMembers.Count > team.MaxTeamSize)
                    return BadRequest(new { success = false, message = $"Members count ({distinctMembers.Count}) exceeds max team size ({team.MaxTeamSize})." });
                if (dto.CaptainStudentId.HasValue && !distinctMembers.Any(m => m.StudentId == dto.CaptainStudentId.Value))
                    return BadRequest(new { success = false, message = "Team Captain must belong to team members." });
                if (dto.ViceCaptainStudentId.HasValue && !distinctMembers.Any(m => m.StudentId == dto.ViceCaptainStudentId.Value))
                    return BadRequest(new { success = false, message = "Team Vice-Captain must belong to team members." });

                var joinedDates = team.Members.ToDictionary(x => x.StudentId, x => x.JoinedDate);
                foreach (var old in team.Members) old.IsDeleted = true;
                foreach (var m in distinctMembers)
                {
                    _context.SportsTeamMembers.Add(new SportsTeamMember
                    {
                        TeamId = team.TeamId,
                        StudentId = m.StudentId,
                        Position = m.Position?.Trim() ?? "Player",
                        JerseyNumber = m.JerseyNumber?.Trim(),
                        MemberRole = team.CaptainStudentId == m.StudentId ? "Captain" : team.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : "Player",
                        FitnessStatus = m.FitnessStatus,
                        JoinedDate = joinedDates.TryGetValue(m.StudentId, out var jd) ? jd : DateTime.UtcNow,
                        Status = "Active"
                    });
                }
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Team updated successfully." });
        }

        [HttpDelete("teams/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.delete")]
        public async Task<IActionResult> DeleteTeam(int id)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var team = await _context.SportsTeams.FirstOrDefaultAsync(t => t.TeamId == id && !t.IsDeleted);
            if (team == null) return NotFound();
            team.IsDeleted = true;
            team.TeamStatus = "Archived";
            team.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Team removed." });
        }

        // =========================================================
        // 7. SPORTS EVENTS & COMPETITIONS
        // =========================================================

        [HttpGet("events")]
        [RequirePermission("sports.operations.registrations_teams_events.view")]
        public async Task<IActionResult> GetEvents(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? level = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsEvents.AsNoTracking()
                .Include(e => e.Sport)
                .Include(e => e.AssignedCoach)
                .Include(e => e.Participants.Where(p => !p.IsDeleted))
                .Include(e => e.Matches.Where(m => !m.IsDeleted))
                .Where(e => !e.IsDeleted);

            if (ay != null) query = query.Where(e => e.AcademicYear == ay);
            if (br != null) query = query.Where(e => e.BranchName == null || e.BranchName == br);
            if (sportId.HasValue) query = query.Where(e => e.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(level) && level != "All") query = query.Where(e => e.CompetitionLevel == level);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(e => e.EventStatus == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(e => e.EventName.ToLower().Contains(q) || e.EventCode.ToLower().Contains(q) || e.Venue.ToLower().Contains(q) || e.Sport.SportName.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(e => e.EventDate)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();
            var data = list.Select(MapEventToDto).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("events")]
        [RequirePermission("sports.operations.registrations_teams_events.create")]
        public async Task<IActionResult> CreateEvent([FromBody] UpsertSportsEventDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var sMin = ParseTimeToMinutes(dto.StartTime);
            var eMin = ParseTimeToMinutes(dto.EndTime);
            if (sMin >= 0 && eMin >= 0 && eMin <= sMin)
                return BadRequest(new { success = false, message = "Event end time must be after start time." });
            if (dto.RegistrationStartDate.HasValue && dto.RegistrationDeadline.HasValue && dto.RegistrationDeadline.Value.Date < dto.RegistrationStartDate.Value.Date)
                return BadRequest(new { success = false, message = "Registration deadline cannot be earlier than registration start date." });
            if (dto.RegistrationDeadline.HasValue && dto.RegistrationDeadline.Value.Date > dto.EventDate.Date)
                return BadRequest(new { success = false, message = "Registration deadline cannot be after the event date." });
            var rawParticipantType = (dto.ParticipantType ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(rawParticipantType) &&
                !string.Equals(rawParticipantType, "Individual", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(rawParticipantType, "Team", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { success = false, message = "Participation type must be Individual or Team." });
            }
            var participantType = string.Equals(rawParticipantType, "Team", StringComparison.OrdinalIgnoreCase)
                ? "Team"
                : "Individual";

            var entity = new SportsEvent
            {
                EventCode = $"SEVT-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                EventName = dto.EventName.Trim(),
                AcademicYear = dto.AcademicYear.Trim(),
                EventType = dto.EventType,
                SportId = dto.SportId,
                CompetitionLevel = dto.CompetitionLevel,
                ParticipantType = participantType,
                EventDate = dto.EventDate,
                StartTime = dto.StartTime,
                EndTime = dto.EndTime,
                Venue = dto.Venue.Trim(),
                EligibleClassesJson = SerializeList(dto.EligibleClasses),
                GenderCategory = dto.GenderCategory,
                AgeCategory = dto.AgeCategory?.Trim(),
                MaxParticipants = Math.Max(1, dto.MaxParticipants),
                RegistrationStartDate = dto.RegistrationStartDate,
                RegistrationDeadline = dto.RegistrationDeadline,
                ParticipatingSchoolsJson = SerializeList(dto.ParticipatingSchools),
                WinnerName = dto.WinnerName?.Trim(),
                RunnerUpName = dto.RunnerUpName?.Trim(),
                AssignedCoachId = dto.AssignedCoachId,
                EventDescription = dto.EventDescription?.Trim(),
                EventStatus = dto.EventStatus,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsEvents.Add(entity);
            await _context.SaveChangesAsync();
            var sportName = await _context.Sports.AsNoTracking().Where(s => s.SportId == entity.SportId).Select(s => s.SportName).FirstOrDefaultAsync() ?? "";
            var coachName = entity.AssignedCoachId.HasValue
                ? await _context.CoachAssignments.AsNoTracking().Where(c => c.CoachId == entity.AssignedCoachId.Value).Select(c => c.CoachName).FirstOrDefaultAsync()
                : null;
            var createdEventDto = MapEventToDto(entity);
            createdEventDto.SportName = sportName;
            createdEventDto.AssignedCoachName = coachName;
            await PublishSportsEventNotificationAsync(entity, sportName, dto.EligibleClasses);
            return Ok(new { success = true, data = createdEventDto, message = "Sports event scheduled." });
        }

        private async Task PublishSportsEventNotificationAsync(SportsEvent entity, string sportName, List<string>? eligibleClasses)
        {
            if (string.Equals(entity.EventStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(entity.EventStatus, "Completed", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            var eligibleList = (eligibleClasses ?? new List<string>())
                .Select(c => c.Trim())
                .Where(c => !string.IsNullOrEmpty(c))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            var targetClassesText = eligibleList.Count > 0 ? string.Join(", ", eligibleList) : null;
            var eligibleSet = eligibleList.Select(c => c.ToLowerInvariant()).ToHashSet();

            var studentQuery = _context.Students.AsNoTracking().Where(s => !s.IsDeleted);
            if (!string.IsNullOrWhiteSpace(entity.BranchName))
            {
                studentQuery = studentQuery.Where(s => s.Branch == null || s.Branch.BranchName == entity.BranchName);
            }

            int eligibleStudentCount;
            if (eligibleSet.Count > 0)
            {
                var studentClassNames = await studentQuery
                    .Include(s => s.ClassGrade)
                    .Select(s => s.ClassGrade != null ? s.ClassGrade.ClassName : string.Empty)
                    .ToListAsync();
                eligibleStudentCount = studentClassNames.Count(cn => !string.IsNullOrWhiteSpace(cn) && eligibleSet.Contains(cn.Trim().ToLowerInvariant()));
            }
            else
            {
                eligibleStudentCount = await studentQuery.CountAsync();
            }

            var timeWindow = !string.IsNullOrWhiteSpace(entity.StartTime)
                ? $" ({entity.StartTime}{(!string.IsNullOrWhiteSpace(entity.EndTime) ? $" - {entity.EndTime}" : string.Empty)})"
                : string.Empty;
            var eligibilityText = !string.IsNullOrWhiteSpace(targetClassesText)
                ? $" Eligible Classes: {targetClassesText}."
                : " Open to all classes.";
            var regDeadlineText = entity.RegistrationDeadline.HasValue
                ? $" Register by {entity.RegistrationDeadline.Value:dd-MM-yyyy}."
                : " Registrations are open.";
            var content = $"{(string.IsNullOrWhiteSpace(sportName) ? "Sports" : sportName)} ({entity.ParticipantType}) on {entity.EventDate:dd-MM-yyyy}{timeWindow} at {entity.Venue}.{eligibilityText}{regDeadlineText}";

            _context.Circulars.Add(new Circular
            {
                Title = $"Sports Event: {entity.EventName}",
                Category = "SPORTS",
                Content = content,
                TargetAudience = "Student",
                TargetClass = targetClassesText,
                CreatedDate = entity.EventDate.Date >= DateTime.UtcNow.Date ? entity.EventDate : DateTime.UtcNow,
                Author = string.IsNullOrWhiteSpace(entity.CreatedBy) ? "Sports Department" : entity.CreatedBy,
                DeliveredCount = eligibleStudentCount,
                PushDelivered = true,
                SmsSent = false,
                EmailSent = false
            });
            await _context.SaveChangesAsync();
        }

        [HttpPut("events/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateEvent(int id, [FromBody] UpsertSportsEventDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == id && !e.IsDeleted);
            if (entity == null) return NotFound();

            var sMin = ParseTimeToMinutes(dto.StartTime);
            var eMin = ParseTimeToMinutes(dto.EndTime);
            if (sMin >= 0 && eMin >= 0 && eMin <= sMin)
                return BadRequest(new { success = false, message = "Event end time must be after start time." });
            if (dto.RegistrationStartDate.HasValue && dto.RegistrationDeadline.HasValue && dto.RegistrationDeadline.Value.Date < dto.RegistrationStartDate.Value.Date)
                return BadRequest(new { success = false, message = "Registration deadline cannot be earlier than registration start date." });
            if (dto.RegistrationDeadline.HasValue && dto.RegistrationDeadline.Value.Date > dto.EventDate.Date)
                return BadRequest(new { success = false, message = "Registration deadline cannot be after the event date." });
            var rawParticipantType = (dto.ParticipantType ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(rawParticipantType) &&
                !string.Equals(rawParticipantType, "Individual", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(rawParticipantType, "Team", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { success = false, message = "Participation type must be Individual or Team." });
            }
            var participantType = string.Equals(rawParticipantType, "Team", StringComparison.OrdinalIgnoreCase)
                ? "Team"
                : "Individual";

            entity.EventName = dto.EventName.Trim();
            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.EventType = dto.EventType;
            entity.SportId = dto.SportId;
            entity.CompetitionLevel = dto.CompetitionLevel;
            entity.ParticipantType = participantType;
            entity.EventDate = dto.EventDate;
            entity.StartTime = dto.StartTime;
            entity.EndTime = dto.EndTime;
            entity.Venue = dto.Venue.Trim();
            entity.EligibleClassesJson = SerializeList(dto.EligibleClasses);
            entity.GenderCategory = dto.GenderCategory;
            entity.AgeCategory = dto.AgeCategory?.Trim();
            entity.MaxParticipants = Math.Max(1, dto.MaxParticipants);
            entity.RegistrationStartDate = dto.RegistrationStartDate;
            entity.RegistrationDeadline = dto.RegistrationDeadline;
            entity.ParticipatingSchoolsJson = SerializeList(dto.ParticipatingSchools);
            entity.WinnerName = dto.WinnerName?.Trim();
            entity.RunnerUpName = dto.RunnerUpName?.Trim();
            entity.AssignedCoachId = dto.AssignedCoachId;
            entity.EventDescription = dto.EventDescription?.Trim();
            entity.EventStatus = dto.EventStatus;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Event updated." });
        }

        [HttpDelete("events/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.delete")]
        public async Task<IActionResult> DeleteEvent(int id)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == id && !e.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.EventStatus = "Cancelled";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Event deleted." });
        }

        [HttpGet("events/{eventId:int}/participants")]
        [RequirePermission("sports.operations.registrations_teams_events.view")]
        public async Task<IActionResult> GetEventParticipants(int eventId)
        {
            var scopedIds = await GetScopedStudentIdsAsync();
            var query = _context.SportsEventParticipants.AsNoTracking()
                .Include(p => p.Student).ThenInclude(st => st!.ClassGrade)
                .Include(p => p.Team)
                .Where(p => !p.IsDeleted && p.EventId == eventId);

            if (scopedIds != null)
            {
                query = query.Where(p => p.StudentId.HasValue && scopedIds.Contains(p.StudentId.Value));
            }

            var approvedParticipants = await query
                .Select(p => new EventParticipantDto
                {
                    ParticipantId = p.ParticipantId,
                    EventId = p.EventId,
                    ParticipantType = p.ParticipantType,
                    StudentId = p.StudentId,
                    StudentName = p.Student != null ? p.Student.StudentName : null,
                    AdmissionNumber = p.Student != null ? p.Student.AdmissionNumber : null,
                    ClassName = p.Student != null && p.Student.ClassGrade != null ? p.Student.ClassGrade.ClassName : null,
                    TeamId = p.TeamId,
                    TeamName = p.Team != null ? p.Team.TeamName : null,
                    MatchRound = p.MatchRound,
                    RegistrationDate = p.RegistrationDate,
                    AttendanceStatus = p.AttendanceStatus,
                    ApprovalStatus = "Approved",
                    Remarks = p.Remarks
                }).ToListAsync();

            var approvedStudentIds = approvedParticipants
                .Where(p => p.StudentId.HasValue)
                .Select(p => p.StudentId!.Value)
                .ToHashSet();

            var regQuery = _context.SportsRegistrations.AsNoTracking()
                .Include(r => r.Student).ThenInclude(st => st.ClassGrade)
                .Where(r => !r.IsDeleted && r.EventId == eventId && !approvedStudentIds.Contains(r.StudentId));

            if (scopedIds != null)
            {
                regQuery = regQuery.Where(r => scopedIds.Contains(r.StudentId));
            }

            var pendingOrRejectedRegs = await regQuery
                .OrderByDescending(r => r.RegistrationDate)
                .Select(r => new EventParticipantDto
                {
                    ParticipantId = 0,
                    RegistrationId = r.RegistrationId,
                    EventId = eventId,
                    ParticipantType = "Individual",
                    StudentId = r.StudentId,
                    StudentName = r.Student != null ? r.Student.StudentName : null,
                    AdmissionNumber = r.Student != null ? r.Student.AdmissionNumber : null,
                    ClassName = r.Student != null && r.Student.ClassGrade != null ? r.Student.ClassGrade.ClassName : null,
                    RegistrationDate = r.RegistrationDate,
                    AttendanceStatus = r.RegistrationStatus == "Rejected" ? "Rejected" : "Pending Approval",
                    ApprovalStatus = r.RegistrationStatus,
                    Remarks = r.Remarks
                }).ToListAsync();

            var list = approvedParticipants.Concat(pendingOrRejectedRegs).ToList();
            return Ok(new { success = true, data = list });
        }

        [HttpPost("events/{eventId:int}/participants")]
        [RequirePermission("sports.operations.registrations_teams_events.create")]
        public async Task<IActionResult> AddEventParticipant(int eventId, [FromBody] AddEventParticipantDto dto)
        {
            if (!IsAdminOrCoach() && !IsTeacherRole() && !IsStudentRole() && !IsParentRole()) return Forbid();
            if (dto.ParticipantType == "Individual" && dto.StudentId.HasValue && !await CanAccessStudentAsync(dto.StudentId.Value))
                return Forbid();

            var evt = await _context.SportsEvents.Include(e => e.Participants.Where(p => !p.IsDeleted)).FirstOrDefaultAsync(e => e.EventId == eventId && !e.IsDeleted);
            if (evt == null) return NotFound();

            if (dto.ParticipantType == "Individual")
            {
                if (!dto.StudentId.HasValue || dto.StudentId.Value <= 0)
                    return BadRequest(new { success = false, message = "Student selection is required." });

                var (eligibleOk, errMsg, student) = await ValidateStudentEventEligibilityAsync(evt, dto.StudentId.Value);
                if (!eligibleOk || student == null)
                    return BadRequest(new { success = false, message = errMsg ?? "Student is not eligible for this event." });

                if (!string.Equals(evt.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase))
                {
                    var approvedCount = await GetEventApprovedParticipantCountAsync(eventId);
                    if (approvedCount >= evt.MaxParticipants)
                        return BadRequest(new { success = false, message = $"Event has reached its maximum limit of {evt.MaxParticipants} approved participant(s)." });
                }

                if (evt.Participants.Any(p => p.StudentId == dto.StudentId.Value))
                    return Conflict(new { success = false, message = "Student is already registered and approved for this event." });

                var existingReg = await _context.SportsRegistrations
                    .FirstOrDefaultAsync(r => !r.IsDeleted && r.EventId == eventId && r.StudentId == dto.StudentId.Value);
                if (existingReg != null && existingReg.RegistrationStatus != "Rejected")
                {
                    var stateMsg = existingReg.RegistrationStatus == "Approved"
                        ? "Student is already approved for this event."
                        : "Student registration is already pending approval in Student Registration.";
                    return Conflict(new { success = false, message = stateMsg });
                }

                var isParent = IsParentRole();
                var regRemarks = string.IsNullOrWhiteSpace(dto.Remarks)
                    ? $"Event Registration: {evt.EventName} ({evt.EventCode})"
                    : dto.Remarks.Trim();

                if (existingReg != null)
                {
                    existingReg.RegistrationStatus = "Pending";
                    existingReg.RegistrationDate = DateTime.UtcNow;
                    existingReg.Remarks = regRemarks;
                    existingReg.UpdatedBy = GetUserName();
                    existingReg.UpdatedAt = DateTime.UtcNow;
                }
                else
                {
                    existingReg = new SportsRegistration
                    {
                        RegistrationCode = $"SREG-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
                        AcademicYear = evt.AcademicYear,
                        StudentId = dto.StudentId.Value,
                        SportId = evt.SportId,
                        EventId = evt.EventId,
                        RegistrationDate = DateTime.UtcNow,
                        ParticipationCategory = evt.EventName,
                        SkillLevel = "Beginner",
                        MedicalFitnessStatus = "Fit",
                        ParentConsent = isParent,
                        ConsentStatus = isParent ? "Provided" : "Pending",
                        ConsentDate = isParent ? DateTime.UtcNow : null,
                        AssignedCoachId = evt.AssignedCoachId,
                        RegistrationStatus = "Pending",
                        Remarks = regRemarks,
                        BranchName = evt.BranchName ?? ResolveBranch(null),
                        CreatedBy = GetUserName(),
                        CreatedAt = DateTime.UtcNow
                    };
                    _context.SportsRegistrations.Add(existingReg);
                }

                await _context.SaveChangesAsync();

                var pendingDto = new EventParticipantDto
                {
                    ParticipantId = 0,
                    RegistrationId = existingReg.RegistrationId,
                    EventId = evt.EventId,
                    ParticipantType = "Individual",
                    StudentId = student.StudentId,
                    StudentName = student.StudentName,
                    AdmissionNumber = student.AdmissionNumber,
                    ClassName = student.ClassGrade?.ClassName ?? string.Empty,
                    MatchRound = dto.MatchRound?.Trim(),
                    RegistrationDate = existingReg.RegistrationDate,
                    AttendanceStatus = "Pending Approval",
                    ApprovalStatus = "Pending",
                    Remarks = existingReg.Remarks
                };
                return Ok(new
                {
                    success = true,
                    pendingApproval = true,
                    registrationId = existingReg.RegistrationId,
                    data = pendingDto,
                    message = "Registration submitted and sent to Student Registration tab for approval."
                });
            }

            if (evt.EventStatus == "Completed" || evt.EventStatus == "Cancelled")
                return BadRequest(new { success = false, message = $"Cannot register participants when event status is {evt.EventStatus}." });

            var today = DateTime.UtcNow.Date;
            if (evt.RegistrationStartDate.HasValue && today < evt.RegistrationStartDate.Value.Date)
                return BadRequest(new { success = false, message = $"Registrations open on {evt.RegistrationStartDate.Value:dd-MMM-yyyy}." });
            if (evt.RegistrationDeadline.HasValue && today > evt.RegistrationDeadline.Value.Date)
                return BadRequest(new { success = false, message = $"Registration closed on {evt.RegistrationDeadline.Value:dd-MMM-yyyy}." });
            if (evt.Participants.Count >= evt.MaxParticipants)
                return BadRequest(new { success = false, message = "Event has reached maximum participant capacity." });
            if (dto.ParticipantType == "Team" && dto.TeamId.HasValue)
            {
                if (evt.Participants.Any(p => p.TeamId == dto.TeamId))
                    return Conflict(new { success = false, message = "Team is already registered for this event." });
                var team = await _context.SportsTeams.AsNoTracking().FirstOrDefaultAsync(t => t.TeamId == dto.TeamId.Value && !t.IsDeleted);
                if (team == null || team.SportId != evt.SportId)
                    return BadRequest(new { success = false, message = "Selected team does not match the sport of this event." });
            }

            var pEntity = new SportsEventParticipant
            {
                EventId = eventId,
                ParticipantType = dto.ParticipantType,
                StudentId = null,
                TeamId = dto.ParticipantType == "Team" ? dto.TeamId : null,
                MatchRound = dto.MatchRound?.Trim(),
                Remarks = dto.Remarks?.Trim(),
                RegistrationDate = DateTime.UtcNow,
                AttendanceStatus = "Registered"
            };
            _context.SportsEventParticipants.Add(pEntity);
            await _context.SaveChangesAsync();
            string? teamName = null;
            if (pEntity.TeamId.HasValue)
            {
                teamName = await _context.SportsTeams.AsNoTracking().Where(t => t.TeamId == pEntity.TeamId.Value).Select(t => t.TeamName).FirstOrDefaultAsync();
            }
            var createdParticipant = new EventParticipantDto
            {
                ParticipantId = pEntity.ParticipantId,
                EventId = pEntity.EventId,
                ParticipantType = pEntity.ParticipantType,
                TeamId = pEntity.TeamId,
                TeamName = teamName,
                MatchRound = pEntity.MatchRound,
                RegistrationDate = pEntity.RegistrationDate,
                AttendanceStatus = pEntity.AttendanceStatus,
                ApprovalStatus = "Approved",
                Remarks = pEntity.Remarks
            };
            return Ok(new { success = true, data = createdParticipant, message = "Participant registered." });
        }

        [HttpPatch("events/{eventId:int}/participants/{participantId:int}/attendance")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateParticipantAttendance(int eventId, int participantId, [FromBody] Dictionary<string, string> body)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var p = await _context.SportsEventParticipants.FirstOrDefaultAsync(x => x.ParticipantId == participantId && x.EventId == eventId && !x.IsDeleted);
            if (p == null) return NotFound();
            var allowed = new[] { "Registered", "Present", "Absent", "Excused" };
            var st = body.TryGetValue("attendanceStatus", out var raw) && allowed.Contains(raw) ? raw : "Present";
            p.AttendanceStatus = st;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        [HttpDelete("events/{eventId:int}/participants/{participantId:int}")]
        [HttpPost("events/{eventId:int}/participants/{participantId:int}/cancel")]
        [RequirePermission("sports.operations.registrations_teams_events.delete")]
        public async Task<IActionResult> RemoveEventParticipant(int eventId, int participantId, [FromQuery] int? registrationId = null)
        {
            var isAdminOrCoach = IsAdminOrCoach();
            if (!isAdminOrCoach && !IsTeacherRole() && !IsStudentRole() && !IsParentRole()) return Forbid();

            var evt = await _context.SportsEvents.AsNoTracking().FirstOrDefaultAsync(e => e.EventId == eventId && !e.IsDeleted);
            if (evt == null) return NotFound();
            if (!isAdminOrCoach && evt.EventStatus == "Completed")
                return BadRequest(new { success = false, message = "Cannot unregister after event is completed." });

            if (participantId > 0)
            {
                var p = await _context.SportsEventParticipants.FirstOrDefaultAsync(x => x.ParticipantId == participantId && x.EventId == eventId && !x.IsDeleted);
                if (p == null) return NotFound();

                if (!isAdminOrCoach)
                {
                    if (!p.StudentId.HasValue || !await CanAccessStudentAsync(p.StudentId.Value))
                        return Forbid();
                }

                p.IsDeleted = true;
                if (p.StudentId.HasValue)
                {
                    var linkedRegs = await _context.SportsRegistrations
                        .Where(r => !r.IsDeleted && r.EventId == eventId && r.StudentId == p.StudentId.Value)
                        .ToListAsync();
                    foreach (var reg in linkedRegs)
                    {
                        reg.IsDeleted = true;
                        reg.UpdatedBy = GetUserName();
                        reg.UpdatedAt = DateTime.UtcNow;
                    }
                }
                await _context.SaveChangesAsync();
                return Ok(new { success = true, message = "Unregistered from event." });
            }

            if (registrationId.HasValue && registrationId.Value > 0)
            {
                var reg = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == registrationId.Value && r.EventId == eventId && !r.IsDeleted);
                if (reg == null) return NotFound();

                if (!isAdminOrCoach && !await CanAccessStudentAsync(reg.StudentId))
                    return Forbid();

                reg.IsDeleted = true;
                reg.UpdatedBy = GetUserName();
                reg.UpdatedAt = DateTime.UtcNow;

                var linkedParticipants = await _context.SportsEventParticipants
                    .Where(p => !p.IsDeleted && p.EventId == eventId && p.StudentId == reg.StudentId)
                    .ToListAsync();
                foreach (var p in linkedParticipants)
                {
                    p.IsDeleted = true;
                }

                await _context.SaveChangesAsync();
                return Ok(new { success = true, message = "Event registration cancelled." });
            }

            return NotFound();
        }

        // INTER-SCHOOL / COMPETITION MATCHES & FIXTURES
        [HttpGet("events/{eventId:int}/matches")]
        [RequirePermission("sports.operations.registrations_teams_events.view")]
        public async Task<IActionResult> GetCompetitionMatches(int eventId)
        {
            var list = await _context.SportsCompetitionMatches.AsNoTracking()
                .Include(m => m.Team)
                .Where(m => !m.IsDeleted && m.EventId == eventId)
                .OrderBy(m => m.MatchDate)
                .Select(m => new CompetitionMatchDto
                {
                    MatchId = m.MatchId,
                    MatchCode = m.MatchCode,
                    EventId = m.EventId,
                    MatchTitle = m.MatchTitle,
                    MatchRound = m.MatchRound,
                    OpponentSchool = m.OpponentSchool,
                    OpponentDetails = m.OpponentDetails,
                    TeamId = m.TeamId,
                    TeamName = m.Team != null ? m.Team.TeamName : null,
                    MatchDate = m.MatchDate,
                    MatchTime = m.MatchTime,
                    Venue = m.Venue,
                    TeamScore = m.TeamScore,
                    OpponentScore = m.OpponentScore,
                    WinnerName = m.WinnerName,
                    RunnerUpName = m.RunnerUpName,
                    Status = m.Status,
                    Remarks = m.Remarks
                }).ToListAsync();
            return Ok(new { success = true, data = list });
        }

        [HttpPost("events/{eventId:int}/matches")]
        [RequirePermission("sports.operations.registrations_teams_events.create")]
        public async Task<IActionResult> CreateCompetitionMatch(int eventId, [FromBody] UpsertCompetitionMatchDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var evt = await _context.SportsEvents.AsNoTracking().FirstOrDefaultAsync(e => e.EventId == eventId && !e.IsDeleted);
            if (evt == null) return NotFound();

            var entity = new SportsCompetitionMatch
            {
                MatchCode = $"SMAT-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                EventId = eventId,
                MatchTitle = dto.MatchTitle.Trim(),
                MatchRound = dto.MatchRound?.Trim(),
                OpponentSchool = dto.OpponentSchool?.Trim(),
                OpponentDetails = dto.OpponentDetails?.Trim(),
                TeamId = dto.TeamId,
                MatchDate = dto.MatchDate ?? evt.EventDate,
                MatchTime = dto.MatchTime?.Trim() ?? evt.StartTime,
                Venue = dto.Venue?.Trim() ?? evt.Venue,
                TeamScore = dto.TeamScore?.Trim(),
                OpponentScore = dto.OpponentScore?.Trim(),
                WinnerName = dto.WinnerName?.Trim(),
                RunnerUpName = dto.RunnerUpName?.Trim(),
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Scheduled" : dto.Status,
                Remarks = dto.Remarks?.Trim(),
                BranchName = evt.BranchName,
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsCompetitionMatches.Add(entity);
            await _context.SaveChangesAsync();
            var teamName = entity.TeamId.HasValue
                ? await _context.SportsTeams.AsNoTracking().Where(t => t.TeamId == entity.TeamId.Value).Select(t => t.TeamName).FirstOrDefaultAsync()
                : null;
            var createdMatch = new CompetitionMatchDto
            {
                MatchId = entity.MatchId,
                MatchCode = entity.MatchCode,
                EventId = entity.EventId,
                MatchTitle = entity.MatchTitle,
                MatchRound = entity.MatchRound,
                OpponentSchool = entity.OpponentSchool,
                OpponentDetails = entity.OpponentDetails,
                TeamId = entity.TeamId,
                TeamName = teamName,
                MatchDate = entity.MatchDate,
                MatchTime = entity.MatchTime,
                Venue = entity.Venue,
                TeamScore = entity.TeamScore,
                OpponentScore = entity.OpponentScore,
                WinnerName = entity.WinnerName,
                RunnerUpName = entity.RunnerUpName,
                Status = entity.Status,
                Remarks = entity.Remarks
            };
            return Ok(new { success = true, data = createdMatch, message = "Match fixture added." });
        }

        [HttpPut("events/{eventId:int}/matches/{matchId:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateCompetitionMatch(int eventId, int matchId, [FromBody] UpsertCompetitionMatchDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsCompetitionMatches.FirstOrDefaultAsync(m => m.MatchId == matchId && m.EventId == eventId && !m.IsDeleted);
            if (entity == null) return NotFound();

            entity.MatchTitle = dto.MatchTitle.Trim();
            entity.MatchRound = dto.MatchRound?.Trim();
            entity.OpponentSchool = dto.OpponentSchool?.Trim();
            entity.OpponentDetails = dto.OpponentDetails?.Trim();
            entity.TeamId = dto.TeamId;
            if (dto.MatchDate.HasValue) entity.MatchDate = dto.MatchDate.Value;
            entity.MatchTime = dto.MatchTime?.Trim();
            entity.Venue = dto.Venue?.Trim();
            entity.TeamScore = dto.TeamScore?.Trim();
            entity.OpponentScore = dto.OpponentScore?.Trim();
            entity.WinnerName = dto.WinnerName?.Trim();
            entity.RunnerUpName = dto.RunnerUpName?.Trim();
            entity.Status = dto.Status;
            entity.Remarks = dto.Remarks?.Trim();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Match fixture updated." });
        }

        [HttpDelete("events/{eventId:int}/matches/{matchId:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.delete")]
        public async Task<IActionResult> DeleteCompetitionMatch(int eventId, int matchId)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsCompetitionMatches.FirstOrDefaultAsync(m => m.MatchId == matchId && m.EventId == eventId && !m.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        // =========================================================
        // 8. SPORTS TIMETABLE (WITH OVERLAP DETECTION)
        // =========================================================

        [HttpGet("timetable")]
        [RequirePermission("sports.operations.timetable_attendance_results.view")]
        public async Task<IActionResult> GetTimetable(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? coachId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? sectionName = null,
            [FromQuery] string? dayOfWeek = null,
            [FromQuery] string? sessionType = null,
            [FromQuery] string? source = null,
            [FromQuery] string? branch = null,
            [FromQuery] bool includeAcademic = false)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var normalizedSource = (source ?? string.Empty).Trim();

            var combined = new List<SportsTimetableDto>();

            if (!string.Equals(normalizedSource, "Academic", StringComparison.OrdinalIgnoreCase))
            {
                var query = _context.SportsTimetables.AsNoTracking()
                    .Include(t => t.Sport)
                    .Include(t => t.Coach)
                    .Include(t => t.Event)
                    .Where(t => !t.IsDeleted);

                if (ay != null) query = query.Where(t => t.AcademicYear == ay);
                if (br != null) query = query.Where(t => t.BranchName == null || t.BranchName == br);
                if (sportId.HasValue) query = query.Where(t => t.SportId == sportId.Value);
                if (coachId.HasValue) query = query.Where(t => t.CoachId == coachId.Value);
                if (!string.IsNullOrWhiteSpace(className) && className != "All") query = query.Where(t => t.ClassName == className);
                if (!string.IsNullOrWhiteSpace(sectionName) && sectionName != "All") query = query.Where(t => t.SectionName == sectionName);
                if (!string.IsNullOrWhiteSpace(dayOfWeek) && dayOfWeek != "All") query = query.Where(t => t.DayOfWeek == dayOfWeek);
                if (!string.IsNullOrWhiteSpace(sessionType) && sessionType != "All") query = query.Where(t => t.SessionType == sessionType);

                var list = await query.ToListAsync();
                combined.AddRange(list.Select(MapTimetableToDto));
            }

            if (includeAcademic && !string.Equals(normalizedSource, "Temporary", StringComparison.OrdinalIgnoreCase) &&
                (string.IsNullOrWhiteSpace(sessionType) || sessionType == "All" || string.Equals(sessionType, "Academic Period", StringComparison.OrdinalIgnoreCase)))
            {
                var acadQuery = _context.TimetableSlots.AsNoTracking()
                    .Include(s => s.Header).ThenInclude(h => h!.ClassGrade)
                    .Include(s => s.Header).ThenInclude(h => h!.ClassSection)
                    .Include(s => s.Subject).ThenInclude(sub => sub!.Department)
                    .Include(s => s.Period)
                    .Include(s => s.Teacher)
                    .Where(s => s.Header != null);

                if (ay != null) acadQuery = acadQuery.Where(s => s.Header!.AcademicYear == ay);
                if (!string.IsNullOrWhiteSpace(dayOfWeek) && dayOfWeek != "All") acadQuery = acadQuery.Where(s => s.DayOfWeek == dayOfWeek);

                var rawSlots = await acadQuery.ToListAsync();
                if (rawSlots.Count > 0)
                {
                    var sportsList = await _context.Sports.AsNoTracking().Where(sp => !sp.IsDeleted).ToListAsync();
                    var targetSportName = sportId.HasValue
                        ? sportsList.FirstOrDefault(sp => sp.SportId == sportId.Value)?.SportName
                        : null;

                    var coachesList = await _context.CoachAssignments.AsNoTracking()
                        .Where(c => !c.IsDeleted && c.StaffId.HasValue)
                        .ToListAsync();
                    var coachByStaffId = coachesList
                        .GroupBy(c => c.StaffId!.Value)
                        .ToDictionary(g => g.Key, g => g.First());

                    foreach (var slot in rawSlots)
                    {
                        var header = slot.Header;
                        if (header == null) continue;
                        if (br != null && !StaffMatchesBranch(header.BranchName, br)) continue;

                        var slotClassName = header.ClassGrade?.ClassName ?? string.Empty;
                        var slotSectionName = header.ClassSection?.SectionName ?? string.Empty;
                        if (!string.IsNullOrWhiteSpace(className) && className != "All" &&
                            !string.Equals(slotClassName, className.Trim(), StringComparison.OrdinalIgnoreCase))
                            continue;
                        if (!string.IsNullOrWhiteSpace(sectionName) && sectionName != "All" &&
                            !string.Equals(slotSectionName, sectionName.Trim(), StringComparison.OrdinalIgnoreCase))
                            continue;

                        var subjName = slot.Subject?.SubjectName?.Trim() ?? string.Empty;
                        var subjCode = slot.Subject?.SubjectCode?.Trim() ?? string.Empty;
                        var deptName = slot.Subject?.Department?.DepartmentName?.Trim() ?? string.Empty;
                        var deptCode = slot.Subject?.Department?.DepartmentCode?.Trim() ?? string.Empty;
                        var periodName = slot.Period?.PeriodName?.Trim() ?? string.Empty;
                        var periodType = slot.Period?.PeriodType?.Trim() ?? string.Empty;

                        var matchedSport = sportsList.FirstOrDefault(sp =>
                            !string.IsNullOrWhiteSpace(subjName) &&
                            (string.Equals(sp.SportName, subjName, StringComparison.OrdinalIgnoreCase) ||
                             (!string.IsNullOrWhiteSpace(subjCode) && string.Equals(sp.SportCode, subjCode, StringComparison.OrdinalIgnoreCase)) ||
                             subjName.Contains(sp.SportName, StringComparison.OrdinalIgnoreCase)));

                        var isSportsSlot =
                            matchedSport != null ||
                            IsSportsOrPeDepartment(deptName, deptCode) ||
                            IsSportsOrPeDepartment(subjName, subjCode) ||
                            (!string.IsNullOrWhiteSpace(subjName) && SportsSubjectWordRegex.IsMatch(subjName)) ||
                            IsSportsOrPeDepartment(periodName, null) ||
                            IsSportsOrPeDepartment(periodType, null) ||
                            (!string.IsNullOrWhiteSpace(periodName) && SportsSubjectWordRegex.IsMatch(periodName)) ||
                            (!string.IsNullOrWhiteSpace(periodType) && SportsSubjectWordRegex.IsMatch(periodType));

                        if (!isSportsSlot) continue;

                        if (sportId.HasValue)
                        {
                            var matchesSportFilter =
                                (matchedSport != null && matchedSport.SportId == sportId.Value) ||
                                (!string.IsNullOrWhiteSpace(targetSportName) && !string.IsNullOrWhiteSpace(subjName) &&
                                 subjName.Contains(targetSportName, StringComparison.OrdinalIgnoreCase));
                            if (!matchesSportFilter) continue;
                        }

                        coachByStaffId.TryGetValue(slot.TeacherId, out var matchedCoach);
                        if (coachId.HasValue && (matchedCoach == null || matchedCoach.CoachId != coachId.Value))
                            continue;

                        var teacherName = matchedCoach?.CoachName
                            ?? (slot.Teacher != null
                                ? (!string.IsNullOrWhiteSpace(slot.Teacher.DisplayName)
                                    ? slot.Teacher.DisplayName.Trim()
                                    : $"{slot.Teacher.FirstName ?? ""} {slot.Teacher.LastName ?? ""}".Trim())
                                : null);

                        var startFormatted = DateTime.Today.Add(slot.StartTime).ToString("hh:mm tt", CultureInfo.InvariantCulture);
                        var endFormatted = DateTime.Today.Add(slot.EndTime).ToString("hh:mm tt", CultureInfo.InvariantCulture);

                        combined.Add(new SportsTimetableDto
                        {
                            TimetableId = -slot.SlotId,
                            TimetableCode = !string.IsNullOrWhiteSpace(periodName) ? periodName : $"ACAD-{slot.SlotId}",
                            AcademicYear = header.AcademicYear,
                            SportId = matchedSport?.SportId ?? 0,
                            SportName = !string.IsNullOrWhiteSpace(subjName) ? subjName : (!string.IsNullOrWhiteSpace(periodName) ? periodName : "Sports / PE"),
                            ClassId = header.ClassId,
                            ClassName = slotClassName,
                            SectionId = header.SectionId,
                            SectionName = slotSectionName,
                            CoachId = matchedCoach?.CoachId,
                            CoachName = string.IsNullOrWhiteSpace(teacherName) ? null : teacherName,
                            DayOfWeek = slot.DayOfWeek,
                            StartTime = startFormatted,
                            EndTime = endFormatted,
                            GroundVenue = !string.IsNullOrWhiteSpace(slot.RoomNo)
                                ? slot.RoomNo.Trim()
                                : (!string.IsNullOrWhiteSpace(header.ClassSection?.RoomNo) ? header.ClassSection!.RoomNo! : "Sports Ground"),
                            SessionType = "Academic Period",
                            SessionTitle = !string.IsNullOrWhiteSpace(periodName) ? periodName : null,
                            IsTemporary = false,
                            Source = "Academic",
                            IsReadOnly = true,
                            PeriodName = periodName,
                            SubjectName = subjName,
                            MaxStudents = 0,
                            Remarks = "Synced from Academic Management Timetable",
                            Status = string.Equals(header.Status, "Published", StringComparison.OrdinalIgnoreCase) ? "Active" : header.Status,
                            BranchName = header.BranchName
                        });
                    }
                }
            }

            var data = combined
                .OrderBy(t => GetDaySortIndex(t.DayOfWeek))
                .ThenBy(t => ParseTimeToMinutes(t.StartTime))
                .ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("timetable")]
        [RequirePermission("sports.operations.timetable_attendance_results.create")]
        public async Task<IActionResult> CreateTimetable([FromBody] UpsertTimetableDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var sMin = ParseTimeToMinutes(dto.StartTime);
            var eMin = ParseTimeToMinutes(dto.EndTime);
            if (sMin < 0 || eMin <= sMin)
                return BadRequest(new { success = false, message = "End Time must be strictly after Start Time." });

            if (dto.IsTemporary && dto.EffectiveFrom.HasValue && dto.EffectiveTo.HasValue && dto.EffectiveTo.Value.Date < dto.EffectiveFrom.Value.Date)
                return BadRequest(new { success = false, message = "Effective To date cannot be earlier than Effective From date." });

            var br = ResolveBranch(dto.BranchName);
            var conflictMsg = await FindTimetableConflictMessageAsync(dto, br);
            if (conflictMsg != null)
                return Conflict(new { success = false, message = conflictMsg });

            var effectiveFrom = dto.IsTemporary ? dto.EffectiveFrom?.Date : null;
            var effectiveTo = dto.IsTemporary ? (dto.EffectiveTo?.Date ?? effectiveFrom) : null;

            var entity = new SportsTimetable
            {
                TimetableCode = $"STT-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                AcademicYear = dto.AcademicYear.Trim(),
                SportId = dto.SportId,
                ClassId = dto.ClassId,
                ClassName = dto.ClassName?.Trim(),
                SectionId = dto.SectionId,
                SectionName = dto.SectionName?.Trim(),
                CoachId = dto.CoachId,
                DayOfWeek = dto.DayOfWeek,
                StartTime = dto.StartTime.Trim(),
                EndTime = dto.EndTime.Trim(),
                GroundVenue = dto.GroundVenue.Trim(),
                SessionType = dto.SessionType,
                SessionTitle = dto.SessionTitle?.Trim(),
                IsTemporary = dto.IsTemporary,
                EffectiveFrom = effectiveFrom,
                EffectiveTo = effectiveTo,
                EventId = dto.EventId,
                MaxStudents = Math.Max(1, dto.MaxStudents),
                Remarks = dto.Remarks?.Trim(),
                Status = dto.Status,
                BranchName = br,
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsTimetables.Add(entity);
            await _context.SaveChangesAsync();
            var slotDto = MapTimetableToDto(entity);
            slotDto.SportName = await _context.Sports.AsNoTracking().Where(s => s.SportId == entity.SportId).Select(s => s.SportName).FirstOrDefaultAsync() ?? "";
            slotDto.CoachName = entity.CoachId.HasValue
                ? await _context.CoachAssignments.AsNoTracking().Where(c => c.CoachId == entity.CoachId.Value).Select(c => c.CoachName).FirstOrDefaultAsync()
                : null;
            slotDto.EventName = entity.EventId.HasValue
                ? await _context.SportsEvents.AsNoTracking().Where(e => e.EventId == entity.EventId.Value).Select(e => e.EventName).FirstOrDefaultAsync()
                : null;
            return Ok(new { success = true, data = slotDto, message = "Timetable slot created." });
        }

        [HttpPut("timetable/{id:int}")]
        [RequirePermission("sports.operations.timetable_attendance_results.edit")]
        public async Task<IActionResult> UpdateTimetable(int id, [FromBody] UpsertTimetableDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsTimetables.FirstOrDefaultAsync(t => t.TimetableId == id && !t.IsDeleted);
            if (entity == null) return NotFound();

            var sMin = ParseTimeToMinutes(dto.StartTime);
            var eMin = ParseTimeToMinutes(dto.EndTime);
            if (sMin < 0 || eMin <= sMin)
                return BadRequest(new { success = false, message = "End Time must be strictly after Start Time." });

            if (dto.IsTemporary && dto.EffectiveFrom.HasValue && dto.EffectiveTo.HasValue && dto.EffectiveTo.Value.Date < dto.EffectiveFrom.Value.Date)
                return BadRequest(new { success = false, message = "Effective To date cannot be earlier than Effective From date." });

            var br = ResolveBranch(dto.BranchName) ?? entity.BranchName;
            var conflictMsg = await FindTimetableConflictMessageAsync(dto, br, id);
            if (conflictMsg != null)
                return Conflict(new { success = false, message = conflictMsg });

            var effectiveFrom = dto.IsTemporary ? dto.EffectiveFrom?.Date : null;
            var effectiveTo = dto.IsTemporary ? (dto.EffectiveTo?.Date ?? effectiveFrom) : null;

            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.SportId = dto.SportId;
            entity.ClassId = dto.ClassId;
            entity.ClassName = dto.ClassName?.Trim();
            entity.SectionId = dto.SectionId;
            entity.SectionName = dto.SectionName?.Trim();
            entity.CoachId = dto.CoachId;
            entity.DayOfWeek = dto.DayOfWeek;
            entity.StartTime = dto.StartTime.Trim();
            entity.EndTime = dto.EndTime.Trim();
            entity.GroundVenue = dto.GroundVenue.Trim();
            entity.SessionType = dto.SessionType;
            entity.SessionTitle = dto.SessionTitle?.Trim();
            entity.IsTemporary = dto.IsTemporary;
            entity.EffectiveFrom = effectiveFrom;
            entity.EffectiveTo = effectiveTo;
            entity.EventId = dto.EventId;
            entity.MaxStudents = Math.Max(1, dto.MaxStudents);
            entity.Remarks = dto.Remarks?.Trim();
            entity.Status = dto.Status;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Timetable updated." });
        }

        [HttpDelete("timetable/{id:int}")]
        [RequirePermission("sports.operations.timetable_attendance_results.delete")]
        public async Task<IActionResult> DeleteTimetable(int id)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsTimetables.FirstOrDefaultAsync(t => t.TimetableId == id && !t.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Timetable slot deleted." });
        }

        // =========================================================
        // 9. SPORTS ATTENDANCE (SEPARATE FROM ACADEMIC ATTENDANCE)
        // =========================================================

        [HttpGet("attendance")]
        [RequirePermission("sports.operations.timetable_attendance_results.view")]
        public async Task<IActionResult> GetSportsAttendance(
            [FromQuery] DateTime? date = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? coachId = null,
            [FromQuery] int? studentId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? section = null,
            [FromQuery] string? sessionType = null,
            [FromQuery] int? timetableId = null,
            [FromQuery] int? eventId = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var scopedIds = await GetScopedStudentIdsAsync();

            var query = _context.SportsAttendances.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Student)
                .Include(a => a.Coach)
                .Include(a => a.Event)
                .Where(a => !a.IsDeleted);

            if (ay != null) query = query.Where(a => a.AcademicYear == ay);
            if (br != null) query = query.Where(a => a.BranchName == null || a.BranchName == br);
            if (date.HasValue) query = query.Where(a => a.AttendanceDate.Date == date.Value.Date);
            if (sportId.HasValue) query = query.Where(a => a.SportId == sportId.Value);
            if (coachId.HasValue) query = query.Where(a => a.CoachId == coachId.Value);
            if (studentId.HasValue) query = query.Where(a => a.StudentId == studentId.Value);
            if (!string.IsNullOrWhiteSpace(className) && className != "All") query = query.Where(a => a.ClassName == className);
            if (!string.IsNullOrWhiteSpace(section) && section != "All") query = query.Where(a => a.SectionName == section);
            if (!string.IsNullOrWhiteSpace(sessionType) && sessionType != "All") query = query.Where(a => a.SessionType == sessionType);
            if (timetableId.HasValue) query = query.Where(a => a.TimetableId == timetableId.Value);
            if (eventId.HasValue) query = query.Where(a => a.EventId == eventId.Value);
            if (scopedIds != null) query = query.Where(a => scopedIds.Contains(a.StudentId));

            var list = await query.OrderByDescending(a => a.AttendanceDate).ThenBy(a => a.Student.StudentName).ToListAsync();
            var data = list.Select(a => new SportsAttendanceDto
            {
                AttendanceId = a.AttendanceId,
                AttendanceCode = a.AttendanceCode,
                AcademicYear = a.AcademicYear,
                AttendanceDate = a.AttendanceDate,
                SportId = a.SportId,
                SportName = a.Sport?.SportName ?? "",
                SessionType = a.SessionType,
                TimetableId = a.TimetableId,
                EventId = a.EventId,
                EventName = a.Event?.EventName,
                CoachId = a.CoachId,
                CoachName = a.Coach?.CoachName,
                ClassName = a.ClassName,
                SectionName = a.SectionName,
                StudentId = a.StudentId,
                AdmissionNumber = a.Student?.AdmissionNumber ?? "",
                StudentName = a.Student?.StudentName ?? "",
                AttendanceStatus = a.AttendanceStatus,
                Remarks = a.Remarks,
                MarkedBy = a.MarkedBy,
                MarkedByRole = a.MarkedByRole
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("attendance/bulk")]
        [RequirePermission("sports.operations.timetable_attendance_results.create")]
        public async Task<IActionResult> SaveBulkAttendance([FromBody] BulkSportsAttendanceDto dto)
        {
            var normalizedTimetableId = dto.TimetableId.HasValue && dto.TimetableId.Value > 0 ? dto.TimetableId : null;
            if (!await IsTeacherAssignedToSportsAsync(dto.SportId, dto.ClassName, normalizedTimetableId))
                return Forbid();
            if (!ModelState.IsValid || dto.Entries.Count == 0)
                return BadRequest(new { success = false, message = "At least one student attendance entry is required." });

            var allowedStatuses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Present", "Absent", "Late", "Excused" };
            if (dto.Entries.Any(e => string.IsNullOrWhiteSpace(e.AttendanceStatus) || !allowedStatuses.Contains(e.AttendanceStatus)))
                return BadRequest(new { success = false, message = "Explicit valid status (Present, Absent, Late, Excused) is required for every selected student." });

            var distinctStudentIds = dto.Entries.Select(e => e.StudentId).Distinct().ToList();
            if (distinctStudentIds.Count != dto.Entries.Count)
                return BadRequest(new { success = false, message = "Duplicate student entries found in the attendance submission." });

            // Verify all students have an Approved registration for this sport & academic year
            var ay = dto.AcademicYear.Trim();
            var approvedStudentIds = await _context.SportsRegistrations.AsNoTracking()
                .Where(r => !r.IsDeleted && r.SportId == dto.SportId && r.AcademicYear == ay && r.RegistrationStatus == "Approved" && distinctStudentIds.Contains(r.StudentId))
                .Select(r => r.StudentId)
                .Distinct()
                .ToListAsync();

            var unapproved = distinctStudentIds.Except(approvedStudentIds).ToList();
            if (unapproved.Count > 0)
            {
                return BadRequest(new { success = false, message = $"{unapproved.Count} student(s) do not have an Approved registration for this sport in {ay}." });
            }

            return await ExecuteInTransactionAsync(async () =>
            {
                var targetDate = dto.AttendanceDate.Date;

                var existing = await _context.SportsAttendances
                    .Where(a => !a.IsDeleted
                        && a.AcademicYear == ay
                        && a.AttendanceDate.Date == targetDate
                        && a.SportId == dto.SportId
                        && a.SessionType == dto.SessionType
                        && a.TimetableId == normalizedTimetableId
                        && a.EventId == dto.EventId
                        && distinctStudentIds.Contains(a.StudentId))
                    .ToListAsync();

                foreach (var entry in dto.Entries)
                {
                    var found = existing.FirstOrDefault(x => x.StudentId == entry.StudentId);
                    if (found != null)
                    {
                        found.AttendanceStatus = entry.AttendanceStatus;
                        found.Remarks = entry.Remarks;
                        found.CoachId = dto.CoachId ?? found.CoachId;
                        found.MarkedBy = GetUserName();
                        found.MarkedByRole = GetUserRole();
                        found.UpdatedAt = DateTime.UtcNow;
                    }
                    else
                    {
                        _context.SportsAttendances.Add(new SportsAttendance
                        {
                            AttendanceCode = $"SATT-{targetDate:yyyyMMdd}-{dto.SportId}-{entry.StudentId}-{Random.Shared.Next(10, 99)}",
                            AcademicYear = ay,
                            AttendanceDate = targetDate,
                            SportId = dto.SportId,
                            SessionType = dto.SessionType,
                            TimetableId = normalizedTimetableId,
                            EventId = dto.EventId,
                            CoachId = dto.CoachId,
                            ClassName = dto.ClassName,
                            SectionName = dto.SectionName,
                            StudentId = entry.StudentId,
                            AttendanceStatus = entry.AttendanceStatus,
                            Remarks = entry.Remarks,
                            MarkedBy = GetUserName(),
                            MarkedByRole = GetUserRole(),
                            BranchName = ResolveBranch(dto.BranchName),
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                }

                await _context.SaveChangesAsync();
                return Ok(new { success = true, message = $"Saved attendance for {dto.Entries.Count} student(s)." });
            });
        }

        [HttpGet("attendance/summary")]
        [RequirePermission("sports.operations.timetable_attendance_results.view")]
        public async Task<IActionResult> GetAttendanceSummary(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? month = null,
            [FromQuery] int? year = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var scopedIds = await GetScopedStudentIdsAsync();

            var query = _context.SportsAttendances.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Coach)
                .Include(a => a.Student).ThenInclude(s => s.ClassGrade)
                .Where(a => !a.IsDeleted);
            if (ay != null) query = query.Where(a => a.AcademicYear == ay);
            if (br != null) query = query.Where(a => a.BranchName == null || a.BranchName == br);
            if (sportId.HasValue) query = query.Where(a => a.SportId == sportId.Value);
            if (month.HasValue) query = query.Where(a => a.AttendanceDate.Month == month.Value);
            if (year.HasValue) query = query.Where(a => a.AttendanceDate.Year == year.Value);
            if (scopedIds != null) query = query.Where(a => scopedIds.Contains(a.StudentId));

            var all = await query.ToListAsync();

            var monthly = all
                .GroupBy(a => new { a.AttendanceDate.Year, a.AttendanceDate.Month })
                .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
                .Select(g =>
                {
                    var tot = g.Count();
                    var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                    return new
                    {
                        month = new DateTime(g.Key.Year, g.Key.Month, 1).ToString("MMM yyyy", CultureInfo.InvariantCulture),
                        present = pres,
                        total = tot,
                        percentage = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                    };
                }).ToList();

            var byCoach = all
                .GroupBy(a => a.Coach?.CoachName ?? "Unassigned")
                .Select(g =>
                {
                    var tot = g.Count();
                    var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                    return new
                    {
                        coachName = g.Key,
                        sessionsMarked = g.Select(x => new { x.AttendanceDate.Date, x.SportId, x.SessionType }).Distinct().Count(),
                        total = tot,
                        present = pres,
                        percentage = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                    };
                }).ToList();

            var byStudent = all
                .GroupBy(a => new { a.StudentId, AdmissionNo = a.Student?.AdmissionNumber ?? "", StudentName = a.Student?.StudentName ?? "", ClassName = a.ClassName ?? a.Student?.ClassGrade?.ClassName ?? "" })
                .Select(g =>
                {
                    var tot = g.Count();
                    var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                    return new
                    {
                        studentId = g.Key.StudentId,
                        admissionNumber = g.Key.AdmissionNo,
                        studentName = g.Key.StudentName,
                        className = g.Key.ClassName,
                        total = tot,
                        present = pres,
                        percentage = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                    };
                })
                .OrderBy(x => x.studentName)
                .ToList();

            var dailySummary = all
                .GroupBy(a => new { a.AttendanceDate.Date, SportName = a.Sport?.SportName ?? "" })
                .OrderByDescending(g => g.Key.Date)
                .Take(20)
                .Select(g => new
                {
                    date = g.Key.Date.ToString("yyyy-MM-dd"),
                    sportName = g.Key.SportName,
                    present = g.Count(x => x.AttendanceStatus == "Present"),
                    absent = g.Count(x => x.AttendanceStatus == "Absent"),
                    late = g.Count(x => x.AttendanceStatus == "Late"),
                    excused = g.Count(x => x.AttendanceStatus == "Excused"),
                    total = g.Count()
                }).ToList();

            return Ok(new { success = true, data = new { monthly, byCoach, byStudent, dailySummary, coachSummary = byCoach } });
        }

        // =========================================================
        // 10. RESULTS & ACHIEVEMENTS
        // =========================================================

        [HttpGet("results")]
        [RequirePermission("sports.operations.timetable_attendance_results.view")]
        public async Task<IActionResult> GetResults(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? eventId = null,
            [FromQuery] string? medal = null,
            [FromQuery] string? level = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var scopedIds = await GetScopedStudentIdsAsync();

            var query = _context.SportsResults.AsNoTracking()
                .Include(r => r.Event)
                .Include(r => r.Sport)
                .Include(r => r.Student)
                .Include(r => r.Team).ThenInclude(t => t!.Members.Where(m => !m.IsDeleted))
                .Where(r => !r.IsDeleted);
            if (ay != null) query = query.Where(r => r.AcademicYear == ay);
            if (br != null) query = query.Where(r => r.BranchName == null || r.BranchName == br);
            if (sportId.HasValue) query = query.Where(r => r.SportId == sportId.Value);
            if (eventId.HasValue) query = query.Where(r => r.EventId == eventId.Value);
            if (!string.IsNullOrWhiteSpace(medal) && medal != "All") query = query.Where(r => r.MedalType == medal);
            if (!string.IsNullOrWhiteSpace(level) && level != "All") query = query.Where(r => r.CompetitionLevel == level);
            if (scopedIds != null)
            {
                query = query.Where(r =>
                    (r.StudentId.HasValue && scopedIds.Contains(r.StudentId.Value)) ||
                    (r.Team != null && r.Team.Members.Any(m => !m.IsDeleted && scopedIds.Contains(m.StudentId))));
            }
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(r =>
                    r.ResultCode.ToLower().Contains(q) ||
                    r.Event.EventName.ToLower().Contains(q) ||
                    (r.Student != null && r.Student.StudentName.ToLower().Contains(q)) ||
                    (r.Team != null && r.Team.TeamName.ToLower().Contains(q)));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(r => r.AchievementDate)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();
            var data = list.Select(MapResultToDto).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpGet("achievements")]
        [RequirePermission("sports.operations.timetable_attendance_results.view")]
        public async Task<IActionResult> GetAchievements(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? studentId = null,
            [FromQuery] string? medal = null,
            [FromQuery] string? level = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var scopedIds = await GetScopedStudentIdsAsync();

            var query = _context.SportsAchievements.AsNoTracking()
                .Include(a => a.Event)
                .Include(a => a.Sport)
                .Include(a => a.Student).ThenInclude(st => st.ClassGrade)
                .Include(a => a.Team)
                .Where(a => !a.IsDeleted);

            if (ay != null) query = query.Where(a => a.AcademicYear == ay);
            if (br != null) query = query.Where(a => a.BranchName == null || a.BranchName == br);
            if (sportId.HasValue) query = query.Where(a => a.SportId == sportId.Value);
            if (studentId.HasValue) query = query.Where(a => a.StudentId == studentId.Value);
            if (!string.IsNullOrWhiteSpace(medal) && medal != "All") query = query.Where(a => a.MedalType == medal);
            if (!string.IsNullOrWhiteSpace(level) && level != "All") query = query.Where(a => a.CompetitionLevel == level);
            if (scopedIds != null) query = query.Where(a => scopedIds.Contains(a.StudentId));
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(a =>
                    a.Student.StudentName.ToLower().Contains(q) ||
                    a.AchievementTitle.ToLower().Contains(q) ||
                    a.Sport.SportName.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(a => a.AchievementDate)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();
            var data = list.Select(a => new SportsAchievementDto
            {
                AchievementId = a.AchievementId,
                ResultId = a.ResultId,
                AcademicYear = a.AcademicYear,
                EventId = a.EventId,
                EventName = a.Event?.EventName,
                SportId = a.SportId,
                SportName = a.Sport?.SportName ?? "",
                StudentId = a.StudentId,
                StudentName = a.Student?.StudentName ?? "",
                AdmissionNumber = a.Student?.AdmissionNumber ?? "",
                ClassName = a.Student?.ClassGrade?.ClassName ?? "",
                TeamId = a.TeamId,
                TeamName = a.Team?.TeamName,
                CompetitionLevel = a.CompetitionLevel,
                Position = a.Position,
                MedalType = a.MedalType,
                AchievementTitle = a.AchievementTitle,
                AchievementDescription = a.AchievementDescription,
                AchievementDate = a.AchievementDate,
                CertificateNumber = a.CertificateNumber,
                CertificateFileUrl = a.CertificateFileUrl,
                Remarks = a.Remarks
            }).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("results")]
        [RequirePermission("sports.operations.timetable_attendance_results.create")]
        public async Task<IActionResult> CreateResult([FromBody] UpsertSportsResultDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var evt = await _context.SportsEvents.AsNoTracking().FirstOrDefaultAsync(e => e.EventId == dto.EventId && !e.IsDeleted);
            if (evt == null) return BadRequest(new { success = false, message = "Event not found." });
            if (evt.EventStatus == "Completed" && !IsFullSportsAdmin())
                return StatusCode(403, new { success = false, message = "Results cannot be modified after event completion without Admin / Sports HOD authorization." });

            var expectedParticipantType = string.Equals(evt.ParticipantType, "Team", StringComparison.OrdinalIgnoreCase)
                ? "Team"
                : "Individual";
            if (!string.Equals(dto.ParticipantType?.Trim(), expectedParticipantType, StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new
                {
                    success = false,
                    message = $"Event '{evt.EventName}' is configured as {expectedParticipantType}. Please select a {expectedParticipantType.ToLowerInvariant()} participant."
                });
            }

            var roundKey = (dto.MatchRound ?? "").Trim().ToLower();
            var dupResult = await _context.SportsResults.AnyAsync(r =>
                !r.IsDeleted &&
                r.EventId == dto.EventId &&
                r.ParticipantType == dto.ParticipantType &&
                ((dto.ParticipantType == "Individual" && r.StudentId == dto.StudentId) ||
                 (dto.ParticipantType == "Team" && r.TeamId == dto.TeamId)) &&
                (r.MatchRound ?? "").Trim().ToLower() == roundKey);
            if (dupResult)
                return Conflict(new { success = false, message = "A result entry already exists for this participant and match/round in the selected event." });

            return await ExecuteInTransactionAsync(async () =>
            {
                var result = new SportsResult
                {
                    ResultCode = $"SRES-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(100, 999)}",
                    AcademicYear = dto.AcademicYear.Trim(),
                    EventId = dto.EventId,
                    SportId = dto.SportId,
                    CompetitionLevel = dto.CompetitionLevel,
                    CompetitionCategory = dto.CompetitionCategory?.Trim(),
                    ParticipantType = dto.ParticipantType ?? expectedParticipantType,
                    StudentId = dto.ParticipantType == "Individual" ? dto.StudentId : null,
                    TeamId = dto.ParticipantType == "Team" ? dto.TeamId : null,
                    MatchRound = dto.MatchRound?.Trim(),
                    Score = dto.Score?.Trim(),
                    Position = dto.Position,
                    MedalType = dto.MedalType,
                    AchievementTitle = string.IsNullOrWhiteSpace(dto.AchievementTitle) ? $"{evt.EventName} - {dto.Position}" : dto.AchievementTitle.Trim(),
                    AchievementDescription = dto.AchievementDescription?.Trim(),
                    AchievementDate = dto.AchievementDate ?? evt.EventDate,
                    CertificateNumber = dto.CertificateNumber?.Trim(),
                    CertificateFileUrl = dto.CertificateFileUrl,
                    Remarks = dto.Remarks?.Trim(),
                    BranchName = ResolveBranch(dto.BranchName),
                    CreatedBy = GetUserName(),
                    CreatedAt = DateTime.UtcNow
                };
                _context.SportsResults.Add(result);
                await _context.SaveChangesAsync();

                // Propagate achievements to individual student OR all active team members
                if (dto.ParticipantType == "Individual" && dto.StudentId.HasValue)
                {
                    _context.SportsAchievements.Add(new SportsAchievement
                    {
                        ResultId = result.ResultId,
                        AcademicYear = result.AcademicYear,
                        EventId = result.EventId,
                        SportId = result.SportId,
                        StudentId = dto.StudentId.Value,
                        CompetitionLevel = result.CompetitionLevel,
                        Position = result.Position,
                        MedalType = result.MedalType,
                        AchievementTitle = result.AchievementTitle ?? evt.EventName,
                        AchievementDescription = result.AchievementDescription,
                        AchievementDate = result.AchievementDate,
                        CertificateNumber = result.CertificateNumber,
                        CertificateFileUrl = result.CertificateFileUrl,
                        Remarks = result.Remarks,
                        BranchName = result.BranchName
                    });
                }
                else if (dto.ParticipantType == "Team" && dto.TeamId.HasValue)
                {
                    var teamMembers = await _context.SportsTeamMembers.AsNoTracking()
                        .Where(m => !m.IsDeleted && m.TeamId == dto.TeamId.Value && m.Status == "Active")
                        .Select(m => m.StudentId)
                        .Distinct()
                        .ToListAsync();
                    foreach (var sid in teamMembers)
                    {
                        _context.SportsAchievements.Add(new SportsAchievement
                        {
                            ResultId = result.ResultId,
                            AcademicYear = result.AcademicYear,
                            EventId = result.EventId,
                            SportId = result.SportId,
                            StudentId = sid,
                            TeamId = dto.TeamId.Value,
                            CompetitionLevel = result.CompetitionLevel,
                            Position = result.Position,
                            MedalType = result.MedalType,
                            AchievementTitle = result.AchievementTitle ?? evt.EventName,
                            AchievementDescription = result.AchievementDescription,
                            AchievementDate = result.AchievementDate,
                            CertificateNumber = result.CertificateNumber,
                            CertificateFileUrl = result.CertificateFileUrl,
                            Remarks = result.Remarks,
                            BranchName = result.BranchName
                        });
                    }
                }

                await _context.SaveChangesAsync();
                var resDto = MapResultToDto(result);
                resDto.EventName = evt.EventName;
                resDto.EventStatus = evt.EventStatus;
                resDto.SportName = await _context.Sports.AsNoTracking().Where(s => s.SportId == result.SportId).Select(s => s.SportName).FirstOrDefaultAsync() ?? "";
                if (result.StudentId.HasValue)
                {
                    var st = await _context.Students.AsNoTracking().Where(s => s.StudentId == result.StudentId.Value).Select(s => new { s.StudentName, s.AdmissionNumber }).FirstOrDefaultAsync();
                    resDto.StudentName = st?.StudentName;
                    resDto.AdmissionNumber = st?.AdmissionNumber;
                }
                if (result.TeamId.HasValue)
                {
                    resDto.TeamName = await _context.SportsTeams.AsNoTracking().Where(t => t.TeamId == result.TeamId.Value).Select(t => t.TeamName).FirstOrDefaultAsync();
                }
                return Ok(new { success = true, data = resDto, message = "Result & achievements recorded successfully." });
            });
        }

        [HttpPut("results/{id:int}")]
        [RequirePermission("sports.operations.timetable_attendance_results.edit")]
        public async Task<IActionResult> UpdateResult(int id, [FromBody] UpsertSportsResultDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var result = await _context.SportsResults.Include(r => r.Event).FirstOrDefaultAsync(r => r.ResultId == id && !r.IsDeleted);
            if (result == null) return NotFound();
            if (result.Event?.EventStatus == "Completed" && !IsFullSportsAdmin())
                return StatusCode(403, new { success = false, message = "Only Super Admin, School Admin, Principal, or Sports HOD can modify results after event completion." });

            result.MatchRound = dto.MatchRound?.Trim();
            result.Score = dto.Score?.Trim();
            result.Position = dto.Position;
            result.MedalType = dto.MedalType;
            result.AchievementTitle = dto.AchievementTitle?.Trim() ?? result.AchievementTitle;
            result.AchievementDescription = dto.AchievementDescription?.Trim();
            if (dto.AchievementDate.HasValue) result.AchievementDate = dto.AchievementDate.Value;
            if (!string.IsNullOrWhiteSpace(dto.CertificateNumber)) result.CertificateNumber = dto.CertificateNumber.Trim();
            if (!string.IsNullOrWhiteSpace(dto.CertificateFileUrl)) result.CertificateFileUrl = dto.CertificateFileUrl;
            result.Remarks = dto.Remarks?.Trim();
            result.UpdatedBy = GetUserName();
            result.UpdatedAt = DateTime.UtcNow;

            var linkedAch = await _context.SportsAchievements.Where(a => !a.IsDeleted && a.ResultId == id).ToListAsync();
            foreach (var a in linkedAch)
            {
                a.Position = result.Position;
                a.MedalType = result.MedalType;
                a.AchievementTitle = result.AchievementTitle ?? a.AchievementTitle;
                a.AchievementDescription = result.AchievementDescription;
                a.AchievementDate = result.AchievementDate;
                a.Remarks = result.Remarks;
                a.CertificateNumber = result.CertificateNumber ?? a.CertificateNumber;
                a.CertificateFileUrl = result.CertificateFileUrl ?? a.CertificateFileUrl;
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Result updated." });
        }

        [HttpDelete("results/{id:int}")]
        [RequirePermission("sports.operations.timetable_attendance_results.delete")]
        public async Task<IActionResult> DeleteResult(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var result = await _context.SportsResults.FirstOrDefaultAsync(r => r.ResultId == id && !r.IsDeleted);
            if (result == null) return NotFound();
            result.IsDeleted = true;
            var linkedAch = await _context.SportsAchievements.Where(a => !a.IsDeleted && a.ResultId == id).ToListAsync();
            foreach (var a in linkedAch) a.IsDeleted = true;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Result removed." });
        }

        // =========================================================
        // 11. EQUIPMENT MANAGEMENT
        // =========================================================

        [HttpGet("equipment")]
        [RequirePermission("sports.masters.disciplines_coaches.view")]
        public async Task<IActionResult> GetEquipment(
            [FromQuery] int? sportId = null,
            [FromQuery] string? condition = null,
            [FromQuery] bool? lowStockOnly = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var br = ResolveBranch(branch);
            var query = _context.SportsEquipments.AsNoTracking()
                .Include(e => e.Sport)
                .Include(e => e.AssignedCoach)
                .Where(e => !e.IsDeleted);
            if (br != null) query = query.Where(e => e.BranchName == null || e.BranchName == br);
            if (sportId.HasValue) query = query.Where(e => e.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(condition) && condition != "All") query = query.Where(e => e.EquipmentCondition == condition);
            if (lowStockOnly == true) query = query.Where(e => e.AvailableQuantity <= 3 || e.Status == "Low Stock" || e.Status == "Out of Stock");
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(e => e.EquipmentName.ToLower().Contains(q) || e.EquipmentCode.ToLower().Contains(q) || (e.StorageLocation != null && e.StorageLocation.ToLower().Contains(q)));
            }

            var total = await query.CountAsync();
            var list = await query.OrderBy(e => e.EquipmentName)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();
            var data = list.Select(MapEquipmentToDto).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("equipment")]
        [RequirePermission("sports.masters.disciplines_coaches.create")]
        public async Task<IActionResult> CreateEquipment([FromBody] UpsertEquipmentDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var code = dto.EquipmentCode.Trim().ToUpperInvariant();
            if (await _context.SportsEquipments.AnyAsync(e => !e.IsDeleted && e.EquipmentCode.ToUpper() == code))
                return Conflict(new { success = false, message = $"Equipment Code '{code}' already exists." });

            if (dto.TotalQuantity < 0 || dto.DamagedQuantity < 0 || dto.LostQuantity < 0)
                return BadRequest(new { success = false, message = "Quantities cannot be negative." });
            if (dto.DamagedQuantity + dto.LostQuantity > dto.TotalQuantity)
                return BadRequest(new { success = false, message = "Damaged + lost quantities cannot exceed total quantity." });

            var total = dto.TotalQuantity;
            var damaged = dto.DamagedQuantity;
            var lost = dto.LostQuantity;
            var available = total - damaged - lost;
            var entity = new SportsEquipment
            {
                EquipmentCode = code,
                EquipmentName = dto.EquipmentName.Trim(),
                SportId = dto.SportId,
                SportCategory = dto.SportCategory?.Trim(),
                EquipmentType = dto.EquipmentType?.Trim(),
                TotalQuantity = total,
                AvailableQuantity = available,
                DamagedQuantity = damaged,
                LostQuantity = lost,
                PurchaseDate = dto.PurchaseDate,
                PurchaseCost = dto.PurchaseCost,
                SupplierName = dto.SupplierName?.Trim(),
                StorageLocation = dto.StorageLocation?.Trim(),
                EquipmentCondition = dto.EquipmentCondition,
                AssignedCoachId = dto.AssignedCoachId,
                Status = ComputeEquipmentStatus(total, available),
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsEquipments.Add(entity);
            await _context.SaveChangesAsync();
            var eqDto = MapEquipmentToDto(entity);
            eqDto.SportName = entity.SportId.HasValue
                ? await _context.Sports.AsNoTracking().Where(s => s.SportId == entity.SportId.Value).Select(s => s.SportName).FirstOrDefaultAsync()
                : null;
            eqDto.AssignedCoachName = entity.AssignedCoachId.HasValue
                ? await _context.CoachAssignments.AsNoTracking().Where(c => c.CoachId == entity.AssignedCoachId.Value).Select(c => c.CoachName).FirstOrDefaultAsync()
                : null;
            return Ok(new { success = true, data = eqDto, message = "Equipment added." });
        }

        [HttpPut("equipment/{id:int}")]
        [RequirePermission("sports.masters.disciplines_coaches.edit")]
        public async Task<IActionResult> UpdateEquipment(int id, [FromBody] UpsertEquipmentDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsEquipments.FirstOrDefaultAsync(e => e.EquipmentId == id && !e.IsDeleted);
            if (entity == null) return NotFound();

            if (dto.TotalQuantity < 0 || dto.DamagedQuantity < 0 || dto.LostQuantity < 0)
                return BadRequest(new { success = false, message = "Quantities cannot be negative." });

            var issuedOut = Math.Max(0, entity.TotalQuantity - entity.AvailableQuantity - entity.DamagedQuantity - entity.LostQuantity);
            if (dto.TotalQuantity - dto.DamagedQuantity - dto.LostQuantity < issuedOut)
                return BadRequest(new { success = false, message = $"Cannot set usable quantity below currently issued units ({issuedOut})." });

            entity.EquipmentName = dto.EquipmentName.Trim();
            entity.SportId = dto.SportId;
            entity.SportCategory = dto.SportCategory?.Trim();
            entity.EquipmentType = dto.EquipmentType?.Trim();
            entity.TotalQuantity = dto.TotalQuantity;
            entity.DamagedQuantity = dto.DamagedQuantity;
            entity.LostQuantity = dto.LostQuantity;
            entity.AvailableQuantity = dto.TotalQuantity - dto.DamagedQuantity - dto.LostQuantity - issuedOut;
            entity.PurchaseDate = dto.PurchaseDate;
            entity.PurchaseCost = dto.PurchaseCost;
            entity.SupplierName = dto.SupplierName?.Trim();
            entity.StorageLocation = dto.StorageLocation?.Trim();
            entity.EquipmentCondition = dto.EquipmentCondition;
            entity.AssignedCoachId = dto.AssignedCoachId;
            entity.Status = ComputeEquipmentStatus(entity.TotalQuantity, entity.AvailableQuantity);
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Equipment updated." });
        }

        [HttpDelete("equipment/{id:int}")]
        [RequirePermission("sports.masters.disciplines_coaches.delete")]
        public async Task<IActionResult> DeleteEquipment(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsEquipments.FirstOrDefaultAsync(e => e.EquipmentId == id && !e.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Equipment removed." });
        }

        [HttpGet("equipment/transactions")]
        [RequirePermission("sports.masters.disciplines_coaches.view")]
        public async Task<IActionResult> GetEquipmentTransactions([FromQuery] int? equipmentId = null, [FromQuery] string? branch = null, [FromQuery] int page = 1, [FromQuery] int pageSize = 100)
        {
            var br = ResolveBranch(branch);
            var query = _context.SportsEquipmentTransactions.AsNoTracking()
                .Include(t => t.Equipment)
                .Include(t => t.Coach)
                .Where(t => !t.IsDeleted);
            if (equipmentId.HasValue) query = query.Where(t => t.EquipmentId == equipmentId.Value);
            if (br != null) query = query.Where(t => t.Equipment != null && (t.Equipment.BranchName == null || t.Equipment.BranchName == br));

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(t => t.CreatedAt)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();
            var data = list.Select(MapEquipmentTransactionToDto).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("equipment/issue")]
        [RequirePermission("sports.masters.disciplines_coaches.edit")]
        public async Task<IActionResult> IssueEquipment([FromBody] IssueEquipmentDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (dto.Quantity <= 0) return BadRequest(new { success = false, message = "Quantity must be positive." });

            return await ExecuteInTransactionAsync(async () =>
            {
                var eq = await _context.SportsEquipments.FirstOrDefaultAsync(e => e.EquipmentId == dto.EquipmentId && !e.IsDeleted);
                if (eq == null) return NotFound();
                if (eq.AvailableQuantity < dto.Quantity)
                    return BadRequest(new { success = false, message = $"Only {eq.AvailableQuantity} units available." });

                string? coachName = dto.IssuedToName;
                if (dto.CoachId.HasValue && string.IsNullOrWhiteSpace(coachName))
                {
                    var c = await _context.CoachAssignments.AsNoTracking().FirstOrDefaultAsync(x => x.CoachId == dto.CoachId.Value);
                    coachName = c?.CoachName;
                }

                eq.AvailableQuantity -= dto.Quantity;
                eq.Status = ComputeEquipmentStatus(eq.TotalQuantity, eq.AvailableQuantity);
                eq.UpdatedAt = DateTime.UtcNow;

                var txRec = new SportsEquipmentTransaction
                {
                    TransactionCode = $"SEQP-TX-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(100, 999)}",
                    EquipmentId = eq.EquipmentId,
                    TransactionType = "Issue",
                    Quantity = dto.Quantity,
                    CoachId = dto.CoachId,
                    IssuedToName = coachName?.Trim() ?? "Coach",
                    IssuedDate = dto.IssuedDate ?? DateTime.UtcNow,
                    ExpectedReturnDate = dto.ExpectedReturnDate,
                    Remarks = dto.Remarks?.Trim(),
                    HandledBy = GetUserName(),
                    Status = "Issued",
                    CreatedAt = DateTime.UtcNow
                };
                _context.SportsEquipmentTransactions.Add(txRec);
                await _context.SaveChangesAsync();
                var txDto = MapEquipmentTransactionToDto(txRec);
                txDto.EquipmentName = eq.EquipmentName;
                txDto.EquipmentCode = eq.EquipmentCode;
                txDto.CoachName = txRec.CoachId.HasValue
                    ? await _context.CoachAssignments.AsNoTracking().Where(c => c.CoachId == txRec.CoachId.Value).Select(c => c.CoachName).FirstOrDefaultAsync()
                    : null;
                return Ok(new { success = true, data = txDto, message = "Equipment issued." });
            });
        }

        [HttpPost("equipment/return")]
        [RequirePermission("sports.masters.disciplines_coaches.edit")]
        public async Task<IActionResult> ReturnEquipment([FromBody] ReturnEquipmentDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            if (dto.ReturnedQuantity < 0 || dto.DamagedQuantity < 0 || dto.LostQuantity < 0)
                return BadRequest(new { success = false, message = "Returned, damaged, and lost quantities cannot be negative." });

            return await ExecuteInTransactionAsync(async () =>
            {
                var txRec = await _context.SportsEquipmentTransactions.Include(t => t.Equipment).FirstOrDefaultAsync(t => t.TransactionId == dto.TransactionId && !t.IsDeleted);
                if (txRec == null) return NotFound();
                if (txRec.Status == "Returned") return BadRequest(new { success = false, message = "Already fully returned." });

                var pendingQty = txRec.Quantity - txRec.ReturnedQuantity - txRec.DamagedQuantity - txRec.LostQuantity;
                var totalHandled = dto.ReturnedQuantity + dto.DamagedQuantity + dto.LostQuantity;
                if (totalHandled <= 0 || totalHandled > pendingQty)
                    return BadRequest(new { success = false, message = $"Returned + damaged + lost quantity must be between 1 and {pendingQty}." });

                txRec.ReturnedQuantity += dto.ReturnedQuantity;
                txRec.DamagedQuantity += dto.DamagedQuantity;
                txRec.LostQuantity += dto.LostQuantity;
                txRec.ConditionOnReturn = dto.ConditionOnReturn;
                txRec.ReturnedDate = DateTime.UtcNow;
                if (!string.IsNullOrWhiteSpace(dto.Remarks)) txRec.Remarks = dto.Remarks;
                txRec.Status = (txRec.ReturnedQuantity + txRec.DamagedQuantity + txRec.LostQuantity >= txRec.Quantity) ? "Returned" : "Partially Returned";

                if (txRec.Equipment != null)
                {
                    txRec.Equipment.AvailableQuantity += dto.ReturnedQuantity;
                    txRec.Equipment.DamagedQuantity += dto.DamagedQuantity;
                    txRec.Equipment.LostQuantity += dto.LostQuantity;
                    if ((dto.DamagedQuantity > 0 || dto.LostQuantity > 0) && txRec.Equipment.EquipmentCondition == "Good")
                        txRec.Equipment.EquipmentCondition = dto.ConditionOnReturn;
                    txRec.Equipment.Status = ComputeEquipmentStatus(txRec.Equipment.TotalQuantity, txRec.Equipment.AvailableQuantity);
                    txRec.Equipment.UpdatedAt = DateTime.UtcNow;
                }

                await _context.SaveChangesAsync();
                return Ok(new { success = true, message = "Equipment return recorded." });
            });
        }

        // =========================================================
        // 11B. INJURY & INCIDENT MANAGEMENT
        // =========================================================

        [HttpGet("incidents")]
        [RequirePermission("sports.operations.registrations_teams_events.view")]
        public async Task<IActionResult> GetIncidents(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? severity = null,
            [FromQuery] string? recoveryStatus = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            if (!IsAdminOrCoach() && !IsTeacherRole() && !IsStudentRole() && !IsParentRole()) return Forbid();
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var scopedIds = await GetScopedStudentIdsAsync();

            var query = _context.SportsIncidents.AsNoTracking()
                .Include(i => i.Student).ThenInclude(s => s.ClassGrade)
                .Include(i => i.Student).ThenInclude(s => s.ClassSection)
                .Include(i => i.Sport)
                .Include(i => i.Event)
                .Include(i => i.Timetable)
                .Where(i => !i.IsDeleted);

            if (ay != null) query = query.Where(i => i.AcademicYear == ay);
            if (br != null) query = query.Where(i => i.BranchName == null || i.BranchName == br);
            if (sportId.HasValue) query = query.Where(i => i.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(severity) && severity != "All") query = query.Where(i => i.Severity == severity);
            if (!string.IsNullOrWhiteSpace(recoveryStatus) && recoveryStatus != "All") query = query.Where(i => i.RecoveryStatus == recoveryStatus);
            if (scopedIds != null) query = query.Where(i => scopedIds.Contains(i.StudentId));
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(i =>
                    i.IncidentCode.ToLower().Contains(q) ||
                    i.Student.StudentName.ToLower().Contains(q) ||
                    i.Student.AdmissionNumber.ToLower().Contains(q) ||
                    i.InjuryDescription.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(i => i.IncidentDateTime)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();

            var data = list.Select(MapIncidentToDto).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("incidents")]
        [RequirePermission("sports.operations.registrations_teams_events.create")]
        public async Task<IActionResult> CreateIncident([FromBody] UpsertSportsIncidentDto dto)
        {
            if (!IsAdminOrCoach() && !IsTeacherRole()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var studentExists = await _context.Students.AnyAsync(s => s.StudentId == dto.StudentId && !s.IsDeleted);
            if (!studentExists) return BadRequest(new { success = false, message = "Selected student does not exist." });

            var entity = new SportsIncident
            {
                IncidentCode = $"SINC-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                AcademicYear = dto.AcademicYear.Trim(),
                StudentId = dto.StudentId,
                SportId = dto.SportId,
                EventId = dto.EventId,
                TimetableId = dto.TimetableId.HasValue && dto.TimetableId.Value > 0 ? dto.TimetableId : null,
                IncidentDateTime = dto.IncidentDateTime ?? DateTime.UtcNow,
                InjuryDescription = dto.InjuryDescription.Trim(),
                InjuryType = dto.InjuryType,
                Severity = dto.Severity,
                FirstAidProvided = dto.FirstAidProvided,
                FirstAidDetails = dto.FirstAidDetails?.Trim(),
                HospitalReferral = dto.HospitalReferral,
                HospitalDetails = dto.HospitalDetails?.Trim(),
                ParentNotified = dto.ParentNotified,
                ParentNotifiedAt = dto.ParentNotified ? (dto.ParentNotifiedAt ?? DateTime.UtcNow) : null,
                RecoveryStatus = dto.RecoveryStatus,
                FollowUpRemarks = dto.FollowUpRemarks?.Trim(),
                ReportedBy = GetUserName(),
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsIncidents.Add(entity);
            await _context.SaveChangesAsync();

            SportsIncidentNotificationResultDto? notificationResult = null;
            if (_incidentNotificationService != null)
            {
                TryGetAuthenticatedUserId(out var callerUid);
                notificationResult = await _incidentNotificationService.NotifyParentAsync(
                    entity,
                    callerUid > 0 ? callerUid : null,
                    GetUserName(),
                    GetUserRole(),
                    GetUserEmail());

                if (notificationResult.AnyDelivered && !entity.ParentNotified)
                {
                    entity.ParentNotified = true;
                    entity.ParentNotifiedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                }
            }

            var incDto = MapIncidentToDto(entity);
            var incStudentMap = await LoadStudentInfoMapAsync(new[] { entity.StudentId });
            if (incStudentMap.TryGetValue(entity.StudentId, out var incSt))
            {
                incDto.AdmissionNumber = incSt.AdmissionNumber;
                incDto.StudentName = incSt.StudentName;
                incDto.ClassName = incSt.ClassName;
                incDto.SectionName = incSt.SectionName;
            }
            incDto.SportName = await _context.Sports.AsNoTracking().Where(s => s.SportId == entity.SportId).Select(s => s.SportName).FirstOrDefaultAsync() ?? "";
            incDto.EventName = entity.EventId.HasValue
                ? await _context.SportsEvents.AsNoTracking().Where(e => e.EventId == entity.EventId.Value).Select(e => e.EventName).FirstOrDefaultAsync()
                : null;
            if (entity.TimetableId.HasValue)
            {
                var tt = await _context.SportsTimetables.AsNoTracking().Where(t => t.TimetableId == entity.TimetableId.Value).Select(t => new { t.DayOfWeek, t.StartTime }).FirstOrDefaultAsync();
                incDto.TimetableSummary = tt != null ? $"{tt.DayOfWeek} {tt.StartTime}" : null;
            }
            var message = notificationResult != null && !string.IsNullOrWhiteSpace(notificationResult.Summary)
                ? $"Incident logged successfully. {notificationResult.Summary}"
                : "Incident logged successfully.";
            return Ok(new { success = true, data = incDto, notification = notificationResult, message });
        }

        [HttpPut("incidents/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.edit")]
        public async Task<IActionResult> UpdateIncident(int id, [FromBody] UpsertSportsIncidentDto dto)
        {
            if (!IsAdminOrCoach()) return Forbid();
            var entity = await _context.SportsIncidents.FirstOrDefaultAsync(i => i.IncidentId == id && !i.IsDeleted);
            if (entity == null) return NotFound();

            var wasPreviouslyNotified = entity.ParentNotified;

            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.StudentId = dto.StudentId;
            entity.SportId = dto.SportId;
            entity.EventId = dto.EventId;
            entity.TimetableId = dto.TimetableId.HasValue && dto.TimetableId.Value > 0 ? dto.TimetableId : null;
            if (dto.IncidentDateTime.HasValue) entity.IncidentDateTime = dto.IncidentDateTime.Value;
            entity.InjuryDescription = dto.InjuryDescription.Trim();
            entity.InjuryType = dto.InjuryType;
            entity.Severity = dto.Severity;
            entity.FirstAidProvided = dto.FirstAidProvided;
            entity.FirstAidDetails = dto.FirstAidDetails?.Trim();
            entity.HospitalReferral = dto.HospitalReferral;
            entity.HospitalDetails = dto.HospitalDetails?.Trim();
            entity.ParentNotified = dto.ParentNotified;
            entity.ParentNotifiedAt = dto.ParentNotified ? (dto.ParentNotifiedAt ?? entity.ParentNotifiedAt ?? DateTime.UtcNow) : null;
            entity.RecoveryStatus = dto.RecoveryStatus;
            entity.FollowUpRemarks = dto.FollowUpRemarks?.Trim();
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            SportsIncidentNotificationResultDto? notificationResult = null;
            if (!wasPreviouslyNotified && dto.ParentNotified && _incidentNotificationService != null)
            {
                TryGetAuthenticatedUserId(out var callerUid);
                notificationResult = await _incidentNotificationService.NotifyParentAsync(
                    entity,
                    callerUid > 0 ? callerUid : null,
                    GetUserName(),
                    GetUserRole(),
                    GetUserEmail());
            }

            var message = notificationResult != null && !string.IsNullOrWhiteSpace(notificationResult.Summary)
                ? $"Incident updated. {notificationResult.Summary}"
                : "Incident updated.";
            return Ok(new { success = true, notification = notificationResult, message });
        }

        [HttpDelete("incidents/{id:int}")]
        [RequirePermission("sports.operations.registrations_teams_events.delete")]
        public async Task<IActionResult> DeleteIncident(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsIncidents.FirstOrDefaultAsync(i => i.IncidentId == id && !i.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Incident removed." });
        }

        // =========================================================
        // 12. SPORTS REPORTS (10 REPORTS + COMPREHENSIVE FILTERS)
        // =========================================================

        [HttpGet("reports/{reportType}")]
        [RequirePermission("sports.reports.sports_reports.view")]
        public async Task<IActionResult> GetReport(
            string reportType,
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? section = null,
            [FromQuery] string? gender = null,
            [FromQuery] int? coachId = null,
            [FromQuery] int? eventId = null,
            [FromQuery] string? competitionLevel = null,
            [FromQuery] string? branch = null)
        {
            if (!IsFullSportsAdmin() && !IsSportsCoachRole() && !IsTeacherRole()) return Forbid();
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var key = reportType.ToLowerInvariant().Trim();

            switch (key)
            {
                case "registrations":
                {
                    var q = _context.SportsRegistrations.AsNoTracking()
                        .Include(r => r.Student).ThenInclude(s => s.ClassGrade)
                        .Include(r => r.Student).ThenInclude(s => s.ClassSection)
                        .Include(r => r.Sport)
                        .Include(r => r.AssignedCoach)
                        .Where(r => !r.IsDeleted);
                    if (ay != null) q = q.Where(r => r.AcademicYear == ay);
                    if (br != null) q = q.Where(r => r.BranchName == null || r.BranchName == br);
                    if (sportId.HasValue) q = q.Where(r => r.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(r => r.AssignedCoachId == coachId.Value);
                    if (!string.IsNullOrWhiteSpace(className) && className != "All") q = q.Where(r => r.Student.ClassGrade.ClassName == className);
                    if (!string.IsNullOrWhiteSpace(section) && section != "All") q = q.Where(r => r.Student.ClassSection.SectionName == section);
                    if (!string.IsNullOrWhiteSpace(gender) && gender != "All") q = q.Where(r => r.Student.Gender == gender);

                    var rows = await q.OrderBy(r => r.Student.StudentName).Select(r => new
                    {
                        registrationCode = r.RegistrationCode,
                        academicYear = r.AcademicYear,
                        admissionNo = r.Student.AdmissionNumber,
                        studentName = r.Student.StudentName,
                        className = r.Student.ClassGrade.ClassName,
                        section = r.Student.ClassSection.SectionName,
                        gender = r.Student.Gender,
                        sport = r.Sport.SportName,
                        skillLevel = r.SkillLevel,
                        coach = r.AssignedCoach != null ? r.AssignedCoach.CoachName : "Unassigned",
                        status = r.RegistrationStatus
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "sport-participation":
                {
                    var regs = await _context.SportsRegistrations.AsNoTracking()
                        .Include(r => r.Student)
                        .Include(r => r.Sport)
                        .Where(r => !r.IsDeleted && r.RegistrationStatus != "Rejected" && (ay == null || r.AcademicYear == ay) && (!sportId.HasValue || r.SportId == sportId.Value))
                        .ToListAsync();
                    var rows = regs.GroupBy(r => new { r.SportId, r.Sport.SportName, r.Sport.SportCategory, r.Sport.SportType })
                        .Select(g => new
                        {
                            sportName = g.Key.SportName,
                            category = g.Key.SportCategory,
                            type = g.Key.SportType,
                            totalStudents = g.Select(x => x.StudentId).Distinct().Count(),
                            boys = g.Count(x => (x.Student?.Gender ?? "").StartsWith("M", StringComparison.OrdinalIgnoreCase)),
                            girls = g.Count(x => (x.Student?.Gender ?? "").StartsWith("F", StringComparison.OrdinalIgnoreCase)),
                            approved = g.Count(x => x.RegistrationStatus == "Approved"),
                            pending = g.Count(x => x.RegistrationStatus == "Pending")
                        }).OrderByDescending(x => x.totalStudents).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "class-participation":
                {
                    var regs = await _context.SportsRegistrations.AsNoTracking()
                        .Include(r => r.Student).ThenInclude(s => s.ClassGrade)
                        .Include(r => r.Student).ThenInclude(s => s.ClassSection)
                        .Where(r => !r.IsDeleted && r.RegistrationStatus != "Rejected" && (ay == null || r.AcademicYear == ay) && (!sportId.HasValue || r.SportId == sportId.Value))
                        .ToListAsync();
                    if (!string.IsNullOrWhiteSpace(className) && className != "All")
                        regs = regs.Where(r => r.Student?.ClassGrade?.ClassName == className).ToList();
                    var rows = regs.GroupBy(r => new { Class = r.Student?.ClassGrade?.ClassName ?? "N/A", Sec = r.Student?.ClassSection?.SectionName ?? "" })
                        .Select(g => new
                        {
                            className = g.Key.Class,
                            section = g.Key.Sec,
                            uniqueStudents = g.Select(x => x.StudentId).Distinct().Count(),
                            totalRegistrations = g.Count(),
                            boys = g.Count(x => (x.Student?.Gender ?? "").StartsWith("M", StringComparison.OrdinalIgnoreCase)),
                            girls = g.Count(x => (x.Student?.Gender ?? "").StartsWith("F", StringComparison.OrdinalIgnoreCase))
                        }).OrderBy(x => x.className).ThenBy(x => x.section).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "attendance":
                {
                    var q = _context.SportsAttendances.AsNoTracking()
                        .Include(a => a.Student)
                        .Include(a => a.Sport)
                        .Include(a => a.Coach)
                        .Where(a => !a.IsDeleted);
                    if (ay != null) q = q.Where(a => a.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(a => a.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(a => a.CoachId == coachId.Value);
                    if (!string.IsNullOrWhiteSpace(className) && className != "All") q = q.Where(a => a.ClassName == className);
                    if (!string.IsNullOrWhiteSpace(section) && section != "All") q = q.Where(a => a.SectionName == section);

                    var list = await q.ToListAsync();
                    var rows = list.GroupBy(a => new { a.StudentId, a.Student.AdmissionNumber, a.Student.StudentName, a.ClassName, a.SectionName, SportName = a.Sport.SportName })
                        .Select(g =>
                        {
                            var tot = g.Count();
                            var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                            return new
                            {
                                admissionNo = g.Key.AdmissionNumber,
                                studentName = g.Key.StudentName,
                                className = g.Key.ClassName ?? "",
                                section = g.Key.SectionName ?? "",
                                sport = g.Key.SportName,
                                totalSessions = tot,
                                present = g.Count(x => x.AttendanceStatus == "Present"),
                                absent = g.Count(x => x.AttendanceStatus == "Absent"),
                                late = g.Count(x => x.AttendanceStatus == "Late"),
                                excused = g.Count(x => x.AttendanceStatus == "Excused"),
                                attendancePct = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                            };
                        }).OrderBy(x => x.studentName).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "coaches":
                {
                    var coaches = await _context.CoachAssignments.AsNoTracking()
                        .Include(c => c.Staff)
                        .Where(c => !c.IsDeleted && (!coachId.HasValue || c.CoachId == coachId.Value))
                        .ToListAsync();
                    var teams = await _context.SportsTeams.AsNoTracking().Where(t => !t.IsDeleted).ToListAsync();
                    var tts = await _context.SportsTimetables.AsNoTracking().Where(t => !t.IsDeleted && t.Status == "Active").ToListAsync();
                    var rows = coaches.Select(c =>
                    {
                        var st = c.Staff;
                        var liveName = st != null ? ((st.FirstName ?? "") + " " + (st.LastName ?? "")).Trim() : c.CoachName;
                        var isStaffActive = st == null ? c.Status == "Active" : st.IsActive != false;
                        return new
                        {
                            coachCode = c.CoachCode,
                            employeeId = st?.EmployeeId ?? c.EmployeeId ?? "—",
                            coachName = liveName,
                            designation = !string.IsNullOrWhiteSpace(st?.Designation) ? st!.Designation : c.Designation,
                            specializations = string.Join(", ", DeserializeList(c.SportSpecializationJson)),
                            assignedClasses = string.Join(", ", DeserializeList(c.AssignedClassesJson)),
                            teamsCount = teams.Count(t => t.AssignedCoachId == c.CoachId),
                            weeklySessions = tts.Count(t => t.CoachId == c.CoachId),
                            employmentType = !string.IsNullOrWhiteSpace(st?.EmploymentType) ? st!.EmploymentType : c.EmploymentType,
                            status = !isStaffActive ? "Inactive" : c.Status
                        };
                    }).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "teams":
                {
                    var q = _context.SportsTeamMembers.AsNoTracking()
                        .Include(m => m.Team).ThenInclude(t => t.Sport)
                        .Include(m => m.Student).ThenInclude(s => s.ClassGrade)
                        .Include(m => m.Student).ThenInclude(s => s.ClassSection)
                        .Where(m => !m.IsDeleted && !m.Team.IsDeleted);
                    if (ay != null) q = q.Where(m => m.Team.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(m => m.Team.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(m => m.Team.AssignedCoachId == coachId.Value);

                    var rows = await q.Select(m => new
                    {
                        teamCode = m.Team.TeamCode,
                        teamName = m.Team.TeamName,
                        sport = m.Team.Sport.SportName,
                        category = m.Team.TeamCategory,
                        admissionNo = m.Student.AdmissionNumber,
                        studentName = m.Student.StudentName,
                        className = m.Student.ClassGrade.ClassName,
                        section = m.Student.ClassSection.SectionName,
                        role = m.MemberRole,
                        position = m.Position,
                        jerseyNo = m.JerseyNumber,
                        fitness = m.FitnessStatus
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "events":
                {
                    var q = _context.SportsEventParticipants.AsNoTracking()
                        .Include(p => p.Event).ThenInclude(e => e.Sport)
                        .Include(p => p.Student).ThenInclude(s => s!.ClassGrade)
                        .Include(p => p.Team)
                        .Where(p => !p.IsDeleted && !p.Event.IsDeleted);
                    if (ay != null) q = q.Where(p => p.Event.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(p => p.Event.SportId == sportId.Value);
                    if (eventId.HasValue) q = q.Where(p => p.EventId == eventId.Value);
                    if (!string.IsNullOrWhiteSpace(competitionLevel) && competitionLevel != "All") q = q.Where(p => p.Event.CompetitionLevel == competitionLevel);

                    var rows = await q.Select(p => new
                    {
                        eventCode = p.Event.EventCode,
                        eventName = p.Event.EventName,
                        eventDate = p.Event.EventDate.ToString("yyyy-MM-dd"),
                        sport = p.Event.Sport.SportName,
                        level = p.Event.CompetitionLevel,
                        participantType = p.ParticipantType,
                        participantName = p.ParticipantType == "Student" || p.ParticipantType == "Individual"
                            ? (p.Student != null ? p.Student.StudentName : "")
                            : (p.Team != null ? p.Team.TeamName : ""),
                        attendance = p.AttendanceStatus,
                        round = p.MatchRound
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "results":
                {
                    var q = _context.SportsResults.AsNoTracking()
                        .Include(r => r.Event)
                        .Include(r => r.Sport)
                        .Include(r => r.Student)
                        .Include(r => r.Team)
                        .Where(r => !r.IsDeleted);
                    if (ay != null) q = q.Where(r => r.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(r => r.SportId == sportId.Value);
                    if (eventId.HasValue) q = q.Where(r => r.EventId == eventId.Value);
                    if (!string.IsNullOrWhiteSpace(competitionLevel) && competitionLevel != "All") q = q.Where(r => r.CompetitionLevel == competitionLevel);

                    var rows = await q.OrderByDescending(r => r.AchievementDate).Select(r => new
                    {
                        resultCode = r.ResultCode,
                        eventName = r.Event.EventName,
                        sport = r.Sport.SportName,
                        level = r.CompetitionLevel,
                        winner = r.ParticipantType == "Individual" ? (r.Student != null ? r.Student.StudentName : "") : (r.Team != null ? r.Team.TeamName : ""),
                        participantType = r.ParticipantType,
                        round = r.MatchRound,
                        score = r.Score,
                        position = r.Position,
                        medal = r.MedalType,
                        certificateNo = r.CertificateNumber
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "achievements":
                {
                    var q = _context.SportsAchievements.AsNoTracking()
                        .Include(a => a.Sport)
                        .Include(a => a.Event)
                        .Include(a => a.Student).ThenInclude(s => s.ClassGrade)
                        .Where(a => !a.IsDeleted);
                    if (ay != null) q = q.Where(a => a.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(a => a.SportId == sportId.Value);
                    if (!string.IsNullOrWhiteSpace(className) && className != "All") q = q.Where(a => a.Student.ClassGrade.ClassName == className);
                    if (!string.IsNullOrWhiteSpace(gender) && gender != "All") q = q.Where(a => a.Student.Gender == gender);
                    if (!string.IsNullOrWhiteSpace(competitionLevel) && competitionLevel != "All") q = q.Where(a => a.CompetitionLevel == competitionLevel);

                    var rows = await q.OrderByDescending(a => a.AchievementDate).Select(a => new
                    {
                        admissionNo = a.Student.AdmissionNumber,
                        studentName = a.Student.StudentName,
                        className = a.Student.ClassGrade.ClassName,
                        sport = a.Sport.SportName,
                        achievementTitle = a.AchievementTitle,
                        eventName = a.Event != null ? a.Event.EventName : "",
                        level = a.CompetitionLevel,
                        position = a.Position,
                        medal = a.MedalType,
                        date = a.AchievementDate.ToString("yyyy-MM-dd"),
                        certificateNo = a.CertificateNumber
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "equipment":
                {
                    var q = _context.SportsEquipments.AsNoTracking()
                        .Include(e => e.Sport)
                        .Include(e => e.AssignedCoach)
                        .Where(e => !e.IsDeleted);
                    if (sportId.HasValue) q = q.Where(e => e.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(e => e.AssignedCoachId == coachId.Value);

                    var rows = await q.OrderBy(e => e.EquipmentName).Select(e => new
                    {
                        equipmentCode = e.EquipmentCode,
                        equipmentName = e.EquipmentName,
                        sport = e.Sport != null ? e.Sport.SportName : e.SportCategory,
                        type = e.EquipmentType,
                        totalQuantity = e.TotalQuantity,
                        availableQuantity = e.AvailableQuantity,
                        issuedQuantity = e.TotalQuantity - e.AvailableQuantity - e.DamagedQuantity - e.LostQuantity,
                        damagedQuantity = e.DamagedQuantity,
                        lostQuantity = e.LostQuantity,
                        condition = e.EquipmentCondition,
                        location = e.StorageLocation,
                        assignedCoach = e.AssignedCoach != null ? e.AssignedCoach.CoachName : "Store",
                        status = e.Status
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                default:
                    return BadRequest(new { success = false, message = $"Unknown report type '{reportType}'." });
            }
        }
    }
}

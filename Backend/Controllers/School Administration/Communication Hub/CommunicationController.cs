namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;
using SMS.Api.Services.Interfaces.Parent;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

[ApiController]
[Route("api/communications")]
[Route("api/communication")]
[Route("api/v1/communication")]
[Authorize]
[Tags("Communication Hub & Meetings")]
public class CommunicationController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IParentService? _parentService;
    private static bool _readTableEnsured = false;
    private static readonly object _readTableLock = new();

    public CommunicationController(AppDbContext context, IParentService? parentService = null)
    {
        _context = context;
        _parentService = parentService;
    }

    private async Task<HashSet<string>?> ResolveStudentAndParentAllowedClassesAsync()
    {
        var role = (User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? Request.Headers["User-Role"].FirstOrDefault()
            ?? string.Empty).Trim();

        var isStudent = role.Equals("Student", StringComparison.OrdinalIgnoreCase);
        var isParent = role.Equals("Parent", StringComparison.OrdinalIgnoreCase)
            || role.Equals("Parent / Guardian", StringComparison.OrdinalIgnoreCase);

        if (!isStudent && !isParent) return null;

        var studentIds = new HashSet<int>();
        var userIdStr = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
            ?? User.FindFirst("sub")?.Value
            ?? User.FindFirst("id")?.Value
            ?? User.FindFirst("UserId")?.Value;

        if (int.TryParse(userIdStr, out var uid) && uid > 0)
        {
            if (isStudent)
            {
                if (_parentService != null)
                {
                    var sid = await _parentService.GetStudentIdForUserAsync(uid);
                    if (sid.HasValue && sid.Value > 0) studentIds.Add(sid.Value);
                }

                if (studentIds.Count == 0)
                {
                    var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == uid);
                    if (user != null)
                    {
                        var matchedStu = await _context.Students.AsNoTracking()
                            .Where(s => !s.IsDeleted &&
                                ((!string.IsNullOrEmpty(user.Email) && s.Email == user.Email) ||
                                 (!string.IsNullOrEmpty(user.FullName) && s.StudentName == user.FullName)))
                            .Select(s => s.StudentId)
                            .ToListAsync();
                        foreach (var sid in matchedStu) studentIds.Add(sid);
                    }
                }
            }
            else if (isParent)
            {
                if (_parentService != null)
                {
                    var children = await _parentService.GetChildrenByUserIdAsync(uid);
                    foreach (var child in children)
                    {
                        if (child.StudentId > 0) studentIds.Add(child.StudentId);
                    }
                }

                if (studentIds.Count == 0)
                {
                    var mappedIds = await _context.ParentStudentMappings.AsNoTracking()
                        .Where(m => m.ParentUserId == uid && m.Status != "Inactive")
                        .Select(m => m.StudentId)
                        .ToListAsync();
                    foreach (var sid in mappedIds) studentIds.Add(sid);
                }
            }
        }

        if (studentIds.Count == 0 && isStudent)
        {
            var email = (User.FindFirst(ClaimTypes.Email)?.Value ?? User.FindFirst("email")?.Value ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(email))
            {
                var matchedStu = await _context.Students.AsNoTracking()
                    .Where(s => !s.IsDeleted && s.Email == email)
                    .Select(s => s.StudentId)
                    .ToListAsync();
                foreach (var sid in matchedStu) studentIds.Add(sid);
            }
        }

        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (studentIds.Count > 0)
        {
            var classNames = await _context.Students.AsNoTracking()
                .Where(s => !s.IsDeleted && studentIds.Contains(s.StudentId))
                .Select(s => s.ClassGrade != null ? s.ClassGrade.ClassName : string.Empty)
                .ToListAsync();
            foreach (var cn in classNames)
            {
                var trimmed = cn?.Trim();
                if (!string.IsNullOrEmpty(trimmed)) allowed.Add(trimmed);
            }
        }

        return allowed;
    }

    private void EnsureReadTableCreated()
    {
        if (_readTableEnsured) return;
        lock (_readTableLock)
        {
            if (_readTableEnsured) return;
            try
            {
                _context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `notification_read_states` (
                        `id` int NOT NULL AUTO_INCREMENT,
                        `TenantId` varchar(64) NULL,
                        `user_key` varchar(255) NOT NULL,
                        `notification_id` varchar(100) NOT NULL,
                        `read_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        PRIMARY KEY (`id`),
                        UNIQUE KEY `uq_notif_read_tenant_user_notif` (`TenantId`, `user_key`, `notification_id`),
                        KEY `idx_notif_read_user` (`TenantId`, `user_key`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");
                _readTableEnsured = true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[CommunicationController] Read state table ensure notice: {ex.Message}");
            }
        }
    }

    private string ResolveCurrentUserKey()
    {
        var email = (User.FindFirst(ClaimTypes.Email)?.Value
            ?? User.FindFirst("email")?.Value
            ?? string.Empty).Trim().ToLowerInvariant();

        var userId = (User.FindFirst(ClaimTypes.NameIdentifier)?.Value
            ?? User.FindFirst("sub")?.Value
            ?? User.FindFirst("id")?.Value
            ?? User.FindFirst("UserId")?.Value
            ?? Request.Headers["X-User-Id"].FirstOrDefault()
            ?? string.Empty).Trim().ToLowerInvariant();

        var role = (User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? Request.Headers["User-Role"].FirstOrDefault()
            ?? string.Empty).Trim().ToLowerInvariant();

        var roleBucket = role == "student"
            ? "student"
            : (role == "parent" || role == "parent / guardian")
                ? "parent"
                : (role.Contains("admin") ? "admin" : "user");

        string rawKey;
        if (!string.IsNullOrEmpty(email))
        {
            rawKey = $"{roleBucket}:{email}";
        }
        else if (!string.IsNullOrEmpty(userId))
        {
            rawKey = $"{roleBucket}:{userId}";
        }
        else
        {
            var name = (User.FindFirst(ClaimTypes.Name)?.Value
                ?? User.FindFirst("name")?.Value
                ?? "user").Trim().ToLowerInvariant();
            rawKey = $"{roleBucket}:{name}";
        }

        return rawKey.Length > 255 ? rawKey.Substring(0, 255) : rawKey;
    }

    [HttpGet("stats")]
    public async Task<IActionResult> GetCommunicationStats()
    {
        int totalAnnouncements = 12;
        int activeCirculars = 8;
        int scheduledMeetings = 0;
        int activeNoticeBoard = 15;

        try
        {
            var circCount = await _context.Circulars.AsNoTracking().CountAsync();
            if (circCount > 0) totalAnnouncements = circCount;

            var meetCount = await _context.Meetings.AsNoTracking().CountAsync();
            if (meetCount > 0) scheduledMeetings = meetCount;
        }
        catch { }

        return Ok(new
        {
            success = true,
            data = new
            {
                totalAnnouncements,
                activeCirculars,
                scheduledMeetings,
                activeNoticeBoard
            }
        });
    }

    // =========================================================
    // 1. DROPDOWN OPTIONS & LOOKUPS
    // =========================================================

    [HttpGet("options")]
    public IActionResult GetCommunicationOptions()
    {
        return Ok(new
        {
            success = true,
            data = new
            {
                audiences = new[] { "All Audiences", "Individual Meeting", "Group Meeting", "Parent", "Staff", "Student" },
                modes = new[] { "All Modes", "In-Person", "Online", "Hybrid" },
                statuses = new[] { "All Statuses", "SCHEDULED", "DRAFT", "COMPLETED", "CANCELLED" },
                participantTypes = new[] { "Parent", "Staff", "Student" },
                notificationCategories = new[] { "All", "SPORTS", "ACADEMIC", "ASSEMBLY", "URGENT", "EXAM", "HOLIDAY", "GENERAL" }
            }
        });
    }

    [HttpGet("participants/lookup")]
    public async Task<IActionResult> LookupParticipants([FromQuery] string? search)
    {
        var students = await _context.Admissions.AsNoTracking().Take(50).ToListAsync();
        var staffList = await _context.Staff.AsNoTracking().Take(50).ToListAsync();

        var list = new List<ParticipantLookupDto>();

        foreach (var s in students)
        {
            var pId = (int)s.AdmissionId;
            var sName = s.StudentName ?? "Student";
            list.Add(new ParticipantLookupDto
            {
                ParticipantId = pId,
                ParticipantName = $"{s.FatherName ?? "Parent"} (Parent of {sName})",
                ParticipantType = "Parent",
                Phone = s.FatherMobile ?? string.Empty,
                StudentName = sName,
                AdmissionNo = s.ApplicationNo ?? $"ADM-{s.AdmissionId}",
                ClassName = $"Class-{s.SectionLetter ?? "A"}"
            });
        }

        foreach (var st in staffList)
        {
            list.Add(new ParticipantLookupDto
            {
                ParticipantId = st.StaffId,
                ParticipantName = $"{st.FirstName} {st.LastName}",
                ParticipantType = "Staff",
                Phone = st.Phone ?? string.Empty,
                StudentName = "N/A",
                AdmissionNo = st.EmployeeId ?? $"STAFF-{st.StaffId}",
                ClassName = st.Department ?? "Faculty"
            });
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string s = search.ToLower().Trim();
            list = list.Where(p => p.ParticipantName.ToLower().Contains(s) ||
                                  p.StudentName.ToLower().Contains(s) ||
                                  p.AdmissionNo.ToLower().Contains(s) ||
                                  p.Phone.Contains(s)).ToList();
        }

        return Ok(new { success = true, data = list });
    }

    // =========================================================
    // 2. BROADCAST NOTIFICATIONS (CIRCULARS) — DIRECT DATABASE CRUD
    // =========================================================

    internal static bool IsIndividualAppointmentCircular(Circular c)
    {
        return string.Equals(c.Category?.Trim(), "HEALTH", StringComparison.OrdinalIgnoreCase) &&
               (c.Title?.Trim().StartsWith("Doctor Appointment", StringComparison.OrdinalIgnoreCase) ?? false);
    }

    internal static async Task<IQueryable<Meeting>> ApplyMeetingVisibilityScopeAsync(
        AppDbContext db,
        ClaimsPrincipal user,
        IQueryable<Meeting> query)
    {
        var userRole = (user.FindFirst(ClaimTypes.Role)?.Value ?? user.FindFirst("role")?.Value ?? string.Empty).Trim();
        var userName = (user.FindFirst(ClaimTypes.Name)?.Value ?? user.FindFirst("name")?.Value ?? string.Empty).Trim();
        var userId = (user.FindFirst(ClaimTypes.NameIdentifier)?.Value
            ?? user.FindFirst("sub")?.Value
            ?? user.FindFirst("id")?.Value
            ?? user.FindFirst("UserId")?.Value
            ?? string.Empty).Trim();
        var userEmail = (user.FindFirst(ClaimTypes.Email)?.Value ?? user.FindFirst("email")?.Value ?? string.Empty).Trim();

        var isAdminOrPrincipal = string.Equals(userRole, "Admin", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(userRole, "Super Admin", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(userRole, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(userRole, "CompanyAdmin", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(userRole, "Company Admin", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(userRole, "Principal", StringComparison.OrdinalIgnoreCase) ||
                                 user.IsInRole("Admin") || user.IsInRole("SuperAdmin") || user.IsInRole("Principal");

        if (isAdminOrPrincipal)
            return query;

        var isStudent = string.Equals(userRole, "Student", StringComparison.OrdinalIgnoreCase) || user.IsInRole("Student");
        var isParent = string.Equals(userRole, "Parent", StringComparison.OrdinalIgnoreCase) ||
                       string.Equals(userRole, "Parent / Guardian", StringComparison.OrdinalIgnoreCase) ||
                       user.IsInRole("Parent");
        var isDoctor = string.Equals(userRole, "Doctor", StringComparison.OrdinalIgnoreCase) || user.IsInRole("Doctor");

        if (isDoctor)
        {
            var docName = userName;
            if (string.IsNullOrWhiteSpace(docName) && int.TryParse(userId, out var docUid) && docUid > 0)
            {
                docName = await db.Users.AsNoTracking()
                    .Where(u => u.UserId == docUid)
                    .Select(u => u.FullName)
                    .FirstOrDefaultAsync() ?? string.Empty;
            }
            if (string.IsNullOrWhiteSpace(docName) && !string.IsNullOrWhiteSpace(userEmail))
            {
                var em = userEmail.ToLowerInvariant();
                docName = await db.Users.AsNoTracking()
                    .Where(u => u.Email != null && u.Email.ToLower() == em)
                    .Select(u => u.FullName)
                    .FirstOrDefaultAsync() ?? string.Empty;
            }
            if (string.IsNullOrWhiteSpace(docName) && !string.IsNullOrWhiteSpace(userEmail))
            {
                var em = userEmail.ToLowerInvariant();
                docName = await db.Staff.AsNoTracking()
                    .Where(s => s.Email != null && s.Email.ToLower() == em)
                    .Select(s => (s.FirstName + " " + s.LastName).Trim())
                    .FirstOrDefaultAsync() ?? string.Empty;
            }
            var docLower = docName.Trim().ToLowerInvariant();
            if (!string.IsNullOrEmpty(docLower))
            {
                return query.Where(m =>
                    (m.OrganizerName != null && m.OrganizerName.Trim().ToLower() == docLower) ||
                    ((m.Agenda == null || !m.Agenda.Contains("[APPT:")) && (
                        (m.ParticipantName != null && (m.ParticipantName.Trim().ToLower() == docLower || m.ParticipantName.Trim().ToLower().StartsWith(docLower + " ("))) ||
                        (m.MeetingTitle != null && m.MeetingTitle.ToLower().Contains(docLower)))));
            }
            return query.Where(m =>
                (m.Agenda == null || !m.Agenda.Contains("[APPT:")) &&
                m.OrganizerRole != null && m.OrganizerRole.ToLower() == "doctor");
        }

        if (isStudent)
        {
            int.TryParse(userId, out int parsedId);
            var student = await db.Students
                .Include(s => s.ClassGrade)
                .AsNoTracking()
                .FirstOrDefaultAsync(s =>
                    (!string.IsNullOrEmpty(userEmail) && s.Email != null && s.Email.ToLower() == userEmail.ToLower()) ||
                    (!string.IsNullOrEmpty(userId) && !string.IsNullOrEmpty(s.AdmissionNumber) && s.AdmissionNumber.ToLower() == userId.ToLower()) ||
                    (!string.IsNullOrEmpty(userName) && s.StudentName.ToLower() == userName.ToLower()) ||
                    (parsedId > 0 && s.StudentId == parsedId));

            var studentNameLower = (student?.StudentName ?? userName).Trim().ToLowerInvariant();
            var studentAdmLower = (student?.AdmissionNumber ?? string.Empty).Trim().ToLowerInvariant();
            var studentClassLower = (student?.ClassGrade?.ClassName ?? string.Empty).Trim().ToLowerInvariant();
            var studentPhone = student?.MobileNumber ?? string.Empty;

            return query.Where(m =>
                (m.Agenda != null && m.Agenda.Contains("[APPT:")
                    ? (m.ParticipantType != "Staff" &&
                       ((!string.IsNullOrEmpty(studentAdmLower) && m.WardAdmissionNo != null && m.WardAdmissionNo.Trim().ToLower() == studentAdmLower) ||
                        (!string.IsNullOrEmpty(studentNameLower) && m.WardStudentName != null && m.WardStudentName.Trim().ToLower() == studentNameLower)))
                    : ((!string.IsNullOrEmpty(studentNameLower) && m.OrganizerName != null && m.OrganizerName.Trim().ToLower() == studentNameLower) ||
                       (!string.IsNullOrEmpty(studentNameLower) && m.ParticipantName != null && (m.ParticipantName.ToLower().Contains(studentNameLower) || (!string.IsNullOrEmpty(studentAdmLower) && m.ParticipantName.ToLower().Contains(studentAdmLower)))) ||
                       (!string.IsNullOrEmpty(studentPhone) && m.ParticipantPhone == studentPhone) ||
                       (!string.IsNullOrEmpty(studentAdmLower) && m.WardAdmissionNo != null && m.WardAdmissionNo.Trim().ToLower() == studentAdmLower) ||
                       (m.MeetingAudience != "Individual Meeting" && (
                           (!string.IsNullOrEmpty(studentClassLower) && m.WardClass != null && m.WardClass.Trim().ToLower() == studentClassLower) ||
                           (m.MeetingAudience != null && (m.MeetingAudience.ToLower().Contains("student") || m.MeetingAudience.ToLower().Contains("group"))))))));
        }

        if (isParent)
        {
            int.TryParse(userId, out int parsedParentUid);
            var parentUser = parsedParentUid > 0
                ? await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == parsedParentUid)
                : null;
            var parentPhone = parentUser?.MobileNumber ?? user.FindFirst(ClaimTypes.MobilePhone)?.Value ?? string.Empty;
            var mappedStudentIds = parsedParentUid > 0
                ? await db.ParentStudentMappings.AsNoTracking()
                    .Where(pm => pm.ParentUserId == parsedParentUid && pm.Status != "Inactive")
                    .Select(pm => pm.StudentId)
                    .ToListAsync()
                : new List<int>();
            var children = await db.Students.AsNoTracking()
                .Where(s => !s.IsDeleted &&
                    (mappedStudentIds.Contains(s.StudentId) ||
                     (!string.IsNullOrEmpty(parentPhone) && (s.FatherMobile == parentPhone || s.MotherMobile == parentPhone || s.MobileNumber == parentPhone)) ||
                     (!string.IsNullOrEmpty(userEmail) && s.Email != null && s.Email.ToLower() == userEmail.ToLower())))
                .Select(s => new { s.StudentName, s.AdmissionNumber })
                .ToListAsync();

            var childNamesLower = children
                .Select(c => (c.StudentName ?? string.Empty).Trim().ToLowerInvariant())
                .Where(n => !string.IsNullOrEmpty(n))
                .Distinct()
                .ToList();
            var childAdmNosLower = children
                .Select(c => (c.AdmissionNumber ?? string.Empty).Trim().ToLowerInvariant())
                .Where(a => !string.IsNullOrEmpty(a))
                .Distinct()
                .ToList();
            var parentNameLower = userName.ToLowerInvariant();

            return query.Where(m =>
                (m.Agenda != null && m.Agenda.Contains("[APPT:")
                    ? (m.ParticipantType != "Staff" &&
                       ((childAdmNosLower.Count > 0 && m.WardAdmissionNo != null && childAdmNosLower.Contains(m.WardAdmissionNo.Trim().ToLower())) ||
                        (childNamesLower.Count > 0 && m.WardStudentName != null && childNamesLower.Contains(m.WardStudentName.Trim().ToLower()))))
                    : ((!string.IsNullOrEmpty(parentNameLower) && m.OrganizerName != null && m.OrganizerName.Trim().ToLower() == parentNameLower) ||
                       (!string.IsNullOrEmpty(parentNameLower) && m.ParticipantName != null && m.ParticipantName.ToLower().Contains(parentNameLower)) ||
                       (!string.IsNullOrEmpty(parentPhone) && m.ParticipantPhone == parentPhone) ||
                       (childNamesLower.Count > 0 && m.WardStudentName != null && childNamesLower.Contains(m.WardStudentName.Trim().ToLower())) ||
                       (m.MeetingAudience != null && (m.MeetingAudience.ToLower().Contains("parent") || m.MeetingAudience.ToLower().Contains("ptm") || m.MeetingAudience.ToLower().Contains("group"))))));
        }

        // All other non-admin staff roles (Teacher, HR, Nurse, Librarian, Accountant, Warden, etc.)
        var staffName = userName;
        if (string.IsNullOrWhiteSpace(staffName) && int.TryParse(userId, out var staffUid) && staffUid > 0)
        {
            staffName = await db.Users.AsNoTracking()
                .Where(u => u.UserId == staffUid)
                .Select(u => u.FullName)
                .FirstOrDefaultAsync() ?? string.Empty;
        }
        if (string.IsNullOrWhiteSpace(staffName) && !string.IsNullOrWhiteSpace(userEmail))
        {
            var em = userEmail.ToLowerInvariant();
            staffName = await db.Staff.AsNoTracking()
                .Where(s => s.Email != null && s.Email.ToLower() == em)
                .Select(s => (s.FirstName + " " + s.LastName).Trim())
                .FirstOrDefaultAsync() ?? string.Empty;
        }
        var staffNameLower = staffName.Trim().ToLowerInvariant();

        return query.Where(m =>
            m.Agenda == null || !m.Agenda.Contains("[APPT:") ||
            (!string.IsNullOrEmpty(staffNameLower) && (
                (m.ParticipantType == "Staff" && m.ParticipantName != null && (
                    m.ParticipantName.Trim().ToLower() == staffNameLower ||
                    m.ParticipantName.Trim().ToLower().StartsWith(staffNameLower + " ("))) ||
                (m.OrganizerName != null && m.OrganizerName.Trim().ToLower() == staffNameLower))));
    }

    private static bool IsCircularVisibleToRole(Circular c, string rawRole)
    {
        if (IsIndividualAppointmentCircular(c))
            return false;

        if (string.IsNullOrWhiteSpace(rawRole))
            return true;

        var role = rawRole.Trim().ToLowerInvariant();
        if (role.Contains("admin") || role.Contains("principal") || role.Contains("super"))
            return true;

        var aud = (c.TargetAudience ?? "ALL").Trim().ToUpperInvariant();
        var cat = (c.Category ?? "GENERAL").Trim().ToUpperInvariant();

        if (cat == "FACULTY")
            return role == "hr" || role.Contains("hr ");

        if (aud is "ALL" or "ALL AUDIENCES" or "" or "GENERAL" or "EVERYONE" || cat is "URGENT" or "HOLIDAY")
            return true;

        if (aud.Contains("DOCTOR"))
            return role.Contains("doctor");

        var isStudent = role.Contains("student");
        var isParent = role.Contains("parent");
        var isStaff = !isStudent && !isParent && (
            role.Contains("teacher") || role.Contains("faculty") || role.Contains("staff") ||
            role.Contains("doctor") || role.Contains("nurse") || role.Contains("warden") ||
            role.Contains("librarian") || role.Contains("accountant") || role.Contains("driver") ||
            role.Contains("receptionist") || role.Contains("employee") || role.Contains("hr") ||
            role.Contains("transport") || role.Contains("bus") || role.Contains("sports") ||
            role.Contains("coach") || role.Contains("hod") || role.Contains("canteen") ||
            role.Contains("kitchen") || role.Contains("chef") || role.Contains("cook") ||
            role.Contains("mess"));

        if (cat is "WORKSHOP" or "ASSESSMENT")
            return isStaff;

        if (isStaff)
        {
            if (cat == "HEALTH")
                return role.Contains("doctor") || role.Contains("nurse");
            if (aud is "PARENTS ONLY" or "PARENTS")
                return false;
            return true;
        }

        if (isStudent)
            return aud.Contains("STUDENT") || aud.Contains("ALL");

        if (isParent)
            return aud.Contains("PARENT") || aud.Contains("STUDENT") || aud.Contains("ALL");

        return true;
    }

    [HttpGet("notifications")]
    [HttpGet("circulars")]
    [HttpGet("announcements")]
    public async Task<IActionResult> GetBroadcastNotifications(
        [FromQuery] string? category,
        [FromQuery] string? search)
    {
        var query = _context.Circulars.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(category) && !category.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(c => c.Category != null && c.Category.ToLower().Contains(category.ToLower()));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string s = search.ToLower().Trim();
            query = query.Where(c => c.Title.ToLower().Contains(s) || (c.Content != null && c.Content.ToLower().Contains(s)));
        }

        var callerRole = (User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? Request.Headers["User-Role"].FirstOrDefault()
            ?? string.Empty).Trim();

        var allowedClasses = await ResolveStudentAndParentAllowedClassesAsync();
        var list = await query.OrderByDescending(c => c.IsPinned).ThenByDescending(c => c.CreatedDate).ToListAsync();

        list = list.Where(c => IsCircularVisibleToRole(c, callerRole)).ToList();

        if (allowedClasses != null)
        {
            list = list.Where(c =>
            {
                if (string.IsNullOrWhiteSpace(c.TargetClass) || c.TargetClass.Trim().Equals("ALL", StringComparison.OrdinalIgnoreCase))
                    return true;
                var targets = c.TargetClass.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                return targets.Length == 0 || targets.Any(allowedClasses.Contains);
            }).ToList();
        }

        // Deduplicate any repeated circular items
        var dtos = list
            .GroupBy(c => new
            {
                Title = (c.Title ?? "").Trim().ToLower(),
                Date = c.CreatedDate.Date,
                Target = (c.TargetAudience ?? "").Trim().ToLower(),
                TargetClass = (c.TargetClass ?? "").Trim().ToLower()
            })
            .Select(g => g.First())
            .Select(c => new CircularDto
            {
                CircularId = c.CircularId,
                Title = c.Title,
                Category = c.Category,
                Content = c.Content,
                TargetAudience = c.TargetAudience,
                TargetClass = c.TargetClass,
                CreatedDate = c.CreatedDate.ToString("yyyy-MM-dd"),
                Author = c.Author,
                DeliveredCount = c.DeliveredCount,
                IsPinned = c.IsPinned,
                SmsSent = c.SmsSent,
                EmailSent = c.EmailSent,
                PushDelivered = c.PushDelivered
            }).ToList();

        return Ok(new { success = true, totalCount = dtos.Count, data = dtos });
    }

    [HttpGet("notifications/{id:int}")]
    [HttpGet("circulars/{id:int}")]
    public async Task<IActionResult> GetNotificationById(int id)
    {
        var c = await _context.Circulars.FindAsync(id);
        if (c == null) return NotFound(new { success = false, message = "Notification circular not found." });

        var callerRole = (User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? Request.Headers["User-Role"].FirstOrDefault()
            ?? string.Empty).Trim();
        if (!IsCircularVisibleToRole(c, callerRole))
            return NotFound(new { success = false, message = "Notification circular not found." });

        var dto = new CircularDto
        {
            CircularId = c.CircularId,
            Title = c.Title,
            Category = c.Category,
            Content = c.Content,
            TargetAudience = c.TargetAudience,
            TargetClass = c.TargetClass,
            CreatedDate = c.CreatedDate.ToString("yyyy-MM-dd"),
            Author = c.Author,
            DeliveredCount = c.DeliveredCount,
            IsPinned = c.IsPinned,
            SmsSent = c.SmsSent,
            EmailSent = c.EmailSent,
            PushDelivered = c.PushDelivered
        };

        return Ok(new { success = true, data = dto });
    }

    [HttpPost("notifications")]
    [HttpPost("circulars")]
    [RequirePermission("communication.hub.circulars_emergency.create")]
    public async Task<IActionResult> CreateNotification([FromBody] CircularDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Title) || string.IsNullOrWhiteSpace(dto.Content))
        {
            return BadRequest(new { success = false, message = "Title and Content are mandatory." });
        }

        var entity = new Circular
        {
            Title = dto.Title.Trim(),
            Category = !string.IsNullOrWhiteSpace(dto.Category) ? dto.Category.Trim().ToUpper() : "GENERAL",
            Content = dto.Content.Trim(),
            TargetAudience = !string.IsNullOrWhiteSpace(dto.TargetAudience) ? dto.TargetAudience.Trim().ToUpper() : "ALL",
            TargetClass = !string.IsNullOrWhiteSpace(dto.TargetClass) ? dto.TargetClass.Trim() : null,
            CreatedDate = DateTime.TryParse(dto.CreatedDate, out var dt) ? dt : DateTime.UtcNow,
            Author = dto.Author ?? string.Empty,
            DeliveredCount = dto.DeliveredCount,
            IsPinned = dto.IsPinned,
            SmsSent = dto.SmsSent,
            EmailSent = dto.EmailSent,
            PushDelivered = dto.PushDelivered
        };

        await _context.Circulars.AddAsync(entity);
        await _context.SaveChangesAsync();

        dto.CircularId = entity.CircularId;
        return Ok(new { success = true, message = "Notification broadcasted successfully and saved to database.", data = dto });
    }

    [HttpPost("emergency")]
    [RequirePermission("communication.hub.circulars_emergency.create")]
    public async Task<IActionResult> TriggerEmergencyBroadcast([FromBody] CircularDto dto)
    {
        var entity = new Circular
        {
            Title = dto.Title ?? string.Empty,
            Category = "URGENT",
            Content = dto.Content ?? string.Empty,
            TargetAudience = !string.IsNullOrWhiteSpace(dto.TargetAudience) ? dto.TargetAudience : "ALL",
            CreatedDate = DateTime.UtcNow,
            Author = dto.Author ?? string.Empty,
            DeliveredCount = dto.DeliveredCount,
            IsPinned = true,
            SmsSent = dto.SmsSent,
            EmailSent = dto.EmailSent,
            PushDelivered = dto.PushDelivered
        };

        await _context.Circulars.AddAsync(entity);
        await _context.SaveChangesAsync();

        dto.CircularId = entity.CircularId;
        return Ok(new { success = true, message = "Emergency broadcast dispatched and saved to database.", data = dto });
    }

    [HttpPut("notifications/{id:int}")]
    [HttpPut("circulars/{id:int}")]
    [RequirePermission("communication.hub.circulars_emergency.edit")]
    public async Task<IActionResult> UpdateNotification(int id, [FromBody] CircularDto dto)
    {
        var c = await _context.Circulars.FindAsync(id);
        if (c == null) return NotFound(new { success = false, message = "Notification circular not found." });

        var callerRole = (User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? Request.Headers["User-Role"].FirstOrDefault()
            ?? string.Empty).Trim();
        if (!IsCircularVisibleToRole(c, callerRole))
            return NotFound(new { success = false, message = "Notification circular not found." });

        if (!string.IsNullOrWhiteSpace(dto.Title)) c.Title = dto.Title.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Category)) c.Category = dto.Category.Trim().ToUpper();
        if (!string.IsNullOrWhiteSpace(dto.Content)) c.Content = dto.Content.Trim();
        if (!string.IsNullOrWhiteSpace(dto.TargetAudience)) c.TargetAudience = dto.TargetAudience.Trim().ToUpper();
        if (!string.IsNullOrWhiteSpace(dto.Author)) c.Author = dto.Author.Trim();
        c.IsPinned = dto.IsPinned;
        c.SmsSent = dto.SmsSent;
        c.EmailSent = dto.EmailSent;
        c.PushDelivered = dto.PushDelivered;

        await _context.SaveChangesAsync();

        dto.CircularId = c.CircularId;
        return Ok(new { success = true, message = "Notification updated successfully in database.", data = dto });
    }

    [HttpDelete("notifications/{id:int}")]
    [HttpDelete("circulars/{id:int}")]
    [RequirePermission("communication.hub.circulars_emergency.delete")]
    public async Task<IActionResult> DeleteNotification(int id)
    {
        var c = await _context.Circulars.FindAsync(id);
        if (c != null)
        {
            _context.Circulars.Remove(c);
            await _context.SaveChangesAsync();

            try
            {
                EnsureReadTableCreated();
                var idStr = id.ToString();
                var staleReadStates = await _context.NotificationReadStates
                    .Where(r => r.NotificationId == idStr)
                    .ToListAsync();
                if (staleReadStates.Count > 0)
                {
                    _context.NotificationReadStates.RemoveRange(staleReadStates);
                    await _context.SaveChangesAsync();
                }
            }
            catch { }
        }

        return Ok(new { success = true, message = "Notification deleted successfully from database." });
    }

    [HttpGet("notifications/read-ids")]
    [HttpGet("circulars/read-ids")]
    [HttpGet("announcements/read-ids")]
    public async Task<IActionResult> GetReadNotificationIds()
    {
        EnsureReadTableCreated();
        var userKey = ResolveCurrentUserKey();

        var readIds = await _context.NotificationReadStates
            .AsNoTracking()
            .Where(r => r.UserKey == userKey)
            .Select(r => r.NotificationId)
            .Distinct()
            .ToListAsync();

        return Ok(new { success = true, readIds });
    }

    public class MarkNotificationsReadRequest
    {
        public List<string>? NotificationIds { get; set; }
        public string? NotificationId { get; set; }
    }

    [HttpPost("notifications/mark-read")]
    [HttpPost("circulars/mark-read")]
    [HttpPost("announcements/mark-read")]
    public async Task<IActionResult> MarkNotificationsRead([FromBody] MarkNotificationsReadRequest? request)
    {
        EnsureReadTableCreated();
        var userKey = ResolveCurrentUserKey();

        var requestedIds = new HashSet<string>(StringComparer.Ordinal);
        if (request?.NotificationIds != null)
        {
            foreach (var rawId in request.NotificationIds)
            {
                var clean = (rawId ?? string.Empty).Trim();
                if (!string.IsNullOrEmpty(clean) && clean.Length <= 100)
                {
                    requestedIds.Add(clean);
                }
            }
        }
        if (!string.IsNullOrWhiteSpace(request?.NotificationId))
        {
            var clean = request.NotificationId.Trim();
            if (clean.Length <= 100)
            {
                requestedIds.Add(clean);
            }
        }

        var existingIdsList = await _context.NotificationReadStates
            .AsNoTracking()
            .Where(r => r.UserKey == userKey)
            .Select(r => r.NotificationId)
            .ToListAsync();

        var existingSet = new HashSet<string>(existingIdsList, StringComparer.Ordinal);
        var toInsert = requestedIds.Where(id => !existingSet.Contains(id)).ToList();

        if (toInsert.Count > 0)
        {
            var now = DateTime.UtcNow;
            foreach (var notifId in toInsert)
            {
                _context.NotificationReadStates.Add(new NotificationReadState
                {
                    UserKey = userKey,
                    NotificationId = notifId,
                    ReadAt = now
                });
            }

            try
            {
                await _context.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                // Handle concurrent duplicate insert gracefully
                _context.ChangeTracker.Clear();
                foreach (var notifId in toInsert)
                {
                    var alreadyExists = await _context.NotificationReadStates
                        .AsNoTracking()
                        .AnyAsync(r => r.UserKey == userKey && r.NotificationId == notifId);
                    if (!alreadyExists)
                    {
                        _context.NotificationReadStates.Add(new NotificationReadState
                        {
                            UserKey = userKey,
                            NotificationId = notifId,
                            ReadAt = now
                        });
                        try { await _context.SaveChangesAsync(); } catch { _context.ChangeTracker.Clear(); }
                    }
                }
            }
        }

        var updatedReadIds = await _context.NotificationReadStates
            .AsNoTracking()
            .Where(r => r.UserKey == userKey)
            .Select(r => r.NotificationId)
            .Distinct()
            .ToListAsync();

        return Ok(new
        {
            success = true,
            markedCount = toInsert.Count,
            readIds = updatedReadIds
        });
    }

    // =========================================================
    // 3. MEETINGS & SCHEDULES — DIRECT DATABASE CRUD
    // =========================================================

    [HttpGet("meetings")]
    public async Task<IActionResult> GetMeetings(
        [FromQuery] string? audience,
        [FromQuery] string? mode,
        [FromQuery] string? status,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10)
    {
        var query = _context.Meetings.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(audience) && !audience.Equals("All Audiences", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(m => m.MeetingAudience != null && m.MeetingAudience.ToLower() == audience.ToLower());
        }

        if (!string.IsNullOrWhiteSpace(mode) && !mode.Equals("All Modes", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(m => m.MeetingMode != null && m.MeetingMode.ToLower() == mode.ToLower());
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All Statuses", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(m => m.MeetingStatus != null && m.MeetingStatus.ToLower() == status.ToLower());
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string s = search.ToLower().Trim();
            query = query.Where(m => (m.MeetingTitle != null && m.MeetingTitle.ToLower().Contains(s)) ||
                                     (m.ParticipantName != null && m.ParticipantName.ToLower().Contains(s)) ||
                                     (m.MeetingRoom != null && m.MeetingRoom.ToLower().Contains(s)) ||
                                     (m.Agenda != null && m.Agenda.ToLower().Contains(s)));
        }

        query = await ApplyMeetingVisibilityScopeAsync(_context, User, query);

        var list = await query.OrderByDescending(m => m.CreatedAt).ToListAsync();

        // Do not seed default meetings. Everything should come from the database.

        var items = list.Select(MapToDto).ToList();
        int totalCount = items.Count;
        int currentPage = page > 0 ? page : 1;
        int currentSize = pageSize > 0 ? pageSize : 10;

        var pagedData = items.Skip((currentPage - 1) * currentSize).Take(currentSize).ToList();

        return Ok(new
        {
            success = true,
            totalCount,
            totalEntries = totalCount,
            page = currentPage,
            pageSize = currentSize,
            totalPages = (int)Math.Ceiling((double)totalCount / currentSize),
            data = pagedData
        });
    }

    [HttpGet("meetings/{id:int}")]
    public async Task<IActionResult> GetMeetingById(int id)
    {
        var m = await _context.Meetings.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingId == id);
        if (m == null) return NotFound(new { success = false, message = "Meeting not found." });

        var scopedQuery = await ApplyMeetingVisibilityScopeAsync(
            _context, User, _context.Meetings.AsNoTracking().Where(x => x.MeetingId == id));
        var visible = await scopedQuery.AnyAsync();
        if (!visible) return Forbid();

        return Ok(new { success = true, data = MapToDto(m) });
    }

    [HttpPost("meetings")]
    [RequirePermission("communication.hub.meetings.create")]
    public async Task<IActionResult> ScheduleMeeting([FromBody] MeetingCreateDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.MeetingTitle))
        {
            return BadRequest(new { success = false, message = "Meeting title is mandatory." });
        }

        var userRole = User.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value 
            ?? User.FindFirst("role")?.Value 
            ?? "";
        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? User.FindFirst("id")?.Value
            ?? "";
        var userEmail = User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value ?? "";
        bool isStudent = string.Equals(userRole, "Student", StringComparison.OrdinalIgnoreCase) || User.IsInRole("Student");

        if (isStudent)
        {
            int parsedUserId = 0;
            int.TryParse(userId, out parsedUserId);
            var currentStudent = await _context.Students
                .Include(s => s.ClassGrade)
                .AsNoTracking()
                .FirstOrDefaultAsync(s => 
                    (parsedUserId > 0 && s.StudentId == parsedUserId) ||
                    s.AdmissionNumber.ToLower() == userId.ToLower() ||
                    (!string.IsNullOrEmpty(userEmail) && s.Email != null && s.Email.ToLower() == userEmail.ToLower()));

            var studentClassName = currentStudent?.ClassGrade?.ClassName ?? "";

            bool isTargetStudent = string.Equals(dto.ParticipantType, "Student", StringComparison.OrdinalIgnoreCase);
            bool isTargetTeacher = string.Equals(dto.ParticipantType, "Teaching Staff", StringComparison.OrdinalIgnoreCase) ||
                                  string.Equals(dto.ParticipantType, "Teacher", StringComparison.OrdinalIgnoreCase);

            if (isTargetStudent)
            {
                if (!string.IsNullOrWhiteSpace(dto.WardClass) && !string.IsNullOrWhiteSpace(studentClassName) &&
                    !string.Equals(dto.WardClass.Trim(), studentClassName.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new
                    {
                        success = false,
                        message = $"Access Denied: You can only schedule meetings with students in your enrolled class ({studentClassName})."
                    });
                }
            }
            else if (!isTargetTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    success = false,
                    message = "Access Denied: Students can only schedule meetings with classmates in their enrolled class or with teachers."
                });
            }
        }

        DateTime mDate = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(dto.MeetingDate) && DateTime.TryParse(dto.MeetingDate, out var d))
        {
            mDate = d;
        }

        var isOnlineMode = string.Equals(dto.MeetingMode?.Trim(), "Online", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(dto.MeetingMode?.Trim(), "Online Video Meeting", StringComparison.OrdinalIgnoreCase);

        var meetingUrl = dto.OnlineMeetingUrl?.Trim();
        if (isOnlineMode && string.IsNullOrWhiteSpace(meetingUrl))
        {
            meetingUrl = $"https://meet.jit.si/SMS-Meeting-{Guid.NewGuid().ToString("N")[..8]}";
        }

        var entity = new Meeting
        {
            MeetingAudience = !string.IsNullOrWhiteSpace(dto.MeetingAudience) ? dto.MeetingAudience.Trim() : "Individual Meeting",
            ParticipantType = !string.IsNullOrWhiteSpace(dto.ParticipantType) ? dto.ParticipantType.Trim() : "Parent",
            ParticipantName = dto.ParticipantName?.Trim() ?? string.Empty,
            ParticipantPhone = dto.ParticipantPhone?.Trim() ?? string.Empty,
            WardStudentName = dto.WardStudentName?.Trim(),
            WardAdmissionNo = dto.WardAdmissionNo?.Trim(),
            WardClass = dto.WardClass?.Trim(),
            MeetingTitle = dto.MeetingTitle.Trim(),
            Agenda = dto.Agenda?.Trim(),
            MeetingMode = !string.IsNullOrWhiteSpace(dto.MeetingMode) ? dto.MeetingMode.Trim() : "In-Person",
            Building = dto.Building?.Trim() ?? string.Empty,
            Floor = dto.Floor?.Trim() ?? string.Empty,
            MeetingRoom = dto.MeetingRoom?.Trim() ?? string.Empty,
            RoomCapacity = dto.RoomCapacity > 0 ? dto.RoomCapacity : 0,
            OnlineMeetingUrl = meetingUrl,
            MeetingDate = mDate,
            StartTime = dto.StartTime?.Trim() ?? string.Empty,
            EndTime = dto.EndTime?.Trim() ?? string.Empty,
            MeetingStatus = !string.IsNullOrWhiteSpace(dto.MeetingStatus) ? dto.MeetingStatus.Trim().ToUpper() : "SCHEDULED",
            Priority = !string.IsNullOrWhiteSpace(dto.Priority) ? dto.Priority.Trim() : "Normal",
            AttendancePolicy = dto.AttendancePolicy?.Trim() ?? string.Empty,
            Recurrence = dto.Recurrence?.Trim() ?? string.Empty,
            TotalRecipients = dto.TotalRecipients > 0 ? dto.TotalRecipients : 1,
            OrganizerName = !string.IsNullOrWhiteSpace(dto.OrganizerName) ? dto.OrganizerName.Trim() : (User.FindFirst(System.Security.Claims.ClaimTypes.Name)?.Value ?? "Administrator"),
            OrganizerRole = !string.IsNullOrWhiteSpace(dto.OrganizerRole) ? dto.OrganizerRole.Trim() : (User.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value ?? "Admin"),
            CreatedAt = DateTime.UtcNow
        };

        await _context.Meetings.AddAsync(entity);
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Meeting scheduled successfully and saved to database.",
            data = MapToDto(entity)
        });
    }

    [HttpPut("meetings/{id:int}")]
    [RequirePermission("communication.hub.meetings.edit")]
    public async Task<IActionResult> UpdateMeeting(int id, [FromBody] MeetingCreateDto dto)
    {
        var m = await _context.Meetings.FindAsync(id);
        if (m == null) return NotFound(new { success = false, message = "Meeting not found." });

        if (!string.IsNullOrWhiteSpace(dto.MeetingTitle)) m.MeetingTitle = dto.MeetingTitle.Trim();
        if (!string.IsNullOrWhiteSpace(dto.MeetingAudience)) m.MeetingAudience = dto.MeetingAudience.Trim();
        if (!string.IsNullOrWhiteSpace(dto.ParticipantType)) m.ParticipantType = dto.ParticipantType.Trim();
        if (!string.IsNullOrWhiteSpace(dto.ParticipantName)) m.ParticipantName = dto.ParticipantName.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Agenda)) m.Agenda = dto.Agenda.Trim();
        if (!string.IsNullOrWhiteSpace(dto.MeetingMode)) m.MeetingMode = dto.MeetingMode.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Building)) m.Building = dto.Building.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Floor)) m.Floor = dto.Floor.Trim();
        if (!string.IsNullOrWhiteSpace(dto.MeetingRoom)) m.MeetingRoom = dto.MeetingRoom.Trim();
        if (dto.RoomCapacity > 0) m.RoomCapacity = dto.RoomCapacity;
        if (!string.IsNullOrWhiteSpace(dto.OnlineMeetingUrl)) m.OnlineMeetingUrl = dto.OnlineMeetingUrl.Trim();
        if (!string.IsNullOrWhiteSpace(dto.StartTime)) m.StartTime = dto.StartTime.Trim();
        if (!string.IsNullOrWhiteSpace(dto.EndTime)) m.EndTime = dto.EndTime.Trim();
        if (!string.IsNullOrWhiteSpace(dto.MeetingStatus)) m.MeetingStatus = dto.MeetingStatus.Trim().ToUpper();
        if (!string.IsNullOrWhiteSpace(dto.Priority)) m.Priority = dto.Priority.Trim();
        if (!string.IsNullOrWhiteSpace(dto.AttendancePolicy)) m.AttendancePolicy = dto.AttendancePolicy.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Recurrence)) m.Recurrence = dto.Recurrence.Trim();
        if (dto.TotalRecipients > 0) m.TotalRecipients = dto.TotalRecipients;
        if (!string.IsNullOrWhiteSpace(dto.MeetingDate) && DateTime.TryParse(dto.MeetingDate, out var d)) m.MeetingDate = d;

        await _context.SaveChangesAsync();
        return Ok(new { success = true, message = "Meeting updated successfully in database.", data = MapToDto(m) });
    }

    [HttpDelete("meetings/{id:int}")]
    [RequirePermission("communication.hub.meetings.delete")]
    public async Task<IActionResult> DeleteMeeting(int id)
    {
        var m = await _context.Meetings.FindAsync(id);
        if (m != null)
        {
            _context.Meetings.Remove(m);
            await _context.SaveChangesAsync();
        }

        return Ok(new { success = true, message = "Meeting deleted successfully from database." });
    }

    private static MeetingResponseDto MapToDto(Meeting m) => new()
    {
        MeetingId = m.MeetingId,
        MeetingAudience = m.MeetingAudience ?? "Individual Meeting",
        ParticipantType = m.ParticipantType ?? "Parent",
        ParticipantName = m.ParticipantName ?? "",
        ParticipantPhone = m.ParticipantPhone ?? "",
        WardStudentName = m.WardStudentName ?? "",
        WardAdmissionNo = m.WardAdmissionNo ?? "",
        WardClass = m.WardClass ?? "",
        MeetingTitle = m.MeetingTitle ?? "",
        Agenda = m.Agenda ?? "",
        MeetingMode = m.MeetingMode ?? "In-Person",
        Building = m.Building ?? "",
        Floor = m.Floor ?? "",
        MeetingRoom = m.MeetingRoom ?? "",
        RoomCapacity = m.RoomCapacity,
        OnlineMeetingUrl = m.OnlineMeetingUrl ?? "",
        MeetingDate = m.MeetingDate.ToString("yyyy-MM-dd"),
        StartTime = m.StartTime ?? "",
        EndTime = m.EndTime ?? "",
        MeetingStatus = m.MeetingStatus ?? "SCHEDULED",
        Priority = m.Priority ?? "Normal",
        AttendancePolicy = m.AttendancePolicy ?? "",
        Recurrence = m.Recurrence ?? "",
        TotalRecipients = m.TotalRecipients > 0 ? m.TotalRecipients : 1,
        OrganizerName = m.OrganizerName ?? "Administrator",
        OrganizerRole = m.OrganizerRole ?? "Admin"
    };
}

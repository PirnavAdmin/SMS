namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;

[ApiController]
[Route("api/chat")]
[Authorize]
[Tags("Direct Chat & Messaging Hub")]
public class ChatController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuration;
    private static bool _tableEnsured = false;
    private static readonly object _tableLock = new();

    public ChatController(AppDbContext context, IConfiguration configuration)
    {
        _context = context;
        _configuration = configuration;
        EnsureTableCreated();
    }

    private void EnsureTableCreated()
    {
        if (_tableEnsured) return;
        lock (_tableLock)
        {
            if (_tableEnsured) return;
            try
            {
                _context.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS `direct_chat_messages` (
                        `message_id` int NOT NULL AUTO_INCREMENT,
                        `TenantId` varchar(64) NULL,
                        `sender_id` varchar(100) NOT NULL,
                        `sender_name` varchar(150) NOT NULL,
                        `sender_role` varchar(50) NOT NULL,
                        `sender_class` varchar(50) NULL,
                        `receiver_id` varchar(100) NOT NULL,
                        `receiver_name` varchar(150) NOT NULL,
                        `receiver_role` varchar(50) NOT NULL,
                        `receiver_class` varchar(50) NULL,
                        `message_text` text NOT NULL,
                        `attachment_url` varchar(500) NULL,
                        `attachment_name` varchar(255) NULL,
                        `attachment_type` varchar(100) NULL,
                        `call_type` varchar(30) NULL,
                        `call_meeting_url` varchar(500) NULL,
                        `is_read` tinyint(1) NOT NULL DEFAULT 0,
                        `is_pinned` tinyint(1) NOT NULL DEFAULT 0,
                        `is_starred` tinyint(1) NOT NULL DEFAULT 0,
                        `reactions_json` text NULL,
                        `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        PRIMARY KEY (`message_id`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

                // Upgrade existing direct_chat_messages table if new columns are missing
                var alterColumns = new (string Column, string AlterSql)[]
                {
                    ("is_pinned", "ALTER TABLE `direct_chat_messages` ADD COLUMN `is_pinned` tinyint(1) NOT NULL DEFAULT 0;"),
                    ("is_starred", "ALTER TABLE `direct_chat_messages` ADD COLUMN `is_starred` tinyint(1) NOT NULL DEFAULT 0;"),
                    ("reactions_json", "ALTER TABLE `direct_chat_messages` ADD COLUMN `reactions_json` text NULL;")
                };
                var chatConn = _context.Database.GetDbConnection();
                if (chatConn.State != System.Data.ConnectionState.Open)
                    chatConn.Open();
                foreach (var (colName, alterSql) in alterColumns)
                {
                    try
                    {
                        using var checkCmd = chatConn.CreateCommand();
                        checkCmd.CommandText = "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'direct_chat_messages' AND COLUMN_NAME = @col;";
                        var pCol = checkCmd.CreateParameter(); pCol.ParameterName = "@col"; pCol.Value = colName; checkCmd.Parameters.Add(pCol);
                        var exists = Convert.ToInt32(checkCmd.ExecuteScalar()) > 0;
                        if (!exists)
                        {
                            _context.Database.ExecuteSqlRaw(alterSql);
                        }
                    }
                    catch { }
                }

                _tableEnsured = true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ChatController] Table ensure notice: {ex.Message}");
            }
        }
    }

    // Helper to resolve current authenticated user details
    private (string UserId, string UserName, string UserRole, string UserEmail) GetCurrentUserInfo()
    {
        var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
            ?? User.FindFirst("id")?.Value
            ?? User.FindFirst("sub")?.Value
            ?? User.FindFirst("UserId")?.Value
            ?? Request.Headers["X-User-Id"].FirstOrDefault()
            ?? string.Empty;

        var userName = User.FindFirst(ClaimTypes.Name)?.Value
            ?? User.FindFirst("name")?.Value
            ?? User.FindFirst("unique_name")?.Value
            ?? "User";

        var userRole = Request.Headers["X-User-Role"].FirstOrDefault()
            ?? Request.Headers["User-Role"].FirstOrDefault()
            ?? User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? string.Empty;

        var userEmail = User.FindFirst(ClaimTypes.Email)?.Value
            ?? User.FindFirst("email")?.Value
            ?? string.Empty;

        return (userId, userName, userRole, userEmail);
    }

    // Helper to resolve official Student ID number (e.g. STU-2026-0120) instead of admission number (ADM-2026-0120)
    private static string ResolveStudentIdNumber(string? rollNumber, string? admissionNumber, long studentId)
    {
        if (!string.IsNullOrWhiteSpace(rollNumber) && rollNumber.StartsWith("STU-", StringComparison.OrdinalIgnoreCase))
        {
            return rollNumber.Trim();
        }
        if (!string.IsNullOrWhiteSpace(admissionNumber) && admissionNumber.StartsWith("ADM-", StringComparison.OrdinalIgnoreCase))
        {
            return "STU-" + admissionNumber.Substring(4).Trim();
        }
        if (!string.IsNullOrWhiteSpace(rollNumber))
        {
            return rollNumber.Trim();
        }
        return $"STU-{studentId}";
    }

    // Thread-safe dictionary tracking the latest activity/heartbeat timestamp for users and entity IDs
    private static readonly ConcurrentDictionary<string, DateTime> _onlineHeartbeats =
        new(StringComparer.OrdinalIgnoreCase);

    // Records presence/heartbeat for the caller across all their associated IDs
    private static void RecordPresence(IEnumerable<string>? ids, params string?[] additionalKeys)
    {
        var now = DateTime.UtcNow;
        if (ids != null)
        {
            foreach (var id in ids)
            {
                if (!string.IsNullOrWhiteSpace(id))
                {
                    _onlineHeartbeats[id.Trim()] = now;
                }
            }
        }
        if (additionalKeys != null)
        {
            foreach (var key in additionalKeys)
            {
                if (!string.IsNullOrWhiteSpace(key))
                {
                    _onlineHeartbeats[key.Trim()] = now;
                }
            }
        }
    }

    // Checks if any of the provided identifiers has been active within the last 2 minutes
    private static bool IsEntityOnline(params string?[] keys)
    {
        var threshold = DateTime.UtcNow.AddMinutes(-2);
        foreach (var k in keys)
        {
            if (!string.IsNullOrWhiteSpace(k) &&
                _onlineHeartbeats.TryGetValue(k.Trim(), out var lastSeen) &&
                lastSeen >= threshold)
            {
                return true;
            }
        }
        return false;
    }

    private static bool IsAdminRoleName(string? role) =>
        !string.IsNullOrWhiteSpace(role) &&
        (role.Contains("Admin", StringComparison.OrdinalIgnoreCase) ||
         role.Contains("Principal", StringComparison.OrdinalIgnoreCase));

    private static bool IsParentRoleName(string? role) =>
        !string.IsNullOrWhiteSpace(role) &&
        (role.Contains("Parent", StringComparison.OrdinalIgnoreCase) ||
         role.Contains("Guardian", StringComparison.OrdinalIgnoreCase));

    private static bool IsStudentRoleName(string? role) =>
        string.Equals(role?.Trim(), "Student", StringComparison.OrdinalIgnoreCase);

    private static void AddIfNotBlank(HashSet<string> set, params string?[] values)
    {
        foreach (var v in values)
        {
            if (!string.IsNullOrWhiteSpace(v))
            {
                set.Add(v.Trim());
            }
        }
    }

    private string? GetClaimValue(params string[] claimTypes)
    {
        foreach (var claimType in claimTypes)
        {
            var val = User.FindFirst(claimType)?.Value;
            if (!string.IsNullOrWhiteSpace(val))
            {
                return val.Trim();
            }
        }
        return null;
    }

    // Helper to resolve all known chat message IDs for a target contactId
    private async Task<HashSet<string>> ResolveContactIdsAsync(string contactId)
    {
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(contactId)) return ids;

        var trimmed = contactId.Trim();
        ids.Add(trimmed);

        if (trimmed.StartsWith("ADMIN-", StringComparison.OrdinalIgnoreCase) &&
            int.TryParse(trimmed.Substring(6), out int adminId) && adminId > 0)
        {
            ids.Add(adminId.ToString());
            var admin = await _context.Admins.AsNoTracking().FirstOrDefaultAsync(a => a.AdminId == adminId);
            if (admin != null)
            {
                AddIfNotBlank(ids, admin.Email, admin.MobileNumber);
                var linkedUser = await _context.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u =>
                        (!string.IsNullOrEmpty(admin.Email) && u.Email != null && u.Email.ToLower() == admin.Email.ToLower()) ||
                        (!string.IsNullOrEmpty(admin.MobileNumber) && u.MobileNumber == admin.MobileNumber));
                if (linkedUser != null) ids.Add($"USR-{linkedUser.UserId}");
            }
        }
        else if (trimmed.StartsWith("USR-", StringComparison.OrdinalIgnoreCase) &&
                 int.TryParse(trimmed.Substring(4), out int usrId) && usrId > 0)
        {
            var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == usrId);
            if (user != null)
            {
                AddIfNotBlank(ids, user.Email, user.MobileNumber);
                if (IsAdminRoleName(user.Role))
                {
                    ids.Add(usrId.ToString());
                    var admin = await _context.Admins.AsNoTracking()
                        .FirstOrDefaultAsync(a =>
                            (!string.IsNullOrEmpty(user.Email) && a.Email != null && a.Email.ToLower() == user.Email.ToLower()) ||
                            (!string.IsNullOrEmpty(user.MobileNumber) && a.MobileNumber == user.MobileNumber));
                    if (admin != null)
                    {
                        ids.Add($"ADMIN-{admin.AdminId}");
                        ids.Add(admin.AdminId.ToString());
                    }
                }
                else if (IsStudentRoleName(user.Role))
                {
                    var stu = await _context.Students.AsNoTracking()
                        .FirstOrDefaultAsync(s => !s.IsDeleted &&
                            ((!string.IsNullOrEmpty(user.Email) && s.Email != null && s.Email.ToLower() == user.Email.ToLower()) ||
                             (!string.IsNullOrEmpty(user.MobileNumber) && s.MobileNumber == user.MobileNumber)));
                    if (stu != null)
                    {
                        ids.Add($"STU-{stu.StudentId}");
                        AddIfNotBlank(ids, stu.AdmissionNumber, stu.RollNumber);
                    }
                }
                else
                {
                    var staff = await _context.Staff.AsNoTracking()
                        .FirstOrDefaultAsync(s =>
                            (!string.IsNullOrEmpty(user.Email) && s.Email != null && s.Email.ToLower() == user.Email.ToLower()) ||
                            (!string.IsNullOrEmpty(user.MobileNumber) && s.Phone == user.MobileNumber));
                    if (staff != null)
                    {
                        ids.Add($"TEA-{staff.StaffId}");
                        AddIfNotBlank(ids, staff.EmployeeId, staff.Phone);
                    }
                    var drv = await _context.TransportDrivers.AsNoTracking()
                        .FirstOrDefaultAsync(d => !d.IsDeleted &&
                            ((!string.IsNullOrEmpty(user.Email) && d.Email != null && d.Email.ToLower() == user.Email.ToLower()) ||
                             (!string.IsNullOrEmpty(user.MobileNumber) && d.MobileNumber == user.MobileNumber)));
                    if (drv != null)
                    {
                        ids.Add($"DRV-{drv.DriverId}");
                        AddIfNotBlank(ids, drv.EmployeeId);
                    }
                }
            }
        }
        else if (trimmed.StartsWith("TEA-", StringComparison.OrdinalIgnoreCase) &&
                 int.TryParse(trimmed.Substring(4), out int staffId) && staffId > 0)
        {
            var staff = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == staffId);
            if (staff != null)
            {
                AddIfNotBlank(ids, staff.EmployeeId, staff.Email, staff.Phone);
                var linkedUser = await _context.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u =>
                        (!string.IsNullOrEmpty(staff.Email) && u.Email != null && u.Email.ToLower() == staff.Email.ToLower()) ||
                        (!string.IsNullOrEmpty(staff.Phone) && u.MobileNumber == staff.Phone));
                if (linkedUser != null) ids.Add($"USR-{linkedUser.UserId}");
            }
        }
        else if (trimmed.StartsWith("DRV-", StringComparison.OrdinalIgnoreCase) &&
                 long.TryParse(trimmed.Substring(4), out long driverId) && driverId > 0)
        {
            var drv = await _context.TransportDrivers.AsNoTracking().FirstOrDefaultAsync(d => d.DriverId == driverId);
            if (drv != null)
            {
                AddIfNotBlank(ids, drv.EmployeeId, drv.Email, drv.MobileNumber);
                var linkedUser = await _context.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u =>
                        (!string.IsNullOrEmpty(drv.Email) && u.Email != null && u.Email.ToLower() == drv.Email.ToLower()) ||
                        (!string.IsNullOrEmpty(drv.MobileNumber) && u.MobileNumber == drv.MobileNumber));
                if (linkedUser != null) ids.Add($"USR-{linkedUser.UserId}");
            }
        }
        else if (trimmed.StartsWith("STU-", StringComparison.OrdinalIgnoreCase) &&
                 int.TryParse(trimmed.Substring(4), out int stuId) && stuId > 0)
        {
            var stu = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == stuId);
            if (stu != null)
            {
                AddIfNotBlank(ids, stu.AdmissionNumber, stu.RollNumber, stu.Email, stu.MobileNumber);
                var linkedUser = await _context.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u =>
                        (!string.IsNullOrEmpty(stu.Email) && u.Email != null && u.Email.ToLower() == stu.Email.ToLower()) ||
                        (!string.IsNullOrEmpty(stu.MobileNumber) && u.MobileNumber == stu.MobileNumber));
                if (linkedUser != null) ids.Add($"USR-{linkedUser.UserId}");
            }
        }
        else if (trimmed.StartsWith("ADM-", StringComparison.OrdinalIgnoreCase) &&
                 int.TryParse(trimmed.Substring(4), out int admStuId) && admStuId > 0)
        {
            var adm = await _context.Admissions.AsNoTracking().FirstOrDefaultAsync(a => a.AdmissionId == admStuId);
            if (adm != null)
            {
                AddIfNotBlank(ids, adm.ApplicationNo, adm.RollNo, adm.FatherMobile);
            }
        }
        else if (trimmed.StartsWith("PAR-ADM-", StringComparison.OrdinalIgnoreCase) &&
                 int.TryParse(trimmed.Substring(8), out int parAdmId) && parAdmId > 0)
        {
            var adm = await _context.Admissions.AsNoTracking().FirstOrDefaultAsync(a => a.AdmissionId == parAdmId);
            if (adm != null)
            {
                AddIfNotBlank(ids, adm.FatherMobile);
                if (!string.IsNullOrEmpty(adm.FatherMobile))
                {
                    var linkedUser = await _context.Users.AsNoTracking()
                        .FirstOrDefaultAsync(u => u.MobileNumber == adm.FatherMobile);
                    if (linkedUser != null) ids.Add($"USR-{linkedUser.UserId}");
                }
            }
        }
        else if (trimmed.StartsWith("PAR-", StringComparison.OrdinalIgnoreCase) &&
                 int.TryParse(trimmed.Substring(4), out int parStuId) && parStuId > 0)
        {
            var mappings = await _context.ParentStudentMappings.AsNoTracking()
                .Where(m => m.StudentId == parStuId)
                .Select(m => m.ParentUserId)
                .ToListAsync();
            foreach (var pUid in mappings)
            {
                ids.Add($"USR-{pUid}");
            }

            var stu = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == parStuId);
            if (stu != null)
            {
                AddIfNotBlank(ids, stu.FatherMobile, stu.MotherMobile);
                var phones = new[] { stu.FatherMobile, stu.MotherMobile }
                    .Where(p => !string.IsNullOrWhiteSpace(p))
                    .Distinct()
                    .ToList();
                if (phones.Any())
                {
                    var linkedParents = await _context.Users.AsNoTracking()
                        .Where(u => u.MobileNumber != null && phones.Contains(u.MobileNumber))
                        .Select(u => u.UserId)
                        .ToListAsync();
                    foreach (var pUid in linkedParents)
                    {
                        ids.Add($"USR-{pUid}");
                    }
                }
            }
        }

        return ids;
    }

    private static HashSet<string> ExtractUniqueCallIdentityKeys(IEnumerable<string> ids, string? effectiveId)
    {
        var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrWhiteSpace(effectiveId))
        {
            keys.Add(effectiveId.Trim());
        }
        foreach (var raw in ids)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            var val = raw.Trim();
            // Only use strongly-typed prefixed IDs or email addresses for caller exclusion so
            // bare numeric DB PKs ("1", "6") or shared family phone numbers never collide.
            if (val.Contains('@') ||
                val.StartsWith("ADMIN-", StringComparison.OrdinalIgnoreCase) ||
                val.StartsWith("USR-", StringComparison.OrdinalIgnoreCase) ||
                val.StartsWith("TEA-", StringComparison.OrdinalIgnoreCase) ||
                val.StartsWith("STU-", StringComparison.OrdinalIgnoreCase) ||
                val.StartsWith("PAR-", StringComparison.OrdinalIgnoreCase) ||
                val.StartsWith("DRV-", StringComparison.OrdinalIgnoreCase) ||
                val.StartsWith("ADM-", StringComparison.OrdinalIgnoreCase))
            {
                keys.Add(val);
            }
        }
        return keys;
    }

    // Thread-safe dictionary tracking active direct WebRTC calls
    private sealed class DirectCallSession
    {
        public string CallId { get; init; } = string.Empty;
        public string CallerId { get; init; } = string.Empty;
        public string CallerName { get; init; } = string.Empty;
        public string CallerRole { get; init; } = string.Empty;
        public string? SenderClass { get; init; }
        public HashSet<string> CallerIds { get; init; } = new(StringComparer.OrdinalIgnoreCase);
        public string CalleeId { get; init; } = string.Empty;
        public string CalleeName { get; init; } = string.Empty;
        public string CalleeRole { get; init; } = string.Empty;
        public HashSet<string> CalleeIds { get; init; } = new(StringComparer.OrdinalIgnoreCase);
        public string CallType { get; init; } = "audio";
        public string Status { get; set; } = "ringing"; // "ringing" | "accepted" | "declined" | "ended"
        public string? OfferSdp { get; set; }
        public string? AnswerSdp { get; set; }
        public List<string> CallerIceCandidates { get; } = new();
        public List<string> CalleeIceCandidates { get; } = new();
        public int? ChatMessageId { get; set; }
        public bool CallLogSaved { get; set; }
        public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
        public DateTime? AcceptedAt { get; set; }
        public DateTime? EndedAt { get; set; }
        public object SyncRoot { get; } = new();
    }

    private static readonly ConcurrentDictionary<string, DirectCallSession> _callSessions =
        new(StringComparer.OrdinalIgnoreCase);

    private static void PruneExpiredCallSessions()
    {
        var now = DateTime.UtcNow;
        foreach (var kvp in _callSessions)
        {
            var s = kvp.Value;
            bool staleRinging = s.Status == "ringing" && (now - s.CreatedAt).TotalSeconds > 65;
            bool staleFinished = s.Status != "ringing" && (now - (s.EndedAt ?? s.CreatedAt)).TotalMinutes > 10;
            if (staleRinging || staleFinished)
            {
                _callSessions.TryRemove(kvp.Key, out _);
            }
        }
    }

    // Helper to deeply resolve caller identity, database records, and all matching IDs
    private async Task<(string UserId, string UserName, string UserRole, string UserEmail, Staff? StaffUser, Student? StudentUser, HashSet<string> MyIds, string EffectiveId)> ResolveCurrentEntityAsync()
    {
        var (userId, userName, userRole, userEmail) = GetCurrentUserInfo();
        int.TryParse(userId, out int parsedUserId);

        var userPhone = GetClaimValue(ClaimTypes.MobilePhone, "phone", "mobile", "MobileNumber");
        var claimStaffId = GetClaimValue("StaffId", "staff_id");
        var claimEmployeeId = GetClaimValue("EmployeeId", "employee_id");
        var claimStudentId = GetClaimValue("StudentId", "student_id");
        var claimAdmissionNo = GetClaimValue("AdmissionNumber", "admissionNumber");

        var myIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        AddIfNotBlank(myIds, userEmail, userPhone);

        bool isAdmin = IsAdminRoleName(userRole) || User.IsInRole("Admin") || User.IsInRole("SuperAdmin") || User.IsInRole("Principal");
        bool isParent = !isAdmin && (IsParentRoleName(userRole) || User.IsInRole("Parent"));
        bool isExplicitStudent = !isAdmin && !isParent && (IsStudentRoleName(userRole) || User.IsInRole("Student"));
        bool isDriverRole = !isAdmin && !isParent && !isExplicitStudent &&
                            (userRole.Contains("Driver", StringComparison.OrdinalIgnoreCase) || User.IsInRole("Driver"));

        // 1. ADMIN / SUPERADMIN / PRINCIPAL RESOLUTION (must run before StaffId==parsedUserId checks)
        if (isAdmin)
        {
            Admin? adminUser = null;
            if (!string.IsNullOrEmpty(userEmail))
            {
                adminUser = await _context.Admins.AsNoTracking()
                    .FirstOrDefaultAsync(a => a.Email != null && a.Email.ToLower() == userEmail.ToLower());
            }
            if (adminUser == null && !string.IsNullOrEmpty(userPhone))
            {
                adminUser = await _context.Admins.AsNoTracking()
                    .FirstOrDefaultAsync(a => a.MobileNumber == userPhone);
            }

            User? adminAccountUser = null;
            if (!string.IsNullOrEmpty(userEmail))
            {
                adminAccountUser = await _context.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == userEmail.ToLower());
            }
            else if (parsedUserId > 0)
            {
                adminAccountUser = await _context.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u => u.UserId == parsedUserId && IsAdminRoleName(u.Role));
            }

            if (adminUser == null && parsedUserId > 0 && adminAccountUser == null)
            {
                adminUser = await _context.Admins.AsNoTracking()
                    .FirstOrDefaultAsync(a => a.AdminId == parsedUserId);
            }

            if (adminUser != null)
            {
                var adminEffectiveId = $"ADMIN-{adminUser.AdminId}";
                AddIfNotBlank(myIds, adminEffectiveId, adminUser.AdminId.ToString(), adminUser.Email, adminUser.MobileNumber, userId);
                if (adminAccountUser != null) AddIfNotBlank(myIds, $"USR-{adminAccountUser.UserId}");
                var resolvedAdminName = !string.IsNullOrWhiteSpace(adminUser.FullName) ? adminUser.FullName : userName;
                return (userId, resolvedAdminName, "admin", adminUser.Email ?? userEmail, null, null, myIds, adminEffectiveId);
            }

            // Principal/Admin logging in via Staff or Users table
            Staff? adminStaff = null;
            if (int.TryParse(claimStaffId, out int cAdminStaffId) && cAdminStaffId > 0)
            {
                adminStaff = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == cAdminStaffId);
            }
            if (adminStaff == null && !string.IsNullOrEmpty(userEmail))
            {
                adminStaff = await _context.Staff.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Email != null && s.Email.ToLower() == userEmail.ToLower());
            }
            if (adminStaff != null && adminAccountUser == null)
            {
                var staffEffectiveId = $"TEA-{adminStaff.StaffId}";
                AddIfNotBlank(myIds, staffEffectiveId, adminStaff.EmployeeId, adminStaff.Phone, adminStaff.Email, userId);
                var sName = $"{adminStaff.FirstName} {adminStaff.LastName}".Trim();
                return (userId, !string.IsNullOrWhiteSpace(sName) ? sName : userName, "admin", adminStaff.Email ?? userEmail, adminStaff, null, myIds, staffEffectiveId);
            }

            var fallbackUserId = adminAccountUser != null ? $"USR-{adminAccountUser.UserId}" : (parsedUserId > 0 ? $"ADMIN-{userId}" : userId);
            AddIfNotBlank(myIds, fallbackUserId, userId, adminAccountUser?.Email, adminAccountUser?.MobileNumber);
            var fallbackName = !string.IsNullOrWhiteSpace(adminAccountUser?.FullName) ? adminAccountUser.FullName : userName;
            return (userId, fallbackName, "admin", adminAccountUser?.Email ?? userEmail, null, null, myIds, fallbackUserId);
        }

        // Lookup Users record if caller authenticated via Users table (Student/Parent/Teacher/Staff)
        User? callerUser = null;
        if (!string.IsNullOrEmpty(userEmail))
        {
            callerUser = await _context.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == userEmail.ToLower());
        }
        if (callerUser == null && parsedUserId > 0)
        {
            callerUser = await _context.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.UserId == parsedUserId &&
                    (string.IsNullOrEmpty(userRole) || (u.Role != null && u.Role.ToLower() == userRole.ToLower())));
        }

        var effectiveEmail = !string.IsNullOrEmpty(userEmail) ? userEmail : (callerUser?.Email ?? string.Empty);
        var effectivePhone = !string.IsNullOrEmpty(userPhone) ? userPhone : callerUser?.MobileNumber;
        var effectiveName = (!string.IsNullOrEmpty(userName) && userName != "User") ? userName : (callerUser?.FullName ?? "User");
        AddIfNotBlank(myIds, effectiveEmail, effectivePhone, callerUser != null ? $"USR-{callerUser.UserId}" : null);

        // 2. PARENT RESOLUTION (collect all child PAR-{StudentId} and PAR-ADM-{AdmissionId} aliases)
        if (isParent)
        {
            var parentChildIds = new List<string>();
            int parentUserLookupId = callerUser?.UserId ?? parsedUserId;
            if (parentUserLookupId > 0)
            {
                var mappedStuIds = await _context.ParentStudentMappings.AsNoTracking()
                    .Where(m => m.ParentUserId == parentUserLookupId && m.Status != "Inactive")
                    .Select(m => m.StudentId)
                    .ToListAsync();
                foreach (var sid in mappedStuIds)
                {
                    parentChildIds.Add($"PAR-{sid}");
                }
            }

            if (!string.IsNullOrEmpty(effectivePhone) || !string.IsNullOrEmpty(effectiveEmail))
            {
                var matchingStudents = await _context.Students.AsNoTracking()
                    .Where(s => !s.IsDeleted &&
                        ((!string.IsNullOrEmpty(effectivePhone) && (s.FatherMobile == effectivePhone || s.MotherMobile == effectivePhone || s.MobileNumber == effectivePhone)) ||
                         (!string.IsNullOrEmpty(effectiveEmail) && s.Email != null && s.Email.ToLower() == effectiveEmail.ToLower())))
                    .Select(s => s.StudentId)
                    .ToListAsync();
                foreach (var sid in matchingStudents)
                {
                    var pid = $"PAR-{sid}";
                    if (!parentChildIds.Contains(pid)) parentChildIds.Add(pid);
                }

                if (!string.IsNullOrEmpty(effectivePhone))
                {
                    var matchingAdmissions = await _context.Admissions.AsNoTracking()
                        .Where(a => !a.IsDeleted && a.FatherMobile == effectivePhone)
                        .Select(a => a.AdmissionId)
                        .ToListAsync();
                    foreach (var aid in matchingAdmissions)
                    {
                        var paid = $"PAR-ADM-{aid}";
                        if (!parentChildIds.Contains(paid)) parentChildIds.Add(paid);
                    }
                }
            }

            foreach (var pid in parentChildIds) myIds.Add(pid);
            string parentEffectiveId = parentChildIds.FirstOrDefault() ?? (callerUser != null ? $"USR-{callerUser.UserId}" : userId);
            AddIfNotBlank(myIds, parentEffectiveId);
            return (userId, effectiveName, "parent", effectiveEmail, null, null, myIds, parentEffectiveId);
        }

        // 3. STUDENT RESOLUTION
        if (isExplicitStudent)
        {
            Student? studentUser = null;
            if (int.TryParse(claimStudentId, out int cStudentId) && cStudentId > 0)
            {
                studentUser = await _context.Students
                    .Include(s => s.ClassGrade).Include(s => s.ClassSection).AsNoTracking()
                    .FirstOrDefaultAsync(s => s.StudentId == cStudentId);
            }
            if (studentUser == null && (!string.IsNullOrEmpty(effectiveEmail) || !string.IsNullOrEmpty(userId) || !string.IsNullOrEmpty(effectivePhone) || (!string.IsNullOrEmpty(effectiveName) && effectiveName != "User")))
            {
                studentUser = await _context.Students
                    .Include(s => s.ClassGrade).Include(s => s.ClassSection).AsNoTracking()
                    .FirstOrDefaultAsync(s =>
                        (!string.IsNullOrEmpty(effectiveEmail) && s.Email != null && s.Email.ToLower() == effectiveEmail.ToLower()) ||
                        (!string.IsNullOrEmpty(claimAdmissionNo) && s.AdmissionNumber.ToLower() == claimAdmissionNo.ToLower()) ||
                        (!string.IsNullOrEmpty(userId) && (s.AdmissionNumber.ToLower() == userId.ToLower() || (s.RollNumber != null && s.RollNumber.ToLower() == userId.ToLower()))) ||
                        (!string.IsNullOrEmpty(effectivePhone) && (s.MobileNumber == effectivePhone || s.FatherMobile == effectivePhone || s.MotherMobile == effectivePhone)) ||
                        (!string.IsNullOrEmpty(effectiveName) && effectiveName != "User" && s.StudentName.ToLower() == effectiveName.ToLower()));
            }
            // Only fall back to StudentId == parsedUserId if the token did not come from Users table
            if (studentUser == null && callerUser == null && parsedUserId > 0)
            {
                studentUser = await _context.Students
                    .Include(s => s.ClassGrade).Include(s => s.ClassSection).AsNoTracking()
                    .FirstOrDefaultAsync(s => s.StudentId == parsedUserId);
            }

            if (studentUser != null)
            {
                var stuEffectiveId = $"STU-{studentUser.StudentId}";
                AddIfNotBlank(myIds, stuEffectiveId, studentUser.AdmissionNumber, studentUser.RollNumber, studentUser.Email, studentUser.MobileNumber);
                return (userId, studentUser.StudentName, "student", studentUser.Email ?? effectiveEmail, null, studentUser, myIds, stuEffectiveId);
            }

            // Fallback: check Admissions table if student hasn't been synced into Students yet
            var admStudent = await _context.Admissions.AsNoTracking()
                .FirstOrDefaultAsync(a => !a.IsDeleted &&
                    ((!string.IsNullOrEmpty(userId) && (a.ApplicationNo == userId || a.RollNo == userId)) ||
                     (!string.IsNullOrEmpty(effectivePhone) && a.FatherMobile == effectivePhone) ||
                     (!string.IsNullOrEmpty(effectiveName) && effectiveName != "User" && a.StudentName != null && a.StudentName.ToLower() == effectiveName.ToLower())));

            if (admStudent != null)
            {
                var admEffectiveId = $"ADM-{admStudent.AdmissionId}";
                AddIfNotBlank(myIds, admEffectiveId, admStudent.ApplicationNo, admStudent.RollNo, admStudent.FatherMobile);
                return (userId, admStudent.StudentName ?? effectiveName, "student", effectiveEmail, null, null, myIds, admEffectiveId);
            }

            var fallbackStuId = callerUser != null ? $"USR-{callerUser.UserId}" : userId;
            AddIfNotBlank(myIds, fallbackStuId);
            return (userId, effectiveName, "student", effectiveEmail, null, null, myIds, fallbackStuId);
        }

        // 4. STAFF / TEACHER / DRIVER / NON-TEACHING STAFF RESOLUTION
        TransportDriver? driverRecord = null;
        if (isDriverRole)
        {
            driverRecord = await _context.TransportDrivers.AsNoTracking()
                .FirstOrDefaultAsync(d => !d.IsDeleted &&
                    ((!string.IsNullOrEmpty(effectiveEmail) && d.Email != null && d.Email.ToLower() == effectiveEmail.ToLower()) ||
                     (!string.IsNullOrEmpty(effectivePhone) && d.MobileNumber == effectivePhone) ||
                     (!string.IsNullOrEmpty(claimEmployeeId) && d.EmployeeId != null && d.EmployeeId.ToLower() == claimEmployeeId.ToLower()) ||
                     (!string.IsNullOrEmpty(userId) && d.EmployeeId != null && d.EmployeeId.ToLower() == userId.ToLower()) ||
                     (!string.IsNullOrEmpty(effectiveName) && effectiveName != "User" && d.DriverName != null && d.DriverName.ToLower() == effectiveName.ToLower()) ||
                     (callerUser == null && parsedUserId > 0 && d.DriverId == parsedUserId)));
        }

        var matchEmpId = claimEmployeeId ?? driverRecord?.EmployeeId ?? userId;
        var matchEmail = !string.IsNullOrEmpty(effectiveEmail) ? effectiveEmail : driverRecord?.Email;
        var matchPhone = !string.IsNullOrEmpty(effectivePhone) ? effectivePhone : driverRecord?.MobileNumber;
        var matchName = (!string.IsNullOrEmpty(effectiveName) && effectiveName != "User") ? effectiveName : driverRecord?.DriverName;

        Staff? staffUser = null;
        if (int.TryParse(claimStaffId, out int cStaffId) && cStaffId > 0)
        {
            staffUser = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == cStaffId);
        }
        if (staffUser == null && (!string.IsNullOrEmpty(matchEmail) || !string.IsNullOrEmpty(matchEmpId) || !string.IsNullOrEmpty(matchPhone) || (!string.IsNullOrEmpty(matchName) && matchName != "User")))
        {
            staffUser = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s =>
                (!string.IsNullOrEmpty(matchEmail) && s.Email != null && s.Email.ToLower() == matchEmail.ToLower()) ||
                (!string.IsNullOrEmpty(matchEmpId) && s.EmployeeId != null && s.EmployeeId.ToLower() == matchEmpId.ToLower()) ||
                (!string.IsNullOrEmpty(matchPhone) && s.Phone != null && s.Phone == matchPhone) ||
                (!string.IsNullOrEmpty(matchName) && matchName != "User" && (s.FirstName + " " + s.LastName).Trim().ToLower() == matchName.ToLower()));
        }
        // Only fall back to StaffId == parsedUserId when token did NOT come from Users/Driver table
        if (staffUser == null && callerUser == null && !isDriverRole && parsedUserId > 0)
        {
            staffUser = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.StaffId == parsedUserId);
        }

        if (staffUser != null)
        {
            var staffEffectiveId = $"TEA-{staffUser.StaffId}";
            AddIfNotBlank(myIds, staffEffectiveId, staffUser.EmployeeId, staffUser.Phone, staffUser.Email, driverRecord != null ? $"DRV-{driverRecord.DriverId}" : null);
            var staffFullName = $"{staffUser.FirstName} {staffUser.LastName}".Trim();
            return (userId, !string.IsNullOrWhiteSpace(staffFullName) ? staffFullName : effectiveName, "teacher", staffUser.Email ?? effectiveEmail, staffUser, null, myIds, staffEffectiveId);
        }

        if (driverRecord != null)
        {
            var drvEffectiveId = $"DRV-{driverRecord.DriverId}";
            AddIfNotBlank(myIds, drvEffectiveId, driverRecord.EmployeeId, driverRecord.Email, driverRecord.MobileNumber);
            return (userId, driverRecord.DriverName ?? effectiveName, "teacher", driverRecord.Email ?? effectiveEmail, null, null, myIds, drvEffectiveId);
        }

        var fallbackEffectiveId = callerUser != null ? $"USR-{callerUser.UserId}" : userId;
        AddIfNotBlank(myIds, fallbackEffectiveId, userId);
        return (userId, effectiveName, string.IsNullOrWhiteSpace(userRole) ? "teacher" : userRole.ToLower(), effectiveEmail, null, null, myIds, fallbackEffectiveId);
    }

    // =========================================================
    // 1. GET CONTACTS
    // Business Rule:
    // "students can message or call to that class students only not everyone and can msg to any teacher"
    // Teachers/Staff/Admins can message all students, parents, and colleagues, and filter by class & staff category.
    // =========================================================
    [HttpGet("contacts")]
    public async Task<IActionResult> GetContacts([FromQuery] string? classFilter = null, [FromQuery] string? staffCategory = null)
    {
        var (userId, userName, userRole, userEmail, staffUser, studentUser, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);
        bool isStudent = studentUser != null || (string.Equals(userRole, "student", StringComparison.OrdinalIgnoreCase) && staffUser == null);

        var contacts = new List<ChatContactDto>();
        var contactAliases = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);

        void RegisterAliases(string contactId, params string?[] aliases)
        {
            if (!contactAliases.TryGetValue(contactId, out var set))
            {
                set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                contactAliases[contactId] = set;
            }
            set.Add(contactId);
            AddIfNotBlank(set, aliases);
        }

        // Load class dictionary for quick lookup of class names by ID
        var classLookup = await _context.Classes.AsNoTracking()
            .ToDictionaryAsync(c => c.ClassId, c => c.ClassName);

        // Load dynamic class list directly from Classes table (ordered by display order or class name)
        var dynamicClasses = await _context.Classes.AsNoTracking()
            .Where(c => c.Status == "Active" || string.IsNullOrEmpty(c.Status))
            .OrderBy(c => c.DisplayOrder)
            .ThenBy(c => c.ClassName)
            .Select(c => c.ClassName)
            .Where(cn => !string.IsNullOrEmpty(cn))
            .Distinct()
            .ToListAsync();

        // Track emails/phones/employeeIds already represented in contacts to prevent duplicates
        var seenStaffKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // 0. ADMINISTRATORS & PRINCIPALS (available to all logins except themselves)
        bool includeAdmins = string.IsNullOrWhiteSpace(staffCategory) ||
                             staffCategory.Equals("all", StringComparison.OrdinalIgnoreCase) ||
                             staffCategory.Contains("Admin", StringComparison.OrdinalIgnoreCase) ||
                             staffCategory.Contains("Non-Teaching", StringComparison.OrdinalIgnoreCase);

        if (includeAdmins)
        {
            var adminList = await _context.Admins.AsNoTracking().Take(50).ToListAsync();
            foreach (var a in adminList)
            {
                var adminContactId = $"ADMIN-{a.AdminId}";
                if (myIds.Contains(adminContactId) ||
                    (!string.IsNullOrEmpty(a.Email) && myIds.Contains(a.Email)) ||
                    (!string.IsNullOrEmpty(a.MobileNumber) && myIds.Contains(a.MobileNumber)))
                {
                    continue;
                }

                AddIfNotBlank(seenStaffKeys, a.Email, a.MobileNumber);
                var adminDisplayName = !string.IsNullOrWhiteSpace(a.FullName) ? a.FullName.Trim() : "School Admin";
                contacts.Add(new ChatContactDto
                {
                    Id = adminContactId,
                    Name = adminDisplayName,
                    Role = "admin",
                    StaffCategory = "Administration",
                    EmployeeId = adminContactId,
                    Department = "Administration",
                    Email = a.Email,
                    Phone = a.MobileNumber,
                    Avatar = a.Avatar,
                    Subject = "Administration",
                    Designation = !string.IsNullOrWhiteSpace(a.Role) ? a.Role : "Administrator",
                    IsOnline = IsEntityOnline(adminContactId, a.AdminId.ToString(), a.Email, a.MobileNumber)
                });
                RegisterAliases(adminContactId, a.AdminId.ToString(), a.Email, a.MobileNumber);
            }

            // Include Admin/Principal accounts from Users table if not already added via Admins table
            var adminUsers = await _context.Users.AsNoTracking()
                .Where(u => u.Role != null &&
                            (u.Role.ToLower().Contains("admin") || u.Role.ToLower().Contains("principal")))
                .Take(50)
                .ToListAsync();

            foreach (var au in adminUsers)
            {
                var usrContactId = $"USR-{au.UserId}";
                if (myIds.Contains(usrContactId) ||
                    (!string.IsNullOrEmpty(au.Email) && (myIds.Contains(au.Email) || seenStaffKeys.Contains(au.Email))) ||
                    (!string.IsNullOrEmpty(au.MobileNumber) && (myIds.Contains(au.MobileNumber) || seenStaffKeys.Contains(au.MobileNumber))))
                {
                    // If this User corresponds to an existing Admin contact by email/phone, register USR-{UserId} alias on that Admin contact
                    var matchedAdmin = contacts.FirstOrDefault(c =>
                        c.Role == "admin" &&
                        ((!string.IsNullOrEmpty(au.Email) && string.Equals(c.Email, au.Email, StringComparison.OrdinalIgnoreCase)) ||
                         (!string.IsNullOrEmpty(au.MobileNumber) && c.Phone == au.MobileNumber)));
                    if (matchedAdmin != null)
                    {
                        RegisterAliases(matchedAdmin.Id, usrContactId, au.UserId.ToString());
                    }
                    continue;
                }

                AddIfNotBlank(seenStaffKeys, au.Email, au.MobileNumber);
                contacts.Add(new ChatContactDto
                {
                    Id = usrContactId,
                    Name = !string.IsNullOrWhiteSpace(au.FullName) ? au.FullName.Trim() : "School Admin",
                    Role = "admin",
                    StaffCategory = "Administration",
                    EmployeeId = usrContactId,
                    Department = "Administration",
                    Email = au.Email,
                    Phone = au.MobileNumber,
                    Avatar = au.Avatar,
                    Subject = "Administration",
                    Designation = !string.IsNullOrWhiteSpace(au.Role) ? au.Role : "Administrator",
                    IsOnline = IsEntityOnline(usrContactId, au.UserId.ToString(), au.Email, au.MobileNumber)
                });
                RegisterAliases(usrContactId, au.UserId.ToString(), au.Email, au.MobileNumber);
            }
        }

        // 1. TEACHERS & STAFF (available to ANY student, parent, or colleague)
        var staffQuery = _context.Staff.AsNoTracking().Where(s => s.IsActive != false);
        var staffList = await staffQuery.Take(250).ToListAsync();
        foreach (var t in staffList)
        {
            var staffContactId = $"TEA-{t.StaffId}";
            // Do not show the current user to themselves
            if (staffUser != null && t.StaffId == staffUser.StaffId) continue;
            if (myIds.Contains(staffContactId) ||
                (!string.IsNullOrEmpty(t.EmployeeId) && myIds.Contains(t.EmployeeId)) ||
                (!string.IsNullOrEmpty(t.Email) && myIds.Contains(t.Email)))
            {
                continue;
            }

            AddIfNotBlank(seenStaffKeys, t.EmployeeId, t.Email, t.Phone, $"{t.FirstName} {t.LastName}".Trim());

            string resolvedStaffCategory = "Teaching Staff";
            if (!string.IsNullOrWhiteSpace(t.EmployeeCategory))
            {
                resolvedStaffCategory = t.EmployeeCategory.Contains("Non-Teaching", StringComparison.OrdinalIgnoreCase)
                    ? "Non-Teaching Staff"
                    : "Teaching Staff";
            }
            else
            {
                var des = (t.Designation ?? "").ToLower();
                var dep = (t.Department ?? "").ToLower();
                var sRole = (t.SystemRole ?? "").ToLower();

                if (des.Contains("account") || des.Contains("librar") || des.Contains("clerk") || 
                    des.Contains("driver") || des.Contains("warden") || des.Contains("peon") || 
                    des.Contains("security") || des.Contains("admin") || des.Contains("reception") ||
                    des.Contains("office") || des.Contains("bus") || des.Contains("nurse") ||
                    dep.Contains("admin") || dep.Contains("account") || dep.Contains("transport") ||
                    dep.Contains("hostel") || dep.Contains("library") ||
                    sRole.Contains("driver") || sRole.Contains("accountant") || sRole.Contains("librarian"))
                {
                    resolvedStaffCategory = "Non-Teaching Staff";
                }
                else
                {
                    resolvedStaffCategory = "Teaching Staff";
                }
            }

            // Optional staffCategory query filter
            if (!string.IsNullOrWhiteSpace(staffCategory) && !staffCategory.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                if (staffCategory.Contains("Non-Teaching", StringComparison.OrdinalIgnoreCase) && resolvedStaffCategory != "Non-Teaching Staff")
                    continue;
                if (!staffCategory.Contains("Non-Teaching", StringComparison.OrdinalIgnoreCase) && resolvedStaffCategory != "Teaching Staff")
                    continue;
            }

            string resolvedEmpId = !string.IsNullOrWhiteSpace(t.EmployeeId)
                ? t.EmployeeId.Trim()
                : (resolvedStaffCategory == "Teaching Staff" ? $"TCH-{t.StaffId}" : $"NTS-{t.StaffId}");

            contacts.Add(new ChatContactDto
            {
                Id = staffContactId,
                Name = $"{t.FirstName} {t.LastName}".Trim(),
                Role = "teacher",
                StaffCategory = resolvedStaffCategory,
                EmployeeId = resolvedEmpId,
                Department = t.Department,
                Email = t.Email,
                Phone = t.Phone,
                Subject = t.PrimarySubject ?? t.Department ?? (resolvedStaffCategory == "Teaching Staff" ? "Academics" : "Administration"),
                Designation = t.Designation ?? (t.SystemRole ?? (resolvedStaffCategory == "Teaching Staff" ? "Faculty Teacher" : "Staff Member")),
                IsOnline = IsEntityOnline(staffContactId, t.EmployeeId, resolvedEmpId, t.Email, t.Phone)
            });
            RegisterAliases(staffContactId, t.EmployeeId, resolvedEmpId, t.Email, t.Phone);
        }

        // 1B. TRANSPORT DRIVERS not already represented in Staff
        if (string.IsNullOrWhiteSpace(staffCategory) ||
            staffCategory.Equals("all", StringComparison.OrdinalIgnoreCase) ||
            staffCategory.Contains("Non-Teaching", StringComparison.OrdinalIgnoreCase))
        {
            var driverList = await _context.TransportDrivers.AsNoTracking()
                .Where(d => !d.IsDeleted && d.Status)
                .Take(100)
                .ToListAsync();

            foreach (var d in driverList)
            {
                var drvContactId = $"DRV-{d.DriverId}";
                if (myIds.Contains(drvContactId) ||
                    (!string.IsNullOrEmpty(d.EmployeeId) && (myIds.Contains(d.EmployeeId) || seenStaffKeys.Contains(d.EmployeeId))) ||
                    (!string.IsNullOrEmpty(d.Email) && (myIds.Contains(d.Email) || seenStaffKeys.Contains(d.Email))) ||
                    (!string.IsNullOrEmpty(d.MobileNumber) && (myIds.Contains(d.MobileNumber) || seenStaffKeys.Contains(d.MobileNumber))) ||
                    (!string.IsNullOrEmpty(d.DriverName) && seenStaffKeys.Contains(d.DriverName.Trim())))
                {
                    continue;
                }

                AddIfNotBlank(seenStaffKeys, d.EmployeeId, d.Email, d.MobileNumber, d.DriverName);
                var drvEmpId = !string.IsNullOrWhiteSpace(d.EmployeeId) ? d.EmployeeId.Trim() : $"DRV-{d.DriverId}";
                contacts.Add(new ChatContactDto
                {
                    Id = drvContactId,
                    Name = !string.IsNullOrWhiteSpace(d.DriverName) ? d.DriverName.Trim() : "Transport Driver",
                    Role = "teacher",
                    StaffCategory = "Non-Teaching Staff",
                    EmployeeId = drvEmpId,
                    Department = "Transport",
                    Email = d.Email,
                    Phone = d.MobileNumber,
                    Subject = "Transport",
                    Designation = "Driver",
                    IsOnline = IsEntityOnline(drvContactId, d.EmployeeId, d.Email, d.MobileNumber)
                });
                RegisterAliases(drvContactId, d.EmployeeId, drvEmpId, d.Email, d.MobileNumber);
            }
        }

        // 2. CLASSMATES FOR STUDENTS
        // STRICT RULE: PARTICULAR CLASS STUDENTS ONLY!
        if (isStudent && studentUser != null)
        {
            int? studentClassId = studentUser.ClassId;
            string? studentClassName = studentUser.ClassGrade?.ClassName ?? 
                (studentClassId.HasValue && classLookup.TryGetValue(studentClassId.Value, out var cn) ? cn : $"Class {studentClassId}");
            string? studentSection = studentUser.ClassSection?.SectionName ?? string.Empty;

            var peersQuery = _context.Students
                .Include(s => s.ClassGrade)
                .Include(s => s.ClassSection)
                .AsNoTracking()
                .Where(s => !s.IsDeleted && s.StudentId != studentUser.StudentId);

            if (studentClassId.HasValue && studentClassId.Value > 0)
            {
                peersQuery = peersQuery.Where(s => s.ClassId == studentClassId.Value);
            }
            else if (!string.IsNullOrEmpty(studentClassName))
            {
                peersQuery = peersQuery.Where(s => s.ClassGrade != null && s.ClassGrade.ClassName == studentClassName);
            }

            var classmates = await peersQuery.Take(100).ToListAsync();
            foreach (var c in classmates)
            {
                var cleanClass = c.ClassGrade?.ClassName ?? studentClassName ?? "Class";
                var cleanSec = c.ClassSection?.SectionName ?? c.RollNumber ?? string.Empty;
                var stuContactId = $"STU-{c.StudentId}";
                contacts.Add(new ChatContactDto
                {
                    Id = stuContactId,
                    Name = c.StudentName,
                    Role = "student",
                    ClassName = cleanClass,
                    Section = cleanSec,
                    AdmissionNo = c.AdmissionNumber,
                    StudentId = ResolveStudentIdNumber(c.RollNumber, c.AdmissionNumber, c.StudentId),
                    RollNo = c.RollNumber,
                    IsOnline = IsEntityOnline(stuContactId, c.AdmissionNumber, c.RollNumber, c.Email, c.MobileNumber)
                });
                RegisterAliases(stuContactId, c.AdmissionNumber, c.RollNumber, c.Email, c.MobileNumber);
            }
        }
        else
        {
            // 3. TEACHER, ADMIN, OR STAFF: FULL ACCESS TO STUDENTS & PARENTS WITH CLASS FILTERING
            var addedAdmissionNos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            var studentsQuery = _context.Students
                .Include(s => s.ClassGrade)
                .Include(s => s.ClassSection)
                .AsNoTracking()
                .Where(s => !s.IsDeleted);

            if (!string.IsNullOrWhiteSpace(classFilter) && !classFilter.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                var cf = classFilter.Trim().ToLower();
                studentsQuery = studentsQuery.Where(s => 
                    (s.ClassGrade != null && s.ClassGrade.ClassName != null && s.ClassGrade.ClassName.ToLower().Contains(cf)) ||
                    (s.ClassId.ToString() == cf));
            }

            // Preload Parent <-> Student mappings & user phone/email lookups so parent USR-{id} senders link cleanly to PAR-{StudentId}
            var parentMapList = await _context.ParentStudentMappings.AsNoTracking()
                .Where(m => m.Status != "Inactive")
                .Select(m => new { m.StudentId, m.ParentUserId })
                .ToListAsync();
            var parentUsersByStudent = parentMapList
                .GroupBy(m => m.StudentId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.ParentUserId).Distinct().ToList());

            var usersLookupList = await _context.Users.AsNoTracking()
                .Where(u => u.MobileNumber != null)
                .Select(u => new { u.UserId, u.MobileNumber })
                .ToListAsync();
            var userIdsByPhone = new Dictionary<string, List<int>>(StringComparer.OrdinalIgnoreCase);
            foreach (var ul in usersLookupList)
            {
                if (!string.IsNullOrWhiteSpace(ul.MobileNumber))
                {
                    var key = ul.MobileNumber.Trim();
                    if (!userIdsByPhone.TryGetValue(key, out var list))
                    {
                        list = new List<int>();
                        userIdsByPhone[key] = list;
                    }
                    list.Add(ul.UserId);
                }
            }

            var studentList = await studentsQuery.Take(250).ToListAsync();
            foreach (var s in studentList)
            {
                var cleanClass = s.ClassGrade?.ClassName ?? (s.ClassId > 0 && classLookup.TryGetValue(s.ClassId, out var cn) ? cn : $"Class {s.ClassId}");
                var cleanSec = s.ClassSection?.SectionName ?? "";
                var stuContactId = $"STU-{s.StudentId}";
                contacts.Add(new ChatContactDto
                {
                    Id = stuContactId,
                    Name = s.StudentName,
                    Role = "student",
                    ClassName = cleanClass,
                    Section = cleanSec,
                    AdmissionNo = s.AdmissionNumber,
                    StudentId = ResolveStudentIdNumber(s.RollNumber, s.AdmissionNumber, s.StudentId),
                    RollNo = s.RollNumber,
                    Phone = s.MobileNumber,
                    Email = s.Email,
                    IsOnline = IsEntityOnline(stuContactId, s.AdmissionNumber, s.RollNumber, s.Email, s.MobileNumber)
                });
                RegisterAliases(stuContactId, s.AdmissionNumber, s.RollNumber, s.Email, s.MobileNumber);

                if (!string.IsNullOrEmpty(s.AdmissionNumber))
                {
                    addedAdmissionNos.Add(s.AdmissionNumber);
                }

                // Add parent contact option
                var parContactId = $"PAR-{s.StudentId}";
                var pName = !string.IsNullOrWhiteSpace(s.FatherName) ? s.FatherName : (!string.IsNullOrWhiteSpace(s.MotherName) ? s.MotherName : $"{s.StudentName}'s Parent");
                contacts.Add(new ChatContactDto
                {
                    Id = parContactId,
                    Name = $"{pName} (Parent of {s.StudentName})",
                    Role = "parent",
                    ClassName = cleanClass,
                    Section = cleanSec,
                    AdmissionNo = s.AdmissionNumber,
                    StudentId = ResolveStudentIdNumber(s.RollNumber, s.AdmissionNumber, s.StudentId),
                    RollNo = s.RollNumber,
                    Phone = s.FatherMobile ?? s.MotherMobile ?? s.MobileNumber,
                    IsOnline = IsEntityOnline(parContactId, s.FatherMobile, s.MotherMobile, s.MobileNumber)
                });
                RegisterAliases(parContactId, s.FatherMobile, s.MotherMobile);
                if (parentUsersByStudent.TryGetValue(s.StudentId, out var mappedParentUids))
                {
                    foreach (var pUid in mappedParentUids)
                    {
                        RegisterAliases(parContactId, $"USR-{pUid}");
                    }
                }
                foreach (var pPhone in new[] { s.FatherMobile, s.MotherMobile })
                {
                    if (!string.IsNullOrWhiteSpace(pPhone) && userIdsByPhone.TryGetValue(pPhone.Trim(), out var phoneUids))
                    {
                        foreach (var pUid in phoneUids)
                        {
                            RegisterAliases(parContactId, $"USR-{pUid}");
                        }
                    }
                }
            }

            // Also include students from Admissions table if not already represented
            var admissionsQuery = _context.Admissions
                .AsNoTracking()
                .Where(a => !a.IsDeleted && (a.Status == "Active" || a.Status == "Enrolled" || a.Status == "Admitted" || a.Status == "Approved"));

            var admissionList = await admissionsQuery.Take(250).ToListAsync();
            foreach (var a in admissionList)
            {
                var admNo = a.ApplicationNo ?? a.RollNo ?? $"ADM-{a.AdmissionId}";
                if (addedAdmissionNos.Contains(admNo)) continue;

                var cleanClass = a.ClassId.HasValue && classLookup.TryGetValue(a.ClassId.Value, out var cName)
                    ? cName
                    : (a.ClassId.HasValue ? $"Class {a.ClassId.Value}" : "General");

                if (!string.IsNullOrWhiteSpace(classFilter) && !classFilter.Equals("all", StringComparison.OrdinalIgnoreCase))
                {
                    var cf = classFilter.Trim().ToLower();
                    if (cleanClass != null && !cleanClass.ToLower().Contains(cf) && a.ClassId?.ToString() != cf)
                    {
                        continue;
                    }
                }

                var admContactId = $"ADM-{a.AdmissionId}";
                var sName = a.StudentName ?? "Student";
                contacts.Add(new ChatContactDto
                {
                    Id = admContactId,
                    Name = sName,
                    Role = "student",
                    ClassName = cleanClass,
                    Section = a.SectionLetter ?? "",
                    AdmissionNo = admNo,
                    StudentId = ResolveStudentIdNumber(a.RollNo, admNo, a.AdmissionId),
                    RollNo = a.RollNo,
                    Phone = a.FatherMobile,
                    IsOnline = IsEntityOnline(admContactId, admNo, a.RollNo, a.FatherMobile)
                });
                RegisterAliases(admContactId, admNo, a.RollNo, a.FatherMobile);

                var parAdmContactId = $"PAR-ADM-{a.AdmissionId}";
                var pName = !string.IsNullOrWhiteSpace(a.FatherName) ? a.FatherName : $"{sName}'s Parent";
                contacts.Add(new ChatContactDto
                {
                    Id = parAdmContactId,
                    Name = $"{pName} (Parent of {sName})",
                    Role = "parent",
                    ClassName = cleanClass,
                    Section = a.SectionLetter ?? "",
                    AdmissionNo = admNo,
                    Phone = a.FatherMobile,
                    IsOnline = IsEntityOnline(parAdmContactId, a.FatherMobile)
                });
                RegisterAliases(parAdmContactId, a.FatherMobile);
                if (!string.IsNullOrWhiteSpace(a.FatherMobile) && userIdsByPhone.TryGetValue(a.FatherMobile.Trim(), out var admPhoneUids))
                {
                    foreach (var pUid in admPhoneUids)
                    {
                        RegisterAliases(parAdmContactId, $"USR-{pUid}");
                    }
                }
            }
        }

        // 4. Populate latest messages, active/recent call activity, and unread counts for each contact
        PruneExpiredCallSessions();
        var myIdsList = myIds.ToList();
        var myCallKeys = ExtractUniqueCallIdentityKeys(myIds, effectiveMyId);
        var myCallSessions = _callSessions.Values
            .Where(s =>
                ExtractUniqueCallIdentityKeys(s.CallerIds, s.CallerId).Overlaps(myCallKeys) ||
                s.CalleeIds.Overlaps(myIds) ||
                string.Equals(s.CalleeId, effectiveMyId, StringComparison.OrdinalIgnoreCase))
            .ToList();

        var messageHistory = await _context.DirectChatMessages
            .AsNoTracking()
            .Where(m => myIdsList.Contains(m.SenderId) || myIdsList.Contains(m.ReceiverId))
            .OrderByDescending(m => m.CreatedAt)
            .ToListAsync();

        foreach (var contact in contacts)
        {
            var aliases = contactAliases.TryGetValue(contact.Id, out var aliasSet)
                ? aliasSet
                : new HashSet<string>(StringComparer.OrdinalIgnoreCase) { contact.Id };

            var lastMsg = messageHistory.FirstOrDefault(m =>
                (aliases.Contains(m.SenderId) && myIds.Contains(m.ReceiverId)) ||
                (aliases.Contains(m.ReceiverId) && myIds.Contains(m.SenderId)));

            if (lastMsg != null)
            {
                var utcCreated = DateTime.SpecifyKind(lastMsg.CreatedAt, DateTimeKind.Utc);
                contact.LastMessage = lastMsg.MessageText;
                contact.LastMessageTime = utcCreated.ToLocalTime().ToString("hh:mm tt");
                contact.LastMessageAt = utcCreated;
                contact.LastActivityAt = utcCreated;
            }

            var contactCallKeys = ExtractUniqueCallIdentityKeys(aliases, contact.Id);
            var latestCall = myCallSessions
                .Where(s =>
                    (ExtractUniqueCallIdentityKeys(s.CallerIds, s.CallerId).Overlaps(contactCallKeys) &&
                     (s.CalleeIds.Overlaps(myIds) || string.Equals(s.CalleeId, effectiveMyId, StringComparison.OrdinalIgnoreCase))) ||
                    (ExtractUniqueCallIdentityKeys(s.CallerIds, s.CallerId).Overlaps(myCallKeys) &&
                     (s.CalleeIds.Overlaps(aliases) || string.Equals(s.CalleeId, contact.Id, StringComparison.OrdinalIgnoreCase))))
                .OrderByDescending(s => s.CreatedAt)
                .FirstOrDefault();

            if (latestCall != null)
            {
                var callUtc = DateTime.SpecifyKind(latestCall.CreatedAt, DateTimeKind.Utc);
                if (!contact.LastActivityAt.HasValue || callUtc > contact.LastActivityAt.Value)
                {
                    contact.LastActivityAt = callUtc;
                    if (string.IsNullOrWhiteSpace(contact.LastMessage))
                    {
                        contact.LastMessage = latestCall.CallType == "audio" ? "Direct voice call" : "Direct video call";
                        contact.LastMessageTime = callUtc.ToLocalTime().ToString("hh:mm tt");
                    }
                }
            }

            contact.UnreadCount = messageHistory.Count(m =>
                aliases.Contains(m.SenderId) &&
                myIds.Contains(m.ReceiverId) &&
                !m.IsRead);

            contact.Aliases = aliases.ToList();
        }

        // Sort contacts dynamically: unread -> most recent chat or call -> online -> alphabetical
        contacts = contacts
            .OrderByDescending(c => c.UnreadCount > 0)
            .ThenByDescending(c => c.LastActivityAt ?? c.LastMessageAt ?? DateTime.MinValue)
            .ThenByDescending(c => c.IsOnline)
            .ThenBy(c => c.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        string? currentClassName = studentUser?.ClassGrade?.ClassName;
        string? currentSection = studentUser?.ClassSection?.SectionName;

        return Ok(new
        {
            success = true,
            currentUser = new
            {
                id = effectiveMyId,
                name = userName,
                role = userRole,
                className = currentClassName,
                section = currentSection
            },
            classes = dynamicClasses,
            data = contacts
        });
    }

    // =========================================================
    // 2. GET MESSAGES BETWEEN CURRENT USER & CONTACT
    // =========================================================
    [HttpGet("messages")]
    public async Task<IActionResult> GetMessages([FromQuery] string contactId)
    {
        if (string.IsNullOrWhiteSpace(contactId))
        {
            return BadRequest(new { success = false, message = "contactId parameter is required." });
        }

        var (userId, userName, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var contactIds = await ResolveContactIdsAsync(contactId);
        var myIdsList = myIds.ToList();
        var contactIdsList = contactIds.ToList();

        bool isContactOnline = IsEntityOnline(contactIds.ToArray());

        var query = _context.DirectChatMessages
            .Where(m =>
                (myIdsList.Contains(m.SenderId) && contactIdsList.Contains(m.ReceiverId)) ||
                (contactIdsList.Contains(m.SenderId) && myIdsList.Contains(m.ReceiverId)));

        var rawList = await query.OrderBy(m => m.CreatedAt).ToListAsync();

        // Mark incoming messages as read
        bool hasUnread = false;
        foreach (var m in rawList)
        {
            if (myIds.Contains(m.ReceiverId) && !m.IsRead)
            {
                m.IsRead = true;
                hasUnread = true;
            }
        }

        if (hasUnread)
        {
            await _context.SaveChangesAsync();
        }

        var dtoList = rawList.Select(m => MapToMessageDto(m, myIds.Contains(m.SenderId))).ToList();

        return Ok(new
        {
            success = true,
            contactId,
            isContactOnline,
            data = dtoList
        });
    }

    private static List<string> ParseReactions(string? reactionsJson)
    {
        if (string.IsNullOrWhiteSpace(reactionsJson)) return new List<string>();
        try
        {
            return JsonSerializer.Deserialize<List<string>>(reactionsJson) ?? new List<string>();
        }
        catch
        {
            return new List<string>();
        }
    }

    private static ChatMessageDto MapToMessageDto(DirectChatMessage m, bool isOutgoing) => new()
    {
        Id = m.MessageId,
        SenderId = m.SenderId,
        SenderName = m.SenderName,
        SenderRole = m.SenderRole,
        SenderClass = m.SenderClass,
        ReceiverId = m.ReceiverId,
        ReceiverName = m.ReceiverName,
        ReceiverRole = m.ReceiverRole,
        ReceiverClass = m.ReceiverClass,
        Text = m.MessageText,
        Timestamp = m.CreatedAt.ToLocalTime().ToString("hh:mm tt"),
        CreatedAt = m.CreatedAt,
        IsRead = m.IsRead,
        AttachmentUrl = m.AttachmentUrl,
        AttachmentName = m.AttachmentName,
        AttachmentType = m.AttachmentType,
        CallType = m.CallType,
        CallMeetingUrl = m.CallMeetingUrl,
        IsOutgoing = isOutgoing,
        IsPinned = m.IsPinned,
        IsStarred = m.IsStarred,
        Reactions = ParseReactions(m.ReactionsJson)
    };

    // =========================================================
    // 3. SEND DIRECT MESSAGE
    // Enforces class boundary rule for students
    // =========================================================
    [HttpPost("messages")]
    public async Task<IActionResult> SendMessage([FromBody] SendMessageDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.ReceiverId))
        {
            return BadRequest(new { success = false, message = "Receiver ID is required." });
        }

        if (string.IsNullOrWhiteSpace(dto.MessageText) && string.IsNullOrWhiteSpace(dto.AttachmentUrl))
        {
            return BadRequest(new { success = false, message = "Message text or attachment is required." });
        }

        var (userId, userName, userRole, userEmail, staffUser, studentUser, myIds, effectiveSenderId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveSenderId, userId, userEmail);
        bool isStudent = studentUser != null;

        string? senderClassName = null;
        int? senderClassId = null;

        if (isStudent && studentUser != null)
        {
            senderClassId = studentUser.ClassId;
            senderClassName = studentUser.ClassGrade?.ClassName ?? $"Class {studentUser.ClassId}";

            // CHECK RECEIVER RULE:
            // "particular class students can message or call to that class students only not everyone and can msg to any teacher"
            bool isReceiverStudent = dto.ReceiverId.StartsWith("STU-", StringComparison.OrdinalIgnoreCase) ||
                                     string.Equals(dto.ReceiverRole, "Student", StringComparison.OrdinalIgnoreCase);

            if (isReceiverStudent)
            {
                string rawId = dto.ReceiverId.Replace("STU-", "", StringComparison.OrdinalIgnoreCase);
                int.TryParse(rawId, out int parsedReceiverId);
                var receiverStudent = await _context.Students
                    .Include(s => s.ClassGrade)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s => (parsedReceiverId > 0 && s.StudentId == parsedReceiverId) || s.AdmissionNumber == rawId);

                if (receiverStudent != null && senderClassId.HasValue && receiverStudent.ClassId != senderClassId.Value)
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new
                    {
                        success = false,
                        message = $"Access Denied: You can only message students in your enrolled class ({senderClassName}). Messaging students from other classes is restricted."
                    });
                }
            }
        }

        var message = new DirectChatMessage
        {
            SenderId = effectiveSenderId,
            SenderName = userName,
            SenderRole = userRole,
            SenderClass = senderClassName,
            ReceiverId = dto.ReceiverId,
            ReceiverName = dto.ReceiverName ?? "User",
            ReceiverRole = dto.ReceiverRole ?? "User",
            MessageText = dto.MessageText?.Trim() ?? string.Empty,
            AttachmentUrl = dto.AttachmentUrl,
            AttachmentName = dto.AttachmentName,
            AttachmentType = dto.AttachmentType,
            CallType = dto.CallType,
            CallMeetingUrl = dto.CallMeetingUrl,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };

        await _context.DirectChatMessages.AddAsync(message);
        await _context.SaveChangesAsync();

        var responseDto = MapToMessageDto(message, true);

        return Ok(new
        {
            success = true,
            message = "Message sent successfully.",
            data = responseDto
        });
    }

    // =========================================================
    // 4. DIRECT IN-APP CALLS (WEBRTC SIGNALING — NO JITSI REDIRECT)
    // Enforces class boundary rule for students
    // =========================================================
    [HttpGet("call/ice-servers")]
    public IActionResult GetIceServers()
    {
        var iceSection = _configuration.GetSection("WebRTC:IceServers");
        var iceServers = new List<object>();

        foreach (var child in iceSection.GetChildren())
        {
            var singleUrl = child["Urls"];
            var urlArray = child.GetSection("Urls").GetChildren()
                .Select(c => c.Value?.Trim())
                .Where(v => !string.IsNullOrEmpty(v))
                .OfType<string>()
                .ToList();

            var urls = !string.IsNullOrWhiteSpace(singleUrl)
                ? new List<string> { singleUrl.Trim() }
                : urlArray;

            if (urls.Count == 0) continue;

            var username = child["Username"];
            var credential = child["Credential"];
            if (!string.IsNullOrWhiteSpace(username) || !string.IsNullOrWhiteSpace(credential))
            {
                iceServers.Add(new { urls, username, credential });
            }
            else
            {
                iceServers.Add(new { urls });
            }
        }

        return Ok(new { success = true, iceServers });
    }

    [HttpPost("call")]
    [HttpPost("call/start")]
    public async Task<IActionResult> InitiateCall([FromBody] InitiateCallDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.ReceiverId))
        {
            return BadRequest(new { success = false, message = "Receiver ID is required to initiate call." });
        }

        PruneExpiredCallSessions();

        var (userId, userName, userRole, userEmail, _, studentUser, myIds, effectiveSenderId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveSenderId, userId, userEmail);
        bool isStudent = studentUser != null;

        string? senderClassName = null;
        int? senderClassId = null;

        if (isStudent && studentUser != null)
        {
            senderClassId = studentUser.ClassId;
            senderClassName = studentUser.ClassGrade?.ClassName ?? $"Class {studentUser.ClassId}";

            bool isReceiverStudent = dto.ReceiverId.StartsWith("STU-", StringComparison.OrdinalIgnoreCase) ||
                                     string.Equals(dto.ReceiverRole, "Student", StringComparison.OrdinalIgnoreCase);

            if (isReceiverStudent)
            {
                string rawId = dto.ReceiverId.Replace("STU-", "", StringComparison.OrdinalIgnoreCase);
                int.TryParse(rawId, out int parsedReceiverId);
                var receiverStudent = await _context.Students
                    .Include(s => s.ClassGrade)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s => (parsedReceiverId > 0 && s.StudentId == parsedReceiverId) || s.AdmissionNumber == rawId);

                if (receiverStudent != null && senderClassId.HasValue && receiverStudent.ClassId != senderClassId.Value)
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new
                    {
                        success = false,
                        message = $"Access Denied: You can only call classmates in your own class ({senderClassName})."
                    });
                }
            }
        }

        bool isVoice = string.Equals(dto.CallType, "audio", StringComparison.OrdinalIgnoreCase) ||
                       string.Equals(dto.CallType, "voice", StringComparison.OrdinalIgnoreCase);
        var normalizedType = isVoice ? "audio" : "video";
        var calleeIds = await ResolveContactIdsAsync(dto.ReceiverId);

        // End any previous active ringing session between this exact caller/callee pair
        var callerUniqueKeys = ExtractUniqueCallIdentityKeys(myIds, effectiveSenderId);
        foreach (var existing in _callSessions.Values)
        {
            if (existing.Status == "ringing" &&
                ExtractUniqueCallIdentityKeys(existing.CallerIds, existing.CallerId).Overlaps(callerUniqueKeys) &&
                existing.CalleeIds.Overlaps(calleeIds))
            {
                lock (existing.SyncRoot)
                {
                    existing.Status = "ended";
                    existing.EndedAt = DateTime.UtcNow;
                }
            }
        }

        // Do NOT create a chat message while the call is still ringing — the callee should receive
        // the real-time incoming call popup instead of an unread "Voice call" chat message.
        // The call log entry (duration / missed / declined) is saved once the call finishes.
        var callId = $"CALL-{Guid.NewGuid():N}";
        var session = new DirectCallSession
        {
            CallId = callId,
            CallerId = effectiveSenderId,
            CallerName = userName,
            CallerRole = userRole,
            SenderClass = senderClassName,
            CallerIds = new HashSet<string>(myIds, StringComparer.OrdinalIgnoreCase),
            CalleeId = dto.ReceiverId,
            CalleeName = dto.ReceiverName ?? "Contact",
            CalleeRole = dto.ReceiverRole ?? "User",
            CalleeIds = calleeIds,
            CallType = normalizedType,
            Status = "ringing",
            OfferSdp = dto.OfferSdp,
            ChatMessageId = null,
            CallLogSaved = false,
            CreatedAt = DateTime.UtcNow
        };

        _callSessions[callId] = session;

        return Ok(new
        {
            success = true,
            callId,
            callType = normalizedType,
            status = session.Status,
            message = "Direct call started.",
            chatMessage = (ChatMessageDto?)null
        });
    }

    [HttpGet("call/incoming")]
    public async Task<IActionResult> GetIncomingCall()
    {
        PruneExpiredCallSessions();

        // Fast zero-DB check when nobody is actively ringing
        if (!_callSessions.Values.Any(c => c.Status == "ringing"))
        {
            return Ok(new { success = true, incomingCall = (object?)null });
        }

        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var myUniqueKeys = ExtractUniqueCallIdentityKeys(myIds, effectiveMyId);
        var ringing = _callSessions.Values
            .Where(c => c.Status == "ringing" &&
                        (string.Equals(c.CalleeId, effectiveMyId, StringComparison.OrdinalIgnoreCase) ||
                         c.CalleeIds.Overlaps(myIds)) &&
                        !string.Equals(c.CallerId, effectiveMyId, StringComparison.OrdinalIgnoreCase) &&
                        !ExtractUniqueCallIdentityKeys(c.CallerIds, c.CallerId).Overlaps(myUniqueKeys))
            .OrderByDescending(c => c.CreatedAt)
            .FirstOrDefault();

        if (ringing == null)
        {
            return Ok(new { success = true, incomingCall = (object?)null });
        }

        return Ok(new
        {
            success = true,
            incomingCall = new
            {
                callId = ringing.CallId,
                callerId = ringing.CallerId,
                callerName = ringing.CallerName,
                callerRole = ringing.CallerRole,
                callType = ringing.CallType,
                status = ringing.Status,
                offerSdp = ringing.OfferSdp,
                createdAt = ringing.CreatedAt
            }
        });
    }

    [HttpGet("call/{callId}")]
    public async Task<IActionResult> GetCallStatus(string callId, [FromQuery] int afterIceIndex = 0)
    {
        PruneExpiredCallSessions();

        if (!_callSessions.TryGetValue(callId, out var session))
        {
            return Ok(new { success = true, callId, status = "ended", iceCandidates = Array.Empty<string>(), totalIceCount = 0 });
        }

        var (_, _, _, _, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        var myUniqueKeys = ExtractUniqueCallIdentityKeys(myIds, effectiveMyId);
        bool isCaller = string.Equals(session.CallerId, effectiveMyId, StringComparison.OrdinalIgnoreCase) ||
                        ExtractUniqueCallIdentityKeys(session.CallerIds, session.CallerId).Overlaps(myUniqueKeys);
        bool isCallee = string.Equals(session.CalleeId, effectiveMyId, StringComparison.OrdinalIgnoreCase) ||
                        session.CalleeIds.Overlaps(myIds);
        if (!isCaller && !isCallee) return Forbid();

        lock (session.SyncRoot)
        {
            var peerCandidates = isCaller ? session.CalleeIceCandidates : session.CallerIceCandidates;
            int safeStart = Math.Max(0, Math.Min(afterIceIndex, peerCandidates.Count));
            var newCandidates = peerCandidates.Skip(safeStart).ToList();

            return Ok(new
            {
                success = true,
                callId = session.CallId,
                status = session.Status,
                callType = session.CallType,
                offerSdp = session.OfferSdp,
                answerSdp = session.AnswerSdp,
                iceCandidates = newCandidates,
                totalIceCount = peerCandidates.Count
            });
        }
    }

    [HttpPost("call/{callId}/signal")]
    public async Task<IActionResult> SendCallSignal(string callId, [FromBody] CallSignalDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Type))
        {
            return BadRequest(new { success = false, message = "Signal type is required." });
        }

        if (!_callSessions.TryGetValue(callId, out var session))
        {
            return Ok(new { success = true, callId, status = "ended" });
        }

        var (_, _, _, _, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        var myUniqueKeys = ExtractUniqueCallIdentityKeys(myIds, effectiveMyId);
        bool isCaller = string.Equals(session.CallerId, effectiveMyId, StringComparison.OrdinalIgnoreCase) ||
                        ExtractUniqueCallIdentityKeys(session.CallerIds, session.CallerId).Overlaps(myUniqueKeys);
        bool isCallee = string.Equals(session.CalleeId, effectiveMyId, StringComparison.OrdinalIgnoreCase) ||
                        session.CalleeIds.Overlaps(myIds);
        if (!isCaller && !isCallee) return Forbid();

        var signalType = dto.Type.Trim().ToLowerInvariant();
        string? updatedLogText = null;
        bool shouldSaveNewCallLog = false;
        bool logAsUnread = false;

        lock (session.SyncRoot)
        {
            switch (signalType)
            {
                case "offer":
                    if (!string.IsNullOrWhiteSpace(dto.Sdp)) session.OfferSdp = dto.Sdp;
                    break;
                case "accept":
                    if (session.Status == "ringing")
                    {
                        session.Status = "accepted";
                        session.AcceptedAt = DateTime.UtcNow;
                    }
                    if (!string.IsNullOrWhiteSpace(dto.Sdp)) session.AnswerSdp = dto.Sdp;
                    break;
                case "answer":
                    if (!string.IsNullOrWhiteSpace(dto.Sdp)) session.AnswerSdp = dto.Sdp;
                    if (session.Status == "ringing")
                    {
                        session.Status = "accepted";
                        session.AcceptedAt ??= DateTime.UtcNow;
                    }
                    break;
                case "ice":
                    if (!string.IsNullOrWhiteSpace(dto.Candidate))
                    {
                        if (isCaller) session.CallerIceCandidates.Add(dto.Candidate);
                        else session.CalleeIceCandidates.Add(dto.Candidate);
                    }
                    break;
                case "decline":
                    session.Status = "declined";
                    session.EndedAt = DateTime.UtcNow;
                    updatedLogText = session.CallType == "audio" ? "Voice call declined" : "Video call declined";
                    if (!session.CallLogSaved)
                    {
                        session.CallLogSaved = true;
                        shouldSaveNewCallLog = true;
                        logAsUnread = false;
                    }
                    break;
                case "end":
                    var wasAccepted = session.Status == "accepted" || session.AcceptedAt.HasValue;
                    session.Status = "ended";
                    session.EndedAt = DateTime.UtcNow;
                    if (wasAccepted)
                    {
                        var secs = dto.DurationSeconds ?? (int)Math.Max(1, (session.EndedAt.Value - (session.AcceptedAt ?? session.CreatedAt)).TotalSeconds);
                        var ts = TimeSpan.FromSeconds(secs);
                        var durLabel = ts.TotalHours >= 1
                            ? $"{(int)ts.TotalHours}:{ts.Minutes:D2}:{ts.Seconds:D2}"
                            : $"{ts.Minutes:D2}:{ts.Seconds:D2}";
                        updatedLogText = session.CallType == "audio"
                            ? $"Voice call • {durLabel}"
                            : $"Video call • {durLabel}";
                        logAsUnread = false;
                    }
                    else
                    {
                        updatedLogText = session.CallType == "audio" ? "Missed voice call" : "Missed video call";
                        logAsUnread = true;
                    }
                    if (!session.CallLogSaved)
                    {
                        session.CallLogSaved = true;
                        shouldSaveNewCallLog = true;
                    }
                    break;
            }
        }

        if (updatedLogText != null)
        {
            if (session.ChatMessageId.HasValue)
            {
                var msg = await _context.DirectChatMessages.FirstOrDefaultAsync(m => m.MessageId == session.ChatMessageId.Value);
                if (msg != null)
                {
                    msg.MessageText = updatedLogText;
                    await _context.SaveChangesAsync();
                }
            }
            else if (shouldSaveNewCallLog)
            {
                var logMsg = new DirectChatMessage
                {
                    SenderId = session.CallerId,
                    SenderName = session.CallerName,
                    SenderRole = session.CallerRole,
                    SenderClass = session.SenderClass,
                    ReceiverId = session.CalleeId,
                    ReceiverName = session.CalleeName,
                    ReceiverRole = session.CalleeRole,
                    MessageText = updatedLogText,
                    CallType = session.CallType,
                    CallMeetingUrl = null,
                    IsRead = !logAsUnread,
                    CreatedAt = DateTime.UtcNow
                };
                await _context.DirectChatMessages.AddAsync(logMsg);
                await _context.SaveChangesAsync();
                session.ChatMessageId = logMsg.MessageId;
            }
        }

        return Ok(new
        {
            success = true,
            callId = session.CallId,
            status = session.Status
        });
    }

    // =========================================================
    // 5. UNREAD MESSAGES COUNT
    // =========================================================
    [HttpGet("unread-count")]
    public async Task<IActionResult> GetUnreadCount()
    {
        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var myIdsList = myIds.ToList();
        var count = await _context.DirectChatMessages
            .CountAsync(m => myIdsList.Contains(m.ReceiverId) && !m.IsRead);

        var unreadMessages = count > 0
            ? await _context.DirectChatMessages
                .AsNoTracking()
                .Where(m => myIdsList.Contains(m.ReceiverId) && !m.IsRead)
                .OrderByDescending(m => m.CreatedAt)
                .Take(100)
                .ToListAsync()
            : new List<DirectChatMessage>();

        var recentMessages = unreadMessages
            .GroupBy(m => m.SenderId, StringComparer.OrdinalIgnoreCase)
            .Select(g =>
            {
                var latest = g.First();
                return new
                {
                    messageId = latest.MessageId,
                    senderId = latest.SenderId,
                    senderName = latest.SenderName,
                    senderRole = latest.SenderRole,
                    text = latest.MessageText,
                    timestamp = latest.CreatedAt.ToLocalTime().ToString("hh:mm tt"),
                    createdAt = latest.CreatedAt,
                    unreadCount = g.Count()
                };
            })
            .OrderByDescending(x => x.createdAt)
            .Take(10)
            .ToList();

        return Ok(new
        {
            success = true,
            unreadCount = count,
            recentMessages
        });
    }

    [HttpPost("mark-all-read")]
    public async Task<IActionResult> MarkAllMessagesRead()
    {
        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var myIdsList = myIds.ToList();
        var unreadMessages = await _context.DirectChatMessages
            .Where(m => myIdsList.Contains(m.ReceiverId) && !m.IsRead)
            .ToListAsync();

        if (unreadMessages.Count > 0)
        {
            foreach (var message in unreadMessages)
            {
                message.IsRead = true;
            }
            await _context.SaveChangesAsync();
        }

        return Ok(new
        {
            success = true,
            markedCount = unreadMessages.Count
        });
    }

    // =========================================================
    // 6. HEARTBEAT / PRESENCE PING
    // =========================================================
    [HttpPost("heartbeat")]
    public async Task<IActionResult> Heartbeat()
    {
        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);
        return Ok(new { success = true });
    }

    // =========================================================
    // 7. DELETE CONVERSATION (CLEAR MESSAGES BETWEEN CALLER & CONTACT)
    // =========================================================
    [HttpDelete("conversation")]
    public async Task<IActionResult> DeleteConversation([FromQuery] string contactId)
    {
        if (string.IsNullOrWhiteSpace(contactId))
        {
            return BadRequest(new { success = false, message = "contactId parameter is required." });
        }

        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var contactIds = await ResolveContactIdsAsync(contactId);
        var myIdsList = myIds.ToList();
        var contactIdsList = contactIds.ToList();

        var messagesToDelete = await _context.DirectChatMessages
            .Where(m =>
                (myIdsList.Contains(m.SenderId) && contactIdsList.Contains(m.ReceiverId)) ||
                (contactIdsList.Contains(m.SenderId) && myIdsList.Contains(m.ReceiverId)))
            .ToListAsync();

        if (messagesToDelete.Any())
        {
            _context.DirectChatMessages.RemoveRange(messagesToDelete);
            await _context.SaveChangesAsync();
        }

        return Ok(new
        {
            success = true,
            contactId,
            deletedCount = messagesToDelete.Count,
            message = "Conversation deleted successfully."
        });
    }

    // =========================================================
    // 8. DELETE SPECIFIC MESSAGES
    // =========================================================
    [HttpDelete("messages")]
    public async Task<IActionResult> DeleteMessages([FromBody] DeleteMessagesDto dto)
    {
        if (dto == null || dto.MessageIds == null || !dto.MessageIds.Any())
        {
            return BadRequest(new { success = false, message = "No message IDs provided." });
        }

        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var myIdsList = myIds.ToList();
        var messagesToDelete = await _context.DirectChatMessages
            .Where(m => dto.MessageIds.Contains(m.MessageId) && (myIdsList.Contains(m.SenderId) || myIdsList.Contains(m.ReceiverId)))
            .ToListAsync();

        if (messagesToDelete.Any())
        {
            _context.DirectChatMessages.RemoveRange(messagesToDelete);
            await _context.SaveChangesAsync();
        }

        return Ok(new
        {
            success = true,
            deletedCount = messagesToDelete.Count,
            message = "Selected messages deleted successfully."
        });
    }

    // =========================================================
    // 9. PIN / STAR / REACT ON A MESSAGE (DB-PERSISTED)
    // =========================================================
    [HttpPost("messages/{messageId:int}/pin")]
    public async Task<IActionResult> TogglePinMessage(int messageId)
    {
        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var msg = await _context.DirectChatMessages.FirstOrDefaultAsync(m => m.MessageId == messageId);
        if (msg == null) return NotFound(new { success = false, message = "Message not found." });
        if (!myIds.Contains(msg.SenderId) && !myIds.Contains(msg.ReceiverId)) return Forbid();

        msg.IsPinned = !msg.IsPinned;
        await _context.SaveChangesAsync();

        return Ok(new { success = true, messageId, isPinned = msg.IsPinned });
    }

    [HttpPost("messages/{messageId:int}/star")]
    public async Task<IActionResult> ToggleStarMessage(int messageId)
    {
        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var msg = await _context.DirectChatMessages.FirstOrDefaultAsync(m => m.MessageId == messageId);
        if (msg == null) return NotFound(new { success = false, message = "Message not found." });
        if (!myIds.Contains(msg.SenderId) && !myIds.Contains(msg.ReceiverId)) return Forbid();

        msg.IsStarred = !msg.IsStarred;
        await _context.SaveChangesAsync();

        return Ok(new { success = true, messageId, isStarred = msg.IsStarred });
    }

    [HttpPost("messages/{messageId:int}/react")]
    public async Task<IActionResult> ToggleReactMessage(int messageId, [FromBody] MessageReactionDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Emoji))
        {
            return BadRequest(new { success = false, message = "Emoji is required." });
        }

        var (userId, _, _, userEmail, _, _, myIds, effectiveMyId) = await ResolveCurrentEntityAsync();
        RecordPresence(myIds, effectiveMyId, userId, userEmail);

        var msg = await _context.DirectChatMessages.FirstOrDefaultAsync(m => m.MessageId == messageId);
        if (msg == null) return NotFound(new { success = false, message = "Message not found." });
        if (!myIds.Contains(msg.SenderId) && !myIds.Contains(msg.ReceiverId)) return Forbid();

        var reactions = ParseReactions(msg.ReactionsJson);
        var emoji = dto.Emoji.Trim();
        if (reactions.Contains(emoji))
        {
            reactions.Remove(emoji);
        }
        else
        {
            reactions.Add(emoji);
        }

        msg.ReactionsJson = JsonSerializer.Serialize(reactions);
        await _context.SaveChangesAsync();

        return Ok(new { success = true, messageId, reactions });
    }
}

using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using SMS.Api.Data;
using SMS.Api.Dtos.Sports;
using SMS.Api.Models;
using SMS.Api.Models.Sports;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Interfaces.Sports;

namespace SMS.Api.Services.Implementations.Sports
{
    /// <summary>
    /// Dispatches multi-channel parent alerts (Email, SMS, and SMS Portal message)
    /// strictly to the injured student's parent/guardian whenever a sports injury incident is saved.
    /// </summary>
    public class SportsIncidentNotificationService : ISportsIncidentNotificationService
    {
        private readonly AppDbContext _context;
        private readonly IEmailNotificationService _emailService;
        private readonly IConfiguration _configuration;
        private readonly ILogger<SportsIncidentNotificationService> _logger;
        private readonly HttpClient _httpClient;

        public SportsIncidentNotificationService(
            AppDbContext context,
            IEmailNotificationService emailService,
            IConfiguration configuration,
            ILogger<SportsIncidentNotificationService> logger,
            HttpClient? httpClient = null)
        {
            _context = context;
            _emailService = emailService;
            _configuration = configuration;
            _logger = logger;
            _httpClient = httpClient ?? new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        }

        public async Task<SportsIncidentNotificationResultDto> NotifyParentAsync(
            SportsIncident incident,
            int? callerUserId,
            string? callerName,
            string? callerRole,
            string? callerEmail)
        {
            var result = new SportsIncidentNotificationResultDto();

            var student = await _context.Students.AsNoTracking()
                .FirstOrDefaultAsync(s => s.StudentId == incident.StudentId && !s.IsDeleted);

            if (student == null)
            {
                result.EmailError = "Student record not found.";
                result.SmsError = "Student record not found.";
                result.PortalError = "Student record not found.";
                return result;
            }

            var className = student.ClassId > 0
                ? await _context.Classes.AsNoTracking()
                    .Where(c => c.ClassId == student.ClassId)
                    .Select(c => c.ClassName)
                    .FirstOrDefaultAsync()
                : null;

            var sectionName = student.SectionId > 0
                ? await _context.ClassSections.AsNoTracking()
                    .Where(sec => sec.SectionId == student.SectionId)
                    .Select(sec => sec.SectionName)
                    .FirstOrDefaultAsync()
                : null;

            var sportName = await _context.Sports.AsNoTracking()
                .Where(s => s.SportId == incident.SportId)
                .Select(s => s.SportName)
                .FirstOrDefaultAsync() ?? "Sports";

            string? sessionOrEventName = null;
            if (incident.EventId.HasValue)
            {
                sessionOrEventName = await _context.SportsEvents.AsNoTracking()
                    .Where(e => e.EventId == incident.EventId.Value)
                    .Select(e => e.EventName)
                    .FirstOrDefaultAsync();
            }
            else if (incident.TimetableId.HasValue)
            {
                var tt = await _context.SportsTimetables.AsNoTracking()
                    .Where(t => t.TimetableId == incident.TimetableId.Value)
                    .Select(t => new { t.DayOfWeek, t.StartTime })
                    .FirstOrDefaultAsync();
                if (tt != null)
                {
                    sessionOrEventName = $"{tt.DayOfWeek} {tt.StartTime}";
                }
            }

            var schoolName = await _context.Schools.AsNoTracking()
                .OrderBy(sc => sc.SchoolId)
                .Select(sc => sc.SchoolName)
                .FirstOrDefaultAsync() ?? "Pirnav Schools";

            // Resolve only the injured student's active parent/guardian mappings
            var parentMappings = await _context.ParentStudentMappings.AsNoTracking()
                .Where(m => m.StudentId == student.StudentId && m.Status != "Inactive")
                .OrderByDescending(m => m.IsPrimaryContact)
                .ToListAsync();

            var orderedParentUserIds = parentMappings
                .Select(m => m.ParentUserId)
                .Distinct()
                .ToList();

            var parentUserLookup = orderedParentUserIds.Count > 0
                ? await _context.Users.AsNoTracking()
                    .Where(u => orderedParentUserIds.Contains(u.UserId))
                    .ToDictionaryAsync(u => u.UserId)
                : new Dictionary<int, User>();

            var admission = !string.IsNullOrWhiteSpace(student.AdmissionNumber)
                ? await _context.Admissions.AsNoTracking()
                    .FirstOrDefaultAsync(a => !a.IsDeleted && a.ApplicationNo == student.AdmissionNumber)
                : null;

            var parentUsers = orderedParentUserIds
                .Where(uid => parentUserLookup.ContainsKey(uid))
                .Select(uid => parentUserLookup[uid])
                .ToList();

            var primaryParentName = parentUsers
                .Select(u => u.FullName)
                .FirstOrDefault(n => !string.IsNullOrWhiteSpace(n))
                ?? (!string.IsNullOrWhiteSpace(student.FatherName) ? student.FatherName
                : !string.IsNullOrWhiteSpace(student.MotherName) ? student.MotherName
                : !string.IsNullOrWhiteSpace(admission?.FatherName) ? admission!.FatherName!
                : "Parent / Guardian");

            var classSection = string.Join(" - ", new[]
            {
                className,
                sectionName
            }.Where(x => !string.IsNullOrWhiteSpace(x)));

            // Resolve parent emails (prefer linked parent user emails; fallback to student contact email if none)
            var parentEmails = parentUsers
                .Select(u => u.Email?.Trim())
                .Where(e => !string.IsNullOrWhiteSpace(e) && e!.Contains('@'))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Select(e => e!)
                .ToList();

            if (parentEmails.Count == 0 && !string.IsNullOrWhiteSpace(student.Email) && student.Email.Contains('@'))
            {
                parentEmails.Add(student.Email.Trim());
            }

            // Resolve parent mobile numbers
            var rawMobiles = parentUsers
                .Select(u => u.MobileNumber)
                .Concat(new[] { student.FatherMobile, student.MotherMobile, admission?.FatherMobile })
                .Where(m => !string.IsNullOrWhiteSpace(m))
                .ToList();

            if (rawMobiles.Count == 0 && !string.IsNullOrWhiteSpace(student.MobileNumber))
            {
                rawMobiles.Add(student.MobileNumber);
            }

            var parentMobiles = rawMobiles
                .Select(NormalizePhoneNumber)
                .Where(m => !string.IsNullOrWhiteSpace(m))
                .Distinct()
                .ToList();

            // 1. Send Email Notification
            if (parentEmails.Count == 0)
            {
                result.EmailError = "No parent email address is registered for this student.";
            }
            else
            {
                var emailErrors = new List<string>();
                foreach (var email in parentEmails)
                {
                    var emailRes = await _emailService.SendSportsIncidentAlertEmailAsync(new SportsIncidentEmailRequest
                    {
                        RecipientEmail = email,
                        ParentName = primaryParentName,
                        StudentName = student.StudentName,
                        AdmissionNumber = student.AdmissionNumber,
                        ClassSection = classSection,
                        SportName = sportName,
                        SessionOrEventName = sessionOrEventName,
                        IncidentCode = incident.IncidentCode,
                        IncidentDateTime = incident.IncidentDateTime,
                        InjuryType = incident.InjuryType,
                        Severity = incident.Severity,
                        InjuryDescription = incident.InjuryDescription,
                        FirstAidProvided = incident.FirstAidProvided,
                        FirstAidDetails = incident.FirstAidDetails,
                        HospitalReferral = incident.HospitalReferral,
                        HospitalDetails = incident.HospitalDetails,
                        RecoveryStatus = incident.RecoveryStatus,
                        FollowUpRemarks = incident.FollowUpRemarks,
                        ReportedBy = incident.ReportedBy,
                        SchoolName = schoolName,
                    });

                    if (emailRes.Success)
                    {
                        result.EmailSent = true;
                        result.EmailRecipients.Add(email);
                    }
                    else if (!string.IsNullOrWhiteSpace(emailRes.ErrorMessage))
                    {
                        emailErrors.Add(emailRes.ErrorMessage);
                    }
                }

                if (!result.EmailSent && emailErrors.Count > 0)
                {
                    result.EmailError = string.Join("; ", emailErrors.Distinct());
                }
            }

            // 2. Send SMS Notification
            if (parentMobiles.Count == 0)
            {
                result.SmsError = "No parent mobile number is registered for this student.";
            }
            else
            {
                var smsMessage = BuildSmsMessage(schoolName, student.StudentName, classSection, sportName, incident);
                var smsErrors = new List<string>();
                foreach (var mobile in parentMobiles)
                {
                    var (sent, error) = await SendSmsAsync(mobile, smsMessage);
                    if (sent)
                    {
                        result.SmsSent = true;
                        result.SmsRecipients.Add(mobile);
                    }
                    else if (!string.IsNullOrWhiteSpace(error))
                    {
                        smsErrors.Add(error);
                    }
                }

                if (!result.SmsSent && smsErrors.Count > 0)
                {
                    result.SmsError = string.Join("; ", smsErrors.Distinct());
                }
            }

            // 3. Send Private SMS Portal Notification (DirectChatMessage scoped to PAR-{StudentId})
            try
            {
                await EnsureDirectChatTableIfRelationalAsync();
                var (senderId, senderName, senderRole) = await ResolveSenderIdentityAsync(callerUserId, callerName, callerRole, callerEmail);
                var receiverId = $"PAR-{student.StudentId}";

                var portalMessageText = BuildPortalAlertMessage(
                    student.StudentName,
                    student.AdmissionNumber,
                    classSection,
                    sportName,
                    sessionOrEventName,
                    incident);

                var chatMsg = new DirectChatMessage
                {
                    SenderId = Truncate(senderId, 100),
                    SenderName = Truncate(senderName, 150),
                    SenderRole = Truncate(senderRole, 50),
                    ReceiverId = Truncate(receiverId, 100),
                    ReceiverName = Truncate($"{primaryParentName} (Parent of {student.StudentName})", 150),
                    ReceiverRole = "Parent",
                    ReceiverClass = string.IsNullOrWhiteSpace(classSection) ? null : Truncate(classSection, 50),
                    MessageText = portalMessageText,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                };

                _context.DirectChatMessages.Add(chatMsg);
                await _context.SaveChangesAsync();

                result.PortalSent = true;
                result.PortalReceiverId = receiverId;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[PORTAL NOTIFY ERROR] Failed to deliver SMS Portal message for incident {IncidentCode}", incident.IncidentCode);
                result.PortalError = ex.Message;
            }

            var deliveredChannels = new List<string>();
            if (result.EmailSent) deliveredChannels.Add($"Email ({string.Join(", ", result.EmailRecipients)})");
            if (result.SmsSent) deliveredChannels.Add($"SMS ({string.Join(", ", result.SmsRecipients)})");
            if (result.PortalSent) deliveredChannels.Add("SMS Portal");

            result.Summary = deliveredChannels.Count > 0
                ? $"Parent notified via {string.Join(", ", deliveredChannels)}."
                : "Incident saved, but parent notifications could not be delivered.";

            return result;
        }

        private async Task<(string SenderId, string SenderName, string SenderRole)> ResolveSenderIdentityAsync(
            int? callerUserId,
            string? callerName,
            string? callerRole,
            string? callerEmail)
        {
            var resolvedName = !string.IsNullOrWhiteSpace(callerName) ? callerName.Trim() : "Sports Department";
            var cleanRole = !string.IsNullOrWhiteSpace(callerRole) ? callerRole.Trim().ToLowerInvariant() : "admin";

            if (cleanRole.Contains("admin") || cleanRole.Contains("principal"))
            {
                Admin? admin = null;
                if (!string.IsNullOrWhiteSpace(callerEmail))
                {
                    admin = await _context.Admins.AsNoTracking()
                        .FirstOrDefaultAsync(a => a.Email != null && a.Email.ToLower() == callerEmail.ToLower());
                }
                if (admin == null && callerUserId.HasValue && callerUserId.Value > 0)
                {
                    admin = await _context.Admins.AsNoTracking().FirstOrDefaultAsync(a => a.AdminId == callerUserId.Value);
                }
                if (admin != null)
                {
                    return ($"ADMIN-{admin.AdminId}", !string.IsNullOrWhiteSpace(admin.FullName) ? admin.FullName : resolvedName, "admin");
                }
                if (callerUserId.HasValue && callerUserId.Value > 0)
                {
                    return ($"USR-{callerUserId.Value}", resolvedName, "admin");
                }
                return ("ADMIN-1", resolvedName, "admin");
            }

            if (!string.IsNullOrWhiteSpace(callerEmail))
            {
                var staff = await _context.Staff.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Email != null && s.Email.ToLower() == callerEmail.ToLower());
                if (staff != null)
                {
                    var staffFullName = $"{staff.FirstName} {staff.LastName}".Trim();
                    return ($"TEA-{staff.StaffId}", !string.IsNullOrWhiteSpace(staffFullName) ? staffFullName : resolvedName, cleanRole);
                }
            }

            if (callerUserId.HasValue && callerUserId.Value > 0)
            {
                return ($"USR-{callerUserId.Value}", resolvedName, cleanRole);
            }

            return ("SYSTEM", resolvedName, "admin");
        }

        private async Task EnsureDirectChatTableIfRelationalAsync()
        {
            if (!_context.Database.IsRelational())
            {
                return;
            }

            try
            {
                await _context.Database.ExecuteSqlRawAsync(@"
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
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "[PORTAL NOTIFY] direct_chat_messages ensure skipped or already exists.");
            }
        }

        private async Task<(bool Sent, string? Error)> SendSmsAsync(string cleanMobile, string messageText)
        {
            var apiKey = _configuration["Sms:Fast2SmsApiKey"];
            if (string.IsNullOrWhiteSpace(apiKey))
            {
                const string msg = "SMS gateway (Fast2SmsApiKey) is not configured.";
                _logger.LogWarning("[SMS] {Message}", msg);
                return (false, msg);
            }

            try
            {
                using var request = new HttpRequestMessage(
                    HttpMethod.Get,
                    $"https://www.fast2sms.com/dev/bulkV2?route=q&message={Uri.EscapeDataString(messageText)}&flash=0&numbers={Uri.EscapeDataString(cleanMobile)}");
                request.Headers.TryAddWithoutValidation("authorization", apiKey);

                var response = await _httpClient.SendAsync(request);
                var body = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    var err = $"SMS gateway returned {(int)response.StatusCode}: {body}";
                    _logger.LogWarning("[SMS] {Error}", err);
                    return (false, err);
                }

                if (!string.IsNullOrWhiteSpace(body))
                {
                    try
                    {
                        using var doc = JsonDocument.Parse(body);
                        if (doc.RootElement.TryGetProperty("return", out var retEl) && retEl.ValueKind == JsonValueKind.False)
                        {
                            var gwMsg = doc.RootElement.TryGetProperty("message", out var msgEl)
                                ? msgEl.ToString()
                                : "Fast2SMS rejected the SMS request.";
                            return (false, gwMsg);
                        }
                    }
                    catch (JsonException)
                    {
                        // Non-JSON 2xx response is treated as accepted.
                    }
                }

                return (true, null);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[SMS EXCEPTION] Failed sending sports incident alert SMS to {Mobile}", cleanMobile);
                return (false, ex.Message);
            }
        }

        private static string NormalizePhoneNumber(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
            var digits = new string(raw.Where(char.IsDigit).ToArray());
            if (digits.Length > 10)
            {
                digits = digits.Substring(digits.Length - 10);
            }
            return digits.Length >= 10 ? digits : string.Empty;
        }

        private static string BuildSmsMessage(
            string schoolName,
            string studentName,
            string classSection,
            string sportName,
            SportsIncident incident)
        {
            var cls = string.IsNullOrWhiteSpace(classSection) ? "" : $" ({classSection})";
            var hospitalInfo = incident.HospitalReferral
                ? (string.IsNullOrWhiteSpace(incident.HospitalDetails) ? "Hospital referral required." : $"Hospital: {incident.HospitalDetails}.")
                : (incident.FirstAidProvided ? "First aid provided." : "");

            return $"{schoolName} Safety Alert: {studentName}{cls} had a {incident.Severity} {incident.InjuryType} during {sportName} on {incident.IncidentDateTime:dd/MM hh:mm tt}. {hospitalInfo} Status: {incident.RecoveryStatus}.";
        }

        private static string BuildPortalAlertMessage(
            string studentName,
            string admissionNumber,
            string classSection,
            string sportName,
            string? sessionOrEventName,
            SportsIncident incident)
        {
            var activity = string.IsNullOrWhiteSpace(sessionOrEventName) ? sportName : $"{sportName} ({sessionOrEventName})";
            var careNote = incident.HospitalReferral
                ? $"Hospital Referral: {(string.IsNullOrWhiteSpace(incident.HospitalDetails) ? "Required" : incident.HospitalDetails)}"
                : incident.FirstAidProvided
                    ? $"First Aid: {(string.IsNullOrWhiteSpace(incident.FirstAidDetails) ? "Provided" : incident.FirstAidDetails)}"
                    : "Care: Under observation";

            return $"[Sports Safety Incident #{incident.IncidentCode}] Student: {studentName} ({admissionNumber}" +
                   $"{(string.IsNullOrWhiteSpace(classSection) ? "" : $", {classSection}")}) | Activity: {activity} | " +
                   $"Injury: {incident.InjuryType} (Severity: {incident.Severity}) | {careNote} | " +
                   $"Recovery: {incident.RecoveryStatus} | Details: {incident.InjuryDescription}";
        }

        private static string Truncate(string? value, int maxLen)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;
            return value.Length <= maxLen ? value : value.Substring(0, maxLen);
        }
    }
}

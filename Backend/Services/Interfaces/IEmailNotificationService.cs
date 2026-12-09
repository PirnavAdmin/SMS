namespace SMS.Api.Services.Interfaces;

using System;
using System.Threading.Tasks;
using SMS.Api.Dtos;

public interface IEmailNotificationService
{
    Task SendWelcomeCredentialsAsync(
        string recipientEmail,
        string recipientName,
        string loginIdentifier,
        string defaultPassword,
        string roleName,
        string? portalUrl = null);

    Task<bool> SendParentWelcomeEmailAsync(
        string parentEmail,
        string parentName,
        string studentName,
        string admissionNo,
        string loginEmail,
        string initialPassword,
        bool isNewAccount,
        string? portalUrl = null,
        string? schoolName = null);

    Task<EmailDeliveryResultDto> SendParentWelcomeEmailWithResultAsync(
        string parentEmail,
        string parentName,
        string studentName,
        string admissionNo,
        string loginEmail,
        string initialPassword,
        bool isNewAccount,
        string? portalUrl = null,
        string? schoolName = null);

    Task<bool> SendStaffWelcomeEmailAsync(
        string recipientEmail,
        string recipientName,
        string employeeId,
        string employeeCategory,
        string designation,
        string? department = null,
        string? portalUrl = null,
        string? schoolName = null);

    Task<bool> SendDemoRequestNotificationAsync(
        DemoRequestResponseDto demo,
        string? supportEmail = null,
        string? companyName = null);

    Task<EmailDeliveryResultDto> SendSportsIncidentAlertEmailAsync(SportsIncidentEmailRequest request);

    Task<bool> SendHealthAlertEmailAsync(
        string recipientEmail,
        string recipientName,
        string subject,
        string htmlBody);
}

public class SportsIncidentEmailRequest
{
    public string RecipientEmail { get; set; } = string.Empty;
    public string ParentName { get; set; } = "Parent / Guardian";
    public string StudentName { get; set; } = string.Empty;
    public string AdmissionNumber { get; set; } = string.Empty;
    public string ClassSection { get; set; } = string.Empty;
    public string SportName { get; set; } = string.Empty;
    public string? SessionOrEventName { get; set; }
    public string IncidentCode { get; set; } = string.Empty;
    public DateTime IncidentDateTime { get; set; }
    public string InjuryType { get; set; } = string.Empty;
    public string Severity { get; set; } = string.Empty;
    public string InjuryDescription { get; set; } = string.Empty;
    public bool FirstAidProvided { get; set; }
    public string? FirstAidDetails { get; set; }
    public bool HospitalReferral { get; set; }
    public string? HospitalDetails { get; set; }
    public string RecoveryStatus { get; set; } = string.Empty;
    public string? FollowUpRemarks { get; set; }
    public string? ReportedBy { get; set; }
    public string? SchoolName { get; set; }
}

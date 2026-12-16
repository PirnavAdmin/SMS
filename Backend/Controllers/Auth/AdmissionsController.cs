namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos;
using SMS.Api.Services.Interfaces;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;

[ApiController]
[Route("api/admissions")]
[Authorize]
[Tags("Admission Applications")]
public class AdmissionsController : ControllerBase
{
    private readonly ISchoolService _schoolService;
    private readonly IRbacScopeGuard _scopeGuard;

    public AdmissionsController(ISchoolService schoolService, IRbacScopeGuard scopeGuard)
    {
        _schoolService = schoolService;
        _scopeGuard = scopeGuard;
    }

    private async Task<bool> IsApplicationBranchAuthorizedAsync(string? branchName)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "admissions", HttpContext.RequestAborted);
        return await _scopeGuard.IsBranchAuthorizedAsync(ctx, branchName, HttpContext.RequestAborted);
    }

    [HttpGet]
    [RequirePermission("admissions.applications.application_list.view")]
    public async Task<IActionResult> GetApplications(
        [FromQuery] string? search = null,
        [FromQuery] string? branch = null,
        [FromQuery] int? classId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? academicYear = null,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch = null,
        [FromHeader(Name = "X-Academic-Year-Id")] string? headerAcademicYear = null)
    {
        string? effectiveBranch = !string.IsNullOrWhiteSpace(branch) ? branch : (!string.IsNullOrWhiteSpace(headerBranch) ? headerBranch : null);
        string? effectiveAcademicYear = !string.IsNullOrWhiteSpace(academicYear) ? academicYear : (!string.IsNullOrWhiteSpace(headerAcademicYear) ? headerAcademicYear : null);

        var ctx = await _scopeGuard.ResolveContextAsync(User, "admissions", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, effectiveBranch, HttpContext.RequestAborted))
            return Forbid();

        var apps = await _schoolService.GetAllApplicationsAsync(search, effectiveBranch, classId, status, effectiveAcademicYear);

        if (!ctx.IsSuperAdmin && (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0))
        {
            var allowedNames = await _scopeGuard.GetAllowedBranchNamesAsync(ctx, HttpContext.RequestAborted);
            apps = apps.Where(a => !string.IsNullOrWhiteSpace(a.BranchName) && allowedNames.Contains(a.BranchName)).ToList();
        }

        if (!string.IsNullOrWhiteSpace(effectiveAcademicYear) && !effectiveAcademicYear.Equals("All", System.StringComparison.OrdinalIgnoreCase))
        {
            var cleanYear = effectiveAcademicYear.Trim().ToLower().Replace(" ", "");
            var startYear = cleanYear.Length >= 4 ? cleanYear.Substring(0, 4) : cleanYear;
            apps = apps.Where(a => !string.IsNullOrWhiteSpace(a.AcademicYear) &&
                                   (a.AcademicYear.ToLower().Replace(" ", "") == cleanYear ||
                                    a.AcademicYear.ToLower().Replace(" ", "").Contains(cleanYear) ||
                                    a.AcademicYear.StartsWith(startYear))).ToList();
        }

        return Ok(new { success = true, data = apps });
    }

    [HttpGet("{id}")]
    [RequirePermission("admissions.applications.application_list.view")]
    public async Task<IActionResult> GetApplicationById(string id)
    {
        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app != null)
        {
            if (!await IsApplicationBranchAuthorizedAsync(app.BranchName))
                return Forbid();
            return Ok(new { success = true, data = app });
        }

        return NotFound(new { success = false, message = $"Application '{id}' not found." });
    }

    [HttpPost]
    [RequirePermission("admissions.applications.application_list.create")]
    public async Task<IActionResult> SubmitApplication(
        [FromBody] SubmitAdmissionDto dto,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch = null,
        [FromHeader(Name = "X-Academic-Year-Id")] string? headerAcademicYear = null)
    {
        if (dto != null)
        {
            if (string.IsNullOrWhiteSpace(dto.BranchName) && !string.IsNullOrWhiteSpace(headerBranch))
            {
                dto.BranchName = headerBranch;
            }
            if (string.IsNullOrWhiteSpace(dto.AcademicYear) && !string.IsNullOrWhiteSpace(headerAcademicYear))
            {
                dto.AcademicYear = headerAcademicYear;
            }
        }
        if (!await IsApplicationBranchAuthorizedAsync(dto?.BranchName))
            return Forbid();

        return Ok(new { success = true, message = "Application submitted successfully.", data = await _schoolService.SubmitApplicationAsync(dto!) });
    }

    [HttpPut("{id}")]
    [RequirePermission("admissions.applications.application_list.edit")]
    public async Task<IActionResult> UpdateApplication(string id, [FromBody] SubmitAdmissionDto dto)
    {
        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app == null)
        {
            return NotFound(new { success = false, message = $"Application '{id}' not found." });
        }
        if (!await IsApplicationBranchAuthorizedAsync(app.BranchName))
            return Forbid();
        if (!string.IsNullOrWhiteSpace(dto?.BranchName) && !await IsApplicationBranchAuthorizedAsync(dto.BranchName))
            return Forbid();

        return Ok(new { success = true, message = "Application updated successfully.", data = await _schoolService.UpdateApplicationAsync(app.Id, dto!) });
    }

    [HttpDelete("{id}")]
    [RequirePermission("admissions.applications.application_list.delete")]
    public async Task<IActionResult> DeleteApplication(string id)
    {
        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app == null)
        {
            return NotFound(new { success = false, message = $"Application '{id}' not found." });
        }
        if (!await IsApplicationBranchAuthorizedAsync(app.BranchName))
            return Forbid();

        await _schoolService.DeleteApplicationAsync(app.Id);
        return Ok(new { success = true, message = "Application deleted successfully." });
    }

    [HttpPost("{id}/status")]
    [HttpPatch("{id}/status")]
    [HttpPut("{id}/status")]
    public async Task<IActionResult> UpdateStatusByRegistrationNo(string id, [FromBody] StatusUpdateDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Status))
            return BadRequest(new { success = false, message = "Status is required." });

        var requiredPerm = dto.Status.Trim().ToLowerInvariant() switch
        {
            "rejected" => "admissions.applications.application_list.reject",
            "enrolled" or "admitted" => "admissions.applications.application_list.enroll",
            "approved" => "admissions.applications.application_list.approve",
            _ => "admissions.applications.application_list.edit"
        };

        var ctx = await _scopeGuard.ResolveContextAsync(User, "admissions", HttpContext.RequestAborted);
        if (!await _scopeGuard.HasPermissionAsync(ctx, requiredPerm, null, HttpContext.RequestAborted))
            return Forbid();

        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app == null)
        {
            return NotFound(new { success = false, message = $"Application '{id}' not found." });
        }
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, app.BranchName, HttpContext.RequestAborted))
            return Forbid();

        string? enrolledAdmissionNo = null;
        string? enrolledRegNo = null;
        if (dto.Status.Equals("Rejected", System.StringComparison.OrdinalIgnoreCase))
        {
            await _schoolService.RejectApplicationAsync(app.Id);
        }
        AdmissionApplicationResponseDto? enrolledAppDetails = null;
        if (dto.Status.Equals("Enrolled", System.StringComparison.OrdinalIgnoreCase) || dto.Status.Equals("Admitted", System.StringComparison.OrdinalIgnoreCase))
        {
            enrolledAdmissionNo = await _schoolService.EnrollStudentAsync(app.Id);
            enrolledAppDetails = await _schoolService.GetApplicationByIdAsync(app.Id);
            enrolledRegNo = enrolledAppDetails?.RegistrationNo;
        }
        else
        {
            await _schoolService.UpdateApplicationStatusAsync(app.Id, dto.Status);
        }

        return Ok(new 
        { 
            success = true, 
            message = $"Status updated to '{dto.Status}' successfully.", 
            admissionNo = enrolledAdmissionNo, 
            studentId = enrolledRegNo, 
            registrationNo = enrolledRegNo,
            parentEmail = enrolledAppDetails?.ParentEmail,
            emailSent = enrolledAppDetails?.ParentEmailStatus == "Email Sent",
            emailStatus = enrolledAppDetails?.ParentEmailStatus ?? "Pending",
            emailFailureReason = enrolledAppDetails?.ParentEmailFailureReason,
            welcomeEmailSentAt = enrolledAppDetails?.WelcomeEmailSentAt,
            hasParentAccount = enrolledAppDetails?.HasParentAccount ?? false
        });
    }

    [HttpPost("{id}/reject")]
    [RequirePermission("admissions.applications.application_list.reject")]
    public async Task<IActionResult> RejectApplication(string id)
    {
        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app == null)
        {
            return NotFound(new { success = false, message = $"Application '{id}' not found." });
        }
        if (!await IsApplicationBranchAuthorizedAsync(app.BranchName))
            return Forbid();

        await _schoolService.RejectApplicationAsync(app.Id);
        return Ok(new { success = true, message = "Application rejected successfully." });
    }

    [HttpGet("{id}/enrollment-eligibility")]
    [RequirePermission("admissions.applications.application_list.view")]
    public async Task<IActionResult> GetEnrollmentEligibility(string id)
    {
        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app == null)
        {
            return NotFound(new { success = false, message = $"Application '{id}' not found." });
        }
        if (!await IsApplicationBranchAuthorizedAsync(app.BranchName))
            return Forbid();

        var (isEligible, reqAmt, paidAmt, outstandingAmt, reason) = await _schoolService.VerifyPreEnrollmentEligibilityAsync(app.Id);
        return Ok(new
        {
            success = true,
            isEligible,
            requiredPreEnrollmentAmount = reqAmt,
            paidPreEnrollmentAmount = paidAmt,
            outstandingPreEnrollmentAmount = outstandingAmt,
            reason
        });
    }

    [HttpPost("{id}/enroll")]
    [RequirePermission("admissions.applications.application_list.enroll")]
    public async Task<IActionResult> EnrollStudent(string id)
    {
        var app = await _schoolService.GetApplicationByIdentifierAsync(id);
        if (app == null)
        {
            return NotFound(new { success = false, message = $"Application '{id}' not found." });
        }
        if (!await IsApplicationBranchAuthorizedAsync(app.BranchName))
            return Forbid();

        var admNo = await _schoolService.EnrollStudentAsync(app.Id);
        var updatedApp = await _schoolService.GetApplicationByIdAsync(app.Id);
        return Ok(new 
        { 
            success = true, 
            message = "Student enrolled successfully into active database.", 
            admissionNo = admNo,
            studentId = updatedApp?.RegistrationNo,
            registrationNo = updatedApp?.RegistrationNo,
            parentEmail = updatedApp?.ParentEmail,
            emailSent = updatedApp?.ParentEmailStatus == "Email Sent",
            emailStatus = updatedApp?.ParentEmailStatus ?? "Pending",
            emailFailureReason = updatedApp?.ParentEmailFailureReason,
            welcomeEmailSentAt = updatedApp?.WelcomeEmailSentAt,
            hasParentAccount = updatedApp?.HasParentAccount ?? false
        });
    }

    [HttpPost("{id}/resend-welcome-email")]
    [RequirePermission("admissions.applications.application_list.edit")]
    public async Task<IActionResult> ResendWelcomeEmail(string id)
    {
        if (!await IsApplicationBranchAuthorizedAsync(null))
            return Forbid();
        var result = await _schoolService.ResendParentWelcomeEmailAsync(id);
        return Ok(new
        {
            success = result.Success,
            emailSent = result.Success,
            status = result.Status,
            message = result.Success 
                ? "Parent welcome email sent successfully." 
                : (result.ErrorMessage ?? "Failed to deliver parent welcome email."),
            failureReason = result.ErrorMessage,
            sentAt = result.SentAt,
            providerUsed = result.ProviderUsed
        });
    }
}

public class StatusUpdateDto
{
    public string Status { get; set; } = string.Empty;
}

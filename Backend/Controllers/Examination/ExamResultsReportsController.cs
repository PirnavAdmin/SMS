namespace SMS.Api.Controllers.Examination;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Examination;
using SMS.Api.Services.Interfaces.Examination;
using System.Linq;
using System.Threading.Tasks;

[ApiController]
[Route("api/examination-new/results-reports")]
[Authorize]
[Tags("Examination Module - Results Verification & Report Cards")]
public class ExamResultsReportsController : ControllerBase
{
    private readonly IExamResultsReportsService _service;
    private readonly IRbacScopeGuard _scopeGuard;

    public ExamResultsReportsController(IExamResultsReportsService service, IRbacScopeGuard scopeGuard)
    {
        _service = service;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Results & Reports (Classes, Sections, Exams, Status Filters)
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("examination.results.results_verification.view")]
    public async Task<IActionResult> GetOptions()
    {
        try
        {
            var result = await _service.GetOptionsAsync();
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to load options.", error = ex.Message });
        }
    }

    /// <summary>
    /// Sub-tab 1: Calculate Results for a Class, Section & Exam (Clicking "Calculate Results" button - Screenshot 1 & 2)
    /// </summary>
    [HttpPost("calculate")]
    [RequirePermission("examination.results.results_verification.calculate")]
    public async Task<IActionResult> CalculateResults([FromBody] CalculateResultsRequestDto request)
    {
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ClassName) || string.IsNullOrWhiteSpace(request.SectionName))
                return BadRequest(new { success = false, message = "Class and Section are required." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, null, false, HttpContext.RequestAborted))
                return Forbid();

            var result = await _service.CalculateResultsAsync(request);
            return Ok(new { 
                success = true, 
                message = "Results calculated, ranks assigned, and grades verified successfully.", 
                data = result 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to calculate results.", error = ex.Message });
        }
    }

    /// <summary>
    /// Save & Publish calculated exam results in bulk to the database
    /// </summary>
    [HttpPost("publish")]
    [HttpPost("save-bulk")]
    [RequirePermission("examination.results.results_verification.publish")]
    public async Task<IActionResult> PublishResults([FromBody] BulkSaveExamResultsDto request)
    {
        try
        {
            if (request == null || request.Results == null || !request.Results.Any())
                return BadRequest(new { success = false, message = "Results list is required." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, null, false, HttpContext.RequestAborted))
                return Forbid();

            var success = await _service.SaveBulkResultsAsync(request);
            return Ok(new { 
                success = true, 
                message = "Results published and saved successfully to database.", 
                saved = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to publish results.", error = ex.Message });
        }
    }

    /// <summary>
    /// Update calculated result details for a student (PUT /api/examination-new/results-reports/update-results)
    /// </summary>
    [HttpPut("update-results")]
    [RequirePermission("examination.results.results_verification.approve")]
    public async Task<IActionResult> UpdateResult(
        [FromBody] StudentReportCardRowDto request,
        [FromQuery] string className = "",
        [FromQuery] string sectionName = "")
    {
        try
        {
            if (request == null)
                return BadRequest(new { success = false, message = "Result row payload is required." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, null, false, HttpContext.RequestAborted))
                return Forbid();

            var success = await _service.UpdateExamResultAsync(request, className, sectionName);
            return Ok(new { 
                success = true, 
                message = "Student result record updated successfully.", 
                updated = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to update result.", error = ex.Message });
        }
    }

    /// <summary>
    /// Sub-tab 2: Get Student Report Cards List (Report Cards tab - Screenshot 3 & 4)
    /// </summary>
    [HttpGet("report-cards")]
    [RequirePermission("examination.results.report_cards.view")]
    public async Task<IActionResult> GetReportCardsList(
        [FromQuery] string? className = null,
        [FromQuery] string? sectionName = null,
        [FromQuery] string? search = null,
        [FromQuery] string? statusFilter = "All")
    {
        try
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!ctx.IsSuperAdmin && !ctx.Scope.SelfOnly && !ctx.Scope.ChildrenOnly &&
                !await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, null, false, HttpContext.RequestAborted))
                return Forbid();

            var result = await _service.GetReportCardsListAsync(className, sectionName, search, statusFilter);
            if (!ctx.IsSuperAdmin && (ctx.Scope.SelfOnly || ctx.Scope.ChildrenOnly))
            {
                var allowedIds = ctx.Scope.LinkedStudentIds.ToHashSet();
                result = result.Where(r => allowedIds.Contains(r.StudentId)).ToList();
            }
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to load report cards.", error = ex.Message });
        }
    }

    /// <summary>
    /// Get Printable Individual Report Card by Student ID (Clicking "View / Print Card" - Screenshot 5)
    /// </summary>
    [HttpGet("print-card/{studentId:int}")]
    [RequirePermission("examination.results.report_cards.view")]
    public async Task<IActionResult> GetPrintableReportCard(
        int studentId,
        [FromQuery] string? className = "",
        [FromQuery] string? sectionName = "")
    {
        try
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted))
                return Forbid();
            var result = await _service.GetPrintableReportCardAsync(studentId, className, sectionName);
            if (result == null) return NotFound(new { success = false, message = "Report card not found for the specified student." });
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to fetch printable report card.", error = ex.Message });
        }
    }

    /// <summary>
    /// Clear calculated results for a Class & Section (DELETE /api/examination-new/results-reports/clear-results)
    /// </summary>
    [HttpDelete("clear-results")]
    [RequirePermission("examination.results.results_verification.delete")]
    public async Task<IActionResult> ClearResults([FromQuery] string className, [FromQuery] string sectionName)
    {
        try
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, null, false, HttpContext.RequestAborted))
                return Forbid();
            var success = await _service.ClearExamResultsAsync(className, sectionName);
            return Ok(new { 
                success = true, 
                message = $"Calculated results for {className} - {sectionName} cleared successfully." 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to clear results.", error = ex.Message });
        }
    }
}


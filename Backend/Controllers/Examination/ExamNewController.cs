namespace SMS.Api.Controllers.Examination;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Examination;
using SMS.Api.Services.Interfaces.Examination;
using System.Threading.Tasks;

[ApiController]
[Route("api/examination-new")]
[Authorize]
[Tags("Examination Module - New Setup")]
public class ExamNewController : ControllerBase
{
    private readonly IExamNewService _service;
    private readonly IRbacScopeGuard _scopeGuard;

    public ExamNewController(IExamNewService service, IRbacScopeGuard scopeGuard)
    {
        _service = service;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Exam Configuration (Assessment Types, Academic Terms, Classes, Existing Exams)
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("examination.setup.exam_config.view")]
    public async Task<IActionResult> GetExamOptions()
    {
        try
        {
            var result = await _service.GetExamOptionsAsync();
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to load exam options.", error = ex.Message });
        }
    }

    /// <summary>
    /// Get exam details by Exam ID (Screen 1: Exam Details Tab)
    /// </summary>
    [HttpGet("exams/{id:int}")]
    [RequirePermission("examination.setup.exam_config.view")]
    public async Task<IActionResult> GetExamDetails(int id)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            var result = await _service.GetExamDetailsByIdAsync(id);
            if (result == null) return NotFound(new { success = false, message = "Examination not found." });
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to get exam details.", error = ex.Message });
        }
    }

    /// <summary>
    /// Step 1: Create or Save Exam Details (Clicking "Save & Continue" redirects to Step 2: Subjects & Marks)
    /// </summary>
    [HttpPost("save-details")]
    [RequirePermission("examination.setup.exam_config.create")]
    public async Task<IActionResult> SaveExamDetails([FromBody] SaveExamDetailsRequestDto request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        if (request != null && !string.IsNullOrWhiteSpace(request.AcademicYear) &&
            !await _scopeGuard.IsAcademicYearValidAsync(request.AcademicYear, false, HttpContext.RequestAborted))
            return BadRequest(new { success = false, message = "Invalid or deleted Academic Year." });
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ExamName))
                return BadRequest(new { success = false, message = "Examination Name is required." });
            if (!string.IsNullOrWhiteSpace(request.AcademicTerm))
            {
                var (isValidTerm, termError) = ValidateAcademicTerm(request.AcademicTerm);
                if (!isValidTerm)
                {
                    return BadRequest(new { success = false, message = termError });
                }
            }

            var result = await _service.SaveExamDetailsAsync(request);
            return Ok(new { 
                success = true, 
                message = "Exam details saved successfully. Proceeding to Subjects & Marks.", 
                redirectTo = "SubjectsAndMarks",
                data = result 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to save exam details.", error = ex.Message });
        }
    }

    /// <summary>
    /// Update existing Exam Details by Exam ID (PUT /api/examination-new/exams/{id})
    /// </summary>
    [HttpPut("exams/{id:int}")]
    [RequirePermission("examination.setup.exam_config.edit")]
    public async Task<IActionResult> UpdateExamDetails(int id, [FromBody] SaveExamDetailsRequestDto request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        if (request != null && !string.IsNullOrWhiteSpace(request.AcademicYear) &&
            !await _scopeGuard.IsAcademicYearValidAsync(request.AcademicYear, false, HttpContext.RequestAborted))
            return BadRequest(new { success = false, message = "Invalid or deleted Academic Year." });
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ExamName))
                return BadRequest(new { success = false, message = "Examination Name is required." });
            if (!string.IsNullOrWhiteSpace(request.AcademicTerm))
            {
                var (isValidTerm, termError) = ValidateAcademicTerm(request.AcademicTerm);
                if (!isValidTerm)
                {
                    return BadRequest(new { success = false, message = termError });
                }
            }

            request.ExamId = id;
            var result = await _service.SaveExamDetailsAsync(request);
            return Ok(new { 
                success = true, 
                message = $"Examination {id} updated successfully.", 
                data = result 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to update exam details.", error = ex.Message });
        }
    }

    /// <summary>
    /// Step 2: Get Subjects and Marks configuration for an Exam (Screen 2: Subjects & Marks Tab)
    /// </summary>
    [HttpGet("subjects/{examId:int}")]
    [RequirePermission("examination.setup.exam_config.view")]
    public async Task<IActionResult> GetSubjectsForExam(int examId, [FromQuery] string? className = "")
    {
        try
        {
            var result = await _service.GetSubjectsForExamAsync(examId, className);
            if (result == null) return NotFound(new { success = false, message = "Examination not found." });
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to fetch subjects for exam.", error = ex.Message });
        }
    }

    /// <summary>
    /// Step 2: Save Subjects & Marks and Proceed to Schedule (Clicking "Save & Proceed to Schedule")
    /// </summary>
    [HttpPost("save-subjects")]
    [RequirePermission("examination.setup.exam_config.create")]
    public async Task<IActionResult> SaveSubjectsAndProceed([FromBody] SaveSubjectsAndMarksRequestDto request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            if (request == null || request.ExamId <= 0)
                return BadRequest(new { success = false, message = "Invalid Examination ID." });

            var success = await _service.SaveSubjectsAndProceedAsync(request);
            return Ok(new { 
                success = true, 
                message = "Subjects & Marks saved successfully. Exam scheduled.", 
                redirectTo = "ExamSchedule",
                scheduled = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to save subjects.", error = ex.Message });
        }
    }

    /// <summary>
    /// Update Subjects & Marks configuration for an Exam (PUT /api/examination-new/subjects/{examId})
    /// </summary>
    [HttpPut("subjects/{examId:int}")]
    [RequirePermission("examination.setup.exam_config.edit")]
    public async Task<IActionResult> UpdateSubjects(int examId, [FromBody] SaveSubjectsAndMarksRequestDto request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            if (request == null)
                return BadRequest(new { success = false, message = "Invalid request payload." });

            request.ExamId = examId;
            var success = await _service.SaveSubjectsAndProceedAsync(request);
            return Ok(new { 
                success = true, 
                message = $"Subjects & Marks for examination {examId} updated successfully.", 
                updated = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to update subjects.", error = ex.Message });
        }
    }

    /// <summary>
    /// Delete Exam Configuration (Clicking the red trash icon button 🗑️)
    /// </summary>
    [HttpDelete("exams/{id:int}")]
    [RequirePermission("examination.setup.exam_config.delete")]
    public async Task<IActionResult> DeleteExam(int id)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            var success = await _service.DeleteExamAsync(id);
            return Ok(new { 
                success = true, 
                message = $"Examination {id} deleted successfully." 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to delete exam.", error = ex.Message });
        }
    }

    private static (bool isValid, string message) ValidateAcademicTerm(string term)
    {
        if (string.IsNullOrWhiteSpace(term)) return (true, "");

        int currentYear = DateTime.UtcNow.Year;

        var rangeMatch = System.Text.RegularExpressions.Regex.Match(term, @"\b(19\d{2}|20\d{2})\s*[-/–]\s*(\d{2,4})\b");
        if (rangeMatch.Success)
        {
            int startYear = int.Parse(rangeMatch.Groups[1].Value);
            string endStr = rangeMatch.Groups[2].Value;
            int endYear = endStr.Length == 2 ? int.Parse(startYear.ToString().Substring(0, 2) + endStr) : int.Parse(endStr);

            if (endYear < startYear)
            {
                return (false, $"Academic Term contains an invalid or past academic year range '{rangeMatch.Value}'. The ending year cannot precede the starting year, and past academic years are not allowed.");
            }

            if (startYear < currentYear || endYear < currentYear)
            {
                return (false, $"Academic Term cannot reference a past academic year '{rangeMatch.Value}'. Only current active or future academic years are allowed.");
            }
        }

        var yearMatches = System.Text.RegularExpressions.Regex.Matches(term, @"\b(19\d{2}|20\d{2})\b");
        foreach (System.Text.RegularExpressions.Match ym in yearMatches)
        {
            int yr = int.Parse(ym.Value);
            if (yr < currentYear)
            {
                return (false, $"Academic Term references a past academic year '{yr}'. Only current active or future academic years are allowed.");
            }
        }

        return (true, "");
    }
}

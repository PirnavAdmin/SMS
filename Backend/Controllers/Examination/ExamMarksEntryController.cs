namespace SMS.Api.Controllers.Examination;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Examination;
using SMS.Api.Services.Interfaces.Examination;
using System.Threading.Tasks;

[ApiController]
[Route("api/examination-new/marks-entry")]
[Authorize]
[Tags("Examination Module - Student Marks Entry")]
public class ExamMarksEntryController : ControllerBase
{
    private readonly IExamMarksEntryService _service;
    private readonly IRbacScopeGuard _scopeGuard;

    public ExamMarksEntryController(IExamMarksEntryService service, IRbacScopeGuard scopeGuard)
    {
        _service = service;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Marks Entry (Classes, Sections, Exam Subjects)
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("examination.evaluation.marks_entry.view")]
    public async Task<IActionResult> GetMarksEntryOptions()
    {
        try
        {
            var result = await _service.GetMarksEntryOptionsAsync();
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to load marks entry options.", error = ex.Message });
        }
    }

    /// <summary>
    /// Get Student Marks Sheet for a selected Class, Section, and Exam Subject (Screenshots 1, 2, 3 & 4)
    /// </summary>
    [HttpGet("students")]
    [RequirePermission("examination.evaluation.marks_entry.view")]
    public async Task<IActionResult> GetStudentMarksSheet(
        [FromQuery] string className = "",
        [FromQuery] string sectionName = "",
        [FromQuery] string subjectCode = "",
        [FromQuery] string? search = null)
    {
        try
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, subjectCode, true, HttpContext.RequestAborted))
                return Forbid();
            var result = await _service.GetStudentMarksSheetAsync(className, sectionName, subjectCode, search);
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to fetch student marks sheet.", error = ex.Message });
        }
    }

    /// <summary>
    /// Get all Marks Entries for a Class, Section, and optional ExamId across all subjects
    /// </summary>
    [HttpGet("class-marks")]
    [RequirePermission("examination.evaluation.marks_entry.view")]
    public async Task<IActionResult> GetClassMarks(
        [FromQuery] string className = "",
        [FromQuery] string sectionName = "",
        [FromQuery] int? examId = null)
    {
        try
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, null, false, HttpContext.RequestAborted))
                return Forbid();
            var result = await _service.GetClassMarksEntriesAsync(className, sectionName, examId);
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to fetch class marks.", error = ex.Message });
        }
    }

    /// <summary>
    /// Save Draft marks entry (Clicking "Save Draft")
    /// </summary>
    [HttpPost("save-draft")]
    [RequirePermission("examination.evaluation.marks_entry.create")]
    public async Task<IActionResult> SaveDraft([FromBody] SaveMarksSheetRequestDto request)
    {
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ClassName) || string.IsNullOrWhiteSpace(request.SectionName) || string.IsNullOrWhiteSpace(request.SubjectCode))
                return BadRequest(new { success = false, message = "Class, Section, and Subject Code are required." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, request.SubjectCode, true, HttpContext.RequestAborted))
                return Forbid();

            request.IsFinalSubmit = false;
            var success = await _service.SaveMarksSheetAsync(request);
            return Ok(new { 
                success = true, 
                message = "Student marks draft saved successfully.", 
                data = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { 
                success = false, 
                message = "Failed to save marks draft.", 
                error = ex.Message, 
                stackTrace = ex.ToString() 
            });
        }
    }

    /// <summary>
    /// Submit Marks Entry final (Clicking "Submit Marks" -> Redirects to Results & Reports)
    /// </summary>
    [HttpPost("submit-marks")]
    [RequirePermission("examination.evaluation.marks_entry.publish")]
    public async Task<IActionResult> SubmitMarks([FromBody] SaveMarksSheetRequestDto request)
    {
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ClassName) || string.IsNullOrWhiteSpace(request.SectionName) || string.IsNullOrWhiteSpace(request.SubjectCode))
                return BadRequest(new { success = false, message = "Class, Section, and Subject Code are required." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, request.SubjectCode, true, HttpContext.RequestAborted))
                return Forbid();

            request.IsFinalSubmit = true;
            var success = await _service.SaveMarksSheetAsync(request);
            return Ok(new { 
                success = true, 
                message = "Student marks submitted successfully. Proceeding to Results & Reports.", 
                redirectTo = "ResultsAndReports", 
                data = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to submit marks.", error = ex.Message });
        }
    }

    /// <summary>
    /// Update Student Marks entry (PUT /api/examination-new/marks-entry/update-marks)
    /// </summary>
    [HttpPut("update-marks")]
    [RequirePermission("examination.evaluation.marks_entry.edit")]
    public async Task<IActionResult> UpdateMarks([FromBody] SaveMarksSheetRequestDto request)
    {
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ClassName) || string.IsNullOrWhiteSpace(request.SectionName) || string.IsNullOrWhiteSpace(request.SubjectCode))
                return BadRequest(new { success = false, message = "Class, Section, and Subject Code are required." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, request.SubjectCode, true, HttpContext.RequestAborted))
                return Forbid();

            var success = await _service.SaveMarksSheetAsync(request);
            return Ok(new { 
                success = true, 
                message = "Student marks updated successfully.", 
                updated = success 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to update marks.", error = ex.Message });
        }
    }

    /// <summary>
    /// Clear Marks Entry sheet for a Class, Section, and Subject (DELETE /api/examination-new/marks-entry/clear-marks)
    /// </summary>
    [HttpDelete("clear-marks")]
    [RequirePermission("examination.evaluation.marks_entry.delete")]
    public async Task<IActionResult> ClearMarksEntries(
        [FromQuery] string className,
        [FromQuery] string sectionName,
        [FromQuery] string subjectCode)
    {
        try
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, subjectCode, true, HttpContext.RequestAborted))
                return Forbid();
            var success = await _service.ClearMarksEntriesAsync(className, sectionName, subjectCode);
            return Ok(new { 
                success = true, 
                message = $"Marks entries for {className} - {sectionName} ({subjectCode}) cleared successfully." 
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to clear marks.", error = ex.Message });
        }
    }
}


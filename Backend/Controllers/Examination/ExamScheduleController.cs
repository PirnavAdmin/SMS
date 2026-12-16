namespace SMS.Api.Controllers.Examination;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Examination;
using SMS.Api.Services.Interfaces.Examination;
using System.Threading.Tasks;

[ApiController]
[Route("api/examination-new/schedule")]
[Authorize]
[Tags("Examination Module - Exam Schedule & Timetable")]
public class ExamScheduleController : ControllerBase
{
    private readonly IExamScheduleService _service;
    private readonly IRbacScopeGuard _scopeGuard;

    public ExamScheduleController(IExamScheduleService service, IRbacScopeGuard scopeGuard)
    {
        _service = service;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Exam Schedule (Classes, Sections, Rooms/Halls, Invigilators)
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("examination.schedule.exam_timetable.view")]
    public async Task<IActionResult> GetScheduleOptions()
    {
        try
        {
            var result = await _service.GetScheduleOptionsAsync();
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to load schedule options.", error = ex.Message });
        }
    }

    /// <summary>
    /// Get Timetable for a specific Class & Section (Edit Mode - Screenshots 1 & 2)
    /// </summary>
    [HttpGet("timetable")]
    [RequirePermission("examination.schedule.exam_timetable.view")]
    public async Task<IActionResult> GetTimetableForClassSection(
        [FromQuery] int? examId,
        [FromQuery] string className = "",
        [FromQuery] string sectionName = "")
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!ctx.IsSuperAdmin && !ctx.Scope.SelfOnly && !ctx.Scope.ChildrenOnly &&
            !await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, null, false, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            var result = await _service.GetTimetableForClassSectionAsync(examId, className, sectionName);
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to fetch timetable.", error = ex.Message });
        }
    }

    /// <summary>
    /// Save or Edit Timetable slots for a Class & Section (Clicking "Edit Timetable" -> Save)
    /// </summary>
    [HttpPost("save-timetable")]
    [RequirePermission("examination.schedule.exam_timetable.create")]
    public async Task<IActionResult> SaveTimetable([FromBody] SaveTimetableRequestDto request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (request != null && !await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, null, false, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ClassName) || string.IsNullOrWhiteSpace(request.SectionName))
                return BadRequest(new { success = false, message = "Class and Section are required." });

            var success = await _service.SaveTimetableAsync(request);
            return Ok(new
            {
                success = true,
                message = "Examination Timetable & Invigilation saved successfully.",
                redirectTo = "MarksEntry",
                data = success
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to save timetable.", error = ex.Message });
        }
    }

    /// <summary>
    /// Update Timetable slots for a Class & Section (PUT /api/examination-new/schedule/timetable)
    /// </summary>
    [HttpPut("timetable")]
    [RequirePermission("examination.schedule.exam_timetable.edit")]
    public async Task<IActionResult> UpdateTimetable([FromBody] SaveTimetableRequestDto request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (request != null && !await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, request.ClassName, request.SectionName, null, false, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            if (request == null || string.IsNullOrWhiteSpace(request.ClassName) || string.IsNullOrWhiteSpace(request.SectionName))
                return BadRequest(new { success = false, message = "Class and Section are required." });

            var success = await _service.SaveTimetableAsync(request);
            return Ok(new
            {
                success = true,
                message = "Examination Timetable & Invigilation updated successfully.",
                updated = success
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to update timetable.", error = ex.Message });
        }
    }

    /// <summary>
    /// Delete an individual Timetable Slot by Slot ID (DELETE /api/examination-new/schedule/slot/{slotId})
    /// </summary>
    [HttpDelete("slot/{slotId:int}")]
    [RequirePermission("examination.schedule.exam_timetable.delete")]
    public async Task<IActionResult> DeleteSlot(int slotId)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            var success = await _service.DeleteSlotAsync(slotId);
            return Ok(new
            {
                success = true,
                message = $"Timetable slot {slotId} deleted successfully."
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to delete slot.", error = ex.Message });
        }
    }

    /// <summary>
    /// Clear entire Timetable for a Class & Section (DELETE /api/examination-new/schedule/clear-timetable)
    /// </summary>
    [HttpDelete("clear-timetable")]
    [RequirePermission("examination.schedule.exam_timetable.delete")]
    public async Task<IActionResult> ClearTimetable([FromQuery] int? examId, [FromQuery] string className, [FromQuery] string sectionName)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName, null, false, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            var success = await _service.ClearTimetableAsync(examId, className, sectionName);
            return Ok(new
            {
                success = true,
                message = $"Timetable for {className} - {sectionName} cleared successfully."
            });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to clear timetable.", error = ex.Message });
        }
    }

    /// <summary>
    /// Get Schedule Preview across All Classes & Sections (Timetable Preview Mode - Screenshots 3, 4 & 5)
    /// </summary>
    [HttpGet("preview")]
    [RequirePermission("examination.schedule.exam_timetable.view")]
    public async Task<IActionResult> GetSchedulePreview(
        [FromQuery] int? examId,
        [FromQuery] string? academicYear = "",
        [FromQuery] string? className = "All",
        [FromQuery] string? sectionName = "All")
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "examination", HttpContext.RequestAborted);
        if (!string.IsNullOrWhiteSpace(academicYear) && !await _scopeGuard.IsAcademicYearValidAsync(academicYear, false, HttpContext.RequestAborted))
            return BadRequest(new { success = false, message = "Invalid or deleted Academic Year." });
        if (!ctx.IsSuperAdmin && !ctx.Scope.SelfOnly && !ctx.Scope.ChildrenOnly &&
            !string.IsNullOrWhiteSpace(className) && !className.Equals("All", System.StringComparison.OrdinalIgnoreCase) &&
            !await _scopeGuard.IsExamClassSectionSubjectAuthorizedAsync(ctx, className, sectionName == "All" ? null : sectionName, null, false, HttpContext.RequestAborted))
            return Forbid();
        try
        {
            var result = await _service.GetSchedulePreviewAsync(examId, academicYear, className, sectionName);
            return Ok(new { success = true, data = result });
        }
        catch (System.Exception ex)
        {
            return StatusCode(500, new { success = false, message = "Failed to fetch preview.", error = ex.Message });
        }
    }
}


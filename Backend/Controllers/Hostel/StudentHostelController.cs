namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Services.Interfaces;
using System.Threading.Tasks;

[ApiController]
[Route("api/hostel/student")]
[Authorize]
[Tags("Hostel Accommodation")]
public class StudentHostelController : ControllerBase
{
    private readonly IStudentHostelService _hostelService;
    private readonly IRbacScopeGuard _scopeGuard;

    public StudentHostelController(IStudentHostelService hostelService, IRbacScopeGuard scopeGuard)
    {
        _hostelService = hostelService;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Academic Years in Hostel view
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("hostel.operations.allocations.view")]
    public async Task<IActionResult> GetHostelDropdownOptions()
    {
        var result = await _hostelService.GetHostelDropdownOptionsAsync();
        return Ok(new { success = true, data = result });
    }

    /// <summary>
    /// Get Student Hostel Accommodation details (Non-Residential banner or Room & Bed Allocation)
    /// </summary>
    [HttpGet("details")]
    [RequirePermission("hostel.operations.allocations.view")]
    public async Task<IActionResult> GetStudentHostelDetails(
        [FromQuery] int? studentId = null,
        [FromQuery] string? academicYear = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "hostel", HttpContext.RequestAborted);
        var (allowed, targetStudentId) = await _scopeGuard.ResolveAndAuthorizeStudentAsync(ctx, studentId, HttpContext.RequestAborted);
        if (!allowed) return Forbid();

        var result = await _hostelService.GetStudentHostelDetailsAsync(targetStudentId, academicYear);
        return Ok(new { success = true, data = result });
    }
}

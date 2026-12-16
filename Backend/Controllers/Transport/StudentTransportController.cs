namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Services.Interfaces;
using System.Threading.Tasks;

[ApiController]
[Route("api/transport/student")]
[Authorize]
[Tags("Transport Management")]
public class StudentTransportController : ControllerBase
{
    private readonly IStudentTransportService _transportService;
    private readonly IRbacScopeGuard _scopeGuard;

    public StudentTransportController(IStudentTransportService transportService, IRbacScopeGuard scopeGuard)
    {
        _transportService = transportService;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Academic Years in Transport view
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("transport.operations.assignments.view")]
    public async Task<IActionResult> GetTransportDropdownOptions()
    {
        var result = await _transportService.GetTransportDropdownOptionsAsync();
        return Ok(new { success = true, data = result });
    }

    /// <summary>
    /// Get Student Transport details (Enforces rule: If student is Hosteller, she/he is excluded from transport tab)
    /// </summary>
    [HttpGet("details")]
    [RequirePermission("transport.operations.assignments.view")]
    public async Task<IActionResult> GetStudentTransportDetails(
        [FromQuery] int? studentId = null,
        [FromQuery] string? academicYear = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
        var (allowed, targetStudentId) = await _scopeGuard.ResolveAndAuthorizeStudentAsync(ctx, studentId, HttpContext.RequestAborted);
        if (!allowed) return Forbid();

        var result = await _transportService.GetStudentTransportDetailsAsync(targetStudentId, academicYear);
        return Ok(new { success = true, data = result });
    }
}

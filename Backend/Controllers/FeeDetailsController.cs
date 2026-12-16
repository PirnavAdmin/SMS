namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Services.Interfaces;
using System.Threading.Tasks;

[ApiController]
[Route("api/fees")]
[Authorize]
[Tags("Finance & Fee Management")]
public class FeeDetailsController : ControllerBase
{
    private readonly IFeeService _feeService;
    private readonly IRbacScopeGuard _scopeGuard;

    public FeeDetailsController(IFeeService feeService, IRbacScopeGuard scopeGuard)
    {
        _feeService = feeService;
        _scopeGuard = scopeGuard;
    }

    /// <summary>
    /// Get dropdown options for Academic Years in Fee Details and Receipt Register
    /// </summary>
    [HttpGet("options")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetFeeDropdownOptions()
    {
        var result = await _feeService.GetFeeDropdownOptionsAsync();
        return Ok(new { success = true, data = result });
    }

    /// <summary>
    /// Get Student Outstanding Fee Details & Breakdown (Fee Details Tab)
    /// </summary>
    [HttpGet("student/details")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetStudentFeeDetails(
        [FromQuery] int? studentId = null,
        [FromQuery] string? academicYear = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        var (allowed, targetId) = await _scopeGuard.ResolveAndAuthorizeStudentAsync(ctx, studentId, HttpContext.RequestAborted);
        if (!allowed) return Forbid();

        var result = await _feeService.GetStudentFeeDetailsAsync(targetId, academicYear);
        return Ok(new { success = true, data = result });
    }

    /// <summary>
    /// Get Student Receipt Register / Payment History (Receipt Register Tab)
    /// </summary>
    [HttpGet("student/receipts")]
    [RequirePermission("finance.fee_collection.receipts.view")]
    public async Task<IActionResult> GetStudentReceiptRegister(
        [FromQuery] int? studentId = null,
        [FromQuery] string? academicYear = "All Academic Years")
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        var (allowed, targetId) = await _scopeGuard.ResolveAndAuthorizeStudentAsync(ctx, studentId, HttpContext.RequestAborted);
        if (!allowed) return Forbid();

        var result = await _feeService.GetStudentReceiptRegisterAsync(targetId, academicYear);
        return Ok(new { success = true, data = result });
    }
}

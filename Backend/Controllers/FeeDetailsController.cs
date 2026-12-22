namespace SMS.Api.Controllers;

using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Models;
using SMS.Api.Services.Interfaces;
using SMS.Api.Services.Interfaces.Parent;
using SMS.Api.Services.Rbac;
using System.Security.Claims;
using System.Threading.Tasks;

[ApiController]
[Route("api/fees")]
[Authorize]
[Tags("Finance & Fee Management")]
public class FeeDetailsController : ControllerBase
{
    private readonly IFeeService _feeService;
    private readonly IParentService _parentService;
    private readonly IPermissionResolutionService _permissionService;
    private readonly IMultiTenantContextAccessor<AppTenantInfo> _tenantAccessor;

    public FeeDetailsController(
        IFeeService feeService,
        IParentService parentService,
        IPermissionResolutionService permissionService,
        IMultiTenantContextAccessor<AppTenantInfo> tenantAccessor)
    {
        _feeService = feeService;
        _parentService = parentService;
        _permissionService = permissionService;
        _tenantAccessor = tenantAccessor;
    }

    private async Task<bool> HasAnyDynamicPermissionAsync(params string[] permissions)
    {
        var tenantId = _tenantAccessor.MultiTenantContext?.TenantInfo?.Id
                       ?? User.FindFirstValue("TenantId")
                       ?? "tenant-default";
        var principalId = await _permissionService.ResolvePrincipalIdAsync(User, tenantId, HttpContext.RequestAborted);
        if (string.IsNullOrEmpty(principalId)) return false;

        int? branchId = null;
        var branchRaw = Request.Query["branchId"].FirstOrDefault() ?? Request.Headers["X-Branch-Id"].FirstOrDefault();
        if (int.TryParse(branchRaw, out var parsedBranch) && parsedBranch > 0) branchId = parsedBranch;

        foreach (var perm in permissions)
        {
            if (await _permissionService.HasPermissionAsync(tenantId, principalId, perm, branchId, false, HttpContext.RequestAborted))
                return true;
        }
        return false;
    }

    private async Task<(bool allowed, int? resolvedStudentId)> AuthorizeStudentAccessAsync(int? requestedStudentId, params string[] requiredPermissions)
    {
        if (User.IsInRole("Super Admin") || User.IsInRole("SuperAdmin"))
            return (true, requestedStudentId);

        var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")?.Value;
        if (!int.TryParse(idClaim, out int userId) || userId <= 0)
            return (false, null);

        if (User.IsInRole("Student"))
        {
            var ownId = await _parentService.GetStudentIdForUserAsync(userId);
            if (!ownId.HasValue) return (false, null);
            if (requestedStudentId.HasValue && requestedStudentId.Value > 0 && requestedStudentId.Value != ownId.Value)
                return (false, null);
            return (true, ownId.Value);
        }

        if (User.IsInRole("Parent"))
        {
            if (!requestedStudentId.HasValue || requestedStudentId.Value <= 0) return (false, null);
            var ok = await _parentService.IsStudentAssociatedWithParentAsync(userId, requestedStudentId.Value);
            return (ok, requestedStudentId);
        }

        if (await HasAnyDynamicPermissionAsync(requiredPermissions))
            return (true, requestedStudentId);

        return (false, null);
    }

    /// <summary>
    /// Get dropdown options for Academic Years in Fee Details and Receipt Register
    /// </summary>
    [HttpGet("options")]
    [Authorize(Roles = "Admin,SuperAdmin,Super Admin,Principal,Accountant,Finance,Teacher,Student,Parent")]
    public async Task<IActionResult> GetFeeDropdownOptions()
    {
        if (!(User.IsInRole("SuperAdmin") || User.IsInRole("Super Admin") || User.IsInRole("Student") || User.IsInRole("Parent")))
        {
            var ok = await HasAnyDynamicPermissionAsync(
                "finance.fee_collection.collection_list.view",
                "finance.fee_collection.due_fees.view",
                "finance.fee_collection.receipts.view",
                "finance.dashboard.finance_dashboard.view");
            if (!ok) return Forbid();
        }
        var result = await _feeService.GetFeeDropdownOptionsAsync();
        return Ok(new { success = true, data = result });
    }

    /// <summary>
    /// Get Student Outstanding Fee Details & Breakdown (Fee Details Tab)
    /// </summary>
    [HttpGet("student/details")]
    [Authorize(Roles = "Admin,SuperAdmin,Super Admin,Principal,Accountant,Finance,Teacher,Student,Parent")]
    public async Task<IActionResult> GetStudentFeeDetails(
        [FromQuery] int? studentId = null,
        [FromQuery] string? academicYear = null)
    {
        var (allowed, targetId) = await AuthorizeStudentAccessAsync(
            studentId,
            "finance.fee_collection.collection_list.view",
            "finance.fee_collection.due_fees.view");
        if (!allowed) return Forbid();

        var result = await _feeService.GetStudentFeeDetailsAsync(targetId, academicYear);
        return Ok(new { success = true, data = result });
    }

    /// <summary>
    /// Get Student Receipt Register / Payment History (Receipt Register Tab)
    /// </summary>
    [HttpGet("student/receipts")]
    [Authorize(Roles = "Admin,SuperAdmin,Super Admin,Principal,Accountant,Finance,Teacher,Student,Parent")]
    public async Task<IActionResult> GetStudentReceiptRegister(
        [FromQuery] int? studentId = null,
        [FromQuery] string? academicYear = "All Academic Years")
    {
        var (allowed, targetId) = await AuthorizeStudentAccessAsync(
            studentId,
            "finance.fee_collection.receipts.view",
            "finance.fee_collection.collection_list.view");
        if (!allowed) return Forbid();

        var result = await _feeService.GetStudentReceiptRegisterAsync(targetId, academicYear);
        return Ok(new { success = true, data = result });
    }
}

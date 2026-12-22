using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos.Rbac;
using SMS.Api.Models;
using SMS.Api.Services.Rbac;
using Microsoft.EntityFrameworkCore;

namespace SMS.Api.Controllers;

[ApiController]
[Route("api/rbac")]
[Authorize]
[BranchIndependent]
[Tags("Dynamic RBAC & Role Management")]
public class RbacController : ControllerBase
{
    private readonly IMultiTenantContextAccessor<AppTenantInfo> _tenantAccessor;
    private readonly IPermissionResolutionService _permissionService;
    private readonly IRbacService _rbacService;
    private readonly AppDbContext _db;
    private readonly IRbacTenantBackfillService _backfill;

    public RbacController(
        IMultiTenantContextAccessor<AppTenantInfo> tenantAccessor,
        IPermissionResolutionService permissionService,
        IRbacService rbacService,
        AppDbContext db,
        IRbacTenantBackfillService backfill)
    {
        _tenantAccessor = tenantAccessor;
        _permissionService = permissionService;
        _rbacService = rbacService;
        _db = db;
        _backfill = backfill;
    }

    private string CurrentTenantId =>
        _tenantAccessor.MultiTenantContext?.TenantInfo?.Id
        ?? User.FindFirstValue("TenantId")
        ?? "tenant-default";

    private async Task<string> RequireActorPrincipalIdAsync(CancellationToken ct)
    {
        return await _permissionService.ResolvePrincipalIdAsync(User, CurrentTenantId, ct)
               ?? User.FindFirstValue("principal_id")
               ?? string.Empty;
    }

    private string? ClientIp => HttpContext.Connection.RemoteIpAddress?.ToString();

    [HttpGet("my-permissions")]
    public async Task<ActionResult<MyPermissionsResponseDto>> GetMyPermissions(CancellationToken ct)
    {
        var dto = await _permissionService.GetMyPermissionsAsync(User, CurrentTenantId, ct);
        return Ok(dto);
    }

    [HttpGet("catalog")]
    [RequirePermission("users.rbac.roles.view")]
    public async Task<IActionResult> GetCatalog(CancellationToken ct)
    {
        var isSuperAdmin = User.IsInRole("SuperAdmin") || User.IsInRole("Super Admin");
        var catalog = await _rbacService.GetCatalogAsync(includePlatformOnly: isSuperAdmin, ct);
        return Ok(catalog);
    }

    [HttpGet("roles")]
    [RequirePermission("users.rbac.roles.view")]
    public async Task<IActionResult> GetRoles(CancellationToken ct)
    {
        var roles = await _rbacService.GetRolesAsync(CurrentTenantId, ct);
        return Ok(roles);
    }

    [HttpPost("roles")]
    [RequirePermission("users.rbac.roles.create")]
    public async Task<IActionResult> CreateRole([FromBody] CreateOrUpdateRoleRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.ValidateDelegationAsync(CurrentTenantId, actor, request.PermissionCodes, null, ct: ct);
        var created = await _rbacService.CreateRoleAsync(CurrentTenantId, actor, request, ClientIp, ct);
        return Ok(created);
    }

    [HttpPut("roles/{roleId:int}")]
    [RequirePermission("users.rbac.roles.edit")]
    public async Task<IActionResult> UpdateRole(int roleId, [FromBody] CreateOrUpdateRoleRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.ValidateDelegationAsync(CurrentTenantId, actor, request.PermissionCodes, null, ct: ct);
        var updated = await _rbacService.UpdateRoleAsync(CurrentTenantId, roleId, actor, request, ClientIp, ct);
        return Ok(updated);
    }

    [HttpPost("roles/{roleId:int}/clone")]
    [RequirePermission("users.rbac.roles.clone")]
    public async Task<IActionResult> CloneRole(int roleId, [FromBody] CloneRoleRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        var cloned = await _rbacService.CloneRoleAsync(CurrentTenantId, roleId, actor, request, ClientIp, ct);
        return Ok(cloned);
    }

    [HttpPatch("roles/{roleId:int}/status")]
    [RequirePermission("users.rbac.roles.activate")]
    public async Task<IActionResult> SetRoleStatus(int roleId, [FromBody] SetRoleStatusRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        var updated = await _rbacService.SetRoleStatusAsync(CurrentTenantId, roleId, actor, request.IsActive, ClientIp, ct);
        return Ok(updated);
    }

    [HttpGet("roles/{roleId:int}/users")]
    [RequirePermission("users.rbac.roles.view")]
    public async Task<IActionResult> GetRoleUsers(int roleId, CancellationToken ct)
    {
        var users = await _rbacService.GetRoleAssignedUsersAsync(CurrentTenantId, roleId, ct);
        return Ok(users);
    }

    [HttpGet("roles/{roleId:int}/audit-logs")]
    [RequirePermission("users.rbac.audit.view")]
    public async Task<IActionResult> GetRoleAuditLogs(int roleId, [FromQuery] int limit = 100, CancellationToken ct = default)
    {
        var logs = await _rbacService.GetRoleAuditLogsAsync(CurrentTenantId, roleId, limit, ct);
        return Ok(logs);
    }

    [HttpGet("roles/{roleId:int}/summary")]
    [RequirePermission("users.rbac.roles.view")]
    public async Task<IActionResult> GetRoleSummary(int roleId, CancellationToken ct)
    {
        var summary = await _rbacService.GetRoleSummaryAsync(CurrentTenantId, roleId, ct);
        return Ok(summary);
    }

    [HttpGet("roles/compare")]
    [RequirePermission("users.rbac.roles.view")]
    public async Task<IActionResult> CompareRoles([FromQuery] int roleAId, [FromQuery] int roleBId, CancellationToken ct)
    {
        var result = await _rbacService.CompareRolesAsync(CurrentTenantId, roleAId, roleBId, ct);
        return Ok(result);
    }

    [HttpDelete("roles/{roleId:int}")]
    [RequirePermission("users.rbac.roles.delete")]
    public async Task<IActionResult> DeleteRole(int roleId, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.DeleteRoleAsync(CurrentTenantId, roleId, actor, ClientIp, ct);
        return NoContent();
    }

    [HttpGet("principals")]
    [RequirePermission("users.rbac.user_assignments.view")]
    public async Task<IActionResult> GetPrincipals([FromQuery] string? search, CancellationToken ct)
    {
        var tenantId = CurrentTenantId;
        var expectedAccounts = await _db.Users.IgnoreQueryFilters().CountAsync(ct)
                               + await _db.Admins.IgnoreQueryFilters().CountAsync(ct);
        var mappedAccounts = await _db.RbacPrincipalAccounts.IgnoreQueryFilters()
            .CountAsync(a => a.TenantId == tenantId && (a.AccountSource == "User" || a.AccountSource == "Admin"), ct);
        if (mappedAccounts < expectedAccounts)
        {
            await _backfill.BackfillTenantAsync(_db, tenantId, ct);
        }
        var principals = await _rbacService.GetPrincipalsAsync(tenantId, search, ct);
        return Ok(principals);
    }

    [HttpPost("principals/{principalId}/roles")]
    [RequirePermission("users.rbac.user_assignments.assign")]
    public async Task<IActionResult> AssignRole(string principalId, [FromBody] AssignUserRoleRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        var rolePermCodes = await (
            from rp in _db.RbacRolePermissions.IgnoreQueryFilters().AsNoTracking()
            join p in _db.RbacPermissions.AsNoTracking() on rp.PermissionId equals p.PermissionId
            where rp.TenantId == CurrentTenantId && rp.RoleId == request.RoleId && p.IsActive && !p.IsPlatformOnly
            select p.PermissionCode
        ).ToListAsync(ct);
        await _rbacService.ValidateDelegationAsync(CurrentTenantId, actor, rolePermCodes, request.BranchId, principalId, "AssignRole", ct);
        await _rbacService.AssignRoleToPrincipalAsync(CurrentTenantId, principalId, actor, request, ClientIp, ct);
        return Ok(new { success = true });
    }

    [HttpPost("roles/bulk-assign")]
    [RequirePermission("users.rbac.user_assignments.assign")]
    public async Task<IActionResult> BulkAssignRole([FromBody] BulkRoleAssignmentRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        var result = await _rbacService.BulkAssignRoleAsync(CurrentTenantId, actor, request, ClientIp, ct);
        return Ok(result);
    }

    [HttpPost("roles/bulk-revoke")]
    [RequirePermission("users.rbac.user_assignments.revoke")]
    public async Task<IActionResult> BulkRevokeRole([FromBody] BulkRoleRevocationRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        var result = await _rbacService.BulkRevokeRoleAsync(CurrentTenantId, actor, request, ClientIp, ct);
        return Ok(result);
    }

    [HttpDelete("user-roles/{userRoleId:long}")]
    [RequirePermission("users.rbac.user_assignments.revoke")]
    public async Task<IActionResult> RevokeRole(long userRoleId, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.RevokeRoleFromPrincipalAsync(CurrentTenantId, userRoleId, actor, ClientIp, ct);
        return NoContent();
    }

    [HttpPost("principals/{principalId}/overrides")]
    [RequirePermission("users.rbac.user_assignments.override")]
    public async Task<IActionResult> UpsertOverride(string principalId, [FromBody] UpsertPermissionOverrideRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        if (string.Equals(request.Effect, "Allow", StringComparison.OrdinalIgnoreCase))
        {
            await _rbacService.ValidateDelegationAsync(CurrentTenantId, actor, new[] { request.PermissionCode }, request.BranchId, principalId, "GrantAllowOverride", ct);
        }
        await _rbacService.UpsertOverrideAsync(CurrentTenantId, principalId, actor, request, ClientIp, ct);
        return Ok(new { success = true });
    }

    [HttpDelete("overrides/{overrideId:long}")]
    [RequirePermission("users.rbac.user_assignments.override")]
    public async Task<IActionResult> RemoveOverride(long overrideId, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.RemoveOverrideAsync(CurrentTenantId, overrideId, actor, ClientIp, ct);
        return NoContent();
    }

    [HttpPost("principals/{principalId}/data-scopes")]
    [RequirePermission("users.rbac.user_assignments.assign")]
    public async Task<IActionResult> AddDataScope(string principalId, [FromBody] UpsertDataScopeRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        if (string.Equals(request.ScopeEffect, "Allow", StringComparison.OrdinalIgnoreCase))
        {
            await _rbacService.ValidateDelegationAsync(CurrentTenantId, actor, null, request.BranchId, principalId, "AddAllowDataScope", ct);
        }
        await _rbacService.AddDataScopeAsync(CurrentTenantId, principalId, actor, request, ClientIp, ct);
        return Ok(new { success = true });
    }

    [HttpDelete("data-scopes/{scopeId:long}")]
    [RequirePermission("users.rbac.user_assignments.revoke")]
    public async Task<IActionResult> RemoveDataScope(long scopeId, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.RemoveDataScopeAsync(CurrentTenantId, scopeId, actor, ClientIp, ct);
        return NoContent();
    }

    [HttpGet("merge-candidates")]
    [RequirePermission("users.rbac.principal_merges.view")]
    public async Task<IActionResult> GetMergeCandidates(CancellationToken ct)
    {
        var list = await _rbacService.GetMergeCandidatesAsync(CurrentTenantId, ct);
        return Ok(list);
    }

    [HttpPost("merge-candidates/{candidateId:long}/merge")]
    [RequirePermission("users.rbac.principal_merges.approve")]
    public async Task<IActionResult> ExecuteMerge(long candidateId, [FromBody] ExecuteMergeRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.ExecuteMergeAsync(CurrentTenantId, candidateId, actor, request, ClientIp, ct);
        return Ok(new { success = true });
    }

    [HttpPost("merge-candidates/{candidateId:long}/dismiss")]
    [RequirePermission("users.rbac.principal_merges.reject")]
    public async Task<IActionResult> DismissMerge(long candidateId, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.DismissMergeCandidateAsync(CurrentTenantId, candidateId, actor, ClientIp, ct);
        return Ok(new { success = true });
    }

    [HttpGet("audit-logs")]
    [RequirePermission("users.rbac.audit.view")]
    public async Task<IActionResult> GetAuditLogs([FromQuery] int limit = 100, CancellationToken ct = default)
    {
        var logs = await _rbacService.GetAuditLogsAsync(CurrentTenantId, limit, ct);
        return Ok(logs);
    }

    [HttpGet("principals/{principalId}/effective-access")]
    [RequirePermission("users.rbac.simulator.view")]
    public async Task<IActionResult> GetEffectiveAccess(string principalId, [FromQuery] int? branchId, CancellationToken ct)
    {
        var report = await _permissionService.GetEffectiveAccessReportAsync(CurrentTenantId, principalId, branchId, ct);
        return Ok(report);
    }

    [HttpPost("simulate")]
    [RequirePermission("users.rbac.simulator.execute")]
    public async Task<IActionResult> SimulateAccess([FromBody] AccessSimulatorRequest request, CancellationToken ct)
    {
        var result = await _permissionService.SimulateAccessAsync(CurrentTenantId, request, ct);
        return Ok(result);
    }
}

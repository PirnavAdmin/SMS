using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Rbac;
using SMS.Api.Models;
using SMS.Api.Services.Rbac;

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

    public RbacController(
        IMultiTenantContextAccessor<AppTenantInfo> tenantAccessor,
        IPermissionResolutionService permissionService,
        IRbacService rbacService)
    {
        _tenantAccessor = tenantAccessor;
        _permissionService = permissionService;
        _rbacService = rbacService;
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
        var created = await _rbacService.CreateRoleAsync(CurrentTenantId, actor, request, ClientIp, ct);
        return Ok(created);
    }

    [HttpPut("roles/{roleId:int}")]
    [RequirePermission("users.rbac.roles.edit")]
    public async Task<IActionResult> UpdateRole(int roleId, [FromBody] CreateOrUpdateRoleRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        var updated = await _rbacService.UpdateRoleAsync(CurrentTenantId, roleId, actor, request, ClientIp, ct);
        return Ok(updated);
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
        var principals = await _rbacService.GetPrincipalsAsync(CurrentTenantId, search, ct);
        return Ok(principals);
    }

    [HttpPost("principals/{principalId}/roles")]
    [RequirePermission("users.rbac.user_assignments.assign")]
    public async Task<IActionResult> AssignRole(string principalId, [FromBody] AssignUserRoleRequest request, CancellationToken ct)
    {
        var actor = await RequireActorPrincipalIdAsync(ct);
        await _rbacService.AssignRoleToPrincipalAsync(CurrentTenantId, principalId, actor, request, ClientIp, ct);
        return Ok(new { success = true });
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
}

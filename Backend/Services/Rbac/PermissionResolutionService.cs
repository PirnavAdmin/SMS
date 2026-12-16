using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SMS.Api.Data;
using SMS.Api.Dtos.Rbac;

namespace SMS.Api.Services.Rbac;

/// <summary>
/// Resolves effective permissions using the 6-tier precedence model and multi-instance DB version stamps.
/// </summary>
public class PermissionResolutionService : IPermissionResolutionService
{
    private readonly AppDbContext _db;
    private readonly IMemoryCache _cache;
    private readonly IDataScopeService _dataScopeService;

    public PermissionResolutionService(
        AppDbContext db,
        IMemoryCache cache,
        IDataScopeService dataScopeService)
    {
        _db = db;
        _cache = cache;
        _dataScopeService = dataScopeService;
    }

    public async Task<string?> ResolvePrincipalIdAsync(ClaimsPrincipal user, string tenantId, CancellationToken ct = default)
    {
        var claimPrincipalId = user.FindFirstValue("principal_id");
        if (!string.IsNullOrWhiteSpace(claimPrincipalId))
        {
            var exists = await _db.RbacPrincipals
                .IgnoreQueryFilters()
                .AsNoTracking()
                .AnyAsync(p => p.TenantId == tenantId && p.PrincipalId == claimPrincipalId && p.IsActive, ct);
            if (exists) return claimPrincipalId;
        }

        var idStr = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(idStr, out var sourceAccountId)) return null;

        var accountSource = user.FindFirstValue("account_source");
        if (!string.IsNullOrWhiteSpace(accountSource))
        {
            return await _db.RbacPrincipalAccounts
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(a => a.TenantId == tenantId
                            && a.AccountSource == accountSource
                            && a.SourceAccountId == sourceAccountId
                            && a.VerificationStatus == "Verified"
                            && a.Principal != null
                            && a.Principal.IsActive)
                .Select(a => a.PrincipalId)
                .FirstOrDefaultAsync(ct);
        }

        // Legacy JWT fallback: distinguish Admin vs User carefully
        var isAdminRole = user.IsInRole("Admin");
        if (isAdminRole)
        {
            var adminPrincipal = await _db.RbacPrincipalAccounts
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(a => a.TenantId == tenantId
                            && a.AccountSource == "Admin"
                            && a.SourceAccountId == sourceAccountId
                            && a.VerificationStatus == "Verified"
                            && a.Principal != null
                            && a.Principal.IsActive)
                .Select(a => a.PrincipalId)
                .FirstOrDefaultAsync(ct);
            if (!string.IsNullOrEmpty(adminPrincipal)) return adminPrincipal;
        }

        return await _db.RbacPrincipalAccounts
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(a => a.TenantId == tenantId
                        && a.AccountSource == "User"
                        && a.SourceAccountId == sourceAccountId
                        && a.VerificationStatus == "Verified"
                        && a.Principal != null
                        && a.Principal.IsActive)
            .Select(a => a.PrincipalId)
            .FirstOrDefaultAsync(ct);
    }

    public async Task<bool> HasPermissionAsync(
        string tenantId,
        string principalId,
        string permissionCode,
        int? branchId,
        bool isPlatformSuperAdmin,
        CancellationToken ct = default)
    {
        if (isPlatformSuperAdmin && permissionCode.StartsWith("superadmin.", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var effective = await GetEffectivePermissionsAsync(tenantId, principalId, branchId, ct);
        return effective.Contains(permissionCode);
    }

    public async Task<HashSet<string>> GetEffectivePermissionsAsync(
        string tenantId,
        string principalId,
        int? branchId,
        CancellationToken ct = default)
    {
        var versions = await GetVersionStampsAsync(tenantId, principalId, ct);
        if (!versions.PrincipalActive)
        {
            return new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        }

        var branchKey = branchId.HasValue && branchId.Value > 0 ? branchId.Value : 0;
        var cacheKey = $"rbac:perm:{tenantId}:{principalId}:{branchKey}:{versions.PrincipalVersion}:{versions.TenantVersion}";

        if (_cache.TryGetValue<HashSet<string>>(cacheKey, out var cached) && cached != null)
        {
            return cached;
        }

        var now = DateTime.UtcNow;

        // Tier 5: Union of active role permissions (BranchId == null || BranchId == branchId)
        var rolePermsQuery =
            from ur in _db.RbacUserRoles.IgnoreQueryFilters().AsNoTracking()
            join r in _db.RbacRoles.IgnoreQueryFilters().AsNoTracking()
                on new { ur.TenantId, ur.RoleId } equals new { r.TenantId, r.RoleId }
            join rp in _db.RbacRolePermissions.IgnoreQueryFilters().AsNoTracking()
                on new { r.TenantId, r.RoleId } equals new { rp.TenantId, rp.RoleId }
            join p in _db.RbacPermissions.AsNoTracking()
                on rp.PermissionId equals p.PermissionId
            where ur.TenantId == tenantId
                  && ur.PrincipalId == principalId
                  && ur.IsActive
                  && (ur.EffectiveFrom == null || ur.EffectiveFrom <= now)
                  && (ur.ExpiresAt == null || ur.ExpiresAt > now)
                  && r.IsActive && !r.IsDeleted
                  && p.IsActive && !p.IsPlatformOnly
                  && (ur.BranchId == null || (branchKey > 0 && ur.BranchId == branchKey))
            select p.PermissionCode;

        var effectiveSet = (await rolePermsQuery.Distinct().ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        // Tiers 1-4: Individual Overrides
        var overrides = await (
            from uo in _db.RbacUserPermissionOverrides.IgnoreQueryFilters().AsNoTracking()
            join p in _db.RbacPermissions.AsNoTracking() on uo.PermissionId equals p.PermissionId
            where uo.TenantId == tenantId
                  && uo.PrincipalId == principalId
                  && uo.IsActive
                  && (uo.ExpiresAt == null || uo.ExpiresAt > now)
                  && p.IsActive && !p.IsPlatformOnly
                  && (uo.BranchId == null || (branchKey > 0 && uo.BranchId == branchKey))
            select new
            {
                p.PermissionCode,
                uo.Effect,
                uo.BranchId
            }).ToListAsync(ct);

        // Apply in reverse-precedence order or evaluate per-code using exact 6-tier precedence:
        // 1. Branch Deny, 2. Global Deny, 3. Branch Allow, 4. Global Allow, 5. Roles, 6. Implicit Deny
        var globalAllows = overrides.Where(o => o.BranchId == null && o.Effect == "Allow").Select(o => o.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var branchAllows = overrides.Where(o => o.BranchId == branchKey && branchKey > 0 && o.Effect == "Allow").Select(o => o.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var globalDenies = overrides.Where(o => o.BranchId == null && o.Effect == "Deny").Select(o => o.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var branchDenies = overrides.Where(o => o.BranchId == branchKey && branchKey > 0 && o.Effect == "Deny").Select(o => o.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase);

        // Tier 4: Global Allow
        foreach (var code in globalAllows) effectiveSet.Add(code);
        // Tier 3: Branch Allow
        foreach (var code in branchAllows) effectiveSet.Add(code);
        // Tier 2: Global Deny (beats Tier 3 Branch Allow, Tier 4 Global Allow, Tier 5 Roles)
        foreach (var code in globalDenies) effectiveSet.Remove(code);
        // Tier 1: Branch Deny
        foreach (var code in branchDenies) effectiveSet.Remove(code);

        _cache.Set(cacheKey, effectiveSet, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10),
            SlidingExpiration = TimeSpan.FromMinutes(3)
        });

        return effectiveSet;
    }

    public async Task<MyPermissionsResponseDto> GetMyPermissionsAsync(
        ClaimsPrincipal user,
        string tenantId,
        CancellationToken ct = default)
    {
        var isSuperAdmin = user.IsInRole("SuperAdmin") || user.IsInRole("Super Admin");
        if (isSuperAdmin && (string.IsNullOrEmpty(tenantId) || tenantId == "tenant-default"))
        {
            var platformPerms = await _db.RbacPermissions
                .AsNoTracking()
                .Where(p => p.IsActive && p.IsPlatformOnly)
                .Select(p => p.PermissionCode)
                .ToListAsync(ct);

            return new MyPermissionsResponseDto
            {
                PrincipalId = user.FindFirstValue("principal_id") ?? user.FindFirstValue(ClaimTypes.NameIdentifier) ?? "superadmin",
                TenantId = tenantId,
                PrimaryUserType = "Super Admin",
                IsSuperAdmin = true,
                GlobalPermissions = platformPerms
            };
        }

        var principalId = await ResolvePrincipalIdAsync(user, tenantId, ct);
        if (string.IsNullOrEmpty(principalId))
        {
            return new MyPermissionsResponseDto { TenantId = tenantId };
        }

        var principal = await _db.RbacPrincipals
            .IgnoreQueryFilters()
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.TenantId == tenantId && p.PrincipalId == principalId, ct);

        if (principal == null || !principal.IsActive)
        {
            return new MyPermissionsResponseDto { PrincipalId = principalId, TenantId = tenantId };
        }

        var versions = await GetVersionStampsAsync(tenantId, principalId, ct);
        var now = DateTime.UtcNow;

        var assignedRoles = await (
            from ur in _db.RbacUserRoles.IgnoreQueryFilters().AsNoTracking()
            join r in _db.RbacRoles.IgnoreQueryFilters().AsNoTracking()
                on new { ur.TenantId, ur.RoleId } equals new { r.TenantId, r.RoleId }
            where ur.TenantId == tenantId
                  && ur.PrincipalId == principalId
                  && ur.IsActive
                  && (ur.EffectiveFrom == null || ur.EffectiveFrom <= now)
                  && (ur.ExpiresAt == null || ur.ExpiresAt > now)
                  && r.IsActive && !r.IsDeleted
            select new AssignedRoleSummaryDto
            {
                UserRoleId = ur.Id,
                RoleId = r.RoleId,
                RoleCode = r.RoleCode,
                RoleName = r.RoleName,
                BranchId = ur.BranchId,
                ExpiresAt = ur.ExpiresAt
            }).ToListAsync(ct);

        var globalPerms = (await GetEffectivePermissionsAsync(tenantId, principalId, null, ct)).OrderBy(x => x).ToList();
        var dataScope = await _dataScopeService.GetEffectiveDataScopeAsync(tenantId, principalId, null, ct);

        // Compute branch-specific effective sets for branches referenced in roles/overrides/scopes
        var branchIds = assignedRoles.Where(r => r.BranchId.HasValue).Select(r => r.BranchId!.Value)
            .Concat(dataScope.AllowedBranchIds)
            .Distinct()
            .ToList();

        var branchPerms = new Dictionary<int, List<string>>();
        foreach (var bId in branchIds)
        {
            branchPerms[bId] = (await GetEffectivePermissionsAsync(tenantId, principalId, bId, ct))
                .OrderBy(x => x)
                .ToList();
        }

        return new MyPermissionsResponseDto
        {
            PrincipalId = principalId,
            TenantId = tenantId,
            PrimaryUserType = principal.PrimaryUserType,
            IsSuperAdmin = isSuperAdmin,
            PermissionVersion = versions.PrincipalVersion,
            TenantPermissionVersion = versions.TenantVersion,
            Roles = assignedRoles,
            GlobalPermissions = globalPerms,
            BranchPermissions = branchPerms,
            DataScope = dataScope
        };
    }

    private async Task<(bool PrincipalActive, long PrincipalVersion, long TenantVersion)> GetVersionStampsAsync(
        string tenantId,
        string principalId,
        CancellationToken ct)
    {
        var principalInfo = await _db.RbacPrincipals
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(p => p.TenantId == tenantId && p.PrincipalId == principalId)
            .Select(p => new { p.IsActive, p.PermissionVersion })
            .FirstOrDefaultAsync(ct);

        if (principalInfo == null || !principalInfo.IsActive)
        {
            return (false, 0, 0);
        }

        var tenantVersion = await _db.RbacCatalogSyncStates
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(s => s.TenantId == tenantId)
            .Select(s => s.TenantPermissionVersion)
            .FirstOrDefaultAsync(ct);

        return (true, principalInfo.PermissionVersion, tenantVersion == 0 ? 1 : tenantVersion);
    }
}

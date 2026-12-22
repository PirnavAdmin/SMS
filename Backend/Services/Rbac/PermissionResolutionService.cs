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

    private static bool IsSensitivePermission(string code, string action)
    {
        if (action is "delete" or "approve" or "reject" or "reverse" or "cancel" or "pay" or "override" or "restore" or "unlock" or "activate")
            return true;
        return code.StartsWith("users.rbac.", StringComparison.OrdinalIgnoreCase)
               || code.StartsWith("settings.system.", StringComparison.OrdinalIgnoreCase);
    }

    public async Task<EffectiveAccessReportDto> GetEffectiveAccessReportAsync(
        string tenantId,
        string principalId,
        int? branchId,
        CancellationToken ct = default)
    {
        var principal = await _db.RbacPrincipals
            .IgnoreQueryFilters()
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.TenantId == tenantId && p.PrincipalId == principalId, ct)
            ?? throw new KeyNotFoundException($"Principal '{principalId}' not found.");

        var versions = await GetVersionStampsAsync(tenantId, principalId, ct);
        var now = DateTime.UtcNow;
        var branchKey = branchId.HasValue && branchId.Value > 0 ? branchId.Value : 0;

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
                  && (ur.BranchId == null || (branchKey > 0 && ur.BranchId == branchKey))
            select new AssignedRoleSummaryDto
            {
                UserRoleId = ur.Id,
                RoleId = r.RoleId,
                RoleCode = r.RoleCode,
                RoleName = r.RoleName,
                BranchId = ur.BranchId,
                ExpiresAt = ur.ExpiresAt
            }).ToListAsync(ct);

        var roleIds = assignedRoles.Select(r => r.RoleId).Distinct().ToList();
        var rolePermPairs = roleIds.Count == 0
            ? new List<(int RoleId, string PermissionCode)>()
            : (await (
                from rp in _db.RbacRolePermissions.IgnoreQueryFilters().AsNoTracking()
                join p in _db.RbacPermissions.AsNoTracking() on rp.PermissionId equals p.PermissionId
                where rp.TenantId == tenantId && roleIds.Contains(rp.RoleId) && p.IsActive && !p.IsPlatformOnly
                select new { rp.RoleId, p.PermissionCode }
            ).ToListAsync(ct)).Select(x => (x.RoleId, x.PermissionCode)).ToList();

        var roleNameById = assignedRoles.GroupBy(r => r.RoleId).ToDictionary(g => g.Key, g => g.First().RoleName);
        var roleCodeLookup = rolePermPairs
            .GroupBy(x => x.PermissionCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Select(x => roleNameById[x.RoleId]).Distinct().ToList(), StringComparer.OrdinalIgnoreCase);

        var overrides = await (
            from uo in _db.RbacUserPermissionOverrides.IgnoreQueryFilters().AsNoTracking()
            join p in _db.RbacPermissions.AsNoTracking() on uo.PermissionId equals p.PermissionId
            where uo.TenantId == tenantId
                  && uo.PrincipalId == principalId
                  && uo.IsActive
                  && (uo.ExpiresAt == null || uo.ExpiresAt > now)
                  && p.IsActive && !p.IsPlatformOnly
                  && (uo.BranchId == null || (branchKey > 0 && uo.BranchId == branchKey))
            select new PermissionOverrideDto
            {
                Id = uo.Id,
                PermissionCode = p.PermissionCode,
                Effect = uo.Effect,
                BranchId = uo.BranchId,
                IsActive = uo.IsActive,
                Reason = uo.Reason,
                ExpiresAt = uo.ExpiresAt
            }).ToListAsync(ct);

        var allCatalogPerms = await _db.RbacPermissions
            .AsNoTracking()
            .Where(p => p.IsActive && !p.IsPlatformOnly)
            .OrderBy(p => p.ModuleCode).ThenBy(p => p.SubmoduleCode).ThenBy(p => p.ScreenCode).ThenBy(p => p.PermissionId)
            .ToListAsync(ct);

        var effectiveSet = principal.IsActive
            ? await GetEffectivePermissionsAsync(tenantId, principalId, branchId, ct)
            : new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var overrideLookup = overrides
            .GroupBy(o => o.PermissionCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);

        var details = new List<EffectivePermissionDetailDto>(allCatalogPerms.Count);
        var conflicts = new List<string>();
        var sensitives = new List<string>();

        foreach (var p in allCatalogPerms)
        {
            var hasRole = roleCodeLookup.TryGetValue(p.PermissionCode, out var rolesForPerm);
            overrideLookup.TryGetValue(p.PermissionCode, out var ovs);
            ovs ??= new List<PermissionOverrideDto>();

            var branchDeny = ovs.Any(o => o.BranchId == branchKey && branchKey > 0 && o.Effect == "Deny");
            var globalDeny = ovs.Any(o => o.BranchId == null && o.Effect == "Deny");
            var branchAllow = ovs.Any(o => o.BranchId == branchKey && branchKey > 0 && o.Effect == "Allow");
            var globalAllow = ovs.Any(o => o.BranchId == null && o.Effect == "Allow");

            var source = !principal.IsActive ? "PrincipalInactive"
                : branchDeny ? "BranchDenyOverride"
                : globalDeny ? "GlobalDenyOverride"
                : branchAllow ? "BranchAllowOverride"
                : globalAllow ? "GlobalAllowOverride"
                : hasRole ? "RoleGrant"
                : "ImplicitDeny";

            var sourceDetails = new List<string>();
            if (hasRole && rolesForPerm != null) sourceDetails.AddRange(rolesForPerm.Select(r => $"Role: {r}"));
            foreach (var o in ovs)
            {
                var scopeLabel = o.BranchId.HasValue ? $"Branch #{o.BranchId}" : "Global";
                sourceDetails.Add($"{o.Effect} Override ({scopeLabel})");
            }

            var hasConflict = (branchDeny || globalDeny) && (hasRole || branchAllow || globalAllow)
                              || ((branchAllow || globalAllow) && (branchDeny || globalDeny));
            var allowed = effectiveSet.Contains(p.PermissionCode);
            var isSensitive = IsSensitivePermission(p.PermissionCode, p.ActionCode);

            if (hasConflict) conflicts.Add(p.PermissionCode);
            if (allowed && isSensitive) sensitives.Add(p.PermissionCode);

            details.Add(new EffectivePermissionDetailDto
            {
                PermissionCode = p.PermissionCode,
                ModuleCode = p.ModuleCode,
                SubmoduleCode = p.SubmoduleCode,
                ScreenCode = p.ScreenCode,
                ActionCode = p.ActionCode,
                DisplayName = p.DisplayName,
                Allowed = allowed,
                Source = source,
                SourceDetails = sourceDetails,
                HasConflict = hasConflict,
                IsSensitive = isSensitive
            });
        }

        // Detect redundant role assignments (role permissions strictly a subset of another assigned role in same scope)
        var redundant = new List<RedundantRoleInfoDto>();
        var permsByRole = rolePermPairs
            .GroupBy(x => x.RoleId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase));

        foreach (var ur in assignedRoles)
        {
            if (ur.RoleCode == "institution_admin") continue;
            var myPerms = permsByRole.GetValueOrDefault(ur.RoleId) ?? new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (myPerms.Count == 0) continue;

            var superset = assignedRoles.FirstOrDefault(other =>
                other.UserRoleId != ur.UserRoleId
                && (other.BranchId == null || other.BranchId == ur.BranchId)
                && (permsByRole.GetValueOrDefault(other.RoleId)?.IsSupersetOf(myPerms) ?? false));

            if (superset != null)
            {
                redundant.Add(new RedundantRoleInfoDto
                {
                    UserRoleId = ur.UserRoleId,
                    RoleId = ur.RoleId,
                    RoleName = ur.RoleName,
                    Reason = $"All {myPerms.Count} permissions are already covered by '{superset.RoleName}'."
                });
            }
        }

        var dataScope = await _dataScopeService.GetEffectiveDataScopeAsync(tenantId, principalId, null, ct);

        return new EffectiveAccessReportDto
        {
            PrincipalId = principal.PrincipalId,
            DisplayName = principal.DisplayName,
            PrimaryUserType = principal.PrimaryUserType,
            BranchId = branchId,
            IsActive = principal.IsActive,
            PermissionVersion = versions.PrincipalVersion,
            TenantPermissionVersion = versions.TenantVersion,
            AssignedRoles = assignedRoles,
            Permissions = details,
            DataScope = dataScope,
            ConflictingPermissions = conflicts,
            SensitivePermissions = sensitives,
            RedundantRoleAssignments = redundant
        };
    }

    public async Task<AccessSimulatorResponseDto> SimulateAccessAsync(
        string tenantId,
        AccessSimulatorRequest request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.PrincipalId))
            throw new ArgumentException("PrincipalId is required.");
        if (string.IsNullOrWhiteSpace(request.PermissionCode))
            throw new ArgumentException("PermissionCode is required.");

        var report = await GetEffectiveAccessReportAsync(tenantId, request.PrincipalId, request.BranchId, ct);
        var permDetail = report.Permissions.FirstOrDefault(p =>
            string.Equals(p.PermissionCode, request.PermissionCode.Trim(), StringComparison.OrdinalIgnoreCase));

        var permAllowed = report.IsActive && (permDetail?.Allowed ?? false);
        var permSource = !report.IsActive ? "PrincipalInactive" : (permDetail?.Source ?? "UnknownPermission");

        var moduleCode = request.PermissionCode.Split('.').FirstOrDefault();
        var dataScope = await _dataScopeService.GetEffectiveDataScopeAsync(tenantId, request.PrincipalId, moduleCode, ct);

        var scopeReasons = new List<string>();
        var scopeAllowed = true;

        if (request.BranchId.HasValue && request.BranchId.Value > 0)
        {
            var branchOk = await _dataScopeService.IsBranchAuthorizedAsync(tenantId, request.PrincipalId, request.BranchId.Value, moduleCode, ct);
            if (!branchOk)
            {
                scopeAllowed = false;
                scopeReasons.Add($"Branch #{request.BranchId.Value} is outside the principal's authorized branch scope.");
            }
            else
            {
                scopeReasons.Add($"Branch #{request.BranchId.Value} authorized.");
            }
        }

        if (request.AcademicYearId.HasValue && request.AcademicYearId.Value > 0 && dataScope.AllowedAcademicYearIds.Count > 0)
        {
            if (!dataScope.AllowedAcademicYearIds.Contains(request.AcademicYearId.Value))
            {
                scopeAllowed = false;
                scopeReasons.Add($"AcademicYear #{request.AcademicYearId.Value} is not in AllowedAcademicYearIds.");
            }
            else
            {
                scopeReasons.Add($"AcademicYear #{request.AcademicYearId.Value} authorized.");
            }
        }

        if (request.ClassId.HasValue && request.ClassId.Value > 0 && !dataScope.AllClasses && dataScope.ClassSections.Count > 0)
        {
            var classMatch = dataScope.ClassSections.Any(cs =>
                cs.ClassId == request.ClassId.Value &&
                (!request.SectionId.HasValue || cs.SectionId == null || cs.SectionId == request.SectionId.Value));
            if (!classMatch)
            {
                scopeAllowed = false;
                scopeReasons.Add($"Class #{request.ClassId.Value} / Section #{request.SectionId} is outside authorized ClassSections.");
            }
            else
            {
                scopeReasons.Add($"Class #{request.ClassId.Value} authorized.");
            }
        }

        if (!string.IsNullOrWhiteSpace(request.ResourceType) && request.ResourceId.HasValue)
        {
            var rType = request.ResourceType.Trim();
            var rId = request.ResourceId.Value;
            if (rType.Equals("HostelBlock", StringComparison.OrdinalIgnoreCase) && dataScope.HostelBlockIds.Count > 0 && !dataScope.HostelBlockIds.Contains(rId))
            {
                scopeAllowed = false;
                scopeReasons.Add($"HostelBlock #{rId} is outside authorized HostelBlockIds.");
            }
            else if (rType.Equals("TransportRoute", StringComparison.OrdinalIgnoreCase) && dataScope.TransportRouteIds.Count > 0 && !dataScope.TransportRouteIds.Contains(rId))
            {
                scopeAllowed = false;
                scopeReasons.Add($"TransportRoute #{rId} is outside authorized TransportRouteIds.");
            }
            else if (rType.Equals("TransportVehicle", StringComparison.OrdinalIgnoreCase) && dataScope.TransportVehicleIds.Count > 0 && !dataScope.TransportVehicleIds.Contains(rId))
            {
                scopeAllowed = false;
                scopeReasons.Add($"TransportVehicle #{rId} is outside authorized TransportVehicleIds.");
            }
            else if (rType.Equals("Student", StringComparison.OrdinalIgnoreCase) && (dataScope.SelfOnly || dataScope.ChildrenOnly) && !dataScope.LinkedStudentIds.Contains((int)rId))
            {
                scopeAllowed = false;
                scopeReasons.Add($"Student #{rId} is not linked to this principal (SelfOnly/ChildrenOnly).");
            }
        }

        var finalAllowed = permAllowed && scopeAllowed;
        var reason = !report.IsActive
            ? "Denied: Principal account is inactive."
            : !permAllowed
                ? $"Denied by permission resolution ({permSource}) for '{request.PermissionCode}'."
                : !scopeAllowed
                    ? $"Denied by data scope check: {string.Join(" ", scopeReasons)}"
                    : $"Allowed via {permSource}.";

        var now = DateTime.UtcNow;
        var matchingOverrides = await (
            from uo in _db.RbacUserPermissionOverrides.IgnoreQueryFilters().AsNoTracking()
            join p in _db.RbacPermissions.AsNoTracking() on uo.PermissionId equals p.PermissionId
            where uo.TenantId == tenantId
                  && uo.PrincipalId == request.PrincipalId
                  && p.PermissionCode == request.PermissionCode
                  && uo.IsActive
                  && (uo.ExpiresAt == null || uo.ExpiresAt > now)
            select new PermissionOverrideDto
            {
                Id = uo.Id,
                PermissionCode = p.PermissionCode,
                Effect = uo.Effect,
                BranchId = uo.BranchId,
                IsActive = uo.IsActive,
                Reason = uo.Reason,
                ExpiresAt = uo.ExpiresAt
            }).ToListAsync(ct);

        return new AccessSimulatorResponseDto
        {
            Allowed = finalAllowed,
            PermissionAllowed = permAllowed,
            ScopeAllowed = scopeAllowed,
            ResolutionReason = reason,
            PermissionSource = permSource,
            ApplicableRoles = permDetail?.SourceDetails.Where(s => s.StartsWith("Role: ")).Select(s => s[6..]).ToList() ?? new(),
            ExplicitOverrides = matchingOverrides,
            EffectiveDataScope = dataScope,
            ScopeValidationResult = scopeReasons.Count == 0 ? "No scope constraints violated." : string.Join(" ", scopeReasons)
        };
    }
}

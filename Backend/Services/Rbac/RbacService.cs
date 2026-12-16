using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Net;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.Rbac;
using SMS.Api.Exceptions;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Services.Rbac;

public class RbacService : IRbacService
{
    private readonly AppDbContext _db;

    public RbacService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<RbacPrincipal> EnsurePrincipalForAccountAsync(
        AppDbContext db,
        string tenantId,
        string accountSource,
        int sourceAccountId,
        string displayName,
        string primaryUserType,
        CancellationToken ct = default)
    {
        var existingAccount = await db.RbacPrincipalAccounts
            .IgnoreQueryFilters()
            .Include(a => a.Principal)
            .FirstOrDefaultAsync(a => a.TenantId == tenantId
                                      && a.AccountSource == accountSource
                                      && a.SourceAccountId == sourceAccountId, ct);

        if (existingAccount?.Principal != null)
        {
            return existingAccount.Principal;
        }

        var principal = new RbacPrincipal
        {
            PrincipalId = Guid.NewGuid().ToString("D"),
            TenantId = tenantId,
            DisplayName = string.IsNullOrWhiteSpace(displayName) ? $"{accountSource} #{sourceAccountId}" : displayName.Trim(),
            PrimaryUserType = string.IsNullOrWhiteSpace(primaryUserType) ? "Staff" : primaryUserType.Trim(),
            PermissionVersion = 1,
            RowVersion = 1,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        db.RbacPrincipals.Add(principal);
        db.RbacPrincipalAccounts.Add(new RbacPrincipalAccount
        {
            TenantId = tenantId,
            PrincipalId = principal.PrincipalId,
            AccountSource = accountSource,
            SourceAccountId = sourceAccountId,
            IsPrimaryLogin = true,
            VerificationStatus = "Verified",
            VerifiedAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        });

        await db.SaveChangesAsync(ct);
        return principal;
    }

    public async Task EnsureDomainLinkAsync(
        AppDbContext db,
        string tenantId,
        string principalId,
        string domainType,
        long domainEntityId,
        bool isPrimary = true,
        CancellationToken ct = default)
    {
        var exists = await db.RbacPrincipalLinks
            .IgnoreQueryFilters()
            .AnyAsync(l => l.TenantId == tenantId && l.DomainType == domainType && l.DomainEntityId == domainEntityId, ct);

        if (exists) return;

        // Polymorphic domain validation against tenant-scoped entities
        var valid = domainType switch
        {
            "Staff" => await db.Staff.AnyAsync(s => s.StaffId == domainEntityId, ct),
            "Student" => await db.Students.IgnoreQueryFilters().AnyAsync(s => s.StudentId == domainEntityId && EF.Property<string>(s, "TenantId") == tenantId, ct),
            "TransportDriver" => await db.TransportDrivers.AnyAsync(d => d.DriverId == domainEntityId, ct),
            "HostelWarden" => await db.HostelWardens.AnyAsync(w => w.WardenId == domainEntityId, ct),
            "TransportAttendant" => await db.TransportAttendants.AnyAsync(a => a.AttendantId == domainEntityId, ct),
            "Parent" => await db.ParentStudentMappings.AnyAsync(p => p.ParentUserId == domainEntityId, ct),
            _ => false
        };

        if (!valid)
        {
            throw new AppException($"Invalid domain link target: {domainType} #{domainEntityId} not found in tenant.", HttpStatusCode.BadRequest);
        }

        db.RbacPrincipalLinks.Add(new RbacPrincipalLink
        {
            TenantId = tenantId,
            PrincipalId = principalId,
            DomainType = domainType,
            DomainEntityId = domainEntityId,
            IsPrimary = isPrimary,
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<List<PermissionCatalogNodeDto>> GetCatalogAsync(bool includePlatformOnly = false, CancellationToken ct = default)
    {
        var query = _db.RbacPermissions.AsNoTracking().Where(p => p.IsActive);
        if (!includePlatformOnly)
        {
            query = query.Where(p => !p.IsPlatformOnly);
        }

        return await query
            .OrderBy(p => p.ModuleCode)
            .ThenBy(p => p.SubmoduleCode)
            .ThenBy(p => p.ScreenCode)
            .ThenBy(p => p.PermissionId)
            .Select(p => new PermissionCatalogNodeDto
            {
                PermissionId = p.PermissionId,
                PermissionCode = p.PermissionCode,
                ModuleCode = p.ModuleCode,
                SubmoduleCode = p.SubmoduleCode,
                ScreenCode = p.ScreenCode,
                ActionCode = p.ActionCode,
                DisplayName = p.DisplayName,
                Description = p.Description
            })
            .ToListAsync(ct);
    }

    public async Task<List<RbacRoleDto>> GetRolesAsync(string tenantId, CancellationToken ct = default)
    {
        var roles = await _db.RbacRoles
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(r => r.TenantId == tenantId && !r.IsDeleted)
            .OrderByDescending(r => r.IsSystemTemplate)
            .ThenBy(r => r.RoleName)
            .ToListAsync(ct);

        var rolePerms = await (
            from rp in _db.RbacRolePermissions.IgnoreQueryFilters().AsNoTracking()
            join p in _db.RbacPermissions.AsNoTracking() on rp.PermissionId equals p.PermissionId
            where rp.TenantId == tenantId && p.IsActive && !p.IsPlatformOnly
            select new { rp.RoleId, p.PermissionCode }
        ).ToListAsync(ct);

        var userCounts = await _db.RbacUserRoles
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(ur => ur.TenantId == tenantId && ur.IsActive)
            .GroupBy(ur => ur.RoleId)
            .Select(g => new { RoleId = g.Key, Count = g.Select(x => x.PrincipalId).Distinct().Count() })
            .ToDictionaryAsync(x => x.RoleId, x => x.Count, ct);

        return roles.Select(r => new RbacRoleDto
        {
            RoleId = r.RoleId,
            RoleCode = r.RoleCode,
            RoleName = r.RoleName,
            Description = r.Description,
            IsSystemTemplate = r.IsSystemTemplate,
            IsActive = r.IsActive,
            RowVersion = r.RowVersion,
            AssignedUserCount = userCounts.GetValueOrDefault(r.RoleId, 0),
            PermissionCodes = rolePerms.Where(rp => rp.RoleId == r.RoleId).Select(rp => rp.PermissionCode).OrderBy(x => x).ToList()
        }).ToList();
    }

    public async Task<RbacRoleDto> CreateRoleAsync(
        string tenantId,
        string actorPrincipalId,
        CreateOrUpdateRoleRequest request,
        string? ipAddress,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.RoleName))
            throw new AppException("RoleName is required.", HttpStatusCode.BadRequest);

        var roleCode = NormalizeRoleCode(string.IsNullOrWhiteSpace(request.RoleCode) ? request.RoleName : request.RoleCode);
        var exists = await _db.RbacRoles.IgnoreQueryFilters()
            .AnyAsync(r => r.TenantId == tenantId && r.RoleCode == roleCode && !r.IsDeleted, ct);
        if (exists)
            throw new AppException($"Role code '{roleCode}' already exists.", HttpStatusCode.Conflict);

        var perms = await ResolveValidSchoolPermissionsAsync(request.PermissionCodes, ct);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var role = new RbacRole
        {
            TenantId = tenantId,
            RoleCode = roleCode,
            RoleName = request.RoleName.Trim(),
            Description = request.Description?.Trim(),
            IsSystemTemplate = false,
            IsActive = request.IsActive,
            IsDeleted = false,
            RowVersion = 1,
            CreatedByPrincipalId = actorPrincipalId,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        _db.RbacRoles.Add(role);
        await _db.SaveChangesAsync(ct);

        foreach (var p in perms)
        {
            _db.RbacRolePermissions.Add(new RbacRolePermission
            {
                TenantId = tenantId,
                RoleId = role.RoleId,
                PermissionId = p.PermissionId,
                GrantedByPrincipalId = actorPrincipalId,
                GrantedAt = DateTime.UtcNow
            });
        }

        await BumpTenantVersionAsync(tenantId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "RoleCreated", "RbacRole", role.RoleId.ToString(), null,
            new { role.RoleCode, role.RoleName, Permissions = perms.Select(x => x.PermissionCode) }, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new RbacRoleDto
        {
            RoleId = role.RoleId,
            RoleCode = role.RoleCode,
            RoleName = role.RoleName,
            Description = role.Description,
            IsSystemTemplate = role.IsSystemTemplate,
            IsActive = role.IsActive,
            RowVersion = role.RowVersion,
            PermissionCodes = perms.Select(p => p.PermissionCode).OrderBy(x => x).ToList()
        };
    }

    public async Task<RbacRoleDto> UpdateRoleAsync(
        string tenantId,
        int roleId,
        string actorPrincipalId,
        CreateOrUpdateRoleRequest request,
        string? ipAddress,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.RoleName))
            throw new AppException("RoleName is required.", HttpStatusCode.BadRequest);

        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        var role = await _db.RbacRoles.IgnoreQueryFilters()
            .FirstOrDefaultAsync(r => r.TenantId == tenantId && r.RoleId == roleId && !r.IsDeleted, ct)
            ?? throw new AppException("Role not found.", HttpStatusCode.NotFound);

        if (request.RowVersion.HasValue && role.RowVersion != request.RowVersion.Value)
            throw new AppException("Role was modified concurrently by another administrator. Please reload.", HttpStatusCode.Conflict);

        if (role.RoleCode == "institution_admin" && !request.IsActive)
            throw new AppException("The Institution Admin role cannot be disabled.", HttpStatusCode.Conflict);

        var perms = await ResolveValidSchoolPermissionsAsync(request.PermissionCodes, ct);

        var existingPerms = await _db.RbacRolePermissions.IgnoreQueryFilters()
            .Where(rp => rp.TenantId == tenantId && rp.RoleId == roleId)
            .ToListAsync(ct);

        var beforeSnapshot = new
        {
            role.RoleName,
            role.IsActive,
            PermissionCount = existingPerms.Count
        };

        role.RoleName = request.RoleName.Trim();
        role.Description = request.Description?.Trim();
        role.IsActive = request.IsActive;
        role.RowVersion += 1;
        role.UpdatedAt = DateTime.UtcNow;

        _db.RbacRolePermissions.RemoveRange(existingPerms);
        foreach (var p in perms)
        {
            _db.RbacRolePermissions.Add(new RbacRolePermission
            {
                TenantId = tenantId,
                RoleId = role.RoleId,
                PermissionId = p.PermissionId,
                GrantedByPrincipalId = actorPrincipalId,
                GrantedAt = DateTime.UtcNow
            });
        }

        await BumpTenantVersionAsync(tenantId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "RoleUpdated", "RbacRole", role.RoleId.ToString(), beforeSnapshot,
            new { role.RoleName, role.IsActive, Permissions = perms.Select(x => x.PermissionCode) }, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new RbacRoleDto
        {
            RoleId = role.RoleId,
            RoleCode = role.RoleCode,
            RoleName = role.RoleName,
            Description = role.Description,
            IsSystemTemplate = role.IsSystemTemplate,
            IsActive = role.IsActive,
            RowVersion = role.RowVersion,
            PermissionCodes = perms.Select(p => p.PermissionCode).OrderBy(x => x).ToList()
        };
    }

    public async Task DeleteRoleAsync(
        string tenantId,
        int roleId,
        string actorPrincipalId,
        string? ipAddress,
        CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        var role = await _db.RbacRoles.IgnoreQueryFilters()
            .FirstOrDefaultAsync(r => r.TenantId == tenantId && r.RoleId == roleId && !r.IsDeleted, ct)
            ?? throw new AppException("Role not found.", HttpStatusCode.NotFound);

        if (role.IsSystemTemplate || role.RoleCode == "institution_admin")
            throw new AppException("System template roles cannot be deleted; you may edit permissions or disable non-admin roles.", HttpStatusCode.Conflict);

        role.IsDeleted = true;
        role.IsActive = false;
        role.RowVersion += 1;
        role.UpdatedAt = DateTime.UtcNow;

        await BumpTenantVersionAsync(tenantId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "RoleDeleted", "RbacRole", role.RoleId.ToString(),
            new { role.RoleCode, role.RoleName }, null, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<List<PrincipalSummaryDto>> GetPrincipalsAsync(string tenantId, string? search = null, CancellationToken ct = default)
    {
        var query = _db.RbacPrincipals
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(p => p.TenantId == tenantId && p.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(p => p.DisplayName.Contains(term) || p.PrimaryUserType.Contains(term));
        }

        var principals = await query
            .OrderBy(p => p.DisplayName)
            .Take(200)
            .ToListAsync(ct);

        var pIds = principals.Select(p => p.PrincipalId).ToList();

        var accounts = await _db.RbacPrincipalAccounts.IgnoreQueryFilters().AsNoTracking()
            .Where(a => a.TenantId == tenantId && pIds.Contains(a.PrincipalId))
            .ToListAsync(ct);

        var links = await _db.RbacPrincipalLinks.IgnoreQueryFilters().AsNoTracking()
            .Where(l => l.TenantId == tenantId && pIds.Contains(l.PrincipalId))
            .ToListAsync(ct);

        var userRoles = await (
            from ur in _db.RbacUserRoles.IgnoreQueryFilters().AsNoTracking()
            join r in _db.RbacRoles.IgnoreQueryFilters().AsNoTracking() on new { ur.TenantId, ur.RoleId } equals new { r.TenantId, r.RoleId }
            where ur.TenantId == tenantId && pIds.Contains(ur.PrincipalId) && ur.IsActive && !r.IsDeleted
            select new { ur.Id, ur.PrincipalId, r.RoleId, r.RoleCode, r.RoleName, ur.BranchId, ur.ExpiresAt }
        ).ToListAsync(ct);

        var overrides = await (
            from uo in _db.RbacUserPermissionOverrides.IgnoreQueryFilters().AsNoTracking()
            join p in _db.RbacPermissions.AsNoTracking() on uo.PermissionId equals p.PermissionId
            where uo.TenantId == tenantId && pIds.Contains(uo.PrincipalId) && uo.IsActive
            select new { uo.PrincipalId, uo.Id, p.PermissionCode, uo.Effect, uo.BranchId, uo.IsActive, uo.Reason, uo.ExpiresAt }
        ).ToListAsync(ct);

        var scopes = await _db.RbacUserDataScopes.IgnoreQueryFilters().AsNoTracking()
            .Where(s => s.TenantId == tenantId && pIds.Contains(s.PrincipalId) && s.IsActive)
            .ToListAsync(ct);

        return principals.Select(p => new PrincipalSummaryDto
        {
            PrincipalId = p.PrincipalId,
            DisplayName = p.DisplayName,
            PrimaryUserType = p.PrimaryUserType,
            IsActive = p.IsActive,
            Accounts = accounts.Where(a => a.PrincipalId == p.PrincipalId).Select(a => new PrincipalAccountInfoDto
            {
                AccountMapId = a.AccountMapId,
                AccountSource = a.AccountSource,
                SourceAccountId = a.SourceAccountId,
                VerificationStatus = a.VerificationStatus,
                IsPrimaryLogin = a.IsPrimaryLogin
            }).ToList(),
            DomainLinks = links.Where(l => l.PrincipalId == p.PrincipalId).Select(l => new PrincipalLinkInfoDto
            {
                LinkId = l.LinkId,
                DomainType = l.DomainType,
                DomainEntityId = l.DomainEntityId,
                IsPrimary = l.IsPrimary
            }).ToList(),
            Roles = userRoles.Where(r => r.PrincipalId == p.PrincipalId).Select(r => new AssignedRoleSummaryDto
            {
                UserRoleId = r.Id,
                RoleId = r.RoleId,
                RoleCode = r.RoleCode,
                RoleName = r.RoleName,
                BranchId = r.BranchId,
                ExpiresAt = r.ExpiresAt
            }).ToList(),
            Overrides = overrides.Where(o => o.PrincipalId == p.PrincipalId).Select(o => new PermissionOverrideDto
            {
                Id = o.Id,
                PermissionCode = o.PermissionCode,
                Effect = o.Effect,
                BranchId = o.BranchId,
                IsActive = o.IsActive,
                Reason = o.Reason,
                ExpiresAt = o.ExpiresAt
            }).ToList(),
            DataScopes = scopes.Where(s => s.PrincipalId == p.PrincipalId).Select(s => new DataScopeEntryDto
            {
                ScopeId = s.ScopeId,
                ModuleCode = s.ModuleCode,
                ScopeType = s.ScopeType,
                ScopeEffect = s.ScopeEffect,
                BranchId = s.BranchId,
                AcademicYearId = s.AcademicYearId,
                ClassId = s.ClassId,
                SectionId = s.SectionId,
                SubjectId = s.SubjectId,
                EntityId = s.EntityId,
                IsActive = s.IsActive
            }).ToList()
        }).ToList();
    }

    public async Task AssignRoleToPrincipalAsync(
        string tenantId,
        string targetPrincipalId,
        string actorPrincipalId,
        AssignUserRoleRequest request,
        string? ipAddress,
        CancellationToken ct = default)
    {
        if (request.BranchId.HasValue && request.BranchId.Value <= 0)
            throw new AppException("BranchId must be positive or null.", HttpStatusCode.BadRequest);

        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        var branchKey = request.BranchId ?? 0;
        var existing = await _db.RbacUserRoles.IgnoreQueryFilters()
            .Include(ur => ur.Role)
            .FirstOrDefaultAsync(ur => ur.TenantId == tenantId
                                       && ur.PrincipalId == targetPrincipalId
                                       && ur.RoleId == request.RoleId
                                       && ur.BranchKey == branchKey, ct);

        if (existing != null)
        {
            if (existing.Role?.RoleCode == "institution_admin"
                && request.ExpiresAt.HasValue
                && request.ExpiresAt.Value <= DateTime.UtcNow)
            {
                await EnsureNotLastInstitutionAdminAsync(tenantId, targetPrincipalId, ct);
            }
            existing.IsActive = true;
            existing.EffectiveFrom = request.EffectiveFrom;
            existing.ExpiresAt = request.ExpiresAt;
            existing.AssignedByPrincipalId = actorPrincipalId;
            existing.AssignedAt = DateTime.UtcNow;
        }
        else
        {
            _db.RbacUserRoles.Add(new RbacUserRole
            {
                TenantId = tenantId,
                PrincipalId = targetPrincipalId,
                RoleId = request.RoleId,
                BranchId = request.BranchId,
                EffectiveFrom = request.EffectiveFrom,
                ExpiresAt = request.ExpiresAt,
                IsActive = true,
                AssignedByPrincipalId = actorPrincipalId,
                AssignedAt = DateTime.UtcNow
            });
        }

        await BumpPrincipalVersionAsync(tenantId, targetPrincipalId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "RoleAssigned", "RbacPrincipal", targetPrincipalId, null, request, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task RevokeRoleFromPrincipalAsync(
        string tenantId,
        long userRoleId,
        string actorPrincipalId,
        string? ipAddress,
        CancellationToken ct = default)
    {
        try
        {
            await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

            var assignment = await _db.RbacUserRoles.IgnoreQueryFilters()
                .Include(ur => ur.Role)
                .FirstOrDefaultAsync(ur => ur.TenantId == tenantId && ur.Id == userRoleId, ct)
                ?? throw new AppException("Role assignment not found.", HttpStatusCode.NotFound);

            if (assignment.Role?.RoleCode == "institution_admin" && assignment.IsActive)
            {
                await EnsureNotLastInstitutionAdminAsync(tenantId, assignment.PrincipalId, ct);
            }

            assignment.IsActive = false;
            await BumpPrincipalVersionAsync(tenantId, assignment.PrincipalId, ct);
            await WriteAuditAsync(tenantId, actorPrincipalId, "RoleRevoked", "RbacPrincipal", assignment.PrincipalId,
                new { assignment.RoleId, assignment.BranchId }, null, ipAddress, ct);
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (Exception ex) when (IsTransientDeadlock(ex))
        {
            throw new AppException("Concurrent role modification detected. Please retry.", HttpStatusCode.Conflict);
        }
    }

    public async Task UpsertOverrideAsync(
        string tenantId,
        string targetPrincipalId,
        string actorPrincipalId,
        UpsertPermissionOverrideRequest request,
        string? ipAddress,
        CancellationToken ct = default)
    {
        if (request.Effect is not ("Allow" or "Deny"))
            throw new AppException("Effect must be 'Allow' or 'Deny'.", HttpStatusCode.BadRequest);

        var perm = await _db.RbacPermissions
            .FirstOrDefaultAsync(p => p.PermissionCode == request.PermissionCode && p.IsActive && !p.IsPlatformOnly, ct)
            ?? throw new AppException($"Invalid or platform-only permission '{request.PermissionCode}'.", HttpStatusCode.BadRequest);

        var branchKey = request.BranchId ?? 0;
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var existing = await _db.RbacUserPermissionOverrides.IgnoreQueryFilters()
            .FirstOrDefaultAsync(o => o.TenantId == tenantId
                                      && o.PrincipalId == targetPrincipalId
                                      && o.PermissionId == perm.PermissionId
                                      && o.BranchKey == branchKey, ct);

        if (existing != null)
        {
            existing.Effect = request.Effect;
            existing.IsActive = request.IsActive;
            existing.Reason = request.Reason;
            existing.ExpiresAt = request.ExpiresAt;
        }
        else
        {
            _db.RbacUserPermissionOverrides.Add(new RbacUserPermissionOverride
            {
                TenantId = tenantId,
                PrincipalId = targetPrincipalId,
                PermissionId = perm.PermissionId,
                Effect = request.Effect,
                BranchId = request.BranchId,
                IsActive = request.IsActive,
                Reason = request.Reason,
                ExpiresAt = request.ExpiresAt,
                CreatedByPrincipalId = actorPrincipalId,
                CreatedAt = DateTime.UtcNow
            });
        }

        await BumpPrincipalVersionAsync(tenantId, targetPrincipalId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "OverrideSet", "RbacPrincipal", targetPrincipalId, null, request, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task RemoveOverrideAsync(string tenantId, long overrideId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var entity = await _db.RbacUserPermissionOverrides.IgnoreQueryFilters()
            .FirstOrDefaultAsync(o => o.TenantId == tenantId && o.Id == overrideId, ct)
            ?? throw new AppException("Override not found.", HttpStatusCode.NotFound);

        entity.IsActive = false;
        await BumpPrincipalVersionAsync(tenantId, entity.PrincipalId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "OverrideRevoked", "RbacPrincipal", entity.PrincipalId, new { entity.Id, entity.PermissionId }, null, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task AddDataScopeAsync(
        string tenantId,
        string targetPrincipalId,
        string actorPrincipalId,
        UpsertDataScopeRequest request,
        string? ipAddress,
        CancellationToken ct = default)
    {
        if (request.BranchId.HasValue && request.BranchId.Value <= 0)
            throw new AppException("BranchId must be positive or null.", HttpStatusCode.BadRequest);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var scope = new RbacUserDataScope
        {
            TenantId = tenantId,
            PrincipalId = targetPrincipalId,
            ModuleCode = string.IsNullOrWhiteSpace(request.ModuleCode) ? null : request.ModuleCode.Trim(),
            ScopeType = request.ScopeType,
            ScopeEffect = request.ScopeEffect,
            BranchId = request.BranchId,
            AcademicYearId = request.AcademicYearId,
            ClassId = request.ClassId,
            SectionId = request.SectionId,
            SubjectId = request.SubjectId,
            EntityId = request.EntityId,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };
        _db.RbacUserDataScopes.Add(scope);
        await BumpPrincipalVersionAsync(tenantId, targetPrincipalId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "DataScopeAdded", "RbacPrincipal", targetPrincipalId, null, request, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task RemoveDataScopeAsync(string tenantId, long scopeId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var scope = await _db.RbacUserDataScopes.IgnoreQueryFilters()
            .FirstOrDefaultAsync(s => s.TenantId == tenantId && s.ScopeId == scopeId, ct)
            ?? throw new AppException("Data scope not found.", HttpStatusCode.NotFound);

        scope.IsActive = false;
        await BumpPrincipalVersionAsync(tenantId, scope.PrincipalId, ct);
        await WriteAuditAsync(tenantId, actorPrincipalId, "DataScopeRemoved", "RbacPrincipal", scope.PrincipalId, new { scope.ScopeId, scope.ScopeType }, null, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<List<MergeCandidateDto>> GetMergeCandidatesAsync(string tenantId, CancellationToken ct = default)
    {
        return await (
            from mc in _db.RbacPrincipalMergeCandidates.IgnoreQueryFilters().AsNoTracking()
            join p1 in _db.RbacPrincipals.IgnoreQueryFilters().AsNoTracking() on new { mc.TenantId, Id = mc.PrimaryPrincipalId } equals new { p1.TenantId, Id = p1.PrincipalId }
            join p2 in _db.RbacPrincipals.IgnoreQueryFilters().AsNoTracking() on new { mc.TenantId, Id = mc.SecondaryPrincipalId } equals new { p2.TenantId, Id = p2.PrincipalId }
            where mc.TenantId == tenantId && mc.Status == "Pending"
            orderby mc.CreatedAt descending
            select new MergeCandidateDto
            {
                CandidateId = mc.CandidateId,
                PrimaryPrincipalId = mc.PrimaryPrincipalId,
                PrimaryDisplayName = p1.DisplayName,
                SecondaryPrincipalId = mc.SecondaryPrincipalId,
                SecondaryDisplayName = p2.DisplayName,
                MatchReason = mc.MatchReason,
                Status = mc.Status,
                CreatedAt = mc.CreatedAt
            }).ToListAsync(ct);
    }

    public async Task ExecuteMergeAsync(
        string tenantId,
        long candidateId,
        string actorPrincipalId,
        ExecuteMergeRequest request,
        string? ipAddress,
        CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        var candidate = await _db.RbacPrincipalMergeCandidates.IgnoreQueryFilters()
            .FirstOrDefaultAsync(c => c.TenantId == tenantId && c.CandidateId == candidateId && c.Status == "Pending", ct)
            ?? throw new AppException("Pending merge candidate not found.", HttpStatusCode.NotFound);

        var p1Id = candidate.PrimaryPrincipalId;
        var p2Id = candidate.SecondaryPrincipalId;

        // Lock both principals in deterministic order to avoid deadlocks
        var orderedIds = string.CompareOrdinal(p1Id, p2Id) <= 0 ? new[] { p1Id, p2Id } : new[] { p2Id, p1Id };
        await _db.Database.ExecuteSqlRawAsync(
            "SELECT PrincipalId FROM rbac_principals WHERE TenantId = {0} AND PrincipalId IN ({1}, {2}) ORDER BY PrincipalId FOR UPDATE",
            new object[] { tenantId, orderedIds[0], orderedIds[1] }, ct);

        var p1 = await _db.RbacPrincipals.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.TenantId == tenantId && p.PrincipalId == p1Id && p.IsActive, ct)
            ?? throw new AppException("Primary principal is inactive or missing.", HttpStatusCode.Conflict);
        var p2 = await _db.RbacPrincipals.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.TenantId == tenantId && p.PrincipalId == p2Id && p.IsActive, ct)
            ?? throw new AppException("Secondary principal is inactive or missing.", HttpStatusCode.Conflict);

        // 1. Re-point login accounts
        var p2Accounts = await _db.RbacPrincipalAccounts.IgnoreQueryFilters()
            .Where(a => a.TenantId == tenantId && a.PrincipalId == p2Id).ToListAsync(ct);
        foreach (var acc in p2Accounts)
        {
            acc.PrincipalId = p1Id;
            acc.VerificationStatus = "Verified";
            acc.VerifiedByPrincipalId = actorPrincipalId;
            acc.VerifiedAt = DateTime.UtcNow;
            acc.IsPrimaryLogin = false;
        }

        // 2. Re-point domain links (deduplicating)
        var p1LinkKeys = await _db.RbacPrincipalLinks.IgnoreQueryFilters()
            .Where(l => l.TenantId == tenantId && l.PrincipalId == p1Id)
            .Select(l => new { l.DomainType, l.DomainEntityId })
            .ToListAsync(ct);
        var p2Links = await _db.RbacPrincipalLinks.IgnoreQueryFilters()
            .Where(l => l.TenantId == tenantId && l.PrincipalId == p2Id).ToListAsync(ct);
        foreach (var link in p2Links)
        {
            if (p1LinkKeys.Any(k => k.DomainType == link.DomainType && k.DomainEntityId == link.DomainEntityId))
                _db.RbacPrincipalLinks.Remove(link);
            else
                link.PrincipalId = p1Id;
        }

        // 3. Reconcile Roles (only explicitly confirmed TransferRoleIds are transferred; others deactivated)
        var p1Roles = await _db.RbacUserRoles.IgnoreQueryFilters()
            .Where(ur => ur.TenantId == tenantId && ur.PrincipalId == p1Id && ur.IsActive).ToListAsync(ct);
        var p2Roles = await _db.RbacUserRoles.IgnoreQueryFilters()
            .Where(ur => ur.TenantId == tenantId && ur.PrincipalId == p2Id).ToListAsync(ct);
        foreach (var ur in p2Roles)
        {
            var transfer = request.TransferRoleIds.Contains(ur.RoleId)
                           && !p1Roles.Any(x => x.RoleId == ur.RoleId && x.BranchKey == ur.BranchKey);
            if (transfer && ur.IsActive)
                ur.PrincipalId = p1Id;
            else
                ur.IsActive = false;
        }

        // 4. Reconcile Overrides (Deny ALWAYS transfers and wins over Allow; Allow transfers only if confirmed)
        var p1Overrides = await _db.RbacUserPermissionOverrides.IgnoreQueryFilters()
            .Where(o => o.TenantId == tenantId && o.PrincipalId == p1Id && o.IsActive).ToListAsync(ct);
        var p2Overrides = await _db.RbacUserPermissionOverrides.IgnoreQueryFilters()
            .Where(o => o.TenantId == tenantId && o.PrincipalId == p2Id && o.IsActive).ToListAsync(ct);
        foreach (var ov in p2Overrides)
        {
            var conflict = p1Overrides.FirstOrDefault(x => x.PermissionId == ov.PermissionId && x.BranchKey == ov.BranchKey);
            if (ov.Effect == "Deny")
            {
                if (conflict != null) conflict.Effect = "Deny";
                else ov.PrincipalId = p1Id;
            }
            else if (request.TransferAllowOverrideIds.Contains(ov.Id) && conflict == null)
            {
                ov.PrincipalId = p1Id;
            }
            else
            {
                ov.IsActive = false;
            }
        }

        // 5. Archive P2, bump versions, update candidate, audit
        p2.IsActive = false;
        p2.MergedIntoPrincipalId = p1Id;
        p2.PermissionVersion += 1;
        p2.UpdatedAt = DateTime.UtcNow;

        p1.PermissionVersion += 1;
        p1.UpdatedAt = DateTime.UtcNow;

        candidate.Status = "Merged";
        candidate.ReviewedByPrincipalId = actorPrincipalId;
        candidate.ReviewedAt = DateTime.UtcNow;

        await WriteAuditAsync(tenantId, actorPrincipalId, "PrincipalMerged", "RbacPrincipal", p1Id,
            new { Primary = p1Id, Secondary = p2Id }, request, ipAddress, ct);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task DismissMergeCandidateAsync(string tenantId, long candidateId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default)
    {
        var candidate = await _db.RbacPrincipalMergeCandidates.IgnoreQueryFilters()
            .FirstOrDefaultAsync(c => c.TenantId == tenantId && c.CandidateId == candidateId && c.Status == "Pending", ct)
            ?? throw new AppException("Pending merge candidate not found.", HttpStatusCode.NotFound);

        candidate.Status = "Dismissed";
        candidate.ReviewedByPrincipalId = actorPrincipalId;
        candidate.ReviewedAt = DateTime.UtcNow;

        await WriteAuditAsync(tenantId, actorPrincipalId, "MergeDismissed", "RbacPrincipalMergeCandidate", candidateId.ToString(), null, null, ipAddress, ct);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<List<RbacAuditLogDto>> GetAuditLogsAsync(string tenantId, int limit = 100, CancellationToken ct = default)
    {
        return await _db.RbacAuditLogs
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(a => a.TenantId == tenantId)
            .OrderByDescending(a => a.CreatedAt)
            .Take(Math.Clamp(limit, 1, 500))
            .Select(a => new RbacAuditLogDto
            {
                AuditId = a.AuditId,
                ActorPrincipalId = a.ActorPrincipalId,
                ActionType = a.ActionType,
                TargetType = a.TargetType,
                TargetId = a.TargetId,
                BeforeJson = a.BeforeJson,
                AfterJson = a.AfterJson,
                CreatedAt = a.CreatedAt
            })
            .ToListAsync(ct);
    }

    private async Task<List<RbacPermission>> ResolveValidSchoolPermissionsAsync(List<string> codes, CancellationToken ct)
    {
        var distinct = (codes ?? new List<string>()).Where(c => !string.IsNullOrWhiteSpace(c)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (distinct.Count == 0) return new List<RbacPermission>();

        var perms = await _db.RbacPermissions
            .Where(p => distinct.Contains(p.PermissionCode) && p.IsActive && !p.IsPlatformOnly)
            .ToListAsync(ct);

        return perms;
    }

    private async Task EnsureNotLastInstitutionAdminAsync(string tenantId, string targetPrincipalId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        // Explicit InnoDB row lock on the institution_admin role row to serialize concurrent revocations/deactivations
        await _db.Database.ExecuteSqlRawAsync(
            "SELECT RoleId FROM rbac_roles WHERE TenantId = {0} AND RoleCode = 'institution_admin' FOR UPDATE",
            new object[] { tenantId }, ct);

        var adminRoleIds = await _db.RbacRoles.IgnoreQueryFilters()
            .Where(r => r.TenantId == tenantId && r.RoleCode == "institution_admin" && r.IsActive && !r.IsDeleted)
            .Select(r => r.RoleId)
            .ToListAsync(ct);

        if (adminRoleIds.Count == 0) return;

        await _db.Database.ExecuteSqlRawAsync(
            "SELECT Id FROM rbac_user_roles WHERE TenantId = {0} AND IsActive = 1 FOR UPDATE",
            new object[] { tenantId }, ct);

        var otherActiveAdminCount = await (
            from ur in _db.RbacUserRoles.IgnoreQueryFilters()
            join p in _db.RbacPrincipals.IgnoreQueryFilters() on new { ur.TenantId, ur.PrincipalId } equals new { p.TenantId, p.PrincipalId }
            where ur.TenantId == tenantId
                  && adminRoleIds.Contains(ur.RoleId)
                  && ur.PrincipalId != targetPrincipalId
                  && ur.IsActive
                  && (ur.EffectiveFrom == null || ur.EffectiveFrom <= now)
                  && (ur.ExpiresAt == null || ur.ExpiresAt > now)
                  && p.IsActive
            select ur.PrincipalId
        ).Distinct().CountAsync(ct);

        if (otherActiveAdminCount < 1)
        {
            throw new AppException("Cannot revoke the last active Institution Admin in this institution.", HttpStatusCode.Conflict);
        }
    }

    private static bool IsTransientDeadlock(Exception ex)
    {
        var msg = ex.ToString();
        return msg.Contains("Deadlock", StringComparison.OrdinalIgnoreCase) || msg.Contains("1213");
    }

    private async Task BumpPrincipalVersionAsync(string tenantId, string principalId, CancellationToken ct)
    {
        await _db.Database.ExecuteSqlRawAsync(
            "UPDATE rbac_principals SET PermissionVersion = PermissionVersion + 1, UpdatedAt = {0} WHERE TenantId = {1} AND PrincipalId = {2}",
            new object[] { DateTime.UtcNow, tenantId, principalId }, ct);
    }

    private async Task BumpTenantVersionAsync(string tenantId, CancellationToken ct)
    {
        var affected = await _db.Database.ExecuteSqlRawAsync(
            "UPDATE rbac_catalog_sync_state SET TenantPermissionVersion = TenantPermissionVersion + 1, LastSyncedAt = {0} WHERE TenantId = {1}",
            new object[] { DateTime.UtcNow, tenantId }, ct);

        if (affected == 0)
        {
            _db.RbacCatalogSyncStates.Add(new RbacCatalogSyncState
            {
                TenantId = tenantId,
                TenantPermissionVersion = 2,
                CatalogVersion = PermissionCatalogDefinition.CurrentCatalogVersion,
                LastSyncedAt = DateTime.UtcNow
            });
        }
    }

    private Task WriteAuditAsync(
        string tenantId,
        string? actorPrincipalId,
        string actionType,
        string targetType,
        string targetId,
        object? beforeObj,
        object? afterObj,
        string? ipAddress,
        CancellationToken ct)
    {
        _db.RbacAuditLogs.Add(new RbacAuditLog
        {
            TenantId = tenantId,
            ActorPrincipalId = actorPrincipalId,
            ActionType = actionType,
            TargetType = targetType,
            TargetId = targetId,
            BeforeJson = beforeObj == null ? null : JsonSerializer.Serialize(beforeObj),
            AfterJson = afterObj == null ? null : JsonSerializer.Serialize(afterObj),
            IpAddress = ipAddress,
            CreatedAt = DateTime.UtcNow
        });
        return Task.CompletedTask;
    }

    private static string NormalizeRoleCode(string name)
    {
        var chars = name.Trim().ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : '_').ToArray();
        var collapsed = string.Join("_", new string(chars).Split('_', StringSplitOptions.RemoveEmptyEntries));
        return string.IsNullOrWhiteSpace(collapsed) ? $"role_{Guid.NewGuid():N}"[..16] : collapsed;
    }
}

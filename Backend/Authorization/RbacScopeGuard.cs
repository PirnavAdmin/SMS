using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.Rbac;
using SMS.Api.Models;
using SMS.Api.Services.Rbac;

namespace SMS.Api.Authorization;

public sealed record RbacScopeContext(
    string TenantId,
    string? PrincipalId,
    bool IsSuperAdmin,
    EffectiveDataScopeDto Scope
);

public interface IRbacScopeGuard
{
    Task<RbacScopeContext> ResolveContextAsync(ClaimsPrincipal user, string moduleCode, CancellationToken ct = default);
    Task<int?> ResolveBranchIdAsync(string? branchIdentifier, CancellationToken ct = default);
    Task<bool> IsBranchAuthorizedAsync(RbacScopeContext ctx, int branchId);
    Task<bool> IsBranchAuthorizedAsync(RbacScopeContext ctx, string? branchIdentifier, CancellationToken ct = default);
    Task<bool> IsAcademicYearValidAsync(string? academicYearIdentifier, bool requireActive = false, CancellationToken ct = default);
    Task<bool> IsExamClassSectionSubjectAuthorizedAsync(RbacScopeContext ctx, string? className, string? sectionName, string? subjectCode, bool requireSubjectMatch, CancellationToken ct = default);
    Task<bool> IsHostelResourceAuthorizedAsync(RbacScopeContext ctx, long? hostelOrBlockId = null, CancellationToken ct = default);
    Task<(bool Allowed, HashSet<long> AllowedRouteIds, HashSet<long> AllowedVehicleIds)> GetTransportResourceScopeAsync(RbacScopeContext ctx, CancellationToken ct = default);
    Task<bool> IsTransportRouteAuthorizedAsync(RbacScopeContext ctx, long? routeId, CancellationToken ct = default);
    Task<bool> IsTransportVehicleAuthorizedAsync(RbacScopeContext ctx, long? vehicleId, CancellationToken ct = default);
    Task<HashSet<string>> GetAllowedBranchNamesAsync(RbacScopeContext ctx, CancellationToken ct = default);
    Task<bool> IsStudentAuthorizedAsync(RbacScopeContext ctx, int studentId, CancellationToken ct = default);
    Task<(bool Allowed, int? TargetStudentId)> ResolveAndAuthorizeStudentAsync(RbacScopeContext ctx, int? requestedStudentId, CancellationToken ct = default);
    Task<bool> HasPermissionAsync(RbacScopeContext ctx, string permissionCode, int? branchId = null, CancellationToken ct = default);
}

public sealed class RbacScopeGuard : IRbacScopeGuard
{
    private readonly AppDbContext _db;
    private readonly IMultiTenantContextAccessor<AppTenantInfo> _tenantAccessor;
    private readonly IPermissionResolutionService _permissionService;
    private readonly IDataScopeService _dataScopeService;

    public RbacScopeGuard(
        AppDbContext db,
        IMultiTenantContextAccessor<AppTenantInfo> tenantAccessor,
        IPermissionResolutionService permissionService,
        IDataScopeService dataScopeService)
    {
        _db = db;
        _tenantAccessor = tenantAccessor;
        _permissionService = permissionService;
        _dataScopeService = dataScopeService;
    }

    public async Task<RbacScopeContext> ResolveContextAsync(
        ClaimsPrincipal user,
        string moduleCode,
        CancellationToken ct = default)
    {
        var tenantId = _tenantAccessor.MultiTenantContext?.TenantInfo?.Id
                       ?? user.FindFirstValue("TenantId")
                       ?? "tenant-default";
        var isSuperAdmin = user.IsInRole("SuperAdmin") || user.IsInRole("Super Admin");
        var principalId = await _permissionService.ResolvePrincipalIdAsync(user, tenantId, ct);

        EffectiveDataScopeDto scope;
        if (isSuperAdmin)
        {
            scope = new EffectiveDataScopeDto { AllBranches = true, AllClasses = true, AllSubjects = true };
        }
        else if (string.IsNullOrEmpty(principalId))
        {
            scope = new EffectiveDataScopeDto(); // Fail closed
        }
        else
        {
            scope = await _dataScopeService.GetEffectiveDataScopeAsync(tenantId, principalId, moduleCode, ct);
        }

        return new RbacScopeContext(tenantId, principalId, isSuperAdmin, scope);
    }

    public async Task<int?> ResolveBranchIdAsync(string? branchIdentifier, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(branchIdentifier) ||
            branchIdentifier.Equals("ALL", StringComparison.OrdinalIgnoreCase) ||
            branchIdentifier.Equals("All Branches", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var trimmed = branchIdentifier.Trim();
        if (int.TryParse(trimmed, out var parsedId) && parsedId > 0)
        {
            return parsedId;
        }

        var lower = trimmed.ToLowerInvariant();
        var matches = await _db.Branches
            .AsNoTracking()
            .Where(b => b.BranchName.ToLower() == lower)
            .Select(b => b.BranchId)
            .Take(2)
            .ToListAsync(ct);

        // Fail closed if missing or ambiguous duplicate branch names exist
        return matches.Count == 1 ? matches[0] : null;
    }

    public async Task<bool> IsAcademicYearValidAsync(
        string? academicYearIdentifier,
        bool requireActive = false,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(academicYearIdentifier) ||
            academicYearIdentifier.Equals("ALL", StringComparison.OrdinalIgnoreCase) ||
            academicYearIdentifier.Equals("All Academic Years", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var trimmed = academicYearIdentifier.Trim();
        var query = _db.AcademicYears.AsNoTracking().Where(ay => !ay.IsDeleted);
        if (requireActive)
        {
            query = query.Where(ay => ay.IsActive);
        }

        if (int.TryParse(trimmed, out var ayId) && ayId > 0)
        {
            return await query.AnyAsync(ay => ay.AcademicYearId == ayId, ct);
        }

        var lower = trimmed.ToLowerInvariant();
        return await query.AnyAsync(ay => ay.AcademicYearName.ToLower() == lower, ct);
    }

    public async Task<bool> IsExamClassSectionSubjectAuthorizedAsync(
        RbacScopeContext ctx,
        string? className,
        string? sectionName,
        string? subjectCode,
        bool requireSubjectMatch,
        CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin) return true;
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return false;

        if (!ctx.Scope.AllBranches && ctx.Scope.AllowedBranchIds.Count == 0)
            return false;

        if (string.IsNullOrWhiteSpace(className))
            return ctx.Scope.AllClasses && (!requireSubjectMatch || ctx.Scope.AllSubjects);

        var normClass = className.Trim().ToLowerInvariant();
        var classEntity = await _db.Classes
            .AsNoTracking()
            .Where(c => c.ClassName != null && c.ClassName.ToLower() == normClass)
            .Select(c => new { c.ClassId, c.CampusLocation })
            .FirstOrDefaultAsync(ct);

        if (classEntity == null)
        {
            return ctx.Scope.AllClasses && ctx.Scope.AllBranches && ctx.Scope.RestrictedBranchIds.Count == 0
                   && (!requireSubjectMatch || ctx.Scope.AllSubjects);
        }

        if (!string.IsNullOrWhiteSpace(classEntity.CampusLocation) &&
            (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0))
        {
            var allowedNames = await GetAllowedBranchNamesAsync(ctx, ct);
            if (!allowedNames.Contains(classEntity.CampusLocation))
                return false;
        }

        int? subjectId = null;
        if (requireSubjectMatch && !string.IsNullOrWhiteSpace(subjectCode))
        {
            var normSub = subjectCode.Trim().ToLowerInvariant();
            subjectId = await _db.Subjects
                .AsNoTracking()
                .Where(s => (s.SubjectCode != null && s.SubjectCode.ToLower() == normSub) ||
                            (s.SubjectName != null && s.SubjectName.ToLower() == normSub))
                .Select(s => (int?)s.SubjectId)
                .FirstOrDefaultAsync(ct);

            if (!subjectId.HasValue && !ctx.Scope.AllSubjects)
                return false;
        }

        // Check Class/Section scope
        bool classOk;
        if (ctx.Scope.AllClasses)
        {
            classOk = true;
        }
        else if (ctx.Scope.LinkedStaffId.HasValue)
        {
            var normSection = sectionName?.Trim().ToLowerInvariant() ?? string.Empty;
            var teacherAssignments = await _db.TeacherAssignments
                .AsNoTracking()
                .Where(t => t.TeacherId == ctx.Scope.LinkedStaffId.Value &&
                            t.Status == "Active" &&
                            t.ClassId == classEntity.ClassId)
                .ToListAsync(ct);

            var matchingAssignments = teacherAssignments.Where(t =>
                string.IsNullOrEmpty(normSection) ||
                string.IsNullOrEmpty(t.SectionLetter) ||
                t.SectionLetter.Trim().ToLowerInvariant() == normSection).ToList();

            classOk = matchingAssignments.Count > 0;

            if (classOk && requireSubjectMatch && !ctx.Scope.AllSubjects)
            {
                // Must have an active subject assignment for this specific class/section & subject
                bool hasSubjectAssignment = subjectId.HasValue &&
                    matchingAssignments.Any(t => t.SubjectId == subjectId.Value);
                if (!hasSubjectAssignment)
                    return false;
            }
        }
        else
        {
            int? sectionId = null;
            if (!string.IsNullOrWhiteSpace(sectionName))
            {
                var normSec = sectionName.Trim().ToLowerInvariant();
                sectionId = await _db.ClassSections
                    .AsNoTracking()
                    .Where(s => s.ClassId == classEntity.ClassId && s.SectionName.ToLower() == normSec)
                    .Select(s => (int?)s.SectionId)
                    .FirstOrDefaultAsync(ct);
            }

            classOk = ctx.Scope.ClassSections.Any(cs =>
                cs.ClassId == classEntity.ClassId &&
                (cs.SectionId == null || !sectionId.HasValue || cs.SectionId == sectionId.Value));

            if (classOk && requireSubjectMatch && !ctx.Scope.AllSubjects)
            {
                if (!subjectId.HasValue || !ctx.Scope.SubjectIds.Contains(subjectId.Value))
                    return false;
            }
        }

        return classOk;
    }

    public async Task<bool> IsHostelResourceAuthorizedAsync(
        RbacScopeContext ctx,
        long? hostelOrBlockId = null,
        CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin) return true;
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return false;
        if (!ctx.Scope.AllBranches && ctx.Scope.AllowedBranchIds.Count == 0) return false;

        if (ctx.Scope.HostelBlockIds.Count > 0)
        {
            return !hostelOrBlockId.HasValue || hostelOrBlockId.Value <= 0 || ctx.Scope.HostelBlockIds.Contains(hostelOrBlockId.Value);
        }

        // If principal is linked as a HostelWarden with zero active hostel assignments, fail closed
        var hasWardenLink = await _db.RbacPrincipalLinks
            .IgnoreQueryFilters()
            .AsNoTracking()
            .AnyAsync(l => l.TenantId == ctx.TenantId && l.PrincipalId == ctx.PrincipalId && l.DomainType == "HostelWarden", ct);

        return !hasWardenLink;
    }

    public async Task<(bool Allowed, HashSet<long> AllowedRouteIds, HashSet<long> AllowedVehicleIds)> GetTransportResourceScopeAsync(
        RbacScopeContext ctx,
        CancellationToken ct = default)
    {
        var routes = new HashSet<long>(ctx.Scope.TransportRouteIds);
        var vehicles = new HashSet<long>(ctx.Scope.TransportVehicleIds);

        if (ctx.IsSuperAdmin) return (true, routes, vehicles);
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return (false, routes, vehicles);
        if (!ctx.Scope.AllBranches && ctx.Scope.AllowedBranchIds.Count == 0) return (false, routes, vehicles);

        var links = await _db.RbacPrincipalLinks
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(l => l.TenantId == ctx.TenantId &&
                        l.PrincipalId == ctx.PrincipalId &&
                        (l.DomainType == "TransportDriver" || l.DomainType == "TransportAttendant"))
            .ToListAsync(ct);

        var driverIds = links.Where(l => l.DomainType == "TransportDriver").Select(l => l.DomainEntityId).ToList();
        var attendantIds = links.Where(l => l.DomainType == "TransportAttendant").Select(l => l.DomainEntityId).ToList();

        if (driverIds.Count > 0 || attendantIds.Count > 0)
        {
            var assignments = await _db.TransportVehicleAssignments
                .AsNoTracking()
                .Where(a => !a.IsDeleted && a.Status &&
                            (driverIds.Contains(a.DriverId) || (a.AttendantId.HasValue && attendantIds.Contains(a.AttendantId.Value))))
                .ToListAsync(ct);

            foreach (var a in assignments)
            {
                if (a.RouteId > 0) routes.Add(a.RouteId);
                if (a.VehicleId > 0) vehicles.Add(a.VehicleId);
            }

            if (routes.Count == 0 && vehicles.Count == 0)
            {
                return (false, routes, vehicles); // Driver/Attendant with zero active assignments fails closed
            }
        }

        return (true, routes, vehicles);
    }

    public async Task<bool> IsTransportRouteAuthorizedAsync(
        RbacScopeContext ctx,
        long? routeId,
        CancellationToken ct = default)
    {
        var (allowed, routes, _) = await GetTransportResourceScopeAsync(ctx, ct);
        if (!allowed) return false;
        if (routes.Count == 0) return true;
        return routeId.HasValue && routes.Contains(routeId.Value);
    }

    public async Task<bool> IsTransportVehicleAuthorizedAsync(
        RbacScopeContext ctx,
        long? vehicleId,
        CancellationToken ct = default)
    {
        var (allowed, _, vehicles) = await GetTransportResourceScopeAsync(ctx, ct);
        if (!allowed) return false;
        if (vehicles.Count == 0) return true;
        return vehicleId.HasValue && vehicles.Contains(vehicleId.Value);
    }

    public Task<bool> IsBranchAuthorizedAsync(RbacScopeContext ctx, int branchId)
    {
        if (ctx.IsSuperAdmin) return Task.FromResult(true);
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return Task.FromResult(false);

        if (ctx.Scope.RestrictedBranchIds.Count > 0 && !ctx.Scope.RestrictedBranchIds.Contains(branchId))
        {
            return Task.FromResult(false);
        }

        return Task.FromResult(ctx.Scope.AllowedBranchIds.Contains(branchId));
    }

    public async Task<bool> IsBranchAuthorizedAsync(
        RbacScopeContext ctx,
        string? branchIdentifier,
        CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin) return true;
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return false;

        if (string.IsNullOrWhiteSpace(branchIdentifier) ||
            branchIdentifier.Equals("ALL", StringComparison.OrdinalIgnoreCase) ||
            branchIdentifier.Equals("All Branches", StringComparison.OrdinalIgnoreCase))
        {
            return ctx.Scope.AllBranches || ctx.Scope.AllowedBranchIds.Count > 0;
        }

        var branchId = await ResolveBranchIdAsync(branchIdentifier, ct);
        if (!branchId.HasValue)
        {
            return false;
        }

        return await IsBranchAuthorizedAsync(ctx, branchId.Value);
    }

    public async Task<HashSet<string>> GetAllowedBranchNamesAsync(RbacScopeContext ctx, CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin || (ctx.Scope.AllBranches && ctx.Scope.RestrictedBranchIds.Count == 0))
        {
            return new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        }

        if (ctx.Scope.AllowedBranchIds.Count == 0)
        {
            return new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        }

        var names = await _db.Branches
            .AsNoTracking()
            .Where(b => ctx.Scope.AllowedBranchIds.Contains(b.BranchId))
            .Select(b => b.BranchName)
            .ToListAsync(ct);

        return new HashSet<string>(names.Where(n => !string.IsNullOrWhiteSpace(n)), StringComparer.OrdinalIgnoreCase);
    }

    public async Task<bool> IsStudentAuthorizedAsync(
        RbacScopeContext ctx,
        int studentId,
        CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin) return true;
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return false;

        if (ctx.Scope.SelfOnly || ctx.Scope.ChildrenOnly)
        {
            return ctx.Scope.LinkedStudentIds.Contains(studentId);
        }

        if (ctx.Scope.AllBranches && ctx.Scope.RestrictedBranchIds.Count == 0)
        {
            return true;
        }

        if (ctx.Scope.AllowedBranchIds.Count == 0)
        {
            return false;
        }

        var branchId = await _db.Students
            .AsNoTracking()
            .Where(s => s.StudentId == studentId)
            .Select(s => (int?)s.BranchId)
            .FirstOrDefaultAsync(ct);

        if (branchId.HasValue && branchId.Value > 0)
        {
            return await IsBranchAuthorizedAsync(ctx, branchId.Value);
        }

        return true;
    }

    public async Task<(bool Allowed, int? TargetStudentId)> ResolveAndAuthorizeStudentAsync(
        RbacScopeContext ctx,
        int? requestedStudentId,
        CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin)
        {
            return (true, requestedStudentId);
        }

        if (string.IsNullOrEmpty(ctx.PrincipalId))
        {
            return (false, null);
        }

        if (ctx.Scope.SelfOnly)
        {
            if (!ctx.Scope.LinkedStudentId.HasValue)
            {
                return (false, null);
            }
            if (requestedStudentId.HasValue && requestedStudentId.Value > 0 &&
                requestedStudentId.Value != ctx.Scope.LinkedStudentId.Value)
            {
                return (false, null);
            }
            return (true, ctx.Scope.LinkedStudentId.Value);
        }

        if (ctx.Scope.ChildrenOnly)
        {
            if (!requestedStudentId.HasValue || requestedStudentId.Value <= 0)
            {
                return (false, null);
            }
            return (ctx.Scope.LinkedStudentIds.Contains(requestedStudentId.Value), requestedStudentId.Value);
        }

        if (requestedStudentId.HasValue && requestedStudentId.Value > 0)
        {
            var ok = await IsStudentAuthorizedAsync(ctx, requestedStudentId.Value, ct);
            return ok ? (true, requestedStudentId) : (false, null);
        }

        if (!ctx.Scope.AllBranches && ctx.Scope.AllowedBranchIds.Count == 0)
        {
            return (false, null);
        }

        return (true, requestedStudentId);
    }

    public async Task<bool> HasPermissionAsync(
        RbacScopeContext ctx,
        string permissionCode,
        int? branchId = null,
        CancellationToken ct = default)
    {
        if (ctx.IsSuperAdmin) return true;
        if (string.IsNullOrEmpty(ctx.PrincipalId)) return false;

        return await _permissionService.HasPermissionAsync(
            ctx.TenantId,
            ctx.PrincipalId,
            permissionCode,
            branchId,
            ctx.IsSuperAdmin,
            ct);
    }
}

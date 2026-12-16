using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.Rbac;

namespace SMS.Api.Services.Rbac;

/// <summary>
/// Resolves fail-closed data scopes (Branches, AcademicYears, ClassSections, Subjects, HostelBlocks, Transport, Self/Children).
/// Union within same dimension; intersection across dimensions; explicit 'Restrict' scopes always narrow operational links.
/// </summary>
public class DataScopeService : IDataScopeService
{
    private readonly AppDbContext _db;

    public DataScopeService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<EffectiveDataScopeDto> GetEffectiveDataScopeAsync(
        string tenantId,
        string principalId,
        string? moduleCode = null,
        CancellationToken ct = default)
    {
        var result = new EffectiveDataScopeDto();

        var allScopes = await _db.RbacUserDataScopes
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(s => s.TenantId == tenantId && s.PrincipalId == principalId && s.IsActive)
            .ToListAsync(ct);

        // Module-specific scopes take precedence for dimensions where module-specific rows exist; else global (ModuleCode == null)
        var relevantScopes = allScopes
            .Where(s => s.ModuleCode == null || string.Equals(s.ModuleCode, moduleCode, StringComparison.OrdinalIgnoreCase))
            .ToList();

        var links = await _db.RbacPrincipalLinks
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(l => l.TenantId == tenantId && l.PrincipalId == principalId)
            .ToListAsync(ct);

        var accounts = await _db.RbacPrincipalAccounts
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(a => a.TenantId == tenantId && a.PrincipalId == principalId && a.VerificationStatus == "Verified")
            .ToListAsync(ct);

        // 1. Branches (Fail-closed unless AllBranches or Branch Allow rows exist)
        var branchAllows = relevantScopes.Where(s => s.ScopeEffect == "Allow" && s.ScopeType is "AllBranches" or "Branch").ToList();
        var branchRestricts = relevantScopes.Where(s => s.ScopeEffect == "Restrict" && s.BranchId.HasValue)
            .Select(s => s.BranchId!.Value).ToHashSet();

        result.RestrictedBranchIds = branchRestricts.OrderBy(x => x).ToList();

        if (branchAllows.Any(s => s.ScopeType == "AllBranches") && branchRestricts.Count == 0)
        {
            result.AllBranches = true;
            result.AllowedBranchIds = await _db.Branches
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Select(b => b.BranchId)
                .OrderBy(id => id)
                .ToListAsync(ct);
        }
        else
        {
            var allowedBranches = branchAllows
                .Where(s => s.BranchId.HasValue)
                .Select(s => s.BranchId!.Value)
                .ToHashSet();

            if (branchRestricts.Count > 0)
            {
                // Restrict narrows: if AllBranches was present alongside Restrict, start from all tenant branches then intersect
                if (branchAllows.Any(s => s.ScopeType == "AllBranches"))
                {
                    allowedBranches = branchRestricts;
                }
                else
                {
                    allowedBranches.IntersectWith(branchRestricts);
                }
            }

            result.AllowedBranchIds = allowedBranches.OrderBy(x => x).ToList();
        }

        // 2. Academic Years
        var yearAllows = relevantScopes.Where(s => s.ScopeEffect == "Allow" && s.ScopeType == "AcademicYear" && s.AcademicYearId.HasValue)
            .Select(s => s.AcademicYearId!.Value).ToHashSet();
        var yearRestricts = relevantScopes.Where(s => s.ScopeEffect == "Restrict" && s.AcademicYearId.HasValue)
            .Select(s => s.AcademicYearId!.Value).ToHashSet();
        if (yearRestricts.Count > 0)
        {
            yearAllows = yearAllows.Count > 0 ? yearAllows.Intersect(yearRestricts).ToHashSet() : yearRestricts;
        }
        result.AllowedAcademicYearIds = yearAllows.OrderBy(x => x).ToList();

        // 3. Domain Links (Staff, Student, Parent, Warden, Driver)
        var staffLink = links.FirstOrDefault(l => l.DomainType == "Staff");
        if (staffLink != null) result.LinkedStaffId = (int)staffLink.DomainEntityId;

        var studentLink = links.FirstOrDefault(l => l.DomainType == "Student");
        if (studentLink != null) result.LinkedStudentId = (int)studentLink.DomainEntityId;

        result.SelfOnly = relevantScopes.Any(s => s.ScopeEffect == "Allow" && s.ScopeType == "SelfOnly");
        result.ChildrenOnly = relevantScopes.Any(s => s.ScopeEffect == "Allow" && s.ScopeType == "ChildrenOnly");

        if (result.ChildrenOnly)
        {
            var userAccountIds = accounts.Where(a => a.AccountSource == "User").Select(a => a.SourceAccountId).ToList();
            if (userAccountIds.Count > 0)
            {
                result.LinkedStudentIds = await _db.ParentStudentMappings
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Where(m => userAccountIds.Contains(m.ParentUserId) && m.Status == "Active")
                    .Select(m => m.StudentId)
                    .Distinct()
                    .ToListAsync(ct);
            }
        }
        else if (result.SelfOnly && result.LinkedStudentId.HasValue)
        {
            result.LinkedStudentIds = new List<int> { result.LinkedStudentId.Value };
        }

        // 4. Classes & Sections
        var classRestricts = relevantScopes.Where(s => s.ScopeEffect == "Restrict" && s.ClassId.HasValue).ToList();
        var classAllows = relevantScopes.Where(s => s.ScopeEffect == "Allow" && s.ScopeType is "AllClasses" or "ClassSection").ToList();

        if (classAllows.Any(s => s.ScopeType == "AllClasses") && classRestricts.Count == 0)
        {
            result.AllClasses = true;
        }
        else
        {
            var classMap = new Dictionary<(int ClassId, int? SectionId), bool>();
            foreach (var s in classAllows.Where(x => x.ClassId.HasValue))
            {
                classMap[(s.ClassId!.Value, s.SectionId)] = true;
            }

            // Operational teacher assignments (ClassTeacher / SubjectTeacher)
            if (result.LinkedStaffId.HasValue)
            {
                var teacherClassIds = await _db.TeacherAssignments
                    .AsNoTracking()
                    .Where(t => t.TeacherId == result.LinkedStaffId.Value && t.Status == "Active")
                    .Select(t => t.ClassId)
                    .Distinct()
                    .ToListAsync(ct);

                foreach (var cid in teacherClassIds)
                {
                    if (cid > 0)
                    {
                        classMap[(cid, null)] = true;
                    }
                }
            }

            if (classRestricts.Count > 0)
            {
                var restrictedKeys = classRestricts.Select(r => (r.ClassId!.Value, r.SectionId)).ToHashSet();
                classMap = classMap.Where(kv => restrictedKeys.Contains(kv.Key) || restrictedKeys.Contains((kv.Key.ClassId, null)))
                    .ToDictionary(kv => kv.Key, kv => kv.Value);
            }

            result.ClassSections = classMap.Keys
                .Select(k => new ClassSectionScopeDto { ClassId = k.ClassId, SectionId = k.SectionId })
                .ToList();
        }

        // 5. Subjects
        var subjectAllows = relevantScopes.Where(s => s.ScopeEffect == "Allow" && s.ScopeType is "AllSubjects" or "Subject").ToList();
        var subjectRestricts = relevantScopes.Where(s => s.ScopeEffect == "Restrict" && s.SubjectId.HasValue)
            .Select(s => s.SubjectId!.Value).ToHashSet();

        if (subjectAllows.Any(s => s.ScopeType == "AllSubjects") && subjectRestricts.Count == 0)
        {
            result.AllSubjects = true;
        }
        else
        {
            var subjects = subjectAllows.Where(s => s.SubjectId.HasValue).Select(s => s.SubjectId!.Value).ToHashSet();
            if (result.LinkedStaffId.HasValue)
            {
                var assignedSubjects = await _db.TeacherAssignments
                    .AsNoTracking()
                    .Where(t => t.TeacherId == result.LinkedStaffId.Value && t.Status == "Active" && t.SubjectId.HasValue)
                    .Select(t => t.SubjectId!.Value)
                    .ToListAsync(ct);
                foreach (var subId in assignedSubjects) subjects.Add(subId);
            }
            if (subjectRestricts.Count > 0) subjects.IntersectWith(subjectRestricts);
            result.SubjectIds = subjects.OrderBy(x => x).ToList();
        }

        // 6. Hostel Blocks
        var hostelBlocks = relevantScopes
            .Where(s => s.ScopeEffect == "Allow" && s.ScopeType == "HostelBlock" && s.EntityId.HasValue)
            .Select(s => s.EntityId!.Value)
            .ToHashSet();

        var wardenLinks = links.Where(l => l.DomainType == "HostelWarden").Select(l => (int)l.DomainEntityId).ToList();
        if (wardenLinks.Count > 0)
        {
            var wardenHostels = await _db.HostelWardens
                .AsNoTracking()
                .Where(w => wardenLinks.Contains(w.WardenId))
                .Select(w => (long)w.HostelId)
                .ToListAsync(ct);
            foreach (var h in wardenHostels) hostelBlocks.Add(h);
        }
        var hostelRestricts = relevantScopes.Where(s => s.ScopeEffect == "Restrict" && s.ScopeType == "HostelBlock" && s.EntityId.HasValue)
            .Select(s => s.EntityId!.Value).ToHashSet();
        if (hostelRestricts.Count > 0) hostelBlocks.IntersectWith(hostelRestricts);
        result.HostelBlockIds = hostelBlocks.OrderBy(x => x).ToList();

        // 7. Transport Routes & Vehicles
        result.TransportRouteIds = relevantScopes
            .Where(s => s.ScopeEffect == "Allow" && s.ScopeType == "TransportRoute" && s.EntityId.HasValue)
            .Select(s => s.EntityId!.Value)
            .Distinct()
            .OrderBy(x => x)
            .ToList();

        var vehicleIds = relevantScopes
            .Where(s => s.ScopeEffect == "Allow" && s.ScopeType == "TransportVehicle" && s.EntityId.HasValue)
            .Select(s => s.EntityId!.Value)
            .ToHashSet();

        var driverLinks = links.Where(l => l.DomainType == "TransportDriver").Select(l => l.DomainEntityId).ToList();
        if (driverLinks.Count > 0)
        {
            var assignedVehicles = await _db.TransportDrivers
                .AsNoTracking()
                .Where(d => driverLinks.Contains(d.DriverId) && d.AssignedVehicleId.HasValue)
                .Select(d => d.AssignedVehicleId!.Value)
                .ToListAsync(ct);
            foreach (var v in assignedVehicles) vehicleIds.Add(v);
        }
        result.TransportVehicleIds = vehicleIds.OrderBy(x => x).ToList();

        return result;
    }

    public async Task<bool> IsBranchAuthorizedAsync(
        string tenantId,
        string principalId,
        int branchId,
        string? moduleCode = null,
        CancellationToken ct = default)
    {
        var scope = await GetEffectiveDataScopeAsync(tenantId, principalId, moduleCode, ct);
        if (scope.RestrictedBranchIds.Count > 0 && !scope.RestrictedBranchIds.Contains(branchId))
        {
            return false;
        }
        return scope.AllowedBranchIds.Contains(branchId);
    }
}

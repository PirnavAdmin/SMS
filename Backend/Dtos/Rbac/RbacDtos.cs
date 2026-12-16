using System;
using System.Collections.Generic;

namespace SMS.Api.Dtos.Rbac;

public class MyPermissionsResponseDto
{
    public string PrincipalId { get; set; } = string.Empty;
    public string TenantId { get; set; } = string.Empty;
    public string PrimaryUserType { get; set; } = string.Empty;
    public bool IsSuperAdmin { get; set; }
    public long PermissionVersion { get; set; }
    public long TenantPermissionVersion { get; set; }
    public List<AssignedRoleSummaryDto> Roles { get; set; } = new();
    public List<string> GlobalPermissions { get; set; } = new();
    public Dictionary<int, List<string>> BranchPermissions { get; set; } = new();
    public EffectiveDataScopeDto DataScope { get; set; } = new();
}

public class AssignedRoleSummaryDto
{
    public long UserRoleId { get; set; }
    public int RoleId { get; set; }
    public string RoleCode { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public int? BranchId { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

public class EffectiveDataScopeDto
{
    public bool AllBranches { get; set; }
    public List<int> AllowedBranchIds { get; set; } = new();
    public List<int> RestrictedBranchIds { get; set; } = new();
    public List<int> AllowedAcademicYearIds { get; set; } = new();
    public bool AllClasses { get; set; }
    public List<ClassSectionScopeDto> ClassSections { get; set; } = new();
    public bool AllSubjects { get; set; }
    public List<int> SubjectIds { get; set; } = new();
    public List<long> HostelBlockIds { get; set; } = new();
    public List<long> TransportRouteIds { get; set; } = new();
    public List<long> TransportVehicleIds { get; set; } = new();
    public bool SelfOnly { get; set; }
    public bool ChildrenOnly { get; set; }
    public List<int> LinkedStudentIds { get; set; } = new();
    public int? LinkedStaffId { get; set; }
    public int? LinkedStudentId { get; set; }
}

public class ClassSectionScopeDto
{
    public int ClassId { get; set; }
    public int? SectionId { get; set; }
}

public class PermissionCatalogNodeDto
{
    public int PermissionId { get; set; }
    public string PermissionCode { get; set; } = string.Empty;
    public string ModuleCode { get; set; } = string.Empty;
    public string SubmoduleCode { get; set; } = string.Empty;
    public string ScreenCode { get; set; } = string.Empty;
    public string ActionCode { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string? Description { get; set; }
}

public class RbacRoleDto
{
    public int RoleId { get; set; }
    public string RoleCode { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsSystemTemplate { get; set; }
    public bool IsActive { get; set; }
    public long RowVersion { get; set; }
    public int AssignedUserCount { get; set; }
    public List<string> PermissionCodes { get; set; } = new();
}

public class CreateOrUpdateRoleRequest
{
    public string RoleName { get; set; } = string.Empty;
    public string? RoleCode { get; set; }
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    public long? RowVersion { get; set; }
    public List<string> PermissionCodes { get; set; } = new();
}

public class PrincipalSummaryDto
{
    public string PrincipalId { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string PrimaryUserType { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public List<PrincipalAccountInfoDto> Accounts { get; set; } = new();
    public List<PrincipalLinkInfoDto> DomainLinks { get; set; } = new();
    public List<AssignedRoleSummaryDto> Roles { get; set; } = new();
    public List<PermissionOverrideDto> Overrides { get; set; } = new();
    public List<DataScopeEntryDto> DataScopes { get; set; } = new();
}

public class PrincipalAccountInfoDto
{
    public long AccountMapId { get; set; }
    public string AccountSource { get; set; } = string.Empty;
    public int SourceAccountId { get; set; }
    public string VerificationStatus { get; set; } = string.Empty;
    public bool IsPrimaryLogin { get; set; }
}

public class PrincipalLinkInfoDto
{
    public long LinkId { get; set; }
    public string DomainType { get; set; } = string.Empty;
    public long DomainEntityId { get; set; }
    public bool IsPrimary { get; set; }
}

public class AssignUserRoleRequest
{
    public int RoleId { get; set; }
    public int? BranchId { get; set; }
    public DateTime? EffectiveFrom { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

public class PermissionOverrideDto
{
    public long Id { get; set; }
    public string PermissionCode { get; set; } = string.Empty;
    public string Effect { get; set; } = "Deny";
    public int? BranchId { get; set; }
    public bool IsActive { get; set; }
    public string? Reason { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

public class UpsertPermissionOverrideRequest
{
    public string PermissionCode { get; set; } = string.Empty;
    public string Effect { get; set; } = "Deny";
    public int? BranchId { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Reason { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

public class DataScopeEntryDto
{
    public long ScopeId { get; set; }
    public string? ModuleCode { get; set; }
    public string ScopeType { get; set; } = string.Empty;
    public string ScopeEffect { get; set; } = "Allow";
    public int? BranchId { get; set; }
    public int? AcademicYearId { get; set; }
    public int? ClassId { get; set; }
    public int? SectionId { get; set; }
    public int? SubjectId { get; set; }
    public long? EntityId { get; set; }
    public bool IsActive { get; set; }
}

public class UpsertDataScopeRequest
{
    public string? ModuleCode { get; set; }
    public string ScopeType { get; set; } = "Branch";
    public string ScopeEffect { get; set; } = "Allow";
    public int? BranchId { get; set; }
    public int? AcademicYearId { get; set; }
    public int? ClassId { get; set; }
    public int? SectionId { get; set; }
    public int? SubjectId { get; set; }
    public long? EntityId { get; set; }
}

public class MergeCandidateDto
{
    public long CandidateId { get; set; }
    public string PrimaryPrincipalId { get; set; } = string.Empty;
    public string PrimaryDisplayName { get; set; } = string.Empty;
    public string SecondaryPrincipalId { get; set; } = string.Empty;
    public string SecondaryDisplayName { get; set; } = string.Empty;
    public string MatchReason { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public class ExecuteMergeRequest
{
    public List<int> TransferRoleIds { get; set; } = new();
    public List<long> TransferAllowOverrideIds { get; set; } = new();
    public List<long> TransferPrivilegedScopeIds { get; set; } = new();
}

public class RbacAuditLogDto
{
    public long AuditId { get; set; }
    public string? ActorPrincipalId { get; set; }
    public string ActionType { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string TargetId { get; set; } = string.Empty;
    public string? BeforeJson { get; set; }
    public string? AfterJson { get; set; }
    public DateTime CreatedAt { get; set; }
}

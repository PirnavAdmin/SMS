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

public class CloneRoleRequest
{
    public string RoleName { get; set; } = string.Empty;
    public string? RoleCode { get; set; }
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
}

public class SetRoleStatusRequest
{
    public bool IsActive { get; set; }
}

public class RoleAssignedUserDto
{
    public long UserRoleId { get; set; }
    public string PrincipalId { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string PrimaryUserType { get; set; } = string.Empty;
    public int? BranchId { get; set; }
    public string? BranchName { get; set; }
    public DateTime? EffectiveFrom { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public bool IsActive { get; set; }
    public DateTime AssignedAt { get; set; }
    public string? AssignedByPrincipalId { get; set; }
    public string? AssignedByName { get; set; }
}

public class BulkRoleAssignmentRequest
{
    public List<string> PrincipalIds { get; set; } = new();
    public int RoleId { get; set; }
    public int? BranchId { get; set; }
    public DateTime? EffectiveFrom { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

public class BulkRoleRevocationRequest
{
    public List<long> UserRoleIds { get; set; } = new();
    public List<string> PrincipalIds { get; set; } = new();
    public int? RoleId { get; set; }
    public int? BranchId { get; set; }
}

public class BulkRoleOperationResultDto
{
    public int SucceededCount { get; set; }
    public int SkippedCount { get; set; }
    public List<string> AffectedPrincipalIds { get; set; } = new();
    public List<string> Details { get; set; } = new();
}

public class RoleComparisonSummaryDto
{
    public int RoleId { get; set; }
    public string RoleCode { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public bool IsSystemTemplate { get; set; }
    public bool IsActive { get; set; }
    public int PermissionCount { get; set; }
    public int AssignedUserCount { get; set; }
}

public class RoleComparisonDto
{
    public RoleComparisonSummaryDto RoleA { get; set; } = new();
    public RoleComparisonSummaryDto RoleB { get; set; } = new();
    public List<string> CommonPermissions { get; set; } = new();
    public List<string> OnlyInRoleA { get; set; } = new();
    public List<string> OnlyInRoleB { get; set; } = new();
}

public class EffectivePermissionDetailDto
{
    public string PermissionCode { get; set; } = string.Empty;
    public string ModuleCode { get; set; } = string.Empty;
    public string SubmoduleCode { get; set; } = string.Empty;
    public string ScreenCode { get; set; } = string.Empty;
    public string ActionCode { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public bool Allowed { get; set; }
    public string Source { get; set; } = string.Empty;
    public List<string> SourceDetails { get; set; } = new();
    public bool HasConflict { get; set; }
    public bool IsSensitive { get; set; }
}

public class RedundantRoleInfoDto
{
    public long UserRoleId { get; set; }
    public int RoleId { get; set; }
    public string RoleName { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
}

public class EffectiveAccessReportDto
{
    public string PrincipalId { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string PrimaryUserType { get; set; } = string.Empty;
    public int? BranchId { get; set; }
    public bool IsActive { get; set; }
    public long PermissionVersion { get; set; }
    public long TenantPermissionVersion { get; set; }
    public List<AssignedRoleSummaryDto> AssignedRoles { get; set; } = new();
    public List<EffectivePermissionDetailDto> Permissions { get; set; } = new();
    public EffectiveDataScopeDto DataScope { get; set; } = new();
    public List<string> ConflictingPermissions { get; set; } = new();
    public List<string> SensitivePermissions { get; set; } = new();
    public List<RedundantRoleInfoDto> RedundantRoleAssignments { get; set; } = new();
}

public class RoleSummaryAnalysisDto
{
    public int RoleId { get; set; }
    public string RoleCode { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsSystemTemplate { get; set; }
    public bool IsActive { get; set; }
    public long RowVersion { get; set; }
    public int AssignedUserCount { get; set; }
    public int GrantedPermissionCount { get; set; }
    public int ConfiguredModuleCount { get; set; }
    public int SensitivePermissionCount { get; set; }
    public List<string> ConfiguredModules { get; set; } = new();
    public List<string> SensitivePermissions { get; set; } = new();
    public List<int> AccessibleBranchIds { get; set; } = new();
}

public class AccessSimulatorRequest
{
    public string PrincipalId { get; set; } = string.Empty;
    public int? BranchId { get; set; }
    public int? AcademicYearId { get; set; }
    public string PermissionCode { get; set; } = string.Empty;
    public string? ResourceType { get; set; }
    public long? ResourceId { get; set; }
    public int? ClassId { get; set; }
    public int? SectionId { get; set; }
}

public class AccessSimulatorResponseDto
{
    public bool Allowed { get; set; }
    public bool PermissionAllowed { get; set; }
    public bool ScopeAllowed { get; set; }
    public string ResolutionReason { get; set; } = string.Empty;
    public string PermissionSource { get; set; } = string.Empty;
    public List<string> ApplicableRoles { get; set; } = new();
    public List<PermissionOverrideDto> ExplicitOverrides { get; set; } = new();
    public EffectiveDataScopeDto EffectiveDataScope { get; set; } = new();
    public string ScopeValidationResult { get; set; } = string.Empty;
}

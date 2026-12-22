using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Finbuckle.MultiTenant.EntityFrameworkCore;

namespace SMS.Api.Models.Rbac;

/// <summary>
/// Canonical human identity within a tenant database. Decouples operational user types from access roles.
/// </summary>
[MultiTenant]
[Table("rbac_principals")]
public class RbacPrincipal
{
    [Key]
    [MaxLength(36)]
    public string PrincipalId { get; set; } = Guid.NewGuid().ToString("D");

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(150)]
    public string DisplayName { get; set; } = string.Empty;

    [Required]
    [MaxLength(40)]
    public string PrimaryUserType { get; set; } = "Staff";

    public long PermissionVersion { get; set; } = 1;

    [ConcurrencyCheck]
    public long RowVersion { get; set; } = 1;

    [MaxLength(36)]
    public string? MergedIntoPrincipalId { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? MergedIntoPrincipal { get; set; }
    public ICollection<RbacPrincipalAccount> Accounts { get; set; } = new List<RbacPrincipalAccount>();
    public ICollection<RbacPrincipalLink> DomainLinks { get; set; } = new List<RbacPrincipalLink>();
    public ICollection<RbacUserRole> UserRoles { get; set; } = new List<RbacUserRole>();
    public ICollection<RbacUserPermissionOverride> PermissionOverrides { get; set; } = new List<RbacUserPermissionOverride>();
    public ICollection<RbacUserDataScope> DataScopes { get; set; } = new List<RbacUserDataScope>();
}

/// <summary>
/// Maps one or more login accounts (Users or Admins) to a single canonical RbacPrincipal.
/// </summary>
[MultiTenant]
[Table("rbac_principal_accounts")]
public class RbacPrincipalAccount
{
    [Key]
    public long AccountMapId { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string PrincipalId { get; set; } = string.Empty;

    /// <summary>
    /// 'User' (users.UserId) or 'Admin' (admins.AdminId).
    /// </summary>
    [Required]
    [MaxLength(20)]
    public string AccountSource { get; set; } = "User";

    public int SourceAccountId { get; set; }

    public bool IsPrimaryLogin { get; set; } = true;

    /// <summary>
    /// 'Verified', 'PendingReview', or 'Rejected'.
    /// </summary>
    [Required]
    [MaxLength(20)]
    public string VerificationStatus { get; set; } = "Verified";

    [MaxLength(36)]
    public string? VerifiedByPrincipalId { get; set; }

    public DateTime? VerifiedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? Principal { get; set; }
}

/// <summary>
/// Polymorphic link between a canonical RbacPrincipal and operational domain entities (Staff, Student, Driver, Warden, Parent, etc.).
/// </summary>
[MultiTenant]
[Table("rbac_principal_links")]
public class RbacPrincipalLink
{
    [Key]
    public long LinkId { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string PrincipalId { get; set; } = string.Empty;

    /// <summary>
    /// 'Staff', 'Student', 'TransportDriver', 'HostelWarden', 'TransportAttendant', or 'Parent'.
    /// </summary>
    [Required]
    [MaxLength(30)]
    public string DomainType { get; set; } = string.Empty;

    public long DomainEntityId { get; set; }

    public bool IsPrimary { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? Principal { get; set; }
}

/// <summary>
/// Tracks potential duplicate principals detected by email/mobile/employeeId for explicit Institution Admin review.
/// </summary>
[MultiTenant]
[Table("rbac_principal_merge_candidates")]
public class RbacPrincipalMergeCandidate
{
    [Key]
    public long CandidateId { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string PrimaryPrincipalId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string SecondaryPrincipalId { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    public string MatchReason { get; set; } = string.Empty;

    /// <summary>
    /// 'Pending', 'Merged', or 'Dismissed'.
    /// </summary>
    [Required]
    [MaxLength(20)]
    public string Status { get; set; } = "Pending";

    [MaxLength(36)]
    public string? ReviewedByPrincipalId { get; set; }

    public DateTime? ReviewedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? PrimaryPrincipal { get; set; }
    public RbacPrincipal? SecondaryPrincipal { get; set; }
}

/// <summary>
/// Canonical 4-level permission catalog (Module.Submodule.Screen.Action).
/// </summary>
[Table("rbac_permissions")]
public class RbacPermission
{
    [Key]
    public int PermissionId { get; set; }

    [Required]
    [MaxLength(150)]
    public string PermissionCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(50)]
    public string ModuleCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(50)]
    public string SubmoduleCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(50)]
    public string ScreenCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(30)]
    public string ActionCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(120)]
    public string DisplayName { get; set; } = string.Empty;

    [MaxLength(300)]
    public string? Description { get; set; }

    public bool IsPlatformOnly { get; set; }

    [Required]
    [MaxLength(30)]
    public string CatalogVersion { get; set; } = "2026.12.01";

    public bool IsActive { get; set; } = true;

    public ICollection<RbacRolePermission> RolePermissions { get; set; } = new List<RbacRolePermission>();
    public ICollection<RbacUserPermissionOverride> UserOverrides { get; set; } = new List<RbacUserPermissionOverride>();
}

/// <summary>
/// Tracks tenant-wide permission version for multi-instance cache invalidation and catalog sync state.
/// </summary>
[MultiTenant]
[Table("rbac_catalog_sync_state")]
public class RbacCatalogSyncState
{
    [Key]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    public long TenantPermissionVersion { get; set; } = 1;

    [Required]
    [MaxLength(30)]
    public string CatalogVersion { get; set; } = "2026.12.01";

    public DateTime LastSyncedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Tenant-scoped dynamic role (custom or seeded system template).
/// </summary>
[MultiTenant]
[Table("rbac_roles")]
public class RbacRole
{
    [Key]
    public int RoleId { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    public string RoleCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(120)]
    public string RoleName { get; set; } = string.Empty;

    [MaxLength(400)]
    public string? Description { get; set; }

    public bool IsSystemTemplate { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDeleted { get; set; }

    [ConcurrencyCheck]
    public long RowVersion { get; set; } = 1;

    [MaxLength(36)]
    public string? CreatedByPrincipalId { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<RbacRolePermission> RolePermissions { get; set; } = new List<RbacRolePermission>();
    public ICollection<RbacUserRole> UserRoles { get; set; } = new List<RbacUserRole>();
}

/// <summary>
/// Maps permissions to a tenant role.
/// </summary>
[MultiTenant]
[Table("rbac_role_permissions")]
public class RbacRolePermission
{
    [Key]
    public long Id { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    public int RoleId { get; set; }
    public int PermissionId { get; set; }

    [MaxLength(36)]
    public string? GrantedByPrincipalId { get; set; }

    public DateTime GrantedAt { get; set; } = DateTime.UtcNow;

    public RbacRole? Role { get; set; }
    public RbacPermission? Permission { get; set; }
}

/// <summary>
/// Assigns a role to a principal, optionally scoped to a specific BranchId.
/// </summary>
[MultiTenant]
[Table("rbac_user_roles")]
public class RbacUserRole
{
    [Key]
    public long Id { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string PrincipalId { get; set; } = string.Empty;

    public int RoleId { get; set; }

    public int? BranchId { get; set; }

    /// <summary>
    /// MySQL stored generated column: COALESCE(BranchId, 0) for NULL-safe unique indexing.
    /// </summary>
    public int BranchKey { get; private set; }

    public DateTime? EffectiveFrom { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public bool IsActive { get; set; } = true;

    [MaxLength(36)]
    public string? AssignedByPrincipalId { get; set; }

    public DateTime AssignedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? Principal { get; set; }
    public RbacRole? Role { get; set; }
    public Branch? Branch { get; set; }
}

/// <summary>
/// Individual Allow/Deny permission override for a principal, optionally scoped to a BranchId.
/// </summary>
[MultiTenant]
[Table("rbac_user_permission_overrides")]
public class RbacUserPermissionOverride
{
    [Key]
    public long Id { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string PrincipalId { get; set; } = string.Empty;

    public int PermissionId { get; set; }

    /// <summary>
    /// 'Allow' or 'Deny'.
    /// </summary>
    [Required]
    [MaxLength(10)]
    public string Effect { get; set; } = "Deny";

    public int? BranchId { get; set; }

    /// <summary>
    /// MySQL stored generated column: COALESCE(BranchId, 0) for NULL-safe unique indexing.
    /// </summary>
    public int BranchKey { get; private set; }

    public bool IsActive { get; set; } = true;

    [MaxLength(300)]
    public string? Reason { get; set; }

    public DateTime? ExpiresAt { get; set; }

    [MaxLength(36)]
    public string? CreatedByPrincipalId { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? Principal { get; set; }
    public RbacPermission? Permission { get; set; }
    public Branch? Branch { get; set; }
}

/// <summary>
/// Explicit data-scope assignment for a principal (Branch, AcademicYear, ClassSection, Subject, HostelBlock, TransportRoute/Vehicle, SelfOnly, ChildrenOnly).
/// </summary>
[MultiTenant]
[Table("rbac_user_data_scopes")]
public class RbacUserDataScope
{
    [Key]
    public long ScopeId { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [Required]
    [MaxLength(36)]
    public string PrincipalId { get; set; } = string.Empty;

    [MaxLength(50)]
    public string? ModuleCode { get; set; }

    [Required]
    [MaxLength(40)]
    public string ScopeType { get; set; } = "Branch";

    /// <summary>
    /// 'Allow' or 'Restrict'.
    /// </summary>
    [Required]
    [MaxLength(20)]
    public string ScopeEffect { get; set; } = "Allow";

    public int? BranchId { get; set; }
    public int? AcademicYearId { get; set; }
    public int? ClassId { get; set; }
    public int? SectionId { get; set; }
    public int? SubjectId { get; set; }
    public long? EntityId { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? Principal { get; set; }
    public Branch? Branch { get; set; }
}

/// <summary>
/// Immutable audit trail for all RBAC role, permission, scope, and principal merge mutations.
/// </summary>
[MultiTenant]
[Table("rbac_audit_logs")]
public class RbacAuditLog
{
    [Key]
    public long AuditId { get; set; }

    [Required]
    [MaxLength(64)]
    public string TenantId { get; set; } = string.Empty;

    [MaxLength(36)]
    public string? ActorPrincipalId { get; set; }

    [Required]
    [MaxLength(50)]
    public string ActionType { get; set; } = string.Empty;

    [Required]
    [MaxLength(40)]
    public string TargetType { get; set; } = string.Empty;

    [Required]
    [MaxLength(64)]
    public string TargetId { get; set; } = string.Empty;

    public string? BeforeJson { get; set; }
    public string? AfterJson { get; set; }

    [MaxLength(45)]
    public string? IpAddress { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public RbacPrincipal? ActorPrincipal { get; set; }
}

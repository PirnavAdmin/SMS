using Microsoft.EntityFrameworkCore;
using SMS.Api.Models;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Data;

/// <summary>
/// Configures tenant-safe composite keys, generated columns, CHECK constraints, and indexes for all Dynamic RBAC entities.
/// </summary>
public static class RbacModelConfiguration
{
    public static void ConfigureRbac(this ModelBuilder modelBuilder)
    {
        // Ensure Branch has a composite alternate key (TenantId, BranchId) for tenant-safe FKs
        modelBuilder.Entity<Branch>(entity =>
        {
            entity.Property(b => b.TenantId)
                .HasMaxLength(64)
                .HasDefaultValue(string.Empty)
                .IsRequired();
            entity.HasAlternateKey(b => new { b.TenantId, b.BranchId })
                .HasName("UX_branches_tenant_id");
        });

        modelBuilder.Entity<RbacPrincipal>(entity =>
        {
            entity.ToTable("rbac_principals");
            entity.HasKey(x => x.PrincipalId);
            entity.HasAlternateKey(x => new { x.TenantId, x.PrincipalId })
                .HasName("UX_rbac_principals_tenant_id");

            entity.HasIndex(x => new { x.TenantId, x.IsActive })
                .HasDatabaseName("IX_rbac_principals_active");

            entity.HasOne(x => x.MergedIntoPrincipal)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.MergedIntoPrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RbacPrincipalAccount>(entity =>
        {
            entity.ToTable("rbac_principal_accounts", t =>
            {
                t.HasCheckConstraint("CK_rbac_pa_source", "`AccountSource` IN ('User','Admin')");
                t.HasCheckConstraint("CK_rbac_pa_verification", "`VerificationStatus` IN ('Verified','PendingReview','Rejected')");
            });
            entity.HasKey(x => x.AccountMapId);

            entity.HasIndex(x => new { x.TenantId, x.AccountSource, x.SourceAccountId })
                .IsUnique()
                .HasDatabaseName("UX_rbac_pa_source");

            entity.HasIndex(x => new { x.TenantId, x.PrincipalId })
                .HasDatabaseName("IX_rbac_pa_principal");

            entity.HasOne(x => x.Principal)
                .WithMany(p => p.Accounts)
                .HasForeignKey(x => new { x.TenantId, x.PrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RbacPrincipalLink>(entity =>
        {
            entity.ToTable("rbac_principal_links", t =>
            {
                t.HasCheckConstraint("CK_rbac_pl_domain_type",
                    "`DomainType` IN ('Staff','Student','TransportDriver','HostelWarden','TransportAttendant','Parent')");
            });
            entity.HasKey(x => x.LinkId);

            entity.HasIndex(x => new { x.TenantId, x.DomainType, x.DomainEntityId })
                .IsUnique()
                .HasDatabaseName("UX_rbac_pl_domain");

            entity.HasIndex(x => new { x.TenantId, x.PrincipalId, x.DomainType, x.DomainEntityId })
                .IsUnique()
                .HasDatabaseName("UX_rbac_pl_principal_domain");

            entity.HasOne(x => x.Principal)
                .WithMany(p => p.DomainLinks)
                .HasForeignKey(x => new { x.TenantId, x.PrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RbacPrincipalMergeCandidate>(entity =>
        {
            entity.ToTable("rbac_principal_merge_candidates", t =>
            {
                t.HasCheckConstraint("CK_rbac_mc_status", "`Status` IN ('Pending','Merged','Dismissed')");
            });
            entity.HasKey(x => x.CandidateId);

            entity.HasIndex(x => new { x.TenantId, x.PrimaryPrincipalId, x.SecondaryPrincipalId })
                .IsUnique()
                .HasDatabaseName("UX_rbac_mc_pair");

            entity.HasOne(x => x.PrimaryPrincipal)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.PrimaryPrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(x => x.SecondaryPrincipal)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.SecondaryPrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RbacPermission>(entity =>
        {
            entity.ToTable("rbac_permissions");
            entity.HasKey(x => x.PermissionId);

            entity.HasIndex(x => x.PermissionCode)
                .IsUnique()
                .HasDatabaseName("UX_rbac_perm_code");

            entity.HasIndex(x => new { x.ModuleCode, x.SubmoduleCode, x.ScreenCode, x.ActionCode })
                .HasDatabaseName("IX_rbac_perm_hierarchy");
        });

        modelBuilder.Entity<RbacCatalogSyncState>(entity =>
        {
            entity.ToTable("rbac_catalog_sync_state");
            entity.HasKey(x => x.TenantId);
        });

        modelBuilder.Entity<RbacRole>(entity =>
        {
            entity.ToTable("rbac_roles");
            entity.HasKey(x => x.RoleId);

            entity.HasAlternateKey(x => new { x.TenantId, x.RoleId })
                .HasName("UX_rbac_roles_tenant_id");

            entity.HasIndex(x => new { x.TenantId, x.RoleCode })
                .IsUnique()
                .HasDatabaseName("UX_rbac_roles_tenant_code");
        });

        modelBuilder.Entity<RbacRolePermission>(entity =>
        {
            entity.ToTable("rbac_role_permissions");
            entity.HasKey(x => x.Id);

            entity.HasIndex(x => new { x.TenantId, x.RoleId, x.PermissionId })
                .IsUnique()
                .HasDatabaseName("UX_rbac_rp");

            entity.HasOne(x => x.Role)
                .WithMany(r => r.RolePermissions)
                .HasForeignKey(x => new { x.TenantId, x.RoleId })
                .HasPrincipalKey(x => new { x.TenantId, x.RoleId })
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Permission)
                .WithMany(p => p.RolePermissions)
                .HasForeignKey(x => x.PermissionId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RbacUserRole>(entity =>
        {
            entity.ToTable("rbac_user_roles", t =>
            {
                t.HasCheckConstraint("CK_rbac_ur_branch_positive", "`BranchId` IS NULL OR `BranchId` > 0");
            });
            entity.HasKey(x => x.Id);

            entity.Property(x => x.BranchKey)
                .HasComputedColumnSql("COALESCE(`BranchId`, 0)", stored: true);

            entity.HasIndex(x => new { x.TenantId, x.PrincipalId, x.RoleId, x.BranchKey })
                .IsUnique()
                .HasDatabaseName("UX_rbac_ur_branch");

            entity.HasIndex(x => new { x.TenantId, x.PrincipalId, x.IsActive, x.ExpiresAt, x.BranchId })
                .HasDatabaseName("IX_rbac_ur_lookup");

            entity.HasOne(x => x.Principal)
                .WithMany(p => p.UserRoles)
                .HasForeignKey(x => new { x.TenantId, x.PrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Role)
                .WithMany(r => r.UserRoles)
                .HasForeignKey(x => new { x.TenantId, x.RoleId })
                .HasPrincipalKey(x => new { x.TenantId, x.RoleId })
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.BranchId })
                .HasPrincipalKey(b => new { b.TenantId, b.BranchId })
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RbacUserPermissionOverride>(entity =>
        {
            entity.ToTable("rbac_user_permission_overrides", t =>
            {
                t.HasCheckConstraint("CK_rbac_uo_effect", "`Effect` IN ('Allow','Deny')");
                t.HasCheckConstraint("CK_rbac_uo_branch_positive", "`BranchId` IS NULL OR `BranchId` > 0");
            });
            entity.HasKey(x => x.Id);

            entity.Property(x => x.BranchKey)
                .HasComputedColumnSql("COALESCE(`BranchId`, 0)", stored: true);

            entity.HasIndex(x => new { x.TenantId, x.PrincipalId, x.PermissionId, x.BranchKey })
                .IsUnique()
                .HasDatabaseName("UX_rbac_uo_branch");

            entity.HasOne(x => x.Principal)
                .WithMany(p => p.PermissionOverrides)
                .HasForeignKey(x => new { x.TenantId, x.PrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Permission)
                .WithMany(p => p.UserOverrides)
                .HasForeignKey(x => x.PermissionId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.BranchId })
                .HasPrincipalKey(b => new { b.TenantId, b.BranchId })
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RbacUserDataScope>(entity =>
        {
            entity.ToTable("rbac_user_data_scopes", t =>
            {
                t.HasCheckConstraint("CK_rbac_ds_type",
                    "`ScopeType` IN ('AllBranches','Branch','AcademicYear','AllClasses','ClassSection','AllSubjects','Subject','HostelBlock','TransportRoute','TransportVehicle','SelfOnly','ChildrenOnly')");
                t.HasCheckConstraint("CK_rbac_ds_effect", "`ScopeEffect` IN ('Allow','Restrict')");
                t.HasCheckConstraint("CK_rbac_ds_branch_positive", "`BranchId` IS NULL OR `BranchId` > 0");
            });
            entity.HasKey(x => x.ScopeId);

            entity.HasIndex(x => new { x.TenantId, x.PrincipalId, x.ModuleCode, x.ScopeType, x.IsActive })
                .HasDatabaseName("IX_rbac_ds_lookup");

            entity.HasOne(x => x.Principal)
                .WithMany(p => p.DataScopes)
                .HasForeignKey(x => new { x.TenantId, x.PrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Branch)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.BranchId })
                .HasPrincipalKey(b => new { b.TenantId, b.BranchId })
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RbacAuditLog>(entity =>
        {
            entity.ToTable("rbac_audit_logs");
            entity.HasKey(x => x.AuditId);

            entity.HasIndex(x => new { x.TenantId, x.CreatedAt })
                .HasDatabaseName("IX_rbac_audit_tenant_time");

            entity.Property(x => x.BeforeJson).HasColumnType("longtext");
            entity.Property(x => x.AfterJson).HasColumnType("longtext");

            entity.HasOne(x => x.ActorPrincipal)
                .WithMany()
                .HasForeignKey(x => new { x.TenantId, x.ActorPrincipalId })
                .HasPrincipalKey(x => new { x.TenantId, x.PrincipalId })
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}

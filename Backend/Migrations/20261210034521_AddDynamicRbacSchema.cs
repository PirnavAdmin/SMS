using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Backend.Migrations
{
    /// <inheritdoc />
    public partial class AddDynamicRbacSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 1. Idempotently ensure branches.TenantId and UX_branches_tenant_id exist on both fresh and existing tenant DBs
            migrationBuilder.Sql(@"
SET @col_exists := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branches' AND COLUMN_NAME = 'TenantId'
);
SET @sql_col := IF(@col_exists = 0,
    'ALTER TABLE `branches` ADD COLUMN `TenantId` varchar(64) CHARACTER SET utf8mb4 NOT NULL DEFAULT '''';',
    'UPDATE `branches` SET `TenantId` = '''' WHERE `TenantId` IS NULL;');
PREPARE stmt_col FROM @sql_col;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

SET @idx_exists := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branches' AND INDEX_NAME = 'UX_branches_tenant_id'
);
SET @sql_idx := IF(@idx_exists = 0,
    'CREATE UNIQUE INDEX `UX_branches_tenant_id` ON `branches` (`TenantId`, `BranchId`);',
    'SELECT 1;');
PREPARE stmt_idx FROM @sql_idx;
EXECUTE stmt_idx;
DEALLOCATE PREPARE stmt_idx;
");

            // 2. Create the 12 Dynamic RBAC tables
            migrationBuilder.CreateTable(
                name: "rbac_catalog_sync_state",
                columns: table => new
                {
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    TenantPermissionVersion = table.Column<long>(type: "bigint", nullable: false),
                    CatalogVersion = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    LastSyncedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_catalog_sync_state", x => x.TenantId);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_permissions",
                columns: table => new
                {
                    PermissionId = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    PermissionCode = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ModuleCode = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    SubmoduleCode = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ScreenCode = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ActionCode = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    DisplayName = table.Column<string>(type: "varchar(120)", maxLength: 120, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    Description = table.Column<string>(type: "varchar(300)", maxLength: 300, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    IsPlatformOnly = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    CatalogVersion = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_permissions", x => x.PermissionId);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_principals",
                columns: table => new
                {
                    PrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    DisplayName = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrimaryUserType = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PermissionVersion = table.Column<long>(type: "bigint", nullable: false),
                    RowVersion = table.Column<long>(type: "bigint", nullable: false),
                    MergedIntoPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_principals", x => x.PrincipalId);
                    table.UniqueConstraint("UX_rbac_principals_tenant_id", x => new { x.TenantId, x.PrincipalId });
                    table.ForeignKey(
                        name: "FK_rbac_principals_rbac_principals_TenantId_MergedIntoPrincipal~",
                        columns: x => new { x.TenantId, x.MergedIntoPrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_roles",
                columns: table => new
                {
                    RoleId = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    RoleCode = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    RoleName = table.Column<string>(type: "varchar(120)", maxLength: 120, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    Description = table.Column<string>(type: "varchar(400)", maxLength: 400, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    IsSystemTemplate = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    IsDeleted = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    RowVersion = table.Column<long>(type: "bigint", nullable: false),
                    CreatedByPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_roles", x => x.RoleId);
                    table.UniqueConstraint("UX_rbac_roles_tenant_id", x => new { x.TenantId, x.RoleId });
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_audit_logs",
                columns: table => new
                {
                    AuditId = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ActorPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ActionType = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    TargetType = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    TargetId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    BeforeJson = table.Column<string>(type: "longtext", nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    AfterJson = table.Column<string>(type: "longtext", nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    IpAddress = table.Column<string>(type: "varchar(45)", maxLength: 45, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_audit_logs", x => x.AuditId);
                    table.ForeignKey(
                        name: "FK_rbac_audit_logs_rbac_principals_TenantId_ActorPrincipalId",
                        columns: x => new { x.TenantId, x.ActorPrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_principal_accounts",
                columns: table => new
                {
                    AccountMapId = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    AccountSource = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    SourceAccountId = table.Column<int>(type: "int", nullable: false),
                    IsPrimaryLogin = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    VerificationStatus = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    VerifiedByPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    VerifiedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_principal_accounts", x => x.AccountMapId);
                    table.CheckConstraint("CK_rbac_pa_source", "`AccountSource` IN ('User','Admin')");
                    table.CheckConstraint("CK_rbac_pa_verification", "`VerificationStatus` IN ('Verified','PendingReview','Rejected')");
                    table.ForeignKey(
                        name: "FK_rbac_principal_accounts_rbac_principals_TenantId_PrincipalId",
                        columns: x => new { x.TenantId, x.PrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_principal_links",
                columns: table => new
                {
                    LinkId = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    DomainType = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    DomainEntityId = table.Column<long>(type: "bigint", nullable: false),
                    IsPrimary = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_principal_links", x => x.LinkId);
                    table.CheckConstraint("CK_rbac_pl_domain_type", "`DomainType` IN ('Staff','Student','TransportDriver','HostelWarden','TransportAttendant','Parent')");
                    table.ForeignKey(
                        name: "FK_rbac_principal_links_rbac_principals_TenantId_PrincipalId",
                        columns: x => new { x.TenantId, x.PrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_principal_merge_candidates",
                columns: table => new
                {
                    CandidateId = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrimaryPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    SecondaryPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    MatchReason = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    Status = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ReviewedByPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ReviewedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_principal_merge_candidates", x => x.CandidateId);
                    table.CheckConstraint("CK_rbac_mc_status", "`Status` IN ('Pending','Merged','Dismissed')");
                    table.ForeignKey(
                        name: "FK_rbac_principal_merge_candidates_rbac_principals_TenantId_Pri~",
                        columns: x => new { x.TenantId, x.PrimaryPrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_rbac_principal_merge_candidates_rbac_principals_TenantId_Sec~",
                        columns: x => new { x.TenantId, x.SecondaryPrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_user_data_scopes",
                columns: table => new
                {
                    ScopeId = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ModuleCode = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ScopeType = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ScopeEffect = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    BranchId = table.Column<int>(type: "int", nullable: true),
                    AcademicYearId = table.Column<int>(type: "int", nullable: true),
                    ClassId = table.Column<int>(type: "int", nullable: true),
                    SectionId = table.Column<int>(type: "int", nullable: true),
                    SubjectId = table.Column<int>(type: "int", nullable: true),
                    EntityId = table.Column<long>(type: "bigint", nullable: true),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_user_data_scopes", x => x.ScopeId);
                    table.CheckConstraint("CK_rbac_ds_branch_positive", "`BranchId` IS NULL OR `BranchId` > 0");
                    table.CheckConstraint("CK_rbac_ds_effect", "`ScopeEffect` IN ('Allow','Restrict')");
                    table.CheckConstraint("CK_rbac_ds_type", "`ScopeType` IN ('AllBranches','Branch','AcademicYear','AllClasses','ClassSection','AllSubjects','Subject','HostelBlock','TransportRoute','TransportVehicle','SelfOnly','ChildrenOnly')");
                    table.ForeignKey(
                        name: "FK_rbac_user_data_scopes_branches_TenantId_BranchId",
                        columns: x => new { x.TenantId, x.BranchId },
                        principalTable: "branches",
                        principalColumns: new[] { "TenantId", "BranchId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_rbac_user_data_scopes_rbac_principals_TenantId_PrincipalId",
                        columns: x => new { x.TenantId, x.PrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_user_permission_overrides",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PermissionId = table.Column<int>(type: "int", nullable: false),
                    Effect = table.Column<string>(type: "varchar(10)", maxLength: 10, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    BranchId = table.Column<int>(type: "int", nullable: true),
                    BranchKey = table.Column<int>(type: "int", nullable: false, computedColumnSql: "COALESCE(`BranchId`, 0)", stored: true),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    Reason = table.Column<string>(type: "varchar(300)", maxLength: 300, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    ExpiresAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    CreatedByPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_user_permission_overrides", x => x.Id);
                    table.CheckConstraint("CK_rbac_uo_branch_positive", "`BranchId` IS NULL OR `BranchId` > 0");
                    table.CheckConstraint("CK_rbac_uo_effect", "`Effect` IN ('Allow','Deny')");
                    table.ForeignKey(
                        name: "FK_rbac_user_permission_overrides_branches_TenantId_BranchId",
                        columns: x => new { x.TenantId, x.BranchId },
                        principalTable: "branches",
                        principalColumns: new[] { "TenantId", "BranchId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_rbac_user_permission_overrides_rbac_permissions_PermissionId",
                        column: x => x.PermissionId,
                        principalTable: "rbac_permissions",
                        principalColumn: "PermissionId",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_rbac_user_permission_overrides_rbac_principals_TenantId_Prin~",
                        columns: x => new { x.TenantId, x.PrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_role_permissions",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    RoleId = table.Column<int>(type: "int", nullable: false),
                    PermissionId = table.Column<int>(type: "int", nullable: false),
                    GrantedByPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    GrantedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_role_permissions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_rbac_role_permissions_rbac_permissions_PermissionId",
                        column: x => x.PermissionId,
                        principalTable: "rbac_permissions",
                        principalColumn: "PermissionId",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_rbac_role_permissions_rbac_roles_TenantId_RoleId",
                        columns: x => new { x.TenantId, x.RoleId },
                        principalTable: "rbac_roles",
                        principalColumns: new[] { "TenantId", "RoleId" },
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "rbac_user_roles",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    TenantId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    PrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    RoleId = table.Column<int>(type: "int", nullable: false),
                    BranchId = table.Column<int>(type: "int", nullable: true),
                    BranchKey = table.Column<int>(type: "int", nullable: false, computedColumnSql: "COALESCE(`BranchId`, 0)", stored: true),
                    EffectiveFrom = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    ExpiresAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    AssignedByPrincipalId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    AssignedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_rbac_user_roles", x => x.Id);
                    table.CheckConstraint("CK_rbac_ur_branch_positive", "`BranchId` IS NULL OR `BranchId` > 0");
                    table.ForeignKey(
                        name: "FK_rbac_user_roles_branches_TenantId_BranchId",
                        columns: x => new { x.TenantId, x.BranchId },
                        principalTable: "branches",
                        principalColumns: new[] { "TenantId", "BranchId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_rbac_user_roles_rbac_principals_TenantId_PrincipalId",
                        columns: x => new { x.TenantId, x.PrincipalId },
                        principalTable: "rbac_principals",
                        principalColumns: new[] { "TenantId", "PrincipalId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_rbac_user_roles_rbac_roles_TenantId_RoleId",
                        columns: x => new { x.TenantId, x.RoleId },
                        principalTable: "rbac_roles",
                        principalColumns: new[] { "TenantId", "RoleId" },
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            // 3. Indexes
            migrationBuilder.CreateIndex(name: "IX_rbac_audit_logs_TenantId_ActorPrincipalId", table: "rbac_audit_logs", columns: new[] { "TenantId", "ActorPrincipalId" });
            migrationBuilder.CreateIndex(name: "IX_rbac_audit_tenant_time", table: "rbac_audit_logs", columns: new[] { "TenantId", "CreatedAt" });
            migrationBuilder.CreateIndex(name: "IX_rbac_perm_hierarchy", table: "rbac_permissions", columns: new[] { "ModuleCode", "SubmoduleCode", "ScreenCode", "ActionCode" });
            migrationBuilder.CreateIndex(name: "UX_rbac_perm_code", table: "rbac_permissions", column: "PermissionCode", unique: true);
            migrationBuilder.CreateIndex(name: "IX_rbac_pa_principal", table: "rbac_principal_accounts", columns: new[] { "TenantId", "PrincipalId" });
            migrationBuilder.CreateIndex(name: "UX_rbac_pa_source", table: "rbac_principal_accounts", columns: new[] { "TenantId", "AccountSource", "SourceAccountId" }, unique: true);
            migrationBuilder.CreateIndex(name: "UX_rbac_pl_domain", table: "rbac_principal_links", columns: new[] { "TenantId", "DomainType", "DomainEntityId" }, unique: true);
            migrationBuilder.CreateIndex(name: "UX_rbac_pl_principal_domain", table: "rbac_principal_links", columns: new[] { "TenantId", "PrincipalId", "DomainType", "DomainEntityId" }, unique: true);
            migrationBuilder.CreateIndex(name: "IX_rbac_principal_merge_candidates_TenantId_SecondaryPrincipalId", table: "rbac_principal_merge_candidates", columns: new[] { "TenantId", "SecondaryPrincipalId" });
            migrationBuilder.CreateIndex(name: "UX_rbac_mc_pair", table: "rbac_principal_merge_candidates", columns: new[] { "TenantId", "PrimaryPrincipalId", "SecondaryPrincipalId" }, unique: true);
            migrationBuilder.CreateIndex(name: "IX_rbac_principals_active", table: "rbac_principals", columns: new[] { "TenantId", "IsActive" });
            migrationBuilder.CreateIndex(name: "IX_rbac_principals_TenantId_MergedIntoPrincipalId", table: "rbac_principals", columns: new[] { "TenantId", "MergedIntoPrincipalId" });
            migrationBuilder.CreateIndex(name: "IX_rbac_role_permissions_PermissionId", table: "rbac_role_permissions", column: "PermissionId");
            migrationBuilder.CreateIndex(name: "UX_rbac_rp", table: "rbac_role_permissions", columns: new[] { "TenantId", "RoleId", "PermissionId" }, unique: true);
            migrationBuilder.CreateIndex(name: "UX_rbac_roles_tenant_code", table: "rbac_roles", columns: new[] { "TenantId", "RoleCode" }, unique: true);
            migrationBuilder.CreateIndex(name: "IX_rbac_ds_lookup", table: "rbac_user_data_scopes", columns: new[] { "TenantId", "PrincipalId", "ModuleCode", "ScopeType", "IsActive" });
            migrationBuilder.CreateIndex(name: "IX_rbac_user_data_scopes_TenantId_BranchId", table: "rbac_user_data_scopes", columns: new[] { "TenantId", "BranchId" });
            migrationBuilder.CreateIndex(name: "IX_rbac_user_permission_overrides_PermissionId", table: "rbac_user_permission_overrides", column: "PermissionId");
            migrationBuilder.CreateIndex(name: "IX_rbac_user_permission_overrides_TenantId_BranchId", table: "rbac_user_permission_overrides", columns: new[] { "TenantId", "BranchId" });
            migrationBuilder.CreateIndex(name: "UX_rbac_uo_branch", table: "rbac_user_permission_overrides", columns: new[] { "TenantId", "PrincipalId", "PermissionId", "BranchKey" }, unique: true);
            migrationBuilder.CreateIndex(name: "IX_rbac_ur_lookup", table: "rbac_user_roles", columns: new[] { "TenantId", "PrincipalId", "IsActive", "ExpiresAt", "BranchId" });
            migrationBuilder.CreateIndex(name: "IX_rbac_user_roles_TenantId_BranchId", table: "rbac_user_roles", columns: new[] { "TenantId", "BranchId" });
            migrationBuilder.CreateIndex(name: "IX_rbac_user_roles_TenantId_RoleId", table: "rbac_user_roles", columns: new[] { "TenantId", "RoleId" });
            migrationBuilder.CreateIndex(name: "UX_rbac_ur_branch", table: "rbac_user_roles", columns: new[] { "TenantId", "PrincipalId", "RoleId", "BranchKey" }, unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "rbac_audit_logs");
            migrationBuilder.DropTable(name: "rbac_catalog_sync_state");
            migrationBuilder.DropTable(name: "rbac_principal_accounts");
            migrationBuilder.DropTable(name: "rbac_principal_links");
            migrationBuilder.DropTable(name: "rbac_principal_merge_candidates");
            migrationBuilder.DropTable(name: "rbac_role_permissions");
            migrationBuilder.DropTable(name: "rbac_user_data_scopes");
            migrationBuilder.DropTable(name: "rbac_user_permission_overrides");
            migrationBuilder.DropTable(name: "rbac_user_roles");
            migrationBuilder.DropTable(name: "rbac_permissions");
            migrationBuilder.DropTable(name: "rbac_principals");
            migrationBuilder.DropTable(name: "rbac_roles");

            migrationBuilder.Sql(@"
SET @idx_exists := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'branches' AND INDEX_NAME = 'UX_branches_tenant_id'
);
SET @sql_idx := IF(@idx_exists > 0,
    'DROP INDEX `UX_branches_tenant_id` ON `branches`;',
    'SELECT 1;');
PREPARE stmt_idx FROM @sql_idx;
EXECUTE stmt_idx;
DEALLOCATE PREPARE stmt_idx;
");
        }
    }
}

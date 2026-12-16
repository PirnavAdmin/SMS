# Production Database Migration & Automatic Schema Readiness Report

**Date:** 2026-12-16  
**Workspace:** `C:\Users\ADMIN\source\repos\SMS`  
**Branch:** `main`  
**RBAC Enforcement Mode:** `Hybrid`  
**Backend Port:** `5151`

---

## 1. Existing Migration Architecture

- **Master Store (`TenantStoreDbContext`)**: Manages `app_tenants` and `tenant_provisioning_logs` via `Backend/Data/TenantStoreDbContext.cs`.
- **Tenant Operational Context (`AppDbContext`)**: Multi-tenant EF Core 8 context using Pomelo MySQL (`8.0.30`) and Finbuckle.MultiTenant (`Backend/Data/AppDbContext.cs`, `Backend/Data/RbacModelConfiguration.cs`).
- **Dynamic Connection Resolution (`TenantConnectionResolver`)**: Resolves `DefaultConnection` for legacy shared-DB tenants and `BuildTenantDatabaseConnectionString(tenant.DatabaseName, tenant.ConnectionConfigRef)` for dedicated tenant databases (`Backend/Services/Implementations/TenantConnectionResolver.cs`). Supports `MYSQL_PROVISIONING_CONN`, `MYSQL_TENANT_TEMPLATE_CONN`, and `MYSQL_MIGRATION_CONN` (added for separate migration credentials).
- **Fresh Tenant Provisioning (`MySqlTenantDatabaseProvisioner`)**: Uses `PreRbacBaselineDbContext` for brand-new empty databases to bypass the historical `20260804061018_AddTeacherUpdates` primary-key drop failure, records pre-RBAC history through `20260814053948_AddRemainingModules`, executes real `MigrateAsync()` for `20261210034521_AddDynamicRbacSchema` and newer migrations, runs `RbacTenantBackfillService`, and validates physical schema readiness via `TenantSchemaReadinessValidator` before activating the tenant.
- **Schema Readiness Validation (`TenantSchemaReadinessValidator`)**: Inspects MySQL `INFORMATION_SCHEMA` (`TABLES`, `COLUMNS`, `STATISTICS`, `KEY_COLUMN_USAGE`, `REFERENTIAL_CONSTRAINTS`, `TABLE_CONSTRAINTS`, `CHECK_CONSTRAINTS`) against EF Core `IDesignTimeModel`.

---

## 2. Identified Schema Inconsistencies

Read-only validation (`--migrate-validate`) against `sms_new_test` (left unmodified per restrictions) identified:
1. **Master Store (`app_tenants`)**: `app_tenants.LogoUrl` and `app_tenants.PrimaryColor` are `NULL` in the existing table while `TenantStoreDbContext` expects `NOT NULL` (with defaults).
2. **Tenant Schema (`sms_new_test`)**: `477` approval-required / non-additive diffs (pre-existing non-RBAC column types/nullability/index/FK differences and unmapped objects). All 12 `rbac_*` tables and `UX_branches_tenant_id` are present.
3. **Historical Migration Blocker**: `20260804061018_AddTeacherUpdates.cs` cannot execute from scratch on InnoDB because it attempts to drop primary-key indexes still referenced by foreign keys. Both `MySqlTenantDatabaseProvisioner` and `ProductionMigrationService` avoid blind execution of this migration on empty or already-populated databases.

---

## 3. Implemented Migration & Readiness Services

| Component | Path | Purpose |
|---|---|---|
| Interfaces & DTOs | [IProductionMigrationService.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Services/Interfaces/IProductionMigrationService.cs) | `MigrationExecutionMode` (`Validate`, `Plan`, `Apply`), `SchemaComparisonReport`, `PlannedSchemaOperation`, `ProductionMigrationRunResult`. |
| Extended Readiness Validator | [ITenantProvisioningServices.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Services/Interfaces/ITenantProvisioningServices.cs), [TenantSchemaReadinessValidator.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Services/Implementations/TenantSchemaReadinessValidator.cs) | Added `ValidateMasterAsync` and `CompareDetailedAsync`: detects missing/extra tables & columns, `__EFMigrationsHistory` inconsistencies, duplicate key violations before unique indexes, orphan row violations before FKs, and generates safe additive DDL from EF Core `IMigrationsSqlGenerator`. |
| Migration Orchestrator | [ProductionMigrationService.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Services/Implementations/ProductionMigrationService.cs) | Dynamically discovers Master + all Tenant DBs, verifies `SELECT DATABASE()`, acquires MySQL advisory locks (`GET_LOCK` with 90s command timeout), runs safe additive DDL / `MigrateAsync()` / `PreRbacBaselineDbContext`, executes `RbacTenantBackfillService`, re-validates readiness, and logs outcomes to `tenant_provisioning_logs`. Never auto-drops tables/columns or executes destructive changes. |
| Startup & Traffic Gating | [TenantActiveValidationMiddleware.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Middleware/TenantActiveValidationMiddleware.cs), [RbacStartupHostedService.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Services/Rbac/RbacStartupHostedService.cs) | Blocks non-`Completed` dedicated tenants with HTTP `503 TenantSchemaNotReady`; prevents startup `RbacStartupHostedService` from blindly running `20260804061018_AddTeacherUpdates`. |
| Readiness Endpoint | [HealthReadinessController.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Controllers/HealthReadinessController.cs) | Anonymous `GET /api/health/readiness` returning `200 Ready` or `503 Degraded` with sanitized diagnostics (no connection strings or credentials). |
| CLI & Deployment Script | [Program.cs](file:///C:/Users/ADMIN/source/repos/SMS/Backend/Program.cs), [deploy-migrate.ps1](file:///C:/Users/ADMIN/source/repos/SMS/scripts/deploy-migrate.ps1) | `--migrate-validate`, `--migrate-plan`, `--migrate-apply` (`--target-db=<name>`, `--json`), and 10-step deployment script. |

---

## 4. Migration Execution Commands

```powershell
# 1. Read-only validation across Master + all Tenant DBs
dotnet run --project Backend/Backend.csproj -c Release --no-build -- --migrate-validate

# 2. Read-only migration plan (shows safe additive DDL vs approval-required operations)
dotnet run --project Backend/Backend.csproj -c Release --no-build -- --migrate-plan --json

# 3. Apply approved additive migrations + RBAC catalog/backfill + post-apply readiness check
dotnet run --project Backend/Backend.csproj -c Release --no-build -- --migrate-apply

# Optional: target a single database or use separate migration credentials
$env:MYSQL_MIGRATION_CONN = "Server=<host>;Port=3306;Database=<master_db>;User=<mig_user>;Password=<mig_pwd>;"
dotnet run --project Backend/Backend.csproj -c Release --no-build -- --migrate-apply --target-db=<db_name>
```

---

## 5. Master and Tenant Migration Strategy

- **Master DB**: Validated first (`ValidateMasterAsync`); `app_tenants` and `tenant_provisioning_logs` are created idempotently if absent.
- **Empty Tenant DBs**: Provisioned via `PreRbacBaselineDbContext` + pre-RBAC history recording + `MigrateAsync()` for `20261210034521_AddDynamicRbacSchema` and newer migrations.
- **Existing Tenant DBs**: Inspected via `CompareDetailedAsync`. Only safe additive operations (`CreateTable`, `AddColumn`, `AddIndex` with `0` duplicates, `AddForeignKey` with `0` orphans) and post-baseline EF migrations are applied automatically. Destructive, narrowing, extra-object, or prerequisite-failing operations are flagged `RequiresApproval = true` and skipped.
- **Concurrency & Idempotency**: Protected by SHA-256 MySQL advisory locks (`sms_prov_<hash>`) and re-verified after apply.

---

## 6. Backup and Recovery Strategy

1. **Pre-Apply Backup**: Take a `mysqldump --single-transaction --routines --triggers` backup of the Master DB and each target Tenant DB, and verify restore onto a disposable schema before running `--migrate-apply`.
2. **MySQL DDL Atomicity Note**: MySQL DDL statements commit implicitly and cannot be rolled back inside a transaction. Recovery from a failed or partial DDL change uses either:
   - Forward-fix reviewed migrations, or
   - Controlled restore from the pre-migration verified backup (manual operator action; never automated to avoid discarding production transactions).

---

## 7. Deployment Integration Steps (`scripts/deploy-migrate.ps1`)

1. Verify target database connections (`--migrate-validate`).
2. Create and restore-verify `mysqldump` backups.
3. Review read-only validation output.
4. Generate and review migration plan (`--migrate-plan`), checking for any `RequiresApproval` items.
5. Run `--migrate-apply` using `MYSQL_MIGRATION_CONN`.
6. Synchronize RBAC catalog and backfill (executed automatically inside `--migrate-apply`).
7. Verify post-apply schema readiness (exit code `0` required; non-zero blocks deployment).
8. Start the new backend version.
9. Poll `GET /api/health/readiness` until HTTP `200 Ready`.
10. Allow production traffic only after `200 Ready`.

---

## 8. Actual Verification & Test Results

- **Backend Release Build (`Backend/Backend.csproj`)**: `0 Error(s)`, `9` pre-existing warnings (`0` new warnings).
- **Frontend TypeScript (`npx tsc --noEmit`)**: Passed (exit code `0`).
- **Full Disposable MySQL 8.0 Test Suite (`dotnet test Backend.Tests/Backend.Tests.csproj -c Release -- xUnit.ParallelizeTestCollections=false`)**:
  - **Total: 31 | Passed: 31 | Failed: 0 | Skipped: 0** (Duration: `2 m 24 s`)
  - Includes all 28 RBAC security tests (`ConsolidatedRbacSecurityTests`, `Batch1EHostelTransportTests`) plus 3 new `ProductionMigrationReadinessTests`:
    1. `FreshTenantProvisioning_EmptyDb_SucceedsWithoutMockDataAndPassesReadiness` — verified empty DB provisioning, schema readiness (`IsReady == true`), and `0` mock students/staff/admissions.
    2. `ProductionMigration_ValidatePlanApply_UpgradesMissingRbacColumnsIndexesAndPreservesData` — verified pre-RBAC DB upgrade, extra-table non-destructive protection (`legacy_custom_notes` preserved), repeated idempotent apply (`AppliedOperationsCount == 0` on 2nd run), and existing `users.PasswordHash` / `branches` data preservation.
    3. `ConcurrentMigrationAndDuplicatePrerequisiteCheck_HandledSafely` — verified concurrent `Apply` locking (`GET_LOCK`) and duplicate-key prerequisite blocking on `rbac_roles.UX_rbac_roles_tenant_code`.
- **Read-Only CLI Check (`--migrate-validate` against local `sms_new_test`)**:
  - Executed read-only in 12s (`sms_new_test` untouched); detected `app_tenants.LogoUrl`/`PrimaryColor` nullability diff and `477` approval-required non-RBAC diffs.

---

## 9. Remaining Production Blockers

- Existing production databases that have historical non-RBAC column/nullability/index diffs (such as `app_tenants.LogoUrl`/`PrimaryColor` `NULL` vs `NOT NULL`, or legacy tenant schema diffs) will report `RequiresApproval = true` and `Ready = False` until a reviewed forward-fix migration reconciles those specific column definitions or nullability rules.

---

## 10. Final Decision

**GO (for automated deployment pipeline & additive/RBAC migrations)** — with **operator review required** before production cutover on any existing database that reports `RequiresApproval` column/nullability diffs in `--migrate-plan` (so reviewed forward-fix migrations or approved schema adjustments are applied before enabling traffic gating).

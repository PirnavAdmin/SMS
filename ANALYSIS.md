# Health & Wellness Module — Phase 0 Security & Architecture Analysis

## 1. Tenancy Model & `TenantId` Query Filter Gap
- **Architecture**: Hybrid multi-tenancy built on `Finbuckle.MultiTenant.EntityFrameworkCore` (`8.0.0`). `AppDbContext` extends `MultiTenantDbContext`. Legacy/default institutions share `DefaultConnection` using a `TenantId` discriminator column (`DEFAULT 'tenant-default'`), while newly provisioned institutions can be routed to isolated per-tenant MySQL databases via `TenantConnectionResolver`.
- **Health Tables Query Filter**: All 15 Health entities in `Backend/Models/Health/HealthModels.cs` are decorated with `[MultiTenant]`, and `AppDbContext.cs` sets `TenantNotSetMode = TenantNotSetMode.Overwrite` and `TenantMismatchMode = TenantMismatchMode.Ignore`. However, `AppDbContext.cs` previously did **not** configure explicit `HasQueryFilter` rules for the 15 Health entities, and `HealthController.cs` never validated the JWT `TenantId` claim—meaning unauthenticated/missing tenant resolution could silently fall back to `AppDbContext.FallbackTenant` (`'tenant-default'`).
- **Counting Existing `'tenant-default'` Rows**: A read-only inspection query is included in `db/migrations/health/001_health_security_phase1.sql` (Section 3) to report `COUNT(*)` for `TenantId = 'tenant-default'` across all 15 Health tables before applying any migration.

## 2. Role, Branch & Academic Year Header / Query String Usage (Repo-Wide)
*Per Phase 0 rules, only `HealthController.cs` and `healthApi.ts` are modified; other modules are reported below only.*

### Backend `X-User-Role` Usages:
- `Backend/Controllers/Health/HealthController.cs:52` (removed in Phase 1)
- `Backend/Controllers/Admin Library/LibraryController.cs:34`
- `Backend/Controllers/Canteen/CanteenController.cs:39`
- `Backend/Controllers/School Administration/Communication Hub/ChatController.cs:104`
- `Backend/Controllers/Sports/SportsController.cs:46`
- `Backend/Program.cs:42` (`WithExposedHeaders`)

### Backend `X-Branch-Id` / `branchId` Usages:
- `Backend/Controllers/Health/HealthController.cs:61-64` (locked down via `HealthSecurityFilter` in Phase 1)
- `Backend/Controllers/AcademicManagement/ClassesController.cs:81,262`
- `Backend/Controllers/Auth/AdmissionsController.cs:29,65`
- `Backend/Controllers/Canteen/CanteenController.cs:133`
- `Backend/Controllers/FinanceManagement/FeeCollectionController.cs:245`
- `Backend/Controllers/FinanceManagement/FinanceController.cs:30,160`
- `Backend/Controllers/Sports/SportsController.cs:216`
- `Backend/Controllers/StaffManagement/StaffController.cs:34`
- `Backend/Controllers/Student Promotion/StudentPromotionController.cs:57`
- `Backend/Controllers/AiAssistantController.cs:88`
- `Backend/Controllers/ApplicationDraftsController.cs:159`
- `Backend/Controllers/DashboardController.cs:28`
- `Backend/Controllers/StudentController.cs:23`
- `Backend/Services/Ai/AiContextTokenService.cs:280`

### Frontend `X-User-Role` / `X-Branch-Id` Usages:
- `Frontend/school-management-system/src/api/healthApi.ts:105-106,126` (removed in Phase 1)
- `Frontend/school-management-system/src/api/aiAssistant.ts:270,272`
- `Frontend/school-management-system/src/api/axiosClient.ts:244,253`
- `Frontend/school-management-system/src/api/client.ts:115,121`

## 3. JWT Claims Issued Today
In `Backend/Services/Implementations/AuthService.cs` (`GenerateJwtToken` & `GenerateJwtTokenForAdmin`):
- **Issued**: `ClaimTypes.NameIdentifier` (`UserId`/`AdminId`), `ClaimTypes.Name`, `ClaimTypes.MobilePhone`, `ClaimTypes.Email`, `"schoolId"`, `"TenantId"`, `"tenant"`, `"tenant_slug"`, `"StaffId"`, `"staff_id"`, `"EmployeeId"`, `ClaimTypes.Role`.
- **Not Issued**: No branch ID claim (`branchId` / `allowedBranchIds`) is emitted in the JWT today.

## 4. `PrivateMedicalFiles` & Document Download Bug
- **Disk State**: `Backend/PrivateMedicalFiles` did not exist (`0` files on disk in the local repository).
- **Bug Found & Hotfixed**: `UploadMedicalDocument` saved a GUID filename to disk and then overwrote `MedicalDocument.FileUrl = "/api/health/documents/{id}/download"`. `DownloadMedicalDocument` previously fell back to `files.FirstOrDefault(f => Path.GetExtension(f) == ext)`, which could leak another student's file. The fallback has been removed so missing exact matches return `404 NotFound`.

# School Health & Wellness (Infirmary) Module

## Security Model
- **Tenant Isolation**: Every Health request runs under `[ServiceFilter(typeof(HealthSecurityFilter))]`. The `TenantId` claim is read strictly from the signed JWT and validated against `ITenantInfo`; missing or invalid tenant claims return `403 Forbidden` (never defaults to `'tenant-default'`). All 16 Health EF Core entities enforce global `HasQueryFilter` tenant scoping in `AppDbContext`.
- **Role & Branch Enforcement**: `HealthController` reads the user's role solely from the signed JWT (`X-User-Role` headers are ignored). Branch access is verified against the database (`SuperAdmin` and `CompanyAdmin` have explicit all-branches access; other roles are restricted to their assigned branch).
- **Document Storage & Validation**: Uploads validate file signatures via magic bytes (`PDF`, `PNG`, `JPEG`, `WEBP`) and configurable max size (`10 MB` default). Downloads require an exact `stored_file_name` match (`404 NotFound` on miss; no extension-based fallback). S3 storage with SSE-KMS is supported behind configuration while local storage remains the default.
- **Audit Logging**: Sensitive reads (`GET`) log lightweight filter/count metadata (never clinical free text), and writes/overrides log audit events to `audit_logs`.
- **Teacher Least-Privilege Boundary**: Teachers can view only explicitly shared classroom safety alerts and submit/track "Send to Infirmary" requests (`GET/POST /api/health/teacher/infirmary-requests`) without access to confidential diagnoses, prescriptions, or clinical notes.

## Configuration Keys (`Backend/appsettings.json`)
```json
"HealthSettings": {
  "TimeZoneId": "Asia/Kolkata",
  "Storage": {
    "Provider": "Local",
    "MaxFileSizeBytes": 10485760,
    "S3": {
      "BucketName": "",
      "Region": "ap-south-1",
      "KmsKeyId": ""
    }
  },
  "Features": {
    "AllergyCheckEnabled": false,
    "AbnormalVitalsCheckEnabled": false,
    "UseOfficialGrowthTables": false
  },
  "Notifications": {
    "Sms": { "WebhookUrl": "", "ApiKey": "" },
    "WhatsApp": { "WebhookUrl": "", "ApiKey": "" },
    "Push": { "WebhookUrl": "", "ApiKey": "" }
  }
}
```
> [!IMPORTANT]
> All Phase 4 clinical safety feature flags default to `false` (`OFF`). Age-banded abnormal vital thresholds must be reviewed and signed off by a qualified doctor before enabling.

## Database Migration Order (`/db/migrations/health/`)
Migrations are **not** applied automatically. Review and run in order on a staging/production backup first:
1. `001_health_security_phase1.sql` (rollback: `001_health_security_phase1_rollback.sql`)
2. `002_check_duplicates.sql` (read-only duplicate check — must return 0 duplicate rows before Phase 2 unique indexes)
3. `002_health_reliability_phase2.sql` (rollback: `002_health_reliability_phase2_rollback.sql`)
4. `003_health_safety_phase4.sql` (rollback: `003_health_safety_phase4_rollback.sql`)

## Reconciliation & Backfill Scripts (Dry-Run by Default)
- **Medical document reconciliation**:
  - Dry run: `pwsh db/migrations/health/reconcile_medical_documents.ps1`
  - Apply: `pwsh db/migrations/health/reconcile_medical_documents.ps1 -Apply`
- **Legacy vitals backfill**:
  - Dry run: `pwsh db/migrations/health/backfill_vitals.ps1`
  - Apply: `pwsh db/migrations/health/backfill_vitals.ps1 -Apply`

## Running Verification Tests
- Backend Health tests: `dotnet test Backend.Tests/Backend.Tests.csproj -c Release --filter "FullyQualifiedName~Health"`
- Frontend typecheck & build: `cd Frontend/school-management-system && npx tsc --noEmit && npx vite build`

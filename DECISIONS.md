# Architecture & Security Decisions (`DECISIONS.md`)

## Phase 1 — Security Decisions
1. **Tenancy Enforcement (`HealthSecurityFilter` + EF Core Global Query Filter)**:
   - The system operates in hybrid multi-tenant mode: legacy institutions share `DefaultConnection` with a `TenantId` column, while newly provisioned institutions can use isolated databases.
   - To prevent silent fallback to `'tenant-default'`, `HealthSecurityFilter` requires a non-empty `TenantId`/`tenant` claim in the signed JWT, verifies it matches the resolved `AppTenantInfo` (`IsActive == true`), and rejects missing or mismatched claims with `403 Forbidden`.
   - `AppDbContext.ConfigureHealthEntities` enforces `TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id` globally on all 15 Health entities.

2. **Branch Authorization**:
   - Because login JWTs do not currently emit `allowedBranchIds`, `HealthSecurityFilter` resolves allowed branches authoritatively from the database (`Staff.BranchName` → `Branches`, `Users.SchoolId` for `Admin`/`Principal`, `ParentStudentMappings`, and `Students`), cached per tenant/user/role for 2 minutes via `IMemoryCache`.
   - Only `RoleHelper.SuperAdmin` and `RoleHelper.CompanyAdmin` are explicitly permitted across all branches.

3. **Medical File Storage**:
   - `IMedicalFileStorage` defaults to `LocalMedicalFileStorage` (`PrivateMedicalFiles/`) and switches to `S3MedicalFileStorage` (private bucket + SSE-KMS) when `HealthStorage:Provider = "S3"`.
   - `S3MedicalFileStorage` uses AWS SigV4 over `HttpClient` to avoid adding new NuGet packages (Global Rule #5).

4. **Audit Log Retention Rule**:
   - Hot `audit_logs` rows in MySQL should be retained for **12 months**, then archived/exported to immutable cold storage for **7 years** (or until the minor reaches age 21–25 per applicable pediatric medical-record retention laws) before purging from the active table.

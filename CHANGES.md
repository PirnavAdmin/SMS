# API & Schema Changes (`CHANGES.md`)

## Phase 0 & Phase 1
- **Hotfix (`GET /api/health/documents/{id}/download`)**:
  - Removed the unsafe `"first file with the same extension"` fallback. Requests for documents without an exact `stored_file_name` match on storage now return `404 NotFound` instead of serving another person's file.
- **Role & Tenant Enforcement (`/api/health/*`)**:
  - `X-User-Role` request header is now ignored on `HealthController`; role is read solely from the signed JWT.
  - Missing or invalid `TenantId` JWT claim now returns `403 Forbidden` (no `'tenant-default'` fallback).
  - Unauthorized `branchId` / `X-Branch-Id` now returns `403 Forbidden`.
- **Upload Validation (`POST /api/health/documents/upload`)**:
  - Enforces configurable max size (`10 MB` default) and magic-byte signature verification (PDF, PNG, JPEG, WEBP).

## Phase 2 (Reliability, Paging & Numeric Vitals)
- **Server-Side Pagination (`{ items, total, page, pageSize }`)**:
  - The following `GET` endpoints now accept `[FromQuery] int page = 1` and `[FromQuery] int pageSize = 25` (max `200`, reports default `50`) and return `PagedResultDto<T>` (`{ items: T[], total: number, page: number, pageSize: number }`) instead of raw arrays:
    - `GET /api/health/students`
    - `GET /api/health/staff`
    - `GET /api/health/measurements`
    - `GET /api/health/visits`
    - `GET /api/health/medications`
    - `GET /api/health/referrals`
    - `GET /api/health/prescriptions`
    - `GET /api/health/documents`
    - `GET /api/health/notifications`
    - `GET /api/health/reports/{reportType}`
- **Numeric Vitals on Infirmary Visits**:
  - `CreateInfirmaryVisitDto` and `InfirmaryVisitResponseDto` (`InfirmaryVisit`) now include optional validated numeric vitals:
    - `temperatureC` (`[Range(30.0, 45.0)]`, decimal)
    - `systolic` (`[Range(40, 260)]`, int)
    - `diastolic` (`[Range(20, 180)]`, int)
    - `pulseBpm` (`[Range(20, 250)]`, int)
    - `spo2` (`[Range(50, 100)]`, int)
  - Existing string `vitals` remains supported for backward compatibility; `002_health_reliability_phase2.sql` adds the columns and `backfill_vitals.ps1` parses legacy strings with dry-run default.
- **Dashboard (`GET /api/health/dashboard`)**:
  - Now accepts `[FromQuery] int days = 30` (clamped `1..365`) and executes SQL-side `GroupBy`/`Count` aggregations rather than loading all rows into memory.
  - "Today" boundaries use the configured school timezone (`HealthSettings:TimeZoneId`, default `Asia/Kolkata`).
- **Transactional Code Generation**:
  - `POST /api/health/visits` and `POST /api/health/prescriptions` wrap code generation and DB writes inside an explicit transaction with retry on unique constraint conflict (`visit_code`, `prescription_code`).

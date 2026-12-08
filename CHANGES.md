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

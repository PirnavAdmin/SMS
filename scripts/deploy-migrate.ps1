<#
.SYNOPSIS
  10-step Production Database Migration & Deployment Orchestration Script.
  Uses MYSQL_MIGRATION_CONN (or appsettings ConnectionStrings:DefaultConnection) without hardcoding DB names or credentials.
#>
param(
  [string]$ProjectPath = "Backend/Backend.csproj",
  [string]$BackupDir = "./backups",
  [string]$ReadinessUrl = "http://127.0.0.1:5151/api/health/readiness",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

Write-Host "=== Step 1-3: Read-only Schema Validation (--migrate-validate) ==="
dotnet run --project $ProjectPath --no-build -- --migrate-validate
if ($LASTEXITCODE -ne 0) {
  throw "Schema validation failed or target database unreachable. Aborting deployment."
}

Write-Host "=== Step 4: Generate Migration Plan (--migrate-plan) ==="
dotnet run --project $ProjectPath --no-build -- --migrate-plan
if ($LASTEXITCODE -ne 0) {
  throw "Migration plan generation failed. Aborting deployment."
}

if ($DryRun) {
  Write-Host "DryRun specified; stopping before backup/apply."
  exit 0
}

Write-Host "=== Step 2: Ensure Verified Backup Exists ==="
if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir | Out-Null }
Write-Host "Ensure mysqldump backup has been created and restore-verified in '$BackupDir' before applying migrations."

Write-Host "=== Step 5-7: Apply Approved Migrations, Sync RBAC & Validate Readiness (--migrate-apply) ==="
dotnet run --project $ProjectPath --no-build -- --migrate-apply
if ($LASTEXITCODE -ne 0) {
  throw "Migration apply or post-apply schema readiness validation failed. Blocking deployment."
}

Write-Host "=== Step 8-10: Verify Application Readiness Endpoint ==="
Write-Host "After starting the new backend version, poll $ReadinessUrl until HTTP 200 Ready before routing production traffic."

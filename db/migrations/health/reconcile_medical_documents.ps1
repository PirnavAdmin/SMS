<#
.SYNOPSIS
    Reconciles existing medical_documents rows against files in PrivateMedicalFiles.
    Runs as a DRY RUN by default. Pass -Apply to update stored_file_name for exact matches only.
    Never deletes or moves any files.
#>
param(
    [switch]$Apply,
    [string]$ConnectionString = "",
    [string]$FilesDir = "Backend/PrivateMedicalFiles",
    [int]$TimeToleranceSeconds = 10
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($ConnectionString)) {
    $appSettings = Get-Content "Backend/appsettings.json" -Raw | ConvertFrom-Json
    $ConnectionString = $appSettings.ConnectionStrings.DefaultConnection
}

$mysqlDll = Get-ChildItem -Path "Backend/bin" -Recurse -Filter "MySqlConnector.dll" | Select-Object -First 1
if (-not $mysqlDll) {
    throw "MySqlConnector.dll not found under Backend/bin. Run 'dotnet build Backend/Backend.csproj' first."
}
Add-Type -Path $mysqlDll.FullName

Write-Host "Mode: $(if ($Apply) { 'APPLY (updates exact matches only)' } else { 'DRY RUN (no DB changes)' })" -ForegroundColor Cyan

if (-not (Test-Path $FilesDir)) {
    Write-Host "Directory '$FilesDir' does not exist (0 files on disk)." -ForegroundColor Yellow
    exit 0
}

$diskFiles = Get-ChildItem -Path $FilesDir -File | ForEach-Object {
    [PSCustomObject]@{
        Name            = $_.Name
        Extension       = $_.Extension.ToLowerInvariant()
        Length          = $_.Length
        CreationTimeUtc = $_.CreationTimeUtc
    }
}
Write-Host "Found $($diskFiles.Count) file(s) in $FilesDir."

$conn = New-Object MySqlConnector.MySqlConnection($ConnectionString)
$conn.Open()

$cmd = $conn.CreateCommand()
$cmd.CommandText = @"
SELECT id, file_name, file_url, stored_file_name, file_size_bytes, uploaded_at
FROM medical_documents
WHERE stored_file_name IS NULL OR stored_file_name = ''
ORDER BY id;
"@

$reader = $cmd.ExecuteReader()
$rows = @()
while ($reader.Read()) {
    $rows += [PSCustomObject]@{
        Id            = $reader.GetInt32(0)
        FileName      = if ($reader.IsDBNull(1)) { "" } else { $reader.GetString(1) }
        FileUrl       = if ($reader.IsDBNull(2)) { "" } else { $reader.GetString(2) }
        StoredName    = if ($reader.IsDBNull(3)) { "" } else { $reader.GetString(3) }
        FileSizeBytes = $reader.GetInt64(4)
        UploadedAtUtc = $reader.GetDateTime(5).ToUniversalTime()
    }
}
$reader.Close()

$exact = @()
$ambiguous = @()
$unmatched = @()

foreach ($row in $rows) {
    $ext = [System.IO.Path]::GetExtension($row.FileName).ToLowerInvariant()
    $candidates = @($diskFiles | Where-Object {
        $_.Length -eq $row.FileSizeBytes -and
        ([string]::IsNullOrEmpty($ext) -or $_.Extension -eq $ext) -and
        [Math]::Abs(($_.CreationTimeUtc - $row.UploadedAtUtc).TotalSeconds) -le $TimeToleranceSeconds
    })

    if ($candidates.Count -eq 1) {
        $exact += [PSCustomObject]@{ DocId = $row.Id; FileName = $row.FileName; MatchedStoredFile = $candidates[0].Name }
        if ($Apply) {
            $upd = $conn.CreateCommand()
            $upd.CommandText = "UPDATE medical_documents SET stored_file_name = @s WHERE id = @id AND (stored_file_name IS NULL OR stored_file_name = '');"
            $upd.Parameters.AddWithValue("@s", $candidates[0].Name) | Out-Null
            $upd.Parameters.AddWithValue("@id", $row.Id) | Out-Null
            $upd.ExecuteNonQuery() | Out-Null
        }
    } elseif ($candidates.Count -gt 1) {
        $ambiguous += [PSCustomObject]@{ DocId = $row.Id; FileName = $row.FileName; Candidates = ($candidates.Name -join ", ") }
    } else {
        $unmatched += [PSCustomObject]@{ DocId = $row.Id; FileName = $row.FileName; Size = $row.FileSizeBytes; UploadedAtUtc = $row.UploadedAtUtc }
    }
}

$conn.Close()

Write-Host "`n--- RECONCILIATION SUMMARY ---" -ForegroundColor Green
Write-Host "Exact matches   : $($exact.Count)"
Write-Host "Ambiguous rows  : $($ambiguous.Count)"
Write-Host "Unmatched rows  : $($unmatched.Count)"

if ($exact.Count -gt 0) { Write-Host "`nExact Matches:"; $exact | Format-Table -AutoSize }
if ($ambiguous.Count -gt 0) { Write-Host "`nAmbiguous Matches (Manual Review Required):"; $ambiguous | Format-Table -AutoSize }
if ($unmatched.Count -gt 0) { Write-Host "`nUnmatched Rows (Manual Review Required):"; $unmatched | Format-Table -AutoSize }

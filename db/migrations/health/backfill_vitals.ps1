<#
.SYNOPSIS
    Safely parses legacy text vitals (temperature, blood_pressure, pulse, oxygen_saturation)
    into numeric columns (temperature_c, systolic, diastolic, pulse_bpm, spo2).
    Runs as DRY RUN by default. Pass -Apply to persist parsed values.
#>
param(
    [switch]$Apply,
    [string]$ConnectionString = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($ConnectionString)) {
    $appSettings = Get-Content "Backend/appsettings.json" -Raw | ConvertFrom-Json
    $ConnectionString = $appSettings.ConnectionStrings.DefaultConnection
}

$mysqlDll = Get-ChildItem -Path "Backend/bin" -Recurse -Filter "MySqlConnector.dll" | Select-Object -First 1
if (-not $mysqlDll) { throw "MySqlConnector.dll not found under Backend/bin." }
Add-Type -Path $mysqlDll.FullName

Write-Host "Vitals Backfill Mode: $(if ($Apply) { 'APPLY' } else { 'DRY RUN (no DB writes)' })" -ForegroundColor Cyan

$conn = New-Object MySqlConnector.MySqlConnection($ConnectionString)
$conn.Open()

$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT id, temperature, blood_pressure, pulse, oxygen_saturation FROM infirmary_visits ORDER BY id;"
$reader = $cmd.ExecuteReader()

$rows = @()
while ($reader.Read()) {
    $rows += [PSCustomObject]@{
        Id     = $reader.GetInt32(0)
        Temp   = if ($reader.IsDBNull(1)) { $null } else { $reader.GetString(1) }
        Bp     = if ($reader.IsDBNull(2)) { $null } else { $reader.GetString(2) }
        Pulse  = if ($reader.IsDBNull(3)) { $null } else { $reader.GetString(3) }
        Spo2   = if ($reader.IsDBNull(4)) { $null } else { $reader.GetString(4) }
    }
}
$reader.Close()

$parsedCount = 0
$unparseable = @()

foreach ($r in $rows) {
    $tempC = $null; $sys = $null; $dia = $null; $pulse = $null; $spo2 = $null
    $rowErrors = @()

    if (-not [string]::IsNullOrWhiteSpace($r.Temp)) {
        if ($r.Temp -match '([0-9]+(\.[0-9]+)?)\s*°?\s*(F|C)?') {
            $val = [decimal]$Matches[1]
            if ($Matches[3] -eq 'F' -or $val -gt 45) { $val = [Math]::Round(($val - 32) * 5 / 9, 1) }
            if ($val -ge 30 -and $val -le 45) { $tempC = $val } else { $rowErrors += "temp:$($r.Temp)" }
        } else { $rowErrors += "temp:$($r.Temp)" }
    }

    if (-not [string]::IsNullOrWhiteSpace($r.Bp)) {
        if ($r.Bp -match '(\d{2,3})\s*/\s*(\d{2,3})') {
            $s = [int]$Matches[1]; $d = [int]$Matches[2]
            if ($s -ge 50 -and $s -le 250 -and $d -ge 30 -and $d -le 160) { $sys = $s; $dia = $d }
            else { $rowErrors += "bp:$($r.Bp)" }
        } else { $rowErrors += "bp:$($r.Bp)" }
    }

    if (-not [string]::IsNullOrWhiteSpace($r.Pulse)) {
        if ($r.Pulse -match '(\d{2,3})') {
            $p = [int]$Matches[1]
            if ($p -ge 30 -and $p -le 240) { $pulse = $p } else { $rowErrors += "pulse:$($r.Pulse)" }
        } else { $rowErrors += "pulse:$($r.Pulse)" }
    }

    if (-not [string]::IsNullOrWhiteSpace($r.Spo2)) {
        if ($r.Spo2 -match '(\d{2,3})') {
            $sp = [int]$Matches[1]
            if ($sp -ge 50 -and $sp -le 100) { $spo2 = $sp } else { $rowErrors += "spo2:$($r.Spo2)" }
        } else { $rowErrors += "spo2:$($r.Spo2)" }
    }

    if ($rowErrors.Count -gt 0) {
        $unparseable += [PSCustomObject]@{ VisitId = $r.Id; UnparseableFields = ($rowErrors -join ", ") }
    }

    if ($tempC -ne $null -or $sys -ne $null -or $pulse -ne $null -or $spo2 -ne $null) {
        $parsedCount++
        if ($Apply) {
            $upd = $conn.CreateCommand()
            $upd.CommandText = @"
UPDATE infirmary_visits
SET temperature_c = COALESCE(temperature_c, @tc),
    systolic = COALESCE(systolic, @sys),
    diastolic = COALESCE(diastolic, @dia),
    pulse_bpm = COALESCE(pulse_bpm, @p),
    spo2 = COALESCE(spo2, @sp)
WHERE id = @id;
"@
            $upd.Parameters.AddWithValue("@tc", $(if ($tempC -ne $null) { $tempC } else { [DBNull]::Value })) | Out-Null
            $upd.Parameters.AddWithValue("@sys", $(if ($sys -ne $null) { $sys } else { [DBNull]::Value })) | Out-Null
            $upd.Parameters.AddWithValue("@dia", $(if ($dia -ne $null) { $dia } else { [DBNull]::Value })) | Out-Null
            $upd.Parameters.AddWithValue("@p", $(if ($pulse -ne $null) { $pulse } else { [DBNull]::Value })) | Out-Null
            $upd.Parameters.AddWithValue("@sp", $(if ($spo2 -ne $null) { $spo2 } else { [DBNull]::Value })) | Out-Null
            $upd.Parameters.AddWithValue("@id", $r.Id) | Out-Null
            $upd.ExecuteNonQuery() | Out-Null
        }
    }
}

$conn.Close()
Write-Host "Parsed rows: $parsedCount / $($rows.Count)" -ForegroundColor Green
Write-Host "Unparseable rows: $($unparseable.Count)" -ForegroundColor Yellow
if ($unparseable.Count -gt 0) { $unparseable | Format-Table -AutoSize }

# =============================================================================
# backup.ps1 — Download a full backup from the Lao Lottery API
# =============================================================================
# Usage:
#   .\backup.ps1                          # saves to .\backups\
#   .\backup.ps1 -ApiUrl http://localhost:8000
#   .\backup.ps1 -OutDir C:\MyBackups
#
# Run this BEFORE rebuilding Docker:
#   .\backup.ps1
#   docker-compose build --no-cache api
#   docker-compose up -d api
# =============================================================================

param(
    [string] $ApiUrl = "http://localhost:8000",
    [string] $OutDir = ".\backups"
)

$ErrorActionPreference = "Stop"

# ── Ensure output directory exists ────────────────────────────────────────────
if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir | Out-Null
    Write-Host "Created backup directory: $OutDir"
}

# ── Check API is reachable ────────────────────────────────────────────────────
Write-Host "`n[1/3] Checking API health at $ApiUrl ..." -ForegroundColor Cyan
try {
    $health = Invoke-RestMethod -Uri "$ApiUrl/health" -Method GET -TimeoutSec 10
    Write-Host "      API online. DB: $($health.db)  Model trained: $($health.six_digit_model)"
} catch {
    Write-Error "Cannot reach API at $ApiUrl — is Docker running?`n  $_"
    exit 1
}

# ── Show what will be backed up ───────────────────────────────────────────────
Write-Host "`n[2/3] Fetching backup status ..." -ForegroundColor Cyan
try {
    $status = Invoke-RestMethod -Uri "$ApiUrl/api/backup/status" -Method GET -TimeoutSec 15
    Write-Host "      Tables:"
    foreach ($tbl in $status.tables.PSObject.Properties) {
        $rows = if ($null -eq $tbl.Value) { "(not created yet)" } else { "$($tbl.Value) rows" }
        Write-Host ("        {0,-28} {1}" -f $tbl.Name, $rows)
    }
    Write-Host "      Models:"
    foreach ($m in $status.models.PSObject.Properties) {
        $info = if ($null -eq $m.Value) { "(not found)" } else { "$($m.Value.size_kb) KB" }
        Write-Host ("        {0,-28} {1}" -f $m.Name, $info)
    }
} catch {
    Write-Warning "Could not fetch status: $_"
}

# ── Download backup ───────────────────────────────────────────────────────────
$timestamp  = Get-Date -Format "yyyyMMdd_HHmmss"
$filename   = "lottery_backup_$timestamp.zip"
$outputPath = Join-Path $OutDir $filename

Write-Host "`n[3/3] Downloading backup to $outputPath ..." -ForegroundColor Cyan

try {
    $response = Invoke-WebRequest `
        -Uri "$ApiUrl/api/backup/download" `
        -Method GET `
        -OutFile $outputPath `
        -TimeoutSec 120

    $sizeMB = [math]::Round((Get-Item $outputPath).Length / 1MB, 2)
    Write-Host "`n✅ Backup saved: $outputPath ($sizeMB MB)" -ForegroundColor Green

} catch {
    Write-Error "Download failed: $_"
    if (Test-Path $outputPath) { Remove-Item $outputPath }
    exit 1
}

# ── Keep only last 10 backups ─────────────────────────────────────────────────
$allBackups = Get-ChildItem -Path $OutDir -Filter "lottery_backup_*.zip" |
              Sort-Object LastWriteTime -Descending
if ($allBackups.Count -gt 10) {
    $toDelete = $allBackups | Select-Object -Skip 10
    foreach ($f in $toDelete) {
        Remove-Item $f.FullName
        Write-Host "  Removed old backup: $($f.Name)" -ForegroundColor DarkGray
    }
}

Write-Host "`nDone. Backups in: $OutDir" -ForegroundColor Green
Write-Host "Latest backup  : $filename`n"

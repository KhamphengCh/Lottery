# =============================================================================
# restore.ps1 — Restore a backup ZIP to the running Lao Lottery API
# =============================================================================
# Usage:
#   .\restore.ps1 -BackupFile .\backups\lottery_backup_20260527_120000.zip
#   .\restore.ps1 -BackupFile .\backups\lottery_backup_20260527_120000.zip -ApiUrl http://localhost:8000
#
# The restore is NON-DESTRUCTIVE:
#   • Existing rows are kept (INSERT … ON CONFLICT DO NOTHING)
#   • Missing rows are re-inserted
#   • Model files are overwritten and hot-reloaded immediately
# =============================================================================

param(
    [Parameter(Mandatory)]
    [string] $BackupFile,

    [string] $ApiUrl = "http://localhost:8000"
)

$ErrorActionPreference = "Stop"

# ── Validate file ─────────────────────────────────────────────────────────────
if (-not (Test-Path $BackupFile)) {
    Write-Error "Backup file not found: $BackupFile"
    exit 1
}
if (-not $BackupFile.EndsWith(".zip")) {
    Write-Error "File must be a .zip backup: $BackupFile"
    exit 1
}
$sizeMB = [math]::Round((Get-Item $BackupFile).Length / 1MB, 2)
Write-Host "`nRestore file : $BackupFile ($sizeMB MB)" -ForegroundColor Cyan

# ── Check API is reachable ────────────────────────────────────────────────────
Write-Host "`n[1/3] Checking API health at $ApiUrl ..." -ForegroundColor Cyan
try {
    $health = Invoke-RestMethod -Uri "$ApiUrl/health" -Method GET -TimeoutSec 10
    Write-Host "      API online. DB: $($health.db)  Model: $($health.six_digit_model)"
} catch {
    Write-Error "Cannot reach API at $ApiUrl — is Docker running?`n  $_"
    exit 1
}

# ── Confirm ───────────────────────────────────────────────────────────────────
Write-Host "`n[2/3] About to restore:" -ForegroundColor Yellow
Write-Host "      File  : $(Split-Path $BackupFile -Leaf)"
Write-Host "      Target: $ApiUrl/api/backup/restore"
Write-Host ""
Write-Host "  This is SAFE — existing rows will NOT be overwritten." -ForegroundColor Green
Write-Host "  Missing rows will be re-inserted." -ForegroundColor Green
Write-Host "  Model files will be overwritten and reloaded." -ForegroundColor Green
Write-Host ""
$confirm = Read-Host "Proceed? (y/N)"
if ($confirm -notmatch "^[Yy]") {
    Write-Host "Cancelled." -ForegroundColor DarkGray
    exit 0
}

# ── Upload and restore ────────────────────────────────────────────────────────
Write-Host "`n[3/3] Uploading backup and restoring ..." -ForegroundColor Cyan

try {
    # curl.exe (part of Windows 10 and 11) sends the ZIP unchanged
    $json = & curl.exe -sS --max-time 600 -F "file=@$((Resolve-Path $BackupFile).Path);type=application/zip" "$ApiUrl/api/backup/restore"
    if ($LASTEXITCODE -ne 0) { throw "Upload failed (curl exit code $LASTEXITCODE)" }
    $response = ($json -join "`n") | ConvertFrom-Json
    if ($response.detail) { throw $response.detail }

    Write-Host "`n✅ Restore complete!" -ForegroundColor Green
    Write-Host ""

    if ($response.backup_created_at) {
        Write-Host "  Backup created at : $($response.backup_created_at)"
    }
    Write-Host ("  Rows added             : {0}" -f $response.sql_statements_applied)
    Write-Host ("  Already there          : {0}" -f $response.sql_statements_skipped)
    Write-Host ("  Rows that failed       : {0}" -f $response.rows_failed)
    Write-Host ("  Models restored        : {0}" -f ($response.models_restored -join ", "))
    if ($null -ne $response.model_reloaded) {
        $reloaded = if ($response.model_reloaded) { "yes" } else { "no (restart API)" }
        Write-Host ("  Model hot-reloaded     : {0}" -f $reloaded)
    }

    Write-Host "`n  Rows after restore:"
    foreach ($tbl in $response.tables_restored.PSObject.Properties) {
        Write-Host ("    {0,-28} {1}" -f $tbl.Name, $tbl.Value)
    }

    if ($response.warnings -and $response.warnings.Count -gt 0) {
        Write-Host "`n  Warnings:" -ForegroundColor Yellow
        foreach ($w in $response.warnings) {
            Write-Host "    $w" -ForegroundColor DarkYellow
        }
    }

} catch {
    Write-Error "Restore failed: $_"
    exit 1
}

Write-Host "`nDone.`n" -ForegroundColor Green

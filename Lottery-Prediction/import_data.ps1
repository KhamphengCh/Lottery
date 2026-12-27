# import_data.ps1 — Import Lottery CSV into the database
# Run from PowerShell inside Lottery-Prediction/ folder:
#   .\import_data.ps1

Write-Host "MWF Lottery — Dataset Import" -ForegroundColor Cyan
Write-Host "==============================" -ForegroundColor Cyan

# ── Method 1: via FastAPI endpoint (API must be running) ─────────────────────
$apiUrl  = "http://localhost:8000/api/results/import-csv"
$csvPath = Join-Path $PSScriptRoot "datasets\Lottery_2023_2030.csv"

if (-not (Test-Path $csvPath)) {
    Write-Host "ERROR: CSV not found at $csvPath" -ForegroundColor Red
    exit 1
}

Write-Host "`nTrying FastAPI endpoint at $apiUrl ..." -ForegroundColor Yellow

try {
    # Build multipart form
    $boundary = [System.Guid]::NewGuid().ToString()
    $csvBytes = [System.IO.File]::ReadAllBytes($csvPath)
    $csvName  = [System.IO.Path]::GetFileName($csvPath)

    $bodyLines = @(
        "--$boundary",
        "Content-Disposition: form-data; name=`"file`"; filename=`"$csvName`"",
        "Content-Type: text/csv",
        "",
        [System.Text.Encoding]::UTF8.GetString($csvBytes),
        "--$boundary--"
    )
    $body = $bodyLines -join "`r`n"

    $response = Invoke-RestMethod `
        -Uri $apiUrl `
        -Method Post `
        -ContentType "multipart/form-data; boundary=$boundary" `
        -Body ([System.Text.Encoding]::UTF8.GetBytes($body))

    Write-Host "`n✅ Import successful via API!" -ForegroundColor Green
    Write-Host ($response | ConvertTo-Json) -ForegroundColor Green

} catch {
    Write-Host "API not reachable — falling back to docker-compose exec ..." -ForegroundColor Yellow

    # ── Method 2: docker-compose exec ─────────────────────────────────────────
    $compose = Get-Command docker-compose -ErrorAction SilentlyContinue
    if (-not $compose) {
        $compose = Get-Command "docker" -ErrorAction SilentlyContinue
    }

    if ($compose) {
        Write-Host "Copying script into container and running ..." -ForegroundColor Yellow
        Push-Location $PSScriptRoot
        docker cp "$PSScriptRoot\import_dataset.py" lottery_api:/tmp/import_dataset.py
        docker-compose exec -T api python /tmp/import_dataset.py
        Pop-Location
    } else {
        Write-Host "`nERROR: Neither the API nor Docker is accessible." -ForegroundColor Red
        Write-Host "Please start Docker first:" -ForegroundColor Yellow
        Write-Host "  cd Lottery-Prediction" -ForegroundColor White
        Write-Host "  docker-compose up -d" -ForegroundColor White
        Write-Host "Then re-run this script." -ForegroundColor Yellow
    }
}

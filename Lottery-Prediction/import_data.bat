@echo off
setlocal EnableDelayedExpansion
title Lao Lottery - Import Data
color 0A
cls

echo ============================================================
echo   Lao MWF Lottery ^| Dataset Import
echo   508 rows  (Jan 2023 - May 2026)
echo ============================================================
echo.

cd /d "%~dp0"

:: ── Step 1: Docker running? ──────────────────────────────────────────────────
echo [1/5] Checking Docker...
docker info >nul 2>&1
if errorlevel 1 (
    color 0C
    echo.
    echo   ERROR: Docker Desktop is NOT running.
    echo   Please start Docker Desktop, wait for it to finish loading,
    echo   then double-click this file again.
    echo.
    pause
    exit /b 1
)
echo   Docker is running.

:: ── Step 2: Start postgres ───────────────────────────────────────────────────
echo.
echo [2/5] Starting PostgreSQL container...
docker-compose up -d postgres >nul 2>&1
if errorlevel 1 (
    color 0C
    echo.
    echo   ERROR: Could not start postgres container.
    echo   Try running:  docker-compose up -d postgres
    echo.
    pause
    exit /b 1
)
echo   Container started (or already running).

:: ── Step 3: Wait for healthy ─────────────────────────────────────────────────
echo.
echo [3/5] Waiting for PostgreSQL to be ready (up to 60s)...
set tries=0
:wait_loop
    docker inspect --format "{{.State.Health.Status}}" lottery_postgres 2>nul | findstr /C:"healthy" >nul
    if not errorlevel 1 goto pg_ready
    set /a tries+=1
    if !tries! geq 60 (
        color 0C
        echo.
        echo   ERROR: PostgreSQL did not become healthy in 60 seconds.
        echo   Check container logs:
        echo     docker logs lottery_postgres --tail 30
        echo.
        pause
        exit /b 1
    )
    <nul set /p "=."
    timeout /t 1 /nobreak >nul
goto wait_loop

:pg_ready
echo.
echo   PostgreSQL is healthy!

:: ── Step 4: Copy SQL and run import ─────────────────────────────────────────
echo.
echo [4/5] Importing 508 lottery results...

set SQLFILE=%~dp0datasets\import_lottery.sql
if not exist "%SQLFILE%" (
    color 0C
    echo.
    echo   ERROR: SQL file not found:
    echo   %SQLFILE%
    echo.
    pause
    exit /b 1
)

docker cp "%SQLFILE%" lottery_postgres:/tmp/import_lottery.sql
if errorlevel 1 (
    color 0C
    echo   ERROR: Could not copy SQL file into container.
    pause
    exit /b 1
)

docker exec lottery_postgres psql -U lottery_user -d lottery_db -f /tmp/import_lottery.sql -v ON_ERROR_STOP=0 -q
if errorlevel 1 (
    echo.
    echo   WARNING: psql reported some errors (duplicates are normal and safe).
)

:: ── Step 5: Verify ───────────────────────────────────────────────────────────
echo.
echo [5/5] Verifying import...
echo.
docker exec lottery_postgres psql -U lottery_user -d lottery_db -c ^
  "SELECT COUNT(*) AS total_rows, MIN(year||'-'||LPAD(month::text,2,'0')||'-'||LPAD(date::text,2,'0')) AS earliest, MAX(year||'-'||LPAD(month::text,2,'0')||'-'||LPAD(date::text,2,'0')) AS latest FROM lottery_results;"

echo.
echo ============================================================
echo   Import complete!
echo   Open http://localhost:3000/results to verify the data.
echo ============================================================
echo.
pause

@echo off
rem Puts the draw table back as it was before the last update (or a chosen backup file).
cd /d "%~dp0"
echo Backups in datasets\results_backups:
dir /b /o-n "datasets\results_backups\lottery_results_*.csv" 2>nul || (
  echo No backup found.
  pause
  exit /b 1
)
echo.
set "file=latest"
set /p "file=File name to restore, or press Enter for the newest: "
choice /c YN /m "Replace the draw table with %file%? The current table is backed up first"
if errorlevel 2 exit /b 0
docker compose exec -T api python sync_results.py --restore "%file%"
if errorlevel 1 (
  echo Restore failed. No data was changed.
  pause
  exit /b 1
)
docker compose restart api
pause

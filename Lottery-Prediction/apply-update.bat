@echo off
rem Rebuilds the API with the fixes and Darts, then brings the draw data up to date.
cd /d "%~dp0"

echo [1/3] Rebuilding and starting the API. The first time can take several minutes...
docker compose up -d --build api
if errorlevel 1 (
  echo.
  echo Build failed. Check that Docker Desktop is running, then try again.
  pause
  exit /b 1
)

echo.
echo [2/3] Waiting for the API to be ready...
set /a tries=0
:wait
curl -sf http://localhost:8000/health >nul 2>&1 && goto ready
set /a tries+=1
if %tries% geq 60 (
  echo The API did not start. Showing the last messages:
  docker compose logs --tail 40 api
  pause
  exit /b 1
)
timeout /t 3 /nobreak >nul
goto wait

:ready
echo.
echo [3/3] Draw data - preview of the changes:
echo.
docker compose exec -T api python sync_results.py
if errorlevel 1 (
  echo Could not read the draw data.
  pause
  exit /b 1
)
echo.
choice /c YN /m "Apply these changes? A backup is saved first"
if errorlevel 2 (
  echo No data was changed.
  pause
  exit /b 0
)
docker compose exec -T api python sync_results.py --apply
if errorlevel 1 (
  echo The update failed. No data was changed.
  pause
  exit /b 1
)
docker compose restart api
echo.
echo Done. Open the Training page and click "Train Darts".
pause

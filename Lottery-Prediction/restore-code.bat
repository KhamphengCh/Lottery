@echo off
rem Puts the code back as it was before the fixes of 27 December 2026.
rem Draw data and trained models are not touched.
cd /d "%~dp0"
choice /c YN /m "Undo all code changes made on 27 December 2026"
if errorlevel 2 exit /b 0
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $t=Join-Path $env:TEMP 'lottery_code_restore'; if(Test-Path $t){Remove-Item $t -Recurse -Force}; Expand-Archive 'backups\code_before_fixes_2026-12-27.zip' $t; Remove-Item (Join-Path $t 'datasets') -Recurse -Force; Copy-Item (Join-Path $t '*') . -Recurse -Force; Remove-Item $t -Recurse -Force"
if errorlevel 1 (
  echo Restore failed.
  pause
  exit /b 1
)
docker compose up -d --build api
pause

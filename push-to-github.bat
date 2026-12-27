@echo off
rem Commits the project and pushes it to GitHub with your own GitHub login.
setlocal
cd /d "%~dp0"
set "REPO=https://github.com/KhamphengCh/Lottery.git"

where git >nul 2>&1 || (echo Git is not installed. Get it from https://git-scm.com & goto fail)
if not exist ".git" (git init -b main || goto fail)
git remote get-url origin >nul 2>&1 || git remote add origin %REPO%
set "URL="
for /f "delims=" %%u in ('git remote get-url origin') do set "URL=%%u"
if /i not "%URL%"=="%REPO%" (echo This folder is linked to another repository: %URL% & goto fail)

git config user.name >nul || call :ask user.name "Your name for commits: "
git config user.email >nul || call :ask user.email "Your GitHub email: "

git add -A || goto fail

rem Stop if a key or a private file would be uploaded
git ls-files | findstr /i /e /c:".env" /c:".env.local" /c:"mcp_setup_21st.json" /c:"about-me.md" /c:"god-help-me.md" && (echo STOPPED: the private file above would be uploaded. & goto fail)
git grep --cached -I -l -E "sk-ant-[A-Za-z0-9_-]{10,}" && (echo STOPPED: the file above contains an API key. & goto fail)

git status --short
echo.
echo The files above will be uploaded to %REPO%
echo Check on GitHub that the repository is Private. The project notes mention your budget.
choice /c YN /m "Commit and push now"
if errorlevel 2 (echo Nothing was uploaded. & pause & exit /b 0)

git diff --cached --quiet || git commit -m "Update Lao Lottery project" || goto fail

rem Keep anything that is already on GitHub, such as a README
git fetch origin || goto fail
git rev-parse --verify -q origin/main >nul && (git merge origin/main --allow-unrelated-histories -X ours --no-edit || goto fail)

git push -u origin HEAD:main || goto fail
echo.
echo Done: https://github.com/KhamphengCh/Lottery
pause
exit /b 0

:ask
set "ANSWER="
set /p "ANSWER=%~2"
git config %1 "%ANSWER%"
exit /b 0

:fail
echo.
echo Not finished. Nothing was changed on GitHub.
pause
exit /b 1

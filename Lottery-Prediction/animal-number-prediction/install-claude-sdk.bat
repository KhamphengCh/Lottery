@echo off
cd /d "%~dp0"
echo Installing @anthropic-ai/sdk...
pnpm add @anthropic-ai/sdk
echo.
echo Done! Press any key to close.
pause

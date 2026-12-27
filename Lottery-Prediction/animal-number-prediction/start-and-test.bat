@echo off
REM Start Next.js server in the background
echo Starting Next.js server in background...
cd /d "C:\Users\DELL\Documents\Lottery\Lottery-Prediction\animal-number-prediction"

REM Start the process and capture its PID
start "Next.js Server" cmd /k npm run start

REM Wait for it to start
timeout /t 5 /nobreak

REM Test if port 3000 is listening
echo Testing port 3000...
netstat -ano | findstr "3000"

if errorlevel 1 (
    echo Port 3000 is NOT listening
) else (
    echo Port 3000 IS listening!
    echo Open http://localhost:3000 in your browser
)

pause

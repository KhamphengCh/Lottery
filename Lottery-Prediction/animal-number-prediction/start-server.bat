@echo off
cd /d "C:\Users\DELL\Documents\Lottery\Lottery-Prediction\animal-number-prediction"
:loop
echo Starting Next.js server...
call npm run start
timeout /t 5 /nobreak
goto loop

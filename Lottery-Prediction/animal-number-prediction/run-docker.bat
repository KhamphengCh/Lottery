@echo off
cd /d "%~dp0"

echo === Building Docker image: animal-number-prediction ===
docker build -t animal-number-prediction .

if %errorlevel% neq 0 (
  echo Build failed!
  pause
  exit /b 1
)

echo.
echo === Stopping existing container (if any) ===
docker stop anp-app 2>nul
docker rm anp-app 2>nul

echo.
echo === Starting container on http://localhost:4000 ===
docker run -d ^
  --name anp-app ^
  -p 4000:3000 ^
  --env-file .env.local ^
  -e NEXT_PUBLIC_API_URL=http://host.docker.internal:8000 ^
  animal-number-prediction

if %errorlevel% neq 0 (
  echo Failed to start container!
  pause
  exit /b 1
)

echo.
echo Container is running at http://localhost:4000
echo Backend API:  http://host.docker.internal:8000 (your local FastAPI)
echo.
echo To view logs:  docker logs -f anp-app
echo To stop:       docker stop anp-app
pause

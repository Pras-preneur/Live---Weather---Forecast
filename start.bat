@echo off
rem Starts the whole project. Run "start.bat seed" the first time to load locations and checklists.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. & pause & exit /b 1)

if not exist backend\node_modules (pushd backend & call npm install & popd)
if not exist frontend\node_modules (pushd frontend & call npm install & popd)
pushd backend
call npm run env:ensure
if /i "%~1"=="seed" call npm run seed
popd

set "PY=python"
python -c "import fastapi, uvicorn, sklearn, pandas" >nul 2>nul
if errorlevel 1 (
  if not exist ai-service\.venv python -m venv ai-service\.venv
  ai-service\.venv\Scripts\python -m pip install -r ai-service\requirements.txt || (echo Python packages failed to install. & pause & exit /b 1)
  set "PY=.venv\Scripts\python"
)
set "ENVARG="
if exist .env set "ENVARG=--env-file ..\.env"

start "AI service" /d "%~dp0ai-service" cmd /k %PY% -m uvicorn app.main:app --port 8000 %ENVARG%
start "Backend API" /d "%~dp0backend" cmd /k npm run dev
start "Frontend" /d "%~dp0frontend" cmd /k npm run dev

echo Waiting 30 seconds for the services to start...
timeout /t 30 >nul
start "" http://localhost:5173
echo.
echo   Website   http://localhost:5173
echo   API docs  http://localhost:5000/api/v1/docs
echo   API check http://localhost:5000/api/v1/health
echo   AI check  http://localhost:8000/health
pause

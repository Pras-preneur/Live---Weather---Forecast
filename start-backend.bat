@echo off
cd /d "%~dp0backend"
echo Backend is running. Output goes to backend-run.log. Keep this window open.
call npm run dev > "%~dp0backend-run.log" 2>&1
pause

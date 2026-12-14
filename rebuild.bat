@echo off
rem Frontend tests and production build only. Results go to rebuild.log.
cd /d "%~dp0frontend"
call npm test > ..\rebuild.log 2>&1
call npm run build >> ..\rebuild.log 2>&1
echo DONE %errorlevel% >> ..\rebuild.log

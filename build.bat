@echo off
rem Runs the tests, makes the production build and serves it on http://localhost:4173. Results go to build.log.
cd /d "%~dp0"
echo Testing and building. Keep this window open. See build.log for details.
echo === backend unit tests > build.log
pushd backend & call npm run test:unit >> ..\build.log 2>&1 & popd
echo === ai-service tests >> build.log
pushd ai-service & python -m pytest -q >> ..\build.log 2>&1 & popd
echo === frontend tests >> build.log
pushd frontend & call npm test >> ..\build.log 2>&1
echo === frontend build >> ..\build.log
call npm run build >> ..\build.log 2>&1 || (echo BUILD FAILED >> ..\build.log & pause & exit /b 1)
echo === preview >> ..\build.log
call npm run preview >> ..\build.log 2>&1
popd
pause

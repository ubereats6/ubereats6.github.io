@echo off
cd /d "%~dp0"
call npm ci || goto fail
call npx electron-builder --win portable --x64 || goto fail
echo Build complete. Check dist folder.
pause
exit /b 0
:fail
echo Build failed.
pause
exit /b 1

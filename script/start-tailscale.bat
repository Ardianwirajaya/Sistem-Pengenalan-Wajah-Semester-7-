@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-tailscale.ps1" %*
echo.
pause
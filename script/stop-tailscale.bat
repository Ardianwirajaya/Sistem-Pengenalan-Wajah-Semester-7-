@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-tailscale.ps1" %*
echo.
pause
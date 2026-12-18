@echo off
setlocal enabledelayedexpansion

REM === Edit this if the repo moves (keep in sync with start-dev.bat) ===
set "REPO=D:\Github\Kuliah\Machine Learning\Sistem Pengenalan Wajah"

if exist "%~dp0backend\artisan" (
    set "REPO=%~dp0"
    set "REPO=!REPO:~0,-1!"
)

echo Stopping app services...
echo.

for %%P in (8000 8001 5173) do (
    set "found=0"
    for /f "tokens=5" %%A in ('netstat -ano ^| findstr ":%%P " ^| findstr "LISTENING"') do (
        if not "%%A"=="0" (
            echo   Port %%P - killing PID %%A
            taskkill /PID %%A /F >nul 2>&1
            set "found=1"
        )
    )
    if "!found!"=="0" echo   Port %%P - nothing listening
)

echo Done. Close any leftover terminal window from start-dev.
@echo off
setlocal enabledelayedexpansion

REM === Edit this if the repo moves (keep in sync with start-dev.bat) ===
set "REPO=D:\Github\Kuliah\Machine Learning\Sistem Pengenalan Wajah"

REM If this script is inside the repo root, prefer that location.
if exist "%~dp0backend\artisan" (
    set "REPO=%~dp0"
    set "REPO=!REPO:~0,-1!"
)

if not exist "%REPO%\backend\artisan" (
    echo Missing %REPO%\backend\artisan
    pause
    exit /b 1
)

echo WARNING: this DROPS ALL TABLES in face_recognition and re-seeds.
echo (All login tokens will be invalidated. Frontend must log in again.)
set /p confirm="Type YES to continue: "
if /i not "%confirm%"=="YES" (
    echo Cancelled.
    exit /b 1
)

cd /d "%REPO%"

echo Starting Docker services...
docker compose up -d --wait
if errorlevel 1 (
    echo Docker services failed to start.
    pause
    exit /b 1
)

echo Running migrate:fresh --seed...
cd /d "%REPO%\backend"
php artisan migrate:fresh --seed
if errorlevel 1 (
    echo Migration failed.
    pause
    exit /b 1
)

echo.
echo Done.
pause
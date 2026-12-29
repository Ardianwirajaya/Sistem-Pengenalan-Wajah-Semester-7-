@echo off
setlocal enabledelayedexpansion

REM === Edit this if the repo moves ===
set "REPO=D:\Github\Kuliah\Machine Learning\Sistem Pengenalan Wajah"

REM If this script is inside the repo root or script\, prefer that location.
if exist "%~dp0backend\artisan" (
    set "REPO=%~dp0"
    set "REPO=!REPO:~0,-1!"
) else if exist "%~dp0..\backend\artisan" (
    for %%I in ("%~dp0..") do set "REPO=%%~fI"
)

cd /d "%REPO%"

if not exist "%REPO%\backend\artisan"             (echo Missing %REPO%\backend\artisan & pause & exit /b 1)
if not exist "%REPO%\ai-service\api.py"           (echo Missing %REPO%\ai-service\api.py & pause & exit /b 1)
if not exist "%REPO%\apps\admin-web\package.json" (echo Missing %REPO%\apps\admin-web\package.json & pause & exit /b 1)

echo Starting Docker services...
docker compose up -d --wait

where wt >nul 2>&1
if errorlevel 1 goto fallback

echo Launching Windows Terminal with 3 panes...
wt -w -1 -d "%REPO%\backend" cmd /k "php artisan serve --host=0.0.0.0 --port=8000" ^; split-pane -d "%REPO%\ai-service" cmd /k "py api.py" ^; split-pane -d "%REPO%\apps\admin-web" cmd /k "npm run dev"
goto done

:fallback
echo Windows Terminal not found - falling back to 3 separate windows...
start "backend"    /D "%REPO%\backend"        cmd /k "php artisan serve --host=0.0.0.0 --port=8000"
start "ai-service" /D "%REPO%\ai-service"    cmd /k "py api.py"
start "admin-web"  /D "%REPO%\apps\admin-web" cmd /k "npm run dev"

:done
echo.
echo Done. Close the terminal window to stop all three services.
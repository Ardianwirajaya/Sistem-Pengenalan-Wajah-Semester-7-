# start-tailscale.ps1
# One-click start: Docker + Laravel + AI + Frontend Preview + Tailscale Funnel.
# Usage: .\start-tailscale.ps1
#        .\start-tailscale.ps1 -SkipBuild

param([switch]$SkipBuild)

$ErrorActionPreference = 'Continue'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = $scriptDir
while ($root -and -not (Test-Path (Join-Path $root 'docker-compose.yml'))) {
    $parent = Split-Path -Parent $root
    if ([string]::IsNullOrEmpty($parent) -or $parent -eq $root) { break }
    $root = $parent
}
if (-not (Test-Path (Join-Path $root 'docker-compose.yml'))) {
    Write-Host "Could not find repo root (docker-compose.yml) starting from $scriptDir" -ForegroundColor Red
    exit 1
}
Write-Host "Repo root: $root" -ForegroundColor DarkGray

foreach ($cmd in @('docker','tailscale','php','py','npm')) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Host "Missing dependency: $cmd" -ForegroundColor Red
        exit 1
    }
}

& cmd /c "docker info >nul 2>&1"
if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker is not running. Start Docker Desktop first." -ForegroundColor Red
    exit 1
}

$tsExe = (Get-Command tailscale).Source
$tsHost = $null
try {
    $raw = (& $tsExe status --json 2>$null | Out-String)
    if ($raw) {
        $json = $raw | ConvertFrom-Json
        if ($json.Self -and $json.Self.DNSName) {
            $tsHost = $json.Self.DNSName.TrimEnd('.')
        }
    }
} catch {}
if (-not $tsHost) {
    Write-Host "Could not determine Tailscale hostname. Ensure Tailscale is running and logged in." -ForegroundColor Red
    exit 1
}
Write-Host "Tailscale host: $tsHost" -ForegroundColor Cyan

$logsDir = Join-Path $root '.public-logs'
$stateFile = Join-Path $logsDir 'state.json'
New-Item -Path $logsDir -ItemType Directory -Force | Out-Null

if (Test-Path $stateFile) {
    Write-Host "[*] Stopping previous stack..." -ForegroundColor Yellow
    try {
        $prev = Get-Content $stateFile -Raw | ConvertFrom-Json
        foreach ($p in $prev.Pids) {
            $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
            if ($proc) { & cmd /c "taskkill /PID $p /T /F >nul 2>&1" }
        }
    } catch {}
    Remove-Item $stateFile -ErrorAction SilentlyContinue
}

function Stop-PortProcess {
    param([int]$Port)
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
        foreach ($pidVal in ($conns.OwningProcess | Select-Object -Unique)) {
            & cmd /c "taskkill /PID $pidVal /T /F >nul 2>&1"
        }
        Start-Sleep -Milliseconds 400
    }
}

foreach ($port in 8000, 8001, 4173) { Stop-PortProcess -Port $port }

function Set-EnvLine {
    param([string]$File, [string]$Key, [string]$Value)
    if (-not (Test-Path $File)) {
        [System.IO.File]::WriteAllLines($File, @("$Key=$Value"), (New-Object System.Text.UTF8Encoding($false)))
        return
    }

    $lines = @([System.IO.File]::ReadAllLines($File))
    $found = $false

    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match "^\s*$([regex]::Escape($Key))=") {
            $lines[$i] = "$Key=$Value"
            $found = $true
        }
    }

    if (-not $found) {
        $lines += "$Key=$Value"
    }

    [System.IO.File]::WriteAllLines($File, $lines, (New-Object System.Text.UTF8Encoding($false)))
}

$backendEnv = Join-Path $root 'backend\.env'
Set-EnvLine -File $backendEnv -Key 'APP_URL' -Value ("https://${tsHost}:8443")

$faceCtrl = Join-Path $root 'backend\app\Http\Controllers\Api\StudentFaceController.php'
$hasProxy = $false
if (Test-Path $faceCtrl) {
    $hasProxy = (Select-String -Path $faceCtrl -Pattern 'function image' -Quiet)
}

if ($hasProxy) {
    Set-EnvLine -File $backendEnv -Key 'MINIO_ENDPOINT' -Value 'http://127.0.0.1:9000'
} else {
    Set-EnvLine -File $backendEnv -Key 'MINIO_ENDPOINT' -Value ("https://${tsHost}:10000")
    Write-Host "WARNING: StudentFaceController::image not found. Using MinIO Funnel URL instead." -ForegroundColor Yellow
}

$webEnv = Join-Path $root 'apps\admin-web\.env.local'
Set-EnvLine -File $webEnv -Key 'VITE_API_BASE_URL' -Value ("https://${tsHost}:8443/api")
Set-EnvLine -File $webEnv -Key 'VITE_AI_SERVICE_URL' -Value ''

Write-Host "[1/6] Starting Docker services..." -ForegroundColor Cyan
docker compose -f (Join-Path $root 'docker-compose.yml') up -d --wait
if ($LASTEXITCODE -ne 0) { Write-Host "docker compose failed" -ForegroundColor Red; exit 1 }

Push-Location (Join-Path $root 'backend')
php artisan optimize:clear 2>&1 | Out-Null
php artisan config:clear 2>&1 | Out-Null
Pop-Location

Write-Host "[2/6] Starting Laravel backend..." -ForegroundColor Cyan
$pids = @()
$backendLog = Join-Path $logsDir 'backend.log'
$backendErr = Join-Path $logsDir 'backend.err.log'
$backendProc = Start-Process php -ArgumentList @('artisan','serve','--host=127.0.0.1','--port=8000') -WorkingDirectory (Join-Path $root 'backend') -RedirectStandardOutput $backendLog -RedirectStandardError $backendErr -PassThru -WindowStyle Hidden
$pids += $backendProc.Id

for ($i = 0; $i -lt 30; $i++) {
    if (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue) { break }
    Start-Sleep -Milliseconds 500
}
if (-not (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "Backend failed to start. Check $backendLog / $backendErr" -ForegroundColor Red
    exit 1
}

Write-Host "[3/6] Starting AI service (may take 30-60s on first load)..." -ForegroundColor Cyan
$aiLog = Join-Path $logsDir 'ai.log'
$aiErr = Join-Path $logsDir 'ai.err.log'
$aiProc = Start-Process py -ArgumentList @('api.py') -WorkingDirectory (Join-Path $root 'ai-service') -RedirectStandardOutput $aiLog -RedirectStandardError $aiErr -PassThru -WindowStyle Hidden
$pids += $aiProc.Id

for ($i = 0; $i -lt 120; $i++) {
    try {
        $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8001/health' -TimeoutSec 2 -ErrorAction Stop
        if ($r.status) { break }
    } catch {}
    Start-Sleep -Seconds 1
}
if (-not (Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "AI service did not become ready after 120s (continuing)." -ForegroundColor Yellow
}

Write-Host "[4/6] Building frontend..." -ForegroundColor Cyan
if ($SkipBuild) {
    Write-Host "Skipping build (-SkipBuild)." -ForegroundColor Yellow
} else {
    Push-Location (Join-Path $root 'apps\admin-web')
    npm run build
    $buildCode = $LASTEXITCODE
    Pop-Location
    if ($buildCode -ne 0) { Write-Host "npm run build failed" -ForegroundColor Red; exit 1 }
}

Write-Host "[5/6] Starting preview server on 4173..." -ForegroundColor Cyan
$previewLog = Join-Path $logsDir 'preview.log'
$previewErr = Join-Path $logsDir 'preview.err.log'
$previewProc = Start-Process 'npm.cmd' -ArgumentList @('run','preview','--','--host','127.0.0.1','--port','4173') -WorkingDirectory (Join-Path $root 'apps\admin-web') -RedirectStandardOutput $previewLog -RedirectStandardError $previewErr -PassThru -WindowStyle Hidden
$pids += $previewProc.Id

for ($i = 0; $i -lt 30; $i++) {
    if (Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue) { break }
    Start-Sleep -Milliseconds 500
}
if (-not (Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "Preview failed to start. Check $previewLog / $previewErr" -ForegroundColor Red
    exit 1
}

Write-Host "[6/6] Applying Tailscale Funnel..." -ForegroundColor Cyan
& $tsExe funnel reset | Out-Null
& $tsExe funnel --bg --https=443 4173
& $tsExe funnel --bg --https=8443 8000
if (-not $hasProxy) {
    & $tsExe funnel --bg --https=10000 9000
}
& $tsExe funnel status

[PSCustomObject]@{
    Pids = $pids
    Host = $tsHost
    StartedAt = (Get-Date).ToString('o')
} | ConvertTo-Json -Depth 4 | Set-Content $stateFile

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host " STACK IS UP (Tailscale Funnel)" -ForegroundColor Green
Write-Host "=====================================================" -ForegroundColor Green
Write-Host ""
Write-Host "Open on Android Chrome / laptop:" -ForegroundColor Yellow
Write-Host "  https://${tsHost}" -ForegroundColor White
Write-Host ""
Write-Host "API base:" -ForegroundColor DarkGray
Write-Host "  https://${tsHost}:8443/api" -ForegroundColor DarkGray
if (-not $hasProxy) {
    Write-Host "MinIO:" -ForegroundColor DarkGray
    Write-Host "  https://${tsHost}:10000" -ForegroundColor DarkGray
}
Write-Host ""
Write-Host "Logs: $logsDir" -ForegroundColor DarkGray
Write-Host "Stop all: run stop-tailscale.bat" -ForegroundColor Cyan
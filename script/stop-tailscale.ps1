# stop-tailscale.ps1

$ErrorActionPreference = 'Continue'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = $scriptDir
while ($root -and -not (Test-Path (Join-Path $root 'docker-compose.yml'))) {
    $parent = Split-Path -Parent $root
    if ([string]::IsNullOrEmpty($parent) -or $parent -eq $root) { break }
    $root = $parent
}
$stateFile = Join-Path $root '.public-logs\state.json'

if (Test-Path $stateFile) {
    try {
        $state = Get-Content $stateFile -Raw | ConvertFrom-Json
        $killed = 0
        foreach ($p in $state.Pids) {
            $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
            if ($proc) {
                & cmd /c "taskkill /PID $p /T /F >nul 2>&1"
                $killed++
            }
        }
        Write-Host "Stopped $killed recorded process(es)." -ForegroundColor Green
    } catch {
        Write-Host "Could not read state.json; removing it." -ForegroundColor Yellow
    }
    Remove-Item $stateFile -ErrorAction SilentlyContinue
} else {
    Write-Host "No state.json found." -ForegroundColor Yellow
}

foreach ($port in 8000, 8001, 4173) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
        foreach ($pidVal in ($conns.OwningProcess | Select-Object -Unique)) {
            & cmd /c "taskkill /PID $pidVal /T /F >nul 2>&1"
        }
    }
}

if (Get-Command tailscale -ErrorAction SilentlyContinue) {
    $tsExe = (Get-Command tailscale).Source
    Write-Host "Resetting Tailscale Funnel..." -ForegroundColor Yellow
    & $tsExe funnel reset | Out-Null
}

Write-Host "Docker is still running. Run 'docker compose down' to stop it too." -ForegroundColor DarkGray
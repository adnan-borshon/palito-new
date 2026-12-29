<#
.SYNOPSIS
  Gracefully stops all local Palito services (Next.js Web, Expo Metro, Backend API,
  Outbox Worker, Firebase Auth Emulator, and PostgreSQL 18.7).
#>
$ErrorActionPreference = 'SilentlyContinue'

Write-Host '============================================================' -ForegroundColor Yellow
Write-Host '   Stopping Palito Local Services...' -ForegroundColor Yellow
Write-Host '============================================================' -ForegroundColor Yellow

function Stop-ByPort([int]$Port, [string]$Label) {
  $conns = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
  foreach ($c in $conns) {
    $owningPid = $c.OwningProcess
    if ($owningPid -and $owningPid -gt 4) {
      Write-Host "  Stopping $Label (port $Port, PID $owningPid)..." -ForegroundColor Gray
      Stop-Process -Id $owningPid -Force -ErrorAction SilentlyContinue
    }
  }
}

# 1. Stop Next.js (3000), Expo (8081), Backend API (4000), Firebase Auth Emulator (9099/4400)
Stop-ByPort 3000 'Next.js Web'
Stop-ByPort 8081 'Expo Mobile Metro'
Stop-ByPort 4000 'Palito Backend API'
Stop-ByPort 9099 'Firebase Auth Emulator'
Stop-ByPort 4400 'Firebase Emulator Hub'

# 2. Stop Outbox Worker (node dist/worker.js)
$workers = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match 'dist[\\/]worker\.js' }
foreach ($w in $workers) {
  Write-Host "  Stopping Outbox Worker (PID $($w.ProcessId))..." -ForegroundColor Gray
  Stop-Process -Id $w.ProcessId -Force -ErrorAction SilentlyContinue
}

# 3. Gracefully stop PostgreSQL 18.7 if running
$pgData = Join-Path $env:LOCALAPPDATA 'Temp\palito-local-dev-pg18\data'
$pgBinCandidates = @(
  (Join-Path $env:LOCALAPPDATA 'Temp\palito-sensor-pg18-1228\node_modules\@embedded-postgres\windows-x64\native\bin\pg_ctl.exe')
)
$pgCtlCmd = Get-Command 'pg_ctl.exe' -ErrorAction SilentlyContinue
if ($pgCtlCmd) { $pgBinCandidates = @($pgCtlCmd.Source) + $pgBinCandidates }

$stoppedPg = $false
foreach ($pgCtl in $pgBinCandidates) {
  if ((Test-Path $pgCtl) -and (Test-Path (Join-Path $pgData 'postmaster.pid'))) {
    Write-Host '  Gracefully shutting down PostgreSQL 18.7...' -ForegroundColor Gray
    & $pgCtl stop -D $pgData -m fast | Out-Null
    $stoppedPg = $true
    break
  }
}
if (-not $stoppedPg) {
  Stop-ByPort 5432 'PostgreSQL'
}

# 4. Close any leftover titled PowerShell launcher windows for Palito
$palitoTitles = @(
  'Palito - PostgreSQL 18.7',
  'Palito - Firebase Auth Emulator',
  'Palito - Backend API',
  'Palito - Outbox Worker',
  'Palito - Web Frontend',
  'Palito - Expo Mobile'
)
Get-Process -Name 'powershell' -ErrorAction SilentlyContinue |
  Where-Object { $palitoTitles -contains $_.MainWindowTitle } |
  ForEach-Object {
    Write-Host "  Closing window '$($_.MainWindowTitle)' (PID $($_.Id))..." -ForegroundColor Gray
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
  }

Write-Host "`nAll Palito services stopped." -ForegroundColor Green

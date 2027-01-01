<#
.SYNOPSIS
  Starts the full live local Palito stack (PostgreSQL 18.7, Firebase Auth Emulator,
  NestJS Backend API, Outbox Worker, Next.js Web Frontend, and Expo Mobile Metro on port 8081).
  Optional: pass --no-mobile (or -NoMobile) to skip launching Expo Metro.
#>
param(
  [switch]$WithMobile,
  [switch]$NoMobile,
  [switch]$NoBrowser,
  [switch]$Fast,
  [switch]$Rebuild,
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'

if ($ExtraArgs -contains '--no-mobile' -or $ExtraArgs -contains '-no-mobile') {
  $NoMobile = $true
}
if ($ExtraArgs -contains '--mobile' -or $ExtraArgs -contains '-mobile') {
  $WithMobile = $true
  $NoMobile = $false
}
$LaunchMobile = -not $NoMobile
if ($ExtraArgs -contains '--no-browser') {
  $NoBrowser = $true
}
if ($ExtraArgs -contains '--fast' -or $ExtraArgs -contains '-fast') {
  $Fast = $true
}
if ($ExtraArgs -contains '--rebuild') {
  $Rebuild = $true
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $RepoRoot

function Write-Step([string]$Msg) {
  Write-Host "`n==> $Msg" -ForegroundColor Green
}

function Write-Info([string]$Msg) {
  Write-Host "    $Msg" -ForegroundColor Gray
}

function Test-PortListening([int]$Port) {
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
  return ($null -ne $conn)
}

function Wait-Http200([string]$Url, [int]$TimeoutSeconds = 45) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
      if ($resp.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Find-Node24Dir {
  $candidates = @()
  if ($env:NVM_HOME -and (Test-Path $env:NVM_HOME)) {
    $candidates += Get-ChildItem -Path $env:NVM_HOME -Directory -Filter 'v24.*' -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending | Select-Object -ExpandProperty FullName
  }
  $defaultNvm = Join-Path $env:LOCALAPPDATA 'nvm'
  if (Test-Path $defaultNvm) {
    $candidates += Get-ChildItem -Path $defaultNvm -Directory -Filter 'v24.*' -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending | Select-Object -ExpandProperty FullName
  }
  foreach ($dir in ($candidates | Select-Object -Unique)) {
    if (Test-Path (Join-Path $dir 'node.exe')) { return $dir }
  }
  return $null
}

function Find-PostgresBinDir {
  $pgCmd = Get-Command 'postgres.exe' -ErrorAction SilentlyContinue
  if ($pgCmd) { return (Split-Path $pgCmd.Source -Parent) }

  $programFiles = @(
    'C:\Program Files\PostgreSQL',
    'C:\Program Files (x86)\PostgreSQL'
  )
  foreach ($base in $programFiles) {
    if (Test-Path $base) {
      $verDir = Get-ChildItem $base -Directory -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | Select-Object -First 1
      if ($verDir -and (Test-Path (Join-Path $verDir.FullName 'bin\postgres.exe'))) {
        return (Join-Path $verDir.FullName 'bin')
      }
    }
  }

  $tempEmbedded = Join-Path $env:LOCALAPPDATA 'Temp\palito-sensor-pg18-1228\node_modules\@embedded-postgres\windows-x64\native\bin'
  if (Test-Path (Join-Path $tempEmbedded 'postgres.exe')) {
    return $tempEmbedded
  }

  $tempRoot = Join-Path $env:LOCALAPPDATA 'Temp'
  if (Test-Path $tempRoot) {
    $found = Get-ChildItem -Path $tempRoot -Directory -Filter 'palito-*' -ErrorAction SilentlyContinue |
      ForEach-Object { Join-Path $_.FullName 'node_modules\@embedded-postgres\windows-x64\native\bin' } |
      Where-Object { Test-Path (Join-Path $_ 'postgres.exe') } |
      Select-Object -First 1
    if ($found) { return $found }
  }

  return $null
}

function Get-LanIPv4 {
  try {
    # Prefer the interface carrying the active default gateway (home router Wi-Fi / Ethernet)
    $defaultRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
      Sort-Object -Property RouteMetric, InterfaceMetric |
      Select-Object -First 1
    if ($defaultRoute) {
      $gwIp = Get-NetIPAddress -InterfaceIndex $defaultRoute.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
          $_.IPAddress -notlike '127.*' -and
          $_.IPAddress -notlike '169.254.*' -and
          $_.AddressState -eq 'Preferred'
        } |
        Select-Object -First 1 -ExpandProperty IPAddress
      if ($gwIp) { return $gwIp }
    }
    $candidates = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
      Where-Object {
        $_.IPAddress -notlike '127.*' -and
        $_.IPAddress -notlike '169.254.*' -and
        $_.IPAddress -notlike '192.168.56.*' -and
        $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Docker|Tailscale|Local Area Connection\*' -and
        $_.AddressState -eq 'Preferred'
      }
    $primary = $candidates | Select-Object -First 1 -ExpandProperty IPAddress
    if ($primary) { return $primary }
  } catch { }
  return '127.0.0.1'
}

function Find-FirebaseCliJs {
  $npxCache = Join-Path $env:LOCALAPPDATA 'npm-cache\_npx'
  if (Test-Path $npxCache) {
    $found = Get-ChildItem -Path $npxCache -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { Join-Path $_.FullName 'node_modules\firebase-tools\lib\bin\firebase.js' } |
      Where-Object { Test-Path $_ } |
      Select-Object -First 1
    if ($found) { return $found }
  }
  return $null
}

function Start-ServiceWindow([string]$Title, [string]$WorkingDir, [string]$InnerCommand) {
  $escapedDir = $WorkingDir.Replace("'", "''")
  $escapedPath = $env:PATH.Replace("'", "''")
  $escapedTitle = $Title.Replace("'", "''")
  $cmd = "`$Host.UI.RawUI.WindowTitle = '$escapedTitle'; `$env:PATH = '$escapedPath'; Set-Location '$escapedDir'; $InnerCommand"
  Start-Process -FilePath 'powershell.exe' `
    -ArgumentList @('-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $cmd) `
    -WorkingDirectory $WorkingDir | Out-Null
}

Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '   Palito Live Local Stack Launcher (No Demo Mode)' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan

# 1. Ensure Node 24 is first on PATH
Write-Step 'Checking Node.js runtime'
$node24Dir = Find-Node24Dir
if ($node24Dir) {
  $env:PATH = "$node24Dir;$env:PATH"
}
$nodeVersion = (& node -v 2>&1).Trim()
Write-Info "Using Node.js $nodeVersion"
if (-not ($nodeVersion -match '^v2[4-9]\.')) {
  throw "Palito requires Node.js >= 24.3.0 (found $nodeVersion). Install Node 24 via nvm."
}

# 2. Check Java (needed for Firebase Auth Emulator)
if (-not (Get-Command 'java.exe' -ErrorAction SilentlyContinue)) {
  throw 'Java is required for the Firebase Auth Emulator but was not found on PATH.'
}

# 3. Ensure backend/.env and frontend/web/.env.development.local exist
$backendEnvPath = Join-Path $RepoRoot 'backend\.env'
if (-not (Test-Path $backendEnvPath)) {
  Write-Step 'Generating backend/.env via setup:backend'
  & npm run setup:backend
  if ($LASTEXITCODE -ne 0) { throw 'npm run setup:backend failed.' }
}

$webEnvPath = Join-Path $RepoRoot 'frontend\web\.env.development.local'
if (-not (Test-Path $webEnvPath)) {
  Write-Step 'Creating frontend/web/.env.development.local for local emulator'
  @(
    'PALITO_API_ORIGIN=http://127.0.0.1:4000'
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-palito'
    'NEXT_PUBLIC_FIREBASE_API_KEY=synthetic-emulator-key'
    'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-palito.firebaseapp.com'
    'NEXT_PUBLIC_AUTH_EMULATOR=true'
  ) | Set-Content -Path $webEnvPath -Encoding UTF8
}

$lanIp = if ($LaunchMobile) { Get-LanIPv4 } else { '127.0.0.1' }
if ($LaunchMobile) {
  $mobileEnvPath = Join-Path $RepoRoot 'frontend\mobile\.env.local'
  Write-Step "Configuring frontend/mobile/.env.local (LAN IP: $lanIp)"
  $mobileEnvContent = @(
    '# Auto-generated by scripts/start-palito.ps1 for local Expo Go / Emulator dev'
    'EXPO_PUBLIC_MOBILE_AUTH_ENABLED=true'
    "EXPO_PUBLIC_PALITO_API_ORIGIN=http://${lanIp}:4000"
    'EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-palito'
    'EXPO_PUBLIC_FIREBASE_API_KEY=synthetic-emulator-key'
    "EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=http://${lanIp}:9099"
  ) -join "`r`n"
  [System.IO.File]::WriteAllText($mobileEnvPath, "$mobileEnvContent`r`n", (New-Object System.Text.UTF8Encoding($false)))
  Write-Info "Mobile API origin set to http://${lanIp}:4000"
}

# 4. Start PostgreSQL 18.7 on 127.0.0.1:5432
Write-Step 'Starting PostgreSQL 18.7 (127.0.0.1:5432)'
$pgRoot = Join-Path $env:LOCALAPPDATA 'Temp\palito-local-dev-pg18'
$pgData = Join-Path $pgRoot 'data'

if (Test-PortListening 5432) {
  Write-Info 'PostgreSQL is already listening on port 5432.'
} else {
  $pgBin = Find-PostgresBinDir
  if (-not $pgBin) {
    throw 'Could not find PostgreSQL binaries (postgres.exe). Install PostgreSQL 18 or keep the local embedded-postgres cache.'
  }
  Write-Info "Found PostgreSQL binaries: $pgBin"
  New-Item -ItemType Directory -Force -Path $pgRoot | Out-Null

  if (-not (Test-Path (Join-Path $pgData 'PG_VERSION'))) {
    Write-Info 'Initializing local PostgreSQL cluster...'
    $envLines = Get-Content $backendEnvPath
    $pgUser = ($envLines | Where-Object { $_ -match '^POSTGRES_USER=' } | Select-Object -First 1) -replace '^POSTGRES_USER=', ''
    $pgPass = ($envLines | Where-Object { $_ -match '^POSTGRES_PASSWORD=' } | Select-Object -First 1) -replace '^POSTGRES_PASSWORD=', ''
    if (-not $pgUser -or -not $pgPass) {
      throw 'Missing POSTGRES_USER or POSTGRES_PASSWORD in backend/.env'
    }
    $pwFile = Join-Path $pgRoot 'pw.tmp'
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    try {
      [System.IO.File]::WriteAllText($pwFile, $pgPass, $utf8NoBom)
      & (Join-Path $pgBin 'initdb.exe') -D $pgData -U $pgUser --pwfile=$pwFile -A scram-sha-256 -E UTF8 --no-locale
      if ($LASTEXITCODE -ne 0) { throw 'initdb.exe failed.' }
    } finally {
      if (Test-Path $pwFile) { Remove-Item -Force $pwFile }
    }
  }

  $pgExe = Join-Path $pgBin 'postgres.exe'
  Start-ServiceWindow 'Palito - PostgreSQL 18.7' $RepoRoot "& '$pgExe' -D '$pgData' -h 127.0.0.1 -p 5432"

  $pgDeadline = (Get-Date).AddSeconds(30)
  while (-not (Test-PortListening 5432)) {
    if ((Get-Date) -gt $pgDeadline) { throw 'PostgreSQL did not start on port 5432 in time.' }
    Start-Sleep -Milliseconds 500
  }
  $pgIsReady = Join-Path $pgBin 'pg_isready.exe'
  if (Test-Path $pgIsReady) {
    $readyDeadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $readyDeadline) {
      & $pgIsReady -h 127.0.0.1 -p 5432 -q
      if ($LASTEXITCODE -eq 0) { break }
      Start-Sleep -Milliseconds 500
    }
  }
  Write-Info 'PostgreSQL is ready on 127.0.0.1:5432.'
}

# 5. Ensure palito_dev DB exists, roles are bootstrapped, and migrations are applied
Write-Step 'Ensuring database, roles, and Prisma migrations are up to date'
$ensureDbScript = @'
import pg from 'pg';
const adminUrl = new URL(process.env.DATABASE_ADMIN_URL);
const dbName = process.env.POSTGRES_DB;
if (!dbName || !/^[a-zA-Z0-9_]+$/.test(dbName)) throw new Error('Invalid POSTGRES_DB');
adminUrl.pathname = '/postgres';
let client;
for (let attempt = 1; attempt <= 20; attempt++) {
  client = new pg.Client({ connectionString: adminUrl.toString(), connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    break;
  } catch (err) {
    await client.end().catch(() => {});
    const retryable = err?.code === '57P03' || err?.code === 'ECONNREFUSED' || /starting up/i.test(String(err?.message));
    if (!retryable || attempt === 20) throw err;
    await new Promise((r) => setTimeout(r, 1000));
  }
}
try {
  const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (!res.rowCount) {
    await client.query(`CREATE DATABASE ${pg.escapeIdentifier(dbName)}`);
    console.log(`Created database ${dbName}`);
  } else {
    console.log(`Database ${dbName} ready`);
  }
} finally {
  await client.end();
}
'@
& node --env-file=backend/.env --input-type=module -e $ensureDbScript
if ($LASTEXITCODE -ne 0) { throw 'Database check/creation failed.' }

& npm run db:bootstrap
if ($LASTEXITCODE -ne 0) { throw 'npm run db:bootstrap failed.' }

& npm run db:migrate
if ($LASTEXITCODE -ne 0) { throw 'npm run db:migrate failed.' }

# 6. Ensure backend is compiled (rebuild automatically if any source file is newer than dist/main.js)
$mainJsPath = Join-Path $RepoRoot 'backend\dist\main.js'
$workerJsPath = Join-Path $RepoRoot 'backend\dist\worker.js'
$needsBackendBuild = $Rebuild -or (-not (Test-Path $mainJsPath)) -or (-not (Test-Path $workerJsPath))
if (-not $needsBackendBuild) {
  $distTime = (Get-Item $mainJsPath).LastWriteTimeUtc
  $newerSrc = Get-ChildItem -Path (Join-Path $RepoRoot 'backend\src') -Recurse -File -Filter '*.ts' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTimeUtc -gt $distTime } |
    Select-Object -First 1
  if ($newerSrc) { $needsBackendBuild = $true }
}
if ($needsBackendBuild) {
  Write-Step 'Building backend (dist/main.js & dist/worker.js)'
  & npm run build:backend
  if ($LASTEXITCODE -ne 0) { throw 'npm run build:backend failed.' }
}

# 7. Start Firebase Auth Emulator on 127.0.0.1:9099
Write-Step 'Starting Firebase Auth Emulator (127.0.0.1:9099)'
if (Test-PortListening 9099) {
  Write-Info 'Firebase Auth Emulator is already running on port 9099.'
} else {
  $importFlag = ''
  if (Test-Path (Join-Path $RepoRoot 'backend\.firebase-local')) {
    $importFlag = '--import=backend/.firebase-local'
  }
  $cachedFirebaseJs = Find-FirebaseCliJs
  $globalFirebase = Get-Command 'firebase' -ErrorAction SilentlyContinue
  if ($cachedFirebaseJs) {
    Write-Info "Using cached firebase-tools directly (instant offline startup)."
    $fbCmd = "& node '$cachedFirebaseJs' emulators:start --config backend/firebase.json --project demo-palito --only auth $importFlag --export-on-exit=backend/.firebase-local"
  } elseif ($globalFirebase) {
    $fbCmd = "firebase emulators:start --config backend/firebase.json --project demo-palito --only auth $importFlag --export-on-exit=backend/.firebase-local"
  } else {
    Write-Info 'Downloading firebase-tools@15.36.0 via npm exec (first run may take 1-2 minutes)...'
    $fbCmd = "npm exec --yes --ignore-scripts --package firebase-tools@15.36.0 -- firebase emulators:start --config backend/firebase.json --project demo-palito --only auth $importFlag --export-on-exit=backend/.firebase-local"
  }
  Start-ServiceWindow 'Palito - Firebase Auth Emulator' $RepoRoot $fbCmd

  if (-not (Wait-Http200 'http://127.0.0.1:9099/emulator/v1/projects/demo-palito/verificationCodes' 120)) {
    throw 'Firebase Auth Emulator did not become ready on port 9099. Check the "Palito - Firebase Auth Emulator" window for details.'
  }
  Write-Info 'Firebase Auth Emulator is ready.'
}

# 8. Seed local sample accounts (idempotent; does not modify backend/.env)
Write-Step 'Ensuring local sample accounts exist in PostgreSQL & Auth Emulator'
$env:SEED_SYNTHETIC = 'true'
$env:LOCAL_SAMPLE_STAFF_PASSWORD = 'PalitoLocalStaff#2026'
try {
  Push-Location (Join-Path $RepoRoot 'backend')
  & node --env-file=.env dist/seed.js --local-sample
  if ($LASTEXITCODE -ne 0) { throw 'Local sample seed failed.' }
} finally {
  Pop-Location
  Remove-Item Env:SEED_SYNTHETIC -ErrorAction SilentlyContinue
  Remove-Item Env:LOCAL_SAMPLE_STAFF_PASSWORD -ErrorAction SilentlyContinue
}

# 9. Start Backend API (port 4000; 0.0.0.0 in local dev when mobile is enabled)
$apiHost = if ($LaunchMobile) { '0.0.0.0' } else { '127.0.0.1' }
Write-Step "Starting Palito Backend API (http://${apiHost}:4000)"
if (Test-PortListening 4000) {
  Write-Info 'Backend API is already listening on port 4000.'
} else {
  $apiCmd = "`$env:HOST = '$apiHost'; node --env-file-if-exists=.env dist/main.js"
  Start-ServiceWindow 'Palito - Backend API' (Join-Path $RepoRoot 'backend') $apiCmd
  if (-not (Wait-Http200 'http://127.0.0.1:4000/api/v1/health/ready' 90)) {
    throw 'Backend API did not pass /api/v1/health/ready in time.'
  }
  Write-Info 'Backend API is healthy and connected to PostgreSQL.'
}

# 10. Start Outbox Worker
Write-Step 'Starting Palito Outbox Worker'
$existingWorker = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match 'dist[\\/]worker\.js' }
if ($existingWorker) {
  Write-Info 'Outbox Worker is already running.'
} else {
  Start-ServiceWindow 'Palito - Outbox Worker' (Join-Path $RepoRoot 'backend') 'node --env-file-if-exists=.env dist/worker.js'
  Write-Info 'Outbox Worker started (5s poll).'
}

# 11. Start Next.js Web Frontend (http://localhost:3000)
Write-Step 'Starting Next.js Web Frontend (http://localhost:3000)'
if (Test-PortListening 3000) {
  Write-Info 'Next.js Web Frontend is already listening on port 3000.'
} else {
  $webStartCmd = 'npm run dev:web'
  if ($Fast) {
    $envRaw = Get-Content $webEnvPath -Raw
    if ($envRaw -match 'NEXT_PUBLIC_AUTH_EMULATOR=true') {
      Write-Info 'Note: --fast (next start) works with Free Email OTP and live Firebase; Firebase Auth Emulator requires dev mode.'
    }
    $buildIdPath = Join-Path $RepoRoot 'frontend\web\.next\BUILD_ID'
    $routesManifestPath = Join-Path $RepoRoot 'frontend\web\.next\routes-manifest.json'
    $hasApiRewrite = (Test-Path $routesManifestPath) -and ((Get-Content $routesManifestPath -Raw) -match '/api/v1/')
    if ($Rebuild -or -not (Test-Path $buildIdPath) -or -not $hasApiRewrite) {
      Write-Info 'Building Next.js production bundle for fast local navigation (--fast)...'
      $savedEnv = @{}
      foreach ($line in (Get-Content $webEnvPath)) {
        if ($line -match '^([A-Z0-9_]+)=(.*)$') {
          $k = $Matches[1]
          $savedEnv[$k] = [Environment]::GetEnvironmentVariable($k, 'Process')
          [Environment]::SetEnvironmentVariable($k, $Matches[2], 'Process')
        }
      }
      try {
        & npm run build:web
        if ($LASTEXITCODE -ne 0) { throw 'npm run build:web failed.' }
      } finally {
        foreach ($k in $savedEnv.Keys) {
          [Environment]::SetEnvironmentVariable($k, $savedEnv[$k], 'Process')
        }
      }
    }
    $webStartCmd = 'npm run start --workspace @palito/web'
    Write-Info 'Launching Next.js in fast precompiled mode (next start).'
  }
  Start-ServiceWindow 'Palito - Web Frontend' $RepoRoot $webStartCmd
  if (-not (Wait-Http200 'http://localhost:3000/identity' 120)) {
    throw 'Next.js Web Frontend did not respond on http://localhost:3000/identity in time.'
  }
  if (-not $Fast) {
    Write-Info 'Pre-warming core web routes so tab switches are instant...'
    foreach ($route in @('/care', '/finance', '/inbox', '/operations', '/profile', '/identity/staff')) {
      try { Invoke-WebRequest -Uri "http://localhost:3000$route" -UseBasicParsing -TimeoutSec 20 | Out-Null } catch { }
    }
  }
  Write-Info 'Next.js Web Frontend is ready.'
}

# 12. Start Expo Mobile Metro (port 8081) by default (skip with --no-mobile)
if ($LaunchMobile) {
  Write-Step "Starting Expo Mobile Metro (exp://${lanIp}:8081)"
  if (Test-PortListening 8081) {
    Write-Info 'Expo Metro is already listening on port 8081.'
  } else {
    $expoCmd = "`$env:BROWSER = 'none'; `$env:REACT_NATIVE_PACKAGER_HOSTNAME = '$lanIp'; npx expo start --host lan --port 8081"
    Start-ServiceWindow 'Palito - Expo Mobile' (Join-Path $RepoRoot 'frontend\mobile') $expoCmd
    if (Wait-Http200 'http://localhost:8081/status' 45) {
      Write-Info "Expo Metro is ready (exp://${lanIp}:8081)."
    } else {
      Write-Info 'Expo Metro launched in its own window (still warming up Metro bundler).'
    }
  }
}

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host '   ALL PALITO LIVE SERVICES ARE RUNNING!' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green
Write-Host '  Web App         : http://localhost:3000'
Write-Host '  Staff Sign-In   : http://localhost:3000/identity/staff'
Write-Host '  Backend API     : http://127.0.0.1:4000/api/v1/health/ready'
if ($LaunchMobile) {
  Write-Host "  Mobile API LAN  : http://${lanIp}:4000/api/v1/health/ready"
  Write-Host "  Expo Mobile     : exp://${lanIp}:8081 (open Expo Go & scan QR in Expo window)"
}
Write-Host '  OpenAPI JSON    : http://127.0.0.1:4000/api/openapi.json'
Write-Host '  OTP Codes URL   : http://127.0.0.1:9099/emulator/v1/projects/demo-palito/verificationCodes'
Write-Host '  PostgreSQL 18.7 : 127.0.0.1:5432 (db: palito_dev)'
Write-Host ''
Write-Host '  Local Accounts (Staff password: PalitoLocalStaff#2026):' -ForegroundColor Yellow
Write-Host '    Farmer 1      : +8801714829310  (Md. Karim Uddin - Shapla Dairy Farm)'
Write-Host '    Farmer 2      : +8801827641950  (Abdul Malek - Doyel Agro Farm)'
Write-Host '    Veterinarian  : vet@palito.example      (Dr. Raisa Rahman - Palito Vet Clinic)'
Write-Host '    Bank Staff    : bank@palito.example     (Tanvir Ahmed - Krishi Unnayan Bank)'
Write-Host '    Insurer Staff : insurer@palito.example  (Mahmudul Hasan - Sabuj Livestock Insurance)'
Write-Host '    Administrator : admin@palito.example    (Rafiuzzaman Chowdhury - Palito Operations)'
Write-Host ''
Write-Host '  To stop everything cleanly, double-click: stop-palito.bat' -ForegroundColor Cyan
Write-Host ''

if (-not $NoBrowser) {
  Start-Process 'http://localhost:3000/identity' | Out-Null
}

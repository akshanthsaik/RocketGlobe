param(
    [string]$DatabaseUrl = "",
    [switch]$SkipTypeCheck,
    [switch]$SkipBackendMigrate,
    # A local test build: no signing key needed, no updater signature or
    # latest.json. Never publish its installer: installs could not update.
    [switch]$Unsigned
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

# Read here rather than passed on the command line: `bun run` expands
# "$env:DATABASE_URL" with its own shell, not PowerShell's.
if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    $DatabaseUrl = $env:DATABASE_URL
}

# Windows PowerShell 5.1's UTF8 encoding writes a byte-order mark, which turns
# the first key into "﻿DATABASE_URL" and pydantic silently ignores it.
function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    [System.IO.File]::WriteAllText($Path, $Content, (New-Object System.Text.UTF8Encoding $false))
}

function Require-Command {
    param([string]$Name)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command not found in PATH: $Name"
    }
}

function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

# $ErrorActionPreference = "Stop" only catches PowerShell-level terminating
# errors; it does not stop the script when a native command (bun, pip,
# python) exits non-zero. Call this right after any such command so a real
# build failure can't be silently swallowed and reported as success.
function Assert-LastExitCode {
    param([string]$Description)
    if ($LASTEXITCODE -ne 0) {
        throw "$Description failed with exit code $LASTEXITCODE"
    }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$backendRoot = Join-Path $repoRoot "backend"
$venvPython = Join-Path $backendRoot "venv\Scripts\python.exe"
$backendEnvPath = Join-Path $backendRoot ".env"
$frontendEnvPath = Join-Path $repoRoot ".env"

Require-Command "python"
Require-Command "bun"
Require-Command "cargo"

$releaseRepo = "akshanthsaik/RocketGlobe"
$version = (Get-Content (Join-Path $repoRoot "package.json") -Raw | ConvertFrom-Json).version

# Checked before the long build, which would otherwise fail at the very end.
if (-not $Unsigned) {
    Write-Step "Checking updater signing setup"
    if ([string]::IsNullOrWhiteSpace($env:TAURI_SIGNING_PRIVATE_KEY)) {
        throw "TAURI_SIGNING_PRIVATE_KEY is not set. Set it to the updater private key (its contents or its path), and set TAURI_SIGNING_PRIVATE_KEY_PASSWORD too if the key has a password. For a local test build without signing, pass -Unsigned. See 'Auto-update' in docs/DEVELOPMENT.md."
    }
}

Write-Step "Writing backend env file"

$backendEnvContent = @"
LL2_BASE_URL=https://ll.thespacedevs.com/2.3.0
LL2_MIN_REQUEST_INTERVAL=2.0
LL2_BASE_BACKOFF=1.0
LL2_MAX_BACKOFF=60.0
LL2_MAX_RETRIES=8
LL2_MAX_WAIT_SECONDS=120
LL2_MAX_REQUEST_DURATION=300
LL2_SYNC_PAGE_LIMIT=100
LL2_LAUNCHES_MIN_REQUEST_INTERVAL=2.5
LL2_LAUNCHES_MAX_RETRIES=20
LL2_LAUNCHES_MAX_WAIT_SECONDS=300
LL2_LAUNCHES_MAX_REQUEST_DURATION=1800
LL2_STATIC_RESOURCES_MIN_INTERVAL=604800
LL2_EXISTING_DATA_LOOKBACK_HOURS=24
LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT=true
API_HOST=127.0.0.1
API_PORT=8000
"@

if (-not [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    $backendEnvContent = "DATABASE_URL=$DatabaseUrl`n" + $backendEnvContent
}

Write-Utf8NoBom $backendEnvPath $backendEnvContent

Write-Step "Writing frontend env file"
# No Cesium Ion token: the globe draws country outlines over a flat ground
# rather than streaming imagery tiles, so a release needs no map credentials.
$frontendEnvContent = @"
VITE_API_BASE_URL=http://127.0.0.1:8000/api
"@
Write-Utf8NoBom $frontendEnvPath $frontendEnvContent

if (-not (Test-Path $venvPython)) {
    Write-Step "Creating backend virtualenv"
    Push-Location $backendRoot
    python -m venv venv
    Assert-LastExitCode "python -m venv venv"
    Pop-Location
}

Write-Step "Installing backend dependencies"
& $venvPython -m pip install --upgrade pip
Assert-LastExitCode "pip install --upgrade pip"
& $venvPython -m pip install -r (Join-Path $backendRoot "requirements.txt")
Assert-LastExitCode "pip install -r requirements.txt"

if (-not $SkipBackendMigrate) {
    Write-Step "Migrating backend schema"
    Push-Location $backendRoot
    & $venvPython -c "from app.db.migrate import run_migrations; run_migrations()"
    Assert-LastExitCode "run_migrations()"
    Pop-Location
}

Write-Step "Installing frontend dependencies"
Push-Location $repoRoot
bun install --frozen-lockfile
Assert-LastExitCode "bun install"

if (-not $SkipTypeCheck) {
    Write-Step "Running TypeScript checks"
    bun run check
    Assert-LastExitCode "bun run check"
}

Write-Step "Building backend executable"
& (Join-Path $backendRoot "tools\build_backend_exe.ps1") -Force

# Signed updater artifacts only here, so a local `tauri build` works without
# the private key. NSIS only: one installer type means one update path, and an
# MSI install updated by the NSIS installer would leave two copies behind.
Write-Step "Building Tauri bundle"
if ($Unsigned) {
    bun run tauri build
} else {
    bun run tauri build --config src-tauri/tauri.release.conf.json
}
Assert-LastExitCode "bun run tauri build"
Pop-Location

$bundleDir = Join-Path $repoRoot "src-tauri\target\release\bundle"
$nsisDir = Join-Path $bundleDir "nsis"

if ($Unsigned) {
    Write-Step "Build complete (unsigned, for local testing only)"
    Write-Host "Installer: $nsisDir" -ForegroundColor Green
    Write-Host "Not for publishing: an unsigned install can never auto-update." -ForegroundColor Yellow
    exit 0
}

Write-Step "Writing updater manifest"
$installers = @(Get-ChildItem -Path $nsisDir -Filter "*_${version}_*-setup.exe")
if ($installers.Count -ne 1) {
    throw "Expected one NSIS installer for $version in $nsisDir, found $($installers.Count)"
}
$installer = $installers[0]
$signaturePath = "$($installer.FullName).sig"
if (-not (Test-Path $signaturePath)) {
    throw "Updater signature not found at $signaturePath (is bundle.createUpdaterArtifacts on?)"
}

$tag = "v$version"
# The updater wants the .sig file's contents, not a path or URL to it.
$manifest = [ordered]@{
    version   = $version
    notes     = ""
    pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    platforms = [ordered]@{
        "windows-x86_64" = [ordered]@{
            signature = ([System.IO.File]::ReadAllText($signaturePath)).Trim()
            url       = "https://github.com/$releaseRepo/releases/download/$tag/$($installer.Name)"
        }
    }
}
$manifestPath = Join-Path $nsisDir "latest.json"
Write-Utf8NoBom $manifestPath ($manifest | ConvertTo-Json -Depth 5)

Write-Step "Build complete"
Write-Host "Artifacts: $bundleDir" -ForegroundColor Green
Write-Host ""
Write-Host "Create GitHub release tag $tag and upload:" -ForegroundColor Green
Write-Host "  $($installer.FullName)"
Write-Host "  $manifestPath"

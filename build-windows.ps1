# ==============================================================================
# Clipxton — Windows x64 Production Release Build Script
# ==============================================================================

param (
    [switch]$SkipTests = $false,
    [switch]$PackOnly = $false
)

$ErrorActionPreference = 'Stop'
$sw = [System.Diagnostics.Stopwatch]::StartNew()

Write-Host '==========================================================' -ForegroundColor Cyan
Write-Host '     CLIPXTON — WINDOWS X64 PRODUCTION BUILD PIPELINE     ' -ForegroundColor Yellow
Write-Host '==========================================================' -ForegroundColor Cyan

$rootDir = $PSScriptRoot
$venvPython = Join-Path $rootDir '.venv\Scripts\python.exe'
$uiDir = Join-Path $rootDir 'src\App.UI'
$distDir = Join-Path $rootDir 'dist'
$buildDir = Join-Path $rootDir 'build'

# STEP 1: Pre-flight Environment Checks
Write-Host "`n[1/6] Verifying Build Environment Prerequisites..." -ForegroundColor Cyan

if (-not (Test-Path $venvPython)) {
    Write-Error "Python virtual environment not found at $venvPython. Please run .\tools\setup_env.ps1 first."
}
$pyVer = & $venvPython --version
Write-Host "  Found Python: $pyVer" -ForegroundColor Gray

$nodeVer = & node --version
$npmVer = & npm --version
Write-Host "  Found Node: $nodeVer, npm: $npmVer" -ForegroundColor Gray

$ffmpegBin = Join-Path $rootDir 'bin\ffmpeg\ffmpeg.exe'
if (-not (Test-Path $ffmpegBin)) {
    Write-Host '  Downloading FFmpeg binaries...' -ForegroundColor Yellow
    & powershell -ExecutionPolicy Bypass -File (Join-Path $rootDir 'tools\download_ffmpeg.ps1')
}
Write-Host "  Found FFmpeg: $ffmpegBin" -ForegroundColor Gray

# STEP 2: Run Full Automated Test Suite
if (-not $SkipTests) {
    Write-Host "`n[2/6] Running Automated Test Battery..." -ForegroundColor Cyan

    Write-Host '  Running UI contracts, Offline and Online licensing tests...' -ForegroundColor Gray
    Push-Location $uiDir
    try {
        & npm test
        if ($LASTEXITCODE -ne 0) { throw "UI / licensing tests failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }

    Write-Host '  Running Python pipeline and worker pytest suite...' -ForegroundColor Gray
    $pytestBin = Join-Path $rootDir '.venv\Scripts\pytest.exe'
    & $pytestBin
    if ($LASTEXITCODE -ne 0) { throw "Pytest test suite failed with exit code $LASTEXITCODE" }

    Write-Host '  All test suites passed cleanly!' -ForegroundColor Green
} else {
    Write-Host "`n[2/6] Skipping test suites (-SkipTests specified)..." -ForegroundColor Yellow
}

# STEP 3: Compile Python Worker with PyInstaller
Write-Host "`n[3/6] Compiling Python Background Worker with PyInstaller..." -ForegroundColor Cyan

$buildWorkerScript = Join-Path $rootDir 'tools\build_worker.py'
& $venvPython $buildWorkerScript
if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller compilation failed with exit code $LASTEXITCODE"
}

$workerExe = Join-Path $buildDir 'worker\worker_server.exe'
if (-not (Test-Path $workerExe)) {
    throw "Compiled worker executable not found at $workerExe"
}
Write-Host "  Worker compiled successfully: $workerExe" -ForegroundColor Green

# STEP 4: Package Electron Application (electron-builder)
Write-Host "`n[4/6] Packaging Electron Desktop Application..." -ForegroundColor Cyan

Push-Location $uiDir
try {
    if ($PackOnly) {
        Write-Host '  Running unpacked directory build (electron-builder --dir)...' -ForegroundColor Gray
        & npm run pack
    } else {
        Write-Host '  Building Standalone Portable Application (electron-builder --win portable)...' -ForegroundColor Gray
        & npm run dist
    }
    if ($LASTEXITCODE -ne 0) {
        throw "electron-builder failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

# STEP 5: Generate OTA Manifest and UI Patch
Write-Host "`n[5/6] Generating OTA Update Manifest and UI Patch..." -ForegroundColor Cyan

node tools/create_ui_patch.js
if ($LASTEXITCODE -ne 0) {
    Write-Host "  UI patch zip creation failed (non-fatal)." -ForegroundColor Yellow
} else {
    Write-Host "  UI patch zip written to dist/" -ForegroundColor Green
}

node tools/generate_ota_manifest.js
if ($LASTEXITCODE -ne 0) {
    Write-Host "  OTA manifest generation failed (non-fatal for local builds)." -ForegroundColor Yellow
} else {
    Write-Host "  OTA manifest written to dist/ota-manifest.json" -ForegroundColor Green
}

# STEP 6: Verify Artifacts and Generate Manifest
Write-Host "`n[6/6] Verifying Release Artifacts..." -ForegroundColor Cyan

$artifacts = @()

$packageJsonPath = Join-Path $uiDir 'package.json'
$packageJson = Get-Content $packageJsonPath -Raw | ConvertFrom-Json
$appVersion = $packageJson.version

if ($PackOnly) {
    $unpackedExe = Join-Path $distDir 'win-unpacked\Clipxton.exe'
    if (Test-Path $unpackedExe) {
        $artifacts += Get-Item $unpackedExe
    }
} else {
    $portableExe = Join-Path $distDir "Clipxton-$appVersion-Portable.exe"
    if (Test-Path $portableExe) { $artifacts += Get-Item $portableExe }
    $uiPatchZip = Join-Path $distDir "Clipxton-$appVersion-ui-patch.zip"
    if (Test-Path $uiPatchZip) { $artifacts += Get-Item $uiPatchZip }

    $latestYml = Join-Path $distDir 'latest.yml'
    & node tools/generate_latest_yml.js
    if (Test-Path $latestYml) {
        Write-Host "  Generated portable updater metadata: $latestYml" -ForegroundColor Gray
    }
}

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host '                RELEASE ARTIFACTS READY                   ' -ForegroundColor Green
Write-Host '==========================================================' -ForegroundColor Green

$checksumFile = Join-Path $distDir 'SHA256SUMS.txt'
$checksumLines = @()

foreach ($art in $artifacts) {
    $sizeMb = [Math]::Round($art.Length / 1MB, 2)
    $hash = (Get-FileHash -Path $art.FullName -Algorithm SHA256).Hash
    Write-Host "Artifact: $($art.Name)" -ForegroundColor Yellow
    Write-Host "  Path:     $($art.FullName)" -ForegroundColor Gray
    Write-Host "  Size:     $sizeMb MB" -ForegroundColor Gray
    Write-Host "  SHA-256:  $hash" -ForegroundColor Gray
    $checksumLines += "$hash  $($art.Name)"
}

Set-Content -Path $checksumFile -Value ($checksumLines -join "`r`n") -Encoding utf8
Write-Host "`nChecksum manifest written to: $checksumFile" -ForegroundColor Cyan

$sw.Stop()
$totalSec = [Math]::Round($sw.Elapsed.TotalSeconds, 1)
Write-Host "`nBuild completed successfully in $totalSec seconds!" -ForegroundColor Green

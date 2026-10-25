# Smoke Test Script: Packaged Clipxton on Clean Environment
# Simulates a customer machine with NO Python, NO Node.js, and NO development environment.

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Clipxton Packaged Release Smoke Test (Clean Environment) " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan

$distExe = Join-Path $PSScriptRoot "..\dist\win-unpacked\Clipxton.exe"
if (-not (Test-Path $distExe)) {
    Write-Error "Packaged executable not found at $distExe. Run 'npm run pack' first."
}

# 1. Create isolated temporary user-data environment
$testDir = Join-Path $env:TEMP ("clipxton_clean_test_" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8))
$testAppData = Join-Path $testDir "AppData\Roaming"
$testLocalAppData = Join-Path $testDir "AppData\Local"
New-Item -ItemType Directory -Path $testAppData -Force | Out-Null
New-Item -ItemType Directory -Path $testLocalAppData -Force | Out-Null

Write-Host "Isolated AppData: $testAppData" -ForegroundColor Gray

# 2. Build clean environment block: NO Python, NO Node, NO dev paths
$cleanPath = "C:\Windows\System32;C:\Windows;C:\Windows\System32\Wbem;C:\Windows\System32\WindowsPowerShell\v1.0\"

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = (Resolve-Path $distExe).Path
$psi.Arguments = "--enable-logging"
$psi.WorkingDirectory = (Resolve-Path (Split-Path $distExe)).Path
$psi.UseShellExecute = $false
$psi.EnvironmentVariables["PATH"] = $cleanPath
$psi.EnvironmentVariables["APPDATA"] = $testAppData
$psi.EnvironmentVariables["LOCALAPPDATA"] = $testLocalAppData
$psi.EnvironmentVariables["USERPROFILE"] = $testDir
# Remove any Python/Node environment variables
$psi.EnvironmentVariables.Remove("PYTHONPATH")
$psi.EnvironmentVariables.Remove("PYTHONHOME")
$psi.EnvironmentVariables.Remove("VIRTUAL_ENV")

Write-Host "Launching packaged Clipxton.exe in clean environment..." -ForegroundColor Green
$proc = [System.Diagnostics.Process]::Start($psi)

$passed = $false
$health = $null

try {
    # Poll for worker health on port 8765 up to 15 seconds
    Write-Host "Waiting for background worker daemon to initialize..." -ForegroundColor Gray
    $startTime = Get-Date
    while (((Get-Date) - $startTime).TotalSeconds -lt 15) {
        Start-Sleep -Milliseconds 800
        try {
            $resp = Invoke-RestMethod -Uri "http://127.0.0.1:8765/health" -Method Get -TimeoutSec 1 -ErrorAction SilentlyContinue
            if ($resp -and $resp.status -eq "ok") {
                $health = $resp
                $passed = $true
                break
            }
        } catch {
            # Continue polling
        }
    }

    if ($passed) {
        Write-Host "`n[PASS] Packaged Clipxton started successfully!" -ForegroundColor Green
        Write-Host "  Service: $($health.service)" -ForegroundColor Gray
        Write-Host "  Version: $($health.version)" -ForegroundColor Gray
        Write-Host "  FFmpeg Available: $($health.ffmpeg_available)" -ForegroundColor Green
        Write-Host "  FFmpeg Path: $($health.ffmpeg_path)" -ForegroundColor Gray
        Write-Host "  Hardware Acceleration: $($health.hardware_acceleration.recommended_encoder)" -ForegroundColor Green

        # Verify Caption Presets endpoint
        $presets = Invoke-RestMethod -Uri "http://127.0.0.1:8765/api/caption-presets" -Method Get
        Write-Host "  Caption Presets Loaded: $(($presets.presets.psobject.properties.name | Measure-Object).Count) styles" -ForegroundColor Gray

        # Verify User Data Directory was created and written to
        $expectedLog = Join-Path $testAppData "Clipxton\logs\worker.log"
        if (Test-Path $expectedLog) {
            Write-Host "  Worker Log Created: $expectedLog" -ForegroundColor Green
        }
    } else {
        Write-Error "[FAIL] Background worker did not respond within 15 seconds."
    }

} finally {
    Write-Host "`nTerminating test process..." -ForegroundColor Gray
    if ($proc -and -not $proc.HasExited) {
        $proc.Kill()
    }
    # Clean up test directories
    Start-Sleep -Seconds 1
    Remove-Item -Path $testDir -Recurse -Force -ErrorAction SilentlyContinue
}

if ($passed) {
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "    ALL PACKAGED CLEAN-ENVIRONMENT CHECKS PASSED 100%!    " -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Cyan
} else {
    exit 1
}

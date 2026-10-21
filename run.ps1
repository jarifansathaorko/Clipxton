# AI Clipper Launcher Script

$ErrorActionPreference = "Stop"
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "     AI CLIPPER — DESKTOP APPLICATION         " -ForegroundColor Yellow
Write-Host "==============================================" -ForegroundColor Cyan

# 1. Check Python virtual environment
if (-not (Test-Path ".\.venv\Scripts\python.exe")) {
    Write-Host "Setting up Python virtual environment..." -ForegroundColor Yellow
    powershell -ExecutionPolicy Bypass -File .\tools\setup_env.ps1
}

# 2. Check FFmpeg binary
if (-not (Test-Path ".\bin\ffmpeg\ffmpeg.exe")) {
    Write-Host "Downloading bundled FFmpeg release..." -ForegroundColor Yellow
    powershell -ExecutionPolicy Bypass -File .\tools\download_ffmpeg.ps1
}

# 3. Verify worker status or start worker
try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:8765/health" -Method Get -TimeoutSec 2 -ErrorAction SilentlyContinue
    if ($health -and $health.status -eq "ok") {
        Write-Host "Background worker is active on port 8765." -ForegroundColor Green
    }
} catch {
    Write-Host "Launching background worker daemon..." -ForegroundColor Yellow
    Start-Process -FilePath ".\.venv\Scripts\python.exe" -ArgumentList "src\App.Worker\worker_server.py 8765" -WindowStyle Hidden
    Start-Sleep -Seconds 2
}

# 4. Launch Electron Desktop UI
Write-Host "Starting AI Clipper UI..." -ForegroundColor Green
Push-Location "src\App.UI"
npm start
Pop-Location

# Environment Setup Script for AI Clipper

$ErrorActionPreference = "Stop"
Write-Host "Setting up AI Clipper Environment..." -ForegroundColor Cyan

# 1. Create Python virtual environment if not present
if (-not (Test-Path ".venv\Scripts\python.exe")) {
    Write-Host "Creating Python virtual environment (.venv)..."
    python -m venv .venv
}

# 2. Upgrade pip and install worker dependencies
Write-Host "Installing Python ML & processing dependencies..."
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\pip.exe install faster-whisper requests pydantic pytest

# 3. Download FFmpeg if needed
if (-not (Test-Path "bin\ffmpeg\ffmpeg.exe")) {
    powershell -ExecutionPolicy Bypass -File .\tools\download_ffmpeg.ps1
}

# 4. Install Node / Electron dependencies
Write-Host "Installing Desktop UI dependencies..."
Push-Location "src\App.UI"
npm install
Pop-Location

Write-Host "Setup completed successfully! Run .\run.ps1 or .\start.bat to launch." -ForegroundColor Green

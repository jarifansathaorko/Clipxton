@echo off
echo Starting AI Clipper Application...

REM Check if Python venv exists
if not exist ".venv\Scripts\python.exe" (
    echo Python virtual environment not found. Setting up environment...
    powershell -ExecutionPolicy Bypass -File .\tools\setup_env.ps1
)

REM Check if FFmpeg exists
if not exist "bin\ffmpeg\ffmpeg.exe" (
    echo Downloading FFmpeg essentials...
    powershell -ExecutionPolicy Bypass -File .\tools\download_ffmpeg.ps1
)

REM Launch Electron Desktop UI (Worker is auto-managed)
echo Launching AI Clipper Desktop UI...
cd src\App.UI
call npm start

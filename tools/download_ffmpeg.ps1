param(
    [string]$TargetDir = "$PSScriptRoot\..\bin\ffmpeg"
)

$ErrorActionPreference = "Stop"

$FfmpegUrl = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
$ZipPath = Join-Path $env:TEMP "ffmpeg-release-essentials.zip"
$ExtractPath = Join-Path $env:TEMP "ffmpeg_extract"

Write-Host "Downloading FFmpeg from $FfmpegUrl..."
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $FfmpegUrl -OutFile $ZipPath -UseBasicParsing

Write-Host "Extracting to temporary folder..."
if (Test-Path $ExtractPath) { Remove-Item -Recurse -Force $ExtractPath }
Expand-Archive -Path $ZipPath -DestinationPath $ExtractPath -Force

$BinFolder = Get-ChildItem -Path $ExtractPath -Recurse | Where-Object { $_.PSIsContainer -and $_.Name -eq "bin" } | Select-Object -First 1

if (-not $BinFolder) {
    throw "Could not locate bin directory in extracted FFmpeg package."
}

if (-not (Test-Path $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

Write-Host "Copying binaries to $TargetDir..."
Copy-Item -Path (Join-Path $BinFolder.FullName "*") -Destination $TargetDir -Force

# Clean up temporary archive
Remove-Item -Force $ZipPath -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $ExtractPath -ErrorAction SilentlyContinue

$FfmpegExe = Join-Path $TargetDir "ffmpeg.exe"
if (Test-Path $FfmpegExe) {
    Write-Host "FFmpeg successfully installed at: $FfmpegExe"
    & $FfmpegExe -version | Select-Object -First 1
} else {
    throw "FFmpeg installation failed: ffmpeg.exe not found in $TargetDir"
}

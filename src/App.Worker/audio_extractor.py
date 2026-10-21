"""
Audio Extractor Module for AI Clipper.
Extracts 16kHz mono PCM WAV from input media for Whisper speech recognition.
"""

import os
import sys
import subprocess
from typing import Callable, Optional

worker_dir = os.path.dirname(__file__)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)
from media_probe import find_binary

def extract_audio(
    video_path: str,
    output_wav_path: Optional[str] = None,
    progress_callback: Optional[Callable[[float, str], None]] = None
) -> str:
    """
    Extracts 16kHz mono WAV from video.
    Returns the path to the extracted WAV file.
    """
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Source video not found: {video_path}")

    if not output_wav_path:
        base, _ = os.path.splitext(video_path)
        output_wav_path = f"{base}_audio_16k.wav"

    ffmpeg_bin = find_binary("ffmpeg")

    if progress_callback:
        progress_callback(10.0, "Extracting audio track from video...")

    # -vn: disable video
    # -acodec pcm_s16le: 16-bit uncompressed PCM
    # -ar 16000: 16kHz sample rate (optimal for Whisper)
    # -ac 1: mono channel
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i", video_path,
        "-vn",
        "-acodec", "pcm_s16le",
        "-ar", "16000",
        "-ac", "1",
        output_wav_path
    ]

    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

    process = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        startupinfo=startupinfo,
        check=False
    )

    if process.returncode != 0 or not os.path.exists(output_wav_path):
        err_msg = process.stderr.strip() or "Unknown FFmpeg error"
        raise RuntimeError(f"ERR_AUDIO_EXTRACT: Failed to extract audio: {err_msg}")

    if progress_callback:
        progress_callback(100.0, "Audio extracted successfully.")

    return output_wav_path

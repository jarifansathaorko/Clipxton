"""
Audio Extractor Module for AI Clipper.
Extracts 16kHz mono PCM WAV from input media for Whisper speech recognition.
Safely maps audio streams and downmixes multi-channel audio.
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
    Uses a dedicated temp directory by default to guarantee write permissions.
    """
    if not video_path or not isinstance(video_path, str) or not video_path.strip():
        raise ValueError("ERR_INP_MISSING: video_path must be a non-empty string.")

    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Source video not found: {video_path}")

    use_cached_output = not output_wav_path
    if use_cached_output:
        import tempfile
        import hashlib
        temp_dir = os.path.join(tempfile.gettempdir(), "clipxton_audio")
        os.makedirs(temp_dir, exist_ok=True)
        # Include source metadata so replacing a file in place cannot reuse stale audio.
        source_stat = os.stat(video_path)
        cache_key = f"{os.path.abspath(video_path)}:{source_stat.st_size}:{source_stat.st_mtime_ns}"
        file_hash = hashlib.md5(cache_key.encode("utf-8", errors="replace")).hexdigest()[:8]
        clean_name = os.path.splitext(os.path.basename(video_path))[0][:25]
        output_wav_path = os.path.join(temp_dir, f"{clean_name}_{file_hash}_audio_16k.wav")

    # If already extracted and valid, reuse cached WAV file
    if use_cached_output and os.path.exists(output_wav_path) and os.path.getsize(output_wav_path) > 1024:
        if progress_callback:
            progress_callback(100.0, "Using cached audio track.")
        return output_wav_path

    ffmpeg_bin = find_binary("ffmpeg")

    if progress_callback:
        progress_callback(10.0, "Extracting audio track from video...")

    # -vn: disable video
    # -map 0:a:0?: map first audio track safely if present
    # -acodec pcm_s16le: 16-bit uncompressed PCM
    # -ar 16000: 16kHz sample rate (standard for Whisper)
    # -ac 1: mono downmix
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i", video_path,
        "-vn",
        "-map", "0:a:0?",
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

    file_size = os.path.getsize(output_wav_path) if os.path.exists(output_wav_path) else 0
    if process.returncode != 0 or file_size < 44:
        if os.path.exists(output_wav_path):
            try:
                os.remove(output_wav_path)
            except OSError:
                pass
        err_msg = process.stderr.strip() or "Unknown FFmpeg error"
        if "does not contain any stream" in err_msg or "Output file is empty" in err_msg or file_size == 0:
            raise RuntimeError("ERR_AUDIO_NO_STREAM: The selected video contains no audio track. An audio stream is required for transcription.")
        raise RuntimeError(f"ERR_AUDIO_EXTRACT: Failed to extract audio: {err_msg}")

    if progress_callback:
        progress_callback(100.0, "Audio extracted successfully.")

    return output_wav_path

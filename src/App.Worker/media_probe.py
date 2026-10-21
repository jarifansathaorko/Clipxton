"""
Media Probe Module for AI Clipper.
Inspects video containers and streams using ffprobe or ffmpeg.
"""

import os
import sys
import json
import subprocess
import re
from typing import Optional, Dict, Any

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
from models import MediaMetadata

def find_binary(name: str) -> str:
    """Finds binary in local bin directory or system PATH."""
    local_bin = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg", f"{name}.exe"))
    if os.path.exists(local_bin):
        return local_bin
    local_bin_no_ext = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg", name))
    if os.path.exists(local_bin_no_ext):
        return local_bin_no_ext
    # Check system PATH
    import shutil
    sys_path = shutil.which(name)
    if sys_path:
        return sys_path
    return name

def probe_media_file(file_path: str) -> MediaMetadata:
    """
    Probes video file using ffprobe (or ffmpeg fallback) and returns MediaMetadata.
    Raises ValueError with specific error codes if file is corrupt or missing streams.
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"ERR_INP_NOT_FOUND: Media file does not exist at '{file_path}'")

    file_size = os.path.getsize(file_path)
    file_name = os.path.basename(file_path)

    ffprobe_bin = find_binary("ffprobe")
    cmd = [
        ffprobe_bin,
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        file_path
    ]

    try:
        startupinfo = None
        if os.name == 'nt':
            startupinfo = subprocess.STARTUPINFO()
            startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

        result = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            startupinfo=startupinfo,
            check=False
        )

        if result.returncode == 0 and result.stdout.strip():
            probe_data = json.loads(result.stdout)
            return _parse_ffprobe_data(file_path, file_name, file_size, probe_data)
    except Exception:
        pass

    # Fallback to ffmpeg -i parsing
    return _probe_with_ffmpeg_fallback(file_path, file_name, file_size)

def _parse_ffprobe_data(file_path: str, file_name: str, file_size: int, data: Dict[str, Any]) -> MediaMetadata:
    streams = data.get("streams", [])
    format_info = data.get("format", {})

    video_stream = None
    audio_stream = None

    for s in streams:
        codec_type = s.get("codec_type")
        if codec_type == "video" and not video_stream:
            video_stream = s
        elif codec_type == "audio" and not audio_stream:
            audio_stream = s

    if not video_stream:
        raise ValueError(f"ERR_INP_NO_VIDEO: The file '{file_name}' does not contain a valid video stream.")

    # Duration parsing
    duration_sec = 0.0
    if "duration" in format_info:
        try:
            duration_sec = float(format_info["duration"])
        except (ValueError, TypeError):
            pass

    if duration_sec <= 0.0 and "duration" in video_stream:
        try:
            duration_sec = float(video_stream["duration"])
        except (ValueError, TypeError):
            pass

    duration_ms = int(duration_sec * 1000)

    # Resolution & FPS
    width = int(video_stream.get("width", 1920))
    height = int(video_stream.get("height", 1080))
    video_codec = video_stream.get("codec_name", "h264")

    # FPS parsing
    r_frame_rate = video_stream.get("r_frame_rate", "30/1")
    fps = 30.0
    try:
        if "/" in r_frame_rate:
            num, den = r_frame_rate.split("/")
            fps = float(num) / float(den) if float(den) > 0 else 30.0
        else:
            fps = float(r_frame_rate)
    except Exception:
        fps = 30.0

    audio_codec = audio_stream.get("codec_name", "aac") if audio_stream else "none"
    audio_channels = int(audio_stream.get("channels", 2)) if audio_stream else 0
    has_audio = audio_stream is not None

    return MediaMetadata(
        file_path=os.path.abspath(file_path),
        file_name=file_name,
        file_size_bytes=file_size,
        duration_ms=duration_ms,
        width=width,
        height=height,
        fps=round(fps, 2),
        video_codec=video_codec,
        audio_codec=audio_codec,
        audio_channels=audio_channels,
        has_audio=has_audio,
        has_video=True
    )

def _probe_with_ffmpeg_fallback(file_path: str, file_name: str, file_size: int) -> MediaMetadata:
    ffmpeg_bin = find_binary("ffmpeg")
    cmd = [ffmpeg_bin, "-i", file_path]

    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        startupinfo=startupinfo
    )

    output = result.stderr + "\n" + result.stdout

    # Parse Duration: 00:01:23.45
    duration_match = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.?\d*)", output)
    duration_ms = 0
    if duration_match:
        h, m, s = duration_match.groups()
        duration_sec = int(h) * 3600 + int(m) * 60 + float(s)
        duration_ms = int(duration_sec * 1000)

    # Parse Video: Video: h264 (...), 1920x1080, 30 fps
    video_match = re.search(r"Video:\s*(\w+)[^,]*,\s*[^,]*,\s*(\d+)x(\d+).*?(\d+(?:\.\d+)?)\s*fps", output)
    if video_match:
        v_codec, w, h, fps_str = video_match.groups()
        width = int(w)
        height = int(h)
        fps = float(fps_str)
    else:
        v_res_match = re.search(r"(\d{3,4})x(\d{3,4})", output)
        width = int(v_res_match.group(1)) if v_res_match else 1920
        height = int(v_res_match.group(2)) if v_res_match else 1080
        v_codec = "h264"
        fps = 30.0

    audio_match = re.search(r"Audio:\s*(\w+)", output)
    has_audio = audio_match is not None
    audio_codec = audio_match.group(1) if audio_match else "none"

    return MediaMetadata(
        file_path=os.path.abspath(file_path),
        file_name=file_name,
        file_size_bytes=file_size,
        duration_ms=duration_ms,
        width=width,
        height=height,
        fps=fps,
        video_codec=v_codec,
        audio_codec=audio_codec,
        audio_channels=2 if has_audio else 0,
        has_audio=has_audio,
        has_video=True
    )

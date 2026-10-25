"""
Media Probe Module for AI Clipper.
Inspects video containers and streams using ffprobe or ffmpeg.
Includes rotation tag detection (smartphone videos), stream validation,
and Unicode path normalization.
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

_BINARY_CACHE: Dict[str, str] = {}

def find_binary(name: str) -> str:
    """Finds binary in custom configured directory, local bin directory, or system PATH (cached)."""
    cached = _BINARY_CACHE.get(name)
    if cached and os.path.exists(cached):
        return cached
    try:
        from tool_manager import get_active_ffmpeg_dir
        active_dir = get_active_ffmpeg_dir()
        if active_dir:
            for candidate in [f"{name}.exe", name]:
                p = os.path.join(active_dir, candidate)
                if os.path.exists(p):
                    _BINARY_CACHE[name] = p
                    return p
    except Exception:
        pass

    # Check CLIPXTON_FFMPEG_DIR
    env_ffmpeg = os.environ.get("CLIPXTON_FFMPEG_DIR")
    if env_ffmpeg:
        for candidate in [f"{name}.exe", name]:
            p = os.path.join(env_ffmpeg, candidate)
            if os.path.exists(p):
                return p

    # Check Electron extraResources relative path when frozen
    if getattr(sys, 'frozen', False):
        exe_dir = os.path.dirname(sys.executable)
        for rel_candidate in [
            os.path.abspath(os.path.join(exe_dir, "..", "bin", "ffmpeg", f"{name}.exe")),
            os.path.abspath(os.path.join(exe_dir, "bin", "ffmpeg", f"{name}.exe")),
            os.path.abspath(os.path.join(exe_dir, "..", "bin", "ffmpeg", name))
        ]:
            if os.path.exists(rel_candidate):
                _BINARY_CACHE[name] = rel_candidate
                return rel_candidate

    local_bin = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg", f"{name}.exe"))
    if os.path.exists(local_bin):
        _BINARY_CACHE[name] = local_bin
        return local_bin
    local_bin_no_ext = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg", name))
    if os.path.exists(local_bin_no_ext):
        return local_bin_no_ext
    import shutil
    sys_path = shutil.which(name)
    if sys_path:
        _BINARY_CACHE[name] = sys_path
        return sys_path
    return name

def probe_media_file(file_path: str) -> MediaMetadata:
    """
    Probes video file using ffprobe (or ffmpeg fallback) and returns MediaMetadata.
    Handles non-square pixels, rotation tags (e.g. 90/270 degrees on mobile),
    and validates audio/video streams.
    """
    if not file_path or not isinstance(file_path, str) or not file_path.strip():
        raise ValueError("ERR_INP_MISSING: file_path is required and must be a non-empty string.")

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
            try:
                probe_data = json.loads(result.stdout)
            except json.JSONDecodeError:
                pass
            else:
                # Preserve validated ffprobe errors (for example, audio-only media)
                # instead of turning them into plausible-looking fallback metadata.
                return _parse_ffprobe_data(file_path, file_name, file_size, probe_data)
    except OSError:
        # ffprobe is unavailable; try the ffmpeg diagnostic fallback below.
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

    # Duration parsing (check format, then video, then audio)
    duration_sec = 0.0
    for source in [format_info, video_stream, audio_stream]:
        if source and "duration" in source:
            try:
                d = float(source["duration"])
                if d > duration_sec:
                    duration_sec = d
            except (ValueError, TypeError):
                pass

    duration_ms = int(duration_sec * 1000)

    # Resolution & Orientation
    width = int(video_stream.get("width", 1920))
    height = int(video_stream.get("height", 1080))
    video_codec = video_stream.get("codec_name", "h264")

    # Check for rotation tags (e.g. mobile 90 or 270 degree rotation)
    rotation = 0
    tags = video_stream.get("tags", {})
    if "rotate" in tags:
        try:
            rotation = int(tags["rotate"])
        except (ValueError, TypeError):
            pass

    side_data = video_stream.get("side_data_list", [])
    for sd in side_data:
        if "rotation" in sd:
            try:
                rotation = int(sd["rotation"])
            except (ValueError, TypeError):
                pass

    # If rotated 90 or 270 degrees, swap display width & height
    if abs(rotation) in [90, 270]:
        width, height = height, width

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

    # Parse the video stream line without assuming codec-specific formatting.
    video_line = re.search(r"\bVideo:\s*([^\r\n]+)", output)
    if not video_line:
        if re.search(r"\bAudio:\s*", output):
            raise ValueError(f"ERR_INP_NO_VIDEO: The file '{file_name}' does not contain a valid video stream.")
        raise ValueError(f"ERR_INP_PROBE: FFmpeg could not find a valid video stream in '{file_name}'.")

    video_text = video_line.group(1)
    v_codec_match = re.match(r"([^,\s]+)", video_text)
    resolution_match = re.search(r"\b(\d{2,5})x(\d{2,5})\b", video_text)
    if not resolution_match:
        raise ValueError(f"ERR_INP_PROBE: FFmpeg could not read video dimensions for '{file_name}'.")
    v_codec = v_codec_match.group(1) if v_codec_match else "unknown"
    width, height = map(int, resolution_match.groups())
    fps_match = re.search(r"(\d+(?:\.\d+)?)\s*fps\b", video_text)
    fps = float(fps_match.group(1)) if fps_match else 30.0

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

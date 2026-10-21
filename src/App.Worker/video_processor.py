"""
Video Processor Module for AI Clipper.
Handles GPU/CPU video trimming, aspect-ratio reframing (9:16, 1:1, 16:9),
karaoke/word-level subtitle burn-in, and export verification.
"""

import os
import sys
import subprocess
import re
import math
from typing import Optional, Callable, Dict, Any, List

worker_dir = os.path.dirname(__file__)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)
core_dir = os.path.abspath(os.path.join(worker_dir, "..", "App.Core"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)

from models import (
    NormalizedClip,
    TranscriptData,
    MediaMetadata,
    SubtitleConfig,
    ProjectSettings
)
from media_probe import find_binary, probe_media_file

def detect_hardware_acceleration() -> Dict[str, Any]:
    """
    Probes ffmpeg for available hardware encoders: NVENC, QSV, AMF.
    """
    ffmpeg_bin = find_binary("ffmpeg")
    result = {
        "nvenc": False,
        "qsv": False,
        "amf": False,
        "recommended_encoder": "libx264",
        "encoders_found": []
    }

    try:
        startupinfo = None
        if os.name == 'nt':
            startupinfo = subprocess.STARTUPINFO()
            startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

        proc = subprocess.run(
            [ffmpeg_bin, "-encoders"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            startupinfo=startupinfo,
            check=False
        )

        out = proc.stdout + "\n" + proc.stderr
        if "h264_nvenc" in out:
            result["nvenc"] = True
            result["encoders_found"].append("h264_nvenc")
        if "h264_qsv" in out:
            result["qsv"] = True
            result["encoders_found"].append("h264_qsv")
        if "h264_amf" in out:
            result["amf"] = True
            result["encoders_found"].append("h264_amf")

        if result["nvenc"]:
            result["recommended_encoder"] = "h264_nvenc"
        elif result["qsv"]:
            result["recommended_encoder"] = "h264_qsv"
        elif result["amf"]:
            result["recommended_encoder"] = "h264_amf"
        else:
            result["recommended_encoder"] = "libx264"

    except Exception:
        result["recommended_encoder"] = "libx264"

    return result

def ms_to_srt_time(ms: int) -> str:
    """Converts milliseconds to SRT timecode: HH:MM:SS,mmm"""
    total_sec = ms / 1000.0
    h = int(total_sec // 3600)
    m = int((total_sec % 3600) // 60)
    s = int(total_sec % 60)
    millis = int(ms % 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{millis:03d}"

def ms_to_ass_time(ms: int) -> str:
    """Converts milliseconds to ASS timecode: H:MM:SS.cc"""
    total_sec = ms / 1000.0
    h = int(total_sec // 3600)
    m = int((total_sec % 3600) // 60)
    s = int(total_sec % 60)
    cs = int((ms % 1000) // 10)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def hex_to_ass_color(hex_color: str, default: str = "&H00FFFFFF&") -> str:
    """Converts #RRGGBB to ASS &H00BBGGRR& format."""
    clean = hex_color.replace("#", "").strip()
    if len(clean) == 6:
        r = clean[0:2]
        g = clean[2:4]
        b = clean[4:6]
        return f"&H00{b}{g}{r}&"
    return default

def generate_srt_file(
    clip: NormalizedClip,
    transcript: TranscriptData,
    output_srt_path: str
) -> str:
    """
    Generates a synchronized SRT subtitle file with timestamps relative to clip start.
    """
    clip_start_ms = clip.start_ms
    clip_end_ms = clip.end_ms
    clip_duration_ms = clip_end_ms - clip_start_ms

    lines = []
    idx = 1

    for seg in transcript.segments:
        if seg.end_ms <= clip_start_ms or seg.start_ms >= clip_end_ms:
            continue

        rel_start = max(0, seg.start_ms - clip_start_ms)
        rel_end = min(clip_duration_ms, seg.end_ms - clip_start_ms)

        if rel_end <= rel_start:
            continue

        text = seg.text.strip()
        if not text:
            continue

        lines.append(str(idx))
        lines.append(f"{ms_to_srt_time(rel_start)} --> {ms_to_srt_time(rel_end)}")
        lines.append(text)
        lines.append("")
        idx += 1

    with open(output_srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    return output_srt_path

def generate_ass_file(
    clip: NormalizedClip,
    transcript: TranscriptData,
    style_cfg: SubtitleConfig,
    output_ass_path: str,
    target_width: int = 1080,
    target_height: int = 1920
) -> str:
    """
    Generates an Advanced SubStation Alpha (.ass) subtitle file with
    custom styling, safe margins, and optional word-by-word karaoke highlighting.
    """
    clip_start_ms = clip.start_ms
    clip_end_ms = clip.end_ms
    clip_duration_ms = clip_end_ms - clip_start_ms

    pri_color = hex_to_ass_color(style_cfg.primary_color, "&H00FFFFFF&")
    sec_color = hex_to_ass_color(style_cfg.highlight_color, "&H0000E6FF&")
    outline_color = hex_to_ass_color(style_cfg.stroke_color, "&H00000000&")

    font_size = style_cfg.font_size
    margin_v = style_cfg.margin_bottom

    alignment = "2"
    if style_cfg.position == "center":
        alignment = "5"
        margin_v = 0
    elif style_cfg.position == "top":
        alignment = "8"
        margin_v = 100

    header = f"""[Script Info]
Title: AI Clipper Subtitles
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: {target_width}
PlayResY: {target_height}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{style_cfg.font_family},{font_size},{pri_color},{sec_color},{outline_color},&H80000000&,-1,0,0,0,100,100,0,0,1,{style_cfg.stroke_width},2,{alignment},30,30,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events = []

    for seg in transcript.segments:
        if seg.end_ms <= clip_start_ms or seg.start_ms >= clip_end_ms:
            continue

        rel_start = max(0, seg.start_ms - clip_start_ms)
        rel_end = min(clip_duration_ms, seg.end_ms - clip_start_ms)

        if rel_end <= rel_start:
            continue

        start_str = ms_to_ass_time(rel_start)
        end_str = ms_to_ass_time(rel_end)

        if style_cfg.karaoke_effect and seg.words:
            dialogue_parts = []
            for w in seg.words:
                w_start = max(0, w.start_ms - clip_start_ms)
                w_end = min(clip_duration_ms, w.end_ms - clip_start_ms)
                w_dur_cs = max(1, int((w_end - w_start) / 10))
                dialogue_parts.append(f"{{\\k{w_dur_cs}}}{w.word}")
            formatted_text = " ".join(dialogue_parts)
        else:
            formatted_text = seg.text.strip()

        events.append(f"Dialogue: 0,{start_str},{end_str},Default,,0,0,0,,{formatted_text}")

    content = header + "\n".join(events) + "\n"
    with open(output_ass_path, "w", encoding="utf-8") as f:
        f.write(content)

    return output_ass_path

def sanitize_path_for_ffmpeg(path: str) -> str:
    """Escapes backslashes and colons for FFmpeg filter arguments."""
    abs_path = os.path.abspath(path)
    res = abs_path.replace("\\", "/")
    res = res.replace(":", "\\:")
    return res

def export_clip(
    source_media: MediaMetadata,
    clip: NormalizedClip,
    transcript: TranscriptData,
    settings: ProjectSettings,
    output_dir: str,
    progress_callback: Optional[Callable[[float, str], None]] = None
) -> str:
    """
    Renders and exports a single clip with aspect ratio reframing,
    optional burned-in subtitles, and hardware acceleration.
    """
    os.makedirs(output_dir, exist_ok=True)

    title_slug = re.sub(r"[^\w\s-]", "", clip.title).strip().replace(" ", "_")[:35]
    if not title_slug:
        title_slug = "clip"
    output_filename = f"{clip.id}_{title_slug}.mp4"
    output_path = os.path.join(output_dir, output_filename)

    start_sec = clip.start_ms / 1000.0
    end_sec = clip.end_ms / 1000.0
    duration_sec = end_sec - start_sec

    if duration_sec <= 0:
        raise ValueError(f"ERR_EXPORT_INVALID_DURATION: Clip duration must be > 0 (got {duration_sec}s)")

    ffmpeg_bin = find_binary("ffmpeg")
    hw_info = detect_hardware_acceleration()

    encoder = "libx264"
    encoder_args = ["-preset", "medium", "-crf", "22"]

    if settings.gpu_acceleration == "auto":
        encoder = hw_info["recommended_encoder"]
    elif settings.gpu_acceleration in ["nvenc", "h264_nvenc"] and hw_info["nvenc"]:
        encoder = "h264_nvenc"
    elif settings.gpu_acceleration in ["qsv", "h264_qsv"] and hw_info["qsv"]:
        encoder = "h264_qsv"
    elif settings.gpu_acceleration in ["amf", "h264_amf"] and hw_info["amf"]:
        encoder = "h264_amf"

    if encoder == "h264_nvenc":
        encoder_args = ["-preset", "p4", "-cq", "23"]
    elif encoder == "h264_qsv":
        encoder_args = ["-preset", "medium", "-global_quality", "23"]
    elif encoder == "h264_amf":
        encoder_args = ["-quality", "balanced", "-rc", "cqp", "-qp_i", "22", "-qp_p", "24"]

    src_w = source_media.width
    src_h = source_media.height
    aspect_ratio = settings.aspect_ratio
    crop_x_percent = clip.crop_x_percent if clip.crop_x_percent is not None else settings.crop_x_percent

    filter_chains = []
    target_w = 1080
    target_h = 1920

    if aspect_ratio == "9:16":
        crop_w = int(src_h * 9.0 / 16.0)
        crop_w = (crop_w // 2) * 2
        crop_h = (src_h // 2) * 2
        max_offset = max(0, src_w - crop_w)
        offset_x = int(max_offset * crop_x_percent)
        offset_x = (offset_x // 2) * 2

        filter_chains.append(f"crop={crop_w}:{crop_h}:{offset_x}:0")
        target_w = 1080 if settings.resolution == "1080p" else 720
        target_h = 1920 if settings.resolution == "1080p" else 1280
        filter_chains.append(f"scale={target_w}:{target_h}")

    elif aspect_ratio == "1:1":
        side = min(src_w, src_h)
        side = (side // 2) * 2
        max_offset = max(0, src_w - side)
        offset_x = int(max_offset * crop_x_percent)
        offset_x = (offset_x // 2) * 2

        filter_chains.append(f"crop={side}:{side}:{offset_x}:0")
        target_w = 1080 if settings.resolution == "1080p" else 720
        target_h = target_w
        filter_chains.append(f"scale={target_w}:{target_h}")

    else:
        target_w = 1920 if settings.resolution == "1080p" else 1280
        target_h = 1080 if settings.resolution == "1080p" else 720
        filter_chains.append(f"scale={target_w}:{target_h}")

    ass_filename = None
    srt_path = None

    if settings.subtitle_style.export_srt:
        srt_path = os.path.join(output_dir, f"{clip.id}_{title_slug}.srt")
        generate_srt_file(clip, transcript, srt_path)

    if settings.subtitle_style.burn_in:
        ass_filename = f"{clip.id}_temp.ass"
        ass_path = os.path.join(output_dir, ass_filename)
        generate_ass_file(clip, transcript, settings.subtitle_style, ass_path, target_w, target_h)
        filter_chains.append(f"subtitles={ass_filename}")

    combined_filter = ",".join(filter_chains)

    if progress_callback:
        progress_callback(10.0, f"Exporting {clip.title} ({duration_sec:.1f}s) via {encoder}...")

    cmd = [
        ffmpeg_bin,
        "-y",
        "-ss", f"{start_sec:.3f}",
        "-to", f"{end_sec:.3f}",
        "-i", source_media.file_path,
        "-vf", combined_filter,
        "-c:v", encoder
    ]
    cmd.extend(encoder_args)
    cmd.extend([
        "-c:a", "aac",
        "-b:a", "192k",
        "-ar", "48000",
        "-movflags", "+faststart",
        output_filename
    ])

    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

    proc = subprocess.run(
        cmd,
        cwd=output_dir,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        startupinfo=startupinfo,
        check=False
    )

    if proc.returncode != 0:
        if encoder != "libx264":
            if progress_callback:
                progress_callback(30.0, f"{encoder} failed, falling back to CPU encoder (libx264)...")
            cmd_fallback = [
                ffmpeg_bin,
                "-y",
                "-ss", f"{start_sec:.3f}",
                "-to", f"{end_sec:.3f}",
                "-i", source_media.file_path,
                "-vf", combined_filter,
                "-c:v", "libx264",
                "-preset", "fast",
                "-crf", "22",
                "-c:a", "aac",
                "-b:a", "192k",
                "-ar", "48000",
                "-movflags", "+faststart",
                output_filename
            ]
            proc = subprocess.run(
                cmd_fallback,
                cwd=output_dir,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                startupinfo=startupinfo,
                check=False
            )

    # Clean up temporary subtitle file AFTER all encode attempts
    if ass_filename:
        temp_ass_path = os.path.join(output_dir, ass_filename)
        if os.path.exists(temp_ass_path):
            try:
                os.remove(temp_ass_path)
            except OSError:
                pass

    if proc.returncode != 0 or not os.path.exists(output_path):
        err_msg = proc.stderr.strip() or "Unknown FFmpeg export error"
        raise RuntimeError(f"ERR_EXPORT_FAILED: Export failed for clip '{clip.id}': {err_msg}")

    file_size = os.path.getsize(output_path)
    if file_size < 1024:
        raise RuntimeError(f"ERR_EXPORT_CORRUPT: Exported file is too small ({file_size} bytes)")

    if progress_callback:
        progress_callback(100.0, f"Export complete: {output_filename}")

    return output_path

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
import json
import threading
from typing import Optional, Callable, Dict, Any, List, Tuple

_active_export_proc = None
_export_cancelled = False
_export_lock = threading.Lock()

def cancel_export():
    global _active_export_proc, _export_cancelled
    with _export_lock:
        _export_cancelled = True
        if _active_export_proc and _active_export_proc.poll() is None:
            try:
                if os.name == 'nt' and _active_export_proc.pid:
                    subprocess.run(
                        ["taskkill", "/F", "/T", "/PID", str(_active_export_proc.pid)],
                        capture_output=True
                    )
                else:
                    _active_export_proc.kill()
            except Exception:
                pass

def is_export_cancelled() -> bool:
    with _export_lock:
        return _export_cancelled

def reset_export_cancellation():
    global _export_cancelled, _active_export_proc
    with _export_lock:
        _export_cancelled = False
        _active_export_proc = None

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
    ProjectSettings,
    WordItem
)
from timeline_engine import (
    build_edit_plan,
    EditPlan,
    remap_transcript_words,
    is_word_censored,
    style_censored_word
)
from media_probe import find_binary, probe_media_file

_HW_ACCEL_CACHE: Optional[Dict[str, Any]] = None


def _get_encoder_fallback_order(current_encoder: str, hardware_info: Dict[str, Any]) -> List[str]:
    """Return usable encoders after the active codec, preserving product priority."""
    if current_encoder == "libx264":
        return []
    candidates = (("h264_nvenc", "nvenc"), ("h264_qsv", "qsv"), ("h264_amf", "amf"))
    fallbacks = [encoder for encoder, key in candidates if encoder != current_encoder and hardware_info.get(key)]
    fallbacks.append("libx264")
    return fallbacks
def _detect_gpu_devices() -> List[str]:
    """
    Detects physical GPU video controllers on the system.
    On Windows, queries the display adapter registry class for instant (<1ms) detection.
    """
    devices: List[str] = []
    if os.name == 'nt':
        try:
            import winreg
            key_path = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, key_path) as k:
                num_subkeys = winreg.QueryInfoKey(k)[0]
                for i in range(num_subkeys):
                    sub_name = winreg.EnumKey(k, i)
                    if sub_name.isdigit():
                        try:
                            with winreg.OpenKey(k, sub_name) as sub_k:
                                desc, _ = winreg.QueryValueEx(sub_k, "DriverDesc")
                                if desc and isinstance(desc, str):
                                    desc_clean = desc.strip()
                                    if desc_clean and desc_clean not in devices:
                                        devices.append(desc_clean)
                        except OSError:
                            pass
        except Exception:
            pass
    return devices

def _probe_encoder_functional(ffmpeg_bin: str, encoder: str) -> bool:
    """
    Validates whether a hardware encoder actually runs without error on the
    system's installed GPU and graphics driver by encoding 1 test frame into the null muxer.
    """
    if not ffmpeg_bin or not os.path.exists(ffmpeg_bin):
        return False
    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    cmd = [
        ffmpeg_bin,
        "-v", "error",
        "-f", "lavfi",
        "-i", "testsrc=size=64x64:rate=1",
        "-frames:v", "1",
        "-c:v", encoder,
        "-f", "null",
        "-"
    ]
    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            startupinfo=startupinfo,
            timeout=2.0,
            check=False
        )
        return proc.returncode == 0
    except Exception:
        return False

def _probe_decoder_functional(ffmpeg_bin: str, hwaccel: str) -> bool:
    """
    Validates whether a hardware decoding pipeline actually runs on the system.
    """
    if not ffmpeg_bin or not os.path.exists(ffmpeg_bin):
        return False
    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    cmd = [
        ffmpeg_bin,
        "-v", "error",
        "-hwaccel", hwaccel,
        "-f", "lavfi",
        "-i", "testsrc=size=64x64:rate=1",
        "-frames:v", "1",
        "-f", "null",
        "-"
    ]
    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            startupinfo=startupinfo,
            timeout=2.0,
            check=False
        )
        return proc.returncode == 0
    except Exception:
        return False

def detect_hardware_acceleration(force_refresh: bool = False) -> Dict[str, Any]:
    """
    Probes ffmpeg and host GPU hardware for functional hardware acceleration:
    Intel Arc/QuickSync (QSV), NVIDIA (NVENC), and AMD (AMF) with hardware decoding.
    Results are cached in-memory unless force_refresh is True.
    """
    global _HW_ACCEL_CACHE
    if _HW_ACCEL_CACHE is not None and not force_refresh:
        return _HW_ACCEL_CACHE

    ffmpeg_bin = find_binary("ffmpeg")
    result: Dict[str, Any] = {
        "nvenc": False,
        "qsv": False,
        "amf": False,
        "recommended_encoder": "libx264",
        "recommended_decoder": None,
        "encoders_found": [],
        "active_gpu": "None",
        "gpu_vendor": "unknown",
        "gpu_devices": []
    }

    if not ffmpeg_bin or not os.path.exists(ffmpeg_bin):
        _HW_ACCEL_CACHE = result
        return result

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
        compiled_encoders: List[str] = []
        if "h264_nvenc" in out:
            compiled_encoders.append("h264_nvenc")
        if "h264_qsv" in out:
            compiled_encoders.append("h264_qsv")
        if "h264_amf" in out:
            compiled_encoders.append("h264_amf")

        result["encoders_found"] = compiled_encoders

        # Detect installed physical GPUs and vendor
        gpu_devices = _detect_gpu_devices()
        result["gpu_devices"] = gpu_devices
        result["active_gpu"] = gpu_devices[0] if gpu_devices else "Unknown"

        gpu_text = " ".join(gpu_devices).lower()
        vendor = "unknown"
        if any(w in gpu_text for w in ["nvidia", "geforce", "quadro", "rtx", "gtx"]):
            vendor = "nvidia"
        elif any(w in gpu_text for w in ["intel", "arc", "iris", "uhd"]):
            vendor = "intel"
        elif any(w in gpu_text for w in ["amd", "radeon"]):
            vendor = "amd"
        result["gpu_vendor"] = vendor

        # Functionally verify each compiled encoder on physical hardware
        if "h264_nvenc" in compiled_encoders:
            result["nvenc"] = _probe_encoder_functional(ffmpeg_bin, "h264_nvenc")
        if "h264_qsv" in compiled_encoders:
            result["qsv"] = _probe_encoder_functional(ffmpeg_bin, "h264_qsv")
        if "h264_amf" in compiled_encoders:
            result["amf"] = _probe_encoder_functional(ffmpeg_bin, "h264_amf")

        # Prefer verified hardware encoders in the documented order.
        if result["nvenc"]:
            result["recommended_encoder"] = "h264_nvenc"
        elif result["qsv"]:
            result["recommended_encoder"] = "h264_qsv"
        elif result["amf"]:
            result["recommended_encoder"] = "h264_amf"
        else:
            result["recommended_encoder"] = "libx264"
        # Determine optimal hardware decoding method
        if result["recommended_encoder"] != "libx264":
            if os.name == 'nt':
                if _probe_decoder_functional(ffmpeg_bin, "d3d11va"):
                    result["recommended_decoder"] = "d3d11va"
                elif _probe_decoder_functional(ffmpeg_bin, "dxva2"):
                    result["recommended_decoder"] = "dxva2"
                elif _probe_decoder_functional(ffmpeg_bin, "auto"):
                    result["recommended_decoder"] = "auto"
            else:
                if _probe_decoder_functional(ffmpeg_bin, "auto"):
                    result["recommended_decoder"] = "auto"

    except Exception:
        result["recommended_encoder"] = "libx264"
        result["recommended_decoder"] = None

    _HW_ACCEL_CACHE = result
    return result

def ms_to_srt_time(ms: int) -> str:
    """Converts milliseconds to SRT timecode: HH:MM:SS,mmm"""
    total_sec = max(0, ms) / 1000.0
    h = int(total_sec // 3600)
    m = int((total_sec % 3600) // 60)
    s = int(total_sec % 60)
    millis = int(ms % 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{millis:03d}"

def ms_to_ass_time(ms: int) -> str:
    """Converts milliseconds to ASS timecode: H:MM:SS.cc"""
    total_sec = max(0, ms) / 1000.0
    h = int(total_sec // 3600)
    m = int((total_sec % 3600) // 60)
    s = int(total_sec % 60)
    cs = int((ms % 1000) // 10)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def hex_to_ass_color(hex_color: str, default: str = "&H00FFFFFF&") -> str:
    """Converts #RRGGBB (or #RGB) to ASS &H00BBGGRR& format."""
    if not hex_color or not isinstance(hex_color, str):
        return default
    clean = hex_color.replace("#", "").strip()
    if len(clean) == 3:
        clean = "".join(c * 2 for c in clean)
    if len(clean) == 6:
        r = clean[0:2].lower()
        g = clean[2:4].lower()
        b = clean[4:6].lower()
        return f"&H00{b}{g}{r}&"
    return default


def css_background_to_ass_color(value: Any, default: str = "&H80000000&") -> str:
    """Convert the app's simple CSS box colors to ASS alpha/BGR notation."""
    if value is True or value == "boxed" or value == "semi_black":
        return "&H40000000&"
    if value == "solid_black":
        return "&H00000000&"
    if value == "highlight" or value == "blur":
        return "&H400A170F&"  # rgba(15, 23, 42, 0.75)
    if not isinstance(value, str):
        return default

    raw = value.strip().lower()
    if raw in ("none", "transparent", "false", ""):
        return default
    names = {
        "crimson": (220, 38, 38, 0.85),
        "yellow": (255, 230, 0, 1.0),
        "black": (0, 0, 0, 1.0),
    }
    if raw in names:
        red, green, blue, opacity = names[raw]
        alpha = round((1.0 - opacity) * 255)
        return f"&H{alpha:02X}{blue:02X}{green:02X}{red:02X}&"

    rgba_match = re.fullmatch(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)", raw)
    if rgba_match:
        red, green, blue = (max(0, min(255, int(rgba_match.group(i)))) for i in range(1, 4))
        opacity = float(rgba_match.group(4)) if rgba_match.group(4) is not None else 1.0
        alpha = round((1.0 - max(0.0, min(1.0, opacity))) * 255)
        return f"&H{alpha:02X}{blue:02X}{green:02X}{red:02X}&"

    color = hex_to_ass_color(raw, "")
    if color:
        return color
    return default


def css_capitalize(text: str) -> str:
    """Mirror CSS capitalize while preserving existing casing within words."""
    return re.sub(
        r"(^|[^\w])([\w])",
        lambda match: match.group(1) + match.group(2).upper(),
        text,
        flags=re.UNICODE,
    )

def generate_srt_file(
    clip: NormalizedClip,
    transcript: Optional[TranscriptData],
    output_srt_path: str,
    edit_plan: Optional[EditPlan] = None
) -> str:
    """
    Generates word-timed SRT cues on the same output timeline used for rendered captions.
    Edit-plan words are remapped through cuts and reordered segments before writing.
    """
    clip_start_ms = clip.start_ms
    clip_end_ms = clip.end_ms
    clip_duration_ms = clip_end_ms - clip_start_ms

    # If user provided a custom subtitle override, respect it
    if clip.custom_subtitle_text and clip.custom_subtitle_text.strip():
        clean_text = clip.custom_subtitle_text.strip()
        lines = [
            "1",
            f"{ms_to_srt_time(0)} --> {ms_to_srt_time(clip_duration_ms)}",
            clean_text,
            ""
        ]
        with open(output_srt_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))
        return output_srt_path

    if not transcript or not getattr(transcript, "segments", None):
        return None

    clip_words: List[WordItem] = []
    for seg in transcript.segments:
        if seg.end_ms <= clip_start_ms or seg.start_ms >= clip_end_ms:
            continue
        if seg.words:
            clip_words.extend(w for w in seg.words if w.end_ms > clip_start_ms and w.start_ms < clip_end_ms)
        elif seg.text and seg.text.strip():
            tokens = seg.text.strip().split()
            step = (seg.end_ms - seg.start_ms) / max(1, len(tokens))
            for token_index, token in enumerate(tokens):
                word_start = int(seg.start_ms + token_index * step)
                word_end = int(seg.start_ms + (token_index + 1) * step)
                if word_end > clip_start_ms and word_start < clip_end_ms:
                    clip_words.append(WordItem(word=token, start_ms=word_start, end_ms=word_end))

    if clip_words and edit_plan:
        timed_words = [
            WordItem(word=entry["word"], start_ms=entry["start_ms"], end_ms=entry["end_ms"])
            for entry in remap_transcript_words(edit_plan, clip_words)
        ]
        timed_words.sort(key=lambda word: (word.start_ms, word.end_ms))
        lines = []
        idx = 1
        chunks = chunk_words_2_to_3(timed_words)
        for chunk_index, chunk in enumerate(chunks):
            rel_start = max(0, chunk[0].start_ms)
            rel_end = min(clip_duration_ms, max(rel_start + 100, chunk[-1].end_ms))
            if chunk_index + 1 < len(chunks):
                next_start = chunks[chunk_index + 1][0].start_ms
                if next_start > rel_start and next_start - chunk[-1].end_ms < 300:
                    rel_end = min(clip_duration_ms, next_start)
            if rel_end <= rel_start:
                continue
            lines.extend([
                str(idx),
                f"{ms_to_srt_time(rel_start)} --> {ms_to_srt_time(rel_end)}",
                " ".join(word.word for word in chunk),
                ""
            ])
            idx += 1

        with open(output_srt_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))
        return output_srt_path

    lines = []
    idx = 1
    segments = transcript.segments

    if segments:
        import bisect
        pos = bisect.bisect_left(segments, clip_start_ms, key=lambda s: s.start_ms)
        start_idx = max(0, pos - 1)
        while start_idx > 0 and segments[start_idx].end_ms > clip_start_ms:
            start_idx -= 1

        for i in range(start_idx, len(segments)):
            seg = segments[i]
            if seg.start_ms >= clip_end_ms:
                # Chronologically sorted: break immediately, O(log N + K) complexity
                break

            if seg.end_ms <= clip_start_ms:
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

def chunk_words_2_to_3(words: List[Any]) -> List[List[Any]]:
    """
    Chunks a list of words into groups of at most 3 words,
    balancing groups so each chunk has 2-3 words (or 1 if total length is 1).
    """
    if not words:
        return []
    chunks = []
    i = 0
    n = len(words)
    while i < n:
        rem = n - i
        if rem == 4:
            chunk_len = 2
        elif rem >= 3:
            chunk_len = 3
        else:
            chunk_len = rem
        chunks.append(words[i : i + chunk_len])
        i += chunk_len
    return chunks

def _title_display_interval_ms(
    clip: NormalizedClip,
    transcript: Optional[TranscriptData],
    edit_plan: Optional[EditPlan],
    output_duration_ms: int
) -> Tuple[int, int]:
    """Keep on-screen text visible for the entire rendered clip."""
    return 0, max(0, output_duration_ms)

def load_caption_presets() -> Dict[str, Any]:
    """Loads preset definitions from caption_presets.json if available."""
    try:
        from ai_service import get_core_resource_path
        path = get_core_resource_path("caption_presets.json")
        if path and os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data.get("presets", {})
    except Exception:
        pass
    return {}

def _wrap_title_lines(txt: str, max_line_len: int = 22) -> str:
    r"""Wraps long title strings into multi-line ASS strings using \N."""
    lines = txt.split(r"\N")
    wrapped_lines = []
    for line in lines:
        words = line.split()
        if len(line) <= max_line_len or len(words) <= 1:
            wrapped_lines.append(line)
            continue
        current = []
        cur_len = 0
        for w in words:
            if cur_len + len(w) + (1 if current else 0) > max_line_len and current:
                wrapped_lines.append(" ".join(current))
                current = [w]
                cur_len = len(w)
            else:
                current.append(w)
                cur_len += len(w) + (1 if len(current) > 1 else 0)
        if current:
            wrapped_lines.append(" ".join(current))
    return r"\N".join(wrapped_lines)

def generate_ass_file(
    clip: NormalizedClip,
    transcript: Optional[TranscriptData],
    style_cfg: SubtitleConfig,
    output_ass_path: str,
    target_width: int = 1080,
    target_height: int = 1920,
    include_subtitles: bool = True,
    include_title: bool = True,
    edit_plan: Optional[Any] = None,
    censor_style: str = "f_star_k",
    censor_words: Optional[List[str]] = None,
    preview_canvas_height: Optional[float] = None
) -> str:
    """
    Generates an Advanced SubStation Alpha (.ass) subtitle file with
    custom styling, safe margins, word-by-word karaoke highlighting,
    and optional styled on-screen title/hook headers.
    When edit_plan is provided, maps words and timestamps through the shared
    timeline and applies visual profanity censorship styling.
    Uses binary search for O(log N) entry point into segments.
    """
    clip_start_ms = clip.start_ms
    clip_end_ms = clip.end_ms
    clip_duration_ms = edit_plan.output_duration_ms if edit_plan else (clip_end_ms - clip_start_ms)

    presets_map = load_caption_presets()
    eff_preset = getattr(clip, "subtitle_preset", None) or style_cfg.preset
    preset_data = presets_map.get(eff_preset, {})

    raw_font = getattr(clip, "subtitle_font_family", None) or getattr(style_cfg, "font_family", None) or preset_data.get("font_family") or "Arial"
    font_family = re.sub(r"[^A-Za-z0-9 _-]", "", raw_font.split(",")[0].strip().strip("'\"")) if raw_font else "Arial"
    font_family = font_family or "Arial"
    font_size = getattr(clip, "subtitle_font_size", None) or getattr(style_cfg, "font_size", None) or preset_data.get("font_size", 28)
    pri_hex = getattr(clip, "subtitle_primary_color", None) or getattr(style_cfg, "primary_color", None) or preset_data.get("primary_color") or "#FFFFFF"
    sec_hex = getattr(clip, "subtitle_highlight_color", None) or getattr(style_cfg, "highlight_color", None) or preset_data.get("highlight_color") or "#FFE600"
    stroke_hex = getattr(clip, "subtitle_stroke_color", None) or getattr(style_cfg, "stroke_color", None) or preset_data.get("stroke_color") or "#000000"
    stroke_w = getattr(clip, "subtitle_stroke_width", None) if getattr(clip, "subtitle_stroke_width", None) is not None else (getattr(style_cfg, "stroke_width", None) if getattr(style_cfg, "stroke_width", None) is not None else preset_data.get("stroke_width", 4))
    margin_v = getattr(style_cfg, "margin_bottom", None) if getattr(style_cfg, "margin_bottom", None) is not None else preset_data.get("margin_bottom", 80)
    pos = getattr(style_cfg, "position", None) or preset_data.get("position", "bottom")

    is_karaoke = bool(getattr(style_cfg, "karaoke_effect", True) and preset_data.get("karaoke_effect", True))
    if is_karaoke:
        # In ASS specification:
        # SecondaryColour is the base/un-highlighted text before karaoke sweeps over it
        # PrimaryColour is the highlighted active color during/after karaoke sweep
        pri_color = hex_to_ass_color(sec_hex, "&H0000E6FF&")
        sec_color = hex_to_ass_color(pri_hex, "&H00FFFFFF&")
    else:
        pri_color = hex_to_ass_color(pri_hex, "&H00FFFFFF&")
        sec_color = hex_to_ass_color(pri_hex, "&H00FFFFFF&")
    outline_color = hex_to_ass_color(stroke_hex, "&H00000000&")

    alignment = "2"
    if pos == "center":
        alignment = "5"
        margin_v = 0
    elif pos == "top":
        alignment = "8"
        margin_v = 100

    bg_box = getattr(clip, "subtitle_background_box", None) if getattr(clip, "subtitle_background_box", None) is not None else getattr(style_cfg, "background_box", None)
    is_boxed = (bg_box not in (None, False, "none", "transparent") or eff_preset == "boxed_badge")
    border_style = "3" if is_boxed else "1"
    sub_outline_color = outline_color
    back_colour = css_background_to_ass_color(bg_box or preset_data.get("background_box"), "&H80000000&") if is_boxed else "&HFF000000&"

    # Scale CSS-pixel typography from the live preview canvas to the export
    # resolution. Older projects and direct worker callers retain the original
    # 380px reference, while exports from the UI provide the measured height.
    reference_height = 380.0
    try:
        candidate_height = float(preview_canvas_height) if preview_canvas_height is not None else reference_height
        if math.isfinite(candidate_height) and candidate_height > 1.0:
            reference_height = candidate_height
    except (TypeError, ValueError):
        pass
    scale_factor = target_height / reference_height
    scaled_font_size = max(16, int(round(font_size * scale_factor)))
    if border_style == "3":
        # ASS uses this width as box padding; scale it with the preview canvas.
        scaled_stroke_w = max(4, int(round(max(8, float(stroke_w)) * scale_factor)))
    else:
        scaled_stroke_w = max(2, int(round(stroke_w * scale_factor))) if stroke_w > 0 else 0
    scaled_margin_v = int(round(margin_v * scale_factor))
    subtitle_shadow_enabled = getattr(clip, "subtitle_shadow", None)
    if subtitle_shadow_enabled is None:
        subtitle_shadow_enabled = getattr(style_cfg, "shadow", None)
    if subtitle_shadow_enabled is None:
        subtitle_shadow_enabled = preset_data.get("shadow", True)
    scaled_subtitle_shadow = max(0, int(round(2 * scale_factor))) if subtitle_shadow_enabled else 0

    # Calculate scaled on-screen title header size and font styling
    title_font_size = getattr(clip, "on_screen_text_font_size", None) or getattr(style_cfg, "title_font_size", None) or 24
    scaled_title_size = max(16, int(round(title_font_size * scale_factor)))
    title_raw_font = getattr(clip, "on_screen_text_font_family", None) or getattr(style_cfg, "title_font_family", None) or font_family
    title_font = re.sub(r"[^A-Za-z0-9 _-]", "", title_raw_font.split(",")[0].strip().strip("'\"")) if title_raw_font else "Arial"
    title_font = title_font or "Arial"
    title_raw_color = getattr(clip, "on_screen_text_color", None) or getattr(style_cfg, "title_color", None) or "#FFFFFF"
    title_pri_color = hex_to_ass_color(title_raw_color, "&H00FFFFFF&")
    title_raw_stroke = getattr(clip, "on_screen_text_stroke_color", None) or "#000000"
    title_stroke_color = hex_to_ass_color(title_raw_stroke, "&H00000000&")
    title_stroke_w = getattr(clip, "on_screen_text_stroke_width", None)
    scaled_title_stroke_w = max(1, int(round(float(title_stroke_w if title_stroke_w is not None else 3) * scale_factor)))
    title_case = getattr(clip, "on_screen_text_case", None) or "normal"
    title_bg = getattr(clip, "on_screen_text_background_box", None) or getattr(style_cfg, "title_background_box", None) or "none"
    title_bg_enabled = title_bg not in (None, False, "none", "transparent")
    title_border_style = "3" if title_bg_enabled else "1"
    title_back_colour = css_background_to_ass_color(title_bg, "&H80000000&") if title_bg_enabled else "&HFF000000&"
    title_shadow_enabled = getattr(clip, "on_screen_text_shadow", None)
    if title_shadow_enabled is None:
        title_shadow_enabled = getattr(style_cfg, "title_shadow", True)
    scaled_title_shadow = max(0, int(round(2 * scale_factor))) if title_shadow_enabled else 0

    # Support draggable custom 2D subtitle positioning
    eff_pos_x = getattr(clip, "subtitle_pos_x_percent", None)
    if eff_pos_x is None:
        eff_pos_x = getattr(style_cfg, "pos_x_percent", None)

    eff_pos_y = getattr(clip, "subtitle_pos_y_percent", None)
    if eff_pos_y is None:
        eff_pos_y = getattr(style_cfg, "pos_y_percent", None)

    use_exact_pos = (eff_pos_x is not None and eff_pos_y is not None)
    pos_tag = ""
    if use_exact_pos:
        target_x = int(target_width * max(0.05, min(0.95, float(eff_pos_x))))
        target_y = int(target_height * max(0.05, min(0.95, float(eff_pos_y))))
        pos_tag = f"\\an5\\pos({target_x},{target_y})"

    text_case = getattr(clip, "subtitle_text_case", None) or getattr(style_cfg, "text_case", None)
    is_uppercase = (text_case == "uppercase") or (text_case is None and eff_preset == "mrbeast_bold")
    is_title_case = (text_case == "bold")

    eff_sub_w = getattr(clip, "subtitle_width_percent", None)
    if eff_sub_w is None:
        eff_sub_w = getattr(style_cfg, "width_percent", None)
    if eff_sub_w is not None and 0.20 <= float(eff_sub_w) <= 1.0:
        margin_h = max(20, int(round((target_width * (1.0 - float(eff_sub_w))) / 2.0)))
    else:
        margin_h = 30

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
Style: Default,{font_family},{scaled_font_size},{pri_color},{sec_color},{sub_outline_color},{back_colour},{-1 if getattr(clip, 'subtitle_bold', True) else 0},{-1 if getattr(clip, 'subtitle_italic', False) else 0},0,0,100,100,0,0,{border_style},{scaled_stroke_w},{scaled_subtitle_shadow},{alignment},{margin_h},{margin_h},{scaled_margin_v},1
Style: TitleHeader,{title_font},{scaled_title_size},{title_pri_color},{title_pri_color},{title_stroke_color},{title_back_colour},{-1 if getattr(clip, 'on_screen_text_bold', True) else 0},{-1 if getattr(clip, 'on_screen_text_italic', False) else 0},0,0,100,100,0,0,{title_border_style},{scaled_title_stroke_w},{scaled_title_shadow},5,30,30,30,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    title_events = []
    is_title_enabled = getattr(clip, "on_screen_text_enabled", True) is not False
    title_raw = (getattr(clip, "on_screen_text_wrapped", None) or getattr(clip, "on_screen_text", None) or clip.title or "").strip()
    if include_title and is_title_enabled and title_raw:
        clean_title = title_raw.replace("{", "(").replace("}", ")").replace("\\", "/")
        clean_title = clean_title.replace("\r\n", r"\N").replace("\n", r"\N").replace("\r", r"\N")
        if title_case == "uppercase":
            clean_title = clean_title.upper()
        elif title_case == "bold":
            clean_title = css_capitalize(clean_title)
        eff_title_w = getattr(clip, "on_screen_text_width_percent", 0.82)
        if eff_title_w is None or eff_title_w <= 0:
            eff_title_w = 0.82
        eff_title_w = max(0.20, min(0.95, float(eff_title_w)))

        # Dynamic max line length: accurately balanced for title box wrapping if not already wrapped
        if r"\N" not in clean_title:
            box_w_px = target_width * eff_title_w
            char_w_estimate = max(1.0, scaled_title_size * 0.38)
            max_line_len = max(18, int(box_w_px / char_w_estimate))
            clean_title = _wrap_title_lines(clean_title, max_line_len=max_line_len)

        eff_title_x = getattr(clip, "on_screen_text_pos_x_percent", None)
        if eff_title_x is None:
            eff_title_x = getattr(style_cfg, "title_pos_x_percent", 0.5)
        if eff_title_x is None:
            eff_title_x = 0.5
        eff_title_y = getattr(clip, "on_screen_text_pos_y_percent", None)
        if eff_title_y is None:
            eff_title_y = getattr(style_cfg, "title_pos_y_percent", 0.18)
        if eff_title_y is None:
            eff_title_y = 0.18

        target_title_x = int(target_width * max(0.05, min(0.95, float(eff_title_x))))
        target_title_y = int(target_height * max(0.05, min(0.95, float(eff_title_y))))
        margin_h = max(20, int((target_width * (1.0 - eff_title_w)) / 2))

        title_start_ms, title_end_ms = _title_display_interval_ms(clip, transcript, edit_plan, clip_duration_ms)
        title_start_str = ms_to_ass_time(title_start_ms)
        title_end_str = ms_to_ass_time(title_end_ms)
        title_events.append(
            f"Dialogue: 1,{title_start_str},{title_end_str},TitleHeader,,{margin_h},{margin_h},0,,{{\\an5\\pos({target_title_x},{target_title_y})}}{clean_title}"
        )

    sub_events = []
    if include_subtitles:
        # If user provided a custom subtitle override, respect it directly
        if clip.custom_subtitle_text and clip.custom_subtitle_text.strip():
            raw_custom = clip.custom_subtitle_text.strip()
            clean_text = raw_custom.replace("{", "(").replace("}", ")").replace("\\", "/")
            clean_text = clean_text.replace("\r\n", r"\N").replace("\n", r"\N").replace("\r", r"\N")
            if is_uppercase:
                clean_text = clean_text.upper()
            elif is_title_case:
                clean_text = css_capitalize(clean_text)
            if use_exact_pos:
                clean_text = f"{{{pos_tag}}}{clean_text}"
            start_str = ms_to_ass_time(0)
            end_str = ms_to_ass_time(clip_duration_ms)
            sub_events.append(f"Dialogue: 0,{start_str},{end_str},Default,,0,0,0,,{clean_text}")
        elif edit_plan and transcript and transcript.segments:
            all_words = []
            for seg in transcript.segments:
                if seg.end_ms > clip_start_ms and seg.start_ms < clip_end_ms:
                    if seg.words:
                        for w in seg.words:
                            if w.end_ms > clip_start_ms and w.start_ms < clip_end_ms:
                                all_words.append(w)
                    elif seg.text and seg.text.strip():
                        tokens = seg.text.strip().split()
                        if tokens:
                            step = (seg.end_ms - seg.start_ms) / len(tokens)
                            for t_idx, tok in enumerate(tokens):
                                ws = int(seg.start_ms + t_idx * step)
                                we = int(seg.start_ms + (t_idx + 1) * step)
                                if we > clip_start_ms and ws < clip_end_ms:
                                    all_words.append(WordItem(word=tok, start_ms=ws, end_ms=we))
            remapped_words_dicts = remap_transcript_words(
                edit_plan,
                all_words,
                censor_style=censor_style,
                censor_words=censor_words
            )
            remapped_words = [
                WordItem(word=d["word"], start_ms=d["start_ms"], end_ms=d["end_ms"])
                for d in remapped_words_dicts
            ]
            chunks = chunk_words_2_to_3(remapped_words)
            for c_idx, chunk in enumerate(chunks):
                chunk_start_ms = chunk[0].start_ms
                chunk_end_ms = chunk[-1].end_ms
                rel_start = chunk_start_ms
                if c_idx + 1 < len(chunks):
                    next_start_rel = chunks[c_idx + 1][0].start_ms
                    if next_start_rel > rel_start and (next_start_rel - chunk_end_ms) < 300:
                        rel_end = min(clip_duration_ms, next_start_rel)
                    else:
                        rel_end = min(clip_duration_ms, max(rel_start + 100, chunk_end_ms))
                else:
                    rel_end = min(clip_duration_ms, max(rel_start + 100, chunk_end_ms))

                if rel_end <= rel_start:
                    continue

                start_str = ms_to_ass_time(rel_start)
                end_str = ms_to_ass_time(rel_end)

                def _clean_word_mapped(w_str: str) -> str:
                    cw = w_str.replace("{", "(").replace("}", ")").replace("\\", "/")
                    cw = cw.replace("\r\n", r"\N").replace("\n", r"\N").replace("\r", r"\N")
                    if is_uppercase:
                        return cw.upper()
                    elif is_title_case:
                        return css_capitalize(cw)
                    return cw

                if is_karaoke:
                    dialogue_parts = []
                    for w_idx, w in enumerate(chunk):
                        w_rel_start = w.start_ms
                        if w_idx + 1 < len(chunk):
                            next_w_rel_start = chunk[w_idx + 1].start_ms
                            w_dur_ms = max(50, next_w_rel_start - w_rel_start)
                        else:
                            w_dur_ms = max(50, rel_end - w_rel_start)
                        w_dur_cs = max(1, int(w_dur_ms / 10))
                        clean_word = _clean_word_mapped(w.word)
                        dialogue_parts.append(f"{{\\k{w_dur_cs}}}{clean_word}")
                    formatted_text = " ".join(dialogue_parts)
                else:
                    clean_words = [_clean_word_mapped(w.word) for w in chunk]
                    formatted_text = " ".join(clean_words)

                if formatted_text:
                    if use_exact_pos:
                        formatted_text = f"{{{pos_tag}}}{formatted_text}"
                    sub_events.append(f"Dialogue: 0,{start_str},{end_str},Default,,0,0,0,,{formatted_text}")
        elif transcript and transcript.segments:
            segments = transcript.segments
            import bisect
            pos = bisect.bisect_left(segments, clip_start_ms, key=lambda s: s.start_ms)
            start_idx = max(0, pos - 1)
            while start_idx > 0 and segments[start_idx].end_ms > clip_start_ms:
                start_idx -= 1

            for i in range(start_idx, len(segments)):
                seg = segments[i]
                if seg.start_ms >= clip_end_ms:
                    # Chronologically sorted: break immediately, O(log N + K) complexity
                    break

                if seg.end_ms <= clip_start_ms:
                    continue

                words_in_seg: List[WordItem] = []
                if seg.words:
                    words_in_seg = [
                        w for w in seg.words
                        if w.end_ms > clip_start_ms and w.start_ms < clip_end_ms
                    ]
                elif seg.text and seg.text.strip():
                    tokens = seg.text.strip().split()
                    if tokens:
                        step = (seg.end_ms - seg.start_ms) / len(tokens)
                        for t_idx, tok in enumerate(tokens):
                            w_s = int(seg.start_ms + t_idx * step)
                            w_e = int(seg.start_ms + (t_idx + 1) * step)
                            if w_e > clip_start_ms and w_s < clip_end_ms:
                                words_in_seg.append(WordItem(word=tok, start_ms=w_s, end_ms=w_e))

                if not words_in_seg:
                    continue

                chunks = chunk_words_2_to_3(words_in_seg)
                for c_idx, chunk in enumerate(chunks):
                    chunk_start_ms = chunk[0].start_ms
                    chunk_end_ms = chunk[-1].end_ms

                    rel_start = max(0, chunk_start_ms - clip_start_ms)

                    if c_idx + 1 < len(chunks):
                        next_start_rel = max(0, chunks[c_idx + 1][0].start_ms - clip_start_ms)
                        if next_start_rel > rel_start and (next_start_rel - (chunk_end_ms - clip_start_ms)) < 300:
                            rel_end = min(clip_duration_ms, next_start_rel)
                        else:
                            rel_end = min(clip_duration_ms, max(rel_start + 100, chunk_end_ms - clip_start_ms))
                    else:
                        rel_end = min(clip_duration_ms, max(rel_start + 100, chunk_end_ms - clip_start_ms))

                    if rel_end <= rel_start:
                        continue

                    start_str = ms_to_ass_time(rel_start)
                    end_str = ms_to_ass_time(rel_end)

                    def _clean_word(w_str: str) -> str:
                        cw = w_str.replace("{", "(").replace("}", ")").replace("\\", "/")
                        cw = cw.replace("\r\n", r"\N").replace("\n", r"\N").replace("\r", r"\N")
                        if is_uppercase:
                            return cw.upper()
                        elif is_title_case:
                            return css_capitalize(cw)
                        return cw

                    if is_karaoke:
                        dialogue_parts = []
                        for w_idx, w in enumerate(chunk):
                            w_rel_start = max(0, w.start_ms - clip_start_ms)
                            if w_idx + 1 < len(chunk):
                                next_w_rel_start = max(0, chunk[w_idx + 1].start_ms - clip_start_ms)
                                w_dur_ms = max(50, next_w_rel_start - w_rel_start)
                            else:
                                w_dur_ms = max(50, rel_end - w_rel_start)
                            w_dur_cs = max(1, int(w_dur_ms / 10))
                            clean_word = _clean_word(w.word)
                            dialogue_parts.append(f"{{\\k{w_dur_cs}}}{clean_word}")
                        formatted_text = " ".join(dialogue_parts)
                    else:
                        clean_words = [_clean_word(w.word) for w in chunk]
                        formatted_text = " ".join(clean_words)

                    if formatted_text:
                        if use_exact_pos:
                            formatted_text = f"{{{pos_tag}}}{formatted_text}"
                        sub_events.append(f"Dialogue: 0,{start_str},{end_str},Default,,0,0,0,,{formatted_text}")

    all_events = sub_events + title_events
    content = header + "\n".join(all_events) + "\n"
    with open(output_ass_path, "w", encoding="utf-8") as f:
        f.write(content)

    return output_ass_path

def compute_crop_filter(
    src_w: int,
    src_h: int,
    target_aspect: str,
    crop_x_percent: float,
    resolution_preset: str,
    crop_mode: str = "crop", canvas_bg_color: str = "#000000"
) -> tuple[str, int, int]:
    """
    Computes mathematically robust crop & scale filter chains for ANY source aspect ratio.
    Ensures dimensions and offsets are strictly even numbers and clamped to source bounds.
    Supports both 'crop' (fill & pan/scan) and 'fit' (fit to screen with letterbox/pillarbox).
    """
    # Clamp crop percentage strictly between 0.0 and 1.0
    crop_x_percent = max(0.0, min(1.0, float(crop_x_percent)))

    # Force even input dimensions
    src_w = (src_w // 2) * 2
    src_h = (src_h // 2) * 2

    # FIT TO SCREEN (Letterbox / Pillarbox) MODE
    if crop_mode in {"fit", "fit_solid", "fit_blur"}:
        if target_aspect == "9:16":
            if resolution_preset == "1080p":
                target_w, target_h = 1080, 1920
            elif resolution_preset == "720p":
                target_w, target_h = 720, 1280
            else:
                target_h = (src_h // 2) * 2
                target_w = int(target_h * 9.0 / 16.0)
                target_w = (target_w // 2) * 2
        elif target_aspect == "1:1":
            if resolution_preset == "1080p":
                target_w, target_h = 1080, 1080
            elif resolution_preset == "720p":
                target_w, target_h = 720, 720
            else:
                side = min(src_w, src_h)
                target_w = target_h = (side // 2) * 2
        elif target_aspect == "4:5":
            if resolution_preset == "1080p":
                target_w, target_h = 1080, 1350
            elif resolution_preset == "720p":
                target_w, target_h = 720, 900
            else:
                target_h = (src_h // 2) * 2
                target_w = int(target_h * 4.0 / 5.0)
                target_w = (target_w // 2) * 2
        elif target_aspect == "source":
            target_w, target_h = src_w, src_h
        else: # 16:9 Landscape
            if resolution_preset == "1080p":
                target_w, target_h = 1920, 1080
            elif resolution_preset == "720p":
                target_w, target_h = 1280, 720
            else:
                target_w = (src_w // 2) * 2
                target_h = int(target_w * 9.0 / 16.0)
                target_h = (target_h // 2) * 2

        target_w = (target_w // 2) * 2
        target_h = (target_h // 2) * 2

        foreground_scale = f"scale=w={target_w}:h={target_h}:force_original_aspect_ratio=decrease,setsar=1"
        if crop_mode == "fit_blur":
            filter_str = foreground_scale
        else:
            color_value = "0x" + canvas_bg_color.lstrip("#") if crop_mode == "fit_solid" else "black"
            filter_str = (
                f"scale=w={target_w}:h={target_h}:force_original_aspect_ratio=decrease,"
                f"pad=w={target_w}:h={target_h}:x='(ow-iw)/2':y='(oh-ih)/2':color={color_value},"
                f"setsar=1"
            )
        return filter_str, target_w, target_h

    if target_aspect == "9:16":
        if resolution_preset == "1080p":
            target_w, target_h = 1080, 1920
        elif resolution_preset == "720p":
            target_w, target_h = 720, 1280
        else:
            target_h = (src_h // 2) * 2
            target_w = int(target_h * 9.0 / 16.0)
            target_w = (target_w // 2) * 2
        aspect_ratio_num = 9.0 / 16.0

        ideal_crop_w = src_h * aspect_ratio_num
        if ideal_crop_w <= src_w:
            # Standard: source is wider than 9:16 (e.g. 16:9 landscape)
            crop_w = int(ideal_crop_w)
            crop_w = (crop_w // 2) * 2
            crop_h = src_h
            max_offset = max(0, src_w - crop_w)
            offset_x = int(max_offset * crop_x_percent)
            offset_x = min(max_offset, (offset_x // 2) * 2)
            offset_x = max(0, offset_x)
            offset_y = 0
        else:
            # Source is narrower than 9:16 (e.g. 9:19.5 smartphone video)
            crop_w = src_w
            crop_h = int(src_w / aspect_ratio_num)
            crop_h = min(src_h, (crop_h // 2) * 2)
            offset_x = 0
            offset_y = max(0, (src_h - crop_h) // 2)
            offset_y = (offset_y // 2) * 2

        filter_str = f"crop={crop_w}:{crop_h}:{offset_x}:{offset_y},scale={target_w}:{target_h},setsar=1"
        return filter_str, target_w, target_h

    elif target_aspect == "1:1":
        if resolution_preset == "1080p":
            target_w, target_h = 1080, 1080
        elif resolution_preset == "720p":
            target_w, target_h = 720, 720
        else:
            side = min(src_w, src_h)
            target_w = (side // 2) * 2
            target_h = target_w

        side = min(src_w, src_h)
        side = (side // 2) * 2

        if src_w >= src_h:
            max_offset = max(0, src_w - side)
            offset_x = int(max_offset * crop_x_percent)
            offset_x = min(max_offset, (offset_x // 2) * 2)
            offset_x = max(0, offset_x)
            offset_y = 0
        else:
            offset_x = 0
            offset_y = max(0, (src_h - side) // 2)
            offset_y = (offset_y // 2) * 2

        filter_str = f"crop={side}:{side}:{offset_x}:{offset_y},scale={target_w}:{target_h},setsar=1"
        return filter_str, target_w, target_h

    elif target_aspect == "4:5":
        if resolution_preset == "1080p":
            target_w, target_h = 1080, 1350
        elif resolution_preset == "720p":
            target_w, target_h = 720, 900
        else:
            target_h = (src_h // 2) * 2
            target_w = int(target_h * 4.0 / 5.0)
            target_w = (target_w // 2) * 2

        aspect_ratio_num = 4.0 / 5.0
        ideal_crop_w = src_h * aspect_ratio_num
        if ideal_crop_w <= src_w:
            crop_w = int(ideal_crop_w)
            crop_w = (crop_w // 2) * 2
            crop_h = src_h
            max_offset = max(0, src_w - crop_w)
            offset_x = int(max_offset * crop_x_percent)
            offset_x = min(max_offset, (offset_x // 2) * 2)
            offset_x = max(0, offset_x)
            offset_y = 0
        else:
            crop_w = src_w
            crop_h = int(src_w / aspect_ratio_num)
            crop_h = min(src_h, (crop_h // 2) * 2)
            offset_x = 0
            offset_y = max(0, (src_h - crop_h) // 2)
            offset_y = (offset_y // 2) * 2

        filter_str = f"crop={crop_w}:{crop_h}:{offset_x}:{offset_y},scale={target_w}:{target_h},setsar=1"
        return filter_str, target_w, target_h

    else:
        # 16:9 Landscape
        if resolution_preset == "1080p":
            target_w, target_h = 1920, 1080
        elif resolution_preset == "720p":
            target_w, target_h = 1280, 720
        else:
            target_w = (src_w // 2) * 2
            target_h = int(target_w * 9.0 / 16.0)
            target_h = (target_h // 2) * 2

        aspect_ratio_num = 16.0 / 9.0

        ideal_crop_h = src_w / aspect_ratio_num
        if ideal_crop_h <= src_h:
            # Source is taller than 16:9 (e.g. 4:3 or 1:1)
            crop_w = src_w
            crop_h = int(ideal_crop_h)
            crop_h = (crop_h // 2) * 2
            offset_x = 0
            offset_y = max(0, (src_h - crop_h) // 2)
            offset_y = (offset_y // 2) * 2
            filter_str = f"crop={crop_w}:{crop_h}:{offset_x}:{offset_y},scale={target_w}:{target_h},setsar=1"
        else:
            # Source is wider than 16:9 (e.g. 21:9 ultrawide)
            crop_w = int(src_h * aspect_ratio_num)
            crop_w = (crop_w // 2) * 2
            crop_h = src_h
            max_offset = max(0, src_w - crop_w)
            offset_x = int(max_offset * crop_x_percent)
            offset_x = min(max_offset, (offset_x // 2) * 2)
            offset_x = max(0, offset_x)
            offset_y = 0
            filter_str = f"crop={crop_w}:{crop_h}:{offset_x}:{offset_y},scale={target_w}:{target_h},setsar=1"

        return filter_str, target_w, target_h

def _run_ffmpeg_export_process(
    cmd: List[str],
    cwd: str,
    duration_sec: float,
    clip_title: str,
    progress_callback: Optional[Callable[[float, str], None]] = None,
    startupinfo = None
) -> Tuple[int, str]:
    """
    Executes FFmpeg with real-time progress parsing and thread-safe cancellation.
    Returns (returncode, stderr_output).
    """
    stderr_lines = []

    def _capture_stderr(pipe):
        try:
            for l in pipe:
                stderr_lines.append(l)
        except Exception:
            pass

    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        startupinfo=startupinfo,
        bufsize=1
    )

    with _export_lock:
        global _active_export_proc
        _active_export_proc = proc

    err_thread = threading.Thread(target=_capture_stderr, args=(proc.stderr,), daemon=True)
    err_thread.start()

    last_reported_pct = 10.0
    try:
        if proc.stdout:
            for line in proc.stdout:
                if is_export_cancelled():
                    break
                line_str = line.strip()
                if line_str.startswith("out_time_us="):
                    try:
                        raw_us = line_str.split("=", 1)[1]
                        us_val = int(raw_us)
                        if us_val > 0 and duration_sec > 0:
                            current_sec = us_val / 1000000.0
                            pct = min(98.0, max(10.0, 10.0 + (current_sec / duration_sec) * 88.0))
                            if pct - last_reported_pct >= 2.0 or pct >= 98.0:
                                last_reported_pct = pct
                                if progress_callback:
                                    progress_callback(pct, f"Rendering video & captions ({pct:.0f}%)...")
                    except Exception:
                        pass
                elif line_str.startswith("progress=end"):
                    if progress_callback:
                        progress_callback(99.0, "Finalizing container metadata...")
    finally:
        proc.wait()
        err_thread.join(timeout=1.0)
        with _export_lock:
            _active_export_proc = None

    stderr_text = "".join(stderr_lines)
    return proc.returncode, stderr_text


def export_clip(
    source_media: MediaMetadata,
    clip: NormalizedClip,
    transcript: Optional[TranscriptData],
    settings: ProjectSettings,
    output_dir: str,
    progress_callback: Optional[Callable[[float, str], None]] = None
) -> str:
    """
    Renders and exports a single clip with aspect ratio reframing,
    optional burned-in subtitles, and hardware acceleration.
    """
    output_dir = os.path.abspath(output_dir)
    os.makedirs(output_dir, exist_ok=True)

    title_slug = re.sub(r"[^\w\s-]", "", clip.title).strip().replace(" ", "_")[:35]
    if not title_slug:
        title_slug = "clip"
    # Clip IDs originate in editable project files and must never become paths or
    # FFmpeg filter syntax. Keep a readable, filesystem-safe identifier.
    clip_id_slug = re.sub(r"[^A-Za-z0-9_-]", "_", str(clip.id)).strip("_")[:80] or "clip"
    output_filename = f"{clip_id_slug}_{title_slug}.mp4"
    output_path = os.path.abspath(os.path.join(output_dir, output_filename))

    # Preserve previous exports instead of silently replacing them.
    suffix = 2
    while os.path.exists(output_path):
        output_filename = f"{clip_id_slug}_{title_slug}_{suffix}.mp4"
        output_path = os.path.abspath(os.path.join(output_dir, output_filename))
        suffix += 1

    start_sec = clip.start_ms / 1000.0
    end_sec = clip.end_ms / 1000.0
    duration_sec = end_sec - start_sec

    if duration_sec <= 0:
        raise ValueError(f"ERR_EXPORT_INVALID_DURATION: Clip duration must be > 0 (got {duration_sec}s)")

    is_hook_active = bool(
        getattr(settings, "hook_to_context_enabled", False) and
        getattr(clip, "hook_start_ms", None) is not None and
        getattr(clip, "hook_end_ms", None) is not None and
        (min(clip.end_ms, clip.hook_end_ms) - max(clip.start_ms, clip.hook_start_ms)) >= 1000
    )
    is_silence_active = bool(
        getattr(settings, "remove_silences_enabled", False) and
        bool(getattr(clip, "detected_silences", None))
    )
    is_censor_active = bool(getattr(settings, "auto_censor_enabled", False))

    edit_plan = None
    if getattr(clip, "edit_plan", None):
        if isinstance(clip.edit_plan, EditPlan):
            edit_plan = clip.edit_plan
        elif isinstance(clip.edit_plan, dict):
            try:
                edit_plan = EditPlan.model_validate(clip.edit_plan)
            except Exception:
                edit_plan = None

    if edit_plan:
        is_stale = (
            edit_plan.source_start_ms != clip.start_ms or
            edit_plan.source_end_ms != clip.end_ms or
            edit_plan.hook_enabled != is_hook_active or
            edit_plan.silence_removal_enabled != is_silence_active or
            edit_plan.censor_enabled != is_censor_active
        )
        if is_stale:
            edit_plan = None

    effective_crop_mode = getattr(clip, "crop_mode", None) or getattr(settings, "crop_mode", "crop")
    has_editing = is_hook_active or is_silence_active or is_censor_active or bool(getattr(clip, 'segments', None)) or (edit_plan is not None and len(edit_plan.segments) > 1) or effective_crop_mode == "fit_blur" or bool(getattr(settings, "loudness_normalization_enabled", False))

    if has_editing:
        if not edit_plan:
            censor_matches = None
            if is_censor_active and transcript and transcript.segments:
                c_words = getattr(settings, "censor_words", None) or ["fuck", "shit", "bitch", "asshole", "damn", "crap"]
                censor_matches = []
                for seg in transcript.segments:
                    if seg.end_ms > clip.start_ms and seg.start_ms < clip.end_ms:
                        if seg.words:
                            for w in seg.words:
                                if w.end_ms > clip.start_ms and w.start_ms < clip.end_ms:
                                    if is_word_censored(w.word, c_words):
                                        censor_matches.append((w.start_ms, w.end_ms, w.word))

            edit_plan = build_edit_plan(
                clip_id=clip.id,
                start_ms=clip.start_ms,
                end_ms=clip.end_ms,
                settings=settings,
                hook_start_ms=getattr(clip, "hook_start_ms", None),
                hook_end_ms=getattr(clip, "hook_end_ms", None),
                detected_silences=getattr(clip, "detected_silences", None),
                censored_words_matches=censor_matches,
                custom_replay_hook=getattr(clip, "replay_hook_in_context", None),
                segments=getattr(clip, "segments", None)
            )

        if settings.subtitle_style.export_srt and (transcript or getattr(clip, "custom_subtitle_text", None)):
            output_stem = os.path.splitext(output_filename)[0]
            srt_path = os.path.join(output_dir, f"{output_stem}.srt")
            generate_srt_file(clip, transcript, srt_path, edit_plan=edit_plan)

        return render_edit_plan(
            source_media=source_media,
            clip=clip,
            edit_plan=edit_plan,
            transcript=transcript,
            settings=settings,
            output_path=output_path,
            is_preview=False,
            progress_callback=progress_callback
        )

    ffmpeg_bin = find_binary("ffmpeg")
    hw_info = detect_hardware_acceleration()

    requested_gpu = (getattr(settings, "gpu_acceleration", "auto") or "auto").lower()
    encoder = "libx264"
    decoder_hwaccel = None

    if requested_gpu == "auto":
        encoder = hw_info.get("recommended_encoder", "libx264")
    elif requested_gpu in ["qsv", "h264_qsv", "intel", "arc"] and hw_info.get("qsv"):
        encoder = "h264_qsv"
    elif requested_gpu in ["nvenc", "h264_nvenc", "nvidia"] and hw_info.get("nvenc"):
        encoder = "h264_nvenc"
    elif requested_gpu in ["amf", "h264_amf", "amd"] and hw_info.get("amf"):
        encoder = "h264_amf"
    elif requested_gpu in ["cpu", "libx264"]:
        encoder = "libx264"
    else:
        # Fall back to recommended encoder or CPU if requested encoder unavailable
        encoder = hw_info.get("recommended_encoder", "libx264")

    logical_cores = os.cpu_count() or 4
    optimal_threads = str(max(1, min(16, logical_cores - 1)))

    if encoder == "h264_qsv":
        # Optimized for Intel Arc GPU hardware pipeline:
        # -preset faster: maximum throughput with crisp visual fidelity
        # -async_depth 4: hardware frame parallelism in Intel Arc media engine
        # -global_quality 23: ICQ mode for optimal balance of quality and small filesize
        encoder_args = ["-preset", "faster", "-global_quality", "23", "-async_depth", "4"]
        decoder_hwaccel = hw_info.get("recommended_decoder")
    elif encoder == "h264_nvenc":
        # Optimized for NVIDIA NVENC hardware pipeline
        encoder_args = ["-preset", "p4", "-cq", "23"]
        decoder_hwaccel = hw_info.get("recommended_decoder")
    elif encoder == "h264_amf":
        # Optimized for AMD AMF hardware pipeline
        encoder_args = ["-quality", "balanced", "-rc", "cqp", "-qp_i", "22", "-qp_p", "24"]
        decoder_hwaccel = hw_info.get("recommended_decoder")
    else:
        encoder = "libx264"
        encoder_args = ["-preset", "medium", "-crf", "22", "-threads", optimal_threads]
        decoder_hwaccel = None

    crop_x_percent = clip.crop_x_percent if clip.crop_x_percent is not None else settings.crop_x_percent
    crop_mode = getattr(clip, "crop_mode", None) or getattr(settings, "crop_mode", "crop")
    canvas_bg_color = getattr(clip, "canvas_bg_color", None) or getattr(settings, "canvas_bg_color", "#000000")
    base_filter, target_w, target_h = compute_crop_filter(
        source_media.width,
        source_media.height,
        settings.aspect_ratio,
        crop_x_percent,
        settings.resolution,
        crop_mode=crop_mode,
        canvas_bg_color=canvas_bg_color
    )

    filter_chains = [base_filter]
    ass_filename = None

    if settings.subtitle_style.export_srt and (transcript or getattr(clip, "custom_subtitle_text", None)):
        output_stem = os.path.splitext(output_filename)[0]
        srt_path = os.path.join(output_dir, f"{output_stem}.srt")
        generate_srt_file(clip, transcript, srt_path, edit_plan=edit_plan)

    should_burn_subtitles = getattr(clip, "subtitle_burn_in", None)
    if should_burn_subtitles is None:
        should_burn_subtitles = bool(settings.subtitle_style.burn_in)
    else:
        should_burn_subtitles = bool(should_burn_subtitles)
    title_text = (getattr(clip, "on_screen_text", None) or clip.title or "").strip()
    is_title_enabled = getattr(clip, "on_screen_text_enabled", True) is not False
    global_burn_title = getattr(settings, "burn_in_title", True) is not False
    should_burn_title = is_title_enabled and global_burn_title and bool(title_text)

    if should_burn_subtitles or should_burn_title:
        ass_filename = f"{clip_id_slug}_temp.ass"
        ass_path = os.path.join(output_dir, ass_filename)
        generate_ass_file(
            clip,
            transcript,
            settings.subtitle_style,
            ass_path,
            target_w,
            target_h,
            include_subtitles=should_burn_subtitles,
            include_title=should_burn_title,
            preview_canvas_height=getattr(settings, "preview_canvas_height", None)
        )
        escaped_ass = ass_filename.replace("\\", "/").replace(":", "\\:").replace("'", "'\\\\''")
        filter_chains.append(f"subtitles='{escaped_ass}'")

    # Check for logo / watermark overlay
    eff_logo_path = getattr(clip, "logo_path", None) or getattr(settings, "logo_path", None)
    eff_logo_enabled = getattr(clip, "logo_enabled", None)
    if eff_logo_enabled is None:
        eff_logo_enabled = getattr(settings, "logo_enabled", False)

    should_burn_logo = bool(eff_logo_enabled and eff_logo_path and os.path.isfile(eff_logo_path))
    complex_filter = None
    complex_fallback_filter = None

    if should_burn_logo:
        logo_w_pct = getattr(clip, "logo_width_percent", None) or getattr(settings, "logo_width_percent", 0.18) or 0.18
        logo_pos_x = getattr(clip, "logo_pos_x_percent", None) or getattr(settings, "logo_pos_x_percent", 0.85) or 0.85
        logo_pos_y = getattr(clip, "logo_pos_y_percent", None) or getattr(settings, "logo_pos_y_percent", 0.12) or 0.12
        logo_opacity = getattr(clip, "logo_opacity", None) or getattr(settings, "logo_opacity", 1.0) or 1.0

        logo_target_w = max(16, int(round(target_w * max(0.04, min(0.70, float(logo_w_pct))))))
        logo_target_w = (logo_target_w // 2) * 2

        logo_center_x = int(target_w * max(0.0, min(1.0, float(logo_pos_x))))
        logo_center_y = int(target_h * max(0.0, min(1.0, float(logo_pos_y))))
        x_expr = f"max(0,{logo_center_x}-w/2)"
        y_expr = f"max(0,{logo_center_y}-h/2)"

        escaped_logo = eff_logo_path.replace("\\", "/").replace(":", "\\:").replace("'", "'\\\\''")
        alpha_val = max(0.05, min(1.0, float(logo_opacity)))

        sub_chain = ""
        if should_burn_subtitles or should_burn_title:
            sub_chain = f",subtitles='{escaped_ass}'"

        nv12_chain = ",format=nv12" if encoder != "libx264" else ""
        complex_filter = (
            f"[0:v]{base_filter}[base];"
            f"movie='{escaped_logo}',scale=w={logo_target_w}:h=-1,format=rgba,colorchannelmixer=aa={alpha_val:.2f}[logo];"
            f"[base][logo]overlay=x='{x_expr}':y='{y_expr}'{sub_chain}{nv12_chain}[outv]"
        )
        complex_fallback_filter = (
            f"[0:v]{base_filter}[base];"
            f"movie='{escaped_logo}',scale=w={logo_target_w}:h=-1,format=rgba,colorchannelmixer=aa={alpha_val:.2f}[logo];"
            f"[base][logo]overlay=x='{x_expr}':y='{y_expr}'{sub_chain}[outv]"
        )

    # If encoding on hardware, align pixel format to native nv12 to eliminate conversion overhead
    if encoder != "libx264":
        filter_chains.append("format=nv12")

    combined_filter = ",".join(filter_chains)

    if progress_callback:
        progress_callback(10.0, f"Exporting {clip.title} ({duration_sec:.1f}s) via {encoder}...")

    cmd = [ffmpeg_bin, "-y"]
    if decoder_hwaccel:
        cmd.extend(["-hwaccel", decoder_hwaccel])
    cmd.extend([
        "-ss", f"{start_sec:.3f}",
        "-to", f"{end_sec:.3f}",
        "-i", source_media.file_path,
    ])
    if should_burn_logo and complex_filter:
        cmd.extend([
            "-filter_complex", complex_filter,
            "-map", "[outv]",
            "-map", "0:a?",
        ])
    else:
        cmd.extend([
            "-vf", combined_filter,
        ])
    cmd.extend([
        "-c:v", encoder
    ])
    cmd.extend(encoder_args)
    cmd.extend([
        "-c:a", "aac",
        "-b:a", "192k",
        "-ac", "2",
        "-ar", "48000",
        "-movflags", "+faststart",
        "-progress", "pipe:1",
        "-nostats",
        output_filename
    ])

    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

    reset_export_cancellation()
    retcode = -1
    last_stderr = ""
    try:
        retcode, last_stderr = _run_ffmpeg_export_process(
            cmd=cmd,
            cwd=output_dir,
            duration_sec=duration_sec,
            clip_title=clip.title,
            progress_callback=progress_callback,
            startupinfo=startupinfo
        )

        if is_export_cancelled():
            raise RuntimeError("Export cancelled by user.")

        if retcode != 0 and encoder != "libx264":
            encoder_pos = cmd.index("-c:v")
            audio_pos = cmd.index("-c:a", encoder_pos)
            original_prefix = cmd[:encoder_pos]
            original_suffix = cmd[audio_pos:]
            logical_cores = os.cpu_count() or 4

            for fallback_encoder in _get_encoder_fallback_order(encoder, hw_info):
                if is_export_cancelled():
                    raise RuntimeError("Export cancelled by user.")
                if progress_callback:
                    progress_callback(30.0, f"{encoder} failed; retrying with {fallback_encoder}...")

                fallback_prefix = []
                index = 0
                while index < len(original_prefix):
                    if original_prefix[index] == "-hwaccel":
                        index += 2
                        continue
                    fallback_prefix.append(original_prefix[index])
                    index += 1

                if "-filter_complex" in fallback_prefix:
                    filter_index = fallback_prefix.index("-filter_complex") + 1
                    fallback_filter = complex_filter
                    if fallback_encoder == "libx264" and complex_fallback_filter:
                        fallback_filter = complex_fallback_filter
                    fallback_prefix[filter_index] = fallback_filter
                elif fallback_encoder == "libx264":
                    filter_index = fallback_prefix.index("-vf") + 1
                    fallback_prefix[filter_index] = combined_filter.replace(",format=nv12", "")

                if fallback_encoder == "h264_nvenc":
                    fallback_args = ["-preset", "p4", "-cq", "23"]
                elif fallback_encoder == "h264_qsv":
                    fallback_args = ["-preset", "faster", "-global_quality", "23", "-async_depth", "4"]
                elif fallback_encoder == "h264_amf":
                    fallback_args = ["-quality", "balanced", "-rc", "cqp", "-qp_i", "22", "-qp_p", "24"]
                else:
                    fallback_args = ["-preset", "fast", "-crf", "22", "-threads", optimal_threads]

                fallback_cmd = fallback_prefix + ["-c:v", fallback_encoder] + fallback_args + original_suffix
                retcode, last_stderr = _run_ffmpeg_export_process(
                    cmd=fallback_cmd,
                    cwd=output_dir,
                    duration_sec=duration_sec,
                    clip_title=clip.title,
                    progress_callback=progress_callback,
                    startupinfo=startupinfo
                )
                if retcode == 0:
                    break
    finally:
        # Guarantee cleanup of temporary subtitle file in all exit paths
        if ass_filename:
            temp_ass_path = os.path.join(output_dir, ass_filename)
            if os.path.exists(temp_ass_path):
                try:
                    os.remove(temp_ass_path)
                except OSError:
                    pass

    if retcode != 0 or not os.path.exists(output_path):
        err_msg = last_stderr.strip() or "Unknown FFmpeg export error"
        raise RuntimeError(f"ERR_EXPORT_FAILED: Export failed for clip '{clip.id}': {err_msg}")

    file_size = os.path.getsize(output_path)
    if file_size < 1024:
        raise RuntimeError(f"ERR_EXPORT_CORRUPT: Exported file is too small ({file_size} bytes)")

    if progress_callback:
        progress_callback(100.0, f"Export complete: {output_filename}")

    return output_path


def _build_canvas_filter_graph(input_label, output_label, base_filter, crop_mode, target_w, target_h, blur_strength=20):
    """Build a deterministic FFmpeg graph for validated canvas settings."""
    if crop_mode != "fit_blur":
        return f"[{input_label}]{base_filter}[{output_label}]"

    blur = max(0, min(50, int(blur_strength)))
    blur_filter = f",boxblur=luma_radius={blur}:luma_power=2" if blur > 0 else ""
    return (
        f"[{input_label}]split=2[canvasbgsrc][canvasfgsrc];"
        f"[canvasbgsrc]scale=w={target_w}:h={target_h}:force_original_aspect_ratio=increase,"
        f"crop=w={target_w}:h={target_h}:x='trunc((in_w-out_w)/2)':y='trunc((in_h-out_h)/2)'"
        f"{blur_filter},eq=brightness=-0.15[canvasbg];"
        f"[canvasfgsrc]scale=w={target_w}:h={target_h}:force_original_aspect_ratio=decrease,setsar=1[canvasfg];"
        f"[canvasbg][canvasfg]overlay=x=(W-w)/2:y=(H-h)/2:shortest=1[{output_label}]"
    )
def render_edit_plan(
    source_media: MediaMetadata,
    clip: NormalizedClip,
    edit_plan: EditPlan,
    transcript: Optional[TranscriptData],
    settings: ProjectSettings,
    output_path: str,
    is_preview: bool = False,
    progress_callback: Optional[Callable[[float, str], None]] = None
) -> str:
    """
    Unified rendering engine for both fast preview proxies and full-quality export.
    Consistently executes Silence Removal, Hook to Context, and Auto-Censor audio effects.
    """
    output_path = os.path.abspath(output_path)
    output_dir = os.path.dirname(output_path)
    os.makedirs(output_dir, exist_ok=True)
    output_filename = os.path.basename(output_path)

    clip_id_slug = re.sub(r"[^A-Za-z0-9_-]", "_", str(clip.id)).strip("_")[:80] or "clip"
    ffmpeg_bin = find_binary("ffmpeg")
    has_audio = getattr(source_media, "has_audio", True)
    total_out_dur_sec = max(0.5, edit_plan.output_duration_ms / 1000.0)

    # Resolution & Crop
    crop_x_percent = clip.crop_x_percent if clip.crop_x_percent is not None else settings.crop_x_percent
    crop_mode = getattr(clip, "crop_mode", None) or getattr(settings, "crop_mode", "crop")
    canvas_bg_color = getattr(clip, "canvas_bg_color", None) or getattr(settings, "canvas_bg_color", "#000000")
    res_setting = "720p" if is_preview else settings.resolution
    base_filter, target_w, target_h = compute_crop_filter(
        source_media.width,
        source_media.height,
        settings.aspect_ratio,
        crop_x_percent,
        res_setting,
        crop_mode=crop_mode,
        canvas_bg_color=canvas_bg_color
    )

    # Subtitles & Title
    should_burn_subtitles = getattr(clip, "subtitle_burn_in", None)
    if should_burn_subtitles is None:
        should_burn_subtitles = bool(settings.subtitle_style.burn_in)
    else:
        should_burn_subtitles = bool(should_burn_subtitles)

    title_text = (getattr(clip, "on_screen_text", None) or clip.title or "").strip()
    is_title_enabled = getattr(clip, "on_screen_text_enabled", True) is not False
    global_burn_title = getattr(settings, "burn_in_title", True) is not False
    should_burn_title = is_title_enabled and global_burn_title and bool(title_text)

    ass_filename = None
    if should_burn_subtitles or should_burn_title:
        ass_filename = f"{clip_id_slug}_{'prev' if is_preview else 'exp'}_temp.ass"
        ass_path = os.path.join(output_dir, ass_filename)
        generate_ass_file(
            clip=clip,
            transcript=transcript,
            style_cfg=settings.subtitle_style,
            output_ass_path=ass_path,
            target_width=target_w,
            target_height=target_h,
            include_subtitles=should_burn_subtitles,
            include_title=should_burn_title,
            edit_plan=edit_plan,
            censor_style=getattr(settings, "censor_caption_style", "f_star_k"),
            censor_words=getattr(settings, "censor_words", None),
            preview_canvas_height=getattr(settings, "preview_canvas_height", None)
        )

    # Logo / Watermark
    eff_logo_path = getattr(clip, "logo_path", None) or getattr(settings, "logo_path", None)
    eff_logo_enabled = getattr(clip, "logo_enabled", None)
    if eff_logo_enabled is None:
        eff_logo_enabled = getattr(settings, "logo_enabled", False)
    should_burn_logo = bool(eff_logo_enabled and eff_logo_path and os.path.isfile(eff_logo_path))

    # Encoder & Hardware Accel
    if is_preview:
        encoder = "libx264"
        encoder_args = ["-preset", "ultrafast", "-crf", "28", "-threads", "0"]
        decoder_hwaccel = None
    else:
        hw_info = detect_hardware_acceleration()
        if hw_info.get('recommended_encoder') == 'libx264':
            hw_info = detect_hardware_acceleration(force_refresh=True)
        requested_gpu = (getattr(settings, "gpu_acceleration", "auto") or "auto").lower()
        if requested_gpu == "auto":
            encoder = hw_info.get("recommended_encoder", "libx264")
        elif requested_gpu in ["qsv", "h264_qsv", "intel", "arc"] and hw_info.get("qsv"):
            encoder = "h264_qsv"
        elif requested_gpu in ["nvenc", "h264_nvenc", "nvidia"] and hw_info.get("nvenc"):
            encoder = "h264_nvenc"
        elif requested_gpu in ["amf", "h264_amf", "amd"] and hw_info.get("amf"):
            encoder = "h264_amf"
        elif requested_gpu in ["cpu", "libx264"]:
            encoder = "libx264"
        else:
            encoder = hw_info.get("recommended_encoder", "libx264")

        if encoder == "h264_qsv":
            encoder_args = ["-preset", "faster", "-global_quality", "23", "-async_depth", "4"]
            decoder_hwaccel = hw_info.get("recommended_decoder")
        elif encoder == "h264_nvenc":
            encoder_args = ["-preset", "p4", "-cq", "23"]
            decoder_hwaccel = hw_info.get("recommended_decoder")
        elif encoder == "h264_amf":
            encoder_args = ["-quality", "balanced", "-rc", "cqp", "-qp_i", "22", "-qp_p", "24"]
            decoder_hwaccel = hw_info.get("recommended_decoder")
        else:
            logical_cores = os.cpu_count() or 4
            encoder_args = ["-preset", "medium", "-crf", "22", "-threads", str(max(1, min(16, logical_cores - 1)))]
            decoder_hwaccel = None

    # Group edit plan segments into contiguous or proximate source clusters
    # This enables fast input seeking (-ss ... -to ... -i) per cluster, preventing FFmpeg
    # from scanning through hours of video from frame 0 and reducing export time by up to 500x.
    # CRITICAL: We preserve output playback sequence (edit_plan.segments) and only group
    # segments into the same cluster if they progress forward monotonically in the source timeline
    # (s.source_start_ms >= prev_s.source_start_ms) and are proximate (<= 3000ms pause, e.g. silence removal).
    # Non-chronological segments (such as Hook-to-Context, where Hook is later in source time than Context start)
    # MUST have separate input streams. Grouping them into one stream forces FFmpeg's concat filter to buffer
    # tens of gigabytes of unconsumed frames in memory while waiting for the earlier stream, leading to OOM
    # crashes and Windows display driver / desktop window manager resets (black screens).
    clusters = []
    cluster_spans = []  # tracks [min_source_start_ms, max_source_end_ms] for each cluster

    for s in edit_plan.segments:
        if not clusters:
            clusters.append([s])
            cluster_spans.append([s.source_start_ms, s.source_end_ms])
        else:
            prev_s = clusters[-1][-1]
            curr_span = cluster_spans[-1]
            if s.source_start_ms >= prev_s.source_start_ms and s.source_start_ms <= curr_span[1] + 3000:
                clusters[-1].append(s)
                curr_span[1] = max(curr_span[1], s.source_end_ms)
            else:
                clusters.append([s])
                cluster_spans.append([s.source_start_ms, s.source_end_ms])

    cluster_info = {}
    for c_idx, cl in enumerate(clusters):
        span = cluster_spans[c_idx]
        c_start = span[0] / 1000.0
        c_end = span[1] / 1000.0
        for s in cl:
            cluster_info[id(s)] = (c_idx, c_start, c_end)

    # Construct Filtergraph Parts
    filter_parts = []
    concat_inputs = []

    for idx, seg in enumerate(edit_plan.segments):
        c_idx, c_start, c_end = cluster_info[id(seg)]
        rel_ss = max(0.0, (seg.source_start_ms / 1000.0) - c_start)
        rel_se = max(rel_ss, (seg.source_end_ms / 1000.0) - c_start)
        filter_parts.append(f"[{c_idx}:v]trim=start={rel_ss:.3f}:end={rel_se:.3f},setpts=PTS-STARTPTS[v{idx}]")
        if has_audio:
            filter_parts.append(f"[{c_idx}:a]atrim=start={rel_ss:.3f}:end={rel_se:.3f},asetpts=PTS-STARTPTS[a{idx}]")
            concat_inputs.append(f"[v{idx}][a{idx}]")
        else:
            concat_inputs.append(f"[v{idx}]")

    num_segs = len(edit_plan.segments)
    if num_segs > 1:
        all_inputs = "".join(concat_inputs)
        if has_audio:
            filter_parts.append(f"{all_inputs}concat=n={num_segs}:v=1:a=1[vcat][acat]")
        else:
            filter_parts.append(f"{all_inputs}concat=n={num_segs}:v=1:a=0[vcat]")
    else:
        filter_parts.append("[v0]null[vcat]")
        if has_audio:
            filter_parts.append("[a0]anull[acat]")

    # Video Pipeline on [vcat]
    sub_chain = ""
    if ass_filename:
        escaped_ass = ass_filename.replace("\\", "/").replace(":", "\\:").replace("'", "'\\\\''")
        sub_chain = f",subtitles='{escaped_ass}'"

    nv12_chain = ",format=nv12" if (encoder != "libx264" and not is_preview) else ""
    blur_strength = clip.blur_strength if getattr(clip, "blur_strength", None) is not None else getattr(settings, "blur_strength", 20)
    canvas_filter_graph = _build_canvas_filter_graph("vcat", "vbase", base_filter, crop_mode, target_w, target_h, blur_strength)

    if should_burn_logo and eff_logo_path:
        logo_w_pct = getattr(clip, "logo_width_percent", None) or getattr(settings, "logo_width_percent", 0.18) or 0.18
        logo_pos_x = getattr(clip, "logo_pos_x_percent", None) or getattr(settings, "logo_pos_x_percent", 0.85) or 0.85
        logo_pos_y = getattr(clip, "logo_pos_y_percent", None) or getattr(settings, "logo_pos_y_percent", 0.12) or 0.12
        logo_opacity = getattr(clip, "logo_opacity", None) or getattr(settings, "logo_opacity", 1.0) or 1.0

        logo_target_w = max(16, int(round(target_w * max(0.04, min(0.70, float(logo_w_pct))))))
        logo_target_w = (logo_target_w // 2) * 2
        logo_center_x = int(target_w * max(0.0, min(1.0, float(logo_pos_x))))
        logo_center_y = int(target_h * max(0.0, min(1.0, float(logo_pos_y))))
        x_expr = f"max(0,{logo_center_x}-w/2)"
        y_expr = f"max(0,{logo_center_y}-h/2)"
        escaped_logo = eff_logo_path.replace("\\", "/").replace(":", "\\:").replace("'", "'\\\\''")
        alpha_val = max(0.05, min(1.0, float(logo_opacity)))

        filter_parts.append(
            f"{canvas_filter_graph};"
            f"movie='{escaped_logo}',scale=w={logo_target_w}:h=-1,format=rgba,colorchannelmixer=aa={alpha_val:.2f}[logo];"
            f"[vbase][logo]overlay=x='{x_expr}':y='{y_expr}'{sub_chain}{nv12_chain}[outv]"
        )
    else:
        post_filters = ",".join(value.lstrip(",") for value in (sub_chain, nv12_chain) if value)
        video_post_chain = post_filters or "null"
        filter_parts.append(f"{canvas_filter_graph};[vbase]{video_post_chain}[outv]")

    # Audio Pipeline on [acat]
    loudness_enabled = bool(getattr(settings, "loudness_normalization_enabled", False))
    audio_output_label = "a_pre_loudnorm" if loudness_enabled else "outa"
    if has_audio:
        audio_effects = edit_plan.audio_effects if edit_plan.censor_enabled else []
        if audio_effects:
            duck_conditions = []
            beep_effects = []
            for eff in audio_effects:
                st = max(0.0, eff.output_start_ms / 1000.0)
                et = min(total_out_dur_sec, eff.output_end_ms / 1000.0)
                if et > st:
                    duck_conditions.append(f"between(t,{st:.3f},{et:.3f})")
                    if eff.type == "beep":
                        beep_effects.append((st, et, et - st))

            if duck_conditions:
                combined_cond = "+".join(duck_conditions)
                filter_parts.append(f"[acat]volume=enable='{combined_cond}':volume=0[ducked]")
            else:
                filter_parts.append("[acat]anull[ducked]")

            if beep_effects:
                freq = getattr(settings, "censor_beep_frequency", 1000) or 1000
                beep_tags = ["[ducked]"]
                for b_idx, (b_st, b_et, b_dur) in enumerate(beep_effects):
                    b_tag = f"[b{b_idx}]"
                    b_delayed = f"[del_b{b_idx}]"
                    del_ms = int(round(b_st * 1000))
                    filter_parts.append(f"sine=frequency={freq}:duration={b_dur:.3f},aformat=channel_layouts=stereo{b_tag}")
                    filter_parts.append(f"{b_tag}adelay={del_ms}|{del_ms}{b_delayed}")
                    beep_tags.append(b_delayed)
                amix_inputs = len(beep_tags)
                all_beeps_str = "".join(beep_tags)
                filter_parts.append(f"{all_beeps_str}amix=inputs={amix_inputs}:duration=first:dropout_transition=0:normalize=0[{audio_output_label}]")
            else:
                filter_parts.append(f"[ducked]anull[{audio_output_label}]")
        else:
            filter_parts.append(f"[acat]anull[{audio_output_label}]")
    else:
        filter_parts.append(f"aevalsrc=0:d={total_out_dur_sec:.3f}[{audio_output_label}]")

    if loudness_enabled:
        filter_parts.append(f"[{audio_output_label}]loudnorm=I=-16:TP=-1.5:LRA=11[outa]")

    complex_filter = ";".join(filter_parts)

    cmd = [ffmpeg_bin, "-y"]

    # Fast input seek per cluster: prevents decoding unneeded video hours before the clip
    for c_idx, cl in enumerate(clusters):
        span = cluster_spans[c_idx]
        cl_start = span[0] / 1000.0
        cl_end = span[1] / 1000.0
        # Add 1.0s safety buffer to cl_end so FFmpeg demuxer doesn't cut off frames or samples
        # right before trim/atrim filter rel_se (the trim filter precisely enforces the cutoff)
        cl_end_seek = cl_end + 1.0
        if getattr(source_media, "duration_ms", 0) > 0:
            cl_end_seek = min(source_media.duration_ms / 1000.0, cl_end_seek)
        if decoder_hwaccel and not is_preview:
            cmd.extend(["-hwaccel", decoder_hwaccel])
        cmd.extend([
            "-ss", f"{cl_start:.3f}",
            "-to", f"{cl_end_seek:.3f}",
            "-i", source_media.file_path
        ])

    cmd.extend([
        "-filter_complex", complex_filter,
        "-map", "[outv]",
        "-map", "[outa]",
        "-c:v", encoder,
    ])
    cmd.extend(encoder_args)
    cmd.extend([
        "-c:a", "aac",
        "-b:a", "128k" if is_preview else "192k",
        "-ac", "2",
        "-ar", "48000",
        "-movflags", "+faststart",
        "-progress", "pipe:1",
        "-nostats",
        output_path
    ])

    if progress_callback:
        mode_label = "preview proxy" if is_preview else "final render"
        progress_callback(15.0, f"Rendering {mode_label} ({total_out_dur_sec:.1f}s)...")

    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

    reset_export_cancellation()
    retcode, last_stderr = _run_ffmpeg_export_process(
        cmd=cmd,
        cwd=output_dir,
        duration_sec=total_out_dur_sec,
        clip_title=clip.title,
        progress_callback=progress_callback,
        startupinfo=startupinfo
    )

    if retcode != 0 and encoder != "libx264" and not is_preview:
        encoder_pos = cmd.index("-c:v")
        audio_pos = cmd.index("-c:a", encoder_pos)
        original_prefix = cmd[:encoder_pos]
        original_suffix = cmd[audio_pos:]
        logical_cores = os.cpu_count() or 4

        for fallback_encoder in _get_encoder_fallback_order(encoder, hw_info):
            if is_export_cancelled():
                raise RuntimeError("Export cancelled by user.")
            if progress_callback:
                progress_callback(25.0, f"{encoder} failed; retrying with {fallback_encoder}...")

            fallback_prefix = []
            index = 0
            while index < len(original_prefix):
                if original_prefix[index] == "-hwaccel":
                    index += 2
                    continue
                fallback_prefix.append(original_prefix[index])
                index += 1

            filter_index = fallback_prefix.index("-filter_complex") + 1
            fallback_filter_parts = filter_parts
            if fallback_encoder == "libx264":
                fallback_filter_parts = [part.replace(",format=nv12", "") for part in filter_parts]
            fallback_prefix[filter_index] = ";".join(fallback_filter_parts)

            if fallback_encoder == "h264_nvenc":
                fallback_args = ["-preset", "p4", "-cq", "23"]
            elif fallback_encoder == "h264_qsv":
                fallback_args = ["-preset", "faster", "-global_quality", "23", "-async_depth", "4"]
            elif fallback_encoder == "h264_amf":
                fallback_args = ["-quality", "balanced", "-rc", "cqp", "-qp_i", "22", "-qp_p", "24"]
            else:
                fallback_args = ["-preset", "medium", "-crf", "22", "-threads", str(max(1, min(16, logical_cores - 1)))]

            fallback_cmd = fallback_prefix + ["-c:v", fallback_encoder] + fallback_args + original_suffix
            retcode, last_stderr = _run_ffmpeg_export_process(
                cmd=fallback_cmd,
                cwd=output_dir,
                duration_sec=total_out_dur_sec,
                clip_title=clip.title,
                progress_callback=progress_callback,
                startupinfo=startupinfo
            )
            if retcode == 0:
                break
    if ass_filename:
        temp_ass_path = os.path.join(output_dir, ass_filename)
        if os.path.exists(temp_ass_path):
            try:
                os.remove(temp_ass_path)
            except OSError:
                pass

    if retcode != 0 or not os.path.exists(output_path):
        err_msg = last_stderr.strip() or "Unknown FFmpeg rendering error"
        raise RuntimeError(f"ERR_RENDER_FAILED: Rendering failed: {err_msg}")

    st = os.stat(output_path)
    if st.st_size < 1024:
        raise RuntimeError(f"ERR_RENDER_CORRUPT: Output file is too small ({st.st_size} bytes)")

    probe = probe_media_file(output_path)
    if not probe.has_video:
        raise RuntimeError("ERR_RENDER_INVALID: Output contains no video stream.")
    if has_audio and not probe.has_audio:
        raise RuntimeError("ERR_RENDER_INVALID: Output is missing expected audio stream.")

    if progress_callback:
        progress_callback(100.0, "Rendering complete.")

    return output_path

def generate_preview_proxy(
    source_media: MediaMetadata,
    clip: NormalizedClip,
    edit_plan: EditPlan,
    transcript: Optional[TranscriptData],
    settings: ProjectSettings,
    preview_output_path: str,
    progress_callback: Optional[Callable[[float, str], None]] = None
) -> str:
    """
    Renders an ultra-fast, browser-compatible preview proxy for a clip with an EditPlan.
    Runs ffprobe validation on the resulting proxy.
    """
    return render_edit_plan(
        source_media=source_media,
        clip=clip,
        edit_plan=edit_plan,
        transcript=transcript,
        settings=settings,
        output_path=preview_output_path,
        is_preview=True,
        progress_callback=progress_callback
    )

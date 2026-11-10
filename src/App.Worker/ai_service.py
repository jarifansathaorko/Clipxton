"""
AI Service & Manual Handoff Provider for AI Clipper.
Handles:
1. Zero-extra-cost Manual Handoff Packets for ChatGPT / Claude / Gemini with chunking for long transcripts.
2. Strict JSON validation, deduplication, timestamp normalization, and millisecond auto-correction.
3. Optional direct API integrations (OpenAI, Google Gemini, Anthropic Claude).
"""

import os
import sys
import json
import re
import uuid
import requests
from typing import Dict, Any, List, Optional, Tuple

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
from models import (
    TranscriptData,
    NormalizedClip,
    RawClipSuggestion,
    AIClipResponse
)

def get_core_resource_path(filename: str) -> str:
    """Finds resource file in App.Core in development or PyInstaller frozen bundle."""
    if getattr(sys, 'frozen', False):
        base = getattr(sys, '_MEIPASS', os.path.dirname(sys.executable))
        for cand in [
            os.path.join(base, "App.Core", filename),
            os.path.join(base, filename),
            os.path.join(os.path.dirname(sys.executable), "App.Core", filename)
        ]:
            if os.path.exists(cand):
                return cand
    dev_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core", filename))
    if os.path.exists(dev_path):
        return dev_path
    return ""

def load_prompt_templates() -> Dict[str, Any]:
    """Loads prompt templates from Core."""
    path = get_core_resource_path("prompt_templates.json")
    if path and os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {
        "default_genre": "general",
        "genres": {
            "general": {
                "name": "General Highlights",
                "prompt": "Analyze transcript and output JSON list of top {{num_clips}} clips."
            }
        }
    }

def format_timestamp_ms(ms: int) -> str:
    """Formats ms into MM:SS.mmm"""
    total_sec = max(0, ms) / 1000.0
    minutes = int(total_sec // 60)
    seconds = total_sec % 60
    return f"{minutes:02d}:{seconds:06.3f}"


CONTENT_TYPE_GUIDANCE = {
    "podcast": (
        "PODCAST: Favor compelling exchanges, strong questions, clear opinions, personal stories, "
        "reveals, and clean conversational payoffs. Preserve enough setup to understand each speaker."
    ),
    "irl": (
        "IRL CONTENT: Favor genuine real-world interactions, surprising events, funny or emotional "
        "reactions, and moments with clear context. Do not invent actions absent from the transcript."
    ),
    "gaming": (
        "GAMING CLIPS: Favor clutch plays, close calls, wins, losses, funny reactions, unexpected turns, "
        "and the short setup needed to understand the gameplay moment."
    ),
    "montage_mixup": (
        "MONTAGE MIXUP: Every clip must contain at least two source segments in an intentional "
        "playback order. Lead with a hook or payoff when it improves retention, then add only the "
        "context needed. The final assembled duration is the SUM of segment lengths, excluding gaps "
        "between source timestamps. Set start_sec/end_sec to the earliest/latest source bounds for "
        "compatibility; the segments array defines what is actually assembled."
    ),
}


def normalize_content_type(content_type: Optional[str]) -> str:
    key = str(content_type or "podcast").strip().lower().replace(" ", "_")
    return key if key in CONTENT_TYPE_GUIDANCE else "podcast"


def create_manual_handoff_packet(
    transcript: TranscriptData,
    genre: str = "general",
    content_type: str = "podcast",
    clip_count: int = 10,
    min_duration_sec: int = 15,
    max_duration_sec: int = 60,
    chunk_index: int = 0,
    max_chunk_chars: int = 25000,
    single_prompt: Optional[bool] = None,
    custom_style: Optional[str] = None,
    hook_to_context: bool = False,
    remove_silences: bool = False,
    auto_censor: bool = False
) -> Dict[str, Any]:
    """
    Builds the complete manual handoff packet for the user to copy/paste
    into their personal ChatGPT, Claude, or Gemini web subscription.
    Defaults to single_prompt=True (entire transcript at once for modern LLMs).
    """
    templates = load_prompt_templates()
    genre_data = templates.get("genres", {}).get(genre, templates.get("genres", {}).get("general", {}))
    content_type = normalize_content_type(content_type)

    prompt_template = genre_data.get("prompt", "")
    prompt_text = (
        prompt_template.replace("{{num_clips}}", str(clip_count))
        .replace("{{min_duration}}", str(min_duration_sec))
        .replace("{{max_duration}}", str(max_duration_sec))
    )

    custom_style_block = ""
    if custom_style and custom_style.strip():
        custom_style_block = f"\nCUSTOM STYLE & EDITORIAL FOCUS:\n- Focus specifically on: {custom_style.strip()}\n- Prioritize highlights, topics, tone, and pacing aligning with this focus.\n"

    content_type_block = (
        f"\nCONTENT TYPE: {content_type.replace('_', ' ').upper()}\n"
        f"{CONTENT_TYPE_GUIDANCE[content_type]}\n"
        f"FINAL CLIP LENGTH: Each assembled clip must be between {min_duration_sec} and "
        f"{max_duration_sec} seconds, inclusive. Whenever a clip uses segments, calculate its "
        f"assembled duration as the sum of every segment's end_sec minus start_sec; do not use "
        f"the outer source bounds or count gaps. Aim about one second below the maximum when the "
        f"minimum allows.\n"
    )

    editing_config_lines = []
    if hook_to_context or remove_silences or auto_censor:
        editing_config_lines.append("\nCLIPXTON EDITING CONFIGURATION")
        if hook_to_context:
            editing_config_lines.append("- Hook to Context: ENABLED")
        if remove_silences:
            editing_config_lines.append("- Remove Silences: ENABLED (Processed locally by Clipxton)")
        if auto_censor:
            editing_config_lines.append("- Auto-Censor: ENABLED (Processed locally by Clipxton)")

    if hook_to_context:
        editing_config_lines.append(
            "\nHOOK-TO-CONTEXT REQUIREMENTS:\n"
            "1. Identify a compelling 2–4 second moment within each selected clip (creates curiosity, surprise, or excitement).\n"
            "2. Return its exact original source timestamps in 'edit_plan.hook' (start_sec and end_sec).\n"
            "3. Provide a concise reason why this hook is attention-grabbing."
        )

    if remove_silences:
        editing_config_lines.append(
            "\nSILENCE REMOVAL NOTICE:\n"
            "Silence removal is processed locally by Clipxton using Silero VAD.\n"
            "Do NOT invent silence timestamps or silence-removal instructions."
        )

    if auto_censor:
        editing_config_lines.append(
            "\nAUTO-CENSOR NOTICE:\n"
            "Audio profanity censorship is processed locally by Clipxton using word-level timestamps.\n"
            "Do NOT invent censor timestamps."
        )

    editing_instructions_block = "\n".join(editing_config_lines) + "\n" if editing_config_lines else ""

    # Format transcript lines
    formatted_lines = []
    for seg in transcript.segments:
        start_str = format_timestamp_ms(seg.start_ms)
        end_str = format_timestamp_ms(seg.end_ms)
        speaker = seg.speaker or "speaker_0"
        formatted_lines.append(f"[{start_str} -> {end_str}] {speaker}: {seg.text}")

    full_text = "\n".join(formatted_lines)

    # By default, use single_prompt unless explicitly disabled or max_chunk_chars is overridden in tests
    use_single = True if single_prompt is True else (False if single_prompt is False else (max_chunk_chars == 25000))

    chunks = []
    if use_single or len(full_text) <= max_chunk_chars:
        chunks.append(full_text)
    else:
        current_chunk = []
        current_len = 0
        for line in formatted_lines:
            line_len = len(line) + 1
            if current_len + line_len > max_chunk_chars and current_chunk:
                chunks.append("\n".join(current_chunk))
                current_chunk = [line]
                current_len = line_len
            else:
                current_chunk.append(line)
                current_len += line_len
        if current_chunk:
            chunks.append("\n".join(current_chunk))

    total_chunks = len(chunks)
    safe_chunk_idx = min(max(0, chunk_index), total_chunks - 1)
    chunk_transcript_text = chunks[safe_chunk_idx]

    genre_display_name = genre_data.get("name", genre.replace("_", " ").title())
    style_info_line = f"STYLE / FOCUS: {custom_style.strip()} ({genre_display_name})\n" if (custom_style and custom_style.strip()) else f"STYLE / GENRE: {genre_display_name}\n"

    part_header = f" (Part {safe_chunk_idx + 1} of {total_chunks})" if total_chunks > 1 else ""

    if hook_to_context:
        schema_format_text = """REQUIRED JSON FORMAT (Schema 2.0 - Supports Single & Multi-Segment Cuts):
{
  "schema_version": "2.0",
  "clips": [
    {
      "id": 1,
      "start_sec": 135.0,
      "end_sec": 148.0,
      "title": "Catchy 4-7 Word Hook Title",
      "rationale": "High curiosity and retention reason",
      "tags": ["hook", "reaction"],
      "score": 0.95,
      "edit_plan": {
        "hook": {
          "enabled": true,
          "start_sec": 143.0,
          "end_sec": 145.0,
          "reason": "The dramatic reaction is the strongest attention-grabbing moment."
        }
      }
    },
    {
      "id": 2,
      "title": "Dynamic Moment Mix-Up",
      "rationale": "Hook from end spliced before early context for instant retention",
      "tags": ["mixup", "retention"],
      "score": 0.96,
      "segments": [
        { "start_sec": 143.0, "end_sec": 146.0, "role": "hook" },
        { "start_sec": 20.0, "end_sec": 35.0, "role": "context" }
      ]
    }
  ]
}"""
    else:
        schema_format_text = """REQUIRED JSON FORMAT (Supports Single-Take & Multi-Segment Cuts):
{
  "clips": [
    {
      "id": 1,
      "start_sec": 14.5,
      "end_sec": 42.0,
      "title": "Engaging Hook Title",
      "rationale": "High curiosity and retention reason",
      "tags": ["hook", "insight"],
      "score": 0.94
    },
    {
      "id": 2,
      "title": "Spliced Action Highlights",
      "rationale": "Mixes the setup with the climax payoff",
      "tags": ["highlight", "action"],
      "score": 0.96,
      "segments": [
        { "start_sec": 5.0, "end_sec": 12.0, "role": "context" },
        { "start_sec": 38.0, "end_sec": 45.0, "role": "climax" }
      ]
    }
  ]
}"""

    full_packet = f"""================================================================================
AI CLIPPER — VIRAL SHORT CLIPS SELECTION REQUEST{part_header}
{style_info_line}================================================================================
{content_type_block}{custom_style_block}{editing_instructions_block}
{prompt_text}

CRITICAL RULES:
1. Every clip start_sec and end_sec (or within segments) MUST be expressed as plain numbers in DECIMAL SECONDS (e.g. 14.5, 73.7, 112.2).
   CRITICAL: DO NOT use MM:SS timecodes (like 01:13.76). Convert all timestamps to total seconds (e.g. 1 minute 13 seconds = 73.0).
2. MOMENT REUSE & MIX-UPS: You CAN and SHOULD reuse high-energy moments across clips (e.g. using an exciting punchline or reaction as a hook in one clip and as a climax in another). You can mix up non-contiguous moments using 'segments'.
3. Return exactly {clip_count} distinct viral clips, no more and no fewer.
4. For Montage Mixup, every clip must include at least two segments and its assembled duration (sum of segment lengths) must be within the requested range.
5. You must respond ONLY with the JSON object. Do not include introductory text, explanations, or markdown code blocks.

{schema_format_text}

================================================================================
TRANSCRIPT:
================================================================================
{chunk_transcript_text}
"""

    return {
        "genre": genre,
        "genre_name": genre_data.get("name", genre),
        "content_type": content_type,
        "custom_style": custom_style.strip() if custom_style else None,
        "clip_count": clip_count,
        "packet_text": full_packet,
        "total_chunks": total_chunks,
        "current_chunk": safe_chunk_idx + 1,
        "transcript_duration_ms": transcript.duration_ms,
        "transcript_segment_count": len(transcript.segments)
    }

def clean_json_string(raw_text: str) -> str:
    """
    Strips markdown fences, normalizes smart quotes and invisible spaces,
    removes JS-style comments, repairs unquoted timecodes
    (e.g. 01:13.760, 00:01.480 commonly emitted by ChatGPT), normalizes unquoted numbers
    with leading zeros, removes trailing commas, and isolates valid JSON payload
    (handles both objects and arrays).
    """
    text = raw_text.strip()
    if "```" in text:
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
        if match:
            text = match.group(1).strip()

    # Normalize typographic/smart double quotes into standard ASCII double quotes (e.g. from Claude or rich paste)
    text = re.sub(r'[\u201c\u201d\u201e\u201f\u00ab\u00bb\uff02]', '"', text)
    # Normalize invisible, zero-width, or non-breaking spaces
    text = text.replace('\ufeff', '').replace('\u200b', '').replace('\u00a0', ' ')

    def sanitize(s: str) -> str:
        # Normalize smart double quotes in extracted slice
        s = re.sub(r'[\u201c\u201d\u201e\u201f\u00ab\u00bb\uff02]', '"', s)
        s = s.replace('\ufeff', '').replace('\u200b', '').replace('\u00a0', ' ')

        # Strip JS comments // ... (common LLM artifact)
        s = re.sub(r"^\s*//.*$", "", s, flags=re.MULTILINE)
        s = re.sub(r"(?<=[,\{\}\[\]\s])//.*$", "", s, flags=re.MULTILINE)

        # Wrap unquoted timecodes like 01:13.760 or 00:01.480 into valid JSON string values
        pattern_timecode = r'(?<!")([:\s,\[])\s*([0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\.[0-9]+)?)(?=\s*[,}\]\n\r])'
        s = re.sub(pattern_timecode, r'\1 "\2"', s)

        # Normalize unquoted numbers with leading zeroes (e.g. 05.28 -> 5.28)
        pattern_leading_zero = r'(?<!")([:\s,\[])\s*0+([0-9]+(?:\.[0-9]+)?)(?=\s*[,}\]\n\r])'
        s = re.sub(pattern_leading_zero, r'\1 \2', s)

        # Strip trailing commas before closing braces/brackets
        s = re.sub(r",\s*([\]}])", r"\1", s)
        return s

    text = sanitize(text)

    # Try direct parse
    try:
        json.loads(text, strict=False)
        return text
    except Exception:
        pass

    # Find boundaries
    first_brace = text.find("{")
    last_brace = text.rfind("}")
    first_bracket = text.find("[")
    last_bracket = text.rfind("]")

    # Decide whether JSON is an object or array
    if first_bracket != -1 and (first_brace == -1 or first_bracket < first_brace) and last_bracket > first_bracket:
        extracted = text[first_bracket:last_bracket + 1]
    elif first_brace != -1 and last_brace > first_brace:
        extracted = text[first_brace:last_brace + 1]
    else:
        extracted = text

    extracted = sanitize(extracted)
    return extracted

def parse_time_to_seconds(val: Any) -> float:
    """
    Parses various timestamp representations (float, int, '01:23.45', '01:23,450', '15.4s') to seconds.
    """
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        val = val.strip().lower()
        val = val.replace(",", ".").replace("s", "").replace("sec", "").replace("seconds", "").strip()
        if ":" in val:
            parts = val.split(":")
            try:
                if len(parts) == 2:
                    return float(parts[0]) * 60 + float(parts[1])
                elif len(parts) == 3:
                    return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
            except ValueError:
                pass
        try:
            return float(val)
        except ValueError:
            pass
    return 0.0

def trim_segmented_clip_overshoot(segments: List[Dict[str, Any]], max_duration_sec: float) -> bool:
    """Trim small model timing overruns while preserving each selected moment."""
    target_ms = int(round(max_duration_sec * 1000))
    excess_ms = sum(segment["end_ms"] - segment["start_ms"] for segment in segments) - target_ms
    if excess_ms <= 0:
        return True

    # Models often miss a selected duration limit by a fraction of a second.
    # Correct only small errors; larger mismatches still fail validation.
    tolerance_ms = min(2000, max(500, int(round(target_ms * 0.05))))
    if excess_ms > tolerance_ms:
        return False

    trimmed = [dict(segment) for segment in segments]
    # Take time from the longest moment first, keeping short hooks and payoffs intact.
    for segment in sorted(trimmed, key=lambda item: item["end_ms"] - item["start_ms"], reverse=True):
        available_ms = max(0, segment["end_ms"] - segment["start_ms"] - 500)
        trim_ms = min(excess_ms, available_ms)
        segment["end_ms"] -= trim_ms
        excess_ms -= trim_ms
        if excess_ms <= 0:
            segments[:] = trimmed
            return True
    return False

def validate_and_normalize_ai_response(
    raw_response_text: str,
    media_duration_ms: int,
    min_duration_sec: int = 10,
    max_duration_sec: int = 120,
    allow_overlap: Optional[bool] = None,
    overlap_threshold: float = 0.5,
    requested_clip_count: Optional[int] = None,
    content_type: str = "podcast"
) -> List[NormalizedClip]:
    """
    Parses and validates raw AI model response.
    Enforces time bounds, detects accidental millisecond units,
    deduplicates overlaps >50%, and normalizes to NormalizedClip.
    """
    clean_text = clean_json_string(raw_response_text)
    if min_duration_sec < 1 or max_duration_sec < min_duration_sec:
        raise ValueError("ERR_SCHEMA_DURATION_SETTINGS: Clip duration limits are invalid.")
    try:
        data = json.loads(clean_text, strict=False)
    except json.JSONDecodeError as e:
        try:
            # Fallback for Python-style literal syntax or single quotes
            import ast
            py_text = re.sub(r'\btrue\b', 'True', clean_text)
            py_text = re.sub(r'\bfalse\b', 'False', py_text)
            py_text = re.sub(r'\bnull\b', 'None', py_text)
            data = ast.literal_eval(py_text)
        except Exception:
            raise ValueError(f"ERR_SCHEMA_JSON_DECODE: Unable to parse AI response as JSON: {str(e)}")

    raw_clips = []
    if isinstance(data, dict):
        if "clips" in data and isinstance(data["clips"], list):
            raw_clips = data["clips"]
        else:
            for key in ["highlights", "viral_clips", "results", "segments", "data"]:
                if key in data and isinstance(data[key], list):
                    raw_clips = data[key]
                    break
            if not raw_clips:
                for v in data.values():
                    if isinstance(v, list):
                        raw_clips = v
                        break
    elif isinstance(data, list):
        raw_clips = data
    else:
        raise ValueError("ERR_SCHEMA_INVALID_STRUCTURE: JSON must contain a 'clips' array.")

    max_video_sec = media_duration_ms / 1000.0 if media_duration_ms > 0 else 7200.0
    content_type = normalize_content_type(content_type)
    min_clip_sec = min(float(min_duration_sec), max_video_sec)
    max_clip_sec = min(float(max_duration_sec), max_video_sec)
    parsed_clips: List[Tuple[float, float, str, str, List[str], float, Optional[float], Optional[float], Optional[str]]] = []

    for idx, c in enumerate(raw_clips):
        if not isinstance(c, dict):
            continue

        # Security validation: reject arbitrary commands, local paths, or filtergraphs
        dangerous_keys = ["filter_complex", "filtergraph", "ffmpeg", "exec", "cmd", "shell", "eval", "system"]
        for d_key in dangerous_keys:
            if d_key in c:
                raise ValueError(f"ERR_SCHEMA_SECURITY: Malicious or unsupported field '{d_key}' detected in AI response.")

        title = str(c.get("title", f"Clip #{idx + 1}")).strip()
        rationale = str(c.get("rationale", c.get("reason", "Selected by AI"))).strip()
        tags = c.get("tags", ["viral", "highlight"])
        if not isinstance(tags, list):
            tags = [str(tags)]
        tags = [str(t) for t in tags]

        score = 0.85
        if "score" in c:
            try:
                raw_score = float(c["score"])
                if raw_score > 1.0:
                    if raw_score <= 10.0:
                        raw_score = raw_score / 10.0
                    else:
                        raw_score = raw_score / 100.0
                score = max(0.1, min(1.0, raw_score))
            except (ValueError, TypeError):
                score = 0.85

        # Multi-Segment / Moment Mix-Up Support
        raw_segments_list = None
        for seg_key in ["segments", "cuts", "scenes", "moments", "subclips"]:
            if seg_key in c and isinstance(c[seg_key], list) and len(c[seg_key]) > 0:
                raw_segments_list = c[seg_key]
                break
        if raw_segments_list is None:
            edit_plan_raw = c.get("edit_plan") or c.get("editPlan") or {}
            if isinstance(edit_plan_raw, dict) and "segments" in edit_plan_raw and isinstance(edit_plan_raw["segments"], list) and len(edit_plan_raw["segments"]) > 0:
                raw_segments_list = edit_plan_raw["segments"]

        parsed_segments: List[Dict[str, Any]] = []
        if raw_segments_list:
            for seg in raw_segments_list:
                if not isinstance(seg, dict):
                    continue
                s_role = str(seg.get("role", "context")).strip() or "context"
                s_s_raw = seg.get("start_sec", seg.get("start", seg.get("start_time", seg.get("start_ms"))))
                s_e_raw = seg.get("end_sec", seg.get("end", seg.get("end_time", seg.get("end_ms"))))
                if s_s_raw is not None and s_e_raw is not None:
                    ss = parse_time_to_seconds(s_s_raw)
                    se = parse_time_to_seconds(s_e_raw)
                    if max_video_sec > 0:
                        if ss > max_video_sec and (ss / 1000.0) <= max_video_sec:
                            ss /= 1000.0
                        if se > max_video_sec and (se / 1000.0) <= max_video_sec:
                            se /= 1000.0
                    ss = max(0.0, min(ss, max_video_sec - 0.2))
                    se = min(se, max_video_sec)
                    if se > ss:
                        parsed_segments.append({
                            "start_ms": int(ss * 1000),
                            "end_ms": int(se * 1000),
                            "role": s_role
                        })

        if content_type == "montage_mixup" and len(parsed_segments) < 2:
            continue

        if parsed_segments:
            start_s = min(s["start_ms"] for s in parsed_segments) / 1000.0
            end_s = max(s["end_ms"] for s in parsed_segments) / 1000.0
            duration = sum((s["end_ms"] - s["start_ms"]) for s in parsed_segments) / 1000.0
            if duration > max_clip_sec:
                if trim_segmented_clip_overshoot(parsed_segments, max_clip_sec):
                    start_s = min(s["start_ms"] for s in parsed_segments) / 1000.0
                    end_s = max(s["end_ms"] for s in parsed_segments) / 1000.0
                    duration = sum((s["end_ms"] - s["start_ms"]) for s in parsed_segments) / 1000.0
        else:
            # Check alternative timestamp containers:
            raw_start = None
            raw_end = None
            for k in ["timestamps", "time_range", "range", "interval"]:
                if k in c and isinstance(c[k], (list, tuple)) and len(c[k]) >= 2:
                    raw_start = c[k][0]
                    raw_end = c[k][1]
                    break

            if raw_start is None:
                raw_start = c.get("start_sec", c.get("start", c.get("start_time", c.get("startTime", 0.0))))
            if raw_end is None:
                raw_end = c.get("end_sec", c.get("end", c.get("end_time", c.get("endTime", 0.0))))

            start_s = max(0.0, parse_time_to_seconds(raw_start))
            end_s = parse_time_to_seconds(raw_end)

            # Auto-correct if model output milliseconds instead of seconds (e.g. 15000 instead of 15.0)
            if max_video_sec > 0:
                if start_s > max_video_sec and (start_s / 1000.0) <= max_video_sec:
                    start_s = start_s / 1000.0
                if end_s > max_video_sec and (end_s / 1000.0) <= max_video_sec:
                    end_s = end_s / 1000.0

            start_s = min(start_s, max(0.0, max_video_sec - 0.5))
            end_s = min(end_s, max_video_sec)
            if end_s <= start_s:
                end_s = min(max_video_sec, start_s + min_clip_sec)

            if end_s - start_s > max_clip_sec:
                end_s = start_s + max_clip_sec
            if end_s - start_s < min_clip_sec:
                start_s = max(0.0, end_s - min_clip_sec)
                end_s = min(max_video_sec, start_s + min_clip_sec)

            duration = end_s - start_s

        if duration < 0.5:
            continue
        if parsed_segments and (duration < min_clip_sec or duration > max_clip_sec):
            continue

        # Extract Hook to Context from Edit Plan (Schema V2) or Segments
        hook_start_s: Optional[float] = None
        hook_end_s: Optional[float] = None
        hook_reason: Optional[str] = None

        if parsed_segments:
            hook_seg = next((s for s in parsed_segments if s.get("role") == "hook"), None)
            if hook_seg:
                hook_start_s = hook_seg["start_ms"] / 1000.0
                hook_end_s = hook_seg["end_ms"] / 1000.0
                hook_reason = "Dynamic hook segment"

        edit_plan_raw = c.get("edit_plan") or c.get("editPlan") or {}
        if isinstance(edit_plan_raw, dict):
            for d_key in dangerous_keys:
                if d_key in edit_plan_raw:
                    raise ValueError(f"ERR_SCHEMA_SECURITY: Malicious or unsupported field '{d_key}' in edit_plan.")
            hook_data = edit_plan_raw.get("hook") or {}
            if isinstance(hook_data, dict) and hook_data.get("enabled", True) is not False:
                raw_h_s = hook_data.get("start_sec", hook_data.get("start", hook_data.get("start_time")))
                raw_h_e = hook_data.get("end_sec", hook_data.get("end", hook_data.get("end_time")))
                if raw_h_s is not None and raw_h_e is not None:
                    h_s = parse_time_to_seconds(raw_h_s)
                    h_e = parse_time_to_seconds(raw_h_e)
                    if max_video_sec > 0:
                        if h_s > max_video_sec and (h_s / 1000.0) <= max_video_sec:
                            h_s /= 1000.0
                        if h_e > max_video_sec and (h_e / 1000.0) <= max_video_sec:
                            h_e /= 1000.0
                    # Clamp hook safely within clip bounds
                    h_s = max(start_s, min(h_s, end_s - 0.5))
                    h_e = min(end_s, max(h_e, h_s + 1.0))
                    if h_e > h_s:
                        hook_start_s = h_s
                        hook_end_s = h_e
                        hook_reason = str(hook_data.get("reason", "")).strip() or None

        parsed_clips.append({
            "start_s": start_s,
            "end_s": end_s,
            "title": title,
            "rationale": rationale,
            "tags": tags,
            "score": score,
            "hook_start_s": hook_start_s,
            "hook_end_s": hook_end_s,
            "hook_reason": hook_reason,
            "segments": parsed_segments if parsed_segments else None
        })

    if not parsed_clips:
        raise ValueError("ERR_SCHEMA_NO_VALID_CLIPS: No valid clips could be parsed from the model response.")

    # High overlap tolerance is only appropriate when the requested count and
    # minimum duration cannot reasonably fit into the source without reuse.
    video_dur = (media_duration_ms / 1000.0) if media_duration_ms > 0 else 7200.0
    try:
        target_clip_count = max(1, int(requested_clip_count or len(parsed_clips)))
    except (TypeError, ValueError):
        target_clip_count = max(1, len(parsed_clips))
    short_video_overlap_mode = video_dur < (target_clip_count * min_clip_sec * 0.9)
    # `False` remains an explicit opt-out; `True` cannot force relaxed
    # deduplication for a source that is long enough for the requested clips.
    eff_allow_overlap = short_video_overlap_mode and allow_overlap is not False

    # Sort descending by score to keep highest quality clips during deduplication
    parsed_clips.sort(key=lambda x: x["score"], reverse=True)
    accepted_clips: List[Dict[str, Any]] = []

    for candidate in parsed_clips:
        c_start = candidate["start_s"]
        c_end = candidate["end_s"]
        c_dur = c_end - c_start
        c_segs = candidate["segments"]
        c_hook = (candidate["hook_start_s"], candidate["hook_end_s"])

        duplicate_found = False

        for existing in accepted_clips:
            e_start = existing["start_s"]
            e_end = existing["end_s"]
            e_dur = e_end - e_start
            e_segs = existing["segments"]
            e_hook = (existing["hook_start_s"], existing["hook_end_s"])

            # Deliberately different edit structures or hook moments are valid
            # scene reuse, even when the source-time envelopes overlap heavily.
            if (c_segs != e_segs and (c_segs is not None or e_segs is not None)):
                continue
            if (c_hook != e_hook and (c_hook != (None, None) or e_hook != (None, None))):
                continue

            inter_start = max(c_start, e_start)
            inter_end = min(c_end, e_end)
            if inter_end > inter_start:
                inter_dur = inter_end - inter_start
                overlap_ratio = inter_dur / max(0.1, min(c_dur, e_dur))
                threshold = 0.80 if eff_allow_overlap else (overlap_threshold if overlap_threshold is not None else 0.5)
                threshold = min(0.80, max(0.0, float(threshold)))
                if overlap_ratio > threshold:
                    duplicate_found = True
                    break

        if not duplicate_found:
            accepted_clips.append(candidate)

    accepted_clips.sort(key=lambda x: x["start_s"])

    normalized_result: List[NormalizedClip] = []
    for i, c_data in enumerate(accepted_clips):
        start_ms = int(c_data["start_s"] * 1000)
        end_ms = int(c_data["end_s"] * 1000)
        clip_id = f"clip_{i + 1}_{int(c_data['start_s'])}s"

        hook_s_ms = int(c_data["hook_start_s"] * 1000) if c_data["hook_start_s"] is not None else None
        hook_e_ms = int(c_data["hook_end_s"] * 1000) if c_data["hook_end_s"] is not None else None

        normalized_result.append(NormalizedClip(
            id=clip_id,
            original_start_ms=start_ms,
            original_end_ms=end_ms,
            start_ms=start_ms,
            end_ms=end_ms,
            title=c_data["title"],
            rationale=c_data["rationale"],
            tags=c_data["tags"],
            score=round(c_data["score"], 2),
            status="suggested",
            export_status="idle",
            crop_x_percent=0.5,
            crop_mode=None,
            hook_start_ms=hook_s_ms,
            hook_end_ms=hook_e_ms,
            hook_reason=c_data["hook_reason"],
            segments=c_data["segments"]
        ))

    return normalized_result

def call_openai_api(
    api_key: str,
    prompt_text: str,
    model: str = "gpt-4o"
) -> str:
    if not api_key:
        raise ValueError("ERR_AI_NO_KEY: OpenAI API key is missing.")

    url = "https://api.openai.com/v1/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "You are a professional video editor. Output strictly JSON."},
            {"role": "user", "content": prompt_text}
        ],
        "response_format": {"type": "json_object"},
        "temperature": 0.7
    }

    resp = requests.post(url, headers=headers, json=payload, timeout=60)
    if resp.status_code != 200:
        raise RuntimeError(f"ERR_AI_OPENAI: OpenAI API returned error ({resp.status_code}): {resp.text}")

    data = resp.json()
    return data["choices"][0]["message"]["content"]

def call_gemini_api(
    api_key: str,
    prompt_text: str,
    model: str = "gemini-1.5-flash"
) -> str:
    if not api_key:
        raise ValueError("ERR_AI_NO_KEY: Google Gemini API key is missing.")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    headers = {"Content-Type": "application/json"}
    payload = {
        "contents": [
            {"parts": [{"text": prompt_text}]}
        ],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.7
        }
    }

    resp = requests.post(url, headers=headers, json=payload, timeout=60)
    if resp.status_code != 200:
        raise RuntimeError(f"ERR_AI_GEMINI: Google Gemini API error ({resp.status_code}): {resp.text}")

    data = resp.json()
    candidates = data.get("candidates", [])
    if not candidates:
        raise RuntimeError("ERR_AI_GEMINI: No response candidates returned by Gemini.")

    parts = candidates[0].get("content", {}).get("parts", [])
    if not parts:
        raise RuntimeError("ERR_AI_GEMINI: Empty content parts returned by Gemini.")

    return parts[0].get("text", "")

def call_claude_api(
    api_key: str,
    prompt_text: str,
    model: str = "claude-3-5-sonnet-20241022"
) -> str:
    if not api_key:
        raise ValueError("ERR_AI_NO_KEY: Anthropic API key is missing.")

    url = "https://api.anthropic.com/v1/messages"
    headers = {
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
    }
    payload = {
        "model": model,
        "max_tokens": 4096,
        "system": "You are a professional video editor. Output strictly JSON without markdown fences.",
        "messages": [
            {"role": "user", "content": prompt_text}
        ]
    }

    resp = requests.post(url, headers=headers, json=payload, timeout=60)
    if resp.status_code != 200:
        raise RuntimeError(f"ERR_AI_CLAUDE: Anthropic Claude API error ({resp.status_code}): {resp.text}")

    data = resp.json()
    content_list = data.get("content", [])
    if not content_list:
        raise RuntimeError("ERR_AI_CLAUDE: Empty response returned by Claude.")

    return content_list[0].get("text", "")

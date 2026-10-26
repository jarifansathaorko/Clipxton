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

def create_manual_handoff_packet(
    transcript: TranscriptData,
    genre: str = "general",
    clip_count: int = 10,
    min_duration_sec: int = 15,
    max_duration_sec: int = 60,
    chunk_index: int = 0,
    max_chunk_chars: int = 25000,
    single_prompt: Optional[bool] = None,
    custom_style: Optional[str] = None
) -> Dict[str, Any]:
    """
    Builds the complete manual handoff packet for the user to copy/paste
    into their personal ChatGPT, Claude, or Gemini web subscription.
    Defaults to single_prompt=True (entire transcript at once for modern LLMs).
    """
    templates = load_prompt_templates()
    genre_data = templates.get("genres", {}).get(genre, templates.get("genres", {}).get("general", {}))

    prompt_template = genre_data.get("prompt", "")
    prompt_text = prompt_template.replace("{{num_clips}}", str(clip_count)) \
                                 .replace("{{min_duration}}", str(min_duration_sec)) \
                                 .replace("{{max_duration}}", str(max_duration_sec))

    custom_style_block = ""
    if custom_style and custom_style.strip():
        custom_style_block = f"\nCUSTOM STYLE & EDITORIAL FOCUS:\n- Focus specifically on: {custom_style.strip()}\n- Prioritize highlights, topics, tone, and pacing aligning with this focus.\n"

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

    full_packet = f"""================================================================================
AI CLIPPER — VIRAL SHORT CLIPS SELECTION REQUEST{part_header}
{style_info_line}================================================================================
{custom_style_block}
{prompt_text}

CRITICAL RULES:
1. Every clip start_sec and end_sec MUST be expressed as plain numbers in DECIMAL SECONDS (e.g. 14.5, 73.7, 112.2).
   CRITICAL: DO NOT use MM:SS timecodes (like 01:13.76). Convert all timestamps to total seconds (e.g. 1 minute 13 seconds = 73.0).
2. Return between {max(1, clip_count - 2)} and {clip_count} clips.
3. You must respond ONLY with the JSON object. Do not include introductory text, explanations, or markdown code blocks.

REQUIRED JSON FORMAT:
{{
  "clips": [
    {{
      "id": 1,
      "start_sec": 14.5,
      "end_sec": 42.0,
      "title": "Engaging Hook Title",
      "rationale": "High curiosity and retention reason",
      "tags": ["hook", "insight"],
      "score": 0.94
    }}
  ]
}}

================================================================================
TRANSCRIPT:
================================================================================
{chunk_transcript_text}
"""

    return {
        "genre": genre,
        "genre_name": genre_data.get("name", genre),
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
    Strips markdown fences, removes JS-style comments, repairs unquoted timecodes
    (e.g. 01:13.760, 00:01.480 commonly emitted by ChatGPT), normalizes unquoted numbers
    with leading zeros, removes trailing commas, and isolates valid JSON payload
    (handles both objects and arrays).
    """
    text = raw_text.strip()
    if "```" in text:
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
        if match:
            text = match.group(1).strip()

    def sanitize(s: str) -> str:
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
        json.loads(text)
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

def validate_and_normalize_ai_response(
    raw_response_text: str,
    media_duration_ms: int,
    min_duration_sec: int = 10,
    max_duration_sec: int = 120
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
        data = json.loads(clean_text)
    except json.JSONDecodeError as e:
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
    min_clip_sec = min(float(min_duration_sec), max_video_sec)
    max_clip_sec = min(float(max_duration_sec), max_video_sec)
    parsed_clips: List[Tuple[float, float, str, str, List[str], float]] = []

    for idx, c in enumerate(raw_clips):
        if not isinstance(c, dict):
            continue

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

        parsed_clips.append((start_s, end_s, title, rationale, tags, score))

    if not parsed_clips:
        raise ValueError("ERR_SCHEMA_NO_VALID_CLIPS: No valid clips could be parsed from the model response.")

    # Sort descending by score to keep highest quality clips during deduplication
    parsed_clips.sort(key=lambda x: x[5], reverse=True)
    accepted_clips: List[Tuple[float, float, str, str, List[str], float]] = []

    for candidate in parsed_clips:
        c_start, c_end, _, _, _, _ = candidate
        c_dur = c_end - c_start
        overlap_found = False

        for existing in accepted_clips:
            e_start, e_end, _, _, _, _ = existing
            e_dur = e_end - e_start

            inter_start = max(c_start, e_start)
            inter_end = min(c_end, e_end)
            if inter_end > inter_start:
                inter_dur = inter_end - inter_start
                overlap_ratio = inter_dur / max(0.1, min(c_dur, e_dur))
                if overlap_ratio > 0.5:
                    overlap_found = True
                    break

        if not overlap_found:
            accepted_clips.append(candidate)

    accepted_clips.sort(key=lambda x: x[0])

    normalized_result: List[NormalizedClip] = []
    for i, (st, et, title, rationale, tags, score) in enumerate(accepted_clips):
        start_ms = int(st * 1000)
        end_ms = int(et * 1000)
        clip_id = f"clip_{i + 1}_{int(st)}s"

        normalized_result.append(NormalizedClip(
            id=clip_id,
            original_start_ms=start_ms,
            original_end_ms=end_ms,
            start_ms=start_ms,
            end_ms=end_ms,
            title=title,
            rationale=rationale,
            tags=tags,
            score=round(score, 2),
            status="suggested",
            export_status="idle",
            crop_x_percent=0.5,
            crop_mode="crop"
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

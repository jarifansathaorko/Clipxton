"""
AI Service & Manual Handoff Provider for AI Clipper.
Handles:
1. Zero-extra-cost Manual Handoff Packets for ChatGPT / Claude / Gemini.
2. Strict JSON validation, deduplication, and timestamp normalization.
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

def load_prompt_templates() -> Dict[str, Any]:
    """Loads prompt templates from Core."""
    path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core", "prompt_templates.json"))
    if os.path.exists(path):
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
    total_sec = ms / 1000.0
    minutes = int(total_sec // 60)
    seconds = total_sec % 60
    return f"{minutes:02d}:{seconds:06.3f}"

def create_manual_handoff_packet(
    transcript: TranscriptData,
    genre: str = "general",
    clip_count: int = 10,
    min_duration_sec: int = 15,
    max_duration_sec: int = 60
) -> Dict[str, Any]:
    """
    Builds the complete manual handoff packet for the user to copy/paste
    into their personal ChatGPT, Claude, or Gemini web subscription.
    """
    templates = load_prompt_templates()
    genre_data = templates.get("genres", {}).get(genre, templates.get("genres", {}).get("general", {}))

    prompt_template = genre_data.get("prompt", "")
    prompt_text = prompt_template.replace("{{num_clips}}", str(clip_count)) \
                                 .replace("{{min_duration}}", str(min_duration_sec)) \
                                 .replace("{{max_duration}}", str(max_duration_sec))

    lines = []
    lines.append(f"--- SOURCE TRANSCRIPT (Language: {transcript.language}, Total Duration: {format_timestamp_ms(transcript.duration_ms)}) ---")
    for seg in transcript.segments:
        start_str = format_timestamp_ms(seg.start_ms)
        end_str = format_timestamp_ms(seg.end_ms)
        speaker = seg.speaker or "speaker_0"
        lines.append(f"[{start_str} -> {end_str}] {speaker}: {seg.text}")

    full_transcript_text = "\n".join(lines)

    full_packet = f"""================================================================================
AI CLIPPER — VIRAL SHORT CLIPS SELECTION REQUEST
================================================================================

{prompt_text}

CRITICAL RULES:
1. Every clip start_sec and end_sec MUST be expressed in DECIMAL SECONDS (e.g. 15.4, 45.0) relative to the source.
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
{full_transcript_text}
"""

    return {
        "genre": genre,
        "genre_name": genre_data.get("name", genre),
        "clip_count": clip_count,
        "packet_text": full_packet,
        "transcript_duration_ms": transcript.duration_ms,
        "transcript_segment_count": len(transcript.segments)
    }

def clean_json_string(raw_text: str) -> str:
    """Strips markdown fences and isolates JSON payload."""
    text = raw_text.strip()
    if "```" in text:
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
        if match:
            text = match.group(1).strip()
    first_brace = text.find("{")
    last_brace = text.rfind("}")
    if first_brace != -1 and last_brace != -1 and last_brace > first_brace:
        text = text[first_brace:last_brace + 1]
    return text

def parse_time_to_seconds(val: Any) -> float:
    """Parses various timestamp representations (float, int, or '01:23.45') to seconds."""
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        val = val.strip()
        if ":" in val:
            parts = val.split(":")
            if len(parts) == 2:
                return float(parts[0]) * 60 + float(parts[1])
            elif len(parts) == 3:
                return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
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
    Enforces time bounds, deduplicates overlaps >50%, and normalizes to NormalizedClip.
    """
    clean_text = clean_json_string(raw_response_text)
    try:
        data = json.loads(clean_text)
    except json.JSONDecodeError as e:
        raise ValueError(f"ERR_SCHEMA_JSON_DECODE: Unable to parse AI response as JSON: {str(e)}")

    raw_clips = []
    if isinstance(data, dict) and "clips" in data:
        raw_clips = data["clips"]
    elif isinstance(data, list):
        raw_clips = data
    else:
        raise ValueError("ERR_SCHEMA_INVALID_STRUCTURE: JSON must contain a 'clips' array.")

    max_video_sec = media_duration_ms / 1000.0 if media_duration_ms > 0 else 7200.0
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
                score = max(0.1, min(1.0, float(c["score"])))
            except (ValueError, TypeError):
                score = 0.85

        raw_start = c.get("start_sec", c.get("start", c.get("start_time", 0.0)))
        raw_end = c.get("end_sec", c.get("end", c.get("end_time", 0.0)))

        start_s = max(0.0, parse_time_to_seconds(raw_start))
        end_s = parse_time_to_seconds(raw_end)

        if end_s <= start_s:
            end_s = start_s + float(min_duration_sec)

        if max_video_sec > 0:
            start_s = min(start_s, max_video_sec - 0.5)
            end_s = min(end_s, max_video_sec)

        duration = end_s - start_s
        if duration < 0.5:
            continue

        parsed_clips.append((start_s, end_s, title, rationale, tags, score))

    if not parsed_clips:
        raise ValueError("ERR_SCHEMA_NO_VALID_CLIPS: No valid clips could be parsed from the model response.")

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
            crop_x_percent=0.5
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

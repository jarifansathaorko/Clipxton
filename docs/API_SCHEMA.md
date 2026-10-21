# AI Clipper API & Data Contracts Specification

This document details the exact JSON schemas, DTOs, and IPC contracts used by AI Clipper across UI, Worker, and AI model boundaries.

---

## 1. Internal Timestamp Standard

- **Internal Canonical Unit:** Integer milliseconds (`ms`) for all programmatic calculations, timeline positioning, and data storage.
- **Display Representation:** Format `HH:MM:SS.mmm` or `MM:SS.mmm` (e.g., `01:23.450`).
- **Media Boundary:** Converted to seconds with decimal precision (e.g., `-ss 83.450 -to 112.200`) when invoking FFmpeg.
- **Constraints:**
  - `start_ms >= 0`
  - `end_ms > start_ms`
  - `duration_ms = end_ms - start_ms >= 500` (minimum 0.5s)
  - `end_ms <= media_duration_ms`

---

## 2. Transcript Schema (`Transcript.json`)

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Transcript",
  "type": "object",
  "properties": {
    "version": { "type": "string" },
    "language": { "type": "string" },
    "duration_ms": { "type": "integer" },
    "model_used": { "type": "string" },
    "created_at": { "type": "string", "format": "date-time" },
    "segments": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "integer" },
          "start_ms": { "type": "integer" },
          "end_ms": { "type": "integer" },
          "speaker": { "type": "string" },
          "text": { "type": "string" },
          "words": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "word": { "type": "string" },
                "start_ms": { "type": "integer" },
                "end_ms": { "type": "integer" },
                "probability": { "type": "number" }
              },
              "required": ["word", "start_ms", "end_ms"]
            }
          }
        },
        "required": ["id", "start_ms", "end_ms", "text"]
      }
    }
  },
  "required": ["language", "segments"]
}
```

---

## 3. AI Clip Selection Provider Contract (`ClipSuggestion.json`)

### Strict JSON Schema for Model Output:
```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ClipSuggestionResponse",
  "type": "object",
  "properties": {
    "clips": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": ["integer", "string"] },
          "start_sec": { "type": "number", "minimum": 0 },
          "end_sec": { "type": "number", "minimum": 0 },
          "title": { "type": "string", "minLength": 3, "maxLength": 120 },
          "rationale": { "type": "string", "minLength": 5 },
          "tags": {
            "type": "array",
            "items": { "type": "string" }
          },
          "score": { "type": "number", "minimum": 0.0, "maximum": 1.0 }
        },
        "required": ["id", "start_sec", "end_sec", "title", "rationale"],
        "additionalProperties": false
      }
    }
  },
  "required": ["clips"],
  "additionalProperties": false
}
```

---

## 4. Project Manifest Schema (`Project.clipx` / `project.json`)

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "AI Clipper Project Manifest",
  "type": "object",
  "properties": {
    "version": { "type": "string" },
    "project_id": { "type": "string" },
    "name": { "type": "string" },
    "created_at": { "type": "string", "format": "date-time" },
    "last_modified": { "type": "string", "format": "date-time" },
    "source_media": {
      "type": "object",
      "properties": {
        "file_path": { "type": "string" },
        "file_name": { "type": "string" },
        "file_size": { "type": "integer" },
        "duration_ms": { "type": "integer" },
        "width": { "type": "integer" },
        "height": { "type": "integer" },
        "fps": { "type": "number" },
        "video_codec": { "type": "string" },
        "audio_codec": { "type": "string" },
        "audio_channels": { "type": "integer" }
      },
      "required": ["file_path", "duration_ms", "width", "height"]
    },
    "settings": {
      "type": "object",
      "properties": {
        "aspect_ratio": { "type": "string", "enum": ["9:16", "16:9", "1:1"] },
        "resolution": { "type": "string", "enum": ["1080p", "720p", "source"] },
        "crop_x_percent": { "type": "number", "minimum": 0.0, "maximum": 1.0 },
        "genre": { "type": "string" },
        "clip_count": { "type": "integer", "default": 10 },
        "min_duration_sec": { "type": "integer", "default": 15 },
        "max_duration_sec": { "type": "integer", "default": 60 },
        "subtitle_style": {
          "type": "object",
          "properties": {
            "preset": { "type": "string" },
            "burn_in": { "type": "boolean" },
            "export_srt": { "type": "boolean" },
            "font_family": { "type": "string" },
            "font_size": { "type": "integer" },
            "primary_color": { "type": "string" },
            "highlight_color": { "type": "string" },
            "stroke_color": { "type": "string" },
            "stroke_width": { "type": "integer" },
            "position": { "type": "string", "enum": ["bottom", "center", "top"] }
          }
        }
      }
    },
    "clips": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "string" },
          "original_start_ms": { "type": "integer" },
          "original_end_ms": { "type": "integer" },
          "start_ms": { "type": "integer" },
          "end_ms": { "type": "integer" },
          "title": { "type": "string" },
          "rationale": { "type": "string" },
          "tags": { "type": "array", "items": { "type": "string" } },
          "score": { "type": "number" },
          "status": { "type": "string", "enum": ["suggested", "accepted", "rejected", "edited"] },
          "export_status": { "type": "string", "enum": ["idle", "queued", "exporting", "completed", "failed"] },
          "exported_file_path": { "type": ["string", "null"] },
          "crop_x_percent": { "type": ["number", "null"] }
        },
        "required": ["id", "start_ms", "end_ms", "title", "status"]
      }
    }
  },
  "required": ["version", "project_id", "source_media", "clips"]
}
```

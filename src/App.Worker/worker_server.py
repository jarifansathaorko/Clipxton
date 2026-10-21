"""
Local HTTP Background Service for AI Clipper.
Exposes a lightweight REST API for the Desktop UI to communicate with
FFmpeg, Faster-Whisper, AI Adapters, and the SQLite Project Persistence layer.
"""

import os
import sys
import json
import traceback
from typing import Any, Dict, List, Optional
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn
import urllib.parse

worker_dir = os.path.dirname(__file__)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)
core_dir = os.path.abspath(os.path.join(worker_dir, "..", "App.Core"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)

from models import (
    MediaMetadata,
    TranscriptData,
    ProjectSettings,
    NormalizedClip,
    ProjectManifest
)
from media_probe import probe_media_file, find_binary
from audio_extractor import extract_audio
from transcription import transcribe_audio_file
from ai_service import (
    create_manual_handoff_packet,
    validate_and_normalize_ai_response,
    call_openai_api,
    call_gemini_api,
    call_claude_api,
    load_prompt_templates
)
from video_processor import (
    detect_hardware_acceleration,
    export_clip
)
from project_manager import (
    init_database,
    save_project,
    load_project,
    list_projects,
    relink_media
)

class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True

class WorkerHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        sys.stderr.write(f"[Worker] {self.address_string()} - {format % args}\n")

    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def _send_json(self, data: Any, status: int = 200):
        body = json.dumps(data, default=lambda o: getattr(o, "__dict__", str(o))).encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, message: str, status: int = 400, code: str = "ERR_GENERIC"):
        self._send_json({"error": message, "code": code, "success": False}, status=status)

    def _read_json_body(self) -> Dict[str, Any]:
        content_len = int(self.headers.get("Content-Length", 0))
        if content_len == 0:
            return {}
        body = self.rfile.read(content_len).decode("utf-8")
        return json.loads(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/health":
            hw = detect_hardware_acceleration()
            ffmpeg_path = find_binary("ffmpeg")
            self._send_json({
                "status": "ok",
                "service": "AI Clipper Worker",
                "version": "1.0.0",
                "ffmpeg_available": os.path.exists(ffmpeg_path),
                "ffmpeg_path": ffmpeg_path,
                "hardware_acceleration": hw
            })

        elif path == "/api/projects/list":
            try:
                projects = list_projects()
                self._send_json({"projects": projects, "success": True})
            except Exception as e:
                self._send_error(str(e), 500, "ERR_PROJ_LIST")

        elif path == "/api/templates":
            templates = load_prompt_templates()
            self._send_json(templates)

        elif path == "/api/caption-presets":
            path_presets = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core", "caption_presets.json"))
            if os.path.exists(path_presets):
                with open(path_presets, "r", encoding="utf-8") as f:
                    self._send_json(json.load(f))
            else:
                self._send_json({})

        else:
            self._send_error("Endpoint not found", 404, "ERR_NOT_FOUND")

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            if path == "/api/probe":
                file_path = body.get("file_path")
                if not file_path:
                    return self._send_error("file_path is required", 400, "ERR_INP_MISSING")
                meta = probe_media_file(file_path)
                self._send_json({"metadata": meta.model_dump(), "success": True})

            elif path == "/api/transcribe":
                video_path = body.get("video_path")
                model_size = body.get("model_size", "base.en")
                device = body.get("device", "auto")
                compute_type = body.get("compute_type", "auto")

                if not video_path:
                    return self._send_error("video_path is required", 400, "ERR_INP_MISSING")

                audio_path = extract_audio(video_path)
                transcript = transcribe_audio_file(
                    audio_path=audio_path,
                    model_size=model_size,
                    device=device,
                    compute_type=compute_type
                )
                self._send_json({
                    "transcript": transcript.model_dump(),
                    "audio_path": audio_path,
                    "success": True
                })

            elif path == "/api/ai/manual-packet":
                raw_transcript = body.get("transcript")
                genre = body.get("genre", "general")
                clip_count = int(body.get("clip_count", 10))
                min_dur = int(body.get("min_duration_sec", 15))
                max_dur = int(body.get("max_duration_sec", 60))

                if not raw_transcript:
                    return self._send_error("transcript is required", 400, "ERR_TRANS_MISSING")

                transcript = TranscriptData.model_validate(raw_transcript)
                packet = create_manual_handoff_packet(
                    transcript=transcript,
                    genre=genre,
                    clip_count=clip_count,
                    min_duration_sec=min_dur,
                    max_duration_sec=max_dur
                )
                self._send_json({"packet": packet, "success": True})

            elif path == "/api/ai/validate":
                raw_text = body.get("raw_text", "")
                media_duration_ms = int(body.get("media_duration_ms", 0))
                min_dur = int(body.get("min_duration_sec", 10))
                max_dur = int(body.get("max_duration_sec", 120))

                clips = validate_and_normalize_ai_response(
                    raw_response_text=raw_text,
                    media_duration_ms=media_duration_ms,
                    min_duration_sec=min_dur,
                    max_duration_sec=max_dur
                )
                self._send_json({
                    "clips": [c.model_dump() for c in clips],
                    "count": len(clips),
                    "success": True
                })

            elif path == "/api/ai/generate-api":
                provider = body.get("provider", "openai").lower()
                api_key = body.get("api_key", "")
                model = body.get("model", "")
                prompt_text = body.get("prompt_text", "")
                media_duration_ms = int(body.get("media_duration_ms", 0))

                if not api_key:
                    return self._send_error("API key is required for automated API mode.", 400, "ERR_AI_NO_KEY")

                raw_output = ""
                if provider == "openai":
                    raw_output = call_openai_api(api_key, prompt_text, model=model or "gpt-4o")
                elif provider in ["gemini", "google"]:
                    raw_output = call_gemini_api(api_key, prompt_text, model=model or "gemini-1.5-flash")
                elif provider in ["claude", "anthropic"]:
                    raw_output = call_claude_api(api_key, prompt_text, model=model or "claude-3-5-sonnet-20241022")
                else:
                    return self._send_error(f"Unsupported provider '{provider}'", 400, "ERR_AI_PROVIDER")

                clips = validate_and_normalize_ai_response(
                    raw_response_text=raw_output,
                    media_duration_ms=media_duration_ms
                )
                self._send_json({
                    "raw_output": raw_output,
                    "clips": [c.model_dump() for c in clips],
                    "success": True
                })

            elif path == "/api/export":
                source_media = MediaMetadata.model_validate(body.get("source_media"))
                clip = NormalizedClip.model_validate(body.get("clip"))
                transcript = TranscriptData.model_validate(body.get("transcript"))
                settings = ProjectSettings.model_validate(body.get("settings", {}))
                output_dir = body.get("output_dir")

                if not output_dir:
                    output_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "exports"))

                out_file = export_clip(
                    source_media=source_media,
                    clip=clip,
                    transcript=transcript,
                    settings=settings,
                    output_dir=output_dir
                )
                self._send_json({"exported_file_path": out_file, "success": True})

            elif path == "/api/projects/save":
                manifest_data = body.get("manifest")
                transcript_data = body.get("transcript")
                manifest = ProjectManifest.model_validate(manifest_data)
                transcript = TranscriptData.model_validate(transcript_data) if transcript_data else None

                save_path = save_project(manifest, transcript)
                self._send_json({"project_id": manifest.project_id, "path": save_path, "success": True})

            elif path == "/api/projects/load":
                project_id = body.get("project_id")
                if not project_id:
                    return self._send_error("project_id is required", 400, "ERR_INP_MISSING")

                manifest, transcript = load_project(project_id)
                self._send_json({
                    "manifest": manifest.model_dump(),
                    "transcript": transcript.model_dump() if transcript else None,
                    "success": True
                })

            elif path == "/api/projects/relink":
                project_id = body.get("project_id")
                new_path = body.get("new_media_path")
                manifest = relink_media(project_id, new_path)
                self._send_json({"manifest": manifest.model_dump(), "success": True})

            else:
                self._send_error("Endpoint not found", 404, "ERR_NOT_FOUND")

        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500, "ERR_SERVER_EXCEPTION")

def run_server(port: int = 8765):
    init_database()
    server_address = ("127.0.0.1", port)
    httpd = ThreadedHTTPServer(server_address, WorkerHandler)
    print(f"AI Clipper Background Worker running on http://127.0.0.1:{port}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down AI Clipper Worker...", flush=True)
        httpd.server_close()

if __name__ == "__main__":
    port = 8765
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run_server(port)

"""
Local HTTP Background Service for AI Clipper.
Exposes a lightweight REST API for the Desktop UI to communicate with
FFmpeg, Faster-Whisper, AI Adapters, and the SQLite Project Persistence layer.
"""

import os
import sys
import time
import json
import traceback
from typing import Any, Dict, List, Optional
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn
import urllib.parse
import threading
from pydantic import ValidationError

_worker_tasks = {
    "transcription": {
        "status": "idle",
        "percent": 0.0,
        "message": "Idle",
        "error": None
    },
    "export": {
        "status": "idle",
        "percent": 0.0,
        "message": "Idle",
        "error": None
    }
}
_task_lock = threading.Lock()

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
    CONTENT_TYPE_GUIDANCE,
    normalize_content_type,
    create_manual_handoff_packet,
    validate_and_normalize_ai_response,
    call_openai_api,
    call_gemini_api,
    call_claude_api,
    load_prompt_templates
)
from video_processor import (
    detect_hardware_acceleration,
    export_clip,
    generate_preview_proxy
)
from timeline_engine import (
    build_edit_plan,
    is_word_censored
)
from silence_detector import detect_silence_regions
from project_manager import (
    init_database,
    save_project,
    load_project,
    list_projects,
    relink_media,
    delete_project,
    get_transcript_for_project
)
from tool_manager import (
    get_all_tools_status,
    save_tool_config,
    check_ffmpeg_status,
    check_whisper_model_status,
    download_whisper_model,
    delete_whisper_model,
    download_and_install_ffmpeg,
    run_easy_setup,
    get_download_status,
    get_active_ffmpeg_dir,
    get_active_whisper_models_dir,
    detect_intel_arc_gpu,
    check_openvino_whisper_status,
    download_openvino_whisper_model,
    check_folder_for_models
)
from media_downloader import downloader_manager

# Asynchronously prewarm hardware encoder probe so /health endpoint responds instantaneously
def _prewarm_hw_accel():
    try:
        detect_hardware_acceleration()
    except Exception:
        pass

threading.Thread(target=_prewarm_hw_accel, daemon=True, name="HWAccelPrewarm").start()

class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = False

MAX_REQUEST_BYTES = 64 * 1024 * 1024


class RequestBodyError(ValueError):
    status = 400
    code = "ERR_REQUEST_INVALID"


class RequestBodyTooLarge(RequestBodyError):
    status = 413
    code = "ERR_REQUEST_TOO_LARGE"


    """A malformed HTTP request body that should receive a 400 response."""

class WorkerHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        sys.stderr.write(f"[Worker] {self.address_string()} - {format % args}\n")

    def _validate_local_request(self) -> bool:
        """Block browser-originated requests to the loopback control API."""
        port = self.server.server_address[1]
        host = (self.headers.get("Host") or "").strip().lower()
        allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}
        if host not in allowed_hosts:
            self._send_error("Worker requests must target the local loopback host.", 403, "ERR_INVALID_HOST")
            return False
        if self.headers.get("Origin") or self.headers.get("Sec-Fetch-Site", "").lower() == "cross-site":
            self._send_error("Browser-originated requests are not accepted by the local worker.", 403, "ERR_CROSS_ORIGIN")
            return False
        return True
    def do_OPTIONS(self):
        if not self._validate_local_request():
            return
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()
    def _send_json(self, data: Any, status: int = 200):
        body = json.dumps(data, default=lambda o: getattr(o, "__dict__", str(o))).encode("utf-8")
        self.send_response(status)

        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, message: str, status: int = 400, code: str = "ERR_GENERIC"):
        self._send_json({"error": message, "code": code, "success": False}, status=status)

    def _read_json_body(self) -> Dict[str, Any]:
        transfer_encoding = self.headers.get("Transfer-Encoding", "").strip().lower()
        if transfer_encoding:
            if transfer_encoding != "chunked" or self.headers.get("Content-Length") is not None:
                raise RequestBodyError("Unsupported or ambiguous request body framing.")
        if transfer_encoding == "chunked":
            chunks = []
            total_bytes = 0
            while True:
                line = self.rfile.readline(8192)
                if not line or len(line) >= 8192:
                    raise RequestBodyError("Invalid chunked request body.")
                size_text = line.strip().split(b";", 1)[0]
                try:
                    chunk_len = int(size_text, 16)
                except ValueError as exc:
                    raise RequestBodyError("Invalid chunked request body.") from exc
                if chunk_len < 0:
                    raise RequestBodyError("Invalid chunked request body.")
                if chunk_len == 0:
                    while True:
                        trailer = self.rfile.readline(8192)
                        if not trailer or len(trailer) >= 8192:
                            raise RequestBodyError("Invalid chunked request trailers.")
                        if trailer in (b"\r\n", b"\n"):
                            break
                    break
                total_bytes += chunk_len
                if total_bytes > MAX_REQUEST_BYTES:
                    limit_mib = MAX_REQUEST_BYTES // (1024 * 1024)
                    raise RequestBodyTooLarge(f"Request body exceeds the {limit_mib} MiB limit.")
                chunk = self.rfile.read(chunk_len)
                if len(chunk) != chunk_len or self.rfile.read(2) != b"\r\n":
                    raise RequestBodyError("Invalid chunked request body.")
                chunks.append(chunk)

            try:
                raw_body = b"".join(chunks).decode("utf-8")
            except UnicodeDecodeError as exc:
                raise RequestBodyError("Request body must contain valid UTF-8 JSON.") from exc
            if not raw_body.strip():
                return {}
            try:
                data = json.loads(raw_body)
            except json.JSONDecodeError as exc:
                raise RequestBodyError("Request body must contain valid UTF-8 JSON.") from exc
            if not isinstance(data, dict):
                raise RequestBodyError("Request JSON must be an object.")
            return data

        try:
            content_len_hdr = self.headers.get("Content-Length")
            content_len = int(content_len_hdr) if content_len_hdr is not None else 0
        except (TypeError, ValueError) as exc:
            raise RequestBodyError("Content-Length must be a non-negative integer.") from exc
        if content_len < 0:
            raise RequestBodyError("Content-Length must be a non-negative integer.")
        if content_len > MAX_REQUEST_BYTES:
            limit_mib = MAX_REQUEST_BYTES // (1024 * 1024)
            raise RequestBodyTooLarge(f"Request body exceeds the {limit_mib} MiB limit.")
        if content_len == 0:
            return {}
        try:
            body = self.rfile.read(content_len).decode("utf-8")
            data = json.loads(body)
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise RequestBodyError("Request body must contain valid UTF-8 JSON.") from exc
        if not isinstance(data, dict):
            raise RequestBodyError("Request JSON must be an object.")
        return data

    def do_GET(self):
        if not self._validate_local_request():
            return
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/health":
            from video_processor import _HW_ACCEL_CACHE
            hw = _HW_ACCEL_CACHE or {
                "nvenc": False,
                "qsv": False,
                "amf": False,
                "recommended_encoder": "libx264",
                "encoders_found": []
            }
            ffmpeg_path = find_binary("ffmpeg")
            self._send_json({
                "status": "ok",
                "service": "AI Clipper Worker",
                "version": "2.3.0",
                "ffmpeg_available": bool(ffmpeg_path and os.path.exists(ffmpeg_path)),
                "ffmpeg_path": ffmpeg_path or "",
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

        elif path == "/api/custom-templates/list":
            try:
                from project_manager import list_custom_templates
                custom_tpls = list_custom_templates()
                self._send_json({"templates": custom_tpls, "success": True})
            except Exception as e:
                self._send_error(str(e), 500, "ERR_TPL_LIST")

        elif path == "/api/caption-presets":
            from ai_service import get_core_resource_path
            path_presets = get_core_resource_path("caption_presets.json")
            if path_presets and os.path.exists(path_presets):
                with open(path_presets, "r", encoding="utf-8") as f:
                    self._send_json(json.load(f))
            else:
                self._send_json({})

        elif path in ["/api/transcribe/status", "/api/transcribe-status"]:
            with _task_lock:
                task_data = dict(_worker_tasks["transcription"])
            self._send_json(task_data)

        elif path in ["/api/export/status", "/api/export-status"]:
            with _task_lock:
                task_data = dict(_worker_tasks["export"])
            self._send_json(task_data)

        elif path == "/api/tools/status":
            try:
                tools_status = get_all_tools_status()
                self._send_json({"tools": tools_status, "success": True})
            except Exception as e:
                self._send_error(str(e), 500, "ERR_TOOLS_STATUS")

        elif path == "/api/tools/download-model/status":
            st = get_download_status("whisper")
            self._send_json(st)

        elif path == "/api/tools/download-ffmpeg/status":
            st = get_download_status("ffmpeg")
            self._send_json(st)

        elif path == "/api/tools/easy-setup/status":
            st = get_download_status("easy_setup")
            self._send_json(st)

        elif path == "/api/gpu/intel-arc-status":
            try:
                arc_gpu = detect_intel_arc_gpu()
                from tool_manager import OPENVINO_MODELS_CATALOG
                ov_models = [check_openvino_whisper_status(m["id"]) for m in OPENVINO_MODELS_CATALOG]
                installed_models = [m for m in ov_models if m.get("installed")]
                any_installed = len(installed_models) > 0
                model_status = installed_models[0] if installed_models else (ov_models[0] if ov_models else check_openvino_whisper_status("base"))
                model_status["installed"] = any_installed
                self._send_json({"gpu": arc_gpu, "model": model_status, "models": ov_models, "success": True})
            except Exception as e:
                self._send_error(str(e), 500, "ERR_ARC_STATUS")

        elif path == "/api/tools/download-openvino-model/status":
            st = get_download_status("openvino")
            self._send_json(st)

        elif path == "/api/downloader/status":
            self._send_json(downloader_manager.get_status())

        else:
            self._send_error("Endpoint not found", 404, "ERR_NOT_FOUND")

    def do_POST(self):
        if not self._validate_local_request():
            return
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            if path == "/api/probe":
                file_path = body.get("file_path")
                if not file_path or not isinstance(file_path, str) or not file_path.strip():
                    return self._send_error("file_path is required and must be a valid path string", 400, "ERR_INP_MISSING")
                meta = probe_media_file(file_path)
                self._send_json({"metadata": meta.model_dump(), "success": True})

            elif path == "/api/transcribe":
                video_path = body.get("video_path")
                model_size = body.get("model_size", "base")
                device = body.get("device", "auto")
                compute_type = body.get("compute_type", "auto")
                language = body.get("language")

                if not video_path or not isinstance(video_path, str) or not video_path.strip():
                    return self._send_error("video_path is required and must be a valid path string", 400, "ERR_INP_MISSING")

                with _task_lock:
                    _worker_tasks["transcription"] = {
                        "status": "extracting",
                        "percent": 5.0,
                        "message": "Extracting 16kHz audio track...",
                        "error": None
                    }

                def on_transcribe_progress(pct: float, msg: str):
                    with _task_lock:
                        _worker_tasks["transcription"]["percent"] = round(pct, 1)
                        _worker_tasks["transcription"]["message"] = msg
                        _worker_tasks["transcription"]["status"] = "transcribing" if pct < 100 else "completed"

                try:
                    audio_path = extract_audio(video_path)
                    with _task_lock:
                        _worker_tasks["transcription"]["percent"] = 15.0
                        _worker_tasks["transcription"]["status"] = "loading_model"
                        _worker_tasks["transcription"]["message"] = f"Loading Whisper model ({model_size})..."

                    transcript = transcribe_audio_file(
                        audio_path=audio_path,
                        model_size=model_size,
                        device=device,
                        compute_type=compute_type,
                        progress_callback=on_transcribe_progress,
                        language=language
                    )
                    with _task_lock:
                        _worker_tasks["transcription"]["status"] = "completed"
                        _worker_tasks["transcription"]["percent"] = 100.0
                        _worker_tasks["transcription"]["message"] = "Transcription complete!"

                    self._send_json({
                        "transcript": transcript.model_dump(),
                        "audio_path": audio_path,
                        "success": True
                    })
                except Exception as e:
                    err_msg = str(e)
                    is_cancelled = "cancelled" in err_msg.lower()
                    with _task_lock:
                        _worker_tasks["transcription"]["status"] = "cancelled" if is_cancelled else "error"
                        _worker_tasks["transcription"]["percent"] = 0.0
                        _worker_tasks["transcription"]["error"] = err_msg
                        _worker_tasks["transcription"]["message"] = "Transcription cancelled by user." if is_cancelled else f"Transcription failed: {err_msg}"
                    if is_cancelled:
                        return self._send_json({"success": False, "cancelled": True, "message": "Transcription cancelled by user."})
                    return self._send_error(f"Transcription failed: {err_msg}", 500, "ERR_TRANS_FAILURE")

            elif path == "/api/transcribe/cancel":
                from transcription import cancel_transcription
                cancel_transcription()
                with _task_lock:
                    _worker_tasks["transcription"]["status"] = "cancelled"
                    _worker_tasks["transcription"]["message"] = "Transcription cancelled by user."
                self._send_json({"success": True, "cancelled": True})

            elif path == "/api/export/cancel":
                from video_processor import cancel_export
                cancel_export()
                with _task_lock:
                    _worker_tasks["export"]["status"] = "cancelled"
                    _worker_tasks["export"]["message"] = "Export cancelled by user."
                self._send_json({"success": True, "cancelled": True})

            elif path == "/api/ai/manual-packet":
                raw_transcript = body.get("transcript")
                genre = body.get("genre", "general")
                content_type = normalize_content_type(body.get("content_type"))
                clip_count = min(50, max(1, int(body.get("clip_count", 10))))
                min_dur = min(300, max(1, int(body.get("min_duration_sec", 15))))
                max_dur = min(600, max(min_dur, int(body.get("max_duration_sec", 60))))
                chunk_index = int(body.get("chunk_index", 0))

                if not raw_transcript:
                    return self._send_error("transcript is required", 400, "ERR_TRANS_MISSING")

                single_prompt = body.get("single_prompt", True)
                custom_style = body.get("custom_style")
                hook_to_context = bool(body.get("hook_to_context", body.get("hook_to_context_enabled", False)))
                remove_silences = bool(body.get("remove_silences", body.get("remove_silences_enabled", False)))
                auto_censor = bool(body.get("auto_censor", body.get("auto_censor_enabled", False)))

                transcript = TranscriptData.model_validate(raw_transcript)
                packet = create_manual_handoff_packet(
                    transcript=transcript,
                    genre=genre,
                    content_type=content_type,
                    clip_count=clip_count,
                    min_duration_sec=min_dur,
                    max_duration_sec=max_dur,
                    chunk_index=chunk_index,
                    single_prompt=single_prompt,
                    custom_style=custom_style,
                    hook_to_context=hook_to_context,
                    remove_silences=remove_silences,
                    auto_censor=auto_censor
                )
                self._send_json({"packet": packet, "success": True})

            elif path == "/api/edit/detect-silences":
                video_path = body.get("video_path")
                if not video_path:
                    return self._send_error("video_path is required", 400, "ERR_INP_MISSING")
                clip_start_ms = int(body.get("clip_start_ms", 0))
                clip_end_ms = int(body.get("clip_end_ms", 0))
                sensitivity = body.get("sensitivity", "balanced")
                min_pause_ms = body.get("min_pause_ms")
                retained_pause_ms = body.get("retained_pause_ms")
                protect_non_speech = bool(body.get("protect_non_speech", True))
                transcript_words = body.get("transcript_words")

                result = detect_silence_regions(
                    video_or_wav_path=video_path,
                    clip_start_ms=clip_start_ms,
                    clip_end_ms=clip_end_ms,
                    sensitivity=sensitivity,
                    min_pause_ms=int(min_pause_ms) if min_pause_ms is not None else None,
                    retained_pause_ms=int(retained_pause_ms) if retained_pause_ms is not None else None,
                    protect_non_speech=protect_non_speech,
                    transcript_words=transcript_words
                )
                self._send_json({"result": result, "success": True})

            elif path == "/api/edit/build-plan":
                clip_data = body.get("clip", {})
                settings_data = body.get("settings", {})
                detected_silences = body.get("detected_silences")
                censor_words = body.get("censor_words")
                transcript_data = body.get("transcript")

                clip = NormalizedClip.model_validate(clip_data)
                settings = ProjectSettings.model_validate(settings_data)

                censor_matches = None
                if settings.auto_censor_enabled and transcript_data:
                    transcript = TranscriptData.model_validate(transcript_data)
                    c_words = censor_words or settings.censor_words
                    censor_matches = []
                    for seg in transcript.segments:
                        if seg.end_ms > clip.start_ms and seg.start_ms < clip.end_ms:
                            for w in seg.words:
                                if w.end_ms > clip.start_ms and w.start_ms < clip.end_ms:
                                    if is_word_censored(w.word, c_words):
                                        censor_matches.append((w.start_ms, w.end_ms, w.word))

                plan = build_edit_plan(
                    clip_id=clip.id,
                    start_ms=clip.start_ms,
                    end_ms=clip.end_ms,
                    settings=settings,
                    hook_start_ms=clip.hook_start_ms,
                    hook_end_ms=clip.hook_end_ms,
                    detected_silences=detected_silences or clip.detected_silences,
                    censored_words_matches=censor_matches,
                    custom_replay_hook=clip.replay_hook_in_context,
                    segments=getattr(clip, "segments", None)
                )
                self._send_json({"plan": plan.model_dump(), "success": True})

            elif path == "/api/edit/preview":
                source_media = MediaMetadata.model_validate(body.get("source_media"))
                clip = NormalizedClip.model_validate(body.get("clip"))
                raw_transcript = body.get("transcript")
                transcript = TranscriptData.model_validate(raw_transcript) if raw_transcript else None
                if not transcript:
                    project_id = body.get("project_id") or getattr(clip, "project_id", None)
                    if project_id:
                        try:
                            transcript = get_transcript_for_project(project_id)
                        except Exception:
                            transcript = None
                settings = ProjectSettings.model_validate(body.get("settings", {}))
                project_id = body.get("project_id", "default_proj")

                temp_preview_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "projects", project_id, "previews"))
                os.makedirs(temp_preview_dir, exist_ok=True)
                clean_clip_id = re.sub(r"[^A-Za-z0-9_-]", "_", str(clip.id))
                preview_output_path = os.path.join(temp_preview_dir, f"{clean_clip_id}_preview.mp4")

                censor_matches = None
                if settings.auto_censor_enabled and transcript and transcript.segments:
                    c_words = settings.censor_words
                    censor_matches = []
                    for seg in transcript.segments:
                        if seg.end_ms > clip.start_ms and seg.start_ms < clip.end_ms:
                            for w in seg.words:
                                if w.end_ms > clip.start_ms and w.start_ms < clip.end_ms:
                                    if is_word_censored(w.word, c_words):
                                        censor_matches.append((w.start_ms, w.end_ms, w.word))

                edit_plan = build_edit_plan(
                    clip_id=clip.id,
                    start_ms=clip.start_ms,
                    end_ms=clip.end_ms,
                    settings=settings,
                    hook_start_ms=clip.hook_start_ms,
                    hook_end_ms=clip.hook_end_ms,
                    detected_silences=clip.detected_silences,
                    censored_words_matches=censor_matches,
                    custom_replay_hook=clip.replay_hook_in_context,
                    segments=getattr(clip, "segments", None)
                )

                rendered_path = generate_preview_proxy(
                    source_media=source_media,
                    clip=clip,
                    edit_plan=edit_plan,
                    transcript=transcript,
                    settings=settings,
                    preview_output_path=preview_output_path
                )

                self._send_json({
                    "preview_path": rendered_path,
                    "duration_ms": edit_plan.output_duration_ms,
                    "segments_count": len(edit_plan.segments),
                    "success": True
                })

            elif path == "/api/ai/validate":
                raw_text = body.get("raw_text", "")
                media_duration_ms = int(body.get("media_duration_ms", 0))
                min_dur = int(body.get("min_duration_sec", 10))
                max_dur = int(body.get("max_duration_sec", 120))
                allow_overlap = body.get("allow_overlap")
                requested_clip_count = body.get("requested_clip_count", body.get("clip_count"))
                if requested_clip_count is not None:
                    requested_clip_count = min(50, max(1, int(requested_clip_count)))
                content_type = normalize_content_type(body.get("content_type"))

                clips = validate_and_normalize_ai_response(
                    raw_response_text=raw_text,
                    media_duration_ms=media_duration_ms,
                    min_duration_sec=min_dur,
                    max_duration_sec=max_dur,
                    allow_overlap=allow_overlap,
                    requested_clip_count=requested_clip_count,
                    content_type=content_type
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
                min_dur = int(body.get("min_duration_sec", 15))
                max_dur = int(body.get("max_duration_sec", 60))
                requested_clip_count = min(50, max(1, int(body.get("clip_count", 5))))
                content_type = normalize_content_type(body.get("content_type"))

                if not api_key:
                    return self._send_error("API key is required for automated API mode.", 400, "ERR_AI_NO_KEY")

                prompt_text = (
                    f"Generate exactly {requested_clip_count} distinct clips. Each assembled clip must "
                    f"be between {min_dur} and {max_dur} seconds. For any clip with segments, "
                    f"calculate assembled duration as the sum of segment lengths, excluding gaps; "
                    f"aim about one second below the maximum when the minimum allows. Content type: "
                    f"{content_type.replace('_', ' ').upper()}. {CONTENT_TYPE_GUIDANCE[content_type]}\n\n"
                    f"{prompt_text}"
                )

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
                    media_duration_ms=media_duration_ms,
                    min_duration_sec=min_dur,
                    max_duration_sec=max_dur,
                    requested_clip_count=requested_clip_count,
                    content_type=content_type
                )
                self._send_json({
                    "raw_output": raw_output,
                    "clips": [c.model_dump() for c in clips],
                    "success": True
                })

            elif path == "/api/export":
                source_media = MediaMetadata.model_validate(body.get("source_media"))
                clip = NormalizedClip.model_validate(body.get("clip"))
                raw_transcript = body.get("transcript")
                transcript = TranscriptData.model_validate(raw_transcript) if raw_transcript else None
                if not transcript:
                    project_id = body.get("project_id") or getattr(clip, "project_id", None)
                    if project_id:
                        try:
                            transcript = get_transcript_for_project(project_id)
                        except Exception:
                            transcript = None
                settings = ProjectSettings.model_validate(body.get("settings", {}))
                output_dir = body.get("output_dir")

                if not output_dir:
                    output_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "exports"))

                with _task_lock:
                    _worker_tasks["export"] = {
                        "status": "exporting",
                        "percent": 5.0,
                        "message": f"Initializing export for {clip.title}...",
                        "error": None
                    }

                def export_progress_cb(pct: float, msg: str):
                    with _task_lock:
                        _worker_tasks["export"]["percent"] = round(pct, 1)
                        _worker_tasks["export"]["message"] = msg
                        _worker_tasks["export"]["status"] = "exporting" if pct < 100 else "completed"

                try:
                    out_file = export_clip(
                        source_media=source_media,
                        clip=clip,
                        transcript=transcript,
                        settings=settings,
                        output_dir=output_dir,
                        progress_callback=export_progress_cb
                    )
                    with _task_lock:
                        _worker_tasks["export"]["status"] = "completed"
                        _worker_tasks["export"]["percent"] = 100.0
                        _worker_tasks["export"]["message"] = "Export complete!"
                    self._send_json({"exported_file_path": out_file, "success": True})
                except Exception as ex:
                    is_cancelled = "cancelled" in str(ex).lower()
                    with _task_lock:
                        _worker_tasks["export"]["status"] = "cancelled" if is_cancelled else "error"
                        _worker_tasks["export"]["percent"] = 0.0
                        _worker_tasks["export"]["error"] = str(ex)
                        _worker_tasks["export"]["message"] = "Export cancelled by user." if is_cancelled else f"Export failed: {str(ex)}"
                    if is_cancelled:
                        self._send_json({"success": False, "cancelled": True, "message": "Export cancelled by user."})
                    else:
                        raise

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

            elif path == "/api/projects/delete":
                project_id = body.get("project_id")
                if not project_id:
                    return self._send_error("project_id is required", 400, "ERR_INP_MISSING")

                success = delete_project(project_id)
                self._send_json({"project_id": project_id, "success": success})

            elif path == "/api/custom-templates/save":
                from project_manager import save_custom_template
                saved = save_custom_template(body)
                self._send_json({"template": saved, "success": True})

            elif path == "/api/custom-templates/delete":
                from project_manager import delete_custom_template
                tpl_id = body.get("template_id")
                if not tpl_id:
                    return self._send_error("template_id is required", 400, "ERR_INP_MISSING")
                success = delete_custom_template(tpl_id)
                self._send_json({"success": success})

            elif path == "/api/projects/relink":
                project_id = body.get("project_id")
                new_path = body.get("new_media_path")
                if not isinstance(project_id, str) or not project_id.strip():
                    return self._send_error("project_id is required", 400, "ERR_INP_MISSING")
                if not isinstance(new_path, str) or not new_path.strip():
                    return self._send_error("new_media_path is required", 400, "ERR_INP_MISSING")
                manifest = relink_media(project_id, new_path)
                self._send_json({"manifest": manifest.model_dump(), "success": True})

            elif path == "/api/tools/check-folder-models":
                folder_path = body.get("folder_path")
                res = check_folder_for_models(folder_path)
                self._send_json(res)

            elif path == "/api/tools/set-paths":
                utilities_dir = body.get("utilities_dir")
                ffmpeg_dir = body.get("ffmpeg_dir")
                whisper_models_dir = body.get("whisper_models_dir")
                save_tool_config(ffmpeg_dir=ffmpeg_dir, whisper_models_dir=whisper_models_dir, utilities_dir=utilities_dir)
                status = get_all_tools_status()
                self._send_json({"tools": status, "success": True})

            elif path == "/api/tools/download-model":
                model_id = body.get("model_id", "base")
                storage_dir = body.get("storage_dir")
                use_openvino = body.get("use_openvino", False)

                def run_model_dl():
                    try:
                        download_whisper_model(model_id, storage_dir=storage_dir, use_openvino=use_openvino)
                    except Exception as ex:
                        sys.stderr.write(f"[ToolManager] Model download error: {ex}\n")

                thread = threading.Thread(target=run_model_dl, daemon=True)
                thread.start()
                self._send_json({"status": "started", "model_id": model_id, "success": True})

            elif path == "/api/tools/delete-model":
                model_id = body.get("model_id", "base")
                storage_dir = body.get("storage_dir")
                result = delete_whisper_model(model_id, storage_dir=storage_dir)
                status = get_all_tools_status()
                self._send_json({"result": result, "tools": status, "success": True})

            elif path == "/api/tools/download-openvino-model":
                model_id = body.get("model_id", "base")
                storage_dir = body.get("storage_dir")

                def run_ov_dl():
                    try:
                        download_openvino_whisper_model(model_id, storage_dir=storage_dir)
                    except Exception as ex:
                        sys.stderr.write(f"[ToolManager] OpenVINO Model download error: {ex}\n")

                thread = threading.Thread(target=run_ov_dl, daemon=True)
                thread.start()
                self._send_json({"status": "started", "model_id": model_id, "success": True})

            elif path == "/api/tools/download-ffmpeg":
                target_dir = body.get("target_dir") or get_active_ffmpeg_dir() or os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg"))

                def run_ff_dl():
                    try:
                        download_and_install_ffmpeg(target_dir)
                    except Exception as ex:
                        sys.stderr.write(f"[ToolManager] FFmpeg install error: {ex}\n")

                thread = threading.Thread(target=run_ff_dl, daemon=True)
                thread.start()
                self._send_json({"status": "started", "target_dir": target_dir, "success": True})

            elif path == "/api/tools/easy-setup":
                model_size = body.get("model_size", "base")
                ffmpeg_dir = body.get("ffmpeg_dir")
                whisper_models_dir = body.get("whisper_models_dir")

                def run_setup_job():
                    try:
                        run_easy_setup(
                            model_size=model_size,
                            ffmpeg_dir=ffmpeg_dir,
                            whisper_models_dir=whisper_models_dir
                        )
                    except Exception as ex:
                        sys.stderr.write(f"[ToolManager] Easy setup error: {ex}\n")

                thread = threading.Thread(target=run_setup_job, daemon=True)
                thread.start()
                self._send_json({"status": "started", "success": True})

            elif path == "/api/downloader/info":
                url = body.get("url")
                if not url or not isinstance(url, str) or not url.strip():
                    return self._send_error("A valid URL is required.", 400, "ERR_INP_MISSING")
                try:
                    info = downloader_manager.fetch_info(url.strip())
                    self._send_json(info)
                except Exception as ex:
                    self._send_error(str(ex), 400, "ERR_DOWNLOADER_INFO")

            elif path == "/api/downloader/download":
                url = body.get("url")
                if not url or not isinstance(url, str) or not url.strip():
                    return self._send_error("A valid URL is required.", 400, "ERR_INP_MISSING")
                resolution = body.get("resolution", "best")
                custom_dir = body.get("custom_dir")
                result = downloader_manager.start_download(url.strip(), resolution=resolution, custom_dir=custom_dir)
                if not result.get("success"):
                    return self._send_error(result.get("error", "Failed to start download"), 400, "ERR_DOWNLOAD_BUSY")
                self._send_json(result)

            elif path == "/api/downloader/cancel":
                result = downloader_manager.cancel_download()
                self._send_json(result)

            else:
                self._send_error("Endpoint not found", 404, "ERR_NOT_FOUND")

        except RequestBodyError as e:
            self._send_error(str(e), e.status, e.code)
        except ValidationError as e:
            self._send_error(f"Request fields are invalid: {e}", 400, "ERR_REQUEST_INVALID")
        except Exception as e:
            traceback.print_exc()
            self._send_error(str(e), 500, "ERR_SERVER_EXCEPTION")

def run_server(port: int = 8765):
    # Set up production logging to user-data logs directory if configured
    user_data = os.environ.get("CLIPXTON_USER_DATA")
    if user_data:
        logs_dir = os.path.join(user_data, "logs")
        try:
            os.makedirs(logs_dir, exist_ok=True)
            log_file = os.path.join(logs_dir, "worker.log")
            sys.stdout = open(log_file, "a", encoding="utf-8", buffering=1)
            sys.stderr = sys.stdout
            print(f"\n--- Worker starting at {time.strftime('%Y-%m-%d %H:%M:%S')} ---", flush=True)
        except Exception as log_err:
            print(f"Failed to redirect worker log: {log_err}", file=sys.__stderr__)

    # Fast non-blocking check if a worker is already listening on this port (<1ms)
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.02)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            print(f"AI Clipper Background Worker is already active on http://127.0.0.1:{port}", flush=True)
            return

    init_database()
    server_address = ("127.0.0.1", port)
    try:
        httpd = ThreadedHTTPServer(server_address, WorkerHandler)
    except OSError as e:
        print(f"[Worker] Could not bind port {port}: {e}", file=sys.stderr)
        return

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

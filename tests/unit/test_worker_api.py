"""
Unit tests for Worker Server REST API endpoints.
Tests request/response contracts and error handling without requiring a spawned server.
"""

import os
import sys
import json
import pytest
import threading
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from worker_server import ThreadedHTTPServer, WorkerHandler, init_database

@pytest.fixture(scope="module")
def server_port():
    init_database()
    # Bind to random ephemeral port
    server = ThreadedHTTPServer(("127.0.0.1", 0), WorkerHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    time.sleep(0.1)
    yield port
    server.shutdown()
    server.server_close()

def http_get(port: int, path: str):
    url = f"http://127.0.0.1:{port}{path}"
    req = Request(url, headers={"User-Agent": "TestClient"})
    with urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8")), resp.status

def http_post(port: int, path: str, data: dict):
    url = f"http://127.0.0.1:{port}{path}"
    body = json.dumps(data).encode("utf-8")
    req = Request(url, data=body, headers={"Content-Type": "application/json", "User-Agent": "TestClient"})
    with urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8")), resp.status

def test_api_health_endpoint(server_port):
    data, status = http_get(server_port, "/health")
    assert status == 200
    assert data["status"] == "ok"
    assert "hardware_acceleration" in data
    assert "ffmpeg_available" in data

def test_api_templates_and_presets(server_port):
    templates, s1 = http_get(server_port, "/api/templates")
    assert s1 == 200
    assert "genres" in templates
    assert "general" in templates["genres"]

    presets, s2 = http_get(server_port, "/api/caption-presets")
    assert s2 == 200
    assert "presets" in presets
    assert "tiktok_pop" in presets["presets"]

def test_api_validate_ai_clips(server_port):
    raw_payload = {
        "raw_text": '{"clips": [{"title": "API Test Clip", "start_sec": 5.0, "end_sec": 20.0, "score": 0.9}]}',
        "media_duration_ms": 60000
    }
    data, status = http_post(server_port, "/api/ai/validate", raw_payload)
    assert status == 200
    assert data["success"] is True
    assert len(data["clips"]) == 1
    assert data["clips"][0]["title"] == "API Test Clip"

def test_api_manual_packet(server_port):
    payload = {
        "transcript": {
            "version": "1.0.0",
            "language": "en",
            "duration_ms": 30000,
            "model_used": "faster-whisper-base.en",
            "segments": [
                {
                    "id": 1,
                    "start_ms": 0,
                    "end_ms": 5000,
                    "speaker": "speaker_0",
                    "text": "Hello world from worker API test."
                }
            ]
        },
        "genre": "comedy",
        "clip_count": 5
    }
    data, status = http_post(server_port, "/api/ai/manual-packet", payload)
    assert status == 200
    assert data["success"] is True
    assert "packet" in data
    assert "Hello world from worker API test." in data["packet"]["packet_text"]

def test_api_chunked_transfer_encoding(server_port):
    import http.client
    conn = http.client.HTTPConnection("127.0.0.1", server_port)
    conn.putrequest("POST", "/api/ai/validate")
    conn.putheader("Content-Type", "application/json")
    conn.putheader("Transfer-Encoding", "chunked")
    conn.endheaders()

    body = b'{"raw_text": "{\\"clips\\": [{\\"title\\": \\"Chunked Clip\\", \\"start_sec\\": 1.0, \\"end_sec\\": 10.0}]}", "media_duration_ms": 60000}'
    # Send in chunked format: <hex_len>\r\n<chunk>\r\n0\r\n\r\n
    chunk = f"{len(body):x}\r\n".encode("utf-8") + body + b"\r\n0\r\n\r\n"
    conn.send(chunk)
    resp = conn.getresponse()
    assert resp.status == 200
    res_data = json.loads(resp.read().decode("utf-8"))
    assert res_data["success"] is True
    assert res_data["clips"][0]["title"] == "Chunked Clip"

def test_api_error_handling_on_invalid_endpoint(server_port):
    with pytest.raises(HTTPError) as exc_info:
        http_get(server_port, "/api/nonexistent")
    assert exc_info.value.code == 404

def test_api_transcribe_status_endpoint(server_port):
    data, status = http_get(server_port, "/api/transcribe/status")
    assert status == 200
    assert "status" in data
    assert "percent" in data
    assert "message" in data

def test_api_tools_status_and_paths(server_port):
    # Test GET /api/tools/status
    data, status = http_get(server_port, "/api/tools/status")
    assert status == 200
    assert data["success"] is True
    assert "tools" in data
    assert "ffmpeg" in data["tools"]
    assert "whisper" in data["tools"]
    assert "models" in data["tools"]["whisper"]
    assert len(data["tools"]["whisper"]["models"]) == 2
    assert "utilities" in data["tools"]

    # Test POST /api/tools/set-paths
    post_data, post_status = http_post(server_port, "/api/tools/set-paths", {
        "ffmpeg_dir": "",
        "whisper_models_dir": ""
    })
    assert post_status == 200
    assert post_data["success"] is True
    assert "tools" in post_data

    # Test download status endpoints
    dl_wh_data, wh_status = http_get(server_port, "/api/tools/download-model/status")
    assert wh_status == 200
    assert "status" in dl_wh_data

    dl_ff_data, ff_status = http_get(server_port, "/api/tools/download-ffmpeg/status")
    assert ff_status == 200
    assert "status" in dl_ff_data

    dl_easy_data, easy_status = http_get(server_port, "/api/tools/easy-setup/status")
    assert easy_status == 200
    assert "status" in dl_easy_data

def test_api_tools_set_custom_paths(server_port, tmp_path):
    custom_ff = str(tmp_path / "worker_test_ffmpeg")
    custom_wh = str(tmp_path / "worker_test_whisper")

    post_data, post_status = http_post(server_port, "/api/tools/set-paths", {
        "ffmpeg_dir": custom_ff,
        "whisper_models_dir": custom_wh
    })
    assert post_status == 200
    assert post_data["success"] is True
    assert post_data["tools"]["ffmpeg"]["directory"] == custom_ff
    assert post_data["tools"]["ffmpeg"]["installed"] is True
    assert post_data["tools"]["whisper"]["storage_dir"] == custom_wh

    # Reset
    reset_data, _ = http_post(server_port, "/api/tools/set-paths", {
        "ffmpeg_dir": "",
        "whisper_models_dir": ""
    })
    assert reset_data["tools"]["ffmpeg"]["is_custom"] is False

def test_api_cancellation_endpoints(server_port):
    # Test transcribe cancel endpoint
    cancel_t, s_t = http_post(server_port, "/api/transcribe/cancel", {})
    assert s_t == 200
    assert cancel_t["success"] is True
    assert cancel_t["cancelled"] is True

    # Test transcribe status reflects cancellation
    st_data, s_st = http_get(server_port, "/api/transcribe/status")
    assert s_st == 200
    assert st_data["status"] == "cancelled"

    # Test export cancel endpoint
    cancel_e, s_e = http_post(server_port, "/api/export/cancel", {})
    assert s_e == 200
    assert cancel_e["success"] is True
    assert cancel_e["cancelled"] is True

    # Test export status reflects cancellation
    exp_data, s_exp = http_get(server_port, "/api/export/status")
    assert s_exp == 200
    assert exp_data["status"] == "cancelled"

def test_api_projects_delete(server_port):
    manifest_payload = {
        "manifest": {
            "project_id": "api_del_proj_99",
            "name": "To Be Deleted",
            "source_media": {
                "file_path": "C:/dummy.mp4",
                "file_name": "dummy.mp4",
                "file_size_bytes": 1000,
                "duration_ms": 60000,
                "width": 1920,
                "height": 1080,
                "fps": 30.0,
                "video_codec": "h264",
                "audio_codec": "aac",
                "audio_channels": 2
            },
            "clips": []
        }
    }
    save_res, s_save = http_post(server_port, "/api/projects/save", manifest_payload)
    assert s_save == 200
    assert save_res["success"] is True

    plist, s_list = http_get(server_port, "/api/projects/list")
    assert s_list == 200
    assert any(p["project_id"] == "api_del_proj_99" for p in plist["projects"])

    del_res, s_del = http_post(server_port, "/api/projects/delete", {"project_id": "api_del_proj_99"})
    assert s_del == 200
    assert del_res["success"] is True

    plist2, _ = http_get(server_port, "/api/projects/list")
    assert not any(p["project_id"] == "api_del_proj_99" for p in plist2["projects"])

    try:
        http_post(server_port, "/api/projects/delete", {})
        assert False, "Should have raised HTTPError"
    except HTTPError as e:
        assert e.code == 400



def test_api_check_folder_for_models(server_port, tmp_path):
    from model_obfuscation import pack_model_directory
    # Test 1: Empty folder -> not found
    empty_dir = str(tmp_path / "empty_models")
    os.makedirs(empty_dir, exist_ok=True)
    res, status = http_post(server_port, "/api/tools/check-folder-models", {"folder_path": empty_dir})
    assert status == 200
    assert res["success"] is True
    assert res["found"] is False
    assert "aren't any downloaded version" in res["message"]

    # Test 2: Valid container .dat model -> found
    src_dir = tmp_path / "src_model"
    src_dir.mkdir(parents=True, exist_ok=True)
    (src_dir / "model.bin").write_bytes(b"dummy_weights" * 100000)
    (src_dir / "config.json").write_text("{}", encoding="utf-8")

    model_dir = str(tmp_path / "valid_models")
    os.makedirs(model_dir, exist_ok=True)
    pack_model_directory(str(src_dir), os.path.join(model_dir, "engine_core_v1.dat"))

    res2, status2 = http_post(server_port, "/api/tools/check-folder-models", {"folder_path": model_dir})
    assert status2 == 200
    assert res2["success"] is True
    assert res2["found"] is True
    assert "base" in res2["models"]

    # Cleanup: Reset tool paths so tests don't leak state
    http_post(server_port, "/api/tools/set-paths", {
        "ffmpeg_dir": "",
        "whisper_models_dir": "",
        "utilities_dir": ""
    })

def test_api_downloader_endpoints(server_port):
    status_data, status_code = http_get(server_port, "/api/downloader/status")
    assert status_code == 200
    assert "status" in status_data
    assert "progress" in status_data

    # Cancel when idle
    cancel_data, cancel_code = http_post(server_port, "/api/downloader/cancel", {})
    assert cancel_code == 200
    assert cancel_data["success"] is False

    # Empty URL validation
    try:
        http_post(server_port, "/api/downloader/info", {"url": ""})
        assert False, "Should have raised HTTPError 400"
    except HTTPError as e:
        assert e.code == 400


def test_api_export_without_transcript(server_port):
    from unittest.mock import patch
    payload = {
        "source_media": {
            "file_path": "C:/fake/video.mp4",
            "file_name": "video.mp4",
            "file_size_bytes": 5000000,
            "duration_ms": 30000,
            "width": 1920,
            "height": 1080,
            "fps": 30.0,
            "video_codec": "h264",
            "audio_codec": "aac",
            "audio_channels": 2
        },
        "clip": {
            "id": "clip_test_01",
            "original_start_ms": 5000,
            "original_end_ms": 15000,
            "start_ms": 5000,
            "end_ms": 15000,
            "title": "Hook Clip Without Transcript",
            "rationale": "Testing export when transcript is None",
            "score": 0.95
        },
        "transcript": None,
        "settings": {
            "aspect_ratio": "9:16",
            "resolution": "1080p"
        }
    }
    with patch("worker_server.export_clip", return_value="C:/fake/exports/exported.mp4") as mock_export:
        res, status = http_post(server_port, "/api/export", payload)
        assert status == 200
        assert res["success"] is True
        assert res["exported_file_path"] == "C:/fake/exports/exported.mp4"
        assert mock_export.called
        call_kwargs = mock_export.call_args[1]
        assert call_kwargs["transcript"] is None
        assert call_kwargs["clip"].id == "clip_test_01"


def test_worker_rejects_cross_origin_browser_requests(server_port):
    import urllib.error
    url = f"http://127.0.0.1:{server_port}/health"
    request = Request(url, headers={"Origin": "https://malicious.example"})
    with pytest.raises(HTTPError) as response:
        urlopen(request)
    assert response.value.code == 403
    body = json.loads(response.value.read().decode("utf-8"))
    assert body["code"] == "ERR_CROSS_ORIGIN"


def test_worker_rejects_unexpected_host_header(server_port):
    url = f"http://127.0.0.1:{server_port}/health"
    request = Request(url, headers={"Host": f"attacker.example:{server_port}"})
    with pytest.raises(HTTPError) as response:
        urlopen(request)
    assert response.value.code == 403

def test_worker_blocks_cross_origin_preflight_and_simple_post(server_port):
    base = f"http://127.0.0.1:{server_port}/health"
    origin = "https://malicious.example"
    for request in (
        Request(base, method="OPTIONS", headers={"Origin": origin}),
        Request(base, data=b"{}", method="POST", headers={"Origin": origin, "Content-Type": "text/plain"}),
    ):
        with pytest.raises(HTTPError) as response:
            urlopen(request)
        assert response.value.code == 403


def test_worker_does_not_publish_cors_access_for_local_api(server_port):
    request = Request(f"http://127.0.0.1:{server_port}/health")
    with urlopen(request) as response:
        assert response.status == 200
        assert response.headers.get("Access-Control-Allow-Origin") is None
def test_worker_limits_chunked_request_bodies(server_port, monkeypatch):
    import http.client
    import worker_server

    monkeypatch.setattr(worker_server, "MAX_REQUEST_BYTES", 8)
    conn = http.client.HTTPConnection("127.0.0.1", server_port)
    conn.putrequest("POST", "/api/ai/validate")
    conn.putheader("Content-Type", "application/json")
    conn.putheader("Transfer-Encoding", "chunked")
    conn.endheaders()
    conn.send(b"9\r\n123456789\r\n0\r\n\r\n")

    response = conn.getresponse()
    body = json.loads(response.read().decode("utf-8"))
    conn.close()

    assert response.status == 413
    assert body["code"] == "ERR_REQUEST_TOO_LARGE"
    assert "limit" in body["error"]
def test_worker_accepts_empty_chunked_json_body(server_port):
    import http.client

    conn = http.client.HTTPConnection("127.0.0.1", server_port)
    conn.putrequest("POST", "/api/transcribe/cancel")
    conn.putheader("Content-Type", "application/json")
    conn.putheader("Transfer-Encoding", "chunked")
    conn.endheaders()
    conn.send(b"0\r\n\r\n")

    response = conn.getresponse()
    body = json.loads(response.read().decode("utf-8"))
    conn.close()

    assert response.status == 200
    assert body["success"] is True
def test_worker_rejects_ambiguous_chunked_framing(server_port):
    import http.client

    conn = http.client.HTTPConnection("127.0.0.1", server_port)
    conn.putrequest("POST", "/api/ai/validate")
    conn.putheader("Content-Type", "application/json")
    conn.putheader("Transfer-Encoding", "chunked")
    conn.putheader("Content-Length", "0")
    conn.endheaders()
    conn.send(b"0\r\n\r\n")

    response = conn.getresponse()
    body = json.loads(response.read().decode("utf-8"))
    conn.close()

    assert response.status == 400
    assert body["code"] == "ERR_REQUEST_INVALID"
    assert "framing" in body["error"]

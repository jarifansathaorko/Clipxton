import json
import pytest
import os
import sys
import wave
import struct
from urllib.request import Request, urlopen

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../src/App.Worker")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../src/App.Core")))

from worker_server import run_server
import threading

@pytest.fixture(scope="module")
def editing_server_port():
    import socket
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("", 0))
    port = s.getsockname()[1]
    s.close()

    thread = threading.Thread(target=run_server, kwargs={"port": port}, daemon=True)
    thread.start()

    # Wait for server ready
    import time
    for _ in range(50):
        try:
            req = Request(f"http://127.0.0.1:{port}/api/health")
            with urlopen(req, timeout=1) as resp:
                if resp.status == 200:
                    break
        except Exception:
            time.sleep(0.05)
    return port

def http_post(port, path, payload):
    data = json.dumps(payload).encode("utf-8")
    req = Request(f"http://127.0.0.1:{port}{path}", data=data, headers={"Content-Type": "application/json"})
    with urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8")), resp.status

def test_api_detect_silences(editing_server_port, tmp_path):
    # Create 3-second test WAV with silence
    wav_path = str(tmp_path / "test_silence.wav")
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        frames = [struct.pack("<h", 0) for _ in range(3 * 16000)]
        wf.writeframes(b"".join(frames))

    payload = {
        "video_path": wav_path,
        "clip_start_ms": 0,
        "clip_end_ms": 3000,
        "sensitivity": "balanced"
    }
    data, status = http_post(editing_server_port, "/api/edit/detect-silences", payload)
    assert status == 200
    assert data["success"] is True
    res = data["result"]
    assert res["original_duration_ms"] == 3000
    assert res["estimated_removed_ms"] > 0
    assert len(res["detected_silences"]) > 0

def test_api_build_plan(editing_server_port):
    payload = {
        "clip": {
            "id": "c1",
            "start_ms": 10000,
            "end_ms": 30000,
            "original_start_ms": 10000,
            "original_end_ms": 30000,
            "title": "World Record",
            "rationale": "Great hook",
            "hook_start_ms": 20000,
            "hook_end_ms": 23000,
            "replay_hook_in_context": True
        },
        "settings": {
            "hook_to_context_enabled": True,
            "remove_silences_enabled": True,
            "auto_censor_enabled": True,
            "censor_sound_effect": "beep",
            "replay_hook_in_context": True
        },
        "detected_silences": [{"start_ms": 14000, "end_ms": 16000}],
        "transcript": {
            "duration_ms": 40000,
            "segments": [
                {
                    "id": 1,
                    "start_ms": 20500,
                    "end_ms": 22000,
                    "text": "holy shit",
                    "words": [{"word": "shit", "start_ms": 21000, "end_ms": 21500}]
                }
            ]
        }
    }
    data, status = http_post(editing_server_port, "/api/edit/build-plan", payload)
    assert status == 200
    assert data["success"] is True
    plan = data["plan"]
    assert plan["schema_version"] == "2.0"
    assert len(plan["segments"]) >= 2
    assert plan["hook_enabled"] is True
    assert plan["censor_enabled"] is True
    assert len(plan["audio_effects"]) == 2  # Once in hook, once in context!

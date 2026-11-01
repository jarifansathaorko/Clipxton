"""
Unit tests for Tool Manager module (FFmpeg, Whisper models, and selectable storage).
"""

import os
import sys
import pytest

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from tool_manager import (
    load_tool_config,
    save_tool_config,
    get_active_ffmpeg_dir,
    get_active_whisper_models_dir,
    check_ffmpeg_status,
    check_whisper_model_status,
    get_all_tools_status,
    get_download_status,
    WHISPER_MODELS_CATALOG,
    detect_intel_arc_gpu,
    check_openvino_whisper_status,
    OPENVINO_MODELS_CATALOG
)

def test_models_catalog_integrity():
    assert len(WHISPER_MODELS_CATALOG) == 2
    ids = [m["id"] for m in WHISPER_MODELS_CATALOG]
    assert "base" in ids
    assert "large-v3-turbo" in ids

def test_check_ffmpeg_status():
    status = check_ffmpeg_status()
    assert "installed" in status
    assert "directory" in status
    assert "ffmpeg_path" in status
    assert "version" in status
    assert status["installed"] is True
    assert "ffmpeg" in status["version"].lower()

def test_check_whisper_model_status():
    # base.en is known to be cached in the dev environment
    base_st = check_whisper_model_status("base")
    assert base_st["id"] == "base"
    assert "installed" in base_st
    assert "size_mb" in base_st
    assert base_st["size_mb"] > 0

    # Non-existent or not-downloaded model check
    fake_st = check_whisper_model_status("nonexistent_model_xyz")
    assert fake_st["installed"] is False

def test_get_all_tools_status():
    all_status = get_all_tools_status()
    assert "ffmpeg" in all_status
    assert "whisper" in all_status
    assert "models" in all_status["whisper"]
    assert "storage_dir" in all_status["whisper"]
    assert len(all_status["whisper"]["models"]) == 2
    assert "utilities" in all_status

def test_save_and_load_tool_config(tmp_path):
    orig_ffmpeg = get_active_ffmpeg_dir()
    orig_wh = get_active_whisper_models_dir()

    test_custom_dir = str(tmp_path / "custom_models")
    save_tool_config(whisper_models_dir=test_custom_dir)

    cfg = load_tool_config()
    assert cfg["whisper_models_dir"] == test_custom_dir

    active_wh = get_active_whisper_models_dir()
    assert active_wh == test_custom_dir

    # Reset
    save_tool_config(ffmpeg_dir="", whisper_models_dir="")
    reset_wh = get_active_whisper_models_dir()
    assert reset_wh is None

def test_download_status_initial_state():
    st_wh = get_download_status("whisper")
    assert st_wh["status"] in ["idle", "downloading", "completed", "error"]
    assert "percent" in st_wh

    st_ff = get_download_status("ffmpeg")
    assert "status" in st_ff

    st_easy = get_download_status("easy_setup")
    assert "status" in st_easy

def test_intel_arc_gpu_detection_and_openvino_catalog():
    assert len(OPENVINO_MODELS_CATALOG) == 2
    arc_status = detect_intel_arc_gpu()
    assert "available" in arc_status
    assert "device_name" in arc_status
    assert "openvino_available" in arc_status
    assert isinstance(arc_status["available"], bool)
    if arc_status["available"]:
        assert "Arc" in arc_status["device_name"]
    


    ov_ids = [m["id"] for m in OPENVINO_MODELS_CATALOG]

    assert "large-v3-turbo" in ov_ids

    model_st = check_openvino_whisper_status("base")
    assert model_st["id"] == "base"
    assert "installed" in model_st

def test_change_ffmpeg_storage_path_provisions_and_updates(tmp_path):
    custom_ffmpeg_dir = str(tmp_path / "custom_ffmpeg_bin")

    # User selects new folder
    save_tool_config(ffmpeg_dir=custom_ffmpeg_dir)

    # Verify binaries were provisioned and config updated
    cfg = load_tool_config()
    assert cfg["ffmpeg_dir"] == custom_ffmpeg_dir

    status = check_ffmpeg_status()
    assert status["directory"] == custom_ffmpeg_dir
    assert status["installed"] is True
    assert status["is_custom"] is True
    assert os.path.exists(os.path.join(custom_ffmpeg_dir, "ffmpeg.exe"))

    # Reset to default
    save_tool_config(ffmpeg_dir="")
    reset_st = check_ffmpeg_status()
    assert reset_st["is_custom"] is False
    assert reset_st["installed"] is True


def test_active_downloading_whisper_model_state():
    import tool_manager
    # Simulate active download in progress for medium.en
    with tool_manager._tool_lock:
        tool_manager._active_downloads["whisper"] = {
            "status": "downloading",
            "model_id": "medium.en",
            "percent": 24.5,
            "message": "Downloading medium.en: 350MB / 1450MB (24.5%)",
            "error": None
        }

    st = tool_manager.check_whisper_model_status("medium.en")
    assert st["is_downloading"] is True
    assert st["installed"] is False  # Must not report installed while downloading!
    assert st["download_percent"] == 24.5
    assert "24.5%" in st["download_message"]

    # Reset back to idle
    with tool_manager._tool_lock:
        tool_manager._active_downloads["whisper"] = {
            "status": "idle",
            "model_id": "",
            "percent": 0.0,
            "message": "Idle",
            "error": None
        }

    st_idle = tool_manager.check_whisper_model_status("medium.en")
    assert st_idle["is_downloading"] is False


def test_intel_arc_tools_status():
    import tool_manager
    all_st = tool_manager.get_all_tools_status()
    assert "intel_arc" in all_st
    assert "available" in all_st["intel_arc"]


def test_system_hardware_profiling():
    import tool_manager
    hw = tool_manager.get_system_hardware_profile()
    assert "cpu" in hw
    assert "memory" in hw
    assert "gpu" in hw
    assert "recommendations" in hw

    assert hw["cpu"]["logical_cores"] >= 1
    assert hw["cpu"]["optimal_threads"] >= 1
    assert hw["memory"]["total_gb"] > 0
    assert hw["recommendations"]["optimal_whisper_model"] in ["base", "large-v3-turbo"]
    assert "power_mode" in hw["recommendations"]


def test_openvino_model_multi_directory_detection(tmp_path):
    import tool_manager
    custom_root = tmp_path / "custom_engine"
    engine_models = custom_root / ".clipx_engine" / "sys_data"
    engine_models.mkdir(parents=True)

    # Create mock openvino model snapshot
    repo_folder = engine_models / "models--OpenVINO--whisper-large-v3-turbo-fp16-ov"
    snap_folder = repo_folder / "snapshots" / "mock_snap_hash"
    snap_folder.mkdir(parents=True)
    (snap_folder / "openvino_model.xml").write_text("<xml/>", encoding="utf-8")
    (snap_folder / "openvino_model.bin").write_bytes(b"mock_bin")

    # Configure tool manager with utilities_dir
    tool_manager.save_tool_config(utilities_dir=str(custom_root))

    ov_st = tool_manager.check_openvino_whisper_status("large-v3-turbo")
    assert ov_st["installed"] is True
    assert "mock_snap_hash" in ov_st["path"]

    wh_st = tool_manager.check_whisper_model_status("large-v3-turbo")
    assert wh_st["openvino_installed"] is True
    assert wh_st["installed"] is True

    # Reset
    tool_manager.save_tool_config(utilities_dir="")

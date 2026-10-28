"""
Unit tests for Model Obfuscation, Disguised Containers, and Sensitive Architecture Scrubbing.
Ensures zero plaintext model keywords exist in stored utility files and verifies round-trip container integrity.
"""

import os
import sys
import tempfile
import shutil
import pytest

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from model_obfuscation import (
    OBFUSCATION_HEADER,
    get_friendly_model_name,
    get_model_blob_name,
    pack_model_directory,
    unpack_model_blob,
    get_runtime_unpacked_path,
    migrate_legacy_models_to_containers,
)
import tool_manager

def test_friendly_model_names():
    # Model V1
    name_v1 = get_friendly_model_name("base", is_openvino=False)
    assert name_v1 == "Model V1 (Standard)"
    assert "whisper" not in name_v1.lower()
    assert "systran" not in name_v1.lower()

    # Model V1 Accelerated
    name_v1_ov = get_friendly_model_name("base", is_openvino=True)
    assert name_v1_ov == "Model V1 (Standard) [Hardware Accelerated]"
    assert "openvino" not in name_v1_ov.lower()

    # Model V2
    name_v2 = get_friendly_model_name("large-v3-turbo", is_openvino=False)
    assert name_v2 == "Model V2 (Enhanced)"
    assert "large-v3-turbo" not in name_v2
    assert "whisper" not in name_v2.lower()

    # Model V2 Accelerated
    name_v2_ov = get_friendly_model_name("large-v3-turbo", is_openvino=True)
    assert name_v2_ov == "Model V2 (Enhanced) [Hardware Accelerated]"
    assert "openvino" not in name_v2_ov.lower()
    assert "turbo" not in name_v2_ov.lower()

def test_disguised_blob_names():
    assert get_model_blob_name("base", is_openvino=False) == "engine_core_v1.dat"
    assert get_model_blob_name("base.en", is_openvino=False) == "engine_core_v1.dat"
    assert get_model_blob_name("large-v3-turbo", is_openvino=False) == "engine_core_v2.dat"

    assert get_model_blob_name("base", is_openvino=True) == "engine_accel_v1.dat"
    assert get_model_blob_name("large-v3-turbo", is_openvino=True) == "engine_accel_v2.dat"

def test_container_packing_unpacking_and_scrubbing(tmp_path):
    # 1. Create a dummy model directory containing sensitive files and keywords
    src_model = tmp_path / "mock_whisper_large_v3"
    src_model.mkdir()

    (src_model / "model.bin").write_bytes(b"whisper_openai_systran_model_weights_bin_" * 500)
    (src_model / "config.json").write_text('{"model_type": "whisper", "architectures": ["WhisperForConditionalGeneration"]}', encoding="utf-8")
    (src_model / "tokenizer.json").write_text('{"name": "whisper_tokenizer", "vocab": ["openvino", "decoder"]}', encoding="utf-8")
    (src_model / "README.md").write_text("# OpenAI Whisper Large V3 Turbo model details", encoding="utf-8")

    # 2. Pack model directory into .dat container
    target_blob = str(tmp_path / "engine_core_v2.dat")
    pack_model_directory(str(src_model), target_blob)

    assert os.path.isfile(target_blob)
    with open(target_blob, "rb") as f:
        blob_bytes = f.read()

    # Header check
    assert blob_bytes.startswith(OBFUSCATION_HEADER)

    # ZERO occurrences of sensitive keywords in the container file!
    sensitive_keywords = [b"whisper", b"openvino", b"systran", b"openai", b"decoder", b"tokenizer.json"]
    for kw in sensitive_keywords:
        assert kw not in blob_bytes.lower(), f"Sensitive keyword '{kw.decode()}' leaked in packed container!"

    # 3. Unpack model into a new directory
    unpacked_dir = str(tmp_path / "unpacked_model")
    unpack_model_blob(target_blob, unpacked_dir)

    # 4. Verify all essential model files were recovered accurately
    assert os.path.isfile(os.path.join(unpacked_dir, "model.bin"))
    assert os.path.isfile(os.path.join(unpacked_dir, "config.json"))
    assert os.path.isfile(os.path.join(unpacked_dir, "tokenizer.json"))

    # Verify README.md was stripped during packing to eliminate metadata
    assert not os.path.exists(os.path.join(unpacked_dir, "README.md"))

    with open(os.path.join(unpacked_dir, "model.bin"), "rb") as f:
        assert f.read() == b"whisper_openai_systran_model_weights_bin_" * 500

def test_corrupted_container_unpacking_raises_error(tmp_path):
    bad_blob = tmp_path / "bad.dat"
    bad_blob.write_bytes(b"INVALID_HEADER_DATA_123456789")

    target_dir = tmp_path / "fail_dir"
    with pytest.raises(ValueError, match="Invalid binary format"):
        unpack_model_blob(str(bad_blob), str(target_dir))

def test_runtime_unpacked_path_caching(tmp_path):
    src_model = tmp_path / "mock_core_model"
    src_model.mkdir()
    (src_model / "model.bin").write_bytes(b"test_runtime_weights")
    (src_model / "config.json").write_text("{}", encoding="utf-8")

    blob_path = str(tmp_path / "engine_core_v1.dat")
    pack_model_directory(str(src_model), blob_path)

    # Request runtime path
    rt_path = get_runtime_unpacked_path(blob_path, "engine_core_v1.dat", is_openvino=False)
    assert os.path.isdir(rt_path)
    assert os.path.isfile(os.path.join(rt_path, "model.bin"))

    # Fast second fetch hits memory cache
    rt_path2 = get_runtime_unpacked_path(blob_path, "engine_core_v1.dat", is_openvino=False)
    assert rt_path == rt_path2

def test_legacy_migration_purges_unobfuscated_folders(tmp_path):
    storage_dir = tmp_path / "sys_data"
    storage_dir.mkdir()

    # Create mock legacy directory
    legacy_folder = storage_dir / "models--Systran--faster-whisper-base"
    snap_dir = legacy_folder / "snapshots" / "abc123"
    snap_dir.mkdir(parents=True)
    (snap_dir / "model.bin").write_bytes(b"legacy_weights")
    (snap_dir / "config.json").write_text("{}", encoding="utf-8")

    # Run migration
    migrate_legacy_models_to_containers(str(storage_dir))

    # Assert legacy un-obfuscated folder is completely removed from disk
    assert not os.path.exists(str(legacy_folder))

    # Assert proprietary container was generated
    expected_dat = storage_dir / "engine_core_v1.dat"
    assert os.path.isfile(str(expected_dat))

def test_tool_manager_catalogs_masked():
    for item in tool_manager.WHISPER_MODELS_CATALOG:
        assert "whisper" not in item["name"].lower()
        assert "Model V" in item["name"]

    for item in tool_manager.OPENVINO_MODELS_CATALOG:
        assert "whisper" not in item["name"].lower()
        assert "openvino" not in item["name"].lower()
        assert "[Hardware Accelerated]" in item["name"]

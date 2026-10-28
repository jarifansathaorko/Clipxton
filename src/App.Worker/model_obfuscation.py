"""
Model Obfuscation and Encapsulation Module for Clipxton.
Securely stores AI speech models in proprietary encrypted binary containers (.dat)
to prevent exposure of underlying model architecture, names, or vendor identifiers.
"""

import os
import sys
import time
import shutil
import tempfile
import tarfile
import threading
import hashlib
from typing import Optional, Dict, List

import numpy as np

OBFUSCATION_HEADER = b"CLPX_DAT_V1\x00"
_SEED_BYTES = b"CLPX_SECURE_BINARY_STORAGE_OBFUSCATION_KEY_2026_X86_64_OPTIMIZED_BLOB_FOR_CLIPXTON"
_OBFUSCATION_KEY_64K = None

_UNPACKED_CACHE: Dict[str, str] = {}
_UNPACK_LOCK = threading.Lock()

def get_obfuscation_key() -> np.ndarray:
    global _OBFUSCATION_KEY_64K
    if _OBFUSCATION_KEY_64K is None:
        _OBFUSCATION_KEY_64K = np.frombuffer((_SEED_BYTES * 1000)[:65536], dtype=np.uint8)
    return _OBFUSCATION_KEY_64K

def get_friendly_model_name(model_id: str, is_openvino: bool = False) -> str:
    """User-facing model name with zero vendor or raw architecture identifiers."""
    norm = "base" if model_id in ["base", "base.en", "v1"] else "large-v3-turbo"
    if norm == "large-v3-turbo":
        base_name = "Model V2 (Enhanced)"
    else:
        base_name = "Model V1 (Standard)"
    if is_openvino:
        return f"{base_name} [Hardware Accelerated]"
    return base_name

def get_model_blob_name(model_id: str, is_openvino: bool = False) -> str:
    """Returns the disguised binary container file name."""
    norm = "base" if model_id in ["base", "base.en", "v1"] else "large-v3-turbo"
    if is_openvino:
        return "engine_accel_v2.dat" if norm == "large-v3-turbo" else "engine_accel_v1.dat"
    return "engine_core_v2.dat" if norm == "large-v3-turbo" else "engine_core_v1.dat"

def pack_model_directory(src_dir: str, target_blob_path: str):
    """
    Packs a model directory into an encrypted/obfuscated single binary container.
    Strips any plaintext readme, documentation, or git metadata so nothing identifiable remains.
    """
    os.makedirs(os.path.dirname(os.path.abspath(target_blob_path)), exist_ok=True)
    tar_tmp = target_blob_path + ".tar.tmp"
    key = get_obfuscation_key()
    try:
        with tarfile.open(tar_tmp, "w:") as tar:
            tar.dereference = True
            for root, _, files in os.walk(src_dir):
                for f in files:
                    if f.lower().endswith((".md", ".gitattributes", ".tag", ".txt~")):
                        continue
                    full_p = os.path.join(root, f)
                    rel_p = os.path.relpath(full_p, src_dir)
                    tar.add(full_p, arcname=rel_p)

        with open(tar_tmp, "rb") as f_in, open(target_blob_path, "wb") as f_out:
            f_out.write(OBFUSCATION_HEADER)
            while True:
                chunk = f_in.read(65536)
                if not chunk:
                    break
                arr = np.frombuffer(chunk, dtype=np.uint8).copy()
                arr ^= key[:len(arr)]
                f_out.write(arr.tobytes())
    finally:
        if os.path.exists(tar_tmp):
            try:
                os.remove(tar_tmp)
            except Exception:
                pass

def unpack_model_blob(blob_path: str, target_dir: str):
    """
    Unpacks an encrypted/obfuscated binary container into a target directory.
    """
    os.makedirs(target_dir, exist_ok=True)
    tar_tmp = os.path.join(tempfile.gettempdir(), f"cx_tar_{os.getpid()}_{time.time_ns()}.tmp")
    key = get_obfuscation_key()
    try:
        with open(blob_path, "rb") as f_in, open(tar_tmp, "wb") as f_out:
            hdr = f_in.read(len(OBFUSCATION_HEADER))
            if hdr != OBFUSCATION_HEADER:
                raise ValueError("Invalid binary format or corrupted model container.")
            while True:
                chunk = f_in.read(65536)
                if not chunk:
                    break
                arr = np.frombuffer(chunk, dtype=np.uint8).copy()
                arr ^= key[:len(arr)]
                f_out.write(arr.tobytes())
        with tarfile.open(tar_tmp, "r:") as tar:
            tar.extractall(target_dir)
    finally:
        if os.path.exists(tar_tmp):
            try:
                os.remove(tar_tmp)
            except Exception:
                pass

def get_runtime_unpacked_path(blob_path: str, blob_name: str, is_openvino: bool = False) -> str:
    """
    Ensures an encrypted .dat container is unpacked in a private volatile temp directory
    and returns the unpacked folder path.
    """
    abs_blob = os.path.abspath(blob_path)
    mtime = os.path.getmtime(abs_blob) if os.path.exists(abs_blob) else 0
    size = os.path.getsize(abs_blob) if os.path.exists(abs_blob) else 0
    blob_hash = hashlib.sha256(f"{abs_blob}_{size}_{mtime}".encode("utf-8")).hexdigest()[:12]
    cache_key = f"{abs_blob}_{blob_hash}"

    with _UNPACK_LOCK:
        if cache_key in _UNPACKED_CACHE:
            p = _UNPACKED_CACHE[cache_key]
            if os.path.isdir(p):
                return p

        clean_tag = f"{blob_name.replace('.dat', '').replace('.', '_')}_{blob_hash}"
        runtime_dir = os.path.join(tempfile.gettempdir(), ".clipx_rt", clean_tag)

        # Check if already unpacked and valid
        valid = False
        if os.path.isdir(runtime_dir):
            if is_openvino:
                valid = any(f.endswith(".xml") for f in os.listdir(runtime_dir))
            else:
                mb = os.path.join(runtime_dir, "model.bin")
                valid = os.path.isfile(mb) and os.path.getsize(mb) > 0

        if not valid:
            unpack_model_blob(blob_path, runtime_dir)

        _UNPACKED_CACHE[cache_key] = runtime_dir
        return runtime_dir

def migrate_legacy_models_to_containers(storage_dir: str):
    """
    Scans storage_dir for any legacy un-obfuscated models--* folders
    and automatically packs them into proprietary .dat containers,
    then deletes the un-obfuscated folders to prevent exposure.
    """
    if not storage_dir or not os.path.isdir(storage_dir):
        return

    for item in os.listdir(storage_dir):
        full_item = os.path.join(storage_dir, item)
        if not os.path.isdir(full_item):
            continue

        lower = item.lower()
        if "whisper" not in lower and "models--" not in lower:
            continue

        is_ov = "openvino" in lower
        model_id = "large-v3-turbo" if "large" in lower else "base"
        blob_name = get_model_blob_name(model_id, is_openvino=is_ov)
        target_dat = os.path.join(storage_dir, blob_name)

        snap_dir = None
        for root, _, files in os.walk(full_item):
            if is_ov:
                if any(f.endswith(".xml") for f in files):
                    snap_dir = root
                    break
            else:
                if "model.bin" in files:
                    snap_dir = root
                    break

        if snap_dir:
            try:
                pack_model_directory(snap_dir, target_dat)
                shutil.rmtree(full_item, ignore_errors=True)
            except Exception:
                pass

# -*- mode: python ; coding: utf-8 -*-
"""
PyInstaller Spec file for Clipxton Background Worker.
Produces a self-contained onedir distribution for Windows x64.
"""

import sys
import os
from PyInstaller.utils.hooks import collect_all

block_cipher = None

# Base directories
base_dir = os.path.abspath(SPECPATH if 'SPECPATH' in globals() else os.getcwd())
root_dir = os.path.abspath(os.path.join(base_dir, ".."))
worker_dir = os.path.join(root_dir, "src", "App.Worker")
core_dir = os.path.join(root_dir, "src", "App.Core")

datas = [
    (os.path.join(core_dir, "prompt_templates.json"), "App.Core"),
    (os.path.join(core_dir, "caption_presets.json"), "App.Core"),
]
binaries = []
hiddenimports = [
    "models",
    "timeline_engine",
    "silence_detector",
    "media_probe",
    "audio_extractor",
    "transcription",
    "ai_service",
    "video_processor",
    "project_manager",
    "tool_manager",
    "media_downloader",
    "yt_dlp",
    "pydantic",
    "pydantic_core",
    "requests",
    "sqlite3",
    "http.server",
    "socketserver",
    "urllib.parse",
    "urllib.request",
    "av",
    "faster_whisper",
    "ctranslate2",
    "openvino",
    "onnxruntime",
]

# Collect dynamic data, binaries, and hidden imports for heavyweight AI packages
for pkg in ["faster_whisper", "ctranslate2", "openvino", "openvino_genai", "openvino_tokenizers", "onnxruntime", "tokenizers", "yt_dlp"]:
    try:
        pkg_datas, pkg_binaries, pkg_hidden = collect_all(pkg)
        datas.extend(pkg_datas)
        binaries.extend(pkg_binaries)
        hiddenimports.extend(pkg_hidden)
    except Exception as e:
        print(f"Warning collecting {pkg}: {e}")

# Prune unneeded binaries and development headers to optimize bundle size & portable startup time
EXCLUDED_BINARY_PATTERNS = [
    "openvino_intel_npu_compiler", # 100 MB offline NPU compiler (unused by Arc GPU / CPU)
    "openvino_tensorflow",         # Unused model frontend
    "openvino_pytorch",            # Unused model frontend
    "openvino_paddle",             # Unused model frontend
    "openvino_gguf",               # Unused model frontend
    "openvino.lib",                # Static import lib
]

binaries = [
    b for b in binaries 
    if not any(pattern in os.path.basename(b[0]).lower() for pattern in EXCLUDED_BINARY_PATTERNS)
]

datas = [
    d for d in datas 
    if not any(excluded in d[0].replace("\\", "/").lower() for excluded in ["/include/", "\\include\\", ".h", ".hpp", ".lib", "/cmake/", "\\cmake\\"])
]

a = Analysis(
    [os.path.join(worker_dir, "worker_server.py")],
    pathex=[worker_dir, core_dir],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "matplotlib",
        "scipy",
        "pandas",
        "IPython",
        "notebook",
        "pytest",
        "_pytest",
        "unittest",
        "pydoc",
        "doctest"
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="worker_server",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True, # Console mode for debugging stdout/stderr and IPC logs
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=os.path.join(root_dir, "src", "App.UI", "assets", "branding", "clipxton.ico"),
)

# Strip heavyweight unused dynamic libraries from the final COLLECT package
EXCLUDED_FINAL_PATTERNS = [
    "openvino_intel_npu_compiler", # 100 MB offline NPU compiler (unused by Arc GPU / CPU)
    "openvino_tensorflow",         # Unused model frontend
    "openvino_pytorch",            # Unused model frontend
    "openvino_paddle",             # Unused model frontend
    "openvino_gguf",               # Unused model frontend
    "openvino.lib",                # Static import lib
]

filtered_binaries = [
    b for b in a.binaries
    if not any(pat in str(b[0]).lower() or (len(b) > 1 and pat in str(b[1]).lower()) for pat in EXCLUDED_FINAL_PATTERNS)
]

filtered_datas = [
    d for d in a.datas
    if not any(excluded in str(d[0]).replace("\\", "/").lower() for excluded in ["/include/", "\\include\\", ".h", ".hpp", ".lib", "/cmake/", "\\cmake\\"])
]

coll = COLLECT(
    exe,
    filtered_binaries,
    a.zipfiles,
    filtered_datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="worker_server",
)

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
    "media_probe",
    "audio_extractor",
    "transcription",
    "ai_service",
    "video_processor",
    "project_manager",
    "tool_manager",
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
for pkg in ["faster_whisper", "ctranslate2", "openvino", "openvino_genai", "openvino_tokenizers", "onnxruntime", "tokenizers"]:
    try:
        pkg_datas, pkg_binaries, pkg_hidden = collect_all(pkg)
        datas.extend(pkg_datas)
        binaries.extend(pkg_binaries)
        hiddenimports.extend(pkg_hidden)
    except Exception as e:
        print(f"Warning collecting {pkg}: {e}")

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
        "_pytest"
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

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="worker_server",
)

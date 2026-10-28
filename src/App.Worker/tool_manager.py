"""

Tool Manager Module for AI Clipper.

Handles discovery, configuration, downloading, and installation of external tools:

- FFmpeg (Windows binaries and custom paths)

- Faster-Whisper models (custom cache/storage directory, progress tracking, one-click setup)

"""



import os

import sys

import json

import shutil

import zipfile

import urllib.request

import urllib.error

import threading

import subprocess

import time

from typing import Optional, Dict, Any, List, Callable



core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core"))

if core_dir not in sys.path:

    sys.path.insert(0, core_dir)



def get_tool_config_path() -> str:

    user_data = os.environ.get("CLIPXTON_USER_DATA")

    if user_data and user_data.strip():

        return os.path.join(os.path.abspath(user_data), "tool_config.json")

    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "tool_config.json"))



CONFIG_FILE = get_tool_config_path()



# Known model registry with approximate sizes and descriptions

WHISPER_MODELS_CATALOG = [
    {
        "id": "base",
        "name": "Model V1 — Standard (Multilingual)",
        "size_mb": 145,
        "repo_id": "Systran/faster-whisper-base",
        "description": "Fast processing with multilingual support for 99+ languages. Ideal for everyday clipping."
    },
    {
        "id": "large-v3-turbo",
        "name": "Model V2 — Enhanced (Multilingual)",
        "size_mb": 1600,
        "repo_id": "mobiuslabsgmbh/faster-whisper-large-v3-turbo",
        "description": "Optimized flagship speed and deep accuracy. Multilingual transcription with exceptional detail."
    }
]



# OpenVINO Models Catalog for native Intel Arc GPU acceleration

OPENVINO_MODELS_CATALOG = [
    {
        "id": "base",
        "name": "Model V1 — Standard (Multilingual) - OpenVINO",
        "size_mb": 145,
        "repo_id": "OpenVINO/whisper-base-fp16-ov",
        "description": "Recommended default for Intel Arc GPU with multilingual support."
    },
    {
        "id": "large-v3-turbo",
        "name": "Model V2 — Enhanced (Multilingual) - OpenVINO",
        "size_mb": 1600,
        "repo_id": "OpenVINO/whisper-large-v3-turbo-fp16-ov",
        "description": "Turbocharged flagship model for Intel Arc GPU."
    }
]



# Thread safety lock for active download tasks

_tool_lock = threading.Lock()

_active_downloads: Dict[str, Dict[str, Any]] = {

    "whisper": {

        "status": "idle",

        "model_id": "",

        "percent": 0.0,

        "message": "Idle",

        "error": None

    },

    "openvino": {

        "status": "idle",

        "model_id": "",

        "percent": 0.0,

        "message": "Idle",

        "error": None

    },

    "ffmpeg": {

        "status": "idle",

        "percent": 0.0,

        "message": "Idle",

        "error": None

    },

    "easy_setup": {

        "status": "idle",

        "percent": 0.0,

        "message": "Idle",

        "error": None

    }

}



def get_default_bundled_ffmpeg_dir() -> str:

    """Returns the primary bundled/installed fallback FFmpeg directory."""

    env_ffmpeg = os.environ.get("CLIPXTON_FFMPEG_DIR")

    if env_ffmpeg and os.path.isdir(env_ffmpeg):

        for candidate in ["ffmpeg.exe", "ffmpeg"]:

            if os.path.exists(os.path.join(env_ffmpeg, candidate)):

                return env_ffmpeg



    if getattr(sys, 'frozen', False):

        exe_dir = os.path.dirname(sys.executable)

        for rel_candidate in [

            os.path.abspath(os.path.join(exe_dir, "..", "bin", "ffmpeg")),

            os.path.abspath(os.path.join(exe_dir, "bin", "ffmpeg")),

            os.path.abspath(os.path.join(exe_dir, "..", "ffmpeg"))

        ]:

            if os.path.isdir(rel_candidate) and os.path.exists(os.path.join(rel_candidate, "ffmpeg.exe")):

                return rel_candidate



    bundled = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg"))

    if os.path.isdir(bundled) and os.path.exists(os.path.join(bundled, "ffmpeg.exe")):

        return bundled



    return ""




def get_default_utilities_dir() -> str:
    """Returns the default parent folder for core engine utilities."""
    app_data = os.environ.get("APPDATA", os.path.expanduser("~/.config"))
    return os.path.join(app_data, "Clipxton", "Engine")

def get_active_utilities_dir() -> str:
    """Returns the user configured or default parent utilities directory."""
    cfg = load_tool_config()
    util_dir = cfg.get("utilities_dir", "").strip()
    if util_dir and os.path.isdir(util_dir):
        return util_dir
    return get_default_utilities_dir()

def load_tool_config() -> Dict[str, Any]:

    """Reads persistent tool configuration from disk."""

    default_config = {

        "ffmpeg_dir": "",

        "whisper_models_dir": "",

        "utilities_dir": ""

    }

    config_file = get_tool_config_path()

    if os.path.exists(config_file):

        try:

            with open(config_file, "r", encoding="utf-8") as f:

                data = json.load(f)

                return {**default_config, **data}

        except Exception:

            return default_config

    return default_config



def save_tool_config(
    ffmpeg_dir: Optional[str] = None,
    whisper_models_dir: Optional[str] = None,
    utilities_dir: Optional[str] = None
) -> Dict[str, Any]:
    """Saves updated tool paths to persistent config, auto-hiding engine utilities inside .clipx_engine."""
    cfg = load_tool_config()

    if utilities_dir is not None:
        clean_util = utilities_dir.strip()
        if clean_util:
            target_util = os.path.abspath(clean_util)
            hidden_root = os.path.join(target_util, ".clipx_engine")
            target_bin = os.path.join(hidden_root, "sys_bin")
            target_models = os.path.join(hidden_root, "sys_data")
            os.makedirs(target_bin, exist_ok=True)
            os.makedirs(target_models, exist_ok=True)
            if os.name == "nt":
                try:
                    import ctypes
                    ctypes.windll.kernel32.SetFileAttributesW(str(hidden_root), 0x02) # FILE_ATTRIBUTE_HIDDEN
                except Exception:
                    pass

            has_bins = any(os.path.exists(os.path.join(target_bin, f)) for f in ["ffmpeg.exe", "ffmpeg"])
            if not has_bins:
                default_dir = get_default_bundled_ffmpeg_dir()
                if default_dir and os.path.isdir(default_dir):
                    for bin_name in ["ffmpeg.exe", "ffprobe.exe", "ffplay.exe"]:
                        src = os.path.join(default_dir, bin_name)
                        dst = os.path.join(target_bin, bin_name)
                        if os.path.exists(src) and not os.path.exists(dst):
                            try:
                                shutil.copy2(src, dst)
                            except Exception:
                                pass

            cfg["utilities_dir"] = target_util
            cfg["ffmpeg_dir"] = target_bin
            cfg["whisper_models_dir"] = target_models
        else:
            cfg["utilities_dir"] = ""
            cfg["ffmpeg_dir"] = ""
            cfg["whisper_models_dir"] = ""

    if ffmpeg_dir is not None:
        clean_ff = ffmpeg_dir.strip()
        if clean_ff:
            target_ff = os.path.abspath(clean_ff)
            os.makedirs(target_ff, exist_ok=True)
            has_bins = any(os.path.exists(os.path.join(target_ff, f)) for f in ["ffmpeg.exe", "ffmpeg"])
            if not has_bins:
                default_dir = get_default_bundled_ffmpeg_dir()
                if default_dir and os.path.isdir(default_dir):
                    for bin_name in ["ffmpeg.exe", "ffprobe.exe", "ffplay.exe"]:
                        src = os.path.join(default_dir, bin_name)
                        dst = os.path.join(target_ff, bin_name)
                        if os.path.exists(src) and not os.path.exists(dst):
                            try:
                                shutil.copy2(src, dst)
                            except Exception:
                                pass
            cfg["ffmpeg_dir"] = target_ff
        else:
            cfg["ffmpeg_dir"] = ""

    if whisper_models_dir is not None:
        clean_wh = whisper_models_dir.strip()
        if clean_wh:
            target_wh = os.path.abspath(clean_wh)
            os.makedirs(target_wh, exist_ok=True)
            cfg["whisper_models_dir"] = target_wh
        else:
            cfg["whisper_models_dir"] = ""

    config_file = get_tool_config_path()
    try:
        with open(config_file, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
    except Exception as ex:
        sys.stderr.write(f"[ToolManager] Failed to save config: {ex}\n")

    return cfg



def get_active_ffmpeg_dir() -> str:

    """Returns the effective active FFmpeg directory."""

    cfg = load_tool_config()

    custom_dir = cfg.get("ffmpeg_dir", "").strip()

    if custom_dir and os.path.isdir(custom_dir):

        for candidate in ["ffmpeg.exe", "ffmpeg"]:

            if os.path.exists(os.path.join(custom_dir, candidate)):

                return custom_dir

        return custom_dir



    return get_default_bundled_ffmpeg_dir()



def get_active_whisper_models_dir() -> Optional[str]:
    """
    Returns the custom Whisper models directory if configured and valid,
    or unified engine utilities storage (.clipx_engine/sys_data),
    or writable user-data models directory, or None.
    """
    cfg = load_tool_config()
    custom_dir = cfg.get("whisper_models_dir", "").strip()
    if custom_dir:
        os.makedirs(custom_dir, exist_ok=True)
        return os.path.abspath(custom_dir)

    util_dir = cfg.get("utilities_dir", "").strip()
    if util_dir and os.path.isdir(util_dir):
        engine_models = os.path.join(os.path.abspath(util_dir), ".clipx_engine", "sys_data")
        os.makedirs(engine_models, exist_ok=True)
        return engine_models

    user_data = os.environ.get("CLIPXTON_USER_DATA")
    if user_data and user_data.strip():
        models_dir = os.path.join(os.path.abspath(user_data), "models", "whisper")
        os.makedirs(models_dir, exist_ok=True)
        return models_dir

    return None

def get_model_search_directories(storage_dir: Optional[str] = None) -> List[str]:
    """
    Returns all directories where Whisper and OpenVINO models may reside.
    Searches explicit storage_dir, whisper_models_dir, utilities_dir (.clipx_engine/sys_data),
    user-data models directory, and default HuggingFace hub cache.
    """
    dirs: List[str] = []

    def _add(d: Optional[str]):
        if d and isinstance(d, str) and d.strip():
            abs_p = os.path.abspath(d.strip())
            if abs_p not in dirs and os.path.isdir(abs_p):
                dirs.append(abs_p)

    _add(storage_dir)

    cfg = load_tool_config()
    _add(cfg.get("whisper_models_dir"))

    util_dir = cfg.get("utilities_dir", "").strip()
    if util_dir:
        engine_models = os.path.join(os.path.abspath(util_dir), ".clipx_engine", "sys_data")
        _add(engine_models)

    _add(get_active_whisper_models_dir())

    user_data = os.environ.get("CLIPXTON_USER_DATA")
    if user_data and user_data.strip():
        _add(os.path.join(os.path.abspath(user_data), "models", "whisper"))

    _add(os.path.expanduser(os.path.join("~", ".cache", "huggingface", "hub")))

    return dirs



def check_ffmpeg_status(custom_dir: Optional[str] = None) -> Dict[str, Any]:

    """Inspects FFmpeg availability, version, and binaries."""

    cfg = load_tool_config()

    user_configured_dir = cfg.get("ffmpeg_dir", "").strip()

    search_dir = custom_dir or (user_configured_dir if user_configured_dir else get_active_ffmpeg_dir())

    ffmpeg_exe = None

    ffprobe_exe = None



    if search_dir and os.path.isdir(search_dir):

        for name in ["ffmpeg.exe", "ffmpeg"]:

            p = os.path.join(search_dir, name)

            if os.path.exists(p):

                ffmpeg_exe = p

                break

        for name in ["ffprobe.exe", "ffprobe"]:

            p = os.path.join(search_dir, name)

            if os.path.exists(p):

                ffprobe_exe = p

                break



    if not ffmpeg_exe and not user_configured_dir:

        fallback_dir = get_default_bundled_ffmpeg_dir()

        if fallback_dir and os.path.isdir(fallback_dir):

            for name in ["ffmpeg.exe", "ffmpeg"]:

                p = os.path.join(fallback_dir, name)

                if os.path.exists(p):

                    ffmpeg_exe = p

                    search_dir = fallback_dir

                    break

            for name in ["ffprobe.exe", "ffprobe"]:

                p = os.path.join(fallback_dir, name)

                if os.path.exists(p):

                    ffprobe_exe = p

                    break



    if not ffmpeg_exe:

        ffmpeg_exe = shutil.which("ffmpeg")

    if not ffprobe_exe:

        ffprobe_exe = shutil.which("ffprobe")



    installed = bool(ffmpeg_exe and os.path.exists(ffmpeg_exe))

    version_str = "Unknown"



    if installed:

        try:

            startupinfo = None

            if os.name == 'nt':

                startupinfo = subprocess.STARTUPINFO()

                startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

            res = subprocess.run(

                [ffmpeg_exe, "-version"],

                stdout=subprocess.PIPE,

                stderr=subprocess.PIPE,

                text=True,

                timeout=3,

                startupinfo=startupinfo

            )

            first_line = res.stdout.splitlines()[0] if res.stdout else ""

            version_str = first_line.strip() or "Installed"

        except Exception as e:

            version_str = f"Error querying version: {e}"



    effective_dir = user_configured_dir if user_configured_dir else (os.path.dirname(ffmpeg_exe) if ffmpeg_exe else (search_dir or ""))



    return {

        "installed": installed,

        "directory": effective_dir,

        "configured_dir": user_configured_dir,

        "is_custom": bool(user_configured_dir),

        "ffmpeg_path": ffmpeg_exe or "",

        "ffprobe_path": ffprobe_exe or "",

        "ffprobe_available": bool(ffprobe_exe and os.path.exists(ffprobe_exe)),

        "version": version_str

    }



def check_whisper_model_status(model_id: str, storage_dir: Optional[str] = None) -> Dict[str, Any]:
    """
    Checks if a given faster-whisper or OpenVINO model is downloaded.
    """
    import huggingface_hub

    item = next((m for m in WHISPER_MODELS_CATALOG if m["id"] == model_id), None)
    repo_id = item["repo_id"] if item else f"Systran/faster-whisper-{model_id}"
    folder_name = "models--" + repo_id.replace("/", "--")

    allow_patterns = [
        "config.json",
        "preprocessor_config.json",
        "model.bin",
        "tokenizer.json",
        "vocabulary.*",
    ]

    installed = False
    local_path = ""

    search_dirs = get_model_search_directories(storage_dir)

    for s_dir in search_dirs:
        model_hub_path = os.path.join(s_dir, folder_name)
        if os.path.isdir(model_hub_path):
            snap_dir = os.path.join(model_hub_path, "snapshots")
            if os.path.isdir(snap_dir):
                snap_subdirs = [os.path.join(snap_dir, d) for d in os.listdir(snap_dir) if os.path.isdir(os.path.join(snap_dir, d))]
                for sd in snap_subdirs:
                    if os.path.exists(os.path.join(sd, "model.bin")):
                        installed = True
                        local_path = sd
                        break
                if installed:
                    break

            try:
                snapshot_path = huggingface_hub.snapshot_download(
                    repo_id,
                    local_files_only=True,
                    allow_patterns=allow_patterns,
                    cache_dir=s_dir
                )
                if snapshot_path and os.path.exists(snapshot_path):
                    installed = True
                    local_path = snapshot_path
                    break
            except Exception:
                pass

        direct_folder = os.path.join(s_dir, model_id)
        if os.path.isdir(direct_folder) and os.path.exists(os.path.join(direct_folder, "model.bin")):
            installed = True
            local_path = direct_folder
            break

    # Check if OpenVINO Intel Arc version is downloaded
    openvino_installed = False
    try:
        ov_info = check_openvino_whisper_status(model_id, storage_dir)
        if ov_info.get("installed"):
            openvino_installed = True
            if not installed:
                installed = True
                local_path = ov_info.get("path", "")
    except Exception:
        pass

    # Check if this model is actively being downloaded right now
    is_downloading = False
    download_percent = 0.0
    download_message = ""
    with _tool_lock:
        for task_key in ["whisper", "openvino"]:
            dl = _active_downloads.get(task_key, {})
            if dl.get("status") == "downloading" and dl.get("model_id") == model_id:
                is_downloading = True
                download_percent = dl.get("percent", 0.0)
                download_message = dl.get("message", "")
                break

    return {
        "id": model_id,
        "name": item["name"] if item else model_id,
        "size_mb": item["size_mb"] if item else 0,
        "description": item["description"] if item else "",
        "repo_id": repo_id,
        "installed": False if is_downloading else installed,
        "path": local_path,
        "openvino_installed": False if is_downloading else openvino_installed,
        "is_downloading": is_downloading,
        "download_percent": download_percent,
        "download_message": download_message
    }



def detect_intel_arc_gpu() -> Dict[str, Any]:

    """Detects if an Intel Arc or Intel GPU is present and supported via OpenVINO."""

    try:

        import openvino as ov

        core = ov.Core()

        devices = core.available_devices

        has_gpu = "GPU" in devices

        gpu_name = ""

        vram_mb = 0

        execution_units = 0

        if has_gpu:

            gpu_name = core.get_property("GPU", "FULL_DEVICE_NAME")

            try:

                vram_bytes = core.get_property("GPU", "GPU_DEVICE_TOTAL_MEM_SIZE")

                vram_mb = int(vram_bytes / (1024 * 1024))

            except Exception:

                pass

            try:

                execution_units = int(core.get_property("GPU", "GPU_EXECUTION_UNITS_COUNT"))

            except Exception:

                pass

        is_intel = ("arc" in gpu_name.lower()) or ("intel" in gpu_name.lower())

        return {

            "available": bool(has_gpu and is_intel),

            "device_name": gpu_name or "Intel Graphics",

            "device_id": "GPU",

            "vram_mb": vram_mb,

            "vram_gb": round(vram_mb / 1024.0, 1),

            "execution_units": execution_units,

            "openvino_available": True

        }

    except Exception as e:

        return {

            "available": False,

            "device_name": "",

            "device_id": "",

            "vram_mb": 0,

            "vram_gb": 0.0,

            "execution_units": 0,

            "openvino_available": False,

            "error": str(e)

        }



def get_system_hardware_profile() -> Dict[str, Any]:

    """

    Profiles CPU cores, system RAM, and GPU VRAM to determine

    optimal, safe maximum performance settings for transcription and export.

    """

    import ctypes

    import platform



    logical_cores = os.cpu_count() or 4

    total_ram_gb = 8.0

    avail_ram_gb = 4.0

    mem_load = 50



    if os.name == 'nt':

        try:

            class MEMORYSTATUSEX(ctypes.Structure):

                _fields_ = [

                    ('dwLength', ctypes.c_ulong),

                    ('dwMemoryLoad', ctypes.c_ulong),

                    ('ullTotalPhys', ctypes.c_ulonglong),

                    ('ullAvailPhys', ctypes.c_ulonglong),

                    ('ullTotalPageFile', ctypes.c_ulonglong),

                    ('ullAvailPageFile', ctypes.c_ulonglong),

                    ('ullTotalVirtual', ctypes.c_ulonglong),

                    ('ullAvailVirtual', ctypes.c_ulonglong),

                    ('sullAvailExtendedVirtual', ctypes.c_ulonglong),

                ]

            stat = MEMORYSTATUSEX()

            stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)

            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat))

            total_ram_gb = round(stat.ullTotalPhys / (1024**3), 1)

            avail_ram_gb = round(stat.ullAvailPhys / (1024**3), 1)

            mem_load = stat.dwMemoryLoad

        except Exception:

            pass



    arc_gpu = detect_intel_arc_gpu()

    cpu_name = platform.processor() or os.environ.get('PROCESSOR_IDENTIFIER', 'Multi-Core CPU')

    try:

        import openvino as ov

        core = ov.Core()

        if 'CPU' in core.available_devices:

            cpu_name = core.get_property('CPU', 'FULL_DEVICE_NAME')

    except Exception:

        pass



    optimal_threads = max(1, min(16, logical_cores - 1))

    vram_mb = arc_gpu.get('vram_mb', 0)



    # Calculate optimal model size recommendation based on available VRAM and RAM

    if arc_gpu.get('available') and vram_mb >= 7000:

        recommended_model = "large-v3-turbo"

    elif arc_gpu.get('available') and vram_mb >= 3500:

        recommended_model = "large-v3-turbo"

    elif total_ram_gb >= 15.0:

        recommended_model = "large-v3-turbo"

    else:

        recommended_model = "base"



    return {

        "cpu": {

            "name": cpu_name,

            "logical_cores": logical_cores,

            "optimal_threads": optimal_threads

        },

        "memory": {

            "total_gb": total_ram_gb,

            "available_gb": avail_ram_gb,

            "load_percent": mem_load

        },

        "gpu": arc_gpu,

        "recommendations": {

            "optimal_whisper_model": recommended_model,

            "optimal_encoder": "h264_qsv" if arc_gpu.get("available") else "libx264",

            "optimal_ffmpeg_threads": optimal_threads,

            "power_mode": "Maximum Safe Hardware Power (Intel Arc GPU Accelerated)" if arc_gpu.get("available") else "Optimized Safe CPU Power"

        }

    }



def check_openvino_whisper_status(model_id: str = "base", storage_dir: Optional[str] = None) -> Dict[str, Any]:
    """
    Checks if a given OpenVINO Whisper model is downloaded across all search locations.
    """
    import huggingface_hub

    norm_id = "base" if model_id in ["base.en", "base"] else model_id
    item = next((m for m in OPENVINO_MODELS_CATALOG if m["id"] in [model_id, norm_id]), None)
    if not item:
        return {
            "id": model_id,
            "name": model_id,
            "size_mb": 140,
            "description": "",
            "repo_id": f"OpenVINO/whisper-{model_id}-fp16-ov",
            "installed": False,
            "path": ""
        }

    repo_id = item["repo_id"]
    folder_name = "models--" + repo_id.replace("/", "--")

    installed = False
    local_path = ""

    search_dirs = get_model_search_directories(storage_dir)

    for s_dir in search_dirs:
        model_hub_path = os.path.join(s_dir, folder_name)
        if os.path.isdir(model_hub_path):
            snap_dir = os.path.join(model_hub_path, "snapshots")
            if os.path.isdir(snap_dir):
                snap_subdirs = [os.path.join(snap_dir, d) for d in os.listdir(snap_dir) if os.path.isdir(os.path.join(snap_dir, d))]
                for sd in snap_subdirs:
                    if any(f.endswith(".xml") for f in os.listdir(sd)):
                        installed = True
                        local_path = sd
                        break
                if installed:
                    break

            try:
                snapshot_path = huggingface_hub.snapshot_download(repo_id, local_files_only=True, cache_dir=s_dir)
                if snapshot_path and os.path.exists(snapshot_path):
                    installed = True
                    local_path = snapshot_path
                    break
            except Exception:
                pass

        direct_folder = os.path.join(s_dir, model_id)
        if os.path.isdir(direct_folder):
            if any(os.path.exists(os.path.join(direct_folder, f)) for f in ["openvino_model.xml", "openvino_decoder_model.xml", "openvino_detokenizer.xml"]):
                installed = True
                local_path = direct_folder
                break

    return {
        "id": model_id,
        "name": item["name"] if item else model_id,
        "size_mb": item["size_mb"] if item else 140,
        "description": item["description"] if item else "",
        "repo_id": repo_id,
        "installed": installed,
        "path": local_path
    }



def get_all_tools_status() -> Dict[str, Any]:

    """Aggregates status of FFmpeg and all registered Whisper models."""

    ffmpeg_info = check_ffmpeg_status()

    active_models_dir = get_active_whisper_models_dir()



    # Determine default HF cache path for display

    default_hf_dir = os.path.expanduser(os.path.join("~", ".cache", "huggingface", "hub"))

    display_storage_dir = active_models_dir if active_models_dir else os.path.abspath(default_hf_dir)



    models_status = []

    for m in WHISPER_MODELS_CATALOG:

        models_status.append(check_whisper_model_status(m["id"], active_models_dir))



    arc_info = detect_intel_arc_gpu()

    hw_profile = get_system_hardware_profile()



    return {
        "utilities": {
            "directory": get_active_utilities_dir(),
            "status": "ready" if ffmpeg_info.get("installed") else "configured"
        },
        "ffmpeg": ffmpeg_info,

        "whisper": {

            "storage_dir": display_storage_dir,

            "is_custom_storage": bool(active_models_dir),

            "models": models_status

        },

        "intel_arc": arc_info,

        "hardware": hw_profile

    }



def download_whisper_model(

    model_id: str,

    storage_dir: Optional[str] = None,

    progress_callback: Optional[Callable[[float, str], None]] = None,

    use_openvino: Optional[bool] = None

) -> str:

    """

    Downloads a faster-whisper or OpenVINO model from Hugging Face with progress callbacks.

    Saves to storage_dir or active whisper_models_dir.

    """

    if use_openvino:

        return download_openvino_whisper_model(model_id, storage_dir=storage_dir, progress_callback=progress_callback)

    import huggingface_hub

    target_storage = storage_dir or get_active_whisper_models_dir()

    if target_storage:

        os.makedirs(target_storage, exist_ok=True)



    item = next((m for m in WHISPER_MODELS_CATALOG if m["id"] == model_id), None)

    repo_id = item["repo_id"] if item else f"Systran/faster-whisper-{model_id}"

    total_est_mb = item["size_mb"] if item else 150



    allow_patterns = [

        "config.json",

        "preprocessor_config.json",

        "model.bin",

        "tokenizer.json",

        "vocabulary.*",

    ]



    with _tool_lock:

        _active_downloads["whisper"] = {

            "status": "downloading",

            "model_id": model_id,

            "percent": 5.0,

            "message": f"Connecting to Hugging Face repository ({repo_id})...",

            "error": None

        }



    if progress_callback:

        progress_callback(5.0, f"Connecting to Hugging Face ({model_id})...")



    # Custom TQDM tracker to bridge huggingface_hub progress into our UI

    import tqdm



    class ProgressTqdm(tqdm.tqdm):

        def __init__(self, *args, **kwargs):

            super().__init__(*args, **kwargs)



        def update(self, n=1):

            super().update(n)

            if self.total and self.total > 0:

                pct = min(98.0, max(5.0, (self.n / self.total) * 98.0))

                mb_curr = self.n / (1024 * 1024)

                mb_tot = self.total / (1024 * 1024)

                msg = f"Downloading {model_id}: {mb_curr:.1f} MB / {mb_tot:.1f} MB ({pct:.1f}%)"

            else:

                pct = 50.0

                msg = f"Downloading model files for {model_id}..."



            with _tool_lock:

                _active_downloads["whisper"]["percent"] = round(pct, 1)

                _active_downloads["whisper"]["message"] = msg



            if progress_callback:

                progress_callback(pct, msg)



    try:

        kwargs: Dict[str, Any] = {

            "allow_patterns": allow_patterns,

            "tqdm_class": ProgressTqdm

        }

        if target_storage:

            kwargs["cache_dir"] = target_storage



        model_path = huggingface_hub.snapshot_download(repo_id, **kwargs)



        with _tool_lock:

            _active_downloads["whisper"] = {

                "status": "completed",

                "model_id": model_id,

                "percent": 100.0,

                "message": f"Model {model_id} downloaded successfully!",

                "path": model_path,

                "error": None

            }



        if progress_callback:

            progress_callback(100.0, f"Model {model_id} downloaded successfully.")



        return model_path



    except Exception as e:

        with _tool_lock:

            _active_downloads["whisper"] = {

                "status": "error",

                "model_id": model_id,

                "percent": 0.0,

                "message": f"Download failed: {str(e)}",

                "error": str(e)

            }

        if progress_callback:

            progress_callback(0.0, f"Download failed: {str(e)}")

        raise



def download_openvino_whisper_model(

    model_id: str = "base",

    storage_dir: Optional[str] = None,

    progress_callback: Optional[Callable[[float, str], None]] = None

) -> str:

    """

    Downloads an OpenVINO Whisper model optimized for Intel Arc GPU with progress callbacks.

    Saves to storage_dir or active whisper_models_dir.

    """

    import huggingface_hub

    target_storage = storage_dir or get_active_whisper_models_dir()

    if target_storage:

        os.makedirs(target_storage, exist_ok=True)



    item = next((m for m in OPENVINO_MODELS_CATALOG if m["id"] == model_id), None)

    repo_id = item["repo_id"] if item else f"OpenVINO/whisper-{model_id}-fp16-ov"



    with _tool_lock:

        ov_dl_state = {

            "status": "downloading",

            "model_id": model_id,

            "percent": 5.0,

            "message": f"Connecting to OpenVINO repository ({repo_id})...",

            "error": None

        }

        _active_downloads["openvino"] = ov_dl_state

        _active_downloads["whisper"] = ov_dl_state



    if progress_callback:

        progress_callback(5.0, f"Connecting to OpenVINO Hugging Face ({model_id})...")



    import tqdm



    class OpenVinoProgressTqdm(tqdm.tqdm):

        def update(self, n=1):

            super().update(n)

            if self.total and self.total > 0:

                pct = min(98.0, max(5.0, (self.n / self.total) * 98.0))

                mb_curr = self.n / (1024 * 1024)

                mb_tot = self.total / (1024 * 1024)

                msg = f"Downloading OpenVINO {model_id}: {mb_curr:.1f} MB / {mb_tot:.1f} MB ({pct:.1f}%)"

            else:

                pct = 50.0

                msg = f"Downloading OpenVINO model files for {model_id}..."



            with _tool_lock:

                ov_dl_update = {

                    "status": "downloading",

                    "model_id": model_id,

                    "percent": round(pct, 1),

                    "message": msg,

                    "error": None

                }

                _active_downloads["openvino"] = ov_dl_update

                _active_downloads["whisper"] = ov_dl_update



            if progress_callback:

                progress_callback(pct, msg)



    try:

        kwargs: Dict[str, Any] = {

            "tqdm_class": OpenVinoProgressTqdm

        }

        if target_storage:

            kwargs["cache_dir"] = target_storage



        model_path = huggingface_hub.snapshot_download(repo_id, **kwargs)



        with _tool_lock:

            ov_dl_comp = {

                "status": "completed",

                "model_id": model_id,

                "percent": 100.0,

                "message": f"OpenVINO model {model_id} downloaded successfully!",

                "path": model_path,

                "error": None

            }

            _active_downloads["openvino"] = ov_dl_comp

            _active_downloads["whisper"] = ov_dl_comp



        if progress_callback:

            progress_callback(100.0, f"OpenVINO model {model_id} downloaded successfully.")



        return model_path



    except Exception as e:

        with _tool_lock:

            ov_dl_err = {

                "status": "error",

                "model_id": model_id,

                "percent": 0.0,

                "message": f"OpenVINO download failed: {str(e)}",

                "error": str(e)

            }

            _active_downloads["openvino"] = ov_dl_err

            _active_downloads["whisper"] = ov_dl_err

        if progress_callback:

            progress_callback(0.0, f"Download failed: {str(e)}")

        raise



def download_and_install_ffmpeg(

    target_dir: str,

    progress_callback: Optional[Callable[[float, str], None]] = None

) -> str:

    """

    Installs FFmpeg into the user's selected target_dir.

    If local bundled bin/ffmpeg exists, syncs binaries immediately.

    Otherwise downloads the official Windows release build from CDN.

    """

    target_dir = os.path.abspath(target_dir)

    os.makedirs(target_dir, exist_ok=True)



    with _tool_lock:

        _active_downloads["ffmpeg"] = {

            "status": "installing",

            "percent": 5.0,

            "message": f"Preparing FFmpeg installation in {target_dir}...",

            "error": None

        }



    # 1. First check if bundled bin/ffmpeg has valid binaries to copy (sub-second installation!)

    bundled_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg"))

    bundled_ffmpeg = os.path.join(bundled_dir, "ffmpeg.exe")

    bundled_ffprobe = os.path.join(bundled_dir, "ffprobe.exe")



    if os.path.exists(bundled_ffmpeg) and os.path.exists(bundled_ffprobe):

        try:

            if progress_callback:

                progress_callback(30.0, "Synchronizing verified FFmpeg binaries...")



            for item in ["ffmpeg.exe", "ffprobe.exe", "ffplay.exe"]:

                src = os.path.join(bundled_dir, item)

                dst = os.path.join(target_dir, item)

                if os.path.exists(src):

                    shutil.copy2(src, dst)



            save_tool_config(ffmpeg_dir=target_dir)



            with _tool_lock:

                _active_downloads["ffmpeg"] = {

                    "status": "completed",

                    "percent": 100.0,

                    "message": "FFmpeg installed and verified successfully!",

                    "target_dir": target_dir,

                    "error": None

                }

            if progress_callback:

                progress_callback(100.0, "FFmpeg ready.")

            return target_dir

        except Exception as e:

            sys.stderr.write(f"[ToolManager] Local copy failed ({e}), falling back to network download.\n")



    # 2. Network download fallback: download official build zip

    url = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip"

    zip_dest = os.path.join(target_dir, "ffmpeg_download.zip")



    def report_hook(block_num, block_size, total_size):

        if total_size > 0:

            downloaded = block_num * block_size

            pct = min(85.0, (downloaded / total_size) * 85.0)

            mb_curr = downloaded / (1024 * 1024)

            mb_tot = total_size / (1024 * 1024)

            msg = f"Downloading FFmpeg: {mb_curr:.1f} MB / {mb_tot:.1f} MB ({pct:.1f}%)"

            with _tool_lock:

                _active_downloads["ffmpeg"]["percent"] = round(pct, 1)

                _active_downloads["ffmpeg"]["message"] = msg

            if progress_callback:

                progress_callback(pct, msg)



    try:

        urllib.request.urlretrieve(url, zip_dest, reporthook=report_hook)



        with _tool_lock:

            _active_downloads["ffmpeg"]["percent"] = 88.0

            _active_downloads["ffmpeg"]["message"] = "Extracting FFmpeg binaries..."

        if progress_callback:

            progress_callback(88.0, "Extracting binaries...")



        with zipfile.ZipFile(zip_dest, "r") as zf:

            for member in zf.namelist():

                filename = os.path.basename(member)

                if filename in ["ffmpeg.exe", "ffprobe.exe", "ffplay.exe"]:

                    source = zf.open(member)

                    target_file = os.path.join(target_dir, filename)

                    with open(target_file, "wb") as f_out:

                        shutil.copyfileobj(source, f_out)



        if os.path.exists(zip_dest):

            os.remove(zip_dest)



        save_tool_config(ffmpeg_dir=target_dir)



        with _tool_lock:

            _active_downloads["ffmpeg"] = {

                "status": "completed",

                "percent": 100.0,

                "message": "FFmpeg downloaded and installed successfully!",

                "target_dir": target_dir,

                "error": None

            }

        if progress_callback:

            progress_callback(100.0, "FFmpeg installed successfully.")

        return target_dir



    except Exception as e:

        with _tool_lock:

            _active_downloads["ffmpeg"] = {

                "status": "error",

                "percent": 0.0,

                "message": f"FFmpeg download failed: {str(e)}",

                "error": str(e)

            }

        if progress_callback:

            progress_callback(0.0, f"FFmpeg install error: {str(e)}")

        raise



def run_easy_setup(

    model_size: str = "base",

    ffmpeg_dir: Optional[str] = None,

    whisper_models_dir: Optional[str] = None,

    progress_callback: Optional[Callable[[float, str], None]] = None

) -> Dict[str, Any]:

    """

    One-Click Easy Setup button logic:

    1. Sets and verifies custom storage paths if provided.

    2. Ensures FFmpeg is installed and accessible.

    3. Ensures the requested Whisper model is downloaded and ready.

    """

    with _tool_lock:

        _active_downloads["easy_setup"] = {

            "status": "running",

            "percent": 5.0,

            "message": "Initializing Easy Setup...",

            "error": None

        }



    # Save paths if provided

    save_tool_config(ffmpeg_dir=ffmpeg_dir, whisper_models_dir=whisper_models_dir)



    try:

        # Step 1: Check / Setup FFmpeg (0% - 45%)

        if progress_callback:

            progress_callback(10.0, "Checking FFmpeg installation...")



        ffmpeg_info = check_ffmpeg_status()

        if not ffmpeg_info["installed"]:

            target_ff_dir = ffmpeg_dir or os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bin", "ffmpeg"))

            if progress_callback:

                progress_callback(20.0, f"Installing FFmpeg to {target_ff_dir}...")

            download_and_install_ffmpeg(target_ff_dir, progress_callback=lambda p, m: progress_callback(10.0 + p * 0.35, m) if progress_callback else None)

            ffmpeg_info = check_ffmpeg_status()



        if not ffmpeg_info["installed"]:

            raise RuntimeError("FFmpeg could not be configured.")



        # Step 2: Check / Setup Whisper model (45% - 95%)

        if progress_callback:

            progress_callback(50.0, f"Checking Whisper model '{model_size}'...")



        model_info = check_whisper_model_status(model_size)

        if not model_info["installed"]:

            if progress_callback:

                progress_callback(55.0, f"Downloading Whisper model '{model_size}'...")

            download_whisper_model(

                model_size,

                storage_dir=whisper_models_dir,

                progress_callback=lambda p, m: progress_callback(50.0 + p * 0.45, m) if progress_callback else None

            )

            model_info = check_whisper_model_status(model_size)



        with _tool_lock:

            _active_downloads["easy_setup"] = {

                "status": "completed",

                "percent": 100.0,

                "message": "All required tools (FFmpeg & Whisper) are installed and ready!",

                "error": None

            }



        if progress_callback:

            progress_callback(100.0, "Easy Setup completed successfully!")



        return {

            "success": True,

            "ffmpeg": ffmpeg_info,

            "model": model_info,

            "message": "Setup complete! Ready for video clipping and transcription."

        }



    except Exception as e:

        with _tool_lock:

            _active_downloads["easy_setup"] = {

                "status": "error",

                "percent": 0.0,

                "message": f"Easy setup failed: {str(e)}",

                "error": str(e)

            }

        if progress_callback:

            progress_callback(0.0, f"Setup error: {str(e)}")

        raise



def get_download_status(task_name: str) -> Dict[str, Any]:

    """Retrieves current status for a given task (whisper, ffmpeg, easy_setup)."""

    with _tool_lock:

        return dict(_active_downloads.get(task_name, {"status": "idle", "percent": 0.0, "message": "Idle"}))


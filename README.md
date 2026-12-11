# Clipxton

[![Version](https://img.shields.io/badge/version-2.4.0-blue.svg)](https://github.com/jarifansathaorko/Clipxton/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-0078d7.svg)](https://github.com/jarifansathaorko/Clipxton)
[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/electron-45.0-47848F.svg)](https://www.electronjs.org/)
[![Python](https://img.shields.io/badge/python-3.10%2B-3776AB.svg)](https://www.python.org/)

**Clipxton** is a free, open-source Windows desktop application for turning long-form videos (podcasts, interviews, lectures, streams) into vertical and square short-form clips with word-timed subtitles, multi-segment timeline editing, and hardware-accelerated FFmpeg rendering.

Pre-built Windows x64 portable binaries and the full release history (`v1.0.0` through the latest release) are available in [GitHub Releases](https://github.com/jarifansathaorko/Clipxton/releases). All local editing, 4K hardware rendering, subtitle presets, and BYOK / manual workflows are unlocked out of the box with no account or license key required.

---

## Core Capabilities

- **Local Speech-to-Text Transcription:** Runs offline using **Faster-Whisper (CTranslate2)** on CUDA/CPU or **OpenVINO GenAI** for Intel Arc GPUs, producing millisecond word-level timestamps and speaker turnover labels.
- **Multi-Segment Timeline & Editing Engine:** Non-destructive edit plans supporting silence detection/removal (Silero VAD + RMS energy gating), hook-to-context reordering, profanity auto-censoring (beep/mute + caption masking), and frame-accurate trimming.
- **Reframing & Canvas Modes:** Interactive `9:16`, `1:1`, and `16:9` viewport with pan/crop, blurred background fit, and solid-color canvas fill.
- **Word-Timed Subtitles & Title Overlays:** Five built-in karaoke presets, customizable font family/size/bold/italic/stroke/position, movable on-screen hook titles, and export as burned-in ASS subtitles or external `.srt` files.
- **Hardware-Accelerated Export:** Automatic GPU encoder detection via Windows Registry (`h264_nvenc`, `h264_qsv`, `h264_amf`) with transparent `libx264` CPU fallback and post-export integrity checks.
- **Flexible Clip Discovery:** Supports local heuristic transcript clipping, Bring Your Own Key (OpenRouter, OpenAI, Anthropic, Gemini), or copy-paste prompt handoff with JSON validation and timestamp repair.
- **Project Persistence & Media Streaming:** SQLite (WAL mode) + `.clipx` project manifests, plus a custom `clipx-media://` protocol supporting HTTP 206 byte-range scrubbing for large local files.

---

## Processing Pipeline

```mermaid
flowchart LR
    A["Source Video / URL"] --> B["Media Probe & Audio Extract<br/>(ffprobe + 16 kHz mono WAV)"]
    B --> C["Local Speech-to-Text<br/>(Faster-Whisper / OpenVINO)"]
    C --> D["Clip Discovery<br/>(Heuristic / BYOK / Manual Handoff)"]
    D --> E["Timeline Engine<br/>(Trim, Silero VAD Silence Cuts,<br/>Hook-to-Context, Auto-Censor)"]
    E --> F["Interactive Stage Preview<br/>(9:16 / 1:1 / 16:9 Crop,<br/>Subtitle & Title Overlays)"]
    F --> G["Video Processor<br/>(ASS / SRT Generation +<br/>NVENC / QSV / AMF / libx264)"]
    G --> H["Exported MP4 + SRT"]
```

---

## System Architecture

Clipxton splits the desktop shell from media processing over a local loopback HTTP service (`127.0.0.1:8765`).

```mermaid
flowchart TB
    subgraph UI["Electron Desktop Shell (src/App.UI)"]
        Main["main.js<br/>IPC Bridge, Worker Supervisor,<br/>clipx-media:// Range Server"]
        Preload["preload.js<br/>Context-Isolated API"]
        Renderer["renderer.js + timelineEngine.js<br/>Stage Player, Crop Canvas,<br/>Subtitle & Timeline Editor"]
        Updater["updater/updateManager.js<br/>GitHub Releases OTA & SHA Check"]
        KeyStore["ai/secureKeyStore.js + byokAdapters.js<br/>DPAPI Encrypted BYOK Store"]
        Main <--> Preload <--> Renderer
        Main --> Updater
        Main --> KeyStore
    end

    subgraph Worker["Python Media Worker (src/App.Worker)"]
        Server["worker_server.py<br/>Local HTTP API :8765"]
        Probe["media_probe.py & audio_extractor.py"]
        ASR["transcription.py<br/>Faster-Whisper / OpenVINO"]
        Edit["silence_detector.py & timeline_engine.py"]
        Render["video_processor.py<br/>FFmpeg Filtergraph & ASS/SRT"]
        Store["project_manager.py<br/>SQLite WAL + .clipx Manifests"]
        Server --> Probe
        Server --> ASR
        Server --> Edit
        Server --> Render
        Server --> Store
    end

    subgraph External["Local Tools & Optional Services"]
        FFmpeg["FFmpeg / FFprobe"]
        Models["Local Whisper / OpenVINO Models"]
        SQLite["SQLite Database"]
        Releases["GitHub Releases<br/>(jarifansathaorko/Clipxton)"]
        BYOK["Optional LLM Providers<br/>(OpenRouter / OpenAI / Claude / Gemini)"]
    end

    Main <-->|"Local REST (127.0.0.1:8765)"| Server
    Probe --> FFmpeg
    Render --> FFmpeg
    ASR --> Models
    Store --> SQLite
    Updater -->|"HTTPS GET"| Releases
    KeyStore -.->|"Optional BYOK"| BYOK
```

---

## Core Domain Model (UML)

All canonical timestamps across Python schemas, SQLite records, and the frontend timeline engine are stored as **integer milliseconds (`ms`)** to avoid floating-point drift across multi-segment cuts.

```mermaid
classDiagram
    class ProjectManifest {
        +str version
        +str project_id
        +str name
        +str created_at
        +str last_modified
        +MediaMetadata source_media
        +ProjectSettings settings
        +List~NormalizedClip~ clips
    }

    class MediaMetadata {
        +str file_path
        +str file_name
        +int file_size_bytes
        +int duration_ms
        +int width
        +int height
        +float fps
        +str video_codec
        +str audio_codec
    }

    class ProjectSettings {
        +str aspect_ratio
        +str resolution
        +float crop_x_percent
        +CanvasMode crop_mode
        +str gpu_acceleration
        +bool remove_silences_enabled
        +bool hook_to_context_enabled
        +bool auto_censor_enabled
        +bool loudness_normalization_enabled
        +SubtitleConfig subtitle_style
    }

    class SubtitleConfig {
        +str preset
        +bool burn_in
        +bool export_srt
        +str font_family
        +int font_size
        +str primary_color
        +str highlight_color
        +bool karaoke_effect
    }

    class NormalizedClip {
        +str id
        +int start_ms
        +int end_ms
        +str title
        +float score
        +str status
        +str export_status
        +float crop_x_percent
        +bool subtitle_bold
        +bool subtitle_italic
        +str on_screen_text
    }

    class TranscriptData {
        +str version
        +str language
        +int duration_ms
        +str model_used
        +List~TranscriptSegment~ segments
    }

    class TranscriptSegment {
        +int id
        +int start_ms
        +int end_ms
        +str speaker
        +str text
        +List~WordItem~ words
    }

    class WordItem {
        +str word
        +int start_ms
        +int end_ms
        +float probability
    }

    ProjectManifest "1" *-- "1" MediaMetadata : source_media
    ProjectManifest "1" *-- "1" ProjectSettings : settings
    ProjectManifest "1" *-- "0..*" NormalizedClip : clips
    ProjectSettings "1" *-- "1" SubtitleConfig : subtitle_style
    TranscriptData "1" *-- "0..*" TranscriptSegment : segments
    TranscriptSegment "1" *-- "0..*" WordItem : words
```

---

## Repository Layout

```text
Clipxton/
├── .github/workflows/        # Windows CI build and GitHub Release workflow
├── docs/                     # Technical specs, API schema, OTA & packaging guides
├── services/
│   └── licensing-worker/     # Optional self-hosted Cloudflare Worker + D1 gateway
├── src/
│   ├── App.Core/             # Pydantic schemas, timeline engine, caption & prompt presets
│   ├── App.Worker/           # Python media worker (probe, ASR, VAD, FFmpeg render, SQLite)
│   └── App.UI/               # Electron desktop shell (UI, preview player, BYOK store, updater)
├── tests/
│   ├── unit/                 # Node and pytest unit tests
│   └── integration/          # End-to-end synthetic media render tests
├── tools/                    # PyInstaller build scripts, OTA manifest & release utilities
├── build-windows.ps1         # Automated Windows x64 portable build script
├── run.ps1                   # Local dev launcher (PowerShell)
└── start.bat                 # Local dev launcher (Batch)
```

---

## Getting Started

### Prerequisites

- **OS:** Windows 10 or Windows 11 (64-bit)
- **Python:** 3.10 – 3.12 (64-bit)
- **Node.js:** 18+
- **GPU (Optional):** NVIDIA (CUDA / NVENC), Intel Arc / QuickSync (OpenVINO / QSV), or AMD (AMF)

### Running from Source

```powershell
.\run.ps1
```

Or double-click `start.bat`. The launcher sets up `.venv`, ensures `bin/ffmpeg/` is available, starts the Python worker on port `8765`, and opens the Electron window.

### Building a Portable Windows Binary

```powershell
.\build-windows.ps1
```

This runs the automated test suites, freezes the Python worker with PyInstaller (`build/worker/worker_server.exe`), and packages the portable executable into `dist/Clipxton-<version>-Portable.exe`.

---

## Testing

Run the Node/Electron contract and unit tests:

```powershell
cd src\App.UI
npm test
npm run test:licensing
```

Run the Python worker and integration tests:

```powershell
.\.venv\Scripts\pytest.exe -v
```

---

## Development Note

Clipxton was built as a personal Windows media-editing tool with the assistance of AI coding tools and is now maintained as an open-source project. Contributions, bug fixes, and forks are welcome.

## Third-Party Components

- **FFmpeg & FFprobe** (LGPL/GPL)
- **Faster-Whisper** (Apache-2.0) & **CTranslate2** (MIT)
- **OpenVINO GenAI** (Apache-2.0)
- **Electron** (MIT)
- **SQLite** (Public Domain)

## License

Licensed under the **GNU General Public License v3.0 (GPL-3.0)**. See [LICENSE](LICENSE) for details.

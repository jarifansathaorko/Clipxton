# Document Control

- **Title:** Clipxton Desktop Application – Technical Product Requirements Document & Architecture Specification  
- **Status:** Production Approved (Version 1.0.5)  
- **Version:** 1.0.5 (2026-10-27)  
- **Creation Date:** 2026-10-21  
- **Last Modified:** 2026-10-27  
- **Scope:** Define the production architecture, data contracts, media pipelines, AI orchestration, cloud licensing, and release management for Clipxton — a native Windows desktop application that converts long-form videos into viral, high-retention short clips with animated subtitles.  
- **Intended Audience:** Software engineers, system architects, QA engineers, DevOps maintainers, and product stakeholders.

---

# Executive Technical Summary

**Clipxton** is a native Windows desktop application designed to streamline the workflow of converting long-form media (talk shows, webinars, gaming streams, interviews, and podcasts) into short, high-retention vertical videos (YouTube Shorts, TikTok, Instagram Reels).

The application is implemented as an asynchronous **multi-process desktop architecture** coupled with a **zero-recurring-cost serverless cloud infrastructure**:
1. **Desktop Presentation Shell (`src/App.UI`):** Built with **Electron 45** running Chromium and Node.js. It features a Windows 11 Fluent interface supporting dual theming (Dark Navy/Neon Blue and White Cream), a custom `clipx-media://` streaming protocol with HTTP 206 Partial Content byte ranges, and an isolated context bridge security model.
2. **Local Background Processing Engine (`src/App.Worker`):** A standalone **Python 3.10+** background service compiled via **PyInstaller** (`worker_server.exe`). It hosts a multi-threaded HTTP REST API on `http://127.0.0.1:8765` using Python's native `http.server` (zero framework overhead). It coordinates FFmpeg media operations, local speech-to-text inference, LLM prompt engineering, and SQLite project persistence.
3. **Dual-Engine Speech Recognition:** Features **Faster-Whisper (CTranslate2)** for CUDA GPU and multi-threaded CPU decoding, paired with an **Intel Arc GPU OpenVINO GenAI pipeline** (`GPU_ENABLE_SDPA_OPTIMIZATION`, `PERFORMANCE_HINT=LATENCY`) for Intel graphics workstations.
4. **Zero-Extra-Cost AI Orchestration:** Delivers deterministic **Manual Account Handoff packets** that allow creators to utilize their existing personal web subscriptions (ChatGPT Plus, Claude Pro, Gemini Advanced) with $0 in API costs, supported by an instant JSON normalization and timestamp validation engine. Direct cloud API adapters (OpenAI, Gemini, Claude) are also provided.
5. **Hardware-Accelerated Video Rendering:** Integrates automatic GPU detection via the Windows Registry (`winreg`) in less than 1ms. Dynamically selects **NVIDIA NVENC**, **Intel QuickSync**, or **AMD AMF**, falling back transparently to multi-threaded `libx264` CPU encoding with Advanced SubStation Alpha (`.ass`) animated karaoke burn-in and on-screen hook title overlays.
6. **Serverless Hybrid Licensing ($0/mo Infrastructure):** Commercial licensing powered by **Cloudflare Workers** and a **Cloudflare D1** serverless SQLite database with an embedded web administration dashboard (`/admin`), 7-day offline grace period, and asymmetric **Ed25519** cryptographic signing.
7. **Single-Repository Open-Source Updates:** Distributes source code and release assets directly from the public open-source repository (`jarifansathaorko/Clipxton`), enabling anonymous, tokenless automatic updates via `electron-updater` and OTA patches with SHA-512/SHA-256 checksum validation.

---

# Product Goals and Non-Goals

### Product Goals (v1.0.5 Production Scope)
1. **Local Media Import & Probing:** Import common video formats (`.mp4`, `.mov`, `.mkv`, `.webm`, `.avi`) and extract stream metadata via bundled FFprobe.
2. **Dual-Engine Offline Transcription:** Generate word-level millisecond timestamps and acoustic speaker turnover cues locally without network transmission.
3. **AI Clip Selection:** Generate 5–10 viral clip candidates with hooks, engagement rationales, and viral scores using either $0 Manual Handoff packets or direct Cloud APIs.
4. **Interactive Timeline & Framing:** Interactive video player with draggable In/Out trim handles, aspect ratio reframing (9:16, 1:1, 16:9), horizontal crop pan sliders, and letterbox fit mode.
5. **Karaoke Subtitles & On-Screen Hooks:** Word-synchronized animated karaoke subtitles (5 presets) and customizable on-screen hook banners with position, font size, and width controls.
6. **Hardware-Accelerated Video Export:** Export clips using NVENC, QuickSync, AMF, or libx264 with post-export duration and file integrity checks.
7. **Dual-Tier Project Persistence:** Relational database storage via SQLite (WAL mode) combined with portable `.clipx` / `project.json` manifests and media relinking workflows.
8. **Commercial Hybrid Licensing:** Online seat registration with 7-day grace periods and air-gapped Ed25519 offline license file verification.
9. **In-App Tool Management:** One-click downloader and path configuration for FFmpeg binaries and Faster-Whisper / OpenVINO model weights.
10. **Dual Fluent Theming:** Dark Navy Neon and White Cream Light themes synced with native OS window frames.

### Non-Goals (Out of Scope)
- Real-time live camera capture or multi-track non-linear video editing (NLE multi-layer timeline).
- Cloud-hosted video processing or remote media storage.
- Multi-user concurrent cloud collaboration.

---

# Functional Requirements

| ID | Title | Description | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **FR-001** | Project Management | Create, load, search, and save projects via SQLite and versioned `.clipx` manifests. | P0 | Complete |
| **FR-002** | Media Import & Probing | Read video container metadata (resolution, fps, codecs, duration) via FFprobe; handle corrupted files. | P0 | Complete |
| **FR-003** | Audio Extraction | Demux video audio track to 16kHz 16-bit mono PCM WAV for optimal Whisper ingestion. | P0 | Complete |
| **FR-004** | Speech Transcription | Dual-engine STT (Faster-Whisper CUDA/CPU + Intel Arc OpenVINO GenAI) with word-level millisecond timestamps. | P0 | Complete |
| **FR-005** | AI Clip Selection | Generate viral clip candidates via $0 Manual Handoff packets or Cloud APIs with strict JSON validation. | P0 | Complete |
| **FR-006** | Clip Review & Editing | Interactive video preview, timeline scrubbing, draggable trim handles, and "Restore AI Boundaries". | P0 | Complete |
| **FR-007** | Subtitle Generation | 5 built-in presets (TikTok Pop, Karaoke Glow, Bold Yellow, Clean Minimalist, Boxed Badge), ASS burn-in and SRT export. | P0 | Complete |
| **FR-008** | Dynamic Reframing | 9:16 vertical, 1:1 square, and 16:9 widescreen conversion with horizontal pan sliders and fit/crop toggles. | P0 | Complete |
| **FR-009** | Hardware-Accelerated Export | Multi-vendor GPU export (NVENC, QuickSync, AMF) with transparent CPU fallback and post-export verification. | P0 | Complete |
| **FR-010** | Media Relinking | Detect moved or renamed source media files and relink them across all clips and project state. | P1 | Complete |
| **FR-011** | Settings & Preferences | Centralized multi-tab settings panel for hardware preference, AI providers, paths, and subtitle defaults. | P1 | Complete |
| **FR-012** | In-App Tool Manager | Automatic download, installation, and path validation for FFmpeg binaries and Whisper/OpenVINO models. | P1 | Complete |
| **FR-013** | Hybrid Commercial Licensing | Cloudflare Workers + D1 online seat activation, 7-day offline grace period, and air-gapped Ed25519 file verification. | P0 | Complete |
| **FR-014** | Dual-Repository Auto-Updates | Public distribution channel updates via `electron-updater` with SHA-512 validation, user consent, and NSIS support. | P0 | Complete |
| **FR-015** | Intel Arc OpenVINO Acceleration | Native OpenVINO GenAI pipeline for Intel Arc GPUs with SDPA attention optimization and latency hints. | P1 | Complete |
| **FR-016** | On-Screen Hook Title Banners | User-editable text overlay with controls for font size, vertical/horizontal positioning, and container width. | P1 | Complete |
| **FR-017** | Dual Fluent Theming Engine | Dark Navy Neon and White Cream Light themes with dynamic switching and native OS window frame syncing. | P2 | Complete |
| **FR-018** | Diagnostics & Logging | Structured execution logging redirected to `userData/logs/worker.log` and `updater.log` with in-app viewer. | P2 | Complete |

---

# System Architecture & Technical Specifications

```mermaid
flowchart TB
    subgraph UI_Shell["Desktop Presentation Shell (Electron 45 / Chromium)"]
        Renderer["HTML5 / CSS3 / Vanilla JS Front-End<br/>Dual Fluent Theme Engine"]
        Timeline["Timeline Engine & Trim Handles"]
        MediaProtocol["clipx-media:// Custom Protocol<br/>(HTTP 206 Partial Content Streaming)"]
        Licensing["Licensing Client & Update Manager<br/>(Ed25519 Verification, electron-updater)"]
    end

    subgraph Security_Boundary["Sandbox & IPC Boundary"]
        Preload["preload.js (Hardened Context Bridge)<br/>nodeIntegration: false, contextIsolation: true"]
        Main["main.js (Electron Main Process)<br/>Child Process Management, Native Menus & Dialogs"]
    end

    subgraph Worker_Engine["Local Background Engine (Python 3.10+ / PyInstaller)"]
        Server["Threaded REST Server (Port 8765)<br/>Native http.server (Instant Boot, Minimal Memory)"]
        Probe["Media Probe (FFprobe / PyAV)"]
        Extractor["Audio Demuxer (16kHz Mono PCM WAV)"]
        ASR["ASR Engine: Faster-Whisper (CTranslate2) &<br/>OpenVINO GenAI (Intel Arc GPU Optimization)"]
        AI["AI Service: $0 Manual Handoff + Cloud LLM Adapters"]
        Transcoder["Video Transcoder: NVENC / QSV / AMF / CPU<br/>ASS Karaoke Burn-In & On-Screen Hook Overlays"]
        DB["SQLite 3 Database (WAL Mode) + .clipx Manifests"]
    end

    subgraph Serverless_Cloud["Zero-Cost Cloud Infrastructure ($0/mo)"]
        CF_Worker["Cloudflare Worker (clipxton-licensing)<br/>REST Endpoints & Embedded Admin Dashboard (/admin)"]
        CF_D1["Cloudflare D1 (Serverless SQLite)<br/>Hashed Keys, Device Activations, Audit Logs"]
        GH_Releases["Public GitHub Releases (jarifansathaorko/Clipxton)<br/>Anonymous HTTPS Distribution, Portable EXE & OTA Patches"]
    end

    Renderer --> Preload
    Preload --> Main
    MediaProtocol --> Renderer
    Main -->|HTTP REST on Port 8765| Server
    Main -->|Lifecycle Supervision| Worker_Engine
    Main -->|HTTPS Activation & Heartbeat| CF_Worker
    Main -->|Anonymous HTTPS Update Checks| GH_Releases
    CF_Worker --> CF_D1
    Server --> Probe
    Server --> Extractor
    Server --> ASR
    Server --> AI
    Server --> Transcoder
    Server --> DB
```

---

# Production Technology Stack

| Layer | Selected Technology | Version | Architectural Role |
| :--- | :--- | :--- | :--- |
| **Desktop Shell** | Electron | `^45.0.0` | Application container, native window lifecycle, security boundary |
| **Installer & Packaging** | electron-builder | `^26.18.0` | Compiles Windows Portable executable and NSIS installers |
| **Auto-Updates** | electron-updater | `^6.8.11` | Anonymous background update checks with SHA-512 verification |
| **UI Framework** | HTML5 / CSS3 / Vanilla JS | ES2022+ | Fluent Design system with Dark Navy Neon and White Cream themes |
| **Media Streaming** | Custom `clipx-media://` | Node.js Stream | Safe local video playback with HTTP 206 Partial Content byte ranges |
| **Background Service** | Python Standard Library | `3.10` – `3.12` | `http.server.HTTPServer` with `ThreadingMixIn` on port 8765 |
| **Binary Compilation** | PyInstaller | `worker.spec` | Compiles Python engine, DLLs, and ML models into standalone EXE |
| **Data Contracts** | Pydantic v2 | `>=2.10.0` | Strict data validation, canonical millisecond integer timestamps |
| **Speech-to-Text (CUDA/CPU)** | Faster-Whisper / CTranslate2 | `>=1.2.0` / `>=4.8.0` | High-speed ASR inference with word timestamps and speaker cues |
| **Intel Arc GPU ASR** | OpenVINO / OpenVINO GenAI | `>=2024.4.0` | Native Intel Arc acceleration (`GPU_ENABLE_SDPA_OPTIMIZATION`) |
| **Media Inspection** | PyAV (`av`) & Bundled FFprobe | `>=14.0.0` / 7.x | Video stream probing, container validation, duration checks |
| **Transcoding & Subtitles** | Bundled FFmpeg | 7.x (Gyan.dev) | NVENC/QSV/AMF/CPU encoding, 9:16 crop filter, ASS karaoke burn-in |
| **Project Persistence** | SQLite 3 | Embedded (WAL) | Relational project database with foreign-key cascade deletions |
| **Project Manifests** | JSON (`.clipx`) | v1.0.5 Schema | Human-readable portable project manifests |
| **Licensing Server** | Cloudflare Workers + D1 | Node.js Compat | Serverless edge API, embedded admin console, device seat manager |
| **Cryptographic Security** | Node.js `crypto` / Web Crypto | Ed25519, SHA-256 | Air-gapped offline license files and signed device lease verification |

---

# Core Processing Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor User as Content Creator
    participant UI as Electron Desktop Shell
    participant Worker as Python Worker Engine (Port 8765)
    participant FFmpeg as Bundled FFmpeg / FFprobe
    participant ASR as Faster-Whisper / OpenVINO
    participant AI as AI Service / Cloud LLM

    User->>UI: Select or Drop Video File
    UI->>Worker: POST /api/probe { file_path }
    Worker->>FFmpeg: ffprobe -show_streams -show_format
    FFmpeg-->>Worker: JSON Stream Metadata
    Worker-->>UI: MediaMetadata (1080p, 30fps, 3m40s)

    User->>UI: Click "Generate Transcript"
    UI->>Worker: POST /api/transcribe { video_path, model_size }
    Worker->>FFmpeg: Extract 16kHz mono PCM WAV
    FFmpeg-->>Worker: audio.wav
    Worker->>ASR: Transcribe audio.wav (CUDA / Intel Arc GPU)
    ASR-->>Worker: Word-level timestamps & segments
    Worker-->>UI: TranscriptData (JSON)

    alt Mode A: $0 Manual Account Handoff ($0 Budget)
        User->>UI: Select AI Provider (ChatGPT / Claude / Gemini) & Genre
        UI->>Worker: POST /api/ai/manual-packet { transcript, genre }
        Worker-->>UI: Formatted Prompt Packet
        User->>UI: Click "Copy Prompt Packet" -> Paste in Web Chat -> Copy AI JSON
        User->>UI: Paste JSON in Clipxton -> Click "Validate & Load Clips"
        UI->>Worker: POST /api/ai/validate { raw_text }
        Worker-->>UI: Normalized Clips (Auto-repaired timestamps)
    else Mode B: Direct Cloud API
        User->>UI: Click "Generate with API"
        UI->>Worker: POST /api/ai/generate-api { provider, api_key, model }
        Worker->>AI: Direct Cloud API Call (OpenAI / Gemini / Claude)
        AI-->>Worker: Raw Response
        Worker-->>UI: Normalized Clips
    end

    User->>UI: Review Clips, Adjust Start/End Handles, Customize Hook & Subtitles
    User->>UI: Click "Export Selected Clips"
    UI->>Worker: POST /api/export { source_media, clip, transcript, settings }
    Worker->>FFmpeg: Render 9:16 crop, NVENC/QSV/AMF/libx264, ASS karaoke subtitles
    FFmpeg-->>Worker: clip_output.mp4
    Worker->>Worker: Verify output file integrity & duration
    Worker-->>UI: Export Complete (exported_file_path)
    UI-->>User: Display Success Badge & "Open Folder" Action
```

---

# Architecture Decision Records (ADRs)

### ADR-001: Desktop Shell Framework Selection
- **Context:** An initial proposal explored C#/WinUI 3 (.NET 7).
- **Decision:** Use **Electron 45** (Chromium + Node.js) with native Windows 11 Fluent dark and cream light themes.
- **Rationale:** Electron provides cross-platform media capabilities, seamless HTML5 `<video>` custom streaming protocols, rapid styling via CSS custom properties, and robust auto-update tooling via `electron-updater`.
- **Status:** Approved & Implemented.

### ADR-002: Background Worker Architecture
- **Context:** Heavy media processing (FFmpeg, Whisper transcription) must not block the UI thread.
- **Decision:** Implement an isolated **Python 3.10+** background service compiled via **PyInstaller** (`worker_server.exe`), communicating with Electron over a local REST API on port 8765 using Python's native `http.server.HTTPServer`.
- **Rationale:** Native `http.server` eliminates external framework bloat (FastAPI/Uvicorn), reducing startup time to <100ms and keeping bundle size compact.
- **Status:** Approved & Implemented.

### ADR-003: Video Playback & Scrubbing Protocol
- **Context:** Loading local 4K video files directly via `file://` URLs in Chromium triggers cross-origin security errors when `webSecurity: true` is enforced. Disabling web security exposes the application to security vulnerabilities.
- **Decision:** Implement a custom privileged protocol: `clipx-media://`.
- **Rationale:** The protocol handler intercepts video requests, parses HTTP `Range: bytes=start-end` headers, and streams chunked data using Node.js `fs.createReadStream`. This delivers zero-latency scrubbing while maintaining `webSecurity: true`.
- **Status:** Approved & Implemented.

### ADR-004: Dual-Engine Speech Recognition Strategy
- **Context:** Users operate varying hardware configurations, including NVIDIA GPUs, Intel Arc discrete/integrated GPUs, AMD processors, and CPU-only systems.
- **Decision:** Implement a dual-engine ASR subsystem: **Faster-Whisper (CTranslate2)** for CUDA GPU and multi-threaded CPU decoding, paired with **OpenVINO GenAI** (`openvino_genai.WhisperPipeline`) optimized for Intel Arc GPUs.
- **Rationale:** Enables high-speed local inference across both NVIDIA and Intel hardware ecosystems without requiring external cloud speech APIs.
- **Status:** Approved & Implemented.

### ADR-005: Commercial Licensing Infrastructure
- **Context:** Clipxton requires commercial license key monetization, device seat enforcement, and air-gapped activation at minimal recurring operational cost.
- **Decision:** Build a serverless licensing backend on **Cloudflare Workers** and **Cloudflare D1** with asymmetric **Ed25519** digital signatures and a 7-day offline grace period.
- **Rationale:** Operates entirely within Cloudflare's free quota ($0/mo recurring cost) while offering enterprise-grade security and zero vendor lock-in.
- **Status:** Approved & Implemented.

### ADR-006: Automatic Updates & Release Management
- **Context:** In private GitHub repositories, `electron-updater` cannot access releases without embedding a Personal Access Token (PAT) with repo-read permissions into client binaries, creating a major security vulnerability.
- **Decision:** Consolidated into a **Single Public Open-Source Repository (`jarifansathaorko/Clipxton`)** under GPL-3.0 (superseding the earlier dual-repository split used while source was private).
- **Rationale:** Customers download updates anonymously over public HTTPS without credentials, completely securing proprietary source code and secrets.
- **Status:** Approved & Implemented.

### ADR-007: Timestamp Standard
- **Context:** Floating-point seconds incur rounding errors and precision drift during timeline scrubbing and video trimming.
- **Decision:** Enforce **integer milliseconds (`ms`)** as the canonical representation across all Pydantic schemas, database tables, and JavaScript controllers.
- **Rationale:** Eliminates floating-point drift and guarantees exact audio/video synchronization across all clip boundaries.
- **Status:** Approved & Implemented.

---

# Acceptance Criteria Verification

- [x] **FR-001 (Projects):** User can create, save, search, and load projects; state accurately persists in SQLite and `.clipx` files.
- [x] **FR-002 (Probing):** Supported video containers display duration, resolution, fps, and codecs; corrupt files return diagnostic error dialogs.
- [x] **FR-003 (Audio Extraction):** Demuxes 16kHz mono PCM WAV cleanly from all standard video inputs.
- [x] **FR-004 (Transcription):** Generates word-level millisecond timestamps via Faster-Whisper and Intel Arc OpenVINO.
- [x] **FR-005 (AI Selection):** $0 Manual Handoff packet builder and direct Cloud APIs return normalized, deduplicated clip boundaries.
- [x] **FR-006 (Clip Editing):** Draggable timeline In/Out handles update video viewport in real time; "Restore AI Boundaries" restores original timestamps.
- [x] **FR-007 (Subtitles):** 5 animated caption presets render live in the player and burn into exported MP4s via FFmpeg ASS filters.
- [x] **FR-008 (Reframing):** 9:16 vertical, 1:1 square, and 16:9 widescreen reframing with crop pan sliders and letterbox fit mode.
- [x] **FR-009 (Hardware Export):** Automatically detects NVENC, QuickSync, or AMF; transparently falls back to CPU `libx264`.
- [x] **FR-010 (Relinking):** Automatically identifies missing source media and guides user through a one-click relinking workflow.
- [x] **FR-011 (Settings):** Global preferences persist to `userData/clipxton_preferences.json` and `tool_config.json`.
- [x] **FR-012 (Tool Manager):** One-Click Easy Setup installs FFmpeg and default Whisper base model in a unified flow.
- [x] **FR-013 (Licensing):** Online key activation binds to machine fingerprint with 7-day grace period; air-gapped Ed25519 offline license verification works without network.
- [x] **FR-014 (Auto-Updates):** Silent update checks against public releases repository with SHA-512 verification and user consent.
- [x] **FR-015 (Intel Arc ASR):** OpenVINO GenAI pipeline executes transcription with SDPA attention optimization on Intel Arc graphics.
- [x] **FR-016 (On-Screen Hooks):** Editable hook title overlay renders at the top of the video with adjustable font size, position, and width.
- [x] **FR-017 (Dual Themes):** Dark Navy Neon and White Cream Light themes switch seamlessly and persist across app launches.
- [x] **FR-018 (Diagnostics):** Live logging to `userData/logs/worker.log` and `updater.log` with in-app viewer.

---
*End of Technical Product Requirements Document.*

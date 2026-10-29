# Clipxton — AI-Powered Video Clipper & Subtitler

[![Version](https://img.shields.io/badge/version-1.1.0-blue.svg)](https://github.com/jarifansathaorko/Clipxton)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-0078d7.svg)](https://github.com/jarifansathaorko/Clipxton)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/electron-45.0.0-47848F.svg)](https://www.electronjs.org/)
[![Python](https://img.shields.io/badge/python-3.10%2B-3776AB.svg)](https://www.python.org/)

**Clipxton** is a native Windows desktop application that converts long-form videos (talk shows, podcasts, gameplay, interviews, lectures) into viral, high-retention short clips (YouTube Shorts, TikTok, Instagram Reels) with animated word-timed subtitles, on-screen hook titles, and dynamic 9:16 portrait reframing.

---

## 🌟 Key Features & Capabilities

### 1. Zero-Extra-Cost Manual Account Handoff ($0 Budget Mode)
- **Use Your Existing Subscription:** Tap into your personal ChatGPT Plus, Claude Pro, or Gemini Advanced subscription without paying per-token cloud API bills.
- **Deterministic Prompt Packets:** Generates copy-paste ready packets with full word-timed transcripts, viral hook criteria, and formatting rules.
- **Resilient JSON Response Validator:** Cleans code fences, repairs timestamp offsets, enforces duration limits, and deduplicates overlapping clips.
- **Direct Cloud API Mode:** Optional automated API execution for OpenAI (`gpt-4o`), Google Gemini (`gemini-1.5-flash`), and Anthropic Claude (`claude-3-5-sonnet`).

### 2. Dual-Engine Speech-to-Text Transcription (100% Local)
- **Faster-Whisper (CTranslate2):** GPU (CUDA) and multi-threaded CPU decoding with word-level millisecond timestamps and acoustic speaker turnover heuristics (`speaker_0`, `speaker_1`).
- **Intel Arc GPU Acceleration via OpenVINO GenAI:** Native OpenVINO pipeline optimized for Intel Arc discrete and integrated graphics with Scaled Dot-Product Attention (`GPU_ENABLE_SDPA_OPTIMIZATION`) and latency hints.
- **Total Data Privacy:** Audio extraction and transcription run entirely offline on your workstation; audio never leaves your machine.

### 3. Dynamic Aspect Ratio Reframing & Crop Positioning
- **9:16 Vertical Portrait:** Optimized for Shorts, TikTok, and Reels with an interactive horizontal pan/crop slider.
- **1:1 Square & 16:9 Landscape:** Flexible framing options for Instagram feed, YouTube, and desktop presentations.
- **Visual Cropping Canvas:** Interactive overlay guides and bounding boxes directly on the video player during editing.

### 4. Animated Word-by-Word Subtitles & On-Screen Hook Titles
- **5 Built-In Presets:** *TikTok / Reels Pop*, *Karaoke Dynamic Glow*, *Bold Yellow High-Retention*, *Clean Minimalist*, and *Boxed Badge*.
- **Real-Time Karaoke Preview:** Word-synchronized highlight animations rendered live over the video viewport.
- **Customizable On-Screen Text:** Add customizable hook banners at the top of clips with adjustable font size, position, and width percentage.
- **Dual Export Modes:** Hard burned-in subtitles via FFmpeg ASS filter styling or clean external `.srt` subtitle files.

### 5. Hardware-Accelerated Video Rendering
- **Automatic GPU Detection:** Instant physical GPU detection via the Windows Registry (`winreg`) in less than 1ms.
- **Hardware Encoders Supported:** NVIDIA NVENC (`h264_nvenc`), Intel QuickSync (`h264_qsv`), and AMD AMF (`h264_amf`).
- **Transparent CPU Fallback:** Automatic fallback to multi-threaded `libx264` software encoding if hardware encoders are unavailable.
- **Post-Export Verification:** Automated integrity checks validating file size and stream duration.

### 6. Hybrid Online + Air-Gapped Offline Licensing
- **Zero-Recurring-Cost Infrastructure:** Powered by **Cloudflare Workers** + **Cloudflare D1** serverless database operating at $0/month.
- **Online Seat Activation:** Single-seat and multi-seat license activation (`CLX-PRO-XXXX-XXXX-XXXX`) with a **7-day offline grace period**.
- **Air-Gapped Offline Licenses:** Cryptographically verifiable offline license files (`.clipx-license`) verified via embedded **Ed25519** public keys.
- **Embedded Web Admin Dashboard:** Embedded single-page management console (`/admin`) for license creation, revocation, and audit logs.

### 7. Dual-Repository Automatic Updates
- **Privacy-First Separation:** Proprietary source code is kept strictly private (`jarifansathaorko/Clipxton`), while signed release binaries and manifests are distributed via a public repo (`jarifansathaorko/clipxton-releases`).
- **Seamless Updates:** Powered by `electron-updater` with SHA-512 checksum verification, user consent dialogs, and support for both NSIS installers and Portable executables.

### 8. Native Windows 11 Fluent UI & Dual Theming
- **Dark Navy & Neon Blue:** Sleek dark mode engineered for low eye fatigue during long editing sessions.
- **White Cream Light Theme:** Warm, elegant light mode synced with Windows native frame styling.
- **Custom Media Protocol (`clipx-media://`):** Custom privileged protocol supporting HTTP 206 Partial Content byte ranges for latency-free 4K video scrubbing.

---

## 🏗️ Architecture Overview

```
                                  +-------------------------------------------------+
                                  |         Desktop UI Shell (src/App.UI)           |
                                  |         - Electron 45 + Windows 11 Fluent UI    |
                                  |         - Custom clipx-media:// Range Streaming |
                                  |         - Video Player & Timeline Scrubber Deck |
                                  |         - Real-Time Subtitle & Hook Preview     |
                                  |         - Hybrid Licensing & Update Manager     |
                                  +------------------------+------------------------+
                                                           | Local REST (Port 8765)
                                                           v
+-------------------------------------------------------------------------------------------------------------------+
|                                      Python Background Engine (src/App.Worker)                                    |
|                                                                                                                   |
|  +--------------------+   +-----------------------+   +----------------------+   +-----------------------------+  |
|  |    Media Probe     |   |    Audio Extractor    |   |    Faster-Whisper    |   |      OpenVINO GenAI         |  |
|  |  (ffprobe / PyAV)  |   |  (16kHz mono PCM WAV) |   | (CTranslate2 Engine) |   |    (Intel Arc GPU Pipe)     |  |
|  +--------------------+   +-----------------------+   +----------------------+   +-----------------------------+  |
|                                                                                                                   |
|  +--------------------+   +-----------------------+   +----------------------+   +-----------------------------+  |
|  |  Video Processor   |   |   Subtitle Generator  |   |    Project Manager   |   |        AI Orchestrator      |  |
|  | (NVENC/QSV/AMF/CPU)|   |   (Karaoke ASS / SRT) |   |   (SQLite WAL + .clipx)  |   | (Manual Packet & Cloud APIs)|  |
|  +--------------------+   +-----------------------+   +----------------------+   +-----------------------------+  |
+-------------------------------------------------------------------------------------------------------------------+
                                                           |
                                                           v
+-------------------------------------------------------------------------------------------------------------------+
|                                       Cloudflare Free-Tier Cloud Infrastructure                                   |
|                                                                                                                   |
|  +----------------------------------------------------+   +----------------------------------------------------+  |
|  |    Cloudflare Worker (clipxton-licensing)          |   |     Cloudflare D1 (clipxton-licensing-db)          |  |
|  |    - /api/v1/activate, /validate, /deactivate      |   |     - Hashed Licenses, Devices, Audit Logs         |  |
|  |    - /admin Embedded Responsive Web Dashboard      |   |     - 5M daily reads, 100K daily writes (Free Tier)|  |
|  +----------------------------------------------------+   +----------------------------------------------------+  |
+-------------------------------------------------------------------------------------------------------------------+
```

---

## 📁 Repository Structure

```
Clipxton/
├── bin/
│   └── ffmpeg/               # Bundled FFmpeg & FFprobe binaries (ffmpeg.exe, ffprobe.exe)
├── docs/
│   ├── TECHNICAL_PRD.md      # Comprehensive Technical PRD & Architecture Specification
│   ├── API_SCHEMA.md         # Worker REST, Cloudflare Licensing & Electron IPC Contracts
│   ├── UI_REDESIGN_STYLE_GUIDE.md # Design Tokens, Dual Themes & UI Architecture
│   ├── CLOUDFLARE_HYBRID_LICENSING_GUIDE.md # Cloudflare Worker & D1 Setup Manual
│   ├── OFFLINE_LICENSING_GUIDE.md # Air-gapped Ed25519 Signing & Verification Guide
│   ├── AUTO_UPDATES_AND_RELEASE_MANAGEMENT.md # Dual-Repository Update Architecture
│   └── PACKAGING_AND_RELEASE_GUIDE.md # PyInstaller & Electron-Builder Release Manual
├── projects/                 # SQLite database (clipxton_projects.db) & .clipx manifests
├── services/
│   └── licensing-worker/     # Serverless Cloudflare Worker & D1 Licensing Backend
│       ├── src/
│       │   ├── index.js      # REST API router & Ed25519 lease signer
│       │   ├── crypto.js     # Cryptographic validation & PBKDF2 hashing
│       │   └── adminHtml.js  # Embedded single-page Fluent admin dashboard
│       ├── schema.sql        # Cloudflare D1 relational database schema
│       └── wrangler.toml     # Cloudflare Worker deployment configuration
├── src/
│   ├── App.Core/             # Shared Pydantic data models & resource presets
│   │   ├── models.py         # Pydantic v2 data models with millisecond validation
│   │   ├── prompt_templates.json # Versioned genre templates (General, Comedy, etc.)
│   │   └── caption_presets.json  # Subtitle styling definitions
│   ├── App.Worker/           # Python worker backend service
│   │   ├── media_probe.py    # FFprobe stream inspector & duration validator
│   │   ├── audio_extractor.py# 16kHz mono WAV extractor
│   │   ├── transcription.py  # Faster-Whisper & OpenVINO ASR pipelines
│   │   ├── ai_service.py     # Prompt packet builder, JSON validator & cloud adapters
│   │   ├── video_processor.py# Hardware encoding, reframing & ASS karaoke burn-in
│   │   ├── project_manager.py# SQLite WAL database & .clipx manifest persistence
│   │   ├── tool_manager.py   # In-app FFmpeg & Whisper models downloader
│   │   └── worker_server.py  # Threaded REST server on port 8765
│   └── App.UI/               # Windows Desktop UI (Electron 45)
│       ├── main.js           # Electron main process & child worker supervisor
│       ├── preload.js        # Hardened Context Bridge IPC bindings
│       ├── renderer.js       # UI controller, timeline engine & video player
│       ├── index.html        # Card-based multi-view UI with persistent bottom bar
│       ├── styles.css        # Fluent dark navy & white cream stylesheets
│       ├── licensing/        # Client licensing service, verifier & device identity
│       ├── updater/          # electron-updater manager & status handler
│       └── package.json      # Electron dependencies & build metadata
├── tests/
│   ├── unit/                 # Unit test suite for models, licensing, updater & worker
│   └── integration/          # Full end-to-end integration test with synthetic media
├── tools/
│   ├── build_worker.py       # PyInstaller frozen worker build script
│   ├── worker.spec           # PyInstaller specification for native dependencies
│   ├── download_ffmpeg.ps1   # Automatic FFmpeg downloader script
│   ├── license-cli.js        # Offline Ed25519 license key generator CLI
│   ├── publish_release.js    # Release artifact deployment script
│   └── setup_env.ps1         # Python venv and node dependency bootstrapper
├── build-windows.ps1         # Full automated Windows x64 production build pipeline
├── run.ps1                   # One-click PowerShell launch script
└── start.bat                 # One-click Windows Batch launch script
```

---

## 🚀 Quick Start Guide

### System Prerequisites
- **Operating System:** Windows 10 or Windows 11 (64-bit)
- **Python:** Python 3.10 – 3.12 (64-bit)
- **Node.js:** Node.js 18+ (tested through Node 24)
- **Hardware Acceleration (Optional):** NVIDIA GPU with CUDA, Intel Arc GPU, Intel QuickSync, or AMD AMF.

### One-Click Development Launch
Run the automated launcher:
```powershell
.\run.ps1
```
or double-click:
```cmd
start.bat
```

The launcher will automatically:
1. Verify or create the Python virtual environment (`.venv`).
2. Verify or download bundled FFmpeg binaries (`bin/ffmpeg/`).
3. Start the background Python worker process on port 8765.
4. Launch the Clipxton desktop application window.

---

## 🛠️ Production Build & Packaging

To compile a production-ready Windows Portable executable or NSIS installer:

```powershell
.\build-windows.ps1
```

The build pipeline performs:
1. **Pre-flight Checks:** Verifies Python venv, Node.js, and FFmpeg binaries.
2. **Automated Test Battery:** Runs unit tests, UI structure tests, offline/online licensing tests, and pytest suites.
3. **Worker Compilation:** Bundles Python and native machine learning binaries (`ctranslate2`, `openvino`) via PyInstaller into `build/worker/worker_server.exe`.
4. **Desktop Packaging:** Compiles the Electron frontend and bundles external resources into `dist/Clipxton-1.1.0-Portable.exe`.

---

## 🧪 Automated Test Suite

Run the full battery of automated tests across the UI, worker, and licensing layers:

### All Tests (UI + Python)
```powershell
cd src\App.UI
npm test
cd ..\..
.\.venv\Scripts\pytest.exe -v
```

### Targeted Test Suites
- **Python Unit & Pipeline Tests:**
  ```powershell
  .\.venv\Scripts\pytest.exe tests\unit\test_core_and_worker.py -v
  ```
- **End-to-End Media & Export Integration Test:**
  ```powershell
  .\.venv\Scripts\pytest.exe tests\integration\test_full_pipeline.py -v
  ```
- **Licensing Verification Tests (Offline & Cloudflare Online):**
  ```powershell
  node tests\unit\test_licensing.js
  node tests\unit\test_online_licensing.js
  ```
- **Updater & Storage Tests:**
  ```powershell
  node tests\unit\test_updater.js
  node tests\unit\test_settings_and_storage.js
  ```

---

## 📜 Third-Party Licenses & Acknowledgments

- **FFmpeg & FFprobe:** Built under LGPL/GPL (gyan.dev).
- **Faster-Whisper:** Apache-2.0 License (SYSTRAN).
- **CTranslate2:** MIT License.
- **OpenVINO GenAI:** Apache-2.0 License (Intel Corporation).
- **Electron:** MIT License (OpenJS Foundation).
- **SQLite:** Public Domain.

---
*Clipxton is developed and maintained by **Hexton Systems** — Building software solutions for businesses. © 2026 Hexton Systems. All rights reserved.*

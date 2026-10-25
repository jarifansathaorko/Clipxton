# AI Clipper — AI-Powered Video Shortener & Subtitler

A native Windows desktop application that converts long-form videos (talk shows, podcasts, gameplay, lectures) into viral, high-retention short clips (YouTube Shorts, TikTok, Instagram Reels) with precise word-timed subtitles and dynamic 9:16 portrait reframing.

---

## 🌟 Key Features

1. **Zero-Extra-Cost Manual Account Handoff ($0 Budget Mode):**
   - Use your existing personal ChatGPT, Claude, or Gemini account/subscription without incurring any per-token cloud API fees.
   - Generates structured, deterministic prompt packets with full timestamped transcripts ready for copy/paste.
   - Built-in one-click links to ChatGPT, Claude, and Gemini web interfaces.
   - Instant JSON response validator that enforces time boundaries, format integrity, and deduplicates overlapping clips.
   - *Optional:* Automated API mode for OpenAI (GPT-4o), Google Gemini, and Anthropic Claude for users with API keys.

2. **100% Local Speech-to-Text Transcription:**
   - Powered by **Faster-Whisper (CTranslate2)** with support for both CUDA GPU and multi-threaded CPU decoding.
   - Word-level millisecond timestamps and speaker turnover heuristics (`speaker_0`, `speaker_1`).
   - All audio processing is completely offline; audio never leaves your machine.

3. **Dynamic Aspect Ratio Reframing & Crop Positioning:**
   - **9:16 Vertical Portrait** (Shorts, TikTok, Reels) with adjustable horizontal pan/crop slider.
   - **16:9 Landscape** (YouTube, Desktop).
   - **1:1 Square** (Instagram feed).
   - Visual dashed framing overlay on video player during editing.

4. **Animated Word-by-Word Subtitles:**
   - 5 Built-in presets: *TikTok / Reels Pop*, *Karaoke Dynamic Glow*, *Bold Yellow High-Retention*, *Clean Minimalist*, and *Boxed Badge*.
   - Real-time karaoke preview in the video player.
   - Supports both hard burned-in captions (via FFmpeg `subtitles` / ASS styling) and separate `.srt` subtitle export.

5. **Interactive Video Timeline & In/Out Trimming:**
   - Drag handles to adjust clip start/end timestamps in real-time.
   - "Restore AI Boundaries" button to revert manual tweaks back to model suggestions.
   - Editable hook titles, viral score badges, and rationale summaries explaining why each clip was selected.

6. **Hardware-Accelerated Export Engine:**
   - Automatically probes and utilizes **NVIDIA NVENC** (`h264_nvenc`), **Intel QuickSync** (`h264_qsv`), or **AMD AMF** (`h264_amf`).
   - Seamless transparent fallback to multi-threaded CPU software encoding (`libx264`) if hardware encoder fails or is unavailable.
   - Post-export integrity checks verifying file size and duration consistency.

7. **Robust Project Persistence:**
   - SQLite relational database for atomic transactions and job state.
   - Human-readable versioned `.clipx` / `project.json` project manifest.
   - Missing media relinking workflow.

---

## 🏗️ Architecture

```
                                  +---------------------------------------+
                                  |     Desktop UI (src/App.UI)           |
                                  |     - Electron + Windows 11 Fluent    |
                                  |     - Video Player & Timeline Scrubber|
                                  |     - Clip Review Deck & Subtitle Prew|
                                  +-------------------+-------------------+
                                                      | Local HTTP / IPC
                                                      v
+-----------------------------------------------------+-----------------------------------------------------+
|                              Python Background Worker (src/App.Worker)                                    |
|                                                                                                           |
|  +--------------------+   +-----------------------+   +----------------------+   +---------------------+  |
|  |    Media Probe     |   |    Audio Extractor    |   |    Faster-Whisper    |   |     AI Service      |  |
|  |  (ffprobe / ffmpeg)|   |  (16kHz mono PCM WAV) |   | (CTranslate2 Engine) |   |  (Handoff & Parser) |  |
|  +--------------------+   +-----------------------+   +----------------------+   +---------------------+  |
|                                                                                                           |
|  +--------------------+   +-----------------------+   +----------------------+   +---------------------+  |
|  |  Video Processor   |   |   Subtitle Generator  |   |    Project Manager   |   | Hardware Accel Probe|  |
|  |  (FFmpeg Trimmer)  |   |    (Karaoke ASS/SRT)  |   |   (SQLite + .clipx)  |   | (NVENC/QSV/AMF/CPU) |  |
|  +--------------------+   +-----------------------+   +----------------------+   +---------------------+  |
+-----------------------------------------------------------------------------------------------------------+
```

---

## 📁 Repository Structure

```
Clipxton/
├── bin/
│   └── ffmpeg/               # Bundled FFmpeg & FFprobe binaries
├── docs/
│   ├── TECHNICAL_PRD.md      # Comprehensive Technical PRD & Architecture Specification
│   ├── API_SCHEMA.md         # Data contracts & JSON schemas for transcripts and clips
│   └── UI_REDESIGN_STYLE_GUIDE.md # UI Redesign Architecture, Design Tokens & Style Guide
├── projects/                 # SQLite database & saved .clipx project manifests
├── src/
│   ├── App.Core/             # Shared data models, prompt templates & subtitle presets
│   │   ├── models.py         # Pydantic data models & validation logic
│   │   ├── prompt_templates.json # Versioned genre templates (General, Comedy, Inspiring, etc.)
│   │   └── caption_presets.json  # Subtitle styling presets
│   ├── App.Worker/           # Python worker backend service
│   │   ├── media_probe.py    # FFprobe stream inspector & duration validator
│   │   ├── audio_extractor.py# 16kHz mono WAV extractor
│   │   ├── transcription.py  # Faster-Whisper ASR & diarization heuristics
│   │   ├── ai_service.py     # Prompt packet builder, JSON validator & cloud adapters
│   │   ├── video_processor.py# Aspect reframing, ASS karaoke burn-in, NVENC/QSV export
│   │   ├── project_manager.py# SQLite DB transactions & manifest persistence
│   │   └── worker_server.py  # Local REST server on port 8765
│   └── App.UI/               # Windows Desktop UI (Redesigned Minimalist Dark Theme)
│       ├── main.js           # Electron main process & native dialogs
│       ├── preload.js        # Context bridge IPC bindings
│       ├── index.html        # Card-based multi-view UI with persistent bottom bar
│       ├── styles.css        # Neon blue-violet & dark navy stylesheet
│       ├── renderer.js       # Front-end UI controller & timeline engine
│       ├── test_ui_structure.js # UI structural & DOM contract verification test
│       └── package.json      # Electron project dependencies
├── tests/
│   ├── unit/                 # Unit test suite for models, persistence & validation
│   └── integration/          # Full end-to-end integration test with synthetic media
├── tools/
│   ├── download_ffmpeg.ps1   # Automatic FFmpeg downloader script
│   └── setup_env.ps1         # Full environment installer
├── run.ps1                   # One-click PowerShell launch script
└── start.bat                 # One-click Windows Batch launch script
```

---

## 🚀 Quick Start Guide

### Prerequisites
- Windows 10 or 11 (64-bit)
- Python 3.10 or higher
- Node.js 18+ (tested with Node 24)

### One-Click Launch
Run the launcher script:
```powershell
.\run.ps1
```
or double-click:
```cmd
start.bat
```
The launcher will automatically:
1. Verify or set up the Python virtual environment (`.venv`).
2. Verify or download bundled FFmpeg essentials.
3. Start the background processing worker.
4. Open the AI Clipper desktop application window.

---

## 🧪 Running the Test Suite

The test suite validates data schemas, timestamp math, overlap deduplication, SQLite persistence, subtitle generation, and real video rendering.

Run all tests:
```powershell
.\.venv\Scripts\pytest.exe -v
```

Unit tests:
```powershell
.\.venv\Scripts\pytest.exe tests\unit\test_core_and_worker.py -v
```

Full end-to-end integration test (creates synthetic video, tests metadata probing, audio extraction, and 9:16 export with subtitles):
```powershell
.\.venv\Scripts\pytest.exe tests\integration\test_full_pipeline.py -v
```

UI structure, layout contract & syntax tests:
```powershell
cd src\App.UI
npm test
```

---

## 📜 License & Acknowledgments

- **FFmpeg**: Built under LGPL/GPL (www.gyan.dev).
- **Faster-Whisper**: Apache-2.0 license.
- **CTranslate2**: MIT license.
- **SQLite**: Public Domain.

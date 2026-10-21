# Document Control

- **Title:** AI Video Clipper – Technical Product Requirements Document  
- **Status:** Draft (Version 0.1)  
- **Version:** 0.1 (2026-10-21)  
- **Creation Date:** 2026-10-21  
- **Scope:** Define the architecture, features, and implementation plan for a Windows desktop app that converts long-form videos into AI-selected short clips with subtitles.  
- **Intended Audience:** Software developers, architects, QA engineers, and stakeholders involved in building the AI clipper application.

# Executive Technical Summary

This application is a **native Windows desktop** tool that helps content creators cut long videos into shareable short clips (e.g. YouTube Shorts, TikTok). The main workflow is: import video → extract audio → transcribe with timestamps → run AI analysis to suggest clip segments → allow user to review/edit clips → configure aspect ratio and subtitles → export multiple short videos. We recommend a **modular architecture**: a C#/WinUI3 front-end for UI/UX (native look & feel) and a background processing service (e.g. Python or cross-platform worker) for heavy tasks (transcription, FFmpeg processing). AI prompts and clip selection use cloud LLMs (OpenAI/Gemini/Claude) via a provider interface; all video/audio processing (encoding, cutting, subtitle rendering) is done locally with FFmpeg. The data flow is: UI → job queue → worker → status back to UI.

**Key architecture decisions:** A WinUI3/.NET 7 desktop UI (MS Windows 10+ support) with XAML for interface. A separate worker process (Python 3.10+ using whisperX/faster-whisper for transcription, FFmpeg for media) communicates with the UI through a local API or IPC. We will use a robust plugin/package system: e.g. bundling FFmpeg executables, managing Python venv or wheels as dependencies. Project data and transcripts are stored in SQLite and JSON project files. AI providers are abstracted so the user can choose any (GPT-4, Gemini, Claude, etc.) with default prompt templates. 

**Largest unresolved risks:** Dependency management on Windows (ensuring correct FFmpeg binary and GPU drivers). Handling AI output schema strictly (must validate JSON from models). GPU acceleration variability (different Intel/NVIDIA/AMD support). We will mitigate via pre-flight capability checks and fallbacks (see Sec.15). 

# Product Goals and Non-Goals

- **Goals (MVP):** 
  1. Import local video files (common codecs/containers).  
  2. Transcribe speech with time-aligned captions (support English initially, extend later).  
  3. Use AI to suggest 5–10 short clips (start/end times, hook titles, rationale).  
  4. Display clips in UI with video preview and editable in/out.  
  5. Allow exporting clips with correct aspect ratio and optional burned-in subtitles.  
  6. Maintain project file with source video reference, transcripts, clip metadata, exports.  
  7. Provide simple settings for AI model/provider and default clip parameters.  

- **Later-phase features (non-MVP):** 
  - Multi-language transcription and UI.  
  - On-device LLM support.  
  - More advanced video analysis (scene change detection, audio peaks).  
  - Collaborative cloud features or team projects.  

- **Non-Goals:** 
  - Real-time live clipping from camera; only post-production from files.  
  - Complex timeline editing (no multi-track editing beyond in/out trimming).  
  - Built-in multi-user or server/cloud hosting (single-user desktop app).  
  - Generating new content beyond selection of existing content.  

- **Scope Constraints:** Use only bundled or downloadable open tools (FFmpeg, Python libs, .NET); confirm licenses. AI prompts and usage may incur API costs. All media processing must handle large files robustly (with progress, cancellation).

# Product Requirements

## User Personas

- **Content Creator / Influencer:** Has long video recordings (talk shows, lectures, podcasts, game streams) and wants quick highlight reel clips. Not highly technical; prefers simple UI and helpful defaults.  
- **Video Editor:** Wants fine control but also saves time using AI suggestions. Will fine-tune clip boundaries and subtitles.  

## Primary Workflows

1. **New Project:** User creates a project and imports a video file.  
2. **Transcription:** The app extracts audio and transcribes it with timestamps.  
3. **AI Analysis:** The transcript and optional metadata (e.g. audio loudness peaks) are sent to an AI model to suggest 5–10 clip segments with hooks.  
4. **Review Clips:** The user sees suggested clips in a list/timeline, can preview each, adjust start/end, edit generated hook text, or accept/reject.  
5. **Export Setup:** The user chooses output aspect ratio (vertical 9:16, square 1:1, etc.), subtitle style options, and output directory.  
6. **Export Clips:** The app processes and exports the selected clips as separate video files (e.g. MP4), embedding burned-in subtitles.  
7. **Save State:** All intermediate data (transcript, clip definitions) and outputs are saved in the project.

Throughout, users can access a **Settings** panel (choose AI provider, set default number of clips, API keys) and a **Dependencies/Setup** tab (download/check necessary tools like FFmpeg, Python libs). A **Test/Initialize** button verifies that all dependencies (FFmpeg executables, GPU support, Python runtime) are installed and ready before processing. 

## Functional Requirements

Each requirement is labeled FR-XXX.

- **FR-001: Project Management**  
  - *Description:* Create/open projects, load/save project files (.json or similar).  
  - *Rationale:* Users need to manage multiple videos and return to work later.  
  - *Priority:* P0  
  - *Dependencies:* Storage (Sec.16)  
  - *Acceptance:* New project dialog, Open existing project, automatic save on exit.  

- **FR-002: Media Import & Metadata**  
  - *Description:* Allow user to import local video files (e.g. .mp4, .mov) and read media metadata. If needed, probe with ffprobe.  
  - *Priority:* P0  
  - *Dependencies:* FFmpeg/ffprobe (Sec.3.C, 9.)  
  - *Acceptance:* User selects a file; UI shows duration, resolution, codec. Unsupported or corrupted formats produce error message (Err-001).  

- **FR-003: Audio Extraction**  
  - *Description:* Extract audio track from video using FFmpeg without re-encoding if possible.  
  - *Priority:* P0  
  - *Dependencies:* FFmpeg, Media import (FR-002)  
  - *Acceptance:* FFmpeg command runs, producing audio file (e.g. .wav or .flac). Report progress.  

- **FR-004: Speech Transcription**  
  - *Description:* Perform speech-to-text on the audio file, producing time-aligned transcript.  
  - *Rationale:* Needed for content analysis and subtitles.  
  - *Priority:* P0  
  - *Dependencies:* Transcription engine (Sec.3.D, 10.), language selection.  
  - *Acceptance:* Generate transcript with word timestamps (resolution >= 100ms). Support at least English. Provide progress UI. If fails, show Err-002 (transcription failure).  

- **FR-005: AI Clip Selection**  
  - *Description:* Send transcript and analysis to an AI model to generate a list of candidate clips. The output is strict JSON with clip IDs, start/end times, title (hook), rationale, optional score/tags.  
  - *Rationale:* Automate selection of engaging segments.  
  - *Priority:* P0  
  - *Dependencies:* AI provider (Sec.3.E, 11.), Prompt templates (12)  
  - *Acceptance:* The AI returns valid JSON matching schema (Sec.11) with at least N candidates (configurable). Invalid output triggers a retry (max 2 attempts) and, on persistent failure, Err-003 (AI error).  

- **FR-006: Clip Preview and Editing**  
  - *Description:* Display suggested clips in a list and a video preview panel. Allow user to play the segment, adjust start/end handles, edit title text, accept or delete suggestion. Provide “Restore AI suggestion” option.  
  - *Priority:* P0  
  - *Dependencies:* Video playback (Sec.13), UI framework  
  - *Acceptance:* User can scrub timeline, drag boundaries, and see updated duration. Clips have distinct IDs. UI remains responsive (non-blocking). Edits update in project data.  

- **FR-007: Subtitle Generation**  
  - *Description:* Convert the transcript (or relevant portion) into subtitles for each clip. Support subtitle formatting (line length, safe margins). Subtitle text uses transcript segments overlapping each clip.  
  - *Priority:* P1  
  - *Dependencies:* Transcript (FR-004), media engine for burn-in (FFmpeg drawtext)  
  - *Acceptance:* Burned-in subtitles appear legibly in exports. Option to export separate SRT file.  

- **FR-008: Aspect Ratio & Encoding**  
  - *Description:* Allow selection of output aspect ratio (vertical, square, widescreen) and resolution (e.g. 1080x1920, 720x1280). On export, apply cropping, padding, or scaling with FFmpeg filters. Support GPU acceleration for encoding (NVENC/QSV/AMF if available).  
  - *Priority:* P0  
  - *Dependencies:* FFmpeg with HW accel (Sec.3.C, 15)  
  - *Acceptance:* User can choose 9:16, 1:1, etc. Exported clips match desired dimensions. If GPU accel is unavailable for chosen codec, automatically fallback and notify (e.g. “Using CPU encoder”).  

- **FR-009: Export Clips**  
  - *Description:* Render and save each accepted clip as an output file. File naming should incorporate original name + clip ID (e.g. `video1_clip1.mp4`). Handle existing files (prompt to overwrite or auto-rename).  
  - *Priority:* P0  
  - *Dependencies:* Media engine, file I/O  
  - *Acceptance:* All clips export without corruption. If a clip export fails (Err-004), report error but allow retry of that clip.  

- **FR-010: Project Persistence**  
  - *Description:* Save the project state (media file path, transcripts, clip definitions, history) to disk. Use JSON or SQLite to persist metadata. Autosave periodically and on key actions.  
  - *Priority:* P0  
  - *Dependencies:* Storage (Sec.3.F, 16)  
  - *Acceptance:* On restart, project data restores accurately. Prevent partial writes with atomic save. Old projects remain compatible across versions.  

- **FR-011: Settings and Configuration**  
  - *Description:* Provide a Settings UI for global preferences (AI provider API keys, default model, default number/duration of clips, subtitle style, GPU preference, concurrency limit). Save settings to user config.  
  - *Priority:* P1  
  - *Dependencies:* UI, storage (settings file)  
  - *Acceptance:* Settings are modifiable and persist between launches. Have sensible defaults. UI warns if API key missing.  

- **FR-012: Dependency Management**  
  - *Description:* On first run or via a “Dependencies” tab, assist user to install or verify required tools (FFmpeg, Python runtime & libs, AI keys). Show download progress and checksums.  
  - *Priority:* P1  
  - *Dependencies:* Installer logic (Sec.3.G)  
  - *Acceptance:* Missing FFmpeg triggers a prompt to download official FFmpeg build. After install, show “Ready”. If download fails, allow retry.  

- **FR-013: Logging and Diagnostics**  
  - *Description:* Write structured logs for major operations (import, transcribe, AI call, export). Provide an “Export Logs” function.  
  - *Priority:* P2  
  - *Dependencies:* Logging framework  
  - *Acceptance:* Logs capture errors with context (timestamps, error codes). Sensitive info (API keys) omitted. Logs can be copied or saved for support.  

- **FR-014: Help & Feedback**  
  - *Description:* Include basic help tooltips or a help section. Allow user to report issues (opens log folder or email link).  
  - *Priority:* P2  
  - *Dependencies:* UI design  
  - *Acceptance:* Help content available via a “?” icon.  

- **Assumptions & Open Questions:**  
  - *Model Choice:* We assume the AI model (e.g. GPT-4) can handle the transcript size (we may chunk or summarize if needed).  
  - *Privacy:* By default, transcripts are sent to the cloud API along with video metadata (local path). If local LLM is unavailable, clarify data privacy (Sec.20).  
  - *Unresolved:* Exact transcript schema (time unit, format) and how to handle very long videos (will probably limit to a certain duration or split into parts for transcription).  

# System Architecture

High-level architecture:
- **UI Process:** WinUI3 (.NET 7+) front-end. Renders UI, accepts user input, orchestrates jobs, manages settings.  
- **Worker Process:** Background service (Python 3.10+ or compiled with PyInstaller) that executes heavy tasks (FFmpeg commands, Whisper transcription).  
- **Inter-Process Communication:** UI communicates with worker via local HTTP (REST API) or IPC (e.g. ZeroMQ or named pipes). We define a job API with JSON messages (submit job, get status, cancel).  
- **Media Engine:** FFmpeg (bundled CLI) invoked by the worker for audio extraction, video cutting, subtitle burn, encoding.  
- **Transcription:** Whisper-family models. Primary: Faster-Whisper (using CTranslate2 for GPU/CPU). Fallback: whisper.cpp (C++ binary, supports CUDA/OpenVINO/ROCm acceleration).  
- **AI Provider Adapters:** Abstract interface in UI to call OpenAI/GPT, Google Gemini, Anthropic Claude, etc. Each adapter handles HTTP requests, rate limiting, and JSON validation.  
- **Storage:** Use SQLite database (local file) for complex data (e.g. transcripts, clip list, logs) and JSON for project config. Media files (video/audio) remain as external files.  
- **Dependency Manager:** On startup or on demand, check for FFmpeg binaries and required Python libraries (Whisper). Download if missing.  
- **Error Handling:** Each subsystem defines error codes; UI centralizes error display.  

```mermaid
flowchart LR
  subgraph UI["Desktop UI (WinUI)"]
    A[Main Window]
    B[Settings Window]
    C[Dependency Tab]
  end
  subgraph Worker["Background Process (Python)"]
    D[Transcription Module]
    E[FFmpeg Module]
    F[AI Client Adapter]
    G[Job Queue]
    H[Database (SQLite)]
  end
  A -->|Submit Job| G
  G --> D & E
  D --> H[Transcript DB]
  E --> H[Clip DB]
  A --> B
  A --> C
  B --> F
  F -->|API call| A
  style UI fill:#f9f,stroke:#333,stroke-width:2px
  style Worker fill:#ff9,stroke:#333,stroke-width:2px
```

In this architecture, the **UI** handles user interactions and delegates tasks to the **Worker**. For example, when the user triggers transcription, the UI puts a “transcribe” job on the queue; the Worker picks it up, runs Faster-Whisper, and writes results to the SQLite transcript table. The UI periodically polls job status and displays progress. After transcription, the UI initiates an AI "clip selection" job: it collects the transcript text and sends it to the AI provider (via a provider adapter), enforcing a JSON schema on the response (see Sec.11). Once clips are finalized, the UI sends “export” jobs to cut video via FFmpeg. Components like FFmpeg calls and model inference run in the Worker to keep the UI responsive (using async or multithreading in UI).

**External Dependencies:** Internet access (for AI API calls and maybe prompt updates) and GPU drivers (for hardware acceleration). All large media processing is local.  

**Failure Isolation:** A failure in the Worker (e.g. FFmpeg crash) should not crash the UI. We will implement a restart/recovery mechanism and save intermediate data. The UI/Worker boundary is a trust/perimeter: the Worker runs local code and doesn’t send media to the cloud unless through the AI provider intentionally.

# Recommended Technology Stack

| Subsystem               | Selected Technology         | Purpose                                       | Rationale / Advantages                                                | Alternatives            | Limitations / Notes                                           | Status           |
|-------------------------|-----------------------------|-----------------------------------------------|----------------------------------------------------------------------|-------------------------|---------------------------------------------------------------|------------------|
| **Desktop UI**          | WinUI 3 (.NET 7, C#)        | Native Windows GUI                            | Official MS framework for modern Win32 apps; Fluent controls; integrates with Visual Studio; single deployment for Windows 10/11. | Tauri 2 (Rust+React), Electron, Python Qt | WinUI apps require Windows 10+; developer learning curve for XAML. Good performance and integration. | Confirmed (WinUI) |
| **UI Language**         | C# (.NET 7+)                | Application logic, bindings                   | .NET has mature ecosystem, easy WinUI integration.                 | C++/WinRT, Python with WPF (via PySide) | .NET runtime required (we bundle Windows App SDK).          | Confirmed        |
| **UI Framework**        | XAML + WinUI controls       | UI design (buttons, layout, data binding)     | Declarative UI markup; supports MVVM pattern; good tooling.       | React/HTML (Tauri/Electron), Qt/QML | XAML skill required; only on Windows.                        | Confirmed        |
| **Background Worker**   | Python 3.10+                | Media and ML processing tasks                 | Rich ML libraries (Faster-Whisper, WhisperX); easy FFmpeg subprocess calls; cross-platform. | .NET (C#) with ML libraries (TorchSharp)? Rust? | Requires bundling Python runtime (e.g. via PyInstaller).    | Proposed         |
| **Inter-Process Comm.** | gRPC / REST (local HTTP)    | UI–Worker communication (jobs/results)        | Language-agnostic RPC; JSON over HTTP; many libraries available.   | Named pipes, ZeroMQ, sockets | Need to handle failures/retries.                           | Proposed         |
| **Media Engine**        | FFmpeg (external binary)    | Video/audio demuxing, cutting, encoding       | Industry-standard; supports most codecs; hardware accel. | OpenCV (video only), GStreamer | Must bundle right FFmpeg build; hardware accel availability varies. | Confirmed        |
| **Transcription**       | faster-whisper + whisper.cpp | Speech-to-text (GPU/CPU)                    | faster-whisper (CTranslate2) can be 4× faster than OpenAI Whisper. whisper.cpp is self-contained C++ binary for CPU (and GPU with CUDA/ROCm). | OpenAI Whisper (Python), Azure Speech (cloud) | GPU required for best performance; whisper.cpp needs build.  | Confirmed        |
| **AI Provider**         | Provider abstraction        | LLM calls (GPT, Gemini, Claude, etc.)         | Abstract interface allows switching providers; each provider adapter handles API. | Hard-code one provider | Must handle rate limits, API keys.                        | Confirmed (abstract) |
| **Prompt Templates**    | JSON-based templates        | Structured prompts with variables             | Maintainable prompts; support multiple genres/styles.            | Hard-coded strings       | Templates must be updated with model changes.                | Confirmed (structured) |
| **Project Storage**     | SQLite + JSON files         | Persistent project state                      | SQLite (lightweight, supports relations); JSON for simple configs. | Only JSON, only DB (local) | SQLite is public domain (permissive); bundling license is fine. | Proposed        |
| **Dependency Installer**| In-app updater / MSIX       | Install FFmpeg, Python libs, updates          | WinUI and .NET can use MSIX or a custom installer. Tauri would use NSIS/WiX. | Manual instructions      | Must comply with licenses; small bundles if possible.     | Proposed        |
| **Logging**             | Structured log (e.g. Serilog)| Diagnostics, error reporting                  | Logging to file/console with levels; useful for support.         | Custom logs             | No sensitive data.                                          | Proposed        |
| **Packaging/Updates**   | MSIX installer / auto-update| Application deployment and upgrade           | MSIX provides easy install/uninstall on Windows; supports auto-update. | Squirrel, Inno Setup     | Testing for update failure recovery needed.                | Proposed        |

Notes: Each technology choice is supported by current documentation. WinUI 3 is explicitly recommended by Microsoft for new Windows apps. Tauri is an alternative that builds small cross-platform apps, but since our target is Windows and we want native look and feel, WinUI is preferred. Python is chosen for the worker because of mature ML libraries (Faster-Whisper, WhisperX); an alternative would be writing everything in C# (calling TorchSharp), but that requires heavy bundling. SQLite is public domain and safe for bundling; no conflicts with our MIT/Apache-2.0 licensing.

# Repository and Module Structure

A proposed folder layout (for a Git repository) with responsibilities:

```
/src
  /App.UI             # WinUI C# project (XAML UI, view models, settings)
  /App.Worker         # Python scripts or compiled exe (transcription, FFmpeg jobs)
  /App.Core           # Shared definitions (data contracts, schema) if using gRPC
  /Assets             # Icons, logos, splash screens
/tests
  /unit              # Unit tests (C# and Python)
  /integration       # Integration tests (transcription, export pipeline)
/docs
  TECHNICAL_PRD.md    # This document
  API_SCHEMA.md       # JSON schemas for AI output, transcripts
  README.md
/tools
  download_ffmpeg.ps1 # Script to fetch FFmpeg builds
  setup_env.ps1       # Script to setup Python virtualenv, etc.
/projects
  # (user-created project files saved here or default user directory)
.gitignore
LICENSE
```

- **App.UI (C# WinUI):** Contains XAML pages, code-behind, view models, and UI logic. It references App.Core for shared DTOs. Handles navigation, settings, and displays results.
- **App.Worker (Python):** Contains the job orchestrator, transcription module (using Faster-Whisper/Whisper.cpp), FFmpeg wrapper, and AI service client. Exposes an HTTP or IPC interface (could use Flask or FastAPI for HTTP). It reads project state (audio file paths) and updates SQLite or JSON.
- **App.Core:** (Optional) Shared .proto (if using gRPC) or JSON schema definitions for inter-process messages (e.g. Clip data structure, job status).
- **Assets:** UI icons, images (like placeholder thumbnails), installer resources.
- **Tests:** C# unit tests (for UI logic), Python tests (for transcription accuracy with known audio clips, for provider responses, for FFmpeg processing on small sample videos).
- **Tools:** Auxiliary scripts to bootstrap environment and verify dependencies.
- **docs/TECHNICAL_PRD.md:** This spec (kept under version control).
- **API_SCHEMA.md:** Define JSON schemas for clip-selection output and transcript (see Sec.10/11).
- **projects:** Default directory for user project files if needed (or we can use My Documents).

Separation of concerns: UI code should not contain heavy processing logic. All video/audio manipulation is done in the Worker. Shared code (data models) is in Core to avoid duplication. Python worker can be bundled as a single executable (PyInstaller) or shipped with a Python installer.

# Core Processing Pipeline

The pipeline stages for processing a video project are:

1. **Media Import:** User imports a video file. The system validates format/codec and reads metadata (duration, resolution).
2. **Audio Extraction:** FFmpeg demuxes audio track to a file (e.g. .wav).  
3. **Transcription:** The audio file is passed to the Speech-to-Text backend. The output is a transcript with word-level timestamps (Sec.10).  
4. **Transcript Normalization:** Timestamps normalized to seconds (or milliseconds). Punctuation/capitalization cleaned.  
5. **(Optional Analysis):** The system may analyze audio levels (for spikes) or detect scene cuts for additional signals, but this is advanced (future).  
6. **AI Clip Selection:** The normalized transcript is sent to the AI with a prompt template describing selection criteria (Sec.11). The AI returns a list of candidate clips (JSON).  
7. **Validation of AI Output:** The app verifies each returned clip (ensuring valid timestamps, no duplicates, within video duration). Invalid suggestions are discarded or trigger a retry.  
8. **Clip Preparation:** For each accepted clip, the system notes start/end times. No editing yet.  
9. **Subtitle Generation:** Clip-relative subtitles are generated by extracting segments of the transcript that fall within the clip’s times (shift times to clip-relative 0).  
10. **Aspect-Ratio Conversion:** The video frames may need to be cropped or padded to match target aspect ratio. (Alternatively, scale first and pad black bars.)  
11. **Encoding:** Using FFmpeg (with the chosen encoder: e.g. libx264 or NVENC), the clip is encoded. Burned-in subtitles are applied using `drawtext` or similar.  
12. **Output Verification:** After encoding, verify that the output file’s duration and resolution match the request. 
13. **Project Persistence:** After each stage, update the project file/database (transcript saved, clip list saved, export outputs logged).

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Worker
    participant FFmpeg
    participant Whisper
    participant AI
    User->>UI: Create/Open Project
    UI->>UI: Load media (probe metadata)
    User->>UI: Import Video (File chooser)
    UI->>Worker: Job: Extract audio
    Worker->>FFmpeg: ffmpeg -i input.mp4 -vn audio.wav
    FFmpeg-->>Worker: returns audio.wav
    Worker-->>UI: Status(Update: "Audio extracted")
    UI->>Worker: Job: Transcribe audio
    Worker->>Whisper: transcribe(audio.wav)
    Whisper-->>Worker: returns transcript.json
    Worker-->>UI: Transcript available
    UI->>AI: Send transcript text + prompt
    AI-->>UI: JSON (clips list)
    UI->>UI: Show clip suggestions
    User->>UI: Review/Edit clips
    UI->>Worker: Job: Cut clips & encode
    loop Clip i
      Worker->>FFmpeg: ffmpeg -i input.mp4 -ss start_i -to end_i -vf scale/pad,subtitles ... clip_i.mp4
      FFmpeg-->>Worker: clip_i.mp4
      Worker-->>UI: Status(Update: "Clip i done")
    end
    UI->>UI: Save project (transcript, clips, outputs)
    UI->>User: Display success
```

Concurrent Operations: Clips can be cut in parallel if hardware permits (we set a concurrency limit in settings). However, overlapping FFmpeg jobs may saturate disk I/O or GPU. We will manage a small pool of workers (threads/processes) to handle multiple clip exports.

# Media-Import Specification

- **Supported Formats:** Initially target common formats (MP4 with H.264, MOV, MKV). Rely on FFmpeg’s codec support. If an input uses an unusual codec/container, FFmpeg will fail and UI shows an error.  
- **Metadata Collected:** Duration, resolution, frame rate, audio sample rate, codec names. Use `ffprobe` via the worker for accuracy. Display this metadata in the project properties.  
- **Stream Validation:** Check for presence of at least one video and one audio stream. If audio is missing, error FR-E101. If multiple audio streams, use the first by default or let user choose (future). If video missing, cannot proceed (no clips possible).  
- **Corrupt Input:** If FFmpeg can’t read the file (return code non-zero), present an error (Err-005) and log it. Do not crash.  
- **Duration/File Size Limits:** Warn if file is very large (>2 hours or >4GB), as processing may be slow or memory-heavy. No hard limit, but allow user to split externally if needed.  
- **Temporary Files:** Store intermediate audio and smaller preview files in a temp cache (e.g. `%APPDATA%/App/tmp`), delete on project close or when cleaning.  
- **Paths & Unicode:** Support Unicode file paths and very long paths by using Unicode APIs and prefixes (Windows). All file I/O operations should be resilient to spaces and unicode. Use `Path.GetFullPath` in .NET and prefix with `r` in Python subprocess calls as needed.

# Transcription Specification

- **Backend Selection:** Use **faster-whisper** (CTranslate2) as primary backend. It supports GPU (via CUDA cuBLAS) and CPU (with multithreading). For machines without CUDA GPUs, fallback to `whisper.cpp` (ggml) which can use CPU, OpenVINO (Intel GPU), or AMD ROCm (AMD GPU). Both implement OpenAI’s Whisper models.  
- **Models:** Provide options (e.g. `tiny.en`, `base.en`, `small.en`, up to `large-v2.en`). Default to `base.en` for balance. Allow user choice in Settings. Larger models give better accuracy but use more memory/time.  
- **Language:** Auto-detect or default to English. We require transcripts to be in a single language per project. Could auto-detect if needed. For simplicity, support only one language at a time.  
- **Timestamps:** Whisper outputs word-level or segment-level timestamps. We will use segment start/end at least to define clip boundaries. Optionally, if available, include word-level timestamps for subtitles (Sec.10).  
- **Precision:** Timestamps in seconds with millisecond precision. E.g. `00:01:23.456`.  
- **Normalization:** Convert any internal format (frames or tokens) to real time by dividing by audio sample rate (e.g. 16000 Hz) if needed.  
- **Speaker Diarization:** Not supported in MVP. All speech treated as one speaker.  
- **Transcript Format:** JSON with fields: `language`, `segments` (each with `start`, `end`, `text`, optional `words` list with individual word timings). An example (simplified):

  ```json
  {
    "language": "en",
    "segments": [
      {"start": 0.00, "end": 5.12, "text": "Welcome to the show.", "words": [
          {"word": "Welcome", "start": 0.00, "end": 0.70},
          {"word": "to", "start": 0.70, "end": 0.85},
          {"word": "the", "start": 0.85, "end": 0.95},
          {"word": "show.", "start": 0.95, "end": 5.12}
      ]},
      ...
    ]
  }
  ```
- **Model Loading:** Cache models locally to avoid repeated downloads. Allow 8-bit quantization if CPU memory is limited (faster-whisper supports it).  
- **GPU/CPU:** Check for CUDA (NVIDIA) on start; if present, use it. Else check for other (OpenVINO/ROCm as per whisper.cpp). If none, run on CPU (with OpenBLAS threading).  
- **Progress Reporting:** Report percent completion (e.g. by dividing number of processed audio samples by total). Keep UI updated (Sec.17).  
- **Errors:** Common issues: out-of-memory (report Err-002), model not found (download model or prompt user to select smaller model).  
- **Example Transcript Schema:**  

  ```json
  {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "title": "Transcript",
    "type": "object",
    "properties": {
      "language": {"type": "string"},
      "segments": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "start": {"type": "number"},
            "end": {"type": "number"},
            "text": {"type": "string"},
            "words": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "word": {"type": "string"},
                  "start": {"type": "number"},
                  "end": {"type": "number"}
                },
                "required": ["word", "start", "end"]
              }
            }
          },
          "required": ["start", "end", "text"]
        }
      }
    },
    "required": ["language", "segments"]
  }
  ```
  This schema is used internally for consistency. 

# AI Clip-Selection Specification

The AI receives a JSON object derived from the transcript (e.g. just the full text or trimmed by segments) and a prompt template. It must output JSON with the following fields per clip:

- **Clip ID:** unique identifier (string or number).  
- **Start:** timestamp (in seconds, float) of clip start relative to original video.  
- **End:** timestamp of clip end. Must be > start and within video duration.  
- **Title/Hook:** short phrase summarizing clip (to draw viewers).  
- **Rationale:** brief explanation why this clip is engaging.  
- **Tags (optional):** e.g. “humor”, “tip”, “story”.  
- **Score (optional):** e.g. 0–1 engagement score (document it as AI’s estimate).  

Example valid output snippet:

```json
{
  "clips": [
    {
      "id": 1,
      "start": 23.5,
      "end": 45.0,
      "title": "Incredible tip for better sleep",
      "rationale": "This segment introduces a surprising technique, making it self-contained and catchy.",
      "tags": ["insight"],
      "score": 0.87
    },
    ...
  ]
}
```

**Selection Criteria (configurable):**  
We will include guidelines in the prompt to pick clips that have (any combination of): a strong opening hook, a complete thought/story, humor or surprise, emotional/high-impact content, or practical insight. The user can choose a category (e.g. Comedy, Serious) that loads a different prompt template (Sec.12).

**JSON Schema:** The application enforces a strict schema on the AI output to avoid broken JSON. For example:

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ClipSuggestion",
  "type": "object",
  "properties": {
    "clips": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {"type": ["string","integer"]},
          "start": {"type": "number"},
          "end": {"type": "number"},
          "title": {"type": "string"},
          "rationale": {"type": "string"},
          "tags": {"type": "array", "items": {"type": "string"}},
          "score": {"type": "number"}
        },
        "required": ["id", "start", "end", "title", "rationale"]
      }
    }
  },
  "required": ["clips"]
}
```

**Validation Rules:** After receiving AI response, validate:  
- All required fields present (id, start, end, title, rationale).  
- No extra fields outside this schema (otherwise ignore them).  
- Timestamps within [0, video_duration]; start < end.  
- No negative or NaN values.  
- Clip durations > 0.5s (shorter clips auto-merged or discarded).  
- No duplicate IDs; we will reassign a unique ID internally if needed.  
- If clips overlap excessively (>50%), accept only one (AI may be biased to long suggestions).  
- If fewer candidates than requested (e.g. API returned 5 but user asked for 10), we either rerun AI (optional) or warn user (FR-005 failure).  

If validation fails for a clip, that clip is dropped. If *all* clips are invalid, we retry the AI call once with a different random seed or a note to fix output formatting. If still invalid, show an error and allow user to proceed manually.

**Retry/Correction Policy:** We will not blindly trust AI. On failure or hallucinated times, the system will log it (Err-006) and ask user to regenerate. The user can edit transcripts or clip parameters.

# Prompt-Template System

- **Template Format:** JSON or Markdown with placeholders (e.g. Mustache or f-string style). Each template includes instructions to output JSON only. We will version templates (v1, v2) so updates don’t break older prompts.  
- **Default Templates:** For each genre (e.g. “General”, “Comedy”, “Inspiring”, “Tutorial”), write a default prompt that specifies: consider transcript segments, pick the top X highlights, format response strictly as JSON, etc. Example instructions:  
  > *“Analyze the following transcript and propose 10 short clips. Each clip should be a compelling snippet: it must have an engaging opening line and be understandable on its own. Output as JSON with fields: id, start, end, title, rationale.”*  
- **Genre-specific Adjustments:** In Settings or New Project, user picks a style (Comedy, Serious, etc.). Each loads a different instruction (e.g. Comedy prompt mentions humor, narrative payoff; Serious prompt focuses on insights or facts).  
- **Advanced Editing:** Users can review and customize the prompt before sending. The UI will show the prompt text in a dialog (optional).  
- **Structured Output Enforcement:** We rely on the function-calling style in the API or explicit “You must output JSON” instructions. For OpenAI-style: we could define a “clip_suggestion” function with a schema, using [function calling] or [json_schema in chat completion]. We will ensure `strict: true` to enforce format.  
- **Length Management:** For very long transcripts, we may need to chunk or summarize to fit model token limits. We can include only the middle/highlights if too large, or reject large inputs. (Proposed: transcripts longer than ~30k chars trigger an upfront error or summarization step.)  
- **Variables:** The template may include variables like `{{num_clips}}`, `{{tone}}`.  
- **Validation & Fallback:** If AI returns something non-JSON (e.g. “Sure, here are clips: ...” with text), or it violates schema, the app will attempt to extract JSON from it (simple regex) and re-validate. If not salvageable, retry with a warning note in the prompt (e.g. “ONLY output JSON now.”).

# Clip-Editing and Preview Requirements

- **Clip List:** The UI shows a list or timeline of suggested clips (with their title/hook and duration). Each row has a thumbnail snapshot (frame at start) and text fields (Title, rationale).  
- **Playback:** A video preview pane allows playing any clip. Provide standard controls (play, pause, seek). The user can also play the original full video with time slider.  
- **Trim Handles:** On the timeline or dedicated UI, allow dragging the start/end points of each clip to refine. Current timestamps update in real time.  
- **Caption Editing:** Display generated subtitles (text from transcript) in a text editor for each clip. User can correct misrecognized words. Edits update the clip’s subtitle output.  
- **Accept/Reject:** Each suggested clip has Accept/Reject buttons. Rejected clips are removed from the list. Accepted clips are final or can be further edited.  
- **Restore Suggestion:** After edits, a “Restore AI suggestion” button reverts start/end to AI’s original values. (Tracking original values internally.)  
- **Preview Refresh:** After any edit (trim, subtitle edit), the preview should reflect the change. (Clip preview plays the updated segment.)  
- **Draft vs Committed State:** The UI maintains a “committed” list of final clips (persisted) and a draft list (current session changes). If user closes without exporting, they can reopen project and see last state.

Advanced timeline features (multi-track, transitions) are out of scope (Non-goal). We keep it simple: each clip is an independent segment from source, no combining or reordering in MVP.

# Subtitle and Export Specification

- **Subtitle Data:** Use the transcript text to create `.srt` or burn-in subtitles. For burning in, use FFmpeg’s `drawtext` or `subtitles` filter.  
- **Timing:** Subtitles for each clip should be relative to clip start. Compute by subtracting clip start from transcript word timestamps. E.g. a transcript line at 12.5s in source and clip starts at 10s → subtitle at 2.5s in clip.  
- **Line Wrapping:** Limit to ~30–40 characters per line for readability. If using `drawtext`, use `wrap=20` etc. for static subtitles. For true subtitle files, break lines on word boundaries at roughly 2 lines max.  
- **Font/Style:** Provide default font (e.g. Arial or system default), white text with black outline (stroke) for contrast. Allow user to choose font size (or a preset size relative to resolution).  
- **Burn-in vs Separate SRT:** By default, burn into video. Optionally, output a separate `.srt` file in the same folder. (User can then upload SRT separately to platforms if needed.)  
- **Aspect Ratios:** When changing aspect ratio, ensure subtitles remain in a safe zone (e.g. 5% margin from bottom/top). If we pad with black bars, subtitles should go in padded area or atop video depending on style setting.  
- **Output Codecs:** Export clips as MP4/H.264 (common for social media). Allow selecting H.264 baseline or high profile. If GPU encode (NVENC) is used, note that not all profiles are supported (e.g. NVENC H.264 has baseline up to High profile support, etc.). Audio: copy original if AAC or similar, or encode to AAC 128kbps if needed.  
- **Filename:** Generate filenames as `{projectName}_clip{id}_{titleSlug}.mp4` or user-defined naming convention. Replace invalid filesystem chars.  
- **Destination Behavior:** Default to project folder or user-specified output directory. If file exists, append `-1`, `-2`, etc. or prompt overwrite.  
- **Post-export Validation:** After each encode, verify duration (e.g. within 0.1s of expected) and presence of tracks. If verification fails, mark export status as error (Err-004) and allow retry.

# GPU and Hardware-Acceleration Strategy

We will detect hardware at runtime:

- **NVIDIA (NVENC/NVDEC):** Use `ffmpeg -encoders` to check for `h264_nvenc` or `hevc_nvenc`. For decoding, `-hwaccel cuda` may help. NVENC is fast for H.264/H.265 encoding. However, note multi-stream limits (consumer GPUs usually 3 streams, but only relevant for concurrent tasks). Use NVENC if video codec is H.264/H.265. If user has NVIDIA GPU with Compute >=3.0, we can allow GPU inference for whisper.cpp (CUDA/cuBLAS).  
  - *Detection:* On startup, run `ffmpeg -encoders | grep nvenc`. If found, mark NVENC available.  
  - *Encoder limits:* If more than 1 clip exports concurrently, some NVENC cards may limit parallel sessions (some allow up to 8 simultaneous encodes in newer drivers).  
  - *Error Handling:* If NVENC encode fails (bad return code), retry on CPU with libx264 and inform user (“GPU encoding failed, falling back”).  

- **Intel (QSV - Quick Sync Video):** Use `h264_qsv` or `hevc_qsv` encoders if Intel integrated GPU is present and enabled. Quick Sync provides fast video encoding. For CPU, we can use `-hwaccel qsv` for decoding if needed.  
  - *Detection:* Run `ffmpeg -encoders | grep qsv`.  
  - *Usage:* If selected (user setting or auto), use QSV encoder for supported codecs.  
  - *Limitations:* QSV only supports some codecs (H.264/H.265); might not be available if drivers outdated. If fails, fallback to CPU.

- **AMD (AMF/VCE/VCN):** Use `h264_amf` or `hevc_amf` if available (on Windows, requires AMD GPU with recent drivers).  
  - *Detection:* `ffmpeg -encoders | grep amf`.  
  - *Remarks:* AMD hardware acceleration in FFmpeg on Windows is via AMF (the successor to VCE/VCN) but support is more limited compared to NVENC/QSV. If available, use it; else use software.  

- **Intel CPU (OpenBLAS/OneDNN):** For Whisper inference on Intel CPUs, allow using OpenVINO (if installed) or OpenBLAS (C-optimizations).  
  - *Detection:* If whisper.cpp is built with OpenBLAS, the CPU inference will automatically use all cores.  
  - *Special:* If machine has Intel iGPU, whisper.cpp can use OpenVINO for encoder (speeds up part of inference). We can bundle or guide user to install Intel OpenVINO runtime (Sec.15).  

- **AMD CPU (Ryzen NPU):** If AMD Ryzen 7000+ with on-chip AI (Ryzen AI 300/400 series), whisper.cpp can offload the encoder to the NPU. We will detect `xrt-smi` tool or the presence of AMD NPU driver to use this. For MVP, simply allow whisper.cpp default (which may use ROCm if an AMD GPU is present).  

- **Fallback:** If no GPU or hardware accel is found, run everything on CPU. This will be slower: transcription and encoding use multi-threaded CPU. Warn user if only CPU path is available for heavy tasks. 

**Capability Reporting:** In the Settings/Dependencies tab, report detected hardware: “GPU: NVIDIA RTX 3060 (NVENC OK), Intel iGPU: Active (QuickSync OK), AMD GPU: None, AMD NPU: Not detected, CPU threads: 8”. During job start, include a summary like “Using NVIDIA NVENC for encoding; no Intel QuickSync found.” If hardware is present but driver is outdated (e.g. NVENC not showing), instruct user to update drivers.

# Project Persistence and Data Models

We define a schema for the saved project (either JSON file or SQLite DB). The objects include:

- **Project:**  
  - `id` (UUID or filename)  
  - `source_video_path` (absolute or relative)  
  - `video_duration`, `resolution`, `frame_rate` (for quick reference)  
  - `transcript_id` (foreign key to Transcript)  
  - `clips`: list of clip IDs included  
  - `settings`: chosen settings at time (model, provider, defaults)  
  - `last_modified`, `version`  

- **Transcript:**  
  - `id`  
  - `language`  
  - `segments` (stored as JSON text or normalized table)  
  - `created_at`, `model_used`  

- **Clip (candidate):**  
  - `id` (unique)  
  - `start_sec`, `end_sec` (float)  
  - `title` (string)  
  - `rationale` (string)  
  - `tags` (string array)  
  - `score` (float)  
  - `status` (enum: suggested/accepted/rejected/edited)  
  - `edited_start`, `edited_end`, `edited_title`, `edited_rationale` (nullable if user edited)  
  - `final` (boolean, true if user accepted)  

- **Export Job:**  
  - `id`  
  - `clip_id` (FK)  
  - `output_path`  
  - `status` (queued/processing/done/failed)  
  - `error_code` (if failed)  
  - `timestamp`  

- **Settings:** (stored separately or in project)  
  - `ai_provider`, `api_key_masked` (store pointer but not plaintext key), `model_name`  
  - `default_clip_count`, `default_clip_duration` (if chunking)  
  - `font_name`, `font_size`, `color` for subtitles  
  - `aspect_ratio`, `resolution` defaults  
  - `gpu_accel_preference` (e.g. prefer NVENC vs CPU)  
  - `enable_local_inference` (use local LLM if available)  

Use stable identifiers and units (seconds as float with one decimal). Paths: store relative to project file location if in same directory, otherwise absolute. Protect against path traversal or invalid characters.  

**Schema Example (JSON):**

```json
{
  "project_id": "proj-123",
  "source_video": "C:\\Users\\Alice\\Videos\\talk.mp4",
  "duration": 360.5,
  "resolution": {"width":1920, "height":1080},
  "transcript": {
    "language": "en",
    "segments": [ ... ]
  },
  "clips": [
    {
      "id": 1,
      "start": 12.3,
      "end": 20.1,
      "title": "Important announcement",
      "rationale": "Self-contained introduction...",
      "final": true
    },
    {
      "id": 2,
      "start": 45.0,
      "end": 60.0,
      "title": "Funny blooper",
      "final": false
    }
  ],
  "exports": [
    {"clip_id":1, "path":"\\output\\clip1.mp4"},
    {"clip_id":2, "path":"\\output\\clip2.mp4"}
  ]
}
```

**Persistence Mechanism:**  
- **Choice:** We'll use an **SQLite database file** for current project state (enabling queries and joins) plus a small JSON “project manifest” file for quick project list and versioning.  
- Media files (video, audio) are referenced by path, not stored in DB.  
- **Schema Migration:** Include a version number in the project file. On startup, if a project has an older schema, the app runs migration (e.g. adding new columns). Keep migrations simple.  
- **Autosave & Atomic Writes:** After each job completion, commit to DB. Use transactions so partial writes are not possible. For JSON export, write to a temp file and move to final name.  
- **Recovery:** If the app crashes, on restart it should detect any job that was “processing” and mark it as failed or restart it (Sec.17 handles cleanup on shutdown). The project data remains intact up to the last completed step.  

# Job Queue and Background Tasks

Define a set of job types (transcribe, analyze, cut, export). Each job has a state: `{queued, running, completed, cancelled, failed}`. In-memory queue or table in SQLite.

**Job States:**  
- `QUEUED`: Task is waiting.  
- `RUNNING`: Currently executing.  
- `COMPLETED`: Finished successfully.  
- `FAILED`: Terminated with error.  
- `CANCELLED`: User requested cancellation.  

**Progress Reporting:** Worker will report progress percentages for long tasks (transcription, cutting). For example, update “XX% complete (speech transcription)”. UI listens for progress via the job API.  

**Cancellation:** If user cancels (e.g. closes project during transcription), send a cancel request to the worker. The worker should gracefully stop subprocess (FFmpeg supports sending `q` to quit, Python threads can be interrupted). Mark job CANCELLED and rollback partial output. Do not treat partial outputs as valid.  

**Timeouts/Retry:** If a job hangs or takes unusually long (e.g. transcription stuck), allow manual retry. We set a maximum time (configurable, e.g. 2× expected duration) after which UI prompts user. Automatic retries: for AI calls or transient network errors, we retry up to 2 times.  

**Duplicate Prevention:** If user clicks “Export” twice quickly, detect duplicate jobs (same clip) and ignore second.  

**Concurrency:** Limit simultaneous jobs: e.g. only one transcription at a time, but allow multiple clip exports up to N (default 2) to use multiple CPU cores. This is a user setting.  

**Cleanup:** Temporary files for a job should be deleted after job completion or failure (unless in debug mode). On app shutdown, running jobs should be cancelled and temp files cleaned. The queue persists to SQLite, so on restart incomplete jobs can be marked failed or resumed if applicable.

# Settings and Configuration

Separate user settings (global) from project settings:

- **Global Settings (applied to all projects):**  
  - AI Provider & API Key (OpenAI, Claude, etc.). API keys stored encrypted or in OS secure store.  
  - Default AI Model (e.g. GPT-4, text-davinci-3, etc.) and max tokens.  
  - Local vs Cloud LLM preference. (If local LLM is installed, allow using it).  
  - Preferred transcription backend (if user favors whisper.cpp or faster-whisper).  
  - Default number of clips to generate, default clip duration range.  
  - Subtitle font name/size/color.  
  - Default output aspect ratio.  
  - GPU usage: allow enabling/disabling GPU for encoding/transcription (for troubleshooting).  
  - Concurrency limits (# parallel FFmpeg tasks).  
  - Privacy toggles: e.g. “Do not send transcripts to AI” (forces local model).  
  - Logging level (info/warning/debug).  

- **Per-Project Settings:**  
  - Subtitle style overrides (if different fonts needed).  
  - Local overrides of prompt style or special keywords.  
  - Cached transcripts or clips specific to that project (already in project DB).  

- **UI Access:** In WinUI, use a settings pane with categorized sections (AI, Transcription, Export, Privacy, etc.). Settings should be saved in user’s AppData (or registry for .NET).  

# Error Handling and Diagnostics

We define error categories with user-facing messages, log entries, and recovery:

- **Invalid Input (ERR_INP):** E.g. “Unsupported video format” (FR-E001). Message: “The selected video could not be processed. Check format/codec.” Recovery: suggest converting outside.  
- **Missing Dependencies (ERR_DEP):** E.g. “FFmpeg not found” (dep tab shows). Message: “Required tool FFmpeg is not installed. Click here to download.” Recovery: download.  
- **Transcription Failure (ERR_TRANS):** E.g. “Speech-to-text failed” (FR-E002). If due to GPU OOM: “Model is too large for available memory; try a smaller model.” Recovery: lower model.  
- **AI Provider Failure (ERR_AI):** API errors (timeout, invalid response). Show user hint: “AI service error. Check internet connection or API key.” Code: FR-E003.  
- **Malformed AI Output (ERR_SCHEMA):** AI returned invalid JSON. Message: “AI returned unexpected format. Please try again.” (Retry prompt).  
- **Unsupported Codec (ERR_CODEC):** If media import fails. “This video’s codec is not supported.”  
- **Unavailable Accelerator (ERR_ACCEL):** Eg. user selected NVENC but no GPU. “NVIDIA GPU encoder not available; using CPU encoder.” Not fatal, just a warning.  
- **Disk Space (ERR_SPACE):** If free space < required (estimated). Warn: “Low disk space; export may fail.”  
- **Permission Failure (ERR_PERM):** Cannot write file or read media. “Permission denied to access file. Check file permissions.”  
- **Cancelled (ERR_CANCEL):** User cancelled job; no recovery needed. UI should revert to safe state.  
- **Interrupted Export (ERR_EXPORT):** Unexpected crash during encoding. “Export interrupted. Check log.” The clip is marked failed.

Each category logs a code and stack trace. In the UI, user sees a friendly message (in a dialog or status bar). For P0 failures (media import, transcription, AI), the job aborts and user must fix or retry. For P1 issues (subtitle optional, alt fonts), log a warning.

All errors are logged to a file (`app.log`), with timestamp, severity, module. No secrets (keys, paths) in logs. Provide a “Collect Logs” feature that zips recent logs for support.

# Security and Privacy

- **API Credentials:** Store API keys (OpenAI, etc.) in Windows Credential Manager or encrypted config. Never log keys or embed them in project files.  
- **Safe Output:** Always validate AI output JSON before using (Sec.11). Do not allow code execution or shell injection from AI fields.  
- **File Paths:** Sanitize any AI-returned filenames or paths (we generate names ourselves).  
- **Shell Safety:** When invoking FFmpeg or other tools, use argument lists or escape inputs; do not construct shell commands from user input.  
- **Transcript/Media Privacy:** By default, transcripts (derived from user’s video) are sent to the AI provider for clip selection. Document this in Privacy: “Your audio transcript will be sent to [Provider] for analysis. No video or actual media is uploaded, only text.” If local LLM is selected, clarify “Transcript stays local.”  
- **Consent on Downloads:** When downloading models or FFmpeg, inform user. E.g. “By proceeding, you accept third-party licenses (FFmpeg, models)”. Possibly show license URLs in Dep tab.  
- **Third-party Licenses:** List major components (FFmpeg uses LGPL/GPL, but we only use command-line tool so just linking, Whisper models have Apache-2.0, sqlite is public domain). Confirm compliance. (Sec.28 for references.)

# Packaging and Updates

- **Installation Approach:** Since we target Windows, use MSIX (Windows App SDK) or a standard installer (WiX/NSIS). MSIX is preferred: it supports auto-updates via Microsoft Store or direct update server. If using WinUI3, MSIX is straightforward and manages .NET and runtime dependencies.  
- **Architecture:** 64-bit only (x64). .NET 7+ is required (the bundle may include runtime if MSIX).  
- **Dependencies:** 
  - **FFmpeg:** Not redistributable by MSIX directly; use in-app download manager. We provide a UI button to fetch the FFmpeg zip from ffmpeg.org and unpack to app directory.  
  - **Python:** We can bundle a minimal Python (via embeddable zip) with required wheels for faster-whisper, or rely on PyInstaller. If bundling Python, ensure license (PSF license allows distribution).  
  - **Models:** Whisper models (Apache-2.0) are large files; we may download on-demand after user agrees (due to size). Cache in user’s app data.  
  - **GPU libraries:** We will not bundle CUDA or OpenVINO; require user to install from NVIDIA/Intel if needed (we just detect).  
- **Install/Update Flow:** On first launch, check critical components (Sec.3.G). If missing, open Dependencies tab. For updates, either auto-check on startup or user menu “Check for updates”. On update, only non-breaking migrations (e.g. adding columns) are attempted. If update fails mid-way, revert to previous version or retry.  
- **Uninstall:** Uninstall should remove app directory (MSIX does this). User projects in Documents should be untouched. Provide an uninstaller in program menu that offers to remove cached data (models, logs).  

# Non-Functional Requirements

- **Responsiveness:** UI must remain responsive. Long operations show progress in a dialog (modal or progress bar). E.g. transcription of a 5 min audio should not freeze UI.  
- **Performance:** Target transcription of 5 min audio in < 1 min on a modern GPU. Clip export ~10 sec for 30s 1080p video with NVENC (assuming HW). If GPU accel absent, note it will be slower. (These are not hard promises, but we aim multi-threaded CPU fallback times.)  
- **Memory:** The app should run on systems with >= 8GB RAM. Model loading might use 4–6GB for whisper large; document memory needs for big models. Manage memory by allowing smaller models.  
- **Reliability:** Should handle network issues gracefully (retry AI calls, offline mode if local model). Resume interrupted exports.  
- **Recoverability:** If crash occurs, user should be able to reopen project; incomplete outputs are not marked final.  
- **Compatibility:** Windows 10 (build 17763+) and Windows 11. 64-bit OS. No Mac/Linux support for MVP.  
- **Accessibility:** Use scalable UI (WinUI supports high-DPI). Keyboard accessible controls (Play/pause shortcuts).  
- **Privacy:** Comply with GDPR-type privacy: user data (video, transcript) never leaves device except through chosen AI provider API. Provide clear notice in About section.  
- **Maintainability:** Code should be modular. We avoid building in proprietary components. Logging and diagnostics (Sec.19) facilitate debugging.  

# Testing Strategy

- **Unit Tests (C#):** For UI logic (e.g. enabling/disabling buttons), JSON schema validation, config reading. Use MSTest/NUnit.  
- **Unit Tests (Python):** For transcription wrapper (given short known audio file, check correct output fields), AI adapter (mock API).  
- **Integration Tests:**  
  - Transcription pipeline: use short sample videos to run end-to-end (audio extract + transcription). Assert output format and timestamps roughly match expected.  
  - FFmpeg processing: cut a known video into clip and verify duration, resolution. Test with GPU path and CPU path.  
  - Clip-selection: feed a fake transcript to a mocked AI to ensure output is validated correctly (missing fields flagged).  
  - UI tests: launch app, simulate import, simulate errors. (Possibly using WinAppDriver or similar for simple flows.)  

- **Test Media Corpus:** Prepare a set of test videos (e.g. talk, interview, vlog) of different lengths (30s, 3min, 10min), with/without subtitles, varying audio quality. Also some corrupted formats (to test error).  
- **Provider Adapter Tests:** Mock OpenAI and Claude responses for both valid and invalid JSON. Test retry logic.  
- **Schema Validation:** Include tests that intentionally break JSON (missing field, bad time) to ensure app rejects them.  
- **GPU Tests:** On a machine with NVIDIA, test NVENC path; with Intel iGPU for QSV; with AMD GPU. Validate fallback to CPU on each.  
- **CPU Fallback:** Disable GPU and confirm transcription still works (slower).  
- **Packaging Tests:** Build installer and test on a clean VM: first-run flow, missing deps install, update, uninstall.  

Each test should assert actual behavior (e.g. error dialogues appear, files created) rather than just code coverage. 

# Acceptance Criteria

- [ ] FR-001: User can create, open, save projects; saved data matches session state.  
- [ ] FR-002: Importing supported videos populates metadata; unsupported media yields error.  
- [ ] FR-003: Audio extraction succeeds; `.wav`/`.flac` file is generated.  
- [ ] FR-004: Transcription produces a JSON transcript file. Timing of known words matches test corpus.  
- [ ] FR-005: AI selection returns valid JSON (passes schema). At least default number of clips appear.  
- [ ] FR-006: User can play each suggested clip, drag trim handles, and see updated preview. Edited title and rationale are saved.  
- [ ] FR-007: Subtitles are visible in preview and burn into exported clip. SRT file (if enabled) matches clip.  
- [ ] FR-008: Changing aspect ratio produces correctly sized clip (ex: source 16:9 to 9:16 with cropping/padding).  
- [ ] FR-009: Export produces MP4 files playable by standard players; lengths match expectation. Overwrite behavior works.  
- [ ] FR-010: Project file (JSON/DB) contains all transcripts, clip data, and is loadable after restart.  
- [ ] FR-011: Settings UI persists chosen values. AI key is masked in display.  
- [ ] FR-012: Dependencies tab correctly downloads FFmpeg and confirms installations.  
- [ ] Project flow: from import to final clips without manual command-line calls.  
- [ ] Error paths: If microphone/audio missing in video, appropriate warning. If network down, AI step error.  
- [ ] GPUs: On GPU-enabled machine, encoding uses NVENC/QSV. On GPU-less, it uses CPU (log message present).  
- [ ] Non-functional: UI remains responsive during long tasks (no “Application Not Responding” hangs).  

# Implementation Roadmap

1. **Project Skeleton:** Setup WinUI solution and Python worker project. Define shared data models (IDs, JSON schemas). Implement “Open Project” and settings UI. (Spike: ensure WinUI/.NET works with embedded DB.)  
   - *Exit Criteria:* Able to open main window, view project structure, open settings, and empty project object in memory.  

2. **Media Import & Metadata:** Integrate FFmpeg/ffprobe calls in worker. Implement UI file dialog, show metadata panel.  
   - *Test:* Import known test video; UI shows correct duration/resolution; errors on invalid file.  

3. **Audio Extraction Pipeline:** Hook “Extract Audio” job. FFmpeg demux to WAV.  
   - *Test:* Extract audio from sample file; verify WAV readable.  

4. **Transcription Engine:** Integrate faster-whisper (Python). For MVP, restrict to small/medium English model. Use sample audio to test.  
   - *Spike:* benchmark on target machine.  
   - *Test:* Transcribe 30s sample; check JSON output.  

5. **AI Clip Selection:** Implement provider interface (start with OpenAI Chat API as default). Develop initial prompt templates (General and maybe Comedy).  
   - *Test:* Use a short transcript and verify JSON output parsing. Mock invalid JSON and retry logic.  

6. **Clip Preview UI:** Develop clip list in UI with playable video control (MediaElement). Add trim handles (if possible in WinUI).  
   - *Test:* Accept dummy clips, preview and edit start/end.  

7. **Subtitle Export:** Connect transcription to burned-in subtitles. Use `drawtext` in FFmpeg or external SRT.  
   - *Test:* Export one clip with subtitles; visually verify.  

8. **Aspect Ratio & Encoding:** Implement ratio selection and FFmpeg filters to apply scaling/cropping. Use NVENC if available.  
   - *Test:* Export clips at 9:16 and 1:1 from a 16:9 video; check output.  

9. **Project Persistence:** Integrate SQLite for transcripts/clips. Migrate to JSON on disk for project save.  
   - *Test:* Save project mid-session; reload and see same data.  

10. **Dependency Manager:** Build UI to check/download FFmpeg.  
    - *Test:* On fresh VM or after deleting FFmpeg binary, app offers download.  

11. **User Settings:** Finalize settings UI and config saving.  
    - *Test:* Change provider, model, default clip count; restart app, settings persist.  

12. **Logging and Packaging:** Add logging, final polish of messages. Create installer script or MSIX manifest.  
    - *Test:* Build installer, test update process on VM.  

13. **Testing & Bugfixing:** Write remaining tests (Sec.23). Fix UI issues, ensure accessibility and performance.  

# Architecture Decision Records

**ADR-UI-Framework:**  
- *Decision:* Use WinUI 3 (.NET) for UI.  
- *Context:* Requires Windows-only, but offers native UX and performant C#/XAML development.  
- *Alternatives:* Tauri (Rust+Web), Electron, Python (Qt/Tkinter).  
- *Rationale:* WinUI 3 is explicitly recommended for new Windows desktop apps and integrates well with .NET. Developers are familiar with C#. Tauri/Electron add heavy JS front-end and larger bundles.  
- *Status:* Confirmed.

**ADR-Worker-Language:**  
- *Decision:* Use Python 3.10+ for background tasks.  
- *Context:* AI and transcription libraries in Python are mature.  
- *Alternatives:* Implement in C# (using ONNX/ML.NET) or Rust.  
- *Rationale:* Faster-Whisper and Whisper.cpp are easily used from Python. Packaging via PyInstaller is possible.  
- *Status:* Proposed (pending packaging evaluation).

**ADR-Transcription-Backend:**  
- *Decision:* Use Faster-Whisper (CTranslate2) as primary, whisper.cpp as fallback.  
- *Context:* Whisper model is heavy; need speed.  
- *Alternatives:* Azure Speech, OpenAI Whisper via API (costly), Coqui STT, SpeechBrain.  
- *Rationale:* Local open models avoid cloud costs. Faster-Whisper is ~4× faster. whisper.cpp can use various accelerators.  
- *Status:* Confirmed.

**ADR-AI-Provider-Abstraction:**  
- *Decision:* Create a generic provider interface to support multiple LLM APIs.  
- *Context:* Business may want flexibility.  
- *Alternatives:* Hard-code one provider (OpenAI only).  
- *Rationale:* Abstracting allows switching or adding providers without code rewrite. We define a Provider class with methods `sendPrompt(prompt)`.  
- *Status:* Confirmed.

**ADR-Media-Engine:**  
- *Decision:* Use FFmpeg CLI (bundled) for video processing.  
- *Context:* Must cut, encode, subtitle.  
- *Alternatives:* PyAV, GStreamer, or custom code.  
- *Rationale:* FFmpeg handles all required tasks and supports hardware acceleration. Reliable and well-documented.  
- *Status:* Confirmed.

**ADR-Project-Storage:**  
- *Decision:* Use SQLite for structured data, JSON for project manifest.  
- *Context:* Need persistence of transcripts/clips/exports.  
- *Alternatives:* All JSON files, or all relational.  
- *Rationale:* SQLite provides queries (like filtering clips), and is easy to bundle (public domain). JSON manifest simplifies quick open.  
- *Status:* Confirmed.

# Risks, Limitations, and Open Questions

- **AI Output Accuracy:** Model may miss key clips or hallucinate. *Impact:* Clip suggestions may be poor quality. *Mitigation:* Allow user editing; encourage user review. Future: fine-tune prompts, add feedback loop. *Status:* Known limitation.  
- **Long Transcripts/Token Limits:** Very long videos exceed LLM context windows. *Impact:* May need to summarize or split input. *Mitigation:* Chunk transcript by sections (Sec.11). Possibly summarize older parts or iterate. *Status:* Open question: best strategy.  
- **Hardware Variability:** Users may have old GPUs or none. *Impact:* Performance variation. *Mitigation:* Clear UI feedback, CPU fallback paths for all tasks. *Status:* Need thorough testing (Sec.23).  
- **Dependencies Licensing:** FFmpeg uses LGPL/GPL; we only call it as external tool (permissible). Whisper models (Apache-2.0) are fine. *Impact:* Must confirm distribution allowed. *Mitigation:* Review third-party licenses (Sec.28) and credit as needed. *Status:* Completed (license check).  
- **Resource Usage:** Whisper (large models) can use lots of RAM/GPU. *Impact:* App may crash on low-end machines. *Mitigation:* Warn users if <8GB RAM; allow smaller model selection. *Status:* Proposed improvement: memory check before transcription.  
- **Open Question – Local LLM:** Should we bundle an open LLM (e.g. Llama) for clip selection to avoid API cost? *Consideration:* Complex; probably out of scope now. *Proposed:* Not in MVP.  
- **Open Question – Multi-language:** How to support non-English? Maybe allow selecting language for Whisper. For AI prompts, need translated prompts. *Status:* Future enhancement.  
- **Open Question – Performance Targets:** We lack firm targets. We will measure (e.g. transcription speed, export time) and later set benchmarks.

# External References

- WinUI 3 documentation (official Microsoft guidance).  
- Tauri framework features (why Tauri, but we chose WinUI).  
- NVENC support in FFmpeg (FFmpeg and NVENC).  
- Intel Quick Sync description (hardware encoding core).  
- Faster-Whisper README (performance advantage).  
- whisper.cpp README (GPU support and AMD NPU).  
- OpenAI/ChatCompletion JSON schema (HuggingFace docs).  
- Zlib License (SQLite’s license) (illustrates permissive terms).  


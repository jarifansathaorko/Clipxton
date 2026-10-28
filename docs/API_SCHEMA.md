# Clipxton API, Data Contracts & Schema Specification

**Document Version:** 1.0.5  
**Product:** Clipxton Desktop Application  
**Standard Timestamp Unit:** Canonical integer milliseconds (`ms`)  

This specification defines the complete data contracts, Pydantic schemas, local Worker REST API endpoints, Cloudflare licensing contracts, and Electron IPC interfaces powering Clipxton.

---

## 1. Internal Timestamp Standard

To eliminate floating-point drift, synchronization jitter, and audio/video frame misalignment, Clipxton enforces integer milliseconds as the single source of truth across all boundaries:

- **Canonical Representation:** Integer milliseconds (`int >= 0`).
- **Human-Readable Presentation:** `MM:SS.mmm` or `HH:MM:SS.mmm` (e.g., `01:23.450`).
- **FFmpeg Invocation:** Converted precisely at execution boundary to floating-point seconds (e.g., `-ss 83.450 -to 112.200`).
- **Validation Constraints:**
  - $start\_ms \ge 0$
  - $end\_ms > start\_ms$
  - $duration\_ms = end\_ms - start\_ms \ge 500$ (minimum duration 0.5s)
  - $end\_ms \le media\_duration\_ms$

---

## 2. Core Pydantic Data Models (`src/App.Core/models.py`)

### 2.1. WordItem & TranscriptData

```python
class WordItem(BaseModel):
    word: str
    start_ms: int = Field(ge=0, description="Start time in milliseconds")
    end_ms: int = Field(ge=0, description="End time in milliseconds")
    probability: Optional[float] = Field(default=None, ge=0.0, le=1.0)

class TranscriptSegment(BaseModel):
    id: int
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    speaker: str = "speaker_0"
    text: str
    words: List[WordItem] = Field(default_factory=list)

class TranscriptData(BaseModel):
    version: str = "1.0.5"
    language: str = "en"
    duration_ms: int = Field(ge=0)
    model_used: str = "faster-whisper-base.en"
    created_at: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    segments: List[TranscriptSegment] = Field(default_factory=list)
```

### 2.2. NormalizedClip

Represents an individual short clip extracted and customized within Clipxton:

```python
class NormalizedClip(BaseModel):
    id: str                                  # e.g. "clip_1", "clip_2"
    original_start_ms: int                  # Suggested start boundary
    original_end_ms: int                    # Suggested end boundary
    start_ms: int                           # Active (user-trimmed) start time
    end_ms: int                             # Active (user-trimmed) end time
    title: str                              # Clip hook / headline
    rationale: str                          # AI explanation for viral selection
    tags: List[str] = Field(default_factory=list)
    score: float = 0.85                     # Predicted retention score (0.0 - 1.0)
    status: str = "suggested"               # "suggested", "accepted", "rejected", "edited"
    export_status: str = "idle"             # "idle", "queued", "exporting", "completed", "failed"
    exported_file_path: Optional[str] = None
    crop_x_percent: Optional[float] = 0.5   # Horizontal pan: 0.0=left, 0.5=center, 1.0=right
    crop_mode: Optional[str] = None         # "crop" (fill/pan) or "fit" (letterbox)
    custom_subtitle_text: Optional[str] = None
    subtitle_pos_x_percent: Optional[float] = None
    subtitle_pos_y_percent: Optional[float] = None
    on_screen_text: Optional[str] = None    # User-editable on-screen hook banner
    on_screen_text_enabled: Optional[bool] = True
    on_screen_text_pos_x_percent: Optional[float] = 0.5
    on_screen_text_pos_y_percent: Optional[float] = 0.18
    on_screen_text_font_size: Optional[int] = 24
    on_screen_text_width_percent: Optional[float] = 0.82
```

### 2.3. Project Manifest (`ProjectManifest`)

Stored on disk as versioned `.clipx` / `project.json` and mirrored in the SQLite relational database:

```python
class ProjectManifest(BaseModel):
    version: str = "1.0.5"
    project_id: str
    name: str
    created_at: str
    last_modified: str
    source_media: MediaMetadata
    settings: ProjectSettings
    clips: List[NormalizedClip] = Field(default_factory=list)
```

---

## 3. Local Worker REST API (`http://127.0.0.1:8765`)

The background Python engine runs a threaded `http.server` supporting CORS and streaming JSON responses.

### 3.1. System & Health Endpoints

#### `GET /health`
Returns service availability, FFmpeg path, and cached GPU hardware encoders.
- **Response `200 OK`:**
  ```json
  {
    "status": "ok",
    "service": "AI Clipper Worker",
    "version": "1.0.5",
    "ffmpeg_available": true,
    "ffmpeg_path": "E:\\project\\Clipxton\\bin\\ffmpeg\\ffmpeg.exe",
    "hardware_acceleration": {
      "nvenc": true,
      "qsv": false,
      "amf": false,
      "recommended_encoder": "h264_nvenc",
      "encoders_found": ["h264_nvenc"]
    }
  }
  ```

#### `GET /api/gpu/intel-arc-status`
Probes for physical Intel Arc discrete or integrated graphics and reports OpenVINO pipeline status.
- **Response `200 OK`:**
  ```json
  {
    "gpu": {
      "available": true,
      "device_name": "Intel(R) Arc(TM) A770 Graphics",
      "openvino_available": true
    },
    "model": {
      "installed": true,
      "path": "E:\\project\\Clipxton\\.models\\openvino-whisper-base.en"
    },
    "success": true
  }
  ```

---

### 3.2. Media & Speech Recognition Endpoints

#### `POST /api/probe`
Inspects video containers via FFprobe and returns stream dimensions, frame rate, duration, and codecs.
- **Request Body:**
  ```json
  { "file_path": "C:\\Videos\\podcast_interview.mp4" }
  ```
- **Response `200 OK`:**
  ```json
  {
    "metadata": {
      "file_path": "C:\\Videos\\podcast_interview.mp4",
      "file_name": "podcast_interview.mp4",
      "file_size_bytes": 104857600,
      "duration_ms": 180000,
      "width": 1920,
      "height": 1080,
      "fps": 30.0,
      "video_codec": "h264",
      "audio_codec": "aac",
      "audio_channels": 2,
      "has_audio": true,
      "has_video": true
    },
    "success": true
  }
  ```

#### `POST /api/transcribe`
Extracts a 16kHz mono WAV file and executes Faster-Whisper or OpenVINO ASR inference.
- **Request Body:**
  ```json
  {
    "video_path": "C:\\Videos\\podcast_interview.mp4",
    "model_size": "base.en",
    "device": "auto",
    "compute_type": "auto"
  }
  ```
- **Response `200 OK`:** Returns full `TranscriptData` object and extracted audio file path.

#### `GET /api/transcribe/status`
Polls active transcription task progress.
- **Response `200 OK`:**
  ```json
  {
    "status": "transcribing",
    "percent": 45.2,
    "message": "Transcribing audio (45%)...",
    "error": null
  }
  ```

#### `POST /api/transcribe/cancel`
Signals cancellation flag to stop ongoing Faster-Whisper or OpenVINO transcription gracefully.

---

### 3.3. AI Clip Selection & Normalization Endpoints

#### `POST /api/ai/manual-packet`
Constructs the zero-extra-cost copy-paste packet formatted for personal ChatGPT, Claude, or Gemini subscriptions.
- **Request Body:**
  ```json
  {
    "transcript": { ... },
    "genre": "general",
    "clip_count": 10,
    "min_duration_sec": 15,
    "max_duration_sec": 60,
    "chunk_index": 0,
    "single_prompt": true
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "packet": {
      "prompt_text": "...",
      "total_chunks": 1,
      "current_chunk": 1,
      "genre": "general",
      "char_count": 14200
    },
    "success": true
  }
  ```

#### `POST /api/ai/validate`
Validates, repairs, and deduplicates raw AI response text into canonical `NormalizedClip` records.
- **Request Body:**
  ```json
  {
    "raw_text": "```json\n{\n  \"clips\": [...] \n}\n```",
    "media_duration_ms": 180000,
    "min_duration_sec": 10,
    "max_duration_sec": 120
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "clips": [ ... ],
    "count": 5,
    "success": true
  }
  ```

#### `POST /api/ai/generate-api`
Executes automated direct cloud LLM generation via OpenAI, Gemini, or Claude.
- **Request Body:**
  ```json
  {
    "provider": "openai",
    "api_key": "sk-...",
    "model": "gpt-4o",
    "prompt_text": "...",
    "media_duration_ms": 180000
  }
  ```

---

### 3.4. Video Processing & Export Endpoints

#### `POST /api/export`
Renders an individual clip with reframing (9:16 / 1:1 / 16:9), ASS animated karaoke subtitle burn-in, on-screen hook title, and hardware encoder selection.
- **Request Body:**
  ```json
  {
    "source_media": { ... },
    "clip": { ... },
    "transcript": { ... },
    "settings": { ... },
    "output_dir": "E:\\project\\Clipxton\\exports"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "exported_file_path": "E:\\project\\Clipxton\\exports\\clip_1_Hook_Title.mp4",
    "success": true
  }
  ```

#### `GET /api/export/status` & `POST /api/export/cancel`
Monitors or terminates active FFmpeg rendering tasks.

---

### 3.5. Project Persistence & Relinking Endpoints

- `GET /api/projects/list`: Queries SQLite database and returns summary array of all saved projects.
- `POST /api/projects/save`: Writes project manifest to `.clipx` file and updates SQLite records with foreign-key cascade.
- `POST /api/projects/load`: Retrieves manifest and full transcript from SQLite or `.clipx` file.
- `POST /api/projects/relink`: Updates source media path for projects where the original video was moved or renamed.

---

### 3.6. Tool Manager Endpoints

- `GET /api/tools/status`: Reports installation status, disk paths, and versions for FFmpeg and Whisper models.
- `POST /api/tools/set-paths`: Configures custom storage directories for FFmpeg binaries and Whisper model weights.
- `POST /api/tools/download-model` & `GET /api/tools/download-model/status`: Initiates and monitors background downloads of HuggingFace Systran models (`tiny.en`, `base.en`, `small.en`, `medium.en`, `large-v3-turbo`, `large-v3`).
- `POST /api/tools/download-openvino-model` & `GET /api/tools/download-openvino-model/status`: Downloads OpenVINO models for Intel Arc GPU acceleration.
- `POST /api/tools/download-ffmpeg` & `GET /api/tools/download-ffmpeg/status`: Downloads and extracts bundled Gyan.dev FFmpeg essentials.
- `POST /api/tools/easy-setup` & `GET /api/tools/easy-setup/status`: One-click runner that downloads both FFmpeg and default Whisper base model in a unified workflow.

---

## 4. Cloudflare Licensing API Contracts

Deployed on Cloudflare Workers (`clipxton-licensing`) with Cloudflare D1.

### 4.1. `POST /api/v1/activate`
Binds an online license key to a unique persistent machine fingerprint.
- **Request Body:**
  ```json
  {
    "license_key": "CLX-PRO-XXXX-XXXX-XXXX",
    "device_id": "dev_a1b2c3d4e5f6...",
    "device_name": "DESKTOP-CREATOR",
    "platform": "win32",
    "arch": "x64"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "lease": {
      "license_key": "CLX-PRO-XXXX-XXXX-XXXX",
      "device_id": "dev_a1b2c3d4e5f6...",
      "plan": "pro",
      "features": ["cloud_ai", "batch_export", "export_4k", "all_subtitles"],
      "valid_until": "2027-10-27T00:00:00Z",
      "grace_period_days": 7,
      "issued_at": "2026-10-27T12:00:00Z"
    },
    "signature": "base64_ed25519_signature..."
  }
  ```

### 4.2. `POST /api/v1/validate`
Non-blocking periodic heartbeat (performed every 6 hours) confirming seat validity.

### 4.3. `POST /api/v1/deactivate`
Releases the device seat binding, freeing the activation slot for another workstation.

---

## 5. Electron IPC API (`window.api` via `preload.js`)

The renderer accesses backend functionality exclusively through the hardened `window.api` bridge:

```javascript
// Native File & Directory Dialogs
window.api.openVideoFile()                     // -> Promise<string|null>
window.api.selectOutputDirectory()             // -> Promise<string|null>
window.api.openFolder(dirPath)                 // -> Promise<void>

// Media & Worker Operations
window.api.getWorkerHealth()                   // -> Promise<HealthStatus>
window.api.probeMedia(filePath)                // -> Promise<{ metadata, success }>
window.api.transcribeMedia(options)            // -> Promise<{ transcript, audio_path }>
window.api.getTranscriptionStatus()            // -> Promise<TaskStatus>
window.api.cancelTranscription()               // -> Promise<{ success, cancelled }>
window.api.getManualHandoffPacket(options)     // -> Promise<{ packet, success }>
window.api.validateAIResponse(options)         // -> Promise<{ clips, count }>
window.api.exportClip(options)                 // -> Promise<{ exported_file_path }>
window.api.cancelExport()                      // -> Promise<{ success, cancelled }>

// Project Persistence
window.api.saveProject(manifest, transcript)   // -> Promise<{ project_id, path }>
window.api.loadProject(projectId)              // -> Promise<{ manifest, transcript }>
window.api.listProjects()                      // -> Promise<{ projects }>
window.api.relinkMedia(projectId, newPath)     // -> Promise<{ manifest }>

// Licensing APIs (Online & Offline)
window.api.getLicenseStatus()                  // -> Promise<LicenseStatus>
window.api.activateOnlineKey(key, serverUrl)   // -> Promise<ActivationResult>
window.api.importLicense(licenseContent)       // -> Promise<ImportResult>
window.api.importLicenseFile()                 // -> Promise<ImportResult>
window.api.deactivateDevice()                  // -> Promise<{ success }>

// Automatic Updates APIs
window.api.checkForUpdates(manual)             // -> Promise<UpdateCheckResult>
window.api.downloadUpdate()                    // -> Promise<void>
window.api.quitAndInstallUpdate()              // -> Promise<void>
window.api.onUpdateStatus(callback)            // -> UnsubscribeFunction
```

---
*End of API & Schema Specification.*

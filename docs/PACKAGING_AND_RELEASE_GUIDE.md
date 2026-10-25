# Clipxton — Windows x64 Packaging & Production Release Guide

## 1. Executive Summary & Architecture

Clipxton is a commercial desktop application combining a modern Electron frontend with an asynchronous Python background worker (powering FFmpeg video processing, Faster-Whisper speech-to-text, and OpenVINO hardware acceleration).

This guide details the **repeatable, zero-dependency Windows x64 packaging architecture**, ensuring end customers receive a self-contained installation that **never requires Python, Node.js, npm, or developer virtual environments** to be installed on their systems.

```
                              CLIPXTON PACKAGED TOPOLOGY
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │ Clipxton.exe (Electron Runtime)                                             │
  │  ├── resources/app.asar (Encrypted/Bundled UI Frontend, ~960 KB)            │
  │  │    ├── index.html, styles.css, renderer.js, preload.js, main.js          │
  │  │    ├── licensing/ (Offline Ed25519 Verifier + Hybrid Online State Machine)│
  │  │    └── assets/branding/ (Logos, Icons)                                   │
  │  │                                                                          │
  │  └── resources/ (extraResources — Placed OUTSIDE app.asar)                  │
  │       ├── bin/ffmpeg/                                                       │
  │       │    ├── ffmpeg.exe (Full video/audio encoder & filter engine)        │
  │       │    └── ffprobe.exe (Stream & metadata inspector)                    │
  │       │                                                                     │
  │       └── worker/                                                           │
  │            ├── worker_server.exe (Compiled Standalone Background Worker)    │
  │            ├── App.Core/ (prompt_templates.json, caption_presets.json)      │
  │            └── Native C++ DLLs (ctranslate2, openvino, onnxruntime, av)     │
  └──────────────────────────────────────┬──────────────────────────────────────┘
                                         │ Managed Child Process Spawning
                                         ▼
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │ %APPDATA%\Clipxton\ (Writable User-Data Directory — Never in Program Files)  │
  │  ├── projects/clipxton_projects.db (SQLite database with WAL mode)          │
  │  ├── models/whisper/ (Optional on-demand Faster-Whisper model caches)       │
  │  ├── tool_config.json (User custom tool paths & preferences)                │
  │  ├── clipxton_license.json / clipxton_online.json (Activated licenses)      │
  │  └── logs/ (worker.log, main.log for production diagnostics)                │
  └─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Key Engineering Principles & Implementation

### 2.1 Separation of Dev & Packaged Launch Paths
In [`src/App.UI/main.js`](file:///e:/project/Clipxton/src/App.UI/main.js), `getWorkerLaunchConfig()` automatically switches between environments:

| Feature | Development Mode (`app.isPackaged === false`) | Packaged Production (`app.isPackaged === true`) |
| :--- | :--- | :--- |
| **Worker Binary** | `.venv\Scripts\python.exe src\App.Worker\worker_server.py` | `process.resourcesPath\worker\worker_server.exe` |
| **FFmpeg Directory** | `bin\ffmpeg\` (Repository root) | `process.resourcesPath\bin\ffmpeg\` |
| **Working Directory** | Repository root | `process.resourcesPath\worker\` |
| **External Dependencies**| Local Python 3.11 virtual environment | **Zero dependencies** (self-contained binaries) |

### 2.2 ExtraResources Outside `app.asar`
Windows cannot execute binaries directly from within an Electron `.asar` archive.
In [`src/App.UI/package.json`](file:///e:/project/Clipxton/src/App.UI/package.json), `extraResources` places executable payloads directly into `dist\win-unpacked\resources\`:
- `bin/ffmpeg` → `resources/bin/ffmpeg/`
- `build/worker` → `resources/worker/`

The frontend `app.asar` remains lean (~960 KB), containing only UI markup, styling, and client scripts.

### 2.3 User-Data Isolation & Elevated Permissions
Applications installed to `C:\Program Files\Clipxton\` do not have write permissions during standard non-administrator user sessions.
Clipxton strictly directs all dynamic writes to `app.getPath('userData')` (`%APPDATA%\Clipxton\`):
- **Projects & SQLite DB**: Stored in `%APPDATA%\Clipxton\projects\clipxton_projects.db`
- **Tool Configurations**: Stored in `%APPDATA%\Clipxton\tool_config.json`
- **Logs**: Stored in `%APPDATA%\Clipxton\logs\worker.log`
- **Speech Models**: Downloaded on demand into `%APPDATA%\Clipxton\models\whisper\`

### 2.4 Safe Local Video Playback with `webSecurity: true`
Disabling `webSecurity` exposes desktop applications to cross-site script execution risks.
Clipxton maintains **`webSecurity: true`** enabled while supporting seamless local video playback:
1. Electron registers a privileged custom scheme `clipx-media://` with `stream: true`, `standard: true`, and `supportFetchAPI: true`.
2. `protocol.handle('clipx-media')` resolves local filesystem paths and streams them via Node's `net.fetch(pathToFileURL(...))`.
3. HTML5 `<video>` tags receive standard HTTP 206 Partial Content byte ranges, enabling instant seeking and frame scrubbing.

### 2.5 Optional Model Downloads (Installer Footprint Management)
Faster-Whisper and OpenVINO AI speech models range from 140MB (Base) to 3.1GB (Large v3).
Baking all models into the installer would inflate distribution downloads to over 4GB.
- The installer includes the full CTranslate2, OpenVINO, ONNXRuntime, and FFmpeg runtimes.
- Models are downloaded on demand using the built-in **Easy Setup** wizard or **Settings > Tools** tab, displaying real-time progress bars and storing models directly in `%APPDATA%\Clipxton\models\whisper\`.

### 2.6 Actionable Startup Diagnostics
If port 8765 is blocked by third-party software, or if the worker fails to respond within 15 seconds:
- Electron displays a native Windows dialog box stating the exact executable path and the persistent log file (`%APPDATA%\Clipxton\logs\worker.log`).
- The user is directed to the log file rather than experiencing a silent freeze.

---

## 3. Automated Clean-Build Procedure

To build production-ready releases, run the master build automation script from PowerShell:

```powershell
# Full release build (Unit tests + PyInstaller worker + electron-builder NSIS & Portable)
.\build-windows.ps1
```

### Available Build Flags
- `-SkipTests`: Skips test suites for rapid iteration during packaging tweaks.
- `-PackOnly`: Compiles into `dist\win-unpacked\` without generating the final compressed installers (ideal for rapid smoke testing).

### What `build-windows.ps1` Executes:
1. **Prerequisite Verification**: Confirms Node.js, npm, Python 3.11 `.venv`, and FFmpeg binaries exist.
2. **Automated Test Battery**:
   - `npm test` (Runs UI DOM contract assertions, 12 Ed25519 offline licensing tests, 10 online hybrid licensing tests).
   - `.venv\Scripts\pytest` (Runs all 29 pipeline, worker, audio, and crop tests).
3. **PyInstaller Compilation**:
   - Bundles `src/App.Worker/worker_server.py` and its native dependencies into `build/worker/`.
4. **Electron Packaging**:
   - Runs `electron-builder` to package `app.asar`, `extraResources`, and generate `dist/`.
5. **Checksum & Artifact Generation**:
   - Computes SHA-256 hashes for all output executables and writes `dist/SHA256SUMS.txt`.

---

## 4. Release Artifacts

Upon completion of `build-windows.ps1`, the following production artifacts are generated in [`dist/`](file:///e:/project/Clipxton/dist):

| Artifact | File Format | Approximate Size | Target Audience |
| :--- | :---: | :---: | :--- |
| **NSIS Installer** | `Clipxton-1.0.0-Setup.exe` | ~317 MB | Standard customer installation with Start Menu shortcuts, Desktop shortcut, and uninstaller. |
| **Portable App** | `Clipxton-1.0.0-Portable.exe` | ~284 MB | Zero-install standalone executable for USB drives or restricted enterprise workstations. |
| **Unpacked Directory** | `win-unpacked/` | ~680 MB | Direct directory layout containing `Clipxton.exe` and `resources/` for developer verification. |
| **Checksum Manifest** | `SHA256SUMS.txt` | Text | SHA-256 hashes for verifying release integrity. |

---

## 5. Release Smoke-Test Checklist (Clean Environment)

Before releasing a new version to customers, execute this 10-point checklist on a clean Windows machine (or an isolated test profile with a stripped environment):

### Automated Clean-Environment Smoke Test
Run the automated verification script:
```powershell
powershell -ExecutionPolicy Bypass -File .\tools\test_clean_environment.ps1
```
This script launches `dist\win-unpacked\Clipxton.exe` with a sanitized `PATH` (system binaries only), no Python/Node variables, and an isolated temporary `APPDATA` directory.

### Manual Verification Checklist:
- [ ] **1. Clean Machine Launch**:
  Confirm the application launches on a Windows machine that does not have Python, Node.js, or Git installed.
- [ ] **2. Engine Status Badge**:
  Confirm the bottom-left sidebar badge displays **"Engine Ready"** with a green indicator dot within 3 seconds of startup.
- [ ] **3. Video Import & Playback**:
  Drag and drop an MP4 video into the Home view. Verify the video preview player renders frames and plays smoothly with sound.
- [ ] **4. Hardware Acceleration Detection**:
  Open **Settings > Tools** and verify that hardware acceleration is accurately detected (e.g., NVENC, Intel QSV, or AMF).
- [ ] **5. Speech Transcription**:
  Import a video and click **Generate**. Verify speech transcription completes and populates the transcript panel with timestamps.
- [ ] **6. Clip Generator Trimming**:
  Select a clip in Step 3. Verify in/out markers update and playback scrubs accurately.
- [ ] **7. Export Video**:
  Export a selected clip. Verify that the output video file is written to `exports/` and plays in Windows Media Player.
- [ ] **8. Licensing UI & Grace Period**:
  Open **Settings > License**. Verify that activation status is displayed. Test offline signed license import (`.clipx-license`) or online key activation (`CLX-PRO-...`).
- [ ] **9. User Data Integrity**:
  Verify that `%APPDATA%\Clipxton\projects\clipxton_projects.db` exists and contains the saved project records.
- [ ] **10. Clean Uninstallation**:
  Run `Uninstall Clipxton.exe` from Add/Remove Programs. Verify the application folder in `C:\Program Files\Clipxton\` is cleanly removed.

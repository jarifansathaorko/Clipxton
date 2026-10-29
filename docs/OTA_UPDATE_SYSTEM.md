# Clipxton Hybrid OTA Update System — Technical Architecture & Operations Guide

## 1. System Overview & Architecture

Clipxton is a high-performance Windows desktop application combining an Electron desktop shell with a bundled Python inference engine (PyInstaller onedir distribution) and multimedia binaries (FFmpeg 7.1, Faster-Whisper, OpenVINO, ONNX Runtime).

The Hybrid Over-The-Air (OTA) update system provides:
1. **Zero-Token Anonymous Discovery**: Update metadata (`ota-manifest.json` and `latest.yml`) is served directly from GitHub Releases via public HTTPS endpoints. No GitHub personal access tokens or credentials are embedded in client binaries.
2. **Selective Component Updating**: Distinguishes between lightweight UI changes (HTML, CSS, JS) and runtime-level updates (Python worker, AI models, FFmpeg). Routine UI-only releases download a lightweight ZIP patch (~120 KB) rather than the ~250 MB full application package.
3. **Mandatory Full Portable Executable Guarantee**: Every official release builds and publishes the complete updated portable Windows `.exe` (`Clipxton-${version}-Portable.exe`), ensuring new users, air-gapped systems, users skipping multiple releases, and recovery workflows always have a single self-contained executable.
4. **Resilient Windows Atomic Swap & Rollback**: Uses an external PowerShell/VBS helper to manage Windows file locking, process termination, `.bak` backup creation, binary swap, launch self-verification, and automatic rollback if replacement or verification fails.
5. **Strict Data Preservation**: Preserves user settings (`clipxton_preferences.json`), commercial license keys (`.license_store`), local Whisper models, OpenVINO weights, and project workspaces across all update cycles.

---

## 2. Component Taxonomy & Packaging Mechanics

Clipxton packages its assets into three distinct component groups:

| Component Group | Assets | Update Strategy | Approximate Size |
|---|---|---|---|
| **Group 1: Electron UI & App Scripts** | `renderer.js`, `styles.css`, `index.html` | Lightweight UI patch ZIP (`Clipxton-${version}-ui-patch.zip`) staged and applied to resources on restart | ~120 KB |
| **Group 2: Python Backend** | `worker_server.exe`, Python runtime, CTranslate2, ONNX Runtime, OpenVINO GenAI | Full Portable Executable swap or Worker component package | ~200 MB |
| **Group 3: Media & Inference Runtime** | FFmpeg/FFprobe binaries (`bin/ffmpeg/`), AI model weights (`tools_cache/`) | Bundled in full portable EXE; external models managed by in-app Tool Manager | ~50 MB – 2 GB |

### Portable Packaging & Extraction Behavior
Clipxton is packaged using `electron-builder --win portable` backed by NSIS.
- The NSIS wrapper extracts the application payload to `%TEMP%\Clipxton-Portable-v${version}` upon initial execution.
- A custom patch in `scripts/optimize_portable_nsis.js` caches the extracted directory so subsequent launches open instantly without re-extraction.
- When updating via full EXE, the external helper replaces the physical outer executable (`Clipxton.exe` or `Clipxton-${version}-Portable.exe`). The new version unpacks into a fresh versioned directory (`Clipxton-Portable-v${newVersion}`), leaving user data in `%APPDATA%\Clipxton` intact.
- When updating via a UI-only patch, the patch files are staged in `%APPDATA%\Clipxton\update-staging` and applied to the running resources path upon application launch.

---

## 3. OTA Update Manifest Schema (`ota-manifest.json`)

The update manifest provides deterministic metadata for client compatibility and update route selection.

```json
{
  "schemaVersion": "1",
  "version": "1.3.3",
  "channel": "stable",
  "releaseDate": "2026-10-29T10:02:38.013Z",
  "minVersion": "1.0.0",
  "releaseNotes": "Bug fixes, performance improvements, and enhanced video export presets.",
  "components": {
    "ui": {
      "version": "1.3.3",
      "sha256": "3d2223efe098a51d872d0ea5bc0355c894fe6c04526c779f312dc51f0251eeda",
      "size": 259779644,
      "patchUrl": "Clipxton-1.3.3-ui-patch.zip",
      "patchSha256": "8cb8034177933867012b6019305440d9394e7a2f2fc695712a428ce6bf807a2b",
      "patchSize": 124303,
      "patchFromVersion": "1.3.2"
    },
    "worker": {
      "version": "1.3.3",
      "sha256": "3d2223efe098a51d872d0ea5bc0355c894fe6c04526c779f312dc51f0251eeda",
      "size": 259779644
    },
    "ffmpeg": {
      "version": "7.1",
      "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "size": 0
    }
  },
  "fullExe": {
    "url": "Clipxton-1.3.3-Portable.exe",
    "sha512": "LNT0pEJ4S3J4pB5OvNioEUOzQykBOvkh0+miWSqRYOr2VRfcWr5tqo9hfWpWIn1R3Ftngkzsx9hgIXWx3DvzUQ==",
    "sha256": "3d2223efe098a51d872d0ea5bc0355c894fe6c04526c779f312dc51f0251eeda",
    "size": 259779644
  },
  "compatibility": {
    "minWindowsVersion": "10",
    "arch": "x64"
  }
}
```

### Route Selection Logic
When checking for updates:
1. If `currentVersion < manifest.minVersion`: Force full-package upgrade via `fullExe.url`.
2. If `worker` or `ffmpeg` versions changed: Download full portable EXE.
3. If only `ui` changed and `patchUrl` is present: Download and apply `Clipxton-${version}-ui-patch.zip`.
4. If manifest is missing or malformed: Gracefully fall back to standard `latest.yml` resolution.

---

## 4. End-to-End Update Lifecycle

```
[1. Background Check]
    │
    ├── 4s after application launch & every 4 hours
    └── Query https://github.com/jarifansathaorko/clipxton-releases/releases/latest/download/ota-manifest.json
         │
         ▼
[2. Update Available]
    │
    ├── Displays Top Notification Banner (State 1) in UI
    └── Banner includes: "Clipxton update available: Version X.X.X is ready to install."
         │
         ▼
[3. User Clicks "Update now"]
    │
    ├── Banner hides; In-App Progress Modal (State 2) displays
    ├── Pre-flight Disk Space Check (Requires package size + 20% buffer)
    ├── Concurrent Download Lock acquired
    └── Streaming Download with real-time speed (MB/s), transferred bytes, and % progress
         │
         ▼
[4. Cryptographic Integrity Verification]
    │
    ├── Compute SHA-512 (full EXE) or SHA-256 (UI patch)
    └── If hash does NOT match manifest: abort, delete temp file, transition to Error Stage
         │
         ▼
[5. Staging & Application]
    │
    ├── Write expected version manifest to %APPDATA%/Clipxton/update-staging/expected-version.json
    ├── UI transitions to State 3 ("Update installed! Restarting Clipxton...")
    ├── Terminate background Python worker process cleanly
    └── Spawn detached updater helper (PowerShell GUI via wscript)
         │
         ▼
[6. External Helper Execution]
    │
    ├── Waits for parent PID to exit (kills if still hanging after 3s)
    ├── Moves current EXE to <name>.exe.bak
    ├── Copies new payload executable to destination
    │    └── IF COPY FAILS: Restores <name>.exe from .bak immediately
    ├── Launches updated executable with --updated argument
    └── Retains .bak for 5 seconds to ensure clean launch
         │
         ▼
[7. Post-Launch Verification]
    │
    ├── Application detects --updated flag on launch
    ├── Validates app.getVersion() === expected-version.json version
    ├── Removes staging directory and cleans up any remaining .bak files
    └── Displays confirmation toast: "Clipxton has been updated to vX.X.X!"
```

---

## 5. Windows Reliability, Safety, and Rollback

### File Locking Protection
Windows prevents modifying or replacing files that are actively executing. The updater resolves this through a multi-stage approach:
1. Payload files are downloaded to `%TEMP%\clipxton-update\`.
2. Electron gracefully initiates shutdown, releasing open file handles.
3. The background Python worker is terminated via `taskkill /F /PID`.
4. An external helper process (detached from Electron) executes.
5. Windows allows **renaming** an open or recently closed file even when direct overwriting fails; the helper renames the existing executable to `.bak` before writing the new binary.

### Rollback Strategy
- If `Copy-Item` fails during update application:
  ```powershell
  if (Test-Path $bak) {
      Move-Item -Path $bak -Destination $OldExe -Force -ErrorAction SilentlyContinue
  }
  ```
- The `.bak` file is retained while the new executable launches.
- Post-launch version verification checks that the running executable actually corresponds to the target release.
- If launched from a read-only directory or removable drive where write permissions are denied, the pre-flight checks fail early without touching the running files.

---

## 6. Release Automation & GitHub Actions Pipeline

The official CI/CD pipeline is configured in `.github/workflows/release.yml`.

### Workflow Stages
1. **Trigger**: Tag push matching `v*` (e.g. `git tag v1.3.4 && git push origin v1.3.4`).
2. **Version Verification**: Verifies `package.json` version matches the Git tag exactly. Fails immediately on mismatch.
3. **Automated Testing**: Runs UI contracts, licensing unit tests, updater contracts, and Python pytest battery.
4. **Worker Compilation**: PyInstaller compiles `src/App.Worker/worker_server.py` into a self-contained distribution.
5. **Portable Executable Packaging**: `electron-builder` packages `Clipxton-${version}-Portable.exe`.
6. **Checksum Generation**: Calculates SHA-256 hashes of all binaries into `SHA256SUMS.txt`.
7. **OTA Manifest Generation**: `node tools/generate_ota_manifest.js` computes SHA-512, SHA-256, component metadata, and writes `dist/ota-manifest.json`.
8. **UI Patch Generation**: `node tools/create_ui_patch.js` packages lightweight UI assets into `dist/Clipxton-${version}-ui-patch.zip`.
9. **Pre-Publish Validation**: Asserts all mandatory assets exist before uploading:
   - `dist/Clipxton-${version}-Portable.exe`
   - `dist/latest.yml`
   - `dist/ota-manifest.json`
   - `dist/SHA256SUMS.txt`
10. **Publication Order**: Uploads executable binaries and patch ZIPs first; uploads `ota-manifest.json` and `latest.yml` last so clients never discover a release before artifacts are ready.
11. **Post-Publish Verification**: Performs anonymous HTTP GET checks to confirm public availability of release metadata.

---

## 7. How to Publish a Release

To release a new version of Clipxton:

1. Update the version number in `src/App.UI/package.json`:
   ```json
   "version": "1.3.5"
   ```
2. Build and verify locally (optional but recommended):
   ```powershell
   .\build-windows.ps1
   ```
3. Commit and tag:
   ```bash
   git add src/App.UI/package.json
   git commit -m "chore: bump version to 1.3.5"
   git tag v1.3.5
   git push origin master
   git push origin v1.3.5
   ```
4. GitHub Actions will execute the release workflow, publish to the private repository, and replicate to the public `clipxton-releases` repository.

### Manual Release Publishing Utility
If GitHub Actions is not used, releases can be published directly from the build machine using:
```powershell
node tools/publish_release.js
```
The utility automatically discovers credentials via Git Credential Manager or the `GITHUB_TOKEN` / `RELEASE_TOKEN` environment variables.

---

## 8. Verification & Test Suite Summary

The automated updater test battery is located at `tests/unit/test_updater.js`.

To run the suite:
```powershell
Set-Location "e:\project\Clipxton\src\App.UI"
node ..\..\tests\unit\test_updater.js
```

All 18 comprehensive tests pass:
- **Test 1**: Semantic Version Comparison (detects newer, equal, and older versions)
- **Test 2**: `latest.yml` Schema & Parsing (validates metadata structure)
- **Test 3**: SHA-512 Cryptographic Verification (detects corrupted binary payloads)
- **Test 4**: UpdateManager State Lifecycle Transitions
- **Test 5**: User Download Cancellation Handling
- **Test 6**: Portable vs Installed NSIS Environment Detection
- **Test 7**: Offline Resilience & Humanized Errors
- **Test 8**: Pre-Restart Worker Cleanup Contract
- **Test 9**: External Updater Helper Script Generation & Rollback Contracts
- **Test 10**: In-App Portable Artifact Resolution & SHA-512 Verification Contracts
- **Test 11**: OTA Update UI States (State 1 Banner & State 2/3 Modal Contracts)
- **Test 12**: Disk Space Check Logic (rejects download when space is insufficient)
- **Test 13**: Concurrent Download Lock Prevention (prevents simultaneous duplicate downloads)
- **Test 14**: OTA Manifest Schema Validation (detects malformed manifests)
- **Test 15**: OTA Update Path Selection (selects UI patch vs full EXE)
- **Test 16**: Rollback Safety (backup file preserved until version verified)
- **Test 17**: User Data Preservation (ensures update process respects `%APPDATA%`)
- **Test 18**: Release Pipeline Pre-publish Validation (validates all mandatory assets exist)

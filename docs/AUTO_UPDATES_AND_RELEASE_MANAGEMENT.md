# Clipxton Automatic Updates & Release Management Guide

## 1. Overview & Security Architecture

Clipxton is a commercial Windows desktop application designed with a **privacy-first, dual-repository architecture** that cleanly separates private proprietary source code from public distribution channels.

### The Private Source vs Public Distribution Problem

In standard Electron deployments using `electron-updater` with the GitHub provider:
- If the source repository is **private**, GitHub's Releases API requires an `Authorization: token <PAT>` header with full `repo` read permissions to view releases and download binaries.
- **Embedding a personal access token into the desktop client is a severe security vulnerability**, as any user or reverse engineer could extract the token from the packaged binary and gain read/write access to private source code, secrets, and repository configuration.

### The Dual-Repository Architecture Solution

```mermaid
flowchart TD
    subgraph Private["Private Source Repository (jarifansathaorko/Clipxton)"]
        SourceCode["Proprietary Source Code & Python Worker"]
        Workflow["GitHub Actions CI Workflow (.github/workflows/release.yml)"]
        PrivateRelease["Private Draft/Tags (Optional)"]
    end

    subgraph CI["GitHub Actions CI Runner (Windows x64)"]
        TestPass["Automated Tests (UI, Licensing, Pytest)"]
        Builder["electron-builder --win (NSIS & Portable)"]
        Manifest["latest.yml (SHA-512) & SHA256SUMS.txt"]
    end

    subgraph Public["Public Distribution Repository (jarifansathaorko/clipxton-releases)"]
        PublicRelease["Public GitHub Release (vX.Y.Z)"]
        PublicAssets["NSIS Setup.exe, Portable.exe, latest.yml"]
    end

    subgraph Client["Installed Desktop Client (Customer Machine)"]
        UpdaterEngine["electron-updater (Anonymous HTTP GET)"]
        VerifySHA["SHA-512 Checksum Verification"]
        UserConsent["User Consent Native Dialogs"]
        NSISInstall["Safe In-Place NSIS Update Lifecycle"]
    end

    Workflow --> TestPass
    TestPass --> Builder
    Builder --> Manifest
    Manifest -->|Published via Workflow Secret| PublicAssets
    PublicAssets -->|Anonymous GET (No Token)| UpdaterEngine
    UpdaterEngine --> VerifySHA
    VerifySHA --> UserConsent
    UserConsent --> NSISInstall
```

1. **Source Code Repository (`jarifansathaorko/Clipxton`)**:
   - **Visibility**: 100% **Private**.
   - Contains all Electron frontend code, Python worker modules, Whisper transcription pipelines, build scripts, and tests.
   - Closed to the public; only authorized repository collaborators have access.
2. **Distribution Repository (`jarifansathaorko/clipxton-releases`)**:
   - **Visibility**: **Public**.
   - Contains **ONLY** published release artifacts: `Clipxton-${version}-Setup.exe`, `Clipxton-${version}-Portable.exe`, `latest.yml`, and `SHA256SUMS.txt`.
   - **Zero source code** is ever pushed to this repository.
   - Customers' desktop applications download updates anonymously over standard HTTPS without any API keys or tokens.

---

## 2. Update Lifecycle & User Experience

Clipxton prioritizes user sovereignty: **updates are never downloaded or installed in the background without explicit user permission.**

### A. Update Discovery
Update checks occur in two ways:
1. **At Startup (Silent Check)**:
   - 4 seconds after application launch (allowing instant UI responsiveness), `updateManager.checkForUpdates(false)` performs a non-blocking check.
   - If no update is available, no dialogs or toasts disturb the user.
   - If an update is found, the user is notified.
2. **Manual Check (`Help > Check for Updates...`)**:
   - Available from the native Windows Application Menu (`Help > Check for Updates...`) and from `Settings > General > Application Updates`.
   - Always provides immediate visual feedback (shows "Checking for updates...", followed by "You're up to date", or the update prompt).

### B. User Consent Dialogs

#### 1. Update Available Dialog
When an update is detected, Clipxton presents a native prompt:
- **Title**: Update Available
- **Message**: A new version of Clipxton is available!
- **Details**:
  - Current Version: e.g. `v1.0.0`
  - New Version: e.g. `v1.0.1`
  - Release Notes (changelog)
- **Options**:
  - **`Download Now`**: Initiates background streaming download.
  - **`Later`**: Dismisses prompt; no data is downloaded.

#### 2. Download Progress State
- Displays real-time download progress in `Settings > General`:
  - Transferred bytes / Total bytes (e.g. `128.4 MB / 304.0 MB`)
  - Percentage progress bar (`0%` to `100%`)
  - Download speed (MB/s)
- Users can cancel the download at any time, returning the application to the `available` state without corrupting local files.

#### 3. Update Downloaded Dialog
When the download finishes and passes SHA-512 verification:
- **Title**: Update Ready to Install
- **Message**: Clipxton vX.Y.Z has finished downloading.
- **Details**: Package verified with SHA-512 checksum. Ready to restart.
- **Options**:
  - **`Restart & Install Now`**:
    1. Triggers pre-restart worker cleanup (`cleanupWorker()`), safely stopping Python processes and flushing any pending project states.
    2. Invokes `autoUpdater.quitAndInstall(false, true)` to launch the NSIS installer and automatically relaunch Clipxton after update completion.
  - **`Install on Exit`**:
    - The update will automatically and silently apply the next time the user closes Clipxton.

---

## 3. Installed NSIS vs Portable Build Behavior

| Feature | Installed NSIS Edition (`Clipxton-*-Setup.exe`) | Standalone Portable Edition (`Clipxton-*-Portable.exe`) |
| :--- | :--- | :--- |
| **Installation Path** | `%LOCALAPPDATA%\Programs\clipxton` | Any directory (e.g., USB drive, Downloads) |
| **In-Place Auto-Update** | **Supported** via `electron-updater` | **Not Supported** (OS kernel locks running single-binary EXE) |
| **Update Notification** | Shows native dialog with changelog | Shows native dialog with changelog |
| **Download Action** | Downloads `.exe` in background | Opens GitHub Releases download page in default browser |
| **Installation Action** | Restarts and applies NSIS upgrade | User replaces their single `.exe` file manually |

> [!IMPORTANT]
> The update manager automatically checks `process.env.PORTABLE_EXECUTABLE_DIR` and `process.env.PORTABLE_EXECUTABLE_FILE`. If portable mode is detected, the application will **never** attempt an in-place `quitAndInstall()` (which would crash or fail due to Windows file locks). Instead, it cleanly directs the user to the direct download link.

---

## 4. Cryptographic Integrity & Key Management

### A. SHA-512 Binary Checksums (`latest.yml`)
When electron-builder packages the Windows NSIS installer, it generates `dist/latest.yml`:
```yaml
version: 1.0.1
files:
  - url: Clipxton-1.0.1-Setup.exe
    sha512: <Base64-encoded SHA-512 Hash>
    size: 318714880
path: Clipxton-1.0.1-Setup.exe
sha512: <Base64-encoded SHA-512 Hash>
releaseDate: '2026-10-26T12:00:00.000Z'
```

1. `electron-updater` fetches `latest.yml` over TLS.
2. During download, it computes the SHA-512 digest of every received chunk.
3. If the resulting hash does not match `latest.yml` character-for-character, the download is immediately discarded with an integrity error (`sha512 checksum mismatch`).
4. This guarantees that corrupted downloads or man-in-the-middle attacks cannot execute malicious binaries on the customer's machine.

### B. Windows Authenticode Code Signing
For production Windows releases:
- Set GitHub Actions repository secrets:
  - `CSC_LINK`: Base64-encoded `.pfx` or `.p12` certificate.
  - `CSC_KEY_PASSWORD`: Password for the `.pfx` certificate.
- When configured, `electron-builder` automatically signs `Clipxton.exe`, `worker_server.exe`, and the NSIS installer with an EV or standard Authenticode certificate, preventing Windows SmartScreen unknown publisher warnings.
- Without a certificate, electron-builder skips code signing while SHA-512 and SHA-256 integrity checks continue to protect package validity.

---

## 5. Offline Resilience & Error Handling

Clipxton handles all network failure modes gracefully without freezing the UI:
- **Offline / Disconnected**: If the computer has no internet access, `net::ERR_INTERNET_DISCONNECTED` is caught and humanized to: *"Unable to reach update server. Please check your internet connection."*
- **Network Timeouts**: Requests time out cleanly after 15 seconds.
- **Missing Metadata (404)**: If `latest.yml` is missing or the release is being prepared, reports *"Update metadata not found on the release server."*
- **Corrupted Downloads**: Automatically purges temporary download caches on error so subsequent attempts start fresh.
- **Log File**: All updater activity is recorded in `%APPDATA%\Clipxton\logs\updater.log` for customer support diagnostics.

---

## 6. GitHub Actions CI/CD Publishing Workflow

The workflow at [`.github/workflows/release.yml`](file:///e:/project/Clipxton/.github/workflows/release.yml) automates the entire release pipeline:

### Triggering a Release
Releases are triggered strictly by pushing an immutable semantic version tag:
```bash
git tag -a v1.0.1 -m "Release v1.0.1: Bug fixes and performance improvements"
git push origin v1.0.1
```

### Workflow Execution Stages
1. **Environment Setup**: Provisions Windows x64 runner with Python 3.11, Node.js 20, and FFmpeg.
2. **Automated Verification Battery**:
   - Runs UI structure and contract verification.
   - Runs Ed25519 offline licensing unit tests (12 tests).
   - Runs Cloudflare D1 online licensing unit tests (10 tests).
   - Runs Auto-Updater unit tests (8 tests).
   - Runs Python core and worker pytest suite (29 tests).
3. **Compilation**:
   - PyInstaller compiles Python worker into standalone `worker_server.exe`.
   - `electron-builder --win` compiles NSIS Installer and Portable binaries.
   - Generates `latest.yml` with SHA-512 checksums.
   - Generates `SHA256SUMS.txt` manifest.
4. **Publishing**:
   - Publishes release assets to `jarifansathaorko/Clipxton` (private).
   - Replicates public assets (`.exe`, `latest.yml`, `SHA256SUMS.txt`) to `jarifansathaorko/clipxton-releases` (public).

---

## 7. Versioning, Immutability & Rollback Procedures

### Semantic Versioning Rules (SemVer)
- **Patch (`1.0.X`)**: Bug fixes, security patches, minor UI adjustments.
- **Minor (`1.X.0`)**: New features, new AI model support, additional subtitle styles (backward compatible).
- **Major (`X.0.0`)**: Breaking changes in project manifest schemas or major architectural updates.

### Immutability Policy
- **Never mutate, replace, or force-push an existing version tag** once published to production.
- Deleting or changing a tag in place breaks electron-updater's checksum cache and leads to integrity verification failures on customer machines.

### Rollback / Recovery Procedure
If a published release (e.g., `v1.0.1`) is discovered to contain a critical defect:
1. **Do NOT delete `v1.0.1`** from GitHub Releases.
2. Revert the problematic commit on `master`:
   ```bash
   git revert <commit-hash>
   ```
3. Bump the version to a higher patch version (e.g., `v1.0.2`) in `src/App.UI/package.json`:
   ```json
   "version": "1.0.2"
   ```
4. Commit and push tag `v1.0.2`:
   ```bash
   git commit -am "fix: revert regression in v1.0.1 and bump to v1.0.2"
   git tag -a v1.0.2 -m "Release v1.0.2: Rollback and fix for v1.0.1 regression"
   git push origin master
   git push origin v1.0.2
   ```
5. GitHub Actions will automatically compile `v1.0.2`, publish the new `latest.yml`, and all installed instances of both `v1.0.0` and `v1.0.1` will cleanly upgrade forward to `v1.0.2`.

---

## 8. Verification & Testing Checklist

| Test Case | Scope | Execution Command | Result |
| :--- | :--- | :--- | :--- |
| **Semantic Version Ordering** | `compareVersions()` logic | `npm test` | **Passed** |
| **`latest.yml` Parsing & Schema** | Metadata verification | `npm test` | **Passed** |
| **SHA-512 Checksum Integrity** | Cryptographic tampering detection | `npm test` | **Passed** |
| **Portable vs NSIS Detection** | Environment routing | `npm test` | **Passed** |
| **Download Cancellation** | CancellationToken handling | `npm test` | **Passed** |
| **Error Humanization** | Offline/Timeout messaging | `npm test` | **Passed** |
| **Worker Pre-Restart Cleanup** | Graceful daemon shutdown | `npm test` | **Passed** |
| **UI Structure & Menu Contracts** | DOM & IPC bridge verification | `npm test` | **Passed** |
| **Python Worker & Engine Suite** | Core clipping pipeline | `pytest` | **29 Passed (100%)** |

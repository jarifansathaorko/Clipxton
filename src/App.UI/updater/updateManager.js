/**
 * Clipxton Automatic Update Manager
 * 
 * Features:
 * - Seamless Over-The-Air (OTA) in-app update experience for Portable and Installed builds
 * - Anonymous, zero-token public release checks against public releases repo (clipxton-releases)
 * - Cryptographic SHA-512 checksum integrity verification before installation
 * - In-app download streaming with real-time percentage progress
 * - External updater helper with PID wait, automatic backup, swap, and rollback resilience
 * - Clean background worker shutdown before restart
 * - Structured logging to userData/logs/updater.log
 * - OTA manifest support for selective UI-only patches
 * - Disk space pre-check before download
 * - Concurrent download lock
 * - Post-install version verification via --updated flag
 */

const electron = require('electron');
const app = electron && electron.app ? electron.app : {
  getVersion: () => '1.1.0',
  getPath: (name) => path.join(require('os').tmpdir(), 'clipxton-test-' + (name || 'userData')),
  isPackaged: false,
  quit: () => {}
};
const dialog = electron && electron.dialog ? electron.dialog : {};
const shell = electron && electron.shell ? electron.shell : {};
const ipcMain = electron && electron.ipcMain ? electron.ipcMain : { handle: () => {} };

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const https = require('https');
const { spawn, execFileSync } = require('child_process');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (e) {
  console.warn('[Updater] electron-updater module not available:', e.message);
}

class UpdateManager {
  constructor() {
    this.mainWindow = null;
    this.cleanupCallback = null;
    this.cancellationToken = null;
    this.activeRequest = null;
    this.isManualCheck = false;
    this._downloadLock = false;
    this._retryScheduled = false;

    this.state = {
      status: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
      currentVersion: this.getActiveVersion(),
      availableVersion: null,
      releaseNotes: null,
      releaseDate: null,
      artifactUrl: null,
      artifactFilename: null,
      artifactSha512: null,
      artifactSize: 0,
      downloadedFilePath: null,
      downloadProgress: null,
      error: null,
      isPortable: this.isPortableBuild(),
      lastCheckTime: null,
      downloadedViaAutoUpdater: false,
      uiPatchStaged: false
    };

    this.logFile = null;
    this._initLogging();
  }

  getActiveVersion() {
    try {
      const userData = app.getPath('userData');
      const manifestFile = path.join(userData, 'runtime-ui', 'current', 'runtime-ui-manifest.json');
      if (fs.existsSync(manifestFile)) {
        const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
        if (manifest && manifest.version && this._isNewerVersion(manifest.version, app.getVersion())) {
          return manifest.version;
        }
      }
    } catch (_) {}
    return app.getVersion();
  }

  _initLogging() {
    try {
      const logsDir = path.join(app.getPath('userData'), 'logs');
      if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
      }
      this.logFile = path.join(logsDir, 'updater.log');
    } catch (e) {
      console.warn('[Updater] Failed to initialize updater log path:', e.message);
    }
  }

  log(level, message, meta = null) {
    const ts = new Date().toISOString();
    const metaStr = meta ? ' ' + JSON.stringify(meta) : '';
    const formatted = `[${ts}] [${level.toUpperCase()}] ${message}${metaStr}`;
    console.log(`[Updater] ${formatted}`);
    if (this.logFile) {
      try {
        fs.appendFileSync(this.logFile, formatted + '\n', 'utf8');
      } catch (e) {}
    }
  }

  isPortableBuild() {
    return Boolean(
      process.env.PORTABLE_EXECUTABLE_DIR ||
      process.env.PORTABLE_EXECUTABLE_FILE ||
      process.env.PORTABLE_EXECUTABLE_APP_FILENAME
    );
  }

  _isNewerVersion(remote, current) {
    if (!remote) return false;
    if (!current) return true;
    const clean = v => String(v).replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
    const [maj1 = 0, min1 = 0, pat1 = 0] = clean(remote);
    const [maj2 = 0, min2 = 0, pat2 = 0] = clean(current);
    if (maj1 !== maj2) return maj1 > maj2;
    if (min1 !== min2) return min1 > min2;
    return pat1 > pat2;
  }

  /**
   * Check available disk space on the drive containing the given path.
   * @param {number} requiredBytes - Bytes needed (artifact size + 20% buffer handled by caller)
   * @returns {{ ok: boolean, available: number, required: number }}
   */
  async _checkDiskSpace(requiredBytes) {
    try {
      // Use PowerShell to query free space on the target drive
      const tempDir = app.getPath('temp');
      const driveLetter = path.parse(tempDir).root.replace(/\\/g, '');
      const psCmd = `(Get-PSDrive -Name '${driveLetter.replace(':', '')}' | Select-Object -ExpandProperty Free)`;
      let freeBytes = 0;
      try {
        const output = execFileSync('powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          psCmd
        ], { timeout: 8000, encoding: 'utf8' });
        freeBytes = parseInt(output.trim(), 10) || 0;
      } catch (psErr) {
        this.log('warn', `Disk space PowerShell check failed: ${psErr.message}. Assuming sufficient space.`);
        return { ok: true, available: Infinity, required: requiredBytes };
      }

      const ok = freeBytes >= requiredBytes;
      if (!ok) {
        this.log('warn', `Insufficient disk space. Available: ${freeBytes} bytes, Required: ${requiredBytes} bytes.`);
      }
      return { ok, available: freeBytes, required: requiredBytes };
    } catch (err) {
      this.log('warn', `Disk space check error: ${err.message}. Assuming sufficient space.`);
      return { ok: true, available: Infinity, required: requiredBytes };
    }
  }

  init(mainWindow, options = {}) {
    this.mainWindow = mainWindow;
    this.cleanupCallback = options.onBeforeRestart || null;

    // Apply staged UI patch files if present (from a previous ui-patch download)
    this._applyStagedUiPatch();

    if (autoUpdater) {
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = false;
      autoUpdater.allowPrerelease = false;
      autoUpdater.allowDowngrade = false;
      autoUpdater.logger = {
        info: (msg) => this.log('info', msg),
        warn: (msg) => this.log('warn', msg),
        error: (msg) => this.log('error', msg)
      };

      autoUpdater.on('checking-for-update', () => {
        this.state.status = 'checking';
        this.state.error = null;
        this.log('info', 'autoUpdater checking for updates...');
        this._notifyRenderer();
      });

      autoUpdater.on('update-available', (info) => {
        this.state.status = 'available';
        this.state.error = null;
        this.state.availableVersion = info.version;
        this.state.releaseDate = info.releaseDate || null;
        if (info.files && info.files[0]) {
          this.state.artifactFilename = path.basename(info.files[0].url || info.path || '');
          this.state.artifactSha512 = info.files[0].sha512 || info.sha512 || null;
          this.state.artifactSize = info.files[0].size || 0;
          this.state.artifactUrl = `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v${info.version}/${this.state.artifactFilename}`;
        }
        this.log('info', `autoUpdater emitted update-available: v${info.version}`);
        this._notifyRenderer();
      });

      autoUpdater.on('update-not-available', (info) => {
        this.state.status = 'not-available';
        this.state.error = null;
        this.state.lastCheckTime = new Date().toISOString();
        this.log('info', `autoUpdater emitted update-not-available (v${this.state.currentVersion} is up to date).`);
        this._notifyRenderer();
      });

      autoUpdater.on('download-progress', (progressObj) => {
        this.state.status = 'downloading';
        this.state.downloadProgress = {
          percent: Math.round(progressObj.percent || 0),
          bytesPerSecond: progressObj.bytesPerSecond || 0,
          transferred: progressObj.transferred || 0,
          total: progressObj.total || 0
        };
        this._notifyRenderer();
      });

      autoUpdater.on('update-downloaded', (info) => {
        this.state.status = 'downloaded';
        this.state.downloadProgress = { percent: 100 };
        this.state.downloadedViaAutoUpdater = true;
        this.log('info', `Update downloaded successfully via autoUpdater: v${info.version}`);
        this._notifyRenderer();
      });

      autoUpdater.on('error', (err) => {
        const errMsg = err == null ? 'Unknown updater error' : (err.message || String(err));
        if (errMsg.includes('app-update.yml')) {
          this.log('info', 'Unpacked directory build detected without app-update.yml.');
          return;
        }
        this.state.status = 'error';
        this.state.error = this._humanizeError(errMsg);
        this.log('error', `autoUpdater error: ${errMsg}`);
        this._notifyRenderer();
      });
    }

    this._registerIpc();
  }

  /**
   * Apply any staged UI patch files on startup.
   * Called from init() before registering IPC.
   */
  _applyStagedUiPatch() {
    try {
      const stagingDir = path.join(app.getPath('userData'), 'update-staging');
      if (!fs.existsSync(stagingDir)) return;

      const stageManifest = path.join(stagingDir, 'patch-manifest.json');
      if (!fs.existsSync(stageManifest)) return;

      const manifest = JSON.parse(fs.readFileSync(stageManifest, 'utf8'));
      this.log('info', `Applying staged UI patch v${manifest.version || 'unknown'}...`);

      // Determine destination: resources/app.asar or resources/app directory
      const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
      let resourcesDir = null;
      if (portableDir) {
        resourcesDir = path.join(portableDir, 'resources');
      } else if (process.resourcesPath) {
        resourcesDir = process.resourcesPath;
      }

      if (!resourcesDir || !fs.existsSync(resourcesDir)) {
        this.log('warn', 'Could not determine resources directory for staged patch. Skipping.');
        return;
      }

      // Copy staged files into resources
      const stagedFiles = manifest.files || [];
      for (const rel of stagedFiles) {
        const src = path.join(stagingDir, 'files', rel);
        const dest = path.join(resourcesDir, rel);
        if (fs.existsSync(src)) {
          const destDir = path.dirname(dest);
          if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
          fs.copyFileSync(src, dest);
        }
      }

      this.log('info', 'Staged UI patch applied successfully.');

      // Clean up staging directory
      try {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch (cleanErr) {
        this.log('warn', `Failed to clean staging directory: ${cleanErr.message}`);
      }
    } catch (e) {
      this.log('warn', `Failed to apply staged UI patch: ${e.message}`);
    }
  }

  _registerIpc() {
    ipcMain.handle('updater:check', (_, isManual = true) => this.checkForUpdates(isManual));
    ipcMain.handle('updater:download', () => this.downloadUpdate());
    ipcMain.handle('updater:cancelDownload', () => this.cancelDownload());
    ipcMain.handle('updater:quitAndInstall', () => this.quitAndInstall());
    ipcMain.handle('updater:getStatus', () => this.getStatus());
    ipcMain.handle('updater:getVersion', () => this.getActiveVersion());
  }

  _notifyRenderer() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      try {
        this.mainWindow.webContents.send('updater:status-changed', this.getStatus());
      } catch (e) {}
    }
  }

  getStatus() {
    return { ...this.state };
  }

  _formatReleaseNotes(notes) {
    if (!notes) return 'No release notes provided for this version.';
    if (typeof notes === 'string') return notes;
    if (Array.isArray(notes)) {
      return notes.map(n => typeof n === 'string' ? n : (n.note || '')).filter(Boolean).join('\n\n');
    }
    return String(notes);
  }

  _humanizeError(rawError) {
    const lower = (rawError || '').toLowerCase();
    if (lower.includes('net::err_internet_disconnected') || lower.includes('enotfound') || lower.includes('offline')) {
      return 'Unable to reach update server. Please check your internet connection.';
    }
    if (lower.includes('etimedout') || lower.includes('timeout')) {
      return 'Connection timed out while checking for updates.';
    }
    if (lower.includes('404') || lower.includes('cannot find')) {
      return 'Update metadata not found on the release server.';
    }
    if (lower.includes('sha512') || lower.includes('integrity') || lower.includes('verification failed')) {
      return 'Downloaded package failed integrity verification. The file may be corrupted.';
    }
    if (lower.includes('app-update.yml') || lower.includes('enoent')) {
      return 'Unable to reach the update service. Please check your internet connection.';
    }
    if (lower.includes('insufficient disk space')) {
      return rawError;
    }
    return rawError;
  }

  _fetchLatestYml() {
    return new Promise((resolve, reject) => {
      const getWithRedirect = (url, redirectCount = 0) => {
        if (redirectCount > 6) {
          return reject(new Error('Too many redirects while checking update server.'));
        }
        const req = https.get(url, {
          headers: {
            'User-Agent': 'Clipxton-Desktop-Client',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          },
          timeout: 10000
        }, (res) => {
          if ([301, 302, 307, 308].includes(res.statusCode)) {
            const loc = res.headers.location;
            if (!loc) return reject(new Error('Redirect without location header.'));
            return getWithRedirect(loc, redirectCount + 1);
          }
          if (res.statusCode !== 200) {
            return reject(new Error(`Update server returned HTTP ${res.statusCode}`));
          }
          let data = '';
          res.on('data', chunk => { data += chunk; });
          res.on('end', () => resolve(data));
        });
        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Connection timed out while checking update server.'));
        });
      };
      getWithRedirect(`https://github.com/jarifansathaorko/clipxton-releases/releases/latest/download/latest.yml?_cb=${Date.now()}`);
    });
  }

  /**
   * Fetch and parse the OTA manifest JSON.
   * Returns structured component info or null if absent/malformed.
   * Expected shape: { version, channel, components: { ui, worker, ffmpeg }, fullExe, releaseNotes, minVersion }
   */
  async _checkOtaManifest() {
    return new Promise((resolve) => {
      const OTA_MANIFEST_URL = `https://github.com/jarifansathaorko/clipxton-releases/releases/latest/download/ota-manifest.json?_cb=${Date.now()}`;

      const getWithRedirect = (url, redirectCount = 0) => {
        if (redirectCount > 6) {
          this.log('warn', 'OTA manifest: too many redirects, falling back.');
          return resolve(null);
        }
        const req = https.get(url, {
          headers: {
            'User-Agent': 'Clipxton-Desktop-Client',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          },
          timeout: 10000
        }, (res) => {
          if ([301, 302, 307, 308].includes(res.statusCode)) {
            const loc = res.headers.location;
            if (!loc) { resolve(null); return; }
            return getWithRedirect(loc, redirectCount + 1);
          }
          if (res.statusCode === 404) {
            this.log('info', 'OTA manifest not found (404). Falling back to latest.yml.');
            return resolve(null);
          }
          if (res.statusCode !== 200) {
            this.log('warn', `OTA manifest returned HTTP ${res.statusCode}. Falling back.`);
            return resolve(null);
          }
          let data = '';
          res.on('data', chunk => { data += chunk; });
          res.on('end', () => {
            try {
              const manifest = JSON.parse(data);
              // Validate required fields
              if (
                typeof manifest.version !== 'string' ||
                !manifest.components ||
                typeof manifest.components !== 'object' ||
                !manifest.fullExe ||
                typeof manifest.fullExe.url !== 'string'
              ) {
                this.log('warn', 'OTA manifest schema invalid. Falling back to latest.yml.');
                return resolve(null);
              }
              this.log('info', `OTA manifest fetched: v${manifest.version} channel=${manifest.channel || 'stable'}`);
              resolve({
                version: manifest.version,
                channel: manifest.channel || 'stable',
                components: {
                  ui: manifest.components.ui || null,
                  worker: manifest.components.worker || null,
                  ffmpeg: manifest.components.ffmpeg || null
                },
                fullExe: manifest.fullExe,
                releaseNotes: manifest.releaseNotes || null,
                minVersion: manifest.minVersion || null
              });
            } catch (parseErr) {
              this.log('warn', `OTA manifest JSON parse error: ${parseErr.message}. Falling back.`);
              resolve(null);
            }
          });
        });
        req.on('error', (err) => {
          this.log('warn', `OTA manifest fetch error: ${err.message}. Falling back.`);
          resolve(null);
        });
        req.on('timeout', () => {
          req.destroy();
          this.log('warn', 'OTA manifest fetch timed out. Falling back.');
          resolve(null);
        });
      };

      getWithRedirect(OTA_MANIFEST_URL);
    });
  }

  /**
   * Safely resolve raw artifact URL to a valid, fully-qualified HTTPS download URL.
   * Prevents relative filename TypeError: Invalid URL in Node https.get.
   */
  _resolveDownloadUrl(rawUrl, version, fallbackFilename) {
    if (rawUrl && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))) {
      return rawUrl;
    }
    const cleanVer = (version || this.state.availableVersion || 'latest').replace(/^v/, '');
    const filename = rawUrl ? path.basename(rawUrl) : (fallbackFilename || `Clipxton-${cleanVer}-Portable.exe`);
    return `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v${cleanVer}/${filename}`;
  }

  /**
   * Decide which update path to take based on the OTA manifest and current version.
   * @param {object} manifest - Parsed OTA manifest
   * @param {string} currentVersion
   * @returns {{ type: 'ui-patch'|'full-exe', url: string, hash: string } | null}
   */
  _selectUpdatePath(manifest, currentVersion) {
    if (!manifest) return null;

    const cleanVer = (manifest.version || 'latest').replace(/^v/, '');
    const exeUrl = this._resolveDownloadUrl(manifest.fullExe && manifest.fullExe.url, cleanVer);

    // Force full update if current version is older than minVersion
    if (manifest.minVersion && this._isNewerVersion(manifest.minVersion, currentVersion)) {
      this.log('info', `Forced full update: current v${currentVersion} < minVersion v${manifest.minVersion}`);
      return {
        type: 'full-exe',
        version: manifest.version,
        url: exeUrl,
        hash: manifest.fullExe.sha512 || manifest.fullExe.sha256 || null,
        size: (manifest.fullExe && manifest.fullExe.size) || 0
      };
    }

    const uiComp = manifest.components && manifest.components.ui;
    const workerComp = manifest.components && manifest.components.worker;
    const ffmpegComp = manifest.components && manifest.components.ffmpeg;

    // Check if worker requires binary upgrade
    const workerNeedsUpdate = Boolean(
      (workerComp && workerComp.changed === true) ||
      (workerComp && workerComp.minRequiredVersion && this._isNewerVersion(workerComp.minRequiredVersion, currentVersion)) ||
      (workerComp && workerComp.changed !== false && workerComp.version && this._isNewerVersion(workerComp.version, currentVersion))
    );

    // FFmpeg is a static utility (v7.1); it only needs update if explicitly flagged as changed or incompatible
    const ffmpegNeedsUpdate = Boolean(
      (ffmpegComp && ffmpegComp.changed === true) ||
      (ffmpegComp && ffmpegComp.minRequiredVersion && this._isNewerVersion(ffmpegComp.minRequiredVersion, currentVersion))
    );

    const uiNeedsUpdate = Boolean(uiComp && uiComp.version && this._isNewerVersion(uiComp.version, currentVersion));

    if (uiNeedsUpdate && !workerNeedsUpdate && !ffmpegNeedsUpdate && uiComp.patchUrl) {
      this.log('info', `UI-only patch available for v${uiComp.version}`);
      return {
        type: 'ui-patch',
        version: uiComp.version,
        url: this._resolveDownloadUrl(uiComp.patchUrl, cleanVer),
        hash: uiComp.patchSha256 || uiComp.sha256 || null,
        size: uiComp.patchSize || 0
      };
    }

    // Fall back to full EXE
    this.log('info', 'Full EXE update path selected.');
    return {
      type: 'full-exe',
      version: manifest.version,
      url: exeUrl,
      hash: manifest.fullExe.sha512 || manifest.fullExe.sha256 || null,
      size: (manifest.fullExe && manifest.fullExe.size) || 0
    };
  }

  /**
   * Download a UI-only patch zip, verify SHA-256, stage it for application on next startup.
   * @param {{ url: string, hash: string|null }} patchInfo
   */
  async _downloadAndApplyUiPatch(patchInfo) {
    const resolvedUrl = this._resolveDownloadUrl(patchInfo.url, this.state.availableVersion);
    this.log('info', `Downloading UI patch from: ${resolvedUrl}`);

    const tempDir = path.join(app.getPath('temp'), 'clipxton-update');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    const patchPath = path.join(tempDir, 'ui-patch.zip');
    const userData = app.getPath('userData');
    const runtimeUiDir = path.join(userData, 'runtime-ui');
    const stagingDir = path.join(runtimeUiDir, 'staging');
    const currentDir = path.join(runtimeUiDir, 'current');

    let totalBytes = patchInfo.size || 0;
    let transferredBytes = 0;
    let lastProgressTime = Date.now();
    let lastTransferred = 0;

    // Download the patch zip
    await new Promise((resolve, reject) => {
      const fileStream = fs.createWriteStream(patchPath);
      const hash = crypto.createHash('sha256');

      const getWithRedirect = (url, redirectCount = 0) => {
        if (redirectCount > 6) {
          fileStream.close();
          return reject(new Error('Too many redirects downloading UI patch.'));
        }
        const req = https.get(url, { headers: { 'User-Agent': 'Clipxton-Desktop-Client' } }, (res) => {
          if ([301, 302, 307, 308].includes(res.statusCode)) {
            const loc = res.headers.location;
            if (!loc) { fileStream.close(); return reject(new Error('Redirect without location.')); }
            return getWithRedirect(loc, redirectCount + 1);
          }
          if (res.statusCode !== 200) {
            fileStream.close();
            return reject(new Error(`UI patch server returned HTTP ${res.statusCode}`));
          }

          const headerLen = parseInt(res.headers['content-length'], 10);
          if (headerLen && !isNaN(headerLen)) {
            totalBytes = headerLen;
          }

          res.on('data', chunk => {
            fileStream.write(chunk);
            hash.update(chunk);
            transferredBytes += chunk.length;

            const now = Date.now();
            if (now - lastProgressTime >= 200 || (totalBytes > 0 && transferredBytes >= totalBytes)) {
              const elapsedSec = (now - lastProgressTime) / 1000;
              const bytesDiff = transferredBytes - lastTransferred;
              const speed = elapsedSec > 0 ? Math.round(bytesDiff / elapsedSec) : 0;
              const percent = totalBytes > 0 ? Math.min(100, Math.round((transferredBytes / totalBytes) * 100)) : 50;

              this.state.downloadProgress = {
                percent,
                bytesPerSecond: speed,
                transferred: transferredBytes,
                total: totalBytes
              };
              lastProgressTime = now;
              lastTransferred = transferredBytes;
              this._notifyRenderer();
            }
          });

          res.on('end', () => {
            fileStream.end(() => {
              if (patchInfo.hash) {
                const computed = hash.digest('hex');
                if (computed !== patchInfo.hash) {
                  try { fs.unlinkSync(patchPath); } catch (_) {}
                  return reject(new Error('UI patch SHA-256 integrity check failed.'));
                }
              }
              resolve();
            });
          });
          res.on('error', (err) => { fileStream.close(); reject(err); });
        });
        this.activeRequest = req;
        req.on('error', (err) => { fileStream.close(); reject(err); });
      };
      getWithRedirect(resolvedUrl);
    });

    this.activeRequest = null;
    this.log('info', 'UI patch downloaded and verified. Extracting into runtime-ui staging...');

    // Clean and prepare staging directory
    try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch (_) {}
    fs.mkdirSync(stagingDir, { recursive: true });

    try {
      execFileSync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -Path '${patchPath}' -DestinationPath '${stagingDir}' -Force`
      ], { timeout: 30000 });
    } catch (extractErr) {
      throw new Error(`Failed to extract UI patch: ${extractErr.message}`);
    }

    // Verify core UI files exist
    const requiredFiles = ['index.html', 'renderer.js', 'styles.css'];
    for (const reqFile of requiredFiles) {
      if (!fs.existsSync(path.join(stagingDir, reqFile))) {
        throw new Error(`Corrupted UI patch: missing ${reqFile}`);
      }
    }

    // Validate JavaScript syntax using Node vm
    const vm = require('vm');
    for (const jsFile of ['renderer.js', 'timelineEngine.js']) {
      const jsPath = path.join(stagingDir, jsFile);
      if (fs.existsSync(jsPath)) {
        const code = fs.readFileSync(jsPath, 'utf8');
        try {
          new vm.Script(code);
        } catch (syntaxErr) {
          throw new Error(`UI patch syntax validation failed on ${jsFile}: ${syntaxErr.message}`);
        }
      }
    }

    // Ensure assets directory exists in staging
    const stagingAssets = path.join(stagingDir, 'assets');
    const bundledAssets = path.resolve(__dirname, '..', 'assets');
    if (!fs.existsSync(stagingAssets) && fs.existsSync(bundledAssets)) {
      try {
        if (typeof fs.cpSync === 'function') {
          fs.cpSync(bundledAssets, stagingAssets, { recursive: true });
        }
      } catch (assetErr) {
        this.log('warn', `Could not copy bundled assets to runtime staging: ${assetErr.message}`);
      }
    }

    // Write runtime-ui-manifest.json
    const patchVersion = patchInfo.version || this.state.availableVersion || 'latest';
    fs.writeFileSync(
      path.join(stagingDir, 'runtime-ui-manifest.json'),
      JSON.stringify({
        version: patchVersion,
        installedAt: new Date().toISOString(),
        patchUrl: resolvedUrl,
        patchSha256: patchInfo.hash
      }, null, 2),
      'utf8'
    );

    // Atomically swap staging to current
    if (!fs.existsSync(runtimeUiDir)) fs.mkdirSync(runtimeUiDir, { recursive: true });
    const backupDir = path.join(runtimeUiDir, 'backup');
    try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch (_) {}
    if (fs.existsSync(currentDir)) {
      try {
        fs.renameSync(currentDir, backupDir);
      } catch (_) {
        fs.rmSync(currentDir, { recursive: true, force: true });
      }
    }
    fs.renameSync(stagingDir, currentDir);
    try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch (_) {}

    // Clean up temp zip
    try { fs.unlinkSync(patchPath); } catch (_) {}

    this.state.uiPatchStaged = true;
    this.state.status = 'downloaded';
    this.state.downloadProgress = { percent: 100, transferred: totalBytes, total: totalBytes };
    this.log('info', `Dynamic Runtime UI patch v${patchVersion} staged successfully into ${currentDir}. Ready to apply.`);
    this._notifyRenderer();

    return {
      success: true,
      staged: true,
      uiPatch: true,
      version: patchVersion,
      message: 'UI patch installed in runtime cache. Restart Clipxton to apply.'
    };
  }

  async _checkUpdatesViaDirectManifest(isManual = false) {
    try {
      this.state.currentVersion = this.getActiveVersion();
      this.state.status = 'checking';
      this.state.error = null;
      this.state.lastCheckTime = new Date().toISOString();
      this.log('info', `Checking for updates via public releases manifest (current: v${this.state.currentVersion})...`);
      if (isManual) {
        this._notifyRenderer();
      }

      const yamlText = await this._fetchLatestYml();
      const versionMatch = yamlText.match(/^version:\s*([^\r\n]+)/m);
      if (!versionMatch) {
        throw new Error('Invalid update manifest received from server.');
      }

      const remoteVersion = versionMatch[1].trim().replace(/^v/, '');
      const pathMatch = yamlText.match(/^path:\s*([^\r\n]+)/m) || yamlText.match(/url:\s*([^\r\n]+)/m);
      const shaMatch = yamlText.match(/sha512:\s*([^\r\n]+)/m);
      const sizeMatch = yamlText.match(/size:\s*([0-9]+)/m);
      const dateMatch = yamlText.match(/^releaseDate:\s*['"]?([^'"\r\n]+)/m);

      const portableMatch = yamlText.match(/url:\s*(Clipxton-[^\r\n]+Portable\.exe)/i) || yamlText.match(/path:\s*(Clipxton-[^\r\n]+Portable\.exe)/i);
      const artifactFilename = portableMatch ? portableMatch[1].trim() : (pathMatch ? pathMatch[1].trim() : `Clipxton-${remoteVersion}-Portable.exe`);

      const artifactSha512 = shaMatch ? shaMatch[1].trim() : null;
      const artifactSize = sizeMatch ? parseInt(sizeMatch[1].trim(), 10) : 0;
      const releaseDate = dateMatch ? dateMatch[1].trim() : null;

      this.state.availableVersion = remoteVersion;
      this.state.artifactFilename = artifactFilename;
      this.state.artifactSha512 = artifactSha512;
      this.state.artifactSize = artifactSize;
      this.state.releaseDate = releaseDate;
      this.state.artifactUrl = `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v${remoteVersion}/${artifactFilename}`;

      const isAvailable = this._isNewerVersion(remoteVersion, this.state.currentVersion);

      if (isAvailable) {
        this.state.status = 'available';
        this.log('info', `Update available: v${remoteVersion}`, { current: this.state.currentVersion, artifact: artifactFilename });
        this._notifyRenderer();
        return { success: true, updateAvailable: true, version: remoteVersion };
      } else {
        this.state.status = 'not-available';
        this.log('info', `Update not available. Current version v${this.state.currentVersion} is up to date.`);
        if (isManual) {
          this._notifyRenderer();
        }
        return { success: true, updateAvailable: false, version: this.state.currentVersion };
      }
    } catch (err) {
      const errorMsg = this._humanizeError(err.message || String(err));
      this.state.status = 'error';
      this.state.error = errorMsg;
      if (isManual) {
        this._notifyRenderer();
      }
      if (!isManual && !this._retryScheduled) {
        this._retryScheduled = true;
        setTimeout(() => {
          this._retryScheduled = false;
          this.checkForUpdates(false).catch(() => {});
        }, 15000);
      }
      return { success: false, error: errorMsg };
    }
  }

  async checkForUpdates(isManual = false) {
    this.isManualCheck = isManual;

    // Refresh active local version dynamically
    this.state.currentVersion = this.getActiveVersion();

    // Prevent concurrent checks
    if (this._isChecking) {
      return { success: true, status: this.state.status, version: this.state.currentVersion };
    }

    // Do not disrupt ongoing download or ready-to-restart state
    if (this.state.status === 'downloading' || this.state.status === 'downloaded') {
      return { success: true, status: this.state.status, updateAvailable: true, version: this.state.availableVersion };
    }

    this._isChecking = true;
    try {
      if (!app.isPackaged && !process.env.CLIPXTON_FORCE_UPDATE_CHECK) {
        this.log('info', 'App is running in development mode. Simulating update check.');
        this.state.status = 'checking';
        if (isManual) this._notifyRenderer();
        setTimeout(() => {
          this.state.status = 'not-available';
          this.state.lastCheckTime = new Date().toISOString();
          if (isManual) this._notifyRenderer();
        }, 600);
        return { success: true, status: 'dev_mode', updateAvailable: false };
      }

      // Try OTA manifest first
      const otaManifest = await this._checkOtaManifest();
      if (otaManifest) {
        const isAvailable = this._isNewerVersion(otaManifest.version, this.state.currentVersion);
        if (isAvailable) {
          this.state.status = 'available';
          this.state.error = null;
          this.state.availableVersion = otaManifest.version;
          this.state.releaseNotes = otaManifest.releaseNotes || null;
          this.state.lastCheckTime = new Date().toISOString();

          // Populate artifact info from fullExe for fallback compatibility
          if (otaManifest.fullExe) {
            const cleanVer = (otaManifest.version || 'latest').replace(/^v/, '');
            const rawUrl = otaManifest.fullExe.url;
            this.state.artifactFilename = path.basename(rawUrl || `Clipxton-${cleanVer}-Portable.exe`);
            this.state.artifactUrl = this._resolveDownloadUrl(rawUrl, cleanVer, this.state.artifactFilename);
            this.state.artifactSha512 = otaManifest.fullExe.sha512 || null;
            this.state.artifactSize = otaManifest.fullExe.size || 0;
          }

          // Store OTA manifest for downloadUpdate() to use
          this._pendingOtaManifest = otaManifest;

          this.log('info', `OTA update available: v${otaManifest.version}`, { current: this.state.currentVersion });
          this._notifyRenderer();
          return { success: true, updateAvailable: true, version: otaManifest.version };
        } else {
          this.state.status = 'not-available';
          this.state.error = null;
          this.state.lastCheckTime = new Date().toISOString();
          this.log('info', `OTA: current version v${this.state.currentVersion} is up to date.`);
          if (isManual) {
            this._notifyRenderer();
          }
          return { success: true, updateAvailable: false, version: this.state.currentVersion };
        }
      }

      // OTA manifest absent or malformed — fall back to latest.yml path
      this._pendingOtaManifest = null;

      const hasUpdateConfig = fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

      if (this.isPortableBuild() || !hasUpdateConfig || !autoUpdater) {
        return await this._checkUpdatesViaDirectManifest(isManual);
      }

      try {
        this.state.error = null;
        this.state.status = 'checking';
        if (isManual) {
          this._notifyRenderer();
        }

        const result = await autoUpdater.checkForUpdates();
        const updateInfo = result && result.updateInfo;
        const isAvailable = updateInfo && this._isNewerVersion(updateInfo.version, this.state.currentVersion);

        if (isAvailable) {
          this.state.status = 'available';
          this.state.availableVersion = updateInfo.version;
          this.state.releaseDate = updateInfo.releaseDate || null;
          if (updateInfo.files && updateInfo.files[0]) {
            this.state.artifactFilename = path.basename(updateInfo.files[0].url || updateInfo.path || '');
            this.state.artifactSha512 = updateInfo.files[0].sha512 || updateInfo.sha512 || null;
            this.state.artifactSize = updateInfo.files[0].size || 0;
            this.state.artifactUrl = `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v${updateInfo.version}/${this.state.artifactFilename}`;
          }
          this.log('info', `Update available: v${updateInfo.version}`);
          this._notifyRenderer();
          return { success: true, updateAvailable: true, version: updateInfo.version };
        } else {
          this.state.status = 'not-available';
          this.state.lastCheckTime = new Date().toISOString();
          if (isManual) {
            this._notifyRenderer();
          }
          return { success: true, updateAvailable: false, version: this.state.currentVersion };
        }
      } catch (err) {
        this.log('warn', `autoUpdater check failed (${err.message}). Falling back to direct manifest check...`);
        return await this._checkUpdatesViaDirectManifest(isManual);
      }
    } finally {
      this._isChecking = false;
    }
  }

  async downloadUpdate() {
    // Concurrent download lock — more robust than state check alone
    if (this._downloadLock) {
      return { success: false, error: 'Download already in progress.' };
    }
    if (this.state.status === 'downloading') {
      return { success: false, error: 'Download already in progress.' };
    }

    this._downloadLock = true;

    try {
      // Disk space check before starting download
      const artifactSize = this.state.artifactSize || 0;
      const requiredBytes = Math.ceil(artifactSize * 1.2); // +20% buffer
      if (requiredBytes > 0) {
        const spaceCheck = await this._checkDiskSpace(requiredBytes);
        if (!spaceCheck.ok) {
          const availMB = Math.round(spaceCheck.available / 1024 / 1024);
          const reqMB = Math.round(spaceCheck.required / 1024 / 1024);
          const errMsg = `Insufficient disk space. Available: ${availMB} MB, Required: ${reqMB} MB.`;
          this.state.status = 'error';
          this.state.error = errMsg;
          this._notifyRenderer();
          return { success: false, error: errMsg };
        }
      }

      const isPortable = this.isPortableBuild();
      const hasUpdateConfig = fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

      this.state.status = 'downloading';
      this.state.error = null;
      this.state.downloadProgress = { percent: 0, transferred: 0, total: this.state.artifactSize || 0 };
      this._notifyRenderer();

      // If we have a pending OTA manifest, select the optimal update path
      if (this._pendingOtaManifest) {
        const updatePath = this._selectUpdatePath(this._pendingOtaManifest, this.state.currentVersion);
        if (updatePath && updatePath.type === 'ui-patch') {
          try {
            this.state.artifactFilename = path.basename(updatePath.url);
            this.state.artifactSize = updatePath.size || 0;
            const result = await this._downloadAndApplyUiPatch(updatePath);
            return result;
          } catch (patchErr) {
            this.log('warn', `UI patch download failed: ${patchErr.message}. Falling back to full EXE.`);
            // Fall through to full EXE download
          }
        }
      }

      if (!isPortable && hasUpdateConfig && autoUpdater) {
        this.log('info', 'Downloading update via autoUpdater (differential blockmap enabled)...');
        try {
          await autoUpdater.downloadUpdate();
          this.state.downloadedViaAutoUpdater = true;
          return { success: true };
        } catch (err) {
          this.log('warn', `autoUpdater.downloadUpdate failed (${err.message}). Falling back to direct download...`);
          this.state.downloadedViaAutoUpdater = false;
          return this._downloadPortableArtifact();
        }
      }

      this.log('info', `Starting direct download for ${isPortable ? 'portable' : 'installed'} build...`);
      this.state.downloadedViaAutoUpdater = false;
      return this._downloadPortableArtifact();
    } finally {
      this._downloadLock = false;
    }
  }

  _downloadPortableArtifact() {
    return new Promise((resolve, reject) => {
      try {
        const tempDir = path.join(app.getPath('temp'), 'clipxton-update');
        if (!fs.existsSync(tempDir)) {
          fs.mkdirSync(tempDir, { recursive: true });
        }

        const defaultFilename = `Clipxton-${this.state.availableVersion}-Portable.exe`;
        const fileName = this.state.artifactFilename || defaultFilename;
        const targetPath = path.join(tempDir, fileName);
        this.state.downloadedFilePath = targetPath;

        const downloadUrl = this._resolveDownloadUrl(this.state.artifactUrl, this.state.availableVersion, fileName);
        this.log('info', `Streaming update package from: ${downloadUrl}`);

        const fileStream = fs.createWriteStream(targetPath);
        const hash = crypto.createHash('sha512');
        let transferred = 0;
        let total = this.state.artifactSize || 0;
        let lastReportTime = Date.now();
        let lastTransferred = 0;

        const getWithRedirect = (url, redirectCount = 0) => {
          if (redirectCount > 6) {
            fileStream.close();
            const err = new Error('Too many redirects while downloading update package.');
            this.state.status = 'error';
            this.state.error = err.message;
            this._notifyRenderer();
            return reject(err);
          }

          const req = https.get(url, { headers: { 'User-Agent': 'Clipxton-Desktop-Client' } }, (res) => {
            if ([301, 302, 307, 308].includes(res.statusCode)) {
              const redirectUrl = res.headers.location;
              if (!redirectUrl) {
                fileStream.close();
                const err = new Error('Redirect without location header.');
                this.state.status = 'error';
                this.state.error = err.message;
                this._notifyRenderer();
                return reject(err);
              }
              return getWithRedirect(redirectUrl, redirectCount + 1);
            }

            if (res.statusCode !== 200) {
              fileStream.close();
              const err = new Error(`Update server returned HTTP ${res.statusCode}`);
              this.state.status = 'error';
              this.state.error = this._humanizeError(err.message);
              this._notifyRenderer();
              return reject(err);
            }

            const headerLen = parseInt(res.headers['content-length'], 10);
            if (headerLen && !isNaN(headerLen)) {
              total = headerLen;
            }

            res.on('data', (chunk) => {
              transferred += chunk.length;
              fileStream.write(chunk);
              hash.update(chunk);

              const now = Date.now();
              if (now - lastReportTime >= 200 || transferred === total) {
                const elapsedSec = (now - lastReportTime) / 1000;
                const bytesDiff = transferred - lastTransferred;
                const speed = elapsedSec > 0 ? Math.round(bytesDiff / elapsedSec) : 0;
                const percent = total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;

                this.state.downloadProgress = {
                  percent,
                  bytesPerSecond: speed,
                  transferred,
                  total
                };

                lastReportTime = now;
                lastTransferred = transferred;
                this._notifyRenderer();
              }
            });

            res.on('end', () => {
              fileStream.end(() => {
                const computedSha512 = hash.digest('base64');
                this.log('info', `Download complete. Computed SHA-512: ${computedSha512}`);

                if (this.state.artifactSha512) {
                  if (computedSha512 !== this.state.artifactSha512) {
                    try { fs.unlinkSync(targetPath); } catch (e) {}
                    const err = new Error('Downloaded update failed cryptographic integrity verification (SHA-512 mismatch).');
                    this.state.status = 'error';
                    this.state.error = err.message;
                    this._notifyRenderer();
                    return reject(err);
                  }
                  this.log('info', 'Cryptographic SHA-512 checksum verified successfully!');
                }

                this.state.status = 'downloaded';
                this.state.downloadProgress = { percent: 100, transferred: total, total };
                this.log('info', `Update package verified and ready: v${this.state.availableVersion}`);
                this._notifyRenderer();
                resolve({ success: true, filePath: targetPath });
              });
            });

            res.on('error', (err) => {
              fileStream.close();
              try { fs.unlinkSync(targetPath); } catch (e) {}
              this.state.status = 'error';
              this.state.error = this._humanizeError(err.message);
              this._notifyRenderer();
              reject(err);
            });
          });

          this.activeRequest = req;
          req.on('error', (err) => {
            fileStream.close();
            try { fs.unlinkSync(targetPath); } catch (e) {}
            this.state.status = 'error';
            this.state.error = this._humanizeError(err.message);
            this._notifyRenderer();
            reject(err);
          });
        };

        getWithRedirect(downloadUrl);
      } catch (err) {
        this.state.status = 'error';
        this.state.error = this._humanizeError(err.message);
        this._notifyRenderer();
        reject(err);
      }
    });
  }

  cancelDownload() {
    if (this.activeRequest) {
      try { this.activeRequest.destroy(); } catch (e) {}
      this.activeRequest = null;
    }
    if (this.cancellationToken) {
      try { this.cancellationToken.cancel(); } catch (e) {}
      this.cancellationToken = null;
    }
    if (this.state.downloadedFilePath) {
      try { fs.unlinkSync(this.state.downloadedFilePath); } catch (e) {}
    }
    this._downloadLock = false;
    this.state.status = 'available';
    this.state.downloadProgress = null;
    this.log('info', 'Update download cancelled by user.');
    this._notifyRenderer();
    return { success: true };
  }

  /**
   * Generate the PowerShell and VBScript helper scripts for the portable updater.
   *
   * SECURITY/ROBUSTNESS FIXES applied here:
   * 1. PowerShell param() block has NO default values — all paths are passed as arguments
   *    via VBScript/wscript, eliminating path-injection via template literal interpolation.
   * 2. Backup (.bak) is kept for 5 seconds after the new process launches; only then deleted.
   * 3. If Copy-Item fails, the .bak is restored automatically (rollback).
   * 4. The expected version is passed as a 5th argument for future verification use.
   */
  generateUpdaterHelperScript(currentExe, newExe, pid, targetExe = null) {
    const tempDir = path.dirname(newExe);
    if (!fs.existsSync(tempDir)) {
      try { fs.mkdirSync(tempDir, { recursive: true }); } catch (_) {}
    }
    const destinationExe = targetExe || currentExe;
    const psScriptPath = path.join(tempDir, 'clipxton-updater.ps1');
    const vbsScriptPath = path.join(tempDir, 'clipxton-updater.vbs');

    // NOTE: param() block has NO default values — all values come from wscript arguments only.
    const psScriptContent = `param(
    [string]$OldExe,
    [string]$NewExe,
    [string]$TargetExe,
    [int]$PidToWait,
    [string]$ExpectedVersion
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

[System.Windows.Forms.Application]::EnableVisualStyles()

$form = New-Object System.Windows.Forms.Form
$form.Text = "Clipxton Updater"
$form.Size = New-Object System.Drawing.Size(460, 190)
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.TopMost = $true
$form.BackColor = [System.Drawing.Color]::FromArgb(18, 18, 20)
$form.ForeColor = [System.Drawing.Color]::White

if ($NewExe -and (Test-Path $NewExe)) {
    try { $form.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($NewExe) } catch {}
} elseif ($OldExe -and (Test-Path $OldExe)) {
    try { $form.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($OldExe) } catch {}
}

$titleLabel = New-Object System.Windows.Forms.Label
$titleLabel.Text = "Updating Clipxton..."
$titleLabel.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$titleLabel.Location = New-Object System.Drawing.Point(24, 20)
$titleLabel.Size = New-Object System.Drawing.Size(400, 26)
$titleLabel.ForeColor = [System.Drawing.Color]::FromArgb(244, 244, 245)
$form.Controls.Add($titleLabel)

$statusLabel = New-Object System.Windows.Forms.Label
$statusLabel.Text = "Preparing update..."
$statusLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
$statusLabel.Location = New-Object System.Drawing.Point(24, 52)
$statusLabel.Size = New-Object System.Drawing.Size(400, 22)
$statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(161, 161, 170)
$form.Controls.Add($statusLabel)

$progressBar = New-Object System.Windows.Forms.ProgressBar
$progressBar.Location = New-Object System.Drawing.Point(24, 82)
$progressBar.Size = New-Object System.Drawing.Size(395, 20)
$progressBar.Minimum = 0
$progressBar.Maximum = 100
$progressBar.Value = 10
$form.Controls.Add($progressBar)

$percentLabel = New-Object System.Windows.Forms.Label
$percentLabel.Text = "10%"
$percentLabel.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$percentLabel.Location = New-Object System.Drawing.Point(24, 110)
$percentLabel.Size = New-Object System.Drawing.Size(395, 18)
$percentLabel.ForeColor = [System.Drawing.Color]::FromArgb(113, 113, 122)
$percentLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$form.Controls.Add($percentLabel)

$isCancelled = $false
$form.Add_FormClosing({
    $script:isCancelled = $true
})

$updateProgress = {
    param($text, $val)
    if ($script:isCancelled) { return }
    $statusLabel.Text = $text
    $progressBar.Value = $val
    $percentLabel.Text = "$val%"
    $form.Refresh()
    [System.Windows.Forms.Application]::DoEvents()
}

$workerTimer = New-Object System.Windows.Forms.Timer
$workerTimer.Interval = 200
$workerTimer.Add_Tick({
    $workerTimer.Stop()

    try {
        & $updateProgress "Closing previous instance..." 25
        [System.Threading.Thread]::Sleep(200)

        if ($PidToWait -gt 0) {
            $attempts = 0
            while ($attempts -lt 15) {
                if ($script:isCancelled) { return }
                $proc = Get-Process -Id $PidToWait -ErrorAction SilentlyContinue
                if (-not $proc) { break }
                [System.Threading.Thread]::Sleep(200)
                $attempts++
            }
            $proc = Get-Process -Id $PidToWait -ErrorAction SilentlyContinue
            if ($proc) {
                try { $proc.Kill() } catch {}
                [System.Threading.Thread]::Sleep(200)
            }
        }

        Get-Process -Name "Clipxton-Worker", "worker", "worker_server" -ErrorAction SilentlyContinue | ForEach-Object {
            try { $_.Kill() } catch {}
        }

        if ($script:isCancelled) { return }

        & $updateProgress "Installing update..." 55
        [System.Threading.Thread]::Sleep(200)

        if ($OldExe -and $NewExe -and (Test-Path $NewExe)) {
            $dest = if ($TargetExe) { $TargetExe } else { $OldExe }
            $bak = "$OldExe.bak"

            for ($i = 0; $i -lt 12; $i++) {
                if ($script:isCancelled) { return }
                try {
                    if (Test-Path $OldExe) {
                        Move-Item -Path $OldExe -Destination $bak -Force -ErrorAction Stop
                    }
                    break
                } catch {
                    [System.Threading.Thread]::Sleep(300)
                }
            }

            & $updateProgress "Copying application payload..." 75
            [System.Threading.Thread]::Sleep(150)

            $copySuccess = $false
            try {
                Copy-Item -Path $NewExe -Destination $dest -Force -ErrorAction Stop
                $copySuccess = $true
            } catch {
                # Copy failed — restore from backup
                & $updateProgress "Copy failed. Restoring backup..." 80
                if (Test-Path $bak) {
                    try {
                        Move-Item -Path $bak -Destination $OldExe -Force -ErrorAction SilentlyContinue
                    } catch {}
                }
                $statusLabel.Text = "Update failed: $($_.Exception.Message)"
                $progressBar.Value = 100
                $percentLabel.Text = "Failed"
                $form.Refresh()
                [System.Threading.Thread]::Sleep(2500)
                $form.Close()
                return
            }

            if ($copySuccess) {
                & $updateProgress "Update completed successfully!" 95
                [System.Threading.Thread]::Sleep(300)

                & $updateProgress "Launching Clipxton..." 100
                [System.Threading.Thread]::Sleep(350)

                # Launch the new app and wait 5 seconds before removing the backup
                Start-Process -FilePath $dest -ArgumentList "--updated"

                # Keep .bak alive for 5 seconds to allow new instance to start and self-verify
                [System.Threading.Thread]::Sleep(5000)

                # Now safe to remove backup and temp payload
                if (Test-Path $bak) {
                    try { Remove-Item -Path $bak -Force -ErrorAction SilentlyContinue } catch {}
                }
                if ($OldExe -ne $dest -and (Test-Path $OldExe)) {
                    try { Remove-Item -Path $OldExe -Force -ErrorAction SilentlyContinue } catch {}
                }
                try { Remove-Item -Path $NewExe -Force -ErrorAction SilentlyContinue } catch {}
            }
        } else {
            & $updateProgress "Update completed." 100
            [System.Threading.Thread]::Sleep(350)
        }

        $form.Close()
    } catch {
        $statusLabel.Text = "Update error: $($_.Exception.Message)"
        $progressBar.Value = 100
        $percentLabel.Text = "Failed"
        $form.Refresh()
        [System.Threading.Thread]::Sleep(2500)
        $form.Close()
    }
})

$form.Add_Shown({
    $workerTimer.Start()
})

[System.Windows.Forms.Application]::Run($form)
`;

    // VBScript passes all arguments positionally — no defaults embedded in PS script
    const vbsScriptContent = `Set WshShell = CreateObject("WScript.Shell")
scriptDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
psScript = scriptDir & "\\clipxton-updater.ps1"
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """ -OldExe """ & WScript.Arguments(0) & """ -NewExe """ & WScript.Arguments(1) & """ -TargetExe """ & WScript.Arguments(2) & """ -PidToWait " & WScript.Arguments(3) & " -ExpectedVersion """ & WScript.Arguments(4) & """"
WshShell.Run cmd, 0, False
`;

    fs.writeFileSync(psScriptPath, psScriptContent, 'utf8');
    fs.writeFileSync(vbsScriptPath, vbsScriptContent, 'utf8');

    return vbsScriptPath;
  }

  async quitAndInstall() {
    this.log('info', 'Preparing to quit and install update...');

    if (typeof this.cleanupCallback === 'function') {
      try {
        await this.cleanupCallback();
      } catch (e) {
        this.log('warn', `Error during pre-install worker cleanup: ${e.message}`);
      }
    }

    // 0. Dynamic Runtime UI Patch: instantly relaunch application with runtime UI loader
    if (this.state.uiPatchStaged) {
      this.log('info', 'UI patch staged. Relaunching application with runtime UI loader...');
      const execPath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      try {
        app.relaunch({ execPath });
      } catch (relaunchErr) {
        this.log('warn', `app.relaunch failed: ${relaunchErr.message}`);
      }
      setTimeout(() => {
        try {
          if (typeof app.exit === 'function') app.exit(0);
          else app.quit();
        } catch (_) {
          process.exit(0);
        }
      }, 250);
      return { success: true, restarted: true, uiPatch: true };
    }

    // 1. Installed build downloaded via autoUpdater
    if (!this.isPortableBuild() && autoUpdater && this.state.downloadedViaAutoUpdater) {
      this.log('info', 'Quitting and installing update via autoUpdater...');
      setTimeout(() => {
        try {
          autoUpdater.quitAndInstall(false, true);
        } catch (e) {
          this.log('error', `autoUpdater.quitAndInstall error: ${e.message}`);
        }
      }, 150);
      return { success: true };
    }

    // 2. Portable build: use updater helper script to swap binary
    if (this.isPortableBuild()) {
      const currentExe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      const newExe = this.state.downloadedFilePath;

      if (!newExe || !fs.existsSync(newExe)) {
        this.state.status = 'error';
        this.state.error = 'Downloaded update package could not be located.';
        this._notifyRenderer();
        return { success: false, error: this.state.error };
      }

      const targetDir = path.dirname(currentExe);
      const newFilename = path.basename(newExe);
      const targetExe = path.join(targetDir, newFilename);

      // Write expected version to a staging file so handleUpdatedFlag() can verify it
      try {
        const stagingDir = path.join(app.getPath('userData'), 'update-staging');
        if (!fs.existsSync(stagingDir)) fs.mkdirSync(stagingDir, { recursive: true });
        fs.writeFileSync(
          path.join(stagingDir, 'expected-version.json'),
          JSON.stringify({ version: this.state.availableVersion, writtenAt: new Date().toISOString() }),
          'utf8'
        );
      } catch (e) {
        this.log('warn', `Failed to write expected version staging file: ${e.message}`);
      }

      this.log('info', `Spawning updater helper to update "${currentExe}" to "${targetExe}" using payload "${newExe}"...`);
      const expectedVersion = this.state.availableVersion || '';
      const vbsHelperScript = this.generateUpdaterHelperScript(currentExe, newExe, process.pid, targetExe);
      const psScriptPath = path.join(path.dirname(newExe), 'clipxton-updater.ps1');

      try {
        const helperProc = spawn('wscript.exe', ['//B', vbsHelperScript, currentExe, newExe, targetExe, String(process.pid), expectedVersion], {
          detached: true,
          stdio: 'ignore'
        });
        helperProc.unref();
      } catch (err) {
        const fallbackProc = spawn('powershell.exe', [
          '-NoProfile',
          '-ExecutionPolicy', 'Bypass',
          '-WindowStyle', 'Hidden',
          '-File', psScriptPath,
          '-OldExe', currentExe,
          '-NewExe', newExe,
          '-TargetExe', targetExe,
          '-PidToWait', String(process.pid),
          '-ExpectedVersion', expectedVersion
        ], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        fallbackProc.unref();
      }

      setTimeout(() => {
        try {
          if (typeof app.exit === 'function') app.exit(0);
          else app.quit();
        } catch (_) {
          process.exit(0);
        }
      }, 300);

      return { success: true };
    }

    // 3. Direct downloaded fallback (if running outside NSIS portable wrapper)
    if (this.state.downloadedFilePath && fs.existsSync(this.state.downloadedFilePath)) {
      const payloadPath = this.state.downloadedFilePath;
      this.log('info', `Launching downloaded update payload: ${payloadPath}`);
      try {
        if (payloadPath.toLowerCase().includes('setup')) {
          const proc = spawn(payloadPath, ['/S'], {
            detached: true,
            stdio: 'ignore'
          });
          proc.unref();
        } else {
          const proc = spawn(payloadPath, [], {
            detached: true,
            stdio: 'ignore'
          });
          proc.unref();
        }
      } catch (_) {
        spawn('cmd.exe', ['/c', 'start', '', payloadPath], { detached: true, stdio: 'ignore' }).unref();
      }
      setTimeout(() => {
        try {
          if (typeof app.exit === 'function') app.exit(0);
          else app.quit();
        } catch (_) {
          process.exit(0);
        }
      }, 500);
      return { success: true };
    }

    if (autoUpdater) {
      setTimeout(() => {
        autoUpdater.quitAndInstall(false, true);
      }, 150);
      return { success: true };
    }

    return { success: false, error: 'No update installer available.' };
  }

  /**
   * Handle the --updated flag passed by the updater helper on restart.
   * Verifies the running version matches the expected version from the staging file.
   * Cleans up staging files and old .bak files.
   * @param {function} logFn - Logging function (msg: string) => void
   */
  static handleUpdatedFlag(logFn = console.log) {
    if (!process.argv.includes('--updated')) return;

    logFn('[Updater] Launched with --updated flag. Running post-install version verification...');

    try {
      const userData = app.getPath('userData');
      const stagingDir = path.join(userData, 'update-staging');
      const versionFile = path.join(stagingDir, 'expected-version.json');

      if (fs.existsSync(versionFile)) {
        let expectedVersion = null;
        try {
          const data = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
          expectedVersion = data.version || null;
        } catch (parseErr) {
          logFn(`[Updater] Could not parse expected version file: ${parseErr.message}`);
        }

        const runningVersion = app.getVersion();
        if (expectedVersion) {
          if (runningVersion === expectedVersion || runningVersion.replace(/^v/, '') === expectedVersion.replace(/^v/, '')) {
            logFn(`[Updater] Post-install verification PASSED: running v${runningVersion} matches expected v${expectedVersion}.`);
          } else {
            logFn(`[Updater] Post-install verification FAILED: running v${runningVersion} but expected v${expectedVersion}.`);
          }
        } else {
          logFn(`[Updater] Post-install: --updated flag present but expected version unknown. Running: v${runningVersion}.`);
        }

        // Clean up staging files
        try {
          fs.rmSync(stagingDir, { recursive: true, force: true });
          logFn('[Updater] Staging files cleaned up.');
        } catch (cleanErr) {
          logFn(`[Updater] Failed to clean staging directory: ${cleanErr.message}`);
        }
      } else {
        logFn(`[Updater] --updated flag present but no expected-version staging file found. Running: v${app.getVersion()}.`);
      }

      // Clean up any leftover .bak files near the current executable
      try {
        const exeDir = path.dirname(process.env.PORTABLE_EXECUTABLE_FILE || process.execPath);
        const entries = fs.readdirSync(exeDir);
        for (const entry of entries) {
          if (entry.endsWith('.bak')) {
            const bakPath = path.join(exeDir, entry);
            try {
              fs.unlinkSync(bakPath);
              logFn(`[Updater] Removed leftover backup: ${bakPath}`);
            } catch (bakErr) {
              logFn(`[Updater] Could not remove backup ${bakPath}: ${bakErr.message}`);
            }
          }
        }
      } catch (dirErr) {
        logFn(`[Updater] Could not scan for .bak files: ${dirErr.message}`);
      }
    } catch (err) {
      logFn(`[Updater] handleUpdatedFlag error: ${err.message}`);
    }
  }
}

const updateManager = new UpdateManager();

// Run post-install verification if launched with --updated
UpdateManager.handleUpdatedFlag((msg) => console.log('[Updater]', msg));

module.exports = { UpdateManager, updateManager };

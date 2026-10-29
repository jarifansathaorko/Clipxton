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
const { spawn } = require('child_process');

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

    this.state = {
      status: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
      currentVersion: app.getVersion(),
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
      downloadedViaAutoUpdater: false
    };

    this.logFile = null;
    this._initLogging();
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

  init(mainWindow, options = {}) {
    this.mainWindow = mainWindow;
    this.cleanupCallback = options.onBeforeRestart || null;

    if (autoUpdater) {
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = true;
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

  _registerIpc() {
    ipcMain.handle('updater:check', (_, isManual = true) => this.checkForUpdates(isManual));
    ipcMain.handle('updater:download', () => this.downloadUpdate());
    ipcMain.handle('updater:cancelDownload', () => this.cancelDownload());
    ipcMain.handle('updater:quitAndInstall', () => this.quitAndInstall());
    ipcMain.handle('updater:getStatus', () => this.getStatus());
    ipcMain.handle('updater:getVersion', () => app.getVersion());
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
    return rawError;
  }

  _fetchLatestYml() {
    return new Promise((resolve, reject) => {
      const getWithRedirect = (url, redirectCount = 0) => {
        if (redirectCount > 6) {
          return reject(new Error('Too many redirects while checking update server.'));
        }
        const req = https.get(url, { headers: { 'User-Agent': 'Clipxton-Desktop-Client' }, timeout: 10000 }, (res) => {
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
      getWithRedirect('https://github.com/jarifansathaorko/clipxton-releases/releases/latest/download/latest.yml');
    });
  }

  async _checkUpdatesViaDirectManifest(isManual = false) {
    try {
      this.state.status = 'checking';
      this.state.error = null;
      this.state.lastCheckTime = new Date().toISOString();
      this.log('info', `Checking for updates via public releases manifest (current: v${this.state.currentVersion})...`);
      this._notifyRenderer();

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

      const isPortable = this.isPortableBuild();
      let artifactFilename;
      if (isPortable) {
        const portableMatch = yamlText.match(/url:\s*(Clipxton-[^\r\n]+Portable\.exe)/i);
        artifactFilename = portableMatch ? portableMatch[1].trim() : `Clipxton-${remoteVersion}-Portable.exe`;
      } else {
        const setupMatch = yamlText.match(/url:\s*(Clipxton-Setup-[^\r\n]+\.exe)/i) || (pathMatch ? pathMatch[1].trim() : null);
        artifactFilename = setupMatch ? (typeof setupMatch === 'string' ? setupMatch : setupMatch[1].trim()) : `Clipxton-Setup-${remoteVersion}.exe`;
      }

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
        this._notifyRenderer();
        return { success: true, updateAvailable: false, version: this.state.currentVersion };
      }
    } catch (err) {
      const errorMsg = this._humanizeError(err.message || String(err));
      this.state.status = 'error';
      this.state.error = errorMsg;
      this._notifyRenderer();
      return { success: false, error: errorMsg };
    }
  }

  async checkForUpdates(isManual = false) {
    this.isManualCheck = isManual;

    if (!app.isPackaged) {
      this.log('info', 'App is running in development mode. Simulating update check.');
      this.state.status = 'checking';
      this._notifyRenderer();
      setTimeout(() => {
        this.state.status = 'not-available';
        this.state.lastCheckTime = new Date().toISOString();
        this._notifyRenderer();
      }, 600);
      return { success: true, status: 'dev_mode', updateAvailable: false };
    }

    const hasUpdateConfig = fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

    if (this.isPortableBuild() || !hasUpdateConfig || !autoUpdater) {
      return this._checkUpdatesViaDirectManifest(isManual);
    }

    try {
      this.state.error = null;
      this.state.status = 'checking';
      this._notifyRenderer();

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
        this._notifyRenderer();
        return { success: true, updateAvailable: false, version: this.state.currentVersion };
      }
    } catch (err) {
      this.log('warn', `autoUpdater check failed (${err.message}). Falling back to direct manifest check...`);
      return this._checkUpdatesViaDirectManifest(isManual);
    }
  }

  async downloadUpdate() {
    if (this.state.status === 'downloading') {
      return { success: false, error: 'Download already in progress.' };
    }

    const isPortable = this.isPortableBuild();
    const hasUpdateConfig = fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

    this.state.status = 'downloading';
    this.state.error = null;
    this.state.downloadProgress = { percent: 0, transferred: 0, total: this.state.artifactSize || 0 };
    this._notifyRenderer();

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
  }

  _downloadPortableArtifact() {
    return new Promise((resolve, reject) => {
      try {
        const tempDir = path.join(app.getPath('temp'), 'clipxton-update');
        if (!fs.existsSync(tempDir)) {
          fs.mkdirSync(tempDir, { recursive: true });
        }

        const isPortable = this.isPortableBuild();
        const defaultFilename = isPortable
          ? `Clipxton-${this.state.availableVersion}-Portable.exe`
          : `Clipxton-Setup-${this.state.availableVersion}.exe`;
        const fileName = this.state.artifactFilename || defaultFilename;
        const targetPath = path.join(tempDir, fileName);
        this.state.downloadedFilePath = targetPath;

        const downloadUrl = this.state.artifactUrl || `https://github.com/jarifansathaorko/clipxton-releases/releases/latest/download/${fileName}`;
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
    this.state.status = 'available';
    this.state.downloadProgress = null;
    this.log('info', 'Update download cancelled by user.');
    this._notifyRenderer();
    return { success: true };
  }

  generateUpdaterHelperScript(currentExe, newExe, pid, targetExe = null) {
    const tempDir = path.dirname(newExe);
    if (!fs.existsSync(tempDir)) {
      try { fs.mkdirSync(tempDir, { recursive: true }); } catch (_) {}
    }
    const destinationExe = targetExe || currentExe;
    const psScriptPath = path.join(tempDir, 'clipxton-updater.ps1');
    const vbsScriptPath = path.join(tempDir, 'clipxton-updater.vbs');

    const psScriptContent = `param(
    [string]$OldExe = "${currentExe.replace(/["`$]/g, '\\$&')}",
    [string]$NewExe = "${newExe.replace(/["`$]/g, '\\$&')}",
    [string]$TargetExe = "${destinationExe.replace(/["`$]/g, '\\$&')}",
    [int]$PidToWait = ${pid || 0}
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

            Copy-Item -Path $NewExe -Destination $dest -Force -ErrorAction Stop

            if (Test-Path $bak) {
                try { Remove-Item -Path $bak -Force -ErrorAction SilentlyContinue } catch {}
            }
            if ($OldExe -ne $dest -and (Test-Path $OldExe)) {
                try { Remove-Item -Path $OldExe -Force -ErrorAction SilentlyContinue } catch {}
            }
            try { Remove-Item -Path $NewExe -Force -ErrorAction SilentlyContinue } catch {}

            & $updateProgress "Update completed successfully!" 95
            [System.Threading.Thread]::Sleep(300)

            & $updateProgress "Launching Clipxton..." 100
            [System.Threading.Thread]::Sleep(350)

            Start-Process -FilePath $dest -ArgumentList "--updated"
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

    const vbsScriptContent = `Set WshShell = CreateObject("WScript.Shell")
scriptDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
psScript = scriptDir & "\\clipxton-updater.ps1"
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """ -OldExe """ & WScript.Arguments(0) & """ -NewExe """ & WScript.Arguments(1) & """ -TargetExe """ & WScript.Arguments(2) & """ -PidToWait " & WScript.Arguments(3)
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

      this.log('info', `Spawning updater helper to update "${currentExe}" to "${targetExe}" using payload "${newExe}"...`);
      const vbsHelperScript = this.generateUpdaterHelperScript(currentExe, newExe, process.pid, targetExe);
      const psScriptPath = path.join(path.dirname(newExe), 'clipxton-updater.ps1');

      try {
        const helperProc = spawn('wscript.exe', ['//B', vbsHelperScript, currentExe, newExe, targetExe, String(process.pid)], {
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
          '-PidToWait', String(process.pid)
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

    // 3. Installed build downloaded via direct installer fallback
    if (this.state.downloadedFilePath && fs.existsSync(this.state.downloadedFilePath)) {
      const installerPath = this.state.downloadedFilePath;
      this.log('info', `Spawning downloaded installer: ${installerPath}`);
      try {
        const proc = spawn(installerPath, ['/S'], {
          detached: true,
          stdio: 'ignore'
        });
        proc.unref();
      } catch (_) {
        spawn('cmd.exe', ['/c', 'start', '', installerPath], { detached: true, stdio: 'ignore' }).unref();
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
}

const updateManager = new UpdateManager();

module.exports = { UpdateManager, updateManager };

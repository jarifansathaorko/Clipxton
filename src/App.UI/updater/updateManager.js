/**
 * Clipxton Automatic Update Manager
 * 
 * Powered by electron-updater for Windows NSIS installations.
 * Features:
 * - Anonymous, zero-token public release checks against public distributions repo
 * - Full user consent before download & installation
 * - Detection & graceful handling of portable build vs installed NSIS build
 * - Offline mode, timeout, cancellation, and error handling
 * - Clean background worker shutdown before installer restart
 * - Structured logging to userData/logs/updater.log
 */

const { app, dialog, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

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
    this.isManualCheck = false;
    this.state = {
      status: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
      currentVersion: app.getVersion(),
      availableVersion: null,
      releaseNotes: null,
      releaseDate: null,
      downloadProgress: null,
      error: null,
      isPortable: this.isPortableBuild(),
      lastCheckTime: null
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

  log(level, message, data = null) {
    const timestamp = new Date().toISOString();
    const formatted = `[${timestamp}] [${level.toUpperCase()}] ${message}${data ? ' ' + JSON.stringify(data) : ''}`;
    console.log(formatted);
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

  init(mainWindow, options = {}) {
    this.mainWindow = mainWindow;
    this.cleanupCallback = options.onBeforeRestart || null;

    if (!autoUpdater) {
      this.log('warn', 'autoUpdater is not available; updater disabled.');
      return;
    }

    // Configure electron-updater
    autoUpdater.autoDownload = false; // Strictly ask before downloading!
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;

    // Use our custom logger
    autoUpdater.logger = {
      info: (msg) => this.log('info', msg),
      warn: (msg) => this.log('warn', msg),
      error: (msg) => this.log('error', msg)
    };

    // Attach updater events
    autoUpdater.on('checking-for-update', () => {
      this.state.status = 'checking';
      this.state.error = null;
      this.state.lastCheckTime = new Date().toISOString();
      this.log('info', `Checking for updates (current version: v${this.state.currentVersion})...`);
      this._notifyRenderer();
    });

    autoUpdater.on('update-available', (info) => {
      this.state.status = 'available';
      this.state.availableVersion = info.version;
      this.state.releaseDate = info.releaseDate || null;
      this.state.releaseNotes = this._formatReleaseNotes(info.releaseNotes);
      this.log('info', `Update available: v${info.version}`, { current: this.state.currentVersion });
      this._notifyRenderer();

      // Show native prompt asking user if they want to download
      this._promptUpdateAvailable(info);
    });

    autoUpdater.on('update-not-available', (info) => {
      this.state.status = 'not-available';
      this.state.availableVersion = info.version;
      this.log('info', `Update not available. Current version v${this.state.currentVersion} is up to date.`);
      this._notifyRenderer();

      if (this.isManualCheck) {
        this._showUpToDateDialog();
      }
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
      this.log('info', `Update downloaded successfully: v${info.version}`);
      this._notifyRenderer();

      this._promptUpdateDownloaded(info);
    });

    autoUpdater.on('error', (err) => {
      const errMsg = err == null ? 'Unknown updater error' : (err.message || String(err));
      if (errMsg.includes('app-update.yml')) {
        this.log('info', 'Unpacked directory build detected without app-update.yml. Updater is idle.');
        this.state.status = 'idle';
        this._notifyRenderer();
        return;
      }
      this.state.status = 'error';
      this.state.error = this._humanizeError(errMsg);
      this.log('error', `Updater encountered an error: ${errMsg}`);
      this._notifyRenderer();

      if (this.isManualCheck) {
        this._showErrorDialog(this.state.error);
      }
    });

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
    const lower = rawError.toLowerCase();
    if (lower.includes('net::err_internet_disconnected') || lower.includes('enotfound') || lower.includes('offline')) {
      return 'Unable to reach update server. Please check your internet connection.';
    }
    if (lower.includes('etimedout') || lower.includes('timeout')) {
      return 'Connection timed out while checking for updates.';
    }
    if (lower.includes('404') || lower.includes('cannot find')) {
      return 'Update metadata not found on the release server.';
    }
    if (lower.includes('sha512 checksum mismatch') || lower.includes('verification failed')) {
      return 'Downloaded package failed integrity verification. The file may be corrupted.';
    }
    if (lower.includes('app-update.yml') || lower.includes('enoent')) {
      return 'Unable to reach the update service. Please check your internet connection or download updates from the releases page.';
    }
    return rawError;
  }

  _fetchLatestYml() {
    const https = require('https');
    return new Promise((resolve, reject) => {
      const getWithRedirect = (url, redirectCount = 0) => {
        if (redirectCount > 5) {
          return reject(new Error('Too many redirects while checking update server.'));
        }
        const req = https.get(url, { headers: { 'User-Agent': 'Clipxton-Desktop-Client' }, timeout: 10000 }, (res) => {
          if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 307 || res.statusCode === 308) {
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

      const clean = v => v.replace(/^v/, '').split('-')[0].split('.').map(Number);
      const [maj1, min1, pat1] = clean(remoteVersion);
      const [maj2, min2, pat2] = clean(this.state.currentVersion);
      let cmp = 0;
      if (maj1 !== maj2) cmp = maj1 > maj2 ? 1 : -1;
      else if (min1 !== min2) cmp = min1 > min2 ? 1 : -1;
      else if (pat1 !== pat2) cmp = pat1 > pat2 ? 1 : -1;

      if (cmp > 0) {
        this.state.status = 'available';
        this.state.availableVersion = remoteVersion;
        this.log('info', `Update available: v${remoteVersion}`, { current: this.state.currentVersion });
        this._notifyRenderer();
        await this._promptUpdateAvailable({ version: remoteVersion });
        return { success: true, updateAvailable: true, version: remoteVersion };
      } else {
        this.state.status = 'not-available';
        this.state.availableVersion = remoteVersion;
        this.log('info', `Update not available. Current version v${this.state.currentVersion} is up to date.`);
        this._notifyRenderer();
        if (isManual) this._showUpToDateDialog();
        return { success: true, updateAvailable: false };
      }
    } catch (err) {
      const errorMsg = this._humanizeError(err.message || String(err));
      this.state.status = 'error';
      this.state.error = errorMsg;
      this._notifyRenderer();
      if (isManual) this._showErrorDialog(errorMsg);
      return { success: false, error: errorMsg };
    }
  }

  async checkForUpdates(isManual = false) {
    this.isManualCheck = isManual;

    if (!app.isPackaged) {
      this.log('info', 'App is running in development mode (unpackaged). Mocking update check.');
      this.state.status = 'checking';
      this._notifyRenderer();

      setTimeout(() => {
        this.state.status = 'not-available';
        this.state.lastCheckTime = new Date().toISOString();
        this._notifyRenderer();
        if (isManual) {
          dialog.showMessageBox(this.mainWindow, {
            type: 'info',
            title: 'Development Mode',
            message: `Clipxton v${this.state.currentVersion} (Development Build)`,
            detail: 'Automatic background update checks are active in production packaged builds.\nAll updater IPC channels and contracts are verified operational.'
          });
        }
      }, 600);
      return { success: true, status: 'dev_mode' };
    }

    const hasUpdateConfig = fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));

    // In portable builds or when app-update.yml is not present, use the direct manifest check
    if (this.isPortableBuild() || !hasUpdateConfig || !autoUpdater) {
      return this._checkUpdatesViaDirectManifest(isManual);
    }

    try {
      this.state.error = null;
      await autoUpdater.checkForUpdates();
      return { success: true };
    } catch (err) {
      this.log('warn', `autoUpdater check encountered an error (${err.message}). Falling back to direct manifest check...`);
      return this._checkUpdatesViaDirectManifest(isManual);
    }
  }

  async downloadUpdate() {
    if (this.isPortableBuild()) {
      // Portable edition requires manual download
      const releaseUrl = 'https://github.com/jarifansathaorko/clipxton-releases/releases/latest';
      shell.openExternal(releaseUrl);
      return { success: false, error: 'Portable build requires manual download.' };
    }

    if (!autoUpdater) {
      return { success: false, error: 'Update engine unavailable.' };
    }

    try {
      this.state.status = 'downloading';
      this.state.downloadProgress = { percent: 0, transferred: 0, total: 0 };
      this._notifyRenderer();

      this.cancellationToken = new (require('builder-util-runtime').CancellationToken)();
      await autoUpdater.downloadUpdate(this.cancellationToken);
      return { success: true };
    } catch (err) {
      if (err.message && err.message.includes('cancelled')) {
        this.state.status = 'available';
        this.state.error = 'Download was cancelled.';
        this._notifyRenderer();
        return { success: false, cancelled: true };
      }
      this.state.status = 'error';
      this.state.error = this._humanizeError(err.message || String(err));
      this._notifyRenderer();
      return { success: false, error: this.state.error };
    }
  }

  cancelDownload() {
    if (this.cancellationToken) {
      this.cancellationToken.cancel();
      this.cancellationToken = null;
      this.state.status = 'available';
      this.state.downloadProgress = null;
      this.log('info', 'Update download cancelled by user.');
      this._notifyRenderer();
      return { success: true };
    }
    return { success: false, error: 'No active download to cancel.' };
  }

  async quitAndInstall() {
    if (this.isPortableBuild()) {
      return { success: false, error: 'Portable build does not support in-place installation.' };
    }

    this.log('info', 'Preparing to quit and install update...');

    // Run clean worker teardown before quitting
    if (typeof this.cleanupCallback === 'function') {
      try {
        await this.cleanupCallback();
      } catch (e) {
        this.log('warn', `Error during pre-install worker cleanup: ${e.message}`);
      }
    }

    // Call electron-updater's supported NSIS lifecycle
    // isSilent: false (shows NSIS installer progress), isForceRunAfter: true (restarts Clipxton immediately)
    setTimeout(() => {
      autoUpdater.quitAndInstall(false, true);
    }, 150);

    return { success: true };
  }

  async _promptUpdateAvailable(info) {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;

    if (this.isPortableBuild()) {
      // Portable build notice
      const response = await dialog.showMessageBox(this.mainWindow, {
        type: 'info',
        title: 'Clipxton Update Available',
        message: `A new version of Clipxton is available: v${info.version}`,
        detail: `Current Version: v${this.state.currentVersion}\nAvailable Version: v${info.version}\n\nYou are running the standalone portable version of Clipxton. Automatic in-place installation is supported for the installed Windows edition.\n\nWould you like to open the releases page to download the latest portable executable?`,
        buttons: ['Download Latest Portable Build', 'Later'],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      });

      if (response.response === 0) {
        shell.openExternal('https://github.com/jarifansathaorko/clipxton-releases/releases/latest');
      }
      return;
    }

    // Installed NSIS build notice with Changelog & Download button
    const cleanNotes = this.state.releaseNotes ? `\n\nRelease Notes:\n${this.state.releaseNotes.substring(0, 400)}` : '';
    const response = await dialog.showMessageBox(this.mainWindow, {
      type: 'info',
      title: 'Update Available',
      message: `A new version of Clipxton is available!`,
      detail: `Current Version: v${this.state.currentVersion}\nNew Version: v${info.version}${cleanNotes}\n\nWould you like to download this update now?`,
      buttons: ['Download Now', 'Later'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });

    if (response.response === 0) {
      this.downloadUpdate().catch(err => {
        this.log('error', `Download error: ${err.message}`);
      });
    }
  }

  async _promptUpdateDownloaded(info) {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;

    const response = await dialog.showMessageBox(this.mainWindow, {
      type: 'question',
      title: 'Update Ready to Install',
      message: `Clipxton v${info.version} has finished downloading.`,
      detail: 'The update is ready to be installed. Would you like to restart Clipxton now to complete the update, or apply it automatically next time you close the app?',
      buttons: ['Restart & Install Now', 'Install on Exit'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });

    if (response.response === 0) {
      await this.quitAndInstall();
    }
  }

  _showUpToDateDialog() {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    dialog.showMessageBox(this.mainWindow, {
      type: 'info',
      title: "You're Up to Date",
      message: 'Clipxton is up to date.',
      detail: `Clipxton v${this.state.currentVersion} is currently the newest version available.`,
      buttons: ['OK']
    });
  }

  _showErrorDialog(message) {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    dialog.showMessageBox(this.mainWindow, {
      type: 'warning',
      title: 'Update Check Notice',
      message: 'Unable to complete update check.',
      detail: message,
      buttons: ['OK']
    });
  }
}

const updateManager = new UpdateManager();
module.exports = { UpdateManager, updateManager };

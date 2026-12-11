const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu, nativeTheme, Tray, nativeImage } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const { Readable } = require('stream');
const { pathToFileURL } = require('url');
const { licensingService } = require('./licensing/licensingService');
const { updateManager } = require('./updater/updateManager');
const { SecureKeyStore } = require('./ai/secureKeyStore');
const { ByokAdapters } = require('./ai/byokAdapters');
const { onlineLicenseClient } = require('./licensing/onlineLicenseClient');

const aiKeyStore = new SecureKeyStore();

// Register custom protocol for safe local video playback with webSecurity: true
// Ensure media playback never blocks on user gesture or autoplay policy
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'clipx-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true
    }
  }
]);

let mainWindow = null;
let workerProcess = null;
let workerReadyPromise = null;
const WORKER_PORT = 8765;
const WORKER_URL = `http://127.0.0.1:${WORKER_PORT}`;
const LONG_JOB_TIMEOUT_MS = 12 * 60 * 60 * 1000;

// System Tray and Close-to-Tray State
let tray = null;
let minimizeToTray = true; // Default matching UI toggle
let isQuitting = false;

function showMainWindow() {
  if (!mainWindow || (mainWindow.isDestroyed && mainWindow.isDestroyed())) {
    createWindow();
    return;
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

function createTray() {
  if (tray && !(tray.isDestroyed && tray.isDestroyed())) return tray;
  try {
    const icoPath = path.join(__dirname, 'assets', 'branding', 'clipxton.ico');
    const pngPath = path.join(__dirname, 'assets', 'branding', 'clipxton_icon_only.png');
    let trayIcon = null;

    if (fs.existsSync(icoPath)) {
      trayIcon = (nativeImage && typeof nativeImage.createFromPath === 'function') ? nativeImage.createFromPath(icoPath) : icoPath;
    } else if (fs.existsSync(pngPath)) {
      trayIcon = (nativeImage && typeof nativeImage.createFromPath === 'function') ? nativeImage.createFromPath(pngPath) : pngPath;
    }

    if (!trayIcon) {
      console.warn('[Tray] Icon file not found for system tray');
      return null;
    }

    tray = new Tray(trayIcon);
    tray.setToolTip('Clipxton - AI Video Clip Generator');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open Clipxton',
        click: () => {
          showMainWindow();
        }
      },
      { type: 'separator' },
      {
        label: 'Exit Clipxton',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);

    tray.setContextMenu(contextMenu);

    tray.on('click', () => {
      showMainWindow();
    });

    tray.on('double-click', () => {
      showMainWindow();
    });
  } catch (err) {
    console.warn('[Tray] Failed to initialize system tray:', err);
  }
  return tray;
}

// Single instance lock: prevent multiple instances and focus existing window
const gotSingleInstanceLock = (app && typeof app.requestSingleInstanceLock === 'function') ? app.requestSingleInstanceLock() : true;
if (!gotSingleInstanceLock) {
  if (app && typeof app.quit === 'function') app.quit();
} else {
  if (app && typeof app.on === 'function') {
    app.on('second-instance', () => {
      showMainWindow();
    });
  }
}


function makeWorkerRequest(endpoint, method = 'GET', data = null, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint, WORKER_URL);
    const postData = (data && (method === 'POST' || method === 'PUT')) ? Buffer.from(JSON.stringify(data), 'utf8') : null;

    const headers = {
      'Content-Type': 'application/json'
    };
    if (postData) {
      headers['Content-Length'] = postData.length;
    }

    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: headers,
      timeout: timeoutMs
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || `HTTP ${res.statusCode}: ${body}`));
          }
        } catch (e) {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(body);
          } else {
            reject(new Error(`Failed to parse response: ${body}`));
          }
        }
      });
    });

    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Worker request timed out.'));
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}


async function executeWorkerRequest(endpoint, method = 'GET', data = null, timeoutMs = 300000) {
  if (endpoint !== '/health' && workerReadyPromise) {
    await workerReadyPromise;
  }
  return makeWorkerRequest(endpoint, method, data, timeoutMs);
}

function getWorkerLaunchConfig() {
  const isPackaged = app.isPackaged;
  const userDataDir = app.getPath('userData');
  const logsDir = path.join(userDataDir, 'logs');
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }

  if (isPackaged) {
    // Packaged production executable outside app.asar in process.resourcesPath/worker
    const workerExe = path.join(process.resourcesPath, 'worker', 'worker_server.exe');
    const ffmpegDir = path.join(process.resourcesPath, 'bin', 'ffmpeg');
    return {
      command: workerExe,
      args: [WORKER_PORT.toString()],
      cwd: path.join(process.resourcesPath, 'worker'),
      isPackaged: true,
      ffmpegDir,
      userDataDir,
      logFile: path.join(logsDir, 'worker.log')
    };
  } else {
    // Development mode running from local repository
    const rootDir = path.resolve(__dirname, '..', '..');
    const venvPython = path.join(rootDir, '.venv', 'Scripts', 'python.exe');
    const workerScript = path.join(rootDir, 'src', 'App.Worker', 'worker_server.py');
    const pythonExe = fs.existsSync(venvPython) ? venvPython : 'python';
    const ffmpegDir = path.join(rootDir, 'bin', 'ffmpeg');
    return {
      command: pythonExe,
      args: [workerScript, WORKER_PORT.toString()],
      cwd: rootDir,
      isPackaged: false,
      ffmpegDir,
      userDataDir,
      logFile: path.join(logsDir, 'worker.log')
    };
  }
}

function ensureWorkerRunning() {
  return new Promise((resolve) => {
    makeWorkerRequest('/health')
      .then(() => {
        console.log('[Main] Background worker is already active.');
        resolve(true);
      })
      .catch(() => {
        const config = getWorkerLaunchConfig();
        console.log(`[Main] Launching worker (${config.isPackaged ? 'Packaged' : 'Dev'}): ${config.command}`);

        if (config.isPackaged && !fs.existsSync(config.command)) {
          console.error(`[Main] Packaged worker executable missing at: ${config.command}`);
          dialog.showErrorBox(
            'Clipxton Engine Missing',
            `The background worker executable was not found at:\n${config.command}\n\nPlease reinstall Clipxton.`
          );
          resolve(false);
          return;
        }

        const env = {
          ...process.env,
          CLIPXTON_PORT: WORKER_PORT.toString(),
          CLIPXTON_USER_DATA: config.userDataDir,
          CLIPXTON_FFMPEG_DIR: config.ffmpegDir,
          CLIPXTON_RESOURCES_PATH: process.resourcesPath || ''
        };

        workerProcess = spawn(config.command, config.args, {
          cwd: config.cwd,
          env: env,
          stdio: 'pipe',
          detached: false,
          windowsHide: true
        });

        workerProcess.stdout.on('data', (d) => console.log(`[Worker STDOUT] ${d}`));
        workerProcess.stderr.on('data', (d) => console.error(`[Worker STDERR] ${d}`));
        workerProcess.on('error', (err) => {
          console.error('[Main] Worker spawn failed:', err);
          dialog.showErrorBox(
            'Clipxton Engine Error',
            `Failed to spawn worker process:\n${err.message}\n\nCommand: ${config.command}`
          );
        });

        // Fast adaptive polling for up to 15 seconds
        let attempts = 0;
        const maxAttempts = 60;
        const pollWorker = () => {
          attempts++;
          makeWorkerRequest('/health', 'GET', null, 800)
            .then(() => {
              console.log('[Main] Worker started successfully and responded healthy.');
              resolve(true);
            })
            .catch(() => {
              if (attempts >= maxAttempts) {
                console.warn('[Main] Worker did not respond in time, showing diagnostic notification.');
                dialog.showErrorBox(
                  'Clipxton Engine Startup Notice',
                  `The Clipxton background worker is taking longer than expected to start.\n\n` +
                  `Log file: ${config.logFile}\n\n` +
                  `Port: ${WORKER_PORT}`
                );
                resolve(false);
              } else {
                const delay = attempts < 5 ? 50 : (attempts < 15 ? 150 : 300);
                setTimeout(pollWorker, delay);
              }
            });
        };
        setTimeout(pollWorker, 50);
      });
  });
}

function setupApplicationMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Video...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            if (mainWindow) {
              const res = await dialog.showOpenDialog(mainWindow, {
                title: 'Select Video to Clip',
                properties: ['openFile'],
                filters: [
                  { name: 'Video Files', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] },
                  { name: 'All Files', extensions: ['*'] }
                ]
              });
              if (!res.canceled && res.filePaths.length) {
                mainWindow.webContents.send('menu:openVideo', res.filePaths[0]);
              }
            }
          }
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: 'Exit', accelerator: 'CmdOrCtrl+Q' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            updateManager.checkForUpdates(true);
          }
        },
        { type: 'separator' },
        {
          label: 'Release Notes & Changelog',
          click: () => {
            shell.openExternal('https://github.com/jarifansathaorko/Clipxton/releases');
          }
        },
        {
          label: 'Documentation & Guides',
          click: () => {
            shell.openExternal('https://github.com/jarifansathaorko/Clipxton#readme');
          }
        },
        { type: 'separator' },
        {
          label: 'About Clipxton',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Clipxton',
              message: 'Clipxton — Video Clipper, Reframer & Subtitler',
              detail: `Version: ${app.getVersion()}\nArchitecture: Windows x64\nUpdate Channel: GitHub Releases (Portable & OTA)\nDistribution: Open Source Edition (GPL-3.0)\n\nFree & Open Source Software — All Features Unlocked\nhttps://github.com/jarifansathaorko/Clipxton`,
              buttons: ['OK']
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  if (isMac) {
    Menu.setApplicationMenu(menu);
  } else {
    Menu.setApplicationMenu(null);
  }
}

function semverGte(v1, v2) {
  if (!v1) return false;
  if (!v2) return true;
  const clean = v => String(v).replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
  const [maj1 = 0, min1 = 0, pat1 = 0] = clean(v1);
  const [maj2 = 0, min2 = 0, pat2 = 0] = clean(v2);
  if (maj1 !== maj2) return maj1 > maj2;
  if (min1 !== min2) return min1 > min2;
  return pat1 >= pat2;
}

function getRuntimeUiEntryHtml() {
  try {
    const userData = app.getPath('userData');
    const runtimeCurrent = path.join(userData, 'runtime-ui', 'current');
    const runtimeHtml = path.join(runtimeCurrent, 'index.html');
    const runtimeManifestFile = path.join(runtimeCurrent, 'runtime-ui-manifest.json');
    const runtimeRenderer = path.join(runtimeCurrent, 'renderer.js');
    const runtimeStyles = path.join(runtimeCurrent, 'styles.css');

    if (fs.existsSync(runtimeHtml) && fs.existsSync(runtimeManifestFile) && fs.existsSync(runtimeRenderer) && fs.existsSync(runtimeStyles)) {
      const manifest = JSON.parse(fs.readFileSync(runtimeManifestFile, 'utf8'));
      const bundledVersion = app.getVersion();
      if (manifest && manifest.version && semverGte(manifest.version, bundledVersion)) {
        console.log(`[Main] Loading Dynamic Runtime UI v${manifest.version} from ${runtimeHtml}`);
        return runtimeHtml;
      } else {
        console.log(`[Main] Bundled UI (v${bundledVersion}) is newer than runtime patch (v${manifest ? manifest.version : 'unknown'}). Loading bundled UI.`);
      }
    }
  } catch (err) {
    console.warn('[Main] Error evaluating runtime UI entry point:', err.message);
  }
  return path.join(__dirname, 'index.html');
}

function createWindow() {
  const iconPath = path.join(__dirname, 'assets', 'branding', 'clipxton.ico');
  const windowConfig = {
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#070a14',
    show: false,
    autoHideMenuBar: true,
    title: 'Clipxton',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true // Safe local video playback via clipx-media:// protocol
    }
  };

  const fs = require('fs');
  if (fs.existsSync(iconPath)) {
    windowConfig.icon = iconPath;
  }

  try {
    const prefsPath = path.join(app.getPath('userData'), 'clipxton_preferences.json');
    if (fs.existsSync(prefsPath)) {
      const prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
      if (prefs && prefs.theme === 'white_cream') {
        windowConfig.backgroundColor = '#fbf9f4';
        if (nativeTheme) nativeTheme.themeSource = 'light';
      }
      if (typeof prefs.toggle_tray === 'boolean') {
        minimizeToTray = prefs.toggle_tray;
      }
    }
  } catch (_) {}

  mainWindow = new BrowserWindow(windowConfig);
  mainWindow.setMenuBarVisibility(false);

  // Initialize tray if minimizeToTray is enabled
  if (minimizeToTray) {
    createTray();
  }

  const entryHtml = getRuntimeUiEntryHtml();
  mainWindow.loadFile(entryHtml);

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Renderer ${sourceId}:${line}] ${message}`);
  });
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[Main] Renderer process gone:', details);
  });
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('[Main] Failed to load:', errorCode, errorDescription, validatedURL);
    try {
      const userData = app.getPath('userData');
      const runtimeUiDir = path.join(userData, 'runtime-ui');
      if (validatedURL && validatedURL.toLowerCase().includes('runtime-ui')) {
        console.warn('[Main] Runtime UI failed to load. Purging runtime UI and reverting to bundled UI...');
        fs.rmSync(runtimeUiDir, { recursive: true, force: true });
        mainWindow.loadFile(path.join(__dirname, 'index.html'));
      }
    } catch (e) {
      console.error('[Main] Error handling did-fail-load recovery:', e.message);
    }
  });

  let lastFocusValidationTime = 0;
  mainWindow.on('focus', () => {
    const now = Date.now();
    if (now - lastFocusValidationTime > 1500) {
      lastFocusValidationTime = now;
      licensingService.validateOnline(false).then((res) => {
        if (res && res.status === 'revoked') {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('license:revoked', {
              status: 'revoked',
              reason: res.reason || res.license?.revocationReason || 'Administrative Revocation'
            });
          }
        }
      }).catch(() => {});
    }
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (isQuitting) {
      return;
    }

    if (minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
      if (!tray || (tray.isDestroyed && tray.isDestroyed())) {
        createTray();
      }
    } else {
      isQuitting = true;
      // Normal close triggers 'closed' and then 'window-all-closed' to quit cleanly
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('dialog:openVideo', async () => {
  const win = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
  const result = await dialog.showOpenDialog(win, {
    title: 'Select Video to Clip',
    properties: ['openFile'],
    filters: [
      { name: 'Video Files', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:openImage', async () => {
  const win = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
  const result = await dialog.showOpenDialog(win, {
    title: 'Select Logo Image',
    properties: ['openFile'],
    filters: [
      { name: 'Image Files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:selectDirectory', async () => {
  const win = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
  const result = await dialog.showOpenDialog(win, {
    title: 'Select Export Directory',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:selectDirectoryWithTitle', async (_, title) => {
  const win = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
  const result = await dialog.showOpenDialog(win, {
    title: title || 'Select Folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('app:openFolder', async (_, targetPath) => {
  if (targetPath) {
    shell.showItemInFolder(targetPath);
  }
});

ipcMain.handle('app:openExternal', async (_, url) => {
  if (url) {
    shell.openExternal(url);
  }
});

// Worker Proxy handlers
ipcMain.handle('worker:health', async () => {
  if (workerReadyPromise) await workerReadyPromise;
  return makeWorkerRequest('/health');
});
ipcMain.handle('worker:probe', (_, filePath) => {
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('A valid file_path string is required to probe media.');
  }
  return executeWorkerRequest('/api/probe', 'POST', { file_path: filePath });
});
ipcMain.handle('worker:transcribe', (_, opts) => {
  if (licensingService.assertNotRevoked) licensingService.assertNotRevoked();
  if (!opts || !opts.video_path) {
    throw new Error('video_path is required for transcription.');
  }
  return executeWorkerRequest('/api/transcribe', 'POST', opts, LONG_JOB_TIMEOUT_MS);
});
ipcMain.handle('worker:transcribeStatus', () => executeWorkerRequest('/api/transcribe/status'));
ipcMain.handle('worker:cancelTranscription', () => executeWorkerRequest('/api/transcribe/cancel', 'POST'));
ipcMain.handle('worker:toolsStatus', () => executeWorkerRequest('/api/tools/status'));
ipcMain.handle('worker:toolsSetPaths', (_, paths) => executeWorkerRequest('/api/tools/set-paths', 'POST', paths));
ipcMain.handle('worker:downloadModel', (_, opts) => executeWorkerRequest('/api/tools/download-model', 'POST', opts));
ipcMain.handle('worker:deleteModel', (_, opts) => executeWorkerRequest('/api/tools/delete-model', 'POST', opts));
ipcMain.handle('worker:downloadModelStatus', () => executeWorkerRequest('/api/tools/download-model/status'));
ipcMain.handle('worker:getIntelArcStatus', () => executeWorkerRequest('/api/gpu/intel-arc-status'));
ipcMain.handle('worker:downloadOpenVinoModel', (_, opts) => executeWorkerRequest('/api/tools/download-openvino-model', 'POST', opts));
ipcMain.handle('worker:getOpenVinoModelStatus', () => executeWorkerRequest('/api/tools/download-openvino-model/status'));
ipcMain.handle('worker:downloadFFmpeg', (_, opts) => executeWorkerRequest('/api/tools/download-ffmpeg', 'POST', opts));
ipcMain.handle('worker:downloadFFmpegStatus', () => executeWorkerRequest('/api/tools/download-ffmpeg/status'));
ipcMain.handle('worker:checkFolderForModels', (_, folderPath) => executeWorkerRequest('/api/tools/check-folder-models', 'POST', { folder_path: folderPath }));
ipcMain.handle('worker:easySetup', (_, opts) => executeWorkerRequest('/api/tools/easy-setup', 'POST', opts));
ipcMain.handle('worker:easySetupStatus', () => executeWorkerRequest('/api/tools/easy-setup/status'));
ipcMain.handle('worker:manualPacket', (_, opts) => {
  if (licensingService.assertNotRevoked) licensingService.assertNotRevoked();
  return executeWorkerRequest('/api/ai/manual-packet', 'POST', opts);
});
ipcMain.handle('worker:validateAI', (_, opts) => {
  if (licensingService.assertNotRevoked) licensingService.assertNotRevoked();
  return executeWorkerRequest('/api/ai/validate', 'POST', opts);
});
ipcMain.handle('worker:detectSilences', (_, opts) => {
  if (licensingService.assertNotRevoked) licensingService.assertNotRevoked();
  return executeWorkerRequest('/api/edit/detect-silences', 'POST', opts);
});
ipcMain.handle('worker:buildEditPlan', (_, opts) => {
  if (licensingService.assertNotRevoked) licensingService.assertNotRevoked();
  return executeWorkerRequest('/api/edit/build-plan', 'POST', opts);
});
ipcMain.handle('worker:generatePreview', (_, opts) => {
  if (licensingService.assertNotRevoked) licensingService.assertNotRevoked();
  return executeWorkerRequest('/api/edit/preview', 'POST', opts, LONG_JOB_TIMEOUT_MS);
});
ipcMain.handle('worker:generateAPI', (_, opts) => {
  if (licensingService.isRevoked && licensingService.isRevoked()) {
    throw new Error('ERR_LICENSE_REVOKED: Software access terminated. License is revoked.');
  }
  licensingService.assertFeature('cloud_ai');
  return executeWorkerRequest('/api/ai/generate-api', 'POST', opts);
});
ipcMain.handle('worker:exportClip', (_, opts) => {
  if (licensingService.isRevoked && licensingService.isRevoked()) {
    throw new Error('ERR_LICENSE_REVOKED: Software access terminated. License is revoked.');
  }
  if (opts && opts.settings && (opts.settings.resolution === '4k' || opts.settings.resolution === '3840x2160')) {
    licensingService.assertFeature('export_4k');
  }
  return executeWorkerRequest('/api/export', 'POST', opts, LONG_JOB_TIMEOUT_MS);
});
ipcMain.handle('worker:cancelExport', () => executeWorkerRequest('/api/export/cancel', 'POST'));
ipcMain.handle('worker:exportStatus', () => executeWorkerRequest('/api/export/status'));
ipcMain.handle('worker:saveProject', (_, data) => executeWorkerRequest('/api/projects/save', 'POST', data));
ipcMain.handle('worker:loadProject', (_, projectId) => executeWorkerRequest('/api/projects/load', 'POST', { project_id: projectId }));
ipcMain.handle('worker:listProjects', () => executeWorkerRequest('/api/projects/list'));
ipcMain.handle('worker:deleteProject', (_, projectId) => executeWorkerRequest('/api/projects/delete', 'POST', { project_id: projectId }));
ipcMain.handle('worker:relinkMedia', (_, data) => executeWorkerRequest('/api/projects/relink', 'POST', data));
ipcMain.handle('worker:captionPresets', () => executeWorkerRequest('/api/caption-presets'));
ipcMain.handle('worker:promptTemplates', () => executeWorkerRequest('/api/templates'));
ipcMain.handle('worker:listCustomTemplates', () => executeWorkerRequest('/api/custom-templates/list'));
ipcMain.handle('worker:saveCustomTemplate', (_, tpl) => executeWorkerRequest('/api/custom-templates/save', 'POST', tpl));
ipcMain.handle('worker:deleteCustomTemplate', (_, tplId) => executeWorkerRequest('/api/custom-templates/delete', 'POST', { template_id: tplId }));

// Media Downloader Handlers
ipcMain.handle('mediaDownloader:fetchInfo', (_, url) => executeWorkerRequest('/api/downloader/info', 'POST', { url }));
ipcMain.handle('mediaDownloader:startDownload', (_, opts) => executeWorkerRequest('/api/downloader/download', 'POST', opts));
ipcMain.handle('mediaDownloader:getStatus', () => executeWorkerRequest('/api/downloader/status'));
ipcMain.handle('mediaDownloader:cancel', () => executeWorkerRequest('/api/downloader/cancel', 'POST'));

// Offline Licensing Handlers
ipcMain.handle('license:getStatus', () => {
  return licensingService.getStatus();
});

ipcMain.handle('license:import', (_, content) => {
  return licensingService.importLicense(content);
});

ipcMain.handle('license:importFromFile', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Clipxton License File',
    properties: ['openFile'],
    filters: [
      { name: 'Clipxton License Files (*.clipx-license, *.license, *.json)', extensions: ['clipx-license', 'license', 'json'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  try {
    const fileContent = fs.readFileSync(filePath, 'utf8');
    return licensingService.importLicense(fileContent);
  } catch (err) {
    return {
      success: false,
      error: `Failed to read file '${path.basename(filePath)}': ${err.message}`
    };
  }
});

ipcMain.handle('license:deactivate', () => {
  return licensingService.deactivateLicense();
});

ipcMain.handle('license:checkFeature', (_, featureName) => {
  return licensingService.isFeatureEnabled(featureName);
});

// Online & Hybrid Licensing Handlers
ipcMain.handle('license:activateOnlineKey', (_, { licenseKey, serverUrl }) => {
  return licensingService.activateOnlineKey(licenseKey, serverUrl);
});

ipcMain.handle('license:validateOnline', (_, force) => {
  return licensingService.validateOnline(force);
});

ipcMain.handle('license:deactivateDevice', () => {
  return licensingService.deactivateDevice();
});

// ============================================================================
// AI Generation Backend & BYOK Handlers
// ============================================================================

ipcMain.handle('ai:getConfig', async () => {
  const publicConfig = aiKeyStore.getPublicConfig();
  const licenseStatus = licensingService.getStatus();
  const isLicensed = Boolean(licenseStatus?.mode === 'online_key' && licenseStatus?.isValid);
  const serverUrl = licensingService.getServerUrl();
  let cloudAiStatus = { enabled: false };
  try {
    const statusRes = await onlineLicenseClient.getAiStatus(serverUrl);
    if (statusRes.ok && statusRes.data) {
      cloudAiStatus = statusRes.data;
    }
  } catch (_) {}

  return {
    ...publicConfig,
    isLicensed,
    cloudAiStatus,
    licenseStatus
  };
});

ipcMain.handle('ai:setActiveMode', (_, mode) => {
  return aiKeyStore.setActiveMode(mode);
});

ipcMain.handle('ai:setActiveProvider', (_, provider) => {
  return aiKeyStore.setActiveProvider(provider);
});

ipcMain.handle('ai:saveByokKey', (_, { provider, apiKey, selectedModel, keyName }) => {
  return aiKeyStore.saveKey(provider, apiKey, selectedModel, keyName);
});

ipcMain.handle('ai:renameKey', (_, { provider, name }) => {
  return aiKeyStore.setKeyName(provider, name);
});

ipcMain.handle('ai:removeByokKey', (_, { provider }) => {
  return aiKeyStore.removeKey(provider);
});

ipcMain.handle('ai:setSelectedModel', (_, { provider, model }) => {
  return aiKeyStore.setSelectedModel(provider, model);
});

ipcMain.handle('ai:refreshModels', async (_, { provider }) => {
  const apiKey = aiKeyStore.getKey(provider);
  const models = await ByokAdapters.listModels(provider, apiKey);
  aiKeyStore.setDiscoveredModels(provider, models);
  return models;
});

ipcMain.handle('ai:testConnection', async (_, { provider, apiKey, model }) => {
  const keyToUse = (apiKey && apiKey.trim()) || aiKeyStore.getKey(provider);
  if (!keyToUse) {
    throw new Error(`No API key provided or saved for ${provider}.`);
  }
  return await ByokAdapters.testConnection(provider, keyToUse, model);
});

ipcMain.handle('ai:generate', async (_, opts) => {
  const activeMode = aiKeyStore.getActiveMode();
  const promptText = opts.prompt_text || opts.transcript_text || '';
  const mediaDurationMs = opts.media_duration_ms || 0;
  const clipCount = opts.clip_count || 5;

  // 1. Manual Handoff Mode
  if (activeMode === 'manual_handoff') {
    return {
      success: true,
      mode: 'manual_handoff',
      openDrawer: true,
      message: 'Switched to Manual AI Handoff.'
    };
  }

  const customStyle = opts.custom_style || opts.find_moment || '';

  // 2. Clipxton AI Managed Mode (Optional self-hosted server; seamlessly uses BYOK or Manual Handoff in Open Source Edition)
  if (activeMode === 'clipxton_ai') {
    const serverUrl = licensingService.getServerUrl();
    const licenseKey = licensingService.getLicenseKey();
    const deviceId = licensingService.getDeviceId();

    if (!licenseKey || !deviceId) {
      const configuredProvider = aiKeyStore.getActiveProvider();
      const savedByokKey = aiKeyStore.getKey(configuredProvider);
      if (!savedByokKey) {
        return {
          success: true,
          mode: 'manual_handoff',
          openDrawer: true,
          message: 'Opened Manual AI Handoff — paste the prompt into ChatGPT, Claude, or Gemini for free, or add a free OpenRouter / BYOK key in Settings.'
        };
      }
      // Fall through cleanly to BYOK mode below when user has configured their own API key
    } else {
      try {
        const res = await onlineLicenseClient.generateAiClips(serverUrl, licenseKey, deviceId, {
          prompt_text: promptText,
          transcript_text: promptText,
          media_duration_ms: mediaDurationMs,
          clip_count: clipCount,
          min_duration_sec: opts.min_duration_sec || 15,
          max_duration_sec: opts.max_duration_sec || 60,
          content_type: opts.content_type || 'podcast',
          genre: opts.genre || 'general',
          custom_style: customStyle,
          model: aiKeyStore.getSelectedModel('openrouter') || 'openrouter/free'
        });

        if (!res.ok || !res.data || !res.data.success) {
          const errorMsg = res.data?.error || res.error || 'Failed to generate clips via Clipxton AI.';
          return {
            success: false,
            error: errorMsg,
            canFallbackToManual: true
          };
        }

        return {
          success: true,
          mode: 'clipxton_ai',
          provider: res.data.provider || 'openrouter',
          model: res.data.model || 'openrouter/free',
          clips: res.data.clips || [],
          usage: res.data.usage
        };
      } catch (err) {
        return {
          success: false,
          error: `Clipxton AI connection failed: ${err.message}`,
          canFallbackToManual: true
        };
      }
    }
  }

  // 3. Bring Your Own Key (BYOK) Mode
  const activeProvider = aiKeyStore.getActiveProvider();
  const apiKey = aiKeyStore.getKey(activeProvider);
  const model = aiKeyStore.getSelectedModel(activeProvider);

  if (!apiKey) {
    return {
      success: false,
      error: `No API key saved for ${activeProvider}. Please enter your key in Settings -> AI Providers, or use Manual AI Handoff.`,
      canFallbackToManual: true
    };
  }

  try {
    const res = await ByokAdapters.generateClips(activeProvider, apiKey, model, promptText, {
      clip_count: clipCount,
      min_duration_sec: opts.min_duration_sec || 15,
      max_duration_sec: opts.max_duration_sec || 60,
      content_type: opts.content_type || 'podcast',
      remove_silences: !!opts.remove_silences,
      hook_to_context: !!opts.hook_to_context,
      auto_censor: !!opts.auto_censor,
      media_duration_ms: mediaDurationMs,
      custom_style: customStyle,
      find_moment: customStyle
    });

    return {
      ...res,
      mode: 'byok'
    };
  } catch (err) {
    return {
      success: false,
      error: `${activeProvider.toUpperCase()} Error: ${err.message}`,
      canFallbackToManual: true
    };
  }
});

ipcMain.handle('app:quit', () => {
  isQuitting = true;
  app.quit();
});

ipcMain.handle('app:setMinimizeToTray', async (event, enabled) => {
  minimizeToTray = Boolean(enabled);
  if (minimizeToTray) {
    if (!tray || (tray.isDestroyed && tray.isDestroyed())) {
      createTray();
    }
  } else {
    if (tray && !(tray.isDestroyed && tray.isDestroyed())) {
      try {
        tray.destroy();
      } catch (_) {}
      tray = null;
    }
  }

  try {
    const prefsPath = path.join(app.getPath('userData'), 'clipxton_preferences.json');
    let prefs = {};
    if (fs.existsSync(prefsPath)) {
      prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) || {};
    }
    prefs.toggle_tray = minimizeToTray;
    fs.writeFileSync(prefsPath, JSON.stringify(prefs, null, 2), 'utf8');
  } catch (_) {}

  return true;
});

ipcMain.handle('app:getMinimizeToTray', async () => {
  return minimizeToTray;
});

ipcMain.handle('app:setTheme', (_, themeName) => {
  const isLight = (themeName === 'white_cream');
  if (nativeTheme) {
    nativeTheme.themeSource = isLight ? 'light' : 'dark';
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(isLight ? '#fbf9f4' : '#070a14');
  }
  try {
    const prefsPath = path.join(app.getPath('userData'), 'clipxton_preferences.json');
    let prefs = {};
    if (fs.existsSync(prefsPath)) {
      prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) || {};
    }
    prefs.theme = themeName;
    fs.writeFileSync(prefsPath, JSON.stringify(prefs, null, 2), 'utf8');
  } catch (_) {}
  return true;
});

app.whenReady().then(async () => {
  // Register protocol handler for clipx-media with native range request streaming
  protocol.handle('clipx-media', (request) => {
    try {
      const url = new URL(request.url);
      let filePath = decodeURIComponent(url.pathname);
      if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(filePath)) {
        filePath = filePath.slice(1);
      }
      filePath = path.normalize(filePath);

      if (!fs.existsSync(filePath)) {
        console.warn('[Protocol] File not found:', filePath);
        return new Response('File Not Found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const rangeHeader = request.headers.get('range');

      const ext = path.extname(filePath).toLowerCase();
      const mimeTypes = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mov': 'video/quicktime',
        '.mkv': 'video/x-matroska',
        '.avi': 'video/x-msvideo',
        '.m4v': 'video/x-m4v',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.ogg': 'video/ogg'
      };
      const contentType = mimeTypes[ext] || 'video/mp4';

      if (rangeHeader) {
        // Parse RFC 7233 Range header: bytes=start-end, bytes=start-, or bytes=-suffix
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          let start = match[1] ? parseInt(match[1], 10) : NaN;
          let end = match[2] ? parseInt(match[2], 10) : NaN;

          if (isNaN(start)) {
            // Suffix range: bytes=-N (requesting last N bytes of file)
            if (!isNaN(end) && end > 0) {
              start = Math.max(0, fileSize - end);
              end = fileSize - 1;
            } else {
              start = 0;
              end = fileSize - 1;
            }
          } else {
            // Regular range: bytes=start-end or bytes=start-
            if (isNaN(end) || end >= fileSize) {
              end = fileSize - 1;
            }
          }

          if (start >= fileSize || start > end || start < 0) {
            return new Response('Requested range not satisfiable', {
              status: 416,
              headers: {
                'Content-Range': `bytes */${fileSize}`,
                'Accept-Ranges': 'bytes'
              }
            });
          }

          const chunkSize = (end - start) + 1;
          const fileStream = fs.createReadStream(filePath, { start, end });
          return new Response(Readable.toWeb(fileStream), {
            status: 206,
            headers: {
              'Content-Range': `bytes ${start}-${end}/${fileSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunkSize.toString(),
              'Content-Type': contentType
            }
          });
        }
      } else {
        const fileStream = fs.createReadStream(filePath);
        return new Response(Readable.toWeb(fileStream), {
          status: 200,
          headers: {
            'Content-Length': fileSize.toString(),
            'Accept-Ranges': 'bytes',
            'Content-Type': contentType
          }
        });
      }
    } catch (err) {
      console.error('[Protocol] Failed to stream local media:', err);
      return new Response('Error loading media: ' + err.message, { status: 500 });
    }
  });

  licensingService.init();
  if (process.env.CLIPXTON_ENFORCE_COMMERCIAL_LICENSE !== '1' && !licensingService.getStatus()?.isValid) {
    // Open Source Edition: automatically clear stale expired/revoked commercial keys from prior installs
    licensingService.deactivateLicense();
  }

  licensingService.onRevoked((data) => {
    console.warn('[Main] License revocation/regeneration callback triggered:', data);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('license:revoked', data);
    }
    const isRegen = (data && data.status === 'regenerated');
    dialog.showMessageBox(mainWindow, {
      type: isRegen ? 'info' : 'error',
      title: isRegen ? 'License Key Regenerated' : 'License Access Terminated',
      message: isRegen ? 'Your Clipxton license key has been regenerated.' : 'Your Clipxton license has been revoked.',
      detail: isRegen
        ? 'Your commercial license key was replaced with a new key by the software administrator.\n\nPlease enter your newly assigned license key to continue using Clipxton.'
        : `Reason provided by administrator:\n"${data.reason || 'Administrative Revocation'}"\n\nYou cannot continue using this software until a new valid license key is activated.`,
      buttons: ['Enter New Key']
    }).catch(() => {});
  });

  // Non-blocking background check on startup
  licensingService.validateOnline(false).then((res) => {
    if (res && (res.status === 'revoked' || res.status === 'regenerated')) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('license:revoked', {
          status: res.status,
          reason: res.reason || res.license?.revocationReason || (res.status === 'regenerated' ? 'License key was regenerated by administrator' : 'Administrative Revocation')
        });
      }
    }
  }).catch(err => {
    console.log('[Main] Startup online validation notice:', err.message);
  });

  // Build native application menu with Help > Check for Updates
  setupApplicationMenu();

  // Launch window immediately for instant UI feedback (<300ms)
  createWindow();

  // Initialize automatic update manager
  updateManager.init(mainWindow, {
    onBeforeRestart: async () => cleanupWorker()
  });

  // Schedule silent background update check at startup (non-blocking) and periodic recurring checks
  setTimeout(() => {
    updateManager.checkForUpdates(false).catch(err => {
      console.log('[Main] Startup update check notice:', err.message);
    });
  }, 1500);

  if (mainWindow) {
    if (mainWindow.webContents) {
      mainWindow.webContents.once('did-finish-load', () => {
        setTimeout(() => {
          updateManager.checkForUpdates(false).catch(() => {});
        }, 1000);
      });
    }

    // When the window regains focus while running, instantly check for updates
    mainWindow.on('focus', () => {
      updateManager.checkForUpdates(false).catch(() => {});
    });
  }

  // Real-time continuous background update check every 20 seconds while app is running
  setInterval(() => {
    updateManager.checkForUpdates(false).catch(() => {});
  }, 20 * 1000);

  // Concurrently ensure worker is running in parallel
  workerReadyPromise = ensureWorkerRunning();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

function cleanupWorker() {
  if (workerProcess) {
    try {
      if (process.platform === 'win32' && workerProcess.pid) {
        spawn('taskkill', ['/F', '/T', '/PID', workerProcess.pid.toString()], {
          windowsHide: true,
          stdio: 'ignore'
        });
      } else {
        workerProcess.kill();
      }
    } catch (e) {}
    workerProcess = null;
  }
}

function handleBeforeQuit() {
  isQuitting = true;
  if (tray) {
    try {
      tray.destroy();
    } catch (_) {}
    tray = null;
  }
  cleanupWorker();
}

app.on('before-quit', handleBeforeQuit);
app.on('will-quit', cleanupWorker);

app.on('window-all-closed', () => {
  cleanupWorker();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

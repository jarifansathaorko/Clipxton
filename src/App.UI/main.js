const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow = null;
let workerProcess = null;
const WORKER_PORT = 8765;
const WORKER_URL = `http://127.0.0.1:${WORKER_PORT}`;
const LONG_JOB_TIMEOUT_MS = 12 * 60 * 60 * 1000;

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

function ensureWorkerRunning() {
  return new Promise((resolve) => {
    // Check if worker is already responding
    makeWorkerRequest('/health')
      .then(() => {
        console.log('[Main] Background worker is already active.');
        resolve(true);
      })
      .catch(() => {
        console.log('[Main] Starting Python worker server...');
        const rootDir = path.resolve(__dirname, '..', '..');
        const venvPython = path.join(rootDir, '.venv', 'Scripts', 'python.exe');
        const workerScript = path.join(rootDir, 'src', 'App.Worker', 'worker_server.py');

        const pythonExe = require('fs').existsSync(venvPython) ? venvPython : 'python';
        workerProcess = spawn(pythonExe, [workerScript, WORKER_PORT.toString()], {
          cwd: rootDir,
          stdio: 'pipe',
          detached: false
        });

        workerProcess.stdout.on('data', (d) => console.log(`[Worker STDOUT] ${d}`));
        workerProcess.stderr.on('data', (d) => console.error(`[Worker STDERR] ${d}`));

        // Wait up to 5 seconds for health check
        let attempts = 0;
        const interval = setInterval(() => {
          attempts++;
          makeWorkerRequest('/health')
            .then(() => {
              clearInterval(interval);
              console.log('[Main] Worker started successfully.');
              resolve(true);
            })
            .catch(() => {
              if (attempts >= 10) {
                clearInterval(interval);
                console.warn('[Main] Worker did not respond in time, proceeding anyway.');
                resolve(false);
              }
            });
        }, 500);
      });
  });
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
    title: 'Clipxton — AI Video Clipper & Subtitler',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false // allow loading local file:// video paths for playback
    }
  };

  const fs = require('fs');
  if (fs.existsSync(iconPath)) {
    windowConfig.icon = iconPath;
  }

  mainWindow = new BrowserWindow(windowConfig);

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Renderer ${sourceId}:${line}] ${message}`);
  });
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[Main] Renderer process gone:', details);
  });
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('[Main] Failed to load:', errorCode, errorDescription);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('dialog:openVideo', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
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

ipcMain.handle('dialog:selectDirectory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Export Directory',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:selectDirectoryWithTitle', async (_, title) => {
  const result = await dialog.showOpenDialog(mainWindow, {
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
ipcMain.handle('worker:health', () => makeWorkerRequest('/health'));
ipcMain.handle('worker:probe', (_, filePath) => {
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('A valid file_path string is required to probe media.');
  }
  return makeWorkerRequest('/api/probe', 'POST', { file_path: filePath });
});
ipcMain.handle('worker:transcribe', (_, opts) => {
  if (!opts || !opts.video_path) {
    throw new Error('video_path is required for transcription.');
  }
  return makeWorkerRequest('/api/transcribe', 'POST', opts, LONG_JOB_TIMEOUT_MS);
});
ipcMain.handle('worker:transcribeStatus', () => makeWorkerRequest('/api/transcribe/status'));
ipcMain.handle('worker:toolsStatus', () => makeWorkerRequest('/api/tools/status'));
ipcMain.handle('worker:toolsSetPaths', (_, paths) => makeWorkerRequest('/api/tools/set-paths', 'POST', paths));
ipcMain.handle('worker:downloadModel', (_, opts) => makeWorkerRequest('/api/tools/download-model', 'POST', opts));
ipcMain.handle('worker:downloadModelStatus', () => makeWorkerRequest('/api/tools/download-model/status'));
ipcMain.handle('worker:getIntelArcStatus', () => makeWorkerRequest('/api/gpu/intel-arc-status'));
ipcMain.handle('worker:downloadOpenVinoModel', (_, opts) => makeWorkerRequest('/api/tools/download-openvino-model', 'POST', opts));
ipcMain.handle('worker:getOpenVinoModelStatus', () => makeWorkerRequest('/api/tools/download-openvino-model/status'));
ipcMain.handle('worker:downloadFFmpeg', (_, opts) => makeWorkerRequest('/api/tools/download-ffmpeg', 'POST', opts));
ipcMain.handle('worker:downloadFFmpegStatus', () => makeWorkerRequest('/api/tools/download-ffmpeg/status'));
ipcMain.handle('worker:easySetup', (_, opts) => makeWorkerRequest('/api/tools/easy-setup', 'POST', opts));
ipcMain.handle('worker:easySetupStatus', () => makeWorkerRequest('/api/tools/easy-setup/status'));
ipcMain.handle('worker:manualPacket', (_, opts) => makeWorkerRequest('/api/ai/manual-packet', 'POST', opts));
ipcMain.handle('worker:validateAI', (_, opts) => makeWorkerRequest('/api/ai/validate', 'POST', opts));
ipcMain.handle('worker:generateAPI', (_, opts) => makeWorkerRequest('/api/ai/generate-api', 'POST', opts));
ipcMain.handle('worker:exportClip', (_, opts) => makeWorkerRequest('/api/export', 'POST', opts, LONG_JOB_TIMEOUT_MS));
ipcMain.handle('worker:saveProject', (_, data) => makeWorkerRequest('/api/projects/save', 'POST', data));
ipcMain.handle('worker:loadProject', (_, projectId) => makeWorkerRequest('/api/projects/load', 'POST', { project_id: projectId }));
ipcMain.handle('worker:listProjects', () => makeWorkerRequest('/api/projects/list'));
ipcMain.handle('worker:relinkMedia', (_, data) => makeWorkerRequest('/api/projects/relink', 'POST', data));
ipcMain.handle('worker:captionPresets', () => makeWorkerRequest('/api/caption-presets'));
ipcMain.handle('worker:promptTemplates', () => makeWorkerRequest('/api/templates'));

app.whenReady().then(async () => {
  await ensureWorkerRunning();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (workerProcess) {
    try {
      workerProcess.kill();
    } catch (e) {}
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

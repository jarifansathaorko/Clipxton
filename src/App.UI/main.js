const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow = null;
let workerProcess = null;
const WORKER_PORT = 8765;
const WORKER_URL = `http://127.0.0.1:${WORKER_PORT}`;

function makeWorkerRequest(endpoint, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint, WORKER_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json'
      },
      timeout: 300000 // 5 minute timeout for long exports/transcriptions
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

    if (data && (method === 'POST' || method === 'PUT')) {
      req.write(JSON.stringify(data));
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
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#0b0f19',
    show: false,
    autoHideMenuBar: true,
    title: 'AI Clipper — Professional Viral Video Cutter',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false // allow loading local file:// video paths for playback
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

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
ipcMain.handle('worker:probe', (_, filePath) => makeWorkerRequest('/api/probe', 'POST', { file_path: filePath }));
ipcMain.handle('worker:transcribe', (_, opts) => makeWorkerRequest('/api/transcribe', 'POST', opts));
ipcMain.handle('worker:manualPacket', (_, opts) => makeWorkerRequest('/api/ai/manual-packet', 'POST', opts));
ipcMain.handle('worker:validateAI', (_, opts) => makeWorkerRequest('/api/ai/validate', 'POST', opts));
ipcMain.handle('worker:generateAPI', (_, opts) => makeWorkerRequest('/api/ai/generate-api', 'POST', opts));
ipcMain.handle('worker:exportClip', (_, opts) => makeWorkerRequest('/api/export', 'POST', opts));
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

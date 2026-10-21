const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Native dialogs
  openVideoFile: () => ipcRenderer.invoke('dialog:openVideo'),
  selectOutputDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
  openFolder: (dirPath) => ipcRenderer.invoke('app:openFolder', dirPath),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),

  // Worker API
  getWorkerHealth: () => ipcRenderer.invoke('worker:health'),
  probeMedia: (filePath) => ipcRenderer.invoke('worker:probe', filePath),
  transcribeMedia: (options) => ipcRenderer.invoke('worker:transcribe', options),
  getManualHandoffPacket: (options) => ipcRenderer.invoke('worker:manualPacket', options),
  validateAIResponse: (options) => ipcRenderer.invoke('worker:validateAI', options),
  generateWithAPI: (options) => ipcRenderer.invoke('worker:generateAPI', options),
  exportClip: (options) => ipcRenderer.invoke('worker:exportClip', options),
  saveProject: (manifest, transcript) => ipcRenderer.invoke('worker:saveProject', { manifest, transcript }),
  loadProject: (projectId) => ipcRenderer.invoke('worker:loadProject', projectId),
  listProjects: () => ipcRenderer.invoke('worker:listProjects'),
  relinkMedia: (projectId, newPath) => ipcRenderer.invoke('worker:relinkMedia', { projectId, newPath }),
  getCaptionPresets: () => ipcRenderer.invoke('worker:captionPresets'),
  getPromptTemplates: () => ipcRenderer.invoke('worker:promptTemplates')
});

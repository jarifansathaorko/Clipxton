const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Safe path extraction for drag-and-drop in modern Chromium/Electron
  getPathForFile: (file) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file);
      }
    } catch (err) {
      console.warn('webUtils.getPathForFile error:', err);
    }
    return file ? (file.path || '') : '';
  },

  // Native dialogs
  openVideoFile: () => ipcRenderer.invoke('dialog:openVideo'),
  openImageFile: () => ipcRenderer.invoke('dialog:openImage'),
  selectOutputDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
  selectDirectory: (title) => ipcRenderer.invoke('dialog:selectDirectoryWithTitle', title),
  selectDirectoryWithTitle: (title) => ipcRenderer.invoke('dialog:selectDirectoryWithTitle', title),
  openFolder: (dirPath) => ipcRenderer.invoke('app:openFolder', dirPath),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),

  // Worker API
  getWorkerHealth: () => ipcRenderer.invoke('worker:health'),
  probeMedia: (filePath) => ipcRenderer.invoke('worker:probe', filePath),
  transcribeMedia: (options) => ipcRenderer.invoke('worker:transcribe', options),
  getTranscriptionStatus: () => ipcRenderer.invoke('worker:transcribeStatus'),
  cancelTranscription: () => ipcRenderer.invoke('worker:cancelTranscription'),
  getToolsStatus: () => ipcRenderer.invoke('worker:toolsStatus'),
  setToolsPaths: (paths) => ipcRenderer.invoke('worker:toolsSetPaths', paths),
  downloadWhisperModel: (opts) => ipcRenderer.invoke('worker:downloadModel', opts),
  deleteWhisperModel: (opts) => ipcRenderer.invoke('worker:deleteModel', opts),
  getDownloadModelStatus: () => ipcRenderer.invoke('worker:downloadModelStatus'),
  getIntelArcStatus: () => ipcRenderer.invoke('worker:getIntelArcStatus'),
  downloadOpenVinoModel: (opts) => ipcRenderer.invoke('worker:downloadOpenVinoModel', opts),
  getOpenVinoModelStatus: () => ipcRenderer.invoke('worker:getOpenVinoModelStatus'),
  downloadFFmpeg: (opts) => ipcRenderer.invoke('worker:downloadFFmpeg', opts),
  getDownloadFFmpegStatus: () => ipcRenderer.invoke('worker:downloadFFmpegStatus'),
  checkFolderForModels: (folderPath) => ipcRenderer.invoke('worker:checkFolderForModels', folderPath),
  runEasySetup: (opts) => ipcRenderer.invoke('worker:easySetup', opts),
  getEasySetupStatus: () => ipcRenderer.invoke('worker:easySetupStatus'),
  getManualHandoffPacket: (options) => ipcRenderer.invoke('worker:manualPacket', options),
  validateAIResponse: (options) => ipcRenderer.invoke('worker:validateAI', options),
  detectSilences: (options) => ipcRenderer.invoke('worker:detectSilences', options),
  buildEditPlan: (options) => ipcRenderer.invoke('worker:buildEditPlan', options),
  generatePreview: (options) => ipcRenderer.invoke('worker:generatePreview', options),
  generateWithAPI: (options) => ipcRenderer.invoke('worker:generateAPI', options),
  exportClip: (options) => ipcRenderer.invoke('worker:exportClip', options),
  cancelExport: () => ipcRenderer.invoke('worker:cancelExport'),
  getExportStatus: () => ipcRenderer.invoke('worker:exportStatus'),
  saveProject: (manifest, transcript) => ipcRenderer.invoke('worker:saveProject', { manifest, transcript }),
  loadProject: (projectId) => ipcRenderer.invoke('worker:loadProject', projectId),
  listProjects: () => ipcRenderer.invoke('worker:listProjects'),
  deleteProject: (projectId) => ipcRenderer.invoke('worker:deleteProject', projectId),
  relinkMedia: (projectId, newPath) => ipcRenderer.invoke('worker:relinkMedia', {
    project_id: projectId,
    new_media_path: newPath
  }),
  getCaptionPresets: () => ipcRenderer.invoke('worker:captionPresets'),
  getPromptTemplates: () => ipcRenderer.invoke('worker:promptTemplates'),
  listCustomTemplates: () => ipcRenderer.invoke('worker:listCustomTemplates'),
  saveCustomTemplate: (tpl) => ipcRenderer.invoke('worker:saveCustomTemplate', tpl),
  deleteCustomTemplate: (tplId) => ipcRenderer.invoke('worker:deleteCustomTemplate', tplId),

  // Media Downloader APIs
  fetchMediaInfo: (url) => ipcRenderer.invoke('mediaDownloader:fetchInfo', url),
  downloadMediaFromUrl: (options) => ipcRenderer.invoke('mediaDownloader:startDownload', options),
  getMediaDownloadStatus: () => ipcRenderer.invoke('mediaDownloader:getStatus'),
  cancelMediaDownload: () => ipcRenderer.invoke('mediaDownloader:cancel'),
  // Offline Licensing APIs
  getLicenseStatus: () => ipcRenderer.invoke('license:getStatus'),
  importLicense: (content) => ipcRenderer.invoke('license:import', content),
  importLicenseFile: () => ipcRenderer.invoke('license:importFromFile'),
  deactivateLicense: () => ipcRenderer.invoke('license:deactivate'),
  checkFeature: (feature) => ipcRenderer.invoke('license:checkFeature', feature),
  // Online & Hybrid Licensing APIs
  activateOnlineKey: (licenseKey, serverUrl) => ipcRenderer.invoke('license:activateOnlineKey', { licenseKey, serverUrl }),
  validateOnlineLicense: (force) => ipcRenderer.invoke('license:validateOnline', force),
  deactivateDevice: () => ipcRenderer.invoke('license:deactivateDevice'),
  onLicenseRevoked: (callback) => ipcRenderer.on('license:revoked', (_, data) => callback(data)),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  setNativeTheme: (theme) => ipcRenderer.invoke('app:setTheme', theme),
  setMinimizeToTray: (enabled) => ipcRenderer.invoke('app:setMinimizeToTray', enabled),
  getMinimizeToTray: () => ipcRenderer.invoke('app:getMinimizeToTray'),

  // AI Generation & BYOK APIs
  getAiConfig: () => ipcRenderer.invoke('ai:getConfig'),
  setAiMode: (mode) => ipcRenderer.invoke('ai:setActiveMode', mode),
  setAiProvider: (provider) => ipcRenderer.invoke('ai:setActiveProvider', provider),
  saveByokKey: (provider, apiKey, selectedModel, keyName) => ipcRenderer.invoke('ai:saveByokKey', { provider, apiKey, selectedModel, keyName }),
  renameAiKey: (provider, name) => ipcRenderer.invoke('ai:renameKey', { provider, name }),
  removeByokKey: (provider) => ipcRenderer.invoke('ai:removeByokKey', { provider }),
  setAiModel: (provider, model) => ipcRenderer.invoke('ai:setSelectedModel', { provider, model }),
  refreshAiModels: (provider) => ipcRenderer.invoke('ai:refreshModels', { provider }),
  testAiConnection: (provider, apiKey, model) => ipcRenderer.invoke('ai:testConnection', { provider, apiKey, model }),
  generateAiClips: (options) => ipcRenderer.invoke('ai:generate', options),

  // Automatic Updates APIs
  checkForUpdates: (manual = true) => ipcRenderer.invoke('updater:check', manual),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  cancelUpdateDownload: () => ipcRenderer.invoke('updater:cancelDownload'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('updater:quitAndInstall'),
  getUpdateStatus: () => ipcRenderer.invoke('updater:getStatus'),
  getAppVersion: () => ipcRenderer.invoke('updater:getVersion'),
  onUpdateStatus: (callback) => {
    const handler = (_, status) => {
      if (typeof callback === 'function') callback(status);
    };
    ipcRenderer.on('updater:status-changed', handler);
    return () => ipcRenderer.removeListener('updater:status-changed', handler);
  }
});

// ==================== THEME MANAGEMENT ====================
function applyTheme(themeName) {
  const normalized = (themeName === 'white_cream') ? 'white_cream' : 'neon_black';
  document.documentElement.setAttribute('data-theme', normalized);
  document.body.setAttribute('data-theme', normalized);
  if (normalized === 'white_cream') {
    document.body.classList.remove('theme-dark');
    document.body.classList.add('theme-white-cream');
  } else {
    document.body.classList.remove('theme-white-cream');
    document.body.classList.add('theme-dark');
  }
  const themeSelect = document.getElementById('setting-theme');
  if (themeSelect && themeSelect.value !== normalized) {
    themeSelect.value = normalized;
  }
  if (window.api && typeof window.api.setNativeTheme === 'function') {
    window.api.setNativeTheme(normalized).catch(() => {});
  }
}

// Clipxton — Frontend Application Controller (renderer.js)
// Overhauled for Sleek Dark Navy & Neon Violet-Blue Modern UI

const BUILTIN_CAPTION_PRESETS = {
  tiktok_pop: {
    font_family: 'Arial, sans-serif',
    font_size: 28,
    font_weight: 'bold',
    primary_color: '#FFFFFF',
    highlight_color: '#FFE600',
    stroke_color: '#000000',
    stroke_width: 4,
    shadow: true,
    position: 'bottom',
    margin_bottom: 80,
    karaoke_effect: true
  },
  karaoke_vibrant: {
    font_family: 'Arial Black, Arial, sans-serif',
    font_size: 26,
    font_weight: '900',
    primary_color: '#F0F0F0',
    highlight_color: '#00FF66',
    stroke_color: '#111111',
    stroke_width: 3,
    shadow: true,
    position: 'center',
    margin_bottom: 0,
    karaoke_effect: true
  },
  bold_yellow: {
    font_family: 'Impact, Arial Black, sans-serif',
    font_size: 30,
    font_weight: '900',
    primary_color: '#FFD700',
    highlight_color: '#FFFFFF',
    stroke_color: '#000000',
    stroke_width: 4,
    shadow: true,
    position: 'bottom',
    margin_bottom: 90,
    karaoke_effect: true
  },
  clean_minimal: {
    font_family: 'Segoe UI, Helvetica Neue, sans-serif',
    font_size: 24,
    font_weight: 'bold',
    primary_color: '#FFFFFF',
    highlight_color: '#00D2FF',
    stroke_color: '#000000',
    stroke_width: 2,
    shadow: true,
    position: 'bottom',
    margin_bottom: 60,
    karaoke_effect: false
  },
  boxed_badge: {
    font_family: 'Arial, sans-serif',
    font_size: 24,
    font_weight: 'bold',
    primary_color: '#FFFFFF',
    highlight_color: '#FF4500',
    stroke_color: 'transparent',
    stroke_width: 0,
    background_box: 'rgba(0, 0, 0, 0.78)',
    shadow: false,
    position: 'bottom',
    margin_bottom: 70,
    karaoke_effect: true
  },
  mrbeast_bold: {
    font_family: 'Komika Axis, Impact, Arial Black, sans-serif',
    font_size: 32,
    font_weight: '900',
    primary_color: '#FFFFFF',
    highlight_color: '#FFDE00',
    stroke_color: '#000000',
    stroke_width: 5,
    shadow: true,
    position: 'center',
    margin_bottom: 0,
    karaoke_effect: true
  },
  neon_cyber: {
    font_family: 'Trebuchet MS, Arial Black, sans-serif',
    font_size: 28,
    font_weight: '900',
    primary_color: '#00F0FF',
    highlight_color: '#FF007F',
    stroke_color: '#0D0221',
    stroke_width: 4,
    shadow: true,
    position: 'bottom',
    margin_bottom: 75,
    karaoke_effect: true
  },
  crimson_action: {
    font_family: 'Impact, Arial Black, sans-serif',
    font_size: 30,
    font_weight: '900',
    primary_color: '#FFFFFF',
    highlight_color: '#FF2A2A',
    stroke_color: '#180000',
    stroke_width: 4,
    shadow: true,
    position: 'bottom',
    margin_bottom: 85,
    karaoke_effect: true
  },
  golden_luxury: {
    font_family: 'Georgia, Times New Roman, serif',
    font_size: 26,
    font_weight: 'bold',
    primary_color: '#FFDF73',
    highlight_color: '#FFFFFF',
    stroke_color: '#2C1E00',
    stroke_width: 3,
    shadow: true,
    position: 'bottom',
    margin_bottom: 70,
    karaoke_effect: true
  },
  pastel_dream: {
    font_family: 'Segoe UI, Arial, sans-serif',
    font_size: 26,
    font_weight: 'bold',
    primary_color: '#E6E6FA',
    highlight_color: '#98FF98',
    stroke_color: '#2D1B4E',
    stroke_width: 3,
    shadow: true,
    position: 'bottom',
    margin_bottom: 70,
    karaoke_effect: true
  },
  classic_cinema: {
    font_family: 'Segoe UI, Arial, sans-serif',
    font_size: 24,
    font_weight: '600',
    primary_color: '#F5F5F5',
    highlight_color: '#FFB84D',
    stroke_color: '#111111',
    stroke_width: 2,
    shadow: true,
    position: 'bottom',
    margin_bottom: 60,
    karaoke_effect: true
  }
};

let state = {
  currentView: 'view-home',
  currentGenStep: 1, // 1: AI Clip Generation, 2: Generated Clips
  currentProject: null,
  currentTranscript: null,
  activeClipId: null,
  presets: { ...BUILTIN_CAPTION_PRESETS },
  templates: {},
  logs: [],
  exportDir: 'exports',
  isPlaying: false,
  isTranscribing: false,
  isExporting: false,
  workflowMode: 'review',
  currentChunkIndex: 0,
  totalChunks: 1,
  selectedClips: new Set(),
  projectsList: [],
  preferredWhisperModel: ''
};

let subtitleDragState = {
  isDragging: false,
  offsetX: 0,
  offsetY: 0
};

// UI Elements Cache
const videoPlayer = document.getElementById('preview-player');
const thumbPreviewPlayer = document.getElementById('thumb-preview-player');
const timecodeDisplay = document.getElementById('timecode-display');
const mediaDropzone = document.getElementById('media-dropzone');
const timelineCard = document.getElementById('timeline-card');
const clipsListContainer = document.getElementById('clips-list-container');
const emptyStateDeck = document.getElementById('empty-state-deck');
const cropOverlay = document.getElementById('crop-overlay');
const cropSlider = document.getElementById('crop-x-slider');
const cropValLabel = document.getElementById('crop-x-val');
const subtitleText = document.getElementById('subtitle-text');
const subtitleOverlay = document.getElementById('subtitle-overlay');
const trimStartSlider = document.getElementById('trim-start-slider');
const trimEndSlider = document.getElementById('trim-end-slider');
const trimStartVal = document.getElementById('trim-start-val');
const trimEndVal = document.getElementById('trim-end-val');
const timelineDurationLabel = document.getElementById('timeline-duration-label');
const timelineClipRange = document.getElementById('timeline-clip-range');
const timelinePlayhead = document.getElementById('timeline-playhead');
const timelineTrack = document.getElementById('timeline-track');
const timelineProgress = document.getElementById('timeline-progress');
const toastContainer = document.getElementById('toast-container');
const acceptedCountBadge = document.getElementById('accepted-count-badge');
const logsConsole = document.getElementById('logs-console');

// Bottom Bar Elements
const bottomStatusDot = document.getElementById('bottom-status-dot');
const bottomStatusTitle = document.getElementById('bottom-status-title');
const bottomStatusDetail = document.getElementById('bottom-status-detail');
const globalProgressTrack = document.getElementById('global-progress-track');
const globalProgressFill = document.getElementById('global-progress-fill');
const globalProgressPct = document.getElementById('global-progress-pct');
const globalProgressEta = document.getElementById('global-progress-eta');
const btnGlobalCancel = document.getElementById('btn-global-cancel');
const btnGlobalExport = document.getElementById('btn-global-export-selected');
const globalAcceptedCount = document.getElementById('global-accepted-count');

// Stepper Elements
const generatorStepper = document.getElementById('generator-stepper');
const deckSteps12 = document.getElementById('deck-steps-1-and-2');
const deckStep3 = document.getElementById('deck-step-3-clips');

// Logging
function log(level, message, module = 'App') {
  const time = new Date().toLocaleTimeString();
  const entry = `[${time}] [${module}] [${level.toUpperCase()}] ${message}`;
  state.logs.push(entry);
  if (logsConsole) {
    logsConsole.textContent = state.logs.join('\n');
    logsConsole.scrollTop = logsConsole.scrollHeight;
  }
}

// Toast Notifications
function showToast(message, type = 'info', duration = 4000) {
  if (!toastContainer) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'toast-error' : (type === 'success' ? 'toast-success' : (type === 'warning' ? 'toast-warning' : ''))}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// Time Formatting Helpers
function formatMs(ms) {
  const totalSec = Math.max(0, ms) / 1000.0;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

function formatShortTime(ms) {
  const totalSec = Math.max(0, ms) / 1000.0;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

function formatDurationHuman(ms) {
  const totalSec = Math.round(Math.max(0, ms) / 1000.0);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

// Safe Local Video URI Generator
function toLocalVideoUrl(filePath) {
  if (!filePath || typeof filePath !== 'string') return '';
  const normalized = filePath.replace(/\\/g, '/');
  const cleanPath = normalized.startsWith('/') ? normalized : '/' + normalized;
  // Encode path segments properly to prevent '#' or '?' from truncating filenames
  const encodedSegments = cleanPath.split('/').map(seg => {
    if (/^[a-zA-Z]:$/.test(seg)) return seg;
    return encodeURIComponent(seg);
  }).join('/');
  return 'clipx-media://local' + encodedSegments;
}

// ==================== UNIFIED BOTTOM BAR CONTROLLER ====================
function updateBottomBar(options = {}) {
  const {
    title = 'Ready',
    detail = 'Import a video to get started',
    percent = null,
    eta = '',
    status = 'online', // 'online' | 'busy' | 'error'
    showCancel = false,
    showExport = false
  } = options;

  if (bottomStatusTitle) bottomStatusTitle.textContent = title;
  if (bottomStatusDetail) bottomStatusDetail.textContent = detail;

  if (bottomStatusDot) {
    bottomStatusDot.className = `status-indicator-dot ${status}`;
  }

  if (percent !== null && percent !== undefined) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    if (globalProgressFill) globalProgressFill.style.width = `${clamped}%`;
    if (globalProgressPct) {
      globalProgressPct.style.display = 'inline-block';
      globalProgressPct.textContent = `${clamped}%`;
    }
  } else {
    if (globalProgressFill) globalProgressFill.style.width = '0%';
    if (globalProgressPct) globalProgressPct.style.display = 'none';
  }

  if (globalProgressEta) {
    globalProgressEta.textContent = eta ? `ETA: ${eta}` : '';
  }

  if (btnGlobalCancel) {
    btnGlobalCancel.style.display = showCancel ? 'inline-flex' : 'none';
  }

  if (btnGlobalExport) {
    btnGlobalExport.style.display = showExport ? 'inline-flex' : 'none';
  }
}

// ==================== VIEW NAVIGATION ====================
function switchView(viewId) {
  state.currentView = viewId;

  // Update sidebar active state
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === viewId);
  });

  // Toggle View Panels
  document.querySelectorAll('.view-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === viewId);
  });

  // Top header elements
  const heading = document.getElementById('page-title-heading');
  if (viewId === 'view-generator') {
    if (generatorStepper) generatorStepper.style.display = 'flex';
    if (heading) heading.innerHTML = '';
    renderGeneratorSubviews();
  } else {
    if (generatorStepper) generatorStepper.style.display = 'none';
    const titles = {
      'view-home': 'Home',
      'view-projects': 'Projects',
      'view-history': 'Export History',
      'view-settings': 'Settings & Preferences'
    };
    if (heading) heading.innerHTML = `<h2>${titles[viewId] || ''}</h2>`;
  }

  // Reload data for particular views
  if (viewId === 'view-projects') {
    renderProjectsPage();
  } else if (viewId === 'view-history') {
    renderHistoryPage();
  } else if (viewId === 'view-settings') {
    refreshToolsStatus().catch(() => {});
  } else if (viewId === 'view-home') {
    loadRecentProjectsList();
  }

  if (viewId !== 'view-generator') {
    if (btnGlobalExport) btnGlobalExport.style.display = 'none';
    if (!state.isExporting && !state.isTranscribing) {
      updateBottomBar({
        title: 'Engine Ready',
        detail: state.currentProject ? `Project: ${state.currentProject.title || state.currentProject.name || 'Untitled'}` : 'Drop or browse video to begin',
        status: 'online',
        showExport: false
      });
    }
  }

  updateExportCounts();
}

function setGeneratorStep(stepNum) {
  // Normalize step: 1 is AI Clip Generation, 2 (or 3) is Generated Clips
  const targetStep = (stepNum >= 2) ? 2 : 1;
  state.currentGenStep = targetStep;

  // Update Stepper buttons (1 and 2)
  [1, 2].forEach(n => {
    const btn = document.getElementById(`step-btn-${n}`);
    if (btn) {
      btn.classList.toggle('active', n === targetStep);
      btn.classList.toggle('completed', n < targetStep);
    }
  });

  renderGeneratorSubviews();
}

function renderGeneratorSubviews() {
  if (state.currentGenStep === 1) {
    if (deckSteps12) deckSteps12.style.display = 'grid';
    if (deckStep3) deckStep3.style.display = 'none';
  } else {
    if (deckSteps12) deckSteps12.style.display = 'none';
    if (deckStep3) deckStep3.style.display = 'grid';
    updateCropOverlay();
  }
  updateExportCounts();
}

// Dirty-State Tracking & Unified Settings Persistence
function getSettingsFormData() {
  const clipCountEl = document.getElementById('setting-clip-count');
  const minDurEl = document.getElementById('setting-min-dur');
  const maxDurEl = document.getElementById('setting-max-dur');
  const gpuEl = document.getElementById('setting-gpu');
  const themeEl = document.getElementById('setting-theme');
  const trayToggleEl = document.getElementById('toggle-tray');
  const updatesToggleEl = document.getElementById('toggle-updates');
  const notifToggleEl = document.getElementById('toggle-notifications');
  const whisperModelEl = document.getElementById('setting-whisper-model');
  const defaultGenreEl = document.getElementById('setting-default-genre');
  const apiProviderEl = document.getElementById('api-provider-select');
  const apiKeyEl = document.getElementById('api-key-input');
  const subtitlePresetEl = document.getElementById('settings-preset-select');
  const subtitleSizeEl = document.getElementById('settings-subtitle-size');
  const burnInEl = document.getElementById('settings-check-burn-in');
  const exportSrtEl = document.getElementById('settings-check-export-srt');
  const ffmpegDirEl = document.getElementById('display-ffmpeg-dir');
  const whisperDirEl = document.getElementById('display-whisper-dir');
  const exportDirEl = document.getElementById('display-storage-export-dir') || document.getElementById('export-path-label');

  return {
    clip_count: clipCountEl ? clipCountEl.value : '10',
    min_dur: minDurEl ? minDurEl.value : '15',
    max_dur: maxDurEl ? maxDurEl.value : '60',
    gpu: gpuEl ? gpuEl.value : 'auto',
    theme: themeEl ? ((themeEl.value === 'white_cream') ? 'white_cream' : 'neon_black') : 'neon_black',
    toggle_tray: trayToggleEl ? trayToggleEl.checked : true,
    toggle_updates: updatesToggleEl ? updatesToggleEl.checked : true,
    toggle_notifications: notifToggleEl ? notifToggleEl.checked : true,
    crop_mode: state.defaultCropMode || getActiveCropMode(),
    aspect_ratio: state.defaultAspectRatio || (state.currentProject?.settings?.aspect_ratio || '9:16'),
    whisper_model: whisperModelEl ? whisperModelEl.value : 'base.en',
    default_genre: defaultGenreEl ? defaultGenreEl.value : 'general',
    api_provider: apiProviderEl ? apiProviderEl.value : 'openai',
    api_key: apiKeyEl ? apiKeyEl.value.trim() : '',
    subtitle_preset: subtitlePresetEl ? subtitlePresetEl.value : 'tiktok_pop',
    subtitle_size: subtitleSizeEl ? subtitleSizeEl.value : '28',
    burn_in: burnInEl ? burnInEl.checked : true,
    burn_in_title: document.getElementById('settings-check-burn-in-title') ? document.getElementById('settings-check-burn-in-title').checked : true,
    export_srt: exportSrtEl ? exportSrtEl.checked : true,
    ffmpeg_dir: ffmpegDirEl ? ffmpegDirEl.textContent.trim() : '',
    whisper_dir: whisperDirEl ? whisperDirEl.textContent.trim() : '',
    export_dir: exportDirEl ? exportDirEl.textContent.trim() : ''
  };
}

function checkSettingsDirty() {
  const banner = document.getElementById('settings-footer-banner');
  if (!banner) return false;
  if (!state.savedSettingsSnapshot) {
    banner.classList.remove('is-dirty');
    return false;
  }
  const current = JSON.stringify(getSettingsFormData());
  const isDirty = current !== state.savedSettingsSnapshot;
  if (isDirty) {
    banner.classList.add('is-dirty');
    const statusText = document.getElementById('settings-save-status-text');
    const dot = document.getElementById('settings-status-dot');
    if (statusText) statusText.textContent = 'Unsaved changes pending';
    if (dot) dot.className = 'status-indicator-dot warning';
  } else {
    banner.classList.remove('is-dirty');
    const statusText = document.getElementById('settings-save-status-text');
    const dot = document.getElementById('settings-status-dot');
    if (statusText) statusText.textContent = 'All preferences up to date';
    if (dot) dot.className = 'status-indicator-dot online';
  }
  return isDirty;
}

function captureSettingsSnapshot() {
  state.savedSettingsSnapshot = JSON.stringify(getSettingsFormData());
  const banner = document.getElementById('settings-footer-banner');
  if (banner) {
    banner.classList.remove('is-dirty');
    const statusText = document.getElementById('settings-save-status-text');
    const dot = document.getElementById('settings-status-dot');
    if (statusText) statusText.textContent = 'All preferences up to date';
    if (dot) dot.className = 'status-indicator-dot online';
  }
}

function discardSettingsChanges() {
  if (!state.savedSettingsSnapshot) return;
  try {
    const saved = JSON.parse(state.savedSettingsSnapshot);
    if (document.getElementById('setting-clip-count')) document.getElementById('setting-clip-count').value = saved.clip_count;
    if (document.getElementById('setting-min-dur')) document.getElementById('setting-min-dur').value = saved.min_dur;
    if (document.getElementById('setting-max-dur')) document.getElementById('setting-max-dur').value = saved.max_dur;
    if (document.getElementById('setting-gpu')) document.getElementById('setting-gpu').value = saved.gpu;
    if (document.getElementById('setting-theme')) {
      const savedTheme = (saved.theme === 'white_cream') ? 'white_cream' : 'neon_black';
      document.getElementById('setting-theme').value = savedTheme;
      applyTheme(savedTheme);
    }
    if (document.getElementById('toggle-tray')) document.getElementById('toggle-tray').checked = saved.toggle_tray;
    if (document.getElementById('toggle-updates')) document.getElementById('toggle-updates').checked = saved.toggle_updates;
    if (document.getElementById('toggle-notifications')) document.getElementById('toggle-notifications').checked = saved.toggle_notifications;
    if (document.getElementById('setting-whisper-model')) document.getElementById('setting-whisper-model').value = saved.whisper_model;
    if (document.getElementById('setting-default-genre')) document.getElementById('setting-default-genre').value = saved.default_genre;
    if (document.getElementById('api-provider-select')) document.getElementById('api-provider-select').value = saved.api_provider;
    if (document.getElementById('api-key-input')) document.getElementById('api-key-input').value = saved.api_key;
    if (document.getElementById('settings-preset-select')) document.getElementById('settings-preset-select').value = saved.subtitle_preset;
    if (document.getElementById('preset-select')) document.getElementById('preset-select').value = saved.subtitle_preset;
    if (document.getElementById('settings-subtitle-size')) document.getElementById('settings-subtitle-size').value = saved.subtitle_size;
    if (document.getElementById('subtitle-size-select')) document.getElementById('subtitle-size-select').value = saved.subtitle_size;
    if (document.getElementById('settings-check-burn-in')) document.getElementById('settings-check-burn-in').checked = saved.burn_in;
    if (document.getElementById('check-burn-in')) document.getElementById('check-burn-in').checked = saved.burn_in;
    if (document.getElementById('settings-check-burn-in-title')) document.getElementById('settings-check-burn-in-title').checked = (saved.burn_in_title !== false);
    if (document.getElementById('check-burn-in-title')) document.getElementById('check-burn-in-title').checked = (saved.burn_in_title !== false);
    if (document.getElementById('settings-check-export-srt')) document.getElementById('settings-check-export-srt').checked = saved.export_srt;
    if (document.getElementById('check-export-srt')) document.getElementById('check-export-srt').checked = saved.export_srt;

    applySubtitlePresetStyle();
    captureSettingsSnapshot();
    showToast('Discarded unsaved changes.', 'info');
  } catch (err) {
    log('error', `Failed to discard settings changes: ${err.message}`);
  }
}

async function saveAllPreferences() {
  const btnBottom = document.getElementById('btn-save-all-settings-bottom');
  const statusText = document.getElementById('settings-save-status-text');
  const statusDot = document.getElementById('settings-status-dot');

  // Gather values across all tabs
  const clipCountEl = document.getElementById('setting-clip-count');
  const minDurEl = document.getElementById('setting-min-dur');
  const maxDurEl = document.getElementById('setting-max-dur');
  const gpuEl = document.getElementById('setting-gpu');
  const themeEl = document.getElementById('setting-theme');
  const trayToggleEl = document.getElementById('toggle-tray');
  const updatesToggleEl = document.getElementById('toggle-updates');
  const notifToggleEl = document.getElementById('toggle-notifications');

  const whisperModelEl = document.getElementById('setting-whisper-model');
  const defaultGenreEl = document.getElementById('setting-default-genre');

  const apiProviderEl = document.getElementById('api-provider-select');
  const apiKeyEl = document.getElementById('api-key-input');

  const ffmpegDirEl = document.getElementById('display-ffmpeg-dir');
  const whisperDirEl = document.getElementById('display-whisper-dir');
  const exportDirEl = document.getElementById('display-storage-export-dir') || document.getElementById('export-path-label');

  const subtitlePresetEl = document.getElementById('settings-preset-select');
  const subtitleSizeEl = document.getElementById('settings-subtitle-size');
  const burnInEl = document.getElementById('settings-check-burn-in');
  const exportSrtEl = document.getElementById('settings-check-export-srt');

  const rawFf = ffmpegDirEl ? ffmpegDirEl.textContent.trim() : '';
  const rawWh = whisperDirEl ? whisperDirEl.textContent.trim() : '';
  const cleanFf = (rawFf !== 'Checking...' && !rawFf.includes('Not configured')) ? rawFf : '';
  const cleanWh = (rawWh !== 'Checking...' && !rawWh.includes('Default Hugging Face')) ? rawWh : '';
  const cleanExp = (exportDirEl && exportDirEl.textContent.trim()) ? exportDirEl.textContent.trim() : (state.exportDir || 'exports/');

  const chosenSize = subtitleSizeEl ? parseInt(subtitleSizeEl.value, 10) || 28 : 28;
  const chosenPreset = subtitlePresetEl ? subtitlePresetEl.value : 'tiktok_pop';
  const chosenBurnIn = burnInEl ? burnInEl.checked : true;
  const chosenExportSrt = exportSrtEl ? exportSrtEl.checked : true;

  const prefs = {
    clip_count: clipCountEl ? parseInt(clipCountEl.value, 10) || 10 : 10,
    min_dur: minDurEl ? parseInt(minDurEl.value, 10) || 15 : 15,
    max_dur: maxDurEl ? parseInt(maxDurEl.value, 10) || 60 : 60,
    gpu: gpuEl ? gpuEl.value : 'auto',
    theme: themeEl ? ((themeEl.value === 'white_cream') ? 'white_cream' : 'neon_black') : 'neon_black',
    toggle_tray: trayToggleEl ? trayToggleEl.checked : true,
    toggle_updates: updatesToggleEl ? updatesToggleEl.checked : true,
    toggle_notifications: notifToggleEl ? notifToggleEl.checked : true,

    whisper_model: whisperModelEl ? whisperModelEl.value : 'base.en',
    default_genre: defaultGenreEl ? defaultGenreEl.value : 'general',

    api_provider: apiProviderEl ? apiProviderEl.value : 'openai',
    api_key: apiKeyEl ? apiKeyEl.value.trim() : '',

    ffmpeg_dir: cleanFf,
    whisper_models_dir: cleanWh,
    export_dir: cleanExp,

    subtitle_preset: chosenPreset,
    font_size: chosenSize,
    burn_in: chosenBurnIn,
    export_srt: chosenExportSrt
  };

  if (btnBottom) {
    btnBottom.disabled = true;
    btnBottom.innerHTML = '<span>⏳</span> <span>Saving Settings...</span>';
  }

  try {
    localStorage.setItem('clipxton_preferences', JSON.stringify(prefs));
    state.exportDir = cleanExp;

    // Persist API key if provided
    if (prefs.api_key && window.api && window.api.saveApiKey) {
      try {
        await window.api.saveApiKey({ provider: prefs.api_provider, key: prefs.api_key });
      } catch (e) {}
    }

    // Persist Storage Paths to Worker
    if (window.api && window.api.setToolsPaths) {
      await window.api.setToolsPaths({
        ffmpeg_dir: prefs.ffmpeg_dir,
        whisper_models_dir: prefs.whisper_models_dir
      });
    }

    // Sync active project if loaded
    if (state.currentProject && state.currentProject.settings) {
      state.currentProject.settings.clip_count = prefs.clip_count;
      state.currentProject.settings.min_duration_sec = prefs.min_dur;
      state.currentProject.settings.max_duration_sec = prefs.max_dur;
      state.currentProject.settings.gpu_acceleration = prefs.gpu;
      state.currentProject.settings.export_dir = prefs.export_dir;
      if (!state.currentProject.settings.subtitle_style) {
        state.currentProject.settings.subtitle_style = {};
      }
      state.currentProject.settings.subtitle_style.preset = prefs.subtitle_preset;
      state.currentProject.settings.subtitle_style.font_size = prefs.font_size;
      state.currentProject.settings.subtitle_style.burn_in = prefs.burn_in;
      state.currentProject.settings.subtitle_style.export_srt = prefs.export_srt;
      debouncedSaveProject();
    }

    // Sync Generator Deck controls
    const deckPreset = document.getElementById('preset-select');
    if (deckPreset) deckPreset.value = prefs.subtitle_preset;
    const deckSize = document.getElementById('subtitle-size-select');
    if (deckSize) deckSize.value = String(prefs.font_size);
    const deckBurnIn = document.getElementById('check-burn-in');
    if (deckBurnIn) deckBurnIn.checked = prefs.burn_in;
    const deckSrt = document.getElementById('check-export-srt');
    if (deckSrt) deckSrt.checked = prefs.export_srt;

    applySubtitlePresetStyle();

    if (statusText) {
      statusText.textContent = `All settings saved at ${new Date().toLocaleTimeString()} ✓`;
      statusText.style.color = 'var(--success)';
    }
    if (statusDot) statusDot.className = 'status-indicator-dot online';

    captureSettingsSnapshot();
    showToast('Settings saved successfully!', 'success');
    log('info', `Saved all preferences: Model=${prefs.whisper_model}, GPU=${prefs.gpu}, Preset=${prefs.subtitle_preset}, Size=${prefs.font_size}`);

    await refreshToolsStatus();
  } catch (err) {
    showToast(`Error saving settings: ${err.message}`, 'error');
    if (statusText) {
      statusText.textContent = `Save error: ${err.message}`;
      statusText.style.color = 'var(--danger)';
    }
    if (statusDot) statusDot.className = 'status-indicator-dot error';
  } finally {
    if (btnBottom) {
      btnBottom.disabled = false;
      btnBottom.innerHTML = '<span class="btn-save-icon">💾</span> <span>Save All Settings</span>';
    }
  }
}

// Backwards compatibility alias
const savePreferences = saveAllPreferences;

function resetAllPreferences() {
  // If there are unsaved changes, discard them first
  if (checkSettingsDirty()) {
    discardSettingsChanges();
    return;
  }

  if (confirm('Are you sure you want to reset all preferences and storage paths to their factory defaults?')) {
    localStorage.removeItem('clipxton_preferences');
    state.exportDir = 'exports/';

    if (document.getElementById('setting-clip-count')) document.getElementById('setting-clip-count').value = '10';
    if (document.getElementById('setting-min-dur')) document.getElementById('setting-min-dur').value = '15';
    if (document.getElementById('setting-max-dur')) document.getElementById('setting-max-dur').value = '60';
    if (document.getElementById('setting-gpu')) document.getElementById('setting-gpu').value = 'auto';
    if (document.getElementById('setting-theme')) {
      document.getElementById('setting-theme').value = 'neon_black';
      applyTheme('neon_black');
    }
    if (document.getElementById('toggle-tray')) document.getElementById('toggle-tray').checked = true;
    if (document.getElementById('toggle-updates')) document.getElementById('toggle-updates').checked = true;
    if (document.getElementById('toggle-notifications')) document.getElementById('toggle-notifications').checked = true;
    if (document.getElementById('setting-default-genre')) document.getElementById('setting-default-genre').value = 'general';
    if (document.getElementById('api-provider-select')) document.getElementById('api-provider-select').value = 'openai';
    if (document.getElementById('api-key-input')) document.getElementById('api-key-input').value = '';
    if (document.getElementById('settings-preset-select')) document.getElementById('settings-preset-select').value = 'tiktok_pop';
    if (document.getElementById('preset-select')) document.getElementById('preset-select').value = 'tiktok_pop';
    if (document.getElementById('settings-subtitle-size')) document.getElementById('settings-subtitle-size').value = '28';
    if (document.getElementById('subtitle-size-select')) document.getElementById('subtitle-size-select').value = '28';
    if (document.getElementById('settings-check-burn-in')) document.getElementById('settings-check-burn-in').checked = true;
    if (document.getElementById('check-burn-in')) document.getElementById('check-burn-in').checked = true;
    if (document.getElementById('settings-check-burn-in-title')) document.getElementById('settings-check-burn-in-title').checked = true;
    if (document.getElementById('check-burn-in-title')) document.getElementById('check-burn-in-title').checked = true;
    if (document.getElementById('settings-check-export-srt')) document.getElementById('settings-check-export-srt').checked = true;
    if (document.getElementById('check-export-srt')) document.getElementById('check-export-srt').checked = true;
    if (document.getElementById('export-path-label')) document.getElementById('export-path-label').textContent = 'exports/';
    if (document.getElementById('display-storage-export-dir')) document.getElementById('display-storage-export-dir').textContent = 'exports/';

    if (window.api && window.api.setToolsPaths) {
      window.api.setToolsPaths({ ffmpeg_dir: '', whisper_models_dir: '' }).then(() => {
        refreshToolsStatus();
      });
    }

    applySubtitlePresetStyle();
    captureSettingsSnapshot();
    showToast('Reset all preferences to default values.', 'info');
  }
}

function loadPreferences() {
  try {
    const raw = localStorage.getItem('clipxton_preferences');
    if (!raw) return;
    const prefs = JSON.parse(raw);

    // General
    if (prefs.clip_count && document.getElementById('setting-clip-count')) {
      document.getElementById('setting-clip-count').value = prefs.clip_count;
    }
    if (prefs.min_dur && document.getElementById('setting-min-dur')) {
      document.getElementById('setting-min-dur').value = prefs.min_dur;
    }
    if (prefs.max_dur && document.getElementById('setting-max-dur')) {
      document.getElementById('setting-max-dur').value = prefs.max_dur;
    }
    if (prefs.gpu && document.getElementById('setting-gpu')) {
      document.getElementById('setting-gpu').value = prefs.gpu;
    }
    if (prefs.theme && document.getElementById('setting-theme')) {
      const activeTheme = (prefs.theme === 'white_cream') ? 'white_cream' : 'neon_black';
      document.getElementById('setting-theme').value = activeTheme;
      applyTheme(activeTheme);
    } else {
      applyTheme('neon_black');
    }
    if (typeof prefs.toggle_tray === 'boolean' && document.getElementById('toggle-tray')) {
      document.getElementById('toggle-tray').checked = prefs.toggle_tray;
    }
    if (typeof prefs.toggle_updates === 'boolean' && document.getElementById('toggle-updates')) {
      document.getElementById('toggle-updates').checked = prefs.toggle_updates;
    }
    if (typeof prefs.toggle_notifications === 'boolean' && document.getElementById('toggle-notifications')) {
      document.getElementById('toggle-notifications').checked = prefs.toggle_notifications;
    }
    if (prefs.crop_mode) {
      state.defaultCropMode = prefs.crop_mode;
    }
    if (prefs.aspect_ratio) {
      state.defaultAspectRatio = prefs.aspect_ratio;
    }

    // Clip Settings
    if (prefs.whisper_model) {
      state.preferredWhisperModel = prefs.whisper_model;
      const modelSelect = document.getElementById('setting-whisper-model');
      if (modelSelect && modelSelect.options.length > 0 && Array.from(modelSelect.options).some(o => o.value === prefs.whisper_model)) {
        modelSelect.value = prefs.whisper_model;
      }
    }
    if (prefs.default_genre && document.getElementById('setting-default-genre')) {
      document.getElementById('setting-default-genre').value = prefs.default_genre;
    }

    // AI Providers
    if (prefs.api_provider && document.getElementById('api-provider-select')) {
      document.getElementById('api-provider-select').value = prefs.api_provider;
    }
    if (prefs.api_key && document.getElementById('api-key-input')) {
      document.getElementById('api-key-input').value = prefs.api_key;
    }

    // Output & Subtitles
    if (prefs.subtitle_preset && document.getElementById('settings-preset-select')) {
      document.getElementById('settings-preset-select').value = prefs.subtitle_preset;
    }
    if (typeof prefs.burn_in === 'boolean' && document.getElementById('settings-check-burn-in')) {
      document.getElementById('settings-check-burn-in').checked = prefs.burn_in;
    }
    if (typeof prefs.export_srt === 'boolean' && document.getElementById('settings-check-export-srt')) {
      document.getElementById('settings-check-export-srt').checked = prefs.export_srt;
    }
    if (prefs.export_dir) {
      state.exportDir = prefs.export_dir;
      const exportLbl = document.getElementById('export-path-label');
      if (exportLbl) exportLbl.textContent = prefs.export_dir;
      const storageExportLbl = document.getElementById('display-storage-export-dir');
      if (storageExportLbl) storageExportLbl.textContent = prefs.export_dir;
    }

    // Subtitle Font Size
    if (prefs.font_size) {
      const sizeStr = String(prefs.font_size);
      if (document.getElementById('settings-subtitle-size')) document.getElementById('settings-subtitle-size').value = sizeStr;
      if (document.getElementById('subtitle-size-select')) document.getElementById('subtitle-size-select').value = sizeStr;
    }

    // Bidirectional sync into Generator Deck controls
    if (prefs.subtitle_preset && document.getElementById('preset-select')) {
      document.getElementById('preset-select').value = prefs.subtitle_preset;
    }
    if (typeof prefs.burn_in === 'boolean' && document.getElementById('check-burn-in')) {
      document.getElementById('check-burn-in').checked = prefs.burn_in;
    }
    if (typeof prefs.export_srt === 'boolean' && document.getElementById('check-export-srt')) {
      document.getElementById('check-export-srt').checked = prefs.export_srt;
    }
  } catch (err) {
    log('warn', `Failed to load preferences: ${err.message}`);
  } finally {
    captureSettingsSnapshot();
  }
}

// ==================== APP INITIALIZATION ====================
async function init() {
  log('info', 'Initializing Clipxton UI...');
  try {
    const rawPrefs = localStorage.getItem('clipxton_preferences');
    const p = rawPrefs ? JSON.parse(rawPrefs) : null;
    applyTheme(p?.theme || 'neon_black');
  } catch (e) {
    applyTheme('neon_black');
  }
  loadPreferences();

  const chipStatus = document.getElementById('chip-worker-status');
  if (chipStatus) {
    const dot = chipStatus.querySelector('.status-indicator-dot');
    const text = chipStatus.querySelector('.status-chip-text');
    if (dot) dot.className = 'status-indicator-dot connecting';
    if (text) text.textContent = 'Connecting Engine...';
  }

  // Setup UI listeners immediately for instant UI interactivity
  setupEventListeners();
  applySubtitlePresetStyle();
  updateBottomBar({ title: 'Ready', detail: 'Import a video to get started' });
  loadAndRenderLicense().catch(() => {});
  initUpdater().catch(() => {});

  try {
    const health = await window.api.getWorkerHealth();
    log('info', `Worker connected. FFmpeg: ${health.ffmpeg_available ? 'Available' : 'Missing'}, Encoders: ${health.hardware_acceleration.encoders_found.join(', ')}`);
    
    if (chipStatus) {
      const dot = chipStatus.querySelector('.status-indicator-dot');
      const text = chipStatus.querySelector('.status-chip-text');
      if (dot) dot.className = 'status-indicator-dot online';
      if (text) text.textContent = 'Engine Ready';
    }

    // Parallel fetch of presets & prompt templates for optimal startup speed
    const [presetsRes, templatesRes] = await Promise.all([
      window.api.getCaptionPresets().catch(() => ({ presets: {} })),
      window.api.getPromptTemplates().catch(() => ({ genres: {} }))
    ]);
    state.presets = Object.assign({}, BUILTIN_CAPTION_PRESETS, presetsRes.presets || {});
    state.templates = templatesRes.genres || {};
    applySubtitlePresetStyle();

    refreshToolsStatus().catch(() => {});
    loadRecentProjectsList();
  } catch (err) {
    log('error', `Failed to connect to background worker: ${err.message}`);
    showToast('Could not connect to Python background worker. Check logs.', 'error');
    if (chipStatus) {
      const dot = chipStatus.querySelector('.status-indicator-dot');
      const text = chipStatus.querySelector('.status-chip-text');
      if (dot) dot.className = 'status-indicator-dot error';
      if (text) text.textContent = 'Engine Offline';
    }
  }
}

// ==================== SETUP EVENT LISTENERS ====================
function setupEventListeners() {
  // Sidebar Navigation Links
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const viewId = btn.getAttribute('data-view');
      switchView(viewId);
    });
  });

  // Header quick buttons
  const btnQuickProjects = document.getElementById('btn-quick-projects');
  if (btnQuickProjects) {
    btnQuickProjects.addEventListener('click', () => switchView('view-projects'));
  }
  setupProjectSelectorDropdown();
  setupSubtitleDragAndDrop();
  setupOnscreenTextControls();

  if (btnGlobalCancel) {
    btnGlobalCancel.addEventListener('click', async () => {
      if (state.isTranscribing) {
        btnGlobalCancel.disabled = true;
        btnGlobalCancel.textContent = 'Cancelling...';
        showToast('Cancelling transcription...', 'info');
        try {
          await window.api.cancelTranscription();
        } catch (e) {
          console.warn('Cancel transcription error:', e);
        }
      } else if (state.isExporting) {
        btnGlobalCancel.disabled = true;
        btnGlobalCancel.textContent = 'Cancelling...';
        showToast('Cancelling export...', 'info');
        try {
          await window.api.cancelExport();
        } catch (e) {
          console.warn('Cancel export error:', e);
        }
      }
    });
  }
  document.getElementById('btn-quick-settings').addEventListener('click', () => switchView('view-settings'));
  document.getElementById('btn-home-view-all-projects').addEventListener('click', () => switchView('view-projects'));

  // Stepper buttons (1: AI Clip Generation, 2: Generated Clips)
  [1, 2].forEach(n => {
    const btn = document.getElementById(`step-btn-${n}`);
    if (btn) {
      btn.addEventListener('click', () => setGeneratorStep(n));
    }
  });

  // Back to handoff button in Generated Clips deck
  const btnBackToHandoff = document.getElementById('btn-back-to-handoff');
  if (btnBackToHandoff) {
    btnBackToHandoff.addEventListener('click', () => setGeneratorStep(1));
  }

  // Settings Sub-Navigation Tabs
  document.querySelectorAll('.settings-nav-tabs .settings-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.settings-nav-tabs .settings-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.settings-tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const tabId = btn.getAttribute('data-tab');
      const content = document.getElementById(tabId);
      if (content) content.classList.add('active');
    });
  });

  // License Management Listeners
  const btnImportLicense = document.getElementById('btn-import-license-file');
  if (btnImportLicense) {
    btnImportLicense.addEventListener('click', handleImportLicenseFile);
  }

  const btnTogglePaste = document.getElementById('btn-toggle-paste-license');
  const pasteBox = document.getElementById('license-paste-box');
  if (btnTogglePaste && pasteBox) {
    btnTogglePaste.addEventListener('click', () => {
      pasteBox.style.display = pasteBox.style.display === 'none' ? 'block' : 'none';
    });
  }

  const btnCancelPaste = document.getElementById('btn-cancel-paste-license');
  if (btnCancelPaste && pasteBox) {
    btnCancelPaste.addEventListener('click', () => {
      pasteBox.style.display = 'none';
      const input = document.getElementById('license-raw-input');
      if (input) input.value = '';
    });
  }

  const btnSubmitPaste = document.getElementById('btn-submit-pasted-license');
  if (btnSubmitPaste) {
    btnSubmitPaste.addEventListener('click', handleSubmitPastedLicense);
  }

  const btnDeactivate = document.getElementById('btn-deactivate-license');
  if (btnDeactivate) {
    btnDeactivate.addEventListener('click', handleDeactivateLicense);
  }
  const btnActivateOnline = document.getElementById('btn-activate-online-key');
  if (btnActivateOnline) {
    btnActivateOnline.addEventListener('click', handleActivateOnlineKey);
  }

  const btnValidateNow = document.getElementById('btn-validate-now');
  if (btnValidateNow) {
    btnValidateNow.addEventListener('click', handleValidateOnline);
  }

  const btnDeactivateDevice = document.getElementById('btn-deactivate-device');
  if (btnDeactivateDevice) {
    btnDeactivateDevice.addEventListener('click', handleDeactivateDevice);
  }

  // Startup Activation Screen Event Listeners
  const formStartupLicense = document.getElementById('form-startup-license');
  if (formStartupLicense) {
    formStartupLicense.addEventListener('submit', handleStartupActivate);
  }

  const btnStartupImportFile = document.getElementById('btn-startup-import-file');
  if (btnStartupImportFile) {
    btnStartupImportFile.addEventListener('click', (e) => {
      e.preventDefault();
      handleStartupImportFile();
    });
  }

  const btnStartupPasteToggle = document.getElementById('btn-startup-paste-toggle');
  const startupPasteBox = document.getElementById('startup-paste-box');
  if (btnStartupPasteToggle && startupPasteBox) {
    btnStartupPasteToggle.addEventListener('click', (e) => {
      e.preventDefault();
      startupPasteBox.style.display = startupPasteBox.style.display === 'none' ? 'block' : 'none';
    });
  }

  const btnCancelStartupPaste = document.getElementById('btn-cancel-startup-paste');
  if (btnCancelStartupPaste && startupPasteBox) {
    btnCancelStartupPaste.addEventListener('click', (e) => {
      e.preventDefault();
      startupPasteBox.style.display = 'none';
      const input = document.getElementById('startup-raw-license-input');
      if (input) input.value = '';
    });
  }

  const btnSubmitStartupPaste = document.getElementById('btn-submit-startup-paste');
  if (btnSubmitStartupPaste) {
    btnSubmitStartupPaste.addEventListener('click', (e) => {
      e.preventDefault();
      handleStartupSubmitPaste();
    });
  }

  const btnStartupQuit = document.getElementById('btn-startup-quit');
  if (btnStartupQuit) {
    btnStartupQuit.addEventListener('click', (e) => {
      e.preventDefault();
      if (window.api && window.api.quitApp) {
        window.api.quitApp();
      }
    });
  }


  // Video browse & dropzone
  const btnBrowse = document.getElementById('btn-browse-video');
  btnBrowse.addEventListener('click', (e) => {
    e.stopPropagation();
    handleSelectVideo();
  });

  const btnGenReplace = document.getElementById('btn-gen-replace-video');
  if (btnGenReplace) {
    btnGenReplace.addEventListener('click', handleSelectVideo);
  }

  mediaDropzone.addEventListener('click', (e) => {
    if (!e.target.closest('#btn-browse-video')) {
      handleSelectVideo();
    }
  });

  mediaDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mediaDropzone.classList.add('dragover');
  });

  mediaDropzone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mediaDropzone.classList.remove('dragover');
  });

  mediaDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mediaDropzone.classList.remove('dragover');

    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      const file = e.dataTransfer.files[0];
      let filePath = '';
      if (window.api && typeof window.api.getPathForFile === 'function') {
        try {
          filePath = window.api.getPathForFile(file);
        } catch (err) {
          console.warn('getPathForFile error:', err);
        }
      }
      if (!filePath && file.path) {
        filePath = file.path;
      }
      if (filePath && typeof filePath === 'string' && filePath.trim()) {
        loadVideoFile(filePath);
      } else {
        showToast('Could not resolve file path. Please click "Browse Video File".', 'warning');
      }
    }
  });

  // Settings Save (Single Unified Save Button with Dirty-State Display)
  const btnSaveBottom = document.getElementById('btn-save-all-settings-bottom');
  if (btnSaveBottom) btnSaveBottom.addEventListener('click', saveAllPreferences);

  const btnResetAll = document.getElementById('btn-reset-all-settings');
  if (btnResetAll) btnResetAll.addEventListener('click', resetAllPreferences);

  // Theme Switcher Live Listener
  const themeSelect = document.getElementById('setting-theme');
  if (themeSelect) {
    themeSelect.addEventListener('change', (e) => {
      applyTheme(e.target.value);
      checkSettingsDirty();
    });
  }

  // Monitor all Settings form changes for dynamic dirty-state visibility
  const viewSettings = document.getElementById('view-settings');
  if (viewSettings) {
    viewSettings.addEventListener('input', checkSettingsDirty);
    viewSettings.addEventListener('change', checkSettingsDirty);
  }

  const btnBrowseStorageExport = document.getElementById('btn-browse-storage-export-dir');
  if (btnBrowseStorageExport) btnBrowseStorageExport.addEventListener('click', handleChangeExportDir);

  const btnResetStorageExport = document.getElementById('btn-reset-storage-export-dir');
  if (btnResetStorageExport) btnResetStorageExport.addEventListener('click', handleResetExportDir);

  // Play/Pause transport controls
  const btnPlayPause = document.getElementById('btn-play-pause');
  btnPlayPause.addEventListener('click', togglePlayPause);

  document.getElementById('btn-step-back').addEventListener('click', () => {
    videoPlayer.currentTime = Math.max(0, videoPlayer.currentTime - 1.0);
  });
  document.getElementById('btn-step-fwd').addEventListener('click', () => {
    videoPlayer.currentTime = Math.min(videoPlayer.duration || 0, videoPlayer.currentTime + 1.0);
  });

  // Set In / Out Buttons
  document.getElementById('btn-set-in').addEventListener('click', setClipInPoint);
  document.getElementById('btn-set-out').addEventListener('click', setClipOutPoint);
  document.getElementById('btn-restore-ai').addEventListener('click', restoreAiBoundaries);

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    const isEditingText = e.target && (
      e.target.tagName === 'INPUT' ||
      e.target.tagName === 'TEXTAREA' ||
      e.target.isContentEditable
    );
    if (isEditingText) return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      const step = e.shiftKey ? 5.0 : 1.0;
      videoPlayer.currentTime = Math.max(0, videoPlayer.currentTime - step);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      const step = e.shiftKey ? 5.0 : 1.0;
      const maxT = Number.isFinite(videoPlayer.duration) ? videoPlayer.duration : 7200;
      videoPlayer.currentTime = Math.min(maxT, videoPlayer.currentTime + step);
    } else if (e.code === 'KeyI') {
      e.preventDefault();
      setClipInPoint();
    } else if (e.code === 'KeyO') {
      e.preventDefault();
      setClipOutPoint();
    }
  });

  // Video Time Update, Native Seek Sync & Play State
  videoPlayer.addEventListener('timeupdate', handleVideoTimeUpdate);
  videoPlayer.addEventListener('seeked', handleVideoTimeUpdate);
  videoPlayer.addEventListener('seeking', () => {
    const curMs = videoPlayer.currentTime * 1000;
    const totalMs = (Number.isFinite(videoPlayer.duration) && videoPlayer.duration > 0)
      ? videoPlayer.duration * 1000
      : (state.currentProject ? state.currentProject.source_media.duration_ms : 0);
    if (timecodeDisplay) timecodeDisplay.textContent = `${formatMs(curMs)} / ${formatMs(totalMs)}`;
  });
  videoPlayer.addEventListener('error', () => {
    const err = videoPlayer.error;
    const msg = err ? `Media Error code=${err.code}: ${err.message || ''}` : 'Unknown video playback error';
    log('error', msg, 'VideoPlayer');
    console.warn('[VideoPlayer]', msg);
    state.isPlaying = false;
    btnPlayPause.textContent = '▶';
    const vp = document.getElementById('video-viewport');
    if (vp) vp.classList.remove('is-playing');
  });
  const vpCanvas = document.getElementById('viewport-canvas');
  if (vpCanvas) {
    vpCanvas.addEventListener('click', (e) => {
      if (e.target.closest('#subtitle-overlay') || e.target.closest('#onscreen-text-overlay') || e.target.closest('#crop-overlay') || e.target.closest('button') || e.target.closest('input')) {
        return;
      }
      togglePlayPause();
    });
  }
  videoPlayer.addEventListener('play', () => {
    state.isPlaying = true;
    btnPlayPause.textContent = '⏸';
    const vp = document.getElementById('video-viewport');
    if (vp) vp.classList.add('is-playing');
  });
  videoPlayer.addEventListener('playing', () => {
    state.isPlaying = true;
    btnPlayPause.textContent = '⏸';
    const vp = document.getElementById('video-viewport');
    if (vp) vp.classList.add('is-playing');
  });
  videoPlayer.addEventListener('pause', () => {
    state.isPlaying = false;
    btnPlayPause.textContent = '▶';
    const vp = document.getElementById('video-viewport');
    if (vp) vp.classList.remove('is-playing');
  });
  videoPlayer.addEventListener('ended', () => {
    state.isPlaying = false;
    btnPlayPause.textContent = '▶';
    const vp = document.getElementById('video-viewport');
    if (vp) vp.classList.remove('is-playing');
  });

  // Timeline Scrubber Click & Drag
  let isScrubbing = false;
  function seekFromMouseEvent(e) {
    const totalDuration = (Number.isFinite(videoPlayer.duration) && videoPlayer.duration > 0)
      ? videoPlayer.duration
      : (state.currentProject ? state.currentProject.source_media.duration_ms / 1000.0 : 0);
    if (!totalDuration) return;

    const rect = timelineTrack.getBoundingClientRect();
    if (!rect.width) return;
    const clickX = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    videoPlayer.currentTime = pct * totalDuration;
    handleVideoTimeUpdate();
  }

  timelineTrack.addEventListener('mousedown', (e) => {
    isScrubbing = true;
    seekFromMouseEvent(e);
  });
  window.addEventListener('mousemove', (e) => {
    if (isScrubbing) seekFromMouseEvent(e);
  });
  window.addEventListener('mouseup', () => {
    isScrubbing = false;
  });


  // Live listener for Custom Style Focus, Genre selector, and Deck Criteria
  const customGenreInputEl = document.getElementById('custom-genre-input');
  const genreSelectEl = document.getElementById('genre-select');
  const deckClipCountEl = document.getElementById('deck-clip-count');
  const deckMinDurEl = document.getElementById('deck-min-dur');
  const deckMaxDurEl = document.getElementById('deck-max-dur');

  let promptLiveUpdateTimer = null;
  const handleDeckCriteriaChange = function() { return handleLiveCriteriaUpdate(); };
  function handleLiveCriteriaUpdate() {
    if (state.currentProject && state.currentProject.settings) {
      if (customGenreInputEl) state.currentProject.settings.custom_style = customGenreInputEl.value.trim();
      if (genreSelectEl) state.currentProject.settings.genre = genreSelectEl.value;
      if (deckClipCountEl) state.currentProject.settings.clip_count = parseInt(deckClipCountEl.value, 10) || 1;
      if (deckMinDurEl) state.currentProject.settings.min_duration_sec = parseInt(deckMinDurEl.value, 10) || 15;
      if (deckMaxDurEl) state.currentProject.settings.max_duration_sec = parseInt(deckMaxDurEl.value, 10) || 60;
    }
    clearTimeout(promptLiveUpdateTimer);
    promptLiveUpdateTimer = setTimeout(() => {
      fetchAndDisplayChunk(state.currentChunkIndex || 0);
    }, 40);
  }

  customGenreInputEl?.addEventListener('input', handleLiveCriteriaUpdate);
  customGenreInputEl?.addEventListener('change', handleLiveCriteriaUpdate);
  genreSelectEl?.addEventListener('change', handleLiveCriteriaUpdate);
  deckClipCountEl?.addEventListener('input', handleLiveCriteriaUpdate);
  deckMinDurEl?.addEventListener('input', handleLiveCriteriaUpdate);
  deckMaxDurEl?.addEventListener('input', handleLiveCriteriaUpdate);

  // Aspect ratio switchers
  document.querySelectorAll('.aspect-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const b = e.target.closest('.aspect-btn');
      if (!b) return;
      document.querySelectorAll('.aspect-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      const ratio = b.getAttribute('data-ratio');
      if (state.currentProject) {
        state.currentProject.settings.aspect_ratio = ratio;
        const activeClip = getActiveClip();
        if (activeClip) activeClip.aspect_ratio = ratio;
      }
      updateCropOverlay();
      debouncedSaveProject();
    });
  });

  // Framing Mode Buttons (Crop vs Fit to Screen)
  const btnModeCrop = document.getElementById('btn-mode-crop');
  if (btnModeCrop) {
    btnModeCrop.addEventListener('click', () => setActiveCropMode('crop'));
  }
  const btnModeFit = document.getElementById('btn-mode-fit');
  if (btnModeFit) {
    btnModeFit.addEventListener('click', () => setActiveCropMode('fit'));
  }

  // Draggable Crop Box Overlay & In-Player Viewport Dragging
  let isDraggingCrop = false;
  let dragStartX = 0;
  let dragStartPercent = 0.5;

  const handleCropDragStart = (e) => {
    if (getActiveCropMode() !== 'crop') return;
    if (e.button !== 0) return;
    // Don't initiate crop drag if clicking subtitle overlay or buttons/inputs
    if (e.target.closest('#subtitle-overlay') || e.target.closest('#onscreen-text-overlay') || e.target.closest('button') || e.target.closest('input')) return;

    const viewport = document.getElementById('video-viewport');
    if (!viewport) return;

    e.preventDefault();
    isDraggingCrop = true;
    dragStartX = e.clientX;
    const curVal = (state.currentProject ? state.currentProject.settings.crop_x_percent : 0.5) ?? 0.5;
    dragStartPercent = curVal;

    const vpRect = viewport.getBoundingClientRect();
    const ratio = state.currentProject ? state.currentProject.settings.aspect_ratio : '9:16';
    let targetCropWidth = vpRect.height * (9.0 / 16.0);
    if (ratio === '1:1') targetCropWidth = vpRect.height;
    else if (ratio === '4:5') targetCropWidth = vpRect.height * (4.0 / 5.0);
    const maxLeft = Math.max(1, vpRect.width - targetCropWidth);

    const clickXRel = e.clientX - vpRect.left;
    const currentLeft = maxLeft * dragStartPercent;
    const currentRight = currentLeft + targetCropWidth;

    // If clicked outside current crop overlay box, snap crop box center to click point
    if (clickXRel < currentLeft || clickXRel > currentRight) {
      const newLeft = clickXRel - targetCropWidth / 2;
      const newPercent = Math.max(0.0, Math.min(1.0, newLeft / maxLeft));
      setCropPercent(newPercent);
      dragStartPercent = newPercent;
      dragStartX = e.clientX;
    }

    if (cropOverlay) cropOverlay.classList.add('dragging');
    viewport.classList.add('is-panning');
  };

  if (cropOverlay) {
    cropOverlay.addEventListener('mousedown', handleCropDragStart);
  }
  const videoViewportEl = document.getElementById('video-viewport');
  if (videoViewportEl) {
    videoViewportEl.addEventListener('mousedown', handleCropDragStart);
  }

  window.addEventListener('mousemove', (e) => {
    if (!isDraggingCrop) return;
    const viewport = document.getElementById('video-viewport');
    if (!viewport) return;

    const vpWidth = viewport.clientWidth;
    const vpHeight = viewport.clientHeight;
    const ratio = state.currentProject ? state.currentProject.settings.aspect_ratio : '9:16';
    let targetCropWidth = vpHeight * (9.0 / 16.0);
    if (ratio === '1:1') targetCropWidth = vpHeight;
    else if (ratio === '4:5') targetCropWidth = vpHeight * (4.0 / 5.0);

    const maxLeft = Math.max(1, vpWidth - targetCropWidth);
    const deltaX = e.clientX - dragStartX;
    const deltaPercent = deltaX / maxLeft;

    let newPercent = Math.max(0.0, Math.min(1.0, dragStartPercent + deltaPercent));
    setCropPercent(newPercent);
  });

  window.addEventListener('mouseup', () => {
    if (isDraggingCrop) {
      isDraggingCrop = false;
      if (cropOverlay) cropOverlay.classList.remove('dragging');
      const viewport = document.getElementById('video-viewport');
      if (viewport) viewport.classList.remove('is-panning');
      debouncedSaveProject();
    }
  });

  // Crop slider
  if (cropSlider) {
    cropSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) / 100.0;
      setCropPercent(val);
      debouncedSaveProject();
    });
  }

  // Reset 50% Crop button
  const btnCropCenter = document.getElementById('btn-crop-center');
  if (btnCropCenter) {
    btnCropCenter.addEventListener('click', () => {
      setCropPercent(0.5);
      debouncedSaveProject();
    });
  }

  // AI Provider Configuration & Dynamic Web AI Launcher
  const AI_PROVIDERS = {
    chatgpt: {
      name: 'ChatGPT',
      url: 'https://chatgpt.com',
      buttonText: 'Open ChatGPT ↗',
      title: 'Open ChatGPT in browser'
    },
    claude: {
      name: 'Claude',
      url: 'https://claude.ai',
      buttonText: 'Open Claude ↗',
      title: 'Open Claude in browser'
    },
    gemini: {
      name: 'Gemini',
      url: 'https://gemini.google.com',
      buttonText: 'Open Gemini ↗',
      title: 'Open Gemini in browser'
    }
  };

  let selectedAIProvider = 'chatgpt';

  function updateSelectedAIProvider(providerKey) {
    selectedAIProvider = (providerKey in AI_PROVIDERS) ? providerKey : 'chatgpt';
    const info = AI_PROVIDERS[selectedAIProvider];

    document.querySelectorAll('.ai-provider-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-provider') === selectedAIProvider);
    });

    const banner = document.getElementById('zero-cost-banner');
    if (banner) {
      banner.querySelector('span').textContent = `Using your own ${info.name.toUpperCase()} account. $0 token fees.`;
    }

    const openBtn = document.getElementById('btn-open-chatgpt');
    if (openBtn) {
      openBtn.textContent = info.buttonText;
      openBtn.title = info.title;
    }
  }

  // AI Provider Buttons
  document.querySelectorAll('.ai-provider-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = btn.getAttribute('data-provider');
      updateSelectedAIProvider(provider);
    });
  });

  // Copy Packet Button
  document.getElementById('btn-copy-packet').addEventListener('click', () => {
    const box = document.getElementById('packet-preview-box');
    navigator.clipboard.writeText(box.textContent);
    showToast('Copied full request packet & entire transcript to clipboard!', 'success');
  });

  // External AI Provider Links
  const btnOpenChatGPT = document.getElementById('btn-open-chatgpt');
  if (btnOpenChatGPT) {
    btnOpenChatGPT.addEventListener('click', () => {
      const targetUrl = AI_PROVIDERS[selectedAIProvider]?.url || 'https://chatgpt.com';
      window.api.openExternal(targetUrl);
    });
  }

  const btnOpenClaude = document.getElementById('btn-open-claude');
  if (btnOpenClaude) {
    btnOpenClaude.addEventListener('click', () => window.api.openExternal('https://claude.ai'));
  }

  const btnOpenGemini = document.getElementById('btn-open-gemini');
  if (btnOpenGemini) {
    btnOpenGemini.addEventListener('click', () => window.api.openExternal('https://gemini.google.com'));
  }

  // Validate & Load Clips Button
  document.getElementById('btn-validate-apply-clips').addEventListener('click', handleValidateAndApplyClips);

  // Transcription Buttons (Manual Start & Retranscribe)
  const btnStartTrans = document.getElementById('btn-start-transcription');
  if (btnStartTrans) btnStartTrans.addEventListener('click', startTranscription);
  const btnStartBig = document.getElementById('btn-start-transcribe-big');
  if (btnStartBig) btnStartBig.addEventListener('click', startTranscription);
  const btnRetrans = document.getElementById('btn-retranscribe');
  if (btnRetrans) btnRetrans.addEventListener('click', startTranscription);

  // Custom genre / editorial focus input
  const customGenreInput = document.getElementById('custom-genre-input');
  if (customGenreInput) {
    let customGenreTimer = null;
    customGenreInput.addEventListener('input', () => {
      if (customGenreTimer) clearTimeout(customGenreTimer);
      customGenreTimer = setTimeout(() => {
        if (state.currentTranscript) {
          fetchAndDisplayChunk(state.currentChunkIndex || 0);
        }
      }, 400);
    });
  }

  // Chunk pagination
  document.getElementById('btn-prev-chunk').addEventListener('click', () => {
    if (state.currentChunkIndex > 0) fetchAndDisplayChunk(state.currentChunkIndex - 1);
  });
  document.getElementById('btn-next-chunk').addEventListener('click', () => {
    if (state.currentChunkIndex < state.totalChunks - 1) fetchAndDisplayChunk(state.currentChunkIndex + 1);
  });

  // Select All Clips Checkbox
  const checkSelectAll = document.getElementById('check-select-all-clips');
  if (checkSelectAll) {
    checkSelectAll.addEventListener('change', (e) => {
      const isChecked = e.target.checked;
      if (state.currentProject && state.currentProject.clips) {
        state.currentProject.clips.forEach(c => {
          c.status = isChecked ? 'accepted' : 'suggested';
        });
        renderClipsDeck();
        debouncedSaveProject();
      }
    });
  }

  // Batch Export Buttons (In deck and in global bottom bar!)
  document.getElementById('btn-export-all').addEventListener('click', handleExportAllAcceptedClips);
  btnGlobalExport.addEventListener('click', handleExportAllAcceptedClips);

  // Change Export Directory
  document.getElementById('btn-change-export-dir').addEventListener('click', handleChangeExportDir);

  // Subtitle Controls Sync & Interactivity
  const presetSelect = document.getElementById('preset-select');
  const settingsPresetSelect = document.getElementById('settings-preset-select');
  const subtitleSizeSelect = document.getElementById('subtitle-size-select');
  const settingsSubtitleSize = document.getElementById('settings-subtitle-size');
  const checkBurnIn = document.getElementById('check-burn-in');
  const settingsCheckBurnIn = document.getElementById('settings-check-burn-in');
  const checkExportSrt = document.getElementById('check-export-srt');
  const settingsCheckExportSrt = document.getElementById('settings-check-export-srt');

  function handlePresetChange(val) {
    if (presetSelect && presetSelect.value !== val) presetSelect.value = val;
    if (settingsPresetSelect && settingsPresetSelect.value !== val) settingsPresetSelect.value = val;
    const presetObj = (state.presets && state.presets[val]) || BUILTIN_CAPTION_PRESETS[val] || {};
    if (state.currentProject && state.currentProject.settings) {
      if (!state.currentProject.settings.subtitle_style) state.currentProject.settings.subtitle_style = {};
      state.currentProject.settings.subtitle_style.preset = val;
      if (presetObj.primary_color) state.currentProject.settings.subtitle_style.primary_color = presetObj.primary_color;
      if (presetObj.highlight_color) state.currentProject.settings.subtitle_style.highlight_color = presetObj.highlight_color;
      if (presetObj.stroke_color) state.currentProject.settings.subtitle_style.stroke_color = presetObj.stroke_color;
      if (presetObj.stroke_width !== undefined) state.currentProject.settings.subtitle_style.stroke_width = presetObj.stroke_width;
      if (presetObj.font_family) state.currentProject.settings.subtitle_style.font_family = presetObj.font_family;
      if (presetObj.font_size) state.currentProject.settings.subtitle_style.font_size = presetObj.font_size;
      debouncedSaveProject();
    }
    applySubtitlePresetStyle();
    if (videoPlayer) {
      renderActiveSubtitles(videoPlayer.currentTime * 1000);
    }
    checkSettingsDirty();
  }

  function handleFontSizeChange(val) {
    const num = parseInt(val, 10) || 28;
    if (subtitleSizeSelect && subtitleSizeSelect.value !== String(num)) subtitleSizeSelect.value = String(num);
    if (settingsSubtitleSize && settingsSubtitleSize.value !== String(num)) settingsSubtitleSize.value = String(num);
    if (state.currentProject && state.currentProject.settings) {
      if (!state.currentProject.settings.subtitle_style) state.currentProject.settings.subtitle_style = {};
      state.currentProject.settings.subtitle_style.font_size = num;
    }
    applySubtitlePresetStyle();
    checkSettingsDirty();
  }

  const checkBurnInTitle = document.getElementById('check-burn-in-title');
  const settingsCheckBurnInTitle = document.getElementById('settings-check-burn-in-title');

  function handleBurnInTitleChange(val) {
    if (checkBurnInTitle) checkBurnInTitle.checked = val;
    if (settingsCheckBurnInTitle) settingsCheckBurnInTitle.checked = val;
    if (state.currentProject && state.currentProject.settings) {
      state.currentProject.settings.burn_in_title = val;
      debouncedSaveProject();
    }
    updateOnscreenTextForActiveClip();
    checkSettingsDirty();
  }

  if (checkBurnInTitle) {
    checkBurnInTitle.addEventListener('change', (e) => handleBurnInTitleChange(e.target.checked));
  }
  if (settingsCheckBurnInTitle) {
    settingsCheckBurnInTitle.addEventListener('change', (e) => handleBurnInTitleChange(e.target.checked));
  }

  function handleBurnInChange(val) {
    if (checkBurnIn) checkBurnIn.checked = val;
    if (settingsCheckBurnIn) settingsCheckBurnIn.checked = val;
    if (state.currentProject && state.currentProject.settings) {
      if (!state.currentProject.settings.subtitle_style) state.currentProject.settings.subtitle_style = {};
      state.currentProject.settings.subtitle_style.burn_in = val;
    }
    applySubtitlePresetStyle();
    checkSettingsDirty();
  }

  function handleExportSrtChange(val) {
    if (checkExportSrt) checkExportSrt.checked = val;
    if (settingsCheckExportSrt) settingsCheckExportSrt.checked = val;
    if (state.currentProject && state.currentProject.settings) {
      if (!state.currentProject.settings.subtitle_style) state.currentProject.settings.subtitle_style = {};
      state.currentProject.settings.subtitle_style.export_srt = val;
    }
    checkSettingsDirty();
  }

  if (presetSelect) presetSelect.addEventListener('change', (e) => handlePresetChange(e.target.value));
  if (settingsPresetSelect) settingsPresetSelect.addEventListener('change', (e) => handlePresetChange(e.target.value));
  if (subtitleSizeSelect) subtitleSizeSelect.addEventListener('change', (e) => handleFontSizeChange(e.target.value));
  if (settingsSubtitleSize) settingsSubtitleSize.addEventListener('change', (e) => handleFontSizeChange(e.target.value));
  if (checkBurnIn) checkBurnIn.addEventListener('change', (e) => handleBurnInChange(e.target.checked));
  if (settingsCheckBurnIn) settingsCheckBurnIn.addEventListener('change', (e) => handleBurnInChange(e.target.checked));
  if (checkExportSrt) checkExportSrt.addEventListener('change', (e) => handleExportSrtChange(e.target.checked));
  if (settingsCheckExportSrt) settingsCheckExportSrt.addEventListener('change', (e) => handleExportSrtChange(e.target.checked));

  // New Project Button in Projects View
  document.getElementById('btn-new-project-page').addEventListener('click', resetToNewProject);

  // Tools Actions in Settings
  const btnRunEasySetup = document.getElementById('btn-run-easy-setup');
  if (btnRunEasySetup) btnRunEasySetup.addEventListener('click', handleRunEasySetup);

  const btnInstallFf = document.getElementById('btn-install-ffmpeg');
  if (btnInstallFf) btnInstallFf.addEventListener('click', handleInstallFFmpeg);

  const btnOpenFfFold = document.getElementById('btn-open-ffmpeg-folder');
  if (btnOpenFfFold) btnOpenFfFold.addEventListener('click', handleOpenFFmpegFolder);

  const btnBrowseFf = document.getElementById('btn-browse-ffmpeg-dir');
  if (btnBrowseFf) btnBrowseFf.addEventListener('click', handleBrowseFFmpegDir);

  const btnResetFf = document.getElementById('btn-reset-ffmpeg-dir');
  if (btnResetFf) btnResetFf.addEventListener('click', handleResetFFmpegDir);

  const btnBrowseWh = document.getElementById('btn-browse-whisper-dir');
  if (btnBrowseWh) btnBrowseWh.addEventListener('click', handleBrowseWhisperDir);

  const btnResetWh = document.getElementById('btn-reset-whisper-dir');
  if (btnResetWh) btnResetWh.addEventListener('click', handleResetWhisperDir);

  // Logs buttons
  document.getElementById('btn-clear-logs').addEventListener('click', () => {
    state.logs = [];
    logsConsole.textContent = '';
  });
  document.getElementById('btn-copy-logs').addEventListener('click', () => {
    navigator.clipboard.writeText(state.logs.join('\n'));
    showToast('Logs copied to clipboard', 'info');
  });

  // History Clear
  const btnClearHist = document.getElementById('btn-clear-history');
  if (btnClearHist) {
    btnClearHist.addEventListener('click', () => {
      localStorage.removeItem('clipxton_history');
      renderHistoryPage();
      showToast('History cleared', 'info');
    });
  }

  // Genre select change
  document.getElementById('genre-select').addEventListener('change', () => {
    if (state.currentTranscript) {
      fetchAndDisplayChunk(state.currentChunkIndex);
    }
  });

  // Projects search input
  const projSearch = document.getElementById('projects-search-input');
  if (projSearch) {
    projSearch.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase().trim();
      const filtered = state.projectsList.filter(p => p.name.toLowerCase().includes(query));
      renderProjectsCards(filtered);
    });
  }
}

// ==================== RESET / NEW PROJECT ====================
function resetToNewProject() {
  state.currentProject = null;
  state.currentTranscript = null;
  state.activeClipId = null;
  if (videoPlayer) {
    videoPlayer.pause();
    videoPlayer.src = '';
  }
  if (thumbPreviewPlayer) {
    thumbPreviewPlayer.src = '';
  }
  document.getElementById('active-project-name').textContent = 'Untitled Project';
  document.getElementById('gen-video-title').textContent = 'No video loaded';
  document.getElementById('gen-video-specs').textContent = '0.0 GB • 00:00 • 1920x1080';
  document.getElementById('gen-transcript-box').innerHTML = '<p class="transcript-placeholder-text">Audio transcription with timestamps will appear here once video is loaded...</p>';
  document.getElementById('gen-transcript-status-text').textContent = 'No transcript loaded';
  document.getElementById('packet-preview-box').textContent = 'Request packet will automatically generate from your video transcript...';
  document.getElementById('ai-json-input').value = '';
  
  renderClipsDeck();
  switchView('view-home');
  updateBottomBar({ title: 'Ready', detail: 'Choose a video file to create a project' });
  showToast('Ready for new project. Choose a video to begin.', 'info');
}

// ==================== MEDIA SELECTION & LOADING ====================
async function handleSelectVideo() {
  try {
    const filePath = await window.api.openVideoFile();
    if (filePath && typeof filePath === 'string' && filePath.trim()) {
      await loadVideoFile(filePath);
    }
  } catch (err) {
    log('error', `Failed to open video file: ${err.message}`);
    showToast(`Error selecting video: ${err.message}`, 'error');
  }
}

function promptClipSetup(meta) {
  return new Promise((resolve) => {
    const modal = document.getElementById('clip-setup-modal');
    if (!modal) {
      const count = parseInt(document.getElementById('setting-clip-count')?.value, 10) || 1;
      const minDur = parseInt(document.getElementById('setting-min-dur')?.value, 10) || 15;
      const maxDur = parseInt(document.getElementById('setting-max-dur')?.value, 10) || 60;
      return resolve({
        clip_count: count,
        min_duration_sec: minDur,
        max_duration_sec: maxDur,
        aspect_ratio: '9:16',
        crop_mode: 'crop',
        genre: document.getElementById('genre-select')?.value || 'general',
        custom_style: document.getElementById('custom-genre-input')?.value || '',
        save_defaults: false
      });
    }

    const elName = document.getElementById('clip-meta-filename');
    const elSpecs = document.getElementById('clip-meta-specs');
    const elDur = document.getElementById('clip-meta-duration');
    const elSize = document.getElementById('clip-meta-size');
    if (elName) elName.textContent = meta.file_name || 'video.mp4';
    if (elSpecs) elSpecs.textContent = `${meta.width || 1920}x${meta.height || 1080} • ${meta.fps || 30}fps`;
    if (elDur) elDur.textContent = formatShortTime(meta.duration_ms || 0);
    if (elSize) elSize.textContent = `${((meta.file_size_bytes || 0) / (1024 * 1024)).toFixed(1)} MB`;

    const defaultCount = parseInt(document.getElementById('setting-clip-count')?.value, 10) || 1;
    const defaultMinDur = parseInt(document.getElementById('setting-min-dur')?.value, 10) || 15;
    const defaultMaxDur = parseInt(document.getElementById('setting-max-dur')?.value, 10) || 60;
    const defaultGenre = document.getElementById('genre-select')?.value || 'general';
    const defaultCustom = document.getElementById('custom-genre-input')?.value || '';

    const inputCount = document.getElementById('prompt-clip-count');
    const inputMinDur = document.getElementById('prompt-min-dur');
    const inputMaxDur = document.getElementById('prompt-max-dur');
    const selectGenre = document.getElementById('prompt-genre-select');
    const inputCustom = document.getElementById('prompt-custom-style');
    const checkDefaults = document.getElementById('prompt-save-as-defaults');

    if (inputCount) inputCount.value = defaultCount;
    if (inputMinDur) inputMinDur.value = defaultMinDur;
    if (inputMaxDur) inputMaxDur.value = defaultMaxDur;
    if (selectGenre) selectGenre.value = defaultGenre;
    if (inputCustom) inputCustom.value = defaultCustom;
    if (checkDefaults) checkDefaults.checked = false;

    const defaultRatio = state.currentProject?.settings?.aspect_ratio || state.defaultAspectRatio || '9:16';
    const defaultMode = state.currentProject?.settings?.crop_mode || state.defaultCropMode || 'crop';

    let selectedRatio = defaultRatio;
    let selectedMode = defaultMode;

    const countChips = document.querySelectorAll('#clip-count-chips .setup-chip');
    const syncCountChips = (val) => {
      countChips.forEach(c => {
        c.classList.toggle('active', parseInt(c.getAttribute('data-count'), 10) === val);
      });
    };
    syncCountChips(defaultCount);

    const durChips = document.querySelectorAll('#clip-duration-chips .setup-chip');
    const syncDurChips = (min, max) => {
      durChips.forEach(c => {
        const cMin = parseInt(c.getAttribute('data-min'), 10);
        const cMax = parseInt(c.getAttribute('data-max'), 10);
        c.classList.toggle('active', cMin === min && cMax === max);
      });
    };
    syncDurChips(defaultMinDur, defaultMaxDur);

    const ratioPills = document.querySelectorAll('#prompt-ratio-group .setup-btn-pill');
    ratioPills.forEach(p => {
      p.classList.toggle('active', p.getAttribute('data-ratio') === selectedRatio);
    });

    const modePills = document.querySelectorAll('#prompt-mode-group .setup-btn-pill');
    modePills.forEach(p => {
      p.classList.toggle('active', p.getAttribute('data-mode') === selectedMode);
    });

    modal.style.display = 'flex';

    function cleanup() {
      modal.style.display = 'none';
      btnProceed?.removeEventListener('click', onProceed);
      btnSkip?.removeEventListener('click', onSkip);
      btnClose?.removeEventListener('click', onClose);
      countChips.forEach(c => c.removeEventListener('click', onCountChipClick));
      durChips.forEach(c => c.removeEventListener('click', onDurChipClick));
      ratioPills.forEach(p => p.removeEventListener('click', onRatioClick));
      modePills.forEach(p => p.removeEventListener('click', onModeClick));
      inputCount?.removeEventListener('input', onCountInputChange);
      inputMinDur?.removeEventListener('input', onDurInputChange);
      inputMaxDur?.removeEventListener('input', onDurInputChange);
    }

    function onCountChipClick(e) {
      const cnt = parseInt(e.currentTarget.getAttribute('data-count'), 10);
      if (inputCount) inputCount.value = cnt;
      syncCountChips(cnt);
    }
    countChips.forEach(c => c.addEventListener('click', onCountChipClick));

    function onCountInputChange() {
      const cnt = parseInt(inputCount.value, 10) || 1;
      syncCountChips(cnt);
    }
    inputCount?.addEventListener('input', onCountInputChange);

    function onDurChipClick(e) {
      const min = parseInt(e.currentTarget.getAttribute('data-min'), 10);
      const max = parseInt(e.currentTarget.getAttribute('data-max'), 10);
      if (inputMinDur) inputMinDur.value = min;
      if (inputMaxDur) inputMaxDur.value = max;
      syncDurChips(min, max);
    }
    durChips.forEach(c => c.addEventListener('click', onDurChipClick));

    function onDurInputChange() {
      const min = parseInt(inputMinDur.value, 10) || 15;
      const max = parseInt(inputMaxDur.value, 10) || 60;
      syncDurChips(min, max);
    }
    inputMinDur?.addEventListener('input', onDurInputChange);
    inputMaxDur?.addEventListener('input', onDurInputChange);

    function onRatioClick(e) {
      selectedRatio = e.currentTarget.getAttribute('data-ratio');
      ratioPills.forEach(p => p.classList.toggle('active', p === e.currentTarget));
    }
    ratioPills.forEach(p => p.addEventListener('click', onRatioClick));

    function onModeClick(e) {
      selectedMode = e.currentTarget.getAttribute('data-mode');
      modePills.forEach(p => p.classList.toggle('active', p === e.currentTarget));
    }
    modePills.forEach(p => p.addEventListener('click', onModeClick));

    function onProceed() {
      let count = parseInt(inputCount?.value, 10) || 1;
      let minDur = parseInt(inputMinDur?.value, 10) || 15;
      let maxDur = parseInt(inputMaxDur?.value, 10) || 60;

      if (count < 1) count = 1;
      if (count > 50) count = 50;
      if (minDur < 5) minDur = 5;
      if (maxDur < minDur) maxDur = minDur + 15;

      const genre = selectGenre?.value || 'general';
      const customStyle = inputCustom?.value?.trim() || '';
      const saveDefaults = checkDefaults ? checkDefaults.checked : false;

      cleanup();
      resolve({
        clip_count: count,
        min_duration_sec: minDur,
        max_duration_sec: maxDur,
        aspect_ratio: selectedRatio,
        crop_mode: selectedMode,
        genre: genre,
        custom_style: customStyle,
        save_defaults: saveDefaults
      });
    }

    function onSkip() {
      cleanup();
      resolve({
        clip_count: defaultCount,
        min_duration_sec: defaultMinDur,
        max_duration_sec: defaultMaxDur,
        aspect_ratio: '9:16',
        crop_mode: 'crop',
        genre: defaultGenre,
        custom_style: defaultCustom,
        save_defaults: false
      });
    }

    function onClose() {
      cleanup();
      resolve(null);
    }

    const btnProceed = document.getElementById('btn-clip-setup-proceed');
    const btnSkip = document.getElementById('btn-clip-setup-skip');
    const btnClose = document.getElementById('btn-clip-setup-close');

    btnProceed?.addEventListener('click', onProceed);
    btnSkip?.addEventListener('click', onSkip);
    btnClose?.addEventListener('click', onClose);
  });
}

async function loadVideoFile(filePath) {
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    showToast('Please select a valid video file.', 'warning');
    return;
  }

  log('info', `Loading media file: ${filePath}`);
  showToast('Inspecting video metadata...', 'info');
  updateBottomBar({ title: 'Probing Media', detail: filePath, status: 'busy' });

  try {
    const probeRes = await window.api.probeMedia(filePath);
    const meta = probeRes.metadata;

    if (meta.duration_ms > 7200000) {
      showToast('Warning: Video is longer than 2 hours. Processing may take longer.', 'warning');
    }

    if (videoPlayer) videoPlayer.pause();

    // Prompt user with interactive Clip Setup modal
    const setupChoices = await promptClipSetup(meta);
    if (!setupChoices) {
      showToast('Video setup cancelled.', 'info');
      updateBottomBar({ title: 'Engine Ready', detail: 'Ready for video import', status: 'idle' });
      return;
    }

    const projectName = meta.file_name.replace(/\.[^/.]+$/, "");
    const prefGpu = document.getElementById('setting-gpu').value || 'auto';

    // If user checked "Remember as default preferences", persist immediately
    if (setupChoices.save_defaults) {
      if (document.getElementById('setting-clip-count')) document.getElementById('setting-clip-count').value = setupChoices.clip_count;
      if (document.getElementById('setting-min-dur')) document.getElementById('setting-min-dur').value = setupChoices.min_duration_sec;
      if (document.getElementById('setting-max-dur')) document.getElementById('setting-max-dur').value = setupChoices.max_duration_sec;
      state.defaultCropMode = setupChoices.crop_mode;
      state.defaultAspectRatio = setupChoices.aspect_ratio;
      saveAllPreferences().catch(err => console.warn('Could not save default preferences:', err));
    }

    // Populate Column 2 quick-edit deck inputs
    const deckCountEl = document.getElementById('deck-clip-count');
    if (deckCountEl) deckCountEl.value = setupChoices.clip_count;
    const deckMinEl = document.getElementById('deck-min-dur');
    if (deckMinEl) deckMinEl.value = setupChoices.min_duration_sec;
    const deckMaxEl = document.getElementById('deck-max-dur');
    if (deckMaxEl) deckMaxEl.value = setupChoices.max_duration_sec;
    const genreSelect = document.getElementById('genre-select');
    if (genreSelect && setupChoices.genre) genreSelect.value = setupChoices.genre;
    const customGenreInput = document.getElementById('custom-genre-input');
    if (customGenreInput && setupChoices.custom_style !== undefined) customGenreInput.value = setupChoices.custom_style;

    state.currentProject = {
      version: '1.0.4',
      project_id: `proj_${Date.now()}`,
      name: projectName,
      created_at: new Date().toISOString(),
      last_modified: new Date().toISOString(),
      source_media: meta,
      settings: {
        aspect_ratio: setupChoices.aspect_ratio || '9:16',
        crop_mode: setupChoices.crop_mode || 'crop',
        resolution: '1080p',
        crop_x_percent: 0.5,
        genre: setupChoices.genre || 'general',
        custom_style: setupChoices.custom_style || '',
        clip_count: setupChoices.clip_count,
        min_duration_sec: setupChoices.min_duration_sec,
        max_duration_sec: setupChoices.max_duration_sec,
        subtitle_style: (() => {
          const pKey = document.getElementById('preset-select')?.value || 'tiktok_pop';
          const pObj = (state.presets && state.presets[pKey]) ? state.presets[pKey] : {};
          const pSize = parseInt(document.getElementById('subtitle-size-select')?.value, 10) || pObj.font_size || 28;
          const pBurn = document.getElementById('check-burn-in') ? document.getElementById('check-burn-in').checked : true;
          const pSrt = document.getElementById('check-export-srt') ? document.getElementById('check-export-srt').checked : true;
          return {
            preset: pKey,
            burn_in: pBurn,
            export_srt: pSrt,
            font_size: pSize,
            font_family: pObj.font_family || 'Arial',
            primary_color: pObj.primary_color || '#FFFFFF',
            highlight_color: pObj.highlight_color || '#FFE600',
            stroke_color: pObj.stroke_color || '#000000',
            stroke_width: pObj.stroke_width ?? 4,
            position: pObj.position || 'bottom',
            margin_bottom: pObj.margin_bottom ?? 80,
            karaoke_effect: pObj.karaoke_effect ?? true
          };
        })(),
        gpu_acceleration: prefGpu,
        output_directory: state.exportDir
      },
      clips: []
    };

    // Update Header and Generator Col 1 elements
    document.getElementById('active-project-name').textContent = projectName;
    document.getElementById('gen-video-title').textContent = meta.file_name;
    document.getElementById('gen-video-duration-pill').textContent = formatShortTime(meta.duration_ms);
    const fileSizeMb = (meta.file_size_bytes / (1024 * 1024)).toFixed(1);
    document.getElementById('gen-video-specs').textContent = `${fileSizeMb} MB • ${formatShortTime(meta.duration_ms)} • ${meta.width}x${meta.height}`;
    document.getElementById('video-specs-label').textContent = `${meta.width}x${meta.height} | ${meta.fps}fps | ${meta.video_codec.toUpperCase()}`;

    // Load video player URIs
    const localUrl = toLocalVideoUrl(meta.file_path);
    videoPlayer.src = localUrl;
    if (thumbPreviewPlayer) thumbPreviewPlayer.src = localUrl;

    // Switch to Clip Generator View, Step 1
    switchView('view-generator');
    setGeneratorStep(1);

    updateSourceAspectRatioLabel();
    updateCropOverlay();
    applySubtitlePresetStyle();
    resetTranscriptBoxToPrompt();
    setActiveCropMode(setupChoices.crop_mode || 'crop');
    showToast(`Loaded ${meta.file_name} (${formatShortTime(meta.duration_ms)}). Configured for ${setupChoices.clip_count} clip(s) (${setupChoices.min_duration_sec}s–${setupChoices.max_duration_sec}s, ${setupChoices.aspect_ratio}). Click "Start Transcription" to begin.`, 'info');

  } catch (err) {
    log('error', `Media probe failed: ${err.message}`);
    showToast(`Failed to open media: ${err.message}`, 'error');
    updateBottomBar({ title: 'Error', detail: err.message, status: 'error' });
  }
}

// ==================== INTEL ARC GPU ACCELERATION MODAL ====================
function showIntelArcDownloadModal(arcStatus) {
  return new Promise((resolve) => {
    const modal = document.getElementById('intel-arc-modal');
    if (!modal) return resolve(false);

    const deviceTag = document.getElementById('intel-arc-device-tag');
    const storageInput = document.getElementById('arc-storage-path');
    const btnBrowse = document.getElementById('btn-browse-arc-storage');
    const btnSkip = document.getElementById('btn-arc-skip');
    const btnDownload = document.getElementById('btn-arc-download');
    const progressBox = document.getElementById('arc-download-progress-box');
    const progressMsg = document.getElementById('arc-download-progress-msg');
    const progressPct = document.getElementById('arc-download-progress-pct');
    const progressBar = document.getElementById('arc-download-progress-bar');

    if (deviceTag && arcStatus.gpu && arcStatus.gpu.device_name) {
      deviceTag.textContent = arcStatus.gpu.device_name;
    }

    const currentStorage = document.getElementById('display-whisper-dir');
    if (storageInput) {
      storageInput.value = (currentStorage && currentStorage.textContent !== 'Checking...') ? currentStorage.textContent : '';
    }

    modal.style.display = 'flex';

    if (btnBrowse) {
      btnBrowse.onclick = async () => {
        try {
          const selected = await window.api.selectOutputDirectory();
          if (selected) storageInput.value = selected;
        } catch (e) {
          console.warn('Browse error:', e);
        }
      };
    }

    if (btnSkip) {
      btnSkip.onclick = () => {
        modal.style.display = 'none';
        state.arcModalPrompted = true;
        resolve(false);
      };
    }

    if (btnDownload) {
      btnDownload.onclick = async () => {
        btnDownload.disabled = true;
        btnSkip.disabled = true;
        btnBrowse.disabled = true;
        if (progressBox) progressBox.style.display = 'block';

        const storageDir = storageInput ? storageInput.value.trim() : '';

        try {
          await window.api.downloadOpenVinoModel({
            model_id: 'base.en',
            storage_dir: storageDir || undefined
          });

          const pollTimer = setInterval(async () => {
            try {
              const status = await window.api.getOpenVinoModelStatus();
              if (status) {
                const pct = Math.round(status.percent || 0);
                if (progressPct) progressPct.textContent = `${pct}%`;
                if (progressBar) progressBar.style.width = `${pct}%`;
                if (progressMsg && status.message) progressMsg.textContent = status.message;

                if (status.status === 'completed') {
                  clearInterval(pollTimer);
                  showToast('Intel Arc OpenVINO Whisper model ready!', 'success');
                  modal.style.display = 'none';
                  state.arcModalPrompted = true;
                  resolve(true);
                } else if (status.status === 'error') {
                  clearInterval(pollTimer);
                  showToast(`Download error: ${status.error || 'Failed'}`, 'error');
                  modal.style.display = 'none';
                  resolve(false);
                }
              }
            } catch (err) {
              clearInterval(pollTimer);
              resolve(false);
            }
          }, 600);

        } catch (err) {
          showToast(`Download failed: ${err.message}`, 'error');
          modal.style.display = 'none';
          resolve(false);
        }
      };
    }
  });
}

// ==================== TRANSCRIPTION ====================
function resetTranscriptBoxToPrompt() {
  const btnStart = document.getElementById('btn-start-transcription');
  const btnRetranscribe = document.getElementById('btn-retranscribe');
  if (btnStart) {
    btnStart.style.display = 'inline-flex';
    btnStart.disabled = false;
    btnStart.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> <span>Start Transcription</span>`;
  }
  if (btnRetranscribe) {
    btnRetranscribe.style.display = 'none';
  }
  const box = document.getElementById('gen-transcript-box');
  if (box) {
    box.innerHTML = `
      <div class="transcript-placeholder-container" id="transcript-placeholder-container">
        <p class="transcript-placeholder-text">Audio transcription with timestamps will appear here once started.</p>
        <button class="btn btn-primary" id="btn-start-transcribe-big" style="margin-top: 10px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
          <span>Start Transcription</span>
        </button>
      </div>
    `;
    const btnBig = document.getElementById('btn-start-transcribe-big');
    if (btnBig) btnBig.addEventListener('click', startTranscription);
  }
  const statusDot = document.getElementById('transcript-status-dot');
  const statusText = document.getElementById('gen-transcript-status-text');
  if (statusDot) statusDot.className = 'status-indicator-dot';
  if (statusText) statusText.textContent = 'Video ready • Click "Start Transcription" to begin';
}

async function startTranscription() {
  if (!state.currentProject) return;
  if (state.isTranscribing) {
    showToast('Transcription is already in progress, please wait...', 'info');
    return;
  }

  // Check for Intel Arc GPU hardware acceleration
  if (window.api.getIntelArcStatus && !state.arcModalPrompted) {
    try {
      const arcStatus = await window.api.getIntelArcStatus();
      if (arcStatus && arcStatus.gpu && arcStatus.gpu.available) {
        if (arcStatus.model && !arcStatus.model.installed) {
          await showIntelArcDownloadModal(arcStatus);
        }
      }
    } catch (e) {
      console.warn('Intel Arc status check error:', e);
    }
  }
  const videoPath = state.currentProject.source_media.file_path;
  const modelSelect = document.getElementById('setting-whisper-model');
  const modelSize = modelSelect ? modelSelect.value : '';

  if (!modelSize) {
    showToast('No Whisper model downloaded yet. Please download one in Settings > Installation & Tools.', 'warning', 6000);
    switchView('view-settings');
    document.querySelectorAll('.settings-nav-tabs .settings-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.settings-tab-content').forEach(c => c.classList.remove('active'));
    const installBtn = document.querySelector('.settings-tab-btn[data-tab="tab-content-installation"]');
    if (installBtn) installBtn.classList.add('active');
    const installContent = document.getElementById('tab-content-installation');
    if (installContent) installContent.classList.add('active');
    return;
  }

  const statusText = document.getElementById('gen-transcript-status-text');
  const statusDot = document.getElementById('transcript-status-dot');

  state.isTranscribing = true;
  const btnStart = document.getElementById('btn-start-transcription');
  const btnStartBig = document.getElementById('btn-start-transcribe-big');
  const btnRetranscribe = document.getElementById('btn-retranscribe');
  if (btnStart) {
    btnStart.disabled = true;
    btnStart.innerHTML = `<span class="spinner-sm"></span> <span>Transcribing...</span>`;
  }
  if (btnStartBig) {
    btnStartBig.disabled = true;
    btnStartBig.innerHTML = `<span class="spinner-sm"></span> <span>Transcribing...</span>`;
  }
  if (btnRetranscribe) btnRetranscribe.disabled = true;

  if (statusDot) statusDot.className = 'status-indicator-dot busy';
  if (statusText) statusText.textContent = `Extracting audio & transcribing (${modelSize})...`;

  updateBottomBar({
    title: 'Transcribing speech...',
    detail: `Whisper (${modelSize}) processing audio`,
    percent: 10,
    status: 'busy',
    showCancel: true
  });

  log('info', `Starting speech transcription with Whisper (${modelSize})...`);
  showToast(`Extracting audio and transcribing (${modelSize})...`, 'info', 5000);

  const pollTimer = setInterval(async () => {
    try {
      if (!state.isTranscribing) return;
      const statusRes = await window.api.getTranscriptionStatus();
      if (statusRes) {
        if (statusRes.status === 'cancelled') {
          clearInterval(pollTimer);
          state.isTranscribing = false;
          showToast('Transcription was cancelled.', 'warning');
          updateBottomBar({
            title: 'Transcription Cancelled',
            detail: 'Process stopped by user',
            percent: 0,
            status: 'online',
            showCancel: false
          });
          if (statusText) statusText.textContent = 'Transcription cancelled';
          if (statusDot) statusDot.className = 'status-indicator-dot online';
          return;
        }
        if (statusRes.percent !== undefined) {
          const pct = Math.round(statusRes.percent);
          updateBottomBar({
            title: 'Transcribing speech...',
            detail: statusRes.message || `Transcribing audio (${pct}%)...`,
            percent: pct,
            status: 'busy',
            showCancel: true
          });
          if (statusText) statusText.textContent = `${pct}% — ${statusRes.message || 'Transcribing...'}`;
        }
      }
    } catch (e) {}
  }, 600);

  try {
    const res = await window.api.transcribeMedia({
      video_path: videoPath,
      model_size: modelSize
    });

    if (res && (res.cancelled || res.status === 'cancelled')) {
      showToast('Transcription was cancelled.', 'warning');
      updateBottomBar({
        title: 'Transcription Cancelled',
        detail: 'Process stopped by user',
        percent: 0,
        status: 'online',
        showCancel: false
      });
      if (statusText) statusText.textContent = 'Transcription cancelled';
      if (statusDot) statusDot.className = 'status-indicator-dot online';
      return;
    }

    state.currentTranscript = res.transcript;
    log('info', `Transcription complete. Found ${res.transcript.segments.length} segments.`);
    showToast(`Transcribed ${res.transcript.segments.length} speech segments! Ready for AI clipping.`, 'success');

    // Populate Transcript box in Step 1
    renderTranscriptBox(res.transcript);

    // Generate Request Prompt Packet
    await fetchAndDisplayChunk(0);

    if (statusDot) statusDot.className = 'status-indicator-dot online';
    const totalWords = res.transcript.segments.reduce((acc, s) => acc + (s.text ? s.text.split(/\s+/).length : 0), 0);
    if (statusText) statusText.textContent = `Transcript ready • ${totalWords.toLocaleString()} words`;

    updateBottomBar({
      title: 'Ready for AI Request',
      detail: `Transcript prepared (${res.transcript.segments.length} segments)`,
      percent: 100,
      status: 'online',
      showCancel: false
    });

    // Auto-save project
    await window.api.saveProject(state.currentProject, state.currentTranscript);
    loadRecentProjectsList();

  } catch (err) {
    const isCancel = err.message && err.message.toLowerCase().includes('cancel');
    if (isCancel) {
      showToast('Transcription was cancelled.', 'warning');
      updateBottomBar({
        title: 'Transcription Cancelled',
        detail: 'Process stopped by user',
        percent: 0,
        status: 'online',
        showCancel: false
      });
      if (statusText) statusText.textContent = 'Transcription cancelled';
      if (statusDot) statusDot.className = 'status-indicator-dot online';
    } else {
      log('error', `Transcription failed: ${err.message}`);
      showToast(`Transcription failed: ${err.message}`, 'error');
      if (statusDot) statusDot.className = 'status-indicator-dot error';
      if (statusText) statusText.textContent = `Transcription failed: ${err.message}`;
      updateBottomBar({ title: 'Transcription Failed', detail: err.message, status: 'error', showCancel: false });
    }
  } finally {
    state.isTranscribing = false;
    clearInterval(pollTimer);
    if (btnGlobalCancel) {
      btnGlobalCancel.disabled = false;
      btnGlobalCancel.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> <span>Cancel</span>`;
      btnGlobalCancel.style.display = 'none';
    }
    const btnStart = document.getElementById('btn-start-transcription');
    const btnStartBig = document.getElementById('btn-start-transcribe-big');
    const btnRetranscribe = document.getElementById('btn-retranscribe');
    if (btnStart) btnStart.disabled = false;
    if (btnStartBig) btnStartBig.disabled = false;
    if (btnRetranscribe) btnRetranscribe.disabled = false;
  }
}

function renderTranscriptBox(transcript) {
  const box = document.getElementById('gen-transcript-box');
  if (!box || !transcript || !transcript.segments) return;

  const btnStart = document.getElementById('btn-start-transcription');
  const btnRetranscribe = document.getElementById('btn-retranscribe');
  if (btnStart) {
    btnStart.style.display = 'none';
    btnStart.disabled = false;
    btnStart.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> <span>Start Transcription</span>`;
  }
  if (btnRetranscribe) {
    btnRetranscribe.style.display = 'inline-flex';
    btnRetranscribe.disabled = false;
  }

  box.innerHTML = transcript.segments.slice(0, 150).map(s => {
    const timeStr = formatShortTime(s.start_ms);
    return `<div class="transcript-line"><strong>[${timeStr}]</strong> ${s.text}</div>`;
  }).join('');
  if (transcript.segments.length > 150) {
    box.innerHTML += `<div style="color:var(--text-dim); text-align:center; padding:4px;">...and ${transcript.segments.length - 150} more segments</div>`;
  }
}

// ==================== PROMPT PACKET & CHUNKING ====================
const generatePromptPacket = function(idx) { return fetchAndDisplayChunk(idx); };

async function fetchAndDisplayChunk(chunkIdx) {
  const genre = document.getElementById('genre-select')?.value || 'general';
  const customGenreEl = document.getElementById('custom-genre-input');
  const customStyle = customGenreEl ? customGenreEl.value.trim() : (state.currentProject?.settings?.custom_style || '');
  const clipCount = parseInt(document.getElementById('deck-clip-count')?.value, 10) || 
                    state.currentProject?.settings?.clip_count || 
                    parseInt(document.getElementById('setting-clip-count')?.value, 10) || 1;
  const minDur = parseInt(document.getElementById('deck-min-dur')?.value, 10) || 
                 state.currentProject?.settings?.min_duration_sec || 
                 parseInt(document.getElementById('setting-min-dur')?.value, 10) || 15;
  const maxDur = parseInt(document.getElementById('deck-max-dur')?.value, 10) || 
                 state.currentProject?.settings?.max_duration_sec || 
                 parseInt(document.getElementById('setting-max-dur')?.value, 10) || 60;

  if (!state.currentTranscript || !state.currentTranscript.segments || state.currentTranscript.segments.length === 0) {
    const previewBox = document.getElementById('packet-preview-box');
    if (previewBox) {
      if (customStyle) {
        previewBox.textContent = `[Live Editorial Focus: "${customStyle}"]\n[Target: ${clipCount} clip(s), ${minDur}s - ${maxDur}s]\n\nFull AI request prompt with transcript timestamps will appear here once audio transcription completes.`;
      } else {
        previewBox.textContent = 'Request packet will automatically generate from your video transcript...';
      }
    }
    return;
  }
  try {
    const packetRes = await window.api.getManualHandoffPacket({
      transcript: state.currentTranscript,
      genre: genre,
      custom_style: customStyle,
      clip_count: clipCount,
      min_duration_sec: minDur,
      max_duration_sec: maxDur,
      chunk_index: chunkIdx || 0,
      single_prompt: true
    });

    const packet = packetRes.packet;
    document.getElementById('packet-preview-box').textContent = packet.packet_text;
    state.totalChunks = packet.total_chunks || 1;
    state.currentChunkIndex = (packet.current_chunk || 1) - 1;

    const chunkControls = document.getElementById('packet-chunk-controls');
    const chunkInfoLabel = document.getElementById('chunk-info-label');
    if (state.totalChunks > 1) {
      chunkControls.style.display = 'flex';
      chunkInfoLabel.textContent = `Part ${state.currentChunkIndex + 1} of ${state.totalChunks}`;
    } else {
      chunkControls.style.display = 'none';
    }
  } catch (err) {
    log('error', `Failed to generate prompt packet: ${err.message}`);
  }
}

// ==================== VALIDATE & LOAD CLIPS ====================
async function handleValidateAndApplyClips() {
  if (!state.currentProject) {
    showToast('Please import a video first.', 'warning');
    return;
  }

  const rawText = document.getElementById('ai-json-input').value.trim();
  if (!rawText) {
    showToast('Please paste the JSON response returned by the AI.', 'warning');
    return;
  }

  const mediaDurMs = state.currentProject.source_media.duration_ms;
  const minDur = parseInt(document.getElementById('deck-min-dur')?.value, 10) || 
                 state.currentProject?.settings?.min_duration_sec || 
                 parseInt(document.getElementById('setting-min-dur')?.value, 10) || 15;
  const maxDur = parseInt(document.getElementById('deck-max-dur')?.value, 10) || 
                 state.currentProject?.settings?.max_duration_sec || 
                 parseInt(document.getElementById('setting-max-dur')?.value, 10) || 60;

  updateBottomBar({ title: 'Validating Clips', detail: 'Parsing JSON response...', status: 'busy' });

  try {
    const res = await window.api.validateAIResponse({
      raw_text: rawText,
      media_duration_ms: mediaDurMs,
      min_duration_sec: minDur,
      max_duration_sec: maxDur
    });

    const activeCropMode = state.currentProject?.settings?.crop_mode || 'crop';
    res.clips.forEach(clip => {
      clip.crop_mode = clip.crop_mode || activeCropMode;
    });

    state.currentProject.clips = res.clips;
    renderClipsDeck();

    if (res.clips.length > 0) {
      selectClip(res.clips[0].id);
    }

    // Auto transition to Step 3: Generated Clips!
    setGeneratorStep(2);

    showToast(`Successfully validated and loaded ${res.clips.length} viral clips!`, 'success');
    log('info', `Loaded ${res.clips.length} clips into review deck.`);

    window.api.saveProject(state.currentProject, state.currentTranscript);
    loadRecentProjectsList();

  } catch (err) {
    log('error', `Validation failed: ${err.message}`);
    showToast(`Validation error: ${err.message}`, 'error');
    updateBottomBar({ title: 'Validation Error', detail: err.message, status: 'error' });
  }
}

function getClipTranscriptText(clip) {
  if (!state.currentTranscript || !state.currentTranscript.segments) return '';
  return state.currentTranscript.segments
    .filter(s => s.end_ms > clip.start_ms && s.start_ms < clip.end_ms)
    .map(s => s.text)
    .join(' ');
}

// ==================== RENDER CLIPS DECK ====================
function renderClipsDeck() {
  clipsListContainer.innerHTML = '';
  const clips = state.currentProject ? state.currentProject.clips : [];
  const totalCountEl = document.getElementById('clips-total-count');
  if (totalCountEl) totalCountEl.textContent = String(clips ? clips.length : 0);

  if (!clips || clips.length === 0) {
    clipsListContainer.appendChild(emptyStateDeck);
    updateExportCounts();
    return;
  }

  clips.forEach((clip) => {
    const card = document.createElement('div');
    card.className = `clip-card ${clip.id === state.activeClipId ? 'active' : ''}`;
    card.dataset.clipId = clip.id;

    const durSec = (clip.end_ms - clip.start_ms) / 1000.0;
    const scoreVal = Math.round((clip.score > 1 ? clip.score : clip.score * 100) || 85);
    const captionText = (clip.custom_subtitle_text !== undefined && clip.custom_subtitle_text !== null)
      ? clip.custom_subtitle_text
      : getClipTranscriptText(clip);

    const isAccepted = clip.status === 'accepted' || clip.status === 'edited';

    card.innerHTML = `
      <div class="clip-card-header">
        <input type="checkbox" class="checkbox-clip" ${isAccepted ? 'checked' : ''} title="Include in batch export">
        <div class="clip-thumb-box">
          <span class="clip-thumb-badge">${Math.round(durSec)}s</span>
        </div>
        <input type="text" class="clip-title-input" value="${clip.title}">
        <span class="score-badge">${scoreVal}</span>
      </div>

      <div class="clip-meta-row">
        <span class="clip-meta-pill">⏱ ${formatShortTime(clip.start_ms)} - ${formatShortTime(clip.end_ms)}</span>
        <span class="clip-meta-pill">Duration: ${durSec.toFixed(1)}s</span>
      </div>

      <div class="clip-rationale-text">
        "${clip.rationale || clip.hook || 'High engagement viral hook'}"
      </div>

      <div style="display: flex; flex-direction: column; gap: 4px;">
        <span style="font-size: 10px; color: var(--text-dim);">Captions & Subtitles:</span>
        <textarea class="clip-sub-input" placeholder="Edit caption text...">${captionText}</textarea>
      </div>

      <div class="clip-actions-deck">
        <div class="clip-status-indicator status-${clip.status}">
          Status: <strong>${clip.status.toUpperCase()}</strong>
        </div>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-icon btn-accept" title="Accept Clip" style="color: var(--success); width:28px; height:28px;">✓</button>
          <button class="btn btn-icon btn-reject" title="Reject Clip" style="color: var(--danger); width:28px; height:28px;">✕</button>
          <button class="btn btn-icon btn-export-single" title="Export this clip individually" style="width:28px; height:28px;">⬇</button>
        </div>
      </div>
    `;

    // Events
    card.addEventListener('click', (e) => {
      if (!e.target.closest('button') && !e.target.closest('input') && !e.target.closest('textarea')) {
        selectClip(clip.id);
      }
    });

    const chk = card.querySelector('.checkbox-clip');
    chk.addEventListener('change', (e) => {
      e.stopPropagation();
      clip.status = e.target.checked ? 'accepted' : 'suggested';
      renderClipsDeck();
      debouncedSaveProject();
    });

    const titleInput = card.querySelector('.clip-title-input');
    titleInput.addEventListener('change', (e) => {
      clip.title = e.target.value;
      if (clip.id === state.activeClipId && (!clip.on_screen_text || clip.on_screen_text === clip.title)) {
        updateOnscreenTextForActiveClip();
      }
      debouncedSaveProject();
    });
    titleInput.addEventListener('input', (e) => {
      clip.title = e.target.value;
      if (clip.id === state.activeClipId && (!clip.on_screen_text || clip.on_screen_text === clip.title)) {
        const display = document.getElementById('onscreen-text-display');
        if (display && !onscreenTextDragState.isEditing) {
          display.textContent = clip.title || 'Clip Title Hook';
        }
      }
    });

    const subInput = card.querySelector('.clip-sub-input');
    subInput.addEventListener('input', (e) => {
      clip.custom_subtitle_text = e.target.value;
      debouncedSaveProject();
    });

    card.querySelector('.btn-accept').addEventListener('click', (e) => {
      e.stopPropagation();
      clip.status = 'accepted';
      renderClipsDeck();
      debouncedSaveProject();
    });

    card.querySelector('.btn-reject').addEventListener('click', (e) => {
      e.stopPropagation();
      clip.status = 'rejected';
      renderClipsDeck();
      debouncedSaveProject();
    });

    card.querySelector('.btn-export-single').addEventListener('click', (e) => {
      e.stopPropagation();
      exportSingleClip(clip);
    });

    clipsListContainer.appendChild(card);
  });

  updateExportCounts();
}

function updateExportCounts() {
  const clips = state.currentProject ? state.currentProject.clips : [];
  const accepted = clips.filter(c => c.status === 'accepted' || c.status === 'edited');
  const countStr = String(accepted.length);

  if (acceptedCountBadge) acceptedCountBadge.textContent = countStr;
  if (globalAcceptedCount) globalAcceptedCount.textContent = countStr;

  // Keep Select All checkbox in sync with clip selection state
  const checkSelectAll = document.getElementById('check-select-all-clips');
  if (checkSelectAll) {
    if (!clips || clips.length === 0) {
      checkSelectAll.checked = false;
      checkSelectAll.indeterminate = false;
    } else if (accepted.length === clips.length) {
      checkSelectAll.checked = true;
      checkSelectAll.indeterminate = false;
    } else if (accepted.length === 0) {
      checkSelectAll.checked = false;
      checkSelectAll.indeterminate = false;
    } else {
      checkSelectAll.checked = false;
      checkSelectAll.indeterminate = true;
    }
  }

  const totalMs = accepted.reduce((sum, c) => sum + (c.end_ms - c.start_ms), 0);
  const isStep3InGenerator = (state.currentView === 'view-generator' && state.currentGenStep >= 2);

  if (isStep3InGenerator && accepted.length > 0 && !state.isExporting) {
    updateBottomBar({
      title: `Ready to export ${accepted.length} clips`,
      detail: `Total length: ${formatDurationHuman(totalMs)}`,
      status: 'online',
      showExport: true
    });
  } else if (!state.isExporting && !state.isTranscribing) {
    if (btnGlobalExport) btnGlobalExport.style.display = 'none';
  }
}

function selectClip(clipId) {
  state.activeClipId = clipId;
  const clip = getActiveClip();
  if (!clip) return;

  document.querySelectorAll('.clip-card').forEach(c => {
    c.classList.toggle('active', c.dataset.clipId === clipId);
  });

  const activeCard = document.querySelector(`.clip-card[data-clip-id="${clipId}"]`);
  if (activeCard) {
    activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  const targetSec = (clip.start_ms || 0) / 1000.0;
  try {
    if (!videoPlayer.src && state.currentProject && state.currentProject.source_media) {
      videoPlayer.src = toLocalVideoUrl(state.currentProject.source_media.file_path);
      videoPlayer.load();
    }
    videoPlayer.currentTime = targetSec;
  } catch (err) {
    console.warn('Could not set videoPlayer.currentTime:', err);
  }

  syncTimelineSlidersWithActiveClip();

  if (clip.crop_x_percent !== undefined) {
    cropSlider.value = Math.round(clip.crop_x_percent * 100);
    if (cropValLabel) {
      cropValLabel.textContent = `${Math.round(clip.crop_x_percent * 100)}% (${clip.crop_x_percent === 0.5 ? 'Center' : (clip.crop_x_percent < 0.5 ? 'Left' : 'Right')})`;
    }
  }
  const projectCropMode = state.currentProject?.settings?.crop_mode || 'crop';
  const effectiveCropMode = clip.crop_mode || projectCropMode;
  setActiveCropMode(effectiveCropMode);

  // Always apply current preset typography and style
  applySubtitlePresetStyle();

  // Restore clip's custom dragged subtitle position if set
  if (clip.subtitle_pos_x_percent !== undefined && clip.subtitle_pos_x_percent !== null &&
      clip.subtitle_pos_y_percent !== undefined && clip.subtitle_pos_y_percent !== null) {
    applySubtitlePosition(clip.subtitle_pos_x_percent, clip.subtitle_pos_y_percent);
  }

  // Restore clip's on-screen title text, position, and size
  updateOnscreenTextForActiveClip();

  // Force synchronous UI synchronization for transport timecode, playhead, and subtitle preview
  handleVideoTimeUpdate();
}

function getActiveClip() {
  if (!state.currentProject || !state.currentProject.clips) return null;
  return state.currentProject.clips.find(c => c.id === state.activeClipId);
}

// ==================== TIMELINE & SLIDERS ====================
function syncTimelineSlidersWithActiveClip() {
  const clip = getActiveClip();
  if (!clip || !state.currentProject) return;

  const totalDurMs = state.currentProject.source_media.duration_ms;
  trimStartSlider.max = totalDurMs;
  trimEndSlider.max = totalDurMs;

  trimStartSlider.value = clip.start_ms;
  trimEndSlider.value = clip.end_ms;

  trimStartVal.textContent = formatShortTime(clip.start_ms);
  trimEndVal.textContent = formatShortTime(clip.end_ms);

  const durSec = (clip.end_ms - clip.start_ms) / 1000.0;
  timelineDurationLabel.textContent = `Selected Duration: ${durSec.toFixed(1)}s`;

  const leftPct = (clip.start_ms / totalDurMs) * 100;
  const widthPct = ((clip.end_ms - clip.start_ms) / totalDurMs) * 100;
  timelineClipRange.style.left = `${leftPct}%`;
  timelineClipRange.style.width = `${widthPct}%`;
}

function setClipInPoint() {
  const clip = getActiveClip();
  if (!clip) return;
  const curMs = Math.round(videoPlayer.currentTime * 1000);
  if (curMs >= clip.end_ms) {
    showToast('In point must be before Out point', 'warning', 2000);
    return;
  }
  clip.start_ms = curMs;
  clip.status = 'edited';
  syncTimelineSlidersWithActiveClip();
  renderClipsDeck();
  debouncedSaveProject();
  showToast(`Trim In set to ${formatShortTime(curMs)}`, 'info', 1500);
}

function setClipOutPoint() {
  const clip = getActiveClip();
  if (!clip) return;
  const curMs = Math.round(videoPlayer.currentTime * 1000);
  if (curMs <= clip.start_ms) {
    showToast('Out point must be after In point', 'warning', 2000);
    return;
  }
  clip.end_ms = curMs;
  clip.status = 'edited';
  syncTimelineSlidersWithActiveClip();
  renderClipsDeck();
  debouncedSaveProject();
  showToast(`Trim Out set to ${formatShortTime(curMs)}`, 'info', 1500);
}

function restoreAiBoundaries() {
  const clip = getActiveClip();
  if (!clip) return;
  clip.start_ms = clip.original_start_ms;
  clip.end_ms = clip.original_end_ms;
  clip.status = 'accepted';
  syncTimelineSlidersWithActiveClip();
  renderClipsDeck();
  debouncedSaveProject();
  showToast('Restored AI clip boundaries', 'info');
}

// ==================== VIDEO PLAYBACK & SUBTITLE KARAOKE ====================
function handleVideoTimeUpdate() {
  const curMs = videoPlayer.currentTime * 1000;
  const totalMs = (Number.isFinite(videoPlayer.duration) && videoPlayer.duration > 0)
    ? videoPlayer.duration * 1000
    : (state.currentProject ? state.currentProject.source_media.duration_ms : 0);
  timecodeDisplay.textContent = `${formatMs(curMs)} / ${formatMs(totalMs)}`;

  if (totalMs > 0) {
    const pct = (curMs / totalMs) * 100;
    timelinePlayhead.style.left = `${pct}%`;
    timelineProgress.style.width = `${pct}%`;
  }

  const activeClip = getActiveClip();
  if (activeClip && state.isPlaying && !videoPlayer.seeking) {
    if (curMs >= activeClip.end_ms) {
      videoPlayer.currentTime = activeClip.start_ms / 1000.0;
    } else if (curMs < activeClip.start_ms - 300) {
      videoPlayer.currentTime = activeClip.start_ms / 1000.0;
    }
  }

  renderActiveSubtitles(curMs);
}

function findNearestClipSegment(curMs, activeClip) {
  if (!state.currentTranscript || !state.currentTranscript.segments || state.currentTranscript.segments.length === 0) {
    return null;
  }
  const segs = state.currentTranscript.segments;
  if (!activeClip) return null;

  let closest = null;
  let minDiff = Infinity;

  // Single pass without allocating intermediate arrays (O(N) time, O(1) space, early break)
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.end_ms >= activeClip.start_ms && s.start_ms <= activeClip.end_ms) {
      const diff = Math.abs(curMs - s.start_ms);
      if (diff < minDiff) {
        minDiff = diff;
        closest = s;
      }
    } else if (s.start_ms > activeClip.end_ms && closest !== null) {
      break;
    }
  }
  return closest;
}

let lastSegmentIndex = 0;
function findSegmentAtTime(curMs) {
  if (!state.currentTranscript || !state.currentTranscript.segments || state.currentTranscript.segments.length === 0) {
    return null;
  }
  const segs = state.currentTranscript.segments;
  const n = segs.length;

  if (lastSegmentIndex >= 0 && lastSegmentIndex < n) {
    const curSeg = segs[lastSegmentIndex];
    if (curMs >= curSeg.start_ms && curMs <= curSeg.end_ms) return curSeg;
    if (lastSegmentIndex + 1 < n) {
      const nextSeg = segs[lastSegmentIndex + 1];
      if (curMs >= nextSeg.start_ms && curMs <= nextSeg.end_ms) {
        lastSegmentIndex = lastSegmentIndex + 1;
        return nextSeg;
      }
    }
  }

  let low = 0;
  let high = n - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const seg = segs[mid];
    if (curMs >= seg.start_ms && curMs <= seg.end_ms) {
      lastSegmentIndex = mid;
      return seg;
    }
    if (curMs < seg.start_ms) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return null;
}

function chunkWords2to3(words) {
  if (!words || words.length === 0) return [];
  const chunks = [];
  let i = 0;
  const n = words.length;
  while (i < n) {
    const rem = n - i;
    let chunkLen;
    if (rem === 4) {
      chunkLen = 2;
    } else if (rem >= 3) {
      chunkLen = 3;
    } else {
      chunkLen = rem;
    }
    chunks.push(words.slice(i, i + chunkLen));
    i += chunkLen;
  }
  return chunks;
}

let _subCacheSegId = null;
let _subCacheChunkIdx = -1;
let _subCacheActiveWordIndex = -1;
let _subCacheCustomText = null;

function renderActiveSubtitles(curMs) {
  const activeClip = getActiveClip();
  if (activeClip && activeClip.custom_subtitle_text && activeClip.custom_subtitle_text.trim() !== '') {
    if (curMs >= activeClip.start_ms && curMs <= activeClip.end_ms) {
      subtitleOverlay.style.display = 'inline-flex';
      if (_subCacheCustomText !== activeClip.custom_subtitle_text) {
        _subCacheCustomText = activeClip.custom_subtitle_text;
        _subCacheSegId = null;
        _subCacheChunkIdx = -1;
        _subCacheActiveWordIndex = -1;
        subtitleText.textContent = activeClip.custom_subtitle_text;
      }
      return;
    } else {
      subtitleOverlay.style.display = 'none';
      return;
    }
  }

  // Dragging ghost preview: only when user is actively dragging the overlay box
  if (subtitleDragState.isDragging) {
    subtitleOverlay.style.display = 'inline-flex';
    let dragSeg = findSegmentAtTime(curMs) || findNearestClipSegment(curMs, activeClip);
    if (dragSeg && dragSeg.words && dragSeg.words.length > 0) {
      const chunks = chunkWords2to3(dragSeg.words);
      subtitleText.textContent = chunks[0].map(w => w.word).join(' ');
    } else if (dragSeg && dragSeg.text) {
      subtitleText.textContent = dragSeg.text.split(/\s+/).slice(0, 3).join(' ');
    } else {
      subtitleText.textContent = activeClip ? (activeClip.title || 'Subtitle Preview') : 'Subtitle Preview';
    }
    return;
  }

  // Strict export-matching subtitle lookup: only segments overlapping active clip boundaries
  let seg = findSegmentAtTime(curMs);
  if (!seg || (activeClip && (curMs < activeClip.start_ms || curMs > activeClip.end_ms))) {
    _subCacheSegId = null;
    _subCacheChunkIdx = -1;
    _subCacheActiveWordIndex = -1;
    _subCacheCustomText = null;
    subtitleOverlay.style.display = 'none';
    return;
  }

  if (seg.words && seg.words.length > 0) {
    const wordsWithIdx = seg.words.map((w, idx) => ({
      word: w.word,
      start_ms: w.start_ms,
      end_ms: w.end_ms,
      origIndex: idx
    }));

    const chunks = chunkWords2to3(wordsWithIdx);

    // Find the exact chunk active at curMs (using identical bounds logic as video_processor.py)
    let targetChunk = null;
    let targetChunkIdx = -1;

    for (let c = 0; c < chunks.length; c++) {
      const chunk = chunks[c];
      const cStart = chunk[0].start_ms;
      const cEndWord = chunk[chunk.length - 1].end_ms;
      let cEnd = cEndWord;

      // Bridge gap to next chunk if < 300ms, exactly matching video_processor.py
      if (c + 1 < chunks.length) {
        const nextStart = chunks[c + 1][0].start_ms;
        if (nextStart > cStart && (nextStart - cEndWord) < 300) {
          cEnd = nextStart;
        } else {
          cEnd = Math.max(cStart + 100, cEndWord);
        }
      } else {
        cEnd = Math.max(cStart + 100, cEndWord);
      }

      if (curMs >= cStart && curMs <= cEnd) {
        targetChunk = chunk;
        targetChunkIdx = c;
        break;
      }
    }

    // If curMs falls outside all chunks in this segment, hide the subtitle! (No ghost captions)
    if (!targetChunk) {
      _subCacheSegId = null;
      _subCacheChunkIdx = -1;
      _subCacheActiveWordIndex = -1;
      _subCacheCustomText = null;
      subtitleOverlay.style.display = 'none';
      return;
    }

    // Determine active word within targetChunk
    let activeWordIndex = -1;
    for (let i = 0; i < targetChunk.length; i++) {
      const w = targetChunk[i];
      if (curMs >= w.start_ms && curMs <= w.end_ms) {
        activeWordIndex = w.origIndex;
        break;
      }
    }
    // If curMs is within the chunk bridge gap, keep the closest word highlighted
    if (activeWordIndex === -1 && targetChunk.length > 0) {
      let closestWord = targetChunk[0];
      let minDiff = Infinity;
      for (const w of targetChunk) {
        const diff = Math.min(Math.abs(curMs - w.start_ms), Math.abs(curMs - w.end_ms));
        if (diff < minDiff) {
          minDiff = diff;
          closestWord = w;
        }
      }
      activeWordIndex = closestWord.origIndex;
    }

    if (_subCacheSegId === seg.id && _subCacheChunkIdx === targetChunkIdx && _subCacheActiveWordIndex === activeWordIndex) {
      return; // Cache hit
    }

    _subCacheSegId = seg.id;
    _subCacheChunkIdx = targetChunkIdx;
    _subCacheActiveWordIndex = activeWordIndex;
    _subCacheCustomText = null;

    subtitleOverlay.style.display = 'inline-flex';

    const presetSelect = document.getElementById('preset-select');
    const presetKey = presetSelect ? presetSelect.value : (state.currentProject?.settings?.subtitle_style?.preset || 'tiktok_pop');
    const presetObj = (state.presets && state.presets[presetKey]) || BUILTIN_CAPTION_PRESETS[presetKey] || {};
    const isKaraoke = (presetObj.karaoke_effect !== false);

    const htmlWords = targetChunk.map((w) => {
      const isActive = isKaraoke && (w.origIndex === activeWordIndex);
      return `<span class="${isActive ? 'subtitle-word-active' : 'subtitle-word-inactive'}">${w.word}</span>`;
    });
    subtitleText.innerHTML = htmlWords.join(' ');

  } else {
    // Fallback for segment without word timestamps
    const rawTokens = seg.text ? seg.text.trim().split(/\s+/) : [];
    if (rawTokens.length === 0) {
      subtitleOverlay.style.display = 'none';
      return;
    }
    const chunks = chunkWords2to3(rawTokens);
    const segDur = Math.max(1, seg.end_ms - seg.start_ms);
    const progress = Math.max(0, Math.min(1, (curMs - seg.start_ms) / segDur));
    const chunkIdx = Math.min(chunks.length - 1, Math.floor(progress * chunks.length));
    const chunkText = chunks[chunkIdx].join(' ');

    if (_subCacheSegId === seg.id && _subCacheChunkIdx === chunkIdx && _subCacheCustomText === chunkText) {
      return;
    }
    _subCacheSegId = seg.id;
    _subCacheChunkIdx = chunkIdx;
    _subCacheActiveWordIndex = -1;
    _subCacheCustomText = chunkText;

    subtitleOverlay.style.display = 'inline-flex';
    subtitleText.textContent = chunkText;
  }
}

function applySubtitlePresetStyle() {
  const presetSelect = document.getElementById('preset-select');
  const settingsPresetSelect = document.getElementById('settings-preset-select');
  const projectStyle = state.currentProject?.settings?.subtitle_style || {};
  const presetKey = (presetSelect && presetSelect.value) ||
                    (settingsPresetSelect && settingsPresetSelect.value) ||
                    projectStyle.preset ||
                    'tiktok_pop';

  const preset = (state.presets && state.presets[presetKey]) ||
                 BUILTIN_CAPTION_PRESETS[presetKey] ||
                 BUILTIN_CAPTION_PRESETS['tiktok_pop'];

  const sizeSelect = document.getElementById('subtitle-size-select');
  const settingsSizeSelect = document.getElementById('settings-subtitle-size');
  const chosenSize = (sizeSelect && parseInt(sizeSelect.value, 10)) ||
                     (settingsSizeSelect && parseInt(settingsSizeSelect.value, 10)) ||
                     projectStyle.font_size ||
                     preset.font_size || 28;

  const fontFamily = preset.font_family || 'Arial, sans-serif';
  const fontWeight = preset.font_weight || '800';
  const isBoxed = (presetKey === 'boxed_badge');
  const isMrBeast = (presetKey === 'mrbeast_bold');
  const textTransform = isMrBeast ? 'uppercase' : 'none';
  const strokeWidth = (isBoxed || preset.stroke_width === 0) ? 0 : (preset.stroke_width ?? 3);
  const activeColor = preset.highlight_color || '#FFE600';
  const primaryColor = preset.primary_color || '#FFFFFF';
  const strokeColor = preset.stroke_color || '#000000';

  document.documentElement.style.setProperty('--sub-font-size', `${chosenSize}px`);
  document.documentElement.style.setProperty('--sub-font-family', fontFamily);
  document.documentElement.style.setProperty('--sub-font-weight', fontWeight);
  document.documentElement.style.setProperty('--sub-text-transform', textTransform);
  document.documentElement.style.setProperty('--sub-active-color', activeColor);
  document.documentElement.style.setProperty('--sub-primary-color', primaryColor);
  document.documentElement.style.setProperty('--sub-stroke-color', strokeColor);
  document.documentElement.style.setProperty('--sub-stroke-width', `${strokeWidth}px`);

  if (subtitleText) {
    subtitleText.style.fontSize = `${chosenSize}px`;
    subtitleText.style.fontFamily = fontFamily;
    subtitleText.style.fontWeight = fontWeight;
    subtitleText.style.textTransform = textTransform;
  }

  if (subtitleOverlay) {
    subtitleOverlay.style.fontFamily = fontFamily;
    subtitleOverlay.style.fontSize = `${chosenSize}px`;

    if (isBoxed) {
      subtitleOverlay.style.background = preset.background_box || 'rgba(0, 0, 0, 0.78)';
      subtitleOverlay.style.borderRadius = '8px';
      subtitleOverlay.style.padding = '8px 18px';
      subtitleOverlay.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.6)';
      subtitleOverlay.classList.add('is-boxed-badge');
    } else {
      subtitleOverlay.style.background = 'transparent';
      subtitleOverlay.style.borderRadius = 'var(--radius-sm)';
      subtitleOverlay.style.padding = '4px 10px';
      subtitleOverlay.style.boxShadow = 'none';
      subtitleOverlay.classList.remove('is-boxed-badge');
    }

    const activeClip = getActiveClip();
    const customX = activeClip?.subtitle_pos_x_percent ?? projectStyle.pos_x_percent;
    const customY = activeClip?.subtitle_pos_y_percent ?? projectStyle.pos_y_percent;

    if (customX !== undefined && customX !== null && customY !== undefined && customY !== null) {
      applySubtitlePosition(customX, customY);
    } else {
      const defaultY = preset.position === 'center' ? 0.5 : (preset.position === 'top' ? 0.15 : 0.85);
      applySubtitlePosition(0.5, defaultY);
    }

    // Toggle visual visibility based on burn-in checkbox
    const burnInEl = document.getElementById('check-burn-in');
    const isBurnIn = burnInEl ? burnInEl.checked : (projectStyle.burn_in !== false);
    if (isBurnIn) {
      subtitleOverlay.classList.remove('burn-in-disabled');
    } else {
      subtitleOverlay.classList.add('burn-in-disabled');
    }
  }

  // Clear frame cache and re-render current frame immediately!
  _subCacheSegId = null;
  _subCacheChunkIdx = -1;
  _subCacheActiveWordIndex = -1;
  _subCacheCustomText = null;

  if (videoPlayer) {
    renderActiveSubtitles(videoPlayer.currentTime * 1000);
  }
}

function getActiveCropMode() {
  const activeClip = getActiveClip();
  if (activeClip && activeClip.crop_mode) return activeClip.crop_mode;
  if (state.currentProject && state.currentProject.settings && state.currentProject.settings.crop_mode) {
    return state.currentProject.settings.crop_mode;
  }
  return 'crop'; // default: crop & pan
}

function setActiveCropMode(mode) {
  const chosen = (mode === 'fit') ? 'fit' : 'crop';
  if (state.currentProject && state.currentProject.settings) {
    state.currentProject.settings.crop_mode = chosen;
    const activeClip = getActiveClip();
    if (activeClip) activeClip.crop_mode = chosen;
    if (state.currentProject.clips) {
      state.currentProject.clips.forEach(c => {
        c.crop_mode = chosen;
      });
    }
  }

  // Update button active states
  const btnCrop = document.getElementById('btn-mode-crop');
  const btnFit = document.getElementById('btn-mode-fit');
  if (btnCrop) btnCrop.classList.toggle('active', chosen === 'crop');
  if (btnFit) btnFit.classList.toggle('active', chosen === 'fit');

  updateCropOverlay();
  debouncedSaveProject();
}

function setCropPercent(val) {
  const clamped = Math.max(0.0, Math.min(1.0, parseFloat(val) || 0.0));
  if (state.currentProject && state.currentProject.settings) {
    state.currentProject.settings.crop_x_percent = clamped;
    const activeClip = getActiveClip();
    if (activeClip) activeClip.crop_x_percent = clamped;
  }
  if (cropSlider) cropSlider.value = Math.round(clamped * 100);
  if (cropValLabel) {
    cropValLabel.textContent = `${Math.round(clamped * 100)}% (${clamped === 0.5 ? 'Center' : (clamped < 0.5 ? 'Left' : 'Right')})`;
  }
  updateCropOverlay();
}

function updateSourceAspectRatioLabel() {
  const btnSource = document.getElementById('btn-aspect-source');
  if (!btnSource || !state.currentProject || !state.currentProject.source_media) return;
  const w = state.currentProject.source_media.width;
  const h = state.currentProject.source_media.height;
  if (!w || !h) return;

  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(w, h);
  const aspectText = `${Math.round(w / d)}:${Math.round(h / d)}`;
  if (aspectText === '16:9' || aspectText === '9:16' || aspectText === '1:1' || aspectText === '4:3') {
    btnSource.textContent = `🎞 Actual (${aspectText})`;
  } else {
    btnSource.textContent = `🎞 Actual (${(w / h).toFixed(2)}:1)`;
  }
}

function updateCropOverlay() {
  const viewport = document.getElementById('video-viewport');
  const overlay = cropOverlay;
  const badge = document.getElementById('crop-badge');
  const fitBadge = document.getElementById('fit-mode-badge');
  const sliderInner = document.getElementById('crop-slider-inner');
  const fitInfoInner = document.getElementById('fit-info-inner');
  if (!viewport || !overlay) return;

  const ratio = state.currentProject ? state.currentProject.settings.aspect_ratio : '9:16';
  const cropMode = getActiveCropMode();

  // Reset viewport classes
  viewport.classList.remove('mode-crop', 'mode-fit', 'ratio-9-16', 'ratio-16-9', 'ratio-1-1', 'ratio-source');
  viewport.classList.add(`mode-${cropMode}`);

  const ratioClass = (ratio || '9:16').replace(':', '-');
  viewport.classList.add(`ratio-${ratioClass}`);

  // Sync framing button states
  const btnCrop = document.getElementById('btn-mode-crop');
  const btnFit = document.getElementById('btn-mode-fit');
  if (btnCrop) btnCrop.classList.toggle('active', cropMode === 'crop');
  if (btnFit) btnFit.classList.toggle('active', cropMode === 'fit');

  // Sync aspect ratio buttons
  document.querySelectorAll('.aspect-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-ratio') === ratio);
  });

  // FIT TO SCREEN MODE (Image 2 style letterboxing)
  if (cropMode === 'fit') {
    overlay.style.display = 'none';
    if (sliderInner) sliderInner.style.display = 'none';
    if (fitInfoInner) fitInfoInner.style.display = 'flex';

    if (fitBadge) {
      fitBadge.style.display = 'flex';
      const labelText = (ratio === '9:16') ? '📱 9:16' : ((ratio === '1:1') ? '⬛ 1:1' : ((ratio === '16:9') ? '💻 16:9' : '🎞 Actual'));
      fitBadge.innerHTML = `<span>${labelText}</span>`;
    }
    return;
  }

  // CROP & PAN MODE (Image 1 style)
  if (fitBadge) fitBadge.style.display = 'none';
  if (sliderInner) sliderInner.style.display = 'flex';
  if (fitInfoInner) fitInfoInner.style.display = 'none';

  if (ratio === '16:9' || ratio === 'source') {
    overlay.style.display = 'none';
    return;
  }

  overlay.style.display = 'flex';
  const vpWidth = viewport.clientWidth;
  const vpHeight = viewport.clientHeight;

  let targetCropWidth = vpHeight * (9.0 / 16.0);
  if (ratio === '1:1') {
    targetCropWidth = vpHeight;
    badge.textContent = '1:1 SQUARE';
  } else if (ratio === '4:5') {
    targetCropWidth = vpHeight * (4.0 / 5.0);
    badge.textContent = '4:5 PORTRAIT';
  } else {
    badge.textContent = '9:16 VERTICAL';
  }

  overlay.style.width = `${targetCropWidth}px`;
  const maxLeft = Math.max(0, vpWidth - targetCropWidth);
  const cropPercent = (state.currentProject ? state.currentProject.settings.crop_x_percent : 0.5) || 0.5;
  overlay.style.left = `${maxLeft * cropPercent}px`;
}

window.addEventListener('resize', updateCropOverlay);

async function togglePlayPause() {
  if (!videoPlayer) return;
  const activeClip = getActiveClip();

  // If the player is in an unready or error state, reload the video source
  if (videoPlayer.error || !videoPlayer.src || videoPlayer.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
    if (state.currentProject && state.currentProject.source_media) {
      const localUrl = toLocalVideoUrl(state.currentProject.source_media.file_path);
      videoPlayer.src = localUrl;
      videoPlayer.load();
    }
  }

  if (videoPlayer.paused) {
    if (activeClip) {
      const curMs = videoPlayer.currentTime * 1000;
      // If playhead is before active clip start or at/past clip end, seek to clip start first
      if (curMs < activeClip.start_ms - 150 || curMs >= activeClip.end_ms - 50) {
        try {
          videoPlayer.currentTime = activeClip.start_ms / 1000.0;
        } catch (err) {
          console.warn('[VideoPlayer] Seek to start failed:', err);
        }
        handleVideoTimeUpdate();
      }
    }

    try {
      await videoPlayer.play();
    } catch (err) {
      console.warn('[VideoPlayer] Play interrupted or blocked:', err);
      // If play was aborted due to seeking in progress, wait for 'seeked' / 'canplay' and resume
      if (err.name === 'AbortError') {
        const resumeOnce = async () => {
          videoPlayer.removeEventListener('seeked', resumeOnce);
          videoPlayer.removeEventListener('canplay', resumeOnce);
          try {
            await videoPlayer.play();
          } catch (retryErr) {
            console.warn('[VideoPlayer] Play retry failed:', retryErr);
          }
        };
        videoPlayer.addEventListener('seeked', resumeOnce, { once: true });
        videoPlayer.addEventListener('canplay', resumeOnce, { once: true });
      } else if (err.name === 'NotAllowedError') {
        // Fallback for user gesture restriction: play muted then unmute
        try {
          videoPlayer.muted = true;
          await videoPlayer.play();
          videoPlayer.muted = false;
        } catch (muteErr) {
          console.warn('[VideoPlayer] Muted play fallback failed:', muteErr);
        }
      }
    }
  } else {
    videoPlayer.pause();
  }
}

// ==================== EXPORT OPERATIONS ====================
function getEffectiveExportSettings() {
  if (!state.currentProject) return {};
  const s = JSON.parse(JSON.stringify(state.currentProject.settings || {}));

  const deckBurnIn = document.getElementById('check-burn-in');
  const settingsBurnIn = document.getElementById('settings-check-burn-in');
  const isBurnIn = deckBurnIn ? deckBurnIn.checked : (settingsBurnIn ? settingsBurnIn.checked : (s.subtitle_style?.burn_in ?? true));

  const deckBurnInTitle = document.getElementById('check-burn-in-title');
  const settingsBurnInTitle = document.getElementById('settings-check-burn-in-title');
  const isBurnInTitle = deckBurnInTitle ? deckBurnInTitle.checked : (settingsBurnInTitle ? settingsBurnInTitle.checked : (s.burn_in_title ?? true));
  s.burn_in_title = isBurnInTitle;
  if (state.currentProject && state.currentProject.settings) {
    state.currentProject.settings.burn_in_title = isBurnInTitle;
  }

  const deckSrt = document.getElementById('check-export-srt');
  const settingsSrt = document.getElementById('settings-check-export-srt');
  const isExportSrt = deckSrt ? deckSrt.checked : (settingsSrt ? settingsSrt.checked : (s.subtitle_style?.export_srt ?? true));

  const deckPreset = document.getElementById('preset-select')?.value;
  const settingsPreset = document.getElementById('settings-preset-select')?.value;
  const presetKey = deckPreset || settingsPreset || s.subtitle_style?.preset || 'tiktok_pop';

  const deckSize = parseInt(document.getElementById('subtitle-size-select')?.value, 10);
  const settingsSize = parseInt(document.getElementById('settings-subtitle-size')?.value, 10);
  const fontSize = deckSize || settingsSize || s.subtitle_style?.font_size || 28;

  const presetObj = (state.presets && state.presets[presetKey]) ? state.presets[presetKey] : {};

  s.subtitle_style = {
    preset: presetKey,
    burn_in: isBurnIn,
    export_srt: isExportSrt,
    font_size: fontSize,
    font_family: presetObj.font_family || s.subtitle_style?.font_family || 'Arial',
    primary_color: presetObj.primary_color || s.subtitle_style?.primary_color || '#FFFFFF',
    highlight_color: presetObj.highlight_color || s.subtitle_style?.highlight_color || '#FFE600',
    stroke_color: presetObj.stroke_color || s.subtitle_style?.stroke_color || '#000000',
    stroke_width: presetObj.stroke_width ?? s.subtitle_style?.stroke_width ?? 4,
    position: presetObj.position || s.subtitle_style?.position || 'bottom',
    margin_bottom: presetObj.margin_bottom ?? s.subtitle_style?.margin_bottom ?? 80,
    karaoke_effect: presetObj.karaoke_effect ?? s.subtitle_style?.karaoke_effect ?? true,
    pos_x_percent: state.currentProject?.settings?.subtitle_style?.pos_x_percent ?? null,
    pos_y_percent: state.currentProject?.settings?.subtitle_style?.pos_y_percent ?? null
  };

  s.crop_mode = getActiveCropMode();
  s.aspect_ratio = state.currentProject.settings.aspect_ratio || '9:16';
  s.crop_x_percent = (state.currentProject.settings.crop_x_percent !== undefined) ? state.currentProject.settings.crop_x_percent : 0.5;
  state.currentProject.settings.crop_mode = s.crop_mode;
  state.currentProject.settings.subtitle_style = Object.assign({}, s.subtitle_style);
  return s;
}

async function exportSingleClip(clip) {
  if (!state.currentProject) return;
  if (state.isExporting) {
    showToast('Another export is already in progress, please wait...', 'warning');
    return;
  }
  state.isExporting = true;
  updateBottomBar({
    title: `Exporting "${clip.title}"`,
    detail: 'Initializing video encoding & subtitles...',
    percent: 5,
    status: 'busy',
    showCancel: true
  });

  const exportPollTimer = setInterval(async () => {
    try {
      if (!state.isExporting) return;
      const statusRes = await window.api.getExportStatus();
      if (statusRes && statusRes.status === 'exporting' && statusRes.percent !== undefined) {
        updateBottomBar({
          title: `Exporting "${clip.title}"`,
          detail: statusRes.message || 'Rendering vertical video and captions...',
          percent: Math.round(statusRes.percent),
          status: 'busy',
          showCancel: true
        });
      }
    } catch (e) {}
  }, 400);

  try {
    const activeSettings = getEffectiveExportSettings();
    const res = await window.api.exportClip({
      source_media: state.currentProject.source_media,
      clip: clip,
      transcript: state.currentTranscript,
      settings: activeSettings,
      output_dir: state.exportDir
    });

    if (res && (res.cancelled || res.status === 'cancelled')) {
      showToast('Export was cancelled.', 'warning');
      updateBottomBar({
        title: 'Export Cancelled',
        detail: 'Export stopped by user',
        percent: 0,
        status: 'online',
        showCancel: false
      });
      return;
    }

    clip.export_status = 'completed';
    clip.exported_file_path = res.exported_file_path;
    renderClipsDeck();

    recordExportInHistory({
      clipTitle: clip.title,
      projectName: state.currentProject.name,
      filePath: res.exported_file_path,
      durationSec: (clip.end_ms - clip.start_ms) / 1000.0,
      timestamp: new Date().toISOString()
    });

    updateBottomBar({
      title: 'Export Complete ✓',
      detail: `Saved to ${res.exported_file_path}`,
      percent: 100,
      status: 'online',
      showCancel: false
    });
    showToast(`Clip exported successfully! Saved to ${res.exported_file_path}`, 'success', 6000);

  } catch (err) {
    const isCancel = err.message && err.message.toLowerCase().includes('cancel');
    if (isCancel) {
      showToast('Export was cancelled.', 'warning');
      updateBottomBar({
        title: 'Export Cancelled',
        detail: 'Export stopped by user',
        percent: 0,
        status: 'online',
        showCancel: false
      });
    } else {
      log('error', `Export failed: ${err.message}`);
      showToast(`Export failed: ${err.message}`, 'error');
      updateBottomBar({ title: 'Export Failed', detail: err.message, status: 'error', showCancel: false });
    }
  } finally {
    clearInterval(exportPollTimer);
    state.isExporting = false;
    if (btnGlobalCancel) {
      btnGlobalCancel.disabled = false;
      btnGlobalCancel.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> <span>Cancel</span>`;
      btnGlobalCancel.style.display = 'none';
    }
  }
}

async function handleExportAllAcceptedClips() {
  if (!state.currentProject) return;
  if (state.isExporting) {
    showToast('Export is already in progress, please wait...', 'warning');
    return;
  }
  const accepted = state.currentProject.clips.filter(c => c.status === 'accepted' || c.status === 'edited');

  if (accepted.length === 0) {
    showToast('No accepted clips found. Check the box on clips to select.', 'warning');
    return;
  }

  state.isExporting = true;
  btnGlobalExport.disabled = true;
  let wasCancelled = false;

  try {
    for (let i = 0; i < accepted.length; i++) {
      const clip = accepted[i];
      const pct = Math.round(((i) / accepted.length) * 100);
      updateBottomBar({
        title: `Exporting Clip ${i + 1} of ${accepted.length}`,
        detail: `"${clip.title}"`,
        percent: pct,
        status: 'busy',
        showCancel: true
      });

      const clipPollTimer = setInterval(async () => {
        try {
          if (!state.isExporting) return;
          const statusRes = await window.api.getExportStatus();
          if (statusRes && statusRes.status === 'exporting' && statusRes.percent !== undefined) {
            const clipPct = statusRes.percent / 100.0;
            const overallPct = Math.round(((i + clipPct) / accepted.length) * 100);
            updateBottomBar({
              title: `Exporting Clip ${i + 1} of ${accepted.length}`,
              detail: statusRes.message || `"${clip.title}"`,
              percent: overallPct,
              status: 'busy',
              showCancel: true
            });
          }
        } catch (e) {}
      }, 400);

      try {
        const batchSettings = getEffectiveExportSettings();
        const res = await window.api.exportClip({
          source_media: state.currentProject.source_media,
          clip: clip,
          transcript: state.currentTranscript,
          settings: batchSettings,
          output_dir: state.exportDir
        });

        if (res && (res.cancelled || res.status === 'cancelled')) {
          wasCancelled = true;
          break;
        }

        clip.export_status = 'completed';
        clip.exported_file_path = res.exported_file_path;
        renderClipsDeck();

        recordExportInHistory({
          clipTitle: clip.title,
          projectName: state.currentProject.name,
          filePath: res.exported_file_path,
          durationSec: (clip.end_ms - clip.start_ms) / 1000.0,
          timestamp: new Date().toISOString()
        });

      } catch (err) {
        if (err.message && err.message.toLowerCase().includes('cancel')) {
          wasCancelled = true;
          break;
        }
        log('error', `Batch export failed on clip ${clip.id}: ${err.message}`);
      } finally {
        clearInterval(clipPollTimer);
      }
    }

    if (wasCancelled) {
      showToast('Batch export was cancelled.', 'warning');
      updateBottomBar({
        title: 'Batch Export Cancelled',
        detail: 'Export stopped by user',
        percent: 0,
        status: 'online',
        showCancel: false
      });
    } else {
      updateBottomBar({
        title: 'Batch Export Completed! 🎉',
        detail: `All clips saved in ${state.exportDir}`,
        percent: 100,
        status: 'online',
        showCancel: false
      });
      showToast(`Batch export completed! All clips saved in ${state.exportDir}`, 'success', 8000);
    }

  } finally {
    state.isExporting = false;
    btnGlobalExport.disabled = false;
    if (btnGlobalCancel) {
      btnGlobalCancel.disabled = false;
      btnGlobalCancel.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> <span>Cancel</span>`;
      btnGlobalCancel.style.display = 'none';
    }
  }
}

async function handleChangeExportDir() {
  const dir = await window.api.selectOutputDirectory();
  if (dir) {
    state.exportDir = dir;
    const el1 = document.getElementById('export-path-label');
    if (el1) el1.textContent = dir;
    const el2 = document.getElementById('display-storage-export-dir');
    if (el2) el2.textContent = dir;
    showToast(`Export destination set to: ${dir}`, 'success');

    try {
      const raw = localStorage.getItem('clipxton_preferences');
      const prefs = raw ? JSON.parse(raw) : {};
      prefs.export_dir = dir;
      localStorage.setItem('clipxton_preferences', JSON.stringify(prefs));
    } catch (e) {}
  }
}

function handleResetExportDir() {
  state.exportDir = 'exports/';
  const el1 = document.getElementById('export-path-label');
  if (el1) el1.textContent = 'exports/';
  const el2 = document.getElementById('display-storage-export-dir');
  if (el2) el2.textContent = 'exports/';
  showToast('Reset export destination to default: exports/', 'info');

  try {
    const raw = localStorage.getItem('clipxton_preferences');
    const prefs = raw ? JSON.parse(raw) : {};
    prefs.export_dir = 'exports/';
    localStorage.setItem('clipxton_preferences', JSON.stringify(prefs));
  } catch (e) {}
}

// ==================== HISTORY RECORDER ====================
function recordExportInHistory(item) {
  try {
    const raw = localStorage.getItem('clipxton_history');
    const hist = raw ? JSON.parse(raw) : [];
    hist.unshift(item);
    localStorage.setItem('clipxton_history', JSON.stringify(hist.slice(0, 50)));
  } catch (err) {
    console.warn('History storage error:', err);
  }
}

function renderHistoryPage() {
  const container = document.getElementById('history-list-container');
  if (!container) return;

  try {
    const raw = localStorage.getItem('clipxton_history');
    const hist = raw ? JSON.parse(raw) : [];

    if (hist.length === 0) {
      container.innerHTML = `<div class="empty-recent-state"><p>No exports recorded yet. Clips exported to disk will appear here.</p></div>`;
      return;
    }

    container.innerHTML = hist.map(h => {
      const dateStr = new Date(h.timestamp).toLocaleString();
      return `
        <div class="history-item-row">
          <div>
            <strong>${h.clipTitle}</strong>
            <span style="font-size: 11px; color: var(--text-dim); margin-left: 8px;">(${h.projectName})</span>
            <div style="font-size: 11px; color: var(--text-dim); margin-top: 2px;">
              ${h.filePath} • ${h.durationSec.toFixed(1)}s • ${dateStr}
            </div>
          </div>
          <button class="btn btn-sm btn-outline btn-open-hist-dir" data-path="${h.filePath}">Open Folder ↗</button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.btn-open-hist-dir').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = btn.getAttribute('data-path');
        window.api.openFolder(p);
      });
    });

  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger)">Failed to load history</p>`;
  }
}

// ==================== PROJECTS LIST & PAGE ====================
async function loadRecentProjectsList() {
  try {
    const res = await window.api.listProjects();
    const projects = res.projects || [];
    state.projectsList = projects;

    const container = document.getElementById('home-recent-projects-list');
    if (!container) return;

    if (projects.length === 0) {
      container.innerHTML = `<div class="empty-recent-state"><p>No recent projects yet. Import a video to begin!</p></div>`;
      return;
    }

    const recents = projects.slice(0, 4);
    container.innerHTML = recents.map(p => `
      <div class="recent-project-item" data-id="${p.project_id}">
        <div class="recent-thumb-box">
          <span class="recent-thumb-duration">${p.clip_count || 0} clips</span>
        </div>
        <div class="recent-item-meta">
          <strong class="recent-item-title">${p.name}</strong>
          <span class="recent-item-sub">${p.media_exists ? '✓ Ready' : '⚠️ Missing file'}</span>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.recent-project-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-id');
        loadProjectById(id);
      });
    });

  } catch (err) {
    console.warn('Failed to load recent projects:', err);
  }
}

async function renderProjectsPage() {
  try {
    const res = await window.api.listProjects();
    const projects = res.projects || [];
    state.projectsList = projects;
    renderProjectsCards(projects);
  } catch (err) {
    log('error', `Failed to load projects: ${err.message}`);
  }
}

function renderProjectsCards(projects) {
  const grid = document.getElementById('projects-full-grid');
  if (!grid) return;

  if (projects.length === 0) {
    grid.innerHTML = `<div class="empty-recent-state" style="grid-column: 1/-1;"><p>No projects found. Click "+ New Project" to create one.</p></div>`;
    return;
  }

  grid.innerHTML = projects.map(p => {
    const filename = p.source_video_path ? p.source_video_path.split(/[\\/]/).pop() : '';
    const safeName = (p.name || 'Untitled').replace(/"/g, '&quot;');
    const safeFile = filename.replace(/"/g, '&quot;');
    return `
    <div class="project-card-item" data-id="${p.project_id}">
      <div class="project-card-thumb">
        <span class="project-card-badge">${p.clip_count || 0} Clips</span>
      </div>
      <div class="project-card-info">
        <strong class="project-card-title" title="${safeName}">${p.name}</strong>
        <div class="project-card-meta">
          <span class="project-media-status">${p.media_exists ? '✓ Media Found' : '⚠️ Missing File'}</span>
          <span class="project-filename" title="${safeFile}">${filename}</span>
        </div>
      </div>
      <div class="project-card-actions">
        ${!p.media_exists ? `<button class="btn btn-xs btn-outline btn-relink-proj" data-id="${p.project_id}">Relink</button>` : ''}
        <button class="btn btn-sm btn-primary btn-load-proj" data-id="${p.project_id}">Open Project</button>
      </div>
    </div>
  `;
  }).join('');

  grid.querySelectorAll('.btn-load-proj').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      loadProjectById(id);
    });
  });

  grid.querySelectorAll('.btn-relink-proj').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      const newPath = await window.api.openVideoFile();
      if (newPath) {
        await window.api.relinkMedia(id, newPath);
        showToast('Project media relinked!', 'success');
        renderProjectsPage();
      }
    });
  });
}

async function loadProjectById(id) {
  try {
    updateBottomBar({ title: 'Loading Project...', detail: id, status: 'busy' });
    const loaded = await window.api.loadProject(id);
    state.currentProject = loaded.manifest;
    state.currentTranscript = loaded.transcript;

    document.getElementById('active-project-name').textContent = state.currentProject.name;

    if (state.currentProject.source_media && state.currentProject.source_media.file_path) {
      const meta = state.currentProject.source_media;
      document.getElementById('gen-video-title').textContent = meta.file_name;
      document.getElementById('gen-video-duration-pill').textContent = formatShortTime(meta.duration_ms);
      const sizeMb = (meta.file_size_bytes / (1024 * 1024)).toFixed(1);
      document.getElementById('gen-video-specs').textContent = `${sizeMb} MB • ${formatShortTime(meta.duration_ms)} • ${meta.width}x${meta.height}`;
      document.getElementById('video-specs-label').textContent = `${meta.width}x${meta.height} | ${meta.fps}fps | ${meta.video_codec.toUpperCase()}`;

      const localUrl = toLocalVideoUrl(meta.file_path);
      videoPlayer.src = localUrl;
      if (thumbPreviewPlayer) thumbPreviewPlayer.src = localUrl;
    }

    if (state.currentTranscript && state.currentTranscript.segments && state.currentTranscript.segments.length > 0) {
      renderTranscriptBox(state.currentTranscript);
      await fetchAndDisplayChunk(0);
    } else {
      resetTranscriptBoxToPrompt();
    }

    renderClipsDeck();
    switchView('view-generator');

    if (state.currentProject.clips && state.currentProject.clips.length > 0) {
      setGeneratorStep(2);
      selectClip(state.currentProject.clips[0].id);
    } else {
      setGeneratorStep(1);
    }

    if (state.currentProject && state.currentProject.settings) {
      const subStyle = state.currentProject.settings.subtitle_style || {};
      const presetKey = subStyle.preset || 'tiktok_pop';
      const deckPreset = document.getElementById('preset-select');
      const settingsPreset = document.getElementById('settings-preset-select');
      if (deckPreset) deckPreset.value = presetKey;
      if (settingsPreset) settingsPreset.value = presetKey;

      const fontSize = subStyle.font_size || 28;
      const deckSize = document.getElementById('subtitle-size-select');
      const settingsSize = document.getElementById('settings-subtitle-size');
      if (deckSize) deckSize.value = String(fontSize);
      if (settingsSize) settingsSize.value = String(fontSize);

      const isBurnIn = subStyle.burn_in !== false;
      const deckBurnIn = document.getElementById('check-burn-in');
      const settingsBurnIn = document.getElementById('settings-check-burn-in');
      if (deckBurnIn) deckBurnIn.checked = isBurnIn;
      if (settingsBurnIn) settingsBurnIn.checked = isBurnIn;

      const isSrt = Boolean(subStyle.export_srt);
      const deckSrt = document.getElementById('check-export-srt');
      const settingsSrt = document.getElementById('settings-check-export-srt');
      if (deckSrt) deckSrt.checked = isSrt;
      if (settingsSrt) settingsSrt.checked = isSrt;

      applySubtitlePresetStyle();
    }

    updateBottomBar({ title: 'Project Loaded', detail: state.currentProject.name, status: 'online' });
    showToast(`Loaded project: ${state.currentProject.name}`, 'success');

  } catch (err) {
    log('error', `Failed to load project: ${err.message}`);
    showToast(`Failed to load project: ${err.message}`, 'error');
  }
}

// Debounced Project Save
let saveProjectTimer = null;
function debouncedSaveProject() {
  if (saveProjectTimer) clearTimeout(saveProjectTimer);
  saveProjectTimer = setTimeout(() => {
    if (state.currentProject) {
      window.api.saveProject(state.currentProject, state.currentTranscript);
    }
  }, 400);
}

// ==================== TOOLS & SETUP MANAGER ====================
let currentToolsData = null;
let easySetupInterval = null;
let ffmpegInstallInterval = null;
let modelDownloadInterval = null;

async function refreshToolsStatus() {
  try {
    const res = await window.api.getToolsStatus();
    if (!res || !res.tools) return;
    const tools = res.tools;
    currentToolsData = tools;

    const ffPathEl = document.getElementById('display-ffmpeg-dir');
    const activeFfDir = (tools.ffmpeg && (tools.ffmpeg.directory || tools.ffmpeg.configured_dir)) || 'Not configured (using system PATH)';
    if (ffPathEl) ffPathEl.textContent = activeFfDir;

    const whPathEl = document.getElementById('display-whisper-dir');
    const activeWhDir = (tools.whisper && tools.whisper.storage_dir) || 'Default Hugging Face Cache';
    if (whPathEl) whPathEl.textContent = activeWhDir;

    const storageExportEl = document.getElementById('display-storage-export-dir');
    if (storageExportEl) storageExportEl.textContent = state.exportDir || 'exports/';

    const ffTag = document.getElementById('ffmpeg-storage-status-tag');
    if (ffTag && tools.ffmpeg) {
      if (tools.ffmpeg.installed) {
        ffTag.textContent = 'Installed ✓';
        ffTag.style.background = 'rgba(16, 185, 129, 0.15)';
        ffTag.style.color = 'var(--success)';
      } else {
        ffTag.textContent = 'Missing ✕';
        ffTag.style.background = 'rgba(239, 68, 68, 0.15)';
        ffTag.style.color = 'var(--danger)';
      }
    }

    const whTag = document.getElementById('whisper-storage-status-tag');
    if (whTag && tools.whisper) {
      const installedCount = (tools.whisper.models || []).filter(m => m.installed).length;
      whTag.textContent = `${installedCount} Model${installedCount === 1 ? '' : 's'} Ready ✓`;
      whTag.style.background = 'rgba(99, 102, 241, 0.15)';
      whTag.style.color = '#a5b4fc';
    }

    const ffBadge = document.getElementById('ffmpeg-status-badge');
    const ffInfo = document.getElementById('ffmpeg-info-text');
    if (tools.ffmpeg.installed) {
      if (ffBadge) {
        ffBadge.textContent = 'Installed ✓';
        ffBadge.style.background = 'rgba(16, 185, 129, 0.15)';
        ffBadge.style.color = 'var(--success)';
      }
      if (ffInfo) {
        ffInfo.innerHTML = `<div>Version: ${tools.ffmpeg.version} • Probe: ${tools.ffmpeg.ffprobe_available ? 'Available ✓' : 'Missing ffprobe'}</div>`;
      }
    } else {
      if (ffBadge) {
        ffBadge.textContent = 'Missing ✕';
        ffBadge.style.background = 'rgba(239, 68, 68, 0.15)';
        ffBadge.style.color = 'var(--danger)';
      }
      if (ffInfo) {
        ffInfo.innerHTML = '<span style="color: var(--danger);">FFmpeg binaries not found. Click "Download & Install FFmpeg" or run One-Click Setup.</span>';
      }
    }

    const hasArc = !!(tools.intel_arc?.available || state.hasIntelArc);
    state.hasIntelArc = hasArc;

    const anyDownloading = tools.whisper?.models?.some(m => m.is_downloading) || !!state.activeDownloadingModel;

    const modelsListContainer = document.getElementById('whisper-models-list');
    if (tools.whisper && tools.whisper.models) {
      updateDownloadedWhisperModelsDropdown(tools.whisper.models);
      if (modelsListContainer) {
        modelsListContainer.innerHTML = tools.whisper.models.map(m => {
          const isDownloading = m.is_downloading || (state.activeDownloadingModel === m.id);
          const dlPct = Math.round(m.download_percent || state.activeDownloadPercent || 0);

          let badgeHtml = '';
          let buttonsHtml = '';

          if (isDownloading) {
            badgeHtml = `<span class="score-badge downloading" style="background: rgba(234, 179, 8, 0.15); color: #eab308; border: 1px solid rgba(234, 179, 8, 0.3);">⏳ Downloading (${dlPct}%)</span>`;
            buttonsHtml = `<button class="btn btn-xs btn-outline" disabled style="opacity: 0.65; cursor: not-allowed;">⏳ Downloading...</button>`;
          } else if (hasArc) {
            if (m.openvino_installed) {
              badgeHtml = `<span class="score-badge">Installed ✓</span> <span class="score-badge arc-badge" style="background: rgba(14, 165, 233, 0.15); color: #38bdf8; border: 1px solid rgba(14, 165, 233, 0.3);">⚡ Intel Arc GPU</span>`;
              buttonsHtml = `<button class="btn btn-xs btn-outline btn-dl-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''}>↺ Re-download</button>`;
            } else if (m.installed) {
              badgeHtml = `<span class="score-badge" style="background: rgba(148, 163, 184, 0.15); color: #94a3b8;">Installed (CPU only)</span>`;
              buttonsHtml = `
                <button class="btn btn-xs btn-primary btn-dl-arc" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} style="background: linear-gradient(135deg, #0ea5e9, #6366f1); border:none; margin-right: 6px; box-shadow: 0 2px 8px rgba(14,165,233,0.3);">⚡ Enable Intel Arc GPU</button>
                <button class="btn btn-xs btn-outline btn-dl-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''}>↺ Re-download</button>
              `;
            } else {
              badgeHtml = `<span style="font-size:10px; color:var(--text-dim);">~${m.size_mb} MB</span>`;
              buttonsHtml = `
                <button class="btn btn-xs btn-primary btn-dl-arc" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} style="background: linear-gradient(135deg, #0ea5e9, #6366f1); border:none; box-shadow: 0 2px 8px rgba(14,165,233,0.3);">⚡ Download for Intel Arc GPU</button>
              `;
            }
          } else {
            if (m.installed) {
              badgeHtml = `<span class="score-badge">Installed ✓</span>`;
              buttonsHtml = `<button class="btn btn-xs btn-outline btn-dl-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''}>↺ Re-download</button>`;
            } else {
              badgeHtml = `<span style="font-size:10px; color:var(--text-dim);">~${m.size_mb} MB</span>`;
              buttonsHtml = `<button class="btn btn-xs btn-primary btn-dl-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''}>⬇ Download</button>`;
            }
          }

          return `
            <div class="tool-model-item" id="tool-model-row-${m.id}">
              <div class="tool-model-title">
                <span>${m.name}</span>
                ${badgeHtml}
              </div>
              <div class="tool-model-desc">${m.description}</div>
              <div class="tool-model-actions" style="margin-top: 4px;">
                ${buttonsHtml}
              </div>
            </div>
          `;
        }).join('');

        modelsListContainer.querySelectorAll('.btn-dl-model').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const modelId = e.currentTarget.getAttribute('data-model');
            handleDownloadWhisperModel(modelId, false);
          });
        });

        modelsListContainer.querySelectorAll('.btn-dl-arc').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const modelId = e.currentTarget.getAttribute('data-model');
            handleDownloadWhisperModel(modelId, true);
          });
        });
      }
    }

  } catch (err) {
    log('error', `Failed to load tools status: ${err.message}`);
  }
}

function updateDownloadedWhisperModelsDropdown(models) {
  const select = document.getElementById('setting-whisper-model');
  const helpText = document.getElementById('whisper-model-help-text');
  if (!select) return;

  const currentVal = select.value || state.preferredWhisperModel || '';
  const installed = (models || []).filter(m => m.installed);

  select.innerHTML = '';

  if (installed.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '⚠️ No models downloaded yet (Go to "Installation & Tools" to download)';
    opt.disabled = true;
    opt.selected = true;
    select.appendChild(opt);
    if (helpText) {
      helpText.textContent = 'No local Whisper models downloaded. Please download at least one model in the "Installation & Tools" tab.';
      helpText.style.color = 'var(--warning)';
    }
    return;
  }

  if (helpText) {
    helpText.textContent = 'Showing only downloaded Whisper speech models. Download more in the "Installation & Tools" tab.';
    helpText.style.color = 'var(--text-dim)';
  }

  installed.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    const gpuTag = m.openvino_installed ? ' [Intel Arc GPU]' : '';
    opt.textContent = `${m.name} (${m.id}, ~${m.size_mb} MB)${gpuTag} ✓`;
    if (m.id === currentVal) {
      opt.selected = true;
    }
    select.appendChild(opt);
  });

  // If previous value wasn't in installed list, default to first installed model
  if (!installed.some(m => m.id === select.value)) {
    select.value = installed[0].id;
  }
}

async function handleRunEasySetup() {
  const btn = document.getElementById('btn-run-easy-setup');
  const progBox = document.getElementById('easy-setup-progress-box');
  const progMsg = document.getElementById('easy-setup-progress-msg');
  const progPct = document.getElementById('easy-setup-progress-pct');
  const progBar = document.getElementById('easy-setup-progress-bar');
  const modelSelect = document.getElementById('easy-setup-model-select');
  const modelSize = modelSelect ? modelSelect.value : 'base.en';

  if (btn) btn.disabled = true;
  if (progBox) progBox.style.display = 'flex';
  if (progBar) progBar.style.width = '5%';
  if (progPct) progPct.textContent = '5%';
  if (progMsg) progMsg.textContent = `Starting One-Click Setup (Model: ${modelSize})...`;

  updateBottomBar({
    title: 'One-Click Easy Setup',
    detail: `Installing FFmpeg and Whisper ${modelSize}...`,
    percent: 10,
    status: 'busy'
  });

  try {
    await window.api.runEasySetup({ model_size: modelSize });

    if (easySetupInterval) clearInterval(easySetupInterval);
    easySetupInterval = setInterval(async () => {
      try {
        const st = await window.api.getEasySetupStatus();
        if (!st) return;

        const pct = Math.round(st.percent || 0);
        if (progBar) progBar.style.width = `${pct}%`;
        if (progPct) progPct.textContent = `${pct}%`;
        if (progMsg) progMsg.textContent = st.message || 'Processing setup...';

        updateBottomBar({
          title: 'Easy Setup in Progress',
          detail: st.message || 'Configuring tools...',
          percent: pct,
          status: 'busy'
        });

        if (st.status === 'completed') {
          clearInterval(easySetupInterval);
          if (btn) btn.disabled = false;
          showToast('🎉 Easy Setup completed successfully! All tools are ready.', 'success', 6000);
          updateBottomBar({ title: 'Ready', detail: 'All tools installed and verified', percent: 100, status: 'online' });
          await refreshToolsStatus();
        } else if (st.status === 'error') {
          clearInterval(easySetupInterval);
          if (btn) btn.disabled = false;
          showToast(`Easy Setup failed: ${st.error || st.message}`, 'error');
          updateBottomBar({ title: 'Setup Failed', detail: st.error || st.message, status: 'error' });
        }
      } catch (e) {}
    }, 600);

  } catch (err) {
    if (btn) btn.disabled = false;
    showToast(`Setup error: ${err.message}`, 'error');
  }
}

async function handleInstallFFmpeg() {
  const btn = document.getElementById('btn-install-ffmpeg');
  const progBox = document.getElementById('ffmpeg-progress-box');
  const progMsg = document.getElementById('ffmpeg-progress-msg');
  const progPct = document.getElementById('ffmpeg-progress-pct');
  const progBar = document.getElementById('ffmpeg-progress-bar');

  if (btn) btn.disabled = true;
  if (progBox) progBox.style.display = 'flex';
  if (progBar) progBar.style.width = '5%';
  if (progPct) progPct.textContent = '5%';

  try {
    await window.api.downloadFFmpeg({});
    if (ffmpegInstallInterval) clearInterval(ffmpegInstallInterval);
    ffmpegInstallInterval = setInterval(async () => {
      try {
        const st = await window.api.getDownloadFFmpegStatus();
        if (!st) return;
        const pct = Math.round(st.percent || 0);
        if (progBar) progBar.style.width = `${pct}%`;
        if (progPct) progPct.textContent = `${pct}%`;
        if (progMsg) progMsg.textContent = st.message || 'Installing FFmpeg...';

        if (st.status === 'completed') {
          clearInterval(ffmpegInstallInterval);
          if (btn) btn.disabled = false;
          showToast('FFmpeg installed and verified successfully!', 'success');
          await refreshToolsStatus();
        } else if (st.status === 'error') {
          clearInterval(ffmpegInstallInterval);
          if (btn) btn.disabled = false;
          showToast(`FFmpeg install failed: ${st.error || st.message}`, 'error');
        }
      } catch (e) {}
    }, 600);
  } catch (err) {
    if (btn) btn.disabled = false;
    showToast(`Error: ${err.message}`, 'error');
  }
}

function updateModelRowToDownloading(modelId, pct) {
  const row = document.getElementById(`tool-model-row-${modelId}`) ||
              document.querySelector(`[data-model="${modelId}"]`)?.closest('.tool-model-item');
  if (row) {
    const titleRow = row.querySelector('.tool-model-title');
    if (titleRow) {
      let badge = titleRow.querySelector('.score-badge');
      if (!badge) {
        badge = document.createElement('span');
        titleRow.appendChild(badge);
      }
      badge.className = 'score-badge downloading';
      badge.style.background = 'rgba(234, 179, 8, 0.15)';
      badge.style.color = '#eab308';
      badge.style.border = '1px solid rgba(234, 179, 8, 0.3)';
      badge.textContent = `⏳ Downloading (${pct}%)`;
    }
    const btns = row.querySelectorAll('button');
    btns.forEach(b => {
      b.disabled = true;
      b.style.opacity = '0.65';
      b.style.cursor = 'not-allowed';
      b.textContent = '⏳ Downloading...';
    });
  }
  document.querySelectorAll('#whisper-models-list .btn-dl-model, #whisper-models-list .btn-dl-arc').forEach(btn => {
    if (btn.getAttribute('data-model') !== modelId) {
      btn.disabled = true;
      btn.style.opacity = '0.5';
    }
  });
}

async function handleDownloadWhisperModel(modelId, preferOpenVino = false) {
  const progBox = document.getElementById('model-progress-box');
  const progMsg = document.getElementById('model-progress-msg');
  const progPct = document.getElementById('model-progress-pct');
  const progBar = document.getElementById('model-progress-bar');

  state.activeDownloadingModel = modelId;
  state.activeDownloadPercent = 5;

  const isArc = preferOpenVino || (state.hasIntelArc && ['tiny.en', 'base.en', 'small.en', 'medium.en', 'large-v3'].includes(modelId));

  if (progBox) progBox.style.display = 'flex';
  if (progBar) progBar.style.width = '5%';
  if (progPct) progPct.textContent = '5%';
  if (progMsg) progMsg.textContent = isArc
    ? `Connecting to download OpenVINO Intel Arc model (${modelId})...`
    : `Connecting to download ${modelId}...`;

  showToast(isArc
    ? `Downloading OpenVINO Intel Arc model (${modelId})...`
    : `Downloading Whisper model (${modelId})...`,
    'info', 5000);

  updateModelRowToDownloading(modelId, 5);

  try {
    if (isArc) {
      await window.api.downloadOpenVinoModel({ model_id: modelId });
    } else {
      await window.api.downloadWhisperModel({ model_id: modelId });
    }

    if (modelDownloadInterval) clearInterval(modelDownloadInterval);
    modelDownloadInterval = setInterval(async () => {
      try {
        const st = isArc
          ? await window.api.getOpenVinoModelStatus()
          : await window.api.getDownloadModelStatus();

        if (!st) return;
        const pct = Math.round(st.percent || 0);
        state.activeDownloadPercent = pct;

        if (progBar) progBar.style.width = `${pct}%`;
        if (progPct) progPct.textContent = `${pct}%`;
        if (progMsg) progMsg.textContent = st.message || `Downloading ${modelId}...`;

        updateModelRowToDownloading(modelId, pct);

        if (st.status === 'completed') {
          clearInterval(modelDownloadInterval);
          state.activeDownloadingModel = null;
          state.activeDownloadPercent = 0;
          showToast(isArc
            ? `⚡ OpenVINO Intel Arc model ${modelId} installed and ready!`
            : `Model ${modelId} downloaded successfully!`,
            'success', 5000);
          await refreshToolsStatus();
        } else if (st.status === 'error') {
          clearInterval(modelDownloadInterval);
          state.activeDownloadingModel = null;
          state.activeDownloadPercent = 0;
          showToast(`Model download failed: ${st.error || st.message}`, 'error');
          await refreshToolsStatus();
        }
      } catch (e) {}
    }, 600);
  } catch (err) {
    state.activeDownloadingModel = null;
    state.activeDownloadPercent = 0;
    showToast(`Error starting model download: ${err.message}`, 'error');
    await refreshToolsStatus();
  }
}

async function handleBrowseFFmpegDir() {
  const dir = await window.api.selectDirectoryWithTitle('Select Folder for FFmpeg Binaries (ffmpeg.exe, ffprobe.exe)');
  if (dir) {
    const ffPathEl = document.getElementById('display-ffmpeg-dir');
    if (ffPathEl) ffPathEl.textContent = dir;
    showToast(`Configuring FFmpeg in: ${dir}...`, 'info');
    await window.api.setToolsPaths({ ffmpeg_dir: dir });
    showToast(`FFmpeg directory updated to: ${dir}`, 'success');
    await refreshToolsStatus();
  }
}

async function handleResetFFmpegDir() {
  await window.api.setToolsPaths({ ffmpeg_dir: '' });
  showToast('Reset FFmpeg to project default bin/ffmpeg', 'info');
  await refreshToolsStatus();
}

async function handleBrowseWhisperDir() {
  const dir = await window.api.selectDirectoryWithTitle('Select Storage Folder for Whisper Models');
  if (dir) {
    const whPathEl = document.getElementById('display-whisper-dir');
    if (whPathEl) whPathEl.textContent = dir;
    showToast(`Updating Whisper models storage to: ${dir}...`, 'info');
    await window.api.setToolsPaths({ whisper_models_dir: dir });
    showToast(`Whisper models storage updated to: ${dir}`, 'success');
    await refreshToolsStatus();
  }
}

async function handleResetWhisperDir() {
  await window.api.setToolsPaths({ whisper_models_dir: '' });
  showToast('Reset Whisper models to standard cache', 'info');
  await refreshToolsStatus();
}

async function handleOpenFFmpegFolder() {
  if (currentToolsData && currentToolsData.ffmpeg && currentToolsData.ffmpeg.directory) {
    window.api.openFolder(currentToolsData.ffmpeg.directory);
  } else {
    showToast('FFmpeg directory not configured.', 'warning');
  }
}

// ==================== STARTUP LICENSE ACTIVATION SCREEN ====================
function showStartupLicenseScreen(alertMessage = null, alertType = 'danger') {
  const overlay = document.getElementById('startup-license-overlay');
  if (!overlay) return;
  overlay.style.display = 'flex';

  const alertBox = document.getElementById('startup-license-alert');
  if (alertBox) {
    if (alertMessage) {
      alertBox.textContent = alertMessage;
      alertBox.className = 'startup-alert-box ' + alertType;
      alertBox.style.display = 'block';
    } else {
      alertBox.style.display = 'none';
    }
  }

  const devSpan = document.getElementById('startup-device-info');
  if (devSpan && state.license && state.license.deviceId) {
    devSpan.textContent = 'Device ID: ' + state.license.deviceId.substring(0, 16) + '...';
  }
}

function hideStartupLicenseScreen() {
  const overlay = document.getElementById('startup-license-overlay');
  if (overlay) {
    overlay.style.display = 'none';
  }
}

async function handleStartupActivate(e) {
  if (e) e.preventDefault();
  const input = document.getElementById('startup-key-input');
  const btn = document.getElementById('btn-startup-activate');
  const alertBox = document.getElementById('startup-license-alert');

  if (!input || !input.value.trim()) {
    if (alertBox) {
      alertBox.textContent = 'Please enter a valid Clipxton commercial license key.';
      alertBox.className = 'startup-alert-box danger';
      alertBox.style.display = 'block';
    }
    return;
  }

  const key = input.value.trim();
  const originalBtnText = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Activating Key...</span>';
  }
  if (alertBox) alertBox.style.display = 'none';

  try {
    const res = await window.api.activateOnlineKey(key);
    if (res && res.success) {
      showToast('License key activated successfully! All features unlocked. 🎉', 'success', 5000);
      hideStartupLicenseScreen();
      await loadAndRenderLicense();
    } else {
      const err = res ? (res.error || 'Server rejected key') : 'Server communication failed';
      if (alertBox) {
        alertBox.textContent = 'Activation Failed: ' + err;
        alertBox.className = 'startup-alert-box danger';
        alertBox.style.display = 'block';
      }
    }
  } catch (err) {
    if (alertBox) {
      alertBox.textContent = 'Activation Error: ' + err.message;
      alertBox.className = 'startup-alert-box danger';
      alertBox.style.display = 'block';
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalBtnText;
    }
  }
}

async function handleStartupImportFile() {
  const alertBox = document.getElementById('startup-license-alert');
  try {
    const res = await window.api.importLicenseFile();
    if (!res) return;
    if (res.success) {
      showToast('Offline license verified! All features unlocked. 🎉', 'success', 5000);
      hideStartupLicenseScreen();
      await loadAndRenderLicense();
    } else {
      if (alertBox) {
        alertBox.textContent = 'Offline License Error: ' + (res.error || 'Invalid signature or payload');
        alertBox.className = 'startup-alert-box danger';
        alertBox.style.display = 'block';
      }
    }
  } catch (err) {
    if (alertBox) {
      alertBox.textContent = 'Import Failed: ' + err.message;
      alertBox.className = 'startup-alert-box danger';
      alertBox.style.display = 'block';
    }
  }
}

async function handleStartupSubmitPaste() {
  const input = document.getElementById('startup-raw-license-input');
  const alertBox = document.getElementById('startup-license-alert');
  if (!input || !input.value.trim()) {
    if (alertBox) {
      alertBox.textContent = 'Please paste your offline license JSON first.';
      alertBox.className = 'startup-alert-box danger';
      alertBox.style.display = 'block';
    }
    return;
  }
  try {
    const res = await window.api.importLicense(input.value.trim());
    if (res.success) {
      showToast('Offline license activated! All features unlocked. 🎉', 'success', 5000);
      hideStartupLicenseScreen();
      await loadAndRenderLicense();
    } else {
      if (alertBox) {
        alertBox.textContent = 'Invalid Offline License: ' + (res.error || 'Signature check failed');
        alertBox.className = 'startup-alert-box danger';
        alertBox.style.display = 'block';
      }
    }
  } catch (err) {
    if (alertBox) {
      alertBox.textContent = 'Activation Failed: ' + err.message;
      alertBox.className = 'startup-alert-box danger';
      alertBox.style.display = 'block';
    }
  }
}

// ==================== HYBRID ONLINE + OFFLINE LICENSING CONTROLLER ====================
async function loadAndRenderLicense() {
  try {
    const license = await window.api.getLicenseStatus();
    state.license = license;

    const badge = document.getElementById('license-status-badge');
    const displayPlan = document.getElementById('license-display-plan');
    const displayType = document.getElementById('license-display-type');
    const displayLicensee = document.getElementById('license-display-licensee');
    const displayId = document.getElementById('license-display-id');
    const displayIssued = document.getElementById('license-display-issued');
    const displayExpires = document.getElementById('license-display-expires');
    const displayDeviceId = document.getElementById('license-display-device-id');
    const displayLastCheckin = document.getElementById('license-display-last-checkin');
    const displayGracePeriod = document.getElementById('license-display-grace-period');
    const displayRemaining = document.getElementById('license-display-remaining');
    const bannerText = document.getElementById('license-status-banner-text');
    const featuresContainer = document.getElementById('license-features-container');

    const btnValidateNow = document.getElementById('btn-validate-now');
    const btnDeactivateDevice = document.getElementById('btn-deactivate-device');
    const btnDeactivateOffline = document.getElementById('btn-deactivate-license');

    if (badge) {
      if (license.mode === 'online_key') {
        if (license.status === 'active' && license.isValid) {
          badge.textContent = 'ACTIVE (ONLINE)';
          badge.className = 'score-badge status-badge active';
        } else if (license.status === 'revoked') {
          badge.textContent = 'REVOKED';
          badge.className = 'score-badge status-badge revoked';
        } else if (license.status === 'expired') {
          badge.textContent = 'EXPIRED';
          badge.className = 'score-badge status-badge expired';
        } else {
          badge.textContent = (license.status || 'UNLICENSED').toUpperCase();
          badge.className = 'score-badge status-badge unlicensed';
        }
      } else if (license.mode === 'offline_file') {
        if (license.isValid) {
          badge.textContent = license.isPerpetual ? 'ACTIVE (PERPETUAL OFFLINE)' : 'ACTIVE (TRIAL)';
          badge.className = 'score-badge status-badge active';
        } else {
          badge.textContent = (license.status || 'INVALID').toUpperCase();
          badge.className = 'score-badge status-badge ' + (license.status || 'invalid');
        }
      } else {
        badge.textContent = 'UNLICENSED';
        badge.className = 'score-badge status-badge unlicensed';
      }
    }

    if (displayPlan) displayPlan.textContent = license.planDisplayName || 'Clipxton Free Community';
    if (displayType) {
      if (license.mode === 'online_key') {
        displayType.textContent = 'Online Key (' + (license.isPerpetual ? 'Perpetual' : 'Subscription') + ')';
      } else if (license.mode === 'offline_file') {
        displayType.textContent = 'Air-Gapped Offline File (' + (license.isPerpetual ? 'Perpetual' : 'Trial') + ')';
      } else {
        displayType.textContent = 'Free Community Tier';
      }
    }

    if (displayLicensee) displayLicensee.textContent = license.licenseeName || 'Unregistered User';
    if (displayId) displayId.textContent = license.licenseKey || license.licenseId || '—';
    if (displayIssued) displayIssued.textContent = license.issuedAt ? new Date(license.issuedAt).toLocaleDateString() : '—';
    if (displayExpires) displayExpires.textContent = license.expiresAt ? new Date(license.expiresAt).toLocaleDateString() : (license.isValid ? 'Never (Perpetual)' : '—');
    
    if (displayDeviceId) displayDeviceId.textContent = license.deviceId || '—';
    if (displayLastCheckin) {
      if (license.lastValidatedAt) {
        displayLastCheckin.textContent = new Date(license.lastValidatedAt).toLocaleString();
      } else if (license.mode === 'offline_file') {
        displayLastCheckin.textContent = 'Offline File (No check-in needed)';
      } else {
        displayLastCheckin.textContent = 'Never';
      }
    }

    if (displayRemaining) {
      if (license.isValid) {
        displayRemaining.textContent = license.daysRemaining !== null ? license.daysRemaining + ' day(s)' : 'Permanent';
      } else {
        displayRemaining.textContent = '—';
      }
    }

    // Banner message
    if (bannerText) {
      if (license.status === 'revoked') {
        bannerText.innerHTML = '<strong>License Revoked:</strong> This license key was revoked by the software administrator.';
      } else if (license.status === 'expired') {
        bannerText.innerHTML = '<strong>License Expired:</strong> Your commercial license has expired. Please enter a renewed key to continue.';
      } else if (license.mode === 'online_key' && license.isValid) {
        bannerText.innerHTML = '<strong>Online License Active:</strong> Device seat registered. All features unlocked.';
      } else if (license.mode === 'offline_file' && license.isValid) {
        bannerText.innerHTML = '<strong>Air-Gapped Offline License:</strong> Cryptographically verified using embedded Ed25519 public key. All features unlocked.';
      } else {
        bannerText.innerHTML = '<strong>Unlicensed:</strong> Please enter a commercial license key to unlock all features.';
      }
    }

    // Startup Gate Synchronization
    if (license.isValid) {
      hideStartupLicenseScreen();
    } else {
      let startupMsg = null;
      if (license.status === 'revoked') {
        startupMsg = 'Your license key was revoked by the software administrator. Please activate with a valid license.';
      } else if (license.status === 'expired') {
        startupMsg = 'Your commercial license has expired. Please enter a renewed key to continue.';
      }
      showStartupLicenseScreen(startupMsg, 'danger');
    }

    // Button visibility
    if (btnValidateNow) btnValidateNow.style.display = (license.mode === 'online_key') ? 'inline-block' : 'none';
    if (btnDeactivateDevice) btnDeactivateDevice.style.display = (license.mode === 'online_key' && license.isValid) ? 'inline-block' : 'none';
    if (btnDeactivateOffline) btnDeactivateOffline.style.display = (license.mode === 'offline_file' && license.isValid) ? 'inline-block' : 'none';

    // Features
    if (featuresContainer) {
      const allFeatureDefinitions = [
        { id: 'cloud_ai', label: 'Direct Cloud AI API (OpenAI/Claude/Gemini)' },
        { id: 'batch_export', label: 'One-Click Batch Multi-Clip Export' },
        { id: 'export_4k', label: 'Hardware 4K / Ultra-HD Rendering' },
        { id: 'all_subtitles', label: 'All 5 Animated Karaoke Presets' },
        { id: 'pro_audio', label: 'Pro Multi-Speaker Diarization' },
        { id: 'unlimited_projects', label: 'Unlimited Project Manifest Storage' }
      ];

      featuresContainer.innerHTML = '';
      allFeatureDefinitions.forEach(f => {
        const isEnabled = license.features && license.features.includes(f.id);
        const tag = document.createElement('div');
        tag.className = 'license-feature-tag' + (isEnabled ? '' : ' disabled');
        tag.textContent = (isEnabled ? '✓ ' : '✗ ') + f.label;
        featuresContainer.appendChild(tag);
      });
    }

    log('info', 'License updated: ' + license.plan + ' (' + license.status + ', mode: ' + license.mode + ')');
  } catch (err) {
    log('error', 'Failed to render license state: ' + err.message);
  }
}

async function handleActivateOnlineKey() {
  const input = document.getElementById('online-license-key-input');
  if (!input || !input.value.trim()) {
    showToast('Please enter your license key.', 'warning');
    return;
  }
  const key = input.value.trim();
  showToast('Connecting to licensing server...', 'info', 3000);
  try {
    const res = await window.api.activateOnlineKey(key);
    if (res && res.success) {
      showToast('License key activated successfully! 🎉', 'success', 5000);
      input.value = '';
      await loadAndRenderLicense();
    } else {
      showToast('Activation failed: ' + (res ? res.error : 'Server error'), 'error', 7000);
    }
  } catch (err) {
    showToast('Activation error: ' + err.message, 'error', 7000);
  }
}

async function handleValidateOnline() {
  showToast('Checking online license status...', 'info', 2000);
  try {
    const res = await window.api.validateOnlineLicense(true);
    if (res && res.success) {
      showToast('Online license validated successfully! ✓', 'success', 4000);
    } else {
      showToast('Validation issue: ' + (res ? (res.error || res.status) : 'Unknown'), 'error', 6000);
    }
    await loadAndRenderLicense();
  } catch (err) {
    showToast('Validation check failed: ' + err.message, 'error');
  }
}

async function handleDeactivateDevice() {
  const confirmed = confirm('Are you sure you want to deactivate Clipxton on this device?\nThis will release this machine seat on the licensing server.');
  if (!confirmed) return;

  try {
    const res = await window.api.deactivateDevice();
    if (res && res.success) {
      showToast('Device deactivated successfully.', 'info', 5000);
      await loadAndRenderLicense();
      showStartupLicenseScreen('Device deactivated. Please enter a license key to unlock the application.', 'info');
    } else {
      showToast('Deactivation failed: ' + (res ? res.error : 'Server error'), 'error');
    }
  } catch (err) {
    showToast('Error deactivating device: ' + err.message, 'error');
  }
}

async function handleImportLicenseFile() {
  try {
    const res = await window.api.importLicenseFile();
    if (!res) return;
    if (res.success) {
      showToast('Offline license file successfully verified and activated! 🎉', 'success', 5000);
      await loadAndRenderLicense();
    } else {
      showToast('License activation failed: ' + (res.error || 'Invalid license file'), 'error', 6000);
      await loadAndRenderLicense();
    }
  } catch (err) {
    showToast('Error importing license: ' + err.message, 'error');
  }
}

async function handleSubmitPastedLicense() {
  const input = document.getElementById('license-raw-input');
  if (!input || !input.value.trim()) {
    showToast('Please paste your license JSON first.', 'warning');
    return;
  }
  try {
    const res = await window.api.importLicense(input.value.trim());
    if (res.success) {
      showToast('Offline license verified and activated! 🎉', 'success', 5000);
      input.value = '';
      const pasteBox = document.getElementById('license-paste-box');
      if (pasteBox) pasteBox.style.display = 'none';
      await loadAndRenderLicense();
    } else {
      showToast('Invalid license: ' + (res.error || 'Signature check failed'), 'error', 6000);
    }
  } catch (err) {
    showToast('Failed to activate license: ' + err.message, 'error');
  }
}

async function handleDeactivateLicense() {
  const confirmed = confirm('Are you sure you want to deactivate your offline Clipxton license on this machine?\nThe application will revert to the Free Community plan.');
  if (!confirmed) return;

  try {
    const res = await window.api.deactivateLicense();
    if (res.success) {
      showToast('Offline license deactivated.', 'info');
      await loadAndRenderLicense();
      showStartupLicenseScreen('Offline license deactivated. Please enter a license key to unlock the application.', 'info');
    }
  } catch (err) {
    showToast('Failed to deactivate license: ' + err.message, 'error');
  }
}


// ==================== APPLICATION AUTO-UPDATER CONTROLLER ====================
let currentAppVersion = '1.0.4';

async function initUpdater() {
  const versionBadge = document.getElementById('app-version-badge');
  const statusTitle = document.getElementById('update-status-title');
  const btnCheck = document.getElementById('btn-check-updates');
  const btnDownload = document.getElementById('btn-download-update');
  const btnRestart = document.getElementById('btn-restart-update');

  try {
    if (window.api && window.api.getAppVersion) {
      currentAppVersion = await window.api.getAppVersion();
    }
  } catch (e) {}

  if (versionBadge) versionBadge.textContent = 'v' + currentAppVersion;
  if (statusTitle) statusTitle.textContent = 'Current Version: v' + currentAppVersion;

  if (btnCheck) {
    btnCheck.addEventListener('click', async () => {
      showToast('Checking for updates...', 'info', 3000);
      try {
        if (window.api && window.api.checkForUpdates) {
          const res = await window.api.checkForUpdates(true);
          if (res && res.error) {
            showToast('Update check notice: ' + res.error, 'warning', 5000);
          }
        }
      } catch (err) {
        showToast('Error checking for updates: ' + err.message, 'error', 5000);
      }
    });
  }

  if (btnDownload) {
    btnDownload.addEventListener('click', async () => {
      showToast('Starting update download...', 'info', 4000);
      try {
        if (window.api && window.api.downloadUpdate) {
          await window.api.downloadUpdate();
        }
      } catch (err) {
        showToast('Download error: ' + err.message, 'error', 5000);
      }
    });
  }

  if (btnRestart) {
    btnRestart.addEventListener('click', async () => {
      try {
        if (window.api && window.api.quitAndInstallUpdate) {
          await window.api.quitAndInstallUpdate();
        }
      } catch (err) {
        showToast('Restart error: ' + err.message, 'error', 5000);
      }
    });
  }

  // Listen for main process updater status changes
  if (window.api && window.api.onUpdateStatus) {
    window.api.onUpdateStatus((status) => {
      renderUpdateStatus(status);
    });

    if (window.api.getUpdateStatus) {
      window.api.getUpdateStatus().then(status => {
        if (status) renderUpdateStatus(status);
      }).catch(() => {});
    }
  }
}

function renderUpdateStatus(status) {
  if (!status) return;
  const statusTitle = document.getElementById('update-status-title');
  const statusDetail = document.getElementById('update-status-detail');
  const badgeStatus = document.getElementById('update-badge-status');
  const btnDownload = document.getElementById('btn-download-update');
  const btnRestart = document.getElementById('btn-restart-update');
  const progressContainer = document.getElementById('update-progress-container');
  const progressLabel = document.getElementById('update-progress-label');
  const progressPct = document.getElementById('update-progress-pct');
  const progressBar = document.getElementById('update-progress-bar');

  if (status.status === 'checking') {
    if (statusDetail) statusDetail.textContent = 'Checking for updates...';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'CHECKING';
      badgeStatus.className = 'score-badge status-badge unlicensed';
    }
  } else if (status.status === 'available') {
    if (statusTitle) statusTitle.textContent = 'Update Available: v' + status.availableVersion;
    if (statusDetail) statusDetail.textContent = status.isPortable ? 'Portable build: manual download available' : 'Ready to download update package';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'UPDATE AVAILABLE';
      badgeStatus.className = 'score-badge status-badge active';
    }
    if (btnDownload) btnDownload.style.display = status.isPortable ? 'none' : 'inline-block';
    if (btnRestart) btnRestart.style.display = 'none';
    if (progressContainer) progressContainer.style.display = 'none';
  } else if (status.status === 'downloading') {
    if (statusTitle) statusTitle.textContent = 'Downloading v' + (status.availableVersion || '');
    const pct = status.downloadProgress ? status.downloadProgress.percent : 0;
    const mbTrans = status.downloadProgress ? (status.downloadProgress.transferred / (1024 * 1024)).toFixed(1) : '0';
    const mbTotal = status.downloadProgress ? (status.downloadProgress.total / (1024 * 1024)).toFixed(1) : '0';
    if (statusDetail) statusDetail.textContent = `${mbTrans} MB / ${mbTotal} MB (${pct}%)`;
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'none';
    if (progressContainer) {
      progressContainer.style.display = 'block';
      if (progressPct) progressPct.textContent = pct + '%';
      if (progressBar) progressBar.style.width = pct + '%';
      if (progressLabel) progressLabel.textContent = `Downloading update (${pct}%)...`;
    }
  } else if (status.status === 'downloaded') {
    if (statusTitle) statusTitle.textContent = 'Update Ready: v' + status.availableVersion;
    if (statusDetail) statusDetail.textContent = 'Package verified with SHA-512 checksum. Ready to restart.';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'READY TO INSTALL';
      badgeStatus.className = 'score-badge status-badge active';
    }
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'inline-block';
    if (progressContainer) progressContainer.style.display = 'none';
  } else if (status.status === 'not-available') {
    if (statusTitle) statusTitle.textContent = 'Current Version: v' + currentAppVersion;
    if (statusDetail) statusDetail.textContent = 'Clipxton is up to date. Latest release installed.';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'UP TO DATE';
      badgeStatus.className = 'score-badge status-badge active';
    }
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'none';
    if (progressContainer) progressContainer.style.display = 'none';
  } else if (status.status === 'error') {
    if (statusDetail) statusDetail.textContent = status.error || 'Failed to check updates';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'CHECK FAILED';
      badgeStatus.className = 'score-badge status-badge revoked';
    }
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'none';
    if (progressContainer) progressContainer.style.display = 'none';
  }
}

// Start app
window.addEventListener('DOMContentLoaded', init);

// ==================== TOP PROJECT SELECTOR & DROPDOWN ====================
let projectDropdownState = {
  isPinnedOpen: false,
  isHoverOpen: false,
  closeTimeout: null
};

function setupProjectSelectorDropdown() {
  const wrapper = document.getElementById('project-selector-wrapper');
  const pillBtn = document.getElementById('dropdown-project-select');
  const menu = document.getElementById('project-dropdown-menu');
  const moreBtn = document.getElementById('btn-dropdown-more-projects');

  if (!wrapper || !pillBtn || !menu) return;

  function openMenu(pinned = false) {
    if (projectDropdownState.closeTimeout) {
      clearTimeout(projectDropdownState.closeTimeout);
      projectDropdownState.closeTimeout = null;
    }
    if (pinned) {
      projectDropdownState.isPinnedOpen = true;
    }
    pillBtn.classList.add('open');
    pillBtn.setAttribute('aria-expanded', 'true');
    menu.style.display = 'block';
    populateProjectDropdownList();
  }

  function closeMenu(immediate = false) {
    const doClose = () => {
      projectDropdownState.isPinnedOpen = false;
      projectDropdownState.isHoverOpen = false;
      pillBtn.classList.remove('open');
      pillBtn.setAttribute('aria-expanded', 'false');
      menu.style.display = 'none';
    };

    if (immediate) {
      doClose();
    } else {
      if (projectDropdownState.closeTimeout) clearTimeout(projectDropdownState.closeTimeout);
      projectDropdownState.closeTimeout = setTimeout(() => {
        if (!projectDropdownState.isPinnedOpen && !projectDropdownState.isHoverOpen) {
          doClose();
        }
      }, 150);
    }
  }

  // Hover Behavior:
  // "when hovering it will show as long as i hover over the option"
  wrapper.addEventListener('mouseenter', () => {
    projectDropdownState.isHoverOpen = true;
    openMenu(false);
  });

  wrapper.addEventListener('mouseleave', () => {
    projectDropdownState.isHoverOpen = false;
    if (!projectDropdownState.isPinnedOpen) {
      closeMenu(false);
    }
  });

  // Click Behavior:
  // "when clicked it will show untill i press something else or click the option again to close it."
  pillBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (projectDropdownState.isPinnedOpen) {
      // Clicked again to close
      closeMenu(true);
    } else {
      // Clicked to pin open
      openMenu(true);
    }
  });

  // Prevent clicks inside the dropdown menu from closing it prematurely
  menu.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  // Clicking outside closes it
  document.addEventListener('click', (e) => {
    if (!wrapper.contains(e.target)) {
      if (projectDropdownState.isPinnedOpen || projectDropdownState.isHoverOpen) {
        closeMenu(true);
      }
    }
  });

  // Escape key closes it
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenu(true);
    }
  });

  // "Clicking more will take me to the projects page."
  if (moreBtn) {
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenu(true);
      switchView('view-projects');
    });
  }
}

async function populateProjectDropdownList() {
  const listContainer = document.getElementById('project-dropdown-list');
  const countBadge = document.getElementById('project-dropdown-count');
  if (!listContainer) return;

  try {
    let projects = state.projectsList;
    if (!projects || projects.length === 0) {
      const res = await window.api.listProjects();
      projects = res.projects || [];
      state.projectsList = projects;
    }

    if (!projects || projects.length === 0) {
      listContainer.innerHTML = '<div class="project-dropdown-empty">No saved projects found</div>';
      if (countBadge) countBadge.textContent = '0 Projects';
      return;
    }

    // Previous 3 projects
    const previousThree = projects.slice(0, 3);
    if (countBadge) countBadge.textContent = `${previousThree.length} Recent`;

    const currentId = state.currentProject?.id || state.currentProject?.project_id;

    listContainer.innerHTML = previousThree.map(p => {
      const isCurrent = (p.project_id === currentId);
      const clipsCount = p.clip_count !== undefined ? `${p.clip_count} clips` : 'Ready';
      const dateStr = p.updated_at ? new Date(p.updated_at).toLocaleDateString() : '';
      const metaText = [clipsCount, dateStr].filter(Boolean).join(' • ');

      return `
        <div class="project-dropdown-item ${isCurrent ? 'active-current' : ''}" data-id="${p.project_id}" role="button" title="${p.name}">
          <div class="project-dropdown-thumb">🎬</div>
          <div class="project-dropdown-info">
            <span class="project-dropdown-name">${p.name}</span>
            <div class="project-dropdown-meta">
              <span>${metaText}</span>
              ${isCurrent ? '<span class="project-dropdown-active-tag">Active</span>' : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');

    listContainer.querySelectorAll('.project-dropdown-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-id');
        const menu = document.getElementById('project-dropdown-menu');
        const pillBtn = document.getElementById('dropdown-project-select');
        if (menu) menu.style.display = 'none';
        if (pillBtn) {
          pillBtn.classList.remove('open');
          pillBtn.setAttribute('aria-expanded', 'false');
        }
        projectDropdownState.isPinnedOpen = false;
        projectDropdownState.isHoverOpen = false;

        if (id) {
          loadProjectById(id);
        }
      });
    });

  } catch (err) {
    console.warn('Failed to populate project dropdown:', err);
    listContainer.innerHTML = '<div class="project-dropdown-empty">Could not load projects</div>';
  }
}

// ==================== SUBTITLE DRAG & REPOSITION ====================
function setupSubtitleDragAndDrop() {
  const overlay = document.getElementById('subtitle-overlay');
  const canvas = document.getElementById('viewport-canvas');
  if (!overlay || !canvas) return;

  overlay.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    subtitleDragState.isDragging = true;
    overlay.classList.add('is-dragging');

    const canvasRect = canvas.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();

    const overlayCenterX = overlayRect.left + overlayRect.width / 2;
    const overlayCenterY = overlayRect.top + overlayRect.height / 2;

    subtitleDragState.offsetX = e.clientX - overlayCenterX;
    subtitleDragState.offsetY = e.clientY - overlayCenterY;
  });

  window.addEventListener('mousemove', (e) => {
    if (!subtitleDragState.isDragging) return;
    e.preventDefault();

    const canvasRect = canvas.getBoundingClientRect();
    if (!canvasRect || canvasRect.width === 0 || canvasRect.height === 0) return;

    const targetCenterX = (e.clientX - subtitleDragState.offsetX) - canvasRect.left;
    const targetCenterY = (e.clientY - subtitleDragState.offsetY) - canvasRect.top;

    const minX = canvasRect.width * 0.06;
    const maxX = canvasRect.width * 0.94;
    const minY = canvasRect.height * 0.06;
    const maxY = canvasRect.height * 0.94;

    const clampedX = Math.max(minX, Math.min(maxX, targetCenterX));
    const clampedY = Math.max(minY, Math.min(maxY, targetCenterY));

    const pctX = clampedX / canvasRect.width;
    const pctY = clampedY / canvasRect.height;

    applySubtitlePosition(pctX, pctY);
  });

  window.addEventListener('mouseup', () => {
    if (!subtitleDragState.isDragging) return;
    subtitleDragState.isDragging = false;
    overlay.classList.remove('is-dragging');

    const canvasRect = canvas.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();
    if (!canvasRect || canvasRect.width === 0 || canvasRect.height === 0) return;

    const currentCenterX = (overlayRect.left + overlayRect.width / 2) - canvasRect.left;
    const currentCenterY = (overlayRect.top + overlayRect.height / 2) - canvasRect.top;

    const pctX = Math.max(0.05, Math.min(0.95, currentCenterX / canvasRect.width));
    const pctY = Math.max(0.05, Math.min(0.95, currentCenterY / canvasRect.height));

    if (state.currentProject && state.currentProject.settings) {
      if (!state.currentProject.settings.subtitle_style) {
        state.currentProject.settings.subtitle_style = {};
      }
      state.currentProject.settings.subtitle_style.pos_x_percent = pctX;
      state.currentProject.settings.subtitle_style.pos_y_percent = pctY;

      const activeClip = getActiveClip();
      if (activeClip) {
        activeClip.subtitle_pos_x_percent = pctX;
        activeClip.subtitle_pos_y_percent = pctY;
      }

      debouncedSaveProject();
    }
  });

  overlay.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    resetSubtitlePosition();
  });
}

function applySubtitlePosition(pctX, pctY) {
  const overlay = document.getElementById('subtitle-overlay');
  if (!overlay) return;

  const x = Math.max(0.05, Math.min(0.95, pctX));
  const y = Math.max(0.05, Math.min(0.95, pctY));

  overlay.style.left = `${(x * 100).toFixed(2)}%`;
  overlay.style.top = `${(y * 100).toFixed(2)}%`;
  overlay.style.bottom = 'auto';
  overlay.style.right = 'auto';
  overlay.style.transform = 'translate(-50%, -50%)';
}

function resetSubtitlePosition() {
  const presetSelect = document.getElementById('preset-select');
  const presetKey = presetSelect ? presetSelect.value : 'tiktok_pop';
  const preset = (state.presets && state.presets[presetKey]) ? state.presets[presetKey] : {};
  const defaultY = preset.position === 'center' ? 0.5 : (preset.position === 'top' ? 0.15 : 0.85);

  applySubtitlePosition(0.5, defaultY);

  if (state.currentProject?.settings?.subtitle_style) {
    state.currentProject.settings.subtitle_style.pos_x_percent = 0.5;
    state.currentProject.settings.subtitle_style.pos_y_percent = defaultY;
  }
  const activeClip = getActiveClip();
  if (activeClip) {
    activeClip.subtitle_pos_x_percent = 0.5;
    activeClip.subtitle_pos_y_percent = defaultY;
  }
  debouncedSaveProject();
  showToast('Subtitle position reset to default', 'info', 1500);
}


// ==================== ON-SCREEN TITLE HOOK CONTROLS ====================
let onscreenTextDragState = {
  isDragging: false,
  isResizing: false,
  resizeMode: null,
  isEditing: false,
  offsetX: 0,
  offsetY: 0,
  startFontSize: 24,
  startWidth: 200,
  startHeight: 60,
  startCanvasWidth: 300,
  startCanvasHeight: 400,
  startWidthPct: 0.82,
  startMouseX: 0,
  startMouseY: 0
};

function applyOnscreenTextPosition(pctX, pctY) {
  const overlay = document.getElementById('onscreen-text-overlay');
  if (!overlay) return;

  const x = Math.max(0.05, Math.min(0.95, pctX));
  const y = Math.max(0.05, Math.min(0.95, pctY));

  overlay.style.left = `${(x * 100).toFixed(2)}%`;
  overlay.style.top = `${(y * 100).toFixed(2)}%`;
  overlay.style.bottom = 'auto';
  overlay.style.right = 'auto';
  overlay.style.transform = 'translate(-50%, -50%)';
}

function applyOnscreenTextWidth(widthPct) {
  const overlay = document.getElementById('onscreen-text-overlay');
  if (!overlay) return;

  const clamped = Math.max(0.20, Math.min(0.96, widthPct));
  overlay.dataset.widthPct = clamped.toFixed(4);
  overlay.style.width = `${(clamped * 100).toFixed(2)}%`;
  overlay.style.setProperty('--title-box-width', `${(clamped * 100).toFixed(2)}%`);
}

function applyOnscreenTextFontSize(sizePx) {
  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay) return;

  const validSize = Math.max(12, Math.min(54, sizePx));
  overlay.style.setProperty('--title-font-size', `${validSize}px`);
  if (display) display.style.fontSize = `${validSize}px`;
  if (input) input.style.fontSize = `${validSize}px`;
}

function updateOnscreenTextForActiveClip() {
  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay || !display) return;

  const clip = getActiveClip();
  if (!clip) {
    overlay.style.display = 'none';
    return;
  }

  // Check burn-in title toggle
  const checkBurnTitle = document.getElementById('check-burn-in-title');
  const isBurnInTitle = checkBurnTitle ? checkBurnTitle.checked : (state.currentProject?.settings?.burn_in_title !== false);
  const isEnabled = (clip.on_screen_text_enabled !== false) && isBurnInTitle;

  if (isEnabled) {
    overlay.classList.remove('burn-in-disabled');
    overlay.style.display = 'inline-flex';
  } else {
    overlay.classList.add('burn-in-disabled');
    overlay.style.display = 'none';
    return;
  }

  // Text content: default to clip.title if on_screen_text not set
  const titleText = (clip.on_screen_text !== undefined && clip.on_screen_text !== null && clip.on_screen_text.trim() !== '')
    ? clip.on_screen_text
    : (clip.title || 'Clip Title Hook');

  display.textContent = titleText;
  if (input) input.value = titleText;

  // Box Width (horizontal sizing)
  const widthPct = (clip.on_screen_text_width_percent !== undefined && clip.on_screen_text_width_percent !== null)
    ? clip.on_screen_text_width_percent
    : 0.82;
  applyOnscreenTextWidth(widthPct);

  // Position
  const posX = (clip.on_screen_text_pos_x_percent !== undefined && clip.on_screen_text_pos_x_percent !== null)
    ? clip.on_screen_text_pos_x_percent
    : 0.5;
  const posY = (clip.on_screen_text_pos_y_percent !== undefined && clip.on_screen_text_pos_y_percent !== null)
    ? clip.on_screen_text_pos_y_percent
    : 0.18;
  applyOnscreenTextPosition(posX, posY);

  // Font size (vertical text sizing)
  const fontSize = (clip.on_screen_text_font_size !== undefined && clip.on_screen_text_font_size !== null)
    ? clip.on_screen_text_font_size
    : 24;
  applyOnscreenTextFontSize(fontSize);
}

function startEditingOnscreenText() {
  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay || !input || !display) return;

  onscreenTextDragState.isEditing = true;
  overlay.classList.add('is-editing');
  display.style.display = 'none';
  input.style.display = 'block';

  const clip = getActiveClip();
  const currentText = (clip && clip.on_screen_text !== undefined && clip.on_screen_text !== null)
    ? clip.on_screen_text
    : (clip ? clip.title : display.textContent);

  input.value = currentText || '';
  input.focus();
  input.select();
}

function commitEditingOnscreenText() {
  if (!onscreenTextDragState.isEditing) return;
  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay || !input || !display) return;

  onscreenTextDragState.isEditing = false;
  overlay.classList.remove('is-editing');

  const newText = input.value.trim();
  display.textContent = newText || (getActiveClip()?.title || 'Clip Title Hook');
  input.style.display = 'none';
  display.style.display = 'block';

  const clip = getActiveClip();
  if (clip) {
    clip.on_screen_text = newText;
    debouncedSaveProject();
  }
}

function cancelEditingOnscreenText() {
  if (!onscreenTextDragState.isEditing) return;
  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay || !input || !display) return;

  onscreenTextDragState.isEditing = false;
  overlay.classList.remove('is-editing');
  input.style.display = 'none';
  display.style.display = 'block';
}

function resetOnscreenTextPosition() {
  const clip = getActiveClip();
  if (clip) {
    clip.on_screen_text_pos_x_percent = 0.5;
    clip.on_screen_text_pos_y_percent = 0.18;
    clip.on_screen_text_width_percent = 0.82;
    clip.on_screen_text_font_size = 24;
    debouncedSaveProject();
  }
  applyOnscreenTextPosition(0.5, 0.18);
  applyOnscreenTextWidth(0.82);
  applyOnscreenTextFontSize(24);
  showToast('Title hook reset to default position, width, and size', 'info', 1500);
}

function setupOnscreenTextControls() {
  const overlay = document.getElementById('onscreen-text-overlay');
  const canvas = document.getElementById('viewport-canvas');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  const btnEdit = document.getElementById('btn-edit-onscreen-text');
  const dragBadge = document.getElementById('onscreen-text-drag-badge');

  if (!overlay || !canvas) return;

  // Dragging to move box
  overlay.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (onscreenTextDragState.isEditing) return;
    if (e.target.closest('.onscreen-text-resize-handle') ||
        e.target.closest('#btn-edit-onscreen-text') ||
        e.target.closest('#onscreen-text-input')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    onscreenTextDragState.isDragging = true;
    overlay.classList.add('is-dragging');

    const canvasRect = canvas.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();
    const overlayCenterX = overlayRect.left + overlayRect.width / 2;
    const overlayCenterY = overlayRect.top + overlayRect.height / 2;

    onscreenTextDragState.offsetX = e.clientX - overlayCenterX;
    onscreenTextDragState.offsetY = e.clientY - overlayCenterY;
  });

  // Resizing via horizontal, vertical, and corner handles
  overlay.querySelectorAll('.onscreen-text-resize-handle').forEach(h => {
    h.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const handleType = h.dataset.handle || (h.classList.contains('handle-e') ? 'e' : (h.classList.contains('handle-w') ? 'w' : (h.classList.contains('handle-s') ? 's' : (h.classList.contains('handle-sw') ? 'sw' : 'se'))));
      onscreenTextDragState.resizeMode = handleType;
      onscreenTextDragState.isResizing = true;
      overlay.classList.add('is-resizing');

      const canvasRect = canvas.getBoundingClientRect();
      const overlayRect = overlay.getBoundingClientRect();
      onscreenTextDragState.startCanvasWidth = canvasRect.width;
      onscreenTextDragState.startCanvasHeight = canvasRect.height;
      onscreenTextDragState.startWidth = overlayRect.width;
      onscreenTextDragState.startHeight = overlayRect.height;

      const clip = getActiveClip();
      onscreenTextDragState.startFontSize = clip?.on_screen_text_font_size || 24;
      onscreenTextDragState.startWidthPct = clip?.on_screen_text_width_percent || (onscreenTextDragState.startCanvasWidth > 0 ? (overlayRect.width / onscreenTextDragState.startCanvasWidth) : 0.82);
      onscreenTextDragState.startMouseX = e.clientX;
      onscreenTextDragState.startMouseY = e.clientY;
    });
  });

  window.addEventListener('mousemove', (e) => {
    // 1. Resizing (Horizontally, Vertically, and Proportionally)
    if (onscreenTextDragState.isResizing) {
      e.preventDefault();
      const deltaX = e.clientX - onscreenTextDragState.startMouseX;
      const deltaY = e.clientY - onscreenTextDragState.startMouseY;
      const mode = onscreenTextDragState.resizeMode || 'se';
      const startCanvasW = onscreenTextDragState.startCanvasWidth || 300;
      const startW = onscreenTextDragState.startWidth || 200;
      const startFS = onscreenTextDragState.startFontSize || 24;

      if (mode === 'e' || mode === 'w') {
        // Horizontal widening / narrowing
        const sign = (mode === 'e') ? 1 : -1;
        const newWidth = Math.max(90, Math.min(startCanvasW * 0.96, startW + (deltaX * sign) * 2));
        const newWidthPct = newWidth / startCanvasW;
        applyOnscreenTextWidth(newWidthPct);
      } else if (mode === 's') {
        // Vertical text sizing
        const newFontSize = Math.max(12, Math.min(54, Math.round(startFS + deltaY * 0.35)));
        applyOnscreenTextFontSize(newFontSize);
      } else if (mode === 'se' || mode === 'sw') {
        // Corner scaling: scales width AND text size simultaneously!
        const signX = (mode === 'se') ? 1 : -1;
        const newWidth = Math.max(90, Math.min(startCanvasW * 0.96, startW + (deltaX * signX) * 2));
        const newWidthPct = newWidth / startCanvasW;
        applyOnscreenTextWidth(newWidthPct);

        // Dynamically scale text as whole size increases / decreases
        const widthRatio = newWidth / Math.max(40, startW);
        const fontFromWidth = startFS * widthRatio;
        const fontFromHeight = startFS + deltaY * 0.35;
        const combined = (fontFromWidth + fontFromHeight) * 0.5;
        const newFontSize = Math.max(12, Math.min(54, Math.round(combined)));
        applyOnscreenTextFontSize(newFontSize);
      }
      return;
    }

    // 2. Dragging to move position
    if (onscreenTextDragState.isDragging) {
      e.preventDefault();
      const canvasRect = canvas.getBoundingClientRect();
      if (!canvasRect || canvasRect.width === 0 || canvasRect.height === 0) return;

      const targetCenterX = (e.clientX - onscreenTextDragState.offsetX) - canvasRect.left;
      const targetCenterY = (e.clientY - onscreenTextDragState.offsetY) - canvasRect.top;

      const minX = canvasRect.width * 0.06;
      const maxX = canvasRect.width * 0.94;
      const minY = canvasRect.height * 0.06;
      const maxY = canvasRect.height * 0.94;

      const clampedX = Math.max(minX, Math.min(maxX, targetCenterX));
      const clampedY = Math.max(minY, Math.min(maxY, targetCenterY));

      const pctX = clampedX / canvasRect.width;
      const pctY = clampedY / canvasRect.height;

      applyOnscreenTextPosition(pctX, pctY);
    }
  });

  window.addEventListener('mouseup', () => {
    // Finish Resizing
    if (onscreenTextDragState.isResizing) {
      onscreenTextDragState.isResizing = false;
      overlay.classList.remove('is-resizing');

      const clip = getActiveClip();
      if (clip) {
        const currentWidthPct = parseFloat(overlay.dataset.widthPct) || 0.82;
        const currentFontSize = parseInt(getComputedStyle(overlay).getPropertyValue('--title-font-size'), 10) || 24;
        clip.on_screen_text_width_percent = currentWidthPct;
        clip.on_screen_text_font_size = currentFontSize;
        debouncedSaveProject();
      }
    }

    // Finish Dragging
    if (onscreenTextDragState.isDragging) {
      onscreenTextDragState.isDragging = false;
      overlay.classList.remove('is-dragging');

      const canvasRect = canvas.getBoundingClientRect();
      const overlayRect = overlay.getBoundingClientRect();
      if (!canvasRect || canvasRect.width === 0 || canvasRect.height === 0) return;

      const currentCenterX = (overlayRect.left + overlayRect.width / 2) - canvasRect.left;
      const currentCenterY = (overlayRect.top + overlayRect.height / 2) - canvasRect.top;

      const pctX = Math.max(0.05, Math.min(0.95, currentCenterX / canvasRect.width));
      const pctY = Math.max(0.05, Math.min(0.95, currentCenterY / canvasRect.height));

      const clip = getActiveClip();
      if (clip) {
        clip.on_screen_text_pos_x_percent = pctX;
        clip.on_screen_text_pos_y_percent = pctY;
        debouncedSaveProject();
      }
    }
  });

  // Inline editing triggers
  if (btnEdit) {
    btnEdit.addEventListener('click', (e) => {
      e.stopPropagation();
      startEditingOnscreenText();
    });
  }
  if (display) {
    display.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startEditingOnscreenText();
    });
  }
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitEditingOnscreenText();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelEditingOnscreenText();
      }
    });
    input.addEventListener('blur', () => {
      commitEditingOnscreenText();
    });
  }

  // Double click drag badge to reset position, width, and size
  if (dragBadge) {
    dragBadge.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      resetOnscreenTextPosition();
    });
  }
}

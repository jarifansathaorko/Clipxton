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
  currentSegmentIndex: 0,
  pendingSegmentSeek: false,
  pendingVideoSeekSec: null,
  preferredWhisperModel: '',
  applyToAllClips: false,
  exportSrt: true,
  clipPlaybackPhase: 'context'
};

let subtitleDragState = {
  isDragging: false,
  offsetX: 0,
  offsetY: 0
};

// UI Elements Cache
const videoPlayer = document.getElementById('preview-player');
const previewBackgroundVideo = document.getElementById('preview-bg-player');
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
const globalBottomBar = document.getElementById('global-bottom-bar');
const globalProgressArea = document.getElementById('global-progress-area');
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

// Toast Notifications - Opaque, Bottom-Middle Entrance & Top-Middle Exit
function showToast(message, type = 'info', duration = 4000) {
  if (!toastContainer) return;
  const toast = document.createElement('div');
  const safeType = ['error', 'success', 'warning', 'info'].includes(type) ? type : 'info';
  toast.className = `toast toast-${safeType}`;

  const iconSpan = document.createElement('span');
  iconSpan.className = 'toast-icon-wrap';
  if (safeType === 'success') {
    iconSpan.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  } else if (safeType === 'error') {
    iconSpan.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
  } else if (safeType === 'warning') {
    iconSpan.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
  } else {
    iconSpan.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
  }

  const msgSpan = document.createElement('span');
  msgSpan.className = 'toast-message';
  msgSpan.textContent = message;

  toast.appendChild(iconSpan);
  toast.appendChild(msgSpan);
  toastContainer.appendChild(toast);

  // Animate upwards towards top middle when dismissing
  setTimeout(() => {
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 260);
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

function formatTime(seconds) {
  if (seconds == null || isNaN(seconds) || !isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
window.formatTime = formatTime;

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

// Extract native Windows or POSIX file path from media URL or custom protocol
function extractFilePathFromMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  try {
    if (url.startsWith('clipx-media://') || url.startsWith('file://')) {
      const parsed = new URL(url);
      let p = decodeURIComponent(parsed.pathname || '');
      if (/^\/[a-zA-Z]:/.test(p)) {
        p = p.substring(1);
      }
      return p.replace(/\//g, '\\');
    }
  } catch (e) {}
  let clean = url.replace(/^clipx-media:\/\//i, '').replace(/^file:\/\/\/?/i, '');
  try {
    clean = decodeURIComponent(clean);
  } catch (e) {}
  if (/^\/[a-zA-Z]:/.test(clean)) {
    clean = clean.substring(1);
  }
  return clean.replace(/\//g, '\\');
}

// Live Dynamic Aspect Ratio Viewport Controller
function applyPreviewAspectRatio(ratio = '9:16') {
  deckState.selectedAspectRatio = ratio;
  if (state.currentProject && state.currentProject.settings) {
    state.currentProject.settings.aspect_ratio = ratio;
  }

  const vp1 = document.getElementById('preview-portrait-container');
  if (vp1) {
    vp1.classList.remove('ratio-9-16', 'ratio-1-1', 'ratio-16-9', 'ratio-4-5');
    if (ratio === '9:16') vp1.classList.add('ratio-9-16');
    else if (ratio === '1:1') vp1.classList.add('ratio-1-1');
    else if (ratio === '16:9') vp1.classList.add('ratio-16-9');
    else if (ratio === '4:5') vp1.classList.add('ratio-4-5');
    else vp1.classList.add('ratio-9-16');
  }

  const vp2 = document.getElementById('video-viewport');
  if (vp2) {
    vp2.classList.remove('ratio-9-16', 'ratio-1-1', 'ratio-16-9', 'ratio-4-5');
    if (ratio === '9:16') vp2.classList.add('ratio-9-16');
    else if (ratio === '1:1') vp2.classList.add('ratio-1-1');
    else if (ratio === '16:9') vp2.classList.add('ratio-16-9');
    else if (ratio === '4:5') vp2.classList.add('ratio-4-5');
    else vp2.classList.add('ratio-9-16');
  }

  const aspectSelect = document.getElementById('clip-aspect-select');
  if (aspectSelect && aspectSelect.value !== ratio) {
    aspectSelect.value = ratio;
  }

  updateCropOverlay();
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

  // Only show bottom bar & progress bar when actively performing an operation (exporting, transcribing, or busy operation with percent)
  const isPerformingAction = Boolean(
    state.isExporting || 
    state.isTranscribing || 
    status === 'busy' || 
    (percent !== null && percent !== undefined && ((typeof percent === 'number' && percent > 0 && percent < 100) || status === 'busy'))
  );

  if (isPerformingAction) {
    if (globalBottomBar) globalBottomBar.style.display = 'flex';
    if (globalProgressArea) globalProgressArea.style.display = 'flex';
    const clamped = Math.max(0, Math.min(100, Math.round(percent || 0)));
    if (globalProgressFill) globalProgressFill.style.width = `${clamped}%`;
    if (globalProgressPct) {
      globalProgressPct.style.display = 'inline-block';
      globalProgressPct.textContent = `${clamped}%`;
    }
    if (globalProgressEta) {
      globalProgressEta.textContent = eta ? `ETA: ${eta}` : '';
    }
  } else {
    // Hide entire bottom bar when idle/ready to keep the interface completely clean
    if (globalBottomBar) globalBottomBar.style.display = 'none';
    if (globalProgressArea) globalProgressArea.style.display = 'none';
    if (globalProgressFill) globalProgressFill.style.width = '0%';
    if (globalProgressPct) globalProgressPct.style.display = 'none';
    if (globalProgressEta) globalProgressEta.textContent = '';
  }

  if (btnGlobalCancel) {
    btnGlobalCancel.style.display = showCancel ? 'inline-flex' : 'none';
  }

  if (btnGlobalExport) {
    btnGlobalExport.style.display = showExport ? 'inline-flex' : 'none';
  }
}

// ==================== GENERATOR NAV VISIBILITY ====================
function updateGeneratorNavVisibility(forceShow = null) {
  const navGen = document.getElementById('nav-generator');
  if (!navGen) return;

  const hasLoadedVideo = forceShow === true || Boolean(
    (state.currentProject && state.currentProject.source_media && state.currentProject.source_media.file_path) ||
    (state.currentVideoPath && typeof state.currentVideoPath === 'string' && state.currentVideoPath.trim()) ||
    state.videoLoaded
  );

  if (hasLoadedVideo) {
    navGen.style.display = 'flex';
  } else {
    navGen.style.display = 'none';
  }
}
window.updateGeneratorNavVisibility = updateGeneratorNavVisibility;

// ==================== VIEW NAVIGATION ====================
function switchView(viewId) {
  if ((state.isLicenseRevoked || (state.license && (state.license.status === 'revoked' || state.license.status === 'regenerated'))) && viewId !== 'view-settings') {
    const isRegen = (state.license?.status === 'regenerated');
    showLicenseRevokedModal(state.license?.revocationReason || state.license?.detail, isRegen);
    return;
  }
  state.currentView = viewId;
  if (typeof checkPendingUpdateModal === 'function') {
    checkPendingUpdateModal();
  }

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
      'view-home': '',
      'view-projects': 'Projects',
      'view-history': 'Export History',
      'view-settings': 'Settings & Preferences'
    };
    if (heading) heading.innerHTML = titles[viewId] ? `<h2>${titles[viewId]}</h2>` : '';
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
    loadAndRenderCustomTemplates().catch(() => {});
  }

  if (viewId !== 'view-generator') {
    if (btnGlobalExport) btnGlobalExport.style.display = 'none';
    if (!state.isExporting && !state.isTranscribing) {
      updateBottomBar({
        title: 'Ready',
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
  const loadingScreen = document.getElementById('generation-loading-screen');
  const stepper = document.getElementById('generator-stepper');
  if (stepper) stepper.style.display = 'none';

  const editingOptions = document.getElementById('editing-options-container');
  const step1Slot = document.getElementById('step1-editing-options-slot');
  if (state.currentGenStep === 1) {
    if (deckSteps12) deckSteps12.style.display = 'grid';
    if (deckStep3) deckStep3.style.display = 'none';
    if (loadingScreen) loadingScreen.style.display = 'none';
    if (editingOptions && step1Slot && editingOptions.parentElement !== step1Slot) {
      step1Slot.appendChild(editingOptions);
    }
  } else {
    if (deckSteps12) deckSteps12.style.display = 'none';
    if (deckStep3) deckStep3.style.display = 'grid';
    if (loadingScreen) loadingScreen.style.display = 'none';
    const btnBackToHandoff = document.getElementById('btn-back-to-handoff');
    if (btnBackToHandoff) btnBackToHandoff.style.display = 'none';
    // Editing choices were made on the customization step. Keep that control
    // row there instead of duplicating it under the clip review workspace.
    if (editingOptions && step1Slot && editingOptions.parentElement !== step1Slot) {
      step1Slot.appendChild(editingOptions);
    }
    updateCropOverlay();
  }
  updateExportCounts();
}

async function handleRegenerateClipsWorkflow() {
  try {
    // 1. Pause video playback and reset preview players
    if (videoPlayer) {
      try {
        videoPlayer.pause();
        videoPlayer.currentTime = 0;
      } catch (_) {}
    }
    const prevPort = document.getElementById('preview-portrait-player');
    if (prevPort) {
      try {
        prevPort.pause();
        prevPort.currentTime = 0;
      } catch (_) {}
    }

    // 2. Reset deck state variables
    deckState.selectedModel = 'v1';
    deckState.selectedLanguage = 'auto';
    deckState.autoClips = true;
    deckState.targetLength = '30_60';
    deckState.contentType = 'podcast';
    deckState.selectedTemplateId = 'tpl_default';

    // 3. Reset Step 1 & 2 Form Controls (Remove previous configurations)
    // Clip Target Length
    const lengthSelect = document.getElementById('clip-target-length-select');
    if (lengthSelect) lengthSelect.value = '30_60';
    const minDurInput = document.getElementById('deck-min-dur');
    if (minDurInput) minDurInput.value = 30;
    const maxDurInput = document.getElementById('deck-max-dur');
    if (maxDurInput) maxDurInput.value = 60;
    const customDurRow = document.getElementById('custom-duration-row');
    if (customDurRow) customDurRow.style.display = 'none';

    // Number of clips
    const clipCountInput = document.getElementById('deck-clip-count');
    if (clipCountInput) clipCountInput.value = 5;
    const contentTypeSelect = document.getElementById('deck-content-type-select');
    if (contentTypeSelect) {
      contentTypeSelect.value = 'podcast';
      contentTypeSelect.dispatchEvent(new Event('change'));
    }

    // Find clip moment / custom inputs
    const clipMomentInput = document.getElementById('deck-clip-moment-input');
    if (clipMomentInput) clipMomentInput.value = '';
    const customGenreInput = document.getElementById('custom-genre-input');
    if (customGenreInput) customGenreInput.value = '';

    // Language dropdown
    const langSelect = document.getElementById('model-language-select');
    if (langSelect) langSelect.value = 'auto';

    // Model selection back to V1
    try {
      selectDeckModel('v1');
    } catch (_) {}

    // Auto-generate clips switch & manual handoff drawer
    const toggleAutoClips = document.getElementById('toggle-auto-clips');
    if (toggleAutoClips) toggleAutoClips.checked = true;
    const manualDrawer = document.getElementById('manual-handoff-drawer');
    if (manualDrawer) manualDrawer.style.display = 'none';
    const aiJsonInput = document.getElementById('ai-json-input');
    if (aiJsonInput) aiJsonInput.value = '';

    // Editing Toggles (Silence removal, Hook-to-context, Auto-censor)
    const toggleSilences = document.getElementById('toggle-remove-silences');
    if (toggleSilences) toggleSilences.checked = false;
    const toggleHook = document.getElementById('toggle-hook-context');
    if (toggleHook) toggleHook.checked = false;
    const toggleCensor = document.getElementById('toggle-auto-censor');
    if (toggleCensor) toggleCensor.checked = false;

    // Sub-settings in editing popovers
    const sensSelect = document.getElementById('silence-sensitivity-select');
    if (sensSelect) sensSelect.value = 'balanced';
    const minPauseInput = document.getElementById('silence-min-pause-input');
    if (minPauseInput) minPauseInput.value = 500;
    const retainPauseInput = document.getElementById('silence-retain-pause-input');
    if (retainPauseInput) retainPauseInput.value = 250;
    const hookDurSelect = document.getElementById('hook-duration-select');
    if (hookDurSelect) hookDurSelect.value = '3.0';
    const censorTextStyle = document.getElementById('censor-text-style-select');
    if (censorTextStyle) censorTextStyle.value = 'f_star_k';
    const censorSound = document.getElementById('censor-sound-effect-select');
    if (censorSound) censorSound.value = 'beep';

    // Close all popovers and active button states
    ['popover-silence-settings', 'popover-hook-settings', 'popover-censor-settings'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    ['btn-silence-settings', 'btn-hook-settings', 'btn-censor-settings'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('active');
    });

    // Reset Template Selection to Default
    document.querySelectorAll('.template-card-item').forEach(card => {
      const isDefault = card.getAttribute('data-template-id') === 'tpl_default';
      card.classList.toggle('selected', isDefault);
    });

    // 4. Clear generated clips & reset project settings
    if (state.currentProject) {
      state.currentProject.clips = [];
      if (state.currentProject.settings) {
        state.currentProject.settings.clip_count = 5;
        state.currentProject.settings.min_duration_sec = 30;
        state.currentProject.settings.max_duration_sec = 60;
        state.currentProject.settings.custom_style = '';
        state.currentProject.settings.find_moment = '';
        state.currentProject.settings.remove_silences_enabled = false;
        state.currentProject.settings.hook_to_context_enabled = false;
        state.currentProject.settings.auto_censor_enabled = false;
        state.currentProject.settings.silence_sensitivity = 'balanced';
        state.currentProject.settings.silence_min_pause_ms = 500;
        state.currentProject.settings.silence_retained_pause_ms = 250;
        state.currentProject.settings.hook_duration_sec = 3.0;
        state.currentProject.settings.censor_text_style = 'f_star_k';
        state.currentProject.settings.censor_sound_effect = 'beep';
      }
      if (window.api && window.api.saveProject) {
        window.api.saveProject(state.currentProject, state.currentTranscript).catch(() => {});
      }
    }
    state.activeClipId = null;
    state.currentClipIndex = 0;
    renderClipsDeck();
    updateExportCounts();

    // Ensure Step 1 header card reflects the currently loaded video
    if (state.currentProject && state.currentProject.source_media) {
      const meta = state.currentProject.source_media;
      const genTitleEl = document.getElementById('gen-video-title');
      if (genTitleEl) genTitleEl.textContent = meta.file_name;
      const genDurEl = document.getElementById('gen-video-duration-pill');
      if (genDurEl) genDurEl.textContent = formatShortTime(meta.duration_ms);
      const fileSizeMb = (meta.file_size_bytes / (1024 * 1024)).toFixed(1);
      const genSpecsEl = document.getElementById('gen-video-specs');
      if (genSpecsEl) genSpecsEl.textContent = `${fileSizeMb} MB • ${formatShortTime(meta.duration_ms)} • ${meta.width}x${meta.height}`;
    }

    // 5. Transition to Step 1 Configuration Screen
    switchView('view-generator');
    setGeneratorStep(1);

    // 6. User feedback notification (centered in viewport)
    showToast('Previous configurations cleared. Ready to regenerate clips.', 'info');
    updateBottomBar({
      title: 'Ready to Regenerate',
      detail: (state.currentProject?.source_media?.file_name) || 'Configure generation settings',
      status: 'online'
    });
  } catch (err) {
    console.error('Error during clips regeneration workflow:', err);
    showToast(`Error resetting configuration: ${err.message}`, 'error');
  }
}
window.handleRegenerateClipsWorkflow = handleRegenerateClipsWorkflow;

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
    whisper_model: whisperModelEl ? whisperModelEl.value : 'base',
    default_genre: defaultGenreEl ? defaultGenreEl.value : 'general',
    api_provider: apiProviderEl ? apiProviderEl.value : ((cachedAiConfig && cachedAiConfig.activeProvider) || 'openrouter'),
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

    whisper_model: whisperModelEl ? whisperModelEl.value : 'base',
    default_genre: defaultGenreEl ? defaultGenreEl.value : 'general',

    api_provider: apiProviderEl ? apiProviderEl.value : ((cachedAiConfig && cachedAiConfig.activeProvider) || 'openrouter'),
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
    if (window.api && typeof window.api.setMinimizeToTray === 'function') {
      await window.api.setMinimizeToTray(prefs.toggle_tray).catch(() => {});
    }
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
  if (window.api && typeof window.api.setMinimizeToTray === 'function') {
    window.api.setMinimizeToTray(true).catch(() => {});
  }
    if (document.getElementById('toggle-updates')) document.getElementById('toggle-updates').checked = true;
    if (document.getElementById('toggle-notifications')) document.getElementById('toggle-notifications').checked = true;
    if (document.getElementById('setting-default-genre')) document.getElementById('setting-default-genre').value = 'general';
    if (document.getElementById('api-provider-select')) document.getElementById('api-provider-select').value = 'openrouter';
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
      if (window.api && typeof window.api.setMinimizeToTray === 'function') {
        window.api.setMinimizeToTray(prefs.toggle_tray).catch(() => {});
      }
    } else {
      const trayEl = document.getElementById('toggle-tray');
      const isChecked = trayEl ? trayEl.checked : true;
      if (window.api && typeof window.api.setMinimizeToTray === 'function') {
        window.api.setMinimizeToTray(isChecked).catch(() => {});
      }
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
      const prefWhisperEl = document.getElementById('setting-whisper-model');
      if (prefWhisperEl && prefWhisperEl.options && prefWhisperEl.options.length > 0 && Array.from(prefWhisperEl.options).some(o => o.value === prefs.whisper_model)) {
        prefWhisperEl.value = prefs.whisper_model;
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

// ==================== AI PROVIDERS & BYOK MANAGEMENT ====================
let cachedAiConfig = null;

async function initAiProvidersUi() {
  if (!window.api || !window.api.getAiConfig) return;

  try {
    cachedAiConfig = await window.api.getAiConfig();
  } catch (err) {
    console.warn('Failed to load AI config:', err);
    return;
  }

  const modeCards = document.querySelectorAll('.ai-mode-card');
  const panels = {
    clipxton_ai: document.getElementById('ai-panel-clipxton-ai'),
    byok: document.getElementById('ai-panel-byok'),
    manual_handoff: document.getElementById('ai-panel-manual')
  };
  const modePill = document.getElementById('active-ai-mode-pill');
  const providerSelect = document.getElementById('api-provider-select');
  const apiKeyInput = document.getElementById('api-key-input');
  const apiKeyNameInput = document.getElementById('api-key-name-input');
  const keyStatusBadge = document.getElementById('byok-key-status-badge');
  const modelSelect = document.getElementById('byok-model-select');
  const addedKeysContainer = document.getElementById('added-keys-container');
  const addedKeysCountBadge = document.getElementById('added-keys-count-badge');
  const btnToggleKey = document.getElementById('btn-toggle-key-visibility');
  const btnSaveKey = document.getElementById('btn-save-api-key');
  const btnRemoveKey = document.getElementById('btn-remove-api-key');
  const btnRefreshModels = document.getElementById('btn-refresh-models');
  const btnTestByok = document.getElementById('btn-test-byok-connection');
  const byokTestResult = document.getElementById('byok-test-result');
  const btnTestCloudAi = document.getElementById('btn-test-cloud-ai');
  const cloudAiBadge = document.getElementById('cloud-ai-badge');
  const cloudAiEntitlement = document.getElementById('cloud-ai-entitlement-text');
  const cloudAiTestFeedback = document.getElementById('cloud-ai-test-feedback');
  const managedModelSelect = document.getElementById('clipxton-ai-model-select');

  const MODEL_CATALOG_META = {
    openrouter: [
      { id: 'openrouter/free', label: 'Auto Free Router', desc: 'Selects an available free model' }
    ],
    gemini: [
      { id: 'gemini-3.8-flash', label: '3.8 Flash', desc: 'All-around help' },
      { id: 'gemini-3.5-flash-lite', label: '3.5 Flash-Lite', desc: 'Fastest answers' },
      { id: 'gemini-3.1-pro-preview', label: '3.1 Pro', desc: 'Advanced reasoning' },
      { id: 'gemini-4-argon', label: '4 Argon', desc: 'Complex tasks' }
    ],
    openai: [
      { id: 'gpt-6-luna', label: '6 Luna', desc: 'Default recommended' },
      { id: 'gpt-5.6-terra', label: '5.6 Terra', desc: 'High efficiency' },
      { id: 'gpt-5.6-luna', label: '5.6 Luna', desc: 'Fast response' }
    ],
    claude: [
      { id: 'claude-sonnet-5.5', label: 'Sonnet 5.5', desc: 'Most efficient for simpler tasks' },
      { id: 'claude-haiku-5.5', label: 'Haiku 5.5', desc: 'Fastest for quick answers' },
      { id: 'claude-sonnet-5', label: 'Sonnet 5', desc: 'Advanced reasoning' },
      { id: 'claude-sonnet-4.6', label: 'Sonnet 4.6', desc: 'Balanced performance' }
    ]
  };

  function renderMode(mode) {
    modeCards.forEach(card => {
      const cardMode = card.getAttribute('data-mode');
      card.style.removeProperty('border');
      card.style.removeProperty('background');
      card.style.removeProperty('box-shadow');
      if (cardMode === mode) {
        card.classList.add('active');
      } else {
        card.classList.remove('active');
      }
    });

    Object.entries(panels).forEach(([m, panel]) => {
      if (panel) panel.style.display = (m === mode ? 'block' : 'none');
    });

    if (modePill) {
      if (mode === 'clipxton_ai') {
        modePill.textContent = 'Clipxton AI (Managed)';
        modePill.className = 'storage-status-tag ready';
      } else if (mode === 'byok') {
        modePill.textContent = 'BYOK Mode';
        modePill.className = 'storage-status-tag ready';
      } else {
        modePill.textContent = 'Manual Handoff (Free)';
        modePill.className = 'storage-status-tag';
      }
    }
  }

  // Render initial state
  renderMode(cachedAiConfig.activeMode || 'clipxton_ai');

  if (managedModelSelect) {
    const openRouterConfig = cachedAiConfig.providers?.openrouter || {};
    const models = [...(cachedAiConfig.cloudAiStatus?.availableModels || openRouterConfig.availableModels || ['openrouter/free'])];
    const selectedModel = openRouterConfig.selectedModel || 'openrouter/free';
    if (selectedModel !== 'openrouter/free' && /^[a-z0-9][a-z0-9._-]{0,80}\/[a-z0-9][a-z0-9._-]{0,120}:free$/i.test(selectedModel) && !models.includes(selectedModel)) {
      models.push(selectedModel);
    }
    managedModelSelect.innerHTML = '';
    models.forEach(model => {
      const option = document.createElement('option');
      option.value = model;
      option.textContent = model === 'openrouter/free' ? 'Auto Free Router (automatically chooses a free model)' : model;
      option.selected = model === selectedModel;
      managedModelSelect.appendChild(option);
    });
    if (!models.includes(selectedModel)) {
      managedModelSelect.value = 'openrouter/free';
      window.api.setAiModel('openrouter', 'openrouter/free').catch(() => {});
    }
    managedModelSelect.addEventListener('change', async () => {
      try {
        const model = managedModelSelect.value;
        await window.api.setAiModel('openrouter', model);
        if (cachedAiConfig.providers?.openrouter) cachedAiConfig.providers.openrouter.selectedModel = model;
        showToast(`Clipxton AI model set to ${model}.`, 'success');
      } catch (err) {
        showToast(`Could not save model choice: ${err.message}`, 'error');
      }
    });
  }

  if (cloudAiBadge && cloudAiEntitlement) {
    const isEntitled = cachedAiConfig.isLicensed;
    const isOnline = cachedAiConfig.cloudAiStatus?.enabled;
    if (isOnline) {
      cloudAiBadge.textContent = isEntitled ? 'Active' : 'Optional Server Key';
      cloudAiBadge.className = isEntitled ? 'storage-status-tag ready' : 'storage-status-tag';
      cloudAiEntitlement.textContent = isEntitled
        ? `Cloud AI Service Ready (${cachedAiConfig.cloudAiStatus?.provider || 'openrouter'})`
        : 'Optional self-hosted server key required for managed AI. Use BYOK or Manual AI Handoff for free.';
    } else {
      cloudAiBadge.textContent = 'Unconfigured';
      cloudAiBadge.className = 'storage-status-tag';
      cloudAiEntitlement.textContent = 'OpenRouter is not configured on the Clipxton server. Managed AI will open Manual AI Handoff instead. You can also use BYOK.';
    }
  }

  const activeProvInitial = cachedAiConfig.activeProvider || 'openrouter';
  let activeProv = activeProvInitial;
  // If active provider doesn't have a key but another does, prefer the one with a key
  if (cachedAiConfig.providers) {
    if (!cachedAiConfig.providers[activeProv]?.hasKey) {
      const configuredProv = Object.keys(cachedAiConfig.providers).find(p => cachedAiConfig.providers[p]?.hasKey);
      if (configuredProv) activeProv = configuredProv;
    }
  }

  // -----------------------------------------------------------
  // Real-Time Intelligent Provider Auto-Detection
  // -----------------------------------------------------------
  function detectProviderFromKey(rawKey) {
    if (!rawKey || typeof rawKey !== 'string') return null;
    const key = rawKey.trim();
    if (key.startsWith('sk-or-v1-')) return 'openrouter';
    if (key.startsWith('sk-ant-')) return 'claude';
    if (key.startsWith('sk-')) return 'openai';
    if (key.startsWith('AIzaSy') || key.startsWith('AIza') || key.startsWith('AQ.')) return 'gemini';
    return null;
  }

  const provNames = {
    openrouter: 'OpenRouter',
    openai: 'OpenAI',
    claude: 'Anthropic Claude',
    gemini: 'Google Gemini'
  };

  const providerAutoTag = document.getElementById('provider-auto-detect-tag');

  function renderProvider(provider) {
    const pConf = cachedAiConfig.providers?.[provider] || { hasKey: false, keyName: '', maskedKey: '', selectedModel: provider === 'openrouter' ? 'openrouter/free' : '', availableModels: provider === 'openrouter' ? ['openrouter/free'] : [] };
    if (providerSelect) providerSelect.value = provider;

    if (keyStatusBadge) {
      if (pConf.hasKey) {
        keyStatusBadge.textContent = `Encrypted Key Stored (${pConf.maskedKey})`;
        keyStatusBadge.style.color = '#4ade80';
      } else {
        keyStatusBadge.textContent = 'No key configured';
        keyStatusBadge.style.color = 'var(--text-dim)';
      }
    }

    if (providerAutoTag) {
      if (pConf.hasKey) {
        providerAutoTag.innerHTML = `<span style="color: #4ade80; font-weight: 600;">✨ Provider: ${provNames[provider] || provider.toUpperCase()}</span>`;
      } else {
        providerAutoTag.textContent = '⚡ Auto-detected when pasting key';
        providerAutoTag.style.color = '#a855f7';
      }
    }

    if (apiKeyNameInput) {
      apiKeyNameInput.value = '';
      apiKeyNameInput.placeholder = pConf.hasKey ? (pConf.keyName || `${provNames[provider]} Key`) : `e.g. My Personal ${provNames[provider]} Key...`;
    }

    if (apiKeyInput) {
      apiKeyInput.value = '';
      apiKeyInput.placeholder = pConf.hasKey ? `Key saved: ${pConf.maskedKey}` : (provider === 'openrouter' ? 'Paste OpenRouter key (sk-or-v1-...)...' : `Paste ${provNames[provider] || provider} API key...`);
    }

    if (btnRemoveKey) {
      btnRemoveKey.style.display = pConf.hasKey ? 'inline-block' : 'none';
      if (pConf.hasKey) {
        btnRemoveKey.title = `Clear saved key for ${provNames[provider] || provider.toUpperCase()}`;
      }
    }

    if (modelSelect) {
      modelSelect.innerHTML = '';
      const catalog = provider === 'openrouter'
        ? (pConf.availableModels || ['openrouter/free']).map(id => ({ id, label: id, desc: id === 'openrouter/free' ? 'Automatic free model routing' : 'Free model via OpenRouter' }))
        : (MODEL_CATALOG_META[provider] || []);
      let matched = false;
      catalog.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = `${item.label} • ${item.desc}`;
        if (item.id === pConf.selectedModel) {
          opt.selected = true;
          matched = true;
        }
        modelSelect.appendChild(opt);
      });
      if (!matched && catalog.length > 0) {
        modelSelect.value = catalog[0].id;
        pConf.selectedModel = catalog[0].id;
        window.api.setAiModel(provider, catalog[0].id).catch(() => {});
      }
    }

    if (byokTestResult) {
      byokTestResult.textContent = '';
    }
  }

  // -----------------------------------------------------------
  // Dedicated Section: Added API Keys & Managed Connections
  // -----------------------------------------------------------
  function renderAddedKeysList() {
    if (!addedKeysContainer) return;
    addedKeysContainer.innerHTML = '';

    const providers = cachedAiConfig.providers || {};
    const configuredList = Object.entries(providers).filter(([_, c]) => !!c.hasKey);

    if (addedKeysCountBadge) {
      addedKeysCountBadge.textContent = `${configuredList.length} ${configuredList.length === 1 ? 'Key' : 'Keys'} Configured`;
      addedKeysCountBadge.style.color = configuredList.length > 0 ? '#4ade80' : 'var(--text-muted)';
      addedKeysCountBadge.style.borderColor = configuredList.length > 0 ? 'rgba(74, 222, 128, 0.3)' : 'var(--border-color)';
    }

    if (configuredList.length === 0) {
      addedKeysContainer.innerHTML = `
        <div style="text-align: center; padding: 22px 16px; color: var(--text-dim); background: rgba(255,255,255,0.015); border-radius: 8px; border: 1px dashed var(--border-color); font-size: 12px; line-height: 1.5;">
          <span>🔒 No API keys added yet. Paste your API key in the field above and click <strong>Save Key</strong> to register and name your connection.</span>
        </div>
      `;
      return;
    }

    configuredList.forEach(([p, conf]) => {
      const isCurrentActive = (activeProv === p);
      const card = document.createElement('div');
      card.className = 'added-key-card';
      card.style.cssText = `
        background: ${isCurrentActive ? 'rgba(168, 85, 247, 0.08)' : 'rgba(255, 255, 255, 0.025)'};
        border: 1px solid ${isCurrentActive ? 'rgba(168, 85, 247, 0.35)' : 'var(--border-color)'};
        border-radius: 9px;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        transition: all 0.2s ease;
      `;

      const pThemes = {
        openrouter: { icon: '🌐', badgeBg: 'rgba(59, 130, 246, 0.15)', badgeColor: '#60a5fa', border: 'rgba(59, 130, 246, 0.35)' },
        gemini: { icon: '✨', badgeBg: 'rgba(168, 85, 247, 0.15)', badgeColor: '#c084fc', border: 'rgba(168, 85, 247, 0.35)' },
        openai: { icon: '🟢', badgeBg: 'rgba(34, 197, 94, 0.15)', badgeColor: '#4ade80', border: 'rgba(34, 197, 94, 0.35)' },
        claude: { icon: '🟠', badgeBg: 'rgba(249, 115, 22, 0.15)', badgeColor: '#fb923c', border: 'rgba(249, 115, 22, 0.35)' }
      };
      const theme = pThemes[p] || { icon: '🔑', badgeBg: 'rgba(255,255,255,0.1)', badgeColor: '#fff', border: 'var(--border-color)' };
      const keyName = conf.keyName || `${provNames[p] || p.toUpperCase()} Key`;

      // Find model label
      const modelMeta = (MODEL_CATALOG_META[p] || []).find(m => m.id === conf.selectedModel);
      const displayModel = modelMeta ? modelMeta.label : (conf.selectedModel || 'Default');

      card.innerHTML = `
        <div style="display: flex; align-items: center; gap: 12px; flex: 1; min-width: 250px;">
          <div style="font-size: 20px; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; background: ${theme.badgeBg}; border: 1px solid ${theme.border}; border-radius: 8px; flex-shrink: 0;">
            ${theme.icon}
          </div>
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span class="key-name-text" style="font-weight: 700; font-size: 13.5px; color: #fff;">${keyName}</span>
              <button type="button" class="btn-rename-key" data-provider="${p}" title="Rename key to recognize better" style="background: rgba(255,255,255,0.06); border: 1px solid var(--border-color); cursor: pointer; color: var(--text-dim); padding: 2px 6px; font-size: 11px; border-radius: 4px;">✏️ Rename</button>
              ${isCurrentActive ? '<span style="font-size: 10px; font-weight: 700; background: rgba(168, 85, 247, 0.25); color: #e9d5ff; padding: 2px 8px; border-radius: 9999px; border: 1px solid rgba(168, 85, 247, 0.4);">★ In Use</span>' : ''}
            </div>
            <div style="display: flex; align-items: center; gap: 8px; margin-top: 5px; font-size: 11px; color: var(--text-dim); flex-wrap: wrap;">
              <span style="color: ${theme.badgeColor}; font-weight: 600;">${provNames[p] || p.toUpperCase()}</span>
              <span>•</span>
              <code style="background: rgba(255,255,255,0.06); padding: 1px 6px; border-radius: 4px; color: #cbd5e1; font-family: monospace;">${conf.maskedKey || '••••'}</code>
              <span>•</span>
              <span style="color: #4ade80;">🔒 DPAPI Encrypted</span>
              <span>•</span>
              <span style="color: var(--text-muted);">Model: <strong style="color: #fff;">${displayModel}</strong></span>
            </div>
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="inline-test-status" data-provider="${p}" style="font-size: 11.5px; color: var(--text-dim);"></span>
          <button type="button" class="btn btn-sm btn-outline btn-test-connection-card" data-provider="${p}" style="padding: 6px 14px; font-size: 11px; font-weight: 600;">
            ⚡ Test
          </button>
          ${!isCurrentActive ? `<button type="button" class="btn btn-sm btn-outline btn-activate-key-card" data-provider="${p}" style="padding: 6px 12px; font-size: 11px;" title="Switch active provider">Switch</button>` : ''}
          <button type="button" class="btn btn-sm btn-outline btn-delete-key-card" data-provider="${p}" style="padding: 6px 10px; font-size: 11px; color: #ef4444; border-color: rgba(239,68,68,0.35);" title="Delete key">
            ✕
          </button>
        </div>
      `;

      addedKeysContainer.appendChild(card);
    });

    // Wire rename buttons
    addedKeysContainer.querySelectorAll('.btn-rename-key').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const prov = e.currentTarget.getAttribute('data-provider');
        const currentName = providers[prov]?.keyName || provNames[prov];
        const newName = prompt(`Enter a custom name for your ${provNames[prov] || prov} API key:`, currentName);
        if (newName !== null && newName.trim()) {
          try {
            await window.api.renameAiKey(prov, newName.trim());
            cachedAiConfig = await window.api.getAiConfig();
            renderProvider(activeProv);
            renderAddedKeysList();
            showToast(`Key renamed to: "${newName.trim()}"`, 'success');
          } catch (err) {
            showToast(`Failed to rename key: ${err.message}`, 'error');
          }
        }
      });
    });

    // Wire test connection buttons on cards
    addedKeysContainer.querySelectorAll('.btn-test-connection-card').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const prov = e.currentTarget.getAttribute('data-provider');
        const statusSpan = addedKeysContainer.querySelector(`.inline-test-status[data-provider="${prov}"]`);
        try {
          btn.disabled = true;
          if (statusSpan) {
            statusSpan.textContent = 'Testing...';
            statusSpan.style.color = 'var(--text-dim)';
          }
          const pConf = providers[prov];
          const res = await window.api.testAiConnection(prov, null, pConf?.selectedModel);
          if (statusSpan) {
            statusSpan.innerHTML = `<span style="color: #4ade80; font-weight: 600;">✓ ${res.latencyMs}ms (${res.model})</span>`;
          }
          showToast(`✓ ${provNames[prov] || prov} connected (${res.latencyMs}ms)!`, 'success');
        } catch (err) {
          if (statusSpan) {
            statusSpan.innerHTML = `<span style="color: #ef4444;" title="${err.message}">✕ Error</span>`;
          }
          showToast(`Test failed: ${err.message}`, 'error', 5000);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Wire activate / switch buttons
    addedKeysContainer.querySelectorAll('.btn-activate-key-card').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const prov = e.currentTarget.getAttribute('data-provider');
        try {
          activeProv = prov;
          await window.api.setAiProvider(prov);
          cachedAiConfig.activeProvider = prov;
          renderProvider(prov);
          renderAddedKeysList();
          showToast(`Switched active AI provider to ${provNames[prov]}`, 'info');
        } catch (err) {
          showToast(`Failed to switch provider: ${err.message}`, 'error');
        }
      });
    });

    // Wire delete buttons
    addedKeysContainer.querySelectorAll('.btn-delete-key-card').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const prov = e.currentTarget.getAttribute('data-provider');
        if (confirm(`Are you sure you want to remove your saved key for ${provNames[prov] || prov.toUpperCase()}?`)) {
          try {
            await window.api.removeByokKey(prov);
            cachedAiConfig = await window.api.getAiConfig();
            renderProvider(activeProv);
            renderAddedKeysList();
            showToast(`Removed saved key for ${provNames[prov] || prov.toUpperCase()}.`, 'info');
          } catch (err) {
            showToast(`Failed to remove key: ${err.message}`, 'error');
          }
        }
      });
    });
  }

  // Render initial active provider and added keys
  renderProvider(activeProv);
  renderAddedKeysList();

  async function handleKeyInputChange() {
    if (!apiKeyInput) return;
    const val = apiKeyInput.value.trim();
    const detected = detectProviderFromKey(val);

    if (detected) {
      activeProv = detected;
      if (providerAutoTag) {
        providerAutoTag.innerHTML = `<span style="color: #4ade80; font-weight: 600;">✨ Auto-detected: ${provNames[detected]}</span>`;
      }
      await window.api.setAiProvider(detected);
      cachedAiConfig.activeProvider = detected;
      renderProvider(detected);
      apiKeyInput.value = val;
    } else if (!val) {
      renderProvider(activeProv);
    }
  }

  if (apiKeyInput) {
    apiKeyInput.addEventListener('input', handleKeyInputChange);
    apiKeyInput.addEventListener('paste', () => setTimeout(handleKeyInputChange, 40));
  }

  // Provider selector: all model requests go through the selected gateway adapter.
  if (providerSelect) {
    providerSelect.addEventListener('change', async (e) => {
      const provider = e.target.value;
      try {
        await window.api.setAiProvider(provider);
        activeProv = provider;
        cachedAiConfig.activeProvider = provider;
        renderProvider(provider);
        renderAddedKeysList();
        showToast(`AI gateway switched to ${provNames[provider] || provider}.`, 'info');
      } catch (err) {
        showToast(`Failed to switch AI gateway: ${err.message}`, 'error');
      }
    });
  }

  // Mode click listeners
  modeCards.forEach(card => {
    card.addEventListener('click', async () => {
      const mode = card.getAttribute('data-mode');
      try {
        await window.api.setAiMode(mode);
        cachedAiConfig.activeMode = mode;
        renderMode(mode);
        showToast(`AI generation set to: ${mode.replace('_', ' ').toUpperCase()}`, 'info');
      } catch (err) {
        showToast(`Failed to switch mode: ${err.message}`, 'error');
      }
    });
  });

  // Model change listener
  if (modelSelect) {
    modelSelect.addEventListener('change', async (e) => {
      const model = e.target.value;
      const prov = activeProv || cachedAiConfig.activeProvider || 'openrouter';
      try {
        await window.api.setAiModel(prov, model);
        if (cachedAiConfig.providers[prov]) {
          cachedAiConfig.providers[prov].selectedModel = model;
        }
      } catch (_) {}
    });
  }

  // Toggle key visibility
  if (btnToggleKey && apiKeyInput) {
    btnToggleKey.addEventListener('click', () => {
      const current = apiKeyInput.getAttribute('type');
      apiKeyInput.setAttribute('type', current === 'password' ? 'text' : 'password');
    });
  }

  // Save key with automated model discovery and verification
  if (btnSaveKey && apiKeyInput) {
    btnSaveKey.addEventListener('click', async () => {
      const key = apiKeyInput.value.trim();
      const customName = apiKeyNameInput ? apiKeyNameInput.value.trim() : '';
      const detected = detectProviderFromKey(key);
      const prov = detected || activeProv || cachedAiConfig.activeProvider || 'gemini';
      const model = modelSelect ? modelSelect.value : null;

      if (!key) {
        showToast('Please paste an API key to save.', 'warning');
        return;
      }

      try {
        btnSaveKey.disabled = true;
        btnSaveKey.textContent = 'Encrypting...';

        activeProv = prov;
        await window.api.setAiProvider(prov);

        await window.api.saveByokKey(prov, key, model, customName);

        if (apiKeyNameInput) {
          apiKeyNameInput.value = '';
        }

        // Automatically fetch and discover available models under this specific key
        if (btnRefreshModels) {
          btnRefreshModels.textContent = 'Loading models...';
          try {
            await window.api.refreshAiModels(prov);
          } catch (_) {}
          btnRefreshModels.textContent = '⟳ Refresh';
        }

        cachedAiConfig = await window.api.getAiConfig();
        renderProvider(prov);
        renderAddedKeysList();

        const provDisplayName = provNames[prov] || prov.toUpperCase();
        showToast(`✨ ${customName ? `"${customName}"` : provDisplayName} key encrypted & saved successfully!`, 'success');

        // Automatically verify connection
        if (btnTestByok) {
          setTimeout(() => btnTestByok.click(), 100);
        }
      } catch (err) {
        showToast(`Failed to save key: ${err.message}`, 'error');
      } finally {
        btnSaveKey.disabled = false;
        btnSaveKey.textContent = 'Save Key';
      }
    });
  }

  // Remove key
  if (btnRemoveKey) {
    btnRemoveKey.addEventListener('click', async () => {
      const prov = activeProv || cachedAiConfig.activeProvider || 'openrouter';
      try {
        await window.api.removeByokKey(prov);
        cachedAiConfig = await window.api.getAiConfig();
        renderProvider(prov);
        renderAddedKeysList();
        showToast(`Removed saved key for ${provNames[prov] || prov.toUpperCase()}.`, 'info');
      } catch (err) {
        showToast(`Failed to remove key: ${err.message}`, 'error');
      }
    });
  }

  // Refresh models
  if (btnRefreshModels) {
    btnRefreshModels.addEventListener('click', async () => {
      const prov = activeProv || cachedAiConfig.activeProvider || 'openrouter';
      try {
        btnRefreshModels.disabled = true;
        btnRefreshModels.textContent = 'Fetching...';
        const models = await window.api.refreshAiModels(prov);
        cachedAiConfig = await window.api.getAiConfig();
        renderProvider(prov);
        renderAddedKeysList();
        showToast(`Fetched ${models.length} active models for ${provNames[prov] || prov.toUpperCase()}!`, 'success');
      } catch (err) {
        showToast(`Failed to refresh models: ${err.message}`, 'error');
      } finally {
        btnRefreshModels.disabled = false;
        btnRefreshModels.textContent = '⟳ Refresh';
      }
    });
  }

  // Test BYOK connection
  if (btnTestByok) {
    btnTestByok.addEventListener('click', async () => {
      const prov = activeProv || cachedAiConfig.activeProvider || 'openrouter';
      const keyInputVal = apiKeyInput ? apiKeyInput.value.trim() : '';
      const model = modelSelect ? modelSelect.value : null;

      try {
        btnTestByok.disabled = true;
        if (byokTestResult) {
          byokTestResult.textContent = 'Testing connection...';
          byokTestResult.style.color = 'var(--text-dim)';
        }

        const res = await window.api.testAiConnection(prov, keyInputVal, model);
        if (byokTestResult) {
          byokTestResult.textContent = `✓ Connected! Latency: ${res.latencyMs}ms (${res.model})`;
          byokTestResult.style.color = '#4ade80';
        }
        showToast(`Successfully connected to ${provNames[prov] || prov.toUpperCase()} (${res.latencyMs}ms)!`, 'success');
      } catch (err) {
        if (byokTestResult) {
          byokTestResult.textContent = `✕ ${err.message}`;
          byokTestResult.style.color = '#ef4444';
        }
        showToast(`Connection test failed: ${err.message}`, 'error');
      } finally {
        btnTestByok.disabled = false;
      }
    });
  }

  // Test Cloud AI
  if (btnTestCloudAi) {
    btnTestCloudAi.addEventListener('click', async () => {
      try {
        btnTestCloudAi.disabled = true;
        if (cloudAiTestFeedback) cloudAiTestFeedback.textContent = 'Pinging Cloud AI backend...';
        cachedAiConfig = await window.api.getAiConfig();
        const status = cachedAiConfig.cloudAiStatus;
        if (status && status.enabled) {
          if (cloudAiTestFeedback) {
            cloudAiTestFeedback.textContent = `✓ Server AI active (${status.provider} - ${status.model})`;
            cloudAiTestFeedback.style.color = '#4ade80';
          }
          showToast('Clipxton AI cloud generation service is active and responsive!', 'success');
        } else {
          if (cloudAiTestFeedback) {
            cloudAiTestFeedback.textContent = `✕ ${status?.message || 'Server AI not configured.'}`;
            cloudAiTestFeedback.style.color = '#f59e0b';
          }
          showToast(status?.message || 'Server AI not configured.', 'warning');
        }
      } catch (err) {
        if (cloudAiTestFeedback) {
          cloudAiTestFeedback.textContent = `✕ ${err.message}`;
          cloudAiTestFeedback.style.color = '#ef4444';
        }
      } finally {
        btnTestCloudAi.disabled = false;
      }
    });
  }

  // Web AI Links
  const btnChatGpt = document.getElementById('btn-open-chatgpt');
  if (btnChatGpt) btnChatGpt.addEventListener('click', () => window.api.openExternal('https://chatgpt.com/'));
  const btnClaude = document.getElementById('btn-open-claude');
  if (btnClaude) btnClaude.addEventListener('click', () => window.api.openExternal('https://claude.ai/'));
  const btnGemini = document.getElementById('btn-open-gemini');
  if (btnGemini) btnGemini.addEventListener('click', () => window.api.openExternal('https://gemini.google.com/'));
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
  setupEditingOptions();
  updateGeneratorNavVisibility();
  applySubtitlePresetStyle();
  applyPreviewAspectRatio('9:16');
  updateBottomBar({ title: 'Ready', detail: 'Import a video to get started' });
  loadAndRenderLicense().catch(() => {});
  initUpdater().catch(() => {});
  initAiProvidersUi().catch(() => {});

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
    checkAndPromptEngineSetup().catch(() => {});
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
function toggleSidebar(forceState = null) {
  const sidebar = document.querySelector('.app-sidebar');
  const btnExpand = document.getElementById('btn-expand-sidebar');
  if (!sidebar) return;

  const shouldCollapse = (forceState !== null) ? !!forceState : !sidebar.classList.contains('is-collapsed');

  if (shouldCollapse) {
    sidebar.classList.add('is-collapsed');
    if (btnExpand) btnExpand.style.display = 'none';
    localStorage.setItem('clipxton_sidebar_collapsed', 'true');
  } else {
    sidebar.classList.remove('is-collapsed');
    if (btnExpand) btnExpand.style.display = 'none';
    localStorage.setItem('clipxton_sidebar_collapsed', 'false');
  }
}
window.toggleSidebar = toggleSidebar;

function setupEventListeners() {
  // Sidebar Toggle (Brand logo click toggles sidebar between minimized rail and expanded)
  const brandBtn = document.getElementById('sidebar-brand-btn');
  if (brandBtn) {
    brandBtn.addEventListener('click', (e) => {
      if (e.target.closest('#btn-collapse-sidebar')) return;
      toggleSidebar();
    });
  }
  const btnCollapseSidebar = document.getElementById('btn-collapse-sidebar');
  if (btnCollapseSidebar) {
    btnCollapseSidebar.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar(true);
    });
  }
  const btnExpandSidebar = document.getElementById('btn-expand-sidebar');
  if (btnExpandSidebar) {
    btnExpandSidebar.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar(false);
    });
  }

  // Keyboard shortcut Ctrl+\ / Cmd+\ to toggle sidebar
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === '\\' || e.key === '|')) {
      e.preventDefault();
      toggleSidebar();
    }
  });

  // Default / saved sidebar state: starts collapsed in rail mode
  const savedSidebarState = localStorage.getItem('clipxton_sidebar_collapsed');
  if (savedSidebarState === 'false') {
    toggleSidebar(false);
  } else {
    toggleSidebar(true);
  }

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
  setupLogoOverlayControls();
  setupAdvancedSidebar();
  setupRedesignedGeneratorDeck();
  setupTemplateModal();
  setupEngineSetupModal();
  setupProjectContextMenu();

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
  const btnQuickSettings = document.getElementById('btn-quick-settings');
  if (btnQuickSettings) btnQuickSettings.addEventListener('click', () => switchView('view-settings'));
  const btnHomeViewAllProjects = document.getElementById('btn-home-view-all-projects');
  if (btnHomeViewAllProjects) btnHomeViewAllProjects.addEventListener('click', () => switchView('view-projects'));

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
    btnBackToHandoff.addEventListener('click', handleRegenerateClipsWorkflow);
  }

  // Stage Regenerate Button: Clear previous configurations & return to Step 1
  const btnStageRegenerate = document.getElementById('btn-stage-regenerate');
  if (btnStageRegenerate) {
    btnStageRegenerate.addEventListener('click', handleRegenerateClipsWorkflow);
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



  const btnStartupQuit = document.getElementById('btn-startup-quit');
  if (btnStartupQuit) {
    btnStartupQuit.addEventListener('click', (e) => {
      e.preventDefault();
      if (window.api && window.api.quitApp) {
        window.api.quitApp();
      }
    });
  }

  // Revocation Lockout Modal Actions
  const btnRevokeQuit = document.getElementById('btn-revocation-quit');
  if (btnRevokeQuit) {
    btnRevokeQuit.addEventListener('click', (e) => {
      e.preventDefault();
      if (window.api && window.api.quitApp) {
        window.api.quitApp();
      }
    });
  }

  const btnRevokeActivate = document.getElementById('btn-revocation-activate-new');
  if (btnRevokeActivate) {
    btnRevokeActivate.addEventListener('click', (e) => {
      e.preventDefault();
      const modal = document.getElementById('modal-license-revoked');
      if (modal) modal.style.display = 'none';

      // Check if startup license screen is open
      const startupOverlay = document.getElementById('startup-license-overlay');
      if (startupOverlay && startupOverlay.style.display !== 'none') {
        const startupKeyInput = document.getElementById('startup-license-key-input');
        if (startupKeyInput) {
          startupKeyInput.value = '';
          startupKeyInput.focus();
        }
        return;
      }

      switchView('view-settings');
      const tabLicense = document.querySelector('[data-tab="tab-license"]');
      if (tabLicense) tabLicense.click();
      const keyInput = document.getElementById('online-license-key-input');
      if (keyInput) {
        keyInput.value = '';
        keyInput.focus();
      }
    });
  }

  // Real-time IPC listener for revocation/regeneration pushed from main process
  if (window.api && window.api.onLicenseRevoked) {
    window.api.onLicenseRevoked((data) => {
      const isRegen = data && (data.status === 'regenerated' || (data.reason && data.reason.includes('regenerated')));
      showLicenseRevokedModal(data && data.reason, isRegen);
      loadAndRenderLicense().catch(() => {});
    });
  }

  // Real-time background sync: checks license validation every 20 seconds and on window focus/online
  const syncLicenseValidationStatus = async () => {
    if (navigator.onLine && window.api && window.api.validateOnlineLicense) {
      try {
        const res = await window.api.validateOnlineLicense(false);
        if (res && (res.status === 'revoked' || res.status === 'regenerated')) {
          const isRegen = (res.status === 'regenerated');
          showLicenseRevokedModal(res.reason || res.license?.revocationReason, isRegen);
          await loadAndRenderLicense();
        }
      } catch (_) {}
    }
  };

  window.addEventListener('focus', () => {
    syncLicenseValidationStatus();
  });

  window.addEventListener('online', () => {
    syncLicenseValidationStatus();
  });

  setInterval(() => {
    syncLicenseValidationStatus();
  }, 20 * 1000);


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
    if (e.target.closest('#btn-browse-video') || e.target.closest('#media-url-downloader')) {
      return;
    }
    handleSelectVideo();
  });

  // Media URL Downloader initialization
  setupMediaUrlDownloader();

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
        state.currentVideoPath = filePath;
        state.videoLoaded = true;
        updateGeneratorNavVisibility();
        loadVideoFile(filePath);
      } else {
        showToast('Could not resolve file path. Please click "Browse Video File".', 'warning');
      }
    }
  });

  // Settings Save (Single Unified Save Button with Dirty-State Display)
    // System Tray Minimize Live Listener
  const trayToggleEl = document.getElementById('toggle-tray');
  if (trayToggleEl) {
    trayToggleEl.addEventListener('change', async (e) => {
      const enabled = e.target.checked;
      if (window.api && typeof window.api.setMinimizeToTray === 'function') {
        await window.api.setMinimizeToTray(enabled).catch(() => {});
      }
      try {
        const raw = localStorage.getItem('clipxton_preferences');
        const p = raw ? JSON.parse(raw) : {};
        p.toggle_tray = enabled;
        localStorage.setItem('clipxton_preferences', JSON.stringify(p));
      } catch (_) {}
    });
  }

  const btnSaveBottom = document.getElementById('btn-save-all-settings-bottom');
  if (btnSaveBottom) btnSaveBottom.addEventListener('click', saveAllPreferences);

  const btnResetAll = document.getElementById('btn-reset-all-settings');
  if (btnResetAll) btnResetAll.addEventListener('click', resetAllPreferences);

  // AI Provider Shortcuts in Manual Handoff Drawer
  const btnChatgpt = document.getElementById('btn-provider-chatgpt');
  if (btnChatgpt) btnChatgpt.addEventListener('click', () => window.api.openExternal('https://chatgpt.com/'));

  const btnClaude = document.getElementById('btn-provider-claude');
  if (btnClaude) btnClaude.addEventListener('click', () => window.api.openExternal('https://claude.ai/'));

  const btnGemini = document.getElementById('btn-provider-gemini');
  if (btnGemini) btnGemini.addEventListener('click', () => window.api.openExternal('https://gemini.google.com/'));


  // Save API Key Button in Settings
  const btnSaveApiKey = document.getElementById('btn-save-api-key');
  if (btnSaveApiKey) {
    btnSaveApiKey.addEventListener('click', async () => {
      await saveAllPreferences();
      showToast('AI Provider API credentials saved successfully!', 'success');
    });
  }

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
  if (btnPlayPause) btnPlayPause.addEventListener('click', togglePlayPause);

  const btnStepBack = document.getElementById('btn-step-back');
  if (btnStepBack) {
    btnStepBack.addEventListener('click', () => {
      markPendingSegmentSeek();
      videoPlayer.currentTime = Math.max(0, videoPlayer.currentTime - 1.0);
      if (typeof syncPlaybackPhaseAfterSeek === 'function') syncPlaybackPhaseAfterSeek();
      handleVideoTimeUpdate();
    });
  }
  const btnStepFwd = document.getElementById('btn-step-fwd');
  if (btnStepFwd) {
    btnStepFwd.addEventListener('click', () => {
      markPendingSegmentSeek();
      videoPlayer.currentTime = Math.min(videoPlayer.duration || 0, videoPlayer.currentTime + 1.0);
      if (typeof syncPlaybackPhaseAfterSeek === 'function') syncPlaybackPhaseAfterSeek();
      handleVideoTimeUpdate();
    });
  }

  // Set In / Out Buttons
  const btnSetIn = document.getElementById('btn-set-in');
  if (btnSetIn) btnSetIn.addEventListener('click', setClipInPoint);
  const btnSetOut = document.getElementById('btn-set-out');
  if (btnSetOut) btnSetOut.addEventListener('click', setClipOutPoint);
  const btnRestoreAi = document.getElementById('btn-restore-ai');
  if (btnRestoreAi) btnRestoreAi.addEventListener('click', restoreAiBoundaries);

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
      markPendingSegmentSeek();
      videoPlayer.currentTime = Math.max(0, videoPlayer.currentTime - step);
      if (typeof syncPlaybackPhaseAfterSeek === 'function') syncPlaybackPhaseAfterSeek();
      handleVideoTimeUpdate();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      const step = e.shiftKey ? 5.0 : 1.0;
      const maxT = Number.isFinite(videoPlayer.duration) ? videoPlayer.duration : 7200;
      markPendingSegmentSeek();
      videoPlayer.currentTime = Math.min(maxT, videoPlayer.currentTime + step);
      if (typeof syncPlaybackPhaseAfterSeek === 'function') syncPlaybackPhaseAfterSeek();
      handleVideoTimeUpdate();
    } else if (e.code === 'KeyI') {
      e.preventDefault();
      setClipInPoint();
    } else if (e.code === 'KeyO') {
      e.preventDefault();
      setClipOutPoint();
    }
  });

  // Video Time Update, Native Seek Sync & Play State
  videoPlayer.addEventListener('loadedmetadata', () => {
    flushQueuedPreviewSeek();
    handleVideoTimeUpdate();
  });
  videoPlayer.addEventListener('canplay', flushQueuedPreviewSeek);
  videoPlayer.addEventListener('loadeddata', () => {
    handleVideoTimeUpdate();
    updateOnscreenTextForActiveClip();
    syncCanvasPreviewBackground();
  });
  videoPlayer.addEventListener('timeupdate', handleVideoTimeUpdate);
  videoPlayer.addEventListener('seeked', handleVideoTimeUpdate);
  videoPlayer.addEventListener('seeking', () => {
    if (getClipSourceSegments(getActiveClip()).length > 1) state.pendingSegmentSeek = true;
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
    markPendingSegmentSeek();
    videoPlayer.currentTime = pct * totalDuration;
    if (typeof syncPlaybackPhaseAfterSeek === 'function') syncPlaybackPhaseAfterSeek();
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
  const clipMomentInputEl = document.getElementById('deck-clip-moment-input');
  const genreSelectEl = document.getElementById('genre-select');
  const contentTypeSelectEl = document.getElementById('deck-content-type-select');
  const deckClipCountEl = document.getElementById('deck-clip-count');
  const deckMinDurEl = document.getElementById('deck-min-dur');
  const deckMaxDurEl = document.getElementById('deck-max-dur');

  let promptLiveUpdateTimer = null;
  const handleDeckCriteriaChange = function() { return handleLiveCriteriaUpdate(); };
  function handleLiveCriteriaUpdate() {
    const momentVal = (clipMomentInputEl ? clipMomentInputEl.value : (customGenreInputEl ? customGenreInputEl.value : '')).trim();
    if (customGenreInputEl && clipMomentInputEl && customGenreInputEl.value !== clipMomentInputEl.value) {
      customGenreInputEl.value = clipMomentInputEl.value;
    }
    if (state.currentProject && state.currentProject.settings) {
      state.currentProject.settings.custom_style = momentVal;
      if (genreSelectEl) state.currentProject.settings.genre = genreSelectEl.value;
      if (contentTypeSelectEl) state.currentProject.settings.content_type = contentTypeSelectEl.value;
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
  clipMomentInputEl?.addEventListener('input', handleLiveCriteriaUpdate);
  clipMomentInputEl?.addEventListener('change', handleLiveCriteriaUpdate);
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

  const blurModeButton = document.getElementById('btn-mode-fit-blur');
  if (blurModeButton) blurModeButton.addEventListener('click', () => setActiveCropMode('fit_blur'));
  const solidModeButton = document.getElementById('btn-mode-fit-solid');
  if (solidModeButton) solidModeButton.addEventListener('click', () => setActiveCropMode('fit_solid'));
  const canvasColorInput = document.getElementById('canvas-bg-color');
  if (canvasColorInput) canvasColorInput.addEventListener('input', event => setCanvasBackgroundColor(event.target.value));
  const canvasBlurInput = document.getElementById('canvas-blur-strength');
  if (canvasBlurInput) canvasBlurInput.addEventListener('input', event => setCanvasBlurStrength(event.target.value));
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
  }

  function getSelectedAIProviderUrl() {
    return AI_PROVIDERS[selectedAIProvider]?.url || 'https://chatgpt.com';
  }

  // Copy Packet Button
  const btnCopyPacket = document.getElementById('btn-copy-packet');
  if (btnCopyPacket) {
    btnCopyPacket.addEventListener('click', () => {
      const box = document.getElementById('packet-preview-box');
      if (box) navigator.clipboard.writeText(box.textContent);
      showToast('Copied full request packet & entire transcript to clipboard!', 'success');
    });
  }

  // Validate & Load Clips Button
  const btnValidateApply = document.getElementById('btn-validate-apply-clips');
  if (btnValidateApply) btnValidateApply.addEventListener('click', handleValidateAndApplyClips);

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

  // Chunk pagination (if present)
  const btnPrevChunk = document.getElementById('btn-prev-chunk');
  if (btnPrevChunk) {
    btnPrevChunk.addEventListener('click', () => {
      if (state.currentChunkIndex > 0) fetchAndDisplayChunk(state.currentChunkIndex - 1);
    });
  }
  const btnNextChunk = document.getElementById('btn-next-chunk');
  if (btnNextChunk) {
    btnNextChunk.addEventListener('click', () => {
      if (state.currentChunkIndex < state.totalChunks - 1) fetchAndDisplayChunk(state.currentChunkIndex + 1);
    });
  }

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
  const btnExportAll = document.getElementById('btn-export-all');
  if (btnExportAll) btnExportAll.addEventListener('click', handleExportAllAcceptedClips);
  if (btnGlobalExport) btnGlobalExport.addEventListener('click', handleExportAllAcceptedClips);

  // Change Export Directory (if present)
  const btnChangeExportDir = document.getElementById('btn-change-export-dir');
  if (btnChangeExportDir) btnChangeExportDir.addEventListener('click', handleChangeExportDir);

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
    const num = parseInt(val, 10) || 24;
    if (typeof deckState !== 'undefined' && deckState.subCustom) {
      deckState.subCustom.size = num;
    }
    applySubtitleFontSize(num, true);
    debouncedSaveProject();
    checkSettingsDirty();
  }

  const checkBurnInTitle = document.getElementById('check-burn-in-title');
  const settingsCheckBurnInTitle = document.getElementById('settings-check-burn-in-title');

  function handleBurnInTitleChange(val) {
    if (checkBurnInTitle) checkBurnInTitle.checked = val;
    if (settingsCheckBurnInTitle) settingsCheckBurnInTitle.checked = val;
    const advTitleToggle = document.getElementById('adv-title-toggle-enabled');
    if (advTitleToggle) advTitleToggle.checked = val;
    const activeClip = getActiveClip();
    if (activeClip) activeClip.on_screen_text_enabled = val;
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
    const advSubToggle = document.getElementById('adv-sub-toggle-enabled');
    if (advSubToggle) advSubToggle.checked = val;
    const activeClip = getActiveClip();
    if (activeClip) activeClip.subtitle_burn_in = val;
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
  const btnNewProjPage = document.getElementById('btn-new-project-page');
  if (btnNewProjPage) btnNewProjPage.addEventListener('click', resetToNewProject);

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

  const btnBrowseUtil = document.getElementById('btn-browse-utilities-dir');
  if (btnBrowseUtil) btnBrowseUtil.addEventListener('click', handleBrowseUtilitiesDir);

  const btnResetUtil = document.getElementById('btn-reset-utilities-dir');
  if (btnResetUtil) btnResetUtil.addEventListener('click', handleResetUtilitiesDir);

  // Logs buttons
  const btnClearLogs = document.getElementById('btn-clear-logs');
  if (btnClearLogs) btnClearLogs.addEventListener('click', () => {
    state.logs = [];
    logsConsole.textContent = '';
  });
  const btnCopyLogs = document.getElementById('btn-copy-logs');
  if (btnCopyLogs) btnCopyLogs.addEventListener('click', () => {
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
  const genreSelect = document.getElementById('genre-select');
  if (genreSelect) genreSelect.addEventListener('change', () => {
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
  state.currentVideoPath = null;
  state.videoLoaded = false;
  updateGeneratorNavVisibility();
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
  document.getElementById('packet-preview-box').textContent = 'Prompt packet ready. Transcribe video audio to generate prompt...';
  document.getElementById('ai-json-input').value = '';
  const momentInput = document.getElementById('deck-clip-moment-input');
  if (momentInput) momentInput.value = '';
  const customGenreInput = document.getElementById('custom-genre-input');
  if (customGenreInput) customGenreInput.value = '';
  deckState.contentType = 'podcast';
  const contentTypeSelect = document.getElementById('deck-content-type-select');
  if (contentTypeSelect) {
    contentTypeSelect.value = 'podcast';
    contentTypeSelect.dispatchEvent(new Event('change'));
  }
  const chunkControls = document.getElementById('packet-chunk-controls');
  if (chunkControls) chunkControls.style.display = 'none';
  
  renderClipsDeck();
  switchView('view-home');
  updateBottomBar({ title: 'Ready', detail: 'Choose a video file to create a project' });
  showToast('Ready for new project. Choose a video to begin.', 'info');
}

// ==================== MEDIA URL DOWNLOADER ====================
let mediaDownloadPollInterval = null;

function setupMediaUrlDownloader() {
  const inputUrl = document.getElementById('input-media-url');
  const btnClear = document.getElementById('btn-clear-media-url');
  const selectRes = document.getElementById('select-media-res');
  const btnDownload = document.getElementById('btn-download-media-url');
  const progressCard = document.getElementById('media-download-progress-card');
  const btnCancel = document.getElementById('btn-cancel-media-download');

  if (!inputUrl || !btnDownload) return;

  // Toggle clear button on input
  inputUrl.addEventListener('input', () => {
    const val = inputUrl.value.trim();
    if (btnClear) {
      btnClear.style.display = val ? 'flex' : 'none';
    }
  });

  // Clear button click
  if (btnClear) {
    btnClear.addEventListener('click', (e) => {
      e.stopPropagation();
      inputUrl.value = '';
      btnClear.style.display = 'none';
      inputUrl.focus();
    });
  }

  // Enter key in input triggers download
  inputUrl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleStartMediaUrlDownload();
    }
  });

  // Download button click
  btnDownload.addEventListener('click', (e) => {
    e.stopPropagation();
    handleStartMediaUrlDownload();
  });

  // Cancel download click
  if (btnCancel) {
    btnCancel.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        if (window.api && typeof window.api.cancelMediaDownload === 'function') {
          showToast('Cancelling download...', 'info');
          await window.api.cancelMediaDownload();
        }
      } catch (err) {
        log('error', `Cancel download error: ${err.message}`);
      }
    });
  }
}

async function handleStartMediaUrlDownload() {
  const inputUrl = document.getElementById('input-media-url');
  const btnClear = document.getElementById('btn-clear-media-url');
  const selectRes = document.getElementById('select-media-res');
  const btnDownload = document.getElementById('btn-download-media-url');
  const progressCard = document.getElementById('media-download-progress-card');
  const titleEl = document.getElementById('download-video-title');
  const statusSubEl = document.getElementById('download-status-sub');
  const fillEl = document.getElementById('download-progress-bar-fill');
  const labelEl = document.getElementById('download-progress-label');
  const pctEl = document.getElementById('download-progress-pct');
  const thumbImg = document.getElementById('download-thumb-img');
  const thumbPl = document.getElementById('download-thumb-placeholder');

  let rawUrl = (inputUrl?.value || '').trim();
  if (!rawUrl) {
    showToast('Please enter or paste a video link.', 'warning');
    inputUrl?.focus();
    return;
  }

  // Prepend https:// if user pasted domain without protocol
  if (!/^https?:\/\//i.test(rawUrl)) {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(rawUrl)) {
      rawUrl = 'https://' + rawUrl;
      inputUrl.value = rawUrl;
    } else {
      showToast('Please enter a valid video URL (e.g. YouTube, TikTok, Vimeo, etc.).', 'warning');
      inputUrl?.focus();
      return;
    }
  }

  const resolution = selectRes?.value || 'best';

  // Set UI to downloading state
  if (btnDownload) {
    btnDownload.disabled = true;
    btnDownload.classList.add('loading');
  }
  if (inputUrl) inputUrl.disabled = true;
  if (selectRes) selectRes.disabled = true;

  if (progressCard) progressCard.style.display = 'flex';
  if (titleEl) titleEl.textContent = 'Connecting & fetching media details...';
  if (statusSubEl) statusSubEl.innerHTML = '<span id="download-eta">Starting...</span> • <span id="download-speed">-- MB/s</span>';
  if (fillEl) fillEl.style.width = '10%';
  if (labelEl) labelEl.textContent = 'Preparing download pipeline...';
  if (pctEl) pctEl.textContent = '10%';
  if (thumbImg) {
    thumbImg.style.display = 'none';
    thumbImg.src = '';
  }
  if (thumbPl) thumbPl.style.display = 'block';

  updateBottomBar({ title: 'Downloading Video', detail: rawUrl, status: 'busy' });
  showToast('Starting media download...', 'info');

  if (mediaDownloadPollInterval) {
    clearInterval(mediaDownloadPollInterval);
    mediaDownloadPollInterval = null;
  }

  const resetDownloaderUI = () => {
    if (mediaDownloadPollInterval) {
      clearInterval(mediaDownloadPollInterval);
      mediaDownloadPollInterval = null;
    }
    if (btnDownload) {
      btnDownload.disabled = false;
      btnDownload.classList.remove('loading');
    }
    if (inputUrl) inputUrl.disabled = false;
    if (selectRes) selectRes.disabled = false;
    updateBottomBar({ title: 'Ready', detail: 'Import a video to get started' });
  };

  try {
    const startRes = await window.api.downloadMediaFromUrl({
      url: rawUrl,
      resolution: resolution
    });

    if (!startRes || !startRes.success) {
      throw new Error(startRes?.error || 'Failed to start download job.');
    }

    // Begin polling status
    mediaDownloadPollInterval = setInterval(async () => {
      try {
        const st = await window.api.getMediaDownloadStatus();
        if (!st) return;

        // Update title and thumbnail
        if (st.title && titleEl) {
          titleEl.textContent = st.title;
          titleEl.title = st.title;
        }
        if (st.thumbnail && thumbImg && thumbImg.src !== st.thumbnail) {
          thumbImg.src = st.thumbnail;
          thumbImg.onload = () => {
            thumbImg.style.display = 'block';
            if (thumbPl) thumbPl.style.display = 'none';
          };
        }

        // Update progress bar & percentage
        const progress = Math.max(10, Math.min(100, st.progress || 0));
        if (fillEl) fillEl.style.width = `${progress}%`;
        if (pctEl) pctEl.textContent = st.percent_str || `${progress.toFixed(0)}%`;

        // Update footer label & speed/eta
        if (st.status === 'downloading') {
          if (labelEl) labelEl.textContent = `Downloading video... ${st.downloaded_str || ''}`;
          if (statusSubEl) {
            statusSubEl.innerHTML = `<span>ETA: ${st.eta_str || '--:--'}</span> • <span>${st.speed_str || '0 B/s'}</span> • <span>${st.downloaded_str || ''}</span>`;
          }
        } else if (st.status === 'processing') {
          if (labelEl) labelEl.textContent = 'Processing and remuxing into standard MP4...';
          if (statusSubEl) {
            statusSubEl.innerHTML = `<span>Finalizing MP4 container...</span>`;
          }
        } else if (st.status === 'completed') {
          clearInterval(mediaDownloadPollInterval);
          mediaDownloadPollInterval = null;

          if (fillEl) fillEl.style.width = '100%';
          if (pctEl) pctEl.textContent = '100%';
          if (labelEl) labelEl.textContent = 'Download completed successfully!';
          showToast(`Downloaded: "${st.title || 'Video'}"`, 'success');

          // Reset input fields
          if (inputUrl) {
            inputUrl.value = '';
            inputUrl.disabled = false;
          }
          if (btnClear) btnClear.style.display = 'none';
          if (btnDownload) {
            btnDownload.disabled = false;
            btnDownload.classList.remove('loading');
          }
          if (selectRes) selectRes.disabled = false;

          // Fade out progress card after 1.5s
          setTimeout(() => {
            if (progressCard) progressCard.style.display = 'none';
          }, 1500);

          // Load video into Clipxton pipeline!
          if (st.file_path) {
            await loadVideoFile(st.file_path);
          }
        } else if (st.status === 'error') {
          resetDownloaderUI();
          if (progressCard) progressCard.style.display = 'none';
          showToast(`Download failed: ${st.error || 'Unknown error'}`, 'error', 6000);
          log('error', `Media download failed: ${st.error}`);
        } else if (st.status === 'cancelled') {
          resetDownloaderUI();
          if (progressCard) progressCard.style.display = 'none';
          showToast('Media download was cancelled.', 'info');
        }
      } catch (pollErr) {
        console.warn('Media download poll error:', pollErr);
      }
    }, 600);

  } catch (err) {
    resetDownloaderUI();
    if (progressCard) progressCard.style.display = 'none';
    showToast(`Error initiating download: ${err.message}`, 'error');
    log('error', `handleStartMediaUrlDownload error: ${err.message}`);
  }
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

  // Clear previous transcript, chunk states, prompt packets and AI inputs
  state.currentTranscript = null;
  state.totalChunks = 1;
  state.currentChunkIndex = 0;
  state.activeClipId = null;

  const packetBox = document.getElementById('packet-preview-box');
  if (packetBox) {
    packetBox.textContent = 'Prompt packet ready. Transcribe video audio to generate prompt...';
  }
  const aiJson = document.getElementById('ai-json-input');
  if (aiJson) {
    aiJson.value = '';
  }
  const momentInput = document.getElementById('deck-clip-moment-input');
  if (momentInput) {
    momentInput.value = '';
  }
  const customGenreInput = document.getElementById('custom-genre-input');
  if (customGenreInput) {
    customGenreInput.value = '';
  }
  const chunkControls = document.getElementById('packet-chunk-controls');
  if (chunkControls) {
    chunkControls.style.display = 'none';
  }

  state.currentVideoPath = filePath;
  state.videoLoaded = true;
  updateGeneratorNavVisibility();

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
    const prevPort = document.getElementById('preview-portrait-player');
    if (prevPort) prevPort.pause();

    const projectName = meta.file_name.replace(/\.[^/.]+$/, "");
    const prefGpu = document.getElementById('setting-gpu')?.value || 'auto';
    const chosenAspect = deckState.selectedAspectRatio || document.getElementById('clip-aspect-select')?.value || '9:16';
    const chosenCount = parseInt(document.getElementById('deck-clip-count')?.value, 10) || 1;
    const chosenMinDur = parseInt(document.getElementById('deck-min-dur')?.value, 10) || 30;
    const chosenMaxDur = parseInt(document.getElementById('deck-max-dur')?.value, 10) || 60;
    const chosenContentType = document.getElementById('deck-content-type-select')?.value || 'podcast';
    const chosenGenre = document.getElementById('genre-select')?.value || 'general';
    const chosenCustom = document.getElementById('custom-genre-input')?.value || '';

    state.currentVideoPath = meta.file_path;
    state.videoLoaded = true;
    updateGeneratorNavVisibility();
    state.currentProject = {
      version: '2.0.4',
      project_id: `proj_${Date.now()}`,
      name: projectName,
      created_at: new Date().toISOString(),
      last_modified: new Date().toISOString(),
      source_media: meta,
      settings: {
        aspect_ratio: chosenAspect,
        crop_mode: (chosenAspect === '16:9' ? 'fit' : 'crop'),
        resolution: '1080p',
        crop_x_percent: 0.5,
        genre: chosenGenre,
        content_type: chosenContentType,
        custom_style: chosenCustom,
        clip_count: chosenCount,
        min_duration_sec: chosenMinDur,
        max_duration_sec: chosenMaxDur,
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

    // Update Header and Generator Elements
    const activeProjEl = document.getElementById('active-project-name');
    if (activeProjEl) activeProjEl.textContent = projectName;
    const genTitleEl = document.getElementById('gen-video-title');
    if (genTitleEl) genTitleEl.textContent = meta.file_name;
    const genDurEl = document.getElementById('gen-video-duration-pill');
    if (genDurEl) genDurEl.textContent = formatShortTime(meta.duration_ms);
    const fileSizeMb = (meta.file_size_bytes / (1024 * 1024)).toFixed(1);
    const genSpecsEl = document.getElementById('gen-video-specs');
    if (genSpecsEl) genSpecsEl.textContent = `${fileSizeMb} MB • ${formatShortTime(meta.duration_ms)} • ${meta.width}x${meta.height}`;
    const specsLabelEl = document.getElementById('video-specs-label');
    if (specsLabelEl) specsLabelEl.textContent = `${meta.width}x${meta.height} | ${meta.fps}fps | ${meta.video_codec.toUpperCase()}`;

    // Update dynamic timecode
    try {
      const deck1Timecode = document.getElementById('deck1-timecode');
      if (deck1Timecode) {
        deck1Timecode.textContent = `00:00 / ${formatTime((meta.duration_ms || 0) / 1000.0)}`;
      }
    } catch (e) {
      console.warn('Error updating deck1Timecode:', e);
    }

    // Load video player URIs safely
    const localUrl = toLocalVideoUrl(meta.file_path);
    if (videoPlayer) {
      videoPlayer.src = localUrl;
      videoPlayer.load();
    }
    if (thumbPreviewPlayer) thumbPreviewPlayer.src = localUrl;
    if (prevPort) {
      prevPort.src = localUrl;
      prevPort.load();
    }
    const tplPort = document.getElementById('tpl-preview-player');
    if (tplPort) tplPort.src = localUrl;

    // Switch to Clip Generator View, Step 1
    switchView('view-generator');
    setGeneratorStep(1);

    // Apply active preview aspect ratio framing
    applyPreviewAspectRatio(chosenAspect);

    // Instantly persist project to SQLite database
    window.api.saveProject(state.currentProject, null).catch(err => console.warn('Project auto-save error:', err));

    updateSourceAspectRatioLabel();
    updateCropOverlay();
    applySubtitlePresetStyle();
    resetTranscriptBoxToPrompt();
    setActiveCropMode(chosenAspect === '16:9' ? 'fit' : 'crop');
    updateBottomBar({ title: 'Video Ready', detail: `${meta.file_name} (${formatShortTime(meta.duration_ms)})`, status: 'online' });
    showToast(`Loaded ${meta.file_name} (${formatShortTime(meta.duration_ms)}). Video ready for AI clipping!`, 'success');

  } catch (err) {
    log('error', `Media probe failed: ${err.message}`);
    showToast(`Failed to open media: ${err.message}`, 'error');
    updateBottomBar({ title: 'Error', detail: err.message, status: 'error' });
    if (!state.currentProject || !state.currentProject.source_media) {
      state.currentVideoPath = null;
      state.videoLoaded = false;
      updateGeneratorNavVisibility();
    }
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
                  showToast('Hardware accelerated AI speech model ready!', 'success');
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

function getModelDisplayName(modelId, isArc = false) {
  const norm = (modelId === 'base' || modelId === 'base.en' || modelId === 'v1') ? 'Model V1 (Standard)' : 'Model V2 (Enhanced)';
  return isArc ? `${norm} [Hardware Accelerated]` : norm;
}
window.getModelDisplayName = getModelDisplayName;

// ==================== WHISPER MODEL RESOLUTION HELPERS ====================
function getDownloadedWhisperModels() {
  const models = state.whisperModels || (currentToolsData?.whisper?.models) || [];
  return models.filter(m => !!(m.installed || m.openvino_installed));
}

async function ensureWhisperModelsLoaded() {
  try {
    await refreshToolsStatus();
  } catch (e) {
    console.warn('refreshToolsStatus failed in ensureWhisperModelsLoaded:', e);
  }
  return getDownloadedWhisperModels();
}

function selectDeckModel(modelKey) {
  const cardV1 = document.getElementById('card-model-v1');
  const cardV2 = document.getElementById('card-model-v2');
  const langSelect = document.getElementById('model-language-select');
  const key = (modelKey === 'v2') ? 'v2' : 'v1';
  const targetCard = (key === 'v2') ? cardV2 : cardV1;

  // If the target model card is locked (not downloaded), do not select!
  if (targetCard && targetCard.classList.contains('is-locked')) {
    const modelName = (key === 'v2') ? 'Model V2 (Enhanced)' : 'Model V1 (Standard)';
    showToast(`${modelName} is not downloaded yet. Click Download to install or choose your previously downloaded folder.`, 'warning', 4500);
    showEngineSetupModal();
    return;
  }

  if (key === 'v1') {
    deckState.selectedModel = 'v1';
    if (cardV1) cardV1.classList.add('selected');
    if (cardV2) cardV2.classList.remove('selected');
    state.preferredWhisperModel = 'base';
  } else {
    deckState.selectedModel = 'v2';
    if (cardV2) cardV2.classList.add('selected');
    if (cardV1) cardV1.classList.remove('selected');
    state.preferredWhisperModel = 'large-v3-turbo';
  }

  const whisperModelEl = document.getElementById('setting-whisper-model');
  if (whisperModelEl) {
    const val = (key === 'v2') ? 'large-v3-turbo' : 'base';
    const hasOption = Array.from(whisperModelEl.options).some(o => o.value === val);
    if (hasOption) whisperModelEl.value = val;
  }
  if (langSelect) {
    langSelect.disabled = false;
  }
}

function syncDeckModelWithDownloaded() {
  const downloaded = getDownloadedWhisperModels();
  const cardV1 = document.getElementById('card-model-v1');
  const cardV2 = document.getElementById('card-model-v2');
  const lockBadgeV1 = document.getElementById('model-v1-lock-badge');
  const lockBadgeV2 = document.getElementById('model-v2-lock-badge');

  const hasV1 = !!(downloaded && downloaded.some(m => m.id === 'base' || m.id === 'base.en'));
  const hasV2 = !!(downloaded && downloaded.some(m => m.id === 'large-v3-turbo' || m.id === 'large-v3'));

  // Update Model V1 lock state
  if (cardV1) {
    if (!hasV1) {
      cardV1.classList.add('is-locked');
      cardV1.classList.remove('selected');
      if (lockBadgeV1) lockBadgeV1.style.display = 'inline-flex';
      cardV1.setAttribute('title', 'Model V1 is not downloaded yet. Click to setup or locate existing folder.');
    } else {
      cardV1.classList.remove('is-locked');
      if (lockBadgeV1) lockBadgeV1.style.display = 'none';
      cardV1.setAttribute('title', 'Model V1 — Everyday speed & standard transcription');
    }
  }

  // Update Model V2 lock state
  if (cardV2) {
    if (!hasV2) {
      cardV2.classList.add('is-locked');
      cardV2.classList.remove('selected');
      if (lockBadgeV2) lockBadgeV2.style.display = 'inline-flex';
      cardV2.setAttribute('title', 'Model V2 is not downloaded yet. Click to setup or locate existing folder.');
    } else {
      cardV2.classList.remove('is-locked');
      if (lockBadgeV2) lockBadgeV2.style.display = 'none';
      cardV2.setAttribute('title', 'Model V2 — Enhanced precision & multilingual transcription');
    }
  }

  // If user did not download any version: LOCK BOTH!
  if (!hasV1 && !hasV2) {
    deckState.selectedModel = null;
    return;
  }

  // If currently selected model is valid and downloaded, keep it selected
  const chosenKey = deckState.selectedModel;
  if (chosenKey === 'v2' && hasV2) {
    selectDeckModel('v2');
  } else if (chosenKey === 'v1' && hasV1) {
    selectDeckModel('v1');
  } else if (hasV1) {
    selectDeckModel('v1');
  } else if (hasV2) {
    selectDeckModel('v2');
  }
}

function getEffectiveWhisperModel() {
  const downloaded = getDownloadedWhisperModels();
  const chosenKey = deckState.selectedModel || 'v1';
  const preferredIds = (chosenKey === 'v2') ? ['large-v3-turbo'] : ['base', 'base.en'];

  // 1. Check if user's chosen deck model is downloaded
  const match = downloaded.find(m => preferredIds.includes(m.id));
  if (match) return match.id;

  // 2. If user's chosen model isn't downloaded, fall back to any downloaded model
  if (downloaded.length > 0) {
    return downloaded[0].id;
  }

  // 3. Fallback default if nothing is downloaded yet
  return (chosenKey === 'v2') ? 'large-v3-turbo' : 'base';
}

if (typeof window !== 'undefined') {
  window.getDownloadedWhisperModels = getDownloadedWhisperModels;
  window.getEffectiveWhisperModel = getEffectiveWhisperModel;
  window.selectDeckModel = selectDeckModel;
  window.syncDeckModelWithDownloaded = syncDeckModelWithDownloaded;
  window.ensureWhisperModelsLoaded = ensureWhisperModelsLoaded;
}

// ==================== TRANSCRIPTION ====================
function resetTranscriptBoxToPrompt() {
  state.currentTranscript = null;
  state.totalChunks = 1;
  state.currentChunkIndex = 0;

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

  const packetBox = document.getElementById('packet-preview-box');
  if (packetBox) {
    packetBox.textContent = 'Prompt packet ready. Transcribe video audio to generate prompt...';
  }
  const aiJson = document.getElementById('ai-json-input');
  if (aiJson) {
    aiJson.value = '';
  }
  const chunkControls = document.getElementById('packet-chunk-controls');
  if (chunkControls) {
    chunkControls.style.display = 'none';
  }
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
        const hasAnyModel = getDownloadedWhisperModels().length > 0;
        if (!hasAnyModel && arcStatus.model && !arcStatus.model.installed) {
          await showIntelArcDownloadModal(arcStatus);
        }
      }
    } catch (e) {
      console.warn('Intel Arc status check error:', e);
    }
  }

  await ensureWhisperModelsLoaded();
  const downloadedModels = getDownloadedWhisperModels();

  if (downloadedModels.length === 0) {
    showToast('No speech model downloaded yet. Please download one in Settings > Installation & Tools.', 'warning', 6000);
    switchView('view-settings');
    document.querySelectorAll('.settings-nav-tabs .settings-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.settings-tab-content').forEach(c => c.classList.remove('active'));
    const installBtn = document.querySelector('.settings-tab-btn[data-tab="tab-content-installation"]');
    if (installBtn) installBtn.classList.add('active');
    const installContent = document.getElementById('tab-content-installation');
    if (installContent) installContent.classList.add('active');
    return;
  }

  // Check if chosen model is downloaded; if not, notify and switch to available model
  const chosenKey = deckState.selectedModel || 'v1';
  const targetIds = (chosenKey === 'v2') ? ['large-v3-turbo'] : ['base', 'base.en'];
  const hasTarget = downloadedModels.some(m => targetIds.includes(m.id));
  if (!hasTarget) {
    const fallbackId = downloadedModels[0].id;
    const fallbackName = (fallbackId === 'large-v3-turbo') ? 'Model V2 (Enhanced)' : 'Model V1 (Standard)';
    const chosenName = (chosenKey === 'v2') ? 'Model V2 (Enhanced)' : 'Model V1 (Standard)';
    showToast(`${chosenName} is not installed. Using ${fallbackName} instead.`, 'info', 4000);
    selectDeckModel(fallbackId === 'large-v3-turbo' ? 'v2' : 'v1');
  }

  const modelSize = getEffectiveWhisperModel();
  const videoPath = state.currentProject.source_media.file_path;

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
    detail: `${getModelDisplayName(modelSize)} processing audio`,
    percent: 10,
    status: 'busy',
    showCancel: true
  });

  log('info', `Starting speech transcription with ${getModelDisplayName(modelSize)}...`);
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
    const selectedLang = deckState.selectedLanguage || document.getElementById('model-language-select')?.value || 'auto';
    const res = await window.api.transcribeMedia({
      video_path: videoPath,
      model_size: modelSize,
      language: (selectedLang && selectedLang !== 'auto') ? selectedLang : undefined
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
    if (typeof checkPendingUpdateModal === 'function') checkPendingUpdateModal();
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
const generateManualHandoffPrompt = function(idx) { return fetchAndDisplayChunk(idx || 0); };
const generateManualHandoffPacket = function(idx) { return fetchAndDisplayChunk(idx || 0); };

async function fetchAndDisplayChunk(chunkIdx) {
  const genre = document.getElementById('genre-select')?.value || 'general';
  const contentType = document.getElementById('deck-content-type-select')?.value || deckState.contentType || 'podcast';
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
      const focusLine = customStyle ? `\n[Editorial focus: "${customStyle}"]` : '';
      previewBox.textContent = `[Request: exactly ${clipCount} ${contentType.replace(/_/g, ' ')} clips, ${minDur}–${maxDur} seconds each]${focusLine}\n\nThe complete prompt will appear here after transcription finishes.`;
    }
    return;
  }
  try {
    const toggleHook = document.getElementById('toggle-hook-context');
    const toggleSilences = document.getElementById('toggle-remove-silences');
    const toggleCensor = document.getElementById('toggle-auto-censor');
    const hookDur = parseFloat(document.getElementById('hook-duration-select')?.value) || 3.0;

    const packetRes = await window.api.getManualHandoffPacket({
      transcript: state.currentTranscript,
      genre: genre,
      content_type: contentType,
      custom_style: customStyle,
      clip_count: clipCount,
      min_duration_sec: minDur,
      max_duration_sec: maxDur,
      chunk_index: chunkIdx || 0,
      single_prompt: true,
      hook_to_context: toggleHook ? toggleHook.checked : false,
      hook_duration_sec: hookDur,
      remove_silences: toggleSilences ? toggleSilences.checked : false,
      auto_censor: toggleCensor ? toggleCensor.checked : false,
      censor_words: (typeof activeCensorWords !== 'undefined' && activeCensorWords.length > 0) ? activeCensorWords : undefined
    });

    const packet = packetRes?.packet;
    const previewBox = document.getElementById('packet-preview-box');
    if (previewBox && packet) {
      previewBox.textContent = packet.packet_text || '';
    }
    state.totalChunks = packet?.total_chunks || 1;
    state.currentChunkIndex = (packet?.current_chunk || 1) - 1;

    const chunkControls = document.getElementById('packet-chunk-controls');
    const chunkInfoLabel = document.getElementById('chunk-info-label');
    if (chunkControls) {
      if (state.totalChunks > 1) {
        chunkControls.style.display = 'flex';
        if (chunkInfoLabel) chunkInfoLabel.textContent = `Part ${state.currentChunkIndex + 1} of ${state.totalChunks}`;
      } else {
        chunkControls.style.display = 'none';
      }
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

  // Sanitize smart/curly quotes & invisible spaces commonly introduced when copying from Claude or web
  const sanitizedText = rawText
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB\uFF02]/g, '"')
    .replace(/\uFEFF/g, '')
    .replace(/\u200B/g, '')
    .replace(/\u00A0/g, ' ');

  const mediaDurMs = state.currentProject.source_media.duration_ms;
  const minDur = parseInt(document.getElementById('deck-min-dur')?.value, 10) || 
                 state.currentProject?.settings?.min_duration_sec || 
                 parseInt(document.getElementById('setting-min-dur')?.value, 10) || 15;
  const maxDur = parseInt(document.getElementById('deck-max-dur')?.value, 10) || 
                 state.currentProject?.settings?.max_duration_sec || 
                 parseInt(document.getElementById('setting-max-dur')?.value, 10) || 60;
  const requestedClipCount = Math.min(50, Math.max(1, parseInt(document.getElementById('deck-clip-count')?.value, 10) || state.currentProject?.settings?.clip_count || 1));
  const contentType = document.getElementById('deck-content-type-select')?.value || deckState.contentType || 'podcast';

  updateBottomBar({ title: 'Validating Clips', detail: 'Parsing JSON response...', status: 'busy' });

  try {
    const res = await window.api.validateAIResponse({
      raw_text: sanitizedText,
      media_duration_ms: mediaDurMs,
      min_duration_sec: minDur,
      max_duration_sec: maxDur,
      requested_clip_count: requestedClipCount,
      content_type: contentType
    });

    if (!Array.isArray(res?.clips) || res.clips.length !== requestedClipCount) {
      const actualCount = Array.isArray(res?.clips) ? res.clips.length : 0;
      throw new Error(`The AI returned ${actualCount} valid clips; exactly ${requestedClipCount} were requested. Update the response and try again.`);
    }
    if (contentType === 'montage_mixup' && res.clips.some(clip => {
      if (!Array.isArray(clip.segments) || clip.segments.length < 2) return true;
      const assembledMs = clip.segments.reduce((sum, segment) => sum + Math.max(0, (segment.end_ms || 0) - (segment.start_ms || 0)), 0);
      return assembledMs < minDur * 1000 || assembledMs > maxDur * 1000;
    })) {
      throw new Error(`Each Montage Mixup needs at least two valid segments and a combined duration between ${minDur} and ${maxDur} seconds.`);
    }

    state.currentProject.settings.content_type = contentType;
    state.currentProject.settings.clip_count = requestedClipCount;
    state.currentProject.settings.min_duration_sec = minDur;
    state.currentProject.settings.max_duration_sec = maxDur;
    res.clips.forEach(applyGeneratorStyleToClip);

    const activeCropMode = state.currentProject?.settings?.crop_mode || 'crop';
    res.clips.forEach(clip => {
      clip.crop_mode = clip.crop_mode || activeCropMode;
    });

    const isSilencesEnabled = document.getElementById('toggle-remove-silences')?.checked || false;
    const isHookEnabled = document.getElementById('toggle-hook-context')?.checked || false;
    const isCensorEnabled = document.getElementById('toggle-auto-censor')?.checked || false;
    const censorStyle = document.getElementById('censor-text-style-select')?.value || 'f_star_k';
    const censorSound = document.getElementById('censor-sound-effect-select')?.value || 'beep';
    const sens = document.getElementById('silence-sensitivity-select')?.value || 'balanced';
    const minPause = parseInt(document.getElementById('silence-min-pause-input')?.value, 10) || 500;
    const retainPause = parseInt(document.getElementById('silence-retain-pause-input')?.value, 10) || 250;
    const protectAudio = document.getElementById('check-silence-protect-non-speech')?.checked ?? true;
    const replayHook = document.getElementById('check-replay-hook-in-context')?.checked ?? true;

    if (isSilencesEnabled && state.currentProject?.source_media?.file_path) {
      updateBottomBar({ title: 'Analyzing Speech Pauses', detail: 'Running Silero VAD...', status: 'busy' });
      for (const clip of res.clips) {
        try {
          const silRes = await window.api.detectSilences({
            audio_path: state.currentProject.source_media.file_path,
            clip_start_ms: clip.start_ms,
            clip_end_ms: clip.end_ms,
            sensitivity: sens,
            min_pause_ms: minPause,
            retained_pause_ms: retainPause,
            protect_non_speech: protectAudio
          });
          if (silRes && silRes.silences) {
            clip.detected_silences = silRes.silences;
          }
        } catch (e) {
          console.warn('Silence detection error on clip:', e);
        }
      }
    }

    const allWords = (state.currentTranscript?.segments || []).flatMap(s => s.words || []);
    for (const clip of res.clips) {
      if (isSilencesEnabled || isHookEnabled || isCensorEnabled || clip.edit_plan || (Array.isArray(clip.segments) && clip.segments.length > 0)) {
        const clipWords = allWords.filter(w => w.end_ms > clip.start_ms && w.start_ms < clip.end_ms);
        const hookStart = clip.hook_start_ms !== undefined ? clip.hook_start_ms : null;
        const hookEnd = clip.hook_end_ms !== undefined ? clip.hook_end_ms : null;

        if (typeof buildClientEditPlan === 'function') {
          const plan = buildClientEditPlan({
            clipId: clip.id,
            clipStartMs: clip.start_ms,
            clipEndMs: clip.end_ms,
            segments: clip.segments,
            hookStartMs: isHookEnabled ? hookStart : null,
            hookEndMs: isHookEnabled ? hookEnd : null,
            replayHookInContext: replayHook,
            silences: isSilencesEnabled ? (clip.detected_silences || []) : [],
            censorIntervals: [],
            censorSoundEffect: censorSound
          });
          clip.edit_plan = plan;

          if (typeof remapTranscriptWords === 'function') {
            clip.remapped_words = remapTranscriptWords(
              clipWords,
              plan,
              isCensorEnabled ? (activeCensorWords || []) : [],
              isCensorEnabled ? censorStyle : 'original'
            );
            if (isCensorEnabled) {
              clip.censored_intervals = clip.remapped_words
                .filter(w => w.is_censored)
                .map(w => ({
                  start_ms: w.start_ms,
                  end_ms: w.end_ms,
                  source_start_ms: w.source_start_ms,
                  source_end_ms: w.source_end_ms,
                  word: w.raw_word,
                  replacement_text: w.word
                }));
            }
          }
        }
      }
    }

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

    const durSec = getEffectiveClipDurationMs(clip) / 1000.0;
    const planDurMs = clip.edit_plan ? (clip.edit_plan.outputDurationMs || clip.edit_plan.output_duration_ms) : null;
    const effDurSec = (planDurMs && planDurMs > 0) ? (planDurMs / 1000.0) : durSec;
    const scoreVal = Math.round((clip.score > 1 ? clip.score : clip.score * 100) || 85);
    const captionText = (clip.custom_subtitle_text !== undefined && clip.custom_subtitle_text !== null)
      ? clip.custom_subtitle_text
      : getClipTranscriptText(clip);
    const safeTitle = escapeHtml(clip.title || '');
    const safeRationale = escapeHtml(clip.rationale || clip.hook || 'High engagement viral hook');
    const safeCaption = escapeHtml(captionText || '');
    const montageSegments = Array.isArray(clip.segments) ? clip.segments : [];
    const segmentSequenceHtml = montageSegments.length > 1
      ? `<div class="clip-sequence-preview"><span class="clip-sequence-label">Playback sequence</span><span class="clip-sequence-parts">${montageSegments.map((segment, index) => {
        const start = formatShortTime(segment.start_ms || 0);
        const end = formatShortTime(segment.end_ms || 0);
        const role = escapeHtml(segment.role || `Moment ${index + 1}`);
        return `<span class="clip-sequence-part" title="${role}">${index + 1}. ${start}–${end}</span>`;
      }).join('')}</span></div>`
      : '';

    const isAccepted = clip.status === 'accepted' || clip.status === 'edited';
    const hookInfo = getClipHookInfo(clip);

    card.innerHTML = `
      <div class="clip-card-header">
        <input type="checkbox" class="checkbox-clip" ${isAccepted ? 'checked' : ''} title="Include in batch export">
        <div class="clip-thumb-box">
          <span class="clip-thumb-badge">${Math.round(effDurSec)}s</span>
        </div>
        <input type="text" class="clip-title-input" value="${safeTitle}">
        <span class="score-badge">${scoreVal}</span>
      </div>

      <div class="clip-meta-row">
        <span class="clip-meta-pill">⏱ ${formatShortTime(clip.start_ms)} - ${formatShortTime(clip.end_ms)}</span>
        <span class="clip-meta-pill">Duration: ${effDurSec.toFixed(1)}s</span>
        ${(Math.abs(effDurSec - durSec) >= 0.5) ? `<span class="clip-meta-pill" style="opacity:0.75;" title="Original selected span">Base: ${durSec.toFixed(1)}s</span>` : ''}
        ${hookInfo ? `
          <span class="clip-meta-pill" style="color: #c084fc; border-color: rgba(192, 132, 252, 0.35); background: rgba(192, 132, 252, 0.08);">🎣 Hook: ${formatShortTime(hookInfo.hookStartMs)} - ${formatShortTime(hookInfo.hookEndMs)}</span>
        ` : ''}
      </div>

      ${segmentSequenceHtml}

      <div class="clip-rationale-text">
        "${safeRationale}"
      </div>

      <div style="display: flex; flex-direction: column; gap: 4px;">
        <span style="font-size: 10px; color: var(--text-dim);">Captions & Subtitles:</span>
        <textarea class="clip-sub-input" placeholder="Edit caption text...">${safeCaption}</textarea>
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

function getClipHookInfo(clip) {
  if (!clip) return null;
  if (clip.hook_enabled === false) return null;

  const hookToggle = document.getElementById('toggle-hook-context');
  let isHookEnabled = false;

  if (state.currentProject?.settings?.hook_to_context_enabled !== undefined) {
    isHookEnabled = Boolean(state.currentProject.settings.hook_to_context_enabled);
  } else if (hookToggle) {
    isHookEnabled = hookToggle.checked;
  } else {
    isHookEnabled = Boolean(clip.hook_start_ms !== undefined && clip.hook_start_ms !== null);
  }

  // If edit_plan has a valid hook segment
  if (clip.edit_plan && clip.edit_plan.hookEnabled && Array.isArray(clip.edit_plan.segments)) {
    const hookSeg = clip.edit_plan.segments.find(s => s.role === 'hook');
    if (hookSeg && hookSeg.sourceEndMs > hookSeg.sourceStartMs) {
      return {
        hookStartMs: hookSeg.sourceStartMs,
        hookEndMs: hookSeg.sourceEndMs,
        contextStartMs: clip.start_ms,
        contextEndMs: clip.end_ms
      };
    }
  }

  if (!isHookEnabled) return null;

  // Check hook_start_ms and hook_end_ms directly
  if (clip.hook_start_ms !== undefined && clip.hook_start_ms !== null &&
      clip.hook_end_ms !== undefined && clip.hook_end_ms !== null &&
      clip.hook_end_ms > clip.hook_start_ms) {
    return {
      hookStartMs: clip.hook_start_ms,
      hookEndMs: clip.hook_end_ms,
      contextStartMs: clip.start_ms,
      contextEndMs: clip.end_ms
    };
  }
  return null;
}

function rebuildClipEditPlan(clip) {
  if (!clip) return;
  const hookToggle = document.getElementById('toggle-hook-context');
  const silencesToggle = document.getElementById('toggle-remove-silences');
  const censorToggle = document.getElementById('toggle-auto-censor');
  const s = state.currentProject?.settings || {};

  const isHookEnabled = (s.hook_to_context_enabled !== undefined)
    ? Boolean(s.hook_to_context_enabled)
    : (hookToggle ? hookToggle.checked : Boolean(clip.hook_start_ms !== undefined && clip.hook_start_ms !== null));

  const isSilencesEnabled = (s.remove_silences_enabled !== undefined)
    ? Boolean(s.remove_silences_enabled)
    : (silencesToggle ? silencesToggle.checked : false);

  const isCensorEnabled = (s.auto_censor_enabled !== undefined)
    ? Boolean(s.auto_censor_enabled)
    : (censorToggle ? censorToggle.checked : false);

  const replayHook = document.getElementById('check-replay-hook-in-context')?.checked ?? (s.replay_hook_in_context ?? true);
  const censorSound = document.getElementById('censor-sound-effect-select')?.value || (s.censor_sound_effect || 'beep');
  const minPause = parseInt(document.getElementById('silence-min-pause-input')?.value, 10) || (s.silence_min_pause_ms || 500);
  const retainPause = parseInt(document.getElementById('silence-retain-pause-input')?.value, 10) || (s.silence_retained_pause_ms || 250);
  const censorStyle = document.getElementById('censor-text-style-select')?.value || (s.censor_caption_style || 'f_star_k');

  const hasHook = Boolean(isHookEnabled && clip.hook_start_ms !== undefined && clip.hook_start_ms !== null && clip.hook_end_ms > clip.hook_start_ms && (Math.min(clip.end_ms, clip.hook_end_ms) - Math.max(clip.start_ms, clip.hook_start_ms) >= 1000));
  const hasSilences = Boolean(isSilencesEnabled && clip.detected_silences && clip.detected_silences.length > 0);
  const hasCensor = Boolean(isCensorEnabled);
  const hasSegments = Boolean(Array.isArray(clip.segments) && clip.segments.length > 0);

  if (!hasHook && !hasSilences && !hasCensor && !hasSegments) {
    clip.edit_plan = null;
    clip.remapped_words = null;
    return;
  }

  if (typeof buildClientEditPlan === 'function') {
    clip.edit_plan = buildClientEditPlan({
      clipId: clip.id,
      clipStartMs: clip.start_ms,
      clipEndMs: clip.end_ms,
      segments: clip.segments,
      hookStartMs: hasHook ? clip.hook_start_ms : null,
      hookEndMs: hasHook ? clip.hook_end_ms : null,
      hookToContextEnabled: hasHook,
      replayHookInContext: replayHook,
      removeSilences: hasSilences,
      minPauseMs: minPause,
      retainedPauseMs: retainPause,
      silences: hasSilences ? (clip.detected_silences || []) : [],
      censorIntervals: clip.censored_intervals || [],
      censorSoundEffect: censorSound,
      autoCensor: hasCensor
    });

    if (typeof remapTranscriptWords === 'function' && state.currentTranscript?.segments) {
      const allWords = state.currentTranscript.segments.flatMap(s => s.words || []);
      const clipWords = allWords.filter(w => w.end_ms > clip.start_ms && w.start_ms < clip.end_ms);
      clip.remapped_words = remapTranscriptWords(
        clipWords,
        clip.edit_plan,
        hasCensor ? (activeCensorWords || []) : [],
        censorStyle
      );
    }
  }
}

function updateHookPreviewBadge() {
  const badge = document.getElementById('preview-hook-badge');
  const activeClip = getActiveClip();
  const hookInfo = getClipHookInfo(activeClip);
  if (!badge) return;
  if (hookInfo && state.clipPlaybackPhase === 'hook') {
    badge.style.display = 'block';
  } else {
    badge.style.display = 'none';
  }
}

function syncPlaybackPhaseAfterSeek() {
  const activeClip = getActiveClip();
  const hookInfo = getClipHookInfo(activeClip);
  if (hookInfo) {
    const seekMs = videoPlayer.currentTime * 1000;
    if (seekMs >= hookInfo.hookStartMs - 50 && seekMs <= hookInfo.hookEndMs) {
      state.clipPlaybackPhase = 'hook';
    } else {
      state.clipPlaybackPhase = 'context';
    }
    updateHookPreviewBadge();
  }
}

function selectClip(clipId) {
  if (state.activeClipId !== clipId) {
    state.currentSegmentIndex = 0;
    state.pendingSegmentSeek = false;
  }
  state.activeClipId = clipId;
  const clip = getActiveClip();
  if (!clip) return;

  const hookToggle = document.getElementById('toggle-hook-context');
  const silencesToggle = document.getElementById('toggle-remove-silences');
  const censorToggle = document.getElementById('toggle-auto-censor');
  const s = state.currentProject?.settings || {};

  const isHookEnabled = (s.hook_to_context_enabled !== undefined)
    ? Boolean(s.hook_to_context_enabled)
    : (hookToggle ? hookToggle.checked : Boolean(clip.hook_start_ms !== undefined && clip.hook_start_ms !== null));

  const isSilencesEnabled = (s.remove_silences_enabled !== undefined)
    ? Boolean(s.remove_silences_enabled)
    : (silencesToggle ? silencesToggle.checked : false);

  const isCensorEnabled = (s.auto_censor_enabled !== undefined)
    ? Boolean(s.auto_censor_enabled)
    : (censorToggle ? censorToggle.checked : false);

  const planIsStale = clip.edit_plan && (
    (clip.edit_plan.sourceStartMs !== clip.start_ms) ||
    (clip.edit_plan.sourceEndMs !== clip.end_ms) ||
    (Boolean(clip.edit_plan.hookEnabled) !== isHookEnabled) ||
    (Boolean(clip.edit_plan.silenceRemovalEnabled) !== isSilencesEnabled) ||
    (Boolean(clip.edit_plan.censorEnabled) !== isCensorEnabled)
  );

  if ((!clip.edit_plan && (isHookEnabled || isSilencesEnabled || isCensorEnabled || (Array.isArray(clip.segments) && clip.segments.length > 0))) || planIsStale) {
    rebuildClipEditPlan(clip);
  }

  document.querySelectorAll('.clip-card').forEach(c => {
    c.classList.toggle('active', c.dataset.clipId === clipId);
  });

  const activeCard = document.querySelector(`.clip-card[data-clip-id="${clipId}"]`);
  if (activeCard) {
    activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  const targetSec = (clip.start_ms || 0) / 1000.0;
  const hookInfo = getClipHookInfo(clip);
  const clipSegments = getClipSourceSegments(clip);
  const playheadSec = clipSegments.length > 1
    ? clipSegments[0].startMs / 1000.0
    : (hookInfo ? (hookInfo.hookStartMs / 1000.0) : targetSec);
  state.clipPlaybackPhase = hookInfo ? 'hook' : 'context';

  try {
    const hasEditing = Boolean(
      clip.preview_video_path ||
      (clip.edit_plan && (clip.detected_silences?.length > 0 || clip.hook_start_ms !== undefined || clip.censored_intervals?.length > 0))
      || clipSegments.length > 1
    );
    if (hasEditing && clip.preview_video_path) {
      const previewUrl = toLocalVideoUrl(clip.preview_video_path);
      if (videoPlayer.src !== previewUrl) {
        videoPlayer.src = previewUrl;
        videoPlayer.load();
      }
      state.clipPlaybackPhase = 'proxy';
      queuePreviewSeek(0);
    } else if (state.currentProject && state.currentProject.source_media) {
      const srcUrl = toLocalVideoUrl(state.currentProject.source_media.file_path);
      if (videoPlayer.src !== srcUrl) {
        videoPlayer.src = srcUrl;
        videoPlayer.load();
      }
      state.pendingSegmentSeek = clipSegments.length > 1;
      queuePreviewSeek(playheadSec);
    }
  } catch (err) {
    console.warn('Could not set videoPlayer.currentTime:', err);
  }

  updateHookPreviewBadge();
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

  // Restore clip's logo / watermark overlay
  updateLogoOverlayForActiveClip();

  // If advanced customizer sidebar is open, sync its inputs with the newly active clip
  const advSidebar = document.getElementById('advanced-editor-sidebar');
  if (advSidebar && advSidebar.style.display !== 'none') {
    syncSidebarFromActiveClip();
  }

  // Force synchronous UI synchronization for transport timecode, playhead, and subtitle preview
  handleVideoTimeUpdate();
}

function getActiveClip() {
  if (!state.currentProject || !state.currentProject.clips) return null;
  return state.currentProject.clips.find(c => c.id === state.activeClipId);
}

function queuePreviewSeek(seconds) {
  const target = Number(seconds);
  if (!videoPlayer || !Number.isFinite(target) || target < 0) return false;
  state.pendingVideoSeekSec = target;
  return flushQueuedPreviewSeek();
}

function flushQueuedPreviewSeek() {
  if (!videoPlayer || state.pendingVideoSeekSec === null || videoPlayer.readyState < 1) return false;
  const duration = Number.isFinite(videoPlayer.duration) && videoPlayer.duration > 0 ? videoPlayer.duration : null;
  const target = duration === null ? state.pendingVideoSeekSec : Math.min(state.pendingVideoSeekSec, duration);
  try {
    videoPlayer.currentTime = target;
    state.pendingVideoSeekSec = null;
    return true;
  } catch (err) {
    // Metadata can be reported before the media element is seekable; retry on canplay.
    return false;
  }
}

function getClipSourceSegments(clip) {
  const planSegments = clip?.edit_plan?.segments;
  const sourceSegments = Array.isArray(planSegments) && planSegments.length > 0
    ? planSegments
    : (Array.isArray(clip?.segments) ? clip.segments : []);
  return sourceSegments.map(segment => {
    const bounds = getSegmentSourceBounds(segment);
    return bounds ? { ...bounds, role: segment.role || 'context', original: segment } : null;
  }).filter(Boolean);
}

function markPendingSegmentSeek() {
  if (getClipSourceSegments(getActiveClip()).length > 1) state.pendingSegmentSeek = true;
}

// ==================== TIMELINE & SLIDERS ====================
function syncTimelineSlidersWithActiveClip() {
  const clip = getActiveClip();
  if (!clip || !state.currentProject) return;

  const totalDurMs = state.currentProject.source_media.duration_ms;
  trimStartSlider.max = totalDurMs;
  trimEndSlider.max = totalDurMs;

  const clipSegments = getClipSourceSegments(clip);
  const hasMultiSegments = clipSegments.length > 1;
  trimStartSlider.disabled = hasMultiSegments;
  trimEndSlider.disabled = hasMultiSegments;
  const setInButton = document.getElementById('btn-set-in');
  const setOutButton = document.getElementById('btn-set-out');
  if (setInButton) {
    setInButton.disabled = hasMultiSegments;
    setInButton.title = hasMultiSegments ? 'In/Out trimming is unavailable for spliced clips.' : 'Set current time as In Point (I)';
  }
  if (setOutButton) {
    setOutButton.disabled = hasMultiSegments;
    setOutButton.title = hasMultiSegments ? 'In/Out trimming is unavailable for spliced clips.' : 'Set current time as Out Point (O)';
  }
  trimStartSlider.value = clip.start_ms;
  trimEndSlider.value = clip.end_ms;

  trimStartVal.textContent = formatShortTime(clip.start_ms);
  trimEndVal.textContent = formatShortTime(clip.end_ms);

  const durSec = getEffectiveClipDurationMs(clip) / 1000.0;
  timelineDurationLabel.textContent = `Selected Duration: ${durSec.toFixed(1)}s`;

  timelineClipRange.style.display = hasMultiSegments ? 'none' : 'block';
  timelineTrack.querySelectorAll('.timeline-segment-highlight').forEach(marker => marker.remove());
  if (hasMultiSegments && totalDurMs > 0) {
    clipSegments.forEach((segment, index) => {
      const marker = document.createElement('div');
      const roleClass = String(segment.role).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
      marker.className = `timeline-segment-highlight timeline-segment-${roleClass}`;
      marker.style.left = `${(segment.startMs / totalDurMs) * 100}%`;
      marker.style.width = `${Math.max(0.15, ((segment.endMs - segment.startMs) / totalDurMs) * 100)}%`;
      marker.style.zIndex = String(index + 1);
      marker.title = `${segment.role}: ${formatShortTime(segment.startMs)} - ${formatShortTime(segment.endMs)}`;
      timelineTrack.appendChild(marker);
    });
  } else if (totalDurMs > 0) {
    const leftPct = (clip.start_ms / totalDurMs) * 100;
    const widthPct = ((clip.end_ms - clip.start_ms) / totalDurMs) * 100;
    timelineClipRange.style.left = `${leftPct}%`;
    timelineClipRange.style.width = `${widthPct}%`;
  }

  const hookInfo = getClipHookInfo(clip);
  const timelineHookRange = document.getElementById('timeline-hook-range');
  if (timelineHookRange) {
    if (hookInfo && totalDurMs > 0) {
      const hookLeftPct = (hookInfo.hookStartMs / totalDurMs) * 100;
      const hookWidthPct = Math.max(0.5, ((hookInfo.hookEndMs - hookInfo.hookStartMs) / totalDurMs) * 100);
      timelineHookRange.style.display = 'block';
      timelineHookRange.style.left = `${hookLeftPct}%`;
      timelineHookRange.style.width = `${hookWidthPct}%`;
    } else {
      timelineHookRange.style.display = 'none';
    }
  }
}

function setClipInPoint() {
  const clip = getActiveClip();
  if (!clip) return;
  if (getClipSourceSegments(clip).length > 1) {
    showToast('In/Out trimming is unavailable for spliced clips.', 'info', 2000);
    return;
  }
  const curMs = Math.round(videoPlayer.currentTime * 1000);
  if (curMs >= clip.end_ms) {
    showToast('In point must be before Out point', 'warning', 2000);
    return;
  }
  clip.start_ms = curMs;
  clip.status = 'edited';
  rebuildClipEditPlan(clip);
  syncTimelineSlidersWithActiveClip();
  renderClipsDeck();
  debouncedSaveProject();
  showToast(`Trim In set to ${formatShortTime(curMs)}`, 'info', 1500);
}

function setClipOutPoint() {
  const clip = getActiveClip();
  if (!clip) return;
  if (getClipSourceSegments(clip).length > 1) {
    showToast('In/Out trimming is unavailable for spliced clips.', 'info', 2000);
    return;
  }
  const curMs = Math.round(videoPlayer.currentTime * 1000);
  if (curMs <= clip.start_ms) {
    showToast('Out point must be after In point', 'warning', 2000);
    return;
  }
  clip.end_ms = curMs;
  clip.status = 'edited';
  rebuildClipEditPlan(clip);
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
  rebuildClipEditPlan(clip);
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

  const activeClip = getActiveClip();
  const hookInfo = getClipHookInfo(activeClip);
  const previewSegments = getClipSourceSegments(activeClip);

  if (previewSegments.length > 1 && state.pendingSegmentSeek && !videoPlayer.seeking) {
    const resolvedIndex = resolveSourceSegmentIndex(previewSegments, curMs, state.currentSegmentIndex);
    if (resolvedIndex >= 0) state.currentSegmentIndex = resolvedIndex;
    state.pendingSegmentSeek = false;
  }

  if (hookInfo && state.clipPlaybackPhase === 'hook') {
    timecodeDisplay.innerHTML = `<span style="color:#c084fc; font-weight:700; margin-right:4px;">[Hook]</span>${formatMs(curMs)} / ${formatMs(totalMs)}`;
  } else {
    timecodeDisplay.textContent = `${formatMs(curMs)} / ${formatMs(totalMs)}`;
  }

  updateHookPreviewBadge();

  if (totalMs > 0) {
    const pct = (curMs / totalMs) * 100;
    timelinePlayhead.style.left = `${pct}%`;
    timelineProgress.style.width = `${pct}%`;
  }

  if (activeClip && state.isPlaying && !videoPlayer.seeking) {
    const isPlayingProxy = activeClip.preview_video_path && videoPlayer.src && videoPlayer.src.includes(encodeURI(activeClip.preview_video_path).replace(/%5C/g, '/'));
    if (isPlayingProxy) {
      if (totalMs > 0 && curMs >= totalMs - 150) {
        videoPlayer.currentTime = 0;
      }
    } else if (previewSegments.length > 1) {
      const segmentIndex = state.currentSegmentIndex;
      const segment = previewSegments[segmentIndex];
      if (!segment) {
        state.currentSegmentIndex = 0;
        state.pendingSegmentSeek = true;
        videoPlayer.currentTime = previewSegments[0].startMs / 1000.0;
        return;
      }

      if (curMs >= segment.endMs - 60) {
        const nextIndex = (segmentIndex + 1) % previewSegments.length;
        state.currentSegmentIndex = nextIndex;
        state.pendingSegmentSeek = true;
        videoPlayer.currentTime = previewSegments[nextIndex].startMs / 1000.0;
        return;
      }

      if (curMs < segment.startMs - 300) {
        const resolvedIndex = resolveSourceSegmentIndex(previewSegments, curMs, segmentIndex);
        if (resolvedIndex >= 0) state.currentSegmentIndex = resolvedIndex;
        const resolvedSegment = previewSegments[state.currentSegmentIndex];
        if (curMs < resolvedSegment.startMs - 300 || curMs > resolvedSegment.endMs + 250) {
          state.pendingSegmentSeek = true;
          videoPlayer.currentTime = resolvedSegment.startMs / 1000.0;
          return;
        }
      }
    } else if (hookInfo) {
      if (state.clipPlaybackPhase === 'hook') {
        if (curMs >= hookInfo.hookEndMs - 60) {
          // Hook finished! Seamlessly switch to context!
          state.clipPlaybackPhase = 'context';
          videoPlayer.currentTime = hookInfo.contextStartMs / 1000.0;
          updateHookPreviewBadge();
          return;
        } else if (curMs < hookInfo.hookStartMs - 500) {
          videoPlayer.currentTime = hookInfo.hookStartMs / 1000.0;
        }
      } else {
        // In context phase
        if (curMs >= hookInfo.contextEndMs - 60) {
          // Reached end of context: Loop back to preview Hook intro!
          state.clipPlaybackPhase = 'hook';
          videoPlayer.currentTime = hookInfo.hookStartMs / 1000.0;
          updateHookPreviewBadge();
          return;
        } else if (curMs < hookInfo.contextStartMs - 500) {
          videoPlayer.currentTime = hookInfo.contextStartMs / 1000.0;
        }
      }
    } else {
      if (curMs >= activeClip.end_ms) {
        videoPlayer.currentTime = activeClip.start_ms / 1000.0;
      } else if (curMs < activeClip.start_ms - 300) {
        videoPlayer.currentTime = activeClip.start_ms / 1000.0;
      }
    }
  }

  updateOnscreenTextVisibility(curMs);
  renderActiveSubtitles(curMs)
}

function findNearestClipSegment(curMs, activeClip) {
  if (!state.currentTranscript || !state.currentTranscript.segments || state.currentTranscript.segments.length === 0) {
    return null;
  }
  const segs = state.currentTranscript.segments;
  if (!activeClip) return null;

  let closest = null;
  let minDiff = Infinity;

  // Optimal O(log N) binary search to find starting segment index inside activeClip
  let low = 0;
  let high = segs.length - 1;
  let startIdx = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (segs[mid].end_ms >= activeClip.start_ms) {
      startIdx = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  // Scan only segments in the activeClip boundary window with early break
  for (let i = startIdx; i < segs.length; i++) {
    const s = segs[i];
    if (s.start_ms > activeClip.end_ms) break;
    if (s.end_ms >= activeClip.start_ms) {
      const diff = Math.abs(curMs - s.start_ms);
      if (diff < minDiff) {
        minDiff = diff;
        closest = s;
      }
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
const _onScreenTextTimingCache = new WeakMap();

function getOnScreenTextTimingWindow(clip) {
  if (!clip) return null;
  const plan = clip.edit_plan;
  const signature = `${clip.start_ms}|${clip.end_ms}|${plan?.outputDurationMs || ''}`;
  const cached = _onScreenTextTimingCache.get(clip);
  if (cached && cached.signature === signature) return cached.window;
  const window = {
    sourceStartMs: clip.start_ms || 0,
    sourceEndMs: clip.end_ms || 0,
    outputStartMs: 0,
    outputEndMs: plan?.outputDurationMs || Math.max(0, (clip.end_ms || 0) - (clip.start_ms || 0))
  };
  _onScreenTextTimingCache.set(clip, { signature, window });
  return window;
}

function updateOnscreenTextVisibility(playheadMs = null) {
  const overlay = document.getElementById('onscreen-text-overlay');
  const clip = getActiveClip();
  if (!overlay || !clip) return;
  if (onscreenTextDragState.isEditing) {
    overlay.style.display = 'inline-flex';
    return;
  }

  const advTitleToggle = document.getElementById('adv-title-toggle-enabled');
  const isEnabled = (clip.on_screen_text_enabled !== undefined && clip.on_screen_text_enabled !== null)
    ? (clip.on_screen_text_enabled !== false)
    : (advTitleToggle ? advTitleToggle.checked : (state.currentProject?.settings?.burn_in_title !== false));
  if (!isEnabled) {
    overlay.style.display = 'none';
    return;
  }

  const window = getOnScreenTextTimingWindow(clip);
  const currentMs = Number.isFinite(playheadMs) ? playheadMs : (videoPlayer.currentTime * 1000);
  const isProxy = state.clipPlaybackPhase === 'proxy';
  const startMs = isProxy ? window.outputStartMs : window.sourceStartMs;
  const endMs = isProxy ? window.outputEndMs : window.sourceEndMs;
  overlay.style.display = currentMs >= startMs && currentMs <= endMs ? 'inline-flex' : 'none';
}

function renderActiveSubtitles(curMs) {
  const activeClip = getActiveClip();

  // Check if subtitles are enabled (top toggle in Subtitles pane or clip property)
  const advSubToggle = document.getElementById('adv-sub-toggle-enabled');
  const isSubEnabled = (activeClip?.subtitle_burn_in !== undefined && activeClip?.subtitle_burn_in !== null)
    ? (activeClip.subtitle_burn_in !== false)
    : (advSubToggle ? advSubToggle.checked : (state.currentProject?.settings?.subtitle_style?.burn_in !== false));

  if (!isSubEnabled) {
    if (subtitleOverlay) {
      subtitleOverlay.style.display = 'none';
      subtitleOverlay.classList.add('burn-in-disabled');
    }
    return;
  }
  if (subtitleOverlay) {
    subtitleOverlay.classList.remove('burn-in-disabled');
  }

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

  // Dragging / Resizing ghost preview: only when user is actively dragging or resizing the overlay box
  if (subtitleDragState.isDragging || subtitleDragState.isResizing) {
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

  // Clipxton V2: If active clip has remapped words from AI editing engine (silence cuts, hook re-ordering, or auto-censor styling)
  if (activeClip && activeClip.remapped_words && activeClip.remapped_words.length > 0) {
    let queryMs = curMs;
    const isPlayingProxy = activeClip.preview_video_path && videoPlayer.src && videoPlayer.src.includes(encodeURI(activeClip.preview_video_path).replace(/%5C/g, '/'));
    if (!isPlayingProxy && typeof mapSourceTimeToOutput === 'function' && activeClip.edit_plan) {
      const mapped = mapSourceTimeToOutput(Math.round(curMs), activeClip.edit_plan, state.clipPlaybackPhase);
      queryMs = mapped !== null ? mapped : curMs;
    }

    const wordsWithIdx = activeClip.remapped_words.map((w, idx) => ({
      word: w.word,
      start_ms: w.start_ms,
      end_ms: w.end_ms,
      origIndex: idx,
      is_censored: w.is_censored
    }));
    const chunks = chunkWords2to3(wordsWithIdx);
    let targetChunk = null;
    for (let c = 0; c < chunks.length; c++) {
      const ch = chunks[c];
      if (queryMs >= ch[0].start_ms && queryMs <= ch[ch.length - 1].end_ms) {
        targetChunk = ch;
        break;
      }
    }

    if (targetChunk) {
      subtitleOverlay.style.display = 'inline-flex';
      let activeWordIdx = -1;
      for (let w = 0; w < targetChunk.length; w++) {
        if (queryMs >= targetChunk[w].start_ms && queryMs <= targetChunk[w].end_ms) {
          activeWordIdx = w;
          break;
        }
      }
      subtitleText.innerHTML = targetChunk.map((w, idx) => {
        const isCurrent = idx === activeWordIdx;
        const cls = isCurrent ? 'class="karaoke-word-active"' : '';
        return `<span ${cls}>${escapeHtml(w.word)}</span>`;
      }).join(' ');
      return;
    } else {
      subtitleOverlay.style.display = 'none';
      return;
    }
  }

  // Strict export-matching subtitle lookup: only segments overlapping active clip boundaries or active hook
  const activeHook = getClipHookInfo(activeClip);
  const isWithinClipOrHook = activeClip ? (
    (curMs >= activeClip.start_ms && curMs <= activeClip.end_ms) ||
    (activeHook && curMs >= activeHook.hookStartMs && curMs <= activeHook.hookEndMs)
  ) : true;
  let seg = findSegmentAtTime(curMs);
  if (!seg || !isWithinClipOrHook) {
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

    const advSidebar = document.getElementById('advanced-editor-sidebar');
    const isAdvOpen = advSidebar && advSidebar.style.display !== 'none';
    const advPreset = document.getElementById('adv-sub-preset')?.value;
    const projectStyle = state.currentProject?.settings?.subtitle_style || {};
    const presetKey = (isAdvOpen && advPreset) || activeClip?.subtitle_preset || projectStyle.preset || 'tiktok_pop';
    const presetObj = (state.presets && state.presets[presetKey]) || BUILTIN_CAPTION_PRESETS[presetKey] || {};
    const isKaraoke = false;

    const advPri = document.getElementById('adv-sub-color-text')?.value;
    const advHigh = document.getElementById('adv-sub-highlight-text')?.value;
    const advStroke = document.getElementById('adv-sub-stroke-text')?.value;
    const advStrokeW = document.getElementById('adv-sub-stroke-slider')?.value;

    const effPriColor = (isAdvOpen && advPri) ? advPri : (activeClip?.subtitle_primary_color || projectStyle.primary_color || presetObj.primary_color || '#FFFFFF');
    const effActiveColor = (isAdvOpen && advHigh) ? advHigh : (activeClip?.subtitle_highlight_color || projectStyle.highlight_color || presetObj.highlight_color || '#FFE600');
    const effStrokeColor = (isAdvOpen && advStroke) ? advStroke : (activeClip?.subtitle_stroke_color || projectStyle.stroke_color || presetObj.stroke_color || '#000000');
    const effStrokeW = (isAdvOpen && advStrokeW !== undefined) ? parseInt(advStrokeW, 10) : ((activeClip?.subtitle_stroke_width !== undefined) ? activeClip.subtitle_stroke_width : ((projectStyle.stroke_width !== undefined) ? projectStyle.stroke_width : (presetObj.stroke_width ?? 3)));

    const effFont = cssFontStack((isAdvOpen && document.getElementById('adv-sub-font')?.value) || activeClip?.subtitle_font_family || projectStyle.font_family || presetObj.font_family || 'Arial');
    const effTransform = 'none';

    subtitleText.style.fontFamily = effFont;
    subtitleText.style.textTransform = effTransform;
    const boldValue = (isAdvOpen && document.getElementById('adv-sub-bold'))?.checked ?? activeClip?.subtitle_bold ?? projectStyle.bold ?? true;
    const italicValue = (isAdvOpen && document.getElementById('adv-sub-italic'))?.checked ?? activeClip?.subtitle_italic ?? projectStyle.italic ?? false;
    subtitleText.style.fontWeight = boldValue ? '700' : '400';
    subtitleText.style.fontStyle = italicValue ? 'italic' : 'normal';

    const htmlWords = targetChunk.map((w) => {
      const isActive = isKaraoke && (w.origIndex === activeWordIndex);
      const wordClass = isActive ? 'subtitle-word-active' : 'subtitle-word-inactive';
      const wColor = isActive ? effActiveColor : effPriColor;
      return `<span class="${wordClass}" style="color: ${wColor} !important; -webkit-text-stroke: ${effStrokeW}px ${effStrokeColor} !important; -webkit-text-stroke-width: ${effStrokeW}px !important; -webkit-text-stroke-color: ${effStrokeColor} !important;">${w.word}</span>`;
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
  const advSidebar = document.getElementById('advanced-editor-sidebar');
  const isAdvOpen = advSidebar && advSidebar.style.display !== 'none';
  const advPreset = document.getElementById('adv-sub-preset')?.value;
  const settingsPresetSelect = document.getElementById('settings-preset-select');
  const projectStyle = state.currentProject?.settings?.subtitle_style || {};
  const activeClip = getActiveClip();

  const presetKey = (isAdvOpen && advPreset) ||
                    activeClip?.subtitle_preset ||
                    (settingsPresetSelect && settingsPresetSelect.value) ||
                    projectStyle.preset ||
                    'tiktok_pop';

  const preset = (state.presets && state.presets[presetKey]) ||
                 BUILTIN_CAPTION_PRESETS[presetKey] ||
                 BUILTIN_CAPTION_PRESETS['tiktok_pop'];

  const advSize = isAdvOpen ? parseInt(document.getElementById('adv-sub-size-slider')?.value, 10) : null;
  const settingsSizeSelect = document.getElementById('settings-subtitle-size');
  const chosenSize = advSize ||
                     (activeClip && activeClip.subtitle_font_size) ||
                     (settingsSizeSelect && parseInt(settingsSizeSelect.value, 10)) ||
                     projectStyle.font_size ||
                     preset.font_size || 28;

  const advFont = isAdvOpen ? document.getElementById('adv-sub-font')?.value : null;
  const fontFamily = cssFontStack(advFont || activeClip?.subtitle_font_family || projectStyle.font_family || preset.font_family || 'Arial');
  const fontWeight = (activeClip?.subtitle_bold ?? projectStyle.bold ?? true) ? '700' : '400';
  const fontStyle = (activeClip?.subtitle_italic ?? projectStyle.italic ?? false) ? 'italic' : 'normal';
  const advCase = isAdvOpen ? document.getElementById('adv-sub-case')?.value : null;
  const customCase = 'none';
  const textTransform = 'none';
  const customBg = activeClip?.subtitle_background_box || projectStyle.background_box;
  const isBoxed = false;
  const isHighlightBg = (customBg === 'highlight');
  const hasShadow = (activeClip?.subtitle_shadow !== undefined) ? activeClip.subtitle_shadow : ((projectStyle.shadow !== undefined) ? projectStyle.shadow : true);
  const advStrokeW = isAdvOpen ? document.getElementById('adv-sub-stroke-slider')?.value : null;
  const strokeWidth = 0;
  const advPri = isAdvOpen ? document.getElementById('adv-sub-color-text')?.value : null;
  const primaryColor = advPri || activeClip?.subtitle_primary_color || projectStyle.primary_color || preset.primary_color || '#FFFFFF';
  const advStroke = isAdvOpen ? document.getElementById('adv-sub-stroke-text')?.value : null;
  const strokeColor = 'transparent';
  const activeColor = primaryColor;

  document.documentElement.style.setProperty('--sub-font-size', `${chosenSize}px`);
  document.documentElement.style.setProperty('--sub-font-family', fontFamily);
  document.documentElement.style.setProperty('--sub-font-weight', fontWeight);
  document.documentElement.style.setProperty('--sub-font-style', fontStyle);
  document.documentElement.style.setProperty('--sub-text-transform', textTransform);
  document.documentElement.style.setProperty('--sub-active-color', activeColor);
  document.documentElement.style.setProperty('--sub-highlight-color', activeColor);
  document.documentElement.style.setProperty('--sub-primary-color', primaryColor);
  document.documentElement.style.setProperty('--sub-stroke-color', strokeColor);
  document.documentElement.style.setProperty('--sub-stroke-width', `${strokeWidth}px`);
  updateSubtitleSizeSelectDropdown(chosenSize);

  const subBoxWidth = activeClip?.subtitle_width_percent ?? projectStyle.width_percent ?? 0.90;

  if (subtitleOverlay) {
    subtitleOverlay.style.setProperty('--sub-font-family', fontFamily);
    subtitleOverlay.style.setProperty('--sub-font-size', `${chosenSize}px`);
    subtitleOverlay.style.setProperty('--sub-font-weight', fontWeight);
    subtitleOverlay.style.setProperty('--sub-font-style', fontStyle);
    subtitleOverlay.style.setProperty('--sub-text-transform', textTransform);
    subtitleOverlay.style.setProperty('--sub-active-color', activeColor);
    subtitleOverlay.style.setProperty('--sub-highlight-color', activeColor);
    subtitleOverlay.style.setProperty('--sub-primary-color', primaryColor);
    subtitleOverlay.style.setProperty('--sub-stroke-color', strokeColor);
    subtitleOverlay.style.setProperty('--sub-stroke-width', `${strokeWidth}px`);
    subtitleOverlay.style.setProperty('--sub-box-width', `${(subBoxWidth * 100).toFixed(1)}%`);
    subtitleOverlay.style.width = `${(subBoxWidth * 100).toFixed(1)}%`;
    subtitleOverlay.style.maxWidth = `${(subBoxWidth * 100).toFixed(1)}%`;
  }

  if (subtitleText) {
    subtitleText.style.fontSize = `${chosenSize}px`;
    subtitleText.style.fontFamily = fontFamily;
    subtitleText.style.fontWeight = fontWeight;
    subtitleText.style.fontStyle = fontStyle;
    subtitleText.style.textTransform = textTransform;
    subtitleText.style.color = primaryColor;
    subtitleText.style.webkitTextStroke = `${strokeWidth}px ${strokeColor}`;
    subtitleText.style.webkitTextStrokeWidth = `${strokeWidth}px`;
    subtitleText.style.webkitTextStrokeColor = strokeColor;
    subtitleText.style.paintOrder = 'stroke fill';
    subtitleText.style.textShadow = hasShadow ? '0 2px 6px rgba(0, 0, 0, 0.7)' : 'none';

    subtitleText.querySelectorAll('.subtitle-word-active').forEach(el => {
      el.style.color = activeColor;
      el.style.webkitTextStroke = `${strokeWidth}px ${strokeColor}`;
      el.style.webkitTextStrokeWidth = `${strokeWidth}px`;
      el.style.webkitTextStrokeColor = strokeColor;
      el.style.textShadow = hasShadow ? '0 2px 6px rgba(0, 0, 0, 0.7)' : 'none';
    });
    subtitleText.querySelectorAll('.subtitle-word-inactive').forEach(el => {
      el.style.color = primaryColor;
      el.style.webkitTextStroke = `${strokeWidth}px ${strokeColor}`;
      el.style.webkitTextStrokeWidth = `${strokeWidth}px`;
      el.style.webkitTextStrokeColor = strokeColor;
      el.style.textShadow = hasShadow ? '0 2px 6px rgba(0, 0, 0, 0.7)' : 'none';
    });
  }

  if (subtitleOverlay) {
    subtitleOverlay.style.fontFamily = fontFamily;
    subtitleOverlay.style.fontSize = `${chosenSize}px`;
    subtitleOverlay.classList.toggle('no-shadow', !hasShadow);

    if (isBoxed) {
      subtitleOverlay.style.background = customBg === 'solid_black' ? '#000000' : (customBg === 'semi_black' ? 'rgba(0, 0, 0, 0.75)' : (preset.background_box || 'rgba(0, 0, 0, 0.78)'));
      subtitleOverlay.style.borderRadius = '8px';
      subtitleOverlay.style.padding = '8px 18px';
      subtitleOverlay.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.6)';
      subtitleOverlay.classList.add('is-boxed-badge');
    } else if (isHighlightBg) {
      subtitleOverlay.style.background = activeColor;
      subtitleOverlay.style.borderRadius = '6px';
      subtitleOverlay.style.padding = '6px 14px';
      subtitleOverlay.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.5)';
      subtitleOverlay.classList.remove('is-boxed-badge');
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

function syncCanvasPreviewBackground() {
  const background = previewBackgroundVideo;
  if (!background || !videoPlayer) return;
  if (getActiveCropMode() !== 'fit_blur') {
    if (!background.paused) background.pause();
    return;
  }
  const source = videoPlayer.currentSrc || videoPlayer.src;
  if (source && background.src !== source) {
    background.src = source;
    background.load();
  }
  if (background.readyState >= 1 && videoPlayer.readyState >= 1 && !background.seeking && Math.abs(background.currentTime - videoPlayer.currentTime) > 0.4) {
    try { background.currentTime = videoPlayer.currentTime; } catch (_) {}
  }
  // Keep the filtered layer on the latest sought frame; continuous mirror
  // playback decodes every source frame twice and can stutter high-resolution media.
  if (!background.paused) background.pause();
}
if (previewBackgroundVideo) {
  previewBackgroundVideo.addEventListener('loadedmetadata', syncCanvasPreviewBackground);
}
if (videoPlayer) {
  ['play', 'pause', 'seeked'].forEach(eventName => {
    videoPlayer.addEventListener(eventName, syncCanvasPreviewBackground);
  });
}
function setCanvasBackgroundColor(value) {
  if (!/^#[0-9a-f]{6}$/i.test(value) || !state.currentProject?.settings) return;
  state.currentProject.settings.canvas_bg_color = value.toUpperCase();
  (state.currentProject.clips || []).forEach(clip => { clip.canvas_bg_color = value.toUpperCase(); });
  updateCropOverlay();
  debouncedSaveProject();
}
function setCanvasBlurStrength(value) {
  if (!state.currentProject?.settings) return;
  const strength = Math.max(0, Math.min(50, parseInt(value, 10) || 0));
  state.currentProject.settings.blur_strength = strength;
  (state.currentProject.clips || []).forEach(clip => { clip.blur_strength = strength; });
  updateCropOverlay();
  debouncedSaveProject();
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
  const supportedModes = ['crop', 'fit', 'fit_blur', 'fit_solid'];
  const chosen = supportedModes.includes(mode) ? mode : 'crop';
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
  const canvasOptionsInner = document.getElementById('canvas-options-inner');
  const canvas = document.getElementById('viewport-canvas');
  if (!viewport || !overlay) return;

  const ratio = state.currentProject ? state.currentProject.settings.aspect_ratio : '9:16';
  const cropMode = getActiveCropMode();

  // Reset viewport classes
  viewport.classList.remove('mode-crop', 'mode-fit', 'mode-fit-blur', 'mode-fit-solid', 'ratio-9-16', 'ratio-16-9', 'ratio-1-1', 'ratio-source');
  viewport.classList.add(`mode-${cropMode.replace(/_/g, '-')}`);

  const ratioClass = (ratio || '9:16').replace(':', '-');
  viewport.classList.add(`ratio-${ratioClass}`);

  // Sync framing button states
  const btnCrop = document.getElementById('btn-mode-crop');
  const btnFit = document.getElementById('btn-mode-fit');
  if (btnCrop) btnCrop.classList.toggle('active', cropMode === 'crop');
  if (btnFit) btnFit.classList.toggle('active', cropMode === 'fit');
  document.querySelectorAll('.framing-btn[data-mode]').forEach(button => {
    button.classList.toggle('active', button.dataset.mode === cropMode);
  });

  // Sync aspect ratio buttons
  document.querySelectorAll('.aspect-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-ratio') === ratio);
  });

  // FIT TO SCREEN MODE (Image 2 style letterboxing)
  const isFitMode = cropMode !== 'crop';
  const activeCanvasClip = getActiveClip();
  const canvasBgColor = activeCanvasClip?.canvas_bg_color || state.currentProject?.settings?.canvas_bg_color || '#000000';
  const blurStrength = activeCanvasClip?.blur_strength ?? state.currentProject?.settings?.blur_strength ?? 20;
  const colorInput = document.getElementById('canvas-bg-color');
  const blurInput = document.getElementById('canvas-blur-strength');
  const blurValue = document.getElementById('canvas-blur-value');
  if (colorInput) colorInput.value = canvasBgColor;
  if (blurInput) blurInput.value = blurStrength;
  if (blurValue) blurValue.textContent = String(blurStrength);
  if (videoPlayer) videoPlayer.style.objectFit = isFitMode ? 'contain' : 'cover';
  if (canvas) {
    canvas.style.setProperty('--canvas-bg-color', canvasBgColor);
    canvas.style.setProperty('--canvas-blur-strength', `${blurStrength}px`);
    canvas.style.backgroundColor = cropMode === 'fit_solid' ? canvasBgColor : '#000000';
  }
  if (previewBackgroundVideo) previewBackgroundVideo.style.display = cropMode === 'fit_blur' ? 'block' : 'none';
  if (canvasOptionsInner) canvasOptionsInner.style.display = (cropMode === 'fit_blur' || cropMode === 'fit_solid') ? 'flex' : 'none';
  syncCanvasPreviewBackground();
  if (isFitMode) {
    overlay.style.display = 'none';
    if (sliderInner) sliderInner.style.display = 'none';
    if (fitInfoInner) fitInfoInner.style.display = (cropMode === 'fit') ? 'flex' : 'none';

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
  if (canvasOptionsInner) canvasOptionsInner.style.display = 'none';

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
      const hookInfo = getClipHookInfo(activeClip);
      if (hookInfo) {
        if (state.clipPlaybackPhase === 'hook') {
          if (curMs < hookInfo.hookStartMs - 150 || curMs >= hookInfo.hookEndMs - 50) {
            videoPlayer.currentTime = hookInfo.hookStartMs / 1000.0;
          }
        } else {
          if (curMs < hookInfo.contextStartMs - 150 || curMs >= hookInfo.contextEndMs - 50) {
            // Reached end of context -> restart preview from hook!
            state.clipPlaybackPhase = 'hook';
            videoPlayer.currentTime = hookInfo.hookStartMs / 1000.0;
          }
        }
        updateHookPreviewBadge();
        handleVideoTimeUpdate();
      } else {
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
  const targetClip = arguments[0] || null;
  if (!state.currentProject) return {};
  const s = JSON.parse(JSON.stringify(state.currentProject.settings || {}));
  const activeClip = targetClip || getActiveClip();

  const advSubToggle = document.getElementById('adv-sub-toggle-enabled');
  const deckBurnIn = document.getElementById('check-burn-in');
  const settingsBurnIn = document.getElementById('settings-check-burn-in');
  const isBurnIn = (activeClip?.subtitle_burn_in !== undefined && activeClip?.subtitle_burn_in !== null)
    ? (activeClip.subtitle_burn_in !== false)
    : (advSubToggle ? advSubToggle.checked : (deckBurnIn ? deckBurnIn.checked : (settingsBurnIn ? settingsBurnIn.checked : (s.subtitle_style?.burn_in !== false))));

  const advTitleToggle = document.getElementById('adv-title-toggle-enabled');
  const deckBurnInTitle = document.getElementById('check-burn-in-title');
  const settingsBurnInTitle = document.getElementById('settings-check-burn-in-title');
  const isBurnInTitle = (activeClip?.on_screen_text_enabled !== undefined && activeClip?.on_screen_text_enabled !== null)
    ? (activeClip.on_screen_text_enabled !== false)
    : (advTitleToggle ? advTitleToggle.checked : (deckBurnInTitle ? deckBurnInTitle.checked : (settingsBurnInTitle ? settingsBurnInTitle.checked : (s.burn_in_title !== false))));

  const customHeadline = deckState.headlineCustom || {};
  s.burn_in_title = (customHeadline.enabled !== undefined) ? customHeadline.enabled : isBurnInTitle;
  s.headline_style = { ...customHeadline };
  if (state.currentProject && state.currentProject.settings) {
    state.currentProject.settings.burn_in_title = isBurnInTitle;
  }

  const deckSrt = document.getElementById('check-export-srt');
  const settingsSrt = document.getElementById('settings-check-export-srt');
  const isExportSrt = (state.exportSrt !== undefined)
    ? !!state.exportSrt
    : (deckSrt ? deckSrt.checked : (settingsSrt ? settingsSrt.checked : (s.subtitle_style?.export_srt ?? true)));

  const advPreset = document.getElementById('adv-sub-preset')?.value;
  const deckPreset = document.getElementById('preset-select')?.value;
  const settingsPreset = document.getElementById('settings-preset-select')?.value;
  const presetKey = activeClip?.subtitle_preset || advPreset || deckPreset || settingsPreset || s.subtitle_style?.preset || 'tiktok_pop';

  const advSubSize = parseInt(document.getElementById('adv-sub-size-slider')?.value, 10);
  const deckSize = parseInt(document.getElementById('subtitle-size-select')?.value, 10);
  const settingsSize = parseInt(document.getElementById('settings-subtitle-size')?.value, 10);
  const fontSize = activeClip?.subtitle_font_size || advSubSize || deckSize || settingsSize || s.subtitle_style?.font_size || 28;

  const presetObj = (state.presets && state.presets[presetKey]) ||
                    BUILTIN_CAPTION_PRESETS[presetKey] ||
                    BUILTIN_CAPTION_PRESETS['tiktok_pop'] || {};

  const customSub = deckState.subCustom || {};
  const isCustomMode = (presetKey === 'custom');

  // Subtitle custom positioning: prefer clip's own position, then settings, then default 0.5, 0.85
  const subPosX = (activeClip?.subtitle_pos_x_percent !== undefined && activeClip?.subtitle_pos_x_percent !== null)
    ? activeClip.subtitle_pos_x_percent
    : (s.subtitle_style?.pos_x_percent ?? 0.5);
  const subPosY = (activeClip?.subtitle_pos_y_percent !== undefined && activeClip?.subtitle_pos_y_percent !== null)
    ? activeClip.subtitle_pos_y_percent
    : (s.subtitle_style?.pos_y_percent ?? (presetObj.position === 'center' ? 0.5 : (presetObj.position === 'top' ? 0.15 : 0.85)));

  // Title / hook parameters: prioritize active clip / live DOM overlay
  const overlay = document.getElementById('onscreen-text-overlay');
  const cssTitleSize = overlay ? parseInt(getComputedStyle(overlay).getPropertyValue('--title-font-size'), 10) : null;
  const titleFontSize = activeClip?.on_screen_text_font_size || cssTitleSize || s.subtitle_style?.title_font_size || 24;
  const titlePosX = (activeClip?.on_screen_text_pos_x_percent !== undefined && activeClip?.on_screen_text_pos_x_percent !== null)
    ? activeClip.on_screen_text_pos_x_percent
    : (s.subtitle_style?.title_pos_x_percent ?? 0.5);
  const titlePosY = (activeClip?.on_screen_text_pos_y_percent !== undefined && activeClip?.on_screen_text_pos_y_percent !== null)
    ? activeClip.on_screen_text_pos_y_percent
    : (s.subtitle_style?.title_pos_y_percent ?? 0.18);
  const titleWidthPct = (activeClip?.on_screen_text_width_percent !== undefined && activeClip?.on_screen_text_width_percent !== null)
    ? activeClip.on_screen_text_width_percent
    : (s.subtitle_style?.title_width_percent ?? 0.82);

  s.subtitle_style = {
    preset: presetKey,
    burn_in: isBurnIn,
    export_srt: isExportSrt,
    font_size: fontSize,
    font_family: resolveAvailableFontFamily(activeClip?.subtitle_font_family || s.subtitle_style?.font_family || (isCustomMode ? customSub.font : presetObj.font_family) || 'Arial'),
    text_case: activeClip?.subtitle_text_case || s.subtitle_style?.text_case || (presetKey === 'mrbeast_bold' ? 'uppercase' : 'normal'),
    primary_color: activeClip?.subtitle_primary_color || s.subtitle_style?.primary_color || (isCustomMode ? customSub.color : presetObj.primary_color) || '#FFFFFF',
    highlight_color: activeClip?.subtitle_highlight_color || s.subtitle_style?.highlight_color || (isCustomMode ? customSub.highlightColor : presetObj.highlight_color) || '#FFE600',
    stroke_color: activeClip?.subtitle_stroke_color || s.subtitle_style?.stroke_color || (isCustomMode ? customSub.outlineColor : presetObj.stroke_color) || '#000000',
    stroke_width: (activeClip?.subtitle_stroke_width !== undefined && activeClip?.subtitle_stroke_width !== null)
      ? Number(activeClip.subtitle_stroke_width)
      : ((s.subtitle_style?.stroke_width !== undefined && s.subtitle_style?.stroke_width !== null)
        ? Number(s.subtitle_style.stroke_width)
        : ((isCustomMode && customSub.outlineWidth !== undefined && customSub.outlineWidth !== null)
          ? Number(customSub.outlineWidth)
          : (presetObj.stroke_width ?? 3))),
    background_box: (activeClip?.subtitle_background_box !== undefined) ? activeClip.subtitle_background_box : ((s.subtitle_style?.background_box !== undefined) ? s.subtitle_style.background_box : (presetKey === 'boxed_badge')),
    shadow: (activeClip?.subtitle_shadow !== undefined) ? activeClip.subtitle_shadow : ((s.subtitle_style?.shadow !== undefined) ? s.subtitle_style.shadow : true),
    position: (activeClip?.subtitle_pos_x_percent !== undefined && activeClip?.subtitle_pos_y_percent !== undefined) ? 'custom' : (s.subtitle_style?.position || (isCustomMode ? ((customSub.pos && customSub.pos.includes('center')) ? 'center' : ((customSub.pos && customSub.pos.includes('top')) ? 'top' : 'bottom')) : (presetObj.position || 'bottom'))),
    margin_bottom: (s.subtitle_style?.margin_bottom !== undefined) ? s.subtitle_style.margin_bottom : (presetObj.margin_bottom ?? 80),
    karaoke_effect: presetObj.karaoke_effect !== false,
    width_percent: (activeClip?.subtitle_width_percent !== undefined) ? activeClip.subtitle_width_percent : (s.subtitle_style?.width_percent ?? 0.90),
    pos_x_percent: subPosX,
    pos_y_percent: subPosY,
    title_font_size: titleFontSize,
    title_font_family: resolveAvailableFontFamily(activeClip?.on_screen_text_font_family || s.subtitle_style?.title_font_family || 'Arial'),
    title_color: activeClip?.on_screen_text_color || s.subtitle_style?.title_color || '#FFFFFF',
    title_stroke_color: activeClip?.on_screen_text_stroke_color || s.subtitle_style?.title_stroke_color || '#000000',
    title_stroke_width: (activeClip?.on_screen_text_stroke_width !== undefined) ? activeClip.on_screen_text_stroke_width : (s.subtitle_style?.title_stroke_width ?? 2),
    title_case: activeClip?.on_screen_text_case || s.subtitle_style?.title_case || 'uppercase',
    title_pos_x_percent: titlePosX,
    title_pos_y_percent: titlePosY,
    title_width_percent: titleWidthPct,
    title_background_box: activeClip?.on_screen_text_background_box || s.subtitle_style?.title_background_box || 'none',
    title_shadow: activeClip?.on_screen_text_shadow !== false
  };

  s.burn_in_title = isBurnInTitle;
  if (activeClip) {
    activeClip.subtitle_burn_in = isBurnIn;
    activeClip.on_screen_text_enabled = isBurnInTitle;
    // Use the same installed family the preview selected. A legacy project may
    // still carry a font name that cannot be rendered by either canvas or FFmpeg.
    activeClip.subtitle_font_family = s.subtitle_style.font_family;
    activeClip.on_screen_text_font_family = s.subtitle_style.title_font_family;
    if (activeClip.subtitle_preset === undefined) activeClip.subtitle_preset = presetKey;
    if (activeClip.subtitle_font_size === undefined) activeClip.subtitle_font_size = fontSize;
    if (activeClip.subtitle_primary_color === undefined) activeClip.subtitle_primary_color = s.subtitle_style.primary_color;
    if (activeClip.subtitle_highlight_color === undefined) activeClip.subtitle_highlight_color = s.subtitle_style.highlight_color;
    if (activeClip.subtitle_stroke_color === undefined) activeClip.subtitle_stroke_color = s.subtitle_style.stroke_color;
    if (activeClip.subtitle_stroke_width === undefined) activeClip.subtitle_stroke_width = s.subtitle_style.stroke_width;
    if (activeClip.subtitle_width_percent === undefined) activeClip.subtitle_width_percent = s.subtitle_style.width_percent;
    if (activeClip.on_screen_text_font_size === undefined) activeClip.on_screen_text_font_size = titleFontSize;
    if (activeClip.on_screen_text_color === undefined) activeClip.on_screen_text_color = s.subtitle_style.title_color;
    if (activeClip.on_screen_text_stroke_color === undefined) activeClip.on_screen_text_stroke_color = s.subtitle_style.title_stroke_color;
    if (activeClip.on_screen_text_stroke_width === undefined) activeClip.on_screen_text_stroke_width = s.subtitle_style.title_stroke_width;
    if (activeClip.on_screen_text_background_box === undefined) activeClip.on_screen_text_background_box = s.subtitle_style.title_background_box || 'none';
    if (activeClip.on_screen_text_shadow === undefined) activeClip.on_screen_text_shadow = s.subtitle_style.title_shadow !== false;
    if (activeClip.on_screen_text_case === undefined) activeClip.on_screen_text_case = s.subtitle_style.title_case;
    if (activeClip.on_screen_text_pos_x_percent === undefined) activeClip.on_screen_text_pos_x_percent = titlePosX;
    if (activeClip.on_screen_text_pos_y_percent === undefined) activeClip.on_screen_text_pos_y_percent = titlePosY;
    if (activeClip.on_screen_text_width_percent === undefined) activeClip.on_screen_text_width_percent = titleWidthPct;
    // ONLY compute visual line wrapping from live DOM preview if the target clip IS the currently rendered active clip!
    // Never copy or apply the live DOM text/wrapped lines to any other clip during batch or single export.
    if (activeClip.id === state.activeClipId) {
      const activeText = (activeClip.on_screen_text || activeClip.title || '').trim();
      const domText = (document.getElementById('onscreen-text-display')?.textContent || '').trim();
      if (activeText && domText && activeText === domText) {
        const visualWrapped = getOnscreenTextVisualLines();
        if (visualWrapped) activeClip.on_screen_text_wrapped = visualWrapped;
      } else {
        delete activeClip.on_screen_text_wrapped;
      }
    } else {
      delete activeClip.on_screen_text_wrapped;
    }
  }

  // Logo overlay export parameters
  const effLogoPath = activeClip?.logo_path || s.logo_path || null;
  const effLogoEnabled = (activeClip?.logo_enabled !== undefined && activeClip?.logo_enabled !== null)
    ? activeClip.logo_enabled
    : (s.logo_enabled ?? false);
  const effLogoPosX = (activeClip?.logo_pos_x_percent !== undefined && activeClip?.logo_pos_x_percent !== null)
    ? activeClip.logo_pos_x_percent
    : (s.logo_pos_x_percent ?? 0.85);
  const effLogoPosY = (activeClip?.logo_pos_y_percent !== undefined && activeClip?.logo_pos_y_percent !== null)
    ? activeClip.logo_pos_y_percent
    : (s.logo_pos_y_percent ?? 0.12);
  const effLogoWidth = (activeClip?.logo_width_percent !== undefined && activeClip?.logo_width_percent !== null)
    ? activeClip.logo_width_percent
    : (s.logo_width_percent ?? 0.18);
  const effLogoOpacity = (activeClip?.logo_opacity !== undefined && activeClip?.logo_opacity !== null)
    ? activeClip.logo_opacity
    : (s.logo_opacity ?? 1.0);

  s.logo_path = effLogoPath;
  s.logo_enabled = effLogoEnabled;
  s.logo_pos_x_percent = effLogoPosX;
  s.logo_pos_y_percent = effLogoPosY;
  s.logo_width_percent = effLogoWidth;
  s.logo_opacity = effLogoOpacity;

  if (activeClip) {
    if (activeClip.logo_path === undefined) activeClip.logo_path = effLogoPath;
    if (activeClip.logo_enabled === undefined) activeClip.logo_enabled = effLogoEnabled;
    if (activeClip.logo_pos_x_percent === undefined) activeClip.logo_pos_x_percent = effLogoPosX;
    if (activeClip.logo_pos_y_percent === undefined) activeClip.logo_pos_y_percent = effLogoPosY;
    if (activeClip.logo_width_percent === undefined) activeClip.logo_width_percent = effLogoWidth;
    if (activeClip.logo_opacity === undefined) activeClip.logo_opacity = effLogoOpacity;
  }

  const toggleSilences = document.getElementById('toggle-remove-silences');
  const toggleHook = document.getElementById('toggle-hook-context');
  const toggleCensor = document.getElementById('toggle-auto-censor');

  s.remove_silences_enabled = toggleSilences ? toggleSilences.checked : (s.remove_silences_enabled ?? false);
  s.silence_sensitivity = document.getElementById('silence-sensitivity-select')?.value || s.silence_sensitivity || 'balanced';
  s.silence_min_pause_ms = parseInt(document.getElementById('silence-min-pause-input')?.value, 10) || s.silence_min_pause_ms || 500;
  s.silence_retained_pause_ms = parseInt(document.getElementById('silence-retain-pause-input')?.value, 10) || s.silence_retained_pause_ms || 250;
  s.silence_protect_non_speech = document.getElementById('check-silence-protect-non-speech')?.checked ?? (s.silence_protect_non_speech ?? true);

  s.hook_to_context_enabled = toggleHook ? toggleHook.checked : (s.hook_to_context_enabled ?? false);
  s.hook_duration_sec = parseFloat(document.getElementById('hook-duration-select')?.value) || s.hook_duration_sec || 3.0;
  s.replay_hook_in_context = document.getElementById('check-replay-hook-in-context')?.checked ?? (s.replay_hook_in_context ?? true);
  s.auto_hook_selection = document.getElementById('check-auto-hook-selection')?.checked ?? (s.auto_hook_selection ?? true);

  s.auto_censor_enabled = toggleCensor ? toggleCensor.checked : (s.auto_censor_enabled ?? false);
  s.censor_caption_style = document.getElementById('censor-text-style-select')?.value || s.censor_caption_style || 'f_star_k';
  s.censor_sound_effect = document.getElementById('censor-sound-effect-select')?.value || s.censor_sound_effect || 'beep';
  s.censor_words = (typeof activeCensorWords !== 'undefined' && activeCensorWords.length > 0) ? activeCensorWords : (s.censor_words || defaultCensorWords);

  s.crop_mode = getActiveCropMode();
  s.aspect_ratio = state.currentProject.settings.aspect_ratio || '9:16';
  s.crop_x_percent = (state.currentProject.settings.crop_x_percent !== undefined) ? state.currentProject.settings.crop_x_percent : 0.5;

  // Preview font sizes are CSS pixels. Pass the live canvas height to the
  // worker so it can scale subtitle/title typography from the exact same
  // reference surface, including compact or resized editor layouts.
  const previewCanvas = document.getElementById('viewport-canvas');
  const previewCanvasHeight = previewCanvas?.getBoundingClientRect().height;
  if (Number.isFinite(previewCanvasHeight) && previewCanvasHeight > 1) {
    s.preview_canvas_height = previewCanvasHeight;
  }

  const liveGpuSetting = document.getElementById('setting-gpu')?.value;
  s.gpu_acceleration = liveGpuSetting || state.currentProject.settings.gpu_acceleration || 'auto';
  state.currentProject.settings.gpu_acceleration = s.gpu_acceleration;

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

  // Prompt user for export destination folder
  const targetDir = await window.api.selectDirectoryWithTitle('Select Destination Folder to Export Clip');
  if (!targetDir) {
    showToast('Export cancelled: No destination folder selected.', 'info');
    return;
  }
  state.exportDir = targetDir;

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
    const activeSettings = getEffectiveExportSettings(clip);
    if (typeof rebuildClipEditPlan === 'function') {
      rebuildClipEditPlan(clip);
    }
    const gpuMode = (activeSettings.gpu_acceleration || 'auto').toUpperCase();
    updateBottomBar({
      title: `Exporting "${clip.title}"`,
      detail: `Initializing encoding via ${gpuMode}...`,
      percent: 5,
      status: 'busy',
      showCancel: true
    });
    const res = await window.api.exportClip({
      source_media: state.currentProject.source_media,
      clip: clip,
      transcript: state.currentTranscript || null,
      settings: activeSettings,
      output_dir: state.exportDir,
      project_id: state.currentProject?.project_id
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

  // Prompt user for export destination folder
  const targetDir = await window.api.selectDirectoryWithTitle('Select Destination Folder to Export Clips');
  if (!targetDir) {
    showToast('Export cancelled: No destination folder selected.', 'info');
    return;
  }
  state.exportDir = targetDir;

  state.isExporting = true;
  btnGlobalExport.disabled = true;
  let wasCancelled = false;
  let successCount = 0;
  let failCount = 0;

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
        const batchSettings = getEffectiveExportSettings(clip);
        if (typeof rebuildClipEditPlan === 'function') {
          rebuildClipEditPlan(clip);
        }
        const gpuMode = (batchSettings.gpu_acceleration || 'auto').toUpperCase();
        updateBottomBar({
          title: `Exporting Clip ${i + 1} of ${accepted.length}`,
          detail: `Starting "${clip.title}" via ${gpuMode}...`,
          percent: pct,
          status: 'busy',
          showCancel: true
        });
        const res = await window.api.exportClip({
          source_media: state.currentProject.source_media,
          clip: clip,
          transcript: state.currentTranscript || null,
          settings: batchSettings,
          output_dir: state.exportDir,
          project_id: state.currentProject?.project_id
        });

        if (res && (res.cancelled || res.status === 'cancelled')) {
          wasCancelled = true;
          break;
        }

        clip.export_status = 'completed';
        clip.exported_file_path = res.exported_file_path;
        successCount++;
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
        failCount++;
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
    } else if (failCount > 0 && successCount === 0) {
      updateBottomBar({
        title: 'Batch Export Failed',
        detail: `${failCount} clip(s) failed to export. Check logs for details.`,
        percent: 0,
        status: 'error',
        showCancel: false
      });
      showToast(`Batch export failed: 0 of ${accepted.length} clips exported. Check logs.`, 'error', 8000);
    } else if (failCount > 0) {
      updateBottomBar({
        title: 'Batch Export Completed with Warnings',
        detail: `${successCount} succeeded, ${failCount} failed. Saved in ${state.exportDir}`,
        percent: 100,
        status: 'online',
        showCancel: false
      });
      showToast(`Batch export finished: ${successCount} succeeded, ${failCount} failed.`, 'warning', 8000);
    } else {
      updateBottomBar({
        title: 'Batch Export Completed! 🎉',
        detail: `All ${successCount} clips saved in ${state.exportDir}`,
        percent: 100,
        status: 'online',
        showCancel: false
      });
      showToast(`Batch export completed! All ${successCount} clips saved in ${state.exportDir}`, 'success', 8000);
    }

  } finally {
    state.isExporting = false;
    btnGlobalExport.disabled = false;
    if (typeof checkPendingUpdateModal === 'function') checkPendingUpdateModal();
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


// ==================== PROJECT CONTEXT MENU & DELETION ====================
let projectContextMenuState = {
  targetId: null,
  targetName: ''
};

function showProjectContextMenu(clientX, clientY, projectId, projectName) {
  const menu = document.getElementById('project-context-menu');
  if (!menu) return;

  projectContextMenuState.targetId = projectId;
  projectContextMenuState.targetName = projectName || 'Untitled Project';

  menu.style.display = 'block';

  // Calculate viewport boundaries
  const menuRect = menu.getBoundingClientRect();
  const width = menuRect.width || 180;
  const height = menuRect.height || 48;

  let left = clientX;
  let top = clientY;

  if (left + width > window.innerWidth - 8) {
    left = window.innerWidth - width - 8;
  }
  if (top + height > window.innerHeight - 8) {
    top = window.innerHeight - height - 8;
  }

  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

function hideProjectContextMenu() {
  const menu = document.getElementById('project-context-menu');
  if (menu) {
    menu.style.display = 'none';
  }
}

function setupProjectContextMenu() {
  const menu = document.getElementById('project-context-menu');
  const deleteItem = document.getElementById('context-delete-project');
  const modal = document.getElementById('delete-project-modal');
  const targetLabel = document.getElementById('delete-project-target-name');
  const btnClose = document.getElementById('btn-close-delete-proj-modal');
  const btnCancel = document.getElementById('btn-cancel-delete-project');
  const btnConfirm = document.getElementById('btn-confirm-delete-project');

  function openConfirmModal() {
    hideProjectContextMenu();
    if (!modal) return;
    if (targetLabel) {
      targetLabel.textContent = `"${projectContextMenuState.targetName}"`;
    }
    modal.style.display = 'flex';
  }

  function closeConfirmModal() {
    if (modal) modal.style.display = 'none';
    if (btnConfirm) {
      btnConfirm.disabled = false;
      btnConfirm.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
        </svg>
        <span>Delete Project</span>
      `;
    }
  }

  if (deleteItem) {
    deleteItem.addEventListener('click', (e) => {
      e.stopPropagation();
      openConfirmModal();
    });
  }

  if (btnClose) btnClose.addEventListener('click', closeConfirmModal);
  if (btnCancel) btnCancel.addEventListener('click', closeConfirmModal);

  // Close modal when clicking backdrop
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeConfirmModal();
    });
  }

  // Dismiss context menu on click outside or Escape
  document.addEventListener('click', (e) => {
    if (menu && !menu.contains(e.target)) {
      hideProjectContextMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideProjectContextMenu();
      closeConfirmModal();
    }
  });

  window.addEventListener('resize', hideProjectContextMenu);

  // Confirm deletion action
  if (btnConfirm) {
    btnConfirm.addEventListener('click', async () => {
      const projId = projectContextMenuState.targetId;
      const projName = projectContextMenuState.targetName;
      if (!projId) {
        closeConfirmModal();
        return;
      }

      btnConfirm.disabled = true;
      btnConfirm.innerHTML = `<span>Deleting...</span>`;

      try {
        const res = await window.api.deleteProject(projId);
        if (res && res.success !== false) {
          showToast(`Project "${projName}" deleted successfully`, 'info');

          // If the deleted project is currently active in generator/player, reset
          const currentId = state.currentProject?.id || state.currentProject?.project_id;
          if (currentId === projId) {
            resetToNewProject();
          }

          // Refresh Projects page and list
          const projSearch = document.getElementById('projects-search-input');
          const query = projSearch ? projSearch.value.toLowerCase().trim() : '';

          const listRes = await window.api.listProjects();
          const projects = listRes.projects || [];
          state.projectsList = projects;

          if (query) {
            const filtered = projects.filter(p => p.name.toLowerCase().includes(query));
            renderProjectsCards(filtered);
          } else {
            renderProjectsCards(projects);
          }

          loadRecentProjectsList();
        } else {
          showToast(`Could not delete project: ${res?.error || 'Unknown error'}`, 'error');
        }
      } catch (err) {
        console.error('Failed to delete project:', err);
        showToast(`Failed to delete project: ${err.message}`, 'error');
      } finally {
        closeConfirmModal();
      }
    });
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
    container.innerHTML = recents.map(p => {
      const mediaUrl = (p.media_exists && p.source_video_path) ? toLocalVideoUrl(p.source_video_path) : '';
      const thumbHtml = mediaUrl
        ? `<video class="recent-preview-video" src="${mediaUrl}#t=0.5" preload="metadata" muted playsinline></video>`
        : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.5;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
      return `
      <div class="recent-project-item" data-id="${p.project_id}">
        <div class="recent-thumb-box">
          ${thumbHtml}
          <span class="recent-thumb-duration">${p.clip_count || 0} clips</span>
        </div>
        <div class="recent-item-meta">
          <strong class="recent-item-title">${p.name}</strong>
          <span class="recent-item-sub">${p.media_exists ? '✓ Ready' : '⚠️ Missing file'}</span>
        </div>
      </div>
    `;}).join('');

    container.querySelectorAll('.recent-project-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-id');
        loadProjectById(id);
      });
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = item.getAttribute('data-id');
        const proj = (state.projectsList || []).find(p => p.project_id === id);
        const name = proj ? proj.name : (item.querySelector('.recent-item-title')?.textContent || 'Untitled');
        showProjectContextMenu(e.clientX, e.clientY, id, name);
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
    const mediaUrl = (p.media_exists && p.source_video_path) ? toLocalVideoUrl(p.source_video_path) : '';
    const videoBannerHtml = mediaUrl
      ? `<video class="project-preview-video" src="${mediaUrl}#t=0.5" preload="metadata" muted playsinline></video><div class="project-card-thumb-overlay"></div>`
      : `<div class="project-card-thumb-placeholder">
           <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect><line x1="7" y1="2" x2="7" y2="22"></line><line x1="17" y1="2" x2="17" y2="22"></line><line x1="2" y1="12" x2="22" y2="12"></line><line x1="2" y1="7" x2="7" y2="7"></line><line x1="2" y1="17" x2="7" y2="17"></line><line x1="17" y1="17" x2="22" y2="17"></line><line x1="17" y1="7" x2="22" y2="7"></line></svg>
         </div>`;

    return `
    <div class="project-card-item" data-id="${p.project_id}">
      <div class="project-card-thumb">
        ${videoBannerHtml}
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

  grid.querySelectorAll('.project-card-item').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-relink-proj') || e.target.closest('.btn-load-proj')) return;
      const id = card.getAttribute('data-id');
      if (id) loadProjectById(id);
    });

    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = card.getAttribute('data-id');
      const proj = (projects || state.projectsList || []).find(p => p.project_id === id);
      const name = proj ? proj.name : (card.querySelector('.project-card-title')?.textContent || 'Untitled');
      showProjectContextMenu(e.clientX, e.clientY, id, name);
    });
  });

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
      state.currentVideoPath = state.currentProject.source_media.file_path;
      state.videoLoaded = true;
      updateGeneratorNavVisibility();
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
    } else {
      resetTranscriptBoxToPrompt();
    }

    if (state.currentProject && state.currentProject.settings) {
      const s = state.currentProject.settings;
      const clips = state.currentProject.clips || [];

      // Auto-heal hook_to_context_enabled if project clips have valid hook intervals
      const hasAnyClipHooks = clips.some(c => c.hook_start_ms !== undefined && c.hook_start_ms !== null && c.hook_end_ms > c.hook_start_ms);
      if (s.hook_to_context_enabled === undefined || (hasAnyClipHooks && s.hook_to_context_enabled === false && !state.currentProject._userExplicitlyDisabledHook)) {
        if (hasAnyClipHooks) {
          s.hook_to_context_enabled = true;
        }
      }

      const contentTypeSelect = document.getElementById('deck-content-type-select');
      if (contentTypeSelect) {
        const supportedTypes = ['podcast', 'irl', 'gaming', 'montage_mixup'];
        const contentType = supportedTypes.includes(s.content_type) ? s.content_type : 'podcast';
        contentTypeSelect.value = contentType;
        deckState.contentType = contentType;
        const typeHelp = document.getElementById('clip-content-type-help');
        const typeHelpText = {
          podcast: 'Find strong podcast exchanges, stories, and reveals.',
          irl: 'Look for memorable real-life moments, reactions, and natural interactions.',
          gaming: 'Find gameplay peaks, clutch moments, funny reactions, and the context that makes them land.',
          montage_mixup: 'Build each clip from reordered source moments. The total assembled duration stays within your selected range.'
        };
        if (typeHelp) typeHelp.textContent = typeHelpText[contentType];
      }

      const clipCountInput = document.getElementById('deck-clip-count');
      if (clipCountInput) clipCountInput.value = String(Math.min(50, Math.max(1, Number(s.clip_count) || 5)));
      const minDurationInput = document.getElementById('deck-min-dur');
      const maxDurationInput = document.getElementById('deck-max-dur');
      const savedMinDuration = Math.min(300, Math.max(5, Number(s.min_duration_sec) || 30));
      const savedMaxDuration = Math.min(600, Math.max(savedMinDuration, Number(s.max_duration_sec) || 60));
      if (minDurationInput) minDurationInput.value = String(savedMinDuration);
      if (maxDurationInput) maxDurationInput.value = String(savedMaxDuration);
      const lengthSelect = document.getElementById('clip-target-length-select');
      if (lengthSelect) {
        const savedRange = savedMinDuration === 10 && savedMaxDuration === 30 ? 'under_30'
          : (savedMinDuration === 30 && savedMaxDuration === 60 ? '30_60' : 'custom');
        lengthSelect.value = savedRange;
        deckState.targetLength = savedRange;
        const customDurationRow = document.getElementById('custom-duration-row');
        if (customDurationRow) customDurationRow.style.display = savedRange === 'custom' ? 'grid' : 'none';
      }
      const genreSelect = document.getElementById('genre-select');
      if (genreSelect && s.genre) genreSelect.value = s.genre;

      const subStyle = s.subtitle_style || {};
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

      const isSrt = subStyle.export_srt !== undefined ? Boolean(subStyle.export_srt) : true;
      state.exportSrt = isSrt;
      const deckSrt = document.getElementById('check-export-srt');
      const settingsSrt = document.getElementById('settings-check-export-srt');
      if (deckSrt) deckSrt.checked = isSrt;
      if (settingsSrt) settingsSrt.checked = isSrt;
      const btnExportSrt = document.getElementById('btn-toggle-export-srt');
      if (btnExportSrt) btnExportSrt.classList.toggle('active', isSrt);

      state.applyToAllClips = !!s.apply_to_all_clips;
      const toggleApplyAll = document.getElementById('toggle-apply-all-clips');
      if (toggleApplyAll) toggleApplyAll.checked = state.applyToAllClips;
      const btnApplyAll = document.getElementById('btn-toggle-apply-all');
      if (btnApplyAll) btnApplyAll.classList.toggle('active', state.applyToAllClips);

      applySubtitlePresetStyle();

      if (s.custom_style !== undefined) {
        const momentVal = s.custom_style || '';
        const momentEl = document.getElementById('deck-clip-moment-input');
        const customGenreEl = document.getElementById('custom-genre-input');
        if (momentEl) momentEl.value = momentVal;
        if (customGenreEl) customGenreEl.value = momentVal;
      }

      // Restore Clipxton V2 Editing Options BEFORE rendering
      const toggleSilences = document.getElementById('toggle-remove-silences');
      const toggleHook = document.getElementById('toggle-hook-context');
      const toggleCensor = document.getElementById('toggle-auto-censor');

      if (toggleSilences) toggleSilences.checked = Boolean(s.remove_silences_enabled);
      if (toggleHook) toggleHook.checked = Boolean(s.hook_to_context_enabled);
      if (toggleCensor) toggleCensor.checked = Boolean(s.auto_censor_enabled);

      const sensitivitySelect = document.getElementById('silence-sensitivity-select');
      if (sensitivitySelect && s.silence_sensitivity) sensitivitySelect.value = s.silence_sensitivity;

      const minPauseInput = document.getElementById('silence-min-pause-input');
      if (minPauseInput && s.silence_min_pause_ms) minPauseInput.value = s.silence_min_pause_ms;

      const retainPauseInput = document.getElementById('silence-retain-pause-input');
      if (retainPauseInput && s.silence_retained_pause_ms) retainPauseInput.value = s.silence_retained_pause_ms;

      const protectAudioCheck = document.getElementById('check-silence-protect-non-speech');
      if (protectAudioCheck && s.silence_protect_non_speech !== undefined) protectAudioCheck.checked = s.silence_protect_non_speech;

      const hookDurationSelect = document.getElementById('hook-duration-select');
      if (hookDurationSelect && s.hook_duration_sec) hookDurationSelect.value = String(s.hook_duration_sec);

      const replayHookCheck = document.getElementById('check-replay-hook-in-context');
      if (replayHookCheck && s.replay_hook_in_context !== undefined) replayHookCheck.checked = s.replay_hook_in_context;

      const autoHookCheck = document.getElementById('check-auto-hook-selection');
      if (autoHookCheck && s.auto_hook_selection !== undefined) autoHookCheck.checked = s.auto_hook_selection;

      const censorStyleSelect = document.getElementById('censor-text-style-select');
      if (censorStyleSelect && s.censor_caption_style) censorStyleSelect.value = s.censor_caption_style;

      const censorSoundSelect = document.getElementById('censor-sound-effect-select');
      if (censorSoundSelect && s.censor_sound_effect) censorSoundSelect.value = s.censor_sound_effect;

      if (Array.isArray(s.censor_words) && s.censor_words.length > 0) {
        activeCensorWords = [...s.censor_words];
      }

      // Rebuild missing or stale edit plans
      clips.forEach(c => {
        if (!c.edit_plan && (s.hook_to_context_enabled || s.remove_silences_enabled || s.auto_censor_enabled)) {
          rebuildClipEditPlan(c);
        }
      });
    }

    if (state.currentTranscript && state.currentTranscript.segments?.length) {
      await fetchAndDisplayChunk(0);
    }

    renderClipsDeck();
    switchView('view-generator');

    if (state.currentProject.clips && state.currentProject.clips.length > 0) {
      setGeneratorStep(2);
      selectClip(state.currentProject.clips[0].id);
    } else {
      setGeneratorStep(1);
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

    const utilPathEl = document.getElementById('display-utilities-dir');
    const activeUtilDir = (tools.utilities && tools.utilities.directory) || 'Default Application Data Directory';
    if (utilPathEl) utilPathEl.textContent = activeUtilDir;

    const utilTag = document.getElementById('utilities-storage-status-tag');
    if (utilTag && tools.utilities) {
      if (tools.utilities.installed) {
        utilTag.textContent = 'Ready ✓';
        utilTag.className = 'storage-status-tag ready';
      } else {
        utilTag.textContent = 'Configured ✓';
        utilTag.className = 'storage-status-tag ready';
      }
    }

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
      const installedCount = (tools.whisper.models || []).filter(m => m.installed || m.openvino_installed).length;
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
    if (!anyDownloading) {
      const progBox = document.getElementById('model-progress-box');
      if (progBox && !state.activeDownloadingModel) {
        progBox.style.display = 'none';
      }
    }

    const modelsListContainer = document.getElementById('whisper-models-list');
    if (tools.whisper && tools.whisper.models) {
      state.whisperModels = tools.whisper.models;
      updateDownloadedWhisperModelsDropdown(tools.whisper.models);
      syncDeckModelWithDownloaded();
      if (modelsListContainer) {
        modelsListContainer.innerHTML = tools.whisper.models.map(m => {
          const isDownloading = m.is_downloading || (state.activeDownloadingModel === m.id);
          const dlPct = Math.round(m.download_percent || state.activeDownloadPercent || 0);

          let statusActionHtml = '';

          if (isDownloading) {
            statusActionHtml = `
              <span class="score-badge downloading" style="background: rgba(234, 179, 8, 0.15); color: #eab308; border: 1px solid rgba(234, 179, 8, 0.3);">
                ⏳ Downloading (${dlPct}%)
              </span>
            `;
          } else if (hasArc) {
            if (m.openvino_installed) {
              statusActionHtml = `
                <span class="score-badge ready-arc">✓ Already Downloaded (Intel Arc GPU)</span>
                <button class="btn btn-xs btn-danger btn-del-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} title="Delete downloaded model files">
                  🗑 Delete
                </button>
              `;
            } else if (m.installed) {
              statusActionHtml = `
                <span class="score-badge ready-cpu">✓ Ready (CPU)</span>
                <button class="btn btn-xs btn-primary btn-dl-arc" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} style="background: linear-gradient(135deg, #0ea5e9, #6366f1); border:none; box-shadow: 0 2px 8px rgba(14,165,233,0.3);">
                  ⚡ Download for Intel Arc GPU
                </button>
                <button class="btn btn-xs btn-danger btn-del-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} title="Delete downloaded model files">
                  🗑 Delete
                </button>
              `;
            } else {
              statusActionHtml = `
                <button class="btn btn-xs btn-primary btn-dl-arc" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} style="background: linear-gradient(135deg, #0ea5e9, #6366f1); border:none; box-shadow: 0 2px 8px rgba(14,165,233,0.3);">
                  ⚡ Download
                </button>
              `;
            }
          } else {
            if (m.installed) {
              statusActionHtml = `
                <span class="score-badge ready">✓ Ready</span>
                <button class="btn btn-xs btn-danger btn-del-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''} title="Delete downloaded model files">
                  🗑 Delete
                </button>
              `;
            } else {
              statusActionHtml = `
                <button class="btn btn-xs btn-primary btn-dl-model" data-model="${m.id}" ${anyDownloading ? 'disabled' : ''}>
                  Download
                </button>
              `;
            }
          }

          let displayName = m.name;
          let displayDesc = m.description;
          let versionPill = '';
          let sizePill = `<span class="tool-model-size">~${m.size_mb || 145} MB</span>`;

          if (m.id === 'base' || m.id === 'base.en') {
            displayName = 'Model V1 — Standard';
            displayDesc = 'Faster processing. A great choice for everyday videos.';
            versionPill = '<span class="tool-model-pill">V1</span>';
            sizePill = '<span class="tool-model-size">~145 MB</span>';
          } else if (m.id === 'large-v3-turbo') {
            displayName = 'Model V2 — Enhanced';
            displayDesc = 'More detailed transcription with multilingual support.';
            versionPill = '<span class="tool-model-pill">V2</span>';
            sizePill = '<span class="tool-model-size">~1.6 GB</span>';
          }

          return `
            <div class="tool-model-item" id="tool-model-row-${m.id}">
              <div class="tool-model-info">
                <div class="tool-model-header">
                  <span class="tool-model-name">${displayName}</span>
                  ${versionPill}
                  ${sizePill}
                </div>
                <div class="tool-model-desc">${displayDesc}</div>
              </div>
              <div class="tool-model-actions">
                ${statusActionHtml}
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

        modelsListContainer.querySelectorAll('.btn-del-model').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const modelId = e.currentTarget.getAttribute('data-model');
            handleDeleteWhisperModel(modelId);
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
  const installed = (models || []).filter(m => m.installed || m.openvino_installed);

  select.innerHTML = '';

  if (installed.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '⚠️ No models downloaded yet (Go to "Installation & Tools" to download)';
    opt.disabled = true;
    opt.selected = true;
    select.appendChild(opt);
    if (helpText) {
      helpText.textContent = 'No local speech models downloaded. Please download at least one model in the "Installation & Tools" tab.';
      helpText.style.color = 'var(--warning)';
    }
    return;
  }

  if (helpText) {
    helpText.textContent = 'Showing only downloaded speech models. Download more in the "Installation & Tools" tab.';
    helpText.style.color = 'var(--text-dim)';
  }

  installed.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    const gpuTag = m.openvino_installed ? ' [Intel Arc GPU]' : '';
    const isArcInstalled = !!m.openvino_installed;
    const dispName = getModelDisplayName(m.id, isArcInstalled);
    const sizeStr = (m.id === 'large-v3-turbo') ? '~1.6 GB' : '~145 MB';
    opt.textContent = `${dispName} (${sizeStr}) ✓`;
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
          setTimeout(() => {
            if (progBox) progBox.style.display = 'none';
          }, 1500);
        } else if (st.status === 'error') {
          clearInterval(ffmpegInstallInterval);
          if (btn) btn.disabled = false;
          showToast(`FFmpeg install failed: ${st.error || st.message}`, 'error');
          setTimeout(() => {
            if (progBox) progBox.style.display = 'none';
          }, 2500);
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

async function handleDeleteWhisperModel(modelId) {
  const displayName = getModelDisplayName(modelId, state.hasIntelArc);
  const confirmed = confirm(`Are you sure you want to delete ${displayName}? This will remove the local model files from your device.`);
  if (!confirmed) return;

  try {
    showToast(`Deleting ${displayName}...`, 'info', 3000);
    const res = await window.api.deleteWhisperModel({ model_id: modelId });
    if (res && res.success) {
      showToast(`✓ ${displayName} deleted successfully.`, 'success', 4000);
    } else {
      showToast(`Notice: Model files removed.`, 'info', 3000);
    }
  } catch (err) {
    console.error('[DeleteModel] Error:', err);
    showToast(`Failed to delete model: ${err.message}`, 'error', 4000);
  } finally {
    await refreshToolsStatus();
  }
}

async function handleDownloadWhisperModel(modelId, preferOpenVino = false) {
  const progBox = document.getElementById('model-progress-box');
  const progMsg = document.getElementById('model-progress-msg');
  const progPct = document.getElementById('model-progress-pct');
  const progBar = document.getElementById('model-progress-bar');

  state.activeDownloadingModel = modelId;
  state.activeDownloadPercent = 5;

  const isArc = preferOpenVino || (state.hasIntelArc && ['tiny.en', 'base.en', 'small.en', 'medium.en', 'large-v3', 'large-v3-turbo'].includes(modelId));

  if (progBox) progBox.style.display = 'flex';
  if (progBar) progBar.style.width = '5%';
  if (progPct) progPct.textContent = '5%';
  const displayName = getModelDisplayName(modelId, isArc);
  if (progMsg) progMsg.textContent = `Connecting to download ${displayName}...`;

  showToast(`Downloading ${displayName}...`, 'info', 5000);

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
        if (progMsg) {
          let msg = st.message || `Downloading ${displayName}...`;
          msg = msg.replace(/Systran\/faster-whisper-[^\s]+/gi, displayName)
                   .replace(/mobiuslabsgmbh\/[^\s]+/gi, displayName)
                   .replace(/OpenVINO\/whisper-[^\s]+/gi, displayName)
                   .replace(/whisper/gi, 'AI')
                   .replace(/openvino/gi, 'Hardware Accelerated')
                   .replace(/large-v3-turbo/gi, 'Model V2')
                   .replace(/base\.en|base/gi, 'Model V1');
          progMsg.textContent = msg;
        }

        updateModelRowToDownloading(modelId, pct);

        if (st.status === 'completed') {
          clearInterval(modelDownloadInterval);
          state.activeDownloadingModel = null;
          state.activeDownloadPercent = 0;
          if (progMsg) {
            progMsg.innerHTML = `<span style="color: #10b981; font-weight: 600;">✓ ${displayName} downloaded successfully & ready for Intel Arc GPU!</span>`;
          }
          if (progBar) {
            progBar.style.width = '100%';
            progBar.style.background = '#10b981';
          }
          if (progPct) {
            progPct.textContent = '100%';
          }
          showToast(`⚡ ${displayName} is downloaded and ready!`, 'success', 5000);
          await refreshToolsStatus();

          // Automatically hide progress box after showing completion
          setTimeout(() => {
            if (progBox && !state.activeDownloadingModel) {
              progBox.style.display = 'none';
              if (progBar) {
                progBar.style.width = '0%';
                progBar.style.background = '';
              }
              if (progPct) progPct.textContent = '0%';
              if (progMsg) progMsg.textContent = '';
            }
          }, 1500);
        } else if (st.status === 'error') {
          clearInterval(modelDownloadInterval);
          state.activeDownloadingModel = null;
          state.activeDownloadPercent = 0;
          showToast(`Model download failed: ${st.error || st.message}`, 'error');
          await refreshToolsStatus();
          setTimeout(() => {
            if (progBox && !state.activeDownloadingModel) {
              progBox.style.display = 'none';
            }
          }, 2500);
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
  const dir = await window.api.selectDirectoryWithTitle('Select Storage Folder for Speech Models');
  if (dir) {
    const whPathEl = document.getElementById('display-whisper-dir');
    if (whPathEl) whPathEl.textContent = dir;
    showToast(`Updating speech models storage to: ${dir}...`, 'info');
    await window.api.setToolsPaths({ whisper_models_dir: dir });
    showToast(`Speech models storage updated to: ${dir}`, 'success');
    await refreshToolsStatus();
  }
}

async function handleResetWhisperDir() {
  await window.api.setToolsPaths({ whisper_models_dir: '' });
  showToast('Reset speech models to standard cache', 'info');
  await refreshToolsStatus();
}

async function handleBrowseUtilitiesDir() {
  try {
    const selectFn = window.api.selectDirectoryWithTitle || window.api.selectDirectory || window.api.selectOutputDirectory;
    if (!selectFn) {
      showToast('Folder selection dialog is unavailable', 'error');
      return;
    }
    const dir = await selectFn('Select Storage Folder for Application Utilities');
    if (dir) {
      const utilPathEl = document.getElementById('display-utilities-dir');
      if (utilPathEl) utilPathEl.textContent = dir;
      showToast(`Updating core utilities storage to: ${dir}...`, 'info');
      await window.api.setToolsPaths({ utilities_dir: dir });
      showToast(`Core utilities storage updated to: ${dir}`, 'success');
      await refreshToolsStatus();
    }
  } catch (err) {
    console.error('Failed to select utilities directory:', err);
    showToast(`Failed to select directory: ${err.message}`, 'error');
  }
}

async function handleResetUtilitiesDir() {
  await window.api.setToolsPaths({ utilities_dir: '' });
  showToast('Reset utilities storage to standard app data directory', 'info');
  await refreshToolsStatus();
}

async function handleOpenFFmpegFolder() {
  if (currentToolsData && currentToolsData.ffmpeg && currentToolsData.ffmpeg.directory) {
    window.api.openFolder(currentToolsData.ffmpeg.directory);
  } else {
    showToast('FFmpeg directory not configured.', 'warning');
  }
}


// ==================== REQUIRED UTILITIES & CORE ENGINE SETUP ====================
let engineSetupInterval = null;

async function checkAndPromptEngineSetup() {
  try {
    const res = await window.api.getToolsStatus();
    const hasFFmpeg = !!(res?.tools?.utilities?.installed || res?.tools?.ffmpeg?.installed);
    const downloadedModels = (res?.tools?.whisper?.models || []).filter(m => !!(m.installed || m.openvino_installed));
    const hasModel = downloadedModels.length > 0;

    // Prompt user if either core utilities (FFmpeg) or speech models are not downloaded
    if (!hasFFmpeg || !hasModel) {
      showEngineSetupModal();
    }
  } catch (e) {
    console.warn('[EngineSetup] Status check error:', e);
  }
}

function updateEngineSetupModalCards() {
  const downloaded = getDownloadedWhisperModels();
  const hasV1 = !!(downloaded && downloaded.some(m => m.id === 'base' || m.id === 'base.en'));
  const hasV2 = !!(downloaded && downloaded.some(m => m.id === 'large-v3-turbo' || m.id === 'large-v3'));

  const cardV1 = document.getElementById('setup-card-v1');
  const cardV2 = document.getElementById('setup-card-v2');
  const badgeV1 = document.getElementById('setup-card-v1-downloaded-badge');
  const badgeV2 = document.getElementById('setup-card-v2-downloaded-badge');
  const radioV1 = cardV1 ? cardV1.querySelector('input[type="radio"]') : null;
  const radioV2 = cardV2 ? cardV2.querySelector('input[type="radio"]') : null;

  // Model V1 status
  if (cardV1) {
    if (hasV1) {
      cardV1.classList.add('is-downloaded');
      cardV1.classList.remove('active');
      if (badgeV1) badgeV1.style.display = 'inline-flex';
      cardV1.setAttribute('title', 'Model V1 is already downloaded and ready.');
    } else {
      cardV1.classList.remove('is-downloaded');
      if (badgeV1) badgeV1.style.display = 'none';
      cardV1.removeAttribute('title');
    }
  }

  // Model V2 status
  if (cardV2) {
    if (hasV2) {
      cardV2.classList.add('is-downloaded');
      cardV2.classList.remove('active');
      if (badgeV2) badgeV2.style.display = 'inline-flex';
      cardV2.setAttribute('title', 'Model V2 is already downloaded and ready.');
    } else {
      cardV2.classList.remove('is-downloaded');
      if (badgeV2) badgeV2.style.display = 'none';
      cardV2.removeAttribute('title');
    }
  }

  // Active selection logic:
  // If V2 is already downloaded, V1 must be the only selectable one!
  if (hasV2 && !hasV1) {
    if (cardV1) cardV1.classList.add('active');
    if (cardV2) cardV2.classList.remove('active');
    if (radioV1) radioV1.checked = true;
    if (radioV2) radioV2.checked = false;
  } else if (hasV1 && !hasV2) {
    if (cardV2) cardV2.classList.add('active');
    if (cardV1) cardV1.classList.remove('active');
    if (radioV2) radioV2.checked = true;
    if (radioV1) radioV1.checked = false;
  } else if (!hasV1 && !hasV2) {
    if (cardV1) cardV1.classList.add('active');
    if (cardV2) cardV2.classList.remove('active');
    if (radioV1) radioV1.checked = true;
  }
}

function showEngineSetupModal() {
  const modal = document.getElementById('engine-setup-modal');
  if (!modal) return;
  modal.style.display = 'flex';

  const pathInput = document.getElementById('engine-setup-storage-path');
  if (pathInput) {
    const currentUtilDir = currentToolsData?.whisper?.storage_dir || currentToolsData?.utilities?.directory || 'Default Application Storage';
    pathInput.value = currentUtilDir;
  }

  const progBox = document.getElementById('engine-setup-progress-box');
  if (progBox) progBox.style.display = 'none';

  const folderAlert = document.getElementById('engine-setup-folder-alert');
  if (folderAlert) {
    folderAlert.style.display = 'none';
    folderAlert.className = 'engine-setup-folder-alert';
    folderAlert.innerHTML = '';
  }

  const successBanner = document.getElementById('engine-setup-success-banner');
  if (successBanner) successBanner.style.display = 'none';

  const btnInstall = document.getElementById('btn-engine-setup-install');
  if (btnInstall) {
    btnInstall.style.display = 'inline-flex';
    btnInstall.disabled = false;
  }

  const btnAlready = document.getElementById('btn-engine-setup-browse-existing');
  if (btnAlready) btnAlready.disabled = false;

  const btnFinish = document.getElementById('btn-engine-setup-finish');
  if (btnFinish) btnFinish.style.display = 'none';

  // Synchronize already downloaded banners on modal cards
  updateEngineSetupModalCards();
}

function hideEngineSetupModal() {
  const modal = document.getElementById('engine-setup-modal');
  if (modal) modal.style.display = 'none';
  if (engineSetupInterval) {
    clearInterval(engineSetupInterval);
    engineSetupInterval = null;
  }
}

function setupEngineSetupModal() {
  const modal = document.getElementById('engine-setup-modal');
  if (!modal) return;

  const btnClose = document.getElementById('btn-engine-setup-close');
  const btnSkip = document.getElementById('btn-engine-setup-skip');
  const btnFinish = document.getElementById('btn-engine-setup-finish');
  if (btnClose) btnClose.addEventListener('click', hideEngineSetupModal);
  if (btnSkip) btnSkip.addEventListener('click', hideEngineSetupModal);
  if (btnFinish) btnFinish.addEventListener('click', hideEngineSetupModal);

  // Model Selection Cards inside modal
  const cardSetupV1 = document.getElementById('setup-card-v1');
  const cardSetupV2 = document.getElementById('setup-card-v2');
  if (cardSetupV1 && cardSetupV2) {
    cardSetupV1.addEventListener('click', (e) => {
      if (cardSetupV1.classList.contains('is-downloaded')) {
        e.preventDefault();
        showToast('Model V1 is already downloaded and ready to use.', 'info', 2500);
        return;
      }
      cardSetupV1.classList.add('active');
      cardSetupV2.classList.remove('active');
      const radio = cardSetupV1.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    });
    cardSetupV2.addEventListener('click', (e) => {
      if (cardSetupV2.classList.contains('is-downloaded')) {
        e.preventDefault();
        showToast('Model V2 is already downloaded and ready to use.', 'info', 2500);
        return;
      }
      cardSetupV2.classList.add('active');
      cardSetupV1.classList.remove('active');
      const radio = cardSetupV2.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    });
  }

  // Storage path browser
  const btnBrowse = document.getElementById('btn-browse-engine-dir');
  const pathInput = document.getElementById('engine-setup-storage-path');
  if (btnBrowse) {
    btnBrowse.addEventListener('click', async () => {
      const chosen = await window.api.selectDirectoryWithTitle('Select Storage Directory for Engine & Models');
      if (chosen) {
        if (pathInput) pathInput.value = chosen;
        await window.api.setToolsPaths({ whisper_models_dir: chosen, utilities_dir: chosen });
        showToast(`Storage directory set to: ${chosen}`, 'info');
        await refreshToolsStatus();
      }
    });
  }

  // "Already downloaded?" feature: Choose existing folder and verify models
  const btnAlreadyDownloaded = document.getElementById('btn-engine-setup-browse-existing');
  const folderAlert = document.getElementById('engine-setup-folder-alert');

  if (btnAlreadyDownloaded) {
    btnAlreadyDownloaded.addEventListener('click', async () => {
      if (folderAlert) {
        folderAlert.style.display = 'none';
        folderAlert.className = 'engine-setup-folder-alert';
        folderAlert.innerHTML = '';
      }

      const selectedDir = await window.api.selectDirectoryWithTitle('Select Folder Containing Downloaded Models');
      if (!selectedDir) {
        // User cancelled picker dialog: do nothing, do not close modal
        return;
      }

      if (folderAlert) {
        folderAlert.className = 'engine-setup-folder-alert';
        folderAlert.style.background = 'rgba(99, 102, 241, 0.1)';
        folderAlert.style.border = '1px solid rgba(99, 102, 241, 0.25)';
        folderAlert.style.color = '#a5b4fc';
        folderAlert.innerHTML = `<span>🔍 Analyzing folder: <code style="font-size: 11px;">${selectedDir}</code>...</span>`;
        folderAlert.style.display = 'flex';
      }

      try {
        const result = await window.api.checkFolderForModels(selectedDir);

        if (result && result.found) {
          // Found downloaded models!
          if (folderAlert) {
            folderAlert.className = 'engine-setup-folder-alert success';
            folderAlert.innerHTML = `<span>🎉 Downloaded model verified and linked successfully! (${result.models.join(', ')})</span>`;
            folderAlert.style.display = 'flex';
          }
          if (pathInput) pathInput.value = selectedDir;
          showToast('Downloaded models verified and linked successfully! 🎉', 'success', 5000);

          await refreshToolsStatus();
          syncDeckModelWithDownloaded();

          const btnInstall = document.getElementById('btn-engine-setup-install');
          const btnFinish = document.getElementById('btn-engine-setup-finish');
          if (btnInstall) btnInstall.style.display = 'none';
          if (btnFinish) btnFinish.style.display = 'inline-flex';

          setTimeout(() => {
            hideEngineSetupModal();
          }, 1500);
        } else {
          // NO downloaded versions found: Show warning, DO NOT CLOSE MODAL!
          if (folderAlert) {
            folderAlert.className = 'engine-setup-folder-alert warning';
            folderAlert.innerHTML = `<span>⚠️ There aren't any downloaded versions in this folder.</span>`;
            folderAlert.style.display = 'flex';
          }
          showToast("There aren't any downloaded versions in this folder.", 'warning', 5000);
        }
      } catch (err) {
        if (folderAlert) {
          folderAlert.className = 'engine-setup-folder-alert warning';
          folderAlert.innerHTML = `<span>⚠️ Verification error: ${err.message || 'Could not inspect folder'}</span>`;
          folderAlert.style.display = 'flex';
        }
        showToast(`Error analyzing folder: ${err.message}`, 'error');
      }
    });
  }

  // Unified Download & Install Button
  const btnInstall = document.getElementById('btn-engine-setup-install');
  const progBox = document.getElementById('engine-setup-progress-box');
  const progMsg = document.getElementById('engine-setup-progress-msg');
  const progPct = document.getElementById('engine-setup-progress-pct');
  const progBar = document.getElementById('engine-setup-progress-bar');
  const successBanner = document.getElementById('engine-setup-success-banner');

  if (btnInstall) {
    btnInstall.addEventListener('click', async () => {
      // Determine chosen model version
      const checkedRadio = document.querySelector('input[name="setup-model-version"]:checked');
      const selectedModelSize = (checkedRadio && checkedRadio.value === 'large-v3-turbo') ? 'large-v3-turbo' : 'base';

      btnInstall.disabled = true;
      if (btnAlreadyDownloaded) btnAlreadyDownloaded.disabled = true;
      if (btnBrowse) btnBrowse.disabled = true;
      if (folderAlert) folderAlert.style.display = 'none';

      if (progBox) progBox.style.display = 'block';
      if (progBar) progBar.style.width = '5%';
      if (progPct) progPct.textContent = '5%';
      if (progMsg) progMsg.textContent = 'Initializing engine and utilities download...';

      try {
        await window.api.runEasySetup({ model_size: selectedModelSize });

        if (engineSetupInterval) clearInterval(engineSetupInterval);
        engineSetupInterval = setInterval(async () => {
          try {
            const st = await window.api.getEasySetupStatus();
            if (!st) return;
            const pct = Math.round(st.percent || 0);
            if (progBar) progBar.style.width = `${pct}%`;
            if (progPct) progPct.textContent = `${pct}%`;
            if (progMsg) progMsg.textContent = st.message || 'Installing core engine & utilities...';

            if (st.status === 'completed') {
              clearInterval(engineSetupInterval);
              engineSetupInterval = null;
              if (progBar) progBar.style.width = '100%';
              if (progPct) progPct.textContent = '100%';
              if (successBanner) successBanner.style.display = 'block';
              btnInstall.style.display = 'none';
              if (btnFinish) btnFinish.style.display = 'inline-flex';
              showToast('🎉 Core engine and utilities installed successfully!', 'success', 5000);
              await refreshToolsStatus();
              syncDeckModelWithDownloaded();
            } else if (st.status === 'error') {
              clearInterval(engineSetupInterval);
              engineSetupInterval = null;
              btnInstall.disabled = false;
              if (btnAlreadyDownloaded) btnAlreadyDownloaded.disabled = false;
              if (btnBrowse) btnBrowse.disabled = false;
              showToast(`Engine setup failed: ${st.error || st.message}`, 'error');
            }
          } catch (e) {}
        }, 500);
      } catch (err) {
        btnInstall.disabled = false;
        if (btnAlreadyDownloaded) btnAlreadyDownloaded.disabled = false;
        if (btnBrowse) btnBrowse.disabled = false;
        showToast(`Setup error: ${err.message}`, 'error');
      }
    });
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
      await checkAndPromptEngineSetup();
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

// ==================== ONLINE COMMERCIAL LICENSING CONTROLLER ====================
function showLicenseRevokedModal(reason, isRegenerated = false) {
  state.isLicenseRevoked = true;
  if (!state.license) state.license = {};
  state.license.status = isRegenerated ? 'regenerated' : 'revoked';
  state.license.revocationReason = reason;

  const modal = document.getElementById('modal-license-revoked');
  const title = document.getElementById('revocation-modal-title');
  const subtitle = document.getElementById('revocation-modal-subtitle');
  const reasonLabel = document.getElementById('revocation-modal-reason-label');
  const reasonText = document.getElementById('revocation-modal-reason-text');
  const note = document.getElementById('revocation-modal-note');
  const iconWrap = document.getElementById('revocation-modal-icon-wrap');
  const btnActivate = document.getElementById('btn-revocation-activate-new');

  if (isRegenerated) {
    if (title) title.textContent = 'License Key Regenerated';
    if (subtitle) subtitle.textContent = 'Your commercial license key was replaced with a new key by the administrator.';
    if (reasonLabel) reasonLabel.textContent = 'SECURITY NOTICE';
    if (reasonText) reasonText.textContent = reason || 'License key was regenerated in the admin portal';
    if (note) note.textContent = 'A new commercial license key has been issued for this license. Please enter your new license key to continue using Clipxton.';
    if (btnActivate) btnActivate.textContent = 'Enter New License Key';
    if (iconWrap) {
      iconWrap.innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>`;
    }
  } else {
    if (title) title.textContent = 'License Access Terminated';
    if (subtitle) subtitle.textContent = 'Your Clipxton commercial license key has been revoked by the administrator.';
    if (reasonLabel) reasonLabel.textContent = 'REASON FROM ADMINISTRATOR';
    if (reasonText) reasonText.textContent = reason || 'Administrative Revocation';
    if (note) note.textContent = 'All software processing and export privileges have been disabled on this device. To resume using Clipxton, please activate with a new valid commercial license key.';
    if (btnActivate) btnActivate.textContent = 'Activate New Key';
    if (iconWrap) {
      iconWrap.innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>`;
    }
  }

  if (modal) {
    modal.style.display = 'flex';
  }
  showToast(isRegenerated ? 'License key regenerated. Please enter your new key.' : `License Access Terminated: ${reason || 'Administrative Revocation'}`, isRegenerated ? 'info' : 'error', 6000);
}
async function loadAndRenderLicense() {
  try {
    const license = await window.api.getLicenseStatus();
    state.license = license;
    if (license && license.status === 'revoked') {
      state.isLicenseRevoked = true;
    } else if (license && license.status === 'active') {
      state.isLicenseRevoked = false;
      const modal = document.getElementById('modal-license-revoked');
      if (modal) modal.style.display = 'none';
    }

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
    
    if (badge) {
      if (license.mode === 'open_source') {
        badge.textContent = 'OPEN SOURCE (GPL-3.0)';
        badge.className = 'score-badge status-badge active';
      } else if (license.mode === 'online_key') {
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

      } else {
        badge.textContent = 'UNLICENSED';
        badge.className = 'score-badge status-badge unlicensed';
      }
    }

    if (displayPlan) displayPlan.textContent = license.planDisplayName || 'Clipxton Open Source (GPL-3.0)';
    if (displayType) {
      if (license.mode === 'open_source') {
        displayType.textContent = 'Free & Open Source (GPL-3.0)';
      } else if (license.mode === 'online_key') {
        displayType.textContent = 'Online Key (' + (license.isPerpetual ? 'Perpetual' : 'Subscription') + ')';

      } else {
        displayType.textContent = 'Free Community Tier';
      }
    }

    if (displayLicensee) displayLicensee.textContent = license.licenseeName || 'Open Source Community';
    if (displayId) displayId.textContent = license.licenseKey || license.licenseId || '—';
    if (displayIssued) displayIssued.textContent = license.issuedAt ? new Date(license.issuedAt).toLocaleDateString() : '—';
    if (displayExpires) displayExpires.textContent = license.expiresAt ? new Date(license.expiresAt).toLocaleDateString() : (license.isValid ? 'Never (Perpetual)' : '—');
    
    if (displayDeviceId) displayDeviceId.textContent = license.deviceId || '—';
    if (displayLastCheckin) {
      if (license.lastValidatedAt) {
        displayLastCheckin.textContent = new Date(license.lastValidatedAt).toLocaleString();
      } else if (license.mode === 'open_source') {
        displayLastCheckin.textContent = 'Not Required (Open Source)';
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
      if (license.mode === 'open_source') {
        bannerText.innerHTML = '<strong>Open Source Edition (GPL-3.0):</strong> All local video clipping, 4K hardware rendering, subtitles, and BYOK / Manual AI features are unlocked out of the box with no license key required.';
      } else if (license.status === 'revoked') {
        bannerText.innerHTML = '<strong>License Revoked:</strong> This license key was revoked by the software administrator.';
      } else if (license.status === 'expired') {
        bannerText.innerHTML = '<strong>License Expired:</strong> Your commercial license has expired. Please enter a renewed key to continue.';
      } else if (license.mode === 'online_key' && license.isValid) {
        bannerText.innerHTML = '<strong>Online License Active:</strong> Device seat registered. All features unlocked.';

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
        showLicenseRevokedModal(license.revocationReason || license.detail, false);
      } else if (license.status === 'regenerated') {
        startupMsg = 'Your license key was regenerated by the software administrator. Please enter your new license key.';
        showLicenseRevokedModal(license.revocationReason || license.detail, true);
      } else if (license.status === 'expired') {
        startupMsg = 'Your commercial license has expired. Please enter a renewed key to continue.';
      }
      showStartupLicenseScreen(startupMsg, 'danger');
    }

    // Button visibility
    if (btnValidateNow) btnValidateNow.style.display = (license.mode === 'online_key') ? 'inline-block' : 'none';
    if (btnDeactivateDevice) btnDeactivateDevice.style.display = (license.mode === 'online_key' && license.isValid) ? 'inline-block' : 'none';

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
      await checkAndPromptEngineSetup();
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
    if (res && (res.status === 'revoked' || res.status === 'regenerated')) {
      const isRegen = (res.status === 'regenerated');
      showLicenseRevokedModal(res.reason || res.license?.revocationReason, isRegen);
      await loadAndRenderLicense();
      return;
    }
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
      showToast('Device key removed. Reverted to Clipxton Open Source Edition.', 'info', 5000);
      await loadAndRenderLicense();
    } else {
      showToast('Deactivation failed: ' + (res ? res.error : 'Server error'), 'error');
    }
  } catch (err) {
    showToast('Error deactivating device: ' + err.message, 'error');
  }
}

// ==================== APPLICATION AUTO-UPDATER CONTROLLER ====================
let currentAppVersion = '2.0.4';

let updateBannerDismissedVersion = null;
let updatePopupDismissedVersion = null;

async function initUpdater() {
  const versionBadge = document.getElementById('app-version-badge');
  const statusTitle = document.getElementById('update-status-title');
  const btnCheck = document.getElementById('btn-check-updates');
  const btnDownload = document.getElementById('btn-download-update');
  const btnRestart = document.getElementById('btn-restart-update');

  // State 1 Banner & State 2/3 Modal Elements
  const banner = document.getElementById('update-notification-banner');
  const btnBannerUpdateNow = document.getElementById('btn-banner-update-now');
  const btnBannerDismiss = document.getElementById('btn-banner-dismiss');
  const modal = document.getElementById('modal-update-dialog');
  const btnCancelUpdate = document.getElementById('btn-cancel-update-download');
  const btnRetryUpdate = document.getElementById('btn-retry-update-download');
  const btnCloseError = document.getElementById('btn-close-update-error');

  try {
    if (window.api && window.api.getAppVersion) {
      currentAppVersion = await window.api.getAppVersion();
    }
  } catch (e) {}

  if (versionBadge) versionBadge.textContent = 'v' + currentAppVersion;
  if (statusTitle) statusTitle.textContent = 'Current Version: v' + currentAppVersion;

  // Post-update confirmation detection
  try {
    const lastSeen = localStorage.getItem('clipxton_last_seen_version');
    if (lastSeen && lastSeen !== currentAppVersion) {
      showToast(`🎉 Clipxton has been updated to v${currentAppVersion}!`, 'success', 6000);
    }
    localStorage.setItem('clipxton_last_seen_version', currentAppVersion);
  } catch (e) {}

  // State 1 Banner: Update Now click
  if (btnBannerUpdateNow) {
    btnBannerUpdateNow.addEventListener('click', async () => {
      if (banner) banner.style.display = 'none';
      openUpdateModal('downloading');
      try {
        if (window.api && window.api.downloadUpdate) {
          await window.api.downloadUpdate();
        }
      } catch (err) {
        openUpdateModal('error', err.message);
      }
    });
  }

  // State 1 Banner: Dismiss click
  if (btnBannerDismiss) {
    btnBannerDismiss.addEventListener('click', () => {
      if (banner) banner.style.display = 'none';
      if (window._latestAvailableVersion) {
        updateBannerDismissedVersion = window._latestAvailableVersion;
      }
    });
  }

  // State 2 Modal: Cancel download
  if (btnCancelUpdate) {
    btnCancelUpdate.addEventListener('click', async () => {
      try {
        if (window.api && window.api.cancelUpdateDownload) {
          await window.api.cancelUpdateDownload();
        }
      } catch (e) {}
      if (modal) modal.style.display = 'none';
    });
  }

  // Error State: Retry download
  if (btnRetryUpdate) {
    btnRetryUpdate.addEventListener('click', async () => {
      openUpdateModal('downloading');
      try {
        if (window.api && window.api.downloadUpdate) {
          await window.api.downloadUpdate();
        }
      } catch (err) {
        openUpdateModal('error', err.message);
      }
    });
  }

  // Error State: Dismiss modal
  if (btnCloseError) {
    btnCloseError.addEventListener('click', () => {
      if (modal) modal.style.display = 'none';
    });
  }

  // State 1 Modal: Update Now & Later buttons
  const btnModalUpdateNow = document.getElementById('btn-modal-update-now');
  const btnModalUpdateLater = document.getElementById('btn-modal-update-later');

  if (btnModalUpdateNow) {
    btnModalUpdateNow.addEventListener('click', async () => {
      openUpdateModal('downloading');
      try {
        if (window.api && window.api.downloadUpdate) {
          await window.api.downloadUpdate();
        }
      } catch (err) {
        openUpdateModal('error', err.message);
      }
    });
  }

  if (btnModalUpdateLater) {
    btnModalUpdateLater.addEventListener('click', () => {
      if (modal) modal.style.display = 'none';
      if (window._latestAvailableVersion) {
        updatePopupDismissedVersion = window._latestAvailableVersion;
      }
    });
  }

  if (btnCheck) {
    btnCheck.addEventListener('click', async () => {
      showToast('Checking for updates...', 'info', 3000);
      try {
        if (window.api && window.api.checkForUpdates) {
          const res = await window.api.checkForUpdates(true);
          if (res && res.error) {
            showToast('Update check notice: ' + res.error, 'warning', 5000);
          } else if (res && !res.updateAvailable) {
            showToast('Clipxton is up to date. Latest release installed.', 'success', 4000);
          } else if (res && res.updateAvailable) {
            showToast(`Clipxton v${res.version} is available!`, 'info', 4000);
          }
        }
      } catch (err) {
        showToast('Error checking for updates: ' + err.message, 'error', 5000);
      }
    });
  }

  if (btnDownload) {
    btnDownload.addEventListener('click', async () => {
      openUpdateModal('downloading');
      try {
        if (window.api && window.api.downloadUpdate) {
          await window.api.downloadUpdate();
        }
      } catch (err) {
        openUpdateModal('error', err.message);
      }
    });
  }

  if (btnRestart) {
    btnRestart.addEventListener('click', async () => {
      openUpdateModal('restart');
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

  // Automatic real-time online update check triggers & background poller
  if (navigator.onLine && window.api && window.api.checkForUpdates) {
    setTimeout(() => {
      window.api.checkForUpdates(false).catch(() => {});
    }, 1500);
  }

  // Check immediately whenever network connectivity recovers
  window.addEventListener('online', () => {
    checkPendingUpdateModal();
    if (window.api && window.api.checkForUpdates) {
      window.api.checkForUpdates(false).catch(() => {});
    }
  });

  // Check immediately when user switches focus back to the Clipxton window
  window.addEventListener('focus', () => {
    checkPendingUpdateModal();
    if (navigator.onLine && window.api && window.api.checkForUpdates) {
      window.api.checkForUpdates(false).catch(() => {});
    }
  });

  // Real-time background poller: checks every 20 seconds while user is working in the app
  setInterval(() => {
    checkPendingUpdateModal();
    if (navigator.onLine && window.api && window.api.checkForUpdates) {
      window.api.checkForUpdates(false).catch(() => {});
    }
  }, 20 * 1000);
}

function checkPendingUpdateModal() {
  if (window._latestAvailableVersion && updatePopupDismissedVersion !== window._latestAvailableVersion) {
    if (!state.isTranscribing && !state.isExporting) {
      const modal = document.getElementById('modal-update-dialog');
      if (modal && modal.style.display !== 'flex') {
        openUpdateModal('available');
      }
    }
  }
}

function openUpdateModal(stage, errorMsg = '') {
  const modal = document.getElementById('modal-update-dialog');
  const stageAvailable = document.getElementById('update-stage-available');
  const stageDownloading = document.getElementById('update-stage-downloading');
  const stageRestart = document.getElementById('update-stage-restart');
  const stageError = document.getElementById('update-stage-error');
  const errorMsgEl = document.getElementById('update-modal-error-msg');

  if (!modal) return;
  modal.style.display = 'flex';

  if (stageAvailable) stageAvailable.style.display = (stage === 'available') ? 'flex' : 'none';
  if (stageDownloading) stageDownloading.style.display = (stage === 'downloading') ? 'flex' : 'none';
  if (stageRestart) stageRestart.style.display = (stage === 'restart') ? 'flex' : 'none';
  if (stageError) {
    stageError.style.display = (stage === 'error') ? 'flex' : 'none';
    if (errorMsgEl && errorMsg) errorMsgEl.textContent = errorMsg;
  }
}

function renderUpdateStatus(status) {
  if (!status) return;

  // Settings view elements
  const statusTitle = document.getElementById('update-status-title');
  const statusDetail = document.getElementById('update-status-detail');
  const badgeStatus = document.getElementById('update-badge-status');
  const btnDownload = document.getElementById('btn-download-update');
  const btnRestart = document.getElementById('btn-restart-update');

  // Banner elements (State 1)
  const banner = document.getElementById('update-notification-banner');
  const bannerDesc = document.getElementById('update-banner-desc');

  // Modal elements (States 1, 2 & 3)
  const modal = document.getElementById('modal-update-dialog');
  const modalProgressMsg = document.getElementById('update-modal-progress-msg');
  const modalProgressPct = document.getElementById('update-modal-progress-pct');
  const modalProgressBar = document.getElementById('update-modal-progress-bar');

  if (status.status === 'checking') {
    if (statusDetail) statusDetail.textContent = 'Checking for updates...';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'CHECKING';
      badgeStatus.className = 'score-badge status-badge unlicensed';
    }
  } else if (status.status === 'available') {
    window._latestAvailableVersion = status.availableVersion;
    if (statusTitle) statusTitle.textContent = 'Update Available: v' + status.availableVersion;
    if (statusDetail) statusDetail.textContent = 'Version ' + status.availableVersion + ' is ready to install.';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'UPDATE AVAILABLE';
      badgeStatus.className = 'score-badge status-badge active';
    }
    if (btnDownload) btnDownload.style.display = 'inline-block';
    if (btnRestart) btnRestart.style.display = 'none';

    // Show State 1 Banner if not dismissed for this version and no active export/transcription
    if (banner && updateBannerDismissedVersion !== status.availableVersion) {
      if (!state.isTranscribing && !state.isExporting) {
        banner.style.display = 'flex';
        if (bannerDesc) bannerDesc.textContent = `Version ${status.availableVersion} is ready to install.`;
      }
    }

    // Show Update Modal Popup on screen if not dismissed for this version
    const modalAvailableTitle = document.getElementById('update-available-modal-title');
    const modalAvailableDesc = document.getElementById('update-available-modal-desc');
    if (modalAvailableTitle) modalAvailableTitle.textContent = `Clipxton v${status.availableVersion} Available!`;
    if (modalAvailableDesc) modalAvailableDesc.textContent = `Version ${status.availableVersion} is ready to download and install.`;

    if (updatePopupDismissedVersion !== status.availableVersion) {
      if (!state.isTranscribing && !state.isExporting) {
        openUpdateModal('available');
      }
    }
  } else if (status.status === 'downloading') {
    if (banner) banner.style.display = 'none';
    openUpdateModal('downloading');

    const pct = status.downloadProgress ? status.downloadProgress.percent : 0;
    if (modalProgressPct) modalProgressPct.textContent = pct + '%';
    if (modalProgressBar) modalProgressBar.style.width = pct + '%';
    if (modalProgressMsg) modalProgressMsg.textContent = `Downloading update... (${pct}%)`;

    if (statusTitle) statusTitle.textContent = 'Downloading v' + (status.availableVersion || '');
    if (statusDetail) statusDetail.textContent = `Downloading update (${pct}%)...`;
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'none';
  } else if (status.status === 'downloaded') {
    if (banner) banner.style.display = 'none';
    openUpdateModal('restart');

    if (statusTitle) statusTitle.textContent = 'Update Ready: v' + status.availableVersion;
    if (statusDetail) statusDetail.textContent = 'Update verified and ready to install. Restarting...';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'READY TO INSTALL';
      badgeStatus.className = 'score-badge status-badge active';
    }
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'inline-block';

    // Automatically trigger restart after brief delay
    setTimeout(() => {
      if (window.api && window.api.quitAndInstallUpdate) {
        window.api.quitAndInstallUpdate().catch(err => {
          openUpdateModal('error', err.message);
        });
      }
    }, 1200);
  } else if (status.status === 'not-available') {
    if (banner) banner.style.display = 'none';
    if (statusTitle) statusTitle.textContent = 'Current Version: v' + currentAppVersion;
    if (statusDetail) statusDetail.textContent = 'Clipxton is up to date. Latest release installed.';
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'UP TO DATE';
      badgeStatus.className = 'score-badge status-badge active';
    }
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'none';
  } else if (status.status === 'error') {
    if (banner) banner.style.display = 'none';
    const errText = status.error || 'Failed to check or download updates';
    if (modal && modal.style.display === 'flex') {
      openUpdateModal('error', errText);
    }
    if (statusDetail) statusDetail.textContent = errText;
    if (badgeStatus) {
      badgeStatus.style.display = 'inline-block';
      badgeStatus.textContent = 'CHECK FAILED';
      badgeStatus.className = 'score-badge status-badge revoked';
    }
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnRestart) btnRestart.style.display = 'none';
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

// ==================== SUBTITLE SIZING & CONTROLS SYNC ====================
function updateSubtitleSizeSelectDropdown(size) {
  const select = document.getElementById('subtitle-size-select');
  if (!select) return;

  const sizeStr = String(Math.round(size));
  let matched = false;
  for (let i = 0; i < select.options.length; i++) {
    if (select.options[i].value === sizeStr) {
      select.selectedIndex = i;
      matched = true;
      break;
    }
  }

  let customOpt = document.getElementById('opt-custom-subtitle-size');
  if (!matched) {
    if (!customOpt) {
      customOpt = document.createElement('option');
      customOpt.id = 'opt-custom-subtitle-size';
      select.appendChild(customOpt);
    }
    customOpt.value = sizeStr;
    customOpt.textContent = `Custom (${sizeStr}px)`;
    select.value = sizeStr;
  } else if (customOpt && select.value !== customOpt.value) {
    customOpt.remove();
  }

  const settingsSizeSelect = document.getElementById('settings-subtitle-size');
  if (settingsSizeSelect) {
    settingsSizeSelect.value = sizeStr;
  }
}

function applySubtitleFontSize(sizePx, updateDropdown = true) {
  const size = Math.max(8, Math.min(96, Math.round(sizePx)));

  document.documentElement.style.setProperty('--sub-font-size', `${size}px`);

  const subText = document.getElementById('subtitle-text');
  if (subText) {
    subText.style.fontSize = `${size}px`;
    subText.style.setProperty('--sub-font-size', `${size}px`);
  }

  const subOverlay = document.getElementById('subtitle-overlay');
  if (subOverlay) {
    subOverlay.style.fontSize = `${size}px`;
    subOverlay.style.setProperty('--sub-font-size', `${size}px`);
  }

  const advSizeSlider = document.getElementById('adv-sub-size-slider');
  const advSizeVal = document.getElementById('adv-sub-size-val');
  if (advSizeSlider && advSizeSlider.value !== String(size)) advSizeSlider.value = size;
  if (advSizeVal) advSizeVal.textContent = `${size}px`;

  if (typeof deckState !== 'undefined' && deckState.subCustom) {
    deckState.subCustom.size = size;
  }
  const subCustomInput = document.getElementById('sub-custom-size');
  if (subCustomInput) {
    subCustomInput.value = size;
  }

  if (updateDropdown) {
    updateSubtitleSizeSelectDropdown(size);
  }

  if (state.currentProject && state.currentProject.settings) {
    if (!state.currentProject.settings.subtitle_style) {
      state.currentProject.settings.subtitle_style = {};
    }
    state.currentProject.settings.subtitle_style.font_size = size;
  }

  const activeClip = getActiveClip();
  if (activeClip) {
    activeClip.subtitle_font_size = size;
  }
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }

  return size;
}

function resetSubtitleFontSize() {
  const advPreset = document.getElementById('adv-sub-preset')?.value;
  const presetKey = advPreset || state.currentProject?.settings?.subtitle_style?.preset || 'tiktok_pop';
  const preset = (state.presets && state.presets[presetKey]) || BUILTIN_CAPTION_PRESETS[presetKey] || {};
  const defaultSize = preset.font_size || 28;

  applySubtitleFontSize(defaultSize, true);
  debouncedSaveProject();
  checkSettingsDirty();
  showToast(`Subtitle size reset to ${defaultSize}px`, 'info', 1200);
}

// ==================== SUBTITLE DRAG & REPOSITION ====================
function setupSubtitleDragAndDrop() {
  const overlay = document.getElementById('subtitle-overlay');
  const canvas = document.getElementById('viewport-canvas');
  const resizeHandle = document.getElementById('subtitle-resize-handle');
  if (!overlay || !canvas) return;

  overlay.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('#subtitle-resize-handle')) return;
    e.preventDefault();
    e.stopPropagation();

    subtitleDragState.isDragging = true;
    overlay.classList.add('is-dragging');

    const canvasRect = canvas.getBoundingClientRect();
    subtitleDragState.canvasRect = canvasRect;
    const overlayRect = overlay.getBoundingClientRect();

    const overlayCenterX = overlayRect.left + overlayRect.width / 2;
    const overlayCenterY = overlayRect.top + overlayRect.height / 2;

    subtitleDragState.offsetX = e.clientX - overlayCenterX;
    subtitleDragState.offsetY = e.clientY - overlayCenterY;
  });

  if (resizeHandle) {
    resizeHandle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      subtitleDragState.isResizing = true;
      subtitleDragState.startMouseX = e.clientX;
      subtitleDragState.startMouseY = e.clientY;

      const activeClip = getActiveClip();
      const curSelect = document.getElementById('subtitle-size-select');
      const curText = document.getElementById('subtitle-text');
      const curSize = (activeClip && activeClip.subtitle_font_size) ||
                      (curSelect && parseInt(curSelect.value, 10)) ||
                      state.currentProject?.settings?.subtitle_style?.font_size ||
                      (curText && parseInt(curText.style.fontSize, 10)) ||
                      (curText && parseInt(window.getComputedStyle(curText).fontSize, 10)) ||
                      28;

      subtitleDragState.startFontSize = curSize;
      overlay.classList.add('is-resizing');
      document.body.classList.add('is-resizing-subtitle');

      const badgeSpan = document.querySelector('#subtitle-drag-badge span');
      if (badgeSpan) badgeSpan.textContent = `Size: ${curSize}px`;
    });

    resizeHandle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetSubtitleFontSize();
    });
  }

  window.addEventListener('mousemove', (e) => {
    if (subtitleDragState.isResizing) {
      e.preventDefault();
      const deltaX = e.clientX - subtitleDragState.startMouseX;
      const deltaY = e.clientY - subtitleDragState.startMouseY;
      const delta = (deltaX + deltaY) / 2;
      const newSize = Math.max(8, Math.min(96, Math.round((subtitleDragState.startFontSize || 28) + delta * 0.35)));

      applySubtitleFontSize(newSize, true);

      const badgeSpan = document.querySelector('#subtitle-drag-badge span');
      if (badgeSpan) badgeSpan.textContent = `Size: ${newSize}px`;
      return;
    }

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
    if (subtitleDragState.isResizing) {
      subtitleDragState.isResizing = false;
      overlay.classList.remove('is-resizing');
      document.body.classList.remove('is-resizing-subtitle');

      const badgeSpan = document.querySelector('#subtitle-drag-badge span');
      if (badgeSpan) badgeSpan.textContent = 'Drag Subtitle';

      if (state.applyToAllClips) {
        syncActiveClipStylesToAllClips();
      }

      debouncedSaveProject();
      checkSettingsDirty();
      return;
    }

    if (!subtitleDragState.isDragging) return;
    subtitleDragState.isDragging = false;
    overlay.classList.remove('is-dragging');

    const canvasRect = canvas.getBoundingClientRect();
    onscreenTextDragState.canvasRect = canvasRect;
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

      if (state.applyToAllClips) {
        syncActiveClipStylesToAllClips();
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

  const clip = getActiveClip();
  if (clip) {
    clip.subtitle_pos_x_percent = x;
    clip.subtitle_pos_y_percent = y;
  }
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function resetSubtitlePosition() {
  const advPreset = document.getElementById('adv-sub-preset')?.value;
  const presetKey = advPreset || state.currentProject?.settings?.subtitle_style?.preset || 'tiktok_pop';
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

  const clip = getActiveClip();
  if (clip) {
    clip.on_screen_text_pos_x_percent = x;
    clip.on_screen_text_pos_y_percent = y;
  }
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function applyOnscreenTextWidth(widthPct) {
  const overlay = document.getElementById('onscreen-text-overlay');
  if (!overlay) return;

  const clamped = Math.max(0.20, Math.min(0.96, widthPct));
  overlay.dataset.widthPct = clamped.toFixed(4);
  overlay.style.width = `${(clamped * 100).toFixed(2)}%`;
  overlay.style.setProperty('--title-box-width', `${(clamped * 100).toFixed(2)}%`);

  const clip = getActiveClip();
  if (clip) {
    clip.on_screen_text_width_percent = clamped;
  }
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function applyOnscreenTextFontSize(sizePx) {
  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay) return;

  const validSize = Math.max(8, Math.min(54, sizePx));
  overlay.style.setProperty('--title-font-size', `${validSize}px`);
  if (display) display.style.fontSize = `${validSize}px`;
  if (input) input.style.fontSize = `${validSize}px`;

  const titleSizeSlider = document.getElementById('adv-title-size-slider');
  if (titleSizeSlider) titleSizeSlider.value = validSize;
  const titleSizeVal = document.getElementById('adv-title-size-val');
  if (titleSizeVal) titleSizeVal.textContent = `${validSize}px`;

  const clip = getActiveClip();
  if (clip) {
    clip.on_screen_text_font_size = validSize;
  }
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function getOnscreenTextVisualLines() {
  const display = document.getElementById('onscreen-text-display');
  if (!display) return null;
  const text = (display.textContent || '').trim();
  if (!text) return '';
  const words = text.split(/\s+/);
  if (words.length <= 1) return text;

  try {
    const fragment = document.createDocumentFragment();
    const spans = words.map((word, idx) => {
      if (idx > 0) fragment.appendChild(document.createTextNode(' '));
      const span = document.createElement('span');
      span.className = `__wrap_w_${idx}`;
      span.style.display = 'inline';
      span.textContent = word;
      fragment.appendChild(span);
      return span;
    });
    display.replaceChildren(fragment);
    const lines = [];
    let curLine = [];
    let lastTop = -1;
    spans.forEach(span => {
      const top = Math.round(span.offsetTop);
      if (lastTop !== -1 && Math.abs(top - lastTop) > 4) {
        if (curLine.length > 0) lines.push(curLine.join(' '));
        curLine = [span.textContent];
      } else {
        curLine.push(span.textContent);
      }
      lastTop = top;
    });
    if (curLine.length > 0) lines.push(curLine.join(' '));
    display.textContent = text;
    return lines.join('\n');
  } catch (e) {
    display.textContent = text;
    return text;
  }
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

  // Check on-screen title toggle
  const advTitleToggle = document.getElementById('adv-title-toggle-enabled');
  const isEnabled = (clip.on_screen_text_enabled !== undefined && clip.on_screen_text_enabled !== null)
    ? (clip.on_screen_text_enabled !== false)
    : (advTitleToggle ? advTitleToggle.checked : (state.currentProject?.settings?.burn_in_title !== false));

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

  // Custom typography and styling
  const fontFamily = cssFontStack(clip.on_screen_text_font_family || state.currentProject?.settings?.title_font_family || 'Arial');
  const color = clip.on_screen_text_color || '#FFFFFF';
  const strokeColor = clip.on_screen_text_stroke_color || '#000000';
  const strokeW = 0;
  const textTransform = 'none';
  const titleBackground = 'none';
  const titleBackgroundColors = {
    semi_black: 'rgba(0, 0, 0, 0.7)',
    solid_black: '#000000',
    crimson: 'rgba(220, 38, 38, 0.85)',
    yellow: '#FFE600'
  };

  overlay.style.setProperty('--title-font-family', fontFamily);
  overlay.style.setProperty('--title-color', color);
  overlay.style.setProperty('--title-stroke-color', strokeColor);
  overlay.style.setProperty('--title-stroke-width', `${strokeW}px`);
  overlay.style.setProperty('--title-text-transform', textTransform);

  display.style.fontFamily = fontFamily;
  display.style.fontWeight = (clip.on_screen_text_bold ?? true) ? '700' : '400';
  display.style.fontStyle = (clip.on_screen_text_italic ?? false) ? 'italic' : 'normal';
  display.style.color = color;
  display.style.textTransform = textTransform;
  display.style.webkitTextStroke = `${strokeW}px ${strokeColor}`;
  display.style.paintOrder = 'stroke fill';
  display.style.textShadow = clip.on_screen_text_shadow === false ? 'none' : '0 2px 5px rgba(0,0,0,0.85)';
  overlay.style.background = titleBackgroundColors[titleBackground] || 'transparent';
  overlay.style.borderRadius = titleBackground === 'none' ? '8px' : '8px';
  overlay.style.padding = titleBackground === 'none' ? '4px 10px' : '8px 14px';
  updateOnscreenTextVisibility(videoPlayer.currentTime * 1000);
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
        if (state.applyToAllClips) {
          syncActiveClipStylesToAllClips();
        }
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
        if (state.applyToAllClips) {
          syncActiveClipStylesToAllClips();
        }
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



// ==================== LOGO / WATERMARK OVERLAY & CONTROLLER ====================
let logoDragState = {
  isDragging: false,
  isResizing: false,
  offsetX: 0,
  offsetY: 0,
  startMouseX: 0,
  startMouseY: 0,
  startWidthPct: 0.18,
  startCanvasWidth: 300
};

function updateLogoOverlayForActiveClip() {
  const overlay = document.getElementById('logo-overlay');
  const img = document.getElementById('logo-overlay-img');
  if (!overlay || !img) return;

  const clip = getActiveClip();
  const settings = state.currentProject?.settings;

  const logoPath = clip?.logo_path || settings?.logo_path || null;
  const isEnabled = (clip?.logo_enabled !== undefined && clip?.logo_enabled !== null)
    ? clip.logo_enabled
    : (settings?.logo_enabled ?? false);
  const posX = (clip?.logo_pos_x_percent !== undefined && clip?.logo_pos_x_percent !== null)
    ? clip.logo_pos_x_percent
    : (settings?.logo_pos_x_percent ?? 0.85);
  const posY = (clip?.logo_pos_y_percent !== undefined && clip?.logo_pos_y_percent !== null)
    ? clip.logo_pos_y_percent
    : (settings?.logo_pos_y_percent ?? 0.12);
  const widthPct = (clip?.logo_width_percent !== undefined && clip?.logo_width_percent !== null)
    ? clip.logo_width_percent
    : (settings?.logo_width_percent ?? 0.18);
  const opacity = (clip?.logo_opacity !== undefined && clip?.logo_opacity !== null)
    ? clip.logo_opacity
    : (settings?.logo_opacity ?? 1.0);

  if (logoPath && isEnabled) {
    img.src = toLocalVideoUrl(logoPath);
    overlay.style.display = 'inline-flex';
    overlay.style.left = `${(posX * 100).toFixed(2)}%`;
    overlay.style.top = `${(posY * 100).toFixed(2)}%`;
    overlay.style.setProperty('--logo-box-width', `${(widthPct * 100).toFixed(2)}%`);
    overlay.style.width = `${(widthPct * 100).toFixed(2)}%`;
    overlay.style.opacity = String(opacity);
  } else {
    overlay.style.display = 'none';
  }

  syncSidebarLogoInputs(logoPath, isEnabled, posX, posY, widthPct, opacity);
}

function applyLogoPosition(pctX, pctY) {
  const overlay = document.getElementById('logo-overlay');
  if (!overlay) return;
  const clampedX = Math.max(0.04, Math.min(0.96, pctX));
  const clampedY = Math.max(0.04, Math.min(0.96, pctY));

  overlay.style.left = `${(clampedX * 100).toFixed(2)}%`;
  overlay.style.top = `${(clampedY * 100).toFixed(2)}%`;

  const clip = getActiveClip();
  if (clip) {
    clip.logo_pos_x_percent = clampedX;
    clip.logo_pos_y_percent = clampedY;
  }
  if (state.currentProject?.settings) {
    state.currentProject.settings.logo_pos_x_percent = clampedX;
    state.currentProject.settings.logo_pos_y_percent = clampedY;
  }
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function applyLogoWidth(widthPct) {
  const overlay = document.getElementById('logo-overlay');
  if (!overlay) return;
  const clampedW = Math.max(0.05, Math.min(0.60, widthPct));

  overlay.style.setProperty('--logo-box-width', `${(clampedW * 100).toFixed(2)}%`);
  overlay.style.width = `${(clampedW * 100).toFixed(2)}%`;

  const slider = document.getElementById('adv-logo-size-slider');
  const valBadge = document.getElementById('adv-logo-size-val');
  const pctInt = Math.round(clampedW * 100);
  if (slider) slider.value = pctInt;
  if (valBadge) valBadge.textContent = `${pctInt}%`;

  const clip = getActiveClip();
  if (clip) clip.logo_width_percent = clampedW;
  if (state.currentProject?.settings) state.currentProject.settings.logo_width_percent = clampedW;
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function applyLogoOpacity(opacityVal) {
  const overlay = document.getElementById('logo-overlay');
  if (!overlay) return;
  const clampedOp = Math.max(0.10, Math.min(1.0, opacityVal));
  overlay.style.opacity = String(clampedOp);

  const slider = document.getElementById('adv-logo-opacity-slider');
  const valBadge = document.getElementById('adv-logo-opacity-val');
  const pctInt = Math.round(clampedOp * 100);
  if (slider) slider.value = pctInt;
  if (valBadge) valBadge.textContent = `${pctInt}%`;

  const clip = getActiveClip();
  if (clip) clip.logo_opacity = clampedOp;
  if (state.currentProject?.settings) state.currentProject.settings.logo_opacity = clampedOp;
  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function resetLogoOverlay() {
  applyLogoPosition(0.85, 0.12);
  applyLogoWidth(0.18);
  applyLogoOpacity(1.0);
  debouncedSaveProject();
  showToast('Logo position and size reset to top-right (18%)', 'info', 1500);
}

function setupLogoOverlayControls() {
  const overlay = document.getElementById('logo-overlay');
  const canvas = document.getElementById('viewport-canvas');
  const handle = document.getElementById('logo-resize-handle');
  const badge = document.getElementById('logo-drag-badge');

  if (!overlay || !canvas) return;

  // Dragging to move logo
  overlay.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('#logo-resize-handle')) return;
    e.preventDefault();
    e.stopPropagation();

    logoDragState.isDragging = true;
    overlay.classList.add('is-dragging');

    const overlayRect = overlay.getBoundingClientRect();
    const overlayCenterX = overlayRect.left + overlayRect.width / 2;
    const overlayCenterY = overlayRect.top + overlayRect.height / 2;

    logoDragState.offsetX = e.clientX - overlayCenterX;
    logoDragState.offsetY = e.clientY - overlayCenterY;
  });

  // Corner resize handle
  if (handle) {
    handle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      logoDragState.isResizing = true;
      overlay.classList.add('is-resizing');

      const canvasRect = canvas.getBoundingClientRect();
      const clip = getActiveClip();
      const settings = state.currentProject?.settings;
      logoDragState.startCanvasWidth = canvasRect.width;
      logoDragState.startWidthPct = clip?.logo_width_percent || settings?.logo_width_percent || 0.18;
      logoDragState.startMouseX = e.clientX;
      logoDragState.startMouseY = e.clientY;
    });

    handle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetLogoOverlay();
    });
  }

  if (badge) {
    badge.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetLogoOverlay();
    });
  }

  window.addEventListener('mousemove', (e) => {
    if (logoDragState.isResizing) {
      e.preventDefault();
      const deltaX = e.clientX - logoDragState.startMouseX;
      const deltaY = e.clientY - logoDragState.startMouseY;
      const delta = (deltaX + deltaY) / 2;
      const canvasW = logoDragState.startCanvasWidth || 300;
      const newWidthPct = Math.max(0.05, Math.min(0.60, logoDragState.startWidthPct + (delta / canvasW) * 0.9));
      applyLogoWidth(newWidthPct);
      return;
    }

    if (logoDragState.isDragging) {
      e.preventDefault();
      const canvasRect = canvas.getBoundingClientRect();
      const targetCenterX = e.clientX - logoDragState.offsetX;
      const targetCenterY = e.clientY - logoDragState.offsetY;
      const pctX = (targetCenterX - canvasRect.left) / canvasRect.width;
      const pctY = (targetCenterY - canvasRect.top) / canvasRect.height;
      applyLogoPosition(pctX, pctY);
      return;
    }
  });

  window.addEventListener('mouseup', () => {
    if (logoDragState.isDragging) {
      logoDragState.isDragging = false;
      overlay.classList.remove('is-dragging');
      debouncedSaveProject();
      checkSettingsDirty();
    }
    if (logoDragState.isResizing) {
      logoDragState.isResizing = false;
      overlay.classList.remove('is-resizing');
      debouncedSaveProject();
      checkSettingsDirty();
    }
  });
}

function syncSidebarLogoInputs(logoPath, isEnabled, posX, posY, widthPct, opacity) {
  const emptyBox = document.getElementById('adv-logo-empty-box');
  const filledBox = document.getElementById('adv-logo-filled-box');
  const toggle = document.getElementById('adv-logo-toggle-enabled');
  const thumbImg = document.getElementById('adv-logo-thumb-img');
  const filenameSpan = document.getElementById('adv-logo-filename');
  const sizeSlider = document.getElementById('adv-logo-size-slider');
  const sizeVal = document.getElementById('adv-logo-size-val');
  const opSlider = document.getElementById('adv-logo-opacity-slider');
  const opVal = document.getElementById('adv-logo-opacity-val');

  if (logoPath) {
    if (emptyBox) emptyBox.style.display = 'none';
    if (filledBox) filledBox.style.display = 'block';
    if (thumbImg) thumbImg.src = toLocalVideoUrl(logoPath);
    if (filenameSpan) filenameSpan.textContent = logoPath.split(/[\\/]/).pop();
  } else {
    if (emptyBox) emptyBox.style.display = 'flex';
    if (filledBox) filledBox.style.display = 'none';
  }

  if (toggle) toggle.checked = !!isEnabled;
  const sizeInt = Math.round((widthPct ?? 0.18) * 100);
  if (sizeSlider) sizeSlider.value = sizeInt;
  if (sizeVal) sizeVal.textContent = `${sizeInt}%`;

  const opInt = Math.round((opacity ?? 1.0) * 100);
  if (opSlider) opSlider.value = opInt;
  if (opVal) opVal.textContent = `${opInt}%`;
}

// ==================== ADVANCED EDITOR SIDEBAR CONTROLLER ====================
function openAdvancedSidebar(tabName = 'subtitles') {
  const sidebar = document.getElementById('advanced-editor-sidebar');
  if (!sidebar) return;

  sidebar.style.display = 'flex';
  syncSidebarFromActiveClip();
  switchAdvancedSidebarTab(tabName);

  // If opening Subtitle tab, ensure subtitle preview is visible on screen
  if (tabName === 'subtitles') {
    applySubtitleCustomStyleLive();
  } else if (tabName === 'title') {
    applyOnscreenTextStyleLive();
  } else if (tabName === 'logo') {
    updateLogoOverlayForActiveClip();
  }
}

function closeAdvancedSidebar() {
  const sidebar = document.getElementById('advanced-editor-sidebar');
  if (sidebar) sidebar.style.display = 'none';
}

function switchAdvancedSidebarTab(tabName) {
  const tabs = {
    subtitles: { btn: document.getElementById('adv-tab-subtitles'), pane: document.getElementById('adv-pane-subtitles') },
    title: { btn: document.getElementById('adv-tab-title'), pane: document.getElementById('adv-pane-title') },
    logo: { btn: document.getElementById('adv-tab-logo'), pane: document.getElementById('adv-pane-logo') }
  };

  Object.keys(tabs).forEach(k => {
    const item = tabs[k];
    if (item.btn) item.btn.classList.toggle('active', k === tabName);
    if (item.pane) item.pane.style.display = (k === tabName) ? 'flex' : 'none';
  });

  if (tabName === 'subtitles') {
    applySubtitleCustomStyleLive();
  } else if (tabName === 'title') {
    applyOnscreenTextStyleLive();
  } else if (tabName === 'logo') {
    updateLogoOverlayForActiveClip();
  }
}

// Live Subtitle Styling Engine (Updates canvas preview immediately)
function applySubtitleCustomStyleLive() {
  const subToggleEl = document.getElementById('adv-sub-toggle-enabled');
  const fontEl = document.getElementById('adv-sub-font');
  const sizeSlider = document.getElementById('adv-sub-size-slider');
  const sizeVal = document.getElementById('adv-sub-size-val');
  const caseEl = document.getElementById('adv-sub-case');
  const colorText = document.getElementById('adv-sub-color-text');
  const colorPicker = document.getElementById('adv-sub-color-picker');
  const highText = document.getElementById('adv-sub-highlight-text');
  const highPicker = document.getElementById('adv-sub-highlight-picker');
  const strokeText = document.getElementById('adv-sub-stroke-text');
  const strokePicker = document.getElementById('adv-sub-stroke-picker');
  const strokeSlider = document.getElementById('adv-sub-stroke-slider');
  const strokeVal = document.getElementById('adv-sub-stroke-val');
  const widthSlider = document.getElementById('adv-sub-width-slider');
  const widthVal = document.getElementById('adv-sub-width-val');
  const bgEl = document.getElementById('adv-sub-bg');
  const shadowEl = document.getElementById('adv-sub-shadow');
  const presetEl = document.getElementById('adv-sub-preset');
  const boldEl = document.getElementById('adv-sub-bold');
  const italicEl = document.getElementById('adv-sub-italic');

  const isSubEnabled = subToggleEl ? subToggleEl.checked : true;
  const isBurnIn = isSubEnabled;

  const fontFamily = resolveAvailableFontFamily(fontEl ? fontEl.value : 'Arial');
  const sizePx = sizeSlider ? (parseInt(sizeSlider.value, 10) || 28) : 28;
  if (sizeVal) sizeVal.textContent = `${sizePx}px`;

  const rawCase = 'normal';
  const textTransform = 'none';
  const priColor = (colorText?.value) || (colorPicker?.value) || '#FFFFFF';
  const activeColor = (highText?.value) || (highPicker?.value) || '#FFE600';
  const strokeColor = (strokeText?.value) || (strokePicker?.value) || '#000000';
  const strokeW = 0;
  if (strokeVal) strokeVal.textContent = `${strokeW}px`;

  const widthPct = widthSlider ? (parseInt(widthSlider.value, 10) / 100.0) : 0.90;
  if (widthVal) widthVal.textContent = `${Math.round(widthPct * 100)}%`;
  const bg = bgEl ? bgEl.value : 'none';
  const hasShadow = shadowEl ? shadowEl.checked : true;
  const presetKey = presetEl ? presetEl.value : 'tiktok_pop';
  const isBold = boldEl ? boldEl.checked : true;
  const isItalic = italicEl ? italicEl.checked : false;

  // Set CSS Variables on documentElement & document.body
  const cssVars = {
    '--sub-font-family': cssFontStack(fontFamily),
    '--sub-font-size': `${sizePx}px`,
    '--sub-font-weight': isBold ? '700' : '400',
    '--sub-font-style': isItalic ? 'italic' : 'normal',
    '--sub-text-transform': textTransform,
    '--sub-primary-color': priColor,
    '--sub-active-color': activeColor,
    '--sub-highlight-color': activeColor,
    '--sub-stroke-color': strokeColor,
    '--sub-stroke-width': `${strokeW}px`,
    '--sub-box-width': `${(widthPct * 100).toFixed(1)}%`
  };
  for (const [k, v] of Object.entries(cssVars)) {
    document.documentElement.style.setProperty(k, v);
    document.body.style.setProperty(k, v);
  }

  const subOverlay = document.getElementById('subtitle-overlay');
  if (subOverlay) {
    for (const [k, v] of Object.entries(cssVars)) {
      subOverlay.style.setProperty(k, v);
    }
    subOverlay.style.width = `${(widthPct * 100).toFixed(1)}%`;
    subOverlay.style.maxWidth = `${(widthPct * 100).toFixed(1)}%`;
    const subtitleText = document.getElementById('subtitle-text');
    if (subtitleText) {
      subtitleText.style.fontWeight = isBold ? '700' : '400';
      subtitleText.style.fontStyle = isItalic ? 'italic' : 'normal';
    }
    subOverlay.style.fontFamily = cssFontStack(fontFamily);
    subOverlay.style.fontSize = `${sizePx}px`;
    subOverlay.classList.toggle('no-shadow', !hasShadow);
    subOverlay.classList.toggle('burn-in-disabled', !isBurnIn);
    if (!isBurnIn) {
      subOverlay.style.display = 'none';
    }

    if (bg === 'boxed' || bg === 'semi_black' || bg === 'solid_black') {
      const backgroundColor = bg === 'solid_black' ? '#000000' : (bg === 'semi_black' ? 'rgba(0, 0, 0, 0.75)' : 'rgba(0, 0, 0, 0.78)');
      subOverlay.style.background = backgroundColor;
      subOverlay.style.borderRadius = '8px';
      subOverlay.style.padding = '8px 18px';
      subOverlay.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.6)';
      subOverlay.classList.add('is-boxed-badge');
    } else if (bg === 'highlight') {
      subOverlay.style.background = activeColor;
      subOverlay.style.borderRadius = '6px';
      subOverlay.style.padding = '6px 14px';
      subOverlay.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.5)';
      subOverlay.classList.remove('is-boxed-badge');
    } else {
      subOverlay.style.background = 'transparent';
      subOverlay.style.borderRadius = 'var(--radius-sm)';
      subOverlay.style.padding = '4px 10px';
      subOverlay.style.boxShadow = 'none';
      subOverlay.classList.remove('is-boxed-badge');
    }
  }

  // Direct element style overrides
  const subText = document.getElementById('subtitle-text');
  if (subText) {
    subText.style.fontFamily = cssFontStack(fontFamily);
    subText.style.fontSize = `${sizePx}px`;
    subText.style.textTransform = textTransform;
    subText.style.color = priColor;
    subText.style.webkitTextStroke = `${strokeW}px ${strokeColor}`;
    subText.style.webkitTextStrokeWidth = `${strokeW}px`;
    subText.style.webkitTextStrokeColor = strokeColor;
    subText.style.paintOrder = 'stroke fill';
    subText.style.textShadow = hasShadow ? '0 2px 6px rgba(0, 0, 0, 0.7)' : 'none';

    // Directly touch every active and inactive word span on the current frame
    subText.querySelectorAll('.subtitle-word-active').forEach(el => {
      el.style.color = `${activeColor} !important`;
      el.style.webkitTextStroke = `${strokeW}px ${strokeColor} !important`;
      el.style.webkitTextStrokeWidth = `${strokeW}px !important`;
      el.style.webkitTextStrokeColor = `${strokeColor} !important`;
      el.style.textShadow = hasShadow ? '0 2px 6px rgba(0, 0, 0, 0.7)' : 'none';
    });
    subText.querySelectorAll('.subtitle-word-inactive').forEach(el => {
      el.style.color = `${priColor} !important`;
      el.style.webkitTextStroke = `${strokeW}px ${strokeColor} !important`;
      el.style.webkitTextStrokeWidth = `${strokeW}px !important`;
      el.style.webkitTextStrokeColor = `${strokeColor} !important`;
      el.style.textShadow = hasShadow ? '0 2px 6px rgba(0, 0, 0, 0.7)' : 'none';
    });
  }

  // Sync to active clip in memory
  const clip = getActiveClip();
  if (clip) {
    clip.subtitle_font_family = fontFamily;
    clip.subtitle_font_size = sizePx;
    clip.subtitle_text_case = rawCase;
    clip.subtitle_primary_color = priColor;
    clip.subtitle_highlight_color = activeColor;
    clip.subtitle_stroke_color = strokeColor;
    clip.subtitle_stroke_width = strokeW;
    clip.subtitle_width_percent = widthPct;
    clip.subtitle_background_box = bg;
    clip.subtitle_shadow = hasShadow;
    clip.subtitle_burn_in = isBurnIn;
    clip.subtitle_preset = presetKey;
  }
  if (state.currentProject?.settings?.subtitle_style) {
    state.currentProject.settings.subtitle_style.burn_in = isBurnIn;
  }

  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }

  // Clear frame cache and force re-render
  _subCacheSegId = null;
  _subCacheChunkIdx = -1;
  _subCacheActiveWordIndex = -1;
  _subCacheCustomText = null;

  if (videoPlayer && isBurnIn) {
    renderActiveSubtitles(videoPlayer.currentTime * 1000);
  } else if (!isBurnIn && subOverlay) {
    subOverlay.style.display = 'none';
  }

  // If subtitle overlay is still hidden (e.g. quiet video pause moment), show preview while customizer is open
  if (subOverlay && subOverlay.style.display === 'none' && isBurnIn) {
    subOverlay.style.display = 'inline-flex';
    if (subText && (!subText.textContent || subText.textContent === 'Subtitles will appear here')) {
      subText.textContent = getActiveClip()?.title || 'Subtitle Preview';
    }
  }

  const activeClip = getActiveClip();
  if (activeClip) {
    activeClip.subtitle_font_family = fontFamily;
    activeClip.subtitle_font_size = sizePx;
    activeClip.subtitle_primary_color = priColor;
    activeClip.subtitle_bold = isBold;
    activeClip.subtitle_italic = isItalic;
    activeClip.subtitle_text_case = 'normal';
    activeClip.subtitle_stroke_width = 0;
    activeClip.subtitle_burn_in = isSubEnabled;
    activeClip.subtitle_preset = 'basic';
  }
  if (state.currentProject?.settings) {
    const subtitleStyle = state.currentProject.settings.subtitle_style || (state.currentProject.settings.subtitle_style = {});
    Object.assign(subtitleStyle, {
      font_family: fontFamily,
      font_size: sizePx,
      primary_color: priColor,
      bold: isBold,
      italic: isItalic,
      text_case: 'normal',
      stroke_width: 0,
      karaoke_effect: false,
      burn_in: isSubEnabled
    });
  }

  _subCacheSegId = null;
  _subCacheChunkIdx = -1;
  _subCacheActiveWordIndex = -1;
  _subCacheCustomText = null;
  if (videoPlayer && isSubEnabled) renderActiveSubtitles(videoPlayer.currentTime * 1000);

  // Sync font size select dropdown
  updateSubtitleSizeSelectDropdown(sizePx);
}

// Live On-Screen Title Styling Engine (Updates canvas preview immediately)
function applyOnscreenTextStyleLive() {
  const toggleEl = document.getElementById('adv-title-toggle-enabled');
  const inputEl = document.getElementById('adv-title-text-input');
  const fontEl = document.getElementById('adv-title-font');
  const sizeSlider = document.getElementById('adv-title-size-slider');
  const caseEl = document.getElementById('adv-title-case');
  const colorText = document.getElementById('adv-title-color-text');
  const strokeText = document.getElementById('adv-title-stroke-text');
  const strokeSlider = document.getElementById('adv-title-stroke-slider');
  const widthSlider = document.getElementById('adv-title-width-slider');
  const boldEl = document.getElementById('adv-title-bold');
  const italicEl = document.getElementById('adv-title-italic');

  const overlay = document.getElementById('onscreen-text-overlay');
  const display = document.getElementById('onscreen-text-display');
  const input = document.getElementById('onscreen-text-input');
  if (!overlay || !display) return;

  const isEnabled = toggleEl ? toggleEl.checked : true;

  overlay.style.display = isEnabled ? 'inline-flex' : 'none';
  overlay.classList.toggle('burn-in-disabled', !isEnabled);

  const clip = getActiveClip();
  if (clip) {
    clip.on_screen_text_enabled = isEnabled;
  }
  if (state.currentProject?.settings) {
    state.currentProject.settings.burn_in_title = isEnabled;
  }
  if (state.applyToAllClips && state.currentProject?.clips) {
    state.currentProject.clips.forEach(c => {
      c.on_screen_text_enabled = isEnabled;
    });
  }

  const titleText = (inputEl && inputEl.value.trim()) ? inputEl.value.trim() : (getActiveClip()?.title || 'Clip Title Hook');
  display.textContent = titleText;
  if (input) input.value = titleText;

  const fontFamily = resolveAvailableFontFamily(fontEl ? fontEl.value : 'Arial');
  const sizePx = sizeSlider ? (parseInt(sizeSlider.value, 10) || 24) : 24;
  const rawCase = 'normal';
  const textTransform = 'none';
  const color = colorText ? colorText.value : '#FFFFFF';
  const strokeColor = strokeText ? strokeText.value : '#000000';
  const strokeW = 0;
  const widthPct = widthSlider ? (parseInt(widthSlider.value, 10) / 100.0) : 0.82;
  const isBold = boldEl ? boldEl.checked : true;
  const isItalic = italicEl ? italicEl.checked : false;

  // Set CSS Variables on overlay
  overlay.style.setProperty('--title-font-family', fontFamily);
  overlay.style.setProperty('--title-font-size', `${sizePx}px`);
  overlay.style.setProperty('--title-box-width', `${(widthPct * 100).toFixed(1)}%`);
  overlay.style.setProperty('--title-color', color);
  overlay.style.setProperty('--title-stroke-color', strokeColor);
  overlay.style.setProperty('--title-stroke-width', `${strokeW}px`);
  overlay.style.setProperty('--title-text-transform', textTransform);

  overlay.style.width = `${(widthPct * 100).toFixed(1)}%`;

  display.style.fontFamily = cssFontStack(fontFamily);
  display.style.fontSize = `${sizePx}px`;
  display.style.fontWeight = isBold ? '700' : '400';
  display.style.fontStyle = isItalic ? 'italic' : 'normal';
  display.style.textTransform = textTransform;
  display.style.color = color;
  display.style.webkitTextStroke = `${strokeW}px ${strokeColor}`;
  display.style.paintOrder = 'stroke fill';

  if (clip) {
    clip.on_screen_text = titleText;
    clip.on_screen_text_enabled = isEnabled;
    clip.on_screen_text_font_family = fontFamily;
    clip.on_screen_text_font_size = sizePx;
    clip.on_screen_text_bold = isBold;
    clip.on_screen_text_italic = isItalic;
    clip.on_screen_text_case = rawCase;
    clip.on_screen_text_color = color;
    clip.on_screen_text_stroke_color = strokeColor;
    clip.on_screen_text_stroke_width = strokeW;
    clip.on_screen_text_shadow = true;
    clip.on_screen_text_width_percent = widthPct;
  }
  if (state.currentProject?.settings) {
    Object.assign(state.currentProject.settings.subtitle_style || (state.currentProject.settings.subtitle_style = {}), {
      title_font_family: fontFamily,
      title_font_size: sizePx,
      title_bold: isBold,
      title_italic: isItalic,
      title_case: 'normal',
      title_color: color,
      title_stroke_width: 0
    });
  }

  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }
}

function syncActiveClipStylesToAllClips() {
  const activeClip = getActiveClip();
  if (!activeClip || !state.currentProject?.clips) return;

  state.currentProject.clips.forEach(clip => {
    if (clip.id === activeClip.id) return;

    // 1. Subtitle Styling & Position
    clip.subtitle_font_family = activeClip.subtitle_font_family;
    clip.subtitle_font_size = activeClip.subtitle_font_size;
    clip.subtitle_bold = activeClip.subtitle_bold;
    clip.subtitle_italic = activeClip.subtitle_italic;
    clip.subtitle_text_case = activeClip.subtitle_text_case;
    clip.subtitle_primary_color = activeClip.subtitle_primary_color;
    clip.subtitle_highlight_color = activeClip.subtitle_highlight_color;
    clip.subtitle_stroke_color = activeClip.subtitle_stroke_color;
    clip.subtitle_stroke_width = activeClip.subtitle_stroke_width;
    clip.subtitle_width_percent = activeClip.subtitle_width_percent;
    clip.subtitle_background_box = activeClip.subtitle_background_box;
    clip.subtitle_shadow = activeClip.subtitle_shadow;
    clip.subtitle_burn_in = activeClip.subtitle_burn_in;
    clip.subtitle_preset = activeClip.subtitle_preset;
    if (activeClip.subtitle_pos_x_percent !== undefined) clip.subtitle_pos_x_percent = activeClip.subtitle_pos_x_percent;
    if (activeClip.subtitle_pos_y_percent !== undefined) clip.subtitle_pos_y_percent = activeClip.subtitle_pos_y_percent;

    // 2. On-Screen Text Styling & Position (Keep clip's unique text and captions intact!)
    clip.on_screen_text_enabled = activeClip.on_screen_text_enabled;
    clip.on_screen_text_font_family = activeClip.on_screen_text_font_family;
    clip.on_screen_text_font_size = activeClip.on_screen_text_font_size;
    clip.on_screen_text_bold = activeClip.on_screen_text_bold;
    clip.on_screen_text_italic = activeClip.on_screen_text_italic;
    clip.on_screen_text_case = activeClip.on_screen_text_case;
    clip.on_screen_text_color = activeClip.on_screen_text_color;
    clip.on_screen_text_stroke_color = activeClip.on_screen_text_stroke_color;
    clip.on_screen_text_stroke_width = activeClip.on_screen_text_stroke_width;
    clip.on_screen_text_background_box = activeClip.on_screen_text_background_box;
    clip.on_screen_text_shadow = activeClip.on_screen_text_shadow;
    clip.on_screen_text_width_percent = activeClip.on_screen_text_width_percent;
    if (activeClip.on_screen_text_pos_x_percent !== undefined) clip.on_screen_text_pos_x_percent = activeClip.on_screen_text_pos_x_percent;
    if (activeClip.on_screen_text_pos_y_percent !== undefined) clip.on_screen_text_pos_y_percent = activeClip.on_screen_text_pos_y_percent;

    // Never copy on-screen text, titles, or captions — clear any stale cross-clip wrapped text
    delete clip.on_screen_text_wrapped;

    // 3. Logo Styling & Position
    clip.logo_path = activeClip.logo_path;
    clip.logo_enabled = activeClip.logo_enabled;
    clip.logo_pos_x_percent = activeClip.logo_pos_x_percent;
    clip.logo_pos_y_percent = activeClip.logo_pos_y_percent;
    clip.logo_width_percent = activeClip.logo_width_percent;
    clip.logo_opacity = activeClip.logo_opacity;
  });

  debouncedSaveProject();
}

function syncSidebarFromActiveClip() {
  const clip = getActiveClip();
  const settings = state.currentProject?.settings || {};
  const subStyle = settings.subtitle_style || {};

  // 1. SUBTITLES TAB SYNC
  const subPreset = document.getElementById('adv-sub-preset');
  if (subPreset) subPreset.value = clip?.subtitle_preset || subStyle.preset || 'tiktok_pop';

  const subFont = document.getElementById('adv-sub-font');
  if (subFont) subFont.value = resolveAvailableFontFamily(clip?.subtitle_font_family || subStyle.font_family || 'Arial');

  const subSizeSlider = document.getElementById('adv-sub-size-slider');
  const subSizeVal = document.getElementById('adv-sub-size-val');
  const currentSubSize = clip?.subtitle_font_size || subStyle.font_size || 28;
  if (subSizeSlider) subSizeSlider.value = currentSubSize;
  if (subSizeVal) subSizeVal.textContent = `${currentSubSize}px`;

  const subCase = document.getElementById('adv-sub-case');
  if (subCase) subCase.value = clip?.subtitle_text_case || subStyle.text_case || 'uppercase';

  const subColorPicker = document.getElementById('adv-sub-color-picker');
  const subColorText = document.getElementById('adv-sub-color-text');
  const curSubPri = clip?.subtitle_primary_color || subStyle.primary_color || '#FFFFFF';
  if (subColorPicker) subColorPicker.value = curSubPri;
  if (subColorText) subColorText.value = curSubPri;

  const subHighPicker = document.getElementById('adv-sub-highlight-picker');
  const subHighText = document.getElementById('adv-sub-highlight-text');
  const curSubHigh = clip?.subtitle_highlight_color || subStyle.highlight_color || '#FFE600';
  if (subHighPicker) subHighPicker.value = curSubHigh;
  if (subHighText) subHighText.value = curSubHigh;

  const subStrokePicker = document.getElementById('adv-sub-stroke-picker');
  const subStrokeText = document.getElementById('adv-sub-stroke-text');
  const curSubStroke = clip?.subtitle_stroke_color || subStyle.stroke_color || '#000000';
  if (subStrokePicker) subStrokePicker.value = curSubStroke;
  if (subStrokeText) subStrokeText.value = curSubStroke;

  const subStrokeSlider = document.getElementById('adv-sub-stroke-slider');
  const subStrokeVal = document.getElementById('adv-sub-stroke-val');
  const curSubStrokeW = (clip?.subtitle_stroke_width !== undefined) ? clip.subtitle_stroke_width : ((subStyle.stroke_width !== undefined) ? subStyle.stroke_width : 5);
  if (subStrokeSlider) subStrokeSlider.value = curSubStrokeW;
  if (subStrokeVal) subStrokeVal.textContent = `${curSubStrokeW}px`;

  const subWidthSlider = document.getElementById('adv-sub-width-slider');
  const subWidthVal = document.getElementById('adv-sub-width-val');
  const curSubWidthPct = Math.round(((clip?.subtitle_width_percent !== undefined && clip?.subtitle_width_percent !== null) ? clip.subtitle_width_percent : (subStyle.width_percent ?? 0.90)) * 100);
  if (subWidthSlider) subWidthSlider.value = curSubWidthPct;
  if (subWidthVal) subWidthVal.textContent = `${curSubWidthPct}%`;

  const subBg = document.getElementById('adv-sub-bg');
  const curSubBg = clip?.subtitle_background_box || subStyle.background_box || 'none';
  if (subBg) subBg.value = (curSubBg === true ? 'boxed' : (['boxed', 'semi_black', 'solid_black', 'highlight'].includes(curSubBg) ? curSubBg : 'none'));

  const subShadow = document.getElementById('adv-sub-shadow');
  if (subShadow) subShadow.checked = (clip?.subtitle_shadow !== undefined) ? clip.subtitle_shadow : (subStyle.shadow !== false);
  const subBold = document.getElementById('adv-sub-bold');
  const subItalic = document.getElementById('adv-sub-italic');
  if (subBold) subBold.checked = clip?.subtitle_bold ?? subStyle.bold ?? true;
  if (subItalic) subItalic.checked = clip?.subtitle_italic ?? subStyle.italic ?? false;

  const subToggle = document.getElementById('adv-sub-toggle-enabled');
  if (subToggle) subToggle.checked = (clip?.subtitle_burn_in !== undefined && clip?.subtitle_burn_in !== null) ? (clip.subtitle_burn_in !== false) : (subStyle.burn_in !== false);

  // Sync Apply-to-all toggle button & Export SRT button
  const toggleApplyAll = document.getElementById('toggle-apply-all-clips');
  if (toggleApplyAll) {
    toggleApplyAll.checked = !!state.applyToAllClips;
  }
  const btnApplyAll = document.getElementById('btn-toggle-apply-all');
  if (btnApplyAll) {
    btnApplyAll.classList.toggle('active', !!state.applyToAllClips);
  }
  const btnExportSrt = document.getElementById('btn-toggle-export-srt');
  if (btnExportSrt) {
    btnExportSrt.classList.toggle('active', (state.exportSrt !== undefined) ? !!state.exportSrt : true);
  }

  // 2. ON-SCREEN TEXT TAB SYNC
  const titleToggle = document.getElementById('adv-title-toggle-enabled');
  const titleInput = document.getElementById('adv-title-text-input');
  const titleFont = document.getElementById('adv-title-font');
  const titleSizeSlider = document.getElementById('adv-title-size-slider');
  const titleSizeVal = document.getElementById('adv-title-size-val');
  const titleWidthSlider = document.getElementById('adv-title-width-slider');
  const titleWidthVal = document.getElementById('adv-title-width-val');
  const titleColorPicker = document.getElementById('adv-title-color-picker');
  const titleColorText = document.getElementById('adv-title-color-text');
  const titleStrokePicker = document.getElementById('adv-title-stroke-picker');
  const titleStrokeText = document.getElementById('adv-title-stroke-text');
  const titleStrokeSlider = document.getElementById('adv-title-stroke-slider');
  const titleStrokeVal = document.getElementById('adv-title-stroke-val');
  const titleCase = document.getElementById('adv-title-case');

  const isTitleOn = (clip?.on_screen_text_enabled !== undefined && clip?.on_screen_text_enabled !== null) ? (clip.on_screen_text_enabled !== false) : (settings.burn_in_title !== false);
  if (titleToggle) titleToggle.checked = isTitleOn;
  if (titleInput) titleInput.value = clip?.on_screen_text || clip?.title || '';
  const titleBold = document.getElementById('adv-title-bold');
  const titleItalic = document.getElementById('adv-title-italic');
  if (titleBold) titleBold.checked = clip?.on_screen_text_bold ?? subStyle.title_bold ?? true;
  if (titleItalic) titleItalic.checked = clip?.on_screen_text_italic ?? subStyle.title_italic ?? false;
  if (titleFont) titleFont.value = resolveAvailableFontFamily(clip?.on_screen_text_font_family || subStyle.title_font_family || 'Arial');

  const curTitleSize = clip?.on_screen_text_font_size || subStyle.title_font_size || 24;
  if (titleSizeSlider) titleSizeSlider.value = curTitleSize;
  if (titleSizeVal) titleSizeVal.textContent = `${curTitleSize}px`;

  if (titleCase) titleCase.value = clip?.on_screen_text_case || subStyle.title_case || 'uppercase';

  const curTitleW = Math.round((clip?.on_screen_text_width_percent || subStyle.title_width_percent || 0.82) * 100);
  if (titleWidthSlider) titleWidthSlider.value = curTitleW;
  if (titleWidthVal) titleWidthVal.textContent = `${curTitleW}%`;

  const curTitleColor = clip?.on_screen_text_color || subStyle.title_color || '#FFFFFF';
  if (titleColorPicker) titleColorPicker.value = curTitleColor;
  if (titleColorText) titleColorText.value = curTitleColor;

  const curTitleStroke = clip?.on_screen_text_stroke_color || subStyle.title_stroke_color || '#000000';
  if (titleStrokePicker) titleStrokePicker.value = curTitleStroke;
  if (titleStrokeText) titleStrokeText.value = curTitleStroke;

  const curTitleStrokeW = (clip?.on_screen_text_stroke_width !== undefined) ? clip.on_screen_text_stroke_width : (subStyle.title_stroke_width ?? 2);
  if (titleStrokeSlider) titleStrokeSlider.value = curTitleStrokeW;
  if (titleStrokeVal) titleStrokeVal.textContent = `${curTitleStrokeW}px`;

  // 3. LOGO TAB SYNC
  const logoPath = clip?.logo_path || settings.logo_path || null;
  const isLogoOn = (clip?.logo_enabled !== undefined) ? clip.logo_enabled : (settings.logo_enabled ?? false);
  const logoPosX = (clip?.logo_pos_x_percent !== undefined) ? clip.logo_pos_x_percent : (settings.logo_pos_x_percent ?? 0.85);
  const logoPosY = (clip?.logo_pos_y_percent !== undefined) ? clip.logo_pos_y_percent : (settings.logo_pos_y_percent ?? 0.12);
  const logoWidth = (clip?.logo_width_percent !== undefined) ? clip.logo_width_percent : (settings.logo_width_percent ?? 0.18);
  const logoOpacity = (clip?.logo_opacity !== undefined) ? clip.logo_opacity : (settings.logo_opacity ?? 1.0);
  syncSidebarLogoInputs(logoPath, isLogoOn, logoPosX, logoPosY, logoWidth, logoOpacity);
}

function saveAdvancedOverlaySettings() {
  const clip = getActiveClip();
  if (!state.currentProject) return;
  if (!state.currentProject.settings) state.currentProject.settings = {};
  if (!state.currentProject.settings.subtitle_style) state.currentProject.settings.subtitle_style = {};

  const s = state.currentProject.settings;
  const sub = s.subtitle_style;

  // 1. Subtitles
  const subPreset = document.getElementById('adv-sub-preset')?.value || 'tiktok_pop';
  const subFont = document.getElementById('adv-sub-font')?.value || 'Poppins';
  const subSize = parseInt(document.getElementById('adv-sub-size-slider')?.value, 10) || 28;
  const subCase = 'normal';
  const subPri = document.getElementById('adv-sub-color-text')?.value || '#FFFFFF';
  const subHigh = document.getElementById('adv-sub-highlight-text')?.value || '#FFE600';
  const subStroke = document.getElementById('adv-sub-stroke-text')?.value || '#000000';
  const subStrokeW = 0;
  const subWidthInt = parseInt(document.getElementById('adv-sub-width-slider')?.value, 10) || 90;
  const subWidthPct = subWidthInt / 100.0;
  const subBg = document.getElementById('adv-sub-bg')?.value || 'none';
  const subShadow = document.getElementById('adv-sub-shadow')?.checked ?? true;
  const subBold = document.getElementById('adv-sub-bold')?.checked ?? true;
  const subItalic = document.getElementById('adv-sub-italic')?.checked ?? false;
  const subBurnIn = document.getElementById('adv-sub-toggle-enabled')?.checked ?? true;

  sub.preset = subPreset;
  sub.font_family = subFont;
  sub.font_size = subSize;
  sub.text_case = subCase;
  sub.primary_color = subPri;
  sub.highlight_color = subHigh;
  sub.stroke_color = subStroke;
  sub.stroke_width = subStrokeW;
  sub.width_percent = subWidthPct;
  sub.background_box = subBg;
  sub.shadow = subShadow;
  sub.bold = subBold;
  sub.italic = subItalic;
  sub.karaoke_effect = false;
  sub.burn_in = subBurnIn;

  if (clip) {
    clip.subtitle_font_family = subFont;
    clip.subtitle_font_size = subSize;
    clip.subtitle_text_case = subCase;
    clip.subtitle_primary_color = subPri;
    clip.subtitle_highlight_color = subHigh;
    clip.subtitle_stroke_color = subStroke;
    clip.subtitle_stroke_width = subStrokeW;
    clip.subtitle_width_percent = subWidthPct;
    clip.subtitle_background_box = subBg;
    clip.subtitle_shadow = subShadow;
    clip.subtitle_bold = subBold;
    clip.subtitle_italic = subItalic;
    clip.subtitle_stroke_width = 0;
    clip.subtitle_burn_in = subBurnIn;
    clip.subtitle_preset = subPreset;
  }
  applySubtitleCustomStyleLive();

  // 2. On-Screen Text
  const titleEnabled = document.getElementById('adv-title-toggle-enabled')?.checked ?? true;
  const titleText = document.getElementById('adv-title-text-input')?.value || '';
  const titleBold = document.getElementById('adv-title-bold')?.checked ?? true;
  const titleItalic = document.getElementById('adv-title-italic')?.checked ?? false;
  const titleFont = document.getElementById('adv-title-font')?.value || 'Poppins';
  const titleSize = parseInt(document.getElementById('adv-title-size-slider')?.value, 10) || 22;
  const titleCase = 'normal';
  const titleColor = document.getElementById('adv-title-color-text')?.value || '#FFFFFF';
  const titleStroke = document.getElementById('adv-title-stroke-text')?.value || '#000000';
  const titleStrokeW = 0;
  const titleWidthInt = parseInt(document.getElementById('adv-title-width-slider')?.value, 10) || 82;
  const titleWidthPct = titleWidthInt / 100.0;

  s.burn_in_title = titleEnabled;
  sub.title_bold = titleBold;
  sub.title_italic = titleItalic;

  if (clip) {
    clip.on_screen_text_enabled = titleEnabled;
    if (titleText.trim()) clip.on_screen_text = titleText.trim();
    clip.on_screen_text_font_family = titleFont;
    clip.on_screen_text_font_size = titleSize;
    clip.on_screen_text_bold = titleBold;
    clip.on_screen_text_italic = titleItalic;
    clip.on_screen_text_case = titleCase;
    clip.on_screen_text_color = titleColor;
    clip.on_screen_text_stroke_color = titleStroke;
    clip.on_screen_text_stroke_width = titleStrokeW;
    clip.on_screen_text_width_percent = titleWidthPct;
  }
  applyOnscreenTextStyleLive();

  // 3. Logo
  const logoEnabled = document.getElementById('adv-logo-toggle-enabled')?.checked ?? false;
  const logoSizeInt = parseInt(document.getElementById('adv-logo-size-slider')?.value, 10) || 18;
  const logoWidthClamped = logoSizeInt / 100.0;
  const logoOpInt = parseInt(document.getElementById('adv-logo-opacity-slider')?.value, 10) || 100;
  const logoOpacityClamped = logoOpInt / 100.0;

  s.logo_enabled = logoEnabled;
  s.logo_width_percent = logoWidthClamped;
  s.logo_opacity = logoOpacityClamped;

  if (clip) {
    clip.logo_enabled = logoEnabled;
    clip.logo_width_percent = logoWidthClamped;
    clip.logo_opacity = logoOpacityClamped;
  }
  updateLogoOverlayForActiveClip();

  if (state.applyToAllClips) {
    syncActiveClipStylesToAllClips();
  }

  debouncedSaveProject();
  checkSettingsDirty();
  showToast('✓ Advanced style & overlays saved and applied!', 'success', 2000);
}

function setupAdvancedSidebar() {
  // 3 Trigger Buttons
  const btnSub = document.getElementById('btn-open-advanced-subtitles');
  const btnTitle = document.getElementById('btn-open-advanced-title');
  const btnLogo = document.getElementById('btn-open-advanced-logo');

  if (btnSub) btnSub.addEventListener('click', () => openAdvancedSidebar('subtitles'));
  if (btnTitle) btnTitle.addEventListener('click', () => openAdvancedSidebar('title'));
  if (btnLogo) btnLogo.addEventListener('click', () => openAdvancedSidebar('logo'));

  // Close and Back Buttons
  const btnCloseHeader = document.getElementById('btn-adv-close-header');
  const btnCloseX = document.getElementById('btn-adv-close-x');
  const btnCloseFooter = document.getElementById('btn-adv-close-footer');
  const btnSaveApply = document.getElementById('btn-adv-save-apply');

  if (btnCloseHeader) btnCloseHeader.addEventListener('click', closeAdvancedSidebar);
  if (btnCloseX) btnCloseX.addEventListener('click', closeAdvancedSidebar);
  if (btnCloseFooter) btnCloseFooter.addEventListener('click', closeAdvancedSidebar);
  if (btnSaveApply) btnSaveApply.addEventListener('click', saveAdvancedOverlaySettings);

  // Nav Tabs Switching
  const tabSub = document.getElementById('adv-tab-subtitles');
  const tabTitle = document.getElementById('adv-tab-title');
  const tabLogo = document.getElementById('adv-tab-logo');

  if (tabSub) tabSub.addEventListener('click', () => switchAdvancedSidebarTab('subtitles'));
  if (tabTitle) tabTitle.addEventListener('click', () => switchAdvancedSidebarTab('title'));
  if (tabLogo) tabLogo.addEventListener('click', () => switchAdvancedSidebarTab('logo'));

  // ==================== SUBTITLE LIVE EVENT LISTENERS ====================
  const subPreset = document.getElementById('adv-sub-preset');
  if (subPreset) {
    subPreset.addEventListener('change', (e) => {
      const pKey = e.target.value;
      const mainSelect = document.getElementById('preset-select');
      if (mainSelect) mainSelect.value = pKey;

      const pObj = (state.presets && state.presets[pKey]) || BUILTIN_CAPTION_PRESETS[pKey] || {};
      const subFont = document.getElementById('adv-sub-font');
      const subSizeSlider = document.getElementById('adv-sub-size-slider');
      const subSizeVal = document.getElementById('adv-sub-size-val');
      const subCase = document.getElementById('adv-sub-case');
      const subColorText = document.getElementById('adv-sub-color-text');
      const subColorPicker = document.getElementById('adv-sub-color-picker');
      const subHighText = document.getElementById('adv-sub-highlight-text');
      const subHighPicker = document.getElementById('adv-sub-highlight-picker');
      const subStrokeText = document.getElementById('adv-sub-stroke-text');
      const subStrokePicker = document.getElementById('adv-sub-stroke-picker');
      const subStrokeSlider = document.getElementById('adv-sub-stroke-slider');
      const subStrokeVal = document.getElementById('adv-sub-stroke-val');
      const subBg = document.getElementById('adv-sub-bg');

      if (pObj.font_family && subFont) subFont.value = pObj.font_family;
      if (pObj.font_size && subSizeSlider) {
        subSizeSlider.value = pObj.font_size;
        if (subSizeVal) subSizeVal.textContent = `${pObj.font_size}px`;
      }
      if (subCase) subCase.value = (pKey === 'mrbeast_bold' ? 'uppercase' : 'normal');
      if (pObj.primary_color) {
        if (subColorText) subColorText.value = pObj.primary_color;
        if (subColorPicker) subColorPicker.value = pObj.primary_color;
      }
      if (pObj.highlight_color) {
        if (subHighText) subHighText.value = pObj.highlight_color;
        if (subHighPicker) subHighPicker.value = pObj.highlight_color;
      }
      if (pObj.stroke_color) {
        if (subStrokeText) subStrokeText.value = pObj.stroke_color;
        if (subStrokePicker) subStrokePicker.value = pObj.stroke_color;
      }
      if (pObj.stroke_width !== undefined && subStrokeSlider) {
        subStrokeSlider.value = pObj.stroke_width;
        if (subStrokeVal) subStrokeVal.textContent = `${pObj.stroke_width}px`;
      }
      if (subBg) subBg.value = (pKey === 'boxed_badge' ? 'boxed' : 'none');

      applySubtitleCustomStyleLive();
    });
  }

  const subFont = document.getElementById('adv-sub-font');
  if (subFont) subFont.addEventListener('change', applySubtitleCustomStyleLive);
  ['adv-sub-bold', 'adv-sub-italic'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', applySubtitleCustomStyleLive);
  });

  const subSizeSlider = document.getElementById('adv-sub-size-slider');
  const subSizeVal = document.getElementById('adv-sub-size-val');
  if (subSizeSlider) {
    subSizeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 28;
      if (subSizeVal) subSizeVal.textContent = `${val}px`;
      applySubtitleCustomStyleLive();
    });
  }

  const subCase = document.getElementById('adv-sub-case');
  if (subCase) subCase.addEventListener('change', applySubtitleCustomStyleLive);

  function wireColorPairLive(pickerId, textId, onLiveChange) {
    const picker = document.getElementById(pickerId);
    const text = document.getElementById(textId);
    if (!picker || !text) return;
    const handlePicker = (e) => {
      text.value = e.target.value;
      if (onLiveChange) onLiveChange();
    };
    const handleText = (e) => {
      const val = e.target.value.trim();
      if (/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(val)) {
        picker.value = val;
      }
      if (onLiveChange) onLiveChange();
    };
    picker.addEventListener('input', handlePicker);
    picker.addEventListener('change', handlePicker);
    text.addEventListener('input', handleText);
    text.addEventListener('change', handleText);
  }

  wireColorPairLive('adv-sub-color-picker', 'adv-sub-color-text', applySubtitleCustomStyleLive);
  wireColorPairLive('adv-sub-highlight-picker', 'adv-sub-highlight-text', applySubtitleCustomStyleLive);
  wireColorPairLive('adv-sub-stroke-picker', 'adv-sub-stroke-text', applySubtitleCustomStyleLive);

  const subStrokeSlider = document.getElementById('adv-sub-stroke-slider');
  const subStrokeVal = document.getElementById('adv-sub-stroke-val');
  if (subStrokeSlider) {
    subStrokeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 0;
      if (subStrokeVal) subStrokeVal.textContent = `${val}px`;
      applySubtitleCustomStyleLive();
    });
  }

  const subWidthSlider = document.getElementById('adv-sub-width-slider');
  const subWidthVal = document.getElementById('adv-sub-width-val');
  if (subWidthSlider) {
    subWidthSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 90;
      if (subWidthVal) subWidthVal.textContent = `${val}%`;
      applySubtitleCustomStyleLive();
    });
  }

  const subBg = document.getElementById('adv-sub-bg');
  if (subBg) subBg.addEventListener('change', applySubtitleCustomStyleLive);

  const subShadow = document.getElementById('adv-sub-shadow');
  if (subShadow) subShadow.addEventListener('change', applySubtitleCustomStyleLive);

  const subToggle = document.getElementById('adv-sub-toggle-enabled');
  if (subToggle) {
    subToggle.addEventListener('change', (e) => {
      const mainBurnIn = document.getElementById('check-burn-in');
      if (mainBurnIn) mainBurnIn.checked = e.target.checked;
      applySubtitleCustomStyleLive();
    });
  }

  // 3x3 Position Grid for Subtitles
  const posMap = {
    tl: { x: 0.15, y: 0.15 },
    tc: { x: 0.50, y: 0.15 },
    tr: { x: 0.85, y: 0.15 },
    ml: { x: 0.15, y: 0.50 },
    mc: { x: 0.50, y: 0.50 },
    mr: { x: 0.85, y: 0.50 },
    bl: { x: 0.15, y: 0.85 },
    bc: { x: 0.50, y: 0.85 },
    br: { x: 0.85, y: 0.85 }
  };
  document.querySelectorAll('#adv-sub-pos-grid .adv-pos-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#adv-sub-pos-grid .adv-pos-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const pos = btn.dataset.pos || 'bc';
      const coords = posMap[pos] || posMap.bc;
      applySubtitlePosition(coords.x, coords.y);
      applySubtitleCustomStyleLive();
    });
  });

  const btnResetSub = document.getElementById('btn-adv-reset-sub');
  if (btnResetSub) {
    btnResetSub.addEventListener('click', () => {
      resetSubtitleFontSize();
      applySubtitlePosition(0.5, 0.85);
      syncSidebarFromActiveClip();
      applySubtitleCustomStyleLive();
    });
  }

  // ==================== ON-SCREEN TITLE LIVE EVENT LISTENERS ====================
  const titleToggle = document.getElementById('adv-title-toggle-enabled');
  if (titleToggle) {
    titleToggle.addEventListener('change', (e) => {
      const mainTitleBurnIn = document.getElementById('check-burn-in-title');
      if (mainTitleBurnIn) mainTitleBurnIn.checked = e.target.checked;
      applyOnscreenTextStyleLive();
    });
  }

  const titleInput = document.getElementById('adv-title-text-input');
  if (titleInput) titleInput.addEventListener('input', applyOnscreenTextStyleLive);

  const titleFont = document.getElementById('adv-title-font');
  if (titleFont) titleFont.addEventListener('change', applyOnscreenTextStyleLive);
  ['adv-title-bold', 'adv-title-italic'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', applyOnscreenTextStyleLive);
  });

  const titleSizeSlider = document.getElementById('adv-title-size-slider');
  const titleSizeVal = document.getElementById('adv-title-size-val');
  if (titleSizeSlider) {
    titleSizeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 22;
      if (titleSizeVal) titleSizeVal.textContent = `${val}px`;
      applyOnscreenTextStyleLive();
    });
  }

  const titleCase = document.getElementById('adv-title-case');
  if (titleCase) titleCase.addEventListener('change', applyOnscreenTextStyleLive);

  wireColorPairLive('adv-title-color-picker', 'adv-title-color-text', applyOnscreenTextStyleLive);
  wireColorPairLive('adv-title-stroke-picker', 'adv-title-stroke-text', applyOnscreenTextStyleLive);

  const titleStrokeSlider = document.getElementById('adv-title-stroke-slider');
  const titleStrokeVal = document.getElementById('adv-title-stroke-val');
  if (titleStrokeSlider) {
    titleStrokeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 0;
      if (titleStrokeVal) titleStrokeVal.textContent = `${val}px`;
      applyOnscreenTextStyleLive();
    });
  }

  const titleWidthSlider = document.getElementById('adv-title-width-slider');
  const titleWidthVal = document.getElementById('adv-title-width-val');
  if (titleWidthSlider) {
    titleWidthSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 82;
      if (titleWidthVal) titleWidthVal.textContent = `${val}%`;
      applyOnscreenTextStyleLive();
    });
  }

  document.querySelectorAll('#adv-title-pos-grid .adv-pos-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#adv-title-pos-grid .adv-pos-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const pos = btn.dataset.pos || 'tc';
      const titlePosMap = {
        tl: { x: 0.15, y: 0.18 },
        tc: { x: 0.50, y: 0.18 },
        tr: { x: 0.85, y: 0.18 },
        ml: { x: 0.15, y: 0.50 },
        mc: { x: 0.50, y: 0.50 },
        mr: { x: 0.85, y: 0.50 },
        bl: { x: 0.15, y: 0.82 },
        bc: { x: 0.50, y: 0.82 },
        br: { x: 0.85, y: 0.82 }
      };
      const coords = titlePosMap[pos] || titlePosMap.tc;
      applyOnscreenTextPosition(coords.x, coords.y);
      applyOnscreenTextStyleLive();
    });
  });

  const btnResetTitle = document.getElementById('btn-adv-reset-title');
  if (btnResetTitle) {
    btnResetTitle.addEventListener('click', () => {
      resetOnscreenTextPosition();
      syncSidebarFromActiveClip();
      applyOnscreenTextStyleLive();
    });
  }

  // ==================== LOGO LIVE EVENT LISTENERS ====================
  async function handleSelectLogoFile() {
    try {
      const filePath = await window.api.openImageFile();
      if (!filePath) return;

      const clip = getActiveClip();
      if (clip) {
        clip.logo_path = filePath;
        clip.logo_enabled = true;
      }
      if (state.currentProject?.settings) {
        state.currentProject.settings.logo_path = filePath;
        state.currentProject.settings.logo_enabled = true;
      }

      if (state.applyToAllClips) {
        syncActiveClipStylesToAllClips();
      }

      updateLogoOverlayForActiveClip();
      debouncedSaveProject();
      showToast('Logo image loaded successfully!', 'success', 2000);
    } catch (err) {
      console.error('Error selecting logo file:', err);
      showToast('Failed to load logo image file.', 'error');
    }
  }

  const btnAddLogo = document.getElementById('btn-adv-add-logo');
  const uploadCard = document.getElementById('btn-adv-upload-logo-card');
  const btnChangeLogo = document.getElementById('btn-adv-change-logo');
  if (btnAddLogo) btnAddLogo.addEventListener('click', handleSelectLogoFile);
  if (uploadCard) uploadCard.addEventListener('click', (e) => {
    if (e.target.closest('#btn-adv-add-logo')) return;
    handleSelectLogoFile();
  });
  if (btnChangeLogo) btnChangeLogo.addEventListener('click', handleSelectLogoFile);

  const btnRemoveLogo = document.getElementById('btn-adv-remove-logo');
  if (btnRemoveLogo) {
    btnRemoveLogo.addEventListener('click', () => {
      const clip = getActiveClip();
      if (clip) {
        clip.logo_path = null;
        clip.logo_enabled = false;
      }
      if (state.currentProject?.settings) {
        state.currentProject.settings.logo_path = null;
        state.currentProject.settings.logo_enabled = false;
      }
      if (state.applyToAllClips) {
        syncActiveClipStylesToAllClips();
      }
      updateLogoOverlayForActiveClip();
      debouncedSaveProject();
      showToast('Logo removed from project.', 'info', 1500);
    });
  }

  const logoToggle = document.getElementById('adv-logo-toggle-enabled');
  if (logoToggle) {
    logoToggle.addEventListener('change', (e) => {
      const enabled = e.target.checked;
      const overlay = document.getElementById('logo-overlay');
      if (overlay) overlay.style.display = enabled ? 'inline-flex' : 'none';
      const clip = getActiveClip();
      if (clip) clip.logo_enabled = enabled;
      if (state.currentProject?.settings) state.currentProject.settings.logo_enabled = enabled;
      if (state.applyToAllClips) {
        syncActiveClipStylesToAllClips();
      }
      debouncedSaveProject();
    });
  }

  const logoSizeSlider = document.getElementById('adv-logo-size-slider');
  if (logoSizeSlider) {
    logoSizeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 18;
      applyLogoWidth(val / 100.0);
    });
  }

  const logoOpSlider = document.getElementById('adv-logo-opacity-slider');
  if (logoOpSlider) {
    logoOpSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 100;
      applyLogoOpacity(val / 100.0);
    });
  }

  document.querySelectorAll('#adv-logo-pos-grid .adv-pos-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#adv-logo-pos-grid .adv-pos-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const pos = btn.dataset.pos || 'tr';
      const logoPosMap = {
        tl: { x: 0.15, y: 0.12 },
        tc: { x: 0.50, y: 0.12 },
        tr: { x: 0.85, y: 0.12 },
        ml: { x: 0.15, y: 0.50 },
        mc: { x: 0.50, y: 0.50 },
        mr: { x: 0.85, y: 0.50 },
        bl: { x: 0.15, y: 0.88 },
        bc: { x: 0.50, y: 0.88 },
        br: { x: 0.85, y: 0.88 }
      };
      const coords = logoPosMap[pos] || logoPosMap.tr;
      applyLogoPosition(coords.x, coords.y);
    });
  });

  const btnResetLogo = document.getElementById('btn-adv-reset-logo');
  if (btnResetLogo) {
    btnResetLogo.addEventListener('click', () => {
      resetLogoOverlay();
      syncSidebarFromActiveClip();
    });
  }

  // ==================== APPLY TO ALL & EXPORT SRT BUTTON TOGGLES ====================
  function updateApplyAllButtonUI() {
    const btn = document.getElementById('btn-toggle-apply-all');
    const chk = document.getElementById('toggle-apply-all-clips');
    const isApplied = !!state.applyToAllClips;
    if (chk) chk.checked = isApplied;
    if (btn) {
      btn.classList.toggle('active', isApplied);
      btn.setAttribute('aria-pressed', isApplied ? 'true' : 'false');
    }
  }

  function handleApplyAllToggle(val) {
    state.applyToAllClips = (val !== undefined) ? !!val : !state.applyToAllClips;
    if (state.currentProject) {
      if (!state.currentProject.settings) state.currentProject.settings = {};
      state.currentProject.settings.apply_to_all_clips = state.applyToAllClips;
    }
    updateApplyAllButtonUI();
    if (state.applyToAllClips) {
      syncActiveClipStylesToAllClips();
      showToast('✓ Copied styling to all clips (fonts & resizing only)', 'success', 2000);
    } else {
      showToast('Independent clip editing enabled', 'info', 2000);
    }
    debouncedSaveProject();
  }

  function updateExportSrtButtonUI() {
    const btn = document.getElementById('btn-toggle-export-srt');
    const chk = document.getElementById('check-export-srt');
    const settingsChk = document.getElementById('settings-check-export-srt');
    const isSrt = (state.exportSrt !== undefined) ? !!state.exportSrt : true;
    if (chk) chk.checked = isSrt;
    if (settingsChk) settingsChk.checked = isSrt;
    if (btn) {
      btn.classList.toggle('active', isSrt);
      btn.setAttribute('aria-pressed', isSrt ? 'true' : 'false');
    }
  }

  function handleExportSrtToggle(val) {
    const current = (state.exportSrt !== undefined) ? !!state.exportSrt : true;
    state.exportSrt = (val !== undefined) ? !!val : !current;
    if (state.currentProject) {
      if (!state.currentProject.settings) state.currentProject.settings = {};
      if (!state.currentProject.settings.subtitle_style) state.currentProject.settings.subtitle_style = {};
      state.currentProject.settings.subtitle_style.export_srt = state.exportSrt;
    }
    updateExportSrtButtonUI();
    if (state.exportSrt) {
      showToast('✓ Export SRT subtitles enabled', 'success', 2000);
    } else {
      showToast('SRT subtitles export disabled', 'info', 2000);
    }
    debouncedSaveProject();
  }

  const btnApplyAll = document.getElementById('btn-toggle-apply-all');
  if (btnApplyAll) {
    btnApplyAll.addEventListener('click', () => handleApplyAllToggle());
  }
  const toggleApplyAll = document.getElementById('toggle-apply-all-clips');
  if (toggleApplyAll) {
    toggleApplyAll.addEventListener('change', (e) => handleApplyAllToggle(e.target.checked));
  }

  const btnExportSrt = document.getElementById('btn-toggle-export-srt');
  if (btnExportSrt) {
    btnExportSrt.addEventListener('click', () => handleExportSrtToggle());
  }
  const checkExportSrt = document.getElementById('check-export-srt');
  if (checkExportSrt) {
    checkExportSrt.addEventListener('change', (e) => handleExportSrtToggle(e.target.checked));
  }

  updateApplyAllButtonUI();
  updateExportSrtButtonUI();
}


// ==================== REDESIGNED GENERATOR DECK CONTROLLER ====================

let deckState = {
  selectedModel: 'v1', // 'v1' (base.en) or 'v2' (large-v3-turbo)
  selectedLanguage: 'auto',
  autoClips: true,
  contentType: 'podcast',
  selectedAspectRatio: '9:16',
  targetLength: '30_60',
  selectedTemplateId: 'tpl_default',
  selectedCaptionPreset: 'tiktok_pop',
  customTemplates: [],
  subCustom: {
    font: 'Poppins',
    size: 42,
    case: 'bold',
    color: '#FFE600',
    highlightColor: '#FFFFFF',
    outlineColor: '#000000',
    outlineWidth: 6,
    pos: 'bottom-center',
    pos_x_percent: 0.5,
    pos_y_percent: 0.82,
    bg: 'none',
    shadow: true
  },
  headlineCustom: {
    enabled: true,
    text: 'YOUR HEADLINE GOES HERE',
    color: '#FFFFFF',
    font: 'Poppins',
    size: 36,
    case: 'uppercase',
    outlineColor: '#000000',
    outlineWidth: 4,
    pos: 'top-center',
    pos_x_percent: 0.5,
    pos_y_percent: 0.12,
    bg: 'none',
    shadow: true
  }
};

function setupRedesignedGeneratorDeck() {
  prepareAvailableFontChoices();
  // 1. AI Model Selection Cards (V1 vs V2)
  const cardV1 = document.getElementById('card-model-v1');
  const cardV2 = document.getElementById('card-model-v2');
  const langSelect = document.getElementById('model-language-select');

  if (cardV1) cardV1.addEventListener('click', () => selectDeckModel('v1'));
  if (cardV2) cardV2.addEventListener('click', () => selectDeckModel('v2'));

  // Initial sync with installed models if already loaded
  syncDeckModelWithDownloaded();

  // Language Dropdown
  if (langSelect) {
    langSelect.addEventListener('change', (e) => {
      deckState.selectedLanguage = e.target.value;
    });
  }

  // Auto-clips Toggle
  const toggleAutoClips = document.getElementById('toggle-auto-clips');
  const manualDrawer = document.getElementById('manual-handoff-drawer');
  const btnGenClipsBar = document.querySelector('.gen-bottom-action-bar');
  if (toggleAutoClips) {
    toggleAutoClips.addEventListener('change', (e) => {
      deckState.autoClips = e.target.checked;
      if (manualDrawer) {
        manualDrawer.style.display = e.target.checked ? 'none' : 'block';
      }
      if (btnGenClipsBar) {
        btnGenClipsBar.style.display = e.target.checked ? 'flex' : 'none';
      }
    });
  }

  // Replace Video Action
  const btnReplace = document.getElementById('btn-gen-replace-video');
  if (btnReplace) {
    btnReplace.addEventListener('click', async () => {
      try {
        const filePath = await window.api.openVideoFile();
        if (filePath) await loadVideoFile(filePath);
      } catch (err) {
        showToast(`Failed to select video: ${err.message}`, 'error');
      }
    });
  }

  // Video Cancel Action - deselects video, hides generator sidebar icon, and returns to main/home page
  const btnVideoCancel = document.getElementById('btn-gen-video-cancel');
  if (btnVideoCancel) {
    btnVideoCancel.addEventListener('click', (e) => {
      e.stopPropagation();
      resetToNewProject();
      showToast('Video deselected', 'info', 2000);
    });
  }
  // Backwards compatibility alias if referenced anywhere
  const btnVideoMenu = document.getElementById('btn-gen-video-menu');
  if (btnVideoMenu) {
    btnVideoMenu.addEventListener('click', () => resetToNewProject());
  }

  // Open Subtitle Customize Action
  const btnOpenSubCustom = document.getElementById('btn-open-subtitle-customize');
  if (btnOpenSubCustom) {
    btnOpenSubCustom.addEventListener('click', () => {
      const subCard = document.getElementById('subtitle-customize-card');
      if (subCard) {
        subCard.classList.remove('collapsed');
        subCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        showToast('Subtitle Customizer opened', 'info', 1200);
      }
    });
  }

  // Toggle Preview Column Action
  const btnCollapsePrev = document.getElementById('btn-collapse-preview');
  if (btnCollapsePrev) {
    btnCollapsePrev.addEventListener('click', () => {
      const prevCol = document.querySelector('.gen-preview-column');
      if (prevCol) {
        prevCol.classList.toggle('collapsed');
        const isCol = prevCol.classList.contains('collapsed');
        btnCollapsePrev.innerHTML = isCol
          ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"></polyline></svg>'
          : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>';
      }
    });
  }

  // 2. Clip Length & Format
  const aspectSelect = document.getElementById('clip-aspect-select');
  if (aspectSelect) {
    aspectSelect.addEventListener('change', (e) => {
      deckState.selectedAspectRatio = e.target.value;
      applyPreviewAspectRatio(e.target.value);
    });
  }

  // Choose Video button in Live Preview header
  const btnPrevBrowse = document.getElementById('btn-preview-browse-video');
  if (btnPrevBrowse) {
    btnPrevBrowse.addEventListener('click', (e) => {
      e.stopPropagation();
      handleSelectVideo();
    });
  }

  // Global Drag & Drop: dropping a video file anywhere on the application window imports it
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  window.addEventListener('drop', (e) => {
    // If drop occurred inside mediaDropzone, let its specific handler run
    if (e.target.closest('#media-dropzone')) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      let p = '';
      if (window.api && typeof window.api.getPathForFile === 'function') {
        try { p = window.api.getPathForFile(file); } catch (err) {}
      }
      if (!p && file.path) p = file.path;
      if (p && typeof p === 'string' && p.trim()) {
        const ext = p.toLowerCase();
        if (ext.endsWith('.mp4') || ext.endsWith('.mov') || ext.endsWith('.mkv') || ext.endsWith('.webm') || ext.endsWith('.avi') || ext.endsWith('.m4v')) {
          state.currentVideoPath = p;
          state.videoLoaded = true;
          updateGeneratorNavVisibility();
          loadVideoFile(p);
        }
      }
    }
  });

  const lengthSelect = document.getElementById('clip-target-length-select');
  const minDurInput = document.getElementById('deck-min-dur');
  const maxDurInput = document.getElementById('deck-max-dur');
  const customDurRow = document.getElementById('custom-duration-row');
  const contentTypeSelect = document.getElementById('deck-content-type-select');
  const contentTypeHelp = document.getElementById('clip-content-type-help');

  const contentTypeHelpText = {
    podcast: 'Find strong podcast exchanges, stories, and reveals.',
    irl: 'Look for memorable real-life moments, reactions, and natural interactions.',
    gaming: 'Find gameplay peaks, clutch moments, funny reactions, and the context that makes them land.',
    montage_mixup: 'Build each clip from reordered source moments. The total assembled duration stays within your selected range.'
  };

  function updateContentTypeSelection(value) {
    const supported = Object.prototype.hasOwnProperty.call(contentTypeHelpText, value) ? value : 'podcast';
    deckState.contentType = supported;
    if (contentTypeSelect && contentTypeSelect.value !== supported) contentTypeSelect.value = supported;
    if (contentTypeHelp) contentTypeHelp.textContent = contentTypeHelpText[supported];
    if (state.currentProject?.settings) state.currentProject.settings.content_type = supported;
  }

  if (contentTypeSelect) {
    updateContentTypeSelection(state.currentProject?.settings?.content_type || contentTypeSelect.value || deckState.contentType);
    contentTypeSelect.addEventListener('change', (e) => {
      updateContentTypeSelection(e.target.value);
      if (state.currentProject) debouncedSaveProject();
    });
  }

  function updateCustomDurationVisibility() {
    if (!lengthSelect) return;
    const isCustom = lengthSelect.value === 'custom';
    if (customDurRow) {
      customDurRow.style.display = isCustom ? 'grid' : 'none';
    }
  }

  if (lengthSelect) {
    lengthSelect.addEventListener('change', (e) => {
      deckState.targetLength = e.target.value;
      if (e.target.value === 'under_30') {
        if (minDurInput) minDurInput.value = 10;
        if (maxDurInput) maxDurInput.value = 30;
      } else if (e.target.value === '30_60') {
        if (minDurInput) minDurInput.value = 30;
        if (maxDurInput) maxDurInput.value = 60;
      } else if (e.target.value === '60_90') {
        if (minDurInput) minDurInput.value = 60;
        if (maxDurInput) maxDurInput.value = 90;
      }
      updateCustomDurationVisibility();
    });

    // Check on startup
    updateCustomDurationVisibility();
  }

  // 3. Template Tabs (Featured vs My template)
  const tabFeatured = document.getElementById('tab-tpl-featured');
  const tabMyTpl = document.getElementById('tab-tpl-my-templates');
  const tplFeaturedBox = document.getElementById('tpl-featured-container');
  const tplMyTplBox = document.getElementById('tpl-my-templates-container');

  if (tabFeatured && tabMyTpl) {
    tabFeatured.addEventListener('click', () => {
      tabFeatured.classList.add('active');
      tabMyTpl.classList.remove('active');
      if (tplFeaturedBox) tplFeaturedBox.style.display = 'flex';
      if (tplMyTplBox) tplMyTplBox.style.display = 'none';
    });

    tabMyTpl.addEventListener('click', () => {
      tabMyTpl.classList.add('active');
      tabFeatured.classList.remove('active');
      if (tplFeaturedBox) tplFeaturedBox.style.display = 'none';
      if (tplMyTplBox) tplMyTplBox.style.display = 'block';
      loadAndRenderCustomTemplates();
    });
  }

  // Template Carousel Nav
  const btnPrev = document.getElementById('btn-tpl-carousel-prev');
  const btnNext = document.getElementById('btn-tpl-carousel-next');
  const tplTrack = document.getElementById('tpl-featured-track');
  if (btnPrev && tplTrack) {
    btnPrev.addEventListener('click', () => {
      tplTrack.scrollBy({ left: -220, behavior: 'smooth' });
    });
  }
  if (btnNext && tplTrack) {
    btnNext.addEventListener('click', () => {
      tplTrack.scrollBy({ left: 220, behavior: 'smooth' });
    });
  }

  // Featured Template Cards Click
  document.querySelectorAll('#tpl-featured-track .template-card-item').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('#tpl-featured-track .template-card-item, #tpl-saved-cards-track .template-card-item')
        .forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      const tplId = card.getAttribute('data-template-id');
      applyFeaturedTemplate(tplId);
    });
  });

  // 4. Subtitle Presets (Section 4)
  document.querySelectorAll('#deck-sub-presets-track .sub-preset-mini-card').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#deck-sub-presets-track .sub-preset-mini-card').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
      const pKey = chip.getAttribute('data-preset');
      deckState.selectedCaptionPreset = pKey;
      applyDeckCaptionPreset(pKey);
    });
  });

  // Subtitle Customizer Drawer
  const btnCollapseSub = document.getElementById('btn-collapse-sub-custom');
  const subCard = document.getElementById('subtitle-customize-card');
  if (btnCollapseSub && subCard) {
    btnCollapseSub.addEventListener('click', () => {
      subCard.classList.toggle('collapsed');
    });
  }

  // Subtitle Inputs & Live Preview Sync
  setupSubtitleCustomizerInputs();

  // Preview Transport Controls
  setupDeckPreviewTransport();

  // Primary Action: "Generate AI Clips ->"
  const btnGenClips = document.getElementById('btn-generate-ai-clips-action');
  if (btnGenClips) {
    btnGenClips.addEventListener('click', handleGenerateAiClipsAction);
  }

  // Loading Screen Cancel Button
  const btnLoadingCancel = document.getElementById('btn-loading-cancel');
  if (btnLoadingCancel) {
    btnLoadingCancel.addEventListener('click', handleCancelAiGeneration);
  }
}

function updateDeckLiveTitlePreview() {
  const titleEl = document.getElementById('preview-deck-title-text');
  const innerEl = document.getElementById('preview-deck-title-inner');
  if (!titleEl) return;
  const cfg = deckState.headlineCustom || {};
  if (!cfg.enabled) {
    titleEl.style.display = 'none';
    return;
  }
  titleEl.style.display = 'inline-flex';
  const targetTextEl = innerEl || titleEl;
  targetTextEl.textContent = cfg.text || 'YOUR HEADLINE GOES HERE';
  targetTextEl.style.fontFamily = cssFontStack(cfg.font || 'Arial');
  targetTextEl.style.color = cfg.color || '#FFFFFF';

  const previewScale = 1.0;
  targetTextEl.style.fontSize = Math.max(12, Math.round((cfg.size || 36) * previewScale)) + 'px';

  if (cfg.case === 'uppercase') targetTextEl.style.textTransform = 'uppercase';
  else if (cfg.case === 'normal') targetTextEl.style.textTransform = 'none';
  else targetTextEl.style.textTransform = 'capitalize';

  if (cfg.outlineWidth > 0) {
    const scaledOutline = Math.max(1, Math.round((cfg.outlineWidth || 4) * previewScale));
    targetTextEl.style.webkitTextStroke = `${scaledOutline}px ${cfg.outlineColor || '#000000'}`;
  } else {
    targetTextEl.style.webkitTextStroke = 'none';
  }

  if (cfg.shadow) {
    targetTextEl.style.textShadow = '0 2px 5px rgba(0,0,0,0.85)';
  } else {
    targetTextEl.style.textShadow = 'none';
  }

  if (cfg.bg === 'semi_black') {
    titleEl.style.background = 'rgba(0, 0, 0, 0.7)';
  } else if (cfg.bg === 'solid_black') {
    titleEl.style.background = '#000000';
  } else if (cfg.bg === 'crimson') {
    titleEl.style.background = 'rgba(220, 38, 38, 0.85)';
  } else if (cfg.bg === 'yellow') {
    titleEl.style.background = '#FFE600';
    targetTextEl.style.color = '#000000';
  } else {
    titleEl.style.background = 'transparent';
  }

  const x = (cfg.pos_x_percent !== undefined) ? cfg.pos_x_percent : 0.5;
  const y = (cfg.pos_y_percent !== undefined) ? cfg.pos_y_percent : 0.12;
  titleEl.style.left = `${(x * 100).toFixed(2)}%`;
  titleEl.style.top = `${(y * 100).toFixed(2)}%`;
  titleEl.style.transform = 'translate(-50%, -50%)';
}

function applyFeaturedTemplate(tplId) {
  deckState.selectedTemplateId = tplId;
  const presets = {
    tpl_default: {
      sub: { font: 'Poppins', size: 42, case: 'bold', color: '#FFE600', highlightColor: '#FFFFFF', outlineColor: '#000000', outlineWidth: 6, shadow: true, bg: 'none', pos: 'bottom-center' },
      title: { enabled: true, color: '#FFFFFF', font: 'Poppins', size: 24, bg: 'transparent', shadow: '0 2px 4px #000', stroke: 'none' },
      layout: 'fit',
      bg: 'blur'
    },
    tpl_modern: {
      sub: { font: 'Inter', size: 36, case: 'normal', color: '#FFFFFF', highlightColor: '#38BDF8', outlineColor: '#0F172A', outlineWidth: 2, shadow: false, bg: 'semi_black', pos: 'bottom-center' },
      title: { enabled: true, color: '#FFFFFF', font: 'Inter', size: 22, bg: 'rgba(0,0,0,0.65)', shadow: 'none', stroke: 'none' },
      layout: 'fill',
      bg: 'solid'
    },
    tpl_bouncy: {
      sub: { font: 'Arial Black', size: 44, case: 'bold', color: '#10D89A', highlightColor: '#FFFFFF', outlineColor: '#000000', outlineWidth: 6, shadow: true, bg: 'none', pos: 'center-center' },
      title: { enabled: true, color: '#10D89A', font: 'Arial Black', size: 24, bg: 'transparent', shadow: '0 0 10px rgba(16,216,154,0.7), 0 2px 4px #000', stroke: 'none' },
      layout: 'fit',
      bg: 'blur'
    },
    tpl_mrbeast: {
      sub: { font: 'Impact', size: 48, case: 'bold', color: '#FFDE00', highlightColor: '#FF2A2A', outlineColor: '#000000', outlineWidth: 8, shadow: true, bg: 'none', pos: 'center-center' },
      title: { enabled: true, color: '#FFDE00', font: 'Impact', size: 26, bg: 'transparent', shadow: '0 3px 6px #000', stroke: '1.5px #000' },
      layout: 'fit',
      bg: 'blur'
    },
    tpl_business: {
      sub: { font: 'Poppins', size: 38, case: 'bold', color: '#F8FAFC', highlightColor: '#FFDF73', outlineColor: '#1E293B', outlineWidth: 3, shadow: false, bg: 'none', pos: 'bottom-center' },
      title: { enabled: true, color: '#FFDF73', font: 'Poppins', size: 22, bg: 'transparent', shadow: '0 2px 6px rgba(0,0,0,0.8)', stroke: 'none' },
      layout: 'fill',
      bg: 'gradient'
    },
    tpl_anime: {
      sub: { font: 'Trebuchet MS', size: 42, case: 'bold', color: '#00D9FF', highlightColor: '#F43F5E', outlineColor: '#713BFF', outlineWidth: 6, shadow: true, bg: 'none', pos: 'bottom-center' },
      title: { enabled: true, color: '#00D9FF', font: 'Trebuchet MS', size: 24, bg: 'transparent', shadow: '0 0 10px rgba(113,59,255,0.8)', stroke: 'none' },
      layout: 'fit',
      bg: 'blur'
    }
  };

  const chosen = presets[tplId] || presets.tpl_default;
  Object.assign(deckState.subCustom, chosen.sub);
  Object.assign(deckState.headlineCustom, chosen.title);

  // Sync inputs for both Subtitles and Headline
  const fontEl = document.getElementById('sub-custom-font');
  if (fontEl) fontEl.value = chosen.sub.font;
  const sizeEl = document.getElementById('sub-custom-size');
  if (sizeEl) sizeEl.value = chosen.sub.size;
  const caseEl = document.getElementById('sub-custom-case');
  if (caseEl) caseEl.value = chosen.sub.case;
  const colorEl = document.getElementById('sub-custom-color');
  const colorPicker = document.getElementById('sub-custom-color-picker');
  if (colorEl) colorEl.value = chosen.sub.color;
  if (colorPicker) colorPicker.value = chosen.sub.color;

  const headFontEl = document.getElementById('headline-custom-font');
  if (headFontEl && chosen.title.font) headFontEl.value = chosen.title.font;
  const headSizeEl = document.getElementById('headline-custom-size');
  if (headSizeEl && chosen.title.size) headSizeEl.value = chosen.title.size;
  const headColorEl = document.getElementById('headline-custom-color');
  const headColorPicker = document.getElementById('headline-custom-color-picker');
  if (headColorEl && chosen.title.color) headColorEl.value = chosen.title.color;
  if (headColorPicker && chosen.title.color) headColorPicker.value = chosen.title.color;
  const outColorEl = document.getElementById('sub-custom-outline-color');
  const outColorPicker = document.getElementById('sub-custom-outline-picker');
  if (outColorEl) outColorEl.value = chosen.sub.outlineColor;
  if (outColorPicker) outColorPicker.value = chosen.sub.outlineColor;
  const outWEl = document.getElementById('sub-custom-outline-width');
  if (outWEl) outWEl.value = chosen.sub.outlineWidth;
  const shadowEl = document.getElementById('sub-custom-shadow');
  if (shadowEl) shadowEl.checked = chosen.sub.shadow;
  const bgEl = document.getElementById('sub-custom-bg');
  if (bgEl) bgEl.value = chosen.sub.bg;

  // Apply layout & background
  const player = document.getElementById('preview-portrait-player');
  const container = document.getElementById('preview-portrait-container');
  if (player && chosen.layout) {
    const isFit = (chosen.layout === 'fit');
    player.style.objectFit = isFit ? 'contain' : 'cover';
    if (container) container.classList.toggle('fit-screen', isFit);
  }

  const prevViewport = document.querySelector('.preview-portrait-viewport');
  if (prevViewport && chosen.bg) {
    if (chosen.bg === 'blur') prevViewport.style.background = 'radial-gradient(circle, #1E293B, #0B1120)';
    else if (chosen.bg === 'solid') prevViewport.style.background = '#111827';
    else if (chosen.bg === 'gradient') prevViewport.style.background = 'linear-gradient(135deg, #713BFF, #00D9FF)';
    else prevViewport.style.background = '#000000';
  }

  updateDeckLiveSubtitlePreview();
  updateDeckLiveTitlePreview();
}

function applyDeckCaptionPreset(presetKey) {
  const p = (state.presets && state.presets[presetKey]) ? state.presets[presetKey] : BUILTIN_CAPTION_PRESETS[presetKey];
  if (!p) return;
  deckState.subCustom.font = (p.font_family || 'Arial').split(',')[0].replace(/['"]/g, '').trim();
  deckState.subCustom.size = p.font_size || 40;
  deckState.subCustom.color = p.primary_color || '#FFFFFF';
  deckState.subCustom.outlineColor = p.stroke_color || '#000000';
  deckState.subCustom.outlineWidth = p.stroke_width ?? 5;
  deckState.subCustom.shadow = !!p.shadow;
  deckState.subCustom.bg = p.background_box ? 'semi_black' : 'none';

  const fontEl = document.getElementById('sub-custom-font');
  if (fontEl) fontEl.value = deckState.subCustom.font;
  const sizeEl = document.getElementById('sub-custom-size');
  if (sizeEl) sizeEl.value = deckState.subCustom.size;
  const colorEl = document.getElementById('sub-custom-color');
  const colorPicker = document.getElementById('sub-custom-color-picker');
  if (colorEl) colorEl.value = deckState.subCustom.color;
  if (colorPicker) colorPicker.value = deckState.subCustom.color;
  const outColorEl = document.getElementById('sub-custom-outline-color');
  const outColorPicker = document.getElementById('sub-custom-outline-picker');
  if (outColorEl) outColorEl.value = deckState.subCustom.outlineColor;
  if (outColorPicker) outColorPicker.value = deckState.subCustom.outlineColor;
  const outWEl = document.getElementById('sub-custom-outline-width');
  if (outWEl) outWEl.value = deckState.subCustom.outlineWidth;
  const shadowEl = document.getElementById('sub-custom-shadow');
  if (shadowEl) shadowEl.checked = deckState.subCustom.shadow;

  updateDeckLiveSubtitlePreview();
}

function setupSubtitleCustomizerInputs() {
  const fontEl = document.getElementById('sub-custom-font');
  const sizeEl = document.getElementById('sub-custom-size');
  const caseEl = document.getElementById('sub-custom-case');
  const colorEl = document.getElementById('sub-custom-color');
  const colorPicker = document.getElementById('sub-custom-color-picker');
  const outColorEl = document.getElementById('sub-custom-outline-color');
  const outColorPicker = document.getElementById('sub-custom-outline-picker');
  const outWEl = document.getElementById('sub-custom-outline-width');
  const bgEl = document.getElementById('sub-custom-bg');
  const shadowEl = document.getElementById('sub-custom-shadow');

  if (fontEl) fontEl.addEventListener('change', (e) => { deckState.subCustom.font = e.target.value; updateDeckLiveSubtitlePreview(); });
  if (sizeEl) sizeEl.addEventListener('input', (e) => { deckState.subCustom.size = parseInt(e.target.value, 10) || 40; updateDeckLiveSubtitlePreview(); });
  if (caseEl) caseEl.addEventListener('change', (e) => { deckState.subCustom.case = e.target.value; updateDeckLiveSubtitlePreview(); });

  if (colorPicker && colorEl) {
    colorPicker.addEventListener('input', (e) => { colorEl.value = e.target.value; deckState.subCustom.color = e.target.value; updateDeckLiveSubtitlePreview(); });
    colorEl.addEventListener('input', (e) => { colorPicker.value = e.target.value; deckState.subCustom.color = e.target.value; updateDeckLiveSubtitlePreview(); });
  }

  if (outColorPicker && outColorEl) {
    outColorPicker.addEventListener('input', (e) => { outColorEl.value = e.target.value; deckState.subCustom.outlineColor = e.target.value; updateDeckLiveSubtitlePreview(); });
    outColorEl.addEventListener('input', (e) => { outColorPicker.value = e.target.value; deckState.subCustom.outlineColor = e.target.value; updateDeckLiveSubtitlePreview(); });
  }

  if (outWEl) outWEl.addEventListener('input', (e) => { deckState.subCustom.outlineWidth = parseInt(e.target.value, 10) || 0; updateDeckLiveSubtitlePreview(); });
  if (bgEl) bgEl.addEventListener('change', (e) => { deckState.subCustom.bg = e.target.value; updateDeckLiveSubtitlePreview(); });
  if (shadowEl) shadowEl.addEventListener('change', (e) => { deckState.subCustom.shadow = e.target.checked; updateDeckLiveSubtitlePreview(); });

  // 3x3 Position Grid - Wire both .pos-dot-btn and .pos-grid-cell
  const posMap = {
    tl: 'top-left',
    tc: 'top-center',
    tr: 'top-right',
    ml: 'middle-left',
    mc: 'middle-center',
    mr: 'middle-right',
    bl: 'bottom-left',
    bc: 'bottom-center',
    br: 'bottom-right'
  };

  document.querySelectorAll('#sub-custom-pos-grid .pos-dot-btn, #sub-custom-pos-grid .pos-grid-cell').forEach(dot => {
    dot.addEventListener('click', () => {
      document.querySelectorAll('#sub-custom-pos-grid .pos-dot-btn, #sub-custom-pos-grid .pos-grid-cell').forEach(d => {
        d.classList.remove('selected', 'active');
      });
      dot.classList.add('selected', 'active');
      const rawPos = dot.getAttribute('data-pos') || 'bc';
      deckState.subCustom.pos = posMap[rawPos] || rawPos;
      updateDeckLiveSubtitlePreview();
    });
  });

  // Setup Tabs, Headline Controls & Mouse Drag/Resize
  setupCustomizeTabs();
  setupHeadlineCustomControls();
  setupDeckPreviewDragAndResize();

  updateDeckLiveSubtitlePreview();
  updateDeckLiveTitlePreview();
}

function setupCustomizeTabs() {
  const tabSub = document.getElementById('tab-btn-subtitles');
  const tabHead = document.getElementById('tab-btn-headline');
  const paneSub = document.getElementById('pane-custom-subtitles');
  const paneHead = document.getElementById('pane-custom-headline');

  if (tabSub && tabHead && paneSub && paneHead) {
    tabSub.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      tabSub.classList.add('active');
      tabHead.classList.remove('active');
      paneSub.style.display = 'block';
      paneHead.style.display = 'none';
    });

    tabHead.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      tabHead.classList.add('active');
      tabSub.classList.remove('active');
      paneHead.style.display = 'block';
      paneSub.style.display = 'none';
    });
  }
}

function setupHeadlineCustomControls() {
  const fontEl = document.getElementById('headline-custom-font');
  const sizeEl = document.getElementById('headline-custom-size');
  const caseEl = document.getElementById('headline-custom-case');
  const colorPicker = document.getElementById('headline-custom-color-picker');
  const colorEl = document.getElementById('headline-custom-color');
  const outColorPicker = document.getElementById('headline-custom-outline-picker');
  const outColorEl = document.getElementById('headline-custom-outline-color');
  const outWEl = document.getElementById('headline-custom-outline-width');
  const bgEl = document.getElementById('headline-custom-bg');
  const shadowEl = document.getElementById('headline-custom-shadow');
  const toggleEl = document.getElementById('deck-toggle-title-hook');
  const textInputEl = document.getElementById('deck-input-title-hook');

  if (fontEl) fontEl.addEventListener('change', (e) => { deckState.headlineCustom.font = e.target.value; updateDeckLiveTitlePreview(); });
  if (sizeEl) sizeEl.addEventListener('input', (e) => { deckState.headlineCustom.size = parseInt(e.target.value, 10) || 36; updateDeckLiveTitlePreview(); });
  if (caseEl) caseEl.addEventListener('change', (e) => { deckState.headlineCustom.case = e.target.value; updateDeckLiveTitlePreview(); });

  if (colorPicker && colorEl) {
    colorPicker.addEventListener('input', (e) => { colorEl.value = e.target.value; deckState.headlineCustom.color = e.target.value; updateDeckLiveTitlePreview(); });
    colorEl.addEventListener('input', (e) => { colorPicker.value = e.target.value; deckState.headlineCustom.color = e.target.value; updateDeckLiveTitlePreview(); });
  }

  if (outColorPicker && outColorEl) {
    outColorPicker.addEventListener('input', (e) => { outColorEl.value = e.target.value; deckState.headlineCustom.outlineColor = e.target.value; updateDeckLiveTitlePreview(); });
    outColorEl.addEventListener('input', (e) => { outColorPicker.value = e.target.value; deckState.headlineCustom.outlineColor = e.target.value; updateDeckLiveTitlePreview(); });
  }

  if (outWEl) outWEl.addEventListener('input', (e) => { deckState.headlineCustom.outlineWidth = parseInt(e.target.value, 10) || 0; updateDeckLiveTitlePreview(); });
  if (bgEl) bgEl.addEventListener('change', (e) => { deckState.headlineCustom.bg = e.target.value; updateDeckLiveTitlePreview(); });
  if (shadowEl) shadowEl.addEventListener('change', (e) => { deckState.headlineCustom.shadow = e.target.checked; updateDeckLiveTitlePreview(); });

  if (toggleEl) {
    toggleEl.addEventListener('change', (e) => {
      deckState.headlineCustom.enabled = e.target.checked;
      updateDeckLiveTitlePreview();
    });
  }

  if (textInputEl) {
    textInputEl.addEventListener('input', (e) => {
      deckState.headlineCustom.text = e.target.value.trim() || 'YOUR HEADLINE GOES HERE';
      updateDeckLiveTitlePreview();
    });
  }

  // 3x3 Headline Position Grid
  const headPosMap = {
    tl: { x: 0.25, y: 0.12, name: 'top-left' },
    tc: { x: 0.50, y: 0.12, name: 'top-center' },
    tr: { x: 0.75, y: 0.12, name: 'top-right' },
    ml: { x: 0.25, y: 0.50, name: 'middle-left' },
    mc: { x: 0.50, y: 0.50, name: 'middle-center' },
    mr: { x: 0.75, y: 0.50, name: 'middle-right' },
    bl: { x: 0.25, y: 0.82, name: 'bottom-left' },
    bc: { x: 0.50, y: 0.82, name: 'bottom-center' },
    br: { x: 0.75, y: 0.82, name: 'bottom-right' }
  };

  document.querySelectorAll('#headline-custom-pos-grid .pos-dot-btn').forEach(dot => {
    dot.addEventListener('click', () => {
      document.querySelectorAll('#headline-custom-pos-grid .pos-dot-btn').forEach(d => d.classList.remove('selected', 'active'));
      dot.classList.add('selected', 'active');
      const rawPos = dot.getAttribute('data-pos') || 'tc';
      const m = headPosMap[rawPos] || headPosMap.tc;
      deckState.headlineCustom.pos_x_percent = m.x;
      deckState.headlineCustom.pos_y_percent = m.y;
      deckState.headlineCustom.pos = m.name;
      updateDeckLiveTitlePreview();
    });
  });
}

function setupDeckPreviewDragAndResize() {
  const container = document.getElementById('preview-portrait-container');
  const subEl = document.getElementById('preview-deck-subtitle-text');
  const subHandle = document.getElementById('preview-sub-resize-handle');
  const titleEl = document.getElementById('preview-deck-title-text');
  const titleHandle = document.getElementById('preview-title-resize-handle');

  if (!container) return;

  let activeDrag = null; // { type: 'sub' | 'title', offsetX, offsetY }
  let activeResize = null; // { type: 'sub' | 'title', startMouseX, startMouseY, startSize }

  // 1. Subtitle Drag & Resize
  if (subEl) {
    subEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('#preview-sub-resize-handle')) return;
      e.preventDefault();
      e.stopPropagation();

      const elRect = subEl.getBoundingClientRect();
      const elCenterX = elRect.left + elRect.width / 2;
      const elCenterY = elRect.top + elRect.height / 2;

      activeDrag = {
        type: 'sub',
        offsetX: e.clientX - elCenterX,
        offsetY: e.clientY - elCenterY
      };
      subEl.classList.add('is-dragging');
    });

    subEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      deckState.subCustom.pos_x_percent = 0.5;
      deckState.subCustom.pos_y_percent = 0.82;
      deckState.subCustom.pos = 'bottom-center';
      updateDeckLiveSubtitlePreview();
      showToast('Subtitle position reset', 'info', 1200);
    });
  }

  if (subHandle) {
    subHandle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      activeResize = {
        type: 'sub',
        startMouseX: e.clientX,
        startMouseY: e.clientY,
        startSize: deckState.subCustom.size || 42
      };
      if (subEl) subEl.classList.add('is-resizing');
    });
  }

  // 2. Headline Drag & Resize
  if (titleEl) {
    titleEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('#preview-title-resize-handle')) return;
      e.preventDefault();
      e.stopPropagation();

      const elRect = titleEl.getBoundingClientRect();
      const elCenterX = elRect.left + elRect.width / 2;
      const elCenterY = elRect.top + elRect.height / 2;

      activeDrag = {
        type: 'title',
        offsetX: e.clientX - elCenterX,
        offsetY: e.clientY - elCenterY
      };
      titleEl.classList.add('is-dragging');
    });

    titleEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      deckState.headlineCustom.pos_x_percent = 0.5;
      deckState.headlineCustom.pos_y_percent = 0.12;
      deckState.headlineCustom.pos = 'top-center';
      updateDeckLiveTitlePreview();
      showToast('Title position reset', 'info', 1200);
    });
  }

  if (titleHandle) {
    titleHandle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      activeResize = {
        type: 'title',
        startMouseX: e.clientX,
        startMouseY: e.clientY,
        startSize: deckState.headlineCustom.size || 36
      };
      if (titleEl) titleEl.classList.add('is-resizing');
    });
  }

  // 3. Global Mouse Move for Drag & Resize
  window.addEventListener('mousemove', (e) => {
    if (activeDrag) {
      e.preventDefault();
      const cRect = container.getBoundingClientRect();
      if (!cRect || cRect.width === 0 || cRect.height === 0) return;

      const targetCenterX = (e.clientX - activeDrag.offsetX) - cRect.left;
      const targetCenterY = (e.clientY - activeDrag.offsetY) - cRect.top;

      const minX = cRect.width * 0.05;
      const maxX = cRect.width * 0.95;
      const minY = cRect.height * 0.05;
      const maxY = cRect.height * 0.95;

      const clampedX = Math.max(minX, Math.min(maxX, targetCenterX));
      const clampedY = Math.max(minY, Math.min(maxY, targetCenterY));

      const pctX = clampedX / cRect.width;
      const pctY = clampedY / cRect.height;

      if (activeDrag.type === 'sub') {
        deckState.subCustom.pos_x_percent = pctX;
        deckState.subCustom.pos_y_percent = pctY;
        updateDeckLiveSubtitlePreview();
        if (state.currentProject?.settings?.subtitle_style) {
          state.currentProject.settings.subtitle_style.pos_x_percent = pctX;
          state.currentProject.settings.subtitle_style.pos_y_percent = pctY;
        }
      } else if (activeDrag.type === 'title') {
        deckState.headlineCustom.pos_x_percent = pctX;
        deckState.headlineCustom.pos_y_percent = pctY;
        updateDeckLiveTitlePreview();
      }
      return;
    }

    if (activeResize) {
      e.preventDefault();
      const delta = ((e.clientX - activeResize.startMouseX) + (e.clientY - activeResize.startMouseY)) / 2;
      const newSize = Math.max(12, Math.min(96, Math.round(activeResize.startSize + delta * 0.4)));

      if (activeResize.type === 'sub') {
        deckState.subCustom.size = newSize;
        const sizeInput = document.getElementById('sub-custom-size');
        if (sizeInput) sizeInput.value = newSize;
        updateDeckLiveSubtitlePreview();
      } else if (activeResize.type === 'title') {
        deckState.headlineCustom.size = newSize;
        const sizeInput = document.getElementById('headline-custom-size');
        if (sizeInput) sizeInput.value = newSize;
        updateDeckLiveTitlePreview();
      }
      return;
    }
  });

  // 4. Global Mouse Up
  window.addEventListener('mouseup', () => {
    if (activeDrag) {
      if (activeDrag.type === 'sub' && subEl) subEl.classList.remove('is-dragging');
      if (activeDrag.type === 'title' && titleEl) titleEl.classList.remove('is-dragging');
      activeDrag = null;
      debouncedSaveProject();
    }
    if (activeResize) {
      if (activeResize.type === 'sub' && subEl) subEl.classList.remove('is-resizing');
      if (activeResize.type === 'title' && titleEl) titleEl.classList.remove('is-resizing');
      activeResize = null;
      debouncedSaveProject();
    }
  });
}

function updateDeckLiveSubtitlePreview() {
  const subEl = document.getElementById('preview-deck-subtitle-text');
  const innerEl = document.getElementById('preview-deck-subtitle-inner');
  if (!subEl) return;
  const cfg = deckState.subCustom;

  const targetTextEl = innerEl || subEl;
  targetTextEl.style.fontFamily = cssFontStack(cfg.font || 'Arial');
  const previewScale = 1.0;
  targetTextEl.style.fontSize = Math.max(13, Math.round((cfg.size || 42) * previewScale)) + 'px';
  targetTextEl.style.color = cfg.color || '#FFE600';

  if (cfg.case === 'uppercase') targetTextEl.style.textTransform = 'uppercase';
  else if (cfg.case === 'normal') targetTextEl.style.textTransform = 'none';
  else targetTextEl.style.textTransform = 'capitalize';

  if (cfg.outlineWidth > 0) {
    const scaledOutline = Math.max(1, Math.round((cfg.outlineWidth || 6) * previewScale));
    targetTextEl.style.webkitTextStroke = `${scaledOutline}px ${cfg.outlineColor || '#000'}`;
  } else {
    targetTextEl.style.webkitTextStroke = 'none';
  }

  if (cfg.shadow) {
    targetTextEl.style.textShadow = '0 2px 5px rgba(0,0,0,0.85)';
  } else {
    targetTextEl.style.textShadow = 'none';
  }

  if (cfg.bg === 'semi_black' || cfg.bg === 'boxed') {
    subEl.style.background = 'rgba(0, 0, 0, 0.75)';
  } else if (cfg.bg === 'solid_black') {
    subEl.style.background = '#000000';
  } else if (cfg.bg === 'blur' || cfg.bg === 'highlight') {
    subEl.style.background = 'rgba(15, 23, 42, 0.75)';
    subEl.style.backdropFilter = 'blur(4px)';
  } else {
    subEl.style.background = 'transparent';
    subEl.style.backdropFilter = 'none';
  }

  const x = (cfg.pos_x_percent !== undefined) ? cfg.pos_x_percent : 0.5;
  const y = (cfg.pos_y_percent !== undefined) ? cfg.pos_y_percent : 0.82;
  subEl.style.left = `${(x * 100).toFixed(2)}%`;
  subEl.style.top = `${(y * 100).toFixed(2)}%`;
  subEl.style.bottom = 'auto';
  subEl.style.right = 'auto';
  subEl.style.transform = 'translate(-50%, -50%)';
}

function updateDeckPreviewSubtitles(curSec) {
  const subEl = document.getElementById('preview-deck-subtitle-text');
  const innerEl = document.getElementById('preview-deck-subtitle-inner');
  if (!innerEl) return;
  const curMs = Math.round(curSec * 1000);

  if (state.currentTranscript && state.currentTranscript.segments && state.currentTranscript.segments.length > 0) {
    const seg = findSegmentAtTime(curMs);
    if (seg) {
      if (subEl) subEl.style.display = 'inline-flex';
      if (seg.words && seg.words.length > 0) {
        const chunks = chunkWords2to3(seg.words);
        let targetChunk = null;
        for (const chunk of chunks) {
          const cStart = chunk[0].start_ms;
          const cEnd = chunk[chunk.length - 1].end_ms + 250;
          if (curMs >= cStart && curMs <= cEnd) {
            targetChunk = chunk;
            break;
          }
        }
        if (targetChunk) {
          const fragment = document.createDocumentFragment();
          targetChunk.forEach((word, index) => {
            if (index > 0) fragment.appendChild(document.createTextNode(' '));
            const wordNode = document.createElement('span');
            const isActive = curMs >= word.start_ms && curMs <= word.end_ms;
            wordNode.textContent = word.word || '';
            if (isActive) {
              wordNode.style.color = 'var(--sub-active-color, #FFE600)';
              wordNode.style.fontWeight = '800';
            }
            fragment.appendChild(wordNode);
          });
          innerEl.replaceChildren(fragment);
          return;
        }
      }
      if (seg.text) {
        const words = seg.text.trim().split(/\s+/).slice(0, 4);
        innerEl.textContent = words.join(' ');
        return;
      }
    } else {
      innerEl.textContent = '•••';
      innerEl.style.opacity = '0.25';
      return;
    }
  }

  if (subEl) subEl.style.display = 'inline-flex';
  innerEl.style.opacity = '';
  innerEl.textContent = 'Your subtitle here';
}
window.updateDeckPreviewSubtitles = updateDeckPreviewSubtitles;

function setupDeckPreviewTransport() {
  const player = document.getElementById('preview-portrait-player');
  const btnPlay = document.getElementById('btn-deck1-play');
  const seekBar = document.getElementById('deck1-seek-bar');
  const timecode = document.getElementById('deck1-timecode');
  const btnFit = document.getElementById('btn-deck1-fit-screen');

  if (!player) return;

  if (btnPlay) {
    btnPlay.addEventListener('click', () => {
      if (player.paused) {
        player.play().catch(() => {});
        btnPlay.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>';
      } else {
        player.pause();
        btnPlay.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>';
      }
    });
  }

  player.addEventListener('timeupdate', () => {
    if (player.duration && seekBar) {
      seekBar.value = (player.currentTime / player.duration) * 100;
      if (timecode) timecode.textContent = `${formatTime(player.currentTime)} / ${formatTime(player.duration)}`;
    }
    updateDeckPreviewSubtitles(player.currentTime);
  });

  if (seekBar) {
    seekBar.addEventListener('input', (e) => {
      if (player.duration) {
        player.currentTime = (parseFloat(e.target.value) / 100) * player.duration;
        updateDeckPreviewSubtitles(player.currentTime);
      }
    });
    seekBar.addEventListener('change', (e) => {
      if (player.duration) {
        updateDeckPreviewSubtitles(player.currentTime);
      }
    });
  }

  if (btnFit) {
    btnFit.addEventListener('click', () => {
      const container = document.getElementById('preview-portrait-container');
      const isFit = container ? container.classList.toggle('fit-screen') : (player.style.objectFit === 'contain');
      player.style.objectFit = isFit ? 'contain' : 'cover';
      btnFit.classList.toggle('active', isFit);
      showToast(isFit ? 'Framing: Fit to Screen (Letterbox)' : 'Framing: Zoom & Fill', 'info', 1200);
    });
  }
}

// ==================== TEMPLATES PERSISTENCE & MODAL ====================

function applyCustomTemplate(tpl) {
  if (!tpl) return;
  deckState.selectedTemplateId = tpl.template_id;

  // 1. Sync & Apply Subtitle Style
  if (tpl.subtitle_style) {
    Object.assign(deckState.subCustom, tpl.subtitle_style);

    const fontEl = document.getElementById('sub-custom-font');
    if (fontEl && tpl.subtitle_style.font) fontEl.value = tpl.subtitle_style.font;
    const sizeEl = document.getElementById('sub-custom-size');
    if (sizeEl && tpl.subtitle_style.size) sizeEl.value = tpl.subtitle_style.size;
    const caseEl = document.getElementById('sub-custom-case');
    if (caseEl && tpl.subtitle_style.case) caseEl.value = tpl.subtitle_style.case;
    const colorEl = document.getElementById('sub-custom-color');
    const colorPicker = document.getElementById('sub-custom-color-picker');
    if (colorEl && tpl.subtitle_style.color) colorEl.value = tpl.subtitle_style.color;
    if (colorPicker && tpl.subtitle_style.color) colorPicker.value = tpl.subtitle_style.color;
    const outWEl = document.getElementById('sub-custom-out-width');
    if (outWEl && tpl.subtitle_style.outlineWidth != null) outWEl.value = tpl.subtitle_style.outlineWidth;
    const bgEl = document.getElementById('sub-custom-bg');
    if (bgEl && tpl.subtitle_style.bg) bgEl.value = tpl.subtitle_style.bg;

    updateDeckLiveSubtitlePreview();
  }

  // 2. Apply Framing Layout (Fill vs Fit)
  if (tpl.layout) {
    const player = document.getElementById('preview-portrait-player');
    const container = document.getElementById('preview-portrait-container');
    const isFit = (tpl.layout === 'fit');
    if (player) player.style.objectFit = isFit ? 'contain' : 'cover';
    if (container) container.classList.toggle('fit-screen', isFit);
    const btnFit = document.getElementById('btn-deck-fit-screen');
    if (btnFit) btnFit.classList.toggle('active', isFit);
  }

  // 3. Apply Background Mode
  const prevViewport = document.querySelector('.preview-portrait-viewport');
  if (prevViewport && tpl.background_type) {
    if (tpl.background_type === 'blur') prevViewport.style.background = 'radial-gradient(circle, #1E293B, #0B1120)';
    else if (tpl.background_type === 'solid') prevViewport.style.background = '#111827';
    else if (tpl.background_type === 'gradient') prevViewport.style.background = 'linear-gradient(135deg, #713BFF, #00D9FF)';
    else prevViewport.style.background = '#000000';
  }

  // 4. Apply Headline overlay if enabled
  const titleToggle = document.getElementById('check-enable-onscreen-title');
  const titleOverlay = document.getElementById('onscreen-title-overlay');
  if (tpl.headline_enabled && tpl.headline_style) {
    if (titleToggle) titleToggle.checked = true;
    if (titleOverlay) {
      titleOverlay.style.display = 'block';
      if (tpl.headline_style.color) titleOverlay.style.color = tpl.headline_style.color;
      if (tpl.headline_style.background) titleOverlay.style.background = tpl.headline_style.background;
    }
  }

  showToast(`Applied custom template "${tpl.name}"`, 'success', 1500);
}

async function loadAndRenderCustomTemplates() {
  const container = document.getElementById('tpl-saved-cards-track');
  if (!container) return;

  try {
    const res = await window.api.listCustomTemplates();
    const templates = (res && res.templates) ? res.templates : [];
    deckState.customTemplates = templates;

    container.innerHTML = `
      <div class="create-new-template-box" id="btn-create-template-empty" title="Create a new custom styling template">
        <span class="plus-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></span>
        <span style="font-size: 12px; font-weight: 600;">Create new</span>
      </div>
    `;

    // Re-bind create button
    const btnCreate = document.getElementById('btn-create-template-empty');
    if (btnCreate) {
      btnCreate.addEventListener('click', openTemplateModal);
    }

    templates.forEach(tpl => {
      const card = document.createElement('div');
      card.className = `template-card-item ${tpl.template_id === deckState.selectedTemplateId ? 'selected' : ''}`;
      card.dataset.customId = tpl.template_id;

      let bgStyle = 'background: #0E1628;';
      if (tpl.background_type === 'blur') bgStyle = 'background: radial-gradient(circle, #1E293B, #0B1120);';
      else if (tpl.background_type === 'solid') bgStyle = 'background: #111827;';
      else if (tpl.background_type === 'gradient') bgStyle = 'background: linear-gradient(135deg, #713BFF, #00D9FF);';

      card.innerHTML = `
        <div class="tpl-check-badge"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
        <div class="template-card-thumb-bg" style="${bgStyle} display: flex; align-items: center; justify-content: center; position: relative;">
          ${tpl.logo_path ? `<img src="${tpl.logo_path}" style="max-height: 24px; max-width: 60px; object-fit: contain; margin-bottom: 8px;">` : ''}
        </div>
        <span class="template-card-subtitle-overlay" style="color: ${tpl.subtitle_style?.color || '#FFD700'}; font-weight: 800;">${escapeHtml(tpl.name.toUpperCase())}</span>
        <div class="template-card-label-bar" style="display: flex; justify-content: space-between; align-items: center; padding: 4px 8px;">
          <span>${escapeHtml(tpl.name)}</span>
          <button type="button" class="btn-delete-template" data-tpl-id="${tpl.template_id}" title="Delete template" style="background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 14px; padding: 0 4px;">✕</button>
        </div>
      `;

      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-delete-template')) return;
        document.querySelectorAll('#tpl-featured-track .template-card-item, #tpl-saved-cards-track .template-card-item').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        applyCustomTemplate(tpl);
      });

      const delBtn = card.querySelector('.btn-delete-template');
      if (delBtn) {
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          try {
            await window.api.deleteCustomTemplate(tpl.template_id);
            showToast(`Deleted template "${tpl.name}"`, 'info');
            loadAndRenderCustomTemplates();
          } catch (err) {
            showToast(`Could not delete template: ${err.message}`, 'error');
          }
        });
      }

      container.appendChild(card);
    });
  } catch (err) {
    console.warn('Could not list custom templates:', err);
    // Even if fetching fails, guarantee "+ Create new" button is interactive
    const btnCreate = document.getElementById('btn-create-template-empty');
    if (btnCreate) {
      btnCreate.addEventListener('click', openTemplateModal);
    }
  }
}

function openTemplateModal() {
  const modal = document.getElementById('template-modal');
  if (!modal) return;
  modal.style.display = 'flex';

  // Clear name input for fresh entry
  const nameInput = document.getElementById('tpl-input-name');
  const charCount = document.getElementById('tpl-char-count');
  if (nameInput) nameInput.value = '';
  if (charCount) charCount.textContent = '0/50';

  // Mirror video in modal preview
  const tplPlayer = document.getElementById('tpl-preview-player');
  if (tplPlayer) {
    const srcUrl = (videoPlayer && videoPlayer.src) ? videoPlayer.src : (state.currentVideoPath ? toLocalVideoUrl(state.currentVideoPath) : '');
    if (srcUrl) {
      tplPlayer.src = srcUrl;
      tplPlayer.play().catch(() => {});
    }
  }
}

function closeTemplateModal() {
  const modal = document.getElementById('template-modal');
  if (modal) modal.style.display = 'none';
  const tplPlayer = document.getElementById('tpl-preview-player');
  if (tplPlayer) tplPlayer.pause();
}

function setupTemplateModal() {
  const modal = document.getElementById('template-modal');
  if (!modal) return;

  // Immediate binding for the "+ Create new" button in the static HTML
  const initialBtnCreate = document.getElementById('btn-create-template-empty');
  if (initialBtnCreate) {
    initialBtnCreate.addEventListener('click', openTemplateModal);
  }

  const nameInput = document.getElementById('tpl-input-name');
  const charCount = document.getElementById('tpl-char-count');
  if (nameInput && charCount) {
    nameInput.addEventListener('input', (e) => {
      charCount.textContent = `${e.target.value.length}/50`;
    });
  }

  // Strict Layout Choices: Fill and Fit
  let currentModalLayout = 'fill';
  const btnFill = document.getElementById('tpl-btn-layout-fill');
  const btnFit = document.getElementById('tpl-btn-layout-fit');
  const tplPlayer = document.getElementById('tpl-preview-player');

  if (btnFill && btnFit) {
    btnFill.addEventListener('click', () => {
      btnFill.classList.add('selected');
      btnFit.classList.remove('selected');
      currentModalLayout = 'fill';
      if (tplPlayer) tplPlayer.style.objectFit = 'cover';
    });
    btnFit.addEventListener('click', () => {
      btnFit.classList.add('selected');
      btnFill.classList.remove('selected');
      currentModalLayout = 'fit';
      if (tplPlayer) tplPlayer.style.objectFit = 'contain';
    });
  }

  // Subtitles Toggle & Presets in Modal
  let currentModalSubPreset = 'tiktok_pop';
  const subToggle = document.getElementById('tpl-toggle-subtitles');
  const subLive = document.getElementById('tpl-live-subtitle-text');
  if (subToggle && subLive) {
    subToggle.addEventListener('change', (e) => {
      subLive.style.display = e.target.checked ? 'block' : 'none';
    });
  }

  // Support both data-preset and data-sub-style on chips
  document.querySelectorAll('#tpl-sub-presets-track .sub-preset-mini-card').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#tpl-sub-presets-track .sub-preset-mini-card').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
      const pKey = chip.getAttribute('data-preset') || chip.getAttribute('data-sub-style') || 'tiktok_pop';
      currentModalSubPreset = pKey;
      const p = BUILTIN_CAPTION_PRESETS[pKey];
      if (p && subLive) {
        subLive.style.color = p.primary_color || p.highlight_color || '#FFE600';
        subLive.style.fontFamily = p.font_family || 'Arial';
        subLive.style.textShadow = p.shadow ? '0 2px 4px #000' : 'none';
        subLive.style.webkitTextStroke = (p.stroke_width > 0) ? `${p.stroke_width}px ${p.stroke_color || '#000'}` : 'none';
        if (pKey === 'boxed_badge') {
          subLive.style.background = '#FFFFFF';
          subLive.style.color = '#000000';
          subLive.style.padding = '4px 10px';
          subLive.style.borderRadius = '4px';
          subLive.style.webkitTextStroke = 'none';
        } else {
          subLive.style.background = 'transparent';
          subLive.style.padding = '0';
        }
      }
    });
  });

  // Headline Toggle & Presets in Modal
  let currentModalHeadlineStyle = 'modern_white';
  const headToggle = document.getElementById('tpl-toggle-headline');
  const headLive = document.getElementById('tpl-live-headline-text');
  if (headToggle && headLive) {
    headToggle.addEventListener('change', (e) => {
      headLive.style.display = e.target.checked ? 'block' : 'none';
    });
  }

  document.querySelectorAll('#tpl-headline-presets-track .sub-preset-mini-card').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#tpl-headline-presets-track .sub-preset-mini-card').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
      const hStyle = chip.getAttribute('data-headline-style') || 'modern_white';
      currentModalHeadlineStyle = hStyle;
      if (headLive) {
        if (hStyle === 'modern_white') {
          headLive.style.color = '#FFFFFF';
          headLive.style.textShadow = '0 2px 4px #000';
          headLive.style.background = 'transparent';
          headLive.style.padding = '0';
        } else if (hStyle === 'bold_yellow') {
          headLive.style.color = '#FFE600';
          headLive.style.textShadow = '0 2px 6px #000';
          headLive.style.background = 'transparent';
          headLive.style.padding = '0';
        } else if (hStyle === 'crimson_glow') {
          headLive.style.color = '#FF2A2A';
          headLive.style.textShadow = '0 0 8px #FF2A2A, 0 2px 4px #000';
          headLive.style.background = 'transparent';
          headLive.style.padding = '0';
        } else if (hStyle === 'boxed_stenciled') {
          headLive.style.color = '#000000';
          headLive.style.background = '#FFFFFF';
          headLive.style.padding = '4px 10px';
          headLive.style.borderRadius = '4px';
          headLive.style.textShadow = 'none';
        }
      }
    });
  });

  // Background Options
  let currentModalBg = 'blur';
  const vp = document.getElementById('tpl-preview-viewport');
  document.querySelectorAll('.bg-options-row .bg-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.bg-options-row .bg-option-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      currentModalBg = btn.getAttribute('data-bg') || 'none';
      if (vp) {
        if (currentModalBg === 'none') vp.style.background = '#000';
        else if (currentModalBg === 'blur') vp.style.background = 'radial-gradient(circle, #1E293B, #0B1120)';
        else if (currentModalBg === 'solid') vp.style.background = '#111827';
        else if (currentModalBg === 'gradient') vp.style.background = 'linear-gradient(135deg, #713BFF, #00D9FF)';
        else if (currentModalBg === 'image') vp.style.background = '#0E1628';
      }
    });
  });

  // Logo upload with image dialog support
  let currentLogoPath = '';
  const btnLogo = document.getElementById('tpl-btn-add-logo');
  if (btnLogo) {
    btnLogo.addEventListener('click', async () => {
      try {
        const file = (window.api && window.api.openImageFile) ? await window.api.openImageFile() : await window.api.openVideoFile();
        if (file) {
          currentLogoPath = file;
          const logoThumb = document.querySelector('.logo-preview-thumb');
          const logoImg = logoThumb ? logoThumb.querySelector('img') : null;
          if (logoImg) logoImg.src = toLocalVideoUrl(file) || file;
          if (logoThumb) logoThumb.style.display = 'flex';
          showToast('Logo attached to template', 'info');
        }
      } catch (e) {
        console.warn('Logo pick error:', e);
      }
    });
  }

  // Close and Cancel buttons (support both btn-close-template-modal and tpl-modal-close)
  const btnClose = document.getElementById('btn-close-template-modal') || document.getElementById('tpl-modal-close');
  const btnCancel = document.getElementById('btn-cancel-template');
  if (btnClose) btnClose.addEventListener('click', closeTemplateModal);
  if (btnCancel) btnCancel.addEventListener('click', closeTemplateModal);

  // Logo removal action
  const btnRemoveLogo = document.querySelector('.btn-remove-logo');
  if (btnRemoveLogo) {
    btnRemoveLogo.addEventListener('click', () => {
      currentLogoPath = '';
      const logoThumb = document.querySelector('.logo-preview-thumb');
      if (logoThumb) logoThumb.style.display = 'none';
      showToast('Logo removed from template', 'info');
    });
  }

  // Template Modal Video Live Preview Transport Controls
  const tplPlayBtn = document.getElementById('btn-tpl-play');
  const tplSeekBar = document.getElementById('tpl-seek-bar');
  const tplTimecode = document.getElementById('tpl-timecode');

  if (tplPlayBtn && tplPlayer) {
    tplPlayBtn.addEventListener('click', () => {
      if (tplPlayer.paused) {
        tplPlayer.play().catch(() => {});
        tplPlayBtn.textContent = '⏸';
      } else {
        tplPlayer.pause();
        tplPlayBtn.textContent = '▶';
      }
    });
  }

  if (tplPlayer) {
    tplPlayer.addEventListener('timeupdate', () => {
      if (tplPlayer.duration && tplSeekBar) {
        tplSeekBar.value = (tplPlayer.currentTime / tplPlayer.duration) * 100;
        if (tplTimecode) {
          tplTimecode.textContent = `${formatTime(tplPlayer.currentTime)} / ${formatTime(tplPlayer.duration)}`;
        }
      }
    });
    tplPlayer.addEventListener('ended', () => {
      if (tplPlayBtn) tplPlayBtn.textContent = '▶';
    });
  }

  if (tplSeekBar && tplPlayer) {
    tplSeekBar.addEventListener('input', (e) => {
      if (tplPlayer.duration) {
        tplPlayer.currentTime = (parseFloat(e.target.value) / 100) * tplPlayer.duration;
      }
    });
  }

  // Save Template Action
  const btnSave = document.getElementById('btn-save-template');
  if (btnSave) {
    btnSave.addEventListener('click', async () => {
      let name = nameInput ? nameInput.value.trim() : '';
      if (!name) {
        const count = (deckState.customTemplates && deckState.customTemplates.length) ? (deckState.customTemplates.length + 1) : 1;
        name = `Custom Template ${count}`;
      }

      const presetToCustomMap = {
        tiktok_pop: { font: 'Arial', size: 42, case: 'bold', color: '#FFE600', outlineColor: '#000000', outlineWidth: 6, shadow: true, bg: 'none' },
        clean_minimal: { font: 'Segoe UI', size: 36, case: 'normal', color: '#FFFFFF', outlineColor: '#000000', outlineWidth: 2, shadow: false, bg: 'none' },
        karaoke_vibrant: { font: 'Arial Black', size: 44, case: 'bold', color: '#00FF66', outlineColor: '#111111', outlineWidth: 4, shadow: true, bg: 'none' },
        pastel_dream: { font: 'Poppins', size: 38, case: 'bold', color: '#c084fc', outlineColor: '#000000', outlineWidth: 4, shadow: true, bg: 'none' },
        crimson_action: { font: 'Impact', size: 44, case: 'bold', color: '#FF2A2A', outlineColor: '#000000', outlineWidth: 6, shadow: true, bg: 'none' },
        golden_luxury: { font: 'Poppins', size: 40, case: 'bold', color: '#FFDF73', outlineColor: '#B45309', outlineWidth: 3, shadow: true, bg: 'none' },
        boxed_badge: { font: 'Arial Black', size: 36, case: 'bold', color: '#000000', outlineColor: '#FFFFFF', outlineWidth: 0, shadow: false, bg: 'solid_black' }
      };

      const selectedSubStyle = presetToCustomMap[currentModalSubPreset] || { ...deckState.subCustom };

      const headlineStyleMap = {
        modern_white: { color: '#FFFFFF', background: 'transparent' },
        bold_yellow: { color: '#FFE600', background: 'transparent' },
        crimson_glow: { color: '#FF2A2A', background: 'transparent' },
        boxed_stenciled: { color: '#000000', background: '#FFFFFF' }
      };

      const newTpl = {
        template_id: `tpl_custom_${Date.now()}`,
        name: name,
        layout: currentModalLayout,
        subtitles_enabled: subToggle ? subToggle.checked : true,
        subtitle_preset: currentModalSubPreset,
        subtitle_style: selectedSubStyle,
        headline_enabled: headToggle ? headToggle.checked : true,
        headline_style: headlineStyleMap[currentModalHeadlineStyle] || { color: '#FFFFFF', background: 'transparent' },
        background_type: currentModalBg,
        logo_path: currentLogoPath
      };

      try {
        btnSave.disabled = true;
        await window.api.saveCustomTemplate(newTpl);
        showToast(`Template "${name}" saved!`, 'success');
        closeTemplateModal();
        if (nameInput) nameInput.value = '';
        if (charCount) charCount.textContent = '0/50';
        await loadAndRenderCustomTemplates();
      } catch (err) {
        showToast(`Error saving template: ${err.message}`, 'error');
      } finally {
        btnSave.disabled = false;
      }
    });
  }
}

// ==================== AI GENERATION PIPELINE & LOADING SCREEN ====================

function resolveAvailableFontFamily(requestedFamily, fallbackFamily = 'Arial') {
  const family = String(requestedFamily || '').split(',')[0].replace(/["']/g, '').trim();
  if (!family || typeof document === 'undefined') return family || fallbackFamily;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return fallbackFamily;
    const probeText = 'Hamburgefontsiv 0123456789';
    context.font = '72px monospace';
    const monoWidth = context.measureText(probeText).width;
    context.font = `72px "${family.replace(/["\\]/g, '')}", monospace`;
    const requestedWidth = context.measureText(probeText).width;
    return Math.abs(requestedWidth - monoWidth) > 0.5 ? family : fallbackFamily;
  } catch (_) {
    return fallbackFamily;
  }
}

function cssFontStack(requestedFamily) {
  const family = resolveAvailableFontFamily(requestedFamily);
  return `"${family.replace(/["\\]/g, '')}", Arial, sans-serif`;
}

function prepareAvailableFontChoices() {
  const fontSelects = document.querySelectorAll('#sub-custom-font, #headline-custom-font, #adv-sub-font, #adv-title-font');
  fontSelects.forEach(select => {
    Array.from(select.options).forEach(option => {
      const resolved = resolveAvailableFontFamily(option.value);
      if (resolved !== option.value) {
        option.disabled = true;
        if (!option.textContent.includes('(not installed)')) option.textContent += ' (not installed)';
      }
    });
    if (select.selectedOptions[0]?.disabled) select.value = 'Arial';
  });
  const subtitleFont = document.getElementById('sub-custom-font')?.value;
  const titleFont = document.getElementById('headline-custom-font')?.value;
  if (subtitleFont) deckState.subCustom.font = subtitleFont;
  if (titleFont) deckState.headlineCustom.font = titleFont;
}

function applyGeneratorStyleToClip(clip) {
  if (!clip || !state.currentProject) return clip;
  const settings = state.currentProject.settings || (state.currentProject.settings = {});
  const subtitleSettings = settings.subtitle_style || (settings.subtitle_style = {});
  const subtitlePresetKey = deckState.selectedCaptionPreset || subtitleSettings.preset || 'tiktok_pop';
  const preset = (state.presets && state.presets[subtitlePresetKey]) || BUILTIN_CAPTION_PRESETS[subtitlePresetKey] || BUILTIN_CAPTION_PRESETS.tiktok_pop || {};
  const subtitle = deckState.subCustom || {};
  const headline = deckState.headlineCustom || {};
  const subtitleFont = resolveAvailableFontFamily(subtitle.font || preset.font_family || 'Arial');
  const titleFont = resolveAvailableFontFamily(headline.font || 'Arial');
  const subtitleBg = subtitle.bg || 'none';

  clip.subtitle_preset = subtitlePresetKey;
  clip.subtitle_font_family = subtitleFont;
  clip.subtitle_font_size = Number(subtitle.size) || Number(preset.font_size) || 28;
  clip.subtitle_text_case = subtitle.case || 'normal';
  clip.subtitle_primary_color = subtitle.color || preset.primary_color || '#FFFFFF';
  clip.subtitle_highlight_color = subtitle.highlightColor || preset.highlight_color || '#FFE600';
  clip.subtitle_stroke_color = subtitle.outlineColor || preset.stroke_color || '#000000';
  clip.subtitle_stroke_width = Number(subtitle.outlineWidth ?? preset.stroke_width ?? 3);
  clip.subtitle_width_percent = Number(subtitle.width_percent ?? subtitleSettings.width_percent ?? 0.9);
  clip.subtitle_background_box = subtitleBg;
  clip.subtitle_shadow = subtitle.shadow !== false;
  clip.subtitle_burn_in = subtitleSettings.burn_in !== false;
  clip.subtitle_pos_x_percent = Number(subtitle.pos_x_percent ?? 0.5);
  clip.subtitle_pos_y_percent = Number(subtitle.pos_y_percent ?? 0.82);

  clip.on_screen_text_enabled = headline.enabled !== false;
  clip.on_screen_text_font_family = titleFont;
  clip.on_screen_text_font_size = Number(headline.size) || 24;
  clip.on_screen_text_case = headline.case || 'uppercase';
  clip.on_screen_text_color = headline.color || '#FFFFFF';
  clip.on_screen_text_stroke_color = headline.outlineColor || '#000000';
  clip.on_screen_text_stroke_width = Number(headline.outlineWidth ?? 2);
  clip.on_screen_text_background_box = headline.bg || 'none';
  clip.on_screen_text_shadow = headline.shadow !== false;
  clip.on_screen_text_pos_x_percent = Number(headline.pos_x_percent ?? 0.5);
  clip.on_screen_text_pos_y_percent = Number(headline.pos_y_percent ?? 0.12);
  clip.on_screen_text_width_percent = Number(headline.width_percent ?? 0.82);
  delete clip.on_screen_text_wrapped;

  settings.content_type = deckState.contentType || 'podcast';
  settings.subtitle_style = {
    ...subtitleSettings,
    preset: subtitlePresetKey,
    font_family: subtitleFont,
    font_size: clip.subtitle_font_size,
    primary_color: clip.subtitle_primary_color,
    highlight_color: clip.subtitle_highlight_color,
    stroke_color: clip.subtitle_stroke_color,
    stroke_width: clip.subtitle_stroke_width,
    text_case: clip.subtitle_text_case,
    background_box: subtitleBg,
    shadow: clip.subtitle_shadow,
    width_percent: clip.subtitle_width_percent,
    pos_x_percent: clip.subtitle_pos_x_percent,
    pos_y_percent: clip.subtitle_pos_y_percent,
    title_font_family: titleFont,
    title_font_size: clip.on_screen_text_font_size,
    title_color: clip.on_screen_text_color,
    title_stroke_color: clip.on_screen_text_stroke_color,
    title_stroke_width: clip.on_screen_text_stroke_width,
    title_case: clip.on_screen_text_case,
    title_pos_x_percent: clip.on_screen_text_pos_x_percent,
    title_pos_y_percent: clip.on_screen_text_pos_y_percent,
    title_width_percent: clip.on_screen_text_width_percent,
    title_background_box: clip.on_screen_text_background_box,
    title_shadow: clip.on_screen_text_shadow
  };
  settings.burn_in_title = clip.on_screen_text_enabled;
  return clip;
}

function generateLocalTranscriptClips(transcriptData, minDurSec, maxDurSec, targetCount, customFocus = '') {
  const segments = (transcriptData && transcriptData.segments) ? transcriptData.segments : [];
  if (!segments || segments.length === 0) return [];

  const totalDurMs = segments[segments.length - 1].end_ms || 0;
  const minDurMs = (minDurSec || 15) * 1000;
  const maxDurMs = (maxDurSec || 60) * 1000;

  if (totalDurMs < minDurMs) return [];

  // Pre-tokenize once O(N) to eliminate string re-allocation in the nested loop
  const keywords = ['secret', 'never', 'how', 'why', 'truth', 'crazy', 'money', 'stop', 'best', 'always'];
  const focusWords = (customFocus && typeof customFocus === 'string')
    ? customFocus.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !['when', 'talks', 'about', 'with', 'that', 'this', 'from', 'into', 'some'].includes(w))
    : [];
  const n = segments.length;
  const wordCounts = new Int32Array(n);
  const bonusScores = new Int32Array(n);
  const startMsArr = new Float64Array(n);
  const endMsArr = new Float64Array(n);

  for (let k = 0; k < n; k++) {
    const s = segments[k];
    const txt = s.text || '';
    const lower = txt.toLowerCase();
    let b = 0;
    for (let ki = 0; ki < keywords.length; ki++) {
      if (lower.includes(keywords[ki])) b += 2;
    }
    for (let fi = 0; fi < focusWords.length; fi++) {
      if (lower.includes(focusWords[fi])) b += 15;
    }
    if (txt.includes('?')) b += 3;
    if (txt.includes('!')) b += 2;
    bonusScores[k] = b;
    wordCounts[k] = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    startMsArr[k] = s.start_ms || 0;
    endMsArr[k] = s.end_ms || 0;
  }

  // Sliding window with running arithmetic O(N*M) and zero intermediate string copying
  const candidates = [];
  for (let i = 0; i < n; i++) {
    const curStart = startMsArr[i];
    let runningWords = 0;
    let runningBonus = 0;

    for (let j = i; j < n; j++) {
      const curEnd = endMsArr[j];
      const curDur = curEnd - curStart;
      runningWords += wordCounts[j];
      runningBonus += bonusScores[j];

      if (curDur >= minDurMs) {
        if (curDur <= maxDurMs) {
          const density = runningWords / Math.max(1, (curDur / 1000));
          const score = Math.min(98, Math.max(80, Math.round(82 + (density * 2.2) + runningBonus)));
          candidates.push({
            startIdx: i,
            endIdx: j,
            start_ms: curStart,
            end_ms: curEnd,
            duration_sec: Math.round(curDur / 1000),
            score: score / 100.0,
            density: density
          });
        } else {
          break; // Exceeded max duration window
        }
      }
    }
  }

  // Sort candidates by score descending
  candidates.sort((a, b) => b.score - a.score);

  // Non-maximum suppression / overlap filtering
  const selected = [];
  for (let c = 0; c < candidates.length; c++) {
    const cand = candidates[c];
    let overlap = false;
    for (let s = 0; s < selected.length; s++) {
      const sel = selected[s];
      const oStart = Math.max(cand.start_ms, sel.start_ms);
      const oEnd = Math.min(cand.end_ms, sel.end_ms);
      if (oEnd > oStart) {
        const oDur = oEnd - oStart;
        if (oDur > 0.45 * Math.min(cand.end_ms - cand.start_ms, sel.end_ms - sel.start_ms)) {
          overlap = true;
          break;
        }
      }
    }
    if (!overlap) {
      selected.push(cand);
      if (selected.length >= targetCount) break;
    }
  }

  if (selected.length < targetCount) {
    for (let c = 0; c < candidates.length; c++) {
      const cand = candidates[c];
      if (!selected.includes(cand)) {
        selected.push(cand);
        if (selected.length >= targetCount) break;
      }
    }
  }

  selected.sort((a, b) => a.start_ms - b.start_ms);

  // Only allocate and construct strings for final selected clips
  return selected.map((c, idx) => {
    const fullText = segments.slice(c.startIdx, c.endIdx + 1).map(s => s.text || '').join(' ').trim();
    const firstSent = fullText.split(/[.?!]/)[0].trim();
    const words = firstSent.split(/\s+/);
    let hookTitle = words.length > 7 ? words.slice(0, 7).join(' ') + '...' : firstSent;
    if (!hookTitle) hookTitle = `Engaging Moment #${idx + 1}`;

    const hasFocusMatch = focusWords.length > 0 && focusWords.some(fw => fullText.toLowerCase().includes(fw));
    const clipRationale = hasFocusMatch
      ? `Matches custom moment requirement ("${customFocus.trim()}") with high audience engagement.`
      : `High speaker engagement (${c.density.toFixed(1)} words/sec) with strong opening hook.`;

    return {
      id: `clip_${idx + 1}`,
      original_start_ms: c.start_ms,
      original_end_ms: c.end_ms,
      start_ms: c.start_ms,
      end_ms: c.end_ms,
      duration_sec: c.duration_sec,
      title: hookTitle,
      rationale: clipRationale,
      score: c.score,
      status: 'accepted',
      export_status: 'idle',
      crop_mode: (deckState.selectedAspectRatio === '16:9' ? 'fit' : 'crop')
    };
  });
}

async function handleGenerateAiClipsAction() {
  // Resilience Auto-Recovery: if state.currentProject is missing, recover from loaded video player
  if (!state.currentProject || !state.currentProject.source_media) {
    const prevPort = document.getElementById('preview-portrait-player');
    const candSrc = (prevPort && prevPort.src) || (videoPlayer && videoPlayer.src) || state.currentVideoPath;
    const extractedPath = extractFilePathFromMediaUrl(candSrc);

    if (extractedPath) {
      log('info', `Auto-recovering project from loaded video: ${extractedPath}`);
      showToast('Preparing project from loaded video...', 'info', 1500);
      try {
        await loadVideoFile(extractedPath);
      } catch (err) {
        console.warn('Auto-recovery probe failed:', err);
      }
    }
  }

  // If still no project, open the native video picker so the user can choose a video directly
  if (!state.currentProject || !state.currentProject.source_media) {
    showToast('Please select a video file to begin.', 'info');
    await handleSelectVideo();
    if (!state.currentProject || !state.currentProject.source_media) {
      return;
    }
  }

  await ensureWhisperModelsLoaded();
  const downloadedModels = getDownloadedWhisperModels();

  if (downloadedModels.length === 0) {
    showToast('No speech model downloaded yet. Please choose or download a model to begin.', 'warning', 5000);
    showEngineSetupModal();
    return;
  }

  const modelKey = deckState.selectedModel || 'v1';
  const targetIds = (modelKey === 'v2') ? ['large-v3-turbo'] : ['base', 'base.en'];
  const hasTarget = downloadedModels.some(m => targetIds.includes(m.id));
  if (!hasTarget) {
    const fallbackId = downloadedModels[0].id;
    const fallbackName = (fallbackId === 'large-v3-turbo') ? 'Model V2 (Enhanced)' : 'Model V1 (Standard)';
    const chosenName = (modelKey === 'v2') ? 'Model V2 (Enhanced)' : 'Model V1 (Standard)';
    showToast(`${chosenName} is not installed. Using ${fallbackName} instead.`, 'info', 4000);
    selectDeckModel(fallbackId === 'large-v3-turbo' ? 'v2' : 'v1');
  }

  const targetWhisperModel = getEffectiveWhisperModel();

  const videoPath = state.currentProject.source_media.file_path;
  const minDur = Math.max(1, parseInt(document.getElementById('deck-min-dur')?.value, 10) || 30);
  const maxDur = Math.max(minDur, parseInt(document.getElementById('deck-max-dur')?.value, 10) || 60);
  const clipCount = Math.min(50, Math.max(1, parseInt(document.getElementById('deck-clip-count')?.value, 10) || 5));
  const contentType = document.getElementById('deck-content-type-select')?.value || deckState.contentType || 'podcast';
  deckState.contentType = contentType;
  state.currentProject.settings = state.currentProject.settings || {};
  Object.assign(state.currentProject.settings, {
    content_type: contentType,
    clip_count: clipCount,
    min_duration_sec: minDur,
    max_duration_sec: maxDur
  });

  // Show Loading Screen
  const deckSteps = document.getElementById('deck-steps-1-and-2');
  const loadingScreen = document.getElementById('generation-loading-screen');
  const stepper = document.getElementById('generator-stepper');
  if (deckSteps) deckSteps.style.display = 'none';
  if (loadingScreen) loadingScreen.style.display = 'flex';
  if (stepper) stepper.style.display = 'none';
  const requestSummary = document.getElementById('loading-request-summary');
  if (requestSummary) {
    const durationLabel = contentType === 'montage_mixup' ? 'assembled seconds per clip' : 'seconds per clip';
    requestSummary.textContent = `Generating exactly ${clipCount} ${contentType.replace(/_/g, ' ')} clips • ${minDur}–${maxDur} ${durationLabel}`;
  }

  function updateLoadingProgress(pct, activeMilestone) {
    const bar = document.getElementById('loading-progress-bar');
    const label = document.getElementById('loading-progress-pct');
    const track = bar?.parentElement;
    const stageLabel = document.getElementById('loading-stage-label');
    if (bar) bar.style.width = `${pct}%`;
    if (track) track.setAttribute('aria-valuenow', `${pct}`);
    if (label) label.textContent = `${pct}%`;
    if (stageLabel) {
      const stages = ['Preparing your video', 'Finding standout moments', 'Building your clips', 'Adding the finishing touches'];
      stageLabel.textContent = stages[Math.max(0, Math.min(stages.length - 1, activeMilestone - 1))];
    }

    [1, 2, 3, 4].forEach(n => {
      const node = document.getElementById(`milestone-step-${n}`);
      if (!node) return;
      if (n < activeMilestone) {
        node.className = 'milestone-node completed';
      } else if (n === activeMilestone) {
        node.className = 'milestone-node active';
      } else {
        node.className = 'milestone-node';
      }
    });
  }

  updateLoadingProgress(15, 1);
  state.isTranscribing = true;

  // Poll transcription status
  let pollInterval = setInterval(async () => {
    try {
      if (!state.isTranscribing) return;
      const statusRes = await window.api.getTranscriptionStatus();
      if (statusRes && statusRes.percent !== undefined) {
        const mappedPct = Math.min(50, Math.round(15 + (statusRes.percent * 0.35)));
        updateLoadingProgress(mappedPct, 1);
      }
    } catch (e) {}
  }, 600);

  try {
    // Milestone 1: Transcribe
    if (!state.currentTranscript || !state.currentTranscript.segments || state.currentTranscript.segments.length === 0) {
      log('info', `Transcribing audio with ${getModelDisplayName(targetWhisperModel)}...`);
      const selectedGenLang = deckState.selectedLanguage || document.getElementById('model-language-select')?.value || 'auto';
      const transRes = await window.api.transcribeMedia({
        video_path: videoPath,
        model_size: targetWhisperModel,
        language: (selectedGenLang && selectedGenLang !== 'auto') ? selectedGenLang : undefined
      });
      if (transRes && transRes.transcript) {
        state.currentTranscript = transRes.transcript;
      }
    }

    clearInterval(pollInterval);
    state.isTranscribing = false;
    updateLoadingProgress(55, 2);

    // Milestone 2: Finding best moments
    let clips = [];
    let aiConfig = null;
    if (window.api && window.api.getAiConfig) {
      try {
        aiConfig = await window.api.getAiConfig();
      } catch (_) {}
    }

    const activeMode = aiConfig?.activeMode || 'clipxton_ai';

    // Managed AI failures use the existing prompt-based Manual AI Handoff.
    // Keep the user's saved AI mode unchanged so the managed service can be retried later.
    const openManualHandoffFallback = async (reason) => {
      clearInterval(pollInterval);
      state.isTranscribing = false;
      if (loadingScreen) loadingScreen.style.display = 'none';
      if (deckSteps) deckSteps.style.display = 'grid';
      const manualDrawer = document.getElementById('manual-handoff-drawer');
      const toggleAutoClips = document.getElementById('toggle-auto-clips');
      if (toggleAutoClips) toggleAutoClips.checked = false;
      if (manualDrawer) manualDrawer.style.display = 'block';
      if (reason) log('warn', `Opening Manual AI Handoff fallback: ${reason}`);
      await generateManualHandoffPacket();
      const fallbackMessage = /ZDR violation/i.test(reason || '')
        ? 'OpenRouter privacy guardrail blocks this free model. Review the key’s privacy settings or use Manual AI Handoff.'
        : 'Clipxton AI is unavailable. Your Manual AI Handoff prompt is ready to copy.';
      showToast(fallbackMessage, 'warning');
    };

    if (activeMode === 'manual_handoff') {
      clearInterval(pollInterval);
      state.isTranscribing = false;
      if (loadingScreen) loadingScreen.style.display = 'none';
      if (deckSteps) deckSteps.style.display = 'grid';
      const manualDrawer = document.getElementById('manual-handoff-drawer');
      const toggleAutoClips = document.getElementById('toggle-auto-clips');
      if (toggleAutoClips) toggleAutoClips.checked = false;
      if (manualDrawer) manualDrawer.style.display = 'block';
      generateManualHandoffPacket();
      showToast('Switched to Manual AI Handoff. Copy your prompt to generate clips.', 'info');
      return;
    }

    // Automated Generation (Clipxton AI Managed or BYOK Direct)
    if (window.api && window.api.generateAiClips) {
      const modeLabel = activeMode === 'clipxton_ai' 
        ? 'Clipxton AI (Managed Cloud)' 
        : `BYOK (${(aiConfig?.activeProvider || 'OpenAI').toUpperCase()})`;
      log('info', `Analyzing transcript with ${modeLabel}...`);
      updateLoadingProgress(65, 2);

      const transcriptText = (state.currentTranscript.segments || []).map(s => `[${formatTime(s.start_ms / 1000)} -> ${formatTime(s.end_ms / 1000)}] ${s.text}`).join('\n');
      const customMoment = document.getElementById('deck-clip-moment-input')?.value?.trim() || 
                           document.getElementById('custom-genre-input')?.value?.trim() || 
                           state.currentProject?.settings?.custom_style || '';

      try {
        const aiRes = await window.api.generateAiClips({
          prompt_text: transcriptText,
          transcript_text: transcriptText,
          media_duration_ms: state.currentProject.source_media.duration_ms,
          min_duration_sec: minDur,
          max_duration_sec: maxDur,
          clip_count: clipCount,
          content_type: contentType,
          genre: deckState.selectedGenre || 'general',
          custom_style: customMoment,
          find_moment: customMoment,
          remove_silences: document.getElementById('toggle-remove-silences')?.checked || false,
          hook_to_context: document.getElementById('toggle-hook-context')?.checked || false,
          auto_censor: document.getElementById('toggle-auto-censor')?.checked || false
        });

        if (aiRes && aiRes.success && Array.isArray(aiRes.clips) && aiRes.clips.length > 0) {
          clips = aiRes.clips;
          if (clips.length !== clipCount) {
            throw new Error(`The AI returned ${clips.length} clips; exactly ${clipCount} were requested.`);
          }
          log('info', `AI successfully identified exactly ${clips.length} ${contentType.replace(/_/g, ' ')} clips.`);
        } else {
          const errMsg = aiRes?.error || 'AI generation failed.';
          log('warn', `Automated AI generation issue: ${errMsg}`);
          if (activeMode === 'clipxton_ai') {
            await openManualHandoffFallback(errMsg);
            return;
          }
          showToast(`${errMsg} — You can switch to Manual AI Handoff.`, 'warning');
        }
      } catch (aiErr) {
        log('warn', `Automated AI generation encountered error: ${aiErr.message}`);
        if (activeMode === 'clipxton_ai') {
          await openManualHandoffFallback(aiErr.message);
          return;
        }
        showToast(`${aiErr.message} — Falling back to local segment detector.`, 'warning');
      }
    }

    // Seamless zero-cost fallback if automated generation produced no clips
    if (!clips || clips.length === 0) {
      if (contentType === 'montage_mixup') {
        throw new Error('Montage Mixup needs AI-generated source segments. Connect an AI provider or use Manual AI Handoff, then load the returned JSON.');
      }
      log('info', 'Generating candidate viral clips from speech segments...');
      const customMoment = document.getElementById('deck-clip-moment-input')?.value?.trim() || 
                           document.getElementById('custom-genre-input')?.value?.trim() || 
                           state.currentProject?.settings?.custom_style || '';
      clips = generateLocalTranscriptClips(state.currentTranscript, minDur, maxDur, clipCount, customMoment);
    }

    if (clips.length !== clipCount) {
      throw new Error(`Only ${clips.length} valid clips were found; you requested exactly ${clipCount}. Choose a shorter duration range or a lower count and try again.`);
    }

    updateLoadingProgress(80, 3);

    // Milestone 3: Creating clips & applying styles
    const activeCrop = (deckState.selectedAspectRatio === '16:9' ? 'fit' : 'crop');
    clips.forEach(clip => {
      applyGeneratorStyleToClip(clip);
      clip.crop_mode = clip.crop_mode || activeCrop;
      clip.status = 'accepted';
      if (!clip.title) clip.title = 'Viral Highlight';
    });

    state.currentProject.clips = clips;
    renderClipsDeck();

    updateLoadingProgress(95, 4);

    // Milestone 4: Almost ready
    await window.api.saveProject(state.currentProject, state.currentTranscript);
    loadRecentProjectsList();

    updateLoadingProgress(100, 4);

    await new Promise(r => setTimeout(r, 400));

    // Transition to Generated Clips review screen!
    if (loadingScreen) loadingScreen.style.display = 'none';
    const reviewDeck = document.getElementById('deck-step-3-clips');
    if (reviewDeck) reviewDeck.style.display = 'grid';
    if (stepper) stepper.style.display = 'none';

    const btnBackToHandoff = document.getElementById('btn-back-to-handoff');
    if (btnBackToHandoff) btnBackToHandoff.style.display = 'none';

    if (clips.length > 0) {
      selectClip(clips[0].id);
    }

    showToast(`Successfully generated ${clips.length} viral clips!`, 'success');
    updateBottomBar({ title: 'Clips Ready', detail: `${clips.length} clips generated and ready for review`, status: 'online' });

  } catch (err) {
    clearInterval(pollInterval);
    state.isTranscribing = false;
    log('error', `AI Generation failed: ${err.message}`);
    showToast(`Generation failed: ${err.message}`, 'error');
    if (loadingScreen) loadingScreen.style.display = 'none';
    if (deckSteps) deckSteps.style.display = 'grid';
  }
}

function handleCancelAiGeneration() {
  if (state.isTranscribing) {
    window.api.cancelTranscription().catch(() => {});
    state.isTranscribing = false;
  }
  const loadingScreen = document.getElementById('generation-loading-screen');
  const deckSteps = document.getElementById('deck-steps-1-and-2');
  if (loadingScreen) loadingScreen.style.display = 'none';
  if (deckSteps) deckSteps.style.display = 'grid';
  showToast('AI generation cancelled.', 'info');
}

// ==================== HTML ESCAPE HELPER ====================
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==================== CLIPXTON V2 EDITING OPTIONS CONTROLLER ====================
let defaultCensorWords = ['fuck', 'shit', 'bitch', 'asshole', 'damn', 'cunt', 'dick', 'pussy', 'bastard'];
let activeCensorWords = [...defaultCensorWords];

function updateSilenceDurationEstimate() {
  const origEl = document.getElementById('silence-est-orig');
  const remEl = document.getElementById('silence-est-removed');
  const finEl = document.getElementById('silence-est-final');
  if (!origEl || !remEl || !finEl) return;

  const activeClip = getActiveClip();
  let origMs = 0;
  if (activeClip && activeClip.start_ms !== undefined && activeClip.end_ms !== undefined) {
    origMs = activeClip.end_ms - activeClip.start_ms;
  } else if (state.currentProject && state.currentProject.source_media) {
    origMs = state.currentProject.source_media.duration_ms || 60000;
  } else {
    origMs = 60000;
  }

  let remMs = 0;
  if (activeClip && activeClip.detected_silences && activeClip.detected_silences.length > 0) {
    remMs = activeClip.detected_silences.reduce((acc, s) => acc + ((s.end_ms || 0) - (s.start_ms || 0)), 0);
  } else {
    const sens = document.getElementById('silence-sensitivity-select')?.value || 'balanced';
    const factor = sens === 'aggressive' ? 0.18 : (sens === 'light' ? 0.06 : 0.12);
    remMs = Math.round(origMs * factor);
  }
  remMs = Math.min(remMs, Math.max(0, origMs - 2000));
  const finMs = Math.max(1000, origMs - remMs);

  origEl.textContent = formatShortTime(origMs);
  remEl.textContent = formatShortTime(remMs);
  finEl.textContent = formatShortTime(finMs);
}

async function generatePreviewForClip(clip) {
  if (!state.currentProject?.source_media?.file_path) {
    showToast('No source video loaded.', 'warning');
    return;
  }
  updateBottomBar({ title: 'Generating Preview Proxy', detail: `Rendering edited preview for "${clip.title}"...`, status: 'busy' });
  try {
    const activeSettings = getEffectiveExportSettings(clip);
    const res = await window.api.generatePreview({
      source_media: state.currentProject.source_media,
      clip: clip,
      transcript: state.currentTranscript,
      settings: activeSettings
    });
    if (res && res.preview_video_path) {
      clip.preview_video_path = res.preview_video_path;
      showToast('Edited preview ready!', 'success');
      updateBottomBar({ title: 'Preview Ready', detail: 'Playing edited preview proxy', status: 'online' });
      selectClip(clip.id);
    } else {
      showToast('Could not generate preview proxy.', 'warning');
      updateBottomBar({ title: 'Ready', detail: '', status: 'online' });
    }
  } catch (err) {
    console.error('Preview generation failed:', err);
    showToast(`Preview failed: ${err.message}`, 'error');
    updateBottomBar({ title: 'Preview Failed', detail: err.message, status: 'online' });
  }
}

function setupEditingOptions() {
  const toggleSilences = document.getElementById('toggle-remove-silences');
  const toggleHook = document.getElementById('toggle-hook-context');
  const toggleCensor = document.getElementById('toggle-auto-censor');

  const btnSilenceSettings = document.getElementById('btn-silence-settings');
  const btnHookSettings = document.getElementById('btn-hook-settings');
  const btnCensorSettings = document.getElementById('btn-censor-settings');

  const popoverSilences = document.getElementById('popover-silence-settings');
  const popoverHook = document.getElementById('popover-hook-settings');
  const popoverCensor = document.getElementById('popover-censor-settings');

  const btnCloseSilence = document.getElementById('btn-close-silence-popover');
  const btnCloseHook = document.getElementById('btn-close-hook-popover');

  const sensitivitySelect = document.getElementById('silence-sensitivity-select');
  const customControls = document.getElementById('silence-custom-controls');
  const minPauseInput = document.getElementById('silence-min-pause-input');
  const retainPauseInput = document.getElementById('silence-retain-pause-input');
  const protectAudioCheck = document.getElementById('check-silence-protect-non-speech');

  const hookDurationSelect = document.getElementById('hook-duration-select');
  const replayHookCheck = document.getElementById('check-replay-hook-in-context');
  const autoHookCheck = document.getElementById('check-auto-hook-selection');

  const censorStyleSelect = document.getElementById('censor-text-style-select');
  const censorSoundSelect = document.getElementById('censor-sound-effect-select');

  // Modal elements
  const linkOpenWords = document.getElementById('link-open-censor-words');
  const modalCensor = document.getElementById('modal-censor-words');
  const btnCloseModalX = document.getElementById('btn-close-censor-words-x');
  const btnDoneModal = document.getElementById('btn-done-censor-words');
  const btnResetDefaults = document.getElementById('btn-reset-censor-defaults');
  const btnAddWord = document.getElementById('btn-add-censor-word');
  const inputNewWord = document.getElementById('input-new-censor-word');
  const tagListContainer = document.getElementById('censor-words-tag-list');
  const countBadge = document.getElementById('censor-count-badge');

  function closeAllPopovers() {
    if (popoverSilences) popoverSilences.style.display = 'none';
    if (popoverHook) popoverHook.style.display = 'none';
    if (popoverCensor) popoverCensor.style.display = 'none';
    if (btnSilenceSettings) btnSilenceSettings.classList.remove('active');
    if (btnHookSettings) btnHookSettings.classList.remove('active');
    if (btnCensorSettings) btnCensorSettings.classList.remove('active');
  }

  // Toggle popovers
  if (btnSilenceSettings && popoverSilences) {
    btnSilenceSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = popoverSilences.style.display === 'block';
      closeAllPopovers();
      if (!isOpen) {
        popoverSilences.style.display = 'block';
        btnSilenceSettings.classList.add('active');
        updateSilenceDurationEstimate();
      }
    });
  }

  if (btnHookSettings && popoverHook) {
    btnHookSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = popoverHook.style.display === 'block';
      closeAllPopovers();
      if (!isOpen) {
        popoverHook.style.display = 'block';
        btnHookSettings.classList.add('active');
      }
    });
  }

  if (btnCensorSettings && popoverCensor) {
    btnCensorSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = popoverCensor.style.display === 'block';
      closeAllPopovers();
      if (!isOpen) {
        popoverCensor.style.display = 'block';
        btnCensorSettings.classList.add('active');
      }
    });
  }

  if (btnCloseSilence) btnCloseSilence.addEventListener('click', () => closeAllPopovers());
  if (btnCloseHook) btnCloseHook.addEventListener('click', () => closeAllPopovers());

  // Click outside to dismiss popovers
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.editing-popover') && !e.target.closest('.btn-editing-settings')) {
      closeAllPopovers();
    }
  });

  // Toggles auto-save & sync
  function syncEditingSettingsToProject() {
    if (!state.currentProject) return;
    if (!state.currentProject.settings) state.currentProject.settings = {};
    const s = state.currentProject.settings;
    if (toggleSilences) s.remove_silences_enabled = toggleSilences.checked;
    if (sensitivitySelect) s.silence_sensitivity = sensitivitySelect.value;
    if (minPauseInput) s.silence_min_pause_ms = parseInt(minPauseInput.value, 10) || 500;
    if (retainPauseInput) s.silence_retained_pause_ms = parseInt(retainPauseInput.value, 10) || 250;
    if (protectAudioCheck) s.silence_protect_non_speech = protectAudioCheck.checked;

    if (toggleHook) s.hook_to_context_enabled = toggleHook.checked;
    if (hookDurationSelect) s.hook_duration_sec = parseFloat(hookDurationSelect.value) || 3.0;
    if (replayHookCheck) s.replay_hook_in_context = replayHookCheck.checked;
    if (autoHookCheck) s.auto_hook_selection = autoHookCheck.checked;

    if (toggleCensor) s.auto_censor_enabled = toggleCensor.checked;
    if (censorStyleSelect) s.censor_caption_style = censorStyleSelect.value;
    if (censorSoundSelect) s.censor_sound_effect = censorSoundSelect.value;
    s.censor_words = [...activeCensorWords];

    debouncedSaveProject();
  }

  [toggleSilences, toggleHook, toggleCensor].forEach(chk => {
    if (chk) {
      chk.addEventListener('change', () => {
        if (chk === toggleHook && state.currentProject) {
          state.currentProject._userExplicitlyDisabledHook = !chk.checked;
        }
        syncEditingSettingsToProject();
        if (state.currentProject && Array.isArray(state.currentProject.clips)) {
          state.currentProject.clips.forEach(c => rebuildClipEditPlan(c));
          renderClipsDeck();
          syncTimelineSlidersWithActiveClip();
          updateHookPreviewBadge();
        }
        if (state.currentTranscript && state.currentTranscript.segments) {
          generateManualHandoffPrompt();
        }
      });
    }
  });

  // Sensitivity presets
  if (sensitivitySelect) {
    sensitivitySelect.addEventListener('change', () => {
      const mode = sensitivitySelect.value;
      if (mode === 'light') {
        if (minPauseInput) minPauseInput.value = 1000;
        if (retainPauseInput) retainPauseInput.value = 350;
        if (customControls) customControls.style.display = 'none';
      } else if (mode === 'aggressive') {
        if (minPauseInput) minPauseInput.value = 350;
        if (retainPauseInput) retainPauseInput.value = 150;
        if (customControls) customControls.style.display = 'none';
      } else if (mode === 'custom') {
        if (customControls) customControls.style.display = 'flex';
      } else {
        // balanced
        if (minPauseInput) minPauseInput.value = 500;
        if (retainPauseInput) retainPauseInput.value = 250;
        if (customControls) customControls.style.display = 'none';
      }
      syncEditingSettingsToProject();
      updateSilenceDurationEstimate();
    });
  }

  if (minPauseInput) minPauseInput.addEventListener('input', () => {
    syncEditingSettingsToProject();
    updateSilenceDurationEstimate();
  });
  if (retainPauseInput) retainPauseInput.addEventListener('input', () => {
    syncEditingSettingsToProject();
    updateSilenceDurationEstimate();
  });
  if (protectAudioCheck) protectAudioCheck.addEventListener('change', () => {
    syncEditingSettingsToProject();
    updateSilenceDurationEstimate();
  });

  if (hookDurationSelect) hookDurationSelect.addEventListener('change', () => {
    syncEditingSettingsToProject();
    generateManualHandoffPrompt();
  });
  if (replayHookCheck) {
    replayHookCheck.addEventListener('change', () => {
      syncEditingSettingsToProject();
      if (state.currentProject && Array.isArray(state.currentProject.clips)) {
        state.currentProject.clips.forEach(c => rebuildClipEditPlan(c));
        renderClipsDeck();
        syncTimelineSlidersWithActiveClip();
      }
    });
  }
  if (autoHookCheck) autoHookCheck.addEventListener('change', syncEditingSettingsToProject);

  if (censorStyleSelect) {
    censorStyleSelect.addEventListener('change', () => {
      const newStyle = censorStyleSelect.value;
      if (state.currentProject && state.currentProject.clips) {
        state.currentProject.clips.forEach(clip => {
          if (clip.edit_plan) {
            const allWords = (state.currentTranscript?.segments || []).flatMap(s => s.words || []);
            const clipWords = allWords.filter(w => w.end_ms > clip.start_ms && w.start_ms < clip.end_ms);
            if (typeof remapTranscriptWords === 'function') {
              clip.remapped_words = remapTranscriptWords(
                clipWords,
                clip.edit_plan,
                activeCensorWords,
                newStyle
              );
            }
          }
        });
      }
      syncEditingSettingsToProject();
      handleVideoTimeUpdate();
    });
  }
  if (censorSoundSelect) censorSoundSelect.addEventListener('change', syncEditingSettingsToProject);

  // Censor Words Modal & Tags
  function renderCensorWordTags() {
    if (!tagListContainer) return;
    tagListContainer.innerHTML = '';
    activeCensorWords.forEach((w, idx) => {
      const pill = document.createElement('span');
      pill.className = 'censor-tag-pill';
      pill.innerHTML = `<span>${escapeHtml(w)}</span><button type="button" class="censor-tag-remove" data-idx="${idx}" title="Remove word">&times;</button>`;
      tagListContainer.appendChild(pill);
    });
    if (countBadge) countBadge.textContent = `${activeCensorWords.length} words active`;
  }

  function addCensorWord(word) {
    const clean = (word || '').trim().toLowerCase();
    if (!clean) return;
    if (!activeCensorWords.includes(clean)) {
      activeCensorWords.push(clean);
      renderCensorWordTags();
      syncEditingSettingsToProject();
      if (inputNewWord) inputNewWord.value = '';
    }
  }

  if (tagListContainer) {
    tagListContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.censor-tag-remove');
      if (btn) {
        const idx = parseInt(btn.dataset.idx, 10);
        if (!isNaN(idx) && idx >= 0 && idx < activeCensorWords.length) {
          activeCensorWords.splice(idx, 1);
          renderCensorWordTags();
          syncEditingSettingsToProject();
        }
      }
    });
  }

  if (btnAddWord && inputNewWord) {
    btnAddWord.addEventListener('click', () => addCensorWord(inputNewWord.value));
    inputNewWord.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCensorWord(inputNewWord.value);
      }
    });
  }

  if (btnResetDefaults) {
    btnResetDefaults.addEventListener('click', () => {
      activeCensorWords = [...defaultCensorWords];
      renderCensorWordTags();
      syncEditingSettingsToProject();
      showToast('Censor words reset to defaults.', 'info');
    });
  }

  if (linkOpenWords) {
    linkOpenWords.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllPopovers();
      if (modalCensor) {
        renderCensorWordTags();
        modalCensor.style.display = 'flex';
        if (inputNewWord) inputNewWord.focus();
      }
    });
  }

  function closeModal() {
    if (modalCensor) modalCensor.style.display = 'none';
  }

  if (btnCloseModalX) btnCloseModalX.addEventListener('click', closeModal);
  if (btnDoneModal) btnDoneModal.addEventListener('click', closeModal);
  if (modalCensor) {
    modalCensor.addEventListener('click', (e) => {
      if (e.target === modalCensor) closeModal();
    });
  }
}

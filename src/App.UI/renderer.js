// AI Clipper — Frontend Application Controller (renderer.js)

let state = {
  currentProject: null,
  currentTranscript: null,
  activeClipId: null,
  presets: {},
  templates: {},
  logs: [],
  exportDir: 'exports',
  isPlaying: false,
  isTranscribing: false,
  isExporting: false,
  workflowMode: 'review', // 'review' or 'quick'
  currentChunkIndex: 0,
  totalChunks: 1
};

// UI Elements
const videoPlayer = document.getElementById('preview-player');
const timecodeDisplay = document.getElementById('timecode-display');
const mediaDropzone = document.getElementById('media-dropzone');
const videoStage = document.getElementById('video-stage');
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

// Safe Local Video URI Generator (handles Windows paths with spaces, '#', '[', ']')
function toLocalVideoUrl(filePath) {
  if (!filePath || typeof filePath !== 'string') return '';
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  const encodedParts = parts.map((part, idx) => {
    if (idx === 0 && /^[a-zA-Z]:$/.test(part)) return part;
    return encodeURIComponent(part);
  });
  return 'file:///' + encodedParts.join('/');
}

// Preferences Persistence
function savePreferences() {
  const prefs = {
    clip_count: parseInt(document.getElementById('setting-clip-count').value, 10) || 10,
    min_dur: parseInt(document.getElementById('setting-min-dur').value, 10) || 15,
    max_dur: parseInt(document.getElementById('setting-max-dur').value, 10) || 60,
    gpu: document.getElementById('setting-gpu').value || 'auto',
    whisper_model: document.getElementById('setting-whisper-model').value || 'base.en'
  };

  try {
    localStorage.setItem('clipxton_preferences', JSON.stringify(prefs));
  } catch (err) {
    console.warn('Failed to save to localStorage:', err);
  }

  // Sync to active project settings if currently loaded
  if (state.currentProject && state.currentProject.settings) {
    state.currentProject.settings.clip_count = prefs.clip_count;
    state.currentProject.settings.min_duration_sec = prefs.min_dur;
    state.currentProject.settings.max_duration_sec = prefs.max_dur;
    state.currentProject.settings.gpu_acceleration = prefs.gpu;
    debouncedSaveProject();
  }

  closeModal('modal-settings');
  showToast('Preferences saved successfully!', 'success');
  log('info', `Saved global preferences: Model=${prefs.whisper_model}, GPU=${prefs.gpu}, Clips=${prefs.clip_count}, Range=${prefs.min_dur}-${prefs.max_dur}s`);
}

function loadPreferences() {
  try {
    const raw = localStorage.getItem('clipxton_preferences');
    if (!raw) return;
    const prefs = JSON.parse(raw);
    if (prefs.clip_count) document.getElementById('setting-clip-count').value = prefs.clip_count;
    if (prefs.min_dur) document.getElementById('setting-min-dur').value = prefs.min_dur;
    if (prefs.max_dur) document.getElementById('setting-max-dur').value = prefs.max_dur;
    if (prefs.gpu) document.getElementById('setting-gpu').value = prefs.gpu;
    if (prefs.whisper_model) document.getElementById('setting-whisper-model').value = prefs.whisper_model;
    log('info', `Loaded user preferences: Model=${prefs.whisper_model || 'base.en'}, GPU=${prefs.gpu || 'auto'}, Clips=${prefs.clip_count || 10}`);
  } catch (err) {
    log('warn', `Failed to load preferences from storage: ${err.message}`);
  }
}

// Initialize Application
async function init() {
  log('info', 'Initializing AI Clipper UI...');
  loadPreferences();
  try {
    const health = await window.api.getWorkerHealth();
    log('info', `Worker connected. FFmpeg: ${health.ffmpeg_available ? 'Available' : 'Missing'}, Encoders: ${health.hardware_acceleration.encoders_found.join(', ')}`);
    
    state.presets = (await window.api.getCaptionPresets()).presets || {};
    state.templates = (await window.api.getPromptTemplates()).genres || {};
    log('info', `Loaded ${Object.keys(state.presets).length} caption presets and ${Object.keys(state.templates).length} prompt templates.`);

    // Check tools status on launch
    refreshToolsStatus().catch(() => {});
  } catch (err) {
    log('error', `Failed to connect to background worker: ${err.message}`);
    showToast('Could not connect to Python background worker. Check logs.', 'error');
  }

  setupEventListeners();
  applySubtitlePresetStyle();
}

// Setup Event Listeners
function setupEventListeners() {
  // Video browse & dropzone
  const btnBrowse = document.getElementById('btn-browse-video');
  btnBrowse.addEventListener('click', (e) => {
    e.stopPropagation();
    handleSelectVideo();
  });

  // Top header and stage re-select video buttons
  const btnHeaderOpen = document.getElementById('btn-header-open-video');
  if (btnHeaderOpen) {
    btnHeaderOpen.addEventListener('click', handleSelectVideo);
  }
  const btnStageReselect = document.getElementById('btn-stage-reselect');
  if (btnStageReselect) {
    btnStageReselect.addEventListener('click', handleSelectVideo);
  }

  // Save Settings Modal Button
  const btnSaveSettings = document.getElementById('btn-save-settings');
  if (btnSaveSettings) {
    btnSaveSettings.addEventListener('click', savePreferences);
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
        showToast('Could not resolve dropped file path. Please click "Browse Video File".', 'warning');
      }
    }
  });

  // Video Player Error Handler
  videoPlayer.addEventListener('error', () => {
    const err = videoPlayer.error;
    log('warn', `Video preview playback error (code ${err ? err.code : 'unknown'}). Note: FFmpeg export will still render properly.`);
  });

  // Transport Controls
  const btnPlayPause = document.getElementById('btn-play-pause');
  btnPlayPause.addEventListener('click', togglePlayPause);
  document.getElementById('btn-step-back').addEventListener('click', () => {
    videoPlayer.currentTime = Math.max(0, videoPlayer.currentTime - 1.0);
  });
  document.getElementById('btn-step-fwd').addEventListener('click', () => {
    videoPlayer.currentTime = Math.min(videoPlayer.duration || 0, videoPlayer.currentTime + 1.0);
  });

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
    } else if (e.code === 'KeyJ') {
      e.preventDefault();
      videoPlayer.currentTime = Math.max(0, videoPlayer.currentTime - 2.0);
    } else if (e.code === 'KeyK') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === 'KeyL') {
      e.preventDefault();
      const maxT = Number.isFinite(videoPlayer.duration) ? videoPlayer.duration : 7200;
      videoPlayer.currentTime = Math.min(maxT, videoPlayer.currentTime + 2.0);
    }
  });

  // Video Events
  videoPlayer.addEventListener('timeupdate', handleVideoTimeUpdate);
  videoPlayer.addEventListener('play', () => {
    state.isPlaying = true;
    btnPlayPause.textContent = '⏸';
  });
  videoPlayer.addEventListener('pause', () => {
    state.isPlaying = false;
    btnPlayPause.textContent = '▶';
  });

  // Timeline Track Click & Drag Scrubbing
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
  }

  timelineTrack.addEventListener('mousedown', (e) => {
    isScrubbing = true;
    seekFromMouseEvent(e);
  });

  window.addEventListener('mousemove', (e) => {
    if (isScrubbing) {
      seekFromMouseEvent(e);
    }
  });

  window.addEventListener('mouseup', () => {
    isScrubbing = false;
  });

  // Workflow mode switcher: Review Mode vs Quick Mode
  const tabReview = document.getElementById('tab-review-mode');
  const tabQuick = document.getElementById('tab-quick-mode');

  tabReview.addEventListener('click', () => {
    state.workflowMode = 'review';
    tabReview.classList.add('active');
    tabQuick.classList.remove('active');
  });

  tabQuick.addEventListener('click', () => {
    state.workflowMode = 'quick';
    tabQuick.classList.add('active');
    tabReview.classList.remove('active');
    showToast('⚡ Quick Mode: Auto-picks top highlights and sets up one-click batch export.', 'info');
  });

  // Aspect ratio switcher
  document.querySelectorAll('.aspect-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.aspect-btn').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      const ratio = e.target.getAttribute('data-ratio');
      if (state.currentProject) {
        state.currentProject.settings.aspect_ratio = ratio;
      }
      updateCropOverlay();
    });
  });

  // Crop slider
  cropSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10) / 100.0;
    cropValLabel.textContent = `${Math.round(val * 100)}% (${val === 0.5 ? 'Center' : (val < 0.5 ? 'Left' : 'Right')})`;
    if (state.currentProject) {
      state.currentProject.settings.crop_x_percent = val;
      const activeClip = getActiveClip();
      if (activeClip) {
        activeClip.crop_x_percent = val;
      }
    }
    updateCropOverlay();
  });

  // Trim sliders
  trimStartSlider.addEventListener('input', handleTrimSliderChange);
  trimEndSlider.addEventListener('input', handleTrimSliderChange);

  // Restore AI Boundaries
  document.getElementById('btn-restore-ai').addEventListener('click', () => {
    const clip = getActiveClip();
    if (!clip) return;
    clip.start_ms = clip.original_start_ms;
    clip.end_ms = clip.original_end_ms;
    syncTimelineSlidersWithActiveClip();
    showToast('Restored AI clip boundaries', 'info');
  });

  // Transcribe button
  document.getElementById('btn-retranscribe').addEventListener('click', startTranscription);

  // Find Top Clips button
  document.getElementById('btn-find-clips').addEventListener('click', openAIModal);
  document.getElementById('btn-ai-handoff').addEventListener('click', openAIModal);

  // AI Modal Tabs & Actions
  document.getElementById('tab-provider-manual').addEventListener('click', () => {
    document.getElementById('tab-provider-manual').classList.add('active');
    document.getElementById('tab-provider-api').classList.remove('active');
    document.getElementById('view-manual-handoff').style.display = 'flex';
    document.getElementById('view-api-handoff').style.display = 'none';
  });
  document.getElementById('tab-provider-api').addEventListener('click', () => {
    document.getElementById('tab-provider-api').classList.add('active');
    document.getElementById('tab-provider-manual').classList.remove('active');
    document.getElementById('view-api-handoff').style.display = 'flex';
    document.getElementById('view-manual-handoff').style.display = 'none';
  });

  document.getElementById('btn-copy-packet').addEventListener('click', () => {
    const box = document.getElementById('packet-preview-box');
    navigator.clipboard.writeText(box.textContent);
    showToast('Copied full request packet & transcript to clipboard!', 'success');
  });

  // Chunk paging buttons
  document.getElementById('btn-prev-chunk').addEventListener('click', () => {
    if (state.currentChunkIndex > 0) {
      fetchAndDisplayChunk(state.currentChunkIndex - 1);
    }
  });

  document.getElementById('btn-next-chunk').addEventListener('click', () => {
    if (state.currentChunkIndex < state.totalChunks - 1) {
      fetchAndDisplayChunk(state.currentChunkIndex + 1);
    }
  });

  document.getElementById('btn-open-chatgpt').addEventListener('click', () => window.api.openExternal('https://chatgpt.com'));
  document.getElementById('btn-open-claude').addEventListener('click', () => window.api.openExternal('https://claude.ai'));
  document.getElementById('btn-open-gemini').addEventListener('click', () => window.api.openExternal('https://gemini.google.com'));

  document.getElementById('btn-validate-apply-clips').addEventListener('click', handleValidateAndApplyClips);

  // Export buttons
  document.getElementById('btn-export-all').addEventListener('click', handleExportAllAcceptedClips);
  document.getElementById('btn-change-export-dir').addEventListener('click', handleChangeExportDir);

  // Header modal triggers
  document.getElementById('btn-open-projects').addEventListener('click', openProjectsModal);
  document.getElementById('btn-open-settings').addEventListener('click', () => openModal('modal-settings'));
  
  const btnToolsSetup = document.getElementById('btn-open-tools-setup');
  if (btnToolsSetup) {
    btnToolsSetup.addEventListener('click', openToolsModal);
  }
  const btnDeps = document.getElementById('btn-open-deps');
  if (btnDeps) {
    btnDeps.addEventListener('click', openToolsModal);
  }
  const btnSettingsTools = document.getElementById('btn-settings-open-tools');
  if (btnSettingsTools) {
    btnSettingsTools.addEventListener('click', () => {
      closeModal('modal-settings');
      openToolsModal();
    });
  }

  // Tools Modal Action Listeners
  const btnRefreshTools = document.getElementById('btn-refresh-tools-status');
  if (btnRefreshTools) {
    btnRefreshTools.addEventListener('click', refreshToolsStatus);
  }
  const btnEasySetup = document.getElementById('btn-run-easy-setup');
  if (btnEasySetup) {
    btnEasySetup.addEventListener('click', handleRunEasySetup);
  }
  const btnBrowseFf = document.getElementById('btn-browse-ffmpeg-dir');
  if (btnBrowseFf) {
    btnBrowseFf.addEventListener('click', handleBrowseFFmpegDir);
  }
  const btnResetFf = document.getElementById('btn-reset-ffmpeg-dir');
  if (btnResetFf) {
    btnResetFf.addEventListener('click', handleResetFFmpegDir);
  }
  const btnBrowseWh = document.getElementById('btn-browse-whisper-dir');
  if (btnBrowseWh) {
    btnBrowseWh.addEventListener('click', handleBrowseWhisperDir);
  }
  const btnResetWh = document.getElementById('btn-reset-whisper-dir');
  if (btnResetWh) {
    btnResetWh.addEventListener('click', handleResetWhisperDir);
  }
  const btnInstFf = document.getElementById('btn-install-ffmpeg');
  if (btnInstFf) {
    btnInstFf.addEventListener('click', handleInstallFFmpeg);
  }
  const btnOpenFfFold = document.getElementById('btn-open-ffmpeg-folder');
  if (btnOpenFfFold) {
    btnOpenFfFold.addEventListener('click', handleOpenFFmpegFolder);
  }

  document.getElementById('btn-open-logs').addEventListener('click', () => openModal('modal-logs'));
  document.getElementById('btn-clear-logs').addEventListener('click', () => {
    state.logs = [];
    logsConsole.textContent = '';
  });
  document.getElementById('btn-copy-logs').addEventListener('click', () => {
    navigator.clipboard.writeText(state.logs.join('\n'));
    showToast('Logs copied to clipboard', 'info');
  });

  // Close modals
  document.querySelectorAll('.btn-close-modal').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const target = e.target.getAttribute('data-target');
      closeModal(target);
    });
  });

  // Subtitle preset change
  document.getElementById('preset-select').addEventListener('change', (e) => {
    if (state.currentProject) {
      state.currentProject.settings.subtitle_style.preset = e.target.value;
      const presetData = state.presets[e.target.value];
      if (presetData) {
        Object.assign(state.currentProject.settings.subtitle_style, presetData);
      }
    }
    applySubtitlePresetStyle();
  });

  // Export & Subtitle Checkbox toggles
  const checkBurnIn = document.getElementById('check-burn-in');
  if (checkBurnIn) {
    checkBurnIn.addEventListener('change', (e) => {
      if (state.currentProject) {
        state.currentProject.settings.subtitle_style.burn_in = e.target.checked;
      }
    });
  }

  const checkExportSrt = document.getElementById('check-export-srt');
  if (checkExportSrt) {
    checkExportSrt.addEventListener('change', (e) => {
      if (state.currentProject) {
        state.currentProject.settings.subtitle_style.export_srt = e.target.checked;
      }
    });
  }

  // GPU Acceleration setting
  const settingGpu = document.getElementById('setting-gpu');
  if (settingGpu) {
    settingGpu.addEventListener('change', (e) => {
      if (state.currentProject) {
        state.currentProject.settings.gpu_acceleration = e.target.value;
      }
    });
  }

  // + New Project button in Projects modal
  const btnNewProj = document.getElementById('btn-modal-new-project');
  if (btnNewProj) {
    btnNewProj.addEventListener('click', () => {
      closeModal('modal-projects');
      resetToNewProject();
    });
  }
}

// Reset UI state for creating a brand new project
function resetToNewProject() {
  state.currentProject = null;
  state.currentTranscript = null;
  state.activeClipId = null;
  videoPlayer.pause();
  videoPlayer.src = '';
  videoStage.style.display = 'none';
  timelineCard.style.display = 'none';
  mediaDropzone.style.display = 'flex';
  document.getElementById('active-project-name').textContent = 'Untitled Project';
  document.getElementById('video-specs-label').textContent = '';
  renderClipsDeck();
  showToast('Ready for new project. Choose a video to begin.', 'info');
}

// Media Selection & Loading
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

async function loadVideoFile(filePath) {
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    log('warn', `loadVideoFile called with invalid filePath: ${filePath}`);
    showToast('Please select a valid video file.', 'warning');
    return;
  }

  log('info', `Loading media file: ${filePath}`);
  showToast('Inspecting video metadata...', 'info');

  try {
    const probeRes = await window.api.probeMedia(filePath);
    const meta = probeRes.metadata;

    // Check duration limit warning (> 2 hours)
    if (meta.duration_ms > 7200000) {
      showToast('Warning: Video is longer than 2 hours. Processing may take longer.', 'warning');
    }

    if (videoPlayer) {
      videoPlayer.pause();
    }

    // Initialize project manifest using user preferences
    const projectName = meta.file_name.replace(/\.[^/.]+$/, "");
    const prefClipCount = parseInt(document.getElementById('setting-clip-count').value, 10) || 10;
    const prefMinDur = parseInt(document.getElementById('setting-min-dur').value, 10) || 15;
    const prefMaxDur = parseInt(document.getElementById('setting-max-dur').value, 10) || 60;
    const prefGpu = document.getElementById('setting-gpu').value || 'auto';

    state.currentProject = {
      version: '1.0.0',
      project_id: `proj_${Date.now()}`,
      name: projectName,
      created_at: new Date().toISOString(),
      last_modified: new Date().toISOString(),
      source_media: meta,
      settings: {
        aspect_ratio: '9:16',
        resolution: '1080p',
        crop_x_percent: 0.5,
        genre: document.getElementById('genre-select').value || 'general',
        clip_count: prefClipCount,
        min_duration_sec: prefMinDur,
        max_duration_sec: prefMaxDur,
        subtitle_style: {
          preset: 'tiktok_pop',
          burn_in: true,
          export_srt: true,
          font_family: 'Arial',
          font_size: 28,
          primary_color: '#FFFFFF',
          highlight_color: '#FFE600',
          stroke_color: '#000000',
          stroke_width: 4,
          position: 'bottom',
          margin_bottom: 80,
          karaoke_effect: true
        },
        gpu_acceleration: prefGpu,
        output_directory: state.exportDir
      },
      clips: []
    };

    document.getElementById('active-project-name').textContent = projectName;
    document.getElementById('video-specs-label').textContent = `${meta.width}x${meta.height} | ${meta.fps}fps | ${meta.video_codec.toUpperCase()}`;

    // Load video element with encoded local URI
    videoPlayer.src = toLocalVideoUrl(meta.file_path);
    mediaDropzone.style.display = 'none';
    videoStage.style.display = 'flex';
    timelineCard.style.display = 'flex';

    updateCropOverlay();
    applySubtitlePresetStyle();
    showToast(`Loaded ${meta.file_name} (${formatShortTime(meta.duration_ms)})`, 'success');

    // Prompt user to transcribe
    setTimeout(() => {
      startTranscription();
    }, 500);

  } catch (err) {
    log('error', `Media probe failed: ${err.message}`);
    showToast(`Failed to open media: ${err.message}`, 'error');
  }
}

// Transcription with Live Progress Tracking
async function startTranscription() {
  if (!state.currentProject) return;
  if (state.isTranscribing) {
    showToast('Transcription is already in progress, please wait...', 'info');
    return;
  }
  const videoPath = state.currentProject.source_media.file_path;
  const modelSize = document.getElementById('setting-whisper-model').value || 'base.en';
  const btnTranscribe = document.getElementById('btn-retranscribe');
  const statusPill = document.getElementById('transcribe-status-pill');

  state.isTranscribing = true;
  if (btnTranscribe) {
    btnTranscribe.disabled = true;
    btnTranscribe.textContent = '🎙️ Transcribing (0%)...';
  }
  if (statusPill) {
    statusPill.style.display = 'inline-block';
    statusPill.textContent = 'Extracting audio...';
  }

  log('info', `Starting speech transcription with Whisper (${modelSize})...`);
  showToast(`Extracting audio and transcribing (${modelSize})...`, 'info', 6000);

  // Poll progress from background worker
  const pollTimer = setInterval(async () => {
    try {
      if (!state.isTranscribing) return;
      const statusRes = await window.api.getTranscriptionStatus();
      if (statusRes && statusRes.percent !== undefined) {
        const pct = Math.round(statusRes.percent);
        if (btnTranscribe) {
          btnTranscribe.textContent = `🎙️ Transcribing (${pct}%)...`;
        }
        if (statusPill) {
          statusPill.textContent = `${pct}% — ${statusRes.message || 'Transcribing speech...'}`;
        }
      }
    } catch (e) {
      // Ignore transient polling errors
    }
  }, 600);

  try {
    const res = await window.api.transcribeMedia({
      video_path: videoPath,
      model_size: modelSize
    });

    state.currentTranscript = res.transcript;
    log('info', `Transcription complete. Found ${res.transcript.segments.length} segments.`);
    showToast(`Transcribed ${res.transcript.segments.length} speech segments! Ready for AI clipping.`, 'success');

    // Auto-save project state
    await window.api.saveProject(state.currentProject, state.currentTranscript);

  } catch (err) {
    log('error', `Transcription failed: ${err.message}`);
    showToast(`Transcription failed: ${err.message}`, 'error');
  } finally {
    state.isTranscribing = false;
    clearInterval(pollTimer);
    if (statusPill) {
      statusPill.style.display = 'none';
      statusPill.textContent = '';
    }
    if (btnTranscribe) {
      btnTranscribe.disabled = false;
      btnTranscribe.textContent = '🎙️ Retranscribe Audio';
    }
  }
}

// AI Modal & Handoff with Chunk Support
async function openAIModal() {
  if (!state.currentProject) {
    showToast('Please import a video file first.', 'warning');
    return;
  }
  if (!state.currentTranscript) {
    showToast('Video has not been transcribed yet. Running transcription...', 'info');
    await startTranscription();
    if (!state.currentTranscript) return;
  }
  if (!state.currentTranscript.segments || !state.currentTranscript.segments.length) {
    showToast('No speech detected in this video. AI clipping requires spoken dialogue.', 'warning', 6000);
    return;
  }

  state.currentChunkIndex = 0;
  await fetchAndDisplayChunk(0);
  openModal('modal-ai-handoff');
}

async function fetchAndDisplayChunk(chunkIdx) {
  const genre = document.getElementById('genre-select').value;
  const clipCount = parseInt(document.getElementById('setting-clip-count').value, 10) || 10;
  const minDur = parseInt(document.getElementById('setting-min-dur').value, 10) || 15;
  const maxDur = parseInt(document.getElementById('setting-max-dur').value, 10) || 60;

  try {
    const packetRes = await window.api.getManualHandoffPacket({
      transcript: state.currentTranscript,
      genre: genre,
      clip_count: clipCount,
      min_duration_sec: minDur,
      max_duration_sec: maxDur,
      chunk_index: chunkIdx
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
    log('error', `Failed to generate manual handoff packet: ${err.message}`);
    showToast(`Error: ${err.message}`, 'error');
  }
}

// Validate & Apply AI Clips
async function handleValidateAndApplyClips() {
  const isApiTab = document.getElementById('tab-provider-api').classList.contains('active');
  const mediaDurMs = state.currentProject.source_media.duration_ms;
  const minDur = parseInt(document.getElementById('setting-min-dur').value, 10) || 15;
  const maxDur = parseInt(document.getElementById('setting-max-dur').value, 10) || 60;

  if (isApiTab) {
    // Automated API call
    const provider = document.getElementById('api-provider-select').value;
    const apiKey = document.getElementById('api-key-input').value.trim();
    if (!apiKey) {
      showToast('Please enter your API Key.', 'warning');
      return;
    }

    showToast(`Calling ${provider.toUpperCase()} API...`, 'info', 10000);
    try {
      const packetText = document.getElementById('packet-preview-box').textContent;
      const res = await window.api.generateWithAPI({
        provider: provider,
        api_key: apiKey,
        prompt_text: packetText,
        media_duration_ms: mediaDurMs,
        min_duration_sec: minDur,
        max_duration_sec: maxDur
      });

      applyValidatedClips(res.clips);
      closeModal('modal-ai-handoff');
      showToast(`AI generated ${res.clips.length} viral clips!`, 'success');
    } catch (err) {
      log('error', `API Generation failed: ${err.message}`);
      showToast(`API call failed: ${err.message}`, 'error');
    }

  } else {
    // Manual handoff paste
    const rawText = document.getElementById('ai-json-input').value.trim();
    if (!rawText) {
      showToast('Please paste the JSON response returned by the AI.', 'warning');
      return;
    }

    try {
      const res = await window.api.validateAIResponse({
        raw_text: rawText,
        media_duration_ms: mediaDurMs,
        min_duration_sec: minDur,
        max_duration_sec: maxDur
      });

      applyValidatedClips(res.clips);
      closeModal('modal-ai-handoff');
      showToast(`Successfully validated and loaded ${res.clips.length} clips!`, 'success');
    } catch (err) {
      log('error', `Validation failed: ${err.message}`);
      showToast(`Validation error: ${err.message}`, 'error');
    }
  }
}

function applyValidatedClips(clips) {
  if (!state.currentProject) return;

  // In Quick Mode, auto-accept all suggested clips
  if (state.workflowMode === 'quick') {
    clips.forEach(c => c.status = 'accepted');
  }

  state.currentProject.clips = clips;
  renderClipsDeck();
  if (clips.length > 0) {
    selectClip(clips[0].id);
  }
  window.api.saveProject(state.currentProject, state.currentTranscript);
}

function getClipTranscriptText(clip) {
  if (!state.currentTranscript || !state.currentTranscript.segments) return '';
  return state.currentTranscript.segments
    .filter(s => s.end_ms > clip.start_ms && s.start_ms < clip.end_ms)
    .map(s => s.text)
    .join(' ');
}

let saveProjectTimer = null;
function debouncedSaveProject() {
  if (saveProjectTimer) clearTimeout(saveProjectTimer);
  saveProjectTimer = setTimeout(() => {
    if (state.currentProject) {
      window.api.saveProject(state.currentProject, state.currentTranscript);
    }
  }, 400);
}

// Render Clips Deck
function renderClipsDeck() {
  clipsListContainer.innerHTML = '';
  const clips = state.currentProject ? state.currentProject.clips : [];

  if (!clips || clips.length === 0) {
    clipsListContainer.appendChild(emptyStateDeck);
    acceptedCountBadge.textContent = '0';
    return;
  }

  const acceptedClips = clips.filter(c => c.status === 'accepted' || c.status === 'edited');
  acceptedCountBadge.textContent = String(acceptedClips.length);

  clips.forEach((clip, index) => {
    const card = document.createElement('div');
    card.className = `clip-card ${clip.id === state.activeClipId ? 'active' : ''}`;
    card.dataset.clipId = clip.id;

    const durSec = (clip.end_ms - clip.start_ms) / 1000.0;
    const scorePct = Math.round((clip.score || 0.85) * 100);
    const captionText = (clip.custom_subtitle_text !== undefined && clip.custom_subtitle_text !== null) ? clip.custom_subtitle_text : getClipTranscriptText(clip);

    card.innerHTML = `
      <div class="clip-card-header">
        <input type="text" class="clip-title-input" value="${clip.title}">
        <span class="score-badge">🔥 ${scorePct}% Viral Score</span>
      </div>

      <div class="clip-meta-row">
        <span class="clip-meta-pill">⏱ ${formatShortTime(clip.start_ms)} → ${formatShortTime(clip.end_ms)}</span>
        <span class="clip-meta-pill">Duration: ${durSec.toFixed(1)}s</span>
      </div>

      <div class="clip-rationale-text">
        <strong>Hook Reason:</strong> ${clip.rationale}
      </div>

      <div style="display: flex; flex-direction: column; gap: 4px;">
        <span style="font-size: 11px; color: var(--text-dim);">Captions & Subtitles:</span>
        <textarea class="clip-sub-input" placeholder="Edit caption text...">${captionText}</textarea>
      </div>

      <div class="clip-tags-row">
        ${(clip.tags || []).map(t => `<span class="tag-pill">#${t}</span>`).join('')}
      </div>

      <div class="clip-actions-deck">
        <div class="clip-status-indicator status-${clip.status}">
          Status: <strong>${clip.status.toUpperCase()}</strong>
        </div>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-icon btn-accept" title="Accept Clip" style="color: var(--success);">✓</button>
          <button class="btn btn-icon btn-reject" title="Reject Clip" style="color: var(--danger);">✕</button>
          <button class="btn btn-icon btn-export-single" title="Export this clip individually">⬇</button>
        </div>
      </div>
    `;

    // Events
    card.addEventListener('click', (e) => {
      if (!e.target.closest('button') && !e.target.closest('input') && !e.target.closest('textarea')) {
        selectClip(clip.id);
      }
    });

    const titleInput = card.querySelector('.clip-title-input');
    titleInput.addEventListener('change', (e) => {
      clip.title = e.target.value;
      debouncedSaveProject();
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
}

function selectClip(clipId) {
  state.activeClipId = clipId;
  const clip = getActiveClip();
  if (!clip) return;

  // Highlight card
  document.querySelectorAll('.clip-card').forEach(c => {
    c.classList.toggle('active', c.dataset.clipId === clipId);
  });

  const activeCard = document.querySelector(`.clip-card[data-clip-id="${clipId}"]`);
  if (activeCard) {
    activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Seek video player to clip start
  videoPlayer.currentTime = clip.start_ms / 1000.0;

  // Sync timeline sliders
  syncTimelineSlidersWithActiveClip();

  // Sync crop slider
  if (clip.crop_x_percent !== undefined) {
    cropSlider.value = Math.round(clip.crop_x_percent * 100);
    cropValLabel.textContent = `${Math.round(clip.crop_x_percent * 100)}%`;
    updateCropOverlay();
  }
}

function getActiveClip() {
  if (!state.currentProject || !state.currentProject.clips) return null;
  return state.currentProject.clips.find(c => c.id === state.activeClipId);
}

// Timeline & Sliders Synchronization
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

  // Update visual timeline highlight
  const leftPct = (clip.start_ms / totalDurMs) * 100;
  const widthPct = ((clip.end_ms - clip.start_ms) / totalDurMs) * 100;
  timelineClipRange.style.left = `${leftPct}%`;
  timelineClipRange.style.width = `${widthPct}%`;

  // Dynamically update metadata on active clip card in deck
  const activeCard = document.querySelector(`.clip-card[data-clip-id="${clip.id}"]`);
  if (activeCard) {
    const metaPills = activeCard.querySelectorAll('.clip-meta-pill');
    if (metaPills.length >= 2) {
      metaPills[0].textContent = `⏱ ${formatShortTime(clip.start_ms)} → ${formatShortTime(clip.end_ms)}`;
      metaPills[1].textContent = `Duration: ${durSec.toFixed(1)}s`;
    }
  }
}

function handleTrimSliderChange(e) {
  const clip = getActiveClip();
  if (!clip) return;

  const totalDurMs = state.currentProject ? state.currentProject.source_media.duration_ms : 7200000;
  let start = parseInt(trimStartSlider.value, 10);
  let end = parseInt(trimEndSlider.value, 10);

  if (start >= end) {
    if (e && e.target === trimEndSlider) {
      end = Math.min(totalDurMs, start + 1000);
      trimEndSlider.value = end;
    } else {
      start = Math.max(0, end - 1000);
      trimStartSlider.value = start;
    }
  }

  clip.start_ms = start;
  clip.end_ms = end;
  clip.status = 'edited';

  syncTimelineSlidersWithActiveClip();
  if (e && e.target === trimEndSlider) {
    videoPlayer.currentTime = end / 1000.0;
  } else {
    videoPlayer.currentTime = start / 1000.0;
  }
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
  showToast(`Trim Out set to ${formatShortTime(curMs)}`, 'info', 1500);
}

// Video Time Update & Real-Time Karaoke Subtitles
function handleVideoTimeUpdate() {
  const curMs = videoPlayer.currentTime * 1000;
  const totalMs = (Number.isFinite(videoPlayer.duration) && videoPlayer.duration > 0)
    ? videoPlayer.duration * 1000
    : (state.currentProject ? state.currentProject.source_media.duration_ms : 0);
  timecodeDisplay.textContent = `${formatMs(curMs)} / ${formatMs(totalMs)}`;

  // Update Playhead on timeline
  if (totalMs > 0) {
    const pct = (curMs / totalMs) * 100;
    timelinePlayhead.style.left = `${pct}%`;
    timelineProgress.style.width = `${pct}%`;
  }

  // Loop active clip if playing in review mode
  const activeClip = getActiveClip();
  if (activeClip && state.isPlaying) {
    if (curMs >= activeClip.end_ms) {
      videoPlayer.currentTime = activeClip.start_ms / 1000.0;
    }
  }

  // Render Subtitles Karaoke
  renderActiveSubtitles(curMs);
}

// Cached pointer for O(1) amortized subtitle segment lookups
let lastSegmentIndex = 0;

function findSegmentAtTime(curMs) {
  if (!state.currentTranscript || !state.currentTranscript.segments || state.currentTranscript.segments.length === 0) {
    return null;
  }
  const segs = state.currentTranscript.segments;
  const n = segs.length;

  // 1. O(1) amortized fast-path during normal forward playback
  if (lastSegmentIndex >= 0 && lastSegmentIndex < n) {
    const curSeg = segs[lastSegmentIndex];
    if (curMs >= curSeg.start_ms && curMs <= curSeg.end_ms) {
      return curSeg;
    }
    // Check immediate next sequential segment
    if (lastSegmentIndex + 1 < n) {
      const nextSeg = segs[lastSegmentIndex + 1];
      if (curMs >= nextSeg.start_ms && curMs <= nextSeg.end_ms) {
        lastSegmentIndex = lastSegmentIndex + 1;
        return nextSeg;
      }
    }
  }

  // 2. O(log N) binary search fallback when seeking or scrubbing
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

function renderActiveSubtitles(curMs) {
  // If active clip has a customized subtitle override, render that during the clip
  const activeClip = getActiveClip();
  if (activeClip && activeClip.custom_subtitle_text !== undefined && activeClip.custom_subtitle_text !== null && activeClip.custom_subtitle_text.trim() !== '') {
    if (curMs >= activeClip.start_ms && curMs <= activeClip.end_ms) {
      subtitleOverlay.style.display = 'flex';
      subtitleText.textContent = activeClip.custom_subtitle_text;
      return;
    }
  }

  const seg = findSegmentAtTime(curMs);
  if (!seg) {
    subtitleOverlay.style.display = 'none';
    return;
  }

  subtitleOverlay.style.display = 'flex';

  // If word timings present, render karaoke word-by-word
  if (seg.words && seg.words.length > 0) {
    const htmlWords = seg.words.map(w => {
      const isActive = curMs >= w.start_ms && curMs <= w.end_ms;
      return `<span class="${isActive ? 'subtitle-word-active' : 'subtitle-word-inactive'}">${w.word}</span>`;
    });
    subtitleText.innerHTML = htmlWords.join(' ');
  } else {
    subtitleText.textContent = seg.text;
  }
}

function applySubtitlePresetStyle() {
  const presetSelect = document.getElementById('preset-select');
  if (!presetSelect) return;
  const presetKey = presetSelect.value;
  const preset = state.presets[presetKey];
  if (!preset) return;

  subtitleOverlay.style.fontFamily = preset.font_family || 'Arial, sans-serif';
  subtitleOverlay.style.fontSize = `${preset.font_size || 28}px`;

  if (preset.position === 'center') {
    subtitleOverlay.style.bottom = '45%';
    subtitleOverlay.style.top = 'auto';
  } else if (preset.position === 'top') {
    subtitleOverlay.style.bottom = 'auto';
    subtitleOverlay.style.top = '10%';
  } else {
    subtitleOverlay.style.bottom = `${preset.margin_bottom || 80}px`;
    subtitleOverlay.style.top = 'auto';
  }

  if (preset.background_box) {
    subtitleText.style.background = preset.background_box;
    subtitleText.style.padding = '6px 16px';
    subtitleText.style.borderRadius = '8px';
  } else {
    subtitleText.style.background = 'transparent';
    subtitleText.style.padding = '0';
    subtitleText.style.borderRadius = '0';
  }

  document.documentElement.style.setProperty('--sub-active-color', preset.highlight_color || '#FFE600');
  document.documentElement.style.setProperty('--sub-primary-color', preset.primary_color || '#FFFFFF');
  document.documentElement.style.setProperty('--sub-stroke-color', preset.stroke_color || '#000000');
  document.documentElement.style.setProperty('--sub-stroke-width', `${preset.stroke_width || 4}px`);
}

// Visual Crop Guide Overlay
function updateCropOverlay() {
  const ratio = state.currentProject ? state.currentProject.settings.aspect_ratio : '9:16';
  const viewport = document.getElementById('video-viewport');
  const overlay = cropOverlay;
  const badge = document.getElementById('crop-badge');

  if (ratio === '16:9') {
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

// Transport Play/Pause
function togglePlayPause() {
  if (videoPlayer.paused) {
    videoPlayer.play();
  } else {
    videoPlayer.pause();
  }
}

// Export Operations
async function exportSingleClip(clip) {
  if (!state.currentProject) return;
  if (state.isExporting) {
    showToast('Another export is already in progress, please wait...', 'warning');
    return;
  }
  state.isExporting = true;
  showToast(`Exporting clip "${clip.title}"...`, 'info', 10000);
  log('info', `Exporting single clip: ${clip.id} (${clip.title})`);

  try {
    const res = await window.api.exportClip({
      source_media: state.currentProject.source_media,
      clip: clip,
      transcript: state.currentTranscript,
      settings: state.currentProject.settings,
      output_dir: state.exportDir
    });

    clip.export_status = 'completed';
    clip.exported_file_path = res.exported_file_path;
    renderClipsDeck();

    showToast(`Clip exported successfully! Saved to ${res.exported_file_path}`, 'success', 6000);
    log('info', `Export completed: ${res.exported_file_path}`);

  } catch (err) {
    log('error', `Export failed for clip ${clip.id}: ${err.message}`);
    showToast(`Export failed: ${err.message}`, 'error');
  } finally {
    state.isExporting = false;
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
    showToast('No accepted clips found. Mark clips with ✓ to accept.', 'warning');
    return;
  }

  state.isExporting = true;
  const btnExportAll = document.getElementById('btn-export-all');
  if (btnExportAll) {
    btnExportAll.disabled = true;
  }

  showToast(`Starting batch export of ${accepted.length} clips...`, 'info', 8000);
  log('info', `Starting batch export of ${accepted.length} accepted clips.`);

  try {
    for (let i = 0; i < accepted.length; i++) {
      const clip = accepted[i];
      showToast(`[${i + 1}/${accepted.length}] Exporting "${clip.title}"...`, 'info', 5000);

      try {
        const res = await window.api.exportClip({
          source_media: state.currentProject.source_media,
          clip: clip,
          transcript: state.currentTranscript,
          settings: state.currentProject.settings,
          output_dir: state.exportDir
        });

        clip.export_status = 'completed';
        clip.exported_file_path = res.exported_file_path;
        renderClipsDeck();

      } catch (err) {
        log('error', `Batch export failed on clip ${clip.id}: ${err.message}`);
      }
    }

    showToast(`Batch export completed! All clips saved in ${state.exportDir}`, 'success', 8000);
  } finally {
    state.isExporting = false;
    if (btnExportAll) {
      btnExportAll.disabled = false;
    }
  }
}

async function handleChangeExportDir() {
  const dir = await window.api.selectOutputDirectory();
  if (dir) {
    state.exportDir = dir;
    document.getElementById('export-path-label').textContent = `Export Dir: ${dir}`;
    showToast(`Output folder set to: ${dir}`, 'info');
  }
}

// Modal Handlers
function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
}

async function openProjectsModal() {
  openModal('modal-projects');
  const body = document.getElementById('projects-list-body');
  body.innerHTML = '<p style="color: var(--text-muted);">Loading projects...</p>';

  try {
    const res = await window.api.listProjects();
    const projects = res.projects || [];

    if (projects.length === 0) {
      body.innerHTML = '<p style="color: var(--text-dim); text-align: center; padding: 20px;">No saved projects found.</p>';
      return;
    }

    body.innerHTML = projects.map(p => `
      <div style="background: var(--bg-card); padding: 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
        <div>
          <strong>${p.name}</strong>
          <span style="font-size: 11px; background: rgba(56, 189, 248, 0.15); color: var(--accent); padding: 2px 6px; border-radius: 4px; margin-left: 6px;">${p.clip_count || 0} clips</span>
          <div style="font-size: 11px; color: var(--text-dim); margin-top: 2px;">
            ${p.source_video_path} (${p.media_exists ? '✓ Media Found' : '⚠️ Missing Media'})
          </div>
        </div>
        <div style="display: flex; gap: 6px;">
          ${!p.media_exists ? `<button class="btn btn-danger btn-relink" data-id="${p.project_id}" style="padding: 4px 8px; font-size: 11px;">Relink</button>` : ''}
          <button class="btn btn-primary btn-load-proj" data-id="${p.project_id}" style="padding: 4px 8px; font-size: 11px;">Load</button>
        </div>
      </div>
    `).join('');

    body.querySelectorAll('.btn-relink').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.target.getAttribute('data-id');
        const newPath = await window.api.openVideoFile();
        if (newPath) {
          try {
            await window.api.relinkMedia(id, newPath);
            showToast('Media relinked successfully!', 'success');
            await openProjectsModal();
          } catch (err) {
            showToast(`Relink failed: ${err.message}`, 'error');
          }
        }
      });
    });

    body.querySelectorAll('.btn-load-proj').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.target.getAttribute('data-id');
        const loaded = await window.api.loadProject(id);
        state.currentProject = loaded.manifest;
        state.currentTranscript = loaded.transcript;
        document.getElementById('active-project-name').textContent = state.currentProject.name;

        // Restore video player stage if media exists
        if (state.currentProject.source_media && state.currentProject.source_media.file_path) {
          const meta = state.currentProject.source_media;
          document.getElementById('video-specs-label').textContent = `${meta.width}x${meta.height} | ${meta.fps}fps | ${meta.video_codec.toUpperCase()}`;
          videoPlayer.src = toLocalVideoUrl(meta.file_path);
          mediaDropzone.style.display = 'none';
          videoStage.style.display = 'flex';
          timelineCard.style.display = 'flex';
          updateCropOverlay();
          applySubtitlePresetStyle();
        }

        renderClipsDeck();
        if (state.currentProject.clips && state.currentProject.clips.length > 0) {
          selectClip(state.currentProject.clips[0].id);
        }
        closeModal('modal-projects');
        showToast(`Loaded project: ${state.currentProject.name}`, 'success');
      });
    });

  } catch (err) {
    body.innerHTML = `<p style="color: var(--danger);">Failed to load projects: ${err.message}</p>`;
  }
}

// Tools Installation & Setup Manager
let currentToolsData = null;
let easySetupInterval = null;
let ffmpegInstallInterval = null;
let modelDownloadInterval = null;

async function openToolsModal() {
  openModal('modal-deps');
  await refreshToolsStatus();
}

async function refreshToolsStatus() {
  try {
    const res = await window.api.getToolsStatus();
    if (!res || !res.tools) return;
    const tools = res.tools;
    currentToolsData = tools;

    // 1. Storage Locations
    const ffPathEl = document.getElementById('display-ffmpeg-dir');
    if (ffPathEl) {
      ffPathEl.textContent = tools.ffmpeg.directory || 'Not configured (using system PATH)';
    }
    const whPathEl = document.getElementById('display-whisper-dir');
    if (whPathEl) {
      whPathEl.textContent = tools.whisper.storage_dir || 'Default Hugging Face Cache';
    }

    // 2. FFmpeg Card
    const ffBadge = document.getElementById('ffmpeg-status-badge');
    const ffInfo = document.getElementById('ffmpeg-info-text');
    if (tools.ffmpeg.installed) {
      if (ffBadge) {
        ffBadge.textContent = 'Installed ✓';
        ffBadge.style.background = 'rgba(16, 185, 129, 0.15)';
        ffBadge.style.color = 'var(--success)';
      }
      if (ffInfo) {
        ffInfo.innerHTML = `
          <div><strong>Version:</strong> ${tools.ffmpeg.version}</div>
          <div style="margin-top: 2px;"><strong>Path:</strong> <code>${tools.ffmpeg.ffmpeg_path}</code></div>
          <div style="margin-top: 2px;"><strong>Probe:</strong> ${tools.ffmpeg.ffprobe_available ? '<span style="color:var(--success);">Available ✓</span>' : '<span style="color:var(--danger);">Missing ffprobe</span>'}</div>
        `;
      }
    } else {
      if (ffBadge) {
        ffBadge.textContent = 'Missing ✕';
        ffBadge.style.background = 'rgba(239, 68, 68, 0.15)';
        ffBadge.style.color = 'var(--danger)';
      }
      if (ffInfo) {
        ffInfo.innerHTML = '<span style="color: var(--danger);">FFmpeg binaries not found. Click "Download & Install FFmpeg" below or run One-Click Setup.</span>';
      }
    }

    // 3. Whisper Models List
    const modelsListContainer = document.getElementById('whisper-models-list');
    if (modelsListContainer && tools.whisper && tools.whisper.models) {
      modelsListContainer.innerHTML = tools.whisper.models.map(m => `
        <div class="tool-model-item">
          <div class="tool-model-info">
            <div class="tool-model-title">
              <span>${m.name}</span>
              ${m.installed ? '<span class="score-badge" style="background: rgba(16, 185, 129, 0.15); color: var(--success); padding: 2px 6px; font-size: 10px;">Installed ✓</span>' : '<span style="font-size: 10px; color: var(--text-dim);">~' + m.size_mb + ' MB</span>'}
            </div>
            <div class="tool-model-desc">${m.description}</div>
          </div>
          <div>
            <button class="btn btn-sm ${m.installed ? '' : 'btn-primary'} btn-dl-model" data-model="${m.id}" style="font-size: 11px;">
              ${m.installed ? '↺ Re-download' : '⬇ Download'}
            </button>
          </div>
        </div>
      `).join('');

      modelsListContainer.querySelectorAll('.btn-dl-model').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const modelId = e.target.getAttribute('data-model');
          handleDownloadWhisperModel(modelId);
        });
      });
    }

    // Update settings dropdown with installed model annotations
    const settingModelSelect = document.getElementById('setting-whisper-model');
    if (settingModelSelect && tools.whisper && tools.whisper.models) {
      const currentVal = settingModelSelect.value;
      Array.from(settingModelSelect.options).forEach(opt => {
        const m = tools.whisper.models.find(x => x.id === opt.value);
        if (m) {
          opt.textContent = m.installed ? `${opt.value} (Installed ✓)` : `${opt.value} (~${m.size_mb} MB)`;
        }
      });
      settingModelSelect.value = currentVal;
    }

  } catch (err) {
    log('error', `Failed to load tools status: ${err.message}`);
    showToast(`Failed to query tools status: ${err.message}`, 'error');
  }
}

async function handleBrowseFFmpegDir() {
  const dir = await window.api.selectDirectoryWithTitle('Select Folder for FFmpeg Binaries (ffmpeg.exe, ffprobe.exe)');
  if (dir) {
    try {
      await window.api.setToolsPaths({ ffmpeg_dir: dir });
      showToast(`FFmpeg directory updated to: ${dir}`, 'success');
      await refreshToolsStatus();
    } catch (err) {
      showToast(`Error setting FFmpeg path: ${err.message}`, 'error');
    }
  }
}

async function handleResetFFmpegDir() {
  try {
    await window.api.setToolsPaths({ ffmpeg_dir: '' });
    showToast('Reset FFmpeg to project default bin/ffmpeg', 'info');
    await refreshToolsStatus();
  } catch (err) {
    showToast(`Error resetting path: ${err.message}`, 'error');
  }
}

async function handleBrowseWhisperDir() {
  const dir = await window.api.selectDirectoryWithTitle('Select Storage Folder for Whisper Models');
  if (dir) {
    try {
      await window.api.setToolsPaths({ whisper_models_dir: dir });
      showToast(`Whisper models storage updated to: ${dir}`, 'success');
      await refreshToolsStatus();
    } catch (err) {
      showToast(`Error setting models storage: ${err.message}`, 'error');
    }
  }
}

async function handleResetWhisperDir() {
  try {
    await window.api.setToolsPaths({ whisper_models_dir: '' });
    showToast('Reset Whisper models to standard Hugging Face hub cache', 'info');
    await refreshToolsStatus();
  } catch (err) {
    showToast(`Error resetting models cache: ${err.message}`, 'error');
  }
}

async function handleOpenFFmpegFolder() {
  if (currentToolsData && currentToolsData.ffmpeg && currentToolsData.ffmpeg.directory) {
    window.api.openFolder(currentToolsData.ffmpeg.directory);
  } else {
    showToast('FFmpeg directory not configured.', 'warning');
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

  showToast('Starting One-Click Easy Setup...', 'info');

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

        if (st.status === 'completed') {
          clearInterval(easySetupInterval);
          if (btn) btn.disabled = false;
          showToast('🎉 Easy Setup completed successfully! All tools are ready.', 'success', 6000);
          await refreshToolsStatus();
          setTimeout(() => {
            if (progBox) progBox.style.display = 'none';
          }, 3000);
        } else if (st.status === 'error') {
          clearInterval(easySetupInterval);
          if (btn) btn.disabled = false;
          showToast(`Easy Setup failed: ${st.error || st.message}`, 'error');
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
  if (progMsg) progMsg.textContent = 'Starting FFmpeg installation...';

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
          }, 3000);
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

async function handleDownloadWhisperModel(modelId) {
  const progBox = document.getElementById('model-progress-box');
  const progMsg = document.getElementById('model-progress-msg');
  const progPct = document.getElementById('model-progress-pct');
  const progBar = document.getElementById('model-progress-bar');

  if (progBox) progBox.style.display = 'flex';
  if (progBar) progBar.style.width = '5%';
  if (progPct) progPct.textContent = '5%';
  if (progMsg) progMsg.textContent = `Connecting to download ${modelId}...`;

  showToast(`Downloading Whisper model (${modelId})...`, 'info', 5000);

  try {
    await window.api.downloadWhisperModel({ model_id: modelId });

    if (modelDownloadInterval) clearInterval(modelDownloadInterval);
    modelDownloadInterval = setInterval(async () => {
      try {
        const st = await window.api.getDownloadModelStatus();
        if (!st) return;

        const pct = Math.round(st.percent || 0);
        if (progBar) progBar.style.width = `${pct}%`;
        if (progPct) progPct.textContent = `${pct}%`;
        if (progMsg) progMsg.textContent = st.message || `Downloading ${modelId}...`;

        if (st.status === 'completed') {
          clearInterval(modelDownloadInterval);
          showToast(`Model ${modelId} downloaded successfully!`, 'success', 5000);
          await refreshToolsStatus();
          setTimeout(() => {
            if (progBox) progBox.style.display = 'none';
          }, 3000);
        } else if (st.status === 'error') {
          clearInterval(modelDownloadInterval);
          showToast(`Model download failed: ${st.error || st.message}`, 'error');
        }
      } catch (e) {}
    }, 600);

  } catch (err) {
    showToast(`Error starting model download: ${err.message}`, 'error');
  }
}

// Start app
window.addEventListener('DOMContentLoaded', init);

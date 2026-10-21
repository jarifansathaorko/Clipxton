// AI Clipper — Frontend Application Controller (renderer.js)

let state = {
  currentProject: null,
  currentTranscript: null,
  activeClipId: null,
  presets: {},
  templates: {},
  logs: [],
  exportDir: 'exports',
  isPlaying: false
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
  toast.className = `toast ${type === 'error' ? 'toast-error' : (type === 'success' ? 'toast-success' : '')}`;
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

// Initialize Application
async function init() {
  log('info', 'Initializing AI Clipper UI...');
  try {
    const health = await window.api.getWorkerHealth();
    log('info', `Worker connected. FFmpeg: ${health.ffmpeg_available ? 'Available' : 'Missing'}, Encoders: ${health.hardware_acceleration.encoders_found.join(', ')}`);
    
    state.presets = (await window.api.getCaptionPresets()).presets || {};
    state.templates = (await window.api.getPromptTemplates()).genres || {};
    log('info', `Loaded ${Object.keys(state.presets).length} caption presets and ${Object.keys(state.templates).length} prompt templates.`);
  } catch (err) {
    log('error', `Failed to connect to background worker: ${err.message}`);
    showToast('Could not connect to Python background worker. Check logs.', 'error');
  }

  setupEventListeners();
}

// Setup Event Listeners
function setupEventListeners() {
  // Video browse & dropzone
  document.getElementById('btn-browse-video').addEventListener('click', handleSelectVideo);
  mediaDropzone.addEventListener('click', handleSelectVideo);
  
  mediaDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    mediaDropzone.classList.add('dragover');
  });
  mediaDropzone.addEventListener('dragleave', () => mediaDropzone.classList.remove('dragover'));
  mediaDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    mediaDropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      loadVideoFile(e.dataTransfer.files[0].path);
    }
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
    if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      togglePlayPause();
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
  document.getElementById('btn-open-deps').addEventListener('click', openDepsModal);
  document.getElementById('btn-open-logs').addEventListener('click', () => openModal('modal-logs'));
  document.getElementById('btn-refresh-deps').addEventListener('click', openDepsModal);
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
    }
  });
}

// Media Selection & Loading
async function handleSelectVideo() {
  const filePath = await window.api.openVideoFile();
  if (filePath) {
    await loadVideoFile(filePath);
  }
}

async function loadVideoFile(filePath) {
  log('info', `Loading media file: ${filePath}`);
  showToast('Inspecting video metadata...', 'info');

  try {
    const probeRes = await window.api.probeMedia(filePath);
    const meta = probeRes.metadata;

    // Check duration limit warning (> 2 hours)
    if (meta.duration_ms > 7200000) {
      showToast('Warning: Video is longer than 2 hours. Processing may take longer.', 'warning');
    }

    // Initialize project manifest
    const projectName = meta.file_name.replace(/\.[^/.]+$/, "");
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
        clip_count: 10,
        min_duration_sec: 15,
        max_duration_sec: 60,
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
        gpu_acceleration: 'auto',
        output_directory: state.exportDir
      },
      clips: []
    };

    document.getElementById('active-project-name').textContent = projectName;
    document.getElementById('video-specs-label').textContent = `${meta.width}x${meta.height} | ${meta.fps}fps | ${meta.video_codec.toUpperCase()}`;

    // Load video element
    videoPlayer.src = `file://${meta.file_path}`;
    mediaDropzone.style.display = 'none';
    videoStage.style.display = 'flex';
    timelineCard.style.display = 'flex';

    updateCropOverlay();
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

// Transcription
async function startTranscription() {
  if (!state.currentProject) return;
  const videoPath = state.currentProject.source_media.file_path;
  const modelSize = document.getElementById('setting-whisper-model').value || 'base.en';

  log('info', `Starting speech transcription with Whisper (${modelSize})...`);
  showToast(`Extracting audio and transcribing (${modelSize})...`, 'info', 6000);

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
  }
}

// AI Modal & Handoff
async function openAIModal() {
  if (!state.currentProject) {
    showToast('Please import a video file first.', 'warning');
    return;
  }
  if (!state.currentTranscript || !state.currentTranscript.segments.length) {
    showToast('Video has not been transcribed yet. Running transcription...', 'info');
    await startTranscription();
    if (!state.currentTranscript) return;
  }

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
      max_duration_sec: maxDur
    });

    document.getElementById('packet-preview-box').textContent = packetRes.packet.packet_text;
    openModal('modal-ai-handoff');
  } catch (err) {
    log('error', `Failed to generate manual handoff packet: ${err.message}`);
    showToast(`Error: ${err.message}`, 'error');
  }
}

// Validate & Apply AI Clips
async function handleValidateAndApplyClips() {
  const isApiTab = document.getElementById('tab-provider-api').classList.contains('active');
  const mediaDurMs = state.currentProject.source_media.duration_ms;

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
        media_duration_ms: mediaDurMs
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
        media_duration_ms: mediaDurMs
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
  state.currentProject.clips = clips;
  renderClipsDeck();
  if (clips.length > 0) {
    selectClip(clips[0].id);
  }
  window.api.saveProject(state.currentProject, state.currentTranscript);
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

  const acceptedClips = clips.filter(c => c.status === 'accepted');
  acceptedCountBadge.textContent = String(acceptedClips.length);

  clips.forEach((clip, index) => {
    const card = document.createElement('div');
    card.className = `clip-card ${clip.id === state.activeClipId ? 'active' : ''}`;
    card.dataset.clipId = clip.id;

    const durSec = (clip.end_ms - clip.start_ms) / 1000.0;
    const scorePct = Math.round((clip.score || 0.85) * 100);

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
      if (!e.target.closest('button') && !e.target.closest('input')) {
        selectClip(clip.id);
      }
    });

    const titleInput = card.querySelector('.clip-title-input');
    titleInput.addEventListener('change', (e) => {
      clip.title = e.target.value;
      window.api.saveProject(state.currentProject, state.currentTranscript);
    });

    card.querySelector('.btn-accept').addEventListener('click', (e) => {
      e.stopPropagation();
      clip.status = 'accepted';
      renderClipsDeck();
      window.api.saveProject(state.currentProject, state.currentTranscript);
    });

    card.querySelector('.btn-reject').addEventListener('click', (e) => {
      e.stopPropagation();
      clip.status = 'rejected';
      renderClipsDeck();
      window.api.saveProject(state.currentProject, state.currentTranscript);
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
}

function handleTrimSliderChange() {
  const clip = getActiveClip();
  if (!clip) return;

  let start = parseInt(trimStartSlider.value, 10);
  let end = parseInt(trimEndSlider.value, 10);

  if (start >= end) {
    start = Math.max(0, end - 1000);
    trimStartSlider.value = start;
  }

  clip.start_ms = start;
  clip.end_ms = end;
  clip.status = 'edited';

  syncTimelineSlidersWithActiveClip();
  videoPlayer.currentTime = start / 1000.0;
}

// Video Time Update & Real-Time Karaoke Subtitles
function handleVideoTimeUpdate() {
  const curMs = videoPlayer.currentTime * 1000;
  const totalMs = (videoPlayer.duration || 0) * 1000;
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

function renderActiveSubtitles(curMs) {
  if (!state.currentTranscript || !state.currentTranscript.segments) {
    subtitleOverlay.style.display = 'none';
    return;
  }

  // Find overlapping segment
  const seg = state.currentTranscript.segments.find(s => curMs >= s.start_ms && curMs <= s.end_ms);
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
  }
}

async function handleExportAllAcceptedClips() {
  if (!state.currentProject) return;
  const accepted = state.currentProject.clips.filter(c => c.status === 'accepted');

  if (accepted.length === 0) {
    showToast('No accepted clips found. Mark clips with ✓ to accept.', 'warning');
    return;
  }

  showToast(`Starting batch export of ${accepted.length} clips...`, 'info', 8000);
  log('info', `Starting batch export of ${accepted.length} accepted clips.`);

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

    body.querySelectorAll('.btn-load-proj').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.target.getAttribute('data-id');
        const loaded = await window.api.loadProject(id);
        state.currentProject = loaded.manifest;
        state.currentTranscript = loaded.transcript;
        document.getElementById('active-project-name').textContent = state.currentProject.name;
        renderClipsDeck();
        closeModal('modal-projects');
        showToast(`Loaded project: ${state.currentProject.name}`, 'success');
      });
    });

  } catch (err) {
    body.innerHTML = `<p style="color: var(--danger);">Failed to load projects: ${err.message}</p>`;
  }
}

async function openDepsModal() {
  openModal('modal-deps');
  const details = document.getElementById('deps-details');
  details.innerHTML = '<p>Checking environment...</p>';

  try {
    const health = await window.api.getWorkerHealth();
    details.innerHTML = `
      <div style="background: var(--bg-card); padding: 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); display: flex; flex-direction: column; gap: 6px;">
        <div><strong>Worker Status:</strong> <span style="color: var(--success);">${health.status.toUpperCase()} (v${health.version})</span></div>
        <div><strong>FFmpeg Binary:</strong> ${health.ffmpeg_available ? '<span style="color: var(--success);">Installed</span>' : '<span style="color: var(--danger);">Missing</span>'} (${health.ffmpeg_path})</div>
        <div><strong>Hardware Encoders:</strong> <span style="color: var(--primary);">${health.hardware_acceleration.encoders_found.join(', ') || 'CPU only'}</span></div>
        <div><strong>Active Default Encoder:</strong> <span style="color: var(--warning);">${health.hardware_acceleration.recommended_encoder}</span></div>
      </div>
    `;
  } catch (err) {
    details.innerHTML = `<p style="color: var(--danger);">Worker unreachable: ${err.message}</p>`;
  }
}

// Start app
window.addEventListener('DOMContentLoaded', init);

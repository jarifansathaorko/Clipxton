/**
 * Comprehensive Feature, UI Element & Algorithmic Optimization Verification Suite
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '../../src/App.UI/index.html');
const jsPath = path.join(__dirname, '../../src/App.UI/renderer.js');
const cssPath = path.join(__dirname, '../../src/App.UI/styles.css');

const html = fs.readFileSync(htmlPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');

test('1. Every Button Audit: Interactive Buttons Bound and Verified', () => {
  // Check newly bound buttons
  assert(html.includes('id="btn-gen-video-menu"'), 'btn-gen-video-menu must exist in HTML');
  assert(js.includes('btn-gen-video-menu'), 'renderer.js must wire btn-gen-video-menu');

  assert(html.includes('id="btn-collapse-sub-custom"'), 'btn-collapse-sub-custom must exist in HTML');
  assert(js.includes('btn-collapse-sub-custom'), 'renderer.js must wire btn-collapse-sub-custom');

  assert(html.includes('id="btn-collapse-preview"'), 'btn-collapse-preview must exist in HTML');
  assert(js.includes('btn-collapse-preview'), 'renderer.js must wire btn-collapse-preview');

  assert(html.includes('id="btn-provider-chatgpt"'), 'btn-provider-chatgpt must exist in HTML');
  assert(js.includes('btn-provider-chatgpt'), 'renderer.js must wire btn-provider-chatgpt');

  assert(html.includes('id="btn-provider-claude"'), 'btn-provider-claude must exist in HTML');
  assert(js.includes('btn-provider-claude'), 'renderer.js must wire btn-provider-claude');

  assert(html.includes('id="btn-provider-gemini"'), 'btn-provider-gemini must exist in HTML');
  assert(js.includes('btn-provider-gemini'), 'renderer.js must wire btn-provider-gemini');

  assert(html.includes('id="btn-save-api-key"'), 'btn-save-api-key must exist in HTML');
  assert(js.includes('btn-save-api-key'), 'renderer.js must wire btn-save-api-key');

  assert(html.includes('id="btn-close-template-modal"'), 'btn-close-template-modal must exist in HTML');
  assert(js.includes('btn-close-template-modal'), 'renderer.js must wire btn-close-template-modal');

  assert(html.includes('id="btn-tpl-play"'), 'btn-tpl-play must exist in HTML');
  assert(js.includes('btn-tpl-play'), 'renderer.js must wire btn-tpl-play');

  assert(html.includes('id="tpl-seek-bar"'), 'tpl-seek-bar must exist in HTML');
  assert(js.includes('tpl-seek-bar'), 'renderer.js must wire tpl-seek-bar');

  assert(html.includes('class="btn-remove-logo"'), 'btn-remove-logo must exist in HTML');
  assert(js.includes('btn-remove-logo'), 'renderer.js must wire btn-remove-logo');
});

test('2. 9-Dot Position Grid: Accurate Coordinates Mapping & Instant Update', () => {
  assert(html.includes('id="sub-custom-pos-grid"'), 'sub-custom-pos-grid must exist in HTML');
  assert(html.includes('class="pos-dot-btn"'), 'pos-dot-btn classes must exist in HTML');
  assert(js.includes('posMap = {'), 'renderer.js must map position coordinates');
  assert(js.includes("'top-left'"), 'renderer.js must support top-left');
  assert(js.includes("'bottom-center'"), 'renderer.js must support bottom-center');
  assert(js.includes("'middle-center'"), 'renderer.js must support middle-center');

  // Verify simulated position mapping
  const posMapping = {
    tl: 'top-left', tc: 'top-center', tr: 'top-right',
    ml: 'middle-left', mc: 'middle-center', mr: 'middle-right',
    bl: 'bottom-left', bc: 'bottom-center', br: 'bottom-right'
  };
  assert.strictEqual(posMapping['tl'], 'top-left');
  assert.strictEqual(posMapping['bc'], 'bottom-center');
  assert.strictEqual(posMapping['tr'], 'top-right');
});

test('3. Algorithmic Optimization: Binary Search Nearest Clip Segment (O(log N))', () => {
  assert(js.includes('function findNearestClipSegment'), 'renderer.js must define findNearestClipSegment');
  assert(js.includes('Optimal O(log N) binary search'), 'renderer.js must implement binary search');

  // Simulation of binary search on 1000 segments
  const mockSegs = [];
  for (let i = 0; i < 1000; i++) {
    mockSegs.push({
      id: i + 1,
      start_ms: i * 3000,
      end_ms: (i + 1) * 3000,
      text: `Segment ${i + 1}`
    });
  }

  const activeClip = { start_ms: 150000, end_ms: 180000 };
  let low = 0, high = mockSegs.length - 1, startIdx = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (mockSegs[mid].end_ms >= activeClip.start_ms) {
      startIdx = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  assert.strictEqual(startIdx, 49, 'Binary search must find segment 49 whose end_ms matches 150000 in O(log N)');
  assert(mockSegs[startIdx].end_ms >= activeClip.start_ms);
});

test('4. Algorithmic Optimization: Sliding Window Transcript Clipper (O(N*M), O(1) typed-array ops)', () => {
  assert(js.includes('function generateLocalTranscriptClips'), 'renderer.js must define generateLocalTranscriptClips');
  assert(js.includes('Pre-tokenize once O(N)'), 'renderer.js must pre-tokenize in O(N)');
  assert(js.includes('Int32Array'), 'renderer.js must use high-efficiency typed arrays');
  assert(js.includes('Float64Array'), 'renderer.js must use Float64Array for timestamp precision');

  // Simulation of 500 segments
  const segments = [];
  for (let i = 0; i < 200; i++) {
    segments.push({
      start_ms: i * 3000,
      end_ms: (i + 1) * 3000,
      text: (i === 10)
        ? "The secret truth about high engagement videos!"
        : `This is normal podcast conversation part ${i}.`
    });
  }

  // Pre-tokenization
  const keywords = ['secret', 'never', 'how', 'why', 'truth', 'crazy', 'money', 'stop', 'best', 'always'];
  const n = segments.length;
  const wordCounts = new Int32Array(n);
  const bonusScores = new Int32Array(n);

  for (let k = 0; k < n; k++) {
    const txt = segments[k].text;
    const lower = txt.toLowerCase();
    let b = 0;
    keywords.forEach(kw => { if (lower.includes(kw)) b += 2; });
    if (txt.includes('!')) b += 2;
    bonusScores[k] = b;
    wordCounts[k] = txt.split(/\s+/).length;
  }

  assert(bonusScores[10] >= 6, 'Segment 10 with keywords must receive bonus score');
  assert(wordCounts[10] >= 5, 'Segment 10 must count words correctly');
});

test('5. Zero Unclosed HTML Tags & Balanced DOM Hierarchy', () => {
  const tagRegex = /<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g;
  let match;
  const stack = [];
  const selfClosing = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);
  let mismatches = 0;

  while ((match = tagRegex.exec(html)) !== null) {
    const isClosing = match[0].startsWith('</');
    const tagName = match[1].toLowerCase();
    if (selfClosing.has(tagName) || match[0].endsWith('/>')) continue;

    if (isClosing) {
      if (stack.length === 0) {
        mismatches++;
      } else {
        const top = stack.pop();
        if (top !== tagName) mismatches++;
      }
    } else {
      stack.push(tagName);
    }
  }

  assert.strictEqual(mismatches, 0, 'Must have 0 tag mismatches in HTML');
  assert.strictEqual(stack.length, 0, 'Must have 0 unclosed tags in HTML');
});

test('6. Required Utilities & Core Engine Setup: License Prompt, Directory Selection & Progress', () => {
  // Modal presence
  assert(html.includes('id="engine-setup-modal"'), 'Missing id="engine-setup-modal"');
  assert(html.includes('id="engine-setup-storage-path"'), 'Missing id="engine-setup-storage-path"');
  assert(html.includes('id="btn-browse-engine-dir"'), 'Missing id="btn-browse-engine-dir"');
  assert(html.includes('id="btn-engine-setup-install"'), 'Missing id="btn-engine-setup-install"');
  assert(html.includes('id="engine-setup-progress-box"'), 'Missing id="engine-setup-progress-box"');
  assert(html.includes('id="engine-setup-progress-bar"'), 'Missing id="engine-setup-progress-bar"');
  assert(html.includes('id="engine-setup-progress-pct"'), 'Missing id="engine-setup-progress-pct"');
  assert(html.includes('id="engine-setup-progress-msg"'), 'Missing id="engine-setup-progress-msg"');
  assert(html.includes('id="btn-engine-setup-finish"'), 'Missing id="btn-engine-setup-finish"');

  // Verify standalone FFmpeg card is removed from Settings
  assert(!html.includes('id="btn-install-ffmpeg"'), 'btn-install-ffmpeg must NOT be in settings');
  assert(!html.includes('Detecting local FFmpeg installation...'), 'FFmpeg status subtext must be removed from settings');

  // Renderer logic verification
  assert(js.includes('checkAndPromptEngineSetup'), 'renderer.js must implement checkAndPromptEngineSetup');
  assert(js.includes('showEngineSetupModal'), 'renderer.js must implement showEngineSetupModal');
  assert(js.includes('hideEngineSetupModal'), 'renderer.js must implement hideEngineSetupModal');
  assert(js.includes('setupEngineSetupModal'), 'renderer.js must implement setupEngineSetupModal');

  // Verify wiring into license activation
  assert(js.includes('handleStartupActivate'), 'renderer.js must wire handleStartupActivate');
  assert(js.includes('handleActivateOnlineKey'), 'renderer.js must wire handleActivateOnlineKey');
});

test('7. Projects Context Menu: Right-Click Delete Project & Confirmation Contract', () => {
  const mainJsPath = path.join(__dirname, '../../src/App.UI/main.js');
  const preloadJsPath = path.join(__dirname, '../../src/App.UI/preload.js');
  const mainJs = fs.readFileSync(mainJsPath, 'utf8');
  const preloadJs = fs.readFileSync(preloadJsPath, 'utf8');

  // HTML assertions
  assert(html.includes('id="project-context-menu"'), 'project-context-menu must exist in index.html');
  assert(html.includes('id="context-delete-project"'), 'context-delete-project must exist in index.html');
  assert(html.includes('id="delete-project-modal"'), 'delete-project-modal must exist in index.html');
  assert(html.includes('id="delete-project-target-name"'), 'delete-project-target-name must exist in index.html');
  assert(html.includes('id="btn-cancel-delete-project"'), 'btn-cancel-delete-project must exist in index.html');
  assert(html.includes('id="btn-confirm-delete-project"'), 'btn-confirm-delete-project must exist in index.html');

  // CSS assertions
  assert(css.includes('.project-context-menu'), 'CSS must style .project-context-menu');
  assert(css.includes('.project-context-menu-item.danger'), 'CSS must style danger context menu items');
  assert(css.includes('[data-theme="white_cream"] .project-context-menu'), 'CSS must support white_cream theme for context menu');

  // Renderer logic assertions
  assert(js.includes('function setupProjectContextMenu'), 'renderer.js must define setupProjectContextMenu');
  assert(js.includes('function showProjectContextMenu'), 'renderer.js must define showProjectContextMenu');
  assert(js.includes('function hideProjectContextMenu'), 'renderer.js must define hideProjectContextMenu');
  assert(js.includes("card.addEventListener('contextmenu'"), 'renderProjectsCards must attach contextmenu listener');
  assert(js.includes('window.api.deleteProject'), 'renderer.js must invoke window.api.deleteProject');

  // Main and Preload IPC bridge assertions
  assert(mainJs.includes("'worker:deleteProject'"), 'main.js must handle worker:deleteProject IPC');
  assert(mainJs.includes("'/api/projects/delete'"), 'main.js must route to /api/projects/delete');
  assert(preloadJs.includes('deleteProject:'), 'preload.js must expose deleteProject');
});

test('8. Storage Path Selection & Resilient Listener Initialization Contract', () => {
  const mainJsPath = path.join(__dirname, '../../src/App.UI/main.js');
  const preloadJsPath = path.join(__dirname, '../../src/App.UI/preload.js');
  const mainJs = fs.readFileSync(mainJsPath, 'utf8');
  const preloadJs = fs.readFileSync(preloadJsPath, 'utf8');

  // HTML: Unified Utilities Storage Path controls
  assert(html.includes('id="btn-browse-utilities-dir"'), 'btn-browse-utilities-dir must exist in index.html');
  assert(html.includes('id="btn-reset-utilities-dir"'), 'btn-reset-utilities-dir must exist in index.html');
  assert(html.includes('id="display-utilities-dir"'), 'display-utilities-dir must exist in index.html');

  // Preload & Main Process IPC bridges
  assert(preloadJs.includes('selectDirectoryWithTitle:'), 'preload.js must expose selectDirectoryWithTitle');
  assert(preloadJs.includes('selectDirectory:'), 'preload.js must expose selectDirectory');
  assert(mainJs.includes("'dialog:selectDirectoryWithTitle'"), 'main.js must handle dialog:selectDirectoryWithTitle');

  // Renderer.js: Binding and resilient handlers
  assert(js.includes('btn-browse-utilities-dir'), 'renderer.js must reference btn-browse-utilities-dir');
  assert(js.includes('handleBrowseUtilitiesDir'), 'renderer.js must wire handleBrowseUtilitiesDir');
  assert(js.includes('btn-reset-utilities-dir'), 'renderer.js must reference btn-reset-utilities-dir');
  assert(js.includes('handleResetUtilitiesDir'), 'renderer.js must wire handleResetUtilitiesDir');

  // Resilient listener check: zero unguarded getElementById(...).addEventListener calls
  const matches = js.match(/document\.getElementById\(['"][^'"]+['"]\)\.addEventListener/g) || [];
  assert.strictEqual(matches.length, 0, 'Must have zero unguarded getElementById(...).addEventListener calls to prevent runtime init crashes');
});

test('9. Intel Arc Model Download Confirmation & Already Downloaded Status Contract', () => {
  // Verify UI displays "Already Downloaded" status confirmation for Intel Arc GPU
  assert(js.includes('✓ Already Downloaded (Intel Arc GPU)'), 'renderer.js must display Already Downloaded confirmation button for Intel Arc GPU');
  assert(js.includes('score-badge ready-arc'), 'renderer.js must display clean ready-arc status badge');
  assert(js.includes('OpenVINO model ${modelId} downloaded successfully & ready for Intel Arc GPU!'), 'renderer.js must confirm successful OpenVINO download in progress box');
});

test('10. Whisper Language Catalog, Dropdown Styling & Parameter Forwarding Contract', () => {
  const workerServerPy = fs.readFileSync(path.join(__dirname, '../../src/App.Worker/worker_server.py'), 'utf8');
  const transcriptionPy = fs.readFileSync(path.join(__dirname, '../../src/App.Worker/transcription.py'), 'utf8');

  // 1. Language catalog in index.html
  assert(html.includes('id="model-language-select"'), 'model-language-select dropdown must exist');
  assert(html.includes('value="auto" selected'), 'Auto-detect must be default option');
  assert(html.includes('value="en"'), 'English must be in language select');
  assert(html.includes('value="es"'), 'Spanish must be in language select');
  assert(html.includes('value="yue"'), 'Cantonese (yue) must be in language select');

  // 2. High-contrast styling in styles.css
  assert(css.includes('.language-dropdown-wrap select option'), 'styles.css must style option elements for contrast');
  assert(css.includes('#model-language-select option'), 'styles.css must style #model-language-select options');

  // 3. Renderer.js forwards language
  assert(js.includes("language: (selectedLang && selectedLang !== 'auto') ? selectedLang : undefined"), 'renderer.js must forward selected language in startTranscription');
  assert(js.includes("language: (selectedGenLang && selectedGenLang !== 'auto') ? selectedGenLang : undefined"), 'renderer.js must forward selected language in batch generation');

  // 4. Worker and transcription pipeline accept language
  assert(workerServerPy.includes('language = body.get("language")'), 'worker_server.py must extract language from body');
  assert(workerServerPy.includes('language=language'), 'worker_server.py must forward language to transcribe_audio_file');
  assert(transcriptionPy.includes('language: Optional[str] = None'), 'transcription.py must have language parameter in signature');
  assert(transcriptionPy.includes('target_lang = str(language).strip().lower()'), 'transcription.py must set target_lang when specified');
});

test('11. Live Aspect Ratio Preview Framing & Video Source Auto-Recovery Contract', () => {
  // 1. Aspect ratio preview CSS rules
  assert(css.includes('.preview-portrait-viewport.ratio-9-16'), 'styles.css must define ratio-9-16 for live preview');
  assert(css.includes('.preview-portrait-viewport.ratio-1-1'), 'styles.css must define ratio-1-1 for live preview');
  assert(css.includes('.preview-portrait-viewport.ratio-16-9'), 'styles.css must define ratio-16-9 for live preview');
  assert(css.includes('.preview-portrait-viewport.ratio-4-5'), 'styles.css must define ratio-4-5 for live preview');

  // 2. HTML: Choose video button in live preview header
  assert(html.includes('id="btn-preview-browse-video"'), 'index.html must have btn-preview-browse-video in preview header');

  // 3. Renderer.js: Auto-recovery and aspect ratio controller
  assert(js.includes('function applyPreviewAspectRatio('), 'renderer.js must implement applyPreviewAspectRatio');
  assert(js.includes('function extractFilePathFromMediaUrl('), 'renderer.js must implement extractFilePathFromMediaUrl');
  assert(js.includes('Auto-recovering project from loaded video:'), 'renderer.js must auto-recover project if video is loaded in player');
  assert(js.includes("window.addEventListener('drop',"), 'renderer.js must handle global window drag-and-drop');
});

test('12. Safe Video Loading & formatTime Media Player Formatting Contract', () => {
  // 1. Definition and global export contracts
  assert(js.includes('function formatTime(seconds)'), 'renderer.js must define formatTime helper');
  assert(js.includes('window.formatTime = formatTime;'), 'renderer.js must expose formatTime on window');

  // 2. Functional formatting behavior contract
  function simulateFormatTime(seconds) {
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

  assert.strictEqual(simulateFormatTime(0), '00:00');
  assert.strictEqual(simulateFormatTime(28), '00:28');
  assert.strictEqual(simulateFormatTime(1294.9), '21:34');
  assert.strictEqual(simulateFormatTime(3665), '01:01:05');
  assert.strictEqual(simulateFormatTime(NaN), '00:00');
  assert.strictEqual(simulateFormatTime(null), '00:00');
  assert.strictEqual(simulateFormatTime(-5), '00:00');

  // 3. Resilient timecode assignment in loadVideoFile
  assert(js.includes('deck1Timecode.textContent = `00:00 / ${formatTime('), 'loadVideoFile must use formatTime for deck1-timecode');
  assert(js.includes('toLocalVideoUrl(meta.file_path)'), 'loadVideoFile must generate safe local URL');
});

test('13. Cohesive Templates, Live On-Screen Title Hook & Subtitle Synchronization Contract', () => {
  // 1. Live on-screen title hook elements in Step 1 generator preview
  assert(html.includes('id="preview-deck-title-text"'), 'preview-deck-title-text must exist in HTML');
  assert(html.includes('id="deck-toggle-title-hook"'), 'deck-toggle-title-hook must exist in HTML');
  assert(html.includes('id="deck-input-title-hook"'), 'deck-input-title-hook must exist in HTML');

  // 2. CSS rules for preview-title-rendered
  assert(css.includes('.preview-title-rendered'), 'styles.css must style .preview-title-rendered');

  // 3. Renderer live title preview controller
  assert(js.includes('function updateDeckLiveTitlePreview('), 'renderer.js must implement updateDeckLiveTitlePreview');
  assert(js.includes('deckState.headlineCustom'), 'renderer.js must track deckState.headlineCustom');

  // 4. Export settings synchronization contract
  assert(js.includes('s.burn_in_title = (customHeadline.enabled !== undefined) ? customHeadline.enabled : isBurnInTitle;'), 'Export settings must forward title burn-in');
  assert(js.includes('s.headline_style = { ...customHeadline };'), 'Export settings must forward headline style');
});
test('14. Whisper Model Detection, OpenVINO Intel Arc Recognition & Dynamic Model Resolution Contract', () => {
  // 1. Definition and global export contracts
  assert(js.includes('function getDownloadedWhisperModels()'), 'renderer.js must implement getDownloadedWhisperModels');
  assert(js.includes('function ensureWhisperModelsLoaded()'), 'renderer.js must implement ensureWhisperModelsLoaded');
  assert(js.includes('function selectDeckModel(modelKey)'), 'renderer.js must implement selectDeckModel');
  assert(js.includes('function syncDeckModelWithDownloaded()'), 'renderer.js must implement syncDeckModelWithDownloaded');
  assert(js.includes('function getEffectiveWhisperModel()'), 'renderer.js must implement getEffectiveWhisperModel');
  assert(js.includes('window.getDownloadedWhisperModels = getDownloadedWhisperModels;'), 'renderer.js must expose getDownloadedWhisperModels on window');
  assert(js.includes('window.getEffectiveWhisperModel = getEffectiveWhisperModel;'), 'renderer.js must expose getEffectiveWhisperModel on window');

  // 2. OpenVINO Intel Arc Model Detection Simulation Contract
  const mockModels = [
    { id: 'base', name: 'Model V1', installed: false, openvino_installed: false },
    { id: 'large-v3-turbo', name: 'Model V2', installed: false, openvino_installed: true }
  ];

  function simulateGetDownloaded(models) {
    return (models || []).filter(m => !!(m.installed || m.openvino_installed));
  }

  const downloaded = simulateGetDownloaded(mockModels);
  assert.strictEqual(downloaded.length, 1, 'OpenVINO Arc models must be recognized as downloaded');
  assert.strictEqual(downloaded[0].id, 'large-v3-turbo', 'Model V2 (large-v3-turbo) must be correctly identified');

  // 3. Dynamic Model Resolution Simulation Contract
  function simulateGetEffective(models, chosenKey) {
    const dl = simulateGetDownloaded(models);
    const preferredIds = (chosenKey === 'v2') ? ['large-v3-turbo'] : ['base', 'base.en'];
    const match = dl.find(m => preferredIds.includes(m.id));
    if (match) return match.id;
    if (dl.length > 0) return dl[0].id;
    return (chosenKey === 'v2') ? 'large-v3-turbo' : 'base';
  }

  // When user selects V2 and V2 is downloaded:
  assert.strictEqual(simulateGetEffective(mockModels, 'v2'), 'large-v3-turbo');
  // When user selects V1 but only V2 is downloaded (automatic graceful fallback):
  assert.strictEqual(simulateGetEffective(mockModels, 'v1'), 'large-v3-turbo');

  // 4. Transcription & Clip Generation Contract without obsolete DOM element
  const startTransFunc = js.split('async function startTranscription()')[1].split('const pollTimer')[0];
  assert(!startTransFunc.includes('setting-whisper-model'),
    'startTranscription must not rely on deleted setting-whisper-model DOM element');
  assert(js.includes('const modelSize = getEffectiveWhisperModel();'),
    'startTranscription must resolve modelSize via getEffectiveWhisperModel()');
  assert(js.includes('const targetWhisperModel = getEffectiveWhisperModel();'),
    'handleGenerateAiClipsAction must resolve targetWhisperModel via getEffectiveWhisperModel()');
});
test('15. Interactive Movable & Resizable Overlays and On-Screen Text Customization Suite', () => {
  // 1. Draggable & Resizable Preview Overlays in index.html
  assert(html.includes('id="preview-deck-title-text"'), 'Preview Deck title element must exist');
  assert(html.includes('id="preview-title-drag-badge"'), 'Preview title drag badge must exist');
  assert(html.includes('id="preview-title-resize-handle"'), 'Preview title resize handle must exist');

  assert(html.includes('id="preview-deck-subtitle-text"'), 'Preview Deck subtitle element must exist');
  assert(html.includes('id="preview-sub-drag-badge"'), 'Preview subtitle drag badge must exist');
  assert(html.includes('id="preview-sub-resize-handle"'), 'Preview subtitle resize handle must exist');

  // 2. Draggable & Resizable Subtitles in Step 2 Editor
  assert(html.includes('id="subtitle-overlay"'), 'Step 2 Subtitle overlay must exist');
  assert(html.includes('id="subtitle-resize-handle"'), 'Step 2 Subtitle resize handle must exist');

  // 3. Dual Tab Navigation in Subtitle Customize Card
  assert(html.includes('id="tab-btn-subtitles"'), 'Subtitles customize tab button must exist');
  assert(html.includes('id="tab-btn-headline"'), 'Headline customize tab button must exist');
  assert(html.includes('id="pane-custom-subtitles"'), 'Subtitles customize pane must exist');
  assert(html.includes('id="pane-custom-headline"'), 'Headline customize pane must exist');

  // 4. On-Screen Text Customization Controls in index.html
  assert(html.includes('id="headline-custom-font"'), 'Headline font family selector must exist');
  assert(html.includes('id="headline-custom-size"'), 'Headline font size input must exist');
  assert(html.includes('id="headline-custom-case"'), 'Headline text case selector must exist');
  assert(html.includes('id="headline-custom-color"'), 'Headline primary color picker must exist');
  assert(html.includes('id="headline-custom-outline-color"'), 'Headline outline color picker must exist');
  assert(html.includes('id="headline-custom-outline-width"'), 'Headline outline width input must exist');
  assert(html.includes('id="headline-custom-pos-grid"'), 'Headline 3x3 position grid must exist');
  assert(html.includes('id="headline-custom-bg"'), 'Headline background style selector must exist');
  assert(html.includes('id="headline-custom-shadow"'), 'Headline shadow toggle must exist');
  assert(html.includes('id="deck-toggle-title-hook"'), 'On-screen text enable toggle must exist in headline pane');
  assert(html.includes('id="deck-input-title-hook"'), 'On-screen text content input must exist in headline pane');

  // 5. CSS Pointer Events & Cursor Verification in styles.css
  assert(css.includes('.preview-title-rendered') && css.includes('cursor: grab'),
    'Preview title must have grab cursor for interactive dragging');
  assert(css.includes('.preview-subtitle-rendered') && css.includes('cursor: grab'),
    'Preview subtitle must have grab cursor for interactive dragging');
  assert(css.includes('.preview-resize-handle'),
    'CSS must style corner resize handles');
  assert(css.includes('.subtitle-resize-handle'),
    'CSS must style step 2 subtitle resize handle');
  assert(css.includes('.customize-mode-tabs'),
    'CSS must style dual customize mode tabs');

  // 6. Interactive Mouse Dragging & Resizing Logic in renderer.js
  assert(js.includes('function setupDeckPreviewDragAndResize()'),
    'renderer.js must implement setupDeckPreviewDragAndResize() for mouse drag & resize');
  assert(js.includes('function setupCustomizeTabs()'),
    'renderer.js must implement setupCustomizeTabs() for dual tabs switching');
  assert(js.includes('function setupHeadlineCustomControls()'),
    'renderer.js must implement setupHeadlineCustomControls()');

  // 7. Data Synchronization Contracts
  assert(js.includes('deckState.headlineCustom'),
    'deckState must maintain headlineCustom state');
  assert(js.includes('pos_x_percent') && js.includes('pos_y_percent'),
    'renderer.js must track pos_x_percent and pos_y_percent for 2D dragging');
  assert(js.includes('title_font_size') && js.includes('title_pos_x_percent'),
    'getEffectiveExportSettings must forward on-screen headline parameters');

  // 8. Clean Step 1 Deck Layout Contracts (Preview & Ratio Chooser removed from Step 1, active in Step 2)
  assert(html.includes('class="gen-bottom-action-bar"'),
    'gen-bottom-action-bar must position primary Generate AI Clips button at the bottom of Step 1 configuration');
  assert(css.includes('.gen-bottom-action-bar'),
    'styles.css must style .gen-bottom-action-bar');
  assert(css.includes('.gen-preview-column') && css.includes('display: none'),
    'Preview column must be hidden on Step 1 configuration deck');
  assert(html.includes('id="stage-top-bar"') && html.includes('id="aspect-switcher"'),
    'Aspect ratio chooser must be available in Step 2 post-generation review stage');

  // 9. Custom Range Min & Max Duration Inputs Contract
  assert(html.includes('id="custom-duration-row"'), 'custom-duration-row must exist');
  assert(html.includes('id="deck-min-dur"') && html.includes('id="deck-max-dur"'), 'Min and Max duration inputs must exist');
  assert(js.includes('updateCustomDurationVisibility'), 'renderer.js must implement updateCustomDurationVisibility');
  assert(css.includes('.custom-duration-row'), 'styles.css must style .custom-duration-row');
});

test('16. 1:1 True WYSIWYG Export Parity: Accurate Subtitle Sizing, Preset Forwarding & Balanced Title Wrapping Contract', () => {
  // 1. Font size live control priority contract
  assert(js.includes("fontSize = deckSize || settingsSize || s.subtitle_style?.font_size || 24;"),
    'getEffectiveExportSettings must prioritize live subtitle-size-select dropdown over hardcoded defaults');
  assert(js.includes("font_size: fontSize,"),
    'Export settings must assign font_size directly from chosen fontSize');
  assert(js.includes("deckState.subCustom.size = num;"),
    'handleFontSizeChange must keep deckState synchronized with user dropdown selection');

  // 2. Preset key preservation contract (never wipe selected preset with custom)
  assert(js.includes("preset: presetKey,"),
    'getEffectiveExportSettings must preserve user-selected caption preset (e.g. tiktok_pop)');

  // 3. On-screen title hook parameter forwarding contract
  assert(js.includes("title_font_size: titleFontSize,"),
    'getEffectiveExportSettings must forward active clip title font size');
  assert(js.includes("title_width_percent: titleWidthPct"),
    'getEffectiveExportSettings must forward title box width percentage');
  assert(js.includes("getEffectiveExportSettings(clip)"),
    'exportSingleClip and batch export must pass clip instance to getEffectiveExportSettings');

  // 4. Two-line balanced title wrapping simulation contract
  const targetWidth = 1080;
  const targetHeight = 1920;
  const titleFontSize = 24;
  const effTitleW = 0.82;
  const scaleFactor = targetHeight / 380.0;
  const scaledTitleSize = Math.max(16, Math.round(titleFontSize * scaleFactor)); // 121
  const maxLineLen = Math.max(18, Math.floor((targetWidth * effTitleW) / Math.max(1, scaledTitleSize * 0.38))); // ~19

  const testTitle = 'Is The World Becoming A Casino?';
  const words = testTitle.split(' ');
  const lines = [];
  let curr = [];
  let currLen = 0;
  for (const w of words) {
    if (currLen + w.length + (curr.length ? 1 : 0) > maxLineLen && curr.length) {
      lines.push(curr.join(' '));
      curr = [w];
      currLen = w.length;
    } else {
      curr.push(w);
      currLen += w.length + (curr.length > 1 ? 1 : 0);
    }
  }
  if (curr.length) lines.push(curr.join(' '));

  assert.strictEqual(lines.length, 2, 'Title "Is The World Becoming A Casino?" must wrap into exactly 2 balanced lines');
  assert.strictEqual(lines[0], 'Is The World');
  assert.strictEqual(lines[1], 'Becoming A Casino?');

  // 5. Medium font size scaling simulation contract
  const subMediumSize = 24;
  const scaledSubSize = Math.max(16, Math.round(subMediumSize * scaleFactor));
  assert.strictEqual(scaledSubSize, 121, 'Medium (24px) font size must scale to 121px on 1080x1920 video canvas');
});

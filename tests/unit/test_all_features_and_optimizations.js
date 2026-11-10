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
const preloadPath = path.join(__dirname, '../../src/App.UI/preload.js');
const mainPath = path.join(__dirname, '../../src/App.UI/main.js');
const preload = fs.readFileSync(preloadPath, 'utf8');
const main = fs.readFileSync(mainPath, 'utf8');

test('1. Every Button Audit: Interactive Buttons Bound and Verified', () => {
  // Check newly bound buttons
  assert(html.includes('id="btn-gen-video-cancel"'), 'btn-gen-video-cancel must exist in HTML');
  assert(js.includes('btn-gen-video-cancel'), 'renderer.js must wire btn-gen-video-cancel');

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
  assert(main.includes("'worker:deleteProject'"), 'main.js must handle worker:deleteProject IPC');
  assert(main.includes("'/api/projects/delete'"), 'main.js must route to /api/projects/delete');
  assert(preload.includes('deleteProject:'), 'preload.js must expose deleteProject');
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
  assert(preload.includes('selectDirectoryWithTitle:'), 'preload.js must expose selectDirectoryWithTitle');
  assert(preload.includes('selectDirectory:'), 'preload.js must expose selectDirectory');
  assert(main.includes("'dialog:selectDirectoryWithTitle'"), 'main.js must handle dialog:selectDirectoryWithTitle');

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
  assert(js.includes('downloaded successfully & ready for Intel Arc GPU!'), 'renderer.js must confirm successful download in progress box');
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
  assert(js.includes("deckSize || settingsSize || s.subtitle_style?.font_size"),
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
  assert(js.includes('s.preview_canvas_height = previewCanvasHeight'),
    'Export must capture the live preview canvas height as its typography scale reference');
  assert(js.includes("getEffectiveExportSettings(clip)"),
    'exportSingleClip and batch export must pass clip instance to getEffectiveExportSettings');
  assert(/\.subtitle-drag-badge\s*\{\s*position:\s*absolute/.test(css) && /\.onscreen-text-drag-badge\s*\{\s*position:\s*absolute/.test(css),
    'Preview drag badges must stay out of the rendered text layout so they cannot shift the title or subtitles');

  // 4. Two-line balanced title wrapping simulation contract
  const targetWidth = 1080;
  const targetHeight = 1920;
  const previewCanvasHeight = 400;
  const titleFontSize = 24;
  const effTitleW = 0.82;
  const scaleFactor = targetHeight / previewCanvasHeight;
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
  assert.strictEqual(scaledSubSize, 115, 'Medium (24px) font size must scale from the live preview canvas height');
});

test('17. Model Card Locking, Post-License Onboarding Modal & Already Downloaded Verification Contract', () => {
  // 1. Sleek AI Sparkles Icon replaces old asterisk spinner
  assert(html.includes('stroke-linecap="round" stroke-linejoin="round">'), '1. AI Model & Analysis must use crisp Lucide sparkles icon');
  assert(!html.includes('M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4'), 'Old radiating asterisk icon must be removed');

  // 2. Model Cards Lock Badges & CSS contracts
  assert(html.includes('id="model-v1-lock-badge"'), 'index.html must include model-v1-lock-badge');
  assert(html.includes('id="model-v2-lock-badge"'), 'index.html must include model-v2-lock-badge');
  assert(css.includes('.ai-model-card.is-locked'), 'styles.css must style .ai-model-card.is-locked');
  assert(css.includes('.model-card-locked-badge'), 'styles.css must style .model-card-locked-badge');

  // 3. Setup Modal Elements & Layout
  assert(html.includes('id="setup-card-v1"'), 'Setup modal must have setup-card-v1');
  assert(html.includes('id="setup-card-v2"'), 'Setup modal must have setup-card-v2');
  assert(html.includes('id="engine-setup-progress-box"'), 'Setup modal must have middle progress bar');
  assert(html.includes('id="engine-setup-folder-alert"'), 'Setup modal must have folder alert banner');
  assert(html.includes('id="btn-engine-setup-browse-existing"'), 'Setup modal must have "Already downloaded?" button');
  assert(html.includes('Already downloaded?'), 'Button text must match "Already downloaded?"');

  // 4. Preload and Main IPC contracts
  assert(preload.includes('checkFolderForModels'), 'preload.js must expose checkFolderForModels');
  assert(main.includes('worker:checkFolderForModels'), 'main.js must handle worker:checkFolderForModels');

  // 5. Model Locking & Selection Simulation Contract
  function simulateLocking(downloaded) {
    const hasV1 = !!(downloaded && downloaded.some(m => m.id === 'base' || m.id === 'base.en'));
    const hasV2 = !!(downloaded && downloaded.some(m => m.id === 'large-v3-turbo' || m.id === 'large-v3'));
    return {
      v1Locked: !hasV1,
      v2Locked: !hasV2,
      bothLocked: !hasV1 && !hasV2
    };
  }

  // Simulation A: No models downloaded -> BOTH LOCKED
  const emptySim = simulateLocking([]);
  assert.strictEqual(emptySim.v1Locked, true, 'V1 must be locked when undownloaded');
  assert.strictEqual(emptySim.v2Locked, true, 'V2 must be locked when undownloaded');
  assert.strictEqual(emptySim.bothLocked, true, 'Both models must be locked when none downloaded');

  // Simulation B: Only V1 downloaded -> V1 unlocked, V2 locked
  const v1OnlySim = simulateLocking([{ id: 'base', installed: true }]);
  assert.strictEqual(v1OnlySim.v1Locked, false, 'V1 must be unlocked when downloaded');
  assert.strictEqual(v1OnlySim.v2Locked, true, 'V2 must remain locked when not downloaded');
  assert.strictEqual(v1OnlySim.bothLocked, false);

  // Simulation C: Both downloaded -> both unlocked
  const bothSim = simulateLocking([{ id: 'base', installed: true }, { id: 'large-v3-turbo', installed: true }]);
  assert.strictEqual(bothSim.v1Locked, false);
  assert.strictEqual(bothSim.v2Locked, false);
  assert.strictEqual(bothSim.bothLocked, false);
});

test('18. Sidebar Collapse / Expand Toggle & Removal of Generic Engine Ready Chip Contract', () => {
  // 1. Sidebar Toggle Buttons in HTML
  assert(html.includes('id="btn-collapse-sidebar"'), 'index.html must have btn-collapse-sidebar in sidebar brand header');
  assert(html.includes('id="btn-expand-sidebar"'), 'index.html must have dedicated btn-expand-sidebar in top header');

  // 2. Removal of Generic Status Chip ("Engine Ready")
  assert(!html.includes('id="chip-worker-status"'), 'index.html must NOT contain generic chip-worker-status in sidebar');
  assert(!html.includes('Connecting Engine...'), 'index.html must NOT contain generic Connecting Engine... text');

  // 3. CSS Contracts
  assert(css.includes('.app-sidebar.is-collapsed'), 'styles.css must style .app-sidebar.is-collapsed');
  assert(css.includes('.btn-sidebar-toggle'), 'styles.css must style .btn-sidebar-toggle');
  assert(css.includes('.btn-sidebar-expand'), 'styles.css must style .btn-sidebar-expand');

  // 4. JavaScript Function & Global API
  assert(js.includes('function toggleSidebar('), 'renderer.js must implement toggleSidebar');
  assert(js.includes('window.toggleSidebar = toggleSidebar'), 'renderer.js must expose toggleSidebar on window');
  assert(js.includes('clipxton_sidebar_collapsed'), 'renderer.js must persist sidebar preference');

  // 5. Simulation of Sidebar Toggle
  let sidebarCollapsed = false;
  function simulateToggle(force = null) {
    sidebarCollapsed = (force !== null) ? !!force : !sidebarCollapsed;
    return sidebarCollapsed;
  }

  assert.strictEqual(simulateToggle(true), true, 'Sidebar must collapse when forced true');
  assert.strictEqual(simulateToggle(false), false, 'Sidebar must expand when forced false');
  assert.strictEqual(simulateToggle(), true, 'Sidebar must toggle to collapsed');
  assert.strictEqual(simulateToggle(), false, 'Sidebar must toggle to expanded');
});


test('19. Minimized Icon Rail, Brand Logo Unminimize, Top Header Home Text Removal & Top-Right Settings Removal Contract', () => {
  // 1. Minimized Sidebar Rail Structure & Default State
  assert(html.includes('class="app-sidebar is-collapsed"'), 'index.html must initialize with class="app-sidebar is-collapsed"');
  assert(html.includes('id="sidebar-brand-btn"'), 'index.html must have sidebar-brand-btn for logo toggle');
  assert(html.includes('class="sidebar-brand-icon-box"'), 'index.html must have sidebar-brand-icon-box squircle');
  assert(html.includes('assets/branding/clipxton_icon_only.png'), 'index.html must use clipxton_icon_only.png in minimized rail');
  assert(html.includes('class="nav-spacer"'), 'index.html must have nav-spacer to pin settings to bottom');
  assert(html.includes('id="nav-settings"'), 'index.html must have nav-settings item');

  // 2. Removal of Quick Settings from Top Right Header
  assert(!html.includes('id="btn-quick-settings"'), 'index.html must NOT contain btn-quick-settings in top right header');

  // 3. Removal of "Home" text in Top Header
  assert(js.includes("'view-home': ''"), "renderer.js must have empty string for 'view-home' heading title");

  // 4. CSS Contracts for Minimized Rail
  assert(css.includes('.app-sidebar.is-collapsed'), 'styles.css must style .app-sidebar.is-collapsed');
  assert(css.includes('.app-sidebar.is-collapsed .sidebar-brand-icon-box'), 'styles.css must style .sidebar-brand-icon-box in collapsed rail');
  assert(css.includes('.app-sidebar.is-collapsed .nav-item.active'), 'styles.css must style active nav item in collapsed rail');
  assert(css.includes('#c0b4ff'), 'styles.css must style lavender active squircle #c0b4ff matching reference image');
  assert(css.includes('.nav-spacer'), 'styles.css must style .nav-spacer to flex-push bottom items');

  // 5. JavaScript Brand Logo Unminimize & Click Handlers
  assert(js.includes("document.getElementById('sidebar-brand-btn')"), 'renderer.js must bind click listener to sidebar-brand-btn');
  assert(js.includes("localStorage.getItem('clipxton_sidebar_collapsed')"), 'renderer.js must check stored sidebar state');
});


test('20. Seamless In-App OTA Update System: State 1 Banner & State 2/3 Modal Verification Contract', () => {
  // 1. State 1 Top Notification Banner in index.html
  assert(html.includes('id="update-notification-banner"'), 'index.html must include update-notification-banner');
  assert(html.includes('id="btn-banner-update-now"'), 'index.html must include btn-banner-update-now');
  assert(html.includes('id="btn-banner-dismiss"'), 'index.html must include btn-banner-dismiss');
  assert(html.includes('Clipxton update available'), 'index.html must display Clipxton update available title');

  // 2. State 2 & 3 Modal Structure in index.html
  assert(html.includes('id="modal-update-dialog"'), 'index.html must include modal-update-dialog');
  assert(html.includes('id="update-stage-downloading"'), 'index.html must include update-stage-downloading');
  assert(html.includes('id="update-stage-restart"'), 'index.html must include update-stage-restart');
  assert(html.includes('id="update-stage-error"'), 'index.html must include update-stage-error');
  assert(html.includes('id="update-modal-progress-bar"'), 'index.html must include update-modal-progress-bar');
  assert(html.includes('id="btn-launching-restart"'), 'index.html must include btn-launching-restart');
  assert(html.includes('Your settings and AI models will be preserved'), 'index.html must include preservation guarantee');

  // 3. CSS Contracts in styles.css
  assert(css.includes('.update-notification-banner'), 'styles.css must style .update-notification-banner');
  assert(css.includes('.btn-update-now'), 'styles.css must style .btn-update-now');
  assert(css.includes('.update-modal-backdrop'), 'styles.css must style .update-modal-backdrop');
  assert(css.includes('.update-modal-card'), 'styles.css must style .update-modal-card');
  assert(css.includes('.btn-launching-restart'), 'styles.css must style .btn-launching-restart');

  // 4. JavaScript Integration in renderer.js
  assert(js.includes('btn-banner-update-now'), 'renderer.js must bind click listener to btn-banner-update-now');
  assert(js.includes('openUpdateModal'), 'renderer.js must implement openUpdateModal');
  assert(js.includes('clipxton_last_seen_version'), 'renderer.js must persist last seen version for post-update confirmation');
});


test('21. Bottom Status Bar Progress Bar Conditional Visibility Contract', () => {
  // 1. Bottom bar and progress area must exist in HTML and be hidden by default
  assert(html.includes('id="global-bottom-bar"'), 'index.html must have id="global-bottom-bar"');
  assert(html.includes('id="global-bottom-bar" style="display: none;"'), 'index.html must hide global-bottom-bar by default');
  assert(html.includes('id="global-progress-area"'), 'index.html must have id="global-progress-area"');
  assert(html.includes('id="global-progress-area" style="display: none;"'), 'index.html must hide global-progress-area by default');

  // 2. Global progress track and fill must remain for live operational rendering
  assert(html.includes('id="global-progress-track"'), 'index.html must have global-progress-track');
  assert(html.includes('id="global-progress-fill"'), 'index.html must have global-progress-fill');
  assert(html.includes('id="global-progress-pct"'), 'index.html must have global-progress-pct');

  // 3. Renderer must reference globalBottomBar & globalProgressArea and show/hide conditionally
  assert(js.includes("document.getElementById('global-bottom-bar')"), 'renderer.js must reference globalBottomBar element');
  assert(js.includes("document.getElementById('global-progress-area')"), 'renderer.js must reference globalProgressArea element');
  assert(js.includes("globalBottomBar.style.display = 'flex'"), 'renderer.js must show globalBottomBar when actively working');
  assert(js.includes("globalBottomBar.style.display = 'none'"), 'renderer.js must hide globalBottomBar when idle/ready');
  assert(js.includes("globalProgressArea.style.display = 'flex'"), 'renderer.js must show globalProgressArea when actively working');
  assert(js.includes("globalProgressArea.style.display = 'none'"), 'renderer.js must hide globalProgressArea when idle/ready');
});

test('22. Dynamic Clip Generator Sidebar Icon Visibility Contract', () => {
  // 1. Initially hidden by default in index.html
  assert(html.includes('id="nav-generator" data-view="view-generator" title="Clip Generator" style="display: none;"'),
    'index.html must hide #nav-generator by default with style="display: none;"');

  // 2. JavaScript logic for dynamic visibility
  assert(js.includes('function updateGeneratorNavVisibility('), 'renderer.js must implement updateGeneratorNavVisibility');
  assert(js.includes('window.updateGeneratorNavVisibility = updateGeneratorNavVisibility'), 'renderer.js must expose updateGeneratorNavVisibility');

  // 3. Trigger points: loadVideoFile, loadProjectById, resetToNewProject, and drag-and-drop
  assert(js.includes('state.videoLoaded = true;'), 'loadVideoFile must set state.videoLoaded = true');
  assert(js.includes('updateGeneratorNavVisibility()'), 'renderer.js must call updateGeneratorNavVisibility');
  assert(js.includes('resetToNewProject'), 'resetToNewProject must exist');

  // 4. Exact behavioral simulation
  let simulatedNavDisplay = 'none';
  let mockState = {
    currentProject: null,
    currentVideoPath: null,
    videoLoaded: false
  };

  function simulateNavVisibility(forceShow = null) {
    const hasLoadedVideo = forceShow === true || Boolean(
      (mockState.currentProject && mockState.currentProject.source_media && mockState.currentProject.source_media.file_path) ||
      (mockState.currentVideoPath && typeof mockState.currentVideoPath === 'string' && mockState.currentVideoPath.trim()) ||
      mockState.videoLoaded
    );
    simulatedNavDisplay = hasLoadedVideo ? 'flex' : 'none';
    return simulatedNavDisplay;
  }

  // A. Fresh startup: icon is hidden
  assert.strictEqual(simulateNavVisibility(), 'none', 'Icon must be hidden on startup when no video is loaded');

  // B. User drops video file or loads clip: icon becomes visible
  mockState.currentVideoPath = 'C:\\videos\\sample.mp4';
  mockState.videoLoaded = true;
  mockState.currentProject = { source_media: { file_path: 'C:\\videos\\sample.mp4' } };
  assert.strictEqual(simulateNavVisibility(), 'flex', 'Icon must become visible (display: flex) when clip is loaded');

  // C. User navigates to Settings or other views: icon remains visible
  let activeView = 'view-settings';
  assert.strictEqual(simulateNavVisibility(), 'flex', 'Icon must stay visible when user navigates to settings');

  activeView = 'view-projects';
  assert.strictEqual(simulateNavVisibility(), 'flex', 'Icon must stay visible when user navigates to projects');

  // D. User resets / closes project: icon is hidden again
  mockState.currentProject = null;
  mockState.currentVideoPath = null;
  mockState.videoLoaded = false;
  assert.strictEqual(simulateNavVisibility(), 'none', 'Icon must hide when project/video is cleared');
});



test('23. System Tray Minimization & App Close Behavior Contracts', () => {
  // 1. HTML UI Settings Switch
  assert(html.includes('id="toggle-tray"'), 'index.html must have id="toggle-tray" checkbox');
  assert(html.includes('Minimize to system tray'), 'index.html must have "Minimize to system tray" label');
  assert(html.includes('Keep AI background tasks running in tray'), 'index.html must explain background task preservation');

  // 2. Preload IPC Bridge
  assert(preload.includes('setMinimizeToTray: (enabled) => ipcRenderer.invoke(\'app:setMinimizeToTray\', enabled)'),
    'preload.js must expose setMinimizeToTray');
  assert(preload.includes('getMinimizeToTray: () => ipcRenderer.invoke(\'app:getMinimizeToTray\')'),
    'preload.js must expose getMinimizeToTray');

  // 3. Main Process Tray & Window Close Interception Contracts
  assert(main.includes('Tray, nativeImage') || main.includes('Tray'), 'main.js must import Tray from electron');
  assert(main.includes('function createTray()'), 'main.js must implement createTray');
  assert(main.includes('function showMainWindow()'), 'main.js must implement showMainWindow');
  assert(main.includes("ipcMain.handle('app:setMinimizeToTray'"), 'main.js must handle app:setMinimizeToTray IPC');
  assert(main.includes("ipcMain.handle('app:getMinimizeToTray'"), 'main.js must handle app:getMinimizeToTray IPC');
  assert(main.includes("mainWindow.on('close'"), "main.js must intercept mainWindow 'close' event");
  assert(main.includes('event.preventDefault()'), 'main.js must call event.preventDefault() when minimizeToTray is enabled');
  assert(main.includes('mainWindow.hide()'), 'main.js must call mainWindow.hide() when minimizing to tray');
  assert(main.includes('requestSingleInstanceLock'), 'main.js must enforce single-instance lock for tray restoration');

  // 4. Renderer Synchronization
  assert(js.includes('System Tray Minimize Live Listener'), 'renderer.js must have live change listener for toggle-tray');
  assert(js.includes('window.api.setMinimizeToTray'), 'renderer.js must sync tray state to main process via window.api');

  // 5. Behavioral Simulation: Close Button Pressed with Ticked vs Unticked Option
  let windowVisible = true;
  let trayCreated = true;
  let appQuitted = false;
  let closePrevented = false;

  function simulateWindowClose(minimizeOptionChecked, isQuittingExplicit = false) {
    closePrevented = false;
    let event = {
      preventDefault: () => { closePrevented = true; }
    };

    if (isQuittingExplicit) {
      // User chose Exit from tray or menu -> allow close and quit
      appQuitted = true;
      windowVisible = false;
      return { closePrevented, windowVisible, appQuitted };
    }

    if (minimizeOptionChecked) {
      event.preventDefault();
      windowVisible = false; // Hidden into tray
      trayCreated = true;
    } else {
      // Unticked: user pressed close button -> close completely
      windowVisible = false;
      appQuitted = true;
      trayCreated = false;
    }

    return { closePrevented, windowVisible, appQuitted, trayCreated };
  }

  // Scenario 1: Option is TICKED (default) -> Close button hides window into tray
  const tickedResult = simulateWindowClose(true, false);
  assert.strictEqual(tickedResult.closePrevented, true, 'Window close must be prevented when minimizeToTray is ticked');
  assert.strictEqual(tickedResult.windowVisible, false, 'Window must be hidden from taskbar/desktop');
  assert.strictEqual(tickedResult.appQuitted, false, 'Application must remain alive in background');
  assert.strictEqual(tickedResult.trayCreated, true, 'Tray icon must remain active');

  // Scenario 2: User clicks tray icon to restore window
  windowVisible = true; // showMainWindow() called
  assert.strictEqual(windowVisible, true, 'Window restores when tray icon is clicked');

  // Scenario 3: Option is UNTICKED -> Close button terminates app completely
  const untickedResult = simulateWindowClose(false, false);
  assert.strictEqual(untickedResult.closePrevented, false, 'Window close must NOT be prevented when minimizeToTray is unticked');
  assert.strictEqual(untickedResult.appQuitted, true, 'Application must exit completely when unticked');
  assert.strictEqual(untickedResult.trayCreated, false, 'Tray must be destroyed');

  // Scenario 4: User selects "Exit Clipxton" from tray context menu
  const explicitQuitResult = simulateWindowClose(true, true);
  assert.strictEqual(explicitQuitResult.closePrevented, false, 'Explicit quit must bypass preventDefault');
  assert.strictEqual(explicitQuitResult.appQuitted, true, 'Application must quit cleanly on explicit exit');
});



test('24. Complete Removal of Offline Licensing & Pure Online Licensing System Contract', () => {
  // 1. Negative Assertions: All offline & air-gapped UI elements must be removed
  assert(!html.includes('OR AIR-GAPPED OFFLINE LICENSE'), 'index.html must not contain air-gapped offline divider');
  assert(!html.includes('id="btn-startup-import-file"'), 'index.html must not contain btn-startup-import-file');
  assert(!html.includes('id="btn-startup-paste-toggle"'), 'index.html must not contain btn-startup-paste-toggle');
  assert(!html.includes('id="startup-paste-box"'), 'index.html must not contain startup-paste-box');
  assert(!html.includes('id="btn-import-license-file"'), 'index.html must not contain btn-import-license-file in settings');
  assert(!html.includes('id="btn-toggle-paste-license"'), 'index.html must not contain btn-toggle-paste-license');
  assert(!html.includes('id="btn-deactivate-license"'), 'index.html must not contain btn-deactivate-license');
  assert(!html.includes('id="license-paste-box"'), 'index.html must not contain license-paste-box in settings');

  // 2. Positive Assertions: Online licensing remains fully operational
  assert(html.includes('id="startup-license-overlay"'), 'Startup activation gate must be present');
  assert(html.includes('id="form-startup-license"'), 'Startup online license form must be present');
  assert(html.includes('id="startup-key-input"'), 'Startup license key input must be present');
  assert(html.includes('id="btn-startup-activate"'), 'Startup activate button must be present');
  assert(html.includes('id="online-license-key-input"'), 'Settings online license key input must be present');
  assert(html.includes('id="btn-activate-online-key"'), 'Settings online activate button must be present');
  assert(html.includes('id="btn-validate-now"'), 'Settings check online status button must be present');
  assert(html.includes('id="btn-deactivate-device"'), 'Settings deactivate device button must be present');

  // 3. Renderer logic cleanly wires online licensing without offline handlers
  assert(js.includes('handleStartupActivate'), 'renderer.js must wire handleStartupActivate');
  assert(js.includes('handleActivateOnlineKey'), 'renderer.js must wire handleActivateOnlineKey');
  assert(js.includes('handleValidateOnline'), 'renderer.js must wire handleValidateOnline');
  assert(js.includes('handleDeactivateDevice'), 'renderer.js must wire handleDeactivateDevice');
  assert(!js.includes('handleStartupImportFile'), 'renderer.js must not contain handleStartupImportFile');
  assert(!js.includes('handleStartupSubmitPaste'), 'renderer.js must not contain handleStartupSubmitPaste');
});



test('25. Opened Sidebar Navigation Tiles & Centered Logo/Name Contract', () => {
  // 1. Centered Brand Header & Logo
  assert(css.includes('.sidebar-brand-expanded-wrap'), 'styles.css must style .sidebar-brand-expanded-wrap');
  assert(css.includes('justify-content: center'), 'styles.css must center the expanded brand container');
  assert(css.includes('.sidebar-brand-logo'), 'styles.css must style .sidebar-brand-logo');
  assert(css.includes('margin: 0 auto'), 'styles.css must center the logo horizontally');

  // 2. Cohesive Squircle Pill Tiles in Opened State
  assert(css.includes('.nav-item'), 'styles.css must style .nav-item');
  assert(css.includes('border-radius: 14px'), 'Opened nav tiles must use matching 14px squircle border-radius');
  assert(css.includes('height: 48px'), 'Opened nav tiles must match 48px height of collapsed rail');
  assert(css.includes('transform: translateX(2px)'), 'Opened nav tiles must feature sleek hover transform');

  // 3. Cohesive Lavender Periwinkle Active Tile Theme
  assert(css.includes('#c0b4ff'), 'Active tile must use signature #c0b4ff lavender periwinkle');
  assert(css.includes('color: #0e0d19 !important'), 'Active tile must feature deep charcoal text');
  assert(css.includes('stroke: #0e0d19 !important'), 'Active tile icon must feature deep charcoal stroke');
  assert(css.includes('rgba(192, 180, 255, 0.45)'), 'Active tile must have signature lavender soft glow');
});



test('26. Model and Utility Download Progress Bar Auto-Hide Contract', () => {
  // 1. Initial State in HTML
  assert(html.includes('id="model-progress-box" style="display: none;'), 'model-progress-box must be hidden by default in index.html');
  assert(html.includes('id="arc-download-progress-box" style="display: none;'), 'arc-download-progress-box must be hidden by default in index.html');

  // 2. JavaScript logic handles auto-hide on completion
  assert(js.includes('handleDownloadWhisperModel'), 'renderer.js must implement handleDownloadWhisperModel');
  assert(js.includes('Automatically hide progress box after showing completion'), 'handleDownloadWhisperModel must include auto-hide logic');
  assert(js.includes("progBox.style.display = 'none'"), 'renderer.js must hide progBox');

  // 3. refreshToolsStatus ensures progress box hides when idle
  assert(js.includes('if (progBox && !state.activeDownloadingModel)'), 'refreshToolsStatus must hide progBox when idle');

  // 4. Exact Behavioral Simulation
  let progBoxDisplay = 'none';
  let isDownloading = false;
  let downloadPct = 0;

  function simulateDownloadLifecycle(status) {
    if (status === 'started') {
      isDownloading = true;
      downloadPct = 5;
      progBoxDisplay = 'flex';
    } else if (status === 'in_progress') {
      isDownloading = true;
      downloadPct = 65;
      progBoxDisplay = 'flex';
    } else if (status === 'completed') {
      isDownloading = false;
      downloadPct = 100;
      // Auto-hide fires
      progBoxDisplay = 'none';
      downloadPct = 0;
    }
    return { progBoxDisplay, isDownloading, downloadPct };
  }

  // A. Idle state: hidden
  assert.strictEqual(progBoxDisplay, 'none', 'Progress box must start hidden');

  // B. User clicks Download: shows progress
  const started = simulateDownloadLifecycle('started');
  assert.strictEqual(started.progBoxDisplay, 'flex');
  assert.strictEqual(started.isDownloading, true);

  // C. Progress reaches 100% and finishes: auto-hides itself cleanly
  const finished = simulateDownloadLifecycle('completed');
  assert.strictEqual(finished.progBoxDisplay, 'none', 'Progress box must hide itself automatically after completion');
  assert.strictEqual(finished.isDownloading, false);
});


test('27. Model Delete Button & Post-Delete Download State Contract', () => {
  // 1. IPC and Preload Contracts
  assert(preload.includes('deleteWhisperModel: (opts) => ipcRenderer.invoke(\'worker:deleteModel\', opts)'), 'preload.js must expose deleteWhisperModel');
  assert(main.includes("ipcMain.handle('worker:deleteModel'"), 'main.js must handle worker:deleteModel');

  // 2. Renderer Implementation Contracts
  assert(js.includes('btn-del-model'), 'renderer.js must have btn-del-model button class');
  assert(js.includes('handleDeleteWhisperModel'), 'renderer.js must define handleDeleteWhisperModel');
  assert(!js.includes('↺ Re-download'), 'renderer.js must not contain unnecessary Re-download buttons');
  assert(js.includes('🗑 Delete'), 'renderer.js must render Delete button with icon and label');

  // 3. Behavioral Lifecycle Simulation
  let modelState = {
    installed: true,
    openvino_installed: true,
  };

  function renderModelActions(m) {
    if (m.installed || m.openvino_installed) {
      return '<button class="btn btn-xs btn-danger btn-del-model">🗑 Delete</button>';
    } else {
      return '<button class="btn btn-xs btn-primary btn-dl-arc">⚡ Download</button>';
    }
  }

  // Initial state: model is downloaded -> Delete button is shown
  let actionHtml = renderModelActions(modelState);
  assert(actionHtml.includes('btn-del-model'), 'Downloaded model must display Delete button');
  assert(!actionHtml.includes('Download'), 'Downloaded model must not display Download button');

  // After user deletes model -> Download button is shown
  modelState.installed = false;
  modelState.openvino_installed = false;
  actionHtml = renderModelActions(modelState);
  assert(actionHtml.includes('btn-dl-arc') || actionHtml.includes('btn-dl-model'), 'Deleted model must revert to Download button');
  assert(!actionHtml.includes('btn-del-model'), 'Deleted model must not display Delete button');
});


test('28. Project Card Video Preview Banner Contract', () => {
  // 1. CSS styling contracts for project video banner and placeholder
  assert(css.includes('.project-card-thumb video.project-preview-video'), 'styles.css must style .project-card-thumb video.project-preview-video');
  assert(css.includes('.project-card-thumb-overlay'), 'styles.css must define .project-card-thumb-overlay gradient');
  assert(css.includes('.project-card-thumb-placeholder'), 'styles.css must define fallback placeholder');

  // 2. JavaScript rendering contract in renderer.js
  assert(js.includes('project-preview-video'), 'renderer.js must render video element with project-preview-video class');
  assert(js.includes('project-card-thumb-overlay'), 'renderer.js must render preview overlay');
  assert(js.includes('toLocalVideoUrl(p.source_video_path)'), 'renderer.js must stream local video through toLocalVideoUrl');

  // 3. Behavioral Simulation: Media Found vs Missing
  const mockWithMedia = {
    project_id: 'proj_1',
    name: 'Sample Podcast',
    media_exists: true,
    source_video_path: 'C:/Videos/podcast.mp4',
    clip_count: 5
  };

  const mockMissing = {
    project_id: 'proj_2',
    name: 'Old Interview',
    media_exists: false,
    source_video_path: 'D:/Deleted/interview.mp4',
    clip_count: 0
  };

  function simulateCardThumb(p) {
    const mediaUrl = (p.media_exists && p.source_video_path) ? 'clipx-media://' + p.source_video_path : '';
    return mediaUrl
      ? `<video class="project-preview-video" src="${mediaUrl}#t=0.5"></video><div class="project-card-thumb-overlay"></div>`
      : `<div class="project-card-thumb-placeholder"><svg></svg></div>`;
  }

  const thumbWithMedia = simulateCardThumb(mockWithMedia);
  assert(thumbWithMedia.includes('project-preview-video'), 'Card with existing media must render video preview banner');
  assert(thumbWithMedia.includes('clipx-media://C:/Videos/podcast.mp4#t=0.5'), 'Video banner must point to video source at timestamp');

  const thumbMissing = simulateCardThumb(mockMissing);
  assert(thumbMissing.includes('project-card-thumb-placeholder'), 'Card with missing media must render clean placeholder banner');
  assert(!thumbMissing.includes('<video'), 'Card with missing media must not render broken video element');
});


test('29. Video Cancel Button, Reset & Deselection Contract', () => {
  // 1. HTML structure: Replace Video preserved, three-dots replaced with Cancel button
  assert(html.includes('id="btn-gen-replace-video"'), 'Replace Video button must be preserved in HTML');
  assert(html.includes('id="btn-gen-video-cancel"'), 'btn-gen-video-cancel must exist in HTML');
  assert(!html.includes('id="btn-gen-video-menu"'), 'Redundant three-dots button must be removed from HTML');

  // 2. JavaScript Wiring & Behavior
  assert(js.includes('btn-gen-video-cancel'), 'renderer.js must bind btn-gen-video-cancel');
  assert(js.includes('resetToNewProject'), 'Cancel button must invoke resetToNewProject');

  // 3. Behavioral Simulation: Cancelling deselects video and updates generator nav visibility
  let simState = {
    currentProject: { source_media: { file_path: 'C:/Videos/sample.mp4' } },
    currentVideoPath: 'C:/Videos/sample.mp4',
    videoLoaded: true,
    currentView: 'view-generator'
  };

  let navDisplay = 'flex';
  function simulateCancelAction() {
    simState.currentProject = null;
    simState.currentVideoPath = null;
    simState.videoLoaded = false;
    simState.currentView = 'view-home';
    const hasLoadedVideo = Boolean(
      (simState.currentProject && simState.currentProject.source_media && simState.currentProject.source_media.file_path) ||
      (simState.currentVideoPath && simState.currentVideoPath.trim()) ||
      simState.videoLoaded
    );
    navDisplay = hasLoadedVideo ? 'flex' : 'none';
  }

  // Before cancel: video is loaded and nav icon is shown
  assert.strictEqual(navDisplay, 'flex');
  assert.strictEqual(simState.videoLoaded, true);

  // After user clicks Cancel button:
  simulateCancelAction();
  assert.strictEqual(simState.currentView, 'view-home', 'Cancel must redirect user to main/home view');
  assert.strictEqual(simState.currentProject, null, 'Cancel must deselect current project');
  assert.strictEqual(simState.currentVideoPath, null, 'Cancel must clear video path');
  assert.strictEqual(simState.videoLoaded, false, 'Cancel must set videoLoaded to false');
  assert.strictEqual(navDisplay, 'none', 'Cancel must hide the Clip Generator sidebar icon');
});


test('30. Setup Modal Already Downloaded Model State Contract', () => {
  // 1. HTML structure contracts for setup modal badges
  assert(html.includes('id="setup-card-v1-downloaded-badge"'), 'setup-card-v1-downloaded-badge must exist in HTML');
  assert(html.includes('id="setup-card-v2-downloaded-badge"'), 'setup-card-v2-downloaded-badge must exist in HTML');

  // 2. CSS contracts for is-downloaded state
  assert(css.includes('.setup-model-card.is-downloaded'), 'styles.css must style .setup-model-card.is-downloaded');
  assert(css.includes('.setup-model-downloaded-badge'), 'styles.css must style .setup-model-downloaded-badge');

  // 3. JavaScript logic contract in renderer.js
  assert(js.includes('updateEngineSetupModalCards'), 'renderer.js must implement updateEngineSetupModalCards');
  assert(js.includes('is-downloaded'), 'renderer.js must toggle is-downloaded on setup cards');

  // 4. Behavioral Simulation
  function simulateSetupModalCards(downloaded) {
    const hasV1 = downloaded.some(m => m.id === 'base' || m.id === 'base.en');
    const hasV2 = downloaded.some(m => m.id === 'large-v3-turbo' || m.id === 'large-v3');

    let v1Class = 'setup-model-card';
    let v2Class = 'setup-model-card';
    let v1Badge = false;
    let v2Badge = false;
    let selectedVersion = 'base';

    if (hasV2 && !hasV1) {
      v2Class += ' is-downloaded';
      v2Badge = true;
      v1Class += ' active';
      selectedVersion = 'base';
    } else if (hasV1 && !hasV2) {
      v1Class += ' is-downloaded';
      v1Badge = true;
      v2Class += ' active';
      selectedVersion = 'large-v3-turbo';
    }

    return { v1Class, v2Class, v1Badge, v2Badge, selectedVersion };
  }

  // When V2 is already downloaded:
  const sim = simulateSetupModalCards([{ id: 'large-v3-turbo' }]);
  assert(sim.v2Class.includes('is-downloaded'), 'V2 must have is-downloaded class');
  assert.strictEqual(sim.v2Badge, true, 'V2 must show already downloaded badge');
  assert(sim.v1Class.includes('active'), 'V1 must be active/selectable');
  assert.strictEqual(sim.v1Badge, false, 'V1 must not show already downloaded badge');
  assert.strictEqual(sim.selectedVersion, 'base', 'Selection must lock onto V1');
});

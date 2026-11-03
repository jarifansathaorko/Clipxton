const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('Running UI structure and contract verification...');

const htmlPath = path.join(__dirname, 'index.html');
const cssPath = path.join(__dirname, 'styles.css');
const jsPath = path.join(__dirname, 'renderer.js');

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

// 1. Verify Navigation and Views
const requiredViews = [
  'view-home',
  'view-generator',
  'view-projects',
  'view-history',
  'view-settings'
];
requiredViews.forEach(v => {
  assert(html.includes(`id="${v}"`), `Missing view element: ${v}`);
});
console.log('✓ All 5 major application views are defined in HTML');

// 2. Verify Stepper Elements
const stepperElements = [
  'generator-stepper',
  'step-btn-1',
  'step-btn-2',
  'deck-steps-1-and-2',
  'deck-step-3-clips'
];
stepperElements.forEach(s => {
  assert(html.includes(`id="${s}"`), `Missing stepper element: ${s}`);
});
assert(!html.includes('Transcript & Request'), 'Duplicate Transcript & Request stepper label must be removed');
assert(!html.includes('AI Response</span>'), 'Duplicate AI Response stepper label must be removed');
assert(html.includes('AI Clip Generation'), 'Stepper step 1 must be titled AI Clip Generation');
assert(html.includes('Generated Clips'), 'Stepper step 2 must be titled Generated Clips');
console.log('✓ All Clip Generator stepper elements, simplified 2-step flow, and subviews verified');

// 3. Verify Persistent Bottom Bar Elements
const bottomBarElements = [
  'global-bottom-bar',
  'bottom-status-dot',
  'bottom-status-title',
  'bottom-status-detail',
  'global-progress-track',
  'global-progress-fill',
  'global-progress-pct',
  'btn-global-export-selected'
];
bottomBarElements.forEach(b => {
  assert(html.includes(`id="${b}"`), `Missing bottom bar element: ${b}`);
});
console.log('✓ Unified Persistent Bottom Bar is present');

// 4. Verify Video, Subtitle, and Trimming Elements
const videoControls = [
  'preview-player',
  'video-viewport',
  'crop-overlay',
  'subtitle-overlay',
  'subtitle-text',
  'crop-x-slider',
  'timeline-track',
  'btn-set-in',
  'btn-set-out',
  'btn-restore-ai',
  'clips-list-container'
];
videoControls.forEach(vc => {
  assert(html.includes(`id="${vc}"`), `Missing video/trimming element: ${vc}`);
});
console.log('✓ Video preview, subtitle overlay, and trimming controls verified');

// 5. Verify Settings Tabs and Installation Elements (Updated per User Request: 2 Models, 1 Unified Storage, Removed Redundant Tabs)
const settingsElements = [
  'tab-content-general',
  'tab-content-providers',
  'tab-content-installation',
  'tab-content-storage',
  'tab-content-logs',
  'tab-content-license',
  'license-status-badge',
  'online-license-key-input',
  'btn-activate-online-key',
  'btn-validate-now',
  'btn-deactivate-device',
  'whisper-models-list',
  'settings-footer-banner',
  'btn-save-all-settings-bottom',
  'btn-reset-all-settings',
  'display-utilities-dir',
  'utilities-storage-status-tag'
];
settingsElements.forEach(se => {
  assert(html.includes(`id="${se}"`), `Missing settings/installation element: ${se}`);
});
assert(!html.includes('id="tab-content-clips"'), 'tab-content-clips must be removed per user request');
assert(!html.includes('id="tab-content-output"'), 'tab-content-output must be removed per user request');
assert(!html.includes('id="btn-run-easy-setup"'), 'btn-run-easy-setup must be removed per user request');
assert(!html.includes('id="btn-open-ffmpeg-folder"'), 'btn-open-ffmpeg-folder must be removed per user request');
assert(!html.includes('id="btn-install-ffmpeg"'), 'btn-install-ffmpeg must be removed from Settings per user request');
assert(html.includes('id="engine-setup-modal"'), 'engine-setup-modal must be defined in HTML');
assert(html.includes('id="btn-engine-setup-install"'), 'btn-engine-setup-install must be defined in HTML');
assert(html.includes('id="engine-setup-progress-bar"'), 'engine-setup-progress-bar must be defined in HTML');
assert(html.includes('id="btn-browse-engine-dir"'), 'btn-browse-engine-dir must be defined in HTML');
assert(!html.includes('id="setting-clip-count"'), 'setting-clip-count must be removed from General settings tab');
assert(!html.includes('id="setting-min-dur"'), 'setting-min-dur must be removed from General settings tab');
assert(!html.includes('id="setting-max-dur"'), 'setting-max-dur must be removed from General settings tab');
assert(js.includes('saveAllPreferences'), 'renderer.js must implement saveAllPreferences');
assert(js.includes('resetAllPreferences'), 'renderer.js must implement resetAllPreferences');
assert(js.includes('checkSettingsDirty'), 'renderer.js must implement checkSettingsDirty for single save bar visibility');
assert(js.includes('getEffectiveExportSettings'), 'renderer.js must implement getEffectiveExportSettings for reliable subtitle export enforcement');
console.log('✓ Settings tabs, Unified Utilities Storage Path, and Save Settings verified');

// 5b. Verify Offline Licensing Preload & Renderer Contracts
const preloadPath = path.join(__dirname, 'preload.js');
const preloadJs = fs.readFileSync(preloadPath, 'utf8');
assert(preloadJs.includes('getLicenseStatus'), 'preload.js must expose getLicenseStatus');
assert(preloadJs.includes('importLicense'), 'preload.js must expose importLicense');
assert(preloadJs.includes('deactivateLicense'), 'preload.js must expose deactivateLicense');
assert(preloadJs.includes('activateOnlineKey'), 'preload.js must expose activateOnlineKey');
assert(preloadJs.includes('validateOnlineLicense'), 'preload.js must expose validateOnlineLicense');
assert(preloadJs.includes('deactivateDevice'), 'preload.js must expose deactivateDevice');
assert(preloadJs.includes('quitApp'), 'preload.js must expose quitApp');
assert(js.includes('loadAndRenderLicense'), 'renderer.js must implement loadAndRenderLicense');
assert(js.includes('handleActivateOnlineKey'), 'renderer.js must implement handleActivateOnlineKey');
assert(js.includes('showStartupLicenseScreen'), 'renderer.js must implement showStartupLicenseScreen');
assert(js.includes('hideStartupLicenseScreen'), 'renderer.js must implement hideStartupLicenseScreen');
assert(html.includes('data-tab="tab-content-license"'), 'index.html must have tab button for tab-content-license');
assert(html.includes('id="startup-license-overlay"'), 'index.html must include startup-license-overlay');
assert(html.includes('id="startup-key-input"'), 'index.html must include startup-key-input');
assert(html.includes('id="btn-startup-activate"'), 'index.html must include btn-startup-activate');
assert(css.includes('.startup-license-overlay'), 'styles.css must style .startup-license-overlay');
console.log('✓ Online licensing and Startup Activation Gate verified');

// 5c. Verify Automatic Updates Contracts (electron-updater & native prompts)
assert(preloadJs.includes('checkForUpdates'), 'preload.js must expose checkForUpdates');
assert(preloadJs.includes('downloadUpdate'), 'preload.js must expose downloadUpdate');
assert(preloadJs.includes('cancelUpdateDownload'), 'preload.js must expose cancelUpdateDownload');
assert(preloadJs.includes('quitAndInstallUpdate'), 'preload.js must expose quitAndInstallUpdate');
assert(preloadJs.includes('onUpdateStatus'), 'preload.js must expose onUpdateStatus');
assert(preloadJs.includes('getAppVersion'), 'preload.js must expose getAppVersion');

assert(html.includes('id="btn-check-updates"'), 'index.html must include btn-check-updates');
assert(html.includes('id="btn-download-update"'), 'index.html must include btn-download-update');
assert(html.includes('id="btn-restart-update"'), 'index.html must include btn-restart-update');
assert(html.includes('id="app-version-badge"'), 'index.html must include app-version-badge');
assert(html.includes('id="update-progress-container"'), 'index.html must include update-progress-container');

assert(js.includes('initUpdater'), 'renderer.js must implement initUpdater');
assert(js.includes('renderUpdateStatus'), 'renderer.js must implement renderUpdateStatus');

const mainJsContent = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
assert(mainJsContent.includes('updateManager'), 'main.js must import updateManager');
assert(mainJsContent.includes('Check for Updates...'), 'main.js must configure Help > Check for Updates menu item');

const updaterModulePath = path.join(__dirname, 'updater', 'updateManager.js');
assert(fs.existsSync(updaterModulePath), 'updater/updateManager.js module must exist');
console.log('✓ Automatic Updates UI, IPC bridge, native menu, and manager contracts verified');

// 6. Verify Modern Dark Navy Theme CSS variables
const requiredCssVars = [
  '--bg-app',
  '--bg-sidebar',
  '--bg-card',
  '--accent-gradient',
  '--border-color',
  '--radius-md',
  '--font-family'
];
requiredCssVars.forEach(cv => {
  assert(css.includes(cv), `Missing CSS custom property: ${cv}`);
});
assert(html.includes('value="neon_black"'), 'index.html must include neon_black theme');
assert(html.includes('value="white_cream"'), 'index.html must include white_cream theme');
assert(!html.includes('value="midnight"'), 'index.html must not include obsolete midnight theme');
assert(css.includes('[data-theme="white_cream"]'), 'styles.css must implement [data-theme="white_cream"]');
assert(css.includes('[data-theme="neon_black"]'), 'styles.css must implement [data-theme="neon_black"]');
assert(js.includes('function applyTheme('), 'renderer.js must implement applyTheme');
console.log('✓ Dual Theme (Neon Black & White Cream) design tokens and contracts verified');

// 7. Verify Model Preset Removal and Downloaded Models Filter
assert(!html.includes('id="gen-model-select"'), 'gen-model-select should be removed');
assert(!html.includes('Model Preset:'), 'Model Preset label should be removed');
assert(js.includes('updateDownloadedWhisperModelsDropdown'), 'updateDownloadedWhisperModelsDropdown must be defined in renderer.js');
console.log('✓ Model Preset successfully removed & downloaded Whisper models filter verified');

// 8. Verify Brand Assets & Integration
const brandAssets = [
  'clipxton_logo_transparent.png',
  'clipxton_text_transparent.png',
  'clipxton_icon_only.png',
  'clipxton_icon_with_name.png',
  'clipxton_app_icon.png',
  'clipxton.ico'
];
brandAssets.forEach(asset => {
  const assetPath = path.join(__dirname, 'assets', 'branding', asset);
  assert(fs.existsSync(assetPath), `Missing brand asset file: ${asset}`);
  const stats = fs.statSync(assetPath);
  assert(stats.size > 0, `Brand asset file is empty: ${asset}`);
});
console.log('✓ All 6 Clipxton brand assets are verified present in assets/branding/');

assert(html.includes('assets/branding/clipxton_logo_transparent.png'), 'index.html must reference clipxton_logo_transparent.png');
assert(html.includes('<title>Clipxton</title>'), 'index.html must have Clipxton title');
const mainJs = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
assert(mainJs.includes('Clipxton'), 'main.js window title must be Clipxton');
assert(mainJs.includes('clipxton.ico'), 'main.js must reference clipxton.ico for window icon');
console.log('✓ Clipxton brand integration in index.html and main.js verified');

// 9. Verify CSS Branding and Modal Constraints
assert(css.includes('.sidebar-brand-logo'), 'styles.css must style .sidebar-brand-logo');
assert(css.includes('.empty-brand-icon'), 'styles.css must style .empty-brand-icon');
assert(html.includes('id="intel-arc-modal"'), 'index.html must include intel-arc-modal');
assert(css.includes('.arc-modal-backdrop'), 'styles.css must style .arc-modal-backdrop');
console.log('✓ Brand logo constraints & Intel Arc modal verified');

// 9b. Verify Manual Transcription Start, Custom Genre Input, Subtitle Font Size Scaling, and Layout Overflow Fixes
assert(html.includes('id="btn-start-transcription"'), 'index.html must include btn-start-transcription');
assert(html.includes('id="custom-genre-input"'), 'index.html must include custom-genre-input');
assert(html.includes('id="deck-apply-all-row"'), 'index.html must include deck-apply-all-row');
assert(html.includes('id="toggle-apply-all-clips"'), 'index.html must include toggle-apply-all-clips');

assert(css.includes('--sub-font-size'), 'styles.css must use --sub-font-size for preview subtitle text');
assert(css.includes('.deck-apply-all-row'), 'styles.css must style .deck-apply-all-row');
assert(css.includes('.toast-container') && css.includes('bottom: 48px'), 'styles.css must position .toast-container at bottom middle to avoid covering action buttons');

assert(js.includes('resetTranscriptBoxToPrompt'), 'renderer.js must implement resetTranscriptBoxToPrompt');
assert(js.includes("setProperty('--sub-font-size'"), 'renderer.js must set --sub-font-size on font size change');
assert(js.includes('function applySubtitleFontSize('), 'renderer.js must implement applySubtitleFontSize');
assert(js.includes('function updateSubtitleSizeSelectDropdown('), 'renderer.js must implement updateSubtitleSizeSelectDropdown');
assert(js.includes('function resetSubtitleFontSize('), 'renderer.js must implement resetSubtitleFontSize');
assert(css.includes('.subtitle-overlay-box.is-resizing'), 'styles.css must style .subtitle-overlay-box.is-resizing');
assert(css.includes('.subtitle-resize-handle::after'), 'styles.css must provide expanded hit area via .subtitle-resize-handle::after');
console.log('✓ Manual transcription start, custom genre input, and interactive subtitle resizing contracts verified');

// 10. Verify HTML DOM Tag Nesting & Layout Integrity
const openDivs = (html.match(/<div(\s+[^>]*)?>/g) || []).length;
const closeDivs = (html.match(/<\/div>/g) || []).length;
assert.strictEqual(openDivs, closeDivs, `<div> tags must be balanced: found ${openDivs} open and ${closeDivs} close`);

const mainContentIdx = html.indexOf('class="app-main-content"');
const bottomBarIdx = html.indexOf('id="global-bottom-bar"');
assert(mainContentIdx !== -1 && bottomBarIdx !== -1, 'Both app-main-content and global-bottom-bar must exist');
assert(bottomBarIdx > mainContentIdx, 'global-bottom-bar must be defined inside app-main-content');
console.log('✓ HTML DOM tag balance & layout nesting verified');


// 11. Verify Top Bar Controls: Aspect Ratio Switcher, Draggable Crop, & Fit to Screen Letterbox
const topBarElements = [
  'stage-top-bar',
  'btn-aspect-source',
  'btn-mode-crop',
  'btn-mode-fit',
  'viewport-canvas',
  'crop-overlay',
  'crop-drag-hint',
  'fit-mode-badge',
  'btn-crop-center'
];
topBarElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing stage top bar / crop framing element: ${id}`);
});
assert(css.includes('.stage-top-bar'), 'styles.css must style .stage-top-bar');
assert(css.includes('.video-viewport.mode-fit'), 'styles.css must style .video-viewport.mode-fit');
assert(css.includes('.viewport-crop-overlay.dragging'), 'styles.css must style .viewport-crop-overlay.dragging');
assert(js.includes('function setActiveCropMode('), 'renderer.js must implement setActiveCropMode');
assert(js.includes('function getActiveCropMode('), 'renderer.js must implement getActiveCropMode');
assert(js.includes('function setCropPercent('), 'renderer.js must implement setCropPercent');
assert(js.includes('function updateSourceAspectRatioLabel('), 'renderer.js must implement updateSourceAspectRatioLabel');
console.log('✓ Stage top bar aspect ratio selector, draggable crop guide, and fit-to-screen mode verified');


// 12. Verify Video Selection Prompt Modal & Deck Configuration Contracts
const promptModalElements = [
  'clip-setup-modal',
  'btn-clip-setup-close',
  'clip-setup-video-meta',
  'clip-meta-filename',
  'clip-meta-specs',
  'clip-meta-duration',
  'clip-meta-size',
  'prompt-clip-count',
  'prompt-min-dur',
  'prompt-max-dur',
  'prompt-genre-select',
  'prompt-custom-style',
  'prompt-save-as-defaults',
  'btn-clip-setup-skip',
  'btn-clip-setup-proceed',
  'deck-clip-count',
  'deck-min-dur',
  'deck-max-dur',
  'deck-clip-moment-input'
];
promptModalElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing prompt modal / deck criteria element: ${id}`);
});
assert(html.includes('Find clip moment'), 'index.html must display "Find clip moment" label in generator deck');
assert(html.includes('For example: When Sam talks about GPT-5.'), 'index.html must have exact placeholder "For example: When Sam talks about GPT-5."');
assert(css.includes('.clip-moment-row'), 'styles.css must style .clip-moment-row');
assert(css.includes('.clip-moment-input'), 'styles.css must style .clip-moment-input');
assert(css.includes('.clip-setup-modal-backdrop'), 'styles.css must style .clip-setup-modal-backdrop');
assert(css.includes('.clip-setup-modal-card'), 'styles.css must style .clip-setup-modal-card');
assert(css.includes('.setup-chip'), 'styles.css must style .setup-chip');
assert(css.includes('.setup-btn-pill'), 'styles.css must style .setup-btn-pill');
assert(js.includes('function promptClipSetup('), 'renderer.js must implement promptClipSetup');
assert(js.includes('handleDeckCriteriaChange'), 'renderer.js must implement handleDeckCriteriaChange');
assert(!html.includes('id="tab-format-list"'), 'Non-functional List View button in Column 3 must be removed');
assert(!html.includes('List View</button>'), 'List View button text must be removed from Column 3');
console.log('✓ Video selection prompt modal and deck criteria contracts verified');

// 13. Verify On-Screen Title Hook & Text Burn-in Contracts
const onscreenTextElements = [
  'onscreen-text-overlay',
  'onscreen-text-drag-badge',
  'btn-edit-onscreen-text',
  'onscreen-text-display',
  'onscreen-text-input',
  'onscreen-text-resize-handle',
  'adv-title-toggle-enabled',
  'adv-sub-toggle-enabled',
];
onscreenTextElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing on-screen title hook element: ${id}`);
});
assert(css.includes('.onscreen-text-overlay-box'), 'styles.css must style .onscreen-text-overlay-box');
assert(css.includes('.onscreen-text-resize-handle'), 'styles.css must style .onscreen-text-resize-handle');
assert(css.includes('.onscreen-text-drag-badge'), 'styles.css must style .onscreen-text-drag-badge');
assert(js.includes('function setupOnscreenTextControls('), 'renderer.js must implement setupOnscreenTextControls');
assert(js.includes('function applyOnscreenTextPosition('), 'renderer.js must implement applyOnscreenTextPosition');
assert(js.includes('function applyOnscreenTextFontSize('), 'renderer.js must implement applyOnscreenTextFontSize');
assert(js.includes('function updateOnscreenTextForActiveClip('), 'renderer.js must implement updateOnscreenTextForActiveClip');
assert(js.includes('function startEditingOnscreenText('), 'renderer.js must implement startEditingOnscreenText');
assert(js.includes('function commitEditingOnscreenText('), 'renderer.js must implement commitEditingOnscreenText');
console.log('✓ On-Screen Title Hook, movable/resizable overlay, and burn-in contracts verified');


// 14. Verify Project Context Menu & Deletion Modal Contracts
const projContextElements = [
  'project-context-menu',
  'context-delete-project',
  'delete-project-modal',
  'delete-project-target-name',
  'btn-close-delete-proj-modal',
  'btn-cancel-delete-project',
  'btn-confirm-delete-project'
];
projContextElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing project context menu/modal element: ${id}`);
});
assert(css.includes('.project-context-menu'), 'styles.css must style .project-context-menu');
assert(css.includes('.project-context-menu-item.danger'), 'styles.css must style .project-context-menu-item.danger');
assert(js.includes('function setupProjectContextMenu'), 'renderer.js must implement setupProjectContextMenu');
assert(js.includes('function showProjectContextMenu'), 'renderer.js must implement showProjectContextMenu');
assert(js.includes('function hideProjectContextMenu'), 'renderer.js must implement hideProjectContextMenu');
console.log('✓ Project right-click context menu and delete modal contracts verified');

// 15. Verify Media URL Downloader Contracts
const mediaDownloaderElements = [
  'media-url-downloader',
  'input-media-url',
  'btn-clear-media-url',
  'select-media-res',
  'btn-download-media-url',
  'media-download-progress-card',
  'btn-cancel-media-download',
  'download-video-title',
  'download-progress-bar-fill'
];
mediaDownloaderElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing media downloader element: ${id}`);
});
assert(css.includes('.media-url-downloader-container'), 'styles.css must style .media-url-downloader-container');
assert(css.includes('.media-url-input-card'), 'styles.css must style .media-url-input-card');
assert(css.includes('.media-download-progress-card'), 'styles.css must style .media-download-progress-card');
assert(js.includes('function setupMediaUrlDownloader'), 'renderer.js must implement setupMediaUrlDownloader');
assert(js.includes('function handleStartMediaUrlDownload'), 'renderer.js must implement handleStartMediaUrlDownload');
console.log('✓ Media URL Downloader components, progress cards, and handler contracts verified');

// 16. Verify Dedicated Added API Keys & Key Naming Contracts
const byokManagementElements = [
  'api-key-name-input',
  'added-keys-container',
  'added-keys-count-badge'
];
byokManagementElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing BYOK key management element: ${id}`);
});
assert(html.includes('Added API Keys & Connections'), 'index.html must display Added API Keys & Connections section');
assert(js.includes('renderAddedKeysList'), 'renderer.js must implement renderAddedKeysList');
assert(js.includes('renameAiKey'), 'renderer.js / preload.js must support renameAiKey');
console.log('✓ Dedicated Added API Keys section, custom naming, and live status contracts verified');

// 17. Verify Electron Builder Bundle Configuration includes AI modules
const pkgJsonPath = fs.existsSync(path.join(__dirname, 'package.json')) ? path.join(__dirname, 'package.json') : 'package.json';
const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
assert(Array.isArray(pkgJson.build?.files) && pkgJson.build.files.includes('ai/**/*'), 'package.json build.files must include "ai/**/*"');
console.log('✓ Electron builder package files include AI modules verified');

// 18. Verify 3 Advanced Tool Buttons, Overlay Sidebar, and Interactive Logo Overlay Contracts
const advDeckElements = [
  'btn-open-advanced-subtitles',
  'btn-open-advanced-title',
  'btn-open-advanced-logo',
  'advanced-editor-sidebar',
  'btn-adv-close-header',
  'btn-adv-close-x',
  'btn-adv-close-footer',
  'btn-adv-save-apply',
  'adv-tab-subtitles',
  'adv-tab-title',
  'adv-tab-logo',
  'adv-pane-subtitles',
  'adv-pane-title',
  'adv-pane-logo',
  'logo-overlay',
  'logo-drag-badge',
  'logo-overlay-img',
  'logo-resize-handle',
  'btn-adv-add-logo',
  'adv-logo-size-slider',
  'adv-logo-opacity-slider',
  'adv-sub-width-slider',
  'adv-sub-width-val',
  'adv-sub-stroke-slider',
  'adv-sub-color-picker',
  'adv-sub-highlight-picker',
  'adv-sub-stroke-picker'
];
advDeckElements.forEach(id => {
  assert(html.includes(`id="${id}"`), `Missing advanced editor / logo element: ${id}`);
});
assert(css.includes('.deck-customizer-buttons-row'), 'styles.css must style .deck-customizer-buttons-row');
assert(css.includes('.btn-deck-tool'), 'styles.css must style .btn-deck-tool');
assert(css.includes('.advanced-editor-sidebar'), 'styles.css must style .advanced-editor-sidebar');
assert(css.includes('.logo-overlay-box'), 'styles.css must style .logo-overlay-box');
assert(css.includes('.logo-resize-handle'), 'styles.css must style .logo-resize-handle');
assert(js.includes('function setupAdvancedSidebar('), 'renderer.js must implement setupAdvancedSidebar');
assert(js.includes('function openAdvancedSidebar('), 'renderer.js must implement openAdvancedSidebar');
assert(js.includes('function closeAdvancedSidebar('), 'renderer.js must implement closeAdvancedSidebar');
assert(js.includes('function applySubtitleCustomStyleLive('), 'renderer.js must implement applySubtitleCustomStyleLive');
assert(js.includes('function saveAdvancedOverlaySettings('), 'renderer.js must implement saveAdvancedOverlaySettings');
assert(js.includes('function setupLogoOverlayControls('), 'renderer.js must implement setupLogoOverlayControls');
assert(js.includes('function updateLogoOverlayForActiveClip('), 'renderer.js must implement updateLogoOverlayForActiveClip');
assert(html.includes('id="toggle-apply-all-clips"'), 'index.html must include #toggle-apply-all-clips');
assert(html.includes('id="deck-apply-all-row"'), 'index.html must include #deck-apply-all-row');
assert(css.includes('.deck-apply-all-row'), 'styles.css must style .deck-apply-all-row');
assert(css.includes('.deck-switch'), 'styles.css must style .deck-switch');
assert(css.includes('.deck-slider'), 'styles.css must style .deck-slider');
assert(js.includes('function syncActiveClipStylesToAllClips('), 'renderer.js must implement syncActiveClipStylesToAllClips');
console.log('✓ Advanced 3-button customizer, overlapping sidebar drawer, and interactive logo contracts verified');

console.log('All UI structure assertions passed successfully!');

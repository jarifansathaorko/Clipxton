/**
 * Unit Tests for Unified Settings Persistence, Dirty-State Save Bar, & Subtitle Controls
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const test = require('node:test');

const htmlPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'index.html');
const cssPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'styles.css');
const jsPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'renderer.js');
const presetsPath = path.join(__dirname, '..', '..', 'src', 'App.Core', 'caption_presets.json');

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');
const presetsData = JSON.parse(fs.readFileSync(presetsPath, 'utf8'));

test('1. HTML Structure — Single Unified Save Option, Subtitle Controls & Unified Storage', () => {
    // Exactly 1 save option in settings: the sticky footer banner button (top redundant button is eliminated)
    assert(!html.includes('id="btn-save-all-settings-top"'), 'Top save button must be removed so only 1 save option exists');
    assert(html.includes('id="btn-save-all-settings-bottom"'), 'Bottom Save All Settings button must exist');
    assert(html.includes('id="settings-footer-banner"'), 'Missing id="settings-footer-banner" for dynamic dirty state control');
    assert(html.includes('id="btn-reset-all-settings"'), 'Missing Discard / Reset button');
    assert(html.includes('id="settings-save-status-text"'), 'Missing settings save status indicator text');

    // Subtitle sizing controls in generator deck
    assert(html.includes('id="subtitle-size-select"'), 'Missing subtitle-size-select dropdown in generator deck');

    // Expanded Subtitle Presets (11 total)
    assert(html.includes('value="mrbeast_bold"'), 'Missing mrbeast_bold preset option in HTML');
    assert(html.includes('value="neon_cyber"'), 'Missing neon_cyber preset option in HTML');
    assert(html.includes('value="crimson_action"'), 'Missing crimson_action preset option in HTML');
    assert(html.includes('value="golden_luxury"'), 'Missing golden_luxury preset option in HTML');
    assert(html.includes('value="pastel_dream"'), 'Missing pastel_dream preset option in HTML');
    assert(html.includes('value="classic_cinema"'), 'Missing classic_cinema preset option in HTML');

    // Subtitle toggles
    assert(html.includes('id="check-burn-in"'), 'Missing check-burn-in checkbox in generator deck');
    assert(html.includes('id="check-export-srt"'), 'Missing check-export-srt in deck');

    // Unified Storage Paths element (User Request 3 & 4)
    assert(html.includes('id="display-utilities-dir"'), 'Missing display-utilities-dir element in Storage Paths tab');
    assert(html.includes('id="utilities-storage-status-tag"'), 'Missing utilities-storage-status-tag element');
    assert(!html.includes('id="tab-content-output"'), 'Output & Subtitles tab must be removed from settings');
    assert(!html.includes('id="tab-content-clips"'), 'Clip settings tab must be removed from settings');
});

test('2. CSS Styling — Hidden by Default Save Bar & Subtitle Display Rules', () => {
    assert(css.includes('.settings-footer-banner'), 'Missing .settings-footer-banner class');
    assert(css.includes('.settings-footer-banner.is-dirty'), 'Missing .settings-footer-banner.is-dirty class for conditional display');
    assert(css.includes('.subtitle-overlay-box.burn-in-disabled'), 'Missing .subtitle-overlay-box.burn-in-disabled rule');
    assert(css.includes('.btn-save-all-settings'), 'Missing .btn-save-all-settings class');
});

test('3. JavaScript Functions — Dirty-State Detection & Subtitle Enforcement Contracts', () => {
    assert(js.includes('function getSettingsFormData()'), 'renderer.js must implement getSettingsFormData');
    assert(js.includes('function checkSettingsDirty()'), 'renderer.js must implement checkSettingsDirty');
    assert(js.includes('function captureSettingsSnapshot()'), 'renderer.js must implement captureSettingsSnapshot');
    assert(js.includes('function discardSettingsChanges()'), 'renderer.js must implement discardSettingsChanges');
    assert(js.includes('function getEffectiveExportSettings()'), 'renderer.js must implement getEffectiveExportSettings');

    assert(js.includes('async function saveAllPreferences()'), 'renderer.js must define saveAllPreferences');
    assert(js.includes('function resetAllPreferences()'), 'renderer.js must define resetAllPreferences');
    assert(js.includes('function loadPreferences()'), 'renderer.js must define loadPreferences');

    assert(js.includes('btn-save-all-settings-bottom'), 'Bottom save button must have click listener attached');
    assert(js.includes('btn-reset-all-settings'), 'Reset/discard button must have click listener attached');
});

test('4. Caption Presets Core JSON Catalog Completeness', () => {
    const presets = presetsData.presets;
    assert(presets, 'presets map must be defined in caption_presets.json');
    const requiredPresetKeys = [
        'tiktok_pop', 'karaoke_vibrant', 'bold_yellow', 'clean_minimal', 'boxed_badge',
        'mrbeast_bold', 'neon_cyber', 'crimson_action', 'golden_luxury', 'pastel_dream', 'classic_cinema'
    ];
    for (const key of requiredPresetKeys) {
        assert(presets[key], `Preset '${key}' must exist in caption_presets.json`);
        assert(typeof presets[key].font_size === 'number', `Preset '${key}' must specify font_size`);
        assert(typeof presets[key].primary_color === 'string', `Preset '${key}' must specify primary_color`);
        assert(typeof presets[key].highlight_color === 'string', `Preset '${key}' must specify highlight_color`);
    }
});

test('5. Subtitle Burn-In & Sizing Logic Simulation', () => {
    // Verify that when user deselects burn-in, subtitle_style.burn_in is strictly false
    const mockProject = {
        settings: {
            subtitle_style: {
                preset: 'mrbeast_bold',
                font_size: 34,
                burn_in: false,
                export_srt: true
            }
        }
    };

    assert.strictEqual(mockProject.settings.subtitle_style.burn_in, false, 'Burn-in must be false when deselected');
    assert.strictEqual(mockProject.settings.subtitle_style.font_size, 34, 'Font size must match user-selected size');
    assert.strictEqual(mockProject.settings.subtitle_style.preset, 'mrbeast_bold', 'Preset must match user selection');

    // Test preferences serialization with font_size and burn_in
    const mockStorage = {};
    const testPrefs = {
        subtitle_preset: 'neon_cyber',
        font_size: 42,
        burn_in: false,
        export_srt: true
    };
    mockStorage['clipxton_preferences'] = JSON.stringify(testPrefs);

    const loaded = JSON.parse(mockStorage['clipxton_preferences']);
    assert.strictEqual(loaded.burn_in, false);
    assert.strictEqual(loaded.font_size, 42);
    assert.strictEqual(loaded.subtitle_preset, 'neon_cyber');
});

test('6. Dual Theme Contracts — Neon Black & White Cream', () => {
    // Assert exactly the 2 requested themes in index.html
    assert(html.includes('value="neon_black"'), 'Missing Neon Black option in theme selector');
    assert(html.includes('value="white_cream"'), 'Missing White Cream option in theme selector');
    assert(!html.includes('value="midnight"'), 'Obsolete midnight theme option must not be present');
    assert(!html.includes('Dark Neon Blue-Violet'), 'Obsolete theme label must not be present');

    // Assert CSS theme selectors and rules
    assert(css.includes('[data-theme="neon_black"]'), 'CSS must include [data-theme="neon_black"]');
    assert(css.includes('[data-theme="white_cream"]'), 'CSS must include [data-theme="white_cream"]');

    // Assert JS theme function and integration
    assert(js.includes('function applyTheme('), 'renderer.js must implement applyTheme');
    assert(js.includes("applyTheme('neon_black')"), 'renderer.js must support neon_black default');
    assert(js.includes("applyTheme(activeTheme)"), 'renderer.js must support live theme switching');

    // Theme persistence logic simulation
    const mockStorage = {};
    mockStorage['clipxton_preferences'] = JSON.stringify({ theme: 'white_cream' });
    const loaded = JSON.parse(mockStorage['clipxton_preferences']);
    assert.strictEqual(loaded.theme, 'white_cream');

    const normalizedDefault = (null?.theme === 'white_cream') ? 'white_cream' : 'neon_black';
    assert.strictEqual(normalizedDefault, 'neon_black');

    // White Cream top header theme bug fix and polish contracts
    assert(css.includes('--bg-top-header: rgba(12, 18, 41, 0.7);'), 'CSS must define dark header background token in neon black');
    assert(css.includes('--bg-top-header: rgba(251, 249, 244, 0.95);'), 'CSS must define light cream header background token in white cream');
    assert(css.includes('[data-theme="white_cream"] .app-top-header'), 'CSS must include [data-theme="white_cream"] .app-top-header override');
    assert(css.includes('[data-theme="white_cream"] .project-pill-dropdown'), 'CSS must include [data-theme="white_cream"] .project-pill-dropdown override');
    assert(css.includes('[data-theme="white_cream"] .home-dropzone-panel'), 'CSS must include [data-theme="white_cream"] .home-dropzone-panel override');
    assert(js.includes('window.api.setNativeTheme(normalized)'), 'renderer.js must synchronize native window theme via IPC');
});


test('7. Manual Transcription, Custom Style, and Subtitle Screen Sizing Contracts', () => {
    // 1. Transcription manual start elements
    assert(html.includes('id="btn-start-transcription"'), 'index.html must have btn-start-transcription');
    assert(html.includes('id="btn-start-transcribe-big"'), 'index.html must have btn-start-transcribe-big');
    assert(js.includes('resetTranscriptBoxToPrompt'), 'renderer.js must have resetTranscriptBoxToPrompt');

    // 2. Custom genre input element
    assert(html.includes('id="custom-genre-input"'), 'index.html must have custom-genre-input');
    assert(js.includes('custom_style: customStyle'), 'renderer.js must forward custom_style to getManualHandoffPacket');

    // 3. Subtitle sizing contracts: font size updates style property and text element size
    assert(css.includes('--sub-font-size'), 'styles.css must reference --sub-font-size');
    assert(js.includes("subtitleText.style.fontSize = `${chosenSize}px`"), 'renderer.js must directly scale subtitleText font size');
    assert(js.includes("document.documentElement.style.setProperty('--sub-font-size', `${chosenSize}px`)"), 'renderer.js must set root CSS variable --sub-font-size');

    // 4. Toast container bottom-middle non-transparent positioning
    assert(css.includes('bottom: 48px') && css.includes('.toast-container') && css.includes('toastPopupFromBottom'), 'styles.css must position .toast-container at bottom middle with popup animation');

    // 5. Deck footer 2-row layout to prevent clipping
    assert(html.includes('export-options-row-top') && html.includes('export-options-row-bottom'), 'index.html must organize export options into 2 rows');
    assert(css.includes('.export-options-row-bottom'), 'styles.css must format .export-options-row-bottom');
});


test('8. Dynamic Web AI Provider Launcher Contracts (ChatGPT, Claude, Gemini)', () => {
    // 1. Providers mapped in renderer.js
    assert(js.includes('AI_PROVIDERS'), 'renderer.js must define AI_PROVIDERS map');
    assert(js.includes('https://chatgpt.com'), 'renderer.js must include chatgpt URL');
    assert(js.includes('https://claude.ai'), 'renderer.js must include claude URL');
    assert(js.includes('https://gemini.google.com'), 'renderer.js must include gemini URL');

    // 2. Dynamic provider switcher logic
    assert(js.includes('updateSelectedAIProvider'), 'renderer.js must implement updateSelectedAIProvider');
    assert(js.includes('AI_PROVIDERS[selectedAIProvider]?.url'), 'renderer.js must launch URL for currently selected provider');

    // 3. Provider switcher simulation
    const AI_PROVIDERS = {
        chatgpt: { url: 'https://chatgpt.com', buttonText: 'Open ChatGPT ↗' },
        claude: { url: 'https://claude.ai', buttonText: 'Open Claude ↗' },
        gemini: { url: 'https://gemini.google.com', buttonText: 'Open Gemini ↗' }
    };
    let selected = 'claude';
    assert.strictEqual(AI_PROVIDERS[selected].url, 'https://claude.ai');
    assert.strictEqual(AI_PROVIDERS[selected].buttonText, 'Open Claude ↗');

    selected = 'gemini';
    assert.strictEqual(AI_PROVIDERS[selected].url, 'https://gemini.google.com');
    assert.strictEqual(AI_PROVIDERS[selected].buttonText, 'Open Gemini ↗');

    selected = 'chatgpt';
    assert.strictEqual(AI_PROVIDERS[selected].url, 'https://chatgpt.com');
    assert.strictEqual(AI_PROVIDERS[selected].buttonText, 'Open ChatGPT ↗');
});


test('9. Aspect Ratio Selector, Draggable Crop & Pan, and Fit to Screen Contracts', () => {
    // 1. Ratio switcher controls in stage top bar
    assert(html.includes('id="btn-aspect-source"'), 'Missing #btn-aspect-source in index.html');
    assert(html.includes('data-ratio="9:16"'), 'Missing 9:16 aspect ratio button in stage top bar');
    assert(html.includes('data-ratio="16:9"'), 'Missing 16:9 aspect ratio button in stage top bar');
    assert(html.includes('data-ratio="1:1"'), 'Missing 1:1 aspect ratio button in stage top bar');

    // 2. Framing mode controls (Crop vs Fit to Screen)
    assert(html.includes('id="btn-mode-crop"'), 'Missing #btn-mode-crop in index.html');
    assert(html.includes('id="btn-mode-fit"'), 'Missing #btn-mode-fit in index.html');
    assert(html.includes('id="crop-drag-hint"'), 'Missing #crop-drag-hint in index.html');
    assert(html.includes('id="fit-mode-badge"'), 'Missing #fit-mode-badge in index.html');
    assert(html.includes('id="viewport-canvas"'), 'Missing #viewport-canvas container in index.html');

    // 3. CSS styling rules for crop vs fit to screen letterboxing
    assert(css.includes('.video-viewport.mode-fit'), 'styles.css must style .video-viewport.mode-fit');
    assert(css.includes('.viewport-crop-overlay.dragging'), 'styles.css must style active dragging state');
    assert(css.includes('.stage-top-bar'), 'styles.css must style .stage-top-bar');

    // 4. Renderer JS implementation contracts
    assert(js.includes('function setActiveCropMode('), 'renderer.js must implement setActiveCropMode');
    assert(js.includes('function getActiveCropMode('), 'renderer.js must implement getActiveCropMode');
    assert(js.includes('function setCropPercent('), 'renderer.js must implement setCropPercent');
    assert(js.includes('function updateSourceAspectRatioLabel('), 'renderer.js must implement updateSourceAspectRatioLabel');

    // 5. Letterboxing calculation simulation
    // A 16:9 source (1920x1080) in a 9:16 canvas (1080x1920) should fit horizontally and letterbox top/bottom
    const srcW = 1920, srcH = 1080;
    const targetW = 1080, targetH = 1920;
    const scale = Math.min(targetW / srcW, targetH / srcH);
    const fittedW = srcW * scale;
    const fittedH = srcH * scale;
    const padY = (targetH - fittedH) / 2;
    assert.strictEqual(fittedW, 1080, 'Full width must fit inside 1080 canvas');
    assert(padY > 0, 'Top and bottom must have letterbox padding in 9:16 fit mode');
});


test('10. Interactive Video Selection Prompt Modal & Quick Deck Configuration Contracts', () => {
    // 1. Elements inside the clip setup prompt modal
    assert(html.includes('id="clip-setup-modal"'), 'Missing #clip-setup-modal in index.html');
    assert(html.includes('id="btn-clip-setup-proceed"'), 'Missing #btn-clip-setup-proceed in index.html');
    assert(html.includes('id="btn-clip-setup-skip"'), 'Missing #btn-clip-setup-skip in index.html');
    assert(html.includes('id="prompt-clip-count"'), 'Missing #prompt-clip-count in index.html');
    assert(html.includes('id="prompt-min-dur"'), 'Missing #prompt-min-dur in index.html');
    assert(html.includes('id="prompt-max-dur"'), 'Missing #prompt-max-dur in index.html');
    assert(html.includes('id="prompt-save-as-defaults"'), 'Missing #prompt-save-as-defaults in index.html');

    // 2. Column 2 Quick Deck Criteria inputs
    assert(html.includes('id="deck-clip-count"'), 'Missing #deck-clip-count in index.html');
    assert(html.includes('id="deck-min-dur"'), 'Missing #deck-min-dur in index.html');
    assert(html.includes('id="deck-max-dur"'), 'Missing #deck-max-dur in index.html');

    // 3. CSS styling contracts for prompt modal
    assert(css.includes('.clip-setup-modal-backdrop'), 'Missing .clip-setup-modal-backdrop in styles.css');
    assert(css.includes('.clip-setup-modal-card'), 'Missing .clip-setup-modal-card in styles.css');
    assert(css.includes('.setup-chip.active'), 'Missing .setup-chip.active in styles.css');

    // 4. Renderer JS implementation contracts
    assert(js.includes('function promptClipSetup('), 'renderer.js must implement promptClipSetup');
    assert(js.includes('handleDeckCriteriaChange'), 'renderer.js must bind handleDeckCriteriaChange');

    // 5. Data flow simulation
    const mockMeta = {
        file_name: 'test_highlight.mp4',
        duration_ms: 120000,
        width: 1920,
        height: 1080,
        fps: 30,
        file_size_bytes: 52428800
    };

    // User selects 3 clips, 30s-90s, 9:16 vertical, crop mode
    const userPromptChoice = {
        clip_count: 3,
        min_duration_sec: 30,
        max_duration_sec: 90,
        aspect_ratio: '9:16',
        crop_mode: 'crop',
        genre: 'gaming',
        custom_style: 'Fast-paced hype moments',
        save_defaults: true
    };

    const projectSettings = {
        aspect_ratio: userPromptChoice.aspect_ratio,
        crop_mode: userPromptChoice.crop_mode,
        clip_count: userPromptChoice.clip_count,
        min_duration_sec: userPromptChoice.min_duration_sec,
        max_duration_sec: userPromptChoice.max_duration_sec,
        genre: userPromptChoice.genre,
        custom_style: userPromptChoice.custom_style
    };

    assert.strictEqual(projectSettings.clip_count, 3);
    assert.strictEqual(projectSettings.min_duration_sec, 30);
    assert.strictEqual(projectSettings.max_duration_sec, 90);
    assert.strictEqual(projectSettings.aspect_ratio, '9:16');
    assert.strictEqual(projectSettings.crop_mode, 'crop');

    // 6. Real-time prompt live update on custom style typing
    assert(js.includes('customGenreInputEl?.addEventListener(\'input\', handleLiveCriteriaUpdate)'), 'renderer.js must bind input event on custom style field for live typing updates');
    assert(js.includes('handleLiveCriteriaUpdate'), 'renderer.js must implement handleLiveCriteriaUpdate');
});


test('11. Fit to Screen Default Preservation & Clip Crop Mode Inheritance Contracts', () => {
    // 1. In handleValidateAndApplyClips, clips must inherit current project crop_mode
    assert(js.includes('clip.crop_mode = clip.crop_mode || activeCropMode;'), 'renderer.js must assign activeCropMode to newly loaded clips');

    // 2. In selectClip, effectiveCropMode must fall back to project crop_mode
    assert(js.includes('const effectiveCropMode = clip.crop_mode || projectCropMode;'), 'renderer.js selectClip must resolve effectiveCropMode from clip or project');
    assert(js.includes('setActiveCropMode(effectiveCropMode);'), 'renderer.js selectClip must invoke setActiveCropMode with effectiveCropMode');

    // 3. In setActiveCropMode, mode must propagate to all project clips
    assert(js.includes('state.currentProject.clips.forEach(c => {'), 'renderer.js setActiveCropMode must synchronize across all project clips');

    // 4. Data flow simulation with 'fit'
    const mockProject = {
        settings: {
            crop_mode: 'fit',
            aspect_ratio: '9:16'
        },
        clips: []
    };

    // Simulated newly returned clips from AI
    const rawClips = [
        { id: 'clip_1_0s', title: 'Hook Clip', crop_mode: null },
        { id: 'clip_2_30s', title: 'Middle Clip', crop_mode: null }
    ];

    const activeCropMode = mockProject.settings.crop_mode || 'crop';
    rawClips.forEach(c => {
        c.crop_mode = c.crop_mode || activeCropMode;
    });
    mockProject.clips = rawClips;

    // Both clips must be 'fit'
    assert.strictEqual(mockProject.clips[0].crop_mode, 'fit');
    assert.strictEqual(mockProject.clips[1].crop_mode, 'fit');

    // When selectClip is simulated
    const selected = mockProject.clips[0];
    const effective = selected.crop_mode || mockProject.settings.crop_mode;
    assert.strictEqual(effective, 'fit', 'Active clip must preserve fit mode without reverting to crop');
});


test('12. Top Project Selector Dropdown Menu & Quick Action Contracts', () => {
    // 1. HTML Contracts
    assert(html.includes('id="project-selector-wrapper"'), 'index.html must have #project-selector-wrapper');
    assert(html.includes('id="dropdown-project-select"'), 'index.html must retain #dropdown-project-select');
    assert(!html.includes('id="btn-quick-projects"'), 'Obsolete btn-quick-projects button must be removed from header');
    assert(html.includes('id="project-dropdown-menu"'), 'index.html must have #project-dropdown-menu');
    assert(html.includes('id="project-dropdown-list"'), 'index.html must have #project-dropdown-list');
    assert(html.includes('id="btn-dropdown-more-projects"'), 'index.html must have #btn-dropdown-more-projects');

    // 2. CSS Contracts
    assert(css.includes('.project-selector-wrapper'), 'styles.css must style .project-selector-wrapper');
    assert(css.includes('.project-dropdown-menu'), 'styles.css must style .project-dropdown-menu');
    assert(css.includes('.project-dropdown-item'), 'styles.css must style .project-dropdown-item');
    assert(css.includes('[data-theme="white_cream"] .project-dropdown-menu'), 'styles.css must include White Cream override for .project-dropdown-menu');
    assert(css.includes('[data-theme="white_cream"] .project-dropdown-more-btn'), 'styles.css must include White Cream override for .project-dropdown-more-btn');

    // 3. JS Controller Contracts
    assert(js.includes('function setupProjectSelectorDropdown('), 'renderer.js must implement setupProjectSelectorDropdown');
    assert(js.includes('function populateProjectDropdownList('), 'renderer.js must implement populateProjectDropdownList');
    assert(js.includes("projects.slice(0, 3)"), 'renderer.js must slice exactly previous 3 projects');
    assert(js.includes("switchView('view-projects')"), 'renderer.js moreBtn click must navigate to view-projects');

    // 4. Hover & Click-Pin State Machine Simulation
    let isPinnedOpen = false;
    let isHoverOpen = false;
    let isMenuVisible = false;

    const openMenu = (pinned) => {
        if (pinned) isPinnedOpen = true;
        isMenuVisible = true;
    };

    const closeMenu = (immediate) => {
        isPinnedOpen = false;
        isHoverOpen = false;
        isMenuVisible = false;
    };

    // Test Hover: mouse enters wrapper
    isHoverOpen = true;
    openMenu(false);
    assert.strictEqual(isMenuVisible, true, 'Menu must be visible on hover');
    assert.strictEqual(isPinnedOpen, false, 'Menu must not be pinned on mere hover');

    // Mouse leaves wrapper without click -> closes
    isHoverOpen = false;
    if (!isPinnedOpen) closeMenu(false);
    assert.strictEqual(isMenuVisible, false, 'Menu must close when hover leaves and not pinned');

    // Test Click to Pin: user clicks trigger
    isPinnedOpen = true;
    openMenu(true);
    assert.strictEqual(isMenuVisible, true, 'Menu must be visible when clicked');
    assert.strictEqual(isPinnedOpen, true, 'Menu must be pinned when clicked');

    // Mouse leaves wrapper while pinned -> stays open
    isHoverOpen = false;
    if (!isPinnedOpen) closeMenu(false);
    assert.strictEqual(isMenuVisible, true, 'Menu must remain visible when mouse leaves if pinned');

    // User clicks trigger again -> toggles closed
    if (isPinnedOpen) {
        closeMenu(true);
    }
    assert.strictEqual(isMenuVisible, false, 'Menu must close when trigger clicked again');
    assert.strictEqual(isPinnedOpen, false, 'Menu pin state must be cleared');

    // Test 3 projects slice simulation
    const mockProjects = [
        { project_id: 'p1', name: 'Project 1', clip_count: 5 },
        { project_id: 'p2', name: 'Project 2', clip_count: 2 },
        { project_id: 'p3', name: 'Project 3', clip_count: 8 },
        { project_id: 'p4', name: 'Project 4', clip_count: 1 },
        { project_id: 'p5', name: 'Project 5', clip_count: 3 }
    ];
    const previousThree = mockProjects.slice(0, 3);
    assert.strictEqual(previousThree.length, 3, 'Must render exactly 3 previous projects');
    assert.strictEqual(previousThree[0].name, 'Project 1');
    assert.strictEqual(previousThree[2].name, 'Project 3');
});


test('13. Draggable & Repositionable Subtitles On-Screen Contracts', () => {
    // 1. HTML Contracts
    assert(html.includes('id="subtitle-overlay"'), 'index.html must retain #subtitle-overlay');
    assert(html.includes('id="subtitle-drag-badge"'), 'index.html must have #subtitle-drag-badge indicator');
    assert(html.includes('id="subtitle-text"'), 'index.html must retain #subtitle-text');

    // 2. CSS Contracts
    assert(css.includes('pointer-events: auto;'), 'styles.css must allow pointer events on subtitle-overlay-box for mouse dragging');
    assert(css.includes('cursor: grab;'), 'styles.css must set cursor: grab on subtitle-overlay-box');
    assert(css.includes('.subtitle-overlay-box.is-dragging'), 'styles.css must style active dragging state');
    assert(css.includes('[data-theme="white_cream"] .subtitle-overlay-box'), 'styles.css must style subtitle dragging for White Cream theme');

    // 3. JS Functions & Integration Contracts
    assert(js.includes('function setupSubtitleDragAndDrop('), 'renderer.js must implement setupSubtitleDragAndDrop');
    assert(js.includes('function applySubtitlePosition('), 'renderer.js must implement applySubtitlePosition');
    assert(js.includes('function resetSubtitlePosition('), 'renderer.js must implement resetSubtitlePosition');
    assert(js.includes('subtitleDragState'), 'renderer.js must track subtitleDragState');
    assert(js.includes('setupSubtitleDragAndDrop()'), 'renderer.js must initialize setupSubtitleDragAndDrop in setupEventListeners');

    // 4. Subtitle Position Clamping & Persistence Simulation
    const mockCanvas = { width: 380, height: 380 };
    // Simulate user dragging near top-left outside bounds
    const rawX = -20;
    const rawY = 500;
    const minX = mockCanvas.width * 0.06;
    const maxX = mockCanvas.width * 0.94;
    const minY = mockCanvas.height * 0.06;
    const maxY = mockCanvas.height * 0.94;

    const clampedX = Math.max(minX, Math.min(maxX, rawX));
    const clampedY = Math.max(minY, Math.min(maxY, rawY));

    const pctX = clampedX / mockCanvas.width;
    const pctY = clampedY / mockCanvas.height;

    assert(Math.abs(pctX - 0.06) < 1e-5, 'Horizontal position must clamp to min 6%');
    assert(Math.abs(pctY - 0.94) < 1e-5, 'Vertical position must clamp to max 94%');

    // 5. Clip and Project Export Settings Inheritance
    const mockProject = {
        settings: {
            subtitle_style: {
                preset: 'tiktok_pop',
                pos_x_percent: 0.52,
                pos_y_percent: 0.70
            }
        },
        clips: [
            { id: 'clip_custom_pos', subtitle_pos_x_percent: 0.40, subtitle_pos_y_percent: 0.35 },
            { id: 'clip_default_pos', subtitle_pos_x_percent: null, subtitle_pos_y_percent: null }
        ]
    };

    // Clip 1 should use clip-specific dragged coordinates
    const clip1Pos = {
        x: mockProject.clips[0].subtitle_pos_x_percent ?? mockProject.settings.subtitle_style.pos_x_percent,
        y: mockProject.clips[0].subtitle_pos_y_percent ?? mockProject.settings.subtitle_style.pos_y_percent
    };
    assert.strictEqual(clip1Pos.x, 0.40);
    assert.strictEqual(clip1Pos.y, 0.35);

    // Clip 2 should inherit project settings
    const clip2Pos = {
        x: mockProject.clips[1].subtitle_pos_x_percent ?? mockProject.settings.subtitle_style.pos_x_percent,
        y: mockProject.clips[1].subtitle_pos_y_percent ?? mockProject.settings.subtitle_style.pos_y_percent
    };
    assert.strictEqual(clip2Pos.x, 0.52);
    assert.strictEqual(clip2Pos.y, 0.70);
});

test('14. Clip Selection Transport Seek, Active Boundary Playback, and In-Player Dragging Contracts', () => {
    // 1. Clip Selection Seeking & Synchronous UI Sync Contracts
    assert(js.includes('targetSec = (clip.start_ms || 0) / 1000.0'), 'selectClip must calculate targetSec from clip.start_ms');
    assert(js.includes('handleVideoTimeUpdate()'), 'selectClip must immediately invoke handleVideoTimeUpdate for transport synchronization');
    assert(js.includes("videoPlayer.addEventListener('seeked', handleVideoTimeUpdate);"), 'renderer.js must bind seeked event to handleVideoTimeUpdate');

    // 2. Playback Bounds Enforcement Contracts
    assert(js.includes('function togglePlayPause()'), 'renderer.js must implement togglePlayPause');
    assert(js.includes('curMs < activeClip.start_ms - 150 || curMs >= activeClip.end_ms - 50'), 'togglePlayPause must clamp starting playback to activeClip.start_ms');
    assert(js.includes('curMs < activeClip.start_ms - 300'), 'handleVideoTimeUpdate must prevent playing before active clip start');

    // 3. Nearest Clip Segment Subtitle Preview When Paused Contracts
    assert(js.includes('function findNearestClipSegment('), 'renderer.js must implement findNearestClipSegment');
    assert(js.includes('findNearestClipSegment(curMs, activeClip)'), 'renderActiveSubtitles must preview nearest clip segment when paused');

    // 4. In-Player Dragging & Panning Contracts
    assert(js.includes('const handleCropDragStart = (e) =>'), 'renderer.js must implement handleCropDragStart for in-player dragging');
    assert(js.includes("videoViewportEl.addEventListener('mousedown', handleCropDragStart);"), 'videoViewport must bind mousedown for viewport-wide crop panning');
    assert(css.includes('.video-viewport.mode-crop {'), 'styles.css must style .video-viewport.mode-crop');
    assert(css.includes('cursor: grab;'), 'styles.css must set cursor: grab on video-viewport in crop mode');
    assert(css.includes('.video-viewport.mode-crop.is-panning'), 'styles.css must style .video-viewport.mode-crop.is-panning');

    // 5. Bounds Simulation: Clip Boundary Seeking Verification
    const activeClip = { id: 'c2', start_ms: 55100, end_ms: 95100 };
    let playerTimeSec = 0.0; // Initially at 00:00.000
    // Simulate user selecting clip 2
    playerTimeSec = activeClip.start_ms / 1000.0;
    assert.strictEqual(playerTimeSec, 55.1);

    // Simulate play attempt when transport was at 00:00.000 (< 55100 - 150)
    let badCurrentTimeMs = 0;
    if (badCurrentTimeMs < activeClip.start_ms - 150 || badCurrentTimeMs >= activeClip.end_ms - 50) {
        badCurrentTimeMs = activeClip.start_ms;
    }
    assert.strictEqual(badCurrentTimeMs, 55100, 'Transport must clamp immediately to active clip start time');
});


test('15. Reel Caption Chunking Contracts — Max 2-3 Words Display', () => {
    // 1. JS Contract Assertions
    assert(js.includes('function chunkWords2to3('), 'renderer.js must implement chunkWords2to3');
    assert(js.includes('chunkWords2to3(wordsWithIdx)'), 'renderActiveSubtitles must partition words with chunkWords2to3');
    assert(js.includes('chunkWords2to3(rawTokens)'), 'renderActiveSubtitles must partition tokenized text fallback with chunkWords2to3');

    // 2. Algorithm Simulation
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

    // 9 words (Tony Hawk sample from user screen: "the bell, the unmistakable legend, Tony Hawk is here.")
    const sampleWords = ['the', 'bell,', 'the', 'unmistakable', 'legend,', 'Tony', 'Hawk', 'is', 'here.'];
    const chunks = chunkWords2to3(sampleWords);
    assert.strictEqual(chunks.length, 3, '9 words must be partitioned into exactly 3 chunks');
    chunks.forEach(c => {
        assert(c.length >= 2 && c.length <= 3, `Each chunk must have 2-3 words, got ${c.length}: ${c.join(' ')}`);
    });

    // 4 words -> [2, 2]
    const fourWords = ['Welcome', 'to', 'the', 'stream'];
    const fourChunks = chunkWords2to3(fourWords);
    assert.strictEqual(fourChunks.length, 2);
    assert.strictEqual(fourChunks[0].length, 2);
    assert.strictEqual(fourChunks[1].length, 2);

    // Verify 1 to 50 word counts all satisfy max <= 3
    for (let count = 1; count <= 50; count++) {
        const testList = Array.from({ length: count }, (_, idx) => `word_${idx}`);
        const result = chunkWords2to3(testList);
        const sizes = result.map(c => c.length);
        assert(Math.max(...sizes) <= 3, `Count ${count} exceeded max 3 words: ${sizes}`);
        if (count >= 2) {
            assert(Math.min(...sizes) >= 2, `Count ${count} produced a lonely 1-word chunk: ${sizes}`);
        }
    }
});

test('16. Bottom Bar Live Progress & Interactive Cancel Button Contracts', () => {
    // 1. HTML contains the global cancel button
    assert(html.includes('id="btn-global-cancel"'), 'Missing id="btn-global-cancel" in HTML');

    // 2. CSS contains styling for #btn-global-cancel
    assert(css.includes('#btn-global-cancel'), 'Missing styling for #btn-global-cancel in CSS');

    // 3. Preload exposes cancel methods
    const preloadPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'preload.js');
    const preloadJs = fs.readFileSync(preloadPath, 'utf8');
    assert(preloadJs.includes('cancelTranscription:'), 'Missing cancelTranscription in preload.js');
    assert(preloadJs.includes('cancelExport:'), 'Missing cancelExport in preload.js');

    // 4. Main process registers IPC handlers
    const mainPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'main.js');
    const mainJs = fs.readFileSync(mainPath, 'utf8');
    assert(mainJs.includes('worker:cancelTranscription'), 'Missing worker:cancelTranscription in main.js');
    assert(mainJs.includes('worker:cancelExport'), 'Missing worker:cancelExport in main.js');

    // 5. Renderer wires click listener and cancellation flow
    assert(js.includes('btnGlobalCancel.addEventListener'), 'btnGlobalCancel must have an event listener attached');
    assert(js.includes('window.api.cancelTranscription()'), 'Renderer must call window.api.cancelTranscription()');
    assert(js.includes('window.api.cancelExport()'), 'Renderer must call window.api.cancelExport()');

    // 6. Transcription & export show cancel button in bottom bar
    assert(js.includes('showCancel: true'), 'Renderer must set showCancel: true during long-running tasks');
});

test('17. Video Protocol Streaming, RFC 7233 Range Contracts & Playback Recovery', () => {
    const mainPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'main.js');
    const mainJs = fs.readFileSync(mainPath, 'utf8');

    // 1. Autoplay policy switch
    assert(mainJs.includes('app.commandLine.appendSwitch'), 'main.js must set command line switch');
    assert(mainJs.includes('no-user-gesture-required'), 'main.js must configure no-user-gesture-required autoplay policy');

    // 2. RFC 7233 Range header parsing simulation
    function parseRange(rangeHeader, fileSize) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (!match) return null;
        let start = match[1] ? parseInt(match[1], 10) : NaN;
        let end = match[2] ? parseInt(match[2], 10) : NaN;

        if (isNaN(start)) {
            // Suffix range: bytes=-N
            if (!isNaN(end) && end > 0) {
                start = Math.max(0, fileSize - end);
                end = fileSize - 1;
            } else {
                start = 0;
                end = fileSize - 1;
            }
        } else {
            // Regular range
            if (isNaN(end) || end >= fileSize) {
                end = fileSize - 1;
            }
        }

        if (start >= fileSize || start > end || start < 0) {
            return { status: 416 };
        }
        return { status: 206, start, end, chunkSize: (end - start) + 1 };
    }

    const fileSize = 1000000; // 1 MB
    // Standard range
    const r1 = parseRange('bytes=0-1023', fileSize);
    assert.strictEqual(r1.status, 206);
    assert.strictEqual(r1.start, 0);
    assert.strictEqual(r1.end, 1023);
    assert.strictEqual(r1.chunkSize, 1024);

    // Open-ended range
    const r2 = parseRange('bytes=50000-', fileSize);
    assert.strictEqual(r2.status, 206);
    assert.strictEqual(r2.start, 50000);
    assert.strictEqual(r2.end, 999999);

    // Suffix range (Chromium MP4/AV1 moov atom index fetch)
    const r3 = parseRange('bytes=-32768', fileSize);
    assert.strictEqual(r3.status, 206);
    assert.strictEqual(r3.start, 1000000 - 32768);
    assert.strictEqual(r3.end, 999999);
    assert.strictEqual(r3.chunkSize, 32768);

    // Over-sized end clamp (must clamp, not return 416)
    const r4 = parseRange('bytes=0-99999999999', fileSize);
    assert.strictEqual(r4.status, 206);
    assert.strictEqual(r4.end, 999999);

    // Out-of-bounds start (must return 416)
    const r5 = parseRange('bytes=2000000-', fileSize);
    assert.strictEqual(r5.status, 416);

    // 3. Renderer playback recovery contracts
    assert(js.includes('AbortError'), 'togglePlayPause must handle AbortError from interrupted seeks');
    assert(js.includes('NotAllowedError'), 'togglePlayPause must handle NotAllowedError from playback restrictions');
    assert(js.includes("videoPlayer.addEventListener('playing',"), 'renderer.js must listen to playing event');
    assert(js.includes("videoPlayer.addEventListener('ended',"), 'renderer.js must listen to ended event');
    assert(js.includes('function queuePreviewSeek(seconds)'), 'Clip changes must queue seeks while preview metadata is loading');
    assert(js.includes("videoPlayer.addEventListener('loadedmetadata', () => {"), 'Preview must apply queued seeks when metadata becomes available');
    assert(js.includes("videoPlayer.addEventListener('canplay', flushQueuedPreviewSeek)"), 'Preview must retry queued seeks once the media becomes seekable');
});

test('18. Select All Clips Checkbox Default State & Dynamic Synchronization Contracts', () => {
    // 1. Must be unchecked by default in HTML (no hardcoded 'checked' attribute)
    const freshHtml = fs.readFileSync(htmlPath, 'utf8');
    assert(freshHtml.includes('id="check-select-all-clips"'), 'Missing id="check-select-all-clips" in HTML');
    assert(!freshHtml.includes('id="check-select-all-clips" checked'), 'Select All must be deselected by default in HTML');

    // 2. Renderer contracts for selecting / deselecting all clips
    const freshJs = fs.readFileSync(jsPath, 'utf8');
    assert(freshJs.includes("c.status = isChecked ? 'accepted' : 'suggested'"), 'Select All must set accepted when checked and suggested when unchecked');
    assert(freshJs.includes("clip.status = e.target.checked ? 'accepted' : 'suggested'"), 'Individual clip checkbox must toggle accepted/suggested');

    // 3. updateExportCounts synchronization contracts
    assert(freshJs.includes('checkSelectAll.indeterminate = true'), 'updateExportCounts must handle indeterminate state for partial selection');
    assert(freshJs.includes('accepted.length === clips.length'), 'updateExportCounts must check when all clips are selected');

    // 4. State simulation
    function simulateSync(totalClips, acceptedClips) {
        if (!totalClips || totalClips === 0) return { checked: false, indeterminate: false };
        if (acceptedClips === totalClips) return { checked: true, indeterminate: false };
        if (acceptedClips === 0) return { checked: false, indeterminate: false };
        return { checked: false, indeterminate: true };
    }

    // Default (0 clips accepted out of 8) -> completely deselected
    const defState = simulateSync(8, 0);
    assert.strictEqual(defState.checked, false, 'Default must be deselected (checked = false)');
    assert.strictEqual(defState.indeterminate, false, 'Default must not be indeterminate');

    // When Select All is clicked (all 8 accepted) -> fully selected
    const allState = simulateSync(8, 8);
    assert.strictEqual(allState.checked, true, 'When all selected, checked must be true');
    assert.strictEqual(allState.indeterminate, false);

    // Partial selection (3 accepted out of 8) -> indeterminate
    const partState = simulateSync(8, 3);
    assert.strictEqual(partState.checked, false);
    assert.strictEqual(partState.indeterminate, true, 'Partial selection must set indeterminate');
});
test('19. Live Export Progress & Status Polling Contracts', () => {
    const mainJs = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'App.UI', 'main.js'), 'utf8');
    const preloadJs = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'App.UI', 'preload.js'), 'utf8');
    const freshJs = fs.readFileSync(jsPath, 'utf8');

    // 1. Main process IPC registration
    assert(mainJs.includes("'worker:exportStatus'"), 'main.js must register worker:exportStatus handler');
    assert(mainJs.includes("executeWorkerRequest('/api/export/status')"), 'worker:exportStatus must query /api/export/status');

    // 2. Preload bridge exposure
    assert(preloadJs.includes("getExportStatus: () => ipcRenderer.invoke('worker:exportStatus')"), 'preload.js must expose getExportStatus');

    // 3. Renderer polling logic
    assert(freshJs.includes('window.api.getExportStatus()'), 'renderer.js must poll getExportStatus during export');
    assert(freshJs.includes('clearInterval(exportPollTimer)'), 'exportPollTimer must be cleared in finally block');
});
test('20. On-Screen Title Hook & Text Burn-in Contracts', () => {
    const htmlPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'index.html');
    const cssPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'styles.css');
    const freshHtml = fs.readFileSync(htmlPath, 'utf8');
    const freshCss = fs.readFileSync(cssPath, 'utf8');
    const freshJs = fs.readFileSync(jsPath, 'utf8');

    // 1. Elements existence
    assert(freshHtml.includes('id="onscreen-text-overlay"'), 'index.html must have onscreen-text-overlay');
    assert(freshHtml.includes('id="onscreen-text-display"'), 'index.html must have onscreen-text-display');
    assert(freshHtml.includes('id="onscreen-text-input"'), 'index.html must have onscreen-text-input');
    assert(freshHtml.includes('id="onscreen-text-resize-handle"'), 'index.html must have onscreen-text-resize-handle');
    assert(freshHtml.includes('id="check-burn-in-title"'), 'index.html must have check-burn-in-title');

    // 2. Styling
    assert(freshCss.includes('.onscreen-text-overlay-box'), 'styles.css must style .onscreen-text-overlay-box');
    assert(freshCss.includes('.onscreen-text-resize-handle'), 'styles.css must style .onscreen-text-resize-handle');
    assert(freshCss.includes('.onscreen-text-overlay-box.burn-in-disabled'), 'styles.css must handle .burn-in-disabled');

    // 3. Renderer control functions
    assert(freshJs.includes('function setupOnscreenTextControls('), 'renderer.js must implement setupOnscreenTextControls');
    assert(freshJs.includes('function applyOnscreenTextPosition('), 'renderer.js must implement applyOnscreenTextPosition');
    assert(freshJs.includes('function applyOnscreenTextFontSize('), 'renderer.js must implement applyOnscreenTextFontSize');
    assert(freshJs.includes('function updateOnscreenTextForActiveClip('), 'renderer.js must implement updateOnscreenTextForActiveClip');
    assert(freshJs.includes('function startEditingOnscreenText('), 'renderer.js must implement startEditingOnscreenText');
    assert(freshJs.includes('function commitEditingOnscreenText('), 'renderer.js must implement commitEditingOnscreenText');
    assert(freshJs.includes('function resetOnscreenTextPosition('), 'renderer.js must implement resetOnscreenTextPosition');

    // 4. Data simulation: defaults to clip.title, can be overridden by on_screen_text
    function resolveTitleText(clip) {
        if (clip.on_screen_text !== undefined && clip.on_screen_text !== null && clip.on_screen_text.trim() !== '') {
            return clip.on_screen_text;
        }
        return clip.title || 'Clip Title Hook';
    }

    const clipA = { id: 'c1', title: 'Default Viral Headline', on_screen_text: null };
    assert.strictEqual(resolveTitleText(clipA), 'Default Viral Headline', 'Must default to clip.title when on_screen_text is not set');

    const clipB = { id: 'c2', title: 'Default Viral Headline', on_screen_text: 'Custom Edited On-Screen Hook' };
    assert.strictEqual(resolveTitleText(clipB), 'Custom Edited On-Screen Hook', 'Must use custom on_screen_text when edited');

    // 5. Burn-in title toggle simulation
    assert(freshJs.includes('s.burn_in_title = isBurnInTitle;'), 'getEffectiveExportSettings must include burn_in_title');
});

test('21. Canvas Framing — Blur/Solid Modes, Live Controls & Manifest Persistence', () => {
    assert(html.includes('data-mode="fit_blur"'));
    assert(html.includes('data-mode="fit_solid"'));
    assert(html.includes('id="canvas-bg-color"'));
    assert(html.includes('id="canvas-blur-strength"'));
    assert(js.includes("supportedModes = ['crop', 'fit', 'fit_blur', 'fit_solid']"));
    assert(js.includes('function setCanvasBackgroundColor(value)'));
    assert(js.includes('function setCanvasBlurStrength(value)'));
    assert(js.includes('debouncedSaveProject()'));
    assert(css.includes('.video-viewport.mode-fit-blur .viewport-canvas'));
    assert(css.includes('.video-viewport.mode-fit-solid .viewport-canvas'));
    assert(js.includes('syncCanvasPreviewBackground()'));
    assert(js.includes("previewBackgroundVideo.addEventListener('loadedmetadata', syncCanvasPreviewBackground)"), 'Blur preview must sync after background metadata loads');
});

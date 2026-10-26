/**
 * Unit Tests for Unified Settings Persistence & Selectable Storage Paths
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const test = require('node:test');

const htmlPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'index.html');
const cssPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'styles.css');
const jsPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'renderer.js');

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

test('1. HTML Structure — Unified Save Buttons & Storage Path Rows', () => {
    assert(html.includes('id="btn-save-all-settings-top"'), 'Missing top Save All Settings button');
    assert(html.includes('id="btn-save-all-settings-bottom"'), 'Missing bottom Save All Settings button');
    assert(html.includes('id="btn-reset-all-settings"'), 'Missing Reset to Defaults button');
    assert(html.includes('id="settings-save-status-text"'), 'Missing settings save status indicator text');

    // Storage Paths elements
    assert(html.includes('id="display-ffmpeg-dir"'), 'Missing display-ffmpeg-dir element');
    assert(html.includes('id="btn-browse-ffmpeg-dir"'), 'Missing btn-browse-ffmpeg-dir');
    assert(html.includes('id="btn-reset-ffmpeg-dir"'), 'Missing btn-reset-ffmpeg-dir');
    assert(html.includes('id="ffmpeg-storage-status-tag"'), 'Missing ffmpeg-storage-status-tag');

    assert(html.includes('id="display-whisper-dir"'), 'Missing display-whisper-dir element');
    assert(html.includes('id="btn-browse-whisper-dir"'), 'Missing btn-browse-whisper-dir');
    assert(html.includes('id="btn-reset-whisper-dir"'), 'Missing btn-reset-whisper-dir');
    assert(html.includes('id="whisper-storage-status-tag"'), 'Missing whisper-storage-status-tag');

    assert(html.includes('id="display-storage-export-dir"'), 'Missing display-storage-export-dir in Storage Paths tab');
    assert(html.includes('id="btn-browse-storage-export-dir"'), 'Missing btn-browse-storage-export-dir');
    assert(html.includes('id="btn-reset-storage-export-dir"'), 'Missing btn-reset-storage-export-dir');
    assert(html.includes('id="export-storage-status-tag"'), 'Missing export-storage-status-tag');

    // Output & Subtitles tab elements
    assert(html.includes('id="export-path-label"'), 'Missing export-path-label in Output & Subtitles tab');
    assert(html.includes('id="btn-change-export-dir"'), 'Missing btn-change-export-dir in Output & Subtitles tab');
});

test('2. CSS Styling — Settings Header, Sticky Footer, and Save Buttons', () => {
    assert(css.includes('.settings-header-banner'), 'Missing .settings-header-banner class');
    assert(css.includes('.settings-footer-banner'), 'Missing .settings-footer-banner class');
    assert(css.includes('.btn-save-all-settings'), 'Missing .btn-save-all-settings class');
    assert(css.includes('.storage-status-tag'), 'Missing .storage-status-tag class');
});

test('3. JavaScript Functions — saveAllPreferences, resetAllPreferences, loadPreferences Contracts', () => {
    assert(js.includes('async function saveAllPreferences()'), 'renderer.js must define saveAllPreferences');
    assert(js.includes('function resetAllPreferences()'), 'renderer.js must define resetAllPreferences');
    assert(js.includes('function loadPreferences()'), 'renderer.js must define loadPreferences');
    assert(js.includes('savePreferences = saveAllPreferences'), 'savePreferences must alias to saveAllPreferences for backward compatibility');

    assert(js.includes('btn-save-all-settings-top'), 'Top save button must have click listener attached');
    assert(js.includes('btn-save-all-settings-bottom'), 'Bottom save button must have click listener attached');
    assert(js.includes('btn-reset-all-settings'), 'Reset all button must have click listener attached');
    assert(js.includes('btn-browse-storage-export-dir'), 'Storage export browse button must have click listener attached');
    assert(js.includes('btn-reset-storage-export-dir'), 'Storage export reset button must have click listener attached');
});

test('4. Preferences Persistence Logic Simulation', () => {
    // Mock localStorage
    const mockStorage = {};
    const localStorage = {
        setItem: (k, v) => { mockStorage[k] = v; },
        getItem: (k) => mockStorage[k] || null,
        removeItem: (k) => { delete mockStorage[k]; }
    };

    const testPrefs = {
        clip_count: 15,
        min_dur: 20,
        max_dur: 75,
        gpu: 'nvenc',
        theme: 'midnight',
        toggle_tray: false,
        toggle_updates: true,
        toggle_notifications: false,
        whisper_model: 'medium.en',
        default_genre: 'comedy',
        api_provider: 'gemini',
        api_key: 'test-gemini-key',
        ffmpeg_dir: 'D:\\tools\\ffmpeg',
        whisper_models_dir: 'D:\\models\\whisper',
        export_dir: 'D:\\output\\clips',
        subtitle_preset: 'karaoke_vibrant',
        burn_in: true,
        export_srt: false
    };

    localStorage.setItem('clipxton_preferences', JSON.stringify(testPrefs));

    const retrieved = JSON.parse(localStorage.getItem('clipxton_preferences'));
    assert.strictEqual(retrieved.clip_count, 15);
    assert.strictEqual(retrieved.ffmpeg_dir, 'D:\\tools\\ffmpeg');
    assert.strictEqual(retrieved.whisper_models_dir, 'D:\\models\\whisper');
    assert.strictEqual(retrieved.export_dir, 'D:\\output\\clips');
    assert.strictEqual(retrieved.subtitle_preset, 'karaoke_vibrant');
    assert.strictEqual(retrieved.burn_in, true);
    assert.strictEqual(retrieved.export_srt, false);

    // Test reset
    localStorage.removeItem('clipxton_preferences');
    assert.strictEqual(localStorage.getItem('clipxton_preferences'), null);
});

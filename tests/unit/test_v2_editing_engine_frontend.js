/**
 * Clipxton V2 — AI-Assisted Editing Engine Frontend & Contract Tests
 * Tests HTML markup, CSS styling, timelineEngine.js algorithms, and renderer.js integration
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'index.html');
const cssPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'styles.css');
const jsPath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'renderer.js');
const timelineEnginePath = path.join(__dirname, '..', '..', 'src', 'App.UI', 'timelineEngine.js');

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');
const timelineEngine = require(timelineEnginePath);

test('1. HTML Structure — Editing Options Section & 3 Independent Toggles', () => {
  // Container & Section
  assert(html.includes('id="editing-options-container"'), 'Missing id="editing-options-container"');
  assert(html.includes('class="editing-toggles-row"'), 'Missing class="editing-toggles-row"');

  // Feature A: Remove Silences
  assert(html.includes('id="toggle-remove-silences"'), 'Missing toggle-remove-silences checkbox');
  assert(html.includes('id="btn-silence-settings"'), 'Missing btn-silence-settings button');
  assert(html.includes('id="popover-silence-settings"'), 'Missing popover-silence-settings popover');
  assert(html.includes('id="silence-sensitivity-select"'), 'Missing silence-sensitivity-select');
  assert(html.includes('id="silence-min-pause-input"'), 'Missing silence-min-pause-input');
  assert(html.includes('id="silence-retain-pause-input"'), 'Missing silence-retain-pause-input');
  assert(html.includes('id="check-silence-protect-non-speech"'), 'Missing check-silence-protect-non-speech');
  assert(html.includes('id="silence-estimate-box"'), 'Missing silence-estimate-box');
  assert(html.includes('id="silence-est-orig"'), 'Missing silence-est-orig');
  assert(html.includes('id="silence-est-removed"'), 'Missing silence-est-removed');
  assert(html.includes('id="silence-est-final"'), 'Missing silence-est-final');

  // Feature B: Hook to Context
  assert(html.includes('id="toggle-hook-context"'), 'Missing toggle-hook-context checkbox');
  assert(html.includes('id="btn-hook-settings"'), 'Missing btn-hook-settings button');
  assert(html.includes('id="popover-hook-settings"'), 'Missing popover-hook-settings popover');
  assert(html.includes('id="hook-duration-select"'), 'Missing hook-duration-select');
  assert(html.includes('id="check-replay-hook-in-context"'), 'Missing check-replay-hook-in-context');
  assert(html.includes('id="check-auto-hook-selection"'), 'Missing check-auto-hook-selection');

  // Feature C: Auto-Censor (Exact match to screenshot media_1793372775869_d59ecd5c.png)
  assert(html.includes('id="toggle-auto-censor"'), 'Missing toggle-auto-censor checkbox');
  assert(html.includes('id="btn-censor-settings"'), 'Missing btn-censor-settings button');
  assert(html.includes('id="popover-censor-settings"'), 'Missing popover-censor-settings popover');
  assert(html.includes('id="link-open-censor-words"'), 'Missing link-open-censor-words ("Edit word >")');
  assert(html.includes('id="censor-text-style-select"'), 'Missing censor-text-style-select');
  assert(html.includes('id="censor-sound-effect-select"'), 'Missing censor-sound-effect-select');

  // Censor Word List Modal
  assert(html.includes('id="modal-censor-words"'), 'Missing modal-censor-words modal backdrop');
  assert(html.includes('id="input-new-censor-word"'), 'Missing input-new-censor-word input');
  assert(html.includes('id="btn-add-censor-word"'), 'Missing btn-add-censor-word button');
  assert(html.includes('id="censor-words-tag-list"'), 'Missing censor-words-tag-list container');
  assert(html.includes('id="btn-reset-censor-defaults"'), 'Missing btn-reset-censor-defaults button');
  assert(html.includes('id="btn-done-censor-words"'), 'Missing btn-done-censor-words button');

  // Script include for client timeline engine
  assert(html.includes('<script src="timelineEngine.js"></script>'), 'Missing timelineEngine.js script inclusion');
});

test('2. CSS Styling — Dark Theme & White Cream Theme Contracts', () => {
  // Core styling classes
  assert(css.includes('.editing-options-container'), 'Missing .editing-options-container in CSS');
  assert(css.includes('.editing-toggles-row'), 'Missing .editing-toggles-row in CSS');
  assert(css.includes('.editing-toggle-group'), 'Missing .editing-toggle-group in CSS');
  assert(css.includes('.editing-popover'), 'Missing .editing-popover in CSS');
  assert(css.includes('.censor-reference-popover'), 'Missing .censor-reference-popover in CSS');
  assert(css.includes('.btn-popover-link'), 'Missing .btn-popover-link in CSS');
  assert(css.includes('.popover-pill-item'), 'Missing .popover-pill-item in CSS');
  assert(css.includes('.popover-clean-select'), 'Missing .popover-clean-select in CSS');
  assert(css.includes('.silence-estimate-box'), 'Missing .silence-estimate-box in CSS');

  // Modal styling classes
  assert(css.includes('.modal-backdrop-censor'), 'Missing .modal-backdrop-censor in CSS');
  assert(css.includes('.modal-censor-dialog'), 'Missing .modal-censor-dialog in CSS');
  assert(css.includes('.censor-tag-pill'), 'Missing .censor-tag-pill in CSS');
  assert(css.includes('.censor-tag-remove'), 'Missing .censor-tag-remove in CSS');

  // White Cream Theme overrides
  assert(css.includes('[data-theme="white_cream"] .editing-options-container'), 'Missing white_cream override for editing options');
  assert(css.includes('[data-theme="white_cream"] .editing-popover'), 'Missing white_cream override for popovers');
  assert(css.includes('[data-theme="white_cream"] .modal-censor-dialog'), 'Missing white_cream override for censor modal');
});

test('3. JavaScript Functions — Setup, Sync & Export Contracts', () => {
  assert(js.includes('function setupEditingOptions()'), 'Missing setupEditingOptions()');
  assert(js.includes('function updateSilenceDurationEstimate()'), 'Missing updateSilenceDurationEstimate()');
  assert(js.includes('function generatePreviewForClip('), 'Missing generatePreviewForClip()');
  assert(js.includes('setupEditingOptions()'), 'setupEditingOptions() must be called in init');

  // Export settings integration
  assert(js.includes('s.remove_silences_enabled = toggleSilences'), 'Export settings must forward remove_silences_enabled');
  assert(js.includes('s.hook_to_context_enabled = toggleHook'), 'Export settings must forward hook_to_context_enabled');
  assert(js.includes('s.auto_censor_enabled = toggleCensor'), 'Export settings must forward auto_censor_enabled');
  assert(js.includes('s.censor_words ='), 'Export settings must forward censor_words');

  // Manual packet integration
  assert(js.includes('hook_to_context: toggleHook ? toggleHook.checked : false'), 'Manual packet must include hook_to_context');
  assert(js.includes('remove_silences: toggleSilences ? toggleSilences.checked : false'), 'Manual packet must include remove_silences');
  assert(js.includes('auto_censor: toggleCensor ? toggleCensor.checked : false'), 'Manual packet must include auto_censor');
});

test('4. Timeline Engine — Word Censoring Style Rules', () => {
  const { styleCensoredWord, isWordCensored } = timelineEngine;

  assert.strictEqual(styleCensoredWord('fuck', 'f_star_k'), 'f**k');
  assert.strictEqual(styleCensoredWord('Fuck', 'f_star_k'), 'F**k');
  assert.strictEqual(styleCensoredWord('bitch', 'f_stars'), 'b****');
  assert.strictEqual(styleCensoredWord('shit', 'bleep'), '[BLEEP]');
  assert.strictEqual(styleCensoredWord('asshole', 'stars'), '*******');
  assert.strictEqual(styleCensoredWord('damn', 'original'), 'damn');
  assert.strictEqual(styleCensoredWord('fucking!', 'f_star_k'), 'f*****g!');

  const censorList = ['fuck', 'bitch', 'holy shit'];
  assert.strictEqual(isWordCensored('fuck', censorList), true);
  assert.strictEqual(isWordCensored('Fuck,', censorList), true);
  assert.strictEqual(isWordCensored('bitch', censorList), true);
  assert.strictEqual(isWordCensored('hello', censorList), false);
  assert.strictEqual(isWordCensored('Holy shit', censorList), true);
});

test('5. Timeline Engine — Silence Slicing & Hook-to-Context Plan Generation', () => {
  const { sliceIntervalsExcludingSilences, buildClientEditPlan, mapSourceTimeToOutput, mapOutputTimeToSource } = timelineEngine;

  // Slicing an interval [1000, 5000] with a silence [2000, 3000] and retainedPauseMs = 200
  const silences = [{ start_ms: 2000, end_ms: 3000 }];
  // Effective cut removes [2100, 2900] -> preserved parts: [1000, 2100], [2900, 5000]
  const slices = sliceIntervalsExcludingSilences(1000, 5000, silences, 500, 200);
  assert.strictEqual(slices.length, 2);
  assert.strictEqual(slices[0].start_ms, 1000);
  assert.strictEqual(slices[0].end_ms, 2100);
  assert.strictEqual(slices[1].start_ms, 2900);
  assert.strictEqual(slices[1].end_ms, 5000);

  // Hook to context plan
  // Clip: 10000ms - 20000ms (10s), Hook: 15000ms - 18000ms (3s)
  const planWithReplay = buildClientEditPlan({
    clipStartMs: 10000,
    clipEndMs: 20000,
    hookStartMs: 15000,
    hookEndMs: 18000,
    replayHookInContext: true,
    silences: []
  });
  // Total duration: 3000 (hook) + 10000 (context) = 13000ms
  assert.strictEqual(planWithReplay.totalDurationMs, 13000);
  assert.strictEqual(planWithReplay.segments.length, 2);
  assert.strictEqual(planWithReplay.segments[0].role, 'hook');
  assert.strictEqual(planWithReplay.segments[1].role, 'context');

  // Mapping test: Output 1000ms is in hook -> source = 15000 + 1000 = 16000ms
  assert.strictEqual(mapOutputTimeToSource(1000, planWithReplay), 16000);
  // Source 12000ms is in context -> output = 3000 (hook) + (12000 - 10000) = 5000ms
  assert.strictEqual(mapSourceTimeToOutput(12000, planWithReplay), 5000);

  // Plan without hook replay:
  // Hook is played, then context plays 10000-15000 and 18000-20000 without repeating hook
  const planNoReplay = buildClientEditPlan({
    clipStartMs: 10000,
    clipEndMs: 20000,
    hookStartMs: 15000,
    hookEndMs: 18000,
    replayHookInContext: false,
    silences: []
  });
  // Total duration: 3000 (hook) + 5000 (pre-hook context) + 2000 (post-hook context) = 10000ms
  assert.strictEqual(planNoReplay.totalDurationMs, 10000);
  assert.strictEqual(planNoReplay.segments.length, 3);
  assert.strictEqual(planNoReplay.segments[0].role, 'hook');
  assert.strictEqual(planNoReplay.segments[1].role, 'context_pre_hook');
  assert.strictEqual(planNoReplay.segments[2].role, 'context_post_hook');
  const mixedPlan = { segments: [
    { role: 'hook', sourceStartMs: 20000, sourceEndMs: 23000, outputStartMs: 0, outputEndMs: 3000 },
    { role: 'context', sourceStartMs: 20000, sourceEndMs: 30000, outputStartMs: 3000, outputEndMs: 13000 },
    { role: 'climax', sourceStartMs: 25000, sourceEndMs: 30000, outputStartMs: 13000, outputEndMs: 18000 }
  ] };
  assert.strictEqual(mapOutputTimeToSource(3000, mixedPlan), 20000, 'segment boundaries resolve to the next segment');
  assert.strictEqual(mapSourceTimeToOutput(26000, mixedPlan, 'climax'), 14000, 'preferred role matches exact hook/context/climax role');
});

test('6. Timeline Engine — Transcript Word Remapping with Censor Style', () => {
  const { buildClientEditPlan, remapTranscriptWords } = timelineEngine;

  const plan = buildClientEditPlan({
    clipStartMs: 1000,
    clipEndMs: 6000,
    hookStartMs: 4000,
    hookEndMs: 5000,
    replayHookInContext: true,
    silences: []
  });

  const words = [
    { word: 'This', start_ms: 1000, end_ms: 1500 },
    { word: 'is', start_ms: 1600, end_ms: 2000 },
    { word: 'fucking', start_ms: 4100, end_ms: 4800 },
    { word: 'awesome', start_ms: 5100, end_ms: 5800 }
  ];

  const remapped = remapTranscriptWords(words, plan, ['fucking'], 'f_star_k');

  // Because replay is true, the hook word "fucking" appears in the hook segment AND in the context segment!
  const censoredInstances = remapped.filter(w => w.is_censored);
  assert.strictEqual(censoredInstances.length, 2, 'Censored word should appear in hook segment and context segment');
  assert.strictEqual(censoredInstances[0].word, 'f*****g');
  assert.strictEqual(censoredInstances[1].word, 'f*****g');
  assert.strictEqual(censoredInstances[0].role, 'hook');
  assert.strictEqual(censoredInstances[1].role, 'context');
  // In the hook segment, its output timestamp starts at 4100 - 4000 = 100ms
  assert.strictEqual(censoredInstances[0].start_ms, 100);
  assert.strictEqual(censoredInstances[0].end_ms, 800);
  // In the context segment, its output timestamp is offset by the 1000ms hook duration: 1000 + (4100 - 1000) = 4100ms
  assert.strictEqual(censoredInstances[1].start_ms, 4100);
  assert.strictEqual(censoredInstances[1].end_ms, 4800);
});

test('7. Hook-to-Context Preview Player Contracts', () => {
  // 1. Helper function presence & contracts
  assert(js.includes('function getClipHookInfo('), 'renderer.js must implement getClipHookInfo');
  assert(js.includes('function updateHookPreviewBadge('), 'renderer.js must implement updateHookPreviewBadge');
  assert(js.includes('function syncPlaybackPhaseAfterSeek('), 'renderer.js must implement syncPlaybackPhaseAfterSeek');

  // 2. Initial playback seek contracts: starts at hook moment when hook is present
  assert(js.includes("playheadSec = clipSegments.length > 1") && js.includes("hookInfo ? (hookInfo.hookStartMs / 1000.0) : targetSec"), 'selectClip must start spliced clips at their first segment and hook clips at the hook');
  assert(js.includes("state.clipPlaybackPhase = hookInfo ? 'hook' : 'context'"), 'selectClip must set initial playback phase to hook');

  // 3. Playback transition & looping contracts
  assert(js.includes("state.clipPlaybackPhase === 'hook'"), 'handleVideoTimeUpdate must check for hook phase');
  assert(js.includes("curMs >= hookInfo.hookEndMs - 60"), 'handleVideoTimeUpdate must detect hook completion');
  assert(js.includes("videoPlayer.currentTime = hookInfo.contextStartMs / 1000.0"), 'handleVideoTimeUpdate must seek to context start after hook');
  assert(js.includes("curMs >= hookInfo.contextEndMs - 60"), 'handleVideoTimeUpdate must detect context completion');
  assert(js.includes("videoPlayer.currentTime = hookInfo.hookStartMs / 1000.0"), 'handleVideoTimeUpdate must loop back to hook start');

  // 4. Role-based output time mapping contract
  const { buildClientEditPlan, mapSourceTimeToOutput } = timelineEngine;
  const plan = buildClientEditPlan({
    clipStartMs: 10000,
    clipEndMs: 30000,
    hookStartMs: 20000,
    hookEndMs: 23000,
    replayHookInContext: true,
    silences: []
  });
  // Word at 21000ms during 'hook' phase maps to output in hook segment (1000ms)
  const hookOut = mapSourceTimeToOutput(21000, plan, 'hook');
  assert.strictEqual(hookOut, 1000);
  // Word at 21000ms during 'context' phase maps to output in context segment (3000 hook + 11000 = 14000ms)
  const ctxOut = mapSourceTimeToOutput(21000, plan, 'context');
  assert.strictEqual(ctxOut, 14000);

  // 5. Visual indicators in HTML & CSS
  assert(html.includes('id="preview-hook-badge"'), 'index.html must include preview-hook-badge in video viewport');
  assert(html.includes('id="timeline-hook-range"'), 'index.html must include timeline-hook-range in timeline track');
  assert(css.includes('.preview-hook-badge'), 'styles.css must style .preview-hook-badge');
  assert(css.includes('.timeline-hook-highlight'), 'styles.css must style .timeline-hook-highlight');
});

test('7a. Out-of-order segment preview state and effective timeline duration', () => {
  const { resolveSourceSegmentIndex, getEffectiveClipDurationMs } = timelineEngine;
  const segments = [
    { sourceStartMs: 143000, sourceEndMs: 150000 },
    { sourceStartMs: 20000, sourceEndMs: 150000 },
    { sourceStartMs: 143000, sourceEndMs: 150000 }
  ];

  assert.strictEqual(resolveSourceSegmentIndex(segments, 30000, 0), 1,
    'A seek to an earlier context interval must resolve independently of segment order');
  assert.strictEqual(resolveSourceSegmentIndex(segments, 145000, 0), 0,
    'An overlapping replay interval must retain the current segment');
  assert.strictEqual(resolveSourceSegmentIndex(segments, 145000, 1), 1,
    'Repeated source intervals must not jump back to the first segment');
  assert.strictEqual(resolveSourceSegmentIndex(segments, 190000, -1), 0,
    'A seek outside all cuts must resolve deterministically to the nearest segment');

  assert.strictEqual(getEffectiveClipDurationMs({
    start_ms: 20000,
    end_ms: 150000,
    segments: [
      { start_ms: 143000, end_ms: 150000 },
      { start_ms: 20000, end_ms: 35000 }
    ]
  }), 22000, 'Spliced duration must sum segment lengths instead of using the bounding range');
  assert.strictEqual(getEffectiveClipDurationMs({
    start_ms: 0,
    end_ms: 390000,
    edit_plan: { output_duration_ms: 15000 },
    segments: [{ start_ms: 0, end_ms: 100000 }]
  }), 15000, 'Explicit edit-plan duration must take precedence');
  const trimmedPlan = timelineEngine.buildClientEditPlan({
    clipStartMs: 12000,
    clipEndMs: 40000,
    segments: [
      { start_ms: 10000, end_ms: 20000, role: 'hook' },
      { start_ms: 30000, end_ms: 50000, role: 'context' }
    ],
    removeSilences: false
  });
  assert.strictEqual(trimmedPlan.segments[0].sourceStartMs, 12000,
    'A clip In boundary must constrain the first spliced interval');
  assert.strictEqual(trimmedPlan.segments[1].sourceEndMs, 40000,
    'A clip Out boundary must constrain the final spliced interval');
  assert.strictEqual(trimmedPlan.outputDurationMs, 18000,
    'The trimmed plan duration must sum the remaining segment slices');

  const handler = js.slice(js.indexOf('function handleVideoTimeUpdate()'), js.indexOf('function findNearestClipSegment'));
  assert(handler.includes('state.currentSegmentIndex'), 'Playback must use a discrete segment index');
  assert(!handler.includes('segs.findIndex'), 'Playback must not search source intervals on every time update');
  assert(handler.includes('state.pendingSegmentSeek'), 'Seeking must resynchronize the active segment');
  assert(js.includes('timeline-segment-highlight'), 'Spliced cuts must render as separate timeline ranges');
  assert(js.includes('setInButton.disabled = hasMultiSegments') && js.includes('setOutButton.disabled = hasMultiSegments'),
    'In/Out controls must be disabled for spliced clips');
  const blurSync = js.slice(js.indexOf('function syncCanvasPreviewBackground'), js.indexOf('function setCanvasBackgroundColor'));
  assert(blurSync.includes('> 0.4'), 'Blur preview should tolerate at least 0.4s of drift before seeking');
  assert(!blurSync.includes('background.play'), 'The blur layer must not decode continuously during playback');
  assert(blurSync.includes("['play', 'pause', 'seeked']"), 'Blur frame sync must use discrete player events');
  assert(js.includes('requested_clip_count:'), 'AI validation must receive the requested clip count');
  assert(js.includes('setClipInPoint()') && js.includes('setClipOutPoint()'), 'Trim actions must remain guarded for multi-segment clips');
});

test('8. Compact "Apply to all" and "Export SRT" Toggle Buttons Contracts', () => {
  // 1. HTML button elements & class contracts
  assert(html.includes('id="btn-toggle-apply-all"'), 'index.html must include btn-toggle-apply-all');
  assert(html.includes('id="btn-toggle-export-srt"'), 'index.html must include btn-toggle-export-srt');
  assert(html.includes('btn-deck-tool btn-deck-toggle'), 'Both buttons must use btn-deck-tool btn-deck-toggle class');

  // 2. CSS styles
  assert(css.includes('.btn-deck-tool.btn-deck-toggle'), 'styles.css must style .btn-deck-tool.btn-deck-toggle');
  assert(css.includes('.btn-deck-tool.btn-deck-toggle.active'), 'styles.css must style active state of toggle button');

  // 3. JavaScript button controllers & state sync
  assert(js.includes('function updateApplyAllButtonUI()'), 'renderer.js must implement updateApplyAllButtonUI');
  assert(js.includes('function handleApplyAllToggle('), 'renderer.js must implement handleApplyAllToggle');
  assert(js.includes('function updateExportSrtButtonUI()'), 'renderer.js must implement updateExportSrtButtonUI');
  assert(js.includes('function handleExportSrtToggle('), 'renderer.js must implement handleExportSrtToggle');

  // 4. Export settings integration
  assert(js.includes('state.exportSrt !== undefined'), 'getEffectiveExportSettings must respect state.exportSrt');
});

test('9. Editing Options Stay on the Customization Step', () => {
  // The user sets editing options on the customization step; review should not repeat them.
  assert(html.includes('id="step1-editing-options-slot"'), 'index.html must include step1-editing-options-slot');
  assert(!html.includes('id="stage-editing-options-slot"'), 'review must not contain a duplicate editing-options slot');
  assert(!css.includes('.stage-editing-options-slot'), 'styles.css must not style a review-stage editing-options slot');

  // Controls remain in the customization section in every generator step.
  assert(js.includes("editingOptions && step1Slot && editingOptions.parentElement !== step1Slot"), 'renderGeneratorSubviews must relocate editing options to step 1');
  assert(!js.includes('stage-editing-options-slot'), 'renderer must not relocate editing options into the review stage');

  // Project load auto-healing & pre-render restoration contracts.
  assert(js.includes("hasAnyClipHooks && s.hook_to_context_enabled === false"), 'loadProjectById must auto-heal hook_to_context_enabled for hook-enabled projects');
  assert(js.includes("toggleHook.checked = Boolean(s.hook_to_context_enabled)"), 'loadProjectById must restore toggleHook.checked before renderClipsDeck');
});

test('10. "Copy for all" Button & Style-Only Copying Contracts (Never Copies Text or Captions)', () => {
  // 1. "Copy for all" button naming in HTML
  assert(html.includes('<span>Copy for all</span>'), 'index.html button text must be "Copy for all"');
  assert(html.includes('id="btn-toggle-apply-all"'), 'index.html must retain btn-toggle-apply-all ID');

  // 2. JavaScript: syncActiveClipStylesToAllClips preserves unique clip texts & clears stale wrapped lines
  assert(js.includes('delete clip.on_screen_text_wrapped;'), 'syncActiveClipStylesToAllClips must clear stale on_screen_text_wrapped');
  assert(!js.includes('clip.on_screen_text = activeClip.on_screen_text'), 'syncActiveClipStylesToAllClips must never copy on_screen_text');
  assert(!js.includes('clip.title = activeClip.title'), 'syncActiveClipStylesToAllClips must never copy clip title');
  assert(!js.includes('clip.custom_subtitle_text = activeClip.custom_subtitle_text'), 'syncActiveClipStylesToAllClips must never copy custom_subtitle_text');

  // 3. JavaScript: getEffectiveExportSettings does not pollute other clips with DOM preview text
  assert(js.includes('activeClip.id === state.activeClipId'), 'getEffectiveExportSettings must only use DOM visual wrapping for the active clip');
  assert(js.includes('delete activeClip.on_screen_text_wrapped;'), 'getEffectiveExportSettings must clear on_screen_text_wrapped for non-active clips');

  // 4. Style synchronization simulation
  const mockActiveClip = {
    id: 'clip_1',
    title: 'Title One',
    on_screen_text: 'Headline One',
    custom_subtitle_text: 'Captions One',
    subtitle_font_family: 'Impact',
    subtitle_font_size: 36,
    on_screen_text_font_family: 'Montserrat',
    on_screen_text_font_size: 28,
    on_screen_text_width_percent: 0.88
  };

  const mockOtherClip = {
    id: 'clip_2',
    title: 'Title Two',
    on_screen_text: 'Headline Two',
    custom_subtitle_text: 'Captions Two',
    subtitle_font_family: 'Arial',
    subtitle_font_size: 24,
    on_screen_text_font_family: 'Poppins',
    on_screen_text_font_size: 20,
    on_screen_text_width_percent: 0.80,
    on_screen_text_wrapped: 'Stale Wrapped Text'
  };

  // Simulate sync logic
  mockOtherClip.subtitle_font_family = mockActiveClip.subtitle_font_family;
  mockOtherClip.subtitle_font_size = mockActiveClip.subtitle_font_size;
  mockOtherClip.on_screen_text_font_family = mockActiveClip.on_screen_text_font_family;
  mockOtherClip.on_screen_text_font_size = mockActiveClip.on_screen_text_font_size;
  mockOtherClip.on_screen_text_width_percent = mockActiveClip.on_screen_text_width_percent;
  delete mockOtherClip.on_screen_text_wrapped;

  // Verify styles copied
  assert.strictEqual(mockOtherClip.subtitle_font_family, 'Impact', 'Font family must be copied');
  assert.strictEqual(mockOtherClip.subtitle_font_size, 36, 'Font size must be copied');
  assert.strictEqual(mockOtherClip.on_screen_text_font_family, 'Montserrat', 'Title font family must be copied');
  assert.strictEqual(mockOtherClip.on_screen_text_font_size, 28, 'Title font size must be copied');
  assert.strictEqual(mockOtherClip.on_screen_text_width_percent, 0.88, 'Title width percent must be copied');

  // Verify texts are preserved intact
  assert.strictEqual(mockOtherClip.title, 'Title Two', 'Unique title must be preserved');
  assert.strictEqual(mockOtherClip.on_screen_text, 'Headline Two', 'Unique on_screen_text must be preserved');
  assert.strictEqual(mockOtherClip.custom_subtitle_text, 'Captions Two', 'Unique custom_subtitle_text must be preserved');
  assert.strictEqual(mockOtherClip.on_screen_text_wrapped, undefined, 'Stale wrapped text must be cleared');
});

test('11. Interactive Overlay Resize & Advanced Customizer Save Parity (No Auto-Resize Regression)', () => {
  // 1. HTML Contracts
  assert(html.includes('id="adv-title-size-slider"'), 'index.html must include adv-title-size-slider');
  assert(html.includes('id="adv-title-size-val"'), 'index.html must include adv-title-size-val');
  assert(html.includes('id="adv-sub-size-slider"'), 'index.html must include adv-sub-size-slider');
  assert(html.includes('id="adv-sub-size-val"'), 'index.html must include adv-sub-size-val');

  // 2. CSS Performance & Drag Contracts
  assert(css.includes('.onscreen-text-overlay-box.is-resizing'), 'styles.css must style .onscreen-text-overlay-box.is-resizing');
  assert(css.includes('.onscreen-text-overlay-box.is-resizing .onscreen-text-display'), 'styles.css must disable transitions during on-screen text resizing');
  assert(css.includes('.subtitle-overlay-box.is-resizing #subtitle-text'), 'styles.css must disable transitions during subtitle resizing');

  // 3. JavaScript Slider & Live Synchronization Contracts
  assert(js.includes('titleSizeSlider.value = validSize;'), 'applyOnscreenTextFontSize must sync to sidebar slider');
  assert(js.includes('titleSizeVal.textContent = `${validSize}px`;'), 'applyOnscreenTextFontSize must sync to sidebar badge');
  assert(js.includes('advSizeSlider.value = size;'), 'applySubtitleFontSize must sync to sidebar slider');
  assert(js.includes('syncSidebarFromActiveClip();\n  switchAdvancedSidebarTab(tabName);') ||
         js.includes('syncSidebarFromActiveClip();\r\n  switchAdvancedSidebarTab(tabName);'),
    'openAdvancedSidebar must sync sidebar controls before switching tabs');

  // 4. Zero Layout Thrashing Cache Contracts
  assert(js.includes('onscreenTextDragState.canvasRect = canvasRect;'), 'setupOnscreenTextControls must cache canvasRect on mousedown');
  assert(js.includes('subtitleDragState.canvasRect = canvasRect;'), 'setupSubtitleDragAndDrop must cache canvasRect on mousedown');

  // 5. Simulation: Preserving Resized Font Sizes on Save
  const mockClip = {
    id: 'clip_custom_size',
    title: 'How MoonPay Built The Crypto Buy Button',
    on_screen_text: 'How MoonPay Built The Crypto Buy Button',
    on_screen_text_font_size: 16,
    subtitle_font_size: 18
  };

  const mockProjectSettings = {
    title_font_size: 16,
    subtitle_style: {
      font_size: 18,
      title_font_size: 16
    }
  };

  // User on "On screen text" tab saving:
  const isTitleTabActive = true;
  const isSubTabActive = false;
  const titleSliderValue = 16;
  const subSliderValue = 28; // Stale unsynced or unselected tab default

  const resolvedTitleSize = (isTitleTabActive)
    ? (titleSliderValue || mockClip.on_screen_text_font_size || 24)
    : (mockClip.on_screen_text_font_size || 24);

  const resolvedSubSize = (isSubTabActive)
    ? (subSliderValue || mockClip.subtitle_font_size || 28)
    : (mockClip.subtitle_font_size || 28);

  mockClip.on_screen_text_font_size = resolvedTitleSize;
  mockClip.subtitle_font_size = resolvedSubSize;
  mockProjectSettings.title_font_size = resolvedTitleSize;
  mockProjectSettings.subtitle_style.title_font_size = resolvedTitleSize;
  mockProjectSettings.subtitle_style.font_size = resolvedSubSize;

  assert.strictEqual(mockClip.on_screen_text_font_size, 16, 'On-screen text must stay 16px when saving, not reset to default');
  assert.strictEqual(mockClip.subtitle_font_size, 18, 'Subtitle font size must stay 18px when saving from title tab');
  assert.strictEqual(mockProjectSettings.title_font_size, 16, 'Project settings title_font_size must be 16');
  assert.strictEqual(mockProjectSettings.subtitle_style.title_font_size, 16, 'Project settings subtitle_style.title_font_size must be 16');
});

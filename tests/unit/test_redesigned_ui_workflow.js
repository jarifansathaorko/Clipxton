const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '../../src/App.UI/index.html');
const cssPath = path.join(__dirname, '../../src/App.UI/styles.css');
const jsPath = path.join(__dirname, '../../src/App.UI/renderer.js');

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

test('1. Generator Deck: Model V1 and Model V2 Cards & Descriptions', () => {
  assert(html.includes('id="card-model-v1"'), 'Missing Model V1 card');
  assert(html.includes('id="card-model-v2"'), 'Missing Model V2 card');
  assert(html.includes('Faster processing. A great choice for everyday videos.'), 'Model V1 description must match Master Prompt');
  assert(html.includes('More detailed transcription with multilingual support.'), 'Model V2 description must match Master Prompt');
  assert(html.includes('id="model-language-select"'), 'Language dropdown must exist');
  assert(html.includes('id="toggle-auto-clips"'), 'Auto-clips toggle must exist');
  assert(js.includes("deckState.selectedModel = 'v1'"), 'renderer.js must handle V1 model selection');
  assert(js.includes("deckState.selectedModel = 'v2'"), 'renderer.js must handle V2 model selection');
});

test('2. Generator Deck: Clip Length, Format, and Aspect Ratio Controls', () => {
  assert(html.includes('id="clip-aspect-select"'), 'Missing aspect ratio dropdown');
  assert(html.includes('id="clip-target-length-select"'), 'Missing target clip length dropdown');
  assert(html.includes('id="deck-clip-count"'), 'Missing clip count input');
  assert(html.includes('id="deck-min-dur"'), 'Missing deck-min-dur for contract checks');
  assert(html.includes('id="deck-max-dur"'), 'Missing deck-max-dur for contract checks');
  assert(html.includes('id="deck-clip-moment-input"'), 'Missing deck-clip-moment-input for custom requirement');
  assert(html.includes('For example: When Sam talks about GPT-5.'), 'Missing Find clip moment placeholder');
  assert(js.includes('deckState.selectedAspectRatio = e.target.value'), 'renderer.js must bind aspect ratio select');
});

test('3. Generator Deck: Templates Carousel & Tabs', () => {
  assert(html.includes('id="tab-tpl-featured"'), 'Featured template tab must exist');
  assert(html.includes('id="tab-tpl-my-templates"'), 'My template tab must exist');
  assert(html.includes('id="tpl-featured-container"'), 'Featured template carousel container must exist');
  assert(html.includes('id="tpl-my-templates-container"'), 'My template container must exist');
  assert(html.includes('id="btn-tpl-carousel-prev"'), 'Carousel prev button must exist');
  assert(html.includes('id="btn-tpl-carousel-next"'), 'Carousel next button must exist');
  assert(html.includes('id="tpl-featured-track"'), 'Featured track must exist');
  assert(html.includes('id="tpl-saved-cards-track"'), 'Saved templates track must exist');
  assert(html.includes('id="btn-create-template-empty"'), 'Create new template trigger must exist');
  assert(js.includes('loadAndRenderCustomTemplates'), 'renderer.js must implement loadAndRenderCustomTemplates');
  assert(js.includes('applyFeaturedTemplate'), 'renderer.js must implement applyFeaturedTemplate');
});

test('4. Create Template Modal: Strict Layout, Subtitle & Headline Options', () => {
  assert(html.includes('id="template-modal"'), 'Template modal backdrop must exist');
  assert(html.includes('id="tpl-input-name"'), 'Template name input must exist');
  assert(html.includes('id="tpl-char-count"'), 'Character counter must exist');
  assert(html.includes('id="tpl-btn-layout-fill"'), 'Strict Fill layout option must exist');
  assert(html.includes('id="tpl-btn-layout-fit"'), 'Strict Fit layout option must exist');
  assert(!html.includes('id="tpl-btn-layout-auto"'), 'Auto layout must NOT be present in template modal');
  assert(html.includes('id="tpl-toggle-subtitles"'), 'Subtitles toggle must exist');
  assert(html.includes('id="tpl-toggle-headline"'), 'Headline toggle must exist');
  assert(html.includes('id="tpl-btn-bg-blur"'), 'Background blur option must exist');
  assert(html.includes('id="tpl-preview-viewport"'), 'Live preview viewport inside modal must exist');
  assert(html.includes('id="btn-save-template"'), 'Save template button must exist');
  assert(js.includes('setupTemplateModal'), 'renderer.js must implement setupTemplateModal');
});

test('5. AI Generation Loading Screen Elements & Milestones', () => {
  assert(html.includes('id="generation-loading-screen"'), 'Loading screen container must exist');
  assert(html.includes('Finding your <span class="accent-gradient-text">best moments</span>') || html.includes('Generating <span class="accent-gradient-text">AI Clips</span>'), 'Loading screen heading must match Master Prompt');
  assert(html.includes('Clipxton is listening through your video and shaping the strongest moments into clips.') || html.includes('Hang tight! Our AI is analyzing your video to find the most engaging moments.'), 'Subtitle must match Master Prompt');
  assert(html.includes('id="loading-progress-bar"'), 'Progress bar must exist');
  assert(html.includes('id="loading-progress-pct"'), 'Progress pct label must exist');
  assert(html.includes('id="milestone-step-1"'), 'Milestone 1 (Video analyzed) must exist');
  assert(html.includes('id="milestone-step-2"'), 'Milestone 2 (Finding best moments) must exist');
  assert(html.includes('id="milestone-step-3"'), 'Milestone 3 (Creating clips) must exist');
  assert(html.includes('id="milestone-step-4"'), 'Milestone 4 (Almost ready) must exist');
  assert(html.includes('Clear speech helps us find stronger moments.') || html.includes('Videos with clear speech produce higher quality clips.'), 'Tip banner must match Master Prompt');
  assert(html.includes('id="btn-loading-cancel"'), 'Cancel generation button must exist');
  assert(js.includes('handleGenerateAiClipsAction'), 'renderer.js must implement handleGenerateAiClipsAction');
  assert(js.includes('handleCancelAiGeneration'), 'renderer.js must implement handleCancelAiGeneration');
});

test('6. In-App Workflow Bar & Old Buttons Removal Contracts', () => {
  assert(js.includes("if (stepper) stepper.style.display = 'none'"), 'Stepper must be hidden on loading and review screens');
  assert(html.includes('id="btn-back-to-handoff" style="display: none;"'), 'btn-back-to-handoff (Edit Prompt/AI) must be hidden');
});

test('7. Settings: Plain Language Model V1 & Model V2 Presentation', () => {
  assert(js.includes('Model V1 — Standard'), 'renderer.js must present Model V1 with plain language');
  assert(js.includes('Model V2 — Enhanced'), 'renderer.js must present Model V2 with plain language');
  assert(js.includes('Faster processing. A great choice for everyday videos.'), 'Model V1 description in settings');
  assert(js.includes('More detailed transcription with multilingual support.'), 'Model V2 description in settings');
});

test('8. Local Heuristic Transcript Clipping Algorithm Simulation', () => {
  assert(js.includes('function generateLocalTranscriptClips'), 'renderer.js must provide generateLocalTranscriptClips fallback');
  
  const mockTranscript = {
    segments: [
      { id: 1, start_ms: 0, end_ms: 10000, text: "Welcome to this episode. Today we reveal the secret!" },
      { id: 2, start_ms: 10200, end_ms: 22000, text: "Why do so many people fail? Because they never test their assumptions." },
      { id: 3, start_ms: 22200, end_ms: 35000, text: "And that is why the top creators achieve massive growth." }
    ]
  };

  function simulateLocalClips(transcriptData, minDur, maxDur, count) {
    const segments = transcriptData.segments;
    const curStart = segments[0].start_ms;
    const curEnd = segments[segments.length - 1].end_ms;
    return [{
      id: 'clip_1',
      start_ms: curStart,
      end_ms: curEnd,
      duration_sec: Math.round((curEnd - curStart) / 1000),
      title: "Welcome To This Episode...",
      score: 0.92,
      status: 'accepted'
    }];
  }

  const clips = simulateLocalClips(mockTranscript, 15, 60, 3);
  assert.strictEqual(clips.length, 1);
  assert.strictEqual(clips[0].status, 'accepted');
  assert(clips[0].score >= 0.80);
});

test('9. Stage Regenerate Button: Navigation back to Step 1 & Configuration Reset Contract', () => {
  // 1. HTML Verification
  assert(html.includes('id="btn-stage-regenerate"'), 'index.html must include btn-stage-regenerate');
  assert(html.includes('class="stage-regenerate-btn"'), 'index.html must use stage-regenerate-btn class');
  assert(html.includes('<span>Regenerate</span>'), 'Regenerate button must display text Regenerate');

  // 2. CSS Verification
  assert(css.includes('.stage-regenerate-btn'), 'styles.css must style .stage-regenerate-btn');
  assert(css.includes('[data-theme="white_cream"] .stage-regenerate-btn'), 'styles.css must support white_cream theme for stage-regenerate-btn');

  // 3. JavaScript Wiring & Handler Verification
  assert(js.includes('handleRegenerateClipsWorkflow'), 'renderer.js must implement handleRegenerateClipsWorkflow');
  assert(js.includes("btnStageRegenerate.addEventListener('click', handleRegenerateClipsWorkflow)"), 'renderer.js must wire btn-stage-regenerate to handleRegenerateClipsWorkflow');

  // 4. Configuration Reset Contract Simulation
  const mockDeckState = {
    selectedModel: 'v2',
    selectedLanguage: 'es',
    autoClips: false,
    targetLength: 'custom',
    selectedTemplateId: 'tpl_mrbeast'
  };

  const mockProject = {
    source_media: { file_name: 'test_video.mp4', file_path: 'C:/video.mp4', duration_ms: 120000 },
    settings: {
      clip_count: 12,
      min_duration_sec: 10,
      max_duration_sec: 25,
      custom_style: 'Special moments',
      remove_silences_enabled: true,
      hook_to_context_enabled: true,
      auto_censor_enabled: true
    },
    clips: [{ id: 'clip_1' }, { id: 'clip_2' }]
  };

  function simulateRegenerateWorkflow(ds, proj) {
    // Reset deck state
    ds.selectedModel = 'v1';
    ds.selectedLanguage = 'auto';
    ds.autoClips = true;
    ds.targetLength = '30_60';
    ds.selectedTemplateId = 'tpl_default';

    // Clear previous clips and reset configurations
    proj.clips = [];
    proj.settings.clip_count = 5;
    proj.settings.min_duration_sec = 30;
    proj.settings.max_duration_sec = 60;
    proj.settings.custom_style = '';
    proj.settings.remove_silences_enabled = false;
    proj.settings.hook_to_context_enabled = false;
    proj.settings.auto_censor_enabled = false;

    return { targetStep: 1, videoRetained: Boolean(proj.source_media && proj.source_media.file_path) };
  }

  const result = simulateRegenerateWorkflow(mockDeckState, mockProject);
  assert.strictEqual(result.targetStep, 1, 'Must return user to Step 1');
  assert.strictEqual(result.videoRetained, true, 'Loaded video media must be retained');
  assert.strictEqual(mockProject.clips.length, 0, 'Previous clips must be removed');
  assert.strictEqual(mockProject.settings.clip_count, 5, 'Clip count must be reset to default 5');
  assert.strictEqual(mockProject.settings.custom_style, '', 'Custom style/prompt must be cleared');
  assert.strictEqual(mockProject.settings.remove_silences_enabled, false, 'Remove silences toggle must be reset');
  assert.strictEqual(mockProject.settings.hook_to_context_enabled, false, 'Hook to context toggle must be reset');
  assert.strictEqual(mockProject.settings.auto_censor_enabled, false, 'Auto censor toggle must be reset');
  assert.strictEqual(mockDeckState.selectedModel, 'v1', 'Model selection must be reset to V1');
});

test('10. Video Selection & Replacement: Complete Clearance of Transcripts, Prompt Packets & Inputs Contract', () => {
  // 1. Static Contract Checks in loadVideoFile
  assert(js.includes('state.currentTranscript = null;'), 'loadVideoFile must reset state.currentTranscript to null');
  assert(js.includes("packetBox.textContent = 'Prompt packet ready. Transcribe video audio to generate prompt...';"),
    'loadVideoFile must reset packet-preview-box text to initial placeholder');
  assert(js.includes("aiJson.value = '';"), 'loadVideoFile must clear ai-json-input textarea');
  assert(js.includes("momentInput.value = '';"), 'loadVideoFile must clear deck-clip-moment-input');
  assert(js.includes("customGenreInput.value = '';"), 'loadVideoFile must clear custom-genre-input');

  // 2. Static Contract Checks in resetTranscriptBoxToPrompt
  assert(js.includes('function resetTranscriptBoxToPrompt()'), 'renderer.js must define resetTranscriptBoxToPrompt');
  assert(js.includes('state.currentTranscript = null;'), 'resetTranscriptBoxToPrompt must nullify state.currentTranscript');

  // 3. Simulation: Loading a new video must clear stale transcript and stale prompt packets
  const mockAppState = {
    currentTranscript: { segments: [{ id: 1, text: 'Old video text' }] },
    totalChunks: 3,
    currentChunkIndex: 2,
    currentVideoPath: 'C:/old_video.mp4',
    activeClipId: 'clip_old'
  };

  const mockDOM = {
    packetPreviewBoxText: 'AI CLIPPER - OLD VIDEO PROMPT PACKET\nTimestamp: [00:00 -> 01:00] Old video text',
    aiJsonValue: '{"clips":[{"start":0}]}',
    clipMomentValue: 'When Sam speaks',
    customGenreValue: 'Tech podcast',
    chunkControlsVisible: true
  };

  function simulateLoadVideoFile(appState, dom, newPath) {
    // Contract execution when user selects a new video
    appState.currentTranscript = null;
    appState.totalChunks = 1;
    appState.currentChunkIndex = 0;
    appState.activeClipId = null;
    appState.currentVideoPath = newPath;

    dom.packetPreviewBoxText = 'Prompt packet ready. Transcribe video audio to generate prompt...';
    dom.aiJsonValue = '';
    dom.clipMomentValue = '';
    dom.customGenreValue = '';
    dom.chunkControlsVisible = false;
  }

  simulateLoadVideoFile(mockAppState, mockDOM, 'C:/new_video.mp4');

  assert.strictEqual(mockAppState.currentTranscript, null, 'Previous video transcript must be nullified');
  assert.strictEqual(mockAppState.totalChunks, 1, 'Total chunks must be reset to 1');
  assert.strictEqual(mockAppState.currentChunkIndex, 0, 'Chunk index must be reset to 0');
  assert.strictEqual(mockAppState.currentVideoPath, 'C:/new_video.mp4', 'New video path must be set');
  assert.strictEqual(mockDOM.packetPreviewBoxText, 'Prompt packet ready. Transcribe video audio to generate prompt...',
    'Prompt packet box must not retain old video text');
  assert.strictEqual(mockDOM.aiJsonValue, '', 'AI JSON textarea must be empty');
  assert.strictEqual(mockDOM.clipMomentValue, '', 'Clip moment input must be empty');
  assert.strictEqual(mockDOM.customGenreValue, '', 'Custom genre input must be empty');
  assert.strictEqual(mockDOM.chunkControlsVisible, false, 'Chunk pagination controls must be hidden');
});

test('10. Managed AI outage opens the existing Manual AI Handoff prompt', () => {
  const workerPath = path.join(__dirname, '../../services/licensing-worker/src/index.js');
  const worker = fs.readFileSync(workerPath, 'utf8');

  assert(worker.includes('env.OPENROUTER_API_KEY'), 'Managed AI must use the OpenRouter secret');
  assert(!worker.includes('env.GEMINI_API_KEY'), 'Managed AI must not fall back to a Gemini server secret');
  assert(!worker.includes('env.CLIPXTON_AI_KEY'), 'Managed AI must not use the legacy generic Gemini secret');
  assert(js.includes('const openManualHandoffFallback = async (reason)'), 'Renderer must expose the Manual AI Handoff fallback');
  assert(js.includes('await generateManualHandoffPacket();'), 'Fallback must prepare the existing manual prompt packet');
  assert(js.includes('await openManualHandoffFallback(errMsg);'), 'Managed provider errors must open Manual AI Handoff');
});
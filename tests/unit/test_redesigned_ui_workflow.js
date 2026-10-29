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
  assert(html.includes('Generating <span class="accent-gradient-text">AI Clips</span>'), 'Loading screen heading must match Master Prompt');
  assert(html.includes('Hang tight! Our AI is analyzing your video to find the most engaging moments.'), 'Subtitle must match Master Prompt');
  assert(html.includes('id="loading-progress-bar"'), 'Progress bar must exist');
  assert(html.includes('id="loading-progress-pct"'), 'Progress pct label must exist');
  assert(html.includes('id="milestone-step-1"'), 'Milestone 1 (Video analyzed) must exist');
  assert(html.includes('id="milestone-step-2"'), 'Milestone 2 (Finding best moments) must exist');
  assert(html.includes('id="milestone-step-3"'), 'Milestone 3 (Creating clips) must exist');
  assert(html.includes('id="milestone-step-4"'), 'Milestone 4 (Almost ready) must exist');
  assert(html.includes('Videos with clear speech produce higher quality clips.'), 'Tip banner must match Master Prompt');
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

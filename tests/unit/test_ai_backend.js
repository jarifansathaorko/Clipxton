/**
 * Clipxton AI Generation Backend & BYOK Automated Test Suite
 * 
 * Verifies:
 * - Secure credential storage, encryption at rest, and key masking
 * - AI generation mode selection ('clipxton_ai', 'byok', 'manual_handoff')
 * - BYOK provider adapters (OpenAI, Anthropic Claude, Google Gemini)
 * - Model discovery, connection testing, and latency measurement
 * - Structured JSON parsing and clip normalization
 * - Actionable error reporting and graceful manual handoff fallback
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { SecureKeyStore } = require('../../src/App.UI/ai/secureKeyStore');
const { ByokAdapters, detectProviderFromKey, extractJson, normalizeClips, buildClipPrompt } = require('../../src/App.UI/ai/byokAdapters');

// Helper to create a temporary store isolated for testing
function createTestStore() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-ai-test-'));
  const storagePath = path.join(tempDir, 'credentials.json');
  const store = new SecureKeyStore(storagePath);
  return { store, tempDir, storagePath };
}

// ==================== TEST SUITE ====================

test('1. SecureKeyStore — Initialization, defaults, and key masking', () => {
  const { store, tempDir } = createTestStore();
  try {
    const config = store.getPublicConfig();
    assert.strictEqual(config.activeMode, 'clipxton_ai');
    assert.strictEqual(config.activeProvider, 'openrouter');
    assert.strictEqual(config.providers.openrouter.hasKey, false);
    assert.strictEqual(config.providers.openrouter.selectedModel, 'openrouter/free');
    assert.strictEqual(config.providers.openai.hasKey, false);
    assert.strictEqual(config.providers.openai.maskedKey, '');
    assert.strictEqual(config.providers.openai.selectedModel, 'gpt-4o');
    assert(config.providers.openai.availableModels.includes('gpt-4o'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('2. SecureKeyStore — Encryption at rest, raw retrieval, and masked public config', () => {
  const { store, tempDir, storagePath } = createTestStore();
  try {
    const rawKey = 'sk-proj-1234567890abcdefghijklmnopqrstuvwxyz';
    const res = store.saveKey('openai', rawKey, 'gpt-4o-mini');

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.hasKey, true);
    assert(res.maskedKey.startsWith('sk-p••••••••'));
    assert(res.maskedKey.endsWith('wxyz'));
    assert(!res.maskedKey.includes('1234567890')); // Must never expose full secret

    // On disk, key must be encrypted, never plaintext
    const fileContents = fs.readFileSync(storagePath, 'utf8');
    assert(!fileContents.includes(rawKey), 'Raw API key must NOT exist in storage file!');

    // Internal decryption allows raw access for backend calls only
    const retrievedKey = store.getKey('openai');
    assert.strictEqual(retrievedKey, rawKey);

    // Public config must still be masked
    const publicConf = store.getPublicConfig();
    assert.strictEqual(publicConf.providers.openai.hasKey, true);
    assert.strictEqual(publicConf.providers.openai.maskedKey, res.maskedKey);
    assert.strictEqual(publicConf.providers.openai.selectedModel, 'gpt-4o-mini');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('3. SecureKeyStore — Mode switching and key removal', () => {
  const { store, tempDir } = createTestStore();
  try {
    store.setActiveMode('clipxton_ai');
    assert.strictEqual(store.getActiveMode(), 'clipxton_ai');

    store.setActiveMode('manual_handoff');
    assert.strictEqual(store.getActiveMode(), 'manual_handoff');

    assert.throws(() => store.setActiveMode('invalid_mode'), /Invalid AI generation mode/);

    store.saveKey('gemini', 'AIzaSyAABBCCDDEEFF123456', 'gemini-1.5-pro');
    assert.strictEqual(store.getKey('gemini'), 'AIzaSyAABBCCDDEEFF123456');

    store.removeKey('gemini');
    assert.strictEqual(store.getKey('gemini'), null);
    assert.strictEqual(store.getPublicConfig().providers.gemini.hasKey, false);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('4. JSON Extraction & Clip Normalization', () => {
  const markdownLlmResponse = `
Here are your requested clips:
\`\`\`json
{
  "clips": [
    {
      "id": 1,
      "start_sec": 12.5,
      "end_sec": 42.0,
      "title": "Secret Growth Hack",
      "rationale": "High viral potential due to immediate proof",
      "tags": ["growth", "viral"],
      "score": 0.95
    },
    {
      "id": 2,
      "start_sec": 55.0,
      "end_sec": 85.2,
      "title": "Avoid This Big Mistake",
      "rationale": "Strong curiosity gap",
      "tags": ["mistake", "warning"],
      "score": 0.88
    }
  ]
}
\`\`\`
Hope you like these!`;

  const parsed = extractJson(markdownLlmResponse);
  assert(parsed !== null);
  assert(Array.isArray(parsed.clips));
  assert.strictEqual(parsed.clips.length, 2);

  const normalized = normalizeClips(parsed, 120);
  assert.strictEqual(normalized.length, 2);
  assert.strictEqual(normalized[0].start_ms, 12500);
  assert.strictEqual(normalized[0].end_ms, 42000);
  assert.strictEqual(normalized[0].title, 'Secret Growth Hack');
  assert.strictEqual(normalized[0].score, 0.95);
  assert.strictEqual(normalized[0].status, 'suggested');

  // Verify resilient smart/typographic quote parsing (common with Claude completions)
  const smartQuoteResponse = `{
    “schema_version”: “2.0”,
    “clips”: [
      {
        “id”: 1,
        “start_sec”: 10.0,
        “end_sec”: 25.0,
        “title”: “Why Crypto Was Broken”,
        “rationale”: “Explains MoonPay’s first onramp.”
      }
    ]
  }`;
  const parsedSmart = extractJson(smartQuoteResponse);
  assert(parsedSmart !== null, 'extractJson must successfully parse JSON with smart quotes');
  assert.strictEqual(parsedSmart.clips.length, 1);
  assert.strictEqual(parsedSmart.clips[0].title, 'Why Crypto Was Broken');
});

test('5. ByokAdapters — OpenAI Mocked Connection & Generation', async () => {
  const originalFetch = globalThis.fetch;
  try {
    let calledUrl = '';
    let calledBody = null;

    globalThis.fetch = async (url, opts) => {
      calledUrl = url;
      calledBody = opts ? JSON.parse(opts.body) : null;
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    clips: [
                      {
                        id: 1,
                        start_sec: 10.0,
                        end_sec: 35.0,
                        title: 'OpenAI Generated Clip',
                        rationale: 'Engaging hook',
                        tags: ['hook'],
                        score: 0.92
                      }
                    ]
                  })
                }
              }
            ]
          };
        }
      };
    };

    // Test Connection
    const testResult = await ByokAdapters.testConnection('openai', 'sk-test-key', 'gpt-4o');
    assert.strictEqual(testResult.success, true);
    assert.strictEqual(testResult.provider, 'openai');
    assert(testResult.latencyMs >= 0);

    // Test Generation
    const genResult = await ByokAdapters.generateClips('openai', 'sk-test-key', 'gpt-4o', 'Sample transcript', { clip_count: 1 });
    assert.strictEqual(genResult.success, true);
    assert.strictEqual(genResult.clips.length, 1);
    assert.strictEqual(genResult.clips[0].title, 'OpenAI Generated Clip');
    assert.strictEqual(genResult.clips[0].start_ms, 10000);
    assert.strictEqual(genResult.clips[0].end_ms, 35000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('6. ByokAdapters — Google Gemini Mocked Connection & Generation', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opts) => {
      assert(url.includes('generativelanguage.googleapis.com'));
      assert(url.includes('key=gemini-test-key'));
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        clips: [
                          {
                            id: 1,
                            start_sec: 5.5,
                            end_sec: 30.0,
                            title: 'Gemini Clip Title',
                            rationale: 'Quick pacing',
                            tags: ['fast'],
                            score: 0.94
                          }
                        ]
                      })
                    }
                  ]
                }
              }
            ]
          };
        }
      };
    };

    const genResult = await ByokAdapters.generateClips('gemini', 'gemini-test-key', 'gemini-1.5-flash', 'Gemini test transcript', { clip_count: 1 });
    assert.strictEqual(genResult.success, true);
    assert.strictEqual(genResult.provider, 'gemini');
    assert.strictEqual(genResult.clips[0].title, 'Gemini Clip Title');
    assert.strictEqual(genResult.clips[0].start_ms, 5500);
    assert.strictEqual(genResult.clips[0].end_ms, 30000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('7. ByokAdapters — Anthropic Claude Mocked Connection & Generation', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opts) => {
      assert.strictEqual(url, 'https://api.anthropic.com/v1/messages');
      assert.strictEqual(opts.headers['x-api-key'], 'claude-test-key');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            content: [
              {
                text: JSON.stringify({
                  clips: [
                    {
                      id: 1,
                      start_sec: 22.0,
                      end_sec: 50.0,
                      title: 'Claude Insights',
                      rationale: 'Thought-provoking concept',
                      tags: ['insight'],
                      score: 0.97
                    }
                  ]
                })
              }
            ]
          };
        }
      };
    };

    const genResult = await ByokAdapters.generateClips('claude', 'claude-test-key', 'claude-3-5-sonnet-20241022', 'Claude transcript text', { clip_count: 1 });
    assert.strictEqual(genResult.success, true);
    assert.strictEqual(genResult.provider, 'claude');
    assert.strictEqual(genResult.clips[0].title, 'Claude Insights');
    assert.strictEqual(genResult.clips[0].start_ms, 22000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('8. ByokAdapters — Missing API key & HTTP error handling', async () => {
  await assert.rejects(
    () => ByokAdapters.generateClips('openai', '', 'gpt-4o', 'transcript'),
    /API key is required/
  );

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      async json() {
        return { error: { message: 'Incorrect API key provided' } };
      }
    });

    await assert.rejects(
      () => ByokAdapters.testConnection('openai', 'sk-bad-key', 'gpt-4o'),
      /Incorrect API key provided/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('9. ByokAdapters — Automatic provider detection from API key signature', () => {
  // OpenAI detection (starts with sk-, sk-proj-, etc.)
  assert.strictEqual(detectProviderFromKey('sk-proj-abc1234567890'), 'openai');
  assert.strictEqual(detectProviderFromKey('sk-admin-1234567890'), 'openai');
  assert.strictEqual(detectProviderFromKey('sk-standardLegacyKey123'), 'openai');
  assert.strictEqual(ByokAdapters.detectProvider('sk-proj-xyz'), 'openai');

  // OpenRouter detection must run before the generic sk- OpenAI rule.
  assert.strictEqual(detectProviderFromKey('sk-or-v1-test-secret'), 'openrouter');
  assert.strictEqual(ByokAdapters.detectProvider('sk-or-v1-test-secret'), 'openrouter');

  // Anthropic Claude detection (starts with sk-ant-)
  assert.strictEqual(detectProviderFromKey('sk-ant-api03-abcdef123456'), 'claude');
  assert.strictEqual(ByokAdapters.detectProvider('sk-ant-admin-999'), 'claude');

  // Google Gemini detection (starts with AIzaSy)
  assert.strictEqual(detectProviderFromKey('AIzaSyAbCdEf1234567890GhIjKlMnOpQrStU'), 'gemini');
  assert.strictEqual(ByokAdapters.detectProvider('AIzaSyCustomGoogleKey'), 'gemini');

  // Unrecognized key format
  assert.strictEqual(detectProviderFromKey('random_unknown_token_123'), null);
  assert.strictEqual(detectProviderFromKey(''), null);
  assert.strictEqual(detectProviderFromKey(null), null);
});

test('10. ByokAdapters — buildClipPrompt includes custom moment requirement when provided', () => {
  const basePrompt = buildClipPrompt('Transcript text', 5);
  assert(basePrompt.includes('exactly 5 distinct'), 'Must request exactly 5 clips');
  assert(!basePrompt.includes('CUSTOM CLIPS REQUIREMENT'), 'Should not include requirement block when empty');

  const customMomentPrompt = buildClipPrompt('Transcript text', 3, 'When Sam talks about GPT-5');
  assert(customMomentPrompt.includes('exactly 3 distinct'), 'Must request exactly 3 clips');
  assert(customMomentPrompt.includes('CUSTOM CLIPS REQUIREMENT / EDITORIAL MOMENT FOCUS:'), 'Must include custom moment requirement header');
  assert(customMomentPrompt.includes('When Sam talks about GPT-5'), 'Must include the custom moment query text');
});

test('11. ByokAdapters — content types and Montage Mixup sequence validation', () => {
  const montagePrompt = buildClipPrompt('Transcript text', 20, '', {}, {
    content_type: 'montage_mixup',
    min_duration_sec: 5,
    max_duration_sec: 20
  });
  assert(montagePrompt.includes('exactly 20 distinct'), 'Prompt must carry the exact requested count');
  assert(montagePrompt.includes('MONTAGE MIXUP'), 'Prompt must identify the selected content type');
  assert(montagePrompt.includes('at least two source segments'), 'Every montage clip must use multiple source moments');
  assert(montagePrompt.includes('between 5 and 20 seconds'), 'Prompt must carry selected duration bounds');
  assert(montagePrompt.includes('SUM of all segment durations'), 'Montage duration must count assembled segments, not source gaps');

  for (const [type, label] of [['podcast', 'PODCAST'], ['irl', 'IRL CONTENT'], ['gaming', 'GAMING CLIPS']]) {
    assert(buildClipPrompt('Transcript text', 2, '', {}, { content_type: type }).includes(label),
      `Prompt must carry ${type} content guidance`);
  }

  const normalized = normalizeClips({ clips: [{
    title: 'Mixed moment',
    segments: [
      { start_sec: 120, end_sec: 125, role: 'hook' },
      { start_sec: 4, end_sec: 9, role: 'context' }
    ]
  }] }, 300, { content_type: 'montage_mixup', min_duration_sec: 10, max_duration_sec: 10 });
  assert.strictEqual(normalized.length, 1, 'A valid montage should be retained');
  assert.strictEqual(normalized[0].segments.length, 2);
  assert.strictEqual(normalized[0].segments[0].start_ms, 120000, 'Playback order must follow the AI segment array');
  assert.strictEqual(normalized[0].segments[1].start_ms, 4000, 'Playback order must not be sorted by source time');
  assert.strictEqual(normalized[0].start_ms, 4000, 'Clip source bounds should include every selected moment');

  const slightlyOver = normalizeClips({ clips: [{
    title: 'Small duration overrun',
    segments: [
      { start_sec: 120, end_sec: 125, role: 'hook' },
      { start_sec: 4, end_sec: 9.2, role: 'payoff' }
    ]
  }] }, 300, { content_type: 'montage_mixup', min_duration_sec: 10, max_duration_sec: 10 });
  assert.strictEqual(slightlyOver.length, 1, 'A small model timing overrun should be corrected instead of dropping the clip');
  assert.strictEqual(slightlyOver[0].segments.reduce((sum, segment) => sum + segment.end_ms - segment.start_ms, 0), 10000);

  const invalidMontage = normalizeClips({ clips: [{
    title: 'Too short',
    segments: [
      { start_sec: 1, end_sec: 2, role: 'hook' },
      { start_sec: 8, end_sec: 9, role: 'context' }
    ]
  }] }, 60, { content_type: 'montage_mixup', min_duration_sec: 5, max_duration_sec: 20 });
  assert.strictEqual(invalidMontage.length, 0, 'Montages outside the assembled duration range must be rejected');
});

test('12. ByokAdapters — OpenRouter model discovery, connection, and generation', async () => {
  const originalFetch = globalThis.fetch;
  const modelList = {
    data: [
      { id: 'meta-llama/llama-3.3-70b-instruct:free', pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'] } },
      { id: 'qwen/qwen-2.5-vl-72b-instruct:free', pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['image', 'text'] } },
      { id: 'openai/gpt-4.1', pricing: { prompt: '0.000002', completion: '0.000008' }, architecture: { input_modalities: ['text'] } }
    ]
  };
  const completion = {
    choices: [{
      message: {
        content: JSON.stringify({
          clips: [{
            id: 1,
            start_sec: 12,
            end_sec: 34,
            title: 'OpenRouter highlight',
            rationale: 'Strong visual payoff',
            tags: ['highlight'],
            score: 0.93
          }]
        })
      }
    }],
    model: 'meta-llama/llama-3.3-70b-instruct:free'
  };

  try {
    let requestCount = 0;
    globalThis.fetch = async (url, opts) => {
      requestCount += 1;
      assert(String(url).startsWith('https://openrouter.ai/api/v1/'));
      assert.strictEqual(opts.headers.Authorization, 'Bearer sk-or-v1-test-secret');
      assert.strictEqual(opts.headers['X-Title'], 'Clipxton');
      if (String(url).endsWith('/models')) {
        return { ok: true, status: 200, async json() { return modelList; } };
      }
      return { ok: true, status: 200, async json() { return completion; } };
    };

    const models = await ByokAdapters.listModels('openrouter', 'sk-or-v1-test-secret');
    assert(models.includes('openrouter/free'));
    assert(models.includes('meta-llama/llama-3.3-70b-instruct:free'));
    assert(models.includes('qwen/qwen-2.5-vl-72b-instruct:free'));
    assert(!models.includes('openai/gpt-4.1'), 'Paid model must be excluded from the free list');

    const connection = await ByokAdapters.testConnection('openrouter', 'sk-or-v1-test-secret', 'openrouter/free');
    assert.strictEqual(connection.success, true);
    assert.strictEqual(connection.provider, 'openrouter');

    const generated = await ByokAdapters.generateClips(
      'openrouter',
      'sk-or-v1-test-secret',
      'openrouter/free',
      'Sample transcript',
      { clip_count: 1 }
    );
    assert.strictEqual(generated.success, true);
    assert.strictEqual(generated.provider, 'openrouter');
    assert.strictEqual(generated.clips[0].title, 'OpenRouter highlight');
    assert.strictEqual(generated.clips[0].start_ms, 12000);
    assert.strictEqual(requestCount, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('13. SecureKeyStore — OpenRouter BYOK key is encrypted and selectable', () => {
  const { store, tempDir, storagePath } = createTestStore();
  try {
    const rawKey = 'sk-or-v1-secret-openrouter-key';
    const saved = store.saveKey('openrouter', rawKey, 'openrouter/free');
    assert.strictEqual(saved.success, true);
    assert.strictEqual(store.getKey('openrouter'), rawKey);
    const publicConfig = store.getPublicConfig();
    assert.strictEqual(publicConfig.providers.openrouter.hasKey, true);
    assert(publicConfig.providers.openrouter.maskedKey.includes('••••'));
    assert(!fs.readFileSync(storagePath, 'utf8').includes(rawKey));
    store.setDiscoveredModels('openrouter', ['meta-llama/llama-3.3-70b-instruct:free']);
    store.setSelectedModel('openrouter', 'meta-llama/llama-3.3-70b-instruct:free');
    assert.strictEqual(store.getSelectedModel('openrouter'), 'meta-llama/llama-3.3-70b-instruct:free');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});


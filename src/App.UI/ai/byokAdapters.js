/**
 * Bring Your Own Key (BYOK) Provider Adapters
 * 
 * Direct client-to-provider communication for:
 * 1. OpenAI (Chat Completions API)
 * 2. Anthropic Claude (Messages API)
 * 3. Google Gemini (generateContent API)
 * 
 * Features:
 * - Dynamic model discovery & capability filtering
 * - Fast connection testing with latency measurement
 * - Direct execution with zero intermediary server
 * - Robust JSON extraction & clip normalization
 */

const { DEFAULT_PROVIDER_MODELS, DEFAULT_MODELS } = require('./secureKeyStore');

/**
 * Automatically identifies the AI provider from standard API key signatures:
 * - OpenAI: starts with 'sk-' (e.g. sk-..., sk-proj-..., sk-admin-...)
 * - Anthropic Claude: starts with 'sk-ant-'
 * - Google Gemini: starts with 'AIzaSy' (standard Google Cloud / AI Studio key)
 */
function detectProviderFromKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const key = rawKey.trim();
  if (key.startsWith('sk-ant-')) return 'claude';
  if (key.startsWith('sk-')) return 'openai';
  if (key.startsWith('AIzaSy') || key.startsWith('AIza') || key.startsWith('AQ.')) return 'gemini';
  return null;
}

function extractJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  let text = rawText.trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  // Normalize smart/curly double quotes into standard ASCII double quotes (e.g. from Claude or rich paste)
  text = text
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB\uFF02]/g, '"')
    .replace(/\uFEFF/g, '')
    .replace(/\u200B/g, '')
    .replace(/\u00A0/g, ' ');

  text = text.replace(/,\s*([\]}])/g, '$1');
  try {
    return JSON.parse(text);
  } catch (e) {
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sub = text.slice(firstBrace, lastBrace + 1).replace(/,\s*([\]}])/g, '$1');
        return JSON.parse(sub);
      } catch (e2) {}
    }
    const firstBracket = text.indexOf('[');
    const lastBracket = text.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        const sub = text.slice(firstBracket, lastBracket + 1).replace(/,\s*([\]}])/g, '$1');
        return JSON.parse(sub);
      } catch (e3) {}
    }
  }
  return null;
}

function normalizeClips(parsed, mediaDurationSec = 0) {
  let list = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && Array.isArray(parsed.clips)) {
    list = parsed.clips;
  }

  const result = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item) continue;
    let startSec = parseFloat(item.start_sec ?? item.start ?? 0);
    let endSec = parseFloat(item.end_sec ?? item.end ?? 0);
    if (isNaN(startSec) || startSec < 0) startSec = 0;
    if (isNaN(endSec) || endSec <= startSec) endSec = startSec + 30;
    if (mediaDurationSec > 0 && endSec > mediaDurationSec) {
      endSec = mediaDurationSec;
    }
    const title = String(item.title || `Viral Highlight #${i + 1}`).trim();
    const rationale = String(item.rationale || item.reason || item.hook || '').trim();
    const tags = Array.isArray(item.tags) ? item.tags.map(String) : ['highlight'];
    const score = typeof item.score === 'number' ? Math.min(1.0, Math.max(0.0, item.score)) : 0.9;

    const startMs = Math.round(startSec * 1000);
    const endMs = Math.round(endSec * 1000);

    let hookStartMs = null;
    let hookEndMs = null;
    let hookReason = null;
    const editPlan = item.edit_plan || item.editPlan;
    if (editPlan && typeof editPlan === 'object' && editPlan.hook) {
      const h = editPlan.hook;
      let hs = parseFloat(h.start_sec ?? h.start ?? 0);
      let he = parseFloat(h.end_sec ?? h.end ?? 0);
      if (!isNaN(hs) && !isNaN(he) && he > hs) {
        hs = Math.max(startSec, Math.min(hs, endSec - 0.5));
        he = Math.min(endSec, Math.max(he, hs + 1.0));
        if (he > hs) {
          hookStartMs = Math.round(hs * 1000);
          hookEndMs = Math.round(he * 1000);
          hookReason = String(h.reason || '').trim() || null;
        }
      }
    }

    result.push({
      id: `clip_${i + 1}_${Math.round(startSec)}s`,
      start_ms: startMs,
      end_ms: endMs,
      original_start_ms: startMs,
      original_end_ms: endMs,
      title,
      rationale,
      tags,
      score: Math.round(score * 100) / 100,
      status: 'suggested',
      export_status: 'idle',
      crop_x_percent: 0.5,
      crop_mode: null,
      hook_start_ms: hookStartMs,
      hook_end_ms: hookEndMs,
      hook_reason: hookReason
    });
  }
  return result;
}

function buildClipPrompt(promptText, clipCount = 5, customStyle = '', editingOptions = {}) {
  const target = Math.min(Math.max(1, parseInt(clipCount) || 5), 10);
  let focusBlock = '';
  if (customStyle && typeof customStyle === 'string' && customStyle.trim()) {
    focusBlock = `\nCUSTOM CLIPS REQUIREMENT / EDITORIAL MOMENT FOCUS:\n- The user specifically requested to find clips about: "${customStyle.trim()}".\n- Prioritize video moments, segments, and discussions focusing on this topic.\n`;
  }

  let editingBlock = '';
  const hookToContext = !!(editingOptions.hook_to_context || editingOptions.hook_to_context_enabled);
  const removeSilences = !!(editingOptions.remove_silences || editingOptions.remove_silences_enabled);
  const autoCensor = !!(editingOptions.auto_censor || editingOptions.auto_censor_enabled);

  if (hookToContext || removeSilences || autoCensor) {
    editingBlock = '\nCLIPXTON EDITING CONFIGURATION:\n';
    if (hookToContext) editingBlock += '- Hook to Context: ENABLED\n';
    if (removeSilences) editingBlock += '- Remove Silences: ENABLED (Handled locally by Clipxton)\n';
    if (autoCensor) editingBlock += '- Auto-Censor: ENABLED (Handled locally by Clipxton)\n';
  }

  if (hookToContext) {
    editingBlock += '\nHOOK-TO-CONTEXT REQUIREMENTS:\n' +
      '1. Identify a compelling 2–4 second moment within each selected clip (creates curiosity, surprise, or excitement).\n' +
      '2. Return its exact original source timestamps in "edit_plan.hook" (start_sec and end_sec).\n' +
      '3. Provide a concise reason why this hook is attention-grabbing.\n';
  }

  const schemaBlock = hookToContext ? `{
  "schema_version": "2.0",
  "clips": [
    {
      "id": 1,
      "start_sec": 14.5,
      "end_sec": 42.0,
      "title": "Engaging Hook Title",
      "rationale": "High curiosity and retention reason",
      "tags": ["hook", "viral"],
      "score": 0.94,
      "edit_plan": {
        "hook": {
          "enabled": true,
          "start_sec": 24.0,
          "end_sec": 27.0,
          "reason": "Highest energy moment creates immediate suspense"
        }
      }
    }
  ]
}` : `{
  "clips": [
    {
      "id": 1,
      "start_sec": 14.5,
      "end_sec": 42.0,
      "title": "Engaging Hook Title",
      "rationale": "High curiosity and retention reason",
      "tags": ["hook", "viral"],
      "score": 0.94
    }
  ]
}`;

  return `You are an expert video editor and viral hook strategist for YouTube Shorts, TikTok, and Instagram Reels.
Analyze the following transcript and identify the top ${target} most engaging, high-retention video clips.
${focusBlock}${editingBlock}
CRITICAL RULES:
1. Every clip start_sec and end_sec MUST be expressed in DECIMAL SECONDS (e.g. 14.5, 42.0). DO NOT use MM:SS timecodes.
2. Return between 1 and ${target} clips.
3. Respond ONLY with valid JSON matching this schema:
${schemaBlock}

TRANSCRIPT:
${promptText}`;
}

class ByokAdapters {
  static detectProvider(apiKey) {
    return detectProviderFromKey(apiKey);
  }

  // -------------------------------------------------------------
  // Model Discovery
  // -------------------------------------------------------------
  static async listModels(provider, apiKey) {
    if (!apiKey) return DEFAULT_PROVIDER_MODELS[provider] || [];

    try {
      if (provider === 'openai') {
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: { 'Authorization': `Bearer ${apiKey}` }
        });
        if (!res.ok) return DEFAULT_PROVIDER_MODELS.openai;
        const data = await res.json();
        const availableIds = new Set((data.data || []).map(m => m.id));
        const curated = DEFAULT_PROVIDER_MODELS.openai;
        const available = curated.filter(m => availableIds.has(m));
        return available.length > 0 ? available : curated;
      }

      if (provider === 'claude') {
        return DEFAULT_PROVIDER_MODELS.claude;
      }

      if (provider === 'gemini') {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        if (!res.ok) return DEFAULT_PROVIDER_MODELS.gemini;
        const data = await res.json();
        const availableNames = new Set((data.models || []).map(m => m.name.replace(/^models\//, '')));
        const curated = DEFAULT_PROVIDER_MODELS.gemini;
        const available = curated.filter(m => availableNames.has(m));
        return available.length > 0 ? available : curated;
      }
    } catch (err) {
      console.warn(`[BYOK] Failed to dynamically list models for ${provider}:`, err.message);
    }

    return DEFAULT_PROVIDER_MODELS[provider] || [];
  }

  // -------------------------------------------------------------
  // Test Connection
  // -------------------------------------------------------------
  static async testConnection(provider, apiKey, model = null) {
    if (!apiKey) {
      throw new Error(`API key is required to test ${provider} connection.`);
    }

    const targetModel = model || DEFAULT_MODELS[provider];
    const startTime = Date.now();

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: 'user', content: 'Ping' }],
          max_tokens: 5
        })
      });

      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errText = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`OpenAI Error (${res.status}): ${errText}`);
      }

      return { success: true, provider, model: targetModel, latencyMs };
    }

    if (provider === 'claude') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: 5,
          messages: [{ role: 'user', content: 'Ping' }]
        })
      });

      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errText = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`Claude Error (${res.status}): ${errText}`);
      }

      return { success: true, provider, model: targetModel, latencyMs };
    }

    if (provider === 'gemini') {
      const cleanModel = targetModel.replace(/^models\//, '');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Ping' }] }],
          generationConfig: { maxOutputTokens: 5 }
        })
      });

      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errText = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`Gemini Error (${res.status}): ${errText}`);
      }

      return { success: true, provider, model: targetModel, latencyMs };
    }

    throw new Error(`Unsupported BYOK provider: ${provider}`);
  }

  // -------------------------------------------------------------
  // Generate Clips Directly (Client-to-Provider)
  // -------------------------------------------------------------
  static async generateClips(provider, apiKey, model, promptText, options = {}) {
    if (!apiKey) {
      throw new Error(`API key is required for ${provider}. Please enter your key in Settings -> AI Providers.`);
    }

    const targetModel = model || DEFAULT_MODELS[provider];
    const clipCount = options.clip_count || 5;
    const mediaDurationMs = options.media_duration_ms || 0;
    const customStyle = options.custom_style || options.find_moment || '';
    const prompt = buildClipPrompt(promptText, clipCount, customStyle);
    const startTime = Date.now();

    let rawCompletion = '';

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: 'system', content: 'You are an expert video editor. Output strictly valid JSON.' },
            { role: 'user', content: prompt }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.7
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`OpenAI API error (${res.status}): ${msg}`);
      }

      const data = await res.json();
      rawCompletion = data.choices?.[0]?.message?.content || '';
    } else if (provider === 'claude') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: 4096,
          messages: [{ role: 'user', content: prompt }]
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`Anthropic Claude API error (${res.status}): ${msg}`);
      }

      const data = await res.json();
      rawCompletion = data.content?.[0]?.text || '';
    } else if (provider === 'gemini') {
      const cleanModel = targetModel.replace(/^models\//, '');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.7
          }
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`Google Gemini API error (${res.status}): ${msg}`);
      }

      const data = await res.json();
      rawCompletion = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      throw new Error(`Unsupported provider: ${provider}`);
    }

    const durationMs = Date.now() - startTime;
    const parsed = extractJson(rawCompletion);
    if (!parsed) {
      throw new Error(`Failed to parse AI response into JSON. Raw response preview: ${rawCompletion.slice(0, 150)}...`);
    }

    const mediaDurationSec = mediaDurationMs > 0 ? (mediaDurationMs / 1000) : 0;
    const normalizedClips = normalizeClips(parsed, mediaDurationSec);

    return {
      success: true,
      provider,
      model: targetModel,
      clips: normalizedClips,
      rawOutput: rawCompletion,
      durationMs
    };
  }
}

module.exports = {
  ByokAdapters,
  detectProviderFromKey,
  extractJson,
  normalizeClips,
  buildClipPrompt
};

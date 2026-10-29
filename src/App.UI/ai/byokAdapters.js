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
  if (key.startsWith('AIzaSy')) return 'gemini';
  return null;
}

function extractJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  let text = rawText.trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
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
      crop_mode: null
    });
  }
  return result;
}

function buildClipPrompt(promptText, clipCount = 5) {
  const target = Math.min(Math.max(1, parseInt(clipCount) || 5), 10);
  return `You are an expert video editor and viral hook strategist for YouTube Shorts, TikTok, and Instagram Reels.
Analyze the following transcript and identify the top ${target} most engaging, high-retention video clips.

CRITICAL RULES:
1. Every clip start_sec and end_sec MUST be expressed in DECIMAL SECONDS (e.g. 14.5, 42.0). DO NOT use MM:SS timecodes.
2. Return between 1 and ${target} clips.
3. Respond ONLY with valid JSON matching this schema:
{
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
}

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
        const models = (data.data || [])
          .map(m => m.id)
          .filter(id => id.startsWith('gpt-') || id.startsWith('o1-') || id.startsWith('o3-'))
          .filter(id => !id.includes('instruct') && !id.includes('realtime') && !id.includes('audio'));
        
        // Ensure standard priority models come first
        const sorted = Array.from(new Set([...DEFAULT_PROVIDER_MODELS.openai, ...models]));
        return sorted.length > 0 ? sorted : DEFAULT_PROVIDER_MODELS.openai;
      }

      if (provider === 'claude') {
        // Try fetching Anthropic model list if supported, or return catalog
        try {
          const res = await fetch('https://api.anthropic.com/v1/models', {
            headers: {
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01'
            }
          });
          if (res.ok) {
            const data = await res.json();
            const fetched = (data.data || []).map(m => m.id);
            if (fetched.length > 0) {
              return Array.from(new Set([...DEFAULT_PROVIDER_MODELS.claude, ...fetched]));
            }
          }
        } catch (_) {}
        return DEFAULT_PROVIDER_MODELS.claude;
      }

      if (provider === 'gemini') {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        if (!res.ok) return DEFAULT_PROVIDER_MODELS.gemini;
        const data = await res.json();
        const models = (data.models || [])
          .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map(m => m.name.replace(/^models\//, ''))
          .filter(name => name.includes('gemini'));
        
        const sorted = Array.from(new Set([...DEFAULT_PROVIDER_MODELS.gemini, ...models]));
        return sorted.length > 0 ? sorted : DEFAULT_PROVIDER_MODELS.gemini;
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
    const prompt = buildClipPrompt(promptText, clipCount);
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

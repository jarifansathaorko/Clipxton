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
  if (key.startsWith('sk-or-v1-')) return 'openrouter';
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

function parseAiTimeSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value ?? '').trim();
  if (!text) return NaN;
  if (text.includes(':')) {
    const parts = text.split(':').map(Number);
    if (parts.some(part => !Number.isFinite(part))) return NaN;
    return parts.reduce((total, part) => total * 60 + part, 0);
  }
  return Number(text);
}

function trimSegmentedClipOvershoot(segments, maxDurationSec) {
  const targetMs = Math.round(maxDurationSec * 1000);
  let excessMs = segments.reduce((sum, segment) => sum + (segment.end_ms - segment.start_ms), 0) - targetMs;
  if (excessMs <= 0) return true;

  const toleranceMs = Math.min(2000, Math.max(500, Math.round(targetMs * 0.05)));
  if (excessMs > toleranceMs) return false;

  const trimmed = segments.map(segment => ({ ...segment }));
  for (const segment of [...trimmed].sort((a, b) => (b.end_ms - b.start_ms) - (a.end_ms - a.start_ms))) {
    const availableMs = Math.max(0, segment.end_ms - segment.start_ms - 500);
    const trimMs = Math.min(excessMs, availableMs);
    segment.end_ms -= trimMs;
    excessMs -= trimMs;
    if (excessMs <= 0) {
      segments.splice(0, segments.length, ...trimmed);
      return true;
    }
  }
  return false;
}

function normalizeClips(parsed, mediaDurationSec = 0, options = {}) {
  let list = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && Array.isArray(parsed.clips)) {
    list = parsed.clips;
  }

  const result = [];
  const contentType = options.content_type || 'podcast';
  const requiresMontageSegments = contentType === 'montage_mixup';
  const minDurationSec = Math.max(0, Number(options.min_duration_sec) || 0);
  const maxDurationSec = Math.max(minDurationSec, Number(options.max_duration_sec) || Infinity);
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item) continue;
    const rawSegments = requiresMontageSegments
      ? (Array.isArray(item.segments) ? item.segments : (Array.isArray(item.edit_plan?.segments) ? item.edit_plan.segments : []))
      : [];
    const segments = rawSegments.map(segment => {
      if (!segment || typeof segment !== 'object') return null;
      let start = parseAiTimeSeconds(segment.start_sec ?? segment.start ?? segment.start_time);
      let end = parseAiTimeSeconds(segment.end_sec ?? segment.end ?? segment.end_time);
      if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
      start = Math.max(0, start);
      end = mediaDurationSec > 0 ? Math.min(mediaDurationSec, end) : end;
      return end > start ? {
        start_ms: Math.round(start * 1000),
        end_ms: Math.round(end * 1000),
        role: String(segment.role || 'context')
      } : null;
    }).filter(Boolean);

    if (segments.length > 0) {
      trimSegmentedClipOvershoot(segments, maxDurationSec);
    }
    if (contentType === 'montage_mixup' && segments.length < 2) continue;

    let startSec = parseAiTimeSeconds(item.start_sec ?? item.start ?? 0);
    let endSec = parseAiTimeSeconds(item.end_sec ?? item.end ?? 0);
    if (segments.length > 0) {
      startSec = Math.min(...segments.map(segment => segment.start_ms)) / 1000;
      endSec = Math.max(...segments.map(segment => segment.end_ms)) / 1000;
    }
    if (!Number.isFinite(startSec) || startSec < 0) startSec = 0;
    if (!Number.isFinite(endSec) || endSec <= startSec) continue;
    if (mediaDurationSec > 0) endSec = Math.min(endSec, mediaDurationSec);
    const assembledDurationSec = segments.length > 0
      ? segments.reduce((sum, segment) => sum + (segment.end_ms - segment.start_ms), 0) / 1000
      : endSec - startSec;
    if (assembledDurationSec < minDurationSec || assembledDurationSec > maxDurationSec) continue;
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
      hook_reason: hookReason,
      segments: segments.length > 0 ? segments : undefined
    });
  }
  return result;
}

function buildClipPrompt(promptText, clipCount = 5, customStyle = '', editingOptions = {}, generationOptions = {}) {
  const target = Math.min(Math.max(1, parseInt(clipCount) || 5), 50);
  const contentType = generationOptions.content_type || 'podcast';
  const minDuration = Math.max(1, Number(generationOptions.min_duration_sec) || 15);
  const maxDuration = Math.max(minDuration, Number(generationOptions.max_duration_sec) || 60);
  const contentTypeInstructions = {
    podcast: 'PODCAST: Favor compelling exchanges, strong questions, clear opinions, personal stories, reveals, and clean conversational payoffs. Preserve enough setup to understand each speaker. Return each clip as one continuous source interval; do not include a segments field.',
    irl: 'IRL CONTENT: Favor genuine real-world interactions, surprising events, funny or emotional reactions, and moments with clear visual or conversational context. Do not invent actions that are absent from the transcript. Return each clip as one continuous source interval; do not include a segments field.',
    gaming: 'GAMING CLIPS: Favor clutch plays, close calls, wins, losses, funny reactions, unexpected turns, and the short setup needed to understand the gameplay moment. Return each clip as one continuous source interval; do not include a segments field.',
    montage_mixup: 'MONTAGE MIXUP: Every clip MUST contain at least two source segments in an intentional playback order. Pick the strongest hook or payoff first when it improves retention, then add only the context needed. The final assembled duration is the SUM of all segment durations and must stay within the requested range. Set start_sec/end_sec to the earliest/latest source bounds for compatibility; the segments array defines what is actually assembled.'
  };
  const contentBlock = `CONTENT TYPE: ${contentType.replace(/_/g, ' ').toUpperCase()}\n${contentTypeInstructions[contentType] || contentTypeInstructions.podcast}\n`;
  const durationBlock = `FINAL CLIP LENGTH: Each clip must be between ${minDuration} and ${maxDuration} seconds, inclusive. For continuous clips, duration is end_sec minus start_sec. For montage clips, assembled duration is the sum of segment lengths; do not count gaps. Every example below is valid at the requested minimum duration.\n`;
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

  const sampleStart = 14.5;
  const firstSegmentDuration = Math.ceil(minDuration / 2);
  const secondSegmentDuration = minDuration - firstSegmentDuration;
  const sampleFirstEnd = sampleStart + firstSegmentDuration;
  const sampleSecondStart = sampleFirstEnd + 2;
  const sampleSecondEnd = sampleSecondStart + secondSegmentDuration;
  const sampleEnd = sampleStart + minDuration;
  const sampleSegmentsField = contentType === 'montage_mixup'
    ? `\n      "segments": [{"start_sec": ${sampleStart}, "end_sec": ${sampleFirstEnd}, "role": "hook"}, {"start_sec": ${sampleSecondStart}, "end_sec": ${sampleSecondEnd}, "role": "context"}],`
    : '';
  const sampleHookField = hookToContext ? `,\n      "edit_plan": {"hook": {"enabled": true, "start_sec": ${sampleStart}, "end_sec": ${sampleStart + Math.min(3, minDuration)}, "reason": "Strong opening moment"}}` : '';
  const schemaBlock = `{
  "schema_version": "2.0",
  "clips": [
    {
      "id": 1,
      "start_sec": ${sampleStart},
      "end_sec": ${contentType === 'montage_mixup' ? sampleSecondEnd : sampleEnd},${sampleSegmentsField}
      "title": "Engaging Hook Title",
      "rationale": "High curiosity and retention reason",
      "tags": ["hook", "viral"],
      "score": 0.94${sampleHookField}
    }
  ]
}`;

  return `You are an expert video editor and viral hook strategist for YouTube Shorts, TikTok, and Instagram Reels.
Analyze the following transcript and identify exactly ${target} distinct, high-retention video clips.
${contentBlock}${durationBlock}${focusBlock}${editingBlock}
CRITICAL RULES:
1. Every clip start_sec and end_sec MUST be expressed in DECIMAL SECONDS (e.g. 14.5, 42.0). DO NOT use MM:SS timecodes.
2. Return exactly ${target} clips, no more and no fewer. Never return fewer because a moment is imperfect; use the strongest available moment and keep its timestamps within the transcript.
3. For podcast, IRL, and gaming clips, return one continuous interval and omit "segments". For montage mixup, include at least two segments per clip and make their summed duration satisfy the requested range.
4. Respond ONLY with valid JSON matching this schema:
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
      if (provider === 'openrouter') {
        const res = await fetch('https://openrouter.ai/api/v1/models', {
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Clipxton' }
        });
        if (!res.ok) throw new Error(`OpenRouter model discovery failed (HTTP ${res.status})`);
        const data = await res.json();
        const models = (data.data || [])
          .filter(m => {
            if (!m || typeof m.id !== 'string') return false;
            const hasExplicitFreePricing = m.pricing
              && m.pricing.prompt !== undefined
              && m.pricing.completion !== undefined
              && Number(m.pricing.prompt) === 0
              && Number(m.pricing.completion) === 0;
            return m.id.endsWith(':free') || hasExplicitFreePricing;
          })
          .filter(m => !m.architecture?.input_modalities || m.architecture.input_modalities.includes('text'))
          .map(m => m.id);
        return ['openrouter/free', ...new Set(models.filter(id => id !== 'openrouter/free'))].slice(0, 201);
      }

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

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Clipxton'
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: 'user', content: 'Reply with the single word: connected' }],
          max_tokens: 12
        })
      });
      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errText = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`OpenRouter Error (${res.status}): ${errText}`);
      }
      const data = await res.json();
      if (!data.choices?.[0]?.message?.content) throw new Error('OpenRouter returned an empty completion.');
      return { success: true, provider, model: data.model || targetModel, latencyMs };
    }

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
    const clipCount = Math.min(50, Math.max(1, parseInt(options.clip_count, 10) || 5));
    const mediaDurationMs = options.media_duration_ms || 0;
    const customStyle = options.custom_style || options.find_moment || '';
    const editingOptions = {
      hook_to_context: !!options.hook_to_context,
      remove_silences: !!options.remove_silences,
      auto_censor: !!options.auto_censor
    };
    const generationOptions = {
      content_type: options.content_type || 'podcast',
      min_duration_sec: options.min_duration_sec,
      max_duration_sec: options.max_duration_sec
    };
    const prompt = buildClipPrompt(promptText, clipCount, customStyle, editingOptions, generationOptions);
    const startTime = Date.now();

    let rawCompletion = '';

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Clipxton'
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: 'system', content: 'You are an expert video editor. Return only valid JSON matching the requested clips schema.' },
            { role: 'user', content: prompt }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.7,
          max_tokens: 4096
        })
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(`OpenRouter API error (${res.status}): ${msg}`);
      }
      const data = await res.json();
      rawCompletion = data.choices?.[0]?.message?.content || '';
    } else if (provider === 'openai') {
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
    let normalizedClips = normalizeClips(parsed, mediaDurationSec, generationOptions);
    if (normalizedClips.length < clipCount) {
      throw new Error(`The AI returned ${normalizedClips.length} valid clips; ${clipCount} were requested. Review the prompt and generate again.`);
    }
    if (normalizedClips.length > clipCount) {
      normalizedClips = normalizedClips
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .slice(0, clipCount)
        .sort((a, b) => a.start_ms - b.start_ms);
    }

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

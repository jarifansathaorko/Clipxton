/**
 * Clipxton Cloudflare Workers & D1 Online Licensing Backend
 * 
 * Provides:
 * 1. Private administrative dashboard & API for software owner.
 * 2. Secure client endpoints (/api/v1/activate, /validate, /deactivate).
 * 3. D1 database persistence with SHA-256 hashed keys.
 * 4. Device count limiting, expiry enforcement, and audit records.
 */

import {
  hashSha256,
  generateLicenseKey,
  generateSecureToken,
  hashPassword,
  verifyPassword
} from './crypto.js';

// Embedded admin HTML dashboard
import ADMIN_HTML from './adminHtml.js';

const DEFAULT_FEATURES = [
  'cloud_ai',
  'batch_export',
  'export_4k',
  'all_subtitles',
  'pro_audio',
  'unlimited_projects'
];

const SCHEDULER_FEATURES = [
  'multi_channel',
  'smart_scheduling',
  'custom_excel_exports',
  'automatic_sheets_sync',
  'advanced_analytics',
  'unlimited_channels',
  'creator_approval_flow'
];

const SUITE_FEATURES = [
  ...DEFAULT_FEATURES,
  ...SCHEDULER_FEATURES
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      ...extraHeaders
    }
  });
}

function handleCors() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400'
    }
  });
}

// Simple in-memory rate limiter per Worker isolate
const rateLimitMap = new Map();
const OPENROUTER_FREE_MODELS_CACHE_MS = 5 * 60 * 1000;
let openRouterFreeModelsCache = { expiresAt: 0, models: ['openrouter/free'] };
const OPENROUTER_KEY_CHECK_CACHE_MS = 60 * 1000;
let openRouterKeyCheckCache = { expiresAt: 0, valid: false };

function isFreeOpenRouterModel(model) {
  return typeof model === 'string' && (
    model === 'openrouter/free' ||
    /^[a-z0-9][a-z0-9._-]{0,80}\/[a-z0-9][a-z0-9._-]{0,120}:free$/i.test(model)
  );
}

async function getOpenRouterFreeModels(apiKey) {
  if (!apiKey) return ['openrouter/free'];
  if (openRouterFreeModelsCache.expiresAt > Date.now()) return openRouterFreeModelsCache.models;
  try {
    // OpenRouter's model catalog is public. Do not send the managed key on this read-only request.
    const response = await fetch('https://openrouter.ai/api/v1/models');
    if (!response.ok) return ['openrouter/free'];
    const payload = await response.json();
    const models = (Array.isArray(payload?.data) ? payload.data : [])
      .filter(model => isFreeOpenRouterModel(model?.id) && model.id !== 'openrouter/free')
      .filter(model => Number(model?.pricing?.prompt) === 0 && Number(model?.pricing?.completion) === 0)
      .filter(model => model?.architecture?.input_modalities?.includes('text'))
      .filter(model => model?.supported_parameters?.includes('response_format'))
      .map(model => model.id);
    openRouterFreeModelsCache = {
      expiresAt: Date.now() + OPENROUTER_FREE_MODELS_CACHE_MS,
      models: ['openrouter/free', ...new Set(models)].slice(0, 201)
    };
    return openRouterFreeModelsCache.models;
  } catch (_) {
    return ['openrouter/free'];
  }
}

async function isOpenRouterKeyValid(apiKey) {
  if (!apiKey) return false;
  if (openRouterKeyCheckCache.expiresAt > Date.now()) return openRouterKeyCheckCache.valid;
  try {
    const response = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    openRouterKeyCheckCache = {
      expiresAt: Date.now() + OPENROUTER_KEY_CHECK_CACHE_MS,
      valid: response.ok
    };
    return response.ok;
  } catch (_) {
    openRouterKeyCheckCache = { expiresAt: Date.now() + 10000, valid: false };
    return false;
  }
}

function isRateLimited(ip, limit = 60, windowMs = 60000) {
  if (!ip) return false;
  const now = Date.now();
  let record = rateLimitMap.get(ip);
  if (!record || now - record.resetTime > windowMs) {
    record = { count: 1, resetTime: now };
    rateLimitMap.set(ip, record);
    return false;
  }
  record.count++;
  return record.count > limit;
}

// Authentication helper for admin routes
async function authenticateAdmin(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const tokenHash = await hashSha256(token);
  const now = new Date().toISOString();

  const session = await env.DB.prepare(`
    SELECT s.token_hash, s.admin_user_id, u.username
    FROM admin_sessions s
    JOIN admin_users u ON s.admin_user_id = u.id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).bind(tokenHash, now).first();

  return session || null;
}

// Audit logger helper
async function recordAuditLog(env, username, action, targetType, targetId, details = {}, ip = '') {
  try {
    const id = crypto.randomUUID();
    const ts = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO audit_logs (id, admin_username, action, target_type, target_id, details_json, ip_address, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(id, username, action, targetType, targetId, JSON.stringify(details), ip, ts).run();
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

// Calculate expiration date string from duration type
function calculateExpiry(durationType, fromDate = new Date()) {
  if (durationType === 'perpetual') return null;
  const daysMap = {
    '30d': 30,
    '90d': 90,
    '1y': 365,
    '2y': 730
  };
  const days = daysMap[durationType] || 365;
  const exp = new Date(fromDate.getTime() + days * 24 * 60 * 60 * 1000);
  return exp.toISOString();
}


// AI Usage logger helper
async function recordAiUsage(env, entry) {
  try {
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO ai_usage (
        id, license_id, device_id, provider, model, prompt_chars, completion_chars,
        clip_count, duration_ms, status, error_code, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      entry.licenseId || null,
      entry.deviceId || 'unknown',
      entry.provider || 'openrouter',
      entry.model || 'openrouter/free',
      entry.promptChars || 0,
      entry.completionChars || 0,
      entry.clipCount || 0,
      entry.durationMs || 0,
      entry.status || 'success',
      entry.errorCode || null,
      entry.ip || '',
      nowIso
    ).run();
  } catch (err) {
    console.error('Failed to write AI usage record:', err);
  }
}

// Robust JSON extractor for LLM completions
function extractJsonFromText(rawText) {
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

// Normalizes clips while preserving their source segment edit order.
function normalizeClipsFromAi(parsed, mediaDurationSec = 0, options = {}) {
  let clipsList = [];
  if (Array.isArray(parsed)) {
    clipsList = parsed;
  } else if (parsed && Array.isArray(parsed.clips)) {
    clipsList = parsed.clips;
  }

  const result = [];
  const minDurationSec = Math.max(1, Number(options.min_duration_sec) || 15);
  const maxDurationSec = Math.max(minDurationSec, Number(options.max_duration_sec) || 60);
  const contentType = options.content_type || 'podcast';
  const requiresMontageSegments = contentType === 'montage_mixup';
  for (let i = 0; i < clipsList.length; i++) {
    const item = clipsList[i];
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
      return end > start ? { start_ms: Math.round(start * 1000), end_ms: Math.round(end * 1000), role: String(segment.role || 'context') } : null;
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
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) continue;
    startSec = Math.max(0, startSec);
    if (mediaDurationSec > 0) endSec = Math.min(mediaDurationSec, endSec);
    const finalDuration = segments.length > 0
      ? segments.reduce((sum, segment) => sum + (segment.end_ms - segment.start_ms), 0) / 1000
      : endSec - startSec;
    if (finalDuration < minDurationSec || finalDuration > maxDurationSec) continue;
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
      crop_mode: null,
      segments: segments.length > 0 ? segments : undefined
    });
  }
  return result;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const clientIp = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '127.0.0.1';

    if (request.method === 'OPTIONS') {
      return handleCors();
    }

    // Rate Limiting check
    if (isRateLimited(clientIp, 120, 60000)) {
      return jsonResponse({ error: 'Too many requests. Please slow down.' }, 429);
    }

    try {
      // -------------------------------------------------------------
      // Static Admin Dashboard UI (GET / or GET /admin)
      // -------------------------------------------------------------
      if (pathname === '/' || pathname === '/admin') {
        const html = typeof ADMIN_HTML === 'string' ? ADMIN_HTML : String(ADMIN_HTML.default || ADMIN_HTML);
        return new Response(html, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY'
          }
        });
      }

      // -------------------------------------------------------------
      // Health Check Endpoint (GET /api/v1/health)
      // -------------------------------------------------------------
      if (pathname === '/api/v1/health') {
        return jsonResponse({
          status: 'healthy',
          service: 'clipxton-licensing',
          timestamp: new Date().toISOString()
        });
      }

      // -------------------------------------------------------------
      // Administrative Routes (/api/admin/*)
      // -------------------------------------------------------------
      if (pathname.startsWith('/api/admin/')) {
        // Setup Check
        if (pathname === '/api/admin/setup-check' && request.method === 'GET') {
          const userCount = await env.DB.prepare('SELECT COUNT(*) as count FROM admin_users').first('count');
          return jsonResponse({ needs_setup: userCount === 0 });
        }

        // First-Admin Bootstrap
        if (pathname === '/api/admin/setup' && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          const { setup_secret, username, password } = body;

          const existingCount = await env.DB.prepare('SELECT COUNT(*) as count FROM admin_users').first('count');
          if (existingCount > 0 && (!env.ADMIN_SETUP_SECRET || setup_secret !== env.ADMIN_SETUP_SECRET)) {
            return jsonResponse({ error: 'Setup is closed. An administrator account already exists.' }, 403);
          }
          if (existingCount === 0 && env.ADMIN_SETUP_SECRET && setup_secret !== env.ADMIN_SETUP_SECRET) {
            return jsonResponse({ error: 'Invalid setup secret.' }, 403);
          }
          if (!username || !password || password.length < 8) {
            return jsonResponse({ error: 'Username required and password must be at least 8 characters.' }, 400);
          }

          const { hash, salt } = await hashPassword(password);
          const adminId = crypto.randomUUID();
          const now = new Date().toISOString();

          await env.DB.prepare(`
            INSERT INTO admin_users (id, username, password_hash, salt, created_at)
            VALUES (?, ?, ?, ?, ?)
          `).bind(adminId, username.toLowerCase().trim(), hash, salt, now).run();

          await recordAuditLog(env, username, 'FIRST_ADMIN_SETUP', 'admin', adminId, { username }, clientIp);
          return jsonResponse({ success: true, message: 'Administrator created successfully.' });
        }

        // Admin Login
        if (pathname === '/api/admin/login' && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          const { username, password } = body;
          if (!username || !password) {
            return jsonResponse({ error: 'Username and password required.' }, 400);
          }

          const admin = await env.DB.prepare(`
            SELECT id, username, password_hash, salt
            FROM admin_users WHERE username = ?
          `).bind(username.toLowerCase().trim()).first();

          if (!admin) {
            return jsonResponse({ error: 'Invalid username or password.' }, 401);
          }

          const isValid = await verifyPassword(password, admin.password_hash, admin.salt);
          if (!isValid) {
            return jsonResponse({ error: 'Invalid username or password.' }, 401);
          }

          const rawToken = generateSecureToken(32);
          const tokenHash = await hashSha256(rawToken);
          const now = new Date();
          const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

          await env.DB.prepare(`
            INSERT INTO admin_sessions (token_hash, admin_user_id, expires_at, created_at)
            VALUES (?, ?, ?, ?)
          `).bind(tokenHash, admin.id, expiresAt, now.toISOString()).run();

          await env.DB.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?')
            .bind(now.toISOString(), admin.id).run();

          await recordAuditLog(env, admin.username, 'ADMIN_LOGIN', 'admin', admin.id, {}, clientIp);

          return jsonResponse({
            success: true,
            token: rawToken,
            username: admin.username,
            expires_at: expiresAt
          });
        }

        // Authenticated Admin Guard
        const adminSession = await authenticateAdmin(request, env);
        if (!adminSession) {
          return jsonResponse({ error: 'Unauthorized: Valid admin token required.' }, 401);
        }

        // GET /api/admin/licenses (Search & Filter)
        if (pathname === '/api/admin/licenses' && request.method === 'GET') {
          const q = (url.searchParams.get('q') || '').trim();
          const status = url.searchParams.get('status') || '';
          const plan = url.searchParams.get('plan') || '';

          let querySql = `
            SELECT 
              l.id, l.license_key_prefix, l.customer_name, l.customer_email,
              l.plan, l.duration_type, l.max_devices, l.status,
              l.issued_at, l.expires_at, l.revoked_at, l.revocation_reason,
              l.notes, l.created_at,
              COUNT(CASE WHEN a.status = 'active' THEN 1 END) as active_device_count,
              MAX(a.last_validated_at) as last_validated_at
            FROM licenses l
            LEFT JOIN activations a ON l.id = a.license_id
            WHERE 1=1
          `;
          const params = [];

          if (q) {
            querySql += ` AND (l.customer_name LIKE ? OR l.customer_email LIKE ? OR l.license_key_prefix LIKE ?)`;
            const qWild = `%${q}%`;
            params.push(qWild, qWild, qWild);
          }
          if (status) {
            querySql += ` AND l.status = ?`;
            params.push(status);
          }
          if (plan) {
            querySql += ` AND l.plan = ?`;
            params.push(plan);
          }

          querySql += ` GROUP BY l.id ORDER BY l.created_at DESC LIMIT 200`;

          const stmt = env.DB.prepare(querySql);
          const results = params.length > 0 ? await stmt.bind(...params).all() : await stmt.all();

          // Compute summary stats
          const stats = await env.DB.prepare(`
            SELECT 
              COUNT(*) as total,
              COUNT(CASE WHEN status = 'active' THEN 1 END) as active,
              COUNT(CASE WHEN status = 'revoked' THEN 1 END) as revoked,
              COUNT(CASE WHEN status = 'expired' THEN 1 END) as expired
            FROM licenses
          `).first();

          const totalDevices = await env.DB.prepare(`
            SELECT COUNT(*) as count FROM activations WHERE status = 'active'
          `).first('count');

          return jsonResponse({
            licenses: results.results || [],
            stats: { ...stats, total_devices: totalDevices || 0 }
          });
        }

        // POST /api/admin/licenses (Create License)
        if (pathname === '/api/admin/licenses' && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          const { customer_name, customer_email, plan = 'pro', duration_type = 'perpetual', max_devices = 2, notes } = body;

          if (!customer_name || !customer_name.trim()) {
            return jsonResponse({ error: 'Customer name is required.' }, 400);
          }

          const pLower = (plan || 'pro').toLowerCase();
          let allocatedFeatures = DEFAULT_FEATURES;
          if (pLower === 'scheduler' || pLower === 'hexton' || pLower.includes('sched')) {
            allocatedFeatures = SCHEDULER_FEATURES;
          } else if (pLower === 'suite' || pLower === 'bundle' || pLower === 'all') {
            allocatedFeatures = SUITE_FEATURES;
          }
          const rawKey = generateLicenseKey(plan);
          const keyHash = await hashSha256(rawKey);
          const prefix = rawKey; // Full key stored so it is completely visible in the admin panel
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          const expiresAt = calculateExpiry(duration_type);

          await env.DB.prepare(`
            INSERT INTO licenses (
              id, license_key_hash, license_key_prefix, customer_name, customer_email,
              plan, duration_type, max_devices, status, issued_at, expires_at,
              features_json, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)
          `).bind(
            id, keyHash, prefix, customer_name.trim(), customer_email ? customer_email.trim() : null,
            plan.toLowerCase(), duration_type, parseInt(max_devices, 10) || 2,
            now, expiresAt, JSON.stringify(allocatedFeatures), notes || null, now, now
          ).run();

          await recordAuditLog(env, adminSession.username, 'CREATE_LICENSE', 'license', id, {
            customer_name, plan, duration_type, max_devices, key_prefix: prefix
          }, clientIp);

          return jsonResponse({
            success: true,
            license_id: id,
            license_key: rawKey,
            prefix: prefix,
            expires_at: expiresAt
          }, 201);
        }

        // POST /api/admin/licenses/:id/extend (Extend Expiry)
        const extendMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/extend$/);
        if (extendMatch && request.method === 'POST') {
          const licId = extendMatch[1];
          const body = await request.json().catch(() => ({}));
          const { duration_type = '1y' } = body;

          const lic = await env.DB.prepare('SELECT id, expires_at, status FROM licenses WHERE id = ?').bind(licId).first();
          if (!lic) return jsonResponse({ error: 'License not found.' }, 404);

          // If currently valid, extend from current expiry date; if expired, extend from now
          let baseDate = new Date();
          if (lic.expires_at) {
            const currentExp = new Date(lic.expires_at);
            if (currentExp > baseDate) baseDate = currentExp;
          }
          const newExpiresAt = calculateExpiry(duration_type, baseDate);
          const now = new Date().toISOString();

          await env.DB.prepare(`
            UPDATE licenses
            SET expires_at = ?, duration_type = ?, status = 'active', updated_at = ?
            WHERE id = ?
          `).bind(newExpiresAt, duration_type, now, licId).run();

          await recordAuditLog(env, adminSession.username, 'EXTEND_LICENSE', 'license', licId, {
            duration_type, new_expires_at: newExpiresAt
          }, clientIp);

          return jsonResponse({ success: true, new_expires_at: newExpiresAt });
        }

        // POST /api/admin/licenses/:id/revoke (Revoke License)
        const revokeMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/revoke$/);
        if (revokeMatch && request.method === 'POST') {
          const licId = revokeMatch[1];
          const body = await request.json().catch(() => ({}));
          const reason = body.reason || 'Revoked by administrator';
          const now = new Date().toISOString();

          await env.DB.prepare(`
            UPDATE licenses
            SET status = 'revoked', revoked_at = ?, revocation_reason = ?, updated_at = ?
            WHERE id = ?
          `).bind(now, reason, now, licId).run();

          await recordAuditLog(env, adminSession.username, 'REVOKE_LICENSE', 'license', licId, { reason }, clientIp);
          return jsonResponse({ success: true, message: 'License revoked successfully.' });
        }

        // POST /api/admin/licenses/:id/reactivate (Reactivate Revoked License)
        const reactivateMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/reactivate$/);
        if (reactivateMatch && request.method === 'POST') {
          const licId = reactivateMatch[1];
          const lic = await env.DB.prepare('SELECT id, status, expires_at, customer_name FROM licenses WHERE id = ?').bind(licId).first();
          if (!lic) return jsonResponse({ error: 'License not found.' }, 404);

          const now = new Date().toISOString();
          const isExpired = lic.expires_at && new Date(lic.expires_at) < new Date();
          const targetStatus = isExpired ? 'expired' : 'active';

          await env.DB.prepare(`
            UPDATE licenses
            SET status = ?, revoked_at = NULL, revocation_reason = NULL, updated_at = ?
            WHERE id = ?
          `).bind(targetStatus, now, licId).run();

          await recordAuditLog(env, adminSession.username, 'REACTIVATE_LICENSE', 'license', licId, {
            customer_name: lic.customer_name,
            restored_status: targetStatus
          }, clientIp);

          return jsonResponse({ success: true, message: `License reactivated (status: ${targetStatus}).`, status: targetStatus });
        }

        // POST /api/admin/licenses/:id/regenerate-key (Generate fresh full 24-character key for license)
        const regenKeyMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/regenerate-key$/);
        if (regenKeyMatch && request.method === 'POST') {
          const licId = regenKeyMatch[1];
          const lic = await env.DB.prepare('SELECT id, plan, customer_name, expires_at, license_key_hash FROM licenses WHERE id = ?').bind(licId).first();
          if (!lic) return jsonResponse({ error: 'License not found.' }, 404);

          const rawKey = generateLicenseKey(lic.plan);
          const keyHash = await hashSha256(rawKey);
          const now = new Date().toISOString();
          const isExpired = lic.expires_at && new Date(lic.expires_at) < new Date();
          const targetStatus = isExpired ? 'expired' : 'active';

          // Record old key hash in regenerated_keys so running client apps immediately detect key regeneration
          if (lic.license_key_hash) {
            await env.DB.prepare('CREATE TABLE IF NOT EXISTS regenerated_keys (old_key_hash TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE, regenerated_at TEXT NOT NULL)').run();
            await env.DB.prepare('INSERT OR REPLACE INTO regenerated_keys (old_key_hash, license_id, regenerated_at) VALUES (?, ?, ?)').bind(lic.license_key_hash, licId, now).run();
          }

          // Update license with brand new key, store full key in prefix column, clear revocations
          await env.DB.prepare(`
            UPDATE licenses
            SET license_key_hash = ?, license_key_prefix = ?, status = ?, revoked_at = NULL, revocation_reason = NULL, updated_at = ?
            WHERE id = ?
          `).bind(keyHash, rawKey, targetStatus, now, licId).run();

          // Reset existing device activations so client can activate with new key cleanly
          await env.DB.prepare(`
            UPDATE activations SET status = 'deactivated', updated_at = ?
            WHERE license_id = ? AND status = 'active'
          `).bind(now, licId).run();

          await recordAuditLog(env, adminSession.username, 'REGENERATE_KEY', 'license', licId, {
            customer_name: lic.customer_name,
            new_key: rawKey,
            plan: lic.plan
          }, clientIp);

          return jsonResponse({
            success: true,
            message: 'New full license key generated successfully.',
            license_key: rawKey,
            customer_name: lic.customer_name,
            plan: lic.plan,
            status: targetStatus
          });
        }

        // POST /api/admin/licenses/:id/reset-devices (Deactivate All Devices)
        const resetMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/reset-devices$/);
        if (resetMatch && request.method === 'POST') {
          const licId = resetMatch[1];
          const now = new Date().toISOString();

          await env.DB.prepare(`
            UPDATE activations SET status = 'deactivated', updated_at = ?
            WHERE license_id = ? AND status = 'active'
          `).bind(now, licId).run();

          await recordAuditLog(env, adminSession.username, 'RESET_DEVICES', 'license', licId, {}, clientIp);
          return jsonResponse({ success: true, message: 'All active devices have been reset.' });
        }

        // DELETE /api/admin/licenses/:id (Permanently Delete License)
        const deleteMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)$/);
        const deletePostMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/delete$/);
        if ((deleteMatch && request.method === 'DELETE') || (deletePostMatch && request.method === 'POST')) {
          const licId = deleteMatch ? deleteMatch[1] : deletePostMatch[1];
          const lic = await env.DB.prepare('SELECT id, license_key_prefix, customer_name, plan FROM licenses WHERE id = ?').bind(licId).first();
          if (!lic) return jsonResponse({ error: 'License not found.' }, 404);

          // Permanently delete associated activations and license
          await env.DB.prepare('DELETE FROM activations WHERE license_id = ?').bind(licId).run();
          await env.DB.prepare('DELETE FROM licenses WHERE id = ?').bind(licId).run();

          await recordAuditLog(env, adminSession.username, 'DELETE_LICENSE', 'license', licId, {
            customer_name: lic.customer_name,
            key: lic.license_key_prefix,
            plan: lic.plan
          }, clientIp);

          return jsonResponse({ success: true, message: 'License permanently deleted.' });
        }

        // GET /api/admin/audit-logs
        if (pathname === '/api/admin/audit-logs' && request.method === 'GET') {
          const logs = await env.DB.prepare(`
            SELECT id, admin_username, action, target_type, target_id, details_json, ip_address, timestamp
            FROM audit_logs ORDER BY timestamp DESC LIMIT 100
          `).all();
          return jsonResponse({ logs: logs.results || [] });
        }
      }

      // -------------------------------------------------------------
      // Client Device Endpoints (/api/v1/*)
      // -------------------------------------------------------------

      // 1. ACTIVATE (POST /api/v1/activate)
      if (pathname === '/api/v1/activate' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const { license_key, device_id, device_name = 'Desktop-Client', platform = 'win32', app_version = '1.0.0' } = body;

        if (!license_key || !device_id) {
          return jsonResponse({ success: false, error: 'Both license_key and device_id are required.' }, 400);
        }

        const cleanKey = license_key.trim();
        const keyHash = await hashSha256(cleanKey);

        const lic = await env.DB.prepare(`
          SELECT id, plan, duration_type, max_devices, status, issued_at, expires_at, features_json, customer_name, revocation_reason
          FROM licenses WHERE license_key_hash = ?
        `).bind(keyHash).first();

        if (!lic) {
          try {
            await env.DB.prepare('CREATE TABLE IF NOT EXISTS regenerated_keys (old_key_hash TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE, regenerated_at TEXT NOT NULL)').run();
            const regenRecord = await env.DB.prepare('SELECT license_id, regenerated_at FROM regenerated_keys WHERE old_key_hash = ?').bind(keyHash).first();
            if (regenRecord) {
              return jsonResponse({
                success: false,
                status: 'regenerated',
                error: 'This license key has been regenerated by the administrator. Please enter your new license key.',
                reason: 'License key was regenerated by administrator'
              }, 403);
            }
          } catch (_) {}
          return jsonResponse({ success: false, error: 'Invalid license key. Check typing or contact support.' }, 404);
        }

        if (lic.status === 'revoked') {
          const reason = lic.revocation_reason || 'Administrative Revocation';
          return jsonResponse({
            success: false,
            status: 'revoked',
            error: 'This license has been revoked by the administrator: ' + reason,
            reason: reason
          }, 403);
        }

        const now = new Date();
        if (lic.expires_at && new Date(lic.expires_at) <= now) {
          await env.DB.prepare("UPDATE licenses SET status = 'expired' WHERE id = ?").bind(lic.id).run();
          return jsonResponse({ success: false, error: 'This license has expired.' }, 403);
        }

        // Check existing activation for this device
        const existingAct = await env.DB.prepare(`
          SELECT id, status FROM activations WHERE license_id = ? AND device_id = ?
        `).bind(lic.id, device_id).first();

        const nowIso = now.toISOString();

        if (!existingAct || existingAct.status !== 'active') {
          // Verify device concurrency limits
          const activeCount = await env.DB.prepare(`
            SELECT COUNT(*) as count FROM activations WHERE license_id = ? AND status = 'active'
          `).bind(lic.id).first('count');

          if (activeCount >= lic.max_devices) {
            return jsonResponse({
              success: false,
              error: `Device limit reached (${activeCount}/${lic.max_devices} slots used). Deactivate another device before activating this machine.`
            }, 403);
          }

          if (existingAct) {
            await env.DB.prepare(`
              UPDATE activations
              SET status = 'active', device_name = ?, platform = ?, app_version = ?,
                  last_validated_at = ?, ip_address = ?, updated_at = ?
              WHERE id = ?
            `).bind(device_name, platform, app_version, nowIso, clientIp, nowIso, existingAct.id).run();
          } else {
            const actId = crypto.randomUUID();
            await env.DB.prepare(`
              INSERT INTO activations (
                id, license_id, device_id, device_name, platform, app_version,
                status, activated_at, last_validated_at, ip_address, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)
            `).bind(actId, lic.id, device_id, device_name, platform, app_version, nowIso, nowIso, clientIp, nowIso, nowIso).run();
          }
        } else {
          // Update last check-in
          await env.DB.prepare(`
            UPDATE activations
            SET last_validated_at = ?, ip_address = ?, app_version = ?, updated_at = ?
            WHERE id = ?
          `).bind(nowIso, clientIp, app_version, nowIso, existingAct.id).run();
        }

        const features = JSON.parse(lic.features_json || '[]');

        const graceUntil = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
        return jsonResponse({
          success: true,
          status: 'active',
          license_id: lic.id,
          customer_name: lic.customer_name,
          plan: lic.plan,
          issued_at: lic.issued_at,
          expires_at: lic.expires_at,
          last_validated_at: nowIso,
          grace_period_until: graceUntil,
          features: features,
          max_devices: lic.max_devices
        });
      }

      // 2. VALIDATE (POST /api/v1/validate)
      if (pathname === '/api/v1/validate' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const { license_key, device_id, app_version } = body;

        if (!license_key || !device_id) {
          return jsonResponse({ success: false, error: 'license_key and device_id are required.' }, 400);
        }

        const keyHash = await hashSha256(license_key.trim());
        const lic = await env.DB.prepare(`
          SELECT id, plan, max_devices, status, issued_at, expires_at, features_json, customer_name, revocation_reason
          FROM licenses WHERE license_key_hash = ?
        `).bind(keyHash).first();

        if (!lic) {
          try {
            await env.DB.prepare('CREATE TABLE IF NOT EXISTS regenerated_keys (old_key_hash TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE, regenerated_at TEXT NOT NULL)').run();
            const regenRecord = await env.DB.prepare('SELECT license_id, regenerated_at FROM regenerated_keys WHERE old_key_hash = ?').bind(keyHash).first();
            if (regenRecord) {
              return jsonResponse({
                success: false,
                status: 'regenerated',
                error: 'This license key has been regenerated by the administrator. Please enter your new license key to continue using Clipxton.',
                reason: 'License key was regenerated by administrator'
              }, 403);
            }
          } catch (_) {}
          return jsonResponse({ success: false, status: 'invalid', error: 'License key not recognized.' }, 404);
        }

        if (lic.status === 'revoked') {
          const reason = lic.revocation_reason || 'Administrative Revocation';
          return jsonResponse({
            success: false,
            status: 'revoked',
            error: 'This license has been revoked by the administrator: ' + reason,
            reason: reason
          }, 403);
        }

        const now = new Date();
        if (lic.expires_at && new Date(lic.expires_at) <= now) {
          await env.DB.prepare("UPDATE licenses SET status = 'expired' WHERE id = ?").bind(lic.id).run();
          return jsonResponse({ success: false, status: 'expired', error: 'This license has expired.' }, 403);
        }

        const act = await env.DB.prepare(`
          SELECT id, status FROM activations WHERE license_id = ? AND device_id = ?
        `).bind(lic.id, device_id).first();

        if (!act || act.status !== 'active') {
          return jsonResponse({
            success: false,
            status: 'deactivated',
            error: 'This device is not actively registered for this license.'
          }, 403);
        }

        const nowIso = now.toISOString();
        await env.DB.prepare(`
          UPDATE activations SET last_validated_at = ?, ip_address = ?, updated_at = ?
          WHERE id = ?
        `).bind(nowIso, clientIp, nowIso, act.id).run();

        const graceUntil = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
        return jsonResponse({
          success: true,
          status: 'active',
          license_id: lic.id,
          customer_name: lic.customer_name,
          plan: lic.plan,
          expires_at: lic.expires_at,
          last_validated_at: nowIso,
          grace_period_until: graceUntil,
          features: JSON.parse(lic.features_json || '[]')
        });
      }

      // 3. DEACTIVATE (POST /api/v1/deactivate)
      if (pathname === '/api/v1/deactivate' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const { license_key, device_id } = body;

        if (!license_key || !device_id) {
          return jsonResponse({ success: false, error: 'license_key and device_id are required.' }, 400);
        }

        const keyHash = await hashSha256(license_key.trim());
        const lic = await env.DB.prepare('SELECT id FROM licenses WHERE license_key_hash = ?').bind(keyHash).first();
        if (!lic) {
          return jsonResponse({ success: false, error: 'License key not found.' }, 404);
        }

        const nowIso = new Date().toISOString();
        await env.DB.prepare(`
          UPDATE activations SET status = 'deactivated', updated_at = ?
          WHERE license_id = ? AND device_id = ?
        `).bind(nowIso, lic.id, device_id).run();

        return jsonResponse({ success: true, message: 'Device deactivated successfully.' });
      }

      // 4. AI CLOUD STATUS (GET /api/v1/ai/status or /ai/status)
      if ((pathname === '/api/v1/ai/status' || pathname === '/ai/status') && request.method === 'GET') {
        const openRouterKey = env.OPENROUTER_API_KEY || '';
        const isConfigured = openRouterKey.length > 5;
        const keyValid = isConfigured ? await isOpenRouterKeyValid(openRouterKey) : false;
        const aiProvider = 'openrouter';
        const aiModel = 'openrouter/free';
        const availableModels = isConfigured ? await getOpenRouterFreeModels(openRouterKey) : ['openrouter/free'];
        return jsonResponse({
          success: true,
          enabled: isConfigured && keyValid,
          keyValid,
          provider: aiProvider,
          model: aiModel,
          availableModels,
          entitled_plans: ['all active licenses'],
          features_required: [],
          message: !isConfigured
            ? 'OpenRouter is not configured on this server. Manual AI Handoff remains available.'
            : keyValid
            ? 'Clipxton AI managed gateway is active.'
            : 'The OpenRouter Worker secret is present but its API key could not be validated.'
        });
      }

      // 5. AI CLIPS GENERATION (POST /api/v1/ai/clips or /ai/clips)
      if ((pathname === '/api/v1/ai/clips' || pathname === '/ai/clips') && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const {
          license_key,
          device_id,
          prompt_text,
          transcript_text,
          media_duration_ms = 0,
          genre = 'general',
          clip_count = 5,
          min_duration_sec = 15,
          max_duration_sec = 60,
          content_type = 'podcast',
          custom_style = '',
          model: requestedModel = 'openrouter/free'
        } = body;

        if (!license_key || !device_id) {
          return jsonResponse({
            success: false,
            error: 'Authentication failed: license_key and device_id are required.'
          }, 400);
        }

        const promptPayload = (prompt_text || transcript_text || '').trim();
        if (!promptPayload) {
          return jsonResponse({
            success: false,
            error: 'Missing required transcript or prompt content.'
          }, 400);
        }

        // Validate License
        const keyHash = await hashSha256(license_key.trim());
        const lic = await env.DB.prepare(`
          SELECT id, plan, max_devices, status, issued_at, expires_at, features_json, customer_name, revocation_reason
          FROM licenses WHERE license_key_hash = ?
        `).bind(keyHash).first();

        if (!lic) {
          return jsonResponse({ success: false, error: 'License key not recognized.' }, 404);
        }

        if (lic.status === 'revoked') {
          const reason = lic.revocation_reason || 'Administrative Revocation';
          return jsonResponse({
            success: false,
            status: 'revoked',
            error: 'This license has been revoked by the administrator: ' + reason,
            reason: reason
          }, 403);
        }

        const now = new Date();
        if (lic.expires_at && new Date(lic.expires_at) <= now) {
          await env.DB.prepare("UPDATE licenses SET status = 'expired' WHERE id = ?").bind(lic.id).run();
          return jsonResponse({ success: false, error: 'This license has expired.' }, 403);
        }

        // Validate Device Activation
        const act = await env.DB.prepare(`
          SELECT id, status FROM activations WHERE license_id = ? AND device_id = ?
        `).bind(lic.id, device_id).first();

        if (!act || act.status !== 'active') {
          return jsonResponse({
            success: false,
            error: 'This device is not actively activated under this license. Please activate Clipxton first.'
          }, 403);
        }

        // Check Rate Limits (per license / 24h)
        const dailyLimit = lic.plan === 'studio' ? 60 : 25;
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const usageCount = await env.DB.prepare(`
          SELECT COUNT(*) as count FROM ai_usage
          WHERE license_id = ? AND created_at > ? AND status = 'success'
        `).bind(lic.id, oneDayAgo).first('count') || 0;

        if (usageCount >= dailyLimit) {
          return jsonResponse({
            success: false,
            error: `Daily cloud AI generation limit reached (${usageCount}/${dailyLimit} requests today). You can continue generating unlimited clips using 'Bring Your Own Key' (OpenAI / Claude / Gemini) or 'Manual AI Handoff'.`
          }, 429);
        }

        // Verify Server Provider Key
        // Managed Clipxton AI uses OpenRouter only. Provider failures return to the desktop
        // app, which opens the existing Manual AI Handoff prompt workflow.
        const aiProvider = 'openrouter';
        const apiKey = env.OPENROUTER_API_KEY || '';
        if (!apiKey) {
          return jsonResponse({
            success: false,
            error: 'Clipxton AI OpenRouter key is not configured on this server. Manual AI Handoff is available, or use Bring Your Own Key.'
          }, 503);
        }

        // Managed Clipxton AI accepts only OpenRouter's explicitly free model routes.
        const aiModel = isFreeOpenRouterModel(requestedModel) ? requestedModel : 'openrouter/free';
        const aiUrl = 'https://openrouter.ai/api/v1/chat/completions';

        const targetClips = Math.min(Math.max(1, parseInt(clip_count) || 5), 50);
        const minClipDuration = Math.max(1, parseInt(min_duration_sec) || 15);
        const maxClipDuration = Math.max(minClipDuration, parseInt(max_duration_sec) || 60);
        const contentTypeKey = ['podcast', 'irl', 'gaming', 'montage_mixup'].includes(content_type) ? content_type : 'podcast';
        const contentTypeGuidance = {
          podcast: 'Favor compelling exchanges, strong questions, clear opinions, personal stories, reveals, and conversational payoffs. Preserve speaker context. Return each clip as one continuous source interval; do not include a segments field.',
          irl: 'Favor genuine real-world interactions, surprising events, funny or emotional reactions, and clear context. Do not invent events absent from the transcript. Return each clip as one continuous source interval; do not include a segments field.',
          gaming: 'Favor clutch plays, close calls, wins, losses, funny reactions, unexpected turns, and the short setup needed to understand gameplay. Return each clip as one continuous source interval; do not include a segments field.',
          montage_mixup: 'Every clip MUST include at least two source segments in an intentional playback order. Lead with a hook or payoff when useful. The final assembled duration is the SUM of segment lengths, excluding source gaps. start_sec/end_sec give the earliest/latest source bounds; segments define the assembled sequence.'
        }[contentTypeKey];
        let focusBlock = '';
        if (custom_style && typeof custom_style === 'string' && custom_style.trim()) {
          focusBlock = `\nCUSTOM CLIPS REQUIREMENT / EDITORIAL FOCUS:\n- Specifically find and prioritize moments matching: "${custom_style.trim()}".\n- Prioritize highlights, topics, or moments aligning with this request.\n`;
        }
        const sampleStart = 14.5;
        const firstSegmentDuration = Math.ceil(minClipDuration / 2);
        const secondSegmentDuration = minClipDuration - firstSegmentDuration;
        const sampleFirstEnd = sampleStart + firstSegmentDuration;
        const sampleSecondStart = sampleFirstEnd + 2;
        const sampleSecondEnd = sampleSecondStart + secondSegmentDuration;
        const sampleEnd = sampleStart + minClipDuration;
        const sampleSegmentsField = contentTypeKey === 'montage_mixup'
          ? `\n      "segments": [{"start_sec": ${sampleStart}, "end_sec": ${sampleFirstEnd}, "role": "hook"}, {"start_sec": ${sampleSecondStart}, "end_sec": ${sampleSecondEnd}, "role": "context"}],`
          : '';
        const sampleClipEnd = contentTypeKey === 'montage_mixup' ? sampleSecondEnd : sampleEnd;
        const sampleSegmentsRule = contentTypeKey === 'montage_mixup'
          ? 'For Montage Mixup, every clip MUST contain at least two source segments. Their summed duration must be within the requested range.'
          : 'For Podcast, IRL, and Gaming, use one continuous interval and omit the segments field.';
        const systemPrompt = `You are an expert video editor and viral hook strategist for YouTube Shorts, TikTok, and Instagram Reels.\nAnalyze the transcript and identify exactly ${targetClips} distinct, high-retention clips.\nCONTENT TYPE: ${contentTypeKey.replace('_', ' ').toUpperCase()}. ${contentTypeGuidance}\nEach clip must be between ${minClipDuration} and ${maxClipDuration} seconds inclusive. For continuous clips, duration is end_sec minus start_sec. For montage clips, assembled duration is the sum of segment lengths and excludes source gaps. Every example below satisfies the requested minimum duration.\n${focusBlock}\nCRITICAL RULES:\n1. All timestamps MUST be decimal seconds and remain within the source video.\n2. Return exactly ${targetClips} clips. If a perfect moment is unavailable, use the strongest available valid moment instead of returning fewer.\n3. ${sampleSegmentsRule} Segment array order is playback order.\n4. Respond ONLY with valid JSON matching this schema:\n{\n  "clips": [\n    {\n      "id": 1,\n      "start_sec": ${sampleStart},\n      "end_sec": ${sampleClipEnd},${sampleSegmentsField}\n      "title": "Engaging Hook Title",\n      "rationale": "High curiosity and retention reason",\n      "tags": ["hook", "viral"],\n      "score": 0.94\n    }\n  ]\n}\n\nTRANSCRIPT:\n${promptPayload}`;

        const providerPayload = {
          model: aiModel,
          messages: [
            { role: 'system', content: 'You are an expert video editor and highlight-selection agent. Return only valid JSON.' },
            { role: 'user', content: systemPrompt }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.7,
          max_tokens: 8192
        };

        const startTime = Date.now();
        let providerRes;
        try {
          providerRes = await fetch(aiUrl, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'X-Title': 'Clipxton'
            },
            body: JSON.stringify(providerPayload)
          });
        } catch (fetchErr) {
          await recordAiUsage(env, {
            licenseId: lic.id,
            deviceId: device_id,
            provider: aiProvider,
            model: aiModel,
            promptChars: promptPayload.length,
            completionChars: 0,
            clipCount: 0,
            durationMs: Date.now() - startTime,
            status: 'error',
            errorCode: 'NET_' + (fetchErr.message || 'FAILED'),
            ip: clientIp
          });
          return jsonResponse({
            success: false,
            error: 'Failed to connect to AI provider: ' + fetchErr.message
          }, 502);
        }

        let durationMs = Date.now() - startTime;

        if (!providerRes.ok) {
          const errText = await providerRes.text();
          let providerMessage = '';
          try {
            const providerError = JSON.parse(errText);
            const value = providerError?.error?.message || providerError?.error || providerError?.message;
            providerMessage = typeof value === 'string' ? value : '';
          } catch (_) {}
          providerMessage = providerMessage.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 240);
          await recordAiUsage(env, {
            licenseId: lic.id,
            deviceId: device_id,
            provider: aiProvider,
            model: aiModel,
            promptChars: promptPayload.length,
            completionChars: errText.length,
            clipCount: 0,
            durationMs,
            status: 'error',
            errorCode: `HTTP_${providerRes.status}`,
            ip: clientIp
          });
          return jsonResponse({
            success: false,
            error: providerRes.status === 401 || providerRes.status === 403
              ? 'OpenRouter rejected the managed API key. Replace the Worker secret with a valid OpenRouter key.'
              : providerRes.status === 429
                ? 'OpenRouter free-model rate limit reached. Try again later or use Manual AI Handoff.'
                : `Clipxton AI provider returned error (${providerRes.status})${providerMessage ? `: ${providerMessage}` : ''}. You can switch to Bring Your Own Key or Manual AI Handoff.`
          }, 502);
        }

        let providerData = await providerRes.json().catch(() => ({}));
        let candidateText = providerData?.choices?.[0]?.message?.content || '';
        // OpenRouter's free router can resolve to a concrete model; log the actual model when supplied.
        let modelUsed = providerData?.model || aiModel;

        const mediaDurationSec = media_duration_ms > 0 ? (media_duration_ms / 1000) : 0;
        const normalizeResponse = (text) => normalizeClipsFromAi(extractJsonFromText(text), mediaDurationSec, {
          min_duration_sec: minClipDuration,
          max_duration_sec: maxClipDuration,
          content_type: contentTypeKey
        });
        let normalizedClips = normalizeResponse(candidateText);

        // Free models occasionally ignore a JSON schema or return timestamps outside the requested
        // range. Give the same model one concise repair attempt before falling back to manual mode.
        if (normalizedClips.length < targetClips) {
          const retryPrompt = `${systemPrompt}\n\nRETRY REQUIREMENTS: The previous answer did not contain enough usable clips. Return exactly ${targetClips} clips. Keep every timestamp between 0 and ${mediaDurationSec > 0 ? mediaDurationSec.toFixed(2) : 'the end of the source'} seconds. Each continuous clip must have end_sec - start_sec between ${minClipDuration} and ${maxClipDuration} seconds. ${sampleSegmentsRule} Use the requested JSON schema and do not add commentary.`;
          try {
            const retryRes = await fetch(aiUrl, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'X-Title': 'Clipxton'
              },
              body: JSON.stringify({
                ...providerPayload,
                temperature: 0.2,
                messages: [
                  { role: 'system', content: 'Return only valid JSON matching the supplied schema. Satisfy every timestamp and duration constraint exactly.' },
                  { role: 'user', content: retryPrompt }
                ]
              })
            });
            if (retryRes.ok) {
              const retryData = await retryRes.json().catch(() => ({}));
              const retryText = retryData?.choices?.[0]?.message?.content || '';
              const retryClips = normalizeResponse(retryText);
              if (retryClips.length > 0) {
                const ranked = [...normalizedClips, ...retryClips]
                  .sort((a, b) => (b.score || 0) - (a.score || 0));
                const combined = [];
                for (const candidate of ranked) {
                  const candidateDuration = Math.max(1, candidate.end_ms - candidate.start_ms);
                  const duplicatesExisting = combined.some(existing => {
                    const overlapMs = Math.max(0, Math.min(candidate.end_ms, existing.end_ms) - Math.max(candidate.start_ms, existing.start_ms));
                    const shorterDuration = Math.max(1, Math.min(candidateDuration, existing.end_ms - existing.start_ms));
                    return overlapMs / shorterDuration >= 0.8;
                  });
                  if (!duplicatesExisting) combined.push(candidate);
                }
                if (combined.length > normalizedClips.length) {
                  providerData = retryData;
                  candidateText = retryText;
                  modelUsed = retryData?.model || modelUsed;
                  normalizedClips = combined;
                }
              }
            }
          } catch (_) {
            // Keep the first response's result if the repair request cannot be completed.
          }
          durationMs = Date.now() - startTime;
        }

        if (normalizedClips.length > targetClips) {
          normalizedClips = normalizedClips
            .sort((a, b) => (b.score || 0) - (a.score || 0))
            .slice(0, targetClips)
            .sort((a, b) => a.start_ms - b.start_ms);
        }

        if (normalizedClips.length !== targetClips) {
          await recordAiUsage(env, {
            licenseId: lic.id,
            deviceId: device_id,
            provider: aiProvider,
            model: modelUsed,
            promptChars: promptPayload.length,
            completionChars: candidateText.length,
            clipCount: normalizedClips.length,
            durationMs,
            status: 'error',
            errorCode: 'ERR_AI_CLIP_COUNT_MISMATCH',
            ip: clientIp
          });
          return jsonResponse({
            success: false,
            error: `OpenRouter's free model could not produce exactly ${targetClips} valid clips after an automatic retry (received ${normalizedClips.length}). Try another free model or use Manual AI Handoff.`
          }, 422);
        }

        await recordAiUsage(env, {
          licenseId: lic.id,
          deviceId: device_id,
          provider: aiProvider,
          model: modelUsed,
          promptChars: promptPayload.length,
          completionChars: candidateText.length,
          clipCount: normalizedClips.length,
          durationMs,
          status: 'success',
          errorCode: null,
          ip: clientIp
        });

        return jsonResponse({
          success: true,
          provider: aiProvider,
          model: modelUsed,
          clips: normalizedClips,
          usage: {
            clip_count: normalizedClips.length,
            duration_ms: durationMs
          }
        });
      }

      return jsonResponse({ error: 'Endpoint not found.' }, 404);

    } catch (err) {
      console.error('Unhandled Worker Exception:', err);
      return jsonResponse({ error: 'Internal Server Error: ' + err.message }, 500);
    }
  }
};

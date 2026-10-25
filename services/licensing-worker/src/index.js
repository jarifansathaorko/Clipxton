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

          const rawKey = generateLicenseKey(plan);
          const keyHash = await hashSha256(rawKey);
          const prefix = rawKey.slice(0, 16);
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
            now, expiresAt, JSON.stringify(DEFAULT_FEATURES), notes || null, now, now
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
          SELECT id, plan, duration_type, max_devices, status, issued_at, expires_at, features_json, customer_name
          FROM licenses WHERE license_key_hash = ?
        `).bind(keyHash).first();

        if (!lic) {
          return jsonResponse({ success: false, error: 'Invalid license key. Check typing or contact support.' }, 404);
        }

        if (lic.status === 'revoked') {
          return jsonResponse({ success: false, error: 'This license has been revoked.' }, 403);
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
          SELECT id, plan, max_devices, status, issued_at, expires_at, features_json, customer_name
          FROM licenses WHERE license_key_hash = ?
        `).bind(keyHash).first();

        if (!lic) {
          return jsonResponse({ success: false, status: 'invalid', error: 'License key not recognized.' }, 404);
        }

        if (lic.status === 'revoked') {
          return jsonResponse({ success: false, status: 'revoked', error: 'This license has been revoked.' }, 403);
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

      return jsonResponse({ error: 'Endpoint not found.' }, 404);

    } catch (err) {
      console.error('Unhandled Worker Exception:', err);
      return jsonResponse({ error: 'Internal Server Error: ' + err.message }, 500);
    }
  }
};

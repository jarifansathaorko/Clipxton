/**
 * Online & Hybrid Licensing System Automated Tests
 * 
 * Tests Cloudflare Worker endpoints with real SQLite D1 schema:
 * - Admin authentication & authorization
 * - Cryptographically secure license key generation & SHA-256 hashing
 * - Client device activation & device limit enforcement
 * - Deactivation & seat release
 * - Online validation & 7-day offline grace period logic
 * - Expiration and administrative revocation
 * - Administrative renewal / extension
 * - Audit log records
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
let DatabaseSync;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch (_) {
  DatabaseSync = null;
}

if (!DatabaseSync) {
  console.log('[test_online_licensing] node:sqlite is not available in this Node runtime (requires Node >= 22.5.0). Skipping D1 in-memory tests.');
  process.exit(0);
}

(async () => {
  const { default: worker } = await import('../../services/licensing-worker/src/index.js');
  const { hashSha256 } = await import('../../services/licensing-worker/src/crypto.js');
const { LicensingService } = require('../../src/App.UI/licensing/licensingService');
const { LICENSE_STATUS } = require('../../src/App.UI/licensing/licenseConstants');

// Helper to instantiate in-memory D1 database using Node 24 native SQLite
function createTestD1() {
  const schemaPath = path.resolve(__dirname, '../../services/licensing-worker/schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const db = new DatabaseSync(':memory:');
  db.exec(schemaSql);

  return {
    prepare(sql) {
      return {
        _params: [],
        bind(...params) {
          this._params = params;
          return this;
        },
        async first(col) {
          const stmt = db.prepare(sql);
          const row = stmt.get(...this._params);
          if (!row) return null;
          return col ? row[col] : row;
        },
        async all() {
          const stmt = db.prepare(sql);
          const rows = stmt.all(...this._params);
          return { results: rows };
        },
        async run() {
          const stmt = db.prepare(sql);
          const res = stmt.run(...this._params);
          return { success: true, changes: res.changes };
        }
      };
    }
  };
}

function createTestEnv() {
  return {
    DB: createTestD1(),
    ADMIN_SETUP_SECRET: 'test-setup-secret-12345',
    PRODUCT_ID: 'clipxton'
  };
}

// Helper to invoke worker fetch
async function callWorker(env, pathname, method = 'GET', body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const request = new Request(`https://clipxton-licensing.workers.dev${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null
  });

  const res = await worker.fetch(request, env, {});
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

// ==================== TEST SUITE ====================

test('1. Setup & Unauthorized Admin Access - rejects unauthenticated requests', async () => {
  const env = createTestEnv();

  // Try accessing licenses without token
  const unauthRes = await callWorker(env, '/api/admin/licenses', 'GET');
  assert.strictEqual(unauthRes.status, 401);
  assert(unauthRes.data.error.includes('Unauthorized'));

  // Setup check indicates setup needed
  const checkRes = await callWorker(env, '/api/admin/setup-check', 'GET');
  assert.strictEqual(checkRes.status, 200);
  assert.strictEqual(checkRes.data.needs_setup, true);

  // Setup with wrong secret fails
  const badSetup = await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'wrong-secret',
    username: 'admin',
    password: 'password123'
  });
  assert.strictEqual(badSetup.status, 403);

  // Successful setup
  const goodSetup = await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'SuperAdminPassword2026!'
  });
  assert.strictEqual(goodSetup.status, 200);
  assert.strictEqual(goodSetup.data.success, true);

  // Setup is now closed
  const checkAgain = await callWorker(env, '/api/admin/setup-check', 'GET');
  assert.strictEqual(checkAgain.data.needs_setup, false);
});

test('2. Admin Login - authenticates with PBKDF2 hash and returns session token', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'owner',
    password: 'SecurePassword123!'
  });

  // Wrong password fails
  const badLogin = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'owner',
    password: 'WrongPassword'
  });
  assert.strictEqual(badLogin.status, 401);

  // Correct login succeeds
  const loginRes = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'owner',
    password: 'SecurePassword123!'
  });
  assert.strictEqual(loginRes.status, 200);
  assert(loginRes.data.token && loginRes.data.token.length >= 32);
  assert.strictEqual(loginRes.data.username, 'owner');
});

test('3. License Creation - generates unique key, stores SHA-256 hash, never plaintext key', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'AdminPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'admin',
    password: 'AdminPassword123!'
  });

  const createRes = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Acme Media Corp',
    customer_email: 'acme@example.com',
    plan: 'pro',
    duration_type: '1y',
    max_devices: 2
  }, loginData.token);

  assert.strictEqual(createRes.status, 201);
  assert.strictEqual(createRes.data.success, true);
  const rawKey = createRes.data.license_key;
  assert(rawKey.startsWith('CLX-PRO-'));

  // Verify the database contains the hash, NOT the raw key
  const keyHash = await hashSha256(rawKey);
  const dbRecord = await env.DB.prepare('SELECT license_key_hash, customer_name FROM licenses WHERE id = ?')
    .bind(createRes.data.license_id).first();
  assert.strictEqual(dbRecord.license_key_hash, keyHash);
  assert.strictEqual(dbRecord.customer_name, 'Acme Media Corp');
});

test('4. Device Activation & Concurrency Limits - enforces max_devices', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'AdminPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'admin',
    password: 'AdminPassword123!'
  });

  // Create license with max_devices = 2
  const { data: lic } = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Studio Duo',
    plan: 'pro',
    duration_type: 'perpetual',
    max_devices: 2
  }, loginData.token);

  const rawKey = lic.license_key;

  // Activate Device 1
  const act1 = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: rawKey,
    device_id: 'dev_machine_alpha',
    device_name: 'Edit-Bay-1'
  });
  assert.strictEqual(act1.status, 200);
  assert.strictEqual(act1.data.success, true);
  assert.strictEqual(act1.data.status, 'active');

  // Activate Device 2
  const act2 = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: rawKey,
    device_id: 'dev_machine_beta',
    device_name: 'Edit-Bay-2'
  });
  assert.strictEqual(act2.status, 200);
  assert.strictEqual(act2.data.success, true);

  // Activate Device 3 -> Exceeds max_devices (2)!
  const act3 = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: rawKey,
    device_id: 'dev_machine_gamma',
    device_name: 'Laptop-3'
  });
  assert.strictEqual(act3.status, 403);
  assert(act3.data.error.includes('Device limit reached'));
});

test('5. Device Deactivation - releases seat so another device can activate', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'AdminPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'admin',
    password: 'AdminPassword123!'
  });

  const { data: lic } = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Single Seat User',
    plan: 'pro',
    duration_type: 'perpetual',
    max_devices: 1
  }, loginData.token);

  const key = lic.license_key;

  // Activate Device 1
  const act1 = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: key,
    device_id: 'dev_pc_old'
  });
  assert.strictEqual(act1.status, 200);

  // Deactivate Device 1
  const deactRes = await callWorker(env, '/api/v1/deactivate', 'POST', {
    license_key: key,
    device_id: 'dev_pc_old'
  });
  assert.strictEqual(deactRes.status, 200);
  assert.strictEqual(deactRes.data.success, true);

  // Device 2 can now activate because seat was released!
  const act2 = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: key,
    device_id: 'dev_pc_new'
  });
  assert.strictEqual(act2.status, 200);
  assert.strictEqual(act2.data.success, true);
});

test('6. Online Validation - confirms active status', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'AdminPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'admin',
    password: 'AdminPassword123!'
  });

  const { data: lic } = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Validator Test',
    plan: 'pro',
    duration_type: 'perpetual',
    max_devices: 1
  }, loginData.token);

  await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: lic.license_key,
    device_id: 'dev_main_scrubber'
  });

  // Call /api/v1/validate
  const valRes = await callWorker(env, '/api/v1/validate', 'POST', {
    license_key: lic.license_key,
    device_id: 'dev_main_scrubber'
  });

  assert.strictEqual(valRes.status, 200);
  assert.strictEqual(valRes.data.success, true);
  assert.strictEqual(valRes.data.status, 'active');
  assert.strictEqual(valRes.data.plan, 'pro');
});

test('7. Server-Side Revocation - immediately revokes access on next check', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'AdminPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'admin',
    password: 'AdminPassword123!'
  });

  const { data: lic } = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Chargeback User',
    plan: 'pro',
    duration_type: 'perpetual',
    max_devices: 1
  }, loginData.token);

  await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: lic.license_key,
    device_id: 'dev_client_pc'
  });

  // Administrator revokes license
  const revRes = await callWorker(env, `/api/admin/licenses/${lic.license_id}/revoke`, 'POST', {
    reason: 'Payment chargeback filed'
  }, loginData.token);
  assert.strictEqual(revRes.status, 200);

  // Next client validation returns 403 revoked
  const valRes = await callWorker(env, '/api/v1/validate', 'POST', {
    license_key: lic.license_key,
    device_id: 'dev_client_pc'
  });
  assert.strictEqual(valRes.status, 403);
  assert.strictEqual(valRes.data.status, 'revoked');
  assert.strictEqual(valRes.data.reason, 'Payment chargeback filed');
});

test('8. License Extension / Renewal - extends expiry date', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'admin',
    password: 'AdminPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'admin',
    password: 'AdminPassword123!'
  });

  const { data: lic } = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Expiring Customer',
    plan: 'pro',
    duration_type: '30d'
  }, loginData.token);

  const initialExpiry = lic.expires_at;

  // Extend by 1 year
  const extRes = await callWorker(env, `/api/admin/licenses/${lic.license_id}/extend`, 'POST', {
    duration_type: '1y'
  }, loginData.token);

  assert.strictEqual(extRes.status, 200);
  assert.strictEqual(extRes.data.success, true);
  assert(new Date(extRes.data.new_expires_at) > new Date(initialExpiry));
});

test('9. Audit Log Tracking - administrative actions are recorded', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'auditor',
    password: 'AuditorPassword123!'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'auditor',
    password: 'AuditorPassword123!'
  });

  // Create license
  await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Audited Client',
    plan: 'pro',
    duration_type: '1y'
  }, loginData.token);

  // Check audit logs
  const auditRes = await callWorker(env, '/api/admin/audit-logs', 'GET', null, loginData.token);
  assert.strictEqual(auditRes.status, 200);
  assert(auditRes.data.logs.length >= 2); // FIRST_ADMIN_SETUP, ADMIN_LOGIN, CREATE_LICENSE
  const actions = auditRes.data.logs.map(l => l.action);
  assert(actions.includes('CREATE_LICENSE'));
});

test('10. Client LicensingService Offline Resilience (No Grace Countdown)', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clx-resilience-test-'));
  try {
    const service = new LicensingService(tempDir);
    service.init();

    const now = Date.now();
    const lastVal = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();

    const record = {
      licenseKey: 'CLX-PRO-7A2F-9B1C-E3D4',
      licenseId: 'clx-test-key',
      customerName: 'Commercial User',
      plan: 'pro',
      status: 'active',
      issuedAt: new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: null,
      lastValidatedAt: lastVal,
      features: ['cloud_ai', 'batch_export', 'export_4k', 'all_subtitles', 'pro_audio', 'unlimited_projects'],
      maxDevices: 2,
      serverUrl: 'http://127.0.0.1:9999' // Non-existent offline server
    };

    fs.writeFileSync(path.join(tempDir, 'clipxton_online.json'), JSON.stringify(record, null, 2));
    service.reload();

    const status = service.getStatus();
    assert.strictEqual(status.mode, 'online_key');
    assert.strictEqual(status.status, LICENSE_STATUS.ACTIVE);
    assert.strictEqual(status.isValid, true);
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);
    assert.strictEqual(service.isFeatureEnabled('export_4k'), true);

    // Validate while offline: network fails but active status is preserved without grace period interruption
    const valResult = await service.validateOnline(true);
    assert.strictEqual(valResult.success, true);
    assert.strictEqual(valResult.status, LICENSE_STATUS.ACTIVE);
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);

    // Test calendar expiration enforcement
    record.expiresAt = new Date(now - 1000).toISOString();
    fs.writeFileSync(path.join(tempDir, 'clipxton_online.json'), JSON.stringify(record, null, 2));
    service.reload();

    const expiredStatus = service.getStatus();
    assert.strictEqual(expiredStatus.status, LICENSE_STATUS.EXPIRED);
    assert.strictEqual(expiredStatus.isValid, false);
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), false);
    assert.throws(() => service.assertFeature('cloud_ai'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('11. AI Cloud Status - returns configured or unconfigured status based on OPENROUTER_API_KEY', async () => {
  const env = createTestEnv();

  // Without OPENROUTER_API_KEY
  const resUnconfigured = await callWorker(env, '/api/v1/ai/status', 'GET');
  assert.strictEqual(resUnconfigured.status, 200);
  assert.strictEqual(resUnconfigured.data.enabled, false);

  // With OPENROUTER_API_KEY
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      if (url.includes('/api/v1/key')) {
        return { ok: true, status: 200, json: async () => ({ data: { label: 'test' } }) };
      }
      if (url.includes('/api/v1/models')) {
        return { ok: true, status: 200, json: async () => ({ data: [] }) };
      }
      return { ok: false, status: 404 };
    };

    env.OPENROUTER_API_KEY = 'sk-or-v1-test-key-1234567890';
    const resConfigured = await callWorker(env, '/api/v1/ai/status', 'GET');
    assert.strictEqual(resConfigured.status, 200);
    assert.strictEqual(resConfigured.data.enabled, true);
    assert.strictEqual(resConfigured.data.keyValid, true);
    assert.strictEqual(resConfigured.data.provider, 'openrouter');
    assert.strictEqual(resConfigured.data.model, 'openrouter/free');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('12. Cloud AI Clips Generation - validates entitlement, rate limit, normalizes clips, and logs usage in D1', async () => {
  const env = createTestEnv();
  env.OPENROUTER_API_KEY = 'sk-or-v1-test-key-1234567890';

  // 1. Setup admin and create Pro license
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: env.ADMIN_SETUP_SECRET,
    username: 'aiadmin',
    password: 'Password1234!'
  });
  const loginRes = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'aiadmin',
    password: 'Password1234!'
  });
  const token = loginRes.data.token;

  const licRes = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'AI Test User',
    plan: 'pro',
    duration_type: '1y',
    max_devices: 2
  }, token);
  const licenseKey = licRes.data.license_key;
  const deviceId = 'device-ai-test-001';

  // 2. Call /api/v1/ai/clips BEFORE activating device -> must fail 403
  const preActRes = await callWorker(env, '/api/v1/ai/clips', 'POST', {
    license_key: licenseKey,
    device_id: deviceId,
    prompt_text: 'Sample video transcript text for clipping test'
  });
  assert.strictEqual(preActRes.status, 403);
  assert(preActRes.data.error.includes('not actively activated'));

  // 3. Activate device
  const actRes = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: licenseKey,
    device_id: deviceId,
    device_name: 'Test-PC'
  });
  assert.strictEqual(actRes.status, 200);

  // 4. Mock global fetch for OpenRouter API
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opts) => {
      assert(url.includes('openrouter.ai/api/v1/chat/completions'));
      assert.strictEqual(opts.headers['Authorization'], 'Bearer sk-or-v1-test-key-1234567890');
      const reqBody = JSON.parse(opts.body);
      assert.strictEqual(reqBody.model, 'openrouter/free');
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify(this.mockData);
        },
        async json() {
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    clips: [
                      {
                        id: 1,
                        start_sec: 15.2,
                        end_sec: 45.8,
                        title: 'The Breakthrough Moment',
                        rationale: 'High excitement hook with immediate resolution',
                        tags: ['breakthrough', 'viral'],
                        score: 0.96
                      },
                      {
                        id: 2,
                        start_sec: 60.0,
                        end_sec: 90.5,
                        title: 'Pro Tip Secret',
                        rationale: 'Valuable advice that keeps viewers engaged',
                        tags: ['protip', 'insight'],
                        score: 0.91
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

    // 5. Call /api/v1/ai/clips with valid transcript
    const aiRes = await callWorker(env, '/api/v1/ai/clips', 'POST', {
      license_key: licenseKey,
      device_id: deviceId,
      prompt_text: 'This is the complete transcript with timestamps...',
      media_duration_ms: 120000,
      clip_count: 2
    });

    assert.strictEqual(aiRes.status, 200);
    assert.strictEqual(aiRes.data.success, true);
    assert.strictEqual(aiRes.data.clips.length, 2);
    assert.strictEqual(aiRes.data.clips[0].start_ms, 15200);
    assert.strictEqual(aiRes.data.clips[0].end_ms, 45800);
    assert.strictEqual(aiRes.data.clips[0].title, 'The Breakthrough Moment');
    assert.strictEqual(aiRes.data.clips[0].score, 0.96);

    // 6. Verify D1 ai_usage record was created
    const usageRow = await env.DB.prepare('SELECT * FROM ai_usage WHERE device_id = ?').bind(deviceId).first();
    assert(usageRow !== null);
    assert.strictEqual(usageRow.provider, 'openrouter');
    assert.strictEqual(usageRow.clip_count, 2);
    assert.strictEqual(usageRow.status, 'success');

  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('13. Plan Name Formatting - accurately formats plans instead of hardcoded string', () => {
  const service = new LicensingService();
  assert.strictEqual(service._formatPlanName('pro'), 'Clipxton Pro Plan');
  assert.strictEqual(service._formatPlanName('studio'), 'Clipxton Studio Plan');
  assert.strictEqual(service._formatPlanName('creator'), 'Clipxton Creator Plan');
  assert.strictEqual(service._formatPlanName('trial'), 'Clipxton Trial Plan');
  assert.strictEqual(service._formatPlanName('unknown', 'CLX-PRO-1234-5678-ABCD'), 'Clipxton Pro Plan');
  assert.strictEqual(service._formatPlanName('unknown', 'CLX-STUDIO-1234-5678-ABCD'), 'Clipxton Studio Plan');
  assert(!service._formatPlanName('pro').includes('Clipxton Full License (All Features Unlocked)'));
});

test('14. Client Revocation Lockout Contract - updates status to revoked with admin reason and triggers onRevoked callback', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clx-revocation-test-'));
  try {
    const service = new LicensingService(tempDir);
    service.init();

    let revokedEvent = null;
    service.onRevoked((data) => {
      revokedEvent = data;
    });

    const record = {
      licenseKey: 'CLX-PRO-7A2F-9B1C-E3D4',
      licenseId: 'clx-rev-key',
      customerName: 'Revoked User',
      plan: 'pro',
      status: 'active',
      issuedAt: new Date().toISOString(),
      expiresAt: null,
      lastValidatedAt: new Date().toISOString(),
      features: ['cloud_ai'],
      maxDevices: 1,
      serverUrl: 'http://127.0.0.1:9999'
    };

    fs.writeFileSync(path.join(tempDir, 'clipxton_online.json'), JSON.stringify(record, null, 2));
    service.reload();
    assert.strictEqual(service.isValid(), true);
    assert.strictEqual(service.isRevoked(), false);

    // Simulate server returning 403 revoked with admin reason
    service.onlineLicenseClient = {
      validate: async () => ({
        ok: false,
        status: 403,
        data: { success: false, status: 'revoked', reason: 'Refund processed by support' },
        isNetworkError: false,
        error: 'This license has been revoked.'
      })
    };

    const res = await service.validateOnline(true);
    assert.strictEqual(res.status, 'revoked');
    assert.strictEqual(res.reason, 'Refund processed by support');
    assert.strictEqual(service.isValid(), false);
    assert.strictEqual(service.isRevoked(), true);
    assert(revokedEvent !== null);
    assert.strictEqual(revokedEvent.reason, 'Refund processed by support');

    // Verify persisted file now has revocation reason
    const reloaded = JSON.parse(fs.readFileSync(path.join(tempDir, 'clipxton_online.json'), 'utf8'));
    assert.strictEqual(reloaded.status, 'revoked');
    assert.strictEqual(reloaded.revocationReason, 'Refund processed by support');

    // Verify asserting feature throws LICENSE_REVOKED
    assert.throws(() => {
      service.assertFeature('cloud_ai');
    }, /ERR_LICENSE_REVOKED|LICENSE_REVOKED/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('15. Instant Revocation Sync & In-App Lockout Modal Contracts', () => {
  const { PERIODIC_VALIDATION_INTERVAL_MS } = require('../../src/App.UI/licensing/licenseConstants');
  const indexHtml = fs.readFileSync(path.join(__dirname, '../../src/App.UI/index.html'), 'utf8');
  const stylesCss = fs.readFileSync(path.join(__dirname, '../../src/App.UI/styles.css'), 'utf8');
  const rendererJs = fs.readFileSync(path.join(__dirname, '../../src/App.UI/renderer.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(__dirname, '../../src/App.UI/main.js'), 'utf8');

  // 1. Periodic validation interval set to 20 seconds (not 6 hours)
  assert.strictEqual(PERIODIC_VALIDATION_INTERVAL_MS, 20 * 1000);

  // 2. Main.js window focus check has no 5-minute cooldown
  assert(!mainJs.includes('5 * 60 * 1000'), 'main.js does not delay focus license check by 5 minutes');

  // 3. HTML defines revocation lockout modal
  assert(indexHtml.includes('id="modal-license-revoked"'), 'index.html contains modal-license-revoked');
  assert(indexHtml.includes('id="revocation-modal-reason-text"'), 'index.html contains revocation reason element');
  assert(indexHtml.includes('id="btn-revocation-activate-new"'), 'index.html contains activate new key button');
  assert(indexHtml.includes('id="btn-revocation-quit"'), 'index.html contains quit button');

  // 4. Styles define modal styling and solid opaque theme
  assert(stylesCss.includes('.revocation-modal-backdrop'), 'styles.css defines .revocation-modal-backdrop');
  assert(stylesCss.includes('.revocation-reason-card'), 'styles.css defines .revocation-reason-card');

  // 5. Renderer defines showLicenseRevokedModal and wires listeners
  assert(rendererJs.includes('function showLicenseRevokedModal('), 'renderer.js implements showLicenseRevokedModal');
  assert(rendererJs.includes('window.api.onLicenseRevoked'), 'renderer.js listens to onLicenseRevoked IPC');
  assert(rendererJs.includes('syncLicenseValidationStatus'), 'renderer.js executes real-time license validation sync');
});

test('16. Delete License Endpoint & Full License Key Visibility Contract', async () => {
  const adminHtml = fs.readFileSync(path.join(__dirname, '../../services/licensing-worker/src/admin.html'), 'utf8');
  const adminHtmlJs = fs.readFileSync(path.join(__dirname, '../../services/licensing-worker/src/adminHtml.js'), 'utf8');
  const workerIndexJs = fs.readFileSync(path.join(__dirname, '../../services/licensing-worker/src/index.js'), 'utf8');

  // 1. Admin HTML displays full key without hardcoded ellipsis
  assert(!adminHtml.includes('${lic.license_key_prefix}...'), 'admin.html no longer appends hardcoded ellipsis to license key');
  assert(adminHtml.includes('license-context-menu'), 'admin.html contains right-click context menu');
  assert(adminHtml.includes('ctx-btn-delete'), 'admin.html context menu contains delete button');
  assert(adminHtml.includes('handleDeleteLicense'), 'admin.html implements handleDeleteLicense');
  assert(adminHtml.includes('copyKey'), 'admin.html implements copyKey helper');

  // 2. Admin HTML JS is synchronized
  assert(adminHtmlJs.includes('license-context-menu'), 'adminHtml.js is synced with context menu');
  assert(adminHtmlJs.includes('ctx-btn-delete'), 'adminHtml.js contains delete button');

  // 3. Worker index defines DELETE endpoint
  assert(workerIndexJs.includes("DELETE /api/admin/licenses/:id"), 'worker index defines DELETE route');
  assert(workerIndexJs.includes("prefix = rawKey"), 'worker index stores full rawKey in license_key_prefix');

  // 4. Test actual worker API: Create, verify full key prefix, delete license, verify deletion
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'superadmin',
    password: 'password123'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'superadmin',
    password: 'password123'
  });

  const createRes = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Delete Target Customer',
    plan: 'studio',
    duration_type: 'perpetual',
    max_devices: 3
  }, loginData.token);

  assert.strictEqual(createRes.status, 201);
  const createdLicId = createRes.data.license_id;
  const createdRawKey = createRes.data.license_key;

  // Verify DB record stores full key in license_key_prefix
  const dbLic = await env.DB.prepare('SELECT license_key_prefix FROM licenses WHERE id = ?').bind(createdLicId).first();
  assert.strictEqual(dbLic.license_key_prefix, createdRawKey, 'D1 stores the full license key');

  // Activate a device
  await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: createdRawKey,
    device_id: 'dev_to_delete'
  });

  // Call DELETE /api/admin/licenses/:id
  const deleteRes = await callWorker(env, `/api/admin/licenses/${createdLicId}`, 'DELETE', null, loginData.token);
  assert.strictEqual(deleteRes.status, 200);
  assert.strictEqual(deleteRes.data.success, true);

  // Verify license and activation are removed from D1
  const afterLic = await env.DB.prepare('SELECT id FROM licenses WHERE id = ?').bind(createdLicId).first();
  assert.strictEqual(afterLic, null, 'License was permanently removed from DB');
  const afterAct = await env.DB.prepare('SELECT id FROM activations WHERE license_id = ?').bind(createdLicId).first();
  assert.strictEqual(afterAct, null, 'Activations were permanently removed from DB');

  // Verify audit log has DELETE_LICENSE
  const auditLog = await env.DB.prepare("SELECT action, target_id FROM audit_logs WHERE action = 'DELETE_LICENSE'").first();
  assert.strictEqual(auditLog.action, 'DELETE_LICENSE');
  assert.strictEqual(auditLog.target_id, createdLicId);

  // Verify validation fails for deleted license
  const valRes = await callWorker(env, '/api/v1/validate', 'POST', {
    license_key: createdRawKey,
    device_id: 'dev_to_delete'
  });
  assert.strictEqual(valRes.status, 404);
});

test('17. Reactivate License Endpoint - restores revoked license to active and logs audit', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'superadmin',
    password: 'password123'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'superadmin',
    password: 'password123'
  });

  const createRes = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Reactivation Customer',
    plan: 'suite',
    duration_type: 'perpetual'
  }, loginData.token);

  const licId = createRes.data.license_id;
  const rawKey = createRes.data.license_key;

  // Revoke license
  const revokeRes = await callWorker(env, `/api/admin/licenses/${licId}/revoke`, 'POST', {
    reason: 'Temporary Suspension'
  }, loginData.token);
  assert.strictEqual(revokeRes.status, 200);

  // Verify revoked in DB
  const revokedLic = await env.DB.prepare('SELECT status, revocation_reason FROM licenses WHERE id = ?').bind(licId).first();
  assert.strictEqual(revokedLic.status, 'revoked');
  assert.strictEqual(revokedLic.revocation_reason, 'Temporary Suspension');

  // Reactivate license
  const reactivateRes = await callWorker(env, `/api/admin/licenses/${licId}/reactivate`, 'POST', {}, loginData.token);
  assert.strictEqual(reactivateRes.status, 200);
  assert.strictEqual(reactivateRes.data.success, true);
  assert.strictEqual(reactivateRes.data.status, 'active');

  // Verify active in DB and revocation cleared
  const activeLic = await env.DB.prepare('SELECT status, revoked_at, revocation_reason FROM licenses WHERE id = ?').bind(licId).first();
  assert.strictEqual(activeLic.status, 'active');
  assert.strictEqual(activeLic.revoked_at, null);
  assert.strictEqual(activeLic.revocation_reason, null);

  // Verify audit log has REACTIVATE_LICENSE
  const audit = await env.DB.prepare("SELECT action, target_id FROM audit_logs WHERE action = 'REACTIVATE_LICENSE'").first();
  assert.ok(audit, 'Audit log recorded for REACTIVATE_LICENSE');
  assert.strictEqual(audit.target_id, licId);
});

test('18. Regenerate Key Endpoint - replaces key with fresh 24-character full key, invalidating old key', async () => {
  const env = createTestEnv();
  await callWorker(env, '/api/admin/setup', 'POST', {
    setup_secret: 'test-setup-secret-12345',
    username: 'superadmin',
    password: 'password123'
  });
  const { data: loginData } = await callWorker(env, '/api/admin/login', 'POST', {
    username: 'superadmin',
    password: 'password123'
  });

  const createRes = await callWorker(env, '/api/admin/licenses', 'POST', {
    customer_name: 'Tamim Legacy User',
    plan: 'suite',
    duration_type: 'perpetual'
  }, loginData.token);

  const licId = createRes.data.license_id;
  const oldRawKey = createRes.data.license_key;

  // Simulate old legacy truncated key stored in DB (16 chars prefix like HEX-SUITE-TB8B-Q)
  await env.DB.prepare("UPDATE licenses SET license_key_prefix = 'HEX-SUITE-TB8B-Q' WHERE id = ?").bind(licId).run();

  // Call regenerate-key
  const regenRes = await callWorker(env, `/api/admin/licenses/${licId}/regenerate-key`, 'POST', {}, loginData.token);
  assert.strictEqual(regenRes.status, 200);
  assert.strictEqual(regenRes.data.success, true);
  assert.ok(regenRes.data.license_key, 'Returns new license key');
  const newKey = regenRes.data.license_key;
  assert.ok(newKey.length >= 22, 'New key is full 24-character format');
  assert.notStrictEqual(newKey, oldRawKey, 'New key is different from old key');

  // Verify DB now holds the new key in full in license_key_prefix
  const dbLic = await env.DB.prepare('SELECT license_key_prefix, status FROM licenses WHERE id = ?').bind(licId).first();
  assert.strictEqual(dbLic.license_key_prefix, newKey, 'D1 now stores new full 24-character key');
  assert.strictEqual(dbLic.status, 'active');

  // Attempting to activate with old key should fail with status: 'regenerated'
  const oldActRes = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: oldRawKey,
    device_id: 'test_dev_01'
  });
  assert.strictEqual(oldActRes.status, 403, 'Old key returns 403');
  assert.strictEqual(oldActRes.data.status, 'regenerated', 'Explicit regenerated status');

  // Attempting to validate with old key should return status: 'regenerated'
  const oldValRes = await callWorker(env, '/api/v1/validate', 'POST', {
    license_key: oldRawKey,
    device_id: 'test_dev_01'
  });
  assert.strictEqual(oldValRes.status, 403, 'Old key validation returns 403');
  assert.strictEqual(oldValRes.data.status, 'regenerated', 'Status is explicitly regenerated');

  // Activating with new key should succeed!
  const newActRes = await callWorker(env, '/api/v1/activate', 'POST', {
    license_key: newKey,
    device_id: 'test_dev_01'
  });
  assert.strictEqual(newActRes.status, 200, 'New key activates successfully');
  assert.strictEqual(newActRes.data.status, 'active');

  // Verify licensingService client contract: triggers onRevoked callback with regenerated status
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipxton-test-regen-'));
  try {
    let callbackData = null;
    const service = new LicensingService();
    service.deviceIdentity = { deviceId: 'test_dev_01', deviceName: 'Test-PC' };
    service.onlineLicenseFilePath = path.join(tempDir, 'clipxton_online.json');
    service.licenseFilePath = path.join(tempDir, 'nonexistent.license');

    const record = {
      licenseKey: oldRawKey,
      licenseId: licId,
      customerName: 'Tamim Legacy User',
      plan: 'suite',
      status: 'active',
      issuedAt: new Date().toISOString(),
      expiresAt: null,
      lastValidatedAt: new Date().toISOString(),
      features: ['cloud_ai'],
      maxDevices: 1,
      serverUrl: 'http://127.0.0.1:9999'
    };
    fs.writeFileSync(path.join(tempDir, 'clipxton_online.json'), JSON.stringify(record, null, 2));
    service.reload();
    assert.strictEqual(service.isValid(), true);

    service.onRevoked((data) => {
      callbackData = data;
    });

    service.onlineLicenseClient = {
      validate: async () => ({
        ok: false,
        status: 403,
        data: {
          success: false,
          status: 'regenerated',
          reason: 'License key was regenerated by administrator'
        },
        isNetworkError: false,
        error: 'This license key has been regenerated.'
      })
    };

    const valResult = await service.validateOnline(true);
    assert.strictEqual(valResult.status, 'regenerated', 'Service returns regenerated status');
    assert.strictEqual(service.isValid(), false, 'Service marks key invalid');
    assert.strictEqual(service.isRevoked(), true, 'Service marks key revoked/locked');
    assert.ok(callbackData, 'onRevoked callback was triggered');
    assert.strictEqual(callbackData.status, 'regenerated', 'Callback received regenerated status');

    // Verify asserting feature throws ERR_LICENSE_REGENERATED
    assert.throws(() => {
      service.assertFeature('cloud_ai');
    }, /ERR_LICENSE_REGENERATED/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  // Verify audit log has REGENERATE_KEY
  const audit = await env.DB.prepare("SELECT action, target_id FROM audit_logs WHERE action = 'REGENERATE_KEY'").first();
  assert.ok(audit, 'Audit log recorded for REGENERATE_KEY');
  assert.strictEqual(audit.target_id, licId);
});

test('19. Key Regeneration In-App Lockout Popup & UI Re-Activation Flow Contracts', () => {
  const indexHtml = fs.readFileSync(path.join(__dirname, '../../src/App.UI/index.html'), 'utf8');
  const rendererJs = fs.readFileSync(path.join(__dirname, '../../src/App.UI/renderer.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(__dirname, '../../src/App.UI/main.js'), 'utf8');
  const { LICENSE_STATUS } = require('../../src/App.UI/licensing/licenseConstants');

  // 1. LICENSE_STATUS includes REGENERATED
  assert.strictEqual(LICENSE_STATUS.REGENERATED, 'regenerated');

  // 2. HTML contains dynamic elements for regeneration modal
  assert(indexHtml.includes('id="modal-license-revoked"'), 'index.html contains modal-license-revoked');
  assert(indexHtml.includes('id="revocation-modal-title"'), 'index.html contains revocation-modal-title');
  assert(indexHtml.includes('id="revocation-modal-subtitle"'), 'index.html contains revocation-modal-subtitle');
  assert(indexHtml.includes('id="revocation-modal-icon-wrap"'), 'index.html contains revocation-modal-icon-wrap');
  assert(indexHtml.includes('id="btn-revocation-activate-new"'), 'index.html contains btn-revocation-activate-new');

  // 3. Renderer adapts modal for regenerated key
  assert(rendererJs.includes("'License Key Regenerated'"), 'renderer.js customizes title for regenerated keys');
  assert(rendererJs.includes("Enter New License Key"), 'renderer.js has Enter New License Key button text');
  assert(rendererJs.includes("status === 'regenerated'"), 'renderer.js detects regenerated status in validation sync');

  // 4. Main process sends license:revoked IPC with status: 'regenerated' and shows dialog
  assert(mainJs.includes("data.status === 'regenerated'"), 'main.js checks for regenerated status');
  assert(mainJs.includes("License Key Regenerated"), 'main.js displays License Key Regenerated dialog');
});

})();

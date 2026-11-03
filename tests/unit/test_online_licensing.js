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

test('11. AI Cloud Status - returns configured or unconfigured status based on GEMINI_API_KEY', async () => {
  const env = createTestEnv();

  // Without GEMINI_API_KEY
  const resUnconfigured = await callWorker(env, '/api/v1/ai/status', 'GET');
  assert.strictEqual(resUnconfigured.status, 200);
  assert.strictEqual(resUnconfigured.data.enabled, false);

  // With GEMINI_API_KEY
  env.GEMINI_API_KEY = 'ai-secret-gemini-test-key-12345';
  const resConfigured = await callWorker(env, '/api/v1/ai/status', 'GET');
  assert.strictEqual(resConfigured.status, 200);
  assert.strictEqual(resConfigured.data.enabled, true);
  assert.strictEqual(resConfigured.data.provider, 'gemini');
  assert.deepStrictEqual(resConfigured.data.entitled_plans, ['pro', 'studio', 'creator', 'trial']);
});

test('12. Cloud AI Clips Generation - validates entitlement, rate limit, normalizes clips, and logs usage in D1', async () => {
  const env = createTestEnv();
  env.GEMINI_API_KEY = 'ai-secret-gemini-test-key-12345';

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

  // 4. Mock global fetch for Gemini API
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opts) => {
      assert(url.includes('generativelanguage.googleapis.com'));
      assert(url.includes('gemini-1.5-flash'));
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify(this.mockData);
        },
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
                  ]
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
      clip_count: 5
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
    assert.strictEqual(usageRow.provider, 'gemini');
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

})();

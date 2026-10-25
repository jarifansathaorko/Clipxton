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
const { DatabaseSync } = require('node:sqlite');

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

test('6. Online Validation & 7-Day Grace Window calculation', async () => {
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
  assert(valRes.data.grace_period_until);

  // Ensure grace period is approximately 7 days from now
  const graceDate = new Date(valRes.data.grace_period_until);
  const diffDays = (graceDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  assert(diffDays >= 6.9 && diffDays <= 7.1);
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

test('10. Client LicensingService Offline Grace Period Behavior', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clx-grace-test-'));
  try {
    const service = new LicensingService(tempDir);
    service.init();

    // Manually create an active online license with gracePeriodUntil = 5 days from now
    const now = Date.now();
    const graceUntil = new Date(now + 5 * 24 * 60 * 60 * 1000).toISOString();
    const lastVal = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(); // 2 days ago

    const record = {
      licenseKey: 'CLX-PRO-7A2F-9B1C-E3D4',
      licenseId: 'clx-test-grace',
      customerName: 'Grace Tester',
      plan: 'pro',
      status: 'active',
      issuedAt: new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: null,
      lastValidatedAt: lastVal,
      gracePeriodUntil: graceUntil,
      features: ['cloud_ai', 'batch_export', 'export_4k'],
      maxDevices: 2,
      serverUrl: 'http://127.0.0.1:9999' // Non-existent offline server
    };

    fs.writeFileSync(path.join(tempDir, 'clipxton_online.json'), JSON.stringify(record, null, 2));
    service.reload();

    const status = service.getStatus();
    assert.strictEqual(status.mode, 'online_key');
    assert.strictEqual(status.status, LICENSE_STATUS.GRACE_PERIOD);
    assert.strictEqual(status.isValid, true); // Still valid under grace period!
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);

    // Validate while offline: network fails but grace period keeps features unlocked!
    const valResult = await service.validateOnline(true);
    assert.strictEqual(valResult.success, true);
    assert.strictEqual(valResult.status, LICENSE_STATUS.GRACE_PERIOD);
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);

    // Now simulate grace period having EXPIRED (gracePeriodUntil in past)
    record.gracePeriodUntil = new Date(now - 1000).toISOString();
    fs.writeFileSync(path.join(tempDir, 'clipxton_online.json'), JSON.stringify(record, null, 2));
    service.reload();

    const expiredStatus = service.getStatus();
    assert.strictEqual(expiredStatus.status, LICENSE_STATUS.GRACE_EXPIRED);
    assert.strictEqual(expiredStatus.isValid, false);
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), false); // Locked after grace period expires!
    assert.throws(() => service.assertFeature('cloud_ai'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
})();

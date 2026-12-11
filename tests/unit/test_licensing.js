/**
 * Offline Licensing System Unit Tests
 * 
 * Verifies cryptographic integrity, tamper detection, expiration logic,
 * schema enforcement, and licensing service lifecycle.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const {
  PRODUCT_ID,
  SCHEMA_VERSION,
  EMBEDDED_PUBLIC_KEY_PEM,
  LICENSE_STATUS,
  LICENSE_PLANS,
  DEFAULT_FREE_FEATURES,
  OPEN_SOURCE_FEATURES
} = require('../../src/App.UI/licensing/licenseConstants');

const {
  canonicalizeJson,
  verifyLicense
} = require('../../src/App.UI/licensing/licenseVerifier');

const {
  LicensingService
} = require('../../src/App.UI/licensing/licensingService');

// Read developer private key for generating test signatures
const devPrivateKeyPath = path.resolve(__dirname, '../../keys/ed25519_private.pem');
let devPrivateKey;
if (fs.existsSync(devPrivateKeyPath)) {
  devPrivateKey = crypto.createPrivateKey(fs.readFileSync(devPrivateKeyPath, 'utf8'));
} else {
  // Fallback: generate ephemeral keypair if file is absent in an isolated test environment
  const generated = crypto.generateKeyPairSync('ed25519');
  devPrivateKey = generated.privateKey;
}

// Helper to sign a test payload
function createSignedLicense(payload, privateKey = devPrivateKey) {
  const canonical = canonicalizeJson(payload);
  const sig = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey);
  return {
    payload: JSON.parse(JSON.stringify(payload)),
    signature: sig.toString('base64')
  };
}

// Base valid payload fixture
function createBasePayload(overrides = {}) {
  return {
    version: SCHEMA_VERSION,
    productId: PRODUCT_ID,
    licenseId: 'clx-test-' + crypto.randomUUID(),
    licensee: {
      name: 'Test Customer',
      email: 'test@example.com'
    },
    plan: 'pro',
    type: 'perpetual',
    issuedAt: new Date().toISOString(),
    expiresAt: null,
    features: ['cloud_ai', 'batch_export', 'export_4k', 'all_subtitles', 'pro_audio'],
    metadata: { order: 'TEST-123' },
    ...overrides
  };
}

// ==================== TEST SUITE ====================

test('1. Valid Perpetual License - passes verification with ACTIVE status', () => {
  const payload = createBasePayload();
  const licenseObj = createSignedLicense(payload);

  const result = verifyLicense(licenseObj);

  assert.strictEqual(result.valid, true);
  assert.strictEqual(result.status, LICENSE_STATUS.ACTIVE);
  assert.strictEqual(result.isPerpetual, true);
  assert.strictEqual(result.daysRemaining, null);
  assert.strictEqual(result.error, null);
  assert.strictEqual(result.payload.productId, PRODUCT_ID);
  assert.strictEqual(result.payload.plan, 'pro');
  assert.deepStrictEqual(result.payload.features, payload.features);
});

test('2. Valid Time-Limited Trial License - passes with correct days remaining', () => {
  const futureExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const payload = createBasePayload({
    plan: 'trial',
    type: 'trial',
    expiresAt: futureExpiry
  });
  const licenseObj = createSignedLicense(payload);

  const result = verifyLicense(licenseObj);

  assert.strictEqual(result.valid, true);
  assert.strictEqual(result.status, LICENSE_STATUS.ACTIVE);
  assert.strictEqual(result.isPerpetual, false);
  assert(result.daysRemaining >= 13 && result.daysRemaining <= 14);
  assert.strictEqual(result.error, null);
});

test('3. Tampered Payload - detected when an attacker alters permitted features', () => {
  const payload = createBasePayload({
    features: ['basic_feature']
  });
  const licenseObj = createSignedLicense(payload);

  // Attacker modifies payload after signature creation
  licenseObj.payload.features.push('unauthorized_admin_feature');

  const result = verifyLicense(licenseObj);

  assert.strictEqual(result.valid, false);
  assert.strictEqual(result.status, LICENSE_STATUS.INVALID);
  assert(result.error.includes('signature verification failed') || result.error.includes('tampered'));
});

test('4. Tampered Signature - corrupted base64 or invalid cryptographic bytes', () => {
  const payload = createBasePayload();
  const licenseObj = createSignedLicense(payload);

  // Corrupt a byte in the signature
  const rawBytes = Buffer.from(licenseObj.signature, 'base64');
  rawBytes[10] ^= 0xFF;
  licenseObj.signature = rawBytes.toString('base64');

  const result = verifyLicense(licenseObj);

  assert.strictEqual(result.valid, false);
  assert.strictEqual(result.status, LICENSE_STATUS.INVALID);
  assert(result.error.includes('signature verification failed'));
});

test('5. Wrong Product ID - rejects license issued for a different application', () => {
  const payload = createBasePayload({
    productId: 'other-video-editor'
  });
  const licenseObj = createSignedLicense(payload);

  const result = verifyLicense(licenseObj);

  assert.strictEqual(result.valid, false);
  assert.strictEqual(result.status, LICENSE_STATUS.INVALID);
  assert(result.error.includes('Product ID mismatch'));
});

test('6. Expired License - valid signature but expiry date is in the past', () => {
  const pastExpiry = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(); // 1 day ago
  const payload = createBasePayload({
    plan: 'trial',
    type: 'trial',
    expiresAt: pastExpiry
  });
  const licenseObj = createSignedLicense(payload);

  const result = verifyLicense(licenseObj);

  assert.strictEqual(result.valid, false);
  assert.strictEqual(result.status, LICENSE_STATUS.EXPIRED);
  assert(result.error.includes('License expired'));
  assert.strictEqual(result.daysRemaining, 0);
  assert.strictEqual(result.isPerpetual, false);
});

test('7. Malformed Files - invalid JSON syntax, empty, or truncated content', () => {
  // Empty content
  const emptyRes = verifyLicense('');
  assert.strictEqual(emptyRes.valid, false);
  assert.strictEqual(emptyRes.status, LICENSE_STATUS.INVALID);

  // Non-JSON arbitrary garbage
  const garbageRes = verifyLicense('--- NOT A LICENSE FILE ---');
  assert.strictEqual(garbageRes.valid, false);
  assert.strictEqual(garbageRes.status, LICENSE_STATUS.INVALID);
  assert(garbageRes.error.includes('Invalid JSON syntax'));

  // Truncated JSON
  const truncatedRes = verifyLicense('{"payload": {"productId": "clipxton"');
  assert.strictEqual(truncatedRes.valid, false);
  assert.strictEqual(truncatedRes.status, LICENSE_STATUS.INVALID);

  // Missing envelope properties
  const noSigRes = verifyLicense(JSON.stringify({ payload: {} }));
  assert.strictEqual(noSigRes.valid, false);
  assert(noSigRes.error.includes("missing or invalid 'signature'"));

  const noPayloadRes = verifyLicense(JSON.stringify({ signature: 'abc' }));
  assert.strictEqual(noPayloadRes.valid, false);
  assert(noPayloadRes.error.includes("missing or invalid 'payload'"));
});

test('8. Missing Required Payload Fields - missing licenseId, plan, or features', () => {
  // Missing licenseId
  const noIdPayload = createBasePayload({ licenseId: '' });
  const noIdObj = createSignedLicense(noIdPayload);
  const noIdRes = verifyLicense(noIdObj);
  assert.strictEqual(noIdRes.valid, false);
  assert(noIdRes.error.includes("missing required 'licenseId'"));

  // Missing plan
  const noPlanPayload = createBasePayload({ plan: '' });
  const noPlanObj = createSignedLicense(noPlanPayload);
  const noPlanRes = verifyLicense(noPlanObj);
  assert.strictEqual(noPlanRes.valid, false);
  assert(noPlanRes.error.includes("missing required 'plan'"));

  // Features not an array
  const invalidFeaturesPayload = createBasePayload({ features: 'all' });
  const invalidFeaturesObj = createSignedLicense(invalidFeaturesPayload);
  const invalidFeaturesRes = verifyLicense(invalidFeaturesObj);
  assert.strictEqual(invalidFeaturesRes.valid, false);
  assert(invalidFeaturesRes.error.includes("'features' must be an array"));
});

test('9. Unsupported Schema Version - rejects future or obsolete schemas', () => {
  const futureSchemaPayload = createBasePayload({ version: 999 });
  const obj = createSignedLicense(futureSchemaPayload);
  const res = verifyLicense(obj);

  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.status, LICENSE_STATUS.INVALID);
  assert(res.error.includes('Unsupported license schema version'));
});

test('10. Future Clock Skew - rejects issue dates far in the future', () => {
  const futureIssueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 days ahead
  const futurePayload = createBasePayload({ issuedAt: futureIssueDate });
  const obj = createSignedLicense(futurePayload);
  const res = verifyLicense(obj);

  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.status, LICENSE_STATUS.INVALID);
  assert(res.error.includes('issue date is in the future'));
});

test('11. LicensingService Lifecycle - import, state transitions, and deactivation', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipxton-lic-test-'));
  try {
    const service = new LicensingService(tempDir);
    const initialStatus = service.init();

    // Initial state: Open Source Edition (GPL-3.0) — all local & BYOK features unlocked by default
    assert.strictEqual(initialStatus.isValid, true);
    assert.strictEqual(initialStatus.mode, 'open_source');
    assert.strictEqual(initialStatus.status, LICENSE_STATUS.ACTIVE);
    assert.strictEqual(initialStatus.plan, LICENSE_PLANS.OPEN_SOURCE);
    assert.deepStrictEqual(initialStatus.features, [...OPEN_SOURCE_FEATURES]);

    // All local & BYOK features unlocked out of the box without any license key
    assert.strictEqual(service.isFeatureEnabled('single_export'), true);
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);
    assert.strictEqual(service.isFeatureEnabled('export_4k'), true);
    assert.doesNotThrow(() => service.assertFeature('cloud_ai'));
    assert.doesNotThrow(() => service.assertFeature('export_4k'));

    // Import valid Pro license
    const proPayload = createBasePayload({
      features: ['cloud_ai', 'batch_export', 'export_4k']
    });
    const signedLicense = createSignedLicense(proPayload);
    const importResult = service.importLicense(JSON.stringify(signedLicense));

    assert.strictEqual(importResult.success, true);
    assert.strictEqual(importResult.status, LICENSE_STATUS.ACTIVE);
    assert.strictEqual(importResult.license.isValid, true);
    assert.strictEqual(importResult.license.plan, 'pro');

    // Feature gating after activation
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);
    assert.strictEqual(service.isFeatureEnabled('batch_export'), true);
    assert.doesNotThrow(() => service.assertFeature('cloud_ai'));

    // Persistent storage check: license file exists in tempDir
    const persistedPath = path.join(tempDir, 'clipxton.license');
    assert(fs.existsSync(persistedPath), 'License file must be saved in storageDir');

    // Reloading a new instance from disk preserves active state
    const restartedService = new LicensingService(tempDir);
    const restartedStatus = restartedService.init();
    assert.strictEqual(restartedStatus.isValid, true);
    assert.strictEqual(restartedStatus.status, LICENSE_STATUS.ACTIVE);
    assert.strictEqual(restartedStatus.licenseId, proPayload.licenseId);

    // Deactivation removes optional license file and reverts to Open Source Edition (all local features unlocked)
    const deactResult = service.deactivateLicense();
    assert.strictEqual(deactResult.success, true);
    assert.strictEqual(deactResult.status, LICENSE_STATUS.ACTIVE);
    assert.strictEqual(deactResult.license.mode, 'open_source');
    assert(!fs.existsSync(persistedPath), 'License file must be unlinked after deactivation');

    // After deactivation, local & BYOK features remain unlocked under Open Source Edition
    assert.strictEqual(service.isFeatureEnabled('cloud_ai'), true);
    assert.doesNotThrow(() => service.assertFeature('cloud_ai'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('12. Deterministic Canonicalization - ensures identical signatures regardless of key order', () => {
  const obj1 = { z: 1, a: 2, m: { y: 'test', b: 'nested' } };
  const obj2 = { a: 2, m: { b: 'nested', y: 'test' }, z: 1 };

  const canonical1 = canonicalizeJson(obj1);
  const canonical2 = canonicalizeJson(obj2);

  assert.strictEqual(canonical1, canonical2);
  assert.strictEqual(canonical1, '{"a":2,"m":{"b":"nested","y":"test"},"z":1}');
});

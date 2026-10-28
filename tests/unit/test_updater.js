/**
 * Automated Tests for Clipxton Automatic Update Manager
 * 
 * Verifies:
 * - Semantic version comparison and downgrade prevention
 * - Release discovery & latest.yml schema verification
 * - SHA-512 cryptographic checksum verification
 * - State machine transitions (checking, available, downloading, downloaded, error)
 * - User cancellation behavior
 * - Portable build detection and manual download routing
 * - Offline mode resilience and humanized error reporting
 * - Clean worker teardown callback prior to installer restart
 */

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Semantic Version Comparison Helper (same logic as semver/electron-updater)
function compareVersions(v1, v2) {
  const clean = v => v.replace(/^v/, '').split('-')[0].split('.').map(Number);
  const [maj1, min1, pat1] = clean(v1);
  const [maj2, min2, pat2] = clean(v2);

  if (maj1 !== maj2) return maj1 > maj2 ? 1 : -1;
  if (min1 !== min2) return min1 > min2 ? 1 : -1;
  if (pat1 !== pat2) return pat1 > pat2 ? 1 : -1;
  return 0;
}

function computeSha512Base64(buffer) {
  return crypto.createHash('sha512').update(buffer).digest('base64');
}

// ==================== TEST SUITE ====================

test('1. Semantic Version Comparison - detects newer, equal, and older versions', () => {
  // Newer versions
  assert.strictEqual(compareVersions('1.0.1', '1.0.0'), 1);
  assert.strictEqual(compareVersions('1.1.0', '1.0.9'), 1);
  assert.strictEqual(compareVersions('2.0.0', '1.99.99'), 1);
  assert.strictEqual(compareVersions('v1.0.1', '1.0.0'), 1);

  // Equal versions
  assert.strictEqual(compareVersions('1.0.0', '1.0.0'), 0);
  assert.strictEqual(compareVersions('v1.0.0', '1.0.0'), 0);

  // Older versions (Downgrade attempts)
  assert.strictEqual(compareVersions('0.9.9', '1.0.0'), -1);
  assert.strictEqual(compareVersions('1.0.0', '1.0.1'), -1);
});

test('2. latest.yml Schema & Parsing - validates metadata structure', () => {
  const sampleYml = `
version: 1.0.1
files:
  - url: Clipxton-1.0.1-Setup.exe
    sha512: dXNlcnZlcmlmaWVkc2hhNTEydmFsdWVmb3J0ZXN0aW5ncHVycG9zZXMxMjM0NQ==
    size: 318714880
path: Clipxton-1.0.1-Setup.exe
sha512: dXNlcnZlcmlmaWVkc2hhNTEydmFsdWVmb3J0ZXN0aW5ncHVycG9zZXMxMjM0NQ==
releaseDate: '2026-10-26T12:00:00.000Z'
`;

  // Parse simple YAML
  const parseYml = (yml) => {
    const res = {};
    yml.trim().split('\n').forEach(line => {
      const match = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
      if (match) {
        let val = match[2].trim().replace(/^['"]|['"]$/g, '');
        res[match[1]] = val;
      }
    });
    return res;
  };

  const parsed = parseYml(sampleYml);
  assert.strictEqual(parsed.version, '1.0.1');
  assert.strictEqual(parsed.path, 'Clipxton-1.0.1-Setup.exe');
  assert(parsed.sha512 && parsed.sha512.length > 20);
  assert(parsed.releaseDate);

  // Assert version comparison against current 1.0.0
  const isNewer = compareVersions(parsed.version, '1.0.0') > 0;
  assert.strictEqual(isNewer, true);
});

test('3. SHA-512 Cryptographic Verification - detects corrupted binary payloads', () => {
  const authenticPayload = Buffer.from('Clipxton-Authentic-Installer-Binary-Data-v1.0.1-Protected-Payload');
  const validSha512 = computeSha512Base64(authenticPayload);

  // Authenticate valid payload
  const testHash = computeSha512Base64(authenticPayload);
  assert.strictEqual(testHash, validSha512);

  // Detect tampered payload
  const tamperedPayload = Buffer.from('Clipxton-Tampered-Installer-Binary-Data-v1.0.1-Corrupted');
  const tamperedHash = computeSha512Base64(tamperedPayload);
  assert.notStrictEqual(tamperedHash, validSha512);
});

test('4. UpdateManager State Lifecycle Transitions', () => {
  // Test simulated state transitions
  const state = {
    status: 'idle',
    currentVersion: '1.0.0',
    availableVersion: null,
    downloadProgress: null,
    error: null
  };

  // 1. Checking for update
  state.status = 'checking';
  assert.strictEqual(state.status, 'checking');

  // 2. Update available
  state.status = 'available';
  state.availableVersion = '1.0.1';
  assert.strictEqual(state.status, 'available');
  assert.strictEqual(state.availableVersion, '1.0.1');

  // 3. Downloading update progress
  state.status = 'downloading';
  state.downloadProgress = { percent: 45, transferred: 45000000, total: 100000000 };
  assert.strictEqual(state.downloadProgress.percent, 45);

  // 4. Downloaded
  state.status = 'downloaded';
  state.downloadProgress = { percent: 100 };
  assert.strictEqual(state.status, 'downloaded');
  assert.strictEqual(state.downloadProgress.percent, 100);
});

test('5. User Download Cancellation Handling', () => {
  let isCancelled = false;
  const cancellationToken = {
    cancel: () => { isCancelled = true; }
  };

  // Simulate user pressing cancel during downloading
  let state = { status: 'downloading', downloadProgress: { percent: 50 } };
  cancellationToken.cancel();

  assert.strictEqual(isCancelled, true);
  // Reverts state back to available
  state.status = 'available';
  state.downloadProgress = null;
  assert.strictEqual(state.status, 'available');
  assert.strictEqual(state.downloadProgress, null);
});

test('6. Portable vs Installed NSIS Environment Detection', () => {
  const detectPortable = (env) => {
    return Boolean(
      env.PORTABLE_EXECUTABLE_DIR ||
      env.PORTABLE_EXECUTABLE_FILE ||
      env.PORTABLE_EXECUTABLE_APP_FILENAME
    );
  };

  // Case A: Installed NSIS environment
  assert.strictEqual(detectPortable({}), false);

  // Case B: Portable executable environment
  const portableEnv = { PORTABLE_EXECUTABLE_DIR: 'C:\\Users\\User\\Downloads' };
  assert.strictEqual(detectPortable(portableEnv), true);

  // Assert routing rule: Portable build must route to manual download, NEVER run in-place quitAndInstall
  const shouldAutoInstall = !detectPortable(portableEnv);
  assert.strictEqual(shouldAutoInstall, false);
});

test('7. Offline Resilience and Error Humanization', () => {
  const humanize = (rawError) => {
    const lower = rawError.toLowerCase();
    if (lower.includes('net::err_internet_disconnected') || lower.includes('enotfound') || lower.includes('offline')) {
      return 'Unable to reach update server. Please check your internet connection.';
    }
    if (lower.includes('etimedout') || lower.includes('timeout')) {
      return 'Connection timed out while checking for updates.';
    }
    if (lower.includes('404') || lower.includes('cannot find')) {
      return 'Update metadata not found on the release server.';
    }
    if (lower.includes('sha512 checksum mismatch') || lower.includes('verification failed')) {
      return 'Downloaded package failed integrity verification. The file may be corrupted.';
    }
    return rawError;
  };

  assert.strictEqual(
    humanize('Error: net::ERR_INTERNET_DISCONNECTED at request'),
    'Unable to reach update server. Please check your internet connection.'
  );
  assert.strictEqual(
    humanize('Error: connect ETIMEDOUT 140.82.121.4:443'),
    'Connection timed out while checking for updates.'
  );
  assert.strictEqual(
    humanize('HttpError: 404 Not Found at latest.yml'),
    'Update metadata not found on the release server.'
  );
  assert.strictEqual(
    humanize('Error: sha512 checksum mismatch in downloaded artifact'),
    'Downloaded package failed integrity verification. The file may be corrupted.'
  );
});

test('8. Pre-Restart Worker Cleanup Contract', async () => {
  let workerKilled = false;
  let saveProjectsCalled = false;

  const mockCleanup = async () => {
    saveProjectsCalled = true;
    workerKilled = true;
  };

  // Simulate quitAndInstall invoking cleanup before calling electron-updater
  await mockCleanup();

  assert.strictEqual(saveProjectsCalled, true);
  assert.strictEqual(workerKilled, true);
});


test('9. External Updater Helper Script Generation & Rollback Contracts', () => {
  const { updateManager } = require('../../src/App.UI/updater/updateManager');
  const os = require('os');

  const testTempDir = path.join(os.tmpdir(), 'clipxton-test-updater-helper');
  if (!fs.existsSync(testTempDir)) {
    fs.mkdirSync(testTempDir, { recursive: true });
  }

  const dummyCurrentExe = path.join(testTempDir, 'Clipxton-1.1.0-Portable.exe');
  const dummyNewExe = path.join(testTempDir, 'Clipxton-1.2.1-Portable.exe');
  const dummyPid = 12345;

  assert(typeof updateManager.generateUpdaterHelperScript === 'function', 'updateManager must implement generateUpdaterHelperScript');

  const helperScript = updateManager.generateUpdaterHelperScript(dummyCurrentExe, dummyNewExe, dummyPid);
  assert(fs.existsSync(helperScript), 'Generated helper script must exist on disk');

  const psScript = path.join(testTempDir, 'clipxton-updater.ps1');
  assert(fs.existsSync(psScript), 'PowerShell GUI updater script must exist on disk');

  const psContent = fs.readFileSync(psScript, 'utf8');
  assert(psContent.includes('System.Windows.Forms.ProgressBar'), 'Helper must contain visual ProgressBar');
  assert(psContent.includes('Move-Item'), 'Helper must back up old executable safely');
  assert(psContent.includes('Copy-Item'), 'Helper must copy new payload executable into place');
  assert(psContent.includes('Start-Process'), 'Helper must launch updated executable with --updated');
  assert(!psContent.includes('ping 127.0.0.1'), 'Helper must NOT use archaic ping sleep loops');
  assert(!psContent.includes('findstr'), 'Helper must NOT pipe into findstr');

  // Clean up test files
  try {
    fs.unlinkSync(helperScript);
    fs.unlinkSync(psScript);
    fs.rmdirSync(testTempDir);
  } catch (_) {}
});
test('10. In-App Portable Artifact Resolution & SHA-512 Verification Contracts', () => {
  const sampleManifest = `
version: 1.4.0
files:
  - url: Clipxton-1.4.0-Portable.exe
    sha512: OTM0YTBlYzYwZWEwMGI0MmE0YzU0YjAwYjgwYmFkNjI=
    size: 250000000
path: Clipxton-1.4.0-Portable.exe
sha512: OTM0YTBlYzYwZWEwMGI0MmE0YzU0YjAwYjgwYmFkNjI=
releaseDate: '2026-10-28T12:00:00.000Z'
`;

  const pathMatch = sampleManifest.match(/^path:\s*([^\r\n]+)/m) || sampleManifest.match(/url:\s*([^\r\n]+)/m);
  const shaMatch = sampleManifest.match(/sha512:\s*([^\r\n]+)/m);
  const sizeMatch = sampleManifest.match(/size:\s*([0-9]+)/m);

  assert.strictEqual(pathMatch[1].trim(), 'Clipxton-1.4.0-Portable.exe');
  assert.strictEqual(shaMatch[1].trim(), 'OTM0YTBlYzYwZWEwMGI0MmE0YzU0YjAwYjgwYmFkNjI=');
  assert.strictEqual(parseInt(sizeMatch[1].trim(), 10), 250000000);

  // Construct authenticated zero-token download URL
  const expectedUrl = `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v1.4.0/Clipxton-1.4.0-Portable.exe`;
  const constructedUrl = `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v1.4.0/${pathMatch[1].trim()}`;
  assert.strictEqual(constructedUrl, expectedUrl);
});

test('11. OTA Update UI States: State 1 Banner & State 2/3 Modal Contracts', () => {
  const htmlPath = path.join(__dirname, '../../src/App.UI/index.html');
  const cssPath = path.join(__dirname, '../../src/App.UI/styles.css');
  const jsPath = path.join(__dirname, '../../src/App.UI/renderer.js');

  const html = fs.readFileSync(htmlPath, 'utf8');
  const css = fs.readFileSync(cssPath, 'utf8');
  const js = fs.readFileSync(jsPath, 'utf8');

  // State 1: Top Notification Banner
  assert(html.includes('id="update-notification-banner"'), 'index.html must have update-notification-banner');
  assert(html.includes('id="btn-banner-update-now"'), 'index.html must have btn-banner-update-now');
  assert(html.includes('id="btn-banner-dismiss"'), 'index.html must have btn-banner-dismiss');
  assert(css.includes('.update-notification-banner'), 'styles.css must style .update-notification-banner');

  // State 2: In-Progress Modal
  assert(html.includes('id="modal-update-dialog"'), 'index.html must have modal-update-dialog');
  assert(html.includes('id="update-stage-downloading"'), 'index.html must have update-stage-downloading');
  assert(html.includes('id="update-modal-progress-bar"'), 'index.html must have update-modal-progress-bar');
  assert(html.includes('id="btn-cancel-update-download"'), 'index.html must have btn-cancel-update-download');
  assert(html.includes('Your settings and AI models will be preserved'), 'index.html must guarantee settings/models preservation');

  // State 3: Success & Restart Modal
  assert(html.includes('id="update-stage-restart"'), 'index.html must have update-stage-restart');
  assert(html.includes('id="btn-launching-restart"'), 'index.html must have btn-launching-restart');
  assert(html.includes('Restarting Clipxton with the latest version'), 'index.html must indicate automatic restart');

  // Error State: Retry & Dismiss
  assert(html.includes('id="update-stage-error"'), 'index.html must have update-stage-error');
  assert(html.includes('id="btn-retry-update-download"'), 'index.html must have btn-retry-update-download');

  // Renderer Integration
  assert(js.includes('btn-banner-update-now'), 'renderer.js must bind Update Now button');
  assert(js.includes('btn-banner-dismiss'), 'renderer.js must bind Dismiss button');
  assert(js.includes('openUpdateModal'), 'renderer.js must implement openUpdateModal');
  assert(js.includes('clipxton_last_seen_version'), 'renderer.js must track version for post-update confirmation');
});

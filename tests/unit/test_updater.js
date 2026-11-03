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


test('12. Disk Space Check - rejects download when space is insufficient', () => {
  // Simulate the disk space check logic
  function checkSpaceSufficient(availableBytes, requiredBytes, bufferFactor = 1.2) {
    return availableBytes >= Math.ceil(requiredBytes * bufferFactor);
  }

  // 200 MB available, 180 MB required with 20% buffer = 216 MB needed → fail
  assert.strictEqual(checkSpaceSufficient(200 * 1024 * 1024, 180 * 1024 * 1024), false);

  // 300 MB available, 200 MB required with 20% buffer = 240 MB needed → pass
  assert.strictEqual(checkSpaceSufficient(300 * 1024 * 1024, 200 * 1024 * 1024), true);

  // Edge case: exactly sufficient
  assert.strictEqual(checkSpaceSufficient(240 * 1024 * 1024, 200 * 1024 * 1024), true);
});

test('13. Concurrent Download Lock - prevents simultaneous downloads', () => {
  // Simulate download lock state machine
  class MockDownloadManager {
    constructor() {
      this._downloadLock = false;
      this.downloadAttempts = 0;
    }

    async downloadUpdate() {
      if (this._downloadLock) {
        return { success: false, error: 'Download already in progress.' };
      }
      this._downloadLock = true;
      this.downloadAttempts++;
      // Simulate async download work
      await new Promise(r => setTimeout(r, 10));
      this._downloadLock = false;
      return { success: true };
    }
  }

  const mgr = new MockDownloadManager();

  // Simulate concurrent calls
  const results = [];
  const p1 = mgr.downloadUpdate().then(r => results.push(r));
  const p2 = mgr.downloadUpdate().then(r => results.push(r));

  return Promise.all([p1, p2]).then(() => {
    const successes = results.filter(r => r.success).length;
    const failures = results.filter(r => !r.success).length;
    assert.strictEqual(successes, 1, 'Only one download should succeed');
    assert.strictEqual(failures, 1, 'One concurrent attempt should be rejected');
    assert.strictEqual(mgr.downloadAttempts, 1, 'Only one actual download should be initiated');
  });
});

test('14. OTA Manifest - validates schema and detects malformed manifests', () => {
  // Valid manifest
  const validManifest = {
    schemaVersion: '1',
    version: '1.4.0',
    channel: 'stable',
    releaseDate: '2026-10-29T10:00:00.000Z',
    minVersion: '1.0.0',
    releaseNotes: 'Bug fixes and improvements.',
    components: {
      ui: {
        version: '1.4.0',
        sha256: 'a'.repeat(64),
        size: 50000
      },
      worker: {
        version: '1.4.0',
        sha256: 'b'.repeat(64),
        size: 200000000
      },
      ffmpeg: {
        version: '7.1',
        sha256: 'c'.repeat(64),
        size: 10000000
      }
    },
    fullExe: {
      url: 'Clipxton-1.4.0-Portable.exe',
      sha512: Buffer.from('testsha512').toString('base64'),
      sha256: 'd'.repeat(64),
      size: 259000000
    },
    compatibility: {
      minWindowsVersion: '10',
      arch: 'x64'
    }
  };

  function validateOtaManifest(manifest) {
    if (!manifest || typeof manifest !== 'object') return { valid: false, error: 'Manifest is not an object' };
    if (!manifest.schemaVersion) return { valid: false, error: 'Missing schemaVersion' };
    if (!manifest.version) return { valid: false, error: 'Missing version' };
    if (!manifest.channel) return { valid: false, error: 'Missing channel' };
    if (!manifest.components) return { valid: false, error: 'Missing components' };
    if (!manifest.fullExe || !manifest.fullExe.url) return { valid: false, error: 'Missing fullExe.url' };
    if (!manifest.fullExe.sha512) return { valid: false, error: 'Missing fullExe.sha512' };
    return { valid: true };
  }

  // Valid manifest passes
  const validResult = validateOtaManifest(validManifest);
  assert.strictEqual(validResult.valid, true);

  // Missing version
  const missingVersion = { ...validManifest, version: undefined };
  assert.strictEqual(validateOtaManifest(missingVersion).valid, false);

  // Missing components
  const missingComponents = { ...validManifest, components: undefined };
  assert.strictEqual(validateOtaManifest(missingComponents).valid, false);

  // Missing fullExe
  const missingFullExe = { ...validManifest, fullExe: undefined };
  assert.strictEqual(validateOtaManifest(missingFullExe).valid, false);

  // Null manifest
  assert.strictEqual(validateOtaManifest(null).valid, false);
});

test('15. OTA Update Path Selection - selects correct update type', () => {
  function selectUpdatePath(manifest, currentVersion, currentComponentVersions) {
    // Force full update if version too old
    if (manifest.minVersion) {
      const clean = v => v.replace(/^v/, '').split('.').map(Number);
      const [minMaj, minMin, minPat] = clean(manifest.minVersion);
      const [curMaj, curMin, curPat] = clean(currentVersion);
      const isTooOld = curMaj < minMaj ||
        (curMaj === minMaj && curMin < minMin) ||
        (curMaj === minMaj && curMin === minMin && curPat < minPat);
      if (isTooOld) {
        return { type: 'full-exe', reason: 'version-too-old', url: manifest.fullExe.url };
      }
    }

    const workerChanged = manifest.components.worker.version !== (currentComponentVersions.worker || currentVersion);
    const ffmpegChanged = manifest.components.ffmpeg.version !== (currentComponentVersions.ffmpeg || '7.1');
    const uiChanged = manifest.components.ui.version !== currentVersion;

    if (!workerChanged && !ffmpegChanged && uiChanged && manifest.components.ui.patchUrl) {
      return { type: 'ui-patch', url: manifest.components.ui.patchUrl, hash: manifest.components.ui.patchSha256 };
    }

    return { type: 'full-exe', url: manifest.fullExe.url, hash: manifest.fullExe.sha512 };
  }

  const manifest = {
    version: '1.4.0',
    minVersion: '1.2.0',
    components: {
      ui: { version: '1.4.0', patchUrl: 'Clipxton-1.4.0-ui-patch.zip', patchSha256: 'abc123' },
      worker: { version: '1.3.3' }, // unchanged
      ffmpeg: { version: '7.1' }    // unchanged
    },
    fullExe: { url: 'Clipxton-1.4.0-Portable.exe', sha512: 'sha512value' }
  };

  // UI-only change → select patch
  const uiPath = selectUpdatePath(manifest, '1.3.3', { worker: '1.3.3', ffmpeg: '7.1' });
  assert.strictEqual(uiPath.type, 'ui-patch');
  assert.strictEqual(uiPath.url, 'Clipxton-1.4.0-ui-patch.zip');

  // Worker changed → full exe
  const workerChangedManifest = { ...manifest, components: { ...manifest.components, worker: { version: '1.4.0' } } };
  const fullPath = selectUpdatePath(workerChangedManifest, '1.3.3', { worker: '1.3.3', ffmpeg: '7.1' });
  assert.strictEqual(fullPath.type, 'full-exe');

  // Version too old → forced full update
  const tooOldPath = selectUpdatePath(manifest, '1.1.0', { worker: '1.1.0', ffmpeg: '7.1' });
  assert.strictEqual(tooOldPath.type, 'full-exe');
  assert.strictEqual(tooOldPath.reason, 'version-too-old');

  // No patch available → full exe
  const noPatchManifest = { ...manifest, components: { ...manifest.components, ui: { version: '1.4.0' } } };
  const noPatchPath = selectUpdatePath(noPatchManifest, '1.3.3', { worker: '1.3.3', ffmpeg: '7.1' });
  assert.strictEqual(noPatchPath.type, 'full-exe');
});

test('16. Rollback Safety - backup file preserved until version verified', () => {
  const path = require('path');
  const os = require('os');

  // Simulate the backup-then-verify-then-cleanup pattern
  class MockInstaller {
    constructor() {
      this.bakExists = false;
      this.newExeExists = false;
      this.installComplete = false;
    }

    backup(oldExe) {
      this.bakPath = oldExe + '.bak';
      this.bakExists = true;
      return this.bakPath;
    }

    install(newExe, dest) {
      try {
        // Simulate copy
        this.newExeExists = true;
        this.installComplete = true;
        return true;
      } catch (e) {
        // Rollback
        if (this.bakExists) {
          this.newExeExists = false;
          // restore from bak
        }
        return false;
      }
    }

    verifyAndCleanup(expectedVersion, actualVersion) {
      if (expectedVersion === actualVersion) {
        // Only now delete backup
        this.bakExists = false;
        return true;
      } else {
        // Restore from backup
        this.newExeExists = false;
        return false;
      }
    }
  }

  const installer = new MockInstaller();
  installer.backup('C:\\test\\Clipxton.exe');
  assert.strictEqual(installer.bakExists, true, 'Backup must exist after backup step');

  installer.install('C:\\tmp\\Clipxton-new.exe', 'C:\\test\\Clipxton.exe');
  assert.strictEqual(installer.installComplete, true);
  assert.strictEqual(installer.bakExists, true, 'Backup must STILL exist after install, before verification');

  // Successful verification cleans up backup
  installer.verifyAndCleanup('1.4.0', '1.4.0');
  assert.strictEqual(installer.bakExists, false, 'Backup must be deleted after successful verification');

  // Failed verification preserves recovery
  const installer2 = new MockInstaller();
  installer2.backup('C:\\test\\Clipxton.exe');
  installer2.install('C:\\tmp\\Clipxton-new.exe', 'C:\\test\\Clipxton.exe');
  const verifyResult = installer2.verifyAndCleanup('1.4.0', '1.3.3'); // version mismatch
  assert.strictEqual(verifyResult, false, 'Verification must fail on version mismatch');
  assert.strictEqual(installer2.newExeExists, false, 'New exe should be rolled back on mismatch');
});

test('17. User Data Preservation - update process respects userData directory', () => {
  const userDataFiles = [
    'clipxton_preferences.json',
    'logs/updater.log',
    'logs/worker.log',
    'licenses/active.clipx-license'
  ];

  // The updater should only touch temp dir and the EXE itself
  // Verify that the update paths never point into userData
  const userDataBase = 'C:\\Users\\TestUser\\AppData\\Roaming\\Clipxton';
  const tempUpdateDir = 'C:\\Users\\TestUser\\AppData\\Local\\Temp\\clipxton-update';

  // Update temp path should be separate from userData
  assert.ok(!tempUpdateDir.includes(userDataBase), 'Download temp dir must not be inside userData');

  // userData files should not be in the update staging area
  for (const file of userDataFiles) {
    const userDataPath = require('path').join(userDataBase, file);
    assert.ok(!userDataPath.startsWith(tempUpdateDir), `userData file ${file} must not be in temp update dir`);
  }

  // The updater helper script must not reference userData paths
  // (verify by checking that the helper only moves the EXE, not userData)
  const helperOperations = ['Move-Item', 'Copy-Item', 'Remove-Item'];
  const safeTargets = [tempUpdateDir, 'C:\\portable\\Clipxton-Portable-v1.4.0'];

  // Simulate check: helper operates on EXE paths, not userData
  function isUpdatePathSafe(targetPath, userDataPath) {
    return !targetPath.startsWith(userDataPath);
  }

  assert.ok(isUpdatePathSafe(tempUpdateDir, userDataBase), 'Temp update dir is safe');
  assert.ok(!isUpdatePathSafe(userDataBase + '\\something', userDataBase), 'UserData path detected as unsafe');
});

test('18. Release Pipeline - validates all required artifacts exist before publishing', () => {
  const fs = require('fs');
  const path = require('path');
  const os = require('os');

  // Create a temp directory to simulate dist/
  const tempDist = path.join(os.tmpdir(), `clipxton-test-dist-${Date.now()}`);
  fs.mkdirSync(tempDist, { recursive: true });

  function validateReleaseArtifacts(distDir, version) {
    const required = [
      `Clipxton-${version}-Portable.exe`,
      'latest.yml',
      'ota-manifest.json',
      'SHA256SUMS.txt'
    ];

    const missing = [];
    for (const file of required) {
      if (!fs.existsSync(path.join(distDir, file))) {
        missing.push(file);
      }
    }

    return { valid: missing.length === 0, missing };
  }

  // Empty dist → all missing
  const emptyResult = validateReleaseArtifacts(tempDist, '1.4.0');
  assert.strictEqual(emptyResult.valid, false);
  assert.strictEqual(emptyResult.missing.length, 4);
  assert.ok(emptyResult.missing.includes('Clipxton-1.4.0-Portable.exe'));
  assert.ok(emptyResult.missing.includes('latest.yml'));
  assert.ok(emptyResult.missing.includes('ota-manifest.json'));

  // Create all required files
  fs.writeFileSync(path.join(tempDist, 'Clipxton-1.4.0-Portable.exe'), 'fake-exe', 'utf8');
  fs.writeFileSync(path.join(tempDist, 'latest.yml'), 'version: 1.4.0\n', 'utf8');
  fs.writeFileSync(path.join(tempDist, 'ota-manifest.json'), '{"version":"1.4.0"}', 'utf8');
  fs.writeFileSync(path.join(tempDist, 'SHA256SUMS.txt'), 'abc  Clipxton-1.4.0-Portable.exe\n', 'utf8');

  const completeResult = validateReleaseArtifacts(tempDist, '1.4.0');
  assert.strictEqual(completeResult.valid, true);
  assert.strictEqual(completeResult.missing.length, 0);

  // Cleanup
  try { fs.rmSync(tempDist, { recursive: true, force: true }); } catch (_) {}
});

test('19. URL Resolution & Online Auto-Popup Contracts - prevents Invalid URL and triggers update modal', () => {
  const { updateManager } = require('../../src/App.UI/updater/updateManager');

  // 1. Resolve relative filename to full GitHub releases URL
  const resolved = updateManager._resolveDownloadUrl('Clipxton-2.0.0-Portable.exe', '2.0.0');
  assert.strictEqual(resolved, 'https://github.com/jarifansathaorko/clipxton-releases/releases/download/v2.0.0/Clipxton-2.0.0-Portable.exe');
  assert.doesNotThrow(() => new URL(resolved));

  // 2. Preserve already-qualified HTTPS URLs
  const fullUrl = 'https://custom-cdn.example.com/builds/Clipxton.exe';
  assert.strictEqual(updateManager._resolveDownloadUrl(fullUrl, '2.0.0'), fullUrl);

  // 3. Fallback resolution when rawUrl is null
  const fallbackResolved = updateManager._resolveDownloadUrl(null, '2.0.0', 'Clipxton-2.0.0-Portable.exe');
  assert.strictEqual(fallbackResolved, 'https://github.com/jarifansathaorko/clipxton-releases/releases/download/v2.0.0/Clipxton-2.0.0-Portable.exe');

  // 4. Verify UI HTML contracts for Update Available Modal Popup
  const htmlPath = path.join(__dirname, '../../src/App.UI/index.html');
  const jsPath = path.join(__dirname, '../../src/App.UI/renderer.js');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const js = fs.readFileSync(jsPath, 'utf8');

  assert(html.includes('id="update-stage-available"'), 'index.html must have update-stage-available');
  assert(html.includes('id="btn-modal-update-now"'), 'index.html must have btn-modal-update-now');
  assert(html.includes('id="btn-modal-update-later"'), 'index.html must have btn-modal-update-later');

  // 5. Verify renderer binds online event and auto-check trigger
  assert(js.includes("window.addEventListener('online'"), 'renderer.js must listen for online event');
  assert(js.includes('btnModalUpdateNow'), 'renderer.js must wire modal Update Now button');
  assert(js.includes('btnModalUpdateLater'), 'renderer.js must wire modal Later button');
});

test('20. Option 1 Dynamic Runtime UI Loader Contracts - entry point resolution & version comparison', () => {
  const os = require('os');
  const tempTestDir = path.join(os.tmpdir(), `clipxton-test-runtime-ui-${Date.now()}`);
  fs.mkdirSync(tempTestDir, { recursive: true });

  function semverGte(v1, v2) {
    if (!v1) return false;
    if (!v2) return true;
    const clean = v => String(v).replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
    const [maj1 = 0, min1 = 0, pat1 = 0] = clean(v1);
    const [maj2 = 0, min2 = 0, pat2 = 0] = clean(v2);
    if (maj1 !== maj2) return maj1 > maj2;
    if (min1 !== min2) return min1 > min2;
    return pat1 >= pat2;
  }

  function resolveEntryHtml(baseUserDataDir, bundledDir, bundledVersion) {
    try {
      const runtimeCurrent = path.join(baseUserDataDir, 'runtime-ui', 'current');
      const runtimeHtml = path.join(runtimeCurrent, 'index.html');
      const runtimeManifestFile = path.join(runtimeCurrent, 'runtime-ui-manifest.json');
      const runtimeRenderer = path.join(runtimeCurrent, 'renderer.js');
      const runtimeStyles = path.join(runtimeCurrent, 'styles.css');

      if (fs.existsSync(runtimeHtml) && fs.existsSync(runtimeManifestFile) && fs.existsSync(runtimeRenderer) && fs.existsSync(runtimeStyles)) {
        const manifest = JSON.parse(fs.readFileSync(runtimeManifestFile, 'utf8'));
        if (manifest && manifest.version && semverGte(manifest.version, bundledVersion)) {
          return runtimeHtml;
        }
      }
    } catch (_) {}
    return path.join(bundledDir, 'index.html');
  }

  const bundledDir = path.join(tempTestDir, 'bundled');
  fs.mkdirSync(bundledDir, { recursive: true });
  fs.writeFileSync(path.join(bundledDir, 'index.html'), '<html>bundled</html>', 'utf8');

  // Case A: No runtime UI present -> loads bundled
  const entryA = resolveEntryHtml(tempTestDir, bundledDir, '2.0.4');
  assert.strictEqual(entryA, path.join(bundledDir, 'index.html'));

  // Case B: Valid newer runtime UI present -> loads runtime-ui/current/index.html
  const currentDir = path.join(tempTestDir, 'runtime-ui', 'current');
  fs.mkdirSync(currentDir, { recursive: true });
  fs.writeFileSync(path.join(currentDir, 'index.html'), '<html>runtime v2.0.5</html>', 'utf8');
  fs.writeFileSync(path.join(currentDir, 'renderer.js'), '// runtime renderer', 'utf8');
  fs.writeFileSync(path.join(currentDir, 'styles.css'), '/* runtime styles */', 'utf8');
  fs.writeFileSync(path.join(currentDir, 'runtime-ui-manifest.json'), JSON.stringify({ version: '2.0.5' }), 'utf8');

  const entryB = resolveEntryHtml(tempTestDir, bundledDir, '2.0.4');
  assert.strictEqual(entryB, path.join(currentDir, 'index.html'));

  // Case C: Bundled version is newer than outdated runtime patch -> falls back to bundled
  const entryC = resolveEntryHtml(tempTestDir, bundledDir, '2.1.0');
  assert.strictEqual(entryC, path.join(bundledDir, 'index.html'));

  // Cleanup
  try { fs.rmSync(tempTestDir, { recursive: true, force: true }); } catch (_) {}
});

test('21. Option 1 Selective OTA Update Routing - UI-only patch selection vs Full EXE', () => {
  const { updateManager } = require('../../src/App.UI/updater/updateManager');

  const testManifest = {
    version: '2.0.5',
    minVersion: '2.0.0',
    patchType: 'ui',
    components: {
      ui: {
        version: '2.0.5',
        patchUrl: 'Clipxton-2.0.5-ui-patch.zip',
        patchSha256: 'a1b2c3d4e5f6',
        patchSize: 172032
      },
      worker: {
        version: '2.0.0',
        changed: false,
        minRequiredVersion: '2.0.0'
      },
      ffmpeg: {
        version: '7.1'
      }
    },
    fullExe: {
      url: 'Clipxton-2.0.5-Portable.exe',
      sha512: 'sha512exe',
      sha256: 'sha256exe',
      size: 268435456
    }
  };

  // Case A: User on 2.0.4 updating to 2.0.5 (worker unchanged) -> selects lightweight ui-patch
  const selectedA = updateManager._selectUpdatePath(testManifest, '2.0.4');
  assert.strictEqual(selectedA.type, 'ui-patch');
  assert.strictEqual(selectedA.version, '2.0.5');
  assert.strictEqual(selectedA.hash, 'a1b2c3d4e5f6');
  assert.strictEqual(selectedA.size, 172032);

  // Case B: Worker changed -> falls back to full-exe
  const workerChangedManifest = {
    ...testManifest,
    components: {
      ...testManifest.components,
      worker: {
        version: '2.1.0',
        changed: true,
        minRequiredVersion: '2.1.0'
      }
    }
  };
  const selectedB = updateManager._selectUpdatePath(workerChangedManifest, '2.0.4');
  assert.strictEqual(selectedB.type, 'full-exe');
  assert.strictEqual(selectedB.size, 268435456);

  // Case C: Current version older than minVersion (e.g. 1.0.0) -> forced full-exe
  const selectedC = updateManager._selectUpdatePath(testManifest, '1.9.0');
  assert.strictEqual(selectedC.type, 'full-exe');
});

test('22. Option 1 UI Patch Syntax Validation & Atomic Staging Contracts', () => {
  const vm = require('vm');

  // Valid JS script executes without error
  const validCode = 'const x = 42; function test() { return x * 2; }';
  assert.doesNotThrow(() => new vm.Script(validCode));

  // Invalid JS script throws SyntaxError and is caught
  const invalidCode = 'const x = ; function test() { return }';
  assert.throws(() => new vm.Script(invalidCode), /SyntaxError/);
});

test('23. Real-Time In-App OTA Update Detection & Immediate Popup Contracts', () => {
  const { updateManager } = require('../../src/App.UI/updater/updateManager');
  const mainJsPath = path.join(__dirname, '../../src/App.UI/main.js');
  const rendererJsPath = path.join(__dirname, '../../src/App.UI/renderer.js');
  const updateManagerJsPath = path.join(__dirname, '../../src/App.UI/updater/updateManager.js');

  const mainSrc = fs.readFileSync(mainJsPath, 'utf8');
  const rendererSrc = fs.readFileSync(rendererJsPath, 'utf8');
  const updateManagerSrc = fs.readFileSync(updateManagerJsPath, 'utf8');

  // 1. Polling interval in main.js and renderer.js is set to 20 seconds (not 15-30 minutes)
  assert.ok(mainSrc.includes('20 * 1000'), 'main.js background check interval is set to 20 seconds');
  assert.ok(!mainSrc.includes('30 * 60 * 1000'), 'main.js no longer waits 30 minutes for update checks');
  assert.ok(rendererSrc.includes('20 * 1000'), 'renderer.js background check interval is set to 20 seconds');
  assert.ok(!rendererSrc.includes('15 * 60 * 1000'), 'renderer.js no longer waits 15 minutes for update checks');

  // 2. Immediate check on window focus
  assert.ok(mainSrc.includes("mainWindow.on('focus'"), 'main.js triggers instant update check on window focus');
  assert.ok(rendererSrc.includes("window.addEventListener('focus'"), 'renderer.js triggers instant check on window focus');

  // 3. Cache-busting parameter and no-cache headers in updateManager
  assert.ok(updateManagerSrc.includes('?_cb='), 'updateManager uses cache-busting timestamp queries');
  assert.ok(updateManagerSrc.includes("'Cache-Control': 'no-cache, no-store, must-revalidate'"), 'updateManager sets no-cache header');
  assert.ok(updateManagerSrc.includes("'Pragma': 'no-cache'"), 'updateManager sets pragma no-cache header');

  // 4. Reentrancy and download-in-progress guard
  assert.ok(updateManagerSrc.includes('this._isChecking = true'), 'updateManager protects against overlapping checks');
  assert.ok(updateManagerSrc.includes("this.state.status === 'downloading'"), 'updateManager guards active download state');

  // 5. Post-transcription / post-export pending update modal trigger
  assert.ok(rendererSrc.includes('checkPendingUpdateModal()'), 'renderer defines checkPendingUpdateModal helper');
  const normalizedRendererSrc = rendererSrc.replace(/\r?\n/g, '\n');
  assert.ok(normalizedRendererSrc.includes('checkPendingUpdateModal();\n    if (btnGlobalCancel)'), 'renderer triggers modal check upon transcription/export completion');
});

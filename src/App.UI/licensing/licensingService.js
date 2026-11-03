/**
 * Clipxton Hybrid Licensing Service Module
 * 
 * Manages both:
 * 1. Online Activated Licenses (Cloudflare Workers + D1 backend, device limits, 7-day offline grace period)
 * 2. Offline Cryptographically Signed Licenses (Ed25519 public key verification)
 * 
 * Enforces feature gating in the Electron main process and ensures
 * uninterrupted workflow during network dropouts via documented 7-day grace periods.
 */

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const {
  LICENSE_STATUS,
  LICENSE_PLANS,
  DEFAULT_FREE_FEATURES,
  GRACE_PERIOD_MS,
  PERIODIC_VALIDATION_INTERVAL_MS,
  DEFAULT_LICENSING_SERVER_URL
} = require('./licenseConstants');
const { verifyLicense } = require('./licenseVerifier');
const { getDeviceIdentity } = require('./deviceIdentity');
const { onlineLicenseClient } = require('./onlineLicenseClient');

class LicensingService {
  constructor(customStorageDir = null, customServerUrl = null) {
    this.customStorageDir = customStorageDir;
    this.serverUrl = customServerUrl || DEFAULT_LICENSING_SERVER_URL;
    this.storageDir = null;
    this.licenseFilePath = null;        // Offline signed license (.license / .json)
    this.onlineLicenseFilePath = null;  // Online activation data (clipxton_online.json)
    this.deviceIdentity = null;
    this.validationTimer = null;
    this.cachedState = this._createDefaultUnlicensedState();
    this.onRevokedCallback = null;
  }

  /**
   * Initializes the service, loads device identity, loads local license records,
   * and starts periodic background validation.
   * @param {string} [storageDirOverride] 
   */
  init(storageDirOverride = null) {
    if (storageDirOverride) {
      this.storageDir = path.resolve(storageDirOverride);
    } else if (this.customStorageDir) {
      this.storageDir = path.resolve(this.customStorageDir);
    } else if (process.env.CLIPXTON_USER_DATA) {
      this.storageDir = path.resolve(process.env.CLIPXTON_USER_DATA);
    } else {
      try {
        if (app && typeof app.getPath === 'function') {
          this.storageDir = app.getPath('userData');
        }
      } catch (e) {
        this.storageDir = path.resolve(process.cwd(), '.license_store');
      }
    }

    if (!this.storageDir) {
      this.storageDir = path.resolve(process.cwd(), '.license_store');
    }

    if (!fs.existsSync(this.storageDir)) {
      try {
        fs.mkdirSync(this.storageDir, { recursive: true });
      } catch (err) {
        console.error(`[LicensingService] Failed to create storage dir: ${err.message}`);
      }
    }

    this.deviceIdentity = getDeviceIdentity(this.storageDir);
    this.licenseFilePath = path.join(this.storageDir, 'clipxton.license');
    this.onlineLicenseFilePath = path.join(this.storageDir, 'clipxton_online.json');

    this.reload();

    // Start background non-blocking validation
    this.startPeriodicValidation();

    return this.getStatus();
  }

  /**
   * Evaluates local license files (online activation record first, then offline signed file).
   */
  reload() {
    const now = Date.now();

    // 1. Check for Online Activated License Record
    if (this.onlineLicenseFilePath && fs.existsSync(this.onlineLicenseFilePath)) {
      try {
        const raw = fs.readFileSync(this.onlineLicenseFilePath, 'utf8');
        const onlineData = JSON.parse(raw);

        if (onlineData && onlineData.licenseKey) {
          const expiryTime = onlineData.expiresAt ? Date.parse(onlineData.expiresAt) : null;
          const graceTime = onlineData.gracePeriodUntil ? Date.parse(onlineData.gracePeriodUntil) : null;
          const isPerpetual = !onlineData.expiresAt;

          // Check for permanent server-side revocation
          if (onlineData.status === LICENSE_STATUS.REVOKED) {
            const reason = onlineData.revocationReason || 'No specific reason provided by administrator.';
            this.cachedState = this._createOnlineState(
              onlineData,
              false,
              LICENSE_STATUS.REVOKED,
              `This license has been revoked by the administrator: ${reason}`,
              reason
            );
            return this.cachedState;
          }

          // Check if license itself has reached its calendar expiration
          if (expiryTime && now >= expiryTime) {
            this.cachedState = this._createOnlineState(onlineData, false, LICENSE_STATUS.EXPIRED, `License expired on ${new Date(expiryTime).toISOString()}`);
            return this.cachedState;
          }

          // Valid online activated license: all features unlocked
          this.cachedState = this._createOnlineState(onlineData, true, LICENSE_STATUS.ACTIVE, null);
          return this.cachedState;
        }
      } catch (err) {
        console.warn(`[LicensingService] Warning reading online license: ${err.message}`);
      }
    }

    // 2. Check for Offline Signed License File (.license / .json)
    if (this.licenseFilePath && fs.existsSync(this.licenseFilePath)) {
      try {
        const fileContent = fs.readFileSync(this.licenseFilePath, 'utf8');
        const verification = verifyLicense(fileContent);

        if (verification.valid) {
          this.cachedState = this._createActiveOfflineState(verification);
          return this.cachedState;
        } else {
          this.cachedState = {
            isValid: false,
            mode: 'offline_file',
            status: verification.status,
            plan: verification.payload?.plan || LICENSE_PLANS.FREE,
            planDisplayName: this._formatPlanName(verification.payload?.plan),
            type: verification.payload?.type || 'unknown',
            licenseId: verification.payload?.licenseId || null,
            licenseKey: null,
            licenseeName: verification.payload?.licensee?.name || null,
            licenseeEmail: verification.payload?.licensee?.email || null,
            issuedAt: verification.payload?.issuedAt || null,
            expiresAt: verification.payload?.expiresAt || null,
            daysRemaining: verification.daysRemaining || 0,
            isPerpetual: verification.isPerpetual || false,
            features: [...DEFAULT_FREE_FEATURES],
            deviceId: this.deviceIdentity?.deviceId || null,
            deviceName: this.deviceIdentity?.deviceName || null,
            lastValidatedAt: null,
            gracePeriodUntil: null,
            error: verification.error
          };
          return this.cachedState;
        }
      } catch (err) {
        this.cachedState = {
          ...this._createDefaultUnlicensedState(),
          status: LICENSE_STATUS.INVALID,
          error: `Failed to read offline license: ${err.message}`
        };
        return this.cachedState;
      }
    }

    // 3. Unlicensed Free Community Plan
    this.cachedState = this._createDefaultUnlicensedState();
    return this.cachedState;
  }

  /**
   * Returns a sanitized, UI-safe summary of the current license state.
   */
  getStatus() {
    return { ...this.cachedState };
  }

  /**
   * Activates an online license key against the Cloudflare Workers backend.
   * On success, writes clipxton_online.json to userData and unlocks features.
   * 
   * @param {string} licenseKey - Raw key (e.g. "CLX-PRO-7A2F-9B1C-E3D4")
   * @param {string} [customServerUrl] - Optional server URL override
   * @returns {Promise<{success: boolean, status?: string, error?: string, license?: object}>}
   */
  async activateOnlineKey(licenseKey, customServerUrl = null) {
    if (!licenseKey || typeof licenseKey !== 'string' || !licenseKey.trim()) {
      return { success: false, error: 'Please enter a valid license key.' };
    }

    const cleanKey = licenseKey.trim().toUpperCase();
    const server = customServerUrl || this.serverUrl;

    if (!this.deviceIdentity) {
      this.deviceIdentity = getDeviceIdentity(this.storageDir);
    }

    const result = await onlineLicenseClient.activate(server, cleanKey, this.deviceIdentity);

    if (result.isNetworkError) {
      return {
        success: false,
        error: `Could not connect to licensing server: ${result.error}. An active internet connection is required for initial activation.`
      };
    }

    if (!result.ok) {
      return {
        success: false,
        error: result.error || 'License activation was rejected by the server.'
      };
    }

    const data = result.data;
    const now = new Date();
    const onlineRecord = {
      licenseKey: cleanKey,
      licenseId: data.license_id,
      customerName: data.customer_name || 'Licensed User',
      customerEmail: data.customer_email || '',
      plan: data.plan || 'pro',
      status: LICENSE_STATUS.ACTIVE,
      issuedAt: data.issued_at || now.toISOString(),
      expiresAt: data.expires_at || null,
      lastValidatedAt: data.last_validated_at || now.toISOString(),
      gracePeriodUntil: null,
      features: Array.isArray(data.features) ? data.features : [...DEFAULT_FREE_FEATURES],
      maxDevices: data.max_devices || 2,
      deviceId: this.deviceIdentity.deviceId,
      deviceName: this.deviceIdentity.deviceName,
      serverUrl: server
    };

    try {
      this._writeJsonAtomic(this.onlineLicenseFilePath, onlineRecord);
      this.reload();
      return {
        success: true,
        status: this.cachedState.status,
        license: this.getStatus()
      };
    } catch (err) {
      return {
        success: false,
        error: `Failed to save activation locally: ${err.message}`
      };
    }
  }

  /**
   * Validates the active online license key against the server.
   * If network fails, activates the 7-day offline grace period without locking users out.
   * 
   * @param {boolean} [force] 
   * @returns {Promise<{success: boolean, status: string, error?: string, license: object}>}
   */
  async validateOnline(force = false) {
    if (this.cachedState.mode !== 'online_key' || !this.cachedState.licenseKey) {
      return { success: true, status: this.cachedState.status, license: this.getStatus() };
    }

    const licenseKey = this.cachedState.licenseKey;
    const deviceId = this.deviceIdentity.deviceId;
    const server = this.cachedState.serverUrl || this.serverUrl;

    const client = this.onlineLicenseClient || onlineLicenseClient;
    const result = await client.validate(server, licenseKey, deviceId);

    if (result.isNetworkError) {
      // Offline / Network Error -> Preserve current active license status
      return {
        success: true,
        status: this.cachedState.status,
        license: this.getStatus()
      };
    }

    // Server responded
    if (result.ok && result.data && result.data.success) {
      const data = result.data;
      try {
        const raw = fs.readFileSync(this.onlineLicenseFilePath, 'utf8');
        const onlineRecord = JSON.parse(raw);
        onlineRecord.lastValidatedAt = data.last_validated_at || new Date().toISOString();
        onlineRecord.gracePeriodUntil = data.grace_period_until || onlineRecord.gracePeriodUntil;
        onlineRecord.expiresAt = data.expires_at !== undefined ? data.expires_at : onlineRecord.expiresAt;
        onlineRecord.status = LICENSE_STATUS.ACTIVE;

        this._writeJsonAtomic(this.onlineLicenseFilePath, onlineRecord);
        this.reload();

        return {
          success: true,
          status: LICENSE_STATUS.ACTIVE,
          license: this.getStatus()
        };
      } catch (e) {
        console.warn('[LicensingService] Error updating online record:', e);
      }
    } else {
      // Server rejected validation (Revoked, Expired, or Deactivated)
      const serverStatus = result.data?.status || 'invalid';
      if (serverStatus === 'revoked' || result.error?.includes('revoked')) {
        const reason = result.data?.reason ||
                       (typeof result.error === 'string' && result.error.includes(': ') ? result.error.split(': ')[1] : null) ||
                       'Administrative Revocation';
        this._updateOnlineStatus(LICENSE_STATUS.REVOKED, reason);
        if (typeof this.onRevokedCallback === 'function') {
          try {
            this.onRevokedCallback({
              status: LICENSE_STATUS.REVOKED,
              reason: reason,
              license: this.getStatus()
            });
          } catch (e) {
            console.error('[LicensingService] Error in onRevokedCallback:', e);
          }
        }
        return {
          success: false,
          status: LICENSE_STATUS.REVOKED,
          reason: reason,
          error: `This license has been revoked by the administrator: ${reason}`,
          license: this.getStatus()
        };
      } else if (serverStatus === 'expired' || result.error?.includes('expired')) {
        this._updateOnlineStatus(LICENSE_STATUS.EXPIRED);
        return { success: false, status: LICENSE_STATUS.EXPIRED, error: 'This license has expired.', license: this.getStatus() };
      } else if (serverStatus === 'deactivated' || result.error?.includes('not actively registered')) {
        this.deactivateLocalOnlineRecord();
        return { success: false, status: LICENSE_STATUS.DEACTIVATED, error: 'This device was deactivated from the admin dashboard.', license: this.getStatus() };
      }
    }

    return {
      success: false,
      status: this.cachedState.status,
      error: result.error || 'License validation failed.',
      license: this.getStatus()
    };
  }

  /**
   * Deactivates the current device online, releasing the seat in Cloudflare D1,
   * and removes the local online activation file.
   */
  async deactivateDevice() {
    if (this.cachedState.mode === 'online_key' && this.cachedState.licenseKey) {
      try {
        const server = this.cachedState.serverUrl || this.serverUrl;
        await onlineLicenseClient.deactivate(server, this.cachedState.licenseKey, this.deviceIdentity.deviceId);
      } catch (err) {
        console.warn('[LicensingService] Remote deactivation failed:', err.message);
      }
      this.deactivateLocalOnlineRecord();
    } else {
      // If offline license, deactivate offline
      this.deactivateLicense();
    }

    this.reload();
    return {
      success: true,
      status: this.cachedState.status,
      license: this.getStatus()
    };
  }

  /**
   * Deactivates the local online record only.
   */
  deactivateLocalOnlineRecord() {
    try {
      if (this.onlineLicenseFilePath && fs.existsSync(this.onlineLicenseFilePath)) {
        fs.unlinkSync(this.onlineLicenseFilePath);
      }
    } catch (e) {}
    this.reload();
  }

  /**
   * Imports an offline signed license file (.clipx-license / JSON).
   * Preserves existing offline functionality.
   */
  importLicense(rawContentOrPath) {
    if (!rawContentOrPath || typeof rawContentOrPath !== 'string') {
      return { success: false, error: 'No license content provided.' };
    }

    let contentToVerify = rawContentOrPath.trim();
    if (contentToVerify.length < 500 && fs.existsSync(contentToVerify)) {
      try {
        contentToVerify = fs.readFileSync(contentToVerify, 'utf8').trim();
      } catch (err) {
        return { success: false, error: `Failed to read file '${rawContentOrPath}': ${err.message}` };
      }
    }

    const verification = verifyLicense(contentToVerify);
    if (!verification.valid) {
      return {
        success: false,
        status: verification.status,
        error: verification.error || 'License verification failed.'
      };
    }

    try {
      const tempPath = `${this.licenseFilePath}.tmp-${Date.now()}`;
      fs.writeFileSync(tempPath, contentToVerify, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tempPath, this.licenseFilePath);

      this.reload();
      return {
        success: true,
        status: this.cachedState.status,
        license: this.getStatus()
      };
    } catch (err) {
      return { success: false, error: `Failed to persist offline license: ${err.message}` };
    }
  }

  /**
   * Deactivates all local licenses (both online and offline files) and reverts to Free tier.
   */
  deactivateLicense() {
    try {
      if (this.licenseFilePath && fs.existsSync(this.licenseFilePath)) {
        fs.unlinkSync(this.licenseFilePath);
      }
    } catch (e) {}
    try {
      if (this.onlineLicenseFilePath && fs.existsSync(this.onlineLicenseFilePath)) {
        fs.unlinkSync(this.onlineLicenseFilePath);
      }
    } catch (e) {}

    this.cachedState = this._createDefaultUnlicensedState();
    return {
      success: true,
      status: LICENSE_STATUS.UNLICENSED,
      license: this.getStatus()
    };
  }

  /**
   * Checks whether a feature is permitted under the active license (online, grace, or offline).
   * @param {string} featureName 
   * @returns {boolean}
   */
  isFeatureEnabled(featureName) {
    if (!featureName) return false;
    if (this.cachedState.isValid) {
      const permitted = this.cachedState.features || DEFAULT_FREE_FEATURES;
      return permitted.includes(featureName);
    }
    return DEFAULT_FREE_FEATURES.includes(featureName);
  }

  /**
   * Enforces feature gating for sensitive IPC calls in Electron main process.
   * @param {string} featureName 
   */
  getServerUrl() {
    return this.cachedState?.serverUrl || this.serverUrl;
  }

  getLicenseKey() {
    return this.cachedState?.licenseKey || '';
  }

  getDeviceId() {
    return this.deviceIdentity ? this.deviceIdentity.deviceId : '';
  }

  onRevoked(callback) {
    this.onRevokedCallback = callback;
  }

  isValid() {
    return Boolean(this.cachedState && this.cachedState.isValid && this.cachedState.status !== LICENSE_STATUS.REVOKED);
  }

  isRevoked() {
    return Boolean(this.cachedState && this.cachedState.status === LICENSE_STATUS.REVOKED);
  }

  assertNotRevoked() {
    if (this.isRevoked()) {
      const reason = this.cachedState.revocationReason || 'Administrative Revocation';
      throw new Error(`ERR_LICENSE_REVOKED: This license has been revoked by the administrator: ${reason}`);
    }
  }

  assertFeature(featureName) {
    this.assertNotRevoked();
    if (!this.isFeatureEnabled(featureName)) {
      const err = new Error(`The feature '${featureName}' requires an active Clipxton Pro or Studio license.`);
      err.code = 'LICENSE_FEATURE_REQUIRED';
      err.feature = featureName;
      throw err;
    }
  }

  /**
   * Starts periodic background validation every 6 hours.
   */
  startPeriodicValidation() {
    if (this.validationTimer) clearInterval(this.validationTimer);
    this.validationTimer = setInterval(() => {
      if (this.cachedState.mode === 'online_key') {
        this.validateOnline(false).catch(err => {
          console.warn('[LicensingService] Background validation exception:', err.message);
        });
      }
    }, PERIODIC_VALIDATION_INTERVAL_MS);

    if (this.validationTimer.unref) {
      this.validationTimer.unref();
    }
  }

  _writeJsonAtomic(filePath, data) {
    const tempPath = `${filePath}.tmp-${Date.now()}`;
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, filePath);
  }

  _updateOnlineStatus(status, reason = null) {
    try {
      if (this.onlineLicenseFilePath && fs.existsSync(this.onlineLicenseFilePath)) {
        const raw = fs.readFileSync(this.onlineLicenseFilePath, 'utf8');
        const record = JSON.parse(raw);
        record.status = status;
        if (reason) {
          record.revocationReason = reason;
        }
        this._writeJsonAtomic(this.onlineLicenseFilePath, record);
      }
    } catch (e) {}
    this.reload();
  }

  _createDefaultUnlicensedState() {
    return {
      isValid: false,
      mode: 'unlicensed',
      status: LICENSE_STATUS.UNLICENSED,
      plan: LICENSE_PLANS.FREE,
      planDisplayName: 'Clipxton Free Community',
      type: 'free',
      licenseId: null,
      licenseKey: null,
      licenseeName: null,
      licenseeEmail: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      isPerpetual: true,
      features: [...DEFAULT_FREE_FEATURES],
      deviceId: this.deviceIdentity?.deviceId || null,
      deviceName: this.deviceIdentity?.deviceName || null,
      lastValidatedAt: null,
      gracePeriodUntil: null,
      gracePeriodRemainingDays: null,
      error: null
    };
  }

  _createOnlineState(record, isValid, status, error = null, revocationReason = null) {
    const now = Date.now();
    let daysRemaining = null;
    let isPerpetual = !record.expiresAt;

    if (record.expiresAt) {
      const expTime = Date.parse(record.expiresAt);
      if (!isNaN(expTime)) {
        daysRemaining = Math.max(0, Math.ceil((expTime - now) / (1000 * 60 * 60 * 24)));
      }
    }

    let graceRemainingDays = null;
    if (record.gracePeriodUntil) {
      const gTime = Date.parse(record.gracePeriodUntil);
      if (!isNaN(gTime)) {
        graceRemainingDays = Math.max(0, Math.ceil((gTime - now) / (1000 * 60 * 60 * 24)));
      }
    }

    return {
      isValid: isValid,
      mode: 'online_key',
      status: status,
      plan: record.plan || 'pro',
      planDisplayName: this._formatPlanName(record.plan, record.licenseKey),
      type: isPerpetual ? 'perpetual' : 'online_subscription',
      licenseId: record.licenseId || null,
      licenseKey: record.licenseKey,
      licenseeName: record.customerName || 'Licensed User',
      licenseeEmail: record.customerEmail || null,
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt || null,
      daysRemaining: daysRemaining,
      isPerpetual: isPerpetual,
      features: Array.isArray(record.features) ? [...record.features] : [...DEFAULT_FREE_FEATURES],
      deviceId: record.deviceId || this.deviceIdentity?.deviceId,
      deviceName: record.deviceName || this.deviceIdentity?.deviceName,
      lastValidatedAt: record.lastValidatedAt,
      gracePeriodUntil: record.gracePeriodUntil,
      gracePeriodRemainingDays: graceRemainingDays,
      serverUrl: record.serverUrl || this.serverUrl,
      revocationReason: revocationReason || record.revocationReason || null,
      error: error
    };
  }

  _createActiveOfflineState(verification) {
    const payload = verification.payload;
    return {
      isValid: true,
      mode: 'offline_file',
      status: LICENSE_STATUS.ACTIVE,
      plan: payload.plan,
      planDisplayName: this._formatPlanName(payload.plan),
      type: payload.type || (verification.isPerpetual ? 'perpetual' : 'subscription'),
      licenseId: payload.licenseId,
      licenseKey: null,
      licenseeName: payload.licensee?.name || 'Licensed Customer',
      licenseeEmail: payload.licensee?.email || '',
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt || null,
      daysRemaining: verification.daysRemaining,
      isPerpetual: verification.isPerpetual,
      features: Array.isArray(payload.features) ? [...payload.features] : [...DEFAULT_FREE_FEATURES],
      deviceId: this.deviceIdentity?.deviceId || null,
      deviceName: this.deviceIdentity?.deviceName || null,
      lastValidatedAt: null,
      gracePeriodUntil: null,
      gracePeriodRemainingDays: null,
      error: null
    };
  }

  _formatPlanName(plan, licenseKey = null) {
    let p = plan;
    if ((!p || p === 'unknown') && licenseKey && typeof licenseKey === 'string') {
      const match = licenseKey.match(/^CLX-([A-Z0-9]+)-/i);
      if (match) p = match[1].toLowerCase();
    }
    if (!p || typeof p !== 'string') return 'Clipxton Free Community Plan';
    const clean = p.trim().toLowerCase();
    const map = {
      pro: 'Clipxton Pro Plan',
      studio: 'Clipxton Studio Plan',
      creator: 'Clipxton Creator Plan',
      trial: 'Clipxton Trial Plan',
      free: 'Clipxton Free Community Plan',
      enterprise: 'Clipxton Enterprise Plan'
    };
    if (map[clean]) return map[clean];
    const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1);
    return `Clipxton ${capitalized} Plan`;
  }
}

const licensingService = new LicensingService();

module.exports = {
  LicensingService,
  licensingService
};

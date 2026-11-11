/**
 * Clipxton Online Licensing Client
 * 
 * Communicates with the Cloudflare Worker backend for:
 * - Device Activation
 * - Background License Validation
 * - Device Deactivation
 * - Clipxton AI Managed Cloud Status & Generation
 */

class OnlineLicenseClient {
  constructor(timeoutMs = 10000) {
    this.timeoutMs = timeoutMs;
  }

  async _request(serverUrl, endpoint, method = 'POST', body = null, customTimeout = null) {
    const cleanBase = (serverUrl || '').replace(/\/+$/, '');
    const fullUrl = `${cleanBase}${endpoint}`;

    const timeout = customTimeout || this.timeoutMs;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const res = await fetch(fullUrl, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Clipxton-Desktop-Client/2.0.0'
        },
        body: body ? JSON.stringify(body) : null,
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      const data = await res.json().catch(() => ({}));

      return {
        ok: res.ok,
        status: res.status,
        data: data,
        isNetworkError: false,
        error: !res.ok ? (data.error || `HTTP ${res.status}`) : null
      };
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err.name === 'AbortError';
      const msg = isTimeout 
        ? 'Connection timed out while reaching server.'
        : `Network connectivity error: ${err.message}`;

      return {
        ok: false,
        status: 0,
        data: null,
        isNetworkError: true,
        error: msg
      };
    }
  }

  /**
   * Activates a license key on the current device.
   */
  async activate(serverUrl, licenseKey, deviceIdentity, appVersion = '2.0.0') {
    return this._request(serverUrl, '/api/v1/activate', 'POST', {
      license_key: licenseKey,
      device_id: deviceIdentity.deviceId,
      device_name: deviceIdentity.deviceName,
      platform: deviceIdentity.platform,
      app_version: appVersion
    });
  }

  /**
   * Validates an existing device activation against the server.
   */
  async validate(serverUrl, licenseKey, deviceId, appVersion = '2.0.0') {
    return this._request(serverUrl, '/api/v1/validate', 'POST', {
      license_key: licenseKey,
      device_id: deviceId,
      app_version: appVersion
    });
  }

  /**
   * Deactivates the current device on the server.
   */
  async deactivate(serverUrl, licenseKey, deviceId) {
    return this._request(serverUrl, '/api/v1/deactivate', 'POST', {
      license_key: licenseKey,
      device_id: deviceId
    });
  }

  /**
   * Health check
   */
  async checkHealth(serverUrl) {
    return this._request(serverUrl, '/api/v1/health', 'GET');
  }

  /**
   * Checks status of managed Clipxton AI on the server
   */
  async getAiStatus(serverUrl) {
    return this._request(serverUrl, '/api/v1/ai/status', 'GET', null, 8000);
  }

  /**
   * Generates clips using managed Clipxton AI (Cloudflare Worker -> Gemini)
   */
  async generateAiClips(serverUrl, licenseKey, deviceId, payload) {
    return this._request(serverUrl, '/api/v1/ai/clips', 'POST', {
      license_key: licenseKey,
      device_id: deviceId,
      prompt_text: payload.prompt_text,
      transcript_text: payload.transcript_text,
      media_duration_ms: payload.media_duration_ms || 0,
      genre: payload.genre || 'general',
      clip_count: payload.clip_count || 5,
      min_duration_sec: payload.min_duration_sec || 15,
      max_duration_sec: payload.max_duration_sec || 60,
      content_type: payload.content_type || 'podcast',
      custom_style: payload.custom_style || payload.find_moment || '',
      model: payload.model || 'openrouter/free'
    }, 65000); // 65-second timeout for LLM generation
  }
}

module.exports = {
  OnlineLicenseClient,
  onlineLicenseClient: new OnlineLicenseClient()
};

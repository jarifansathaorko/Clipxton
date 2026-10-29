/**
 * Secure Credential & AI Configuration Store
 * 
 * Protects user BYOK API keys (OpenAI, Anthropic Claude, Google Gemini):
 * 1. Encrypts credentials at rest using Electron's safeStorage (Windows DPAPI).
 * 2. Provides AES-256-GCM fallback for headless test runners.
 * 3. Never returns unmasked keys to the renderer process.
 * 4. Manages active AI mode ('clipxton_ai', 'byok', 'manual_handoff').
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

// Standard model catalogs per provider
const DEFAULT_PROVIDER_MODELS = {
  openai: [
    'gpt-4o',
    'gpt-4o-mini',
    'gpt-4-turbo',
    'o1-mini'
  ],
  claude: [
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
    'claude-3-opus-20240229'
  ],
  gemini: [
    'gemini-1.5-flash',
    'gemini-1.5-pro',
    'gemini-2.0-flash'
  ]
};

const DEFAULT_MODELS = {
  openai: 'gpt-4o',
  claude: 'claude-3-5-sonnet-20241022',
  gemini: 'gemini-1.5-flash'
};

class SecureKeyStore {
  constructor(customStoragePath = null, electronModule = null) {
    this.electron = electronModule;
    this.customPath = customStoragePath;
    this._cache = null;
  }

  _getStoragePath() {
    if (this.customPath) return this.customPath;
    try {
      const electron = this.electron || require('electron');
      const app = electron.app || (electron.remote && electron.remote.app);
      if (app && typeof app.getPath === 'function') {
        return path.join(app.getPath('userData'), 'clipxton_ai_credentials.json');
      }
    } catch (_) {}
    return path.join(os.homedir(), '.clipxton', 'clipxton_ai_credentials.json');
  }

  _getSafeStorage() {
    try {
      const electron = this.electron || require('electron');
      if (electron && electron.safeStorage && electron.safeStorage.isEncryptionAvailable()) {
        return electron.safeStorage;
      }
    } catch (_) {}
    return null;
  }

  _getFallbackKey() {
    // Machine & user specific key for fallback when safeStorage is unavailable
    const machineSeed = `${os.hostname()}-${os.userInfo().username}-clipxton-byok-v1`;
    return crypto.scryptSync(machineSeed, 'clipxton_salt_2026', 32);
  }

  _encrypt(plaintext) {
    if (!plaintext) return '';
    const safeStorage = this._getSafeStorage();
    if (safeStorage) {
      const buf = safeStorage.encryptString(plaintext);
      return 'ss:' + buf.toString('base64');
    }
    // Fallback: AES-256-GCM
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this._getFallbackKey(), iv);
    let enc = cipher.update(plaintext, 'utf8', 'base64');
    enc += cipher.final('base64');
    const tag = cipher.getAuthTag();
    return 'gcm:' + iv.toString('base64') + ':' + tag.toString('base64') + ':' + enc;
  }

  _decrypt(ciphertext) {
    if (!ciphertext || typeof ciphertext !== 'string') return '';
    try {
      if (ciphertext.startsWith('ss:')) {
        const safeStorage = this._getSafeStorage();
        if (!safeStorage) return '';
        const buf = Buffer.from(ciphertext.slice(3), 'base64');
        return safeStorage.decryptString(buf);
      }
      if (ciphertext.startsWith('gcm:')) {
        const parts = ciphertext.split(':');
        if (parts.length !== 4) return '';
        const iv = Buffer.from(parts[1], 'base64');
        const tag = Buffer.from(parts[2], 'base64');
        const enc = parts[3];
        const decipher = crypto.createDecipheriv('aes-256-gcm', this._getFallbackKey(), iv);
        decipher.setAuthTag(tag);
        let dec = decipher.update(enc, 'base64', 'utf8');
        dec += decipher.final('utf8');
        return dec;
      }
    } catch (err) {
      console.warn('Failed to decrypt stored AI key:', err.message);
    }
    return '';
  }

  _maskKey(key) {
    if (!key || typeof key !== 'string') return '';
    const clean = key.trim();
    if (clean.length <= 8) return '••••••••';
    const prefix = clean.slice(0, Math.min(4, Math.floor(clean.length / 4)));
    const suffix = clean.slice(-4);
    return `${prefix}••••••••${suffix}`;
  }

  _load() {
    if (this._cache) return this._cache;
    const filePath = this._getStoragePath();
    const defaultData = {
      version: 1,
      activeMode: 'byok', // 'clipxton_ai' | 'byok' | 'manual_handoff'
      activeProvider: 'openai',
      providers: {
        openai: { encryptedKey: '', selectedModel: 'gpt-4o', customModels: [] },
        claude: { encryptedKey: '', selectedModel: 'claude-3-5-sonnet-20241022', customModels: [] },
        gemini: { encryptedKey: '', selectedModel: 'gemini-1.5-flash', customModels: [] }
      }
    };

    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        this._cache = {
          ...defaultData,
          ...parsed,
          providers: {
            ...defaultData.providers,
            ...(parsed.providers || {})
          }
        };
        return this._cache;
      } catch (e) {
        console.warn('Failed to parse ai credentials file, recreating default:', e.message);
      }
    }

    this._cache = defaultData;
    return this._cache;
  }

  _save() {
    if (!this._cache) return;
    const filePath = this._getStoragePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(this._cache, null, 2), 'utf8');
  }

  getActiveMode() {
    return this._load().activeMode || 'byok';
  }

  setActiveMode(mode) {
    const valid = ['clipxton_ai', 'byok', 'manual_handoff'];
    if (!valid.includes(mode)) {
      throw new Error(`Invalid AI generation mode: ${mode}`);
    }
    const data = this._load();
    data.activeMode = mode;
    this._save();
    return data.activeMode;
  }

  getActiveProvider() {
    return this._load().activeProvider || 'openai';
  }

  setActiveProvider(provider) {
    const valid = ['openai', 'claude', 'gemini'];
    if (!valid.includes(provider)) {
      throw new Error(`Invalid provider: ${provider}`);
    }
    const data = this._load();
    data.activeProvider = provider;
    this._save();
    return data.activeProvider;
  }

  saveKey(provider, rawApiKey, selectedModel = null) {
    const valid = ['openai', 'claude', 'gemini'];
    if (!valid.includes(provider)) {
      throw new Error(`Unsupported provider: ${provider}`);
    }
    const cleanKey = (rawApiKey || '').trim();
    if (!cleanKey) {
      throw new Error('API key cannot be empty.');
    }

    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = { encryptedKey: '', selectedModel: DEFAULT_MODELS[provider], customModels: [] };
    }

    data.providers[provider].encryptedKey = this._encrypt(cleanKey);
    if (selectedModel) {
      data.providers[provider].selectedModel = selectedModel;
    } else if (!data.providers[provider].selectedModel) {
      data.providers[provider].selectedModel = DEFAULT_MODELS[provider];
    }

    this._save();
    return {
      success: true,
      provider,
      hasKey: true,
      maskedKey: this._maskKey(cleanKey),
      selectedModel: data.providers[provider].selectedModel
    };
  }

  getKey(provider) {
    const data = this._load();
    const item = data.providers?.[provider];
    if (!item || !item.encryptedKey) return null;
    return this._decrypt(item.encryptedKey);
  }

  removeKey(provider) {
    const data = this._load();
    if (data.providers?.[provider]) {
      data.providers[provider].encryptedKey = '';
      this._save();
    }
    return { success: true, provider, hasKey: false, maskedKey: '' };
  }

  getSelectedModel(provider) {
    const data = this._load();
    return data.providers?.[provider]?.selectedModel || DEFAULT_MODELS[provider] || '';
  }

  setSelectedModel(provider, model) {
    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = { encryptedKey: '', selectedModel: model, customModels: [] };
    } else {
      data.providers[provider].selectedModel = model;
    }
    this._save();
    return data.providers[provider].selectedModel;
  }

  setDiscoveredModels(provider, modelList) {
    if (!Array.isArray(modelList)) return;
    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = { encryptedKey: '', selectedModel: DEFAULT_MODELS[provider], customModels: [] };
    }
    data.providers[provider].customModels = Array.from(new Set(modelList));
    this._save();
  }

  /**
   * Safe public configuration payload suitable for IPC delivery to the renderer
   */
  getPublicConfig() {
    const data = this._load();
    const result = {
      activeMode: data.activeMode || 'byok',
      activeProvider: data.activeProvider || 'openai',
      providers: {}
    };

    for (const [p, conf] of Object.entries(data.providers || {})) {
      const rawKey = this.getKey(p);
      const hasKey = Boolean(rawKey && rawKey.length > 5);
      const standardModels = DEFAULT_PROVIDER_MODELS[p] || [];
      const customModels = Array.isArray(conf.customModels) ? conf.customModels : [];
      const allModels = Array.from(new Set([...standardModels, ...customModels]));

      result.providers[p] = {
        hasKey,
        maskedKey: hasKey ? this._maskKey(rawKey) : '',
        selectedModel: conf.selectedModel || DEFAULT_MODELS[p] || '',
        availableModels: allModels
      };
    }

    return result;
  }
}

module.exports = {
  SecureKeyStore,
  DEFAULT_PROVIDER_MODELS,
  DEFAULT_MODELS
};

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

// User requested curated model catalogs matching UI screenshots
const MODEL_CATALOG = {
  openrouter: [
    { id: 'openrouter/free', label: 'OpenRouter Free Router', desc: 'Automatically selects an available free model' }
  ],
  gemini: [
    { id: 'gemini-3.8-flash', label: '3.8 Flash', desc: 'All-around help' },
    { id: 'gemini-3.5-flash-lite', label: '3.5 Flash-Lite', desc: 'Fastest answers' },
    { id: 'gemini-3.1-pro-preview', label: '3.1 Pro', desc: 'Advanced reasoning' },
    { id: 'gemini-4-argon', label: '4 Argon', desc: 'Complex tasks' }
  ],
  openai: [
    { id: 'gpt-6-luna', label: '6 Luna', desc: 'Default recommended' },
    { id: 'gpt-5.6-terra', label: '5.6 Terra', desc: 'High efficiency' },
    { id: 'gpt-5.6-luna', label: '5.6 Luna', desc: 'Fast response' }
  ],
  claude: [
    { id: 'claude-sonnet-5.5', label: 'Sonnet 5.5', desc: 'Most efficient for simpler tasks' },
    { id: 'claude-haiku-5.5', label: 'Haiku 5.5', desc: 'Fastest for quick answers' },
    { id: 'claude-sonnet-5', label: 'Sonnet 5', desc: 'Advanced reasoning' },
    { id: 'claude-sonnet-4.6', label: 'Sonnet 4.6', desc: 'Balanced performance' }
  ]
};

// Standard model catalogs per provider - user-requested models prioritized first
const DEFAULT_PROVIDER_MODELS = {
  openrouter: ['openrouter/free'],
  openai: [
    'gpt-6-luna',
    'gpt-5.6-terra',
    'gpt-5.6-luna',
    'gpt-4o',
    'gpt-4o-mini',
    'o1-mini',
    'gpt-4-turbo'
  ],
  claude: [
    'claude-sonnet-5.5',
    'claude-haiku-5.5',
    'claude-sonnet-5',
    'claude-sonnet-4.6',
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
    'claude-3-opus-20240229'
  ],
  gemini: [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-pro-preview',
    'gemini-4-argon',
    'gemini-1.5-pro',
    'gemini-1.5-flash'
  ]
};

const DEFAULT_MODELS = {
  openrouter: 'openrouter/free',
  openai: 'gpt-6-luna',
  claude: 'claude-sonnet-5.5',
  gemini: 'gemini-3.8-flash'
};

function sanitizeProviderModels(provider, modelList) {
  if (provider === 'openrouter') {
    const discovered = Array.isArray(modelList)
      ? modelList.filter(m => typeof m === 'string' && /^[a-z0-9][a-z0-9._-]{0,80}\/[a-z0-9][a-z0-9._:-]{0,120}$/i.test(m))
      : [];
    return ['openrouter/free', ...new Set(discovered.filter(m => m !== 'openrouter/free'))].slice(0, 201);
  }
  const standard = DEFAULT_PROVIDER_MODELS[provider] || [];
  if (!Array.isArray(modelList) || modelList.length === 0) return standard;

  const allowed = new Set(standard);
  const present = new Set(modelList.filter(m => allowed.has(m)));
  const filtered = standard.filter(m => present.has(m));
  return filtered.length > 0 ? filtered : standard;
}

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
      activeMode: 'clipxton_ai', // 'clipxton_ai' | 'byok' | 'manual_handoff'
      activeProvider: 'openrouter',
      providers: {
        openrouter: { encryptedKey: '', selectedModel: 'openrouter/free', customModels: ['openrouter/free'] },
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
        // Auto-heal: sanitize any invalid legacy models persisted in user data
        for (const [p, conf] of Object.entries(this._cache.providers)) {
          conf.customModels = sanitizeProviderModels(p, conf.customModels);
          if (!conf.selectedModel || (!sanitizeProviderModels(p, conf.customModels).includes(conf.selectedModel)) || (p !== 'openrouter' && !DEFAULT_PROVIDER_MODELS[p]?.includes(conf.selectedModel))) {
            conf.selectedModel = DEFAULT_MODELS[p] || conf.customModels[0] || '';
          }
        }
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
    return this._load().activeMode || 'clipxton_ai';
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
    return this._load().activeProvider || 'openrouter';
  }

  setActiveProvider(provider) {
    const valid = ['openai', 'claude', 'gemini', 'openrouter'];
    if (!valid.includes(provider)) {
      throw new Error(`Invalid provider: ${provider}`);
    }
    const data = this._load();
    data.activeProvider = provider;
    this._save();
    return data.activeProvider;
  }

  saveKey(provider, rawApiKey, selectedModel = null, keyName = null) {
    const valid = ['openai', 'claude', 'gemini', 'openrouter'];
    if (!valid.includes(provider)) {
      throw new Error(`Unsupported provider: ${provider}`);
    }
    const cleanKey = (rawApiKey || '').trim();
    if (!cleanKey) {
      throw new Error('API key cannot be empty.');
    }

    const defaultNames = {
      gemini: 'Google Gemini Key',
      openai: 'OpenAI ChatGPT Key',
      claude: 'Anthropic Claude Key',
      openrouter: 'OpenRouter API Key'
    };

    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = {
        keyName: keyName ? String(keyName).trim() : defaultNames[provider],
        encryptedKey: '',
        selectedModel: DEFAULT_MODELS[provider],
        customModels: []
      };
    }

    data.providers[provider].encryptedKey = this._encrypt(cleanKey);
    if (keyName && String(keyName).trim()) {
      data.providers[provider].keyName = String(keyName).trim();
    } else if (!data.providers[provider].keyName) {
      data.providers[provider].keyName = defaultNames[provider];
    }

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
      keyName: data.providers[provider].keyName,
      maskedKey: this._maskKey(cleanKey),
      selectedModel: data.providers[provider].selectedModel
    };
  }

  setKeyName(provider, name) {
    const valid = ['openai', 'claude', 'gemini', 'openrouter'];
    if (!valid.includes(provider)) {
      throw new Error(`Unsupported provider: ${provider}`);
    }
    const defaultNames = {
      gemini: 'Google Gemini Key',
      openai: 'OpenAI ChatGPT Key',
      claude: 'Anthropic Claude Key',
      openrouter: 'OpenRouter API Key'
    };
    const cleanName = String(name || '').trim();
    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = {
        keyName: cleanName || defaultNames[provider],
        encryptedKey: '',
        selectedModel: DEFAULT_MODELS[provider],
        customModels: []
      };
    } else {
      data.providers[provider].keyName = cleanName || defaultNames[provider];
    }
    this._save();
    return data.providers[provider].keyName;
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
    const valid = DEFAULT_PROVIDER_MODELS[provider] || [];
    const isOpenRouterModel = provider === 'openrouter' && sanitizeProviderModels(provider, [model]).includes(model);
    const chosen = (valid.includes(model) || isOpenRouterModel) ? model : (DEFAULT_MODELS[provider] || valid[0] || '');
    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = { encryptedKey: '', selectedModel: chosen, customModels: [] };
    } else {
      data.providers[provider].selectedModel = chosen;
    }
    this._save();
    return data.providers[provider].selectedModel;
  }

  setDiscoveredModels(provider, modelList) {
    if (!Array.isArray(modelList)) return;
    const cleanList = sanitizeProviderModels(provider, modelList);
    const data = this._load();
    if (!data.providers[provider]) {
      data.providers[provider] = { encryptedKey: '', selectedModel: DEFAULT_MODELS[provider], customModels: [] };
    }
    data.providers[provider].customModels = cleanList;
    if (!cleanList.includes(data.providers[provider].selectedModel) || (provider !== 'openrouter' && !DEFAULT_PROVIDER_MODELS[provider]?.includes(data.providers[provider].selectedModel))) {
      data.providers[provider].selectedModel = DEFAULT_MODELS[provider] || cleanList[0];
    }
    this._save();
  }

  /**
   * Safe public configuration payload suitable for IPC delivery to the renderer
   */
  getPublicConfig() {
    const data = this._load();
    const defaultNames = {
      gemini: 'Google Gemini Key',
      openai: 'OpenAI ChatGPT Key',
      claude: 'Anthropic Claude Key',
      openrouter: 'OpenRouter API Key'
    };
    const result = {
      activeMode: data.activeMode || 'clipxton_ai',
      activeProvider: data.activeProvider || 'openrouter',
      modelCatalog: MODEL_CATALOG,
      providers: {}
    };

    for (const [p, conf] of Object.entries(data.providers || {})) {
      const rawKey = this.getKey(p);
      const hasKey = Boolean(rawKey && rawKey.length > 5);
      const cleanModels = sanitizeProviderModels(p, conf.customModels);
      let selModel = conf.selectedModel;
      if (!selModel || !cleanModels.includes(selModel) || (p !== 'openrouter' && !DEFAULT_PROVIDER_MODELS[p]?.includes(selModel))) {
        selModel = DEFAULT_MODELS[p] || cleanModels[0] || '';
      }

      result.providers[p] = {
        hasKey,
        keyName: conf.keyName || defaultNames[p] || p.toUpperCase(),
        maskedKey: hasKey ? this._maskKey(rawKey) : '',
        selectedModel: selModel,
        availableModels: cleanModels
      };
    }

    return result;
  }
}

module.exports = {
  SecureKeyStore,
  DEFAULT_PROVIDER_MODELS,
  DEFAULT_MODELS,
  MODEL_CATALOG
};

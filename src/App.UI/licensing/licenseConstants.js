/**
 * Clipxton Offline Licensing Constants and Embedded Public Key
 * 
 * SECURITY ARCHITECTURE NOTE:
 * Only the public verification key (SPKI PEM) is embedded in this client module.
 * The private signing key is stored securely in developer infrastructure
 * and is NEVER distributed with the application binary.
 */

const PRODUCT_ID = 'clipxton';
const SCHEMA_VERSION = 1;

// Embedded Ed25519 Public Verification Key (SPKI PEM)
const EMBEDDED_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAzDuIqj08Y52RrtSMcGntOY41EV1cj4v0jwsvxmi225g=
-----END PUBLIC KEY-----`;

const LICENSE_STATUS = Object.freeze({
  ACTIVE: 'active',
  EXPIRED: 'expired',
  INVALID: 'invalid',
  UNLICENSED: 'unlicensed',
  GRACE_PERIOD: 'grace_period',
  GRACE_EXPIRED: 'grace_expired',
  REVOKED: 'revoked',
  DEACTIVATED: 'deactivated',
  REGENERATED: 'regenerated'
});

const LICENSE_PLANS = Object.freeze({
  OPEN_SOURCE: 'open_source',
  FREE: 'free',
  TRIAL: 'trial',
  CREATOR: 'creator',
  PRO: 'pro',
  STUDIO: 'studio'
});

const FEATURES = Object.freeze({
  CLOUD_AI: 'cloud_ai',
  BATCH_EXPORT: 'batch_export',
  EXPORT_4K: 'export_4k',
  ALL_SUBTITLES: 'all_subtitles',
  PRO_AUDIO: 'pro_audio',
  UNLIMITED_PROJECTS: 'unlimited_projects'
});

const DEFAULT_FREE_FEATURES = Object.freeze([
  'single_export',
  'standard_subtitles',
  'manual_handoff'
]);

const OPEN_SOURCE_FEATURES = Object.freeze([
  'single_export',
  'standard_subtitles',
  'manual_handoff',
  FEATURES.CLOUD_AI,
  FEATURES.BATCH_EXPORT,
  FEATURES.EXPORT_4K,
  FEATURES.ALL_SUBTITLES,
  FEATURES.PRO_AUDIO,
  FEATURES.UNLIMITED_PROJECTS
]);

// Maximum permitted clock skew for issue date (24 hours in milliseconds)
const CLOCK_SKEW_TOLERANCE_MS = 24 * 60 * 60 * 1000;

// Online Licensing Configuration (Cloudflare Workers endpoint)
const PERIODIC_VALIDATION_INTERVAL_MS = 20 * 1000; // Real-time security sync every 20 seconds when online
const DEFAULT_LICENSING_SERVER_URL = process.env.CLIPXTON_LICENSING_SERVER || 'https://clipxton-licensing.jarif-aorko.workers.dev';

module.exports = {
  PRODUCT_ID,
  SCHEMA_VERSION,
  EMBEDDED_PUBLIC_KEY_PEM,
  LICENSE_STATUS,
  LICENSE_PLANS,
  FEATURES,
  DEFAULT_FREE_FEATURES,
  OPEN_SOURCE_FEATURES,
  CLOCK_SKEW_TOLERANCE_MS,
  PERIODIC_VALIDATION_INTERVAL_MS,
  DEFAULT_LICENSING_SERVER_URL
};

/**
 * Cryptographic helpers for Cloudflare Workers & Node.js
 * Implemented using the standard Web Crypto API (crypto.subtle).
 */

const KEY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Computes SHA-256 hash of a string, returning a lowercase hex string.
 * @param {string} text 
 * @returns {Promise<string>}
 */
async function hashSha256(text) {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Constant-time hex string comparison to mitigate timing attacks.
 * @param {string} a 
 * @param {string} b 
 * @returns {boolean}
 */
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a random alphanumeric segment using cryptographically secure randomness.
 * @param {number} length 
 * @returns {string}
 */
function randomSegment(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let result = '';
  for (let i = 0; i < length; i++) {
    result += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  return result;
}

/**
 * Generates a customer-facing license key in standard format:
 * CLX-[PLAN]-[XXXX]-[XXXX]-[XXXX] for Clipxton
 * HEX-PRO-[XXXX]-[XXXX]-[XXXX] for Hexton Scheduler
 * HEX-SUITE-[XXXX]-[XXXX]-[XXXX] for All-Access Suite
 * @param {string} plan - 'pro', 'scheduler', 'suite', 'studio', etc.
 * @returns {string}
 */
function generateLicenseKey(plan = 'PRO') {
  const p = String(plan).toLowerCase();
  let prefix = 'CLX';
  let tier = 'PRO';

  if (p === 'scheduler' || p === 'hexton' || p.includes('sched')) {
    prefix = 'HEX';
    tier = 'PRO';
  } else if (p === 'suite' || p === 'bundle' || p === 'all') {
    prefix = 'HEX';
    tier = 'SUITE';
  } else {
    prefix = 'CLX';
    tier = plan.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'PRO';
  }

  const seg1 = randomSegment(4);
  const seg2 = randomSegment(4);
  const seg3 = randomSegment(4);
  return `${prefix}-${tier}-${seg1}-${seg2}-${seg3}`;
}

/**
 * Generates a secure random hex token (for sessions, IDs, etc.).
 * @param {number} byteLength 
 * @returns {string}
 */
function generateSecureToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Hashes an administrator password using PBKDF2-SHA256 (100,000 iterations).
 * @param {string} password 
 * @param {string} [saltHex] - Optional salt in hex; generates new 16-byte salt if omitted
 * @returns {Promise<{hash: string, salt: string}>}
 */
async function hashPassword(password, saltHex = null) {
  let saltBytes;
  if (saltHex) {
    const pairs = saltHex.match(/.{1,2}/g) || [];
    saltBytes = new Uint8Array(pairs.map(p => parseInt(p, 16)));
  } else {
    saltBytes = new Uint8Array(16);
    crypto.getRandomValues(saltBytes);
  }

  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );

  const hashHex = Array.from(new Uint8Array(derivedBits))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  const finalSaltHex = Array.from(saltBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  return { hash: hashHex, salt: finalSaltHex };
}

/**
 * Verifies an input password against stored PBKDF2 hash and salt.
 * @param {string} password 
 * @param {string} storedHash 
 * @param {string} salt 
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, storedHash, salt) {
  const { hash } = await hashPassword(password, salt);
  return timingSafeEqual(hash, storedHash);
}

/**
 * Deterministic JSON canonicalization for digital signatures.
 * @param {any} obj 
 * @returns {string}
 */
function canonicalizeJson(obj) {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(item => canonicalizeJson(item)).join(',') + ']';
  }
  const sortedKeys = Object.keys(obj).sort();
  return '{' + sortedKeys.map(k => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',') + '}';
}

export {
  hashSha256,
  timingSafeEqual,
  generateLicenseKey,
  generateSecureToken,
  hashPassword,
  verifyPassword,
  canonicalizeJson
};

export default {
  hashSha256,
  timingSafeEqual,
  generateLicenseKey,
  generateSecureToken,
  hashPassword,
  verifyPassword,
  canonicalizeJson
};

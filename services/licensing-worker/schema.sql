-- Clipxton Cloudflare D1 Database Schema
-- Hybrid Online Licensing System (Free Plan Compatible)

-- 1. Licenses Table
CREATE TABLE IF NOT EXISTS licenses (
    id TEXT PRIMARY KEY,                       -- UUID v4
    license_key_hash TEXT UNIQUE NOT NULL,      -- SHA-256 hex hash of the raw license key
    license_key_prefix TEXT NOT NULL,          -- Safe display prefix (e.g. CLX-PRO-7A2F)
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    plan TEXT NOT NULL DEFAULT 'pro',          -- 'pro', 'studio', 'creator', 'trial'
    duration_type TEXT NOT NULL,               -- '30d', '90d', '1y', '2y', 'perpetual'
    max_devices INTEGER NOT NULL DEFAULT 2,     -- Maximum allowed concurrent active devices
    status TEXT NOT NULL DEFAULT 'active',      -- 'active', 'revoked', 'expired'
    issued_at TEXT NOT NULL,                   -- ISO-8601 timestamp
    expires_at TEXT,                           -- ISO-8601 timestamp (NULL for perpetual)
    revoked_at TEXT,                           -- ISO-8601 timestamp (if revoked)
    revocation_reason TEXT,
    features_json TEXT NOT NULL,               -- JSON array of granted features
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- 2. Device Activations Table
CREATE TABLE IF NOT EXISTS activations (
    id TEXT PRIMARY KEY,                       -- UUID v4
    license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,                   -- Client persistent hardware/machine ID
    device_name TEXT NOT NULL,                 -- Friendly hostname (e.g. "Studio-PC")
    platform TEXT,                             -- 'win32', 'darwin', 'linux'
    app_version TEXT,                          -- e.g. "1.0.0"
    status TEXT NOT NULL DEFAULT 'active',      -- 'active', 'deactivated'
    activated_at TEXT NOT NULL,                -- ISO-8601 timestamp
    last_validated_at TEXT NOT NULL,           -- ISO-8601 timestamp of last online check-in
    ip_address TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(license_id, device_id)
);

-- 3. Administrator Accounts Table
CREATE TABLE IF NOT EXISTS admin_users (
    id TEXT PRIMARY KEY,                       -- UUID v4
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,               -- PBKDF2-SHA256 hex hash
    salt TEXT NOT NULL,                        -- Random salt hex string
    created_at TEXT NOT NULL,
    last_login_at TEXT
);

-- 4. Admin Sessions Table
CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,               -- SHA-256 hash of the session token
    admin_user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,                  -- ISO-8601 timestamp (e.g. 7 days from login)
    created_at TEXT NOT NULL
);

-- 5. Audit Log Table for Administrative Actions
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,                       -- UUID v4
    admin_username TEXT NOT NULL,
    action TEXT NOT NULL,                      -- 'CREATE_LICENSE', 'REVOKE_LICENSE', 'EXTEND_LICENSE', 'RESET_DEVICES', etc.
    target_type TEXT NOT NULL,                 -- 'license', 'activation', 'admin'
    target_id TEXT NOT NULL,
    details_json TEXT,                         -- JSON snapshot of changes
    ip_address TEXT,
    timestamp TEXT NOT NULL
);

-- 6. AI Usage and Request Log Table
CREATE TABLE IF NOT EXISTS ai_usage (
    id TEXT PRIMARY KEY,                       -- UUID v4
    license_id TEXT REFERENCES licenses(id) ON DELETE SET NULL,
    device_id TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'gemini',   -- Server provider e.g. 'gemini'
    model TEXT NOT NULL,                       -- e.g. 'gemini-1.5-flash'
    prompt_chars INTEGER NOT NULL DEFAULT 0,
    completion_chars INTEGER NOT NULL DEFAULT 0,
    clip_count INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'success',    -- 'success', 'rate_limited', 'error'
    error_code TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL                   -- ISO-8601 timestamp
);

-- Indexes for high-performance zero-cost queries
CREATE INDEX IF NOT EXISTS idx_licenses_key_hash ON licenses(license_key_hash);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);
CREATE INDEX IF NOT EXISTS idx_licenses_customer ON licenses(customer_name);
CREATE INDEX IF NOT EXISTS idx_activations_license_status ON activations(license_id, status);
CREATE INDEX IF NOT EXISTS idx_activations_device ON activations(device_id);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp);
CREATE INDEX IF NOT EXISTS idx_ai_usage_license ON ai_usage(license_id);
-- 7. Regenerated License Keys History
CREATE TABLE IF NOT EXISTS regenerated_keys (
    old_key_hash TEXT PRIMARY KEY,
    license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
    regenerated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_regenerated_keys_license ON regenerated_keys(license_id);
CREATE INDEX IF NOT EXISTS idx_ai_usage_device_time ON ai_usage(device_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created_at);

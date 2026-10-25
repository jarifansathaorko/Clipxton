# Clipxton Hybrid Online Licensing Guide & Cloudflare Deployment Manual

## 1. Executive Summary & Zero-Cost Architecture

Clipxton features a **hybrid online + offline licensing system** providing commercial software monetization at **$0/month recurring hosting cost** with zero vendor lock-in.

The infrastructure targets the **Cloudflare Workers Free Tier** and **Cloudflare D1 Free Tier**:
- **Hosting & Compute**: Serverless Cloudflare Worker on your free `workers.dev` subdomain (e.g. `https://clipxton-licensing.<your-subdomain>.workers.dev`). No custom domain, VPS, or server management required.
- **Relational Database**: Serverless SQLite-based Cloudflare D1 database storing hashed license keys, device activation records, admin credentials, and audit logs.
- **Administration UI**: A responsive, dark-themed Fluent administration console embedded directly within the Cloudflare Worker (`/admin`), requiring no external website hosting.
- **Desktop Client**: Electron host with a documented **7-day offline grace period**, non-blocking background validation, and dual-mode support for both **Online License Keys** and air-gapped **Offline Signed Files** (`.clipx-license`).

```
+-----------------------------------------------------------------------------------------------+
|                               CLOUDFLARE FREE TIER INFRASTRUCTURE                             |
|                                                                                               |
|  [Cloudflare Worker: clipxton-licensing] (100,000 requests/day free)                          |
|  ├── GET /admin                  -> Responsive Single-Page Admin Dashboard                    |
|  ├── POST /api/admin/*           -> Admin API (PBKDF2 auth, License Management, Audit Logs)    |
|  └── POST /api/v1/*              -> Client API (/activate, /validate, /deactivate)            |
|                                                                                               |
|  [Cloudflare D1: clipxton-licensing-db] (5,000,000 read rows/day, 100,000 write rows/day)   |
|  ├── licenses                    -> Hashed keys (SHA-256), plans, expiry, max_devices         |
|  ├── activations                 -> Device bindings (device_id, last_validated_at, status)    |
|  ├── admin_users & sessions      -> PBKDF2 hashed passwords, 7-day session tokens             |
|  └── audit_logs                  -> Tamper-evident admin action log                           |
+-----------------------------------------------+-----------------------------------------------+
                                                | HTTPS
                                                v
+-----------------------------------------------------------------------------------------------+
|                                 CLIPXTON DESKTOP APPLICATION                                  |
|                                                                                               |
|  LicensingService (Hybrid State Machine):                                                     |
|  ├── Mode A: Online Activated Key (CLX-PRO-XXXX-XXXX-XXXX)                                    |
|  │   ├── Device-bound seat registration                                                       |
|  │   ├── Documented 7-Day Offline Grace Period (uninterrupted project access during dropouts) |
|  │   └── Periodic background validation (every 6 hours, non-blocking)                         |
|  │                                                                                            |
|  └── Mode B: Offline Signed File (.clipx-license)                                             |
|      ├── Air-gapped verification using embedded Ed25519 public key                             |
|      └── Zero internet connectivity required                                                  |
+-----------------------------------------------------------------------------------------------+
```

---

## 2. Cloudflare Zero-Cost Deployment Guide

### Prerequisites
- A free Cloudflare account ([dash.cloudflare.com](https://dash.cloudflare.com)).
- Node.js 18+ installed on your developer machine.

### Step 1: Install Wrangler CLI
```bash
npm install -g wrangler
# or run via npx
```

### Step 2: Authenticate Wrangler
```bash
wrangler login
```
This opens your browser to authorize Wrangler with your free Cloudflare account.

### Step 3: Create the Free Cloudflare D1 Database
In the root of the project, navigate to the worker directory:
```bash
cd services/licensing-worker
wrangler d1 create clipxton-licensing-db
```
Wrangler will output your database configuration:
```
✅ Successfully created DB 'clipxton-licensing-db'
[[d1_databases]]
binding = "DB"
database_name = "clipxton-licensing-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

### Step 4: Configure `wrangler.toml`
Open [`services/licensing-worker/wrangler.toml`](file:///e:/project/Clipxton/services/licensing-worker/wrangler.toml) and paste the `database_id` generated in Step 3:
```toml
[[d1_databases]]
binding = "DB"
database_name = "clipxton-licensing-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  # <-- Paste your ID here
```

### Step 5: Initialize Database Schema (Migration)
Run the SQL schema migration against your remote D1 database:
```bash
wrangler d1 execute clipxton-licensing-db --remote --file=./schema.sql
```
This creates the `licenses`, `activations`, `admin_users`, `admin_sessions`, and `audit_logs` tables with all required performance indexes.

### Step 6: Configure Administrator Setup Secret
Set a secret token used exclusively for first-time administrator creation:
```bash
wrangler secret put ADMIN_SETUP_SECRET
# Enter a strong secret (e.g. MySecretBootstrapKey2026!)
```

### Step 7: Deploy the Worker
```bash
wrangler deploy
```
Wrangler will deploy your service and print your live URL:
```
Published clipxton-licensing:
  https://clipxton-licensing.jarif-aorko.workers.dev
```

---

## 3. First-Time Administrator Setup

1. Open your browser and navigate to the live console:
   ```
   https://clipxton-licensing.jarif-aorko.workers.dev/admin
   ```
2. Click **Run First-Admin Setup**.
3. Enter:
   - **Setup Secret**: The value you set for `ADMIN_SETUP_SECRET` in Step 6.
   - **Admin Username**: Your desired administrator handle (e.g. `owner`).
   - **Admin Password**: A strong password (min 8 characters).
4. Click **Create Administrator**.
5. Log in using your new credentials.

---

## 4. Administrator Console Manual

The private console provides full lifecycle management of Clipxton commercial licenses:

### 4.1 Issuing a License
1. Click **+ Issue New License**.
2. Enter:
   - **Customer Name**: Individual name or organization (e.g. `Jane Doe` / `Apex Studio`).
   - **Customer Email**: Optional receipt or contact address.
   - **Plan Tier**: `Clipxton Pro`, `Clipxton Studio`, `Clipxton Creator`, or `Evaluation Trial`.
   - **Duration**:
     - `30 Days` (Monthly subscription)
     - `90 Days` (Quarterly)
     - `1 Year` (Annual)
     - `2 Years` (Multi-year)
     - `Perpetual` (Lifetime - never expires)
   - **Allowed Devices**: Number of concurrent machines permitted (default: 2).
   - **Order Reference**: Optional invoice or Stripe/PayPal transaction ID.
3. Click **Generate License Key**.
4. The dialog displays the generated key (e.g. `CLX-PRO-7A2F-9B1C-E3D4`) with a one-click **Copy License Key** button.
   *(Note: The raw key is displayed once upon creation. Only its SHA-256 hash is saved in D1).*

### 4.2 Extending / Renewing a License
- In the licenses table, locate the customer and click **Extend**.
- Select the extension term (`30d`, `90d`, `1y`, `2y`, or `Perpetual`).
- The system automatically extends from the current expiration date (if active) or from today (if already expired) and resets status to `active`.

### 4.3 Resetting Device Activations
- If a customer replaces their laptop or reaches their device limit without access to their old computer, click **Reset Dev**.
- This deactivates all registered device slots for that license, allowing the customer to activate fresh machines immediately.

### 4.4 Revoking a License
- In cases of chargebacks, fraud, or cancellations, click **Revoke**.
- Enter an audit reason. The license is immediately marked `revoked`.
- The customer's desktop app will terminate access upon its next check-in.

### 4.5 Audit Log Verification
- Click the **Audit Logs** tab to inspect all actions, including timestamp, admin username, action type, target ID, and IP address.

---

## 5. Desktop Application Configuration

To point your Clipxton desktop application build to your Cloudflare Worker:

### Option A: Environment Variable (Recommended for testing)
```powershell
$env:CLIPXTON_LICENSING_SERVER = "https://clipxton-licensing.<your-subdomain>.workers.dev"
.\run.ps1
```

### Option B: Built-in Default
Update `DEFAULT_LICENSING_SERVER_URL` in [`src/App.UI/licensing/licenseConstants.js`](file:///e:/project/Clipxton/src/App.UI/licensing/licenseConstants.js):
```javascript
const DEFAULT_LICENSING_SERVER_URL = process.env.CLIPXTON_LICENSING_SERVER || 'https://clipxton-licensing.<your-subdomain>.workers.dev';
```

---

## 6. Hybrid System: Online vs. Offline Licenses

Clipxton supports both licensing models side-by-side:

| Feature | Online Activated License (`CLX-PRO-...`) | Offline Signed File (`.clipx-license`) |
| :--- | :--- | :--- |
| **Activation Method** | Customer enters alphanumeric key in Settings > License. | Customer imports `.clipx-license` file via file picker. |
| **Internet Requirement** | Required once on initial activation and once every 7 days. | 100% air-gapped; never requires internet access. |
| **Device Enforcement** | Enforced online via Cloudflare D1 concurrency records. | Honor system / user terms (cryptographically signed). |
| **Revocation** | Remote revocation takes effect on next check-in. | Requires denylist update in app binary. |
| **Offline Resilience** | **7-day documented offline grace period**. | Permanent offline operation. |
| **Key Storage** | Stored as SHA-256 hash on server; cached locally. | Signed with Ed25519 private key; verified with embedded public key. |

---

## 7. The 7-Day Offline Grace Period

Desktop software users frequently work on planes, remote shoots, or unreliable internet connections. Clipxton enforces a strict **anti-lockout grace period policy**:
1. When a license is validated online, the client receives a **7-day lease window** (`gracePeriodUntil = now + 7 days`).
2. If network connectivity drops:
   - The application transitions to `GRACE_PERIOD` status.
   - All paid features (Direct Cloud AI, 4K rendering, batch exports) remain **100% unlocked**.
   - All existing projects, transcripts, and video timelines remain completely accessible.
   - The UI clearly displays an informational badge: `OFFLINE GRACE (X days remaining)`.
3. If connectivity is restored at any time within the 7 days, a silent background check automatically extends the lease by another 7 days.
4. Only if the client remains offline for longer than 7 consecutive days does the application transition to `GRACE_EXPIRED`, prompting the user to connect to the internet to validate their key.

---

## 8. Free-Tier Quotas & Operational Scale

Cloudflare's free tier provides generous limits:
- **Cloudflare Workers Free**:
  - 100,000 requests per day across your account.
  - 10ms CPU time per request (Clipxton Worker crypto/D1 takes < 2ms).
- **Cloudflare D1 Free**:
  - 5,000,000 rows read per day.
  - 100,000 rows written per day.
  - 5 GB total database storage.

### Operational Scale Analysis
- Periodic validation check-ins run once every 6 hours (4 requests/day/active device).
- A community of **10,000 active daily users** consumes ~40,000 requests/day, remaining well within the free 100,000 requests/day threshold at **$0 cost**.

---

## 9. Security Limitations & Threat Model

1. **Client-Side Environment**: In any desktop application (Electron, C++, or .NET), an attacker with a debugger can modify client-side bytecode. Defense-in-depth is achieved by enforcing feature assertions in Electron's main process rather than frontend DOM checks.
2. **Key Storage**: License keys are never stored in plaintext in Cloudflare D1; only SHA-256 hashes are preserved.
3. **Admin Authentication**: Passwords are protected using PBKDF2 with 100,000 iterations and random per-user salts. Sessions utilize high-entropy 256-bit cryptographic tokens.
4. **Disaster Recovery**: If administrator access is ever lost, access Cloudflare's dashboard directly ([dash.cloudflare.com](https://dash.cloudflare.com) > Workers & Pages > D1 > `clipxton-licensing-db` > Console) and run `DELETE FROM admin_users;` to re-enable the first-admin setup wizard.

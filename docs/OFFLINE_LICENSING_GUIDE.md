# Clipxton Offline Commercial Licensing Guide & Security Architecture

## 1. Executive Architecture Overview

Clipxton employs a **zero-cost, privacy-first offline cryptographic licensing system** based on asymmetric Edwards-curve digital signatures (**Ed25519** over Curve25519 using SHA-512).

This architecture allows Clipxton to sell commercial perpetual licenses and time-limited trials without incurring third-party SaaS recurring fees (e.g., Keygen, Cryptlex, Gumroad API) and without requiring end users to have an active internet connection or submit to telemetry surveillance.

```
+-------------------------------------------------------------------------+
|                       DEVELOPER / LICENSING SERVER                      |
|                                                                         |
|  [ed25519_private.pem] (STRICTLY CONFIDENTIAL - NEVER DISTRIBUTED)      |
|                             |                                           |
|                             v                                           |
|       node tools/license-cli.js issue --name "..." --plan pro           |
|                             |                                           |
|                             v                                           |
|             Customer Signed License: [customer.clipx-license]            |
+-----------------------------+-------------------------------------------+
                              | Secure delivery (Email / Portal)
                              v
+-----------------------------+-------------------------------------------+
|                   END-USER CLIENT APPLICATION (Clipxton)                |
|                                                                         |
|  Embedded: [EMBEDDED_PUBLIC_KEY_PEM] (SPKI public verification key)    |
|                                                                         |
|  1. Import License -> verify Ed25519 signature locally                  |
|  2. Validate Product ID ('clipxton') & schema version (v1)             |
|  3. Verify issuance timestamp & clock skew tolerance (<= 24h)          |
|  4. Check expiration date (null for perpetual, <= now for expired)     |
|  5. Store securely in %APPDATA%\Clipxton\clipxton.license (mode 0600)  |
|  6. Main process guards paid IPC features (licensingService)           |
+-------------------------------------------------------------------------+
```

---

## 2. Key Management & Operational Security

### 2.1 Asymmetric Separation of Concerns
- **Private Signing Key (`ed25519_private.pem`)**:
  - Encoded in PKCS#8 PEM format.
  - Used exclusively by the developer / licensing server to sign license payloads.
  - **CRITICAL**: The private key is strictly gitignored (`.gitignore`) and MUST NEVER be committed to GitHub, bundled in client builds, or distributed to users.
- **Public Verification Key (`ed25519_public.pem`)**:
  - Encoded in SPKI PEM format.
  - Embedded directly into the client application in `src/App.UI/licensing/licenseConstants.js`.
  - It is mathematically impossible to forge valid license signatures using only the public key.

### 2.2 Recommended Secret Storage for Release Engineers
1. **Local Development**: Stored in `keys/` (gitignored). Restricted to local developer account (`chmod 600`).
2. **CI/CD / Release Automation**: Store private key in an environment secret (e.g. `CLIPXTON_LICENSE_PRIVATE_KEY` in GitHub Encrypted Secrets or AWS Secrets Manager).
3. **Enterprise Production**: For high-volume production sales, store the private key in a Hardware Security Module (HSM) or a YubiKey supporting PIV/Ed25519.

---

## 3. Developer Licensing CLI (`tools/license-cli.js`)

The developer-only command-line utility provides all tools needed to manage keys and issue customer licenses.

### 3.1 Generating a New Keypair
To generate a new keypair in `keys/`:
```bash
node tools/license-cli.js generate-keys
```
This produces:
- `keys/ed25519_private.pem` (developer secret)
- `keys/ed25519_public.pem` (public verification key)

### 3.2 Issuing a Perpetual Commercial License
```bash
node tools/license-cli.js issue \
  --name "Jane Studio" \
  --email "jane@studio.com" \
  --plan "pro" \
  --type "perpetual" \
  --order-ref "INV-2026-0042" \
  --out "jane_studio.clipx-license"
```

### 3.3 Issuing a Time-Limited Trial License
```bash
node tools/license-cli.js issue \
  --name "Alex Evaluator" \
  --email "alex@agency.com" \
  --plan "trial" \
  --type "trial" \
  --days 14 \
  --out "alex_trial.clipx-license"
```

### 3.4 Customizing Feature Flags
To grant bespoke access to specific features:
```bash
node tools/license-cli.js issue \
  --name "Media Corp" \
  --plan "studio" \
  --features "cloud_ai,batch_export,export_4k,all_subtitles,pro_audio,unlimited_projects" \
  --out "mediacorp.clipx-license"
```

### 3.5 Verifying a License File
```bash
node tools/license-cli.js verify jane_studio.clipx-license
```

### 3.6 Inspecting a License File
```bash
node tools/license-cli.js inspect jane_studio.clipx-license
```

---

## 4. License Data Schema & Canonicalization

### 4.1 License Envelope Structure
```json
{
  "payload": {
    "version": 1,
    "productId": "clipxton",
    "licenseId": "clx-96b92db2-f372-408f-a286-a1e026387a63",
    "licensee": {
      "name": "Jane Studio",
      "email": "jane@studio.com"
    },
    "plan": "pro",
    "type": "perpetual",
    "issuedAt": "2026-10-25T17:54:53.000Z",
    "expiresAt": null,
    "features": [
      "cloud_ai",
      "batch_export",
      "export_4k",
      "all_subtitles",
      "pro_audio",
      "unlimited_projects"
    ],
    "metadata": {
      "orderReference": "INV-2026-0042",
      "issuer": "Clipxton Licensing Authority"
    }
  },
  "signature": "64-byte Ed25519 signature in Base64"
}
```

### 4.2 Deterministic Canonicalization
To prevent signature verification failures caused by JSON key order variations or whitespace differences across operating systems, `canonicalizeJson()` recursively sorts object keys before signing and verification:
```javascript
function canonicalizeJson(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(item => canonicalizeJson(item)).join(',') + ']';
  const sortedKeys = Object.keys(obj).sort();
  return '{' + sortedKeys.map(k => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',') + '}';
}
```

---

## 5. Security Mitigations & Defensive Architecture

| Threat / Attack Vector | Mitigation in Clipxton |
| :--- | :--- |
| **Payload Tampering** (e.g. altering `features` or `expiresAt`) | Any modification changes the canonical SHA-512 digest; Ed25519 signature check instantly fails. |
| **Forged Signatures** | Computationally infeasible without the private key (2^128 security level of Curve25519). |
| **Replaying License on Wrong App** | Strict validation of `productId === 'clipxton'` and schema versioning (`version === 1`). |
| **System Clock Rollback / Advance** | Clock skew check: rejects `issuedAt` dates > 24 hours in the future. For trials, expired timestamps are permanently invalid. |
| **Malformed / Truncated Files** | Strict JSON and envelope parsing wrapped in typed assertions; returns safe diagnostic status rather than crashing. |
| **Client-Side Rendering Bypass** | Feature assertions (`licensingService.assertFeature(...)`) executed in the **Electron main process**, shielding background worker IPC handlers. |
| **Local File Permissions** | License written atomically to user data directory (`%APPDATA%\Clipxton\clipxton.license`) with restricted permissions (`0o600`). |

---

## 6. Honest Cryptographic Limitations & Architectural Realities

As a senior security engineering team, we explicitly clarify the natural limitations of **offline-only** licensing systems:

### 6.1 Remote Revocation
- **Reality**: An offline digital signature proves that a license was legitimately issued by the developer and has not been altered. However, because the client operates without phone-home telemetry, an application cannot receive real-time push revocations (e.g. if a customer charges back or cancels a subscription).
- **Industry Standard Solution**:
  1. For time-limited licenses, use short-duration licenses (e.g. 30–90 days) requiring periodic renewal license files.
  2. For known compromised license IDs, update a local denylist (`REVOKED_LICENSE_IDS`) shipped in subsequent software updates.

### 6.2 Strict Device-Count Enforcement
- **Reality**: Pure offline licensing cannot reliably detect if a customer imports the same signed `.clipx-license` file on multiple PCs.
- **Trade-off Analysis**: Attempting strict offline device binding via hardware fingerprinting (CPU ID, Motherboard UUID, MAC address) is notoriously fragile on Windows:
  - Motherboard BIOS updates or peripheral changes trigger false-positive lockouts.
  - Virtual machines or Wine/Proton can spoof hardware identifiers easily.
- **Commercial Best Practice**: Clipxton provides an offline user license model similar to Sublime Text or Reaper: licenses are issued per user/studio, verified cryptographically offline, and legal compliance is governed by commercial terms rather than intrusive anti-consumer DRM.

### 6.3 Binary Tampering & Debugging
- **Reality**: In any desktop client (including Electron, C++, or .NET), an attacker running a local debugger or disassembler can patch bytecode to bypass checks.
- **Production Standard**: We do NOT rely on obfuscation-only "snake oil" or hidden client-side symmetric keys. Instead, we enforce clean asymmetric cryptographic verification and main-process IPC isolation.

---

## 7. Key Rotation Procedure

If the developer private key is ever retired or rotated:
1. Generate a new keypair via `node tools/license-cli.js generate-keys --out-dir keys_v2/`.
2. Add the new public key alongside the legacy public key in `licenseConstants.js` (`TRUSTED_PUBLIC_KEYS = [KEY_V2, KEY_V1]`).
3. The verifier checks against the primary key first, falling back to legacy keys for backward compatibility.
4. Issue all newly sold licenses using Key V2. Existing perpetual customers continue to activate seamlessly.

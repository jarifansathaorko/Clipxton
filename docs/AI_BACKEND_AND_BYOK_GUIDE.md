# Clipxton AI Generation Backend & BYOK Architecture Guide

## 1. Executive Summary

Clipxton provides a three-tier AI clip generation architecture tailored for video editors, content creators, and growth agencies:

| Mode | Target User | Secrets Location | Data Flow | Fallback |
| :--- | :--- | :--- | :--- | :--- |
| **Clipxton AI (Managed)** | Pro, Studio, & Creator Licensees | Server-side Cloudflare Worker secrets (`GEMINI_API_KEY`) | Client $\to$ Cloudflare Worker $\to$ Gemini API | Automatic prompt & 1-click fallback to Manual Handoff |
| **Bring Your Own Key (BYOK)** | Power Users with OpenAI, Anthropic, or Google Cloud accounts | Local Windows DPAPI via Electron `safeStorage` (`%APPDATA%/Clipxton/clipxton_ai_credentials.json`) | Client $\to$ AI Provider directly (Zero server intermediary) | Automatic prompt & 1-click fallback to Manual Handoff |
| **Manual AI Handoff** | Free / Trial users without an API key | None (Browser session only) | 1-Click Clipboard prompt $\to$ ChatGPT / Claude / Gemini $\to$ JSON Paste | Always 100% functional, zero API quota dependency |

---

## 2. Server-Side Managed Architecture (Cloudflare Workers + D1)

### Security Guarantees
- **Zero API Key Leakage:** The server's Google Gemini API key is never bundled in the desktop executable or transmitted to clients. It resides purely in encrypted Cloudflare Worker environment variables.
- **Entitlement Checks:** The `/api/v1/ai/clips` endpoint cryptographically verifies the client's `license_key` (via SHA-256 hash lookup in D1) and checks that `device_id` is actively registered.
- **Fair-Use Rate Limiting:** Daily usage is audited and tracked in the `ai_usage` D1 table. Pro accounts receive up to 25 clip generations/day, and Studio accounts receive up to 60/day.

### Cloudflare Worker Configuration & Deployment

1. **Apply D1 Migration:**
   ```bash
   cd services/licensing-worker
   npx wrangler d1 execute clipxton-licensing-db --file=./schema.sql
   ```

2. **Configure Private AI Provider Secret:**
   ```bash
   cd services/licensing-worker
   npx wrangler secret put GEMINI_API_KEY
   # Enter your Google Gemini API key when prompted
   ```

3. **Deploy Worker:**
   ```bash
   npx wrangler deploy
   ```

### Endpoints
- `GET /api/v1/ai/status` — Returns service health, model version (`gemini-1.5-flash`), and entitlement requirements.
- `POST /api/v1/ai/clips` — Authenticates license, validates device, executes structured clip analysis, logs usage in D1, and returns normalized clips.

---

## 3. Bring Your Own Key (BYOK) Architecture

### Local DPAPI Security
- On Windows, BYOK API keys are encrypted using Electron's `safeStorage`, which wraps **Windows Data Protection API (DPAPI)**.
- Encryption keys are tied to the local Windows user account and machine hardware.
- The desktop frontend never receives raw API keys over IPC; only masked strings (e.g. `sk-p••••••••4f8b`) and metadata (`hasKey: true, model: 'gpt-4o'`) are transmitted to the renderer.
- Raw keys are only decrypted in the main process memory when actively dispatching an HTTPS request directly to OpenAI, Anthropic, or Google.
- **Zero Intermediary:** User BYOK keys are **never** sent to Clipxton servers or recorded in telemetry.

### Supported Providers & Dynamic Model Discovery
1. **OpenAI (`https://api.openai.com/v1`)**
   - Models: `gpt-4o`, `gpt-4o-mini`, `gpt-4-turbo`, `o1-mini`
   - Dynamic discovery via `GET /v1/models`
2. **Anthropic Claude (`https://api.anthropic.com/v1`)**
   - Models: `claude-3-5-sonnet-20241022`, `claude-3-5-haiku-20241022`, `claude-3-opus-20240229`
3. **Google Gemini (`https://generativelanguage.googleapis.com/v1beta`)**
   - Models: `gemini-1.5-flash`, `gemini-1.5-pro`, `gemini-2.0-flash`
   - Dynamic discovery via `GET /v1beta/models`

### Test Connection & Latency Measurement
Users can test their API credentials directly within **Settings $\to$ AI Providers** with single-click latency feedback before running video exports.

---

## 4. Manual AI Handoff (Free Fallback)

Manual AI Handoff is an invariant core feature:
1. User clicks **"Manual AI Handoff"** or switches `#toggle-auto-clips` to off in the Generator deck.
2. Clipxton prepares a formatted prompt containing the full video transcript and instructions for timestamp boundaries.
3. The user copies the prompt with one click, clicks **"Open ChatGPT"**, **"Open Claude"**, or **"Open Gemini"**, pastes the prompt into their browser chat, and pastes the returned JSON back into Clipxton.
4. Clipxton normalizes timecodes and populates the video deck immediately.
5. If an automated API call encounters an error (network offline, quota exhausted, invalid key), an interactive notification provides an instant shortcut to **"Open Manual AI Handoff"** so no work is interrupted.

---

## 5. Verification & Automated Testing

Run the automated test suite across all subsystems:

```bash
# Run full Node.js test suite (licensing, updater, AI backend, UI workflow)
npm test --prefix src/App.UI

# Run dedicated AI backend test suite
npm run test:ai --prefix src/App.UI

# Run Python integration test suite
pytest
```

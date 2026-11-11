# Clipxton AI Gateway, Managed AI, and BYOK

## 1. Overview

Clipxton uses one normalized AI gateway contract for model discovery, connection checks, and structured clip analysis. OpenRouter is the recommended gateway because one API key and one OpenAI-compatible API cover models from multiple providers.

| Mode | User experience | Credential location | Request path |
| --- | --- | --- | --- |
| **Clipxton AI (Managed)** | Default AI service supplied by Clipxton | Server-side Cloudflare Worker secret | Desktop app -> licensing Worker -> OpenRouter -> selected model |
| **Bring Your Own Key (BYOK)** | User supplies one OpenRouter key | Encrypted locally by Electron safeStorage / Windows DPAPI | Desktop main process -> OpenRouter |
| **Legacy direct providers** | Existing OpenAI, Anthropic, or Gemini keys remain supported | Encrypted locally by Electron safeStorage | Desktop main process -> selected provider |
| **Manual AI Handoff** | Copy prompt to a web AI and paste back the JSON | No API key | Local prompt packet -> user's browser AI -> Clipxton validation |

The Python worker remains responsible for media processing and clip validation. The AI gateway only returns structured highlight candidates; it does not execute shell commands or arbitrary model-generated tools.

## 2. Managed OpenRouter setup (Cloudflare Workers)

The managed service keeps the shared provider key on the server. Never put this key in the desktop app, UI bundle, repository, or wrangler.toml.

Set the secret:

    cd services/licensing-worker
    npx wrangler secret put OPENROUTER_API_KEY

Then deploy:

    npx wrangler deploy

The managed worker uses OPENROUTER_API_KEY only. It does not fall back to a Gemini server secret or any other hosted provider. If the OpenRouter key is missing, the upstream request fails, or OpenRouter returns an error, the desktop app opens Clipxton's existing Manual AI Handoff prompt workflow. The user can copy the generated prompt into ChatGPT, Claude, Gemini, or another web AI and paste the returned JSON back into Clipxton. Direct Gemini BYOK remains available as a separate user-managed option.

Managed endpoints:

- GET /api/v1/ai/status — reports whether the managed gateway is configured and returns the current zero-priced `:free` model list plus `openrouter/free`.
- POST /api/v1/ai/clips — validates license and device activation, applies per-license quotas, accepts only OpenRouter free routes, validates/normalizes the response, and records usage in D1.

Managed AI is available to every activated, valid license regardless of plan. The Cloudflare Worker enforces per-license quotas (Studio: 60 successful requests per 24 hours; other plans: 25). In Settings -> AI Providers -> Clipxton AI, users can select from the current free model list or use `openrouter/free` for automatic free-model routing. The worker independently rejects model IDs that are not free routes. OpenRouter free models have separate upstream limits; when managed AI cannot complete a request, Clipxton switches to Manual AI Handoff rather than silently using a paid model.

## 3. User BYOK setup

In **Settings -> AI Providers**:

1. Select **Bring Your Own Key**.
2. Select **OpenRouter — Recommended** as the gateway.
3. Paste the user's OpenRouter API key (usually starts with sk-or-v1-).
4. Save the key, refresh the model list, and test the connection.
5. Choose openrouter/free for automatic free-model routing or select a discovered free model.

The renderer never receives a decrypted key. The Electron main process stores the credential using safeStorage and passes it to the gateway adapter only when making a request. Legacy direct-provider keys remain available so existing users do not need to migrate immediately.

## 4. Router contract and model discovery

OpenRouter uses the OpenAI-compatible Chat Completions endpoint:

- POST https://openrouter.ai/api/v1/chat/completions
- GET https://openrouter.ai/api/v1/models

Clipxton sends the selected model ID and a JSON-only highlight prompt. Model discovery for both managed AI and BYOK filters to zero-priced `:free` models. `openrouter/free` is included as the automatic free-model router.

For future tasks, keep the application-facing interface task-oriented (for example, analyze_transcript, analyze_video_frames, generate_titles, rewrite_caption). Resolve each task to a model in one central router instead of adding provider-specific logic to every feature. Add capability requirements (text, image, video, structured JSON) to the task definition before dispatching. Video understanding should only be enabled for models and request payloads that actually support the relevant media input.

## 5. Security and operational requirements

- Keep the managed OpenRouter key in Cloudflare Worker secrets only.
- Do not send BYOK keys to Clipxton's Cloudflare service or D1.
- Do not expose decrypted keys to renderer JavaScript.
- Do not log API keys, authorization headers, or full provider payloads.
- Apply account/device authentication, per-license quotas, request size limits, timeout handling, and usage logging to managed requests.
- Treat model responses as untrusted data. Validate JSON and clamp all clip timestamps against the source media duration before export.
- Do not execute model-generated shell commands, file paths, URLs, or tool instructions.
- Free model availability, latency, context windows, capabilities, and rate limits may change. Refresh the model catalog and handle upstream 429/5xx errors with a useful manual/BYOK fallback.

## 6. Tests

Run:

    npm run test:ai --prefix src/App.UI
    npm test --prefix src/App.UI

Also deploy the Cloudflare Worker to a staging environment and test the managed status and generation endpoints with a staging license before production deployment.

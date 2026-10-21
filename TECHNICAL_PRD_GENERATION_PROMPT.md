# Prompt: Generate `docs/TECHNICAL_PRD.md` for AI Clipper

You are a senior Windows desktop architect, AI-media pipeline engineer, application-security reviewer, and technical product manager. Produce a complete, implementation-ready Technical Product Requirements Document (Technical PRD) in Markdown for the application described below.

**Required output path:** `docs/TECHNICAL_PRD.md`

Do not implement the application and do not generate its full source code. Specify the architecture, modules, contracts, constraints, security requirements, tests, acceptance criteria, and implementation sequence that a developer or coding agent will follow.

## 1. Source materials and evidence rules

Read and use both supplied research files before writing:

- `UIUX Design Research(3).md`
- `deep-research-report(3).md`

Preserve useful ideas from the files, especially the workflow (import → inspect/extract audio → transcribe → select clips → preview/edit → subtitle/reframe → export), personas, clip selection rationales, local FFmpeg processing, normalized timestamp data, dependency management, error logs, privacy, and recovery.

Treat those files as research inputs, not unquestionable technical authority. Verify current implementation details against official documentation. Distinguish clearly among:

- **Confirmed requirement** — explicitly provided by the product owner.
- **Proposed architecture** — the recommended technical solution.
- **Unverified assumption** — something that must be prototyped or confirmed.
- **Out of scope** — not planned for the first release.

Do not invent compatibility guarantees, usage quotas, benchmarks, package versions, licenses, authentication rights, model capabilities, or prices. Link authoritative documentation for material technical claims and date-sensitive constraints. If official docs do not support a proposed integration, state that and design a compliant fallback.

## 2. Product-owner decisions — treat these as requirements

### Platform and audience

- Windows-only desktop application for personal use on the owner's computer.
- Native Windows UI: **WinUI 3 + C#/.NET** is the selected direction. Use the Windows App SDK and stable supported components for the production baseline.
- Primary user: beginner creators who want to generate short clips with minimal setup.
- Main experience: one-click generation and export using sensible defaults, with optional review/edit controls.
- Intended release quality: near-production personal desktop application with installer, dependency recovery, job recovery, and clear errors. This is not a SaaS product and needs no user-account backend, cloud database, collaboration service, or telemetry by default.

### Inputs and processing

- Local video files only; no URL importing in the first release.
- Handle source videos up to **2 hours**, with configurable resource-aware limits and clear warnings.
- Only one source video is actively processed at a time. The application can produce and batch-export multiple clips from that one source.
- **FFmpeg/ffprobe run locally** for metadata inspection, audio extraction, trimming, rendering, aspect-ratio transforms, and export.
- **Whisper-family transcription runs locally.** Audio must not be uploaded for transcription.
- First release is English-only. Reject or warn on unsupported language-selection requests rather than silently pretending support.
- Require word-level timestamps and speaker diarization/IDs. Make clear that diarization provides labels such as `speaker_0`, not a verified real-world identity.
- AI clip-selection analysis is permanently transcript-only in this product scope. The local transcription and diarization pipeline may process audio; the remote clip-selection provider receives only transcript text, timestamps, and the minimum metadata required. Do not send source video, extracted audio, frames, or audio snippets to the remote selection model.
- Default output is **10 clips**, with configurable count and minimum/maximum duration.
- User prioritizes clip-selection quality over raw speed.

### Editing and output

- Support portrait **9:16** and landscape **16:9** exports in the first release.
- Manual crop positioning only. Do not implement automatic face tracking, speaker tracking, or smart crop in the first release. Store crop position as a project/clip setting and make the crop preview clear.
- Allow users to trim clip start/end, edit caption text, and review/reject candidates.
- Advanced caption features: preset styles, word highlighting, configurable text animations, and readable safe-area positioning. Design animated captions with a supported subtitle/rendering approach; verify FFmpeg build capabilities and licensing rather than assuming all binaries contain every filter.
- Offer burned-in captions. Offer SRT export if supported by the confirmed requirements and pipeline. Keep caption timing in a canonical internal representation before generating output formats.
- Use MP4/H.264/AAC as the proposed compatibility-focused default unless testing shows a better choice. Document configurable quality and resolution settings.
- One-click mode must work using defaults and a stored/default crop. A separate review mode can expose manual crop, trimming, and caption edits before export. Do not claim the full subscription-based cloud workflow is one-click when a manual provider handoff is in use.

### AI access, accounts, and budget — critical constraints

- Desired model providers: OpenAI/GPT, Google Gemini, and Anthropic/Claude.
- Product owner prefers to use existing personal AI accounts/subscriptions and does not want separate per-token API costs.
- Ongoing additional AI budget: **$0 by default**. Never incur API usage charges, enable paid API billing, purchase credits, or fall back to a paid provider without explicit user consent.
- The owner chose the fallback: **manual external-tool workflow** when an officially supported account-backed integration is unavailable.
- Never use browser-cookie scraping, copy stored browser sessions, steal/read OAuth tokens, call undocumented/private endpoints, impersonate official clients, or bypass provider quotas/billing.
- Current documented constraints must shape the architecture:
  - Gemini CLI supports Google-account sign-in, but Google's Gemini CLI terms state that directly accessing the services powering Gemini CLI through third-party software/tools using its account authentication violates applicable terms and may lead to account suspension/termination. Do not call or wrap Gemini CLI OAuth from inside this app to submit user prompts. Use a manual handoff to the official Gemini interface for account-based use, or a documented Gemini API integration only after the user explicitly enables it and accepts its own terms/billing/data policies.
  - Claude Pro/Max supports Claude Code, but Anthropic distinguishes subscriptions from API access and recommends API-key auth for applications and third-party tools. Do not assume a consumer subscription authorizes this app to call Claude as a general-purpose API. Use manual handoff for subscription-based use; add direct API integration only as a separately opt-in, documented path. Warn about usage credits and API charges where relevant.
  - OpenAI Codex CLI supports ChatGPT sign-in and documented non-interactive/structured-output workflows, but Codex is a coding agent, not the same thing as general-purpose GPT API access included in ChatGPT. Do not treat ChatGPT subscription login as a general GPT API. Do not embed Codex as an automatic third-party model provider until its supported use and terms for this workflow are verified. Manual handoff is the no-extra-API-cost default; direct OpenAI API use is separate and opt-in.
- Treat all three providers as supported **manual handoff destinations** in the first release: prepare a provider-specific request packet, offer copy/export/open-provider actions, and accept/import the user's returned structured JSON. This does not mean all three have automated subscription-backed API integration.
- The UI must differentiate `Manual account handoff`, `Automated API (optional)`, and `Local model (optional if practical)` as separate modes. Keep API integrations disabled until explicitly configured and consented to. Before an API call, show which provider will receive transcript data and whether the request can be billable.
- Manual handoff means the user may need to open the provider's official website/app, submit a prompt and transcript, then return/import its result. State this trade-off plainly. For a long transcript, provide a deterministic request-packet/chunking workflow with stable time offsets and merge/deduplication logic; do not silently truncate text.
- Keep the AI-provider interface extensible, but do not sacrifice policy compliance for the appearance of “three automated providers.”

### Intel hardware

- Prioritize Intel Arc / Intel-supported inference paths where technically justified; retain dependable CPU fallback.
- Do not assume a graphics card name guarantees that a specific inference backend or FFmpeg filter is available.
- Current research suggests `faster-whisper` GPU mode relies on NVIDIA CUDA/cuDNN, so it is not a ready-made Intel Arc GPU solution. The `whisper.cpp` SYCL documentation currently marks Windows support as ongoing; do not mark it a production guarantee. OpenVINO documents Windows support for Intel Arc GPUs, but this does not automatically prove that the selected word-timing + diarization pipeline is integrated or accelerated by it.
- Make reliable local transcription/word alignment/diarization the P0 requirement. Include a documented, time-boxed feasibility spike for an Intel Arc acceleration path (consider verified OpenVINO and/or a tested `whisper.cpp` backend such as Vulkan/SYCL only where supported). Ship GPU inference only if the exact Windows build, Arc hardware, model, driver, and end-to-end alignment/diarization pipeline pass reproducible tests. Otherwise use CPU transparently and retain a future accelerator adapter.
- Video decode/encode acceleration is separate from ML inference acceleration. Probe the actual FFmpeg build for QSV/other supported capabilities and use local software encoding fallback when necessary.

## 3. Recommended baseline to evaluate and settle

Start from this proposed architecture, modifying it only if official docs and a prototype justify a change:

- **Desktop shell:** WinUI 3 + C#/.NET using MVVM or an equivalently testable UI/application separation.
- **Local processing worker:** a separately managed Python worker for WhisperX and associated ML dependencies; communicate through a versioned JSON-lines/stdio contract or another justified, well-specified local IPC design. Do not block the UI thread. Keep the worker replaceable.
- **Transcription:** evaluate WhisperX for English recognition, word-level alignment, and speaker diarization. Speaker diarization may require a Hugging Face account/token and acceptance of the selected model's terms; document this setup, keep credentials secure, and process audio locally. Provide CPU fallback. If WhisperX packaging/compatibility cannot be made reliable, document tested alternatives and trade-offs without silently dropping word timing or speaker labels.
- **Media:** FFmpeg + ffprobe, invoked safely with argument arrays and never with unsanitized shell strings. Verify filters and codecs in the actual packaged binary.
- **AI selection:** provider-neutral domain interface with manual account handoff as the zero-extra-API-cost default. Optional API adapters are separate, opt-in, and cannot incur cost without explicit approval.
- **Data:** versioned JSON project file per source video, referencing original media rather than copying it by default. Store generated outputs in a user-selected output folder. Missing source files must trigger relinking, not destructive failure.
- **Jobs:** durable per-stage job state, progress, cancellation, safe retry, temp-file cleanup, export verification, and recoverable interrupted jobs.
- **Installer/dependencies:** installer plus on-demand model/dependency manager. Store downloaded models/tools in an appropriate writable user-data location, not the installation directory. Verify downloads with trusted source, expected size and cryptographic hash where available. Include license/notices and safe-update/rollback behavior.

The PRD must make final decisions for the selected baseline and label anything not validated as a proposed decision or risk. Prefer a modular monolith plus a local worker; do not introduce microservices or cloud infrastructure without an explicit need.

## 4. Required PRD structure

Produce all of the following sections. Do not omit one merely because a decision is not yet final; document the open question instead.

1. **Document control** — title, status, version, date, audience, scope.
2. **Executive summary** — product goal, chosen baseline, major constraints, unresolved risks.
3. **Goals, non-goals, and assumptions** — explicit MVP limits and future items.
4. **Decision register** — confirmed owner choices, proposed architecture choices, unresolved items, and evidence links.
5. **Personas and end-to-end workflow** — quick one-click flow and review/edit flow.
6. **Functional requirements** — FR IDs, description, rationale, priority (P0/P1/P2), dependencies, failure behavior, measurable acceptance criteria.
7. **Non-functional requirements** — responsiveness, performance, memory/disk, security/privacy, accessibility, reliability, recovery, maintainability. Do not invent benchmark numbers; label targets as proposed and define test conditions.
8. **Architecture overview** — components, boundaries, local/cloud data flows, trust boundaries, process lifetime, external dependencies. Include Mermaid component diagram and sequence diagram.
9. **Technology stack decision table** — subsystem, chosen technology, purpose, alternatives, trade-offs, evidence, decision status, licensing/packaging notes.
10. **Repository/module layout** — concrete folders and responsibilities; include worker, UI, domain, providers, transcript, media engine, storage, installer/dependency manager, tests, and docs.
11. **Local processing pipeline** — import/probe, extract audio, ASR, align words, diarize speakers, normalize transcript, provider request preparation, manual/API response intake, validation, clip preparation, captions, crop, encode, output verification, project save.
12. **Media import and probing** — supported input containers/codecs (test-confirmed only), durations, file size/resource limits, missing audio, VFR, malformed/corrupt input, Unicode paths, disk-space checks.
13. **Transcription and diarization** — backend/model selection, English-only behavior, model downloads/cache, token/terms setup, word timestamps, speaker labels, alignment failures, CPU/GPU modes, normalized transcript schema, and example JSON.
14. **AI clip-selection contract** — transcript-only input, clip-count and duration constraints, selection criteria, rationale, uncertainty, candidate score definition, ranking/deduplication, overlap policy, context preservation, timestamp validity, and explicit statement that scores do not guarantee virality.
15. **AI provider and manual handoff design** — separate provider abstraction; request packet; prompt template versioning; per-provider instructions; copy/open/export/import UX; response parser; JSON Schema validation; handling malformed results; long-transcript chunking with global timestamps; user disclosure and confirmation before any cloud submission. Include exact feature limits of manual mode.
16. **Optional automated API mode** — per-vendor supported API auth; separate credentials/configuration; billable calls opt-in; hard-disable/no billing by default; budget confirmation; quota/rate-limit handling; retry caps; telemetry/cost display if supported; never reuse subscription cookies or CLI OAuth credentials. If provider API conditions cannot be verified, leave that adapter disabled and label it unresolved.
17. **Preview and editing workspace** — candidate list, playback/seeking, trim handles, accept/reject, caption editor, manual 9:16/16:9 crop positioning, save/restore edits, and quick mode versus review mode.
18. **Caption/render pipeline** — canonical word-level caption model; line wrapping; word highlighting; preset/style model; animation timing; safe areas; font handling; FFmpeg/libass/filter capabilities; SRT where included; relative timestamps after trimming; preview/export parity.
19. **Export engine** — H.264/AAC MP4 default, resolution presets, 9:16 and 16:9 transformations, manual crop math, re-encode versus stream-copy decision, filenames, overwrite confirmation, destination selection, export integrity checks, partial-output cleanup.
20. **Intel hardware acceleration** — separate ASR, word alignment, speaker diarization, decode, filter, and encode capabilities. Define probe/preflight, model/driver/build checks, CPU fallback, logs, UI settings, benchmark protocol on actual target hardware, and acceptance threshold. Do not guarantee Intel Arc acceleration without test evidence.
21. **Project and data schemas** — project JSON versioning, stable IDs, media references, clip candidates/accepted edits, word records and speakers, settings overrides, render configuration, exports, job state. Use a consistent timestamp unit (prefer integer milliseconds or samples, and justify), schema migration, atomic save, backup/recovery, and example JSON.
22. **Job lifecycle/state machine** — queued, inspecting, audio extraction, transcribing, aligning, diarizing, awaiting manual AI handoff, validating AI result, editing/review, exporting, completed, cancelled, failed, needs-relink. Include state transition diagram, progress events, cancellation semantics, retry policy, resume rules, duplicate prevention, and concurrency limits.
23. **Settings, onboarding, and dependency management** — model selection, output path, default clip count/duration, caption preset, crop defaults, download progress/cancel/retry, hashes, required model agreements, path permissions, logs, reset/recovery.
24. **Security and privacy** — data sent over network; user consent; no media upload for transcript-only selection; API keys in OS credential storage; never write tokens to project or logs; command injection prevention; safe process arguments; untrusted model outputs treated as data; dependency provenance; no hidden telemetry; clear privacy disclosures.
25. **Licensing and redistribution** — check the exact FFmpeg build/licensing configuration, bundled models, WhisperX, pyannote/alignment models, fonts, and provider CLI/API terms. Distinguish software license from model license and use terms. Do not assume that open-source source code means every model or binary can be bundled freely.
26. **Packaging, update, uninstall, and recovery** — Windows installer route, architecture/runtime requirements, sidecar worker deployment, on-demand models, update rollback, preserving user data, clean uninstall choices, export backup behavior.
27. **Logging and errors** — stable error IDs/categories, user-facing explanation, safe logs, diagnosis, recoverability and retryability for missing models, authentication failure, provider policy/cost/limit blocks, malformed JSON, source relink, unsupported codec, full disk, GPU failure, crash/interrupted export.
28. **Testing plan** — unit, contract, integration, UI automation, pipeline, provider-hand-off, JSON-schema, security, installer/update, CPU fallback, Intel Arc experimental acceleration, and failure-injection tests. Include realistic media fixtures up to two hours and define objective assertions.
29. **Acceptance checklist** — measurable, testable criteria linked to FR IDs, including an end-to-end test and critical failures/recovery.
30. **Implementation roadmap** — proof-of-feasibility spikes first, then skeleton, media probe/import, transcription, alignment/diarization, transcript/request packet, result import/validation, clip editing, captions, export, project recovery, dependencies, packaging. Use exit criteria rather than fabricated deadlines.
31. **Architecture Decision Records (ADRs)** — WinUI, worker/IPC, WhisperX/ASR, diarization, Intel GPU spike, provider handoff vs API, FFmpeg, project JSON, caption renderer, packaging.
32. **Risks and open questions** — likelihood/impact, mitigation, decision owner, and whether the item blocks release.
33. **Official references** — current links to official Microsoft, OpenAI, Anthropic, Google, FFmpeg, WhisperX, pyannote, whisper.cpp/OpenVINO, and model-card/license documentation used.

## 5. Required schemas and diagrams

At minimum, include:

- Mermaid system component diagram.
- Mermaid sequence diagram from import through local transcription, manual/provider interaction, validated clip selection, editing, and export.
- Mermaid job-state diagram.
- Example transcript JSON with utterance-level and word-level timestamps plus speaker IDs.
- Example clip-candidate JSON with `clip_id`, `start_ms`, `end_ms`, `title_or_hook`, `reason`, tags/category if used, and optional documented score.
- JSON Schema (or equivalently precise formal contract) for provider output. Disallow additional properties where appropriate; define required fields and validation in application code.
- Example project JSON and a migration/recovery policy.
- Provider matrix with columns for manual handoff, documented API, account/subscription auth status, cost behavior, terms/limitations, data sent, and release status.

Timestamp rules must be explicit. Use integer milliseconds internally unless a tested reason requires sample/frame coordinates. Convert to frames or FFmpeg arguments at the media boundary. Reject negative times, end times beyond source duration, end <= start, insufficient duration, and invalid/duplicate candidates. De-duplicate overlap with a documented deterministic rule.

Never pass model-generated strings directly into a shell command. Only validated numeric timestamps and app-generated paths/settings may form a media-process invocation.

## 6. Priority guidance

Use P0 for requirements without which the first release is not usable:

- WinUI 3 app launches and remains responsive.
- Local video import and ffprobe validation.
- Local English transcription, word-level alignment, and speaker diarization, with an explicit setup/terms path and robust CPU fallback.
- Transcript-only selection request packet with timestamps preserved.
- All three named providers available as manual handoff destinations with clear import/export workflow.
- Strict validation of imported model output.
- Generate 10 default candidates (configurable), preview/edit trim points/captions/crop, and export valid 9:16 or 16:9 MP4.
- Animated/word-highlighted caption presets verified by an end-to-end render test.
- Versioned project JSON referencing the original media; recover/relink behavior.
- Installer, on-demand model downloads, clear failure recovery, safe logs, no hidden charges or hidden upload.

Use P1 for separately opt-in API integrations and validated Intel Arc inference acceleration unless a prototype proves these are stable, lawful, and cost-compatible enough for P0. If the owner insists that automatic GPT/Gemini/Claude API calls are P0, make the cost/authentication conflict explicit and do not mislabel an unsupported subscription workflow as compliant.

## 7. Quality gates and final validation

Before completing the document, verify each item:

1. Both supplied research files informed the workflow and UI needs.
2. Every product-owner decision is represented accurately.
3. No video/audio/frames are sent to remote clip selection; transcript and minimal metadata are the only allowed remote content, and only after the user's explicit action in manual mode or consent for an enabled API mode.
4. The document explicitly says one-click automated cloud analysis is not available in the zero-extra-API-cost manual-handoff mode.
5. Gemini CLI OAuth is not invoked or wrapped by the application; respect the documented restriction on third-party access.
6. OpenAI ChatGPT subscription, OpenAI API billing, Claude subscriptions/API billing, and Gemini CLI account quotas/Gemini API billing are not conflated.
7. No browser scraping, private endpoints, OAuth-token copying, or automatic paid fallback is proposed.
8. Word-level timestamps and speaker labels have a feasible implementation and documented model-access requirements.
9. Intel GPU acceleration is separated from FFmpeg video encoding and from CPU fallback; no support claim lacks evidence.
10. Every AI output is validated before use, and every P0 requirement has measurable acceptance criteria.
11. Requirements, schemas, diagrams, job states, errors, tests, and roadmap are internally consistent.
12. All major tech, terms, licensing, and compatibility claims have authoritative citations or are explicitly marked unverified.
13. No fabricated benchmark, version, price, quota, or guarantee remains.
14. The resulting document can guide implementation by one developer without requiring a new architecture decision for every module.

Save the finished document at `docs/TECHNICAL_PRD.md`. If the environment can create files, create it and report the path. If the source materials are inaccessible, explicitly state that rather than pretending to have read them. Do not return only an outline; produce the complete Technical PRD.

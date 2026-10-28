# Clipxton Desktop UI — Design System, Theming & Style Guide

**Document Version:** 1.0.5  
**Product:** Clipxton Desktop Application  
**Design Paradigm:** Windows 11 Fluent Design with Dual Theming (Dark Navy Neon & White Cream)  

---

## 1. Overview & Design Principles

The **Clipxton** UI is engineered to combine the visual refinement of Windows 11 Fluent Design with the high-productivity workflow required for fast-paced video editing. The interface adheres strictly to three core principles:

1. **Clarity Over Clutter:** Eliminate unnecessary chrome and nested modal dialogs; keep high-frequency controls in predictable decks.
2. **Deterministic Feedback:** Long-running operations (transcription, model downloads, video rendering) always provide instant visual indicators, progress percentages, ETA metrics, and one-click cancellation.
3. **Dual-Environment Theming:** Seamless support for both a high-contrast dark environment designed for night-time studio sessions and a warm cream light environment optimized for daylight productivity.

---

## 2. Design Tokens & Color Palette

### 2.1. Dark Navy & Neon Blue Theme (Default)

| Token | Hex / Value | Description |
|---|---|---|
| `--bg-app` | `#070a14` | Deep navy/black application background |
| `--bg-sidebar` | `#090d1f` | Left navigation sidebar background |
| `--bg-surface` | `#0c1229` | Base card and viewport surface |
| `--bg-surface-elevated` | `#111a3b` | Elevated containers, buttons, inputs |
| `--bg-card` | `#0e1533` | Primary card background |
| `--bg-card-hover` | `#151e47` | Interactive card hover state |
| `--border-color` | `rgba(255, 255, 255, 0.08)` | Standard card and divider border |
| `--border-accent` | `rgba(99, 102, 241, 0.35)` | Active state / focus accent border |
| `--primary` | `#38bdf8` | Bright sky blue accent for pills, links, and badges |
| `--accent` | `#818cf8` | Soft indigo accent |
| `--accent-gradient` | `linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #38bdf8 100%)` | Primary brand accent gradient |
| `--btn-accent-grad` | `linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)` | High-impact action button gradient |
| `--success` | `#10b981` | Emerald green for completion badges and online status |
| `--warning` | `#f59e0b` | Amber warning and grace period indicator |
| `--danger` | `#ef4444` | Red error and cancellation indicator |
| `--text-main` | `#f8fafc` | Primary high-contrast typography |
| `--text-muted` | `#94a3b8` | Secondary labels and metadata |
| `--text-dim` | `#64748b` | Dim hints and subtle icons |

### 2.2. White Cream Light Theme (`[data-theme="white_cream"]`)

| Token | Hex / Value | Description |
|---|---|---|
| `--bg-app` | `#fbf9f4` | Warm alabaster/cream window background |
| `--bg-sidebar` | `#f2efe7` | Subtle warm off-white sidebar |
| `--bg-surface` | `#ffffff` | Pure white container surfaces |
| `--bg-surface-elevated` | `#f5f2ea` | Elevated action containers and inputs |
| `--bg-card` | `#ffffff` | Crisp white card background |
| `--bg-card-hover` | `#ede9de` | Card hover state with soft warm tint |
| `--border-color` | `rgba(0, 0, 0, 0.08)` | Delicate light divider border |
| `--border-accent` | `rgba(79, 70, 229, 0.45)` | Focused accent border |
| `--primary` | `#0284c7` | Deep sky blue for readable light-mode links |
| `--accent` | `#6366f1` | Vibrant indigo accent |
| `--text-main` | `#0f172a` | High-legibility deep slate typography |
| `--text-muted` | `#475569` | Mid-slate labels and metadata |
| `--text-dim` | `#94a3b8` | Subtle hints |

Theme switching is controlled via the General Settings panel (`#setting-theme`), persisted to `userData/clipxton_preferences.json`, and synced directly with Electron's `nativeTheme.themeSource` for native Windows frame coherence.

---

## 3. Typography & Spacing Specifications

- **Font Family:** `"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif`
- **Headings:**
  - Hero Title: `26px`, Semi-bold (`700`), Letter-spacing `-0.5px`
  - Section Headings: `14px` - `16px`, Semi-bold (`700`)
  - Body Text: `13px`, Regular (`400`) / Medium (`500`)
  - Micro-labels / Badges: `10px` - `11px`, Bold (`600` / `700`)
- **Corner Radii:**
  - Extra Small (`--radius-xs`): `4px` (Tags, micro-badges)
  - Small (`--radius-sm`): `8px` (Buttons, inputs, toggles)
  - Medium (`--radius-md`): `12px` (Cards, video stage)
  - Large (`--radius-lg`): `16px` (Panels, dropzone)
  - Full (`--radius-full`): `9999px` (Pills, badges, toggle sliders)
- **Shadows:**
  - Card Glow: `0 4px 20px -2px rgba(99, 102, 241, 0.25)`
  - Elevated Pop: `0 8px 30px rgba(0, 0, 0, 0.55)`

---

## 4. Screen Layouts & Workflows

### 4.1. Navigation & Header Chrome
- **Left Vertical Sidebar (`#app-sidebar`):**
  - Brand header with Clipxton icon and version badge (`v1.0.5`).
  - Navigation links: `Home`, `Generator`, `Projects`, `History`, `Settings`.
  - License status pill at the bottom (Free, Pro, Grace Period) triggering the license modal.
- **Top Header Bar (`#app-header`):**
  - Generator workflow stepper: `(1) Transcript & Request` ──> `(2) AI Response` ──> `(3) Generated Clips`.
  - Active project dropdown pill.
  - Quick utility buttons: Theme toggle, Update notification pill, and External documentation link.

### 4.2. Home Screen (`#view-home`)
- **Hero Banner:** "Turn your long videos into viral short clips using AI".
- **4-Step Process Guide Cards:**
  1. `1 Import Video` (Select or drag-and-drop file)
  2. `2 Prepare & Copy` (Extract transcript & prompt packet)
  3. `3 Generate with AI` (Paste AI response or execute cloud API)
  4. `4 Review & Export` (Trim boundaries, customize hooks & subtitles, export)
- **Dropzone & Recent Projects:**
  - Left (~65%): Oversized drag-and-drop dropzone supporting `.mp4`, `.mov`, `.mkv`, `.webm`, `.avi`.
  - Right (~35%): Recent projects card list with media status tags and thumbnail previews.

### 4.3. Clip Generator Screen (`#view-generator`)

#### Step 1 & 2: Transcript & AI Request Deck
- **Column 1 (Media & Transcript):** Video metadata card, scrollable transcript box with speaker turnover tags and word timestamps.
- **Column 2 (AI Prompt Packet Builder):** AI provider selector (ChatGPT, Claude, Gemini), prompt genre dropdown, zero-cost manual handoff guidelines, and "Copy Prompt Packet" action.
- **Column 3 (AI Response & Normalization):** Code editor for pasting JSON responses, format switcher, and "Validate & Load Clips" action with error callouts.

#### Step 3: Review, Customization & Preview Deck
- **Video Stage (Left Deck):**
  - Aspect ratio switcher buttons: `9:16 Vertical`, `16:9 Landscape`, `1:1 Square`.
  - Crop mode toggle (`Crop / Fill` vs `Fit / Letterbox`).
  - Video player with interactive dashed crop boundary guides.
  - Real-time word-by-word karaoke subtitle overlay.
  - **On-Screen Hook Title Overlay:** Editable hook banner overlaying the top of the video with controls for font size, horizontal position, vertical position, and box width percentage.
  - Interactive timeline scrubber with draggable In/Out trim handles and "Restore AI Boundaries" button.
- **Clip Deck (Right Deck):**
  - Clip cards displaying predicted retention score (e.g. `94/100`), editable headline title, hook rationale quote, duration pill, and accept/reject/export actions.

### 4.4. Unified Settings Screen (`#view-settings`)
- **General Tab:** Default clip count, duration sliders, hardware encoder selector (NVENC, QuickSync, AMF, CPU), and theme switcher.
- **Clip Settings Tab:** Whisper model selector and default AI prompt genre.
- **AI Providers Tab:** API key configuration for OpenAI, Gemini, and Claude with password masking.
- **Installation & Tools Tab:**
  - One-Click Easy Setup card (installs FFmpeg + base Whisper model simultaneously).
  - FFmpeg detection status card with manual download button.
  - Whisper models catalog with disk footprints and live download progress bars.
  - **Intel Arc GPU Acceleration Card:** Hardware detection badge and OpenVINO model download manager.
- **Storage Paths Tab:** Directory pickers for custom FFmpeg and Whisper model storage.
- **Output & Subtitles Tab:** 5 visual caption preset cards (*TikTok Pop*, *Karaoke Vibrant*, *Bold Yellow*, *Clean Minimalist*, *Boxed Badge*) with burn-in toggles and export directory picker.
- **Licensing Tab:** Active plan badge, device seat counter, license key activation form, and offline license file importer.
- **Diagnostics & Logs Tab:** Real-time log viewer for `worker.log` and `updater.log`.

### 4.5. Persistent Bottom Bar (`#global-bottom-bar`)
Anchored at the bottom across all views:
- **Status Indicator:** Glowing status dot (green idle, amber processing, red error), active operation title, and sub-task description.
- **Progress Track:** Gradient animated progress bar displaying precise percentage and ETA.
- **Context Actions:** "Cancel" button for ongoing operations; "🚀 Export Selected Clips (X)" primary action when clips are queued.

---

## 5. Modals & Dialogs

### 5.1. Licensing Modal (`#license-modal`)
- Displays current license state: `Free`, `Trial`, `Creator`, `Pro`, or `Studio`.
- Online activation tab for entering `CLX-PRO-XXXX-XXXX-XXXX` with Cloudflare edge validation.
- Offline activation tab for selecting `.clipx-license` files.
- Grace period countdown warning banner when running in offline grace mode.

### 5.2. Update Notification Modal (`#update-modal`)
- Shows current installed version vs available version on GitHub Releases.
- Markdown release notes viewer.
- Progress bar during update download.
- "Restart and Install" button invoking seamless NSIS in-place update.

---
*End of UI Design System & Style Guide.*

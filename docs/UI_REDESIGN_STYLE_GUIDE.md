# Clipxton Desktop UI — Redesign & Style Guide

## 1. Overview & Design Principles

The **Clipxton** UI has been redesigned to follow a sleek, minimalist dark theme with vibrant neon blue-violet accents. The interface is engineered for clarity, consistency, and focus, strictly adhering to the principle: *"Emphasize simplicity and function while removing anything unnecessary."*

Key architectural changes include:
- **Left Vertical Sidebar Navigation:** Instant access to `Home`, `Clip Generator`, `Projects`, `History`, and `Settings`.
- **Top Header Bar:** Dynamic Stepper indicator in Generator view, active project pill dropdown, and quick utility buttons.
- **Unified Settings Panel:** All setup tasks (FFmpeg installation, Whisper model downloads, storage directories, API keys, hardware acceleration) are centralized in one multi-tab panel, eliminating disjointed modal dialogs.
- **Persistent Bottom Status & Progress Bar:** Stays anchored at the bottom across all views to display the active operation, status indicator dot, smooth gradient progress bar, percent, ETA, and context actions (e.g. `Cancel` or `Export Selected Clips`).

---

## 2. Color Palette & Design Tokens

| Token | Hex / Value | Description |
|---|---|---|
| `--bg-app` | `#070a14` | Deep navy/black application background |
| `--bg-sidebar` | `#090d1f` | Left navigation sidebar background |
| `--bg-surface` | `#0c1229` | Base card and viewport surface |
| `--bg-surface-elevated` | `#111a3b` | Elevated containers, buttons, inputs |
| `--bg-card` | `#0e1533` | Primary card background |
| `--bg-card-hover` | `#151e47` | Interactive card hover state |
| `--border-color` | `rgba(255, 255, 255, 0.08)` | Standard card/divider border |
| `--border-accent` | `rgba(99, 102, 241, 0.35)` | Active state / focus accent border |
| `--primary` | `#38bdf8` | Bright sky blue accent for pills and links |
| `--accent` | `#818cf8` | Soft indigo accent |
| `--accent-gradient` | `linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #38bdf8 100%)` | Primary brand accent gradient |
| `--btn-accent-grad` | `linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)` | High-impact action button gradient |
| `--success` | `#10b981` | Emerald green for completion badges and online status |
| `--warning` | `#f59e0b` | Amber warning indicator |
| `--danger` | `#ef4444` | Red error/rejection indicator |
| `--text-main` | `#f8fafc` | Primary high-contrast typography |
| `--text-muted` | `#94a3b8` | Secondary labels and metadata |
| `--text-dim` | `#64748b` | Dim hints and subtle icons |

---

## 3. Typography & Spacing Specs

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

### 4.1 Home Screen (`#view-home`)
- **Hero Banner:** "Welcome back! Turn your long videos into viral short clips using AI".
- **4-Step Process Guide Cards:**
  1. `1 Import Video` (Add long-form video)
  2. `2 Prepare & Copy` (Extract transcript & AI request)
  3. `3 Generate with AI` (Paste AI response & create clips)
  4. `4 Review & Export` (Edit, select, and batch export)
- **Grid Layout:**
  - Left (~65% width): Large Drag & Drop panel with cloud upload icon and "Browse Video File" button.
  - Right (~35% width): "Recent Projects" panel with quick-load cards.

### 4.2 Clip Generator Screen (`#view-generator`)
- **Workflow Stepper in Top Bar:**
  - `(1) Transcript & Request` ──> `(2) AI Response` ──> `(3) Generated Clips`
- **Step 1 & 2 Layout (3-Column Deck):**
  - **Column 1:** Video thumbnail, filename, duration pill, Replace Video button, scrollable transcript box with timestamps, and transcript word count status.
  - **Column 2:** AI Provider selector (ChatGPT, Claude, Gemini), model dropdown, zero-cost note, prompt preview with pagination, and "Copy to Clipboard" button.
  - **Column 3:** Format switcher (JSON / List View), JSON response editor, and "Validate & Load Clips" button (transitions to Step 3).
- **Step 3 Layout (Review & Video Preview Deck):**
  - **Left Column:** Aspect ratio switcher (`9:16 Vertical`, `16:9 Landscape`, `1:1 Square`), video player viewport with crop guides and real-time word-by-word karaoke subtitles, crop pan slider, playhead transport controls, Trim In/Out buttons (`[Set In] [00:00.0]`, `[Set Out] [00:00.0]`), timeline scrubber, and "Restore AI Boundaries" button.
  - **Right Column:** Generated clips deck with clip count, "Select All" checkbox, clip cards with thumbnail duration badge, title input, timestamp pill, hook quote, viral score badge (`92`), accept (`✓`), reject (`✕`), and single export (`⬇`) actions.

### 4.3 Projects Screen (`#view-projects`)
- Header with search input (`Search projects...`) and `+ New Project` button.
- Responsive grid of project cards with thumbnail, clip count badge, source path, media existence status, and load/relink actions.

### 4.4 History Screen (`#view-history`)
- Chronological list of exported clips with project name, output path, duration, and "Open Folder" button.

### 4.5 Centralized Settings Screen (`#view-settings`)
- Sub-navigation tabs:
  - **General:** Clip count, duration range, hardware encoding dropdown (NVENC, QuickSync, AMF, CPU), theme selection, and system tray/update/notification toggles.
  - **Clip Settings:** Whisper model selector and default AI prompt genre.
  - **AI Providers:** $0 cost handoff guidelines, direct API key inputs, and external provider links.
  - **Installation & Tools:** One-Click Easy Setup card, FFmpeg status/installer, and Faster-Whisper models catalog with live download progress.
  - **Storage Paths:** Custom directory configuration for FFmpeg binaries and Whisper model cache.
  - **Output & Subtitles:** Subtitle preset selector (TikTok Pop, Karaoke Vibrant, Bold Yellow, Clean Minimalist, Boxed Badge), burn-in toggle, SRT export, and export directory picker.
  - **Diagnostics & Logs:** System log viewer with Clear and Copy actions.

### 4.6 Unified Persistent Bottom Bar (`#global-bottom-bar`)
- Fixed at the bottom of the window across all screens:
  - **Status Indicator:** Pulsing status dot (green online, amber busy, red error), status title, and operation detail.
  - **Dynamic Progress Bar:** Gradient track with percentage and ETA when tasks are active.
  - **Contextual Action:** "Cancel" button for long operations; "🚀 Export Selected Clips (X)" button when clips are ready in Step 3.

---

## 5. Developer Notes

- Frontend entry: `src/App.UI/index.html`
- Stylesheet: `src/App.UI/styles.css`
- UI Controller: `src/App.UI/renderer.js`
- Automated test script: `npm test` in `src/App.UI/` (runs syntax checks and `test_ui_structure.js`).

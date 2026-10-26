# AI Clipper Desktop App: UI/UX Design Research

**Executive Summary:** This document analyzes the user interface, user experience, and technical integration needed for a Windows-native AI-powered video clipper application. We define user **personas** (e.g. novice content creators vs. experienced editors) and detail their **workflows** (import video, transcription, AI-driven clip selection, preview/edit, export). We enumerate required **screens and controls** (main editing workspace, project browser, settings, dependencies download, logs) and propose **UI patterns** optimized for simplicity and accessibility. Key configuration controls include genre selection (comedy/serious/etc.), clip count/length, aspect ratio presets, and subtitle options (font/style, burn-in vs. separate file). We address **hardware/model settings** (GPU acceleration toggle, local vs. cloud AI model choice) and describe how to incorporate **prompt templates** with strict output formats. We also consider how to **explain AI decisions** (displaying why each clip was chosen based on “hook” or “engagement” factors). Technical data flows and formats are covered: transcription output (SRT or JSON timestamps), model I/O schema (prompt/response JSON), clip metadata, and file naming. We recommend a Windows UI stack (WinUI 3 as the modern standard), app packaging/updating (MSIX or Squirrel.Windows for auto-updates), and ensure **security/privacy** by preferring local processing. The report includes mermaid flow diagrams and a comparison table of UI patterns. Finally, we provide implementation and testing checklists, and suggest follow-up questions. 

## User Personas & Workflows

- **Novice Creator:** Wants a simple tool to auto-generate viral short clips from long videos. Expects minimal setup and guidance (e.g. default prompts for “hook” or comedic style). Workflow: open app, import video, choose clip style (e.g. comedy), and export final clips.
- **Experienced Editor:** Uses detailed settings, may tweak AI prompts, and fine-tune clip boundaries. Workflow includes more manual preview and edits.
- **Project Manager/Analyst:** Might batch-process multiple videos or review results (project browser to manage tasks, logs to audit output).

Typical **workflow steps** (also see diagram):

```mermaid
sequenceDiagram
    participant User
    participant App
    participant Model

    User->>App: Select video file
    App->>App: Transcribe video (timestamps)
    App->>Model: Send transcript + prompt
    Model-->>App: Return clip suggestions (with timestamps/reasons)
    App->>App: Cut video locally per suggestions
    App->>User: Display clips for preview & editing
    User->>App: Adjust selection/settings
    App->>App: Apply subtitle styling / aspect ratio
    App->>FileSystem: Export final short clips
    App-->>User: Completed
```

- **Import Video:** File-picker or drag-drop to load video; show metadata (duration, size).
- **Transcription:** App invokes local speech-to-text (e.g. OpenAI Whisper) with timestamps. Store result as SRT or JSON (both common formats).
- **AI Clip Selection:** On transcription complete, send transcript to chosen AI (GPT/Gemini/Claude). The user’s genre/style selection (e.g. “comedy vlog”) drives the prompt template. The model returns a fixed-format list of clip timestamps and rationales.
- **Preview & Edit:** Show suggested clips in timeline view. Allow user to adjust in/out points (drag handles) or accept as is. Show subtitle text on timeline if burn-in or separate file option selected.
- **Export:** On confirmation, the app cuts the clips via local tool (FFmpeg with GPU), renders subtitles (burned-in or generates .SRT file), and saves short videos.

## Screens and UI Layout

- **Main Workspace:** Central timeline/editor view. Display video frames, timeline ruler, and horizontal tracks for audio, subtitles, etc. The **Shotstack** example shows that familiar tools like a timeline and drag-drop preview help users quickly learn the interface. Controls for play/pause, zoom timeline, and clip trimming should be present.
- **Project Browser:** A home screen or sidebar showing recent projects, video files, and the ability to open/save projects. Includes “New Project”, “Open Video”, etc.
- **Settings Tab:** Configure global options (transcription model, default language, GPU toggle, prompt template editor). Include dependency management (e.g. download LLM or whisper model). Provide buttons like *“Test LLM”* or *“Download Models”*.
- **Dependencies/Updates Tab:** Lists required components (e.g. model binaries, ffmpeg). Show install status and an **Install/Update** button. For simplicity, use background installers (e.g. Squirrel.Windows or MSIX with silent updates). 
- **Logs / Console Panel:** A hidden or dockable panel showing ongoing tasks (transcribing, calling AI, cutting) and any error messages. Should allow copy of error text.
- **Export Dialog:** After clips selected, a final export pane with options (output folder, naming convention, number of clips override, aspect ratio presets, burn-in subtitles toggle, embed or file).

### Minimalist UI for Novices

- Use **clean layouts** with clear labels/icons. Avoid overwhelming menus. For example, use a **sidebar** or ribbon with major modes (Import, Transcribe, Clip Select, Export).
- **Wizard-Style Flow:** Optionally guide first-time users through steps (Import → Select Genre/Prompts → Preview → Export).
- **Tooltips & Onboarding:** Brief tips on hover (e.g. “Drag to trim clip”). Initial launch could show a quick walkthrough overlay.
- **Keyboard Shortcuts:** Support standard shortcuts (Ctrl+O for open, Ctrl+S for save, Space for play/pause, arrow keys for scrub, etc.).
- **Accessibility:** Follow Windows guidelines – ensure high contrast modes, screen reader labels for buttons, scalable fonts. Keyboard navigation must be logical (use tab order on controls). Offer adjustable text size and color-blind friendly design.

## Core Controls & Features

- **Genre/Style Selector:** A dropdown or button group (“Comedy”, “Serious”, “Money Talks”, “Vlog”, etc). Changing genre should load a corresponding AI prompt template.
- **Clip Count/Length:** Numeric fields or sliders to set **number** of clips and optional duration limits (e.g. max 60s). Defaults to something sensible (e.g. 10 clips, <60s each).
- **Aspect Ratio Presets:** Buttons or dropdown for 16:9 (desktop), 9:16 (portrait for reels), 1:1, etc. Changing ratio should update preview.
- **Subtitle Options:** 
  - **Styling:** Font size, color, background. Show a sample on preview. Default to accessible choices.
  - **Burn-in vs. External:** A toggle. Burn-in (hard-coded) assures compatibility; external .SRT is editable and smaller file size. We should cite that `.srt` is a common text format if needed.
- **GPU Acceleration:** Checkbox to enable hardware decoding/encoding (if supported). If GPU not present, disable with message. Likewise a toggle for using GPU with transcription.
- **AI Model Selection:** Option to use a **local model** (e.g. open-source LLM like GPT4All) vs. cloud API (OpenAI, Google). If cloud, prompt for API key (stored securely). Indicate costs or require login.
- **Prompt Template Editor:** Advanced users can tweak the AI prompt. But enforce an output format (e.g. JSON array of clips with timestamps). Provide a preview example.
- **AI Decision Rationale:** For each suggested clip, display why it was chosen (e.g. “High viewer retention”, “Strong hook”). This could be shown as captions or a side list. Helps trust. (Surfaces model output qualifiers).

## Data Formats and APIs

- **Transcription Output:** Use standard formats:
  - **SRT (.srt)** – plain text with index, time range, text. Widely supported.
  - **JSON** – An array of caption objects `{start, end, text}` (e.g. Whisper’s JSON output). 
- **AI Model I/O Schema:** Define a strict JSON format. For example, prompt the AI to output:
  ```json
  {
    "clips": [
       {"start": "00:05:23", "end": "00:06:10", "reason": "Punchline hook"},
       ... 
    ]
  }
  ```
  The UI should validate this format. (If using a cloud API, enforce token limits and clear error if format is wrong.)
- **Video Cut Metadata:** Internally, store each clip’s source file, start/end frame, resolution/ratio, and link to subtitle text. Could be a JSON per project. Naming: e.g. `Project1_clip01_00m05s-00m30s.mp4`.
- **File Naming Conventions:** Suggest a default like `originalname_part1.mp4`, `originalname_part2.mp4`, or include keywords from content. Allow user to override.

## Wireframes and Flow Diagrams

### User Flow Overview

```mermaid
graph LR
    A[Import Video] --> B[Transcribe]
    B --> C[AI Clip Selection]
    C --> D[Preview/Edit Clips]
    D --> E[Add Subtitles / Settings]
    E --> F[Export Clips]
```

*Figure: Simplified user flow from importing video to exporting clips.*

### UI Layout (Example)

```mermaid
flowchart LR
    Home[Project Browser] --> Workspace[Main Editing Workspace]
    Workspace -->|submenu| Settings[Settings & Models]
    Workspace --> Logs[Logs / Console]
    Home --> Settings
```

*Figure: App structure with main workspace and supporting panels.*

## UI Patterns: Alternatives & Trade-Offs

| Pattern / UI Element     | Pros                                               | Cons                                              | Use Cases / Notes                        |
|--------------------------|----------------------------------------------------|---------------------------------------------------|------------------------------------------|
| **Single-window UI**     | Unified view; no context-switch                    | May overwhelm beginners with too many controls    | Good for cohesive workflow (video editor timeline) |
| **Tabbed Interface**     | Organizes distinct modes (Import, Edit, Export)    | Tabs can hide options if misused                  | Useful to separate settings/logs from main editor |
| **Wizard (Step-by-Step)**| Guides novices; clear progression                  | Tedious for experts; rigid flow                  | First-time onboarding or one-click mode |
| **Sidebar Navigation**   | Consistent menu on left; easy to scan modes        | Takes screen real estate                            | Good for feature-rich apps (e.g. settings always visible) |
| **Ribbon Toolbar**       | Familiar to Windows users (Office-style)           | Can confuse novices; lots of buttons                | Advanced users; many commands (avoid for our minimalist goal) |
| **Modal Dialogs**        | Focused tasks (e.g. model settings popup)          | Interrupts flow; blocks editing                    | For critical choices (e.g. confirm export, error) |

Microsoft’s design guidance emphasizes **familiar controls** and not reinventing UI interactions. We should favor common video editing conventions (timeline, drag handles) and avoid novel widgets that confuse users.

## Tech Stack & Packaging

- **UI Framework:** **WinUI 3** (.NET/C# or C++) – Microsoft recommends this as the modern native Windows UI framework. It supports Fluent Design, high-DPI, and works on Win10/11. (Alternatively, WPF or .NET MAUI exist, but WinUI 3 aligns with current Windows UX.) 
- **Video Processing:** **FFmpeg** (with GPU support via NVENC/AMF/Vulkan). Use a .NET wrapper or run CLI for cutting, encoding, subtitle burn-in.
- **Transcription Model:** OpenAI Whisper or Azure Speech (for local GPU transcription). Store downloaded model files (with user consent) and allow toggle to use CPU-only if GPU missing.
- **AI Model Integration:** Provide both:
  - *Local model*: e.g. GPT4All or Llama-based for privacy. 
  - *Cloud API*: e.g. OpenAI GPT or Google Gemini/Claude via HTTP. Show warnings if internet used.
- **Packaging/Updater:** Use **Squirrel.Windows** (a popular installer and auto-updater framework) or MSIX App Installer (for Windows Store distribution). Auto-update should happen silently or ask before restart. Ensure updates occur in background without losing unsaved work (per Squirrel goals).
- **Dependency Installer:** On first run, app should check and download needed models (e.g. Whisper weights) and ffmpeg binary. Show progress bar. If download fails, show error with retry.
- **Security & Privacy:** Process all video/audio locally by default. If calling cloud APIs, clearly mark that transcripts or prompts are sent externally. Encrypt or securely store API keys. Allow “offline mode” that disables all internet calls.

## Testing and Quality

- **Unit/Integration Tests:** For critical flows (import, transcription, AI call stub, clip export). 
- **User Testing:** Gather feedback on novice usability – ensure terminology is clear. Simulate error states (missing model, API key, unsupported format).
- **Accessibility Checks:** Ensure UI is navigable via keyboard and readable by screen readers (e.g. using UI Automation in WinUI). Test high-contrast themes.
- **Performance:** Verify GPU acceleration speeds up tasks. Fallback gracefully if no GPU.
- **Backup & Recovery:** Auto-save project state periodically, so user can restart app without losing progress.

## Implementation Checklist

- [ ] Setup WinUI 3 app skeleton with project structure (MainWindow, pages).
- [ ] Implement **Import** feature: file dialog, metadata read.
- [ ] Integrate **Transcription** (e.g. Whisper) with progress indicator; output to SRT/JSON.
- [ ] Build **AI integration** layer: local LLM calls and/or HTTP API wrapper for GPT/Gemini/Claude. Include prompt templating logic.
- [ ] Design **Clip Suggestion** UI: parse AI JSON, render clips on timeline, show reasons.
- [ ] Add **Editing controls**: drag trim handles, delete clip, set clip count.
- [ ] Implement **Preview player**: play selected clip, toggle subtitles.
- [ ] Develop **Export** pipeline: run FFmpeg cut/join with chosen aspect ratio and burn-in options.
- [ ] UI for **Settings and Logs**: tabs or panels for app settings and log output.
- [ ] **Dependency manager**: tool to download/install models/ffmpeg on demand.
- [ ] **Installer/updater**: integrate Squirrel.Windows or MSIX for app distribution.
- [ ] **Localization** (optional): resource files for text, if needed.

## Testing Checklist

- [ ] Verify *Import* supports common video formats (MP4, MOV, etc.).
- [ ] Check transcription accuracy and timestamp alignment.
- [ ] Test AI prompts across genres; ensure output format is always valid.
- [ ] Validate that UI correctly highlights chosen clip segments and displays “why” info.
- [ ] Ensure subtitles appear with correct timing (burn-in vs .SRT).
- [ ] Test GPU toggle: app should fallback to CPU if GPU unavailable, with message.
- [ ] Confirm keyboard shortcuts work and are documented.
- [ ] Simulate errors: missing model files, transcription failure, API failure. UI should show clear error and recovery steps.
- [ ] Accessibility: Tab through all interactive elements; check labels and focus order.

## Next Questions

- Should the UI allow manual clip splitting beyond AI suggestions, or only accept AI-proposed clips?
- Is there a need for collaborative/team workflows (sharing projects)?
- How will we handle copyright/licensing for cloud AI usage within the app?
- Are there specific branding or theme requirements (app icon, colors)?
- What is the priority between features (e.g. real-time preview vs. batch processing)?

**Sources:** Microsoft recommends WinUI 3 for new Windows apps and highlights its modern Fluent design capabilities. A video editor’s timeline interface aids usability. Squirrel.Windows provides an auto-update framework for desktop apps. Standard subtitle formats like SubRip (.srt) use elapsed-time stamps.
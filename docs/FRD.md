# Omni Workspace: Functional Requirements Document (FRD)

| Item | Value |
|---|---|
| Product | Omni Workspace 1.0 (web app, REST API, shared packages) |
| Document | Functional Requirements Document |
| Readers | Business analysts, QA, engineers |
| Companion documents | `PRD.md` (product requirements, `PR-<AREA>-nn`), `SRS.md` (software requirements, `SRS-F-nn` / `SRS-NF-nn`, traceability to tests), `quality-performance.md`, `testing.md` |
| Source of truth | The code in this repository (`apps/api`, `apps/web`, `packages/*`). Where this document and the code disagree, the code describes the current behaviour and this document must be corrected. |

## 1. Introduction

### 1.1 Purpose

This document lists what Omni Workspace must do, feature by feature. Each functional requirement (FR) states its inputs, the processing, the outputs, the business rules and the acceptance criteria that QA uses to verify it. The automated tests that verify each FR are listed in the traceability matrix in `SRS.md` section 7.

### 1.2 Scope

Omni Workspace is an infinite board (a pannable, zoomable canvas) that holds application windows: Docs, Sheets, Slides, Calendar, Tasks, Notepad, Whiteboard, Sticky notes, Lattice boxes, Chart, Analysis, Import, AI chat, AI Studio, Digital twin, AR studio, Templates, Kaggle and Assistant. The same windows can also be shown as one vertical stack by category (FR-BOARD-17). It is driven by four input channels: camera hands (MediaPipe hand landmarks), voice (Web Speech in browsers, the device recognizer in the phone apps), keyboard and pointer/touch. Data is stored as compact "rules" (multi-omni segments) rather than raw cells. The product ships in three editions (server, client, lite), runs in desktop and mobile browsers as an installable web app, and as Android and iPhone/iPad apps (Capacitor) that carry the same web build.

In scope: everything in the repository at the time of writing. Every FR in this document is implemented. The AR studio (FR-AR: `apps/web/src/apps/ARApp.jsx`, `apps/web/src/lib/relief3d.js`, `apps/web/src/lib/glview.js`) is covered by unit and end-to-end tests. The Android and iPhone/iPad apps (FR-MOBILE-04 to FR-MOBILE-07: `apps/mobile`, `scripts/mobile-native.mjs`, `.github/workflows/mobile.yml`) are built by CI; `cap add android` and the manifest patch were verified locally, while the native Android and iOS builds run only in CI (no Java or Android SDK on the development machine).

### 1.3 Conventions

- "shall" marks a mandatory requirement; "should" a recommendation; "may" an option.
- Each FR has an ID `FR-<AREA>-nn`. Areas match the PRD: BOARD, INPUT, HANDS, VOICE, OFFICE, CAL, DATA, AI, TWIN, AR, SYNC, EDITION, MOBILE, PERF, PRIV, A11Y.
- "Traces to" names the PRD area the FR satisfies (for example `PR-HANDS`).
- "Status" is either **Implemented** (present in the code) or **In development, requirements provisional** (not yet in the code; the FR states the intended behaviour). No FR currently has the second status.
- World units are board coordinates before the camera transform; px are screen pixels.
- Durations are in milliseconds (ms) unless stated.

### 1.4 Actors

| Actor | Description |
|---|---|
| User | A person working on the board with any input channel. |
| Twin | The user's digital twin: a background worker that runs assigned tasks while the user is away. |
| AI agent | A language model reached with the user's own key, acting through workspace tools. |
| API service | The Node.js REST service (`apps/api`), optional, used by the server edition. |
| External services | AI providers (Anthropic, OpenAI, xAI, Google), MCP servers, the Kaggle API, the MediaPipe CDN, the browser's (or the phone's) speech service. |

### 1.5 Input channel policy (applies to every area)

Hands own **space** (where things are and how they are seen). Voice owns **meaning** (what to create, ask, compute, write, save and share). The keyboard (command palette) is the accessibility fallback and may run any intent. A small set of shell controls is shared by every channel. The exact rule is FR-INPUT-02.

---

## 2. BOARD: infinite board, windows and shell

### FR-BOARD-01 Board camera: pan and zoom
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** mouse drag on the empty board; mouse wheel / trackpad scroll; Ctrl or Cmd + wheel (and trackpad pinch, which browsers report as Ctrl + wheel); zoom buttons (minus, value, plus, fit); voice/keyboard `zoom in`, `zoom out`, `pan left|right|up|down`; hand gestures (FR-HANDS-05, FR-HANDS-12); touch (FR-INPUT-06).
- **Processing:** the camera is `{x, y, zoom}`. Background drag moves x/y by the pointer delta. Wheel without a modifier moves the camera by (-deltaX, -deltaY) unless the event target is inside an element marked `data-own-wheel` (sheets, charts and other apps that scroll themselves). Ctrl/Cmd + wheel zooms around the cursor by a factor of `exp(-deltaY * 0.0022)`. The zoom buttons multiply or divide by 1.25 around the viewport centre; the value button resets to 100 %. Typed or spoken `zoom in/out` uses factors 1.25 / 0.8; `pan` moves 240 px.
- **Outputs:** updated camera; the zoom value label (for example `125%`).
- **Business rules:** zoom shall be clamped to [0.12, 3] for every zoom path. On the first visit (camera at 0, 0, 1) the world origin shall be centred in the viewport. Spoken `zoom`/`pan` are space actions and are refused on the voice channel (FR-INPUT-02).
- **Acceptance:** (a) zoom-in from 100 % shows 125 %; two zoom-outs from 125 % show 80 %; (b) dragging the background pans; (c) no zoom path produces a zoom outside [0.12, 3].

### FR-BOARD-02 Open a window
Traces to: PR-BOARD, PR-MOBILE. Status: Implemented.
- **Inputs:** dock tile, voice/keyboard `new <app>` / `open <app>`, AI tools, twin jobs, other features that open windows.
- **Processing:** default sizes (world units): sheet 760x460, chart 640x380, analysis 620x560, doc 680x620, slides 760x520, calendar 820x600, tasks 440x520, whiteboard 760x520, sticky 260x240, lattice 340x300, ai 520x620, aistudio 720x600, twin 640x620, ar3d (AR studio) 720x600, templates 820x600, kaggle 860x640, note 480x400, import 560x520, assistant 480x560; any other kind 520x380. Width is limited to `max(260, (viewportWidth - 24) / zoom)` and height to `max(180, (viewportHeight - 140) / zoom)`. The window is placed at the view centre with a cascade offset of 28 units times (window count mod 8).
- **Outputs:** a new window record (id, kind, title, x, y, w, h, z, props, min=false), focused and on top.
- **Business rules:** calendar, tasks, assistant, import, AI Studio, twin, AR studio, Templates and Kaggle are single-instance: opening one again focuses the existing window. A new sticky note takes the next colour of amber, cyan, violet, lime, rose. A new slides window starts with one "Untitled deck" slide. Sheets, charts and analysis opened while a dataset is active bind to that dataset and column.
- **Acceptance:** (a) on a phone or iPad viewport a newly opened calendar window fits within the screen width and height; (b) opening Tasks twice leaves one Tasks window.

### FR-BOARD-03 Move and resize windows
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** pointer drag on the title bar (move) or the bottom-right corner (resize); synthetic pointer events from the hand controller.
- **Processing:** move/resize follow the pointer divided by zoom, listening on `window` so mouse, touch, pen and hand pointers behave the same. Drags that start on a button, input, select, textarea or editable content are ignored. On release, position (or size) snaps to a 24-unit lattice and the pre-drag layout is committed to the undo history once.
- **Outputs:** updated x, y (or w, h); one undo entry.
- **Business rules:** minimum size 260 x 180 world units. A click without movement records no undo entry. Double-clicking the title bar toggles maximize.
- **Acceptance:** after a mouse drag of about 200 px the window's x and y are multiples of 24 and within 12 units of the drag distance; Ctrl+Z restores the original x.

### FR-BOARD-04 Window states
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** title-bar buttons (minimize, maximize/restore, full screen, close); tray items; dock "Fold all" / "Restore N"; rail and keyboard intents `minimize [all]`, `restore [all]`, `maximize`, `full screen`, `exit full screen`, `close`.
- **Processing:** minimize hides one window (or all) and clears focus/full screen if they pointed at it; restore shows the most recently raised minimized window (or all); maximize stores the current geometry and fills the viewport (24 units from the left, 76 from the top, width viewport-48, height viewport-150, in world units at the current zoom), and a second maximize restores the stored geometry; full screen shows the same app outside the board with an "Exit full screen" button; close removes the window.
- **Outputs:** updated window flags; tray of minimized windows; full-screen view.
- **Business rules:** Esc leaves full screen (FR-INPUT-05). The close button is a deliberate control for hands (FR-HANDS-14). Minimize, restore, maximize, full screen and close are space actions (hands or keyboard, not voice).
- **Acceptance:** a sticky note minimized to the tray reappears from the tray; maximize widens it and a second maximize restores the exact width; full screen shows the same text; Esc returns to the board.

### FR-BOARD-05 Layout undo and redo
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, voice/keyboard `undo` / `redo`, hand sign thumbs-down (FR-HANDS-13).
- **Processing:** opening, closing, minimizing, restoring, arranging, maximizing, locking, unlocking and drag commits push a snapshot of `{windows, camera}` onto the history; undo restores the last snapshot and pushes the current one onto the redo stack; any new change clears the redo stack.
- **Outputs:** restored layout, animated.
- **Business rules:** the history keeps at most 41 snapshots (the newest 40 plus the current change). Content edits (text, cells, strokes) and camera-only moves are not undo entries. Each undo also notifies the hand comfort model (FR-HANDS-15).
- **Acceptance:** (a) drag then Ctrl+Z restores the original position; (b) after `arrange ring`, a thumbs-down changes the layout back; (c) Ctrl+Shift+Z re-applies an undone change.

### FR-BOARD-06 Arrange windows
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** `arrange grid|ring|rack|stack|spiral` (synonyms: circle = ring, cascade = stack, row = rack; `arrange` alone = grid; `<mode> layout|view`); the rail "arrange" button, which cycles grid, ring, rack, stack, spiral.
- **Processing:** all windows, in z order, are positioned by the layout formula for the mode around the view centre, sized for the current view, then the board fits (FR-BOARD-07).
- **Outputs:** new positions and sizes; one undo entry.
- **Business rules:** space action (hands or keyboard).
- **Acceptance:** `arrange in a circle` parses to mode `ring`; after `arrange grid` with several windows none overlap and all are visible after the fit.

### FR-BOARD-07 Fit all
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** fit button, rail "fit", `fit` / `show all` / `overview` / `reset view` / `home`; called after arrange, demo load and .omniws import.
- **Processing:** with no windows, centre the origin at 100 %. Otherwise compute the bounding box of all windows and choose the zoom that fits it with 80 px padding (and 60 px extra vertical room), clamped to [0.12, 1.2]. If a preferred window is given and the fit zoom would be below 0.3, show that window at a readable zoom of `min(1, (vw-24)/w, (vh-140)/h)` instead and focus it.
- **Outputs:** new camera.
- **Acceptance:** after `load demo data` on a phone the sheet is shown at a readable size, not as tiles.

### FR-BOARD-08 Virtual rendering and level of detail
Traces to: PR-BOARD, PR-PERF. Status: Implemented.
- **Inputs:** camera, window list.
- **Processing:** a spatial index with 512-unit cells answers which open (not minimized, not boxed) windows intersect the view plus a 200/zoom margin; only those, plus the focused window, are mounted. Below zoom 0.3 every open window except the focused one is drawn as a tile (accent bar, border, icon) on one canvas; when the tiles fit a bitmap of at most 4096 px per side and 3,000,000 px in area, the bitmap is drawn once per layout/zoom/theme and only slid while panning. Clicking a tile (pointer moved at most 6 px) focuses that window and flies to it at 100 %. A window that slides into view while the user is panning shows its frame first and mounts its app in the next idle moment (idle callback, 250 ms timeout; 60 ms where idle callbacks are missing). The dot grid is never drawn denser than one dot per 16 px.
- **Outputs:** mounted windows, tile canvas, board meta line.
- **Acceptance:** with 500 windows at fit-all, more than 300 tiles are on the canvas and at most 1 DOM window is mounted; at 100 % fewer than 60 DOM windows are mounted.

### FR-BOARD-09 Minimap, tray and board meta
Traces to: PR-BOARD. Status: Implemented.
- **Processing/outputs:** a 168 x 104 px minimap shows open windows and the view rectangle; clicking it centres the camera on that point. A tray lists minimized windows that are not inside a lattice box; clicking one restores it. A meta line shows `<zoom>% · [<n> tiles ·] <rendered>/<total> windows rendered`.
- **Business rules:** the minimap is hidden at viewport widths of 720 px or less.
- **Acceptance:** after fit the minimap is visible on a desktop and hidden on a phone; a minimized window appears in the tray.

### FR-BOARD-10 App orb and dock
Traces to: PR-BOARD, PR-INPUT. Status: Implemented.
- **Inputs:** click/tap or air touch on the orb; `show apps` / `hide apps` / `toggle apps` (and synonyms: unfold, fold, sidebar, dock, launcher, menu); finger snap heard by the microphone (FR-INPUT-07) or seen by the camera (FR-INPUT-09).
- **Processing:** toggles `settings.dock`. The dock lists the apps in groups Office (Docs, Sheets, Slides, Calendar, Tasks, Notepad, Templates), Create (Whiteboard, Sticky, Lattice box, AR studio), Data (Chart, Analysis, Import, Kaggle), AI (AI chat, AI Studio, Digital twin) and Help (Assistant). Apps the edition lacks are shown as locked hexagon tiles with the edition that unlocks them (FR-EDITION-03). "Fold all" minimizes all windows; "Restore N" restores all minimized windows and is disabled when none are minimized. The orb shows the window count.
- **Business rules:** `dock`, `launch` and `handsens` are shared intents allowed on every channel. On viewports of 720 px or less, opening an app from the dock closes the dock. The dock state is not remembered across visits (it starts folded).
- **Acceptance:** the dock opens by click, closes by voice `hide apps`, opens by a snap, and a dock tile opens its app; holding an open hand still over the orb opens it.

### FR-BOARD-11 Launch bay
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** the PUNCH IT button (click, tap, air touch, push), or the phrases `punch it`, `engage`, `launch`, `warp`, `go to warp`, `start the engine(s)`, `start app`.
- **Processing:** the launch bay shows the brand, a pacer ring, PUNCH IT, a context hint, the camera/microphone/sensitivity switches (FR-INPUT-03, FR-HANDS-11), the finger-snap option (labelled "Hear finger snaps too (mic) · the camera always sees them") and the edition chip. Launching plays a warp animation for 1100 ms (50 ms when the user prefers reduced motion), then sets `launched` and shows the board. A spoken launch while the bay is visible plays the same animation.
- **Business rules:** `launched` is not remembered: every page load starts at the launch bay. The footer states that the design is an original starship-bridge design.
- **Acceptance:** voice `punch it` shows the warp and then the board; tapping PUNCH IT on a touch device opens the board.

### FR-BOARD-12 Themes
Traces to: PR-BOARD, PR-EDITION. Status: Implemented.
- **Inputs:** `universe|galaxy|multiverse|omniverse [theme|mode|view]` (`galactic` = galaxy), `dark mode` / `night mode` (= universe), `light mode` / `day mode`; the theme menu.
- **Processing:** sets `settings.theme`; the root element gets class `theme-<name>`; the browser theme colour becomes `#eef2f8` for light and `#05070f` otherwise.
- **Business rules:** the lite edition offers only universe and light; other themes are refused with a locked message.
- **Acceptance:** each of galaxy, multiverse, omniverse, universe and light applies its class.

### FR-BOARD-13 Lattice boxes: lock and unlock
Traces to: PR-BOARD. Status: Implemented.
- **Inputs:** `new lattice box [called <name>]`; the box window (member checkboxes, Lock); rail lock/unlock; keyboard `lock box <name>` / `unlock box <name>`.
- **Processing:** lock folds member windows into the box (marked `boxed`, hidden, not rendered, not in the tray). Members are the ticked windows; with none ticked, the box window takes every other non-lattice window that is not in another box; the rail/keyboard lock without members takes open windows within 1200 world units of the box centre. Unlock places members on a lattice under the box: `cols = ceil(sqrt(n))`, cell = max(260, widest member) x max(180, tallest member), gap 48, starting 48 units below the box, and un-minimizes them.
- **Outputs:** box state locked/unlocked, member positions, one undo entry each.
- **Business rules:** lock and unlock are space actions: voice is refused. A rail/keyboard unlock of a box that has a key does not open it; it focuses the box and says a key is needed. Box names are title-cased in the title.
- **Acceptance:** locking a box with two windows hides both (2 windows marked boxed); unlocking shows both again; voice `unlock box keys` is refused.

### FR-BOARD-14 Lattice box keys
Traces to: PR-BOARD, PR-PRIV. Status: Implemented.
- **Inputs:** optional passcode when locking; optional finger key (a sequence of four fingers, default index, middle, ring, pinky, editable per position).
- **Processing:** a passcode is stored as `<salt>:<SHA-256(salt + passcode)>` with an 8-character random salt; unlock compares the hash. A finger key unlocks when the four finger buttons are tapped in order, or when the camera sees the thumb touch each fingertip in order (touch at 0.3 hand spans, release beyond 0.45).
- **Outputs:** unlocked box, or "Wrong passcode." / "Not the key; start again from the first finger."
- **Business rules:** the passcode text shall never be stored. A wrong finger restarts the sequence. The finger key order is stored in the box properties as plain finger names (it is not hashed).
- **Acceptance:** after locking with passcode `warp9` the stored windows contain no `warp9`; a wrong passcode shows the error; the right one unfolds the members; tapping index then ring shows "Not the key", tapping the four fingers in order unlocks.

### FR-BOARD-15 Toasts, comms line and command log
Traces to: PR-BOARD, PR-A11Y. Status: Implemented.
- **Processing/outputs:** toasts (info, success, result, error) appear in a polite live region, at most 4 at a time (newest kept), dismissed on click or after 4.5 s (8 s for result and error). The comms line in the top bar shows interim speech or "always listening…"/"listening…" while the recogniser runs, otherwise the last log entry as `<source> <text> → <result>`, otherwise a hint. Every command run or refused is logged (source, text, intent, result, refused flag), newest first, at most 200 entries.
- **Acceptance:** a refused spoken `zoom in` appears in the log with `refused: true`; the twin's welcome-back message appears as a toast.

### FR-BOARD-16 Wellbeing cues
Traces to: PR-BOARD, PR-HANDS. Status: Implemented.
- **Processing:** the orb glows warmer ("rest" state) when a break is due: at least 10 minutes of active use and at least 50 minutes since the last break, checked every 30 s; returning after more than 5 minutes without input counts as a break. The launch pacer ring follows a slow breathing rhythm of 6 breaths per minute (40 % in, 60 % out: 4 s in, 6 s out).
- **Business rules:** cues are never required, never block work and are not shown as an app.
- **Acceptance:** `breakDue` is false before 10 active minutes and true after 50 minutes without a break; the pacer level follows the 4 s / 6 s cycle.

### FR-BOARD-17 Stack view
Traces to: PR-BOARD, PR-MOBILE. Status: Implemented.
- **Inputs:** the menu's Board / Stack radio buttons; voice/keyboard `stack view`, `vertical view`, `one column`, `switch to stack view`, `show office|create|data|ai|help apps`, `stack data`; back with `board view`, `back to the board`, `exit stack view`, `unstack` (intent `layout`).
- **Processing:** sets `settings.layout` (`board` or `stack`) and `settings.stackCat` (`all`, `office`, `create`, `data`, `ai`, `help`). In stack view the board is replaced by one vertical column: every open, non-boxed window is shown full width and nearly full height, grouped by its app category in the order Office, Create, Data, AI, Help; scrolling (wheel, touch, hand scroll mode) snaps from one app to the next. Category tabs filter the stack and app chips jump to an app. When a window is focused (opened, picked by voice, next window) it scrolls into view and the filter returns to all if it was hidden. There is no pan or zoom, and the top bar shows only the voice, camera and menu controls; the rest move into the menu.
- **Business rules:** the view and category are remembered; an unknown stored value becomes `board` / `all` on load. Reset (FR-BOARD-18) returns to the board view.
- **Acceptance:** `stack view` shows the open apps in one full-width column by category with fewer top-bar icons; `show data apps` shows only Data apps; `board view` returns to the board.

### FR-BOARD-18 Clean-up commands
Traces to: PR-BOARD, PR-VOICE. Status: Implemented.
- **Inputs:** `clear everything`, `close all`, `clear the board`, `clean up the workspace` (intent `closeall`); `close others`, `close all but this` (`closeall` keeping the focused window); `reset`, `start over`, `new workspace`, `wipe everything`, then `confirm reset` (intent `reset`); `clear the whiteboard`, `clear ink` (`clearink`); `clear notifications` (`cleartoasts`); `clear the log`, `clear history` (`clearlog`).
- **Processing:** `closeall` closes every window except boxed members (and the focused window for "close others") as one undo entry, answering `closed N windows (say “undo” to bring them back)`. `reset` without confirmation only warns: "Reset erases every window, dataset, meeting and task on this board. Say “confirm reset” within 30 seconds to go ahead."; a `confirm reset` within 30 s erases windows, datasets, meetings, tasks, the twin and its jobs, the camera position, log, toasts and undo history and returns to the board view; a confirmation without a recent `reset` is refused. `clearink` empties the strokes and diagram of the focused whiteboard, or of every whiteboard. `cleartoasts` and `clearlog` empty the toasts and the command log.
- **Business rules:** reset is never done in one step. Settings, AI components and MCP servers are kept by reset.
- **Acceptance:** `clear everything` closes all windows and `undo` brings them back; `close others` keeps the focused window; `reset` alone changes nothing and `confirm reset` then gives an empty board.

---

## 3. INPUT: command pipeline and input channels

### FR-INPUT-01 One command pipeline
Traces to: PR-INPUT. Status: Implemented.
- **Inputs:** text from voice (source `voice`), the command palette and the Assistant window (`keyboard`), the AI tool `run_command` and twin command jobs (`keyboard`); intents from the hand rail and air touch (`hands`).
- **Processing:** text is parsed by `parseCommand(text, {columns})` with the active dataset's columns; the intent is checked against the edition (FR-EDITION-02), then against the channel policy (FR-INPUT-02), then executed; rail intents skip parsing.
- **Outputs:** a result message, toasts, state changes, a log entry; the call returns `{intent, result, refused?}`.
- **Business rules:** an exception during execution is caught, logged as `error: <message>` and shown as an error toast. The REST endpoint `POST /api/command` exposes the same parser (FR-DATA-10).
- **Acceptance:** the same phrase typed in the palette and spoken produces the same intent.

### FR-INPUT-02 Channel policy (no overlap)
Traces to: PR-INPUT, PR-HANDS, PR-VOICE. Status: Implemented.
- **Rules:** hand intents are exactly `arrange, zoom, pan, focus, maximize, minimize, restore, fullscreen, close, handmode, lock, unlock`. Shared intents allowed on every channel are `dock, launch, handsens`. Every other intent belongs to voice. The keyboard may run any intent. The intent `none` is never allowed except from the keyboard. Unrecognised speech (`dictate`) is allowed on voice.
- **Outputs on refusal:** a space action spoken returns `"<text>" is a space action: use your hands (rail, pinch) or Ctrl+K.`; a meaning action from hands returns `"<text>" needs voice or Ctrl+K: hands move space, voice gives meaning.`; both are shown as an info toast and logged as refused; state is unchanged.
- **Acceptance:** spoken `zoom in` is refused and the zoom is unchanged; the same text from the keyboard zooms in; `new document` from hands is refused.

### FR-INPUT-03 Camera and microphone switches
Traces to: PR-INPUT, PR-HANDS, PR-VOICE, PR-PRIV. Status: Implemented.
- **Inputs:** Camera and Microphone switches (role `switch`) on the launch bay and in the workspace menu; top-bar equivalents (hand icon for camera, infinity icon for always-on voice); voice/keyboard `hands on|off`, `voice on|off`, `always listen`, `stop listening`.
- **Processing:** the camera switch sets `settings.hands`; when true and the edition has hands, the hand controller runs (from the launch bay onward, not only after launch). The microphone switch sets `settings.voice` (always-on voice, FR-VOICE-03), which also starts on the launch bay.
- **Outputs:** switch state (`aria-checked`), subtitle text: camera "on · hand gestures" / "off" / "not available here"; microphone "on · always listening" / "off · hold Space to talk" / "speech not supported in this browser".
- **Business rules:** both choices shall be remembered per device (local storage) and restored on the next visit only when they were explicitly on. The camera switch is disabled when the browser has no `getUserMedia`; the microphone switch is disabled when the browser has no speech recognition. The camera switch is hidden in editions without hands (none at present). Switching the camera off stops the stream and removes the preview.
- **Acceptance:** switching both on at the launch bay starts the camera preview and listening before launch; after launch both top-bar toggles and both menu switches are on; after a reload both launch switches are on; switching the camera off in the menu removes the preview.

### FR-INPUT-04 Command palette
Traces to: PR-INPUT, PR-A11Y. Status: Implemented.
- **Inputs:** Ctrl/Cmd+K or the palette button; typed text; ArrowUp/ArrowDown; Enter; Esc or a click outside.
- **Processing:** shows up to 9 suggestions: the 6 most recent non-refused logged texts, `open <app>` for every app in the edition, and the example phrases of the command help, filtered by substring. Enter runs the highlighted suggestion, or the typed text when none is highlighted, with source `keyboard`, and closes the palette.
- **Acceptance:** Ctrl+K, typing `new sticky note`, Enter opens a sticky note.

### FR-INPUT-05 Keyboard shortcuts
Traces to: PR-INPUT, PR-A11Y. Status: Implemented.
- **Rules:** Ctrl/Cmd+K toggles the palette; Esc closes the palette, else leaves full screen; Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes a layout change, except while focus is in an input, textarea, select or editable element; Space held outside text fields is push-to-talk (FR-VOICE-02). In slide presenter mode, ArrowRight/PageDown/Space advance, ArrowLeft/PageUp go back, Esc ends.
- **Acceptance:** Esc leaves full screen; Ctrl+Z restores a dragged window.

### FR-INPUT-06 Mouse and touch
Traces to: PR-INPUT, PR-MOBILE. Status: Implemented.
- **Processing:** one finger on the empty board pans; a second finger starts a pinch anchored at the grab (the world point under the fingers' midpoint stays under it; zoom follows the finger spread, clamped to [0.12, 3]); lifting below two fingers ends the pinch. Windows, buttons and app content receive ordinary pointer events.
- **Acceptance:** a two-finger spread of about 200 px zooms the board by more than 1.8x; a one-finger drag of 120 px pans by more than 100 px.

### FR-INPUT-07 Finger snap (microphone)
Traces to: PR-INPUT. Status: Implemented.
- **Inputs:** microphone audio while the snap option is on (top-bar toggle or launch-bay checkbox "Hear finger snaps too (mic) · the camera always sees them").
- **Processing:** audio is captured with echo cancellation, noise suppression and automatic gain off, read from an analyser of 1024 samples (about 21 ms) every 16 ms, and passed to the snap detector at the audio context's sample rate. Per frame it measures the high-frequency level (RMS of the first difference, which mains hum, fans and the low tones of a voice barely reach), the brightness (first-difference energy / energy) and a mid level (RMS after a 300 Hz high-pass). Onset: the high-frequency level is above 0.003 and above 6x its noise floor, the brightness is at least that of a 900 Hz tone at the sample rate (`2(1 - cos(2π·900/fs))`; real snaps peak around 1.5 to 3.5 kHz), and the mid level is more than 2.5x the lowest mid level of the previous 3 frames (quiet before, so a "t" inside a word, which follows a vowel, is rejected). Confirmed when the high-frequency level falls to 25 % of its peak within 140 ms; a burst that lasts longer is dropped and raises the floor. Cool-down 450 ms. A detection toggles the dock and is logged with source `snap`. An audio context that starts suspended (no click yet) is resumed at once and again on the next pointer, key or touch.
- **Business rules:** the snap option is not remembered (off at every load). If the microphone cannot be opened, an error toast "Microphone unavailable for snaps: …" is shown and the option switches off. Speech (including hard consonants), low thumps, mains hum and sustained hiss shall not count as snaps. Audio stays on the device.
- **Acceptance:** one synthetic snap is detected within 130 ms; speech, a 70 Hz thump, hiss and a snap at 0.4 % level are not; two snaps 600 ms apart count twice, 200 ms apart once; a real-sounding snap (2.2 kHz ring, quiet microphone, mains hum) polled as the app polls is detected; in Chromium with a fake microphone playing generated audio, each snap toggles the apps sidebar and talking with a hard "t" never counts.

### FR-INPUT-08 Assistant window
Traces to: PR-INPUT, PR-A11Y. Status: Implemented.
- **Processing/outputs:** a command field that runs text with source `keyboard`; tabs: Voice (the command help table), Hands (the gesture guide and the list of hand-owned intents) and Log (the last 60 log entries, refused entries marked). `help`, `what can i say` and `commands` open or focus it.
- **Business rules:** the gesture guide should state the push threshold of the current sensitivity (see SRS section 8, open issue 1).
- **Acceptance:** `help` opens the Assistant; a command typed there runs.

### FR-INPUT-09 Finger snap (camera)
Traces to: PR-INPUT, PR-HANDS. Status: Implemented.
- **Inputs:** hand landmarks while the Camera switch is on; no microphone is needed.
- **Processing:** per hand, the engine measures (in hand spans) thumb tip to middle fingertip, thumb tip to index fingertip, and thumb tip to the index finger's middle joint, plus whether the middle finger is curled toward the wrist and whether the index finger is not curled. **Set:** thumb tip on the middle fingertip (below 0.32 spans) while the index is not pinched (thumb to index above the pinch-off ratio and at least 0.15 more than the set distance), held for 2 frames. **Release:** within 260 ms of the last set frame, the middle finger is curled into the palm, the thumb is more than 0.6 spans from the middle fingertip and rests by the index finger's middle joint (below 0.5 spans), and the index is not curled. The hand engine then emits `snap`; the hand controller toggles the dock and logs source `snap` with the text "finger snap (camera)". Cool-down 700 ms.
- **Business rules:** a slow change from set to release, opening the hand, a fist, a pinch, or going from the set straight to pointing or a thumbs-up shall not count.
- **Acceptance:** synthetic `snap-set` then `snap-release` frames fire one snap; slow, fist, pinch and open sequences never do; on every device project, with the microphone off, a camera snap opens the apps sidebar and the next one closes it.

---

## 4. HANDS: camera hand gestures

### FR-HANDS-01 Hand tracking acquisition
Traces to: PR-HANDS, PR-PRIV. Status: Implemented.
- **Inputs:** front camera stream (`facingMode: user`, ideal 640 x 480, video only).
- **Processing:** the MediaPipe Tasks Vision hand landmarker (package version 1.5.0; WASM files from the jsDelivr CDN, model `hand_landmarker.task` float16 from Google storage) is loaded on demand, in VIDEO mode, for up to 2 hands, with the GPU delegate and a CPU fallback. Detection runs once per new video frame inside `requestAnimationFrame`. Each frame yields 21 landmarks and a handedness label per hand.
- **Outputs:** landmark frames to the hand engine; a mirrored preview labelled "Camera preview (stays on this device)" (hidden on narrow screens); a status line while starting ("starting camera…", "loading hand model…").
- **Business rules:** frames shall be processed on the device; no image leaves it. On failure, a toast says "Camera hands unavailable: <reason>. Mouse, touch, voice and Ctrl+K still work." The URL flag `?fakehands` replaces the camera by a synthetic frame hook (tests and demos).
- **Acceptance:** with the camera on, the preview element exists; denying the camera shows the fallback toast and the rest of the app keeps working.

### FR-HANDS-02 Cursor
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** the cursor point is the index fingertip, mirrored for a selfie view, mapped through the comfort model's input zone (FR-HANDS-15) to screen px. Per hand, a motion cursor keeps the last `window` samples of x(t) and y(t) as a rolling arithmetic-progression rule (O(1) update), giving a lag-free position (used from 3 samples), the speed (rule slope, px/s) and the tremor (spread of residuals, sigma). The estimate passes a 1-euro filter (`minCutoff`, `beta` of the sensitivity level, cutoff scaled by the measured tremor). While the hand is still (speed below `steadyPx`) the cursor holds within a dead band of `deadZone + 2 * sigma` px and then follows with the band's slack.
- **Outputs:** one cursor element per hand (aria-hidden) with its pose, pinch state and a depth scale clamped to [0.6, 1.6].
- **Acceptance:** a resting hand with ±3 px tremor moves the cursor less than 1 px over 2 s; a 600 px/s sweep is tracked within 25 px and its measured speed is between 400 and 800 px/s.

### FR-HANDS-03 Pose classification
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** poses: pinch, fist, point, peace (two fingers), open, thumbs-up, thumbs-down, horns, unknown, none. A finger is extended when its tip is more than 1.15x as far from the wrist as its PIP joint; the thumb when its tip is more than 1.08x as far from the pinky knuckle as its IP joint; thumbs up/down by the thumb's rise relative to hand span (above 0.45 / below -0.45). A pose counts after `poseFrames` consecutive frames; a flicker restarts the count; losing the hand resets to none at once.
- **Acceptance:** synthetic hands of every pose at several sizes and positions classify correctly; two clean frames are not enough to enter a new pose at the default level and the third is.

### FR-HANDS-04 Pinch detection
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** pinch ratio = thumb-tip to index-tip distance divided by hand span (wrist to middle knuckle), so it does not depend on the distance to the camera. The engine uses the median of the last 3 ratios (capped at 10) so one bad frame cannot click. A pinch starts when the ratio is at most `pinchOn` and ends when it reaches `pinchOff`; a change must hold `pinchFrames` frames. Losing the hand lifts the pinch at once. On pinch-down the press point is anchored where the cursor was `lookbackMs` earlier (closing the fingers drags the fingertip); after release the offset eases back by 30 % per frame. For pose classification a pinch also requires the index to reach more than 1.3 spans from the wrist, so a fist does not read as a pinch.
- **Business rules:** `pinchOff` shall be greater than `pinchOn` (the detector refuses otherwise).
- **Acceptance:** the same pinch near and far gives the same ratio within tolerance; ratios inside the hysteresis band do not toggle the state; a change needs the configured number of frames.

### FR-HANDS-05 Hand modes
Traces to: PR-HANDS. Status: Implemented.
- **Inputs:** rail mode buttons; keyboard `hand mode select|move|zoom|scroll|draw`.
- **Processing:** one gesture acts, the pinch; the mode decides what it does: **select** carries a window (FR-HANDS-06); **move** pans the board by the hand's displacement; **zoom** multiplies the zoom by `exp((startY - y) / (0.35 * screenHeight)) * (depth / startDepth)^1.5` (up = in, closer to the screen = in), clamped to [0.12, 3], around the pinch start; **scroll** sends wheel events (`deltaY = 4 * dy`) to the element under the cursor; **draw** sends pen pointer events (ink on the whiteboard) and only the first hand draws. Changing mode releases any gesture in progress.
- **Outputs:** grab/pan/zoom/scroll/stroke start, move and end events; synthetic pointer events (pointer type `pen`, id 7301).
- **Business rules:** `handmode` is a hand intent (rail or keyboard, not voice). The mode is remembered in settings.
- **Acceptance:** in move mode a pinch dragged 200 px pans the board by more than 120 px; in zoom mode a pinch moved up zooms in by more than 1.2x and a pinch moved closer zooms in by more than 1.3x; in select mode a pinch yields one grab start, moves and one grab end.

### FR-HANDS-06 Select mode: pinch anywhere on a window carries it
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** in select mode, a pinch that starts anywhere on a window (its title bar, a note's text, a document page, any content) carries the whole window, as a hand picks up a sheet of paper: the press is delivered to the window's title bar. A pinch on the resize corner still resizes. A surface marked `data-hand-own` keeps the pinch for itself (the AR studio's 3D view, where a pinch turns the model, FR-AR-05). Releasing the pinch drops the window (pointer up, 24-unit snap, one undo entry).
- **Business rules:** a pinch over an air-touch control presses the control instead (FR-HANDS-07). A pinch on the empty board does nothing in select mode.
- **Acceptance:** a pinch on a notepad's text area, and on a document's body, carried 150 px moves the window by more than 100 units and leaves no drag in progress; a pinch on a title bar carries the window the same way.

### FR-HANDS-07 Air touch (dwell and pinch press)
Traces to: PR-HANDS. Status: Implemented.
- **Inputs:** the cursor over an air-touch target.
- **Processing:** targets are visible enabled buttons, elements marked `data-air`, `label.tool` and `a.tool`, at least 4 x 4 px, inside the viewport and not inside an `aria-hidden="true"` subtree; the list is cached for 200 ms; later elements win overlaps; each rectangle is grown by the current tolerance. Over a target, the board gesture is suppressed. A dwell timer runs only while the hand is still and shaped as one of the level's `dwellPoses`; when it reaches the hold time the target is pressed. A pinch over a target presses it at once. A progress ring on the cursor shows the dwell. A press calls the element's `click()` and flashes it for 260 ms.
- **Outputs:** press events with `via: dwell | pinch | push`.
- **Acceptance:** holding an open hand still over the orb for about 1.3 s opens the dock; a dwell over a control does not start a grab.

### FR-HANDS-08 Stable target identity: a held control presses once
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** each element keeps one target id for its whole life (held in a weak map), so when a press adds or removes buttons (a window opens, the dock re-renders) the control under the hand is still the same target: its dwell does not restart. After a press the target is remembered as pressed and is not dwell-pressed again until the hand leaves it. Travelling across controls never presses, because dwell runs only while the hand is still.
- **Acceptance:** sweeping an open hand across all dock tiles at about 300 px/s opens nothing; resting on the Notepad tile for 3 s opens exactly one notepad; resting 2 s longer still leaves one.

### FR-HANDS-09 Press cool-down
Traces to: PR-HANDS. Status: Implemented.
- **Rule:** after any press (dwell, pinch or push), no other press is accepted for the level's `cooldownMs` (low 1100, medium 750, high 400). A dwell that completes inside the cool-down keeps waiting rather than firing later on its own.
- **Acceptance:** at low sensitivity a second pinch 0.5 s after a press is ignored.

### FR-HANDS-10 Push to press (3D)
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** hand depth is the hand span relative to a learnt resting span (1 = usual distance, above 1 = closer), smoothed by a 1-euro filter; the resting span adapts by 2 % per frame only while the hand is not moving in depth (less than 3 % change). A push is a span growth of at least the level's `push` gain within 240 ms, at most one per 450 ms, while the pose is point or open. A push over a target presses it; a push elsewhere (not pinching, no gesture active) presses the button or `data-air` element under the cursor.
- **Business rules:** low sensitivity disables push (`push: null`); medium requires 20 %; high 14 %.
- **Acceptance:** at high a light push (span x1.33 over 4 frames) presses; at medium only a firm push (8 frames) presses; at low no push presses.

### FR-HANDS-11 Hand sensitivity
Traces to: PR-HANDS, PR-A11Y. Status: Implemented.
- **Inputs:** Low / Medium / High radio buttons (radiogroup "Hand gesture sensitivity") on the launch bay and in the menu; any channel: `hand sensitivity low|medium|high` (`middle`, `normal` = medium).
- **Processing:** sets `settings.handSens`; takes effect at once, also mid-gesture (any active gesture is released and the per-hand detectors are rebuilt). The levels are:

| Parameter | Low | Medium (default) | High |
|---|--:|--:|--:|
| Motion rule window (frames) | 10 | 7 | 5 |
| 1-euro minCutoff / beta | 0.5 / 0.006 | 0.85 / 0.012 | 1.3 / 0.025 |
| Dead zone (px) | 7 | 4 | 2 |
| Still below (px/s) | 110 | 170 | 280 |
| Pinch on / off (ratio) | 0.28 / 0.48 | 0.31 / 0.47 | 0.34 / 0.46 |
| Pinch frames | 4 | 3 | 2 |
| Pose frames | 5 | 4 | 3 |
| Dwell hold (ms), adaptive range | 1100 (900-1600) | 850 (650-1300) | 600 (450-1100) |
| Press cool-down (ms) | 1100 | 750 | 400 |
| Target tolerance (px) | 6 | 8 | 10 |
| Push gain | off | 0.20 | 0.14 |
| Pinch anchor look-back (ms) | 150 | 110 | 80 |
| Dwell poses | point, open | point, open, peace | point, open, peace, horns, unknown |

- **Business rules:** an unknown level is rejected (RangeError); a stored level outside low/medium/high is reset to medium on load. The level is remembered per device. The hint text shown is: low "steadiest: long, still holds; pushing never clicks", medium "balanced: still holds and firm pinches", high "quickest: short holds, light pushes".
- **Acceptance:** after `hand sensitivity low`, a still hold of about 1 s on the orb does not open the dock and a further 1 s does; choosing High in the menu sets `handSens` to high and marks that radio checked.

### FR-HANDS-12 Two-hand stretch
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** when two hands pinch at once (any mode except draw), one-hand gestures are released and a stretch starts, anchored at the grab: the world point under the hands' midpoint stays under the midpoint while the zoom follows the hands' spread (minimum span 24 px), clamped to [0.12, 3]. When the stretch ends, a hand still pinching is blocked until it releases, so the stretch does not turn into a grab.
- **Acceptance:** two pinching hands moving apart zoom the board by more than 1.3x.

### FR-HANDS-13 Hand signs
Traces to: PR-HANDS, PR-TWIN. Status: Implemented.
- **Processing:** thumbs-up and thumbs-down fire once per hold after 12 frames. Thumbs-up confirms: if a twin action is waiting it approves the first waiting action, else it closes the open command palette. Thumbs-down undoes the last layout change and notifies the comfort model. Both are logged with source `hands`.
- **Acceptance:** holding thumbs-up for 30 frames fires one sign; thumbs-down after `arrange ring` restores the previous layout and logs "thumbs down".

### FR-HANDS-14 Deliberate controls
Traces to: PR-HANDS, PR-A11Y. Status: Implemented.
- **Rule:** controls that destroy or lock things (class `danger` or attribute `data-deliberate`: window close, lattice lock, Delete avatar, Forget all keys, Remove/Delete buttons) need a dwell of 1.6x the current hold time.
- **Acceptance:** at medium a still hold of about 790 ms over a window's close button does not close it; a further steady hold closes it.

### FR-HANDS-15 Adaptive ergonomics (comfort model)
Traces to: PR-HANDS, PR-A11Y. Status: Implemented.
- **Processing (hidden, never shown as a feature):** (1) arm fatigue: shoulder load is estimated from hand height (10 % with the hand at the bottom of the frame, 50 % at the top) and accumulated as consumed endurance (Rohmert curve; loads at or below 15 % are sustainable and recover); as load rises the input zone (the camera rectangle mapped to the whole screen) shrinks by up to 12 % and drops by up to 14 %, so the same reach needs a lower arm; with no hand in view it recovers. (2) self-calibrating dwell: an undo within 2.5 s of a hand press counts as a slip and lengthens the hold by 80 ms (up to the level's maximum); 5 clean presses shorten it by 30 ms (down to the level's minimum). (3) tremor: resting jitter widens the target tolerance by up to 22 px and lowers the cursor filter cutoff (1.2 down to 0.5).
- **Business rules:** changing the sensitivity level resets the hold time to the level's value but keeps the learnt fatigue and tremor.
- **Acceptance:** two simulated minutes with a raised arm move the zone down; rest returns the load near zero; a quick undo lengthens the hold and a late undo does not; an alternating 0.4 % jitter raises the tolerance above 20 px.

### FR-HANDS-16 Hand rail
Traces to: PR-HANDS, PR-A11Y. Status: Implemented.
- **Processing/outputs:** with the camera on, a rail of large air-touch buttons shows the five modes and the space actions: arrange (cycling grid, ring, rack, stack, spiral), zoom in, zoom out, fit, next window, full screen, lock box (deliberate), unlock box. Each button also works by mouse and touch. Rail actions run as `hands` without parsing and are logged.
- **Acceptance:** air-touching the Move button sets the hand mode to move.

### FR-HANDS-17 Launch calibration
Traces to: PR-HANDS. Status: Implemented.
- **Processing:** with the camera on, the launch bay shows a second ring that follows hand openness (0 fist .. 1 open, size-invariant). After more than 90 frames with an observed openness range above 0.5, the range is stored as `settings.handCal {min, max}` and the hint changes to "Hand range set. Push toward the button, pinch it, or say “punch it”."
- **Acceptance:** openness rises monotonically from fist to open and does not depend on hand size.

---

## 5. VOICE: speech and the command language

### FR-VOICE-01 Speech recognition
Traces to: PR-VOICE. Status: Implemented.
- **Processing:** the browser's speech recognition (`SpeechRecognition` or `webkitSpeechRecognition`) runs continuously with interim results in the browser language (`navigator.language`, default en-US). Each final phrase is trimmed and run through FR-INPUT-01 with source `voice`. Interim text is shown on the comms line.
- **Business rules:** where speech recognition is missing, the microphone switch and talk buttons are disabled or hidden and everything else works. Inside the Android and iPhone/iPad apps the WebView has no working Web Speech API, so the device recognizer is used through the same interface (FR-MOBILE-05).
- **Acceptance:** with always-on voice, speaking `new sticky note` opens a sticky note without any key held.

### FR-VOICE-02 Push to talk
Traces to: PR-VOICE. Status: Implemented.
- **Inputs:** holding Space (outside text fields, without Ctrl/Cmd) or pressing and holding the microphone button.
- **Processing:** recognition starts on press; on release it stops after a 350 ms tail so the last words arrive, unless always-on voice is on.
- **Acceptance:** holding Space while saying a command runs it; releasing stops listening when always-on is off.

### FR-VOICE-03 Always-on voice
Traces to: PR-VOICE, PR-INPUT. Status: Implemented.
- **Inputs:** the infinity toggle, the Microphone switch, or the phrases `voice on`, `always listen`, `keep listening`, `listen always`, `turn on the mic`, `enable voice`; off by the same toggle or `voice off`, `stop listening`.
- **Processing:** sets `settings.voice`; recognition keeps running without a key held; the choice is remembered per device and listening resumes on the next visit (from the launch bay).
- **Acceptance:** the toggle shows `aria-pressed=true` and the comms line "always listening"; after a reload listening resumes; `stop listening` switches it off and stops the recogniser.

### FR-VOICE-04 Automatic restart
Traces to: PR-VOICE. Status: Implemented.
- **Rules:** browsers end recognition by themselves (silence, network, a time limit, a hidden tab). While always-on (or push-to-talk) is wanted, recognition shall restart: 50 ms after a normal end; after a quick failure (a session shorter than 2 s) with a growing pause of 300, 600, 1200, 2400, 4800 ms, then 8000 ms; and at once when the tab becomes visible again (the failure count resets). Recognition is never started while the tab is hidden.
- **Acceptance:** when the browser ends the session, a new session starts and listening continues.

### FR-VOICE-05 Microphone permission handling
Traces to: PR-VOICE, PR-PRIV. Status: Implemented.
- **Rules:** if the browser refuses the microphone (`not-allowed` / `service-not-allowed`) before the user has clicked or pressed a key in this visit, the app waits and retries on the first click or key. If it refuses right after the user switched voice on, always-on voice switches off and an error toast says "The microphone is blocked for this site, so voice cannot stay on. Allow it in the browser’s site settings, then turn ∞ on again." Other errors (no speech, network, aborted) are retried by FR-VOICE-04.
- **Acceptance:** with a refusal on load, the first click starts listening; a refusal right after switching on turns the toggle off and shows the blocked message.

### FR-VOICE-06 Parser fundamentals
Traces to: PR-VOICE. Status: Implemented.
- **Processing:** rule-based, offline, no model. Text is lower-cased, trailing punctuation and quotes removed. Spoken numbers become digits (`two hundred fifty` = 250, `a trillion` = 1000000000000, `1.5 million`). Column phrases match the active dataset's columns by exact name, a single letter (`column b`), ignoring spaces/underscores/hyphens, containment, then edit distance at most `max(1, floor(len/4))`. Each result carries `intent`, the original `text` and a `confidence` (0.9 typical, 0.6 for a bare app word, 0.3 for dictation, 0 for empty input).
- **Acceptance:** `average of price from row 10 to 500` with columns [date, price] gives `stat / mean / price / from 9 / to 500`; the API endpoint returns the same.

### FR-VOICE-07 Intent catalogue
Traces to: PR-VOICE, all feature areas. Status: Implemented.
- **Rule:** the parser shall recognise at least the intents in Appendix A, with the example phrases given there, evaluated in the order documented in the code (launch, workspace file, AI, twin, lattice, themes, office export, dock, explicit task, schedule, task, hand mode, window commands, modes, navigation, data, open, dictation).
- **Acceptance:** each example phrase in Appendix A parses to the listed intent and fields.

### FR-VOICE-08 Dictation
Traces to: PR-VOICE, PR-OFFICE. Status: Implemented.
- **Rule:** text that matches no command becomes `dictate` (confidence 0.3). When the focused window is a Notepad, Docs or Sticky note, the text is appended (space-separated) to its content; otherwise an info toast says `Didn't catch a command in "<text>". Say "help" for examples.`
- **Acceptance:** `the quick brown fox` parses to dictate; spoken into a focused notepad it is appended.

### FR-VOICE-09 Command help
Traces to: PR-VOICE, PR-A11Y. Status: Implemented.
- **Rule:** the command help list (rows of example phrases with their meaning, including the AR studio, share and restore, stack view, clean-up, templates and Kaggle) is shown in the Assistant's Voice tab and feeds the palette suggestions.
- **Acceptance:** the Assistant lists the help rows; the palette suggests their phrases.

---

## 6. OFFICE: documents, sheets, slides, notes, whiteboard

### FR-OFFICE-01 Docs
Traces to: PR-OFFICE. Status: Implemented.
- **Processing:** a word processor with a title field and markdown-style text (`#` headings, `-` bullets, `1.` numbers, `**bold**`), an Edit/Preview toggle with a page-like preview, and Export .docx.
- **Outputs:** `<title>.docx` (title block plus blocks from the text), built in the browser.
- **Acceptance:** a document titled "Mission report" with a `# Findings` heading and bullets exports a valid ZIP whose `word/document.xml` contains the title, the text and a `Heading1` style.

### FR-OFFICE-02 Sheets: editable grid
Traces to: PR-OFFICE. Status: Implemented.
- **Processing:** without a dataset, an editable grid (select a cell, double-click or type to edit, Enter/Tab to move). Formulas: `=SUM|AVERAGE|AVG|MIN|MAX|COUNT(A1:B3)` over a range, or `=A1`; no arithmetic expressions and no cycles.
- **Outputs:** .xlsx with numbers as numbers, text as inline strings and formulas kept as formulas.
- **Acceptance:** a SUM over a range shows the sum; the exported workbook contains the formula.

### FR-OFFICE-03 Sheets: dataset grid
Traces to: PR-OFFICE, PR-DATA. Status: Implemented.
- **Processing:** bound to a dataset, the grid is virtual: only visible rows are decoded from the rules; a custom scrollbar can address any row, including a 10^12-row virtual column. The status line shows the visible range "of <rows>". `find <value>` scrolls to and highlights the first matching row.
- **Outputs:** Export .xlsx with a header row and up to 100,000 rows (Excel's own limit is 1,048,576), plus any edited cells as a second sheet.
- **Acceptance:** after `load demo data` the status line contains "of 57,600"; the exported workbook has `xl/workbook.xml` and a sheet containing the column `revenue`.

### FR-OFFICE-04 Slides
Traces to: PR-OFFICE. Status: Implemented.
- **Processing:** a deck editor with a 16:9 preview; add, delete and reorder slides; title, subtitle, bullets (one per line); "Chart from data" inserts a bar chart of the sum of the active number column per category (top 8) from the active dataset (error toast when there is no category column); presenter mode (full screen, keys per FR-INPUT-05, click to advance).
- **Outputs:** .pptx (16:9) with title, bullets, native bar-chart shapes and speaker notes, in a dark or light theme; integer coordinates; presProps, viewProps and tableStyles parts present.
- **Acceptance:** `new slides` then `export powerpoint` downloads a .pptx containing `ppt/slides/slide1.xml` and `ppt/presProps.xml`.

### FR-OFFICE-05 Notepad and sticky notes
Traces to: PR-OFFICE. Status: Implemented.
- **Processing:** Notepad: plain monospace text with line and character counts; Save .txt and .docx. Sticky note: a small coloured card with a text area. Both receive dictation when focused (FR-VOICE-08).
- **Acceptance:** text typed in a sticky note is still there in full screen and after a .omniws round trip; Notepad Save .txt downloads a text file with the content.

### FR-OFFICE-06 Whiteboard
Traces to: PR-OFFICE, PR-DATA. Status: Implemented.
- **Processing:** ink with mouse, pen, finger or a hand in draw mode. Tools: pen (3 px), marker (14 px, 35 % opacity), eraser (removes strokes within 18 px). Five colours. Each finished stroke is stored as rules (`encodeStroke` with a tolerance of 0.75 px: a clock progression plus arithmetic pieces) with its tool, colour, width and raw point count, not as a point list. Undo removes the last stroke; Clear removes all; PNG exports the canvas. A status line shows strokes, points, raw bytes (24 per point) and rule bytes.
- **Acceptance:** a 41-point stroke is stored as one stroke with `raw` above 20 and an encoding shorter than 12 bytes per raw point; decoded points stay within the tolerance.

### FR-OFFICE-07 Export by command
Traces to: PR-OFFICE, PR-VOICE. Status: Implemented.
- **Inputs:** `export|download|save … word|docx|excel|xlsx|spreadsheet|powerpoint|pptx|slides|csv|json|ics|ical|calendar`, or `export` / `download` alone.
- **Rules (first match wins):** ics, or no format with Calendar focused: the calendar .ics; docx, or no format with a text app focused: the focused (or first) Docs/Notepad/Sticky as .docx ("Open Docs or Notepad first." if none); pptx, or no format with Slides focused: the focused (or first) deck ("Open Slides first."); Tasks focused with no format or xlsx: `tasks.xlsx`; xlsx, or no format with Sheets focused: the focused or first sheet, else the active dataset; csv: the active dataset decoded to CSV; otherwise the active dataset's rules as `<name>.omni.json` plus the decoded CSV. Without data: "nothing to export".
- **Business rules:** files are built in the browser and downloaded; nothing is uploaded.
- **Acceptance:** `export powerpoint` with a deck open yields .pptx; `export calendar` yields .ics; `export excel` with Tasks focused yields .xlsx.

### FR-OFFICE-08 Office file validity
Traces to: PR-OFFICE. Status: Implemented.
- **Rules:** .docx, .xlsx and .pptx shall be ZIP packages (STORED entries, CRC-32, UTF-8 names, byte-reproducible) of well-formed XML with every content-type override and relationship target present; XML text shall have illegal control characters removed; slide coordinates shall be integers. The writers have no third-party dependencies and run in the browser and in Node.
- **Acceptance:** the package validators pass for all three formats; CRC-32 of "123456789" is CBF43926; a flipped byte fails the CRC; the files open in Word, Excel and PowerPoint (manual check, `testing.md` entry 10).

### FR-OFFICE-09 Templates
Traces to: PR-OFFICE. Status: Implemented.
- **Inputs:** the Templates window (search field, family filter, template list); voice/keyboard `templates`, `open templates`, `brd template`, `roadmap template`, `template for <topic>` (intent `template`, which opens the library searched for the topic).
- **Processing:** the library (107 business-analysis and product templates in 6 families: Business Analysis (BABOK), Product Management, Technical, Discipline, Industry, Global & Regional) is loaded on demand. Search matches every word against title, summary, group, family and tags. Opening a template creates a real window of the matching app: a `doc` template becomes a Docs window (headings, guidance in italics, prompts as bullets), a `sheet` template a Sheets grid (header row and seed rows), a `deck` template a Slides deck (one slide per section, bullets), and a `diagram` template a Whiteboard with an editable diagram layer (FR-OFFICE-10).
- **Business rules:** the regional templates are a scoping aid, not legal advice (stated in the template text). Templates are offered in every edition.
- **Acceptance:** searching "BRD" and opening it gives a Docs window with the template's headings; a flowchart template opens as a Whiteboard diagram whose labels can be edited.

### FR-OFFICE-10 Diagrams on the whiteboard and AI flow diagrams
Traces to: PR-OFFICE, PR-AI. Status: Implemented.
- **Inputs:** a diagram template; the Templates AI tab (a brief, provider, Design); voice `design a flow diagram for <process>`, `draw a flowchart`, `create a process map` (intent `aidiagram`, which opens the AI tab with the brief); double-click on a diagram shape; "Clear diagram".
- **Processing:** a diagram is `{nodes, edges}` with shapes from a fixed set (box, process, decision, terminator, io, store, wide, component, interface, actor, lifeline, message, entity), drawn on the whiteboard canvas under the ink and fitted to the window (never above 1:1). The AI tab sends the brief to the user's own provider key through the agent loop with one tool, `create_flow_diagram` (2 steps at most, low effort, through the relay when the user turned it on); the model's output is repaired before drawing (missing ids, unknown shapes, edges to unknown nodes) and nodes without coordinates are laid out in layers. A designed diagram can be kept as one of "my templates" in this browser (`omni.mytemplates.v1`). Double-clicking a shape renames it (at most 80 characters); "Clear diagram" removes the diagram and keeps the ink.
- **Business rules:** AI diagrams need an AI-capable edition and a key (FR-EDITION-02); the key stays in the browser (FR-PRIV-02).
- **Acceptance:** model output with missing ids, unknown shapes and dangling edges is repaired and laid out in layers; the whiteboard status line shows the shape and connector counts.

---

## 7. CAL: calendar, scheduler and tasks

### FR-CAL-01 Schedule a meeting by voice
Traces to: PR-CAL, PR-VOICE. Status: Implemented.
- **Inputs:** a phrase that starts with schedule, book, set up, plan, put, add, create or new and contains a meeting word (meeting, meet, call, sync, review, standup, 1:1, one on one, appointment, interview, demo, session, catch up, event).
- **Processing:** people: `with <names>` split on commas and "and", title-cased; title: `about|called|titled|named|re <topic>`, else `<Kind> with <people>`, else `<Kind>`; day: today, tonight, tomorrow, `in N days`, `YYYY-MM-DD`, `[next] <weekday>`; time: `at H[:MM] [am|pm]`, `at noon`, `midday`; a bare hour 1 to 7 means the afternoon; duration: `for N minutes|hours [M minutes]`, `for an hour`, `for half an hour`, default 30; repeat: FR-CAL-02. Without a time the meeting takes the first free slot (FR-CAL-03) that day after now, else the next day, else 09:00 the next day.
- **Outputs:** a meeting rule `{id, title, with, start, minutes, every, count}`; the calendar opens on that day; a toast `Scheduled "<title>" <day> <time> for <n> min[, every <unit> × <count> (one rule)][ — overlaps "<title>"]`.
- **Business rules:** "the coming friday" means the next Friday after today (today's weekday means a week later); "next friday" means the Friday of next week when the coming one is still this week.
- **Acceptance:** `schedule a meeting with alex and priya tomorrow at 3pm for 30 minutes` gives people [Alex, Priya], offset 1, 15:00, 30 min; `schedule a meeting with ana tomorrow at 3` shows an event containing "Ana".

### FR-CAL-02 Recurring meetings as one rule
Traces to: PR-CAL, PR-DATA. Status: Implemented.
- **Rules:** repeat words: `daily`, `every day`, `each day` (day); `every weekday`, `weekdays`, `every working|business day`, `monday to friday` (weekday); `weekly`, `every week`, `every <weekday>` (week). Count: `for N days|weeks|times|occurrences`, default 12 for weekly and 10 otherwise. A series is stored as one rule regardless of its length. Occurrence k starts at `start + k * step` in local time, so daylight-saving changes keep the wall-clock time. Weekday series map working days to calendar days in closed form: with w the start's weekday (Monday = 0), `day(k) = 7 * floor((w + k) / 5) + ((w + k) mod 5) - w`. A weekday series that would start on Saturday or Sunday starts on Monday. Finding the occurrences in a visible range is O(1) to find the first index plus O(visible).
- **Acceptance:** a weekday series has only Monday to Friday occurrences; a 500-week series is one rule of under 200 bytes (versus over 20 KB listed) and its occurrence in a week of 2034 is found at 09:00 local.

### FR-CAL-03 Free slot finder
Traces to: PR-CAL. Status: Implemented.
- **Inputs:** `find a free slot|time`, `when am i free`, `availability`, with optional day and duration (default today, 30 min); the calendar form's "Find free slot".
- **Rules:** search 09:00 to 18:00 on a 15-minute grid, not before now, skipping every occurrence of every meeting that day; result is the first gap long enough, or none.
- **Outputs:** `First free <n> min on <day>: HH:MM–HH:MM` or `No free <n>-minute slot on <day> (9:00–18:00).`; the calendar highlights the slot.
- **Acceptance:** gaps shorter than the duration are skipped; for today the result is after now.

### FR-CAL-04 Conflict detection
Traces to: PR-CAL. Status: Implemented.
- **Rule:** when a meeting is scheduled or saved, every occurrence of it is compared with every other meeting's occurrences in its span; overlaps are reported in the toast (the meeting is still saved).
- **Acceptance:** a weekly meeting that collides with another meeting on its 9th occurrence is reported as a clash.

### FR-CAL-05 Agenda and cancellation
Traces to: PR-CAL. Status: Implemented.
- **Rules:** `agenda`, `my calendar|schedule|day`, `what's on`, `next meeting`, `upcoming meetings` with a day lists that day's occurrences; without a day it reports the next occurrence within 14 days ("No upcoming meetings in the next two weeks." when none). `cancel|delete|remove [the] meeting|call|event <text>` removes the most recently added meeting whose title or attendee contains the text.
- **Acceptance:** `my agenda today` parses to agenda; `cancel meeting with alex` parses to unschedule with title "alex" and removes that meeting.

### FR-CAL-06 Calendar window
Traces to: PR-CAL. Status: Implemented.
- **Processing:** a week view (Monday first) with previous/today/next; events placed by time (recurring ones marked); a "+ Meeting" form with title, attendees (comma separated), date, time (15-minute steps), duration (15, 30, 45, 60, 90, 120 min), repeat (once, daily, weekly) and occurrences (2 to 1000), "Find free slot", Save (with the clash toast) and Cancel; a .ics button.
- **Business rules:** minimum duration 5 minutes; a repeating form meeting has at least 2 occurrences.
- **Acceptance:** a meeting scheduled by voice appears as an event in the week view.

### FR-CAL-07 iCalendar export
Traces to: PR-CAL, PR-OFFICE. Status: Implemented.
- **Rules:** `omni-calendar.ics` per RFC 5545: CRLF line ends, lines folded at 75 octets, text escaped (backslash, semicolon, comma, newline), floating local times, and recurring meetings kept as a rule: `RRULE:FREQ=WEEKLY|DAILY[;BYDAY=MO,TU,WE,TH,FR];COUNT=<n>`.
- **Acceptance:** the file starts with `BEGIN:VCALENDAR\r\n`, contains `SUMMARY:Meeting with Ana` and an `RRULE:FREQ=` line.

### FR-CAL-08 Tasks
Traces to: PR-CAL. Status: Implemented.
- **Inputs:** `add|new|create [a] [high|urgent|important|low [priority]] task|todo <title>`, `remind me to <title>`, `todo <title>`; `complete|finish|done|tick|check off|mark [task] <n|text> [as done]`; `clear|remove|delete completed|done|finished tasks`; the Tasks window (add field, tick, filter open/done/all, .xlsx).
- **Rules:** priority: the prefix, or "urgent", "asap", "high priority", "important" in the text (high), "low priority" (low), else normal; a trailing day phrase is the due date and is removed from the title. An explicit "add … task" is a task even when the title sounds like a meeting. `complete task <n>` uses the 1-based position in the task list; text matches the first open task containing it ("No such task." otherwise). The Tasks window sorts open before done, then by priority, due date and creation. Export: `tasks.xlsx` with columns done, task, priority, due.
- **Acceptance:** `add task send the report tomorrow` gives title "send the report", due tomorrow, normal; `add high priority task book the venue by friday` gives high priority due Friday; `complete send the report` marks it done; `export excel` with Tasks focused downloads .xlsx.

---

## 8. DATA: rules engine, import, analysis

### FR-DATA-01 Import CSV
Traces to: PR-DATA. Status: Implemented.
- **Inputs:** a .csv, .tsv or .txt file (choose or drop), or pasted text.
- **Processing:** files over 64 MB are refused with an error toast. The text is encoded to a rule table in a Web Worker (inline when workers are missing). The encoding is verified lossless at the cell level by decoding during encode. Only the rules are kept; the text is dropped.
- **Outputs:** a dataset, a Sheets window bound to it, a rules report (raw bytes, rule bytes, gzip of CSV versus gzip of rules, per column, with the rule families used), a toast `<name>: <raw> → <rules> of rules (<ratio>×), lossless.`; on failure `Import failed: <reason>`.
- **Acceptance:** a CSV of 4,000 rows encodes with a ratio above 50 and decodes to exactly the same text.

### FR-DATA-02 Datasets are stored as rules only
Traces to: PR-DATA, PR-PRIV. Status: Implemented.
- **Rule:** datasets shall be kept, saved, exported and uploaded as rule tables (or virtual specs), never as raw cells. Restoring rebuilds the columns from the rules.
- **Acceptance:** a .omniws file of a 500-row dataset contains no raw rows, is under 4,000 bytes, and the restored column sums exactly.

### FR-DATA-03 Demo dataset
Traces to: PR-DATA. Status: Implemented.
- **Inputs:** `load demo data`, `demo|sample|example data|dataset|sales`.
- **Processing:** builds a 57,600-row sales CSV, encodes it in the worker, opens Sheets (revenue), Analysis (revenue), Chart (temperature) and the rules report, arranges a grid and fits preferring the sheet.
- **Outputs:** toast `Sales demo: <raw> CSV → <rules> of rules (<ratio>×), lossless.` (measured 3,191,170 bytes to 280,272 bytes, 11.4x).
- **Acceptance:** the sheet shows "of 57,600" within 30 s.

### FR-DATA-04 Statistics by voice
Traces to: PR-DATA, PR-VOICE. Status: Implemented.
- **Inputs:** `sum|total`, `average|mean|avg`, `median`, `min|minimum|lowest|smallest`, `max|maximum|highest|largest|biggest`, `standard deviation|std|stdev`, `variance`, `count|how many`, `<n>th percentile|quantile`, `p<n>`, `<n>th smallest|largest`, with an optional column and `rows|from A to|through|until B`.
- **Rules:** the dataset is the focused window's dataset, else the most recently added; the column is the named one, else the focused window's column, else the second number column (or the first). A spoken row range A..B (1-based, inclusive) becomes [min(A,B)-1, max(A,B)). Sum, mean, std, variance, min, max and count use the range; median, quantile and k-th are over the whole column. Date columns show min, max, median, quantile and k-th as ISO dates. Errors: no data ("No data yet. Say \"load demo data\" or open Import."), unknown column, text column.
- **Outputs:** `<op>(<column>)[ rows a–b] = <value>  ·  <k> rule segment(s), closed form` as a result toast.
- **Acceptance:** after the demo, `average of revenue` returns a result matching `mean(revenue) = `.

### FR-DATA-05 Analysis
Traces to: PR-DATA. Status: Implemented.
- **Inputs:** `describe|analyse|summarise|summary|insights|statistics|stats [column]`, `trend|regression|slope|growth`, `forecast|predict|extrapolate|project [next N]` (default 10), `histogram|distribution|spread`, `chart|plot|graph|visualise|draw`, `correlate|compare|relationship <a> and|with|vs|to <b>`, `group|break down|split <value> by|per <category>`, `find|search|where is|locate|look for <number>`.
- **Outputs:** Analysis window (summary statistics, trend, forecast, group-by, correlations); trend toast `slope <s> per row, r² <r2>`; forecast toast with the first 5 values and the method; histogram opens the chart in histogram mode and reports the busiest of 10 bins; correlation `correlation(a, b) = <r>` (4 decimals, "n/a" if undefined); group-by requires a category column ("Group by needs a category column, e.g. \"group revenue by region\".") and reports the first 4 groups by sum; find opens Sheets at the first matching row or says it is not in the column.
- **Acceptance:** `group revenue by region` returns 4 groups for the 4 regions; `correlate units and revenue` resolves both columns.

### FR-DATA-06 Virtual columns
Traces to: PR-DATA. Status: Implemented.
- **Inputs:** `create|generate|virtual … AP|GP|HP|arithmetic|geometric|harmonic [progression] [start a] [step|ratio|by|times b] … <N> [rows]`; the API `POST /api/virtual`.
- **Rules:** spec grammar `AP a h N`, `GP a r N`, `HP a h N`, `CYC v1,v2,… N`, `POLY c0,c1,… N`, with N a positive safe integer (`1e12` allowed). Defaults from voice: a = 1, step 1 (GP ratio 2). Only visible values are computed; totals, mean, median, min and max come from closed forms.
- **Outputs:** a dataset with one column `value`, a Sheets window and a Chart window; toast `Virtual column <spec>: <rows> rows from one rule (<bytes> bytes).`; an unknown family or bad count gives `Could not build "<spec>": <reason>`.
- **Acceptance:** `create virtual AP 5 3 a trillion rows` gives spec `AP 5 3 1000000000000`; the values at rows 999,999,999,990 to 999,999,999,994 are `5 + 3k`.

### FR-DATA-07 Sheet scrolling and chart level of detail
Traces to: PR-DATA, PR-PERF. Status: Implemented.
- **Processing:** the dataset grid decodes only visible rows (`window(i, j)` per column). The chart draws a line as a min/max band and mean per pixel bucket (each a closed-form range query) or a histogram (counts at bin edges); wheel zooms the row range around the cursor, drag pans it. A 10^12-row column draws as fast as 100 rows.
- **Acceptance:** scrolling the 57,600-row sheet stays above the device's frame-rate floor (SRS-NF-05).

### FR-DATA-08 Dataset export
Traces to: PR-DATA, PR-OFFICE. Status: Implemented.
- **Rule:** `export csv` downloads `<dataset>.csv` decoded from the rules; `export` / `export json` with only a dataset active downloads `<dataset>.omni.json` (the rules) and the CSV, with the toast "Exported the rules (.omni.json) and the decoded CSV.".
- **Acceptance:** the downloaded CSV equals the imported CSV.

### FR-DATA-09 Exactness guarantees
Traces to: PR-DATA. Status: Implemented.
- **Rule:** the system shall publish which answers are exact and which are estimates (for example AP power sums exact, HP sums an estimate with relative error about 1e-12, `encodeTable` lossless, `encodeStroke` lossy within its tolerance) and a list of cases where ordinary data structures are better (at least 5), via `GET /api/guarantees`.
- **Acceptance:** `guarantees.ap_power_sum` is "exact" and `whereNormalWins` has at least 5 entries.

### FR-DATA-10 Server-side rules services
Traces to: PR-DATA, PR-SYNC. Status: Implemented.
- **Rule:** the API shall encode numbers to rules, decode rules to numbers, answer closed-form queries, encode/decode/analyse CSV tables, serve virtual column windows and parse commands, as specified in SRS section 3.4.
- **Acceptance:** the book example `[3,5,7,9,11,13,99,17,19,21,2,6,18,54,162,40,40,40,40]` encodes to 3 segments with 1 exception, its total is 606, `indexOf 54` is 13, and decoding returns the same values.

### FR-DATA-11 Kaggle
Traces to: PR-DATA, PR-AI. Status: Implemented (server and client editions).
- **Inputs:** the Kaggle window with pages Notebooks, Competitions, Datasets, Models, Benchmarks and Account; voice/keyboard `open kaggle`, `kaggle competitions|datasets|models|benchmarks|account`, `new kaggle notebook`, `new jupyter notebook` (intent `kaggle`, with the page; "new" starts an empty notebook).
- **Processing:** calls go to the Kaggle API as `POST https://api.kaggle.com/v1/<service>/<Method>` with a camelCase JSON body, authorised by the user's Kaggle API token (Bearer) or a legacy username and key (Basic). In the server edition they go through the API's pass-through relay `POST /api/kaggle/relay/<service>/<Method>` (service and method names checked, fixed host, only content-type and authorization forwarded), and file uploads through `PUT /api/kaggle/relay/upload?url=` (public https URLs on Google Cloud Storage or Kaggle hosts only). Notebooks are written as cells in the workspace, start from starters (for example exploratory data analysis) and download as `.ipynb` (nbformat 4) or `.py` (percent cells); pushing one saves it on Kaggle and starts a run there (CPU, GPU or TPU as chosen), with status and outputs shown. Competitions: search, data files, leaderboard, submissions and submitting a file. Datasets: search and create from files. Models: search and create. Benchmarks: models, leaderboards and tasks.
- **Business rules:** the workspace never runs Python; Kaggle runs the notebooks the user pushes. The Kaggle token is kept with the AI keys in this browser and never enters exports, cloud saves or links (FR-PRIV-02); the relay forwards it and keeps nothing. Without a token, calls answer "add your Kaggle API token first". In the client edition calls go straight to Kaggle; if Kaggle refuses the browser, the message points to the server edition's relay. Kaggle is locked in the lite edition.
- **Acceptance:** calls are `POST <service>/<Method>` with camelCase JSON and Bearer or Basic auth, through the relay when configured; cells round-trip through `.ipynb` and `.py`; the relay accepts only Kaggle service methods and uploads only to Kaggle storage; starting a notebook from a starter and downloading `.ipynb` and `.py` works in the browser.

---

## 9. AI: bring-your-own-key agents and MCP

### FR-AI-01 API keys (BYOK)
Traces to: PR-AI, PR-PRIV. Status: Implemented.
- **Inputs:** AI Studio, Keys tab: a password field per provider (Claude (Anthropic), OpenAI, Grok (xAI), Gemini (Google)), Save, "Get a key" link, "Remember keys on this device", "Forget all keys".
- **Processing:** keys are stored under `omni.ai.secrets.v1` in localStorage when "remember" is on, otherwise in sessionStorage (cleared when the tab closes). A saved key is shown masked as the first 6 and last 4 characters (`sk-ant…ABCD`); keys of 10 characters or fewer show as dots.
- **Business rules:** keys shall never be written into the workspace document, the local workspace record, a cloud save or a .omniws file (FR-PRIV-02).
- **Acceptance:** after saving `sk-ant-e2e-0000000000-ABCD` the field placeholder reads "saved sk-ant…ABCD" and an exported .omniws does not contain `sk-ant-e2e`.

### FR-AI-02 Provider adapters and models
Traces to: PR-AI. Status: Implemented.
- **Processing:** one adapter shape for all providers. Claude uses the official Anthropic SDK in browser mode (2 retries, up to 16,000 output tokens); models that accept an effort setting get `output_config.effort` (low, medium, high, xhigh, max; default medium); the listed models that support server-side refusal fallbacks use them by default. OpenAI and Grok use the Chat Completions endpoint with function tools (up to 8,000 completion tokens); Gemini uses generateContent with a schema subset (no additionalProperties, $schema, default, examples, title). "List models" fetches the provider's model list. Default Claude model `claude-opus-5-5`; OpenAI, Grok and Gemini have no default model and ask the user to pick one.
- **Outputs:** per step: text, tool calls, a stop reason (end, tool_use, max_tokens, refusal, pause).
- **Business rules:** errors are mapped to readable messages (401 key rejected, 403 model not allowed, 404 unknown model, 429 rate limit, network/CORS with a hint to use the relay).
- **Acceptance:** each adapter produces the provider's request shape and round-trips tool results; a refusal surfaces its category.

### FR-AI-03 Agent loop
Traces to: PR-AI. Status: Implemented.
- **Rules:** at most 8 model steps per request; a tool call with an unknown name, invalid JSON arguments or arguments failing the tool's schema (type, required, enum, additionalProperties) returns an error result to the model instead of running; a mutating tool asks for approval first when the component requires it, and a declined call returns "The user declined this action. Ask before trying something else."; tool output longer than 20,000 characters is truncated with a marker; a refusal ends the run; the user can stop a run.
- **Acceptance:** approval, unknown tool, invalid arguments and the step limit behave as stated.

### FR-AI-04 Workspace tools
Traces to: PR-AI. Status: Implemented.
- **Rule:** built-in tools in groups: workspace (`get_workspace`: windows, datasets and columns, meetings in 14 days, open tasks, focused window; `run_command`: runs any command text as the keyboard, mutating), data (`describe_column`: exact summary statistics), office (`write_document`, `create_slides`, `add_sticky_note`, mutating), planner (`list_agenda`, 1 to 90 days, default 7). A component exposes only its selected groups; the group `mcp` adds every enabled MCP server's tools.
- **Acceptance:** an agent with only the data group cannot call `run_command`.

### FR-AI-05 AI chat window
Traces to: PR-AI, PR-VOICE. Status: Implemented.
- **Inputs:** typed messages; `ask [the] ai|agent|computer|claude|gpt|grok|gemini <prompt>`, `hey omni <prompt>`, `computer, <prompt>`, `agent <prompt>`.
- **Processing:** opens (or reuses) an AI window and sends the prompt to the selected component. Without a key: "No <provider> key yet. Open AI Studio → Keys and paste your own key (it stays in this browser)." The transcript shows user text, AI text, tool calls, results and errors; an approval row offers Allow / Decline; Stop aborts. The last 60 transcript entries are kept with the window (and therefore saved and exported).
- **Acceptance:** `ask ai how many windows are open` without a key shows the BYOK message.

### FR-AI-06 AI components
Traces to: PR-AI. Status: Implemented.
- **Processing:** create, edit, open and delete components: icon (up to 2 characters), name (default "My AI"), provider (default = the current provider), model (blank = default), instructions, a brief of three optional fields (Purpose: why it exists; Intent: what the person wants from it each time; Outcome: what a finished job looks like), tool groups, "ask before changes". The brief is added to the component's instructions under "Your brief", and when an outcome is set the model is told to check its result against it and say in one line whether it is met. The list shows the purpose. Templates (each with a purpose, intent and outcome): Ship computer, Data analyst, Meeting planner, Doc writer.
- **Business rules:** components are part of the workspace and are exported.
- **Acceptance:** a component named "Quartermaster" appears in the list and in the .omniws export; purpose, intent and outcome entered in the builder are kept with the component.

### FR-AI-07 MCP servers
Traces to: PR-AI. Status: Implemented.
- **Inputs:** name (optional, default the host; non-word characters replaced, at most 24 characters), an http(s) URL of a Streamable HTTP MCP endpoint, an optional bearer token; enable/disable, Test, Remove.
- **Processing:** the client sends JSON-RPC 2.0 POSTs: `initialize` (protocol 2025-06-18, client "omni-workspace"), `notifications/initialized`, `tools/list` (following cursors up to 500 tools) and `tools/call`; replies may be JSON or an SSE stream; the `mcp-session-id` is kept and the negotiated protocol version is sent after initialisation. Tools are exposed as `mcp_<server>_<tool>` (at most 64 characters) and count as mutating unless annotated read-only.
- **Business rules:** the server list stores id, name, URL and enabled only; tokens are kept with the keys in the browser (FR-PRIV-02). MCP is unavailable in the lite edition.
- **Acceptance:** adding `https://mcp.example.com/mcp` with token `tok-e2e-777` lists the URL in the export and never the token.

### FR-AI-08 Relay option
Traces to: PR-AI, PR-SYNC. Status: Implemented (server edition).
- **Rule:** "Send through my Omni API relay" routes provider calls to `<api>/api/ai/relay/<anthropic|openai|grok|gemini>/…` and MCP calls to `<api>/api/mcp/relay?url=<encoded URL>`, for providers and servers that refuse browser requests. Off by default.
- **Acceptance:** with the relay on, the OpenAI adapter calls the relay URL; the relay forwards to the fixed provider host.

---

## 10. TWIN: digital twin

### FR-TWIN-01 Holographic avatar from a photo
Traces to: PR-TWIN, PR-PRIV. Status: Implemented.
- **Inputs:** "Take photo" (front camera, Capture) or "Upload photo" (image file).
- **Processing:** the image is cover-cropped to 192 x 240, turned into a hologram (luminance contrast-stretched and posterised into 5 bands, Sobel edges as bright lines, teal tint, scanlines every 3 rows, an oval mask fading the background) and given an identity code `OMNI-XXXX-XXXX` (FNV-1a over a coarse sample of the source pixels).
- **Outputs:** the avatar image and ID in the twin window; stored under `omni.twin.avatar.v1` as `{img, id, at}` only.
- **Business rules:** the photo itself shall never be stored or exported (FR-PRIV-03). "Delete avatar" removes it. Camera failure shows "Camera unavailable: … You can upload a photo instead."
- **Acceptance:** uploading an image shows an ID matching `^OMNI-[0-9A-F]{4}-[0-9A-F]{4}$`; the stored record has exactly the keys at, id, img and img is a PNG data URL.

### FR-TWIN-02 Assign tasks to the twin
Traces to: PR-TWIN, PR-CAL. Status: Implemented.
- **Inputs:** `assign|give|delegate|hand [over]|send [the] [task] <text> to [my] [digital|ar] twin|avatar|double|digital me|digital human|android`; `all`, `all tasks`, `everything`, `my tasks` for all open tasks; the twin window form "Assign" and "Give to twin" buttons.
- **Rules:** open tasks already with an unfinished job are skipped; text matching no open task is added as a new task first; with nothing to assign, "No open tasks to hand over.".
- **Outputs:** one job per task `{id, taskId, title, plan, status: queued, created, log}`; the twin window opens; a toast with the count and the mode.
- **Acceptance:** `give all tasks to my twin` creates a job for each open task.

### FR-TWIN-03 Job planning
Traces to: PR-TWIN, PR-AI. Status: Implemented.
- **Rules:** a task title that parses as a command with confidence at least 0.6 and is real work (not none, unknown, dictate, cancel, twin, launch, dock, hands, voice or sensitivity intents) becomes a command job; read-only intents (statistics, describe, agenda, free slot, trend, correlate, find, help, twin status, histogram, forecast, group by) are marked non-mutating. Otherwise, with AI available and a key for the current provider, an AI job with a fixed prompt; otherwise a manual job left for the person.
- **Acceptance:** "schedule a review with Ana friday at 3" is a mutating command job; "think about the hiring plan" without a key is manual.

### FR-TWIN-04 Presence and when the twin works
Traces to: PR-TWIN. Status: Implemented.
- **Rules:** the person is present when the page is visible and there was trusted input in the last 60 s or a hand frame in the last 10 s. Every second, if no job is running, the first queued job starts when the person is away, or at any time when "also work while I'm here" is on or the user pressed "Start now". One job runs at a time. The worker runs regardless of whether the twin window is open.
- **Acceptance:** a queued job does not start while present (without the options) and starts when away.

### FR-TWIN-05 Approval modes
Traces to: PR-TWIN. Status: Implemented.
- **Rules:** mode **approve** ("Ask me first", default): a mutating command job waits as `awaiting` with its pending command; an AI job waits before each mutating tool call; read-only commands run. Mode **auto** ("Complete on its own"): jobs run without waiting. Approvals: the Approve / Decline buttons per job, "Approve all", voice `approve [all]` / `approve the twin`, or thumbs-up (first waiting action). Decline marks a command job `declined`. Mode by voice: `… twin … automatically|without approval|on its own` (auto), `… twin … ask me first|wait for approval|check with me` (approve). Job states: queued, working, awaiting, done, declined, failed, manual. A finished job marks its task done (`by: twin`). After a reload, `working` jobs return to `queued`; an AI job awaiting a tool approval restarts.
- **Acceptance:** in approve mode an assigned schedule waits while away and nothing changes; after approval the meeting exists, the task is done and the job is done. In auto mode a "new sticky note" task completes on its own and a non-command task without a key stays manual. `approve all` completes two awaiting jobs.

### FR-TWIN-06 Welcome back
Traces to: PR-TWIN. Status: Implemented.
- **Rule:** on returning after being away, if jobs finished, wait or failed since then, a toast `<twin name>: Welcome back. While you were away I finished N task(s), M action(s) need your approval, K could not be done.` is shown, and spoken by speech synthesis when "speak a summary when I return" is on.
- **Acceptance:** after an away period with an awaiting job, the welcome-back toast appears on return.

### FR-TWIN-07 Twin status and settings
Traces to: PR-TWIN. Status: Implemented.
- **Rules:** `twin status|report|progress` shows `<name>: q queued · w working · a awaiting approval · d done` and opens the twin. The twin name is editable (at most 40 characters). "Clear finished" removes done, declined and failed jobs. A work log shows each job's status, plan kind and last log line (log at most 40 lines per job).
- **Acceptance:** `twin status` parses to twinstatus.

### FR-TWIN-08 Twin AR view
Traces to: PR-TWIN, PR-AR. Status: Implemented.
- **Rule:** with an avatar, "AR view" shows the live front camera with the hologram floating over it and a HUD with the identity code and PRESENT / AWAY; "Close AR" stops the camera.
- **Acceptance:** opening the AR view starts the camera and shows the HUD; closing it releases the camera.

---

## 11. AR: photo to 3D element

**Status of this whole area: Implemented.** The AR studio window (kind `ar3d`) is `apps/web/src/apps/ARApp.jsx` (window), `apps/web/src/lib/relief3d.js` (pure pipeline: mask, distance field, heights, rules, mesh, glTF) and `apps/web/src/lib/glview.js` (WebGL viewer, no library). It is covered by `apps/web/test/relief3d.test.js` and `e2e/ar.spec.js`. The AR studio is offered in every edition (server, client and lite), and in the phone apps, where the camera usage text names it.

### FR-AR-01 Source image
Traces to: PR-AR. Status: Implemented.
- **Inputs:** in the AR studio: "Photo…" (choose any `image/*` file) or a file dropped on the window; "Camera" then "Take photo" (rear camera, `facingMode: environment`, ideal 1280 x 720; the centre square of the frame is used); "Sample" (a built-in gem image). Voice/keyboard opens the studio with `open 3d`, `3d`, `ar`, `hologram`, `photo to 3d`, `image to 3d`, `3d model|object|element`, `make|turn|convert a photo into 3d`, `create a 3d model`.
- **Processing:** the image is drawn to a depth grid whose long side is 160 samples (aspect kept, at least 8 per side) and to a texture whose long side is at most 512 px (JPEG, quality 0.86, transparent parts filled white). All processing runs in the page, on the device.
- **Business rules:** a file that is not an image is refused with "choose an image (a photo, a PNG with transparency works best)"; an image the browser cannot decode gives "that file is not an image this browser can read"; a camera failure gives "camera unavailable: <reason>" and returns to the normal view. While building, the window shows "building the 3D element…".
- **Acceptance:** saying `photo to 3d` opens the AR studio; uploading a PNG of an object builds an element and shows its statistics.

### FR-AR-02 Foreground mask (cut)
Traces to: PR-AR. Status: Implemented.
- **Processing:** if more than 2 % of the pixels are transparent, the alpha channel is the mask (mode `alpha`). Otherwise the colours of a border ring (3 % of the short side) are clustered into 3 centres (k-means, 8 iterations); each pixel's distance to the nearest centre is thresholded with Otsu's method (at least 38); the mask is cleaned by a 3x3 opening and closing, reduced to its largest 4-connected component and has its holes filled (mode `object`). If the object covers less than 3 % or more than 90 % of the image, the whole photo becomes a rounded-rectangle card (corner radius 8 % of the short side; mode `card`).
- **Inputs/outputs:** the "Cut" selector: `object` (automatic) or `photo card` (always a card); changing it rebuilds the element in the same session. The statistics line says "cut out" or "photo card".
- **Acceptance:** an object on a plain background is cut out (with and without alpha); a full-bleed photo with no clear object becomes a card; choosing "photo card" switches the cut to card.

### FR-AR-03 Depth and relief
Traces to: PR-AR. Status: Implemented.
- **Processing:** an exact Euclidean distance field to the outline (Felzenszwalb-Huttenlocher, O(w h); the image border counts as outline) gives an inflated height: a quarter-circle profile over the distance, full at the 98th-percentile distance (objects) or at 10 % of the short side with 35 % height (cards). Fine relief from the photo's light (luminance minus a blurred luminance, weight 0.18) is added and fades to nothing at the rim; two light box-blur passes smooth pixel steps. Heights are 0 outside the mask. No learnt depth model is used.
- **Inputs:** a "Depth" slider from 0.1 to 1.2 (default 0.42) scales how far the element stands out, live.
- **Acceptance:** heights are highest inside, zero outside; the distance field equals the exact Euclidean distance.

### FR-AR-04 Closed 3D element on the board
Traces to: PR-AR, PR-BOARD. Status: Implemented.
- **Processing:** a closed (watertight) solid is built from the height grid: a front surface (two triangles per inside grid cell, one for cells with three inside corners), a back surface at 45 % of the front relief, a base thickness of 0.035, and side walls along every outline edge; per-vertex normals are area-weighted. The grid limit of 160 keeps the mesh under 65,536 vertices. The element is drawn textured by a WebGL 2 viewer (WebGL 1 with 32-bit indices as fallback) with key, fill and rim light and a contact shadow, in an AR studio window (720 x 600 units, single instance) that moves, resizes, minimizes and closes like any window. A "Spin" toggle (on by default) turns it at 0.5 rad/s; a "Hologram" toggle changes the look.
- **Outputs:** a statistics line: triangles, cut, "depth as <n> rules (<r>× smaller)", built or restored, and the time in ms.
- **Business rules:** without WebGL the window says the element cannot be shown on this device but can still be built and exported.
- **Acceptance:** an uploaded object gives more than 1,000 vertices; every mesh edge is shared by exactly two triangles and all normals have unit length.

### FR-AR-05 Turn and zoom by hand, touch and mouse
Traces to: PR-AR, PR-HANDS. Status: Implemented.
- **Processing:** on the 3D view, a one-pointer drag (mouse, finger, pen or the hand controller's pinch) turns the element (yaw 0.01 rad per px; pitch 0.008 rad per px, limited to ±1.2 rad); two fingers or the wheel zoom (camera distance 1.6 to 9; in AR mode the element scale 0.25 to 3); a double-click resets the view. The 3D view is a `data-hand-own` surface: a hand pinch there turns the model and does not carry the window (FR-HANDS-06). In AR mode a Turn / Move radiogroup decides whether a drag turns or moves the element.
- **Business rules:** turning changes only the view, not the window's position; it is not an undo entry.
- **Acceptance:** with Spin off, a pointer drag of 150 px increases the yaw by more than 1 rad; a hand pinch moved 150 px across the view increases the yaw by more than 0.5 rad; the window's x and y are unchanged.

### FR-AR-06 Stored as rules
Traces to: PR-AR, PR-DATA, PR-SYNC. Status: Implemented.
- **Processing:** the height grid is quantised to 0..255 (inside cells at least 1, so the outline survives) and encoded with the multi-omni number codec; the window stores `rules {payload, max}`, the grid size (`gw`, `gh`), the cut, the JPEG texture (`src`) and the view options (depth, holo, spin, mode). On reload the mask (height > 0) and mesh are rebuilt from the rules without any image processing ("restored from rules").
- **Business rules:** the depth shall be stored as rules, not as raw heights or a mesh. The stored texture is a reduced copy of the photo (at most 512 px on the long side); being a window property, it is included in the local save, cloud saves, .omniws exports and lifetime share links (FR-SYNC-08). The depth is lossy only by the 256-level quantisation.
- **Acceptance:** after an upload the window props hold `rules.payload`, `gw` = 160 and a `data:image/jpeg` texture; decoding the rules returns the quantised heights.

### FR-AR-07 Camera AR view
Traces to: PR-AR. Status: Implemented.
- **Inputs:** the "AR" / "Exit AR" toggle; voice `place it in my room`, `put the model in ar`, `start ar`, `enter ar` (intent `ar3dmode`, which opens the studio if needed); "In my room" (shown only where WebXR `immersive-ar` is supported); "Snapshot".
- **Processing:** AR mode shows the element over the live rear-camera feed with a stronger shadow; leaving it stops the camera. "In my room" starts a WebXR immersive AR session with hit testing: a reticle follows real surfaces, a select places the element (30 cm across by default, scaled by the pinch scale) and it keeps turning with the view's yaw. "Snapshot" downloads `omni-ar-snapshot.png` of the camera frame (in AR mode) and the element.
- **Business rules:** a failed WebXR start gives "room AR could not start: <reason>".
- **Acceptance:** the Hologram toggle sets `props.holo` and the stage's `holo` class; the AR toggle starts and stops the camera stream (manual on device).

### FR-AR-08 glTF export
Traces to: PR-AR, PR-OFFICE. Status: Implemented.
- **Inputs:** "Export .glb" or voice `export|download|save the 3d|glb|model|ar model [file|as glb]` (intent `ar3dexport`).
- **Outputs:** `<window title>.glb`: glTF 2.0 binary with a JSON and a BIN chunk, positions in metres (0.15 m per mesh unit, so a 30 cm element, with the current depth applied), normals, texture coordinates, 32-bit indices, the JPEG texture embedded, a PBR material (metallic 0, roughness 0.75); toast `3D model saved (.glb, <n> KB)`.
- **Business rules:** without an element: "make an element first: upload a photo, take one, or try the sample".
- **Acceptance:** the file starts with the magic `glTF`, its header length equals the file length, and the glTF JSON references the embedded texture; the same file comes from the voice command.

---

## 12. SYNC: saving, files and sharing

### FR-SYNC-01 Local autosave and restore
Traces to: PR-SYNC. Status: Implemented.
- **Processing:** 400 ms after any change to windows, camera, datasets, settings, cloud link, meetings, tasks, AI components, MCP servers or twin, the workspace document (SRS section 6) plus the full settings and the cloud link is written to localStorage under `omni.workspace.v1`. On load it is restored: datasets are rebuilt from rules; `hands` and `voice` restored only when strictly true; `snap`, `launched` and `dock` always start off; an invalid sensitivity becomes medium; the old theme value `dark` becomes universe; twin jobs that were `working` become `queued`; the next z-order is recomputed.
- **Business rules:** `?fresh` starts with an empty workspace without reading the saved one. A failed write (for example quota) is logged and does not interrupt the user.
- **Acceptance:** after a reload the windows, meetings, tasks and the remembered camera/microphone choices are back.

### FR-SYNC-02 Export the whole workspace (.omniws)
Traces to: PR-SYNC, PR-PRIV. Status: Implemented.
- **Inputs:** `export|save|download|backup|back up … workspace|everything|whole app|all|omniws` (not when an office format or "cloud" is named); menu "Export .omniws".
- **Outputs:** `omni-workspace-YYYY-MM-DD.omniws`, MIME `application/vnd.omniworkspace+json`, JSON `{format: "omniws", version: 1, app, edition, exportedAt, workspace: {windows, camera, meetings, tasks, twin, aiComponents, mcpServers, settings: {theme, apiUrl, handMode, ai}, datasets}}`; toast "… (keys and tokens are never included)".
- **Business rules:** every object key matching `api_key|api-key|apikey|token|secret|password|authorization` (case-insensitive, except `tokens`) is removed at any depth up to 12; MCP servers carry id, name, URL and enabled only; twin jobs drop their pending action; the avatar is not included; datasets are rules.
- **Acceptance:** an export after saving a Claude key and an MCP token contains neither; a window prop named `apiKey` is not written.

### FR-SYNC-03 Import a workspace file
Traces to: PR-SYNC. Status: Implemented.
- **Inputs:** `import|open|load|restore … workspace file|omniws|backup|workspace from file`; menu "Import .omniws"; file picker accepting `.omniws` and JSON.
- **Rules:** reject non-JSON ("Not a JSON file."), a wrong format ("Not an .omniws workspace file.") and a newer version ("Workspace file version <v> is newer than this app supports (1)."); drop windows without string id/kind or finite geometry, meetings without a finite start, tasks without a string title, components without a name, MCP servers whose URL is not http(s); replace a bad camera by the default; twin jobs keep done/declined/failed, others become queued. On success the workspace is replaced (settings merged), history cleared, a toast "Imported <file>: <n> windows." shown and the board fitted; on failure "Could not import <file>: <reason>".
- **Acceptance:** an exported file imported into a fresh board restores the sticky text, the task and the meeting.

### FR-SYNC-04 Cloud save
Traces to: PR-SYNC. Status: Implemented (server edition).
- **Inputs:** `save|sync|store`; menu Save.
- **Rules:** without cloud (client and lite editions, or no API URL) the save is local with the message "Saved in this browser. Say \"export workspace\" for a portable .omniws file." (or the server-edition variant asking for an API URL). With an API base (settings field, else the build's API URL, `same-origin` meaning this host): the first save creates a workspace and keeps `{id, token, version}`; later saves update it with the token and `If-Match: <version>`. A 409 shows "Someone else saved a newer version; reload it from the share link first."; other failures "Cloud save failed: <reason>".
- **Acceptance:** after `save`, the state holds a cloud id.

### FR-SYNC-05 Cloud share link
Traces to: PR-SYNC. Status: Implemented (server edition).
- **Inputs:** `share cloud link`, `send the cloud link` (intent `share` with `mode: cloud`); the Cloud tab of the share dialog (FR-SYNC-08).
- **Rules:** the cloud link is `<share base>?ws=<id>` (FR-SYNC-08 for the share base). Choosing it saves to the cloud first (FR-SYNC-04), so the link opens what is on screen now, then copies the link to the clipboard and shows it with its QR code. Opening a URL with `?ws=<id>` keeps the board that was on screen (FR-SYNC-09) and loads that workspace's windows, camera, meetings, tasks and datasets as a copy without the token ("Opened the shared workspace (read-only copy; save makes your own)."); saving it creates a new workspace. A cloud link always opens the latest cloud save. The server never expires workspaces, but on the free Render plan the disk is wiped on every redeploy or restart, so lasting cloud links need a paid persistent disk; the dialog says the link "works for as long as the API server keeps its data". Without cloud (client and lite editions, or no API URL), a cloud request falls back to the lifetime link, or to the .omniws export when the board is too large for a link.
- **Acceptance:** a sticky saved in one browser context appears with its text in a second context opened at `?ws=<id>`.

### FR-SYNC-06 API warm-up
Traces to: PR-SYNC, PR-PERF. Status: Implemented (server edition).
- **Rule:** when the app opens, it sends one `GET /api/health` to the configured API (errors ignored), so a sleeping free-plan service starts before the first save or relay call.
- **Acceptance:** one health request is made at start-up when an API base is configured.

### FR-SYNC-07 Server workspace store
Traces to: PR-SYNC, PR-PRIV. Status: Implemented.
- **Rules:** documents are converted to rules before storage (`csv` becomes a rule table, `values` become a rule payload); documents over 4,000,000 characters of JSON are refused (413); each workspace is one JSON file in `DATA_DIR`, written atomically (temporary file then rename), with an in-memory cache of 200 records; IDs are 12-character random base64url strings, tokens 24-character random base64url strings stored only as SHA-256 hashes and compared in constant time; every update increments the version; a stale `If-Match` returns 409 with the current version.
- **Acceptance:** a stored document has no `csv` or `values`, the record returned never contains the token hash, a wrong token gets 403, a stale version gets 409, delete returns 204 and a later read 404.

### FR-SYNC-08 Lifetime share link and QR code
Traces to: PR-SYNC, PR-PRIV, PR-MOBILE. Status: Implemented (every edition).
- **Inputs:** `share`, `share qr code`, `show the qr code`, `publish`, `share a lifetime link`, `permanent link` (intent `share`; lifetime by default, `mode: lifetime` when lifetime, forever, permanent or offline is said); the share dialog's Lifetime and Cloud tabs, Copy link, Share… (the device share sheet, where `navigator.share` exists) and Download QR.
- **Processing:** the board travels inside the link: `<share base>#w=z<base64url(deflate-raw(JSON))>`, or `#w=j<base64url(JSON)>` where `CompressionStream` is missing. The JSON is the .omniws document (FR-SYNC-02: secret-looking keys scrubbed) reduced to windows, camera, meetings, tasks and datasets as rules; settings, AI components, MCP servers and the twin are not included. The share base is the page address (origin and path); inside the Android and iPhone apps, whose pages run from `https://localhost`, it is the public site `https://spacetechbusiness.github.io/omniworkspace/`. The link is copied to the clipboard when allowed and the dialog opens (`omni:share`) with the link, its QR code (one SVG path, error correction M below 1,200 characters, L above; drawn only up to 2,900 characters) and a note on validity. Download QR saves a 1,024 px PNG (`omni-workspace-<mode>-qr.png`). The Cloud tab saves first and then shows the cloud link (FR-SYNC-05). The toast says "Lifetime share link copied: scan the QR code to open it on a phone." (or "ready" when the clipboard is refused).
- **Opening:** when the page opens with `#w=…`, the hash is removed from the address bar (a reload keeps edits), the fragment is decoded and validated by the .omniws parser, the board on screen is kept (FR-SYNC-09) and the shared board is imported as the user's own copy, with the toast "Opened the shared board: N windows, your own copy." plus, when a board was kept, "Say “restore previous workspace” to go back to yours."; then the board fits. Every edition opens lifetime links, and the .omniws version check lets newer app versions keep opening older links.
- **Business rules:** the part after `#` is never sent to any server (not even the one hosting the app), so a lifetime link needs no storage and never expires. Links longer than 100,000 characters are not offered: the cloud link is offered instead, or, without cloud, the .omniws file is exported ("This board is too large for a link: here is the .omniws file to share instead."). A board too large for a QR code still gets a working link, and the dialog says so. A damaged or cut link shows "Could not open the shared link: The link is damaged or cut short: copy the whole link again." and leaves the board alone; a browser without `DecompressionStream` is asked to update. API keys, MCP tokens, the Kaggle token and the twin photo are never in a link; a window's own content (including an AR studio texture, FR-AR-06) is.
- **Acceptance:** a lifetime link with a QR code opens the same board in another browser; a small board fits in a QR code; the link round-trips compressed and uncompressed with only the board in it; a damaged link explains itself and the board is unchanged; inside the phone apps the share base is the public site.

### FR-SYNC-09 Keep and restore the previous workspace
Traces to: PR-SYNC. Status: Implemented.
- **Inputs:** opening a lifetime (`#w=`) or cloud (`?ws=`) link; voice/keyboard `restore previous workspace`, `bring back my board`, `go back to my old workspace` (intent `restorews`).
- **Processing:** before a shared board replaces the one on screen, the current board (if it has windows) is stored in localStorage under `omni.beforeshare.v1` in the shared-board form of FR-SYNC-08. `restorews` reads it, removes it and imports it ("Your workspace from before the shared link is back."); with nothing stored: "There is no earlier workspace to bring back."
- **Business rules:** only one earlier board is kept; a full or blocked storage does not stop the link from opening.
- **Acceptance:** after opening a link, `restore previous workspace` brings the user's own board back.

---

## 13. EDITION: editions and hosting

### FR-EDITION-01 Editions
Traces to: PR-EDITION. Status: Implemented.
- **Rule:** the edition is chosen at build time (`VITE_EDITION`, default server):

| Capability | Server | Client | Lite |
|---|---|---|---|
| Apps | all 19 | all 19 | Docs, Sheets, Calendar, Tasks, Notepad, Whiteboard, Sticky, Lattice box, Digital twin, AR studio, Templates, Assistant |
| Camera hands | yes | yes | yes |
| AI (BYOK) | yes | yes (direct to provider) | no |
| MCP | yes | yes | no |
| Data engine (demo, statistics, analysis, virtual, charts) | yes | yes | no |
| Lifetime share link and QR code | yes | yes | yes |
| Cloud save and cloud share link | yes | no | no |
| AI/MCP/Kaggle relay | yes | no | no |
| Kaggle | yes | yes (direct to Kaggle) | no |
| Themes | 5 | 5 | universe, light |

- **Acceptance:** the lite edition shows "Lite" in the top bar.

### FR-EDITION-02 Locked features
Traces to: PR-EDITION. Status: Implemented.
- **Rules:** an intent needing a missing capability is refused with `"<text>" needs <AI | the data engine | camera hands>, locked in the <edition> edition (unlocked in <edition>).`; opening a missing app says `<kind> is locked in the <edition> edition (unlocked in <edition>).`; a missing theme says `The <theme> theme is locked in the <edition> edition.`. Save and share are never refused: save falls back to local save, and share gives a lifetime link (FR-SYNC-08), or the .omniws file when the board is too large for a link. Kaggle is refused with `Kaggle is locked in the <edition> edition (unlocked in <edition>).`, and templates and AI diagrams with `Templates are not in this edition.` where the edition lacks the Templates app. In lite the twin runs only command-style jobs.
- **Acceptance:** in lite, `load demo data`, `ask ai hello` and `omniverse theme` are refused with the locked message; `save` says "Saved in this browser" and no cloud link is created.

### FR-EDITION-03 Locked tiles
Traces to: PR-EDITION, PR-BOARD. Status: Implemented.
- **Rule:** in the dock, apps missing from the edition are shown as locked hexagon tiles with "Unlocked in the <edition> edition".
- **Acceptance:** in lite the Chart and AI chat tiles are locked; Docs and Digital twin are available.

### FR-EDITION-04 On-demand loading
Traces to: PR-EDITION, PR-PERF. Status: Implemented.
- **Rule:** each app, the hand controller (with MediaPipe), the AI providers and the twin's AI code are separate chunks loaded only when used, so an edition downloads only what it offers.
- **Acceptance:** in lite, opening a document and the twin downloads no AIChatApp, AIStudioApp, ChartApp or AnalysisApp chunk.

### FR-EDITION-05 Hosting targets
Traces to: PR-EDITION, PR-SYNC. Status: Implemented.
- **Rules:** four build targets: **render** (server edition served by the API itself at `/`, API at `/api` on the same origin, `VITE_API_URL=same-origin`); **netlify** and **pages** (server edition on static hosting using the Render API; Pages uses base `/omniworkspace/`, copies `index.html` to `404.html` and adds `.nojekyll`); **mobile** (`npm run build:mobile`: server edition, base `/`, output `apps/web/dist-mobile`, using the Render API, packaged into the Android and iPhone/iPad apps, FR-MOBILE-04). `OMNI_API_URL` overrides the API address. The API serves a built web app from `WEB_DIR`, else `dist-render`, else `dist`; `WEB_DIR=none` runs the API alone.
- **Acceptance:** the API service answers `/` with the app, deep links with the app, `/api` with `web: true`, and a missing asset with 404.

---

## 14. MOBILE: phones and tablets

### FR-MOBILE-01 Installable web app
Traces to: PR-MOBILE. Status: Implemented.
- **Rules:** a web manifest (name "Omni Workspace", short name "Omni", display standalone with fullscreen override, any orientation, SVG icons including a maskable one); a service worker (production builds, not with `?nosw`) that caches the app shell so it opens offline after a first visit (navigations network-first with the cached shell as fallback; same-origin hashed assets cache-first; never API calls, AI providers, MCP servers or the hand-model CDN); viewport `viewport-fit=cover` with safe-area insets.
- **Acceptance:** the manifest has display standalone and icons; `/sw.js` is served; the viewport meta contains `viewport-fit=cover`; tapping PUNCH IT opens the board and the root has class `touch` on a touch device.

### FR-MOBILE-02 Touch layout
Traces to: PR-MOBILE. Status: Implemented.
- **Rules:** on coarse pointers the root element gets class `touch`; on viewports of 720 px or less the minimap and the camera preview are hidden, the zoom controls move to the bottom, the dock is a sheet that closes after an app is opened; windows never open larger than the screen (FR-BOARD-02).
- **Acceptance:** on phone and iPad viewports, the orb opens the apps sheet and a tapped Calendar window fits the screen.

### FR-MOBILE-03 Touch use of the twin and tasks
Traces to: PR-MOBILE, PR-TWIN. Status: Implemented.
- **Acceptance:** on a touch device, typing a task in the twin window and tapping Assign lists it in the work log.

### FR-MOBILE-04 Android and iPhone/iPad apps
Traces to: PR-MOBILE. Status: Implemented.
- **Rule:** the Android and iOS/iPadOS apps (`apps/mobile`, Capacitor 9.2.1, app id `com.andrometocs.omniworkspace`, name "Omni Workspace") carry the web build made by `npm run build:mobile` (`webDir` `../web/dist-mobile`), so no remote page is needed to start. They run in the system WebView (Android) and WKWebView (iOS/iPadOS) from `https://localhost` (`androidScheme: https`), with mixed content refused on Android. The bundle is the server edition using the Render API; the API's `CORS_ORIGIN` (`render.yaml`) includes `https://localhost` and `capacitor://localhost` so the apps can save and share. Feature parity: the apps offer the same features as the web build. Inside the app the service worker is not registered (the files are already in the package), and share links point at the public site (FR-SYNC-08). The native projects (`android/`, `ios/`) are generated by `cap add` and are not kept in the repository; icon and splash sources (`apps/mobile/assets/*.png`) are rendered from the web icon by `scripts/mobile-icons.mjs`.
- **Acceptance:** the installed app starts offline to the launch bay and opens the board.

### FR-MOBILE-05 Camera, microphone and speech in the apps
Traces to: PR-MOBILE, PR-PRIV. Status: Implemented.
- **Rule:** after `cap add`, `scripts/mobile-native.mjs` (safe to run again; anything already present is left alone) adds to the Android manifest the permissions `INTERNET`, `CAMERA`, `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`, the camera and microphone as optional hardware features (phones without them can still install the app), and a `<queries>` entry for `android.speech.RecognitionService` (needed on Android 11 and later); and to the iOS Info.plist `NSCameraUsageDescription` (hands and the AR studio; frames stay on the device), `NSMicrophoneUsageDescription` (voice commands while voice is on) and `NSSpeechRecognitionUsageDescription` (speech to commands). Permission is requested only when the user switches the camera or microphone on (FR-INPUT-03), never at app start. Denial leads to the same fallbacks as the web app (toast, switch off, other inputs keep working). Because the WebView has no working Web Speech API, voice uses the device recognizer (`@capacitor-community/speech-recognition` 9) behind the same interface as Web Speech: partial results are shown as interim text, and a phrase becomes final when the recognizer stops by itself (Android) or when the words have not changed for 1.1 s (iOS keeps listening); a session counter keeps a late stop from ending the next session; a refused permission is reported as `not-allowed` (FR-VOICE-05).
- **Acceptance:** a fresh install asks for the camera only after the Camera switch is turned on; running the patch script twice leaves the manifest unchanged the second time.

### FR-MOBILE-06 CI builds of the apps
Traces to: PR-MOBILE, PR-EDITION. Status: Implemented.
- **Rule:** the GitHub Actions workflow `.github/workflows/mobile.yml` runs on pushes to main that touch the web app, the mobile app, the packages, the build or patch scripts, the lockfile or the workflow, and on manual dispatch. **Android** (Linux runner, Java 21): `npm run build:mobile`, `cap add android`, the manifest patch, `capacitor-assets generate`, `cap sync`, then `gradlew assembleDebug`, uploaded as artifact `omni-workspace-android` (`app-debug.apk`, installable after allowing unknown apps). When the secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` are set, a signed release APK and AAB are added. **iOS** (macOS runner): `cap add ios` (Swift Package Manager), the Info.plist patch, assets and sync, then an unsigned simulator `xcodebuild` uploaded as `omni-workspace-ios-sim`, and the Xcode project packed with the packages it needs as `omni-workspace-ios`. Installing on an iPhone or iPad needs the user's Apple signing, done in Xcode with their developer account. Artifacts are kept 30 days.
- **Acceptance:** a workflow run produces the Android debug APK and the iOS simulator build and Xcode project as artifacts.

### FR-MOBILE-07 App verification
Traces to: PR-MOBILE, PR-PERF. Status: Implemented (process; on-device runs not yet recorded).
- **Rule:** the existing phone, iPhone and iPad e2e projects (same engines) shall remain the automated proxy; each release candidate of the apps shall pass a recorded on-device smoke check (launch, camera hands, voice, export, cloud save) on at least one Android phone, one iPhone and one iPad. `cap add android` and the manifest patch were verified on the development machine; the native builds run in CI only.
- **Acceptance:** the release checklist records the three device runs.

---

## 15. PERF: performance behaviours

### FR-PERF-01 Yield to the user
Traces to: PR-PERF. Status: Implemented.
- **Rule:** while the user pans, zooms, scrolls, drags or types (wheel, pointer down, pointer move with buttons or touch, touch move, key down) and whenever the board camera or layout changes, decorative motion (starfield drift, orb glow) pauses and resumes 1.2 s after the last input. The starfield draws at pixel ratio 1 and drifts at 30 fps (20 on touch screens), except during the warp; with reduced motion it is still.
- **Acceptance:** the busy-board frame rate during continuous panning is recorded and not below the idle-board rate by more than the measurement noise.

### FR-PERF-02 Defer work during gestures
Traces to: PR-PERF, PR-BOARD. Status: Implemented.
- **Rule:** windows sliding into view while panning mount their app when idle (FR-BOARD-08); app bodies re-render only when their own window changes, not on pan or zoom; the minimap's window layer re-renders only when the layout changes.
- **Acceptance:** the 500-window pan meets the frame-rate floors of SRS-NF-04.

### FR-PERF-03 On-demand code
Traces to: PR-PERF, PR-EDITION. Status: Implemented.
- **Rule:** as FR-EDITION-04; the entry bundle shall stay within SRS-NF-01.
- **Acceptance:** entry JS is below 200 KB gzip.

### FR-PERF-04 Background encoding
Traces to: PR-PERF, PR-DATA. Status: Implemented.
- **Rule:** CSV encoding (import and demo) shall run in a Web Worker so the board stays responsive.
- **Acceptance:** the 57,600-row demo encodes and opens within the time recorded in SRS-NF-05 while the page stays interactive.

---

## 16. PRIV: privacy

### FR-PRIV-01 Camera frames stay on the device
Traces to: PR-PRIV, PR-HANDS. Status: Implemented.
- **Rule:** camera frames shall be processed only on the device (MediaPipe in the page); only landmarks are used; no frame, image or landmark stream is sent over the network. Only the model and WASM files are downloaded. The camera runs only while the Camera switch is on, or while the twin's or the AR studio's camera view is open. Camera finger snaps (FR-INPUT-09) use the same landmarks and need nothing else.
- **Acceptance:** with the camera on, network traffic contains no image data (manual check).

### FR-PRIV-02 Keys and tokens never leave the browser and are never exported
Traces to: PR-PRIV, PR-AI. Status: Implemented.
- **Rule:** AI keys, MCP tokens and the Kaggle token shall be stored only in this browser (FR-AI-01, FR-DATA-11) and used only as credentials on requests to the provider, MCP server or Kaggle API they belong to (directly, or through the pass-through relay, which does not store or log them). They shall never be part of the workspace document, the local workspace record, a cloud save, a .omniws export or a share link.
- **Acceptance:** exports, cloud documents and lifetime links never contain a saved key or token.

### FR-PRIV-03 The twin photo is never stored
Traces to: PR-PRIV, PR-TWIN. Status: Implemented.
- **Rule:** the photo used for the twin shall be discarded after the hologram is made; only the hologram image, its identity code and a timestamp are kept, in this browser only, outside the workspace document and exports.
- **Acceptance:** the stored avatar record has only `at`, `id`, `img`.

### FR-PRIV-04 No raw data at rest
Traces to: PR-PRIV, PR-DATA. Status: Implemented.
- **Rule:** raw CSV text and raw value arrays shall not be stored by the browser or the API; they are encoded to rules first (FR-DATA-02, FR-SYNC-07).
- **Acceptance:** see FR-DATA-02 and FR-SYNC-07.

### FR-PRIV-05 Passcodes are hashed
Traces to: PR-PRIV, PR-BOARD. Status: Implemented.
- **Rule:** lattice box passcodes shall be stored only as salted SHA-256 hashes (FR-BOARD-14).
- **Acceptance:** the passcode text appears nowhere in the stored windows.

### FR-PRIV-06 Microphone only when switched on
Traces to: PR-PRIV, PR-VOICE. Status: Implemented.
- **Rule:** speech recognition shall run only while push-to-talk is held or always-on voice is on; the snap microphone only while the snap option is on; switching off stops them. Speech is turned into commands only; audio is not recorded or stored by the app (recognition itself is the browser's service, or the phone's recognizer in the Android and iPhone apps). Snap audio is analysed in the page and never leaves the device.
- **Acceptance:** `stop listening` stops the recogniser.

### FR-PRIV-07 Relay privacy
Traces to: PR-PRIV, PR-AI. Status: Implemented.
- **Rule:** the relays shall forward only allowlisted request headers (AI: content-type, accept, authorization, x-api-key, anthropic-version, anthropic-beta, x-goog-api-key; MCP: content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id; Kaggle: content-type, authorization) and response headers (content-type, request-id, retry-after, mcp-session-id, x-request-id), shall not store, log or inspect keys or bodies, shall talk only to the fixed AI hosts, `api.kaggle.com` (and Kaggle's storage hosts for uploads) or public MCP URLs, and shall not follow redirects.
- **Acceptance:** cookies, forwarding headers and set-cookie are dropped both ways; private MCP hosts are refused.

### FR-PRIV-08 Browser permission scope
Traces to: PR-PRIV. Status: Implemented.
- **Rule:** the served app shall send `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` (API service and Netlify).
- **Acceptance:** the header is present on `/`.

---

## 17. A11Y: accessibility

### FR-A11Y-01 Keyboard can do everything
Traces to: PR-A11Y. Status: Implemented.
- **Rule:** every intent shall be runnable from the command palette regardless of channel ownership (FR-INPUT-02).
- **Acceptance:** `zoom in` refused by voice works from the keyboard.

### FR-A11Y-02 Every hand action has a non-hand equivalent
Traces to: PR-A11Y. Status: Implemented.
- **Rule:** rail buttons, window buttons, the orb and the dock work by mouse, touch and keyboard focus; board pan and zoom work by mouse and touch; signs have keyboard equivalents (Ctrl+Z for undo, buttons for approval).
- **Acceptance:** each rail and window action can be completed without the camera.

### FR-A11Y-03 Semantic controls and live regions
Traces to: PR-A11Y. Status: Implemented.
- **Rule:** switches use `role="switch"` and `aria-checked`; sensitivity and twin mode use radiogroups with `aria-checked`; toggles use `aria-pressed`; the comms line and toasts are polite live regions; icon buttons have labels; decorative layers and hand cursors are `aria-hidden`; the tile overview canvas has `role="img"` and a label; the full-screen view is a labelled dialog.
- **Acceptance:** the camera, microphone and sensitivity controls expose their state through `aria-checked`; the voice toggle through `aria-pressed`.

### FR-A11Y-04 Reduced motion
Traces to: PR-A11Y. Status: Implemented.
- **Rule:** with `prefers-reduced-motion: reduce`, the warp shortens to 50 ms and the starfield does not drift.
- **Acceptance:** with reduced motion emulated, PUNCH IT shows the board within about 0.1 s.

### FR-A11Y-05 Motor inclusivity
Traces to: PR-A11Y, PR-HANDS. Status: Implemented.
- **Rule:** the low sensitivity level, tremor-adaptive tolerance and smoothing, slip-adaptive dwell, deliberate holds and large rail targets shall make air input usable for unsteady or tiring hands (FR-HANDS-11, FR-HANDS-14, FR-HANDS-15).
- **Acceptance:** see those FRs.

### FR-A11Y-06 Visible focus
Traces to: PR-A11Y. Status: Implemented.
- **Rule:** inputs, selects, textareas and buttons shall show a visible focus indicator on keyboard focus (`:focus-visible`).
- **Acceptance:** tabbing through the top bar shows a focus ring on each control.

---

## Appendix A. Intent catalogue

Channel: H = hands (and keyboard), V = voice (and keyboard), S = shared (every channel). Gate: the capability an edition must have.

| Intent | Example phrases | Key fields | Channel | Gate |
|---|---|---|---|---|
| launch | punch it, engage, launch, warp | | S | |
| dock | show apps, hide apps, toggle apps, unfold, fold | open / toggle | S | |
| handsens | hand sensitivity low, high sensitivity | level | S | |
| open | new document, open calendar, new sticky note, open notepad, new lattice box, open ai studio, open my twin, photo to 3d, open templates, open kaggle | kind | V | app in edition |
| ar3dmode / ar3dexport | place it in my room, start ar / export the 3d model | mode | V | |
| template / aidiagram | brd template, template for onboarding / design a flow diagram for loan approval | q, brief | V | Templates app (aidiagram: ai) |
| kaggle | open kaggle, kaggle competitions, kaggle models, new kaggle notebook | page, fresh | V | Kaggle app |
| layout | stack view, show data apps, board view | mode, cat | V | |
| closeall / reset | clear everything, close others / reset, then confirm reset | keepFocus, confirmed | V | |
| clearink / cleartoasts / clearlog | clear the whiteboard / clear notifications / clear the log | | V | |
| restorews | restore previous workspace, bring back my board | | V | |
| exportws / importws | export workspace, backup everything / import workspace file | | V | |
| ask | ask ai …, hey omni …, computer, … | prompt | V | ai |
| twinassign / twinapprove / twinmode / twinstatus | assign X to my twin / approve all / twin works automatically / twin status | match, all, mode | V | |
| lattice | new lattice box called Q3 | name | V | |
| lock / unlock | lock box Q3 / unlock box | name | H | |
| theme | galaxy theme, multiverse theme, light mode, dark mode | theme | V | theme in edition |
| export | export as word, export to excel, export powerpoint, export calendar, export csv | format | V | |
| schedule / unschedule / freeslot / agenda | schedule a meeting with Alex tomorrow at 3pm / cancel meeting with alex / find a free slot tomorrow for 45 minutes / my agenda today | title, with, day, time, minutes, repeat | V | |
| task / taskdone / taskclear | add task send the report tomorrow / complete task 2 / clear completed tasks | title, due, priority, index, match | V | |
| handmode | hand mode zoom | mode | H | |
| hands / voice | hands on, camera off / always listen, stop listening | on | V | hands (for `hands`) |
| cancel / undo / redo / help | stop, never mind / undo / redo / help, what can i say | | V | |
| zoom / pan / arrange / focus | zoom in, fit / pan left / arrange grid / next window | dir, mode | H | |
| close / fullscreen / minimize / restore / maximize | close / full screen, exit full screen / minimize all / restore all / maximize | on, all | H | |
| virtual | create virtual AP 5 3 a trillion rows | spec | V | data |
| demo | load demo data | | V | data |
| save / share / compress | save / share, share qr code, show the qr code, share a lifetime link, share cloud link / compress revenue | mode (share: lifetime or cloud), column | V | (falls back without cloud) / data |
| stat | average of price from row 10 to 500, median units, 90th percentile price, 3rd largest revenue | op, column, from, to, q, k | V | data |
| describe / trend / histogram / chart / forecast | describe units / trend of revenue / histogram of price / chart temperature / forecast next 30 revenue | column, n | V | data |
| correlate / groupby / find | correlate units and revenue / group revenue by region / find 42 | a, b, by, column, value | V | data |
| dictate | any other text | content | V | |

## Appendix B. Requirement counts

| Area | FRs | Implemented | In development (provisional) |
|---|--:|--:|--:|
| BOARD | 18 | 18 | 0 |
| INPUT | 9 | 9 | 0 |
| HANDS | 17 | 17 | 0 |
| VOICE | 9 | 9 | 0 |
| OFFICE | 10 | 10 | 0 |
| CAL | 8 | 8 | 0 |
| DATA | 11 | 11 | 0 |
| AI | 8 | 8 | 0 |
| TWIN | 8 | 8 | 0 |
| AR | 8 | 8 | 0 |
| SYNC | 9 | 9 | 0 |
| EDITION | 5 | 5 | 0 |
| MOBILE | 7 | 7 | 0 |
| PERF | 4 | 4 | 0 |
| PRIV | 8 | 8 | 0 |
| A11Y | 6 | 6 | 0 |
| **Total** | **145** | **145** | **0** |

Test coverage per FR (automated, partial, not yet automated) is in `SRS.md` section 7.

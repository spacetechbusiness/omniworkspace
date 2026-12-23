# Omni Workspace: Product Requirements Document (PRD)

| Item | Value |
|---|---|
| Product | Omni Workspace |
| Owner | Kumaran Kanniappan (Andrometocs) |
| Repository | github.com/spacetechbusiness/omniworkspace (MIT) |
| Document status | Draft for review |
| Document date | 2026-12-23 |
| Readers | Product managers, designers, engineering leads |
| Related documents | BRD.md (business requirements), FRD.md / SRS.md (functional and system detail, traced to the PR IDs below), testing.md, test-results.md, quality-performance.md |

Requirement IDs use the form `PR-<AREA>-nn`. FRD.md / SRS.md trace to these IDs. Status values: **Built** (in the repository and covered by tests), **New** (in the working tree, test results not yet published), **In progress** (not in the build), **Planned**.

---

## 1. Vision

One infinite board for all of a person's work, driven by the body and the voice as naturally as by a mouse. Hands arrange space. Voice says what to make, ask, compute and share. The keyboard palette can do everything. Underneath, data is kept as rules, not raw rows, so the board stays small and fast. AI is the user's own, with keys that never leave the browser.

**Principle: hands own space, voice owns meaning, and Ctrl/Cmd+K runs everything.**

---

## 2. Personas

These personas are **illustrative**. They are not real customers and are not based on user research. Validate them with interviews (see open question Q1).

| Persona (illustrative) | Context | Goals | Pain today | Key features |
|---|---|---|---|---|
| **Priya, operations analyst** | Works with large sales and log exports in a browser | Quick answers (sums, medians, group-bys) without waiting; share a summary deck | Large CSVs are slow to open and share | Data engine, voice statistics, Sheets, Chart, Slides export |
| **Marco, consultant who presents** | Stands back from a large screen in client workshops | Move and zoom content without going back to the laptop; capture notes on a whiteboard | Tied to the keyboard while presenting | Camera hands, two-hand zoom, whiteboard, sticky notes, full screen |
| **Dana, small-business owner** | Runs her week from one laptop and a phone | Schedule meetings, keep a to-do list, have routine tasks done while out | Calendar, tasks and documents in separate apps | Calendar by voice, recurring rules, Tasks, digital twin, .ics export |
| **Sam, privacy-minded developer** | Uses several AI providers with personal keys and runs his own MCP tools | Use AI on his own terms, connect his tools, keep keys local | Products that store keys on their servers | BYOK, MCP servers, AI Studio components, Client edition |
| **Lee, prefers voice and keyboard** | Finds fine mouse work tiring and has an unsteady hand | Work by voice and large gestures; reliable presses | Small targets, accidental clicks | Voice, Ctrl/Cmd+K, Low hand sensitivity, tremor-tolerant pointing, deliberate hold on destructive controls |

---

## 3. Problem statements

| ID | Problem statement |
|---|---|
| PS-1 | People lose context switching between separate document, sheet, slide, calendar and task apps. |
| PS-2 | Mouse and keyboard are the only practical input for most office tools; there is no clear model for combining hands and voice. |
| PS-3 | Browser data tools keep every raw row, so large tables are slow and heavy. |
| PS-4 | AI in office tools often requires giving keys and data to a third party. |
| PS-5 | Routine tasks stall while the person is away. |
| PS-6 | Gesture input becomes tiring and error-prone over a long session unless it adapts. |

---

## 4. User journeys

### J1. First launch (all personas)

1. Open the app. The launch bay shows "OMNI WORKSPACE" and a slow ring with **PUNCH IT** in the centre.
2. Optional: switch the **Camera** and **Microphone** on, and pick **Hand sensitivity** (Low / Medium / High). The choices are remembered on this device.
3. With the camera on, the ring doubles as hand calibration: open the hand as it grows, close it as it shrinks.
4. Press PUNCH IT, push or pinch it in the air, or say "punch it". A 1.1 s warp plays (shortened when reduced motion is requested) and the board opens.

### J2. Data question by voice (Priya)

1. Say "load demo data". A 57,600-row sales table is encoded to rules and opens as Sheets, Analysis, Chart and a Rules report.
2. Say "group revenue by region", then "median of revenue". Results appear as toasts and in the log.
3. Say "new presentation", then "export powerpoint". A real .pptx downloads.

### J3. Presenting with hands (Marco)

1. Switch the camera on. Pick **move** mode from the hands rail by air touch; a pinch now pans the board.
2. Pinch with both hands and pull apart to zoom. Thumbs down undoes a layout change.
3. In **select** mode, pinch a title bar and carry the window. Use the rail for full screen.

### J4. Planning the week (Dana)

1. Say "weekly standup every monday at 9". The series is stored as one rule.
2. Say "find a free slot tomorrow for 45 minutes", then "schedule a meeting with Ana tomorrow at 3".
3. Say "add task send the report tomorrow", then "assign send the report to my twin".
4. Leave the desk. In approve mode the twin prepares and waits; on return, say "approve all". Export the calendar as .ics.

### J5. Own AI and tools (Sam)

1. Open AI Studio. Paste a key for Claude, OpenAI, Grok or Gemini; it is masked and kept in the browser.
2. Add an MCP server by URL; its token stays local.
3. Build a custom AI component (name, system prompt, tool groups). Say "ask ai summarise this week".

### J6. Locking part of the board (any persona)

1. Say "new lattice box called Q3" (or use the palette).
2. Lock it by hand or with the palette ("lock box Q3"): nearby windows fold into the box. Voice cannot lock, because locking is a space action.
3. Unlock with the passcode or by tapping fingers in the set order (finger key). Windows unfold on a lattice under the box.

### J7. Moving between devices (any persona)

1. Say "share" (or "share QR code"). A lifetime link and its QR code appear: the board travels inside the link, so it never expires and nothing is stored on a server. Scan it with a phone or send the link.
2. Opening a link replaces the board on screen; the board that was there is kept, and "restore previous workspace" brings it back.
3. Or say "save" (Server edition) to save to the cloud, then "share cloud link" for a short link to the latest save.
4. Or say "export workspace" for a portable `.omniws` file and import it on another device. Keys are never included in a link, a cloud save or a file.

### J8. Photo to 3D (any persona)

1. Say "photo to 3d". The AR studio opens. Choose a photo, take one with the rear camera, or use the sample.
2. The object is cut out and becomes a closed 3D element. Turn it by drag or hand pinch; view it as a hologram, over the live camera, or in the room where the browser supports WebXR.
3. Say "export the 3d model" for a `.glb` file that opens in other 3D and AR viewers.

---

## 5. Requirements by area

Priority uses MoSCoW: **M** Must, **S** Should, **C** Could, **W** Won't (this release).

### 5.1 BOARD: infinite board, windows, lattice boxes, themes

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-BOARD-01 | An infinite board that pans and zooms from 12% to 300%. | M | Built | Zoom is clamped to 0.12 to 3. Zoom controls, wheel, pinch and two-hand stretch change it. Fit-all shows every window. |
| PR-BOARD-02 | Windows for each app kind, with minimise to tray, restore, maximise, full screen and Esc to leave full screen. | M | Built | End-to-end "windows: minimize to tray, restore, maximize, full screen + Esc, zoom controls" passes on all device projects. |
| PR-BOARD-03 | Drag windows by the title bar; they snap to a 24-unit lattice. | M | Built | Dropped window x and y are multiples of 24. |
| PR-BOARD-04 | Undo and redo of layout changes, including drags. | M | Built | After a drag, Ctrl/Cmd+Z restores the pre-drag position. History keeps up to about 40 steps. |
| PR-BOARD-05 | Arrange windows as grid, ring, stack, rack or spiral. | S | Built | "arrange grid" and the other layouts reposition every window around the view centre. |
| PR-BOARD-06 | Level of detail: below 30% zoom, windows are drawn as tiles on one canvas; the focused window stays live; tapping a tile flies to it. | M | Built | With 500 windows at fit-all, 500 tiles are drawn and 1 DOM window is mounted. |
| PR-BOARD-07 | On phones and tablets, new windows never open wider or taller than the screen. | M | Built | Mobile end-to-end "windows fit the screen" passes. |
| PR-BOARD-08 | An app orb that unfolds and folds the app sidebar by click, hover, voice ("show apps") or a finger snap. | M | Built | End-to-end "orb folds and unfolds the app sidebar by click, voice and a finger snap" passes. |
| PR-BOARD-09 | Lattice boxes: lock folds chosen or nearby windows (within 1,200 units) into the box; unlock unfolds them on a lattice below it. | S | Built | End-to-end lattice tests pass. Locked members are hidden until unlock. |
| PR-BOARD-10 | Lattice keys: optional passcode or finger key (tap fingers in order). | S | Built | A keyed box refuses a plain unlock and asks for the key. |
| PR-BOARD-11 | Four cosmic themes (universe, galaxy, multiverse, omniverse) plus light. "dark mode" maps to universe. | S | Built | End-to-end "cosmic themes switch the whole bridge" passes. |
| PR-BOARD-12 | Original starship-bridge visual design with no reference to any film or TV franchise. | M | Built | Launch footer reads "An original starship-bridge design." Design review sign-off. |
| PR-BOARD-13 | Stack view: every open app full width in one vertical column, grouped by category (Office, Create, Data, AI, Help), with category tabs and app chips; "stack view", "show office apps", "board view" by voice. | S | New | End-to-end "stack view: apps in one vertical, full-width column by category; fewer icons; back to the board" (`e2e/studio.spec.js`) passes. |
| PR-BOARD-14 | Voice clean-up: clear everything (undoable), close others, clear the whiteboard, notifications or command log; "reset" erases the board only after "confirm reset" within 30 seconds. | S | New | End-to-end "voice clean-up: clear everything (undoable), close others, reset only after confirm" (`e2e/studio.spec.js`) passes. |

### 5.2 INPUT: channel model and shared controls

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-INPUT-01 | Every input (voice, palette, gestures, assistant, API) becomes an intent from one parser and runs through one executor. | M | Built | `parseCommand` is shared by the web app and `POST /api/command`. |
| PR-INPUT-02 | Channel split: hands run space intents only (arrange, zoom, pan, focus, maximise, minimise, restore, full screen, close, hand mode, lock, unlock); voice runs meaning intents only. | M | Built | Unit test "every intent belongs to exactly one channel" and end-to-end "no overlap: voice cannot move space, hands cannot ask" pass. |
| PR-INPUT-03 | The Ctrl/Cmd+K command palette may run any intent. | M | Built | Palette runs both space and meaning intents. |
| PR-INPUT-04 | Shared shell controls usable by every channel: app sidebar (dock), launch, hand sensitivity. | M | Built | `SHARED_INTENTS` contains dock, launch and handsens. |
| PR-INPUT-05 | Camera and microphone switches on the launch bay and in the app menu; both remembered on the device. | M | New | Switches use `role="switch"` and `aria-checked`. Turning the camera off stops hand tracking. Disabled with an explanation when the browser lacks the API. |
| PR-INPUT-06 | Finger snap (microphone) opens the apps sidebar; opt-in on the launch bay ("Hear finger snaps too (mic)"). The detector listens for high-frequency energy out of a quiet moment, so real snaps (peaking around 1.5 to 3.5 kHz) count over mains hum, and a hard "t" inside speech does not. | C | Built (detector rework New) | Snap detector ignores speech, thumps and hiss in unit tests; unit test "a real-sounding snap (2.2 kHz ring, quiet mic, mains hum)" and end-to-end microphone snaps through Chromium's fake audio capture (`e2e/snap.spec.js`) pass. Snap starts off each session. |
| PR-INPUT-08 | Finger snap seen by the camera, no microphone needed: thumb on the middle fingertip, then a quick snap into the palm toggles the apps sidebar. | C | New | End-to-end "finger snap seen by the camera opens and closes the apps sidebar, microphone off" (`e2e/snap.spec.js`) passes on all 4 devices; pointing or thumbs-up after the set does not count (unit test). |
| PR-INPUT-07 | Touch: one finger pans, two-finger pinch zooms; tap opens apps. | M | Built | Mobile end-to-end tests pass on Android phone, iPhone and iPad. |

### 5.3 HANDS: camera hand tracking

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-HANDS-01 | On-device hand tracking (MediaPipe hand landmarker) with 3D depth. No frame leaves the device. | M | Built | Only landmarks are used; no frame upload code path exists. |
| PR-HANDS-02 | Air touch: dwell, pinch or a 3D push presses controls. | M | Built | End-to-end "air touch: hold an open hand over the orb and the apps unfold" passes. |
| PR-HANDS-03 | Hand modes select, move, zoom, scroll and draw, picked from a hands rail. | M | Built | End-to-end "rail: pick move mode by air touch, then a pinch pans the board" passes. |
| PR-HANDS-04 | Select mode: pinch a title bar to grab and carry a window; open hand releases. | M | Built | End-to-end "select mode: pinch a title bar and carry the window" passes. |
| PR-HANDS-05 | Two pinching hands stretch to zoom, with the pivot kept under the hands. Thumbs down undoes a layout change. | M | Built | End-to-end two-hand stretch test passes. |
| PR-HANDS-06 | Destructive controls need a longer, deliberate hold (1.6× the dwell). | M | Built | Unit test: a close button does not fire at 650 ms but fires by about 1,040 ms. End-to-end "destructive controls need a longer, deliberate hold" passes. |
| PR-HANDS-07 | Hand sensitivity Low / Medium (default) / High changes smoothing, dead zone, pinch thresholds, hold times, cooldown and 3D push. Takes effect at once. Also settable by voice ("hand sensitivity low"). | M | New | Low: hold 1,100 ms, push off. Medium: hold 850 ms. High: hold 600 ms. Unknown stored values fall back to Medium. |
| PR-HANDS-08 | Lag-free cursor: the last frames of x and y are held as a rolling AP rule (slope gives speed, residual spread gives tremor), then a 1-euro filter and a dead band. | S | New | Unit tests for the rolling rule (`packages/multiomni/test/rolling.test.js`) pass in the next published run. |
| PR-HANDS-09 | Hidden comfort model: arm load lowers the active input zone; slips (undo soon after a press) lengthen dwell; clean presses shorten it; measured tremor widens targets. | S | Built | Unit test "hidden ergonomics" passes. Nothing is shown to the user as a feature. |
| PR-HANDS-10 | Hand calibration on the launch ring learns the person's open and closed range (used for finger keys). | S | Built | Calibration completes after more than 90 frames with a range above 0.5. |

### 5.4 VOICE

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-VOICE-01 | Hold Space (or the microphone button) to talk. | M | Built | A phrase runs the same intent as typing it in the palette. |
| PR-VOICE-02 | Always-on voice: the infinity button, "always listen" or "voice on" keeps listening; remembered on the device; "stop listening" or "voice off" ends it. | M | Built | End-to-end voice tests pass on 4 devices (8 of 8). |
| PR-VOICE-03 | Always-on voice restarts after the browser stops recognition, backs off after quick failures, waits for a first click when the browser requires one, and switches off with a hint if the microphone is blocked. | M | Built | End-to-end "waits for a first click ... a blocked microphone switches it off" passes. |
| PR-VOICE-04 | Rule-based, offline parser: spoken numbers ("a trillion"), fuzzy column names, dates, times, durations, recurrence. | M | Built | Parser unit tests pass. |
| PR-VOICE-05 | A help list of example phrases (COMMAND_HELP) available from "help". | S | Built | "help" shows the list. |
| PR-VOICE-06 | Unrecognised speech in a text app is dictated into it. | C | Built | Fallback intent `dictate`. |
| PR-VOICE-07 | In the Android and iPhone apps, voice uses the device's own speech recognizer behind the same controls; a phrase runs when the recognizer stops or the words stay the same for 1.1 s. | S | New | `apps/web/src/input/speech.js` picks the native recognizer in the app and Web Speech in browsers. Needs a manual check on a real phone (native builds run in CI only). |

### 5.5 OFFICE: documents, sheets, slides, notes, whiteboard

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-OFFICE-01 | Docs exports a real .docx (headings, lists, tables). | M | Built | Package validator passes; Word opens the file (testing.md entry 10). |
| PR-OFFICE-02 | Sheets exports a real .xlsx (types, formulas, frozen header). | M | Built | Excel opens it; formula `=SUM(B2:B3)` computes. |
| PR-OFFICE-03 | Slides exports a real .pptx with a native bar chart. | M | Built | PowerPoint opens 1-slide and 3-slide decks; all slide coordinates are integers. |
| PR-OFFICE-04 | Whiteboard stores strokes as rules within a set tolerance. | S | Built | End-to-end "whiteboard stores strokes as rules" passes. |
| PR-OFFICE-05 | Notepad exports .txt. Sticky notes on the board. | S | Built | End-to-end passes. |
| PR-OFFICE-06 | Export by voice: "export as word", "export to excel", "export powerpoint", "export calendar". | M | Built | Each phrase downloads the matching file. |
| PR-OFFICE-07 | Templates app: a library of 107 business-analysis, product, technical, discipline, industry and regional templates (6 families) that open as real Docs, Sheets, Slides or Whiteboard diagram windows; custom flow diagrams designed with the user's own AI key, kept as the user's own templates. | S | New | Unit test "the whole ootw library loads and every template opens as a real window" and end-to-end "templates: find the BRD and open it as a Doc; a flowchart opens as a Whiteboard diagram with editable labels" (`e2e/studio.spec.js`) pass. |

### 5.6 CAL: calendar and tasks

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-CAL-01 | Schedule meetings by voice with people, day, time and duration. A bare "at 3" means 3 pm. | M | Built | "schedule a meeting with ana tomorrow at 3" creates a 30-minute meeting at 15:00 tomorrow. |
| PR-CAL-02 | Recurring rules: daily, every weekday (Mon to Fri), weekly; stored as one rule, not a list. | M | Built | A 500-week series is one rule under 200 bytes; wall-clock time is kept across daylight saving. |
| PR-CAL-03 | Free-slot finder on a 15-minute grid inside working hours; agenda by voice. | S | Built | Unit test "free slots skip busy time" passes. |
| PR-CAL-04 | Clash detection, including clashes with later occurrences of a series. | S | Built | Unit test detects a clash on the 9th weekly occurrence. |
| PR-CAL-05 | .ics export following RFC 5545, with recurrence kept as RRULE. | M | Built | ics writer unit test passes. |
| PR-CAL-06 | Tasks: add with priority and due date, complete by number or name, clear completed, export .xlsx. | M | Built | End-to-end "tasks by voice: add, complete, export .xlsx" passes. |

### 5.7 DATA: multi-omnidimensional data engine

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-DATA-01 | Encode numbers and CSV tables as rules plus exceptions (AP, GP, HP and nested families), losslessly. | M | Built | Round trip returns the same cells. Demo: 3,191,170 bytes of CSV to 280,272 bytes of rules (11.4×). |
| PR-DATA-02 | Closed-form statistics from the rules: sum, mean, median, min, max, standard deviation, variance, count, quantiles, k-th smallest or largest, row ranges. | M | Built | End-to-end "voice stats are exact" passes. |
| PR-DATA-03 | Analysis: describe, histogram, trend, forecast, correlation, group by, find. | M | Built | Analysis unit tests pass. |
| PR-DATA-04 | Virtual columns of up to 10^12 rows; only visible values are computed. | S | Built | "create virtual AP 5 3 a trillion rows" builds and shows in 61 ms on desktop (quality-performance.md). |
| PR-DATA-05 | A demo dataset (57,600 sales rows) loadable by voice. | S | Built | "load demo data" opens Sheets, Analysis, Chart and a Rules report. |
| PR-DATA-06 | Publish an honest guarantees table: which answers are exact, which are estimates, and where normal data structures win. | S | Built | `GET /api/guarantees` returns the table. |
| PR-DATA-07 | CSV import window. | M | Built | Import app opens and encodes a file. |
| PR-DATA-08 | Kaggle app: write notebooks and scripts as cells (.ipynb and .py), push them to Kaggle to run, and work with competitions, datasets, models and benchmarks using the user's own Kaggle token. The workspace never runs Python; Kaggle runs the notebooks. Browsers call Kaggle through the Server edition's relay. | C | New | Unit tests for the Kaggle client and notebook round trips, and end-to-end "Kaggle: start a notebook from a starter, edit cells, download .ipynb and .py; pages by voice" (`e2e/studio.spec.js`) pass. |

### 5.8 AI: bring your own key, agent, MCP, components

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-AI-01 | BYOK for Claude, OpenAI, Grok and Gemini. Without a key, the chat explains BYOK. | M | Built | End-to-end "AI: without a key the chat explains BYOK; a saved key is masked and never exported" passes. |
| PR-AI-02 | Agent with workspace tools: get_workspace, run_command, describe_column, write_document, create_slides, add_sticky_note, list_agenda, plus MCP tools. | M | Built | Agent unit test covers approval, unknown tool, invalid arguments and maximum steps. |
| PR-AI-03 | Custom MCP servers by URL; tokens stay in the browser. | S | Built | End-to-end "AI component builder + MCP server list (URL only, token kept local)" passes. |
| PR-AI-04 | AI Studio: custom AI components (name, system prompt, tool groups, ask-before-acting); built-in examples include Ship computer, Data analyst, Meeting planner and Doc writer. | S | Built | Components save and appear in AI chat. |
| PR-AI-05 | Voice entry to AI: "ask ai ...", "hey omni ...", "computer, ...". | S | Built | Parser returns the `ask` intent with the prompt. |
| PR-AI-06 | Optional AI and MCP relay through the Render API (Server edition); fixed provider hosts and allowlisted headers only. | S | Built | API relay unit tests pass. |
| PR-AI-07 | AI components carry a brief: Purpose (why it exists), Intent (what the person wants each time) and Outcome (what done looks like); the model checks its result against the outcome before it stops. | S | New | End-to-end "AI component: purpose, intent and outcome are part of the component" (`e2e/studio.spec.js`) passes. |

### 5.9 TWIN: digital twin

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-TWIN-01 | Make a holographic avatar from a photo with a stable identity code (OMNI-XXXX-XXXX). The photo itself is never kept or uploaded. | M | Built | End-to-end "photo -> holographic AR twin with an identity code; the photo itself is not kept" passes. |
| PR-TWIN-02 | Assign tasks by voice ("assign send the report to my twin", "give all tasks to my twin"). | M | Built | Twin voice-command unit test passes. |
| PR-TWIN-03 | Approve mode (default): the twin prepares while you are away and waits; approve by click, "approve all" or thumbs up. Read-only commands never wait. | M | Built | End-to-end approve-mode test passes. |
| PR-TWIN-04 | Auto mode: the twin completes tasks on its own and reports on return. | S | Built | End-to-end auto-mode test passes. |
| PR-TWIN-05 | Plans: a task that reads as a command runs as a command; other work goes to the AI agent if a key exists; otherwise it stays with the person. | M | Built | Unit test "twin plans" passes. |
| PR-TWIN-06 | Presence: away means the page is hidden, or there was no input for a minute and no hand seen for 10 seconds. Welcome-back summary. | S | Built | Presence unit test passes. |
| PR-TWIN-07 | Available in Lite (command-style tasks without AI). | S | Built | Editions unit test passes. |

### 5.10 AR: photo to 3D element

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-AR-01 | Turn a photo into a 3D element that can be placed on the board and viewed in AR. | S | New | AR studio: photo (file, rear camera or sample) to cut-out mask, relief and a closed textured mesh; depth stored as rules; hologram look; camera AR and WebXR "In my room" where supported; `.glb` export. End-to-end "AR studio: a photo becomes a closed 3D element, kept as depth rules, exported as glTF" and "hologram look, and voice export" (`e2e/ar.spec.js`) and the `relief3d` unit tests pass. Lazy-loaded chunk. The window keeps a reduced JPEG of the photo (at most 512 px), unlike the twin photo; see Q2. |
| PR-AR-02 | Hand gestures move, rotate and scale the 3D element, under the same channel split. | C | New | A hand pinch or a drag turns the element (end-to-end "turn the element by drag or by hand pinch; the window stays where it is"). Zoom and scale use two-finger pinch or the wheel; scaling by two hands is not tested. |

### 5.11 SYNC: save, share, workspace files

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-SYNC-01 | Autosave the board to local storage as rules. | M | Built | The board reloads with windows, meetings, tasks, twin and datasets. |
| PR-SYNC-02 | Cloud save (Server edition): create, read, update with a per-workspace token and version check (HTTP 409 on conflict), delete. Stored as rules only. | M | Built | End-to-end "cloud save + share link (server edition, real Render API)" passes. |
| PR-SYNC-03 | Share link for a cloud workspace. | M | Built | Same test. |
| PR-SYNC-07 | Lifetime share link with a QR code (every edition): the board (windows, camera, meetings, tasks, datasets as rules) is compressed into the link after `#w=`, which is never sent to any server, so the link never expires and needs no storage. No settings, AI components, MCP servers, twin, keys or tokens travel. The share dialog offers copy, the device share sheet and a QR picture download; very large boards fall back to the cloud link or a `.omniws` file. | M | New | Unit tests `apps/web/test/sharelink.test.js` (5) and end-to-end "share: lifetime link with a QR code opens the same board in another browser" and "a damaged link explains itself and leaves the board alone" (`e2e/share.spec.js`) pass on 4 devices. |
| PR-SYNC-08 | Opening a shared link (lifetime or cloud) keeps the board that was on screen; "restore previous workspace" or "bring back my board" brings it back. | M | New | End-to-end "share: opening a link keeps your own board; 'restore previous workspace' brings it back" passes. |
| PR-SYNC-04 | `.omniws` export and import of the whole workspace; malformed parts and unsafe MCP URLs are dropped. | M | Built | End-to-end ".omniws: export the whole app, import it into a fresh board; keys never exported" passes. |
| PR-SYNC-05 | Users are told that cloud saves on the free Render plan may be cleared on redeploy. | M | Planned (partly met) | The share dialog says a cloud link works only "for as long as the API server keeps its data" and points to the lifetime link and `.omniws` for copies that never expire; it does not yet say that the free plan wipes the disk on redeploy. See open question Q4. |
| PR-SYNC-06 | Real-time co-editing. | W | Not planned this release | n/a |

### 5.12 EDITION

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-EDITION-01 | Server edition: all apps, AI, MCP, data engine, cloud save and share links, AI and MCP relays, all themes. | M | Built | `EDITIONS.server` flags. |
| PR-EDITION-02 | Client edition: all apps, AI direct to the provider, MCP, data engine; no cloud or relay (local save and `.omniws`). | M | Built | `EDITIONS.client` flags. |
| PR-EDITION-03 | Lite edition: Docs, Sheets, Calendar, Tasks, Notepad, Whiteboard, Sticky, Lattice, Twin, AR studio, Templates, Assistant; camera hands; universe and light themes. No AI, MCP or data engine; locked apps show as locked lattice tiles. | M | Built | Lite end-to-end tests pass; no AI or data-engine chunks are downloaded. |
| PR-EDITION-04 | Edition chosen at build time (`VITE_EDITION=server|client|lite`); a locked request says which edition unlocks it. | M | Built | `gate()` returns the message. |

### 5.13 MOBILE

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-MOBILE-01 | Installable web app on Android, iPhone, iPad and desktop: manifest, service worker, safe-area layout, bottom-sheet apps dock. | M | Built | Mobile end-to-end "installable (manifest + service worker file), launch by tap" passes. |
| PR-MOBILE-02 | Twin and tasks usable by touch. | M | Built | Mobile end-to-end passes. |
| PR-MOBILE-03 | Native Android app wrapper (WebView). | S | New | Capacitor 9.2.1 app in `apps/mobile` with the full app inside (`npm run build:mobile`, Render API); camera, microphone and speech-recognizer permissions added to the manifest. The `Mobile apps` workflow builds a debug APK (artifact `omni-workspace-android`), plus a signed release APK and AAB when the signing secrets are set. Install and device smoke test on a real phone still to do. |
| PR-MOBILE-04 | Native iPhone and iPad app wrapper (WKWebView). | S | New | Same app; camera, microphone and speech usage texts in Info.plist. The workflow builds an unsigned simulator app (`omni-workspace-ios-sim`) and a packed Xcode project (`omni-workspace-ios`). Installing on an iPhone needs the owner's Apple signing in Xcode; device smoke test still to do. |
| PR-MOBILE-05 | Store submission of the Android and iPhone apps. | S | Planned | Signed builds submitted to Google Play and the App Store. See Q3. |

### 5.14 PERF

Budgets are assertions in `e2e/perf.spec.js`; a regression fails the run. Latest numbers: quality-performance.md, measured 2026-12-22 19:45 UTC.

| ID | Requirement | Pri | Status | Acceptance criteria (budget) | Latest measured |
|---|---|---|---|---|---|
| PR-PERF-01 | Small entry bundle; apps, AI providers, MediaPipe and the twin load on demand. | M | Built | Entry JS < 200 KB gzip | 140.3 KB (server) |
| PR-PERF-02 | Fast commands. | M | Built | < 250 ms × device CPU factor | Worst 31.9 ms desktop, 162 ms Android phone (4× CPU) |
| PR-PERF-03 | 500 windows stay smooth. | M | Built | Fit-all / 100% swipe floors: desktop 24 / 30 fps; Android phone 15 / 20 fps; WebKit 25% of the measured reference pan | Desktop 55.5 / 54.1 fps; Android phone 60.4 / 43.9 fps |
| PR-PERF-04 | Hand engine fits the 30 fps camera budget. | M | Built | < 8 ms × CPU factor per frame | 0.04 ms desktop, 2.47 ms Android phone |
| PR-PERF-05 | Lean DOM in a busy session. | M | Built | < 15,000 nodes | 723 desktop |
| PR-PERF-06 | Fast launch. | S | Built | Reported | First contentful paint 200 ms desktop, 612 ms Android phone; PUNCH IT to board ready 1,451 ms desktop (including 1.1 s warp) |
| PR-PERF-07 | Fast data queries. | S | Built | Reported | Desktop: sum 14.9 ms, median 7 ms, group by region 28.2 ms; demo encode and open 2,510 ms |
| PR-PERF-08 | Decoration yields to work: starfield and orb pause while the person pans, scrolls, drags or types. | S | Built | Resumes about 1.2 s after input stops | n/a |

### 5.15 PRIV

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-PRIV-01 | API keys, MCP tokens and the Kaggle token are kept in the browser only; never in `.omniws` exports, cloud saves or share links. | M | Built | Asserted in end-to-end tests; the share-link unit test checks that only the board travels. |
| PR-PRIV-02 | Camera and microphone are used only while hands, voice, snap, the twin camera or the AR studio camera are switched on. Camera frames and snap audio stay on the device. | M | Built | Switches off means no capture. |
| PR-PRIV-03 | The twin's source photo is never stored or uploaded; only the hologram is kept, locally, outside the workspace document. | M | Built | End-to-end twin test passes. |
| PR-PRIV-04 | Hand tracking runs on the device; only landmarks are used. | M | Built | No frame upload path. |
| PR-PRIV-05 | Cloud and API store rules only, not raw CSV rows. | M | Built | `rulesOnly()` converts datasets before storing; unit test "rules-only storage" passes. |
| PR-PRIV-06 | Relays are SSRF-guarded: public HTTPS only; private ranges, localhost and credentials in URLs refused; redirects not followed; only allowlisted headers pass. | M | Built | API relay unit tests pass. |
| PR-PRIV-07 | Tell users that speech recognition is a browser service, and that some browsers process audio on their own servers. | S | Planned | Text in the microphone switch help or privacy notes. |

### 5.16 A11Y

| ID | Requirement | Pri | Status | Acceptance criteria |
|---|---|---|---|---|
| PR-A11Y-01 | Keyboard path to every action through Ctrl/Cmd+K. | M | Built | Palette runs any intent. |
| PR-A11Y-02 | Reduced motion: honour `prefers-reduced-motion` (launch warp shortened from 1.1 s to 50 ms). | M | Built | Launch code checks the media query. |
| PR-A11Y-03 | ARIA roles and labels on controls (switches, radio group for sensitivity, orb expanded state). | M | Built (partial audit) | Screen reader audit: see Q6. |
| PR-A11Y-04 | Tremor-tolerant pointing and adaptive dwell (see PR-HANDS-09); Low sensitivity for the steadiest input. | S | Built | Unit tests pass. |
| PR-A11Y-05 | Light theme for higher contrast. | S | Built | Theme available in every edition. |
| PR-A11Y-06 | Conformance target to be set (for example WCAG 2.2 AA). | S | Planned | Q6. |

---

## 6. UX principles

1. **Original starship-bridge look.** A launch bay with a PUNCH IT button and a warp, a starfield, an app orb, glowing panels and cosmic themes. It is an original design and must never borrow names, symbols or layouts from any film or TV franchise.
2. **The input split.** Hands own space (where things are and how you see them). Voice owns meaning (what to create, ask, compute, write, save, share). The keyboard palette runs everything. Voice cannot move windows; hands cannot ask questions. A space command spoken by voice is refused with a hint, not run.
3. **Hidden ergonomics.** Comfort features work silently: the input zone drifts lower as the arm tires, dwell adapts to the person's own slip rate, destructive controls need a steadier hold, tremor widens targets. The launch ring paces a slow rhythm (4 s in, 6 s out) while it calibrates the hand. After a long active stretch (about 50 minutes by default) the orb changes its glow as a quiet cue to pause. None of this appears as a wellness app, score or health message.
4. **One action per intent.** After a hand press there is a cooldown, so one gesture does one thing.
5. **Work comes first.** Decoration pauses while the person works and resumes after.
6. **Honest feedback.** Results appear as short toasts and in a durable log. Locked features say which edition unlocks them.
7. **Files people already use.** Exports are real Office and calendar files.

---

## 7. Non-functional requirements summary

Full detail is in SRS.md.

| Category | Summary |
|---|---|
| Performance | Budgets in PR-PERF. Measured on Playwright emulations (Desktop Chrome; Pixel 7 with 4× CPU slowdown; iPhone 15 and iPad Pro 11 in WebKit). WebKit runs use software rendering on Windows, so iPhone and iPad frame rates are regression checks, not device numbers. |
| Privacy | PR-PRIV. BYOK; keys and tokens local; on-device hand tracking; no photo kept; rules-only storage. |
| Security | API security headers (nosniff, frame deny, no-referrer, no-store); rate limit 240 requests per minute per IP by default; workspace cap 4 MB of rules; per-workspace token; SSRF-guarded relays; CORS origins set by `CORS_ORIGIN`. |
| Accessibility | PR-A11Y. Keyboard path for everything, reduced motion, ARIA roles. |
| Compatibility | Chromium and WebKit engines; HTTPS needed for camera and microphone. Speech needs a browser with the Web Speech API. |
| Reliability | Local autosave; `.omniws` as a portable backup; Render free disk is temporary. |
| Quality gates | Latest run (test-results.md, 2026-12-22 21:00 UTC): unit 100 of 100, functional end-to-end 130 of 130, performance 29 of 29 (3 skipped by design). In the working tree: unit 127 (multiomni 37, hands-voice 31, office-writers 8, api 17, web 34); new end-to-end specs `share.spec.js` (12 of 12) and `snap.spec.js` (8 passed, 4 skipped: WebKit skips the microphone tests); full-suite rerun: see test-results.md. CI runs unit tests, builds all editions and hosts, smoke-tests Render and runs functional end-to-end on every push and pull request. |
| Technology | JavaScript only (no Python): React 19, Vite, Express 5, Node 20+. |

---

## 8. Release plan and roadmap

| Horizon | Items |
|---|---|
| **Now (built and deployed)** | Infinite board and 16 app kinds; hands, voice (including always-on), touch, keyboard; Office and .ics exports; calendar and tasks; data engine; BYOK AI, agent, MCP, AI Studio; digital twin; lattice boxes; themes; hidden ergonomics; three editions; Render, GitHub Pages and Netlify; PWA install. |
| **Now (new, in the working tree)** | Hand sensitivity Low / Medium / High; camera and microphone switches from the launch screen into the app; rolling-rule cursor; AR "photo to 3D element" (PR-AR-01, PR-AR-02); native Android and iPhone/iPad apps built by CI (PR-MOBILE-03, PR-MOBILE-04); lifetime share links with QR codes and restore (PR-SYNC-07, PR-SYNC-08); camera finger snap and the reworked microphone snap (PR-INPUT-06, PR-INPUT-08); Templates (PR-OFFICE-07); Kaggle (PR-DATA-08); Stack view and voice clean-up (PR-BOARD-13, PR-BOARD-14); AI component brief (PR-AI-07). Published test results to follow the current end-to-end run. |
| **Next** | Install and smoke-test the apps on real Android phones and iPhones; store submission (PR-MOBILE-05). Durable cloud storage (paid Render disk). Free-disk notice (PR-SYNC-05). Speech privacy note (PR-PRIV-07). |
| **Later (candidates)** | Two-hand scaling of 3D elements; accessibility audit and conformance target; on-device test runs for camera and microphone; self-hosted MediaPipe files; optional privacy-respecting usage metrics. |

---

## 9. Open questions

| ID | Question | Owner |
|---|---|---|
| Q1 | Which personas are real? Plan user interviews to validate them. | Product |
| Q2 | Answered in part: the AR studio produces a closed textured relief mesh (exported as `.glb`) and uses camera passthrough and WebXR where the browser has it. Open: should the reduced photo texture kept in the AR window go into saves, exports and share links (the twin photo never does)? | Owner, engineering |
| Q3 | Answered in part: the toolkit is Capacitor. Open: the target store submission dates, and who holds the Android keystore and Apple signing. | Engineering |
| Q4 | When will cloud saves be made durable, and how should the app warn users until then? | Owner |
| Q5 | Should usage be measured at all, and if so how, given the privacy constraints? | Owner, privacy |
| Q6 | Which accessibility conformance level is the target, and when is the audit? | Design |
| Q7 | README.md still lists 96 unit and 122 end-to-end tests; the latest generated results show 100 and 130. Update README after the current run. | Engineering |
| Q8 | Should Slides be added to the Lite edition? It is not in the Lite app list today. | Product |
| Q9 | Should MediaPipe WASM and model files be self-hosted instead of loaded from public CDNs? | Engineering |

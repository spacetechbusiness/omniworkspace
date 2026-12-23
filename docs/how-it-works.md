# How Omni Workspace works, and how it is optimized

This document explains how Omni Workspace runs from launch to deployment, and why it stays fast. It is written for developers, technical reviewers and anyone browsing the repository. Every statement points at the code that does the work. Measured numbers come from [quality-performance.md](quality-performance.md) and [test-results.md](test-results.md); the history of failures and fixes is in [testing.md](testing.md). The mathematics of the rules engine has its own document: [multi-omnidimensional.md](multi-omnidimensional.md).

Contents

- [Part 1. How it works](#part-1-how-it-works)
  - [The pieces](#the-pieces)
  - [Launch bay and editions](#launch-bay-and-editions)
  - [The infinite board](#the-infinite-board)
  - [Input channels and how they are split](#input-channels-and-how-they-are-split)
  - [One executor, one synchronous store](#one-executor-one-synchronous-store)
  - [Apps and exports](#apps-and-exports)
  - [The data engine: CSV to rules](#the-data-engine-csv-to-rules)
  - [Persistence: browser, file, cloud, share link](#persistence-browser-file-cloud-share-link)
  - [AI: bring your own key, tools, MCP, relays](#ai-bring-your-own-key-tools-mcp-relays)
  - [The digital twin](#the-digital-twin)
  - [Deployment](#deployment)
- [Part 2. How it is optimized compared with typical approaches](#part-2-how-it-is-optimized-compared-with-typical-approaches)
- [Limits](#limits)

---

## Part 1. How it works

### The pieces

Omni Workspace is an npm-workspaces monorepo (one repository, several packages that depend on each other by name). It needs Node 22 or newer for building and for the API; the app itself runs in the browser.

| Folder | Package | What it is |
|---|---|---|
| [packages/multiomni](../packages/multiomni/src/index.js) | `@omni/multiomni` | The rules engine: exact closed-form formulas, sequences stored as rules plus exceptions, hybrid data structures, the CSV and stroke codecs, virtual columns, rolling rules for live signals. |
| [packages/hands-voice](../packages/hands-voice/src/index.js) | `@omni/hands-voice` | Hand gestures (landmarks in, actions out), the command parser for voice and typed text, finger-snap detection, the hidden ergonomics model. |
| [packages/office-writers](../packages/office-writers/src/index.js) | `@omni/office-writers` | Dependency-free writers for .docx, .xlsx, .pptx (a zip of Office XML) and .ics (calendar). |
| [apps/api](../apps/api/src/app.js) | `@omni/api` | Express 5 REST API: rules endpoints, cloud workspaces, AI and MCP relays. On Render it also serves the built web app. |
| [apps/web](../apps/web/src/App.jsx) | `@omni/web` | React + Vite single-page app: the board, the apps, the input controllers, AI and the twin. |
| [apps/mobile](../apps/mobile/capacitor.config.json) | `omni-mobile` (not a workspace) | Capacitor 9.2.1 shell that packages the web app as Android and iPhone apps. |

The browser does almost everything. The API adds cloud save, cloud share links and relays (AI, MCP, Kaggle). A client with no API still works fully, apart from those features. Lifetime share links need no API at all.

### Launch bay and editions

**Editions.** One code base builds three editions, chosen at build time with `VITE_EDITION` ([features.js](../apps/web/src/features.js)):

| Edition | Apps | AI and MCP | Data engine windows | Cloud save and relays |
|---|---|---|---|---|
| `server` | all 19 kinds | yes | yes | yes |
| `client` | all 19 kinds | yes (direct to the provider) | yes | no (files, .omniws and lifetime links instead) |
| `lite` | doc, sheet, calendar, tasks, note, whiteboard, sticky, lattice, twin, AR studio, templates, assistant | no | no | no (lifetime links still work) |

A command that needs a missing capability is refused by `gate()` with a message that names the edition that unlocks it. In the app menu, locked apps appear as hexagonal "lattice" tiles.

**Launch bay.** The first screen is the launch bay ([Launch.jsx](../apps/web/src/shell/Launch.jsx)), part of an original starship-bridge visual design. The "PUNCH IT" button, the spoken words "punch it", a pinch or an air-touch push all start a 1.1 s warp animation (50 ms with reduced motion) and then open the board. The bay also holds the camera, microphone and hand-sensitivity switches ([InputSwitches.jsx](../apps/web/src/shell/InputSwitches.jsx)). With the camera on, the breathing ring doubles as hand calibration: it records how far the person opens and closes the hand.

### The infinite board

The board ([Board.jsx](../apps/web/src/board/Board.jsx)) is a 2-D world with no edges. A **camera** `{x, y, zoom}` maps world units to screen pixels: `screen = world × zoom + (x, y)`. Zoom is clamped between 0.12 and 3. Zooming at a point keeps that point fixed under the cursor (`zoomAt` in [store.jsx](../apps/web/src/state/store.jsx)).

- **Pan and zoom.** Drag the background, scroll, or Ctrl/⌘ + wheel. On touch screens one finger pans and two fingers pinch. The two-finger pinch uses the same anchor maths as the two-hand stretch (`twoHandAnchor` / `twoHandTransform` in [gestures.js](../packages/hands-voice/src/gestures.js)): the world point under the fingers' midpoint stays under it, and zoom follows the fingers' spread.
- **Windows.** Each window ([Window.jsx](../apps/web/src/board/Window.jsx)) has a title bar, minimize, maximize, full screen and close. Drags listen on `window`, so synthetic pointer events from the hand tracker move windows exactly like a mouse. On release, position and size snap to a 24-unit lattice. A drag records one undo step, not one per frame.
- **Only visible windows are rendered.** An `OmniGrid` spatial hash (512-unit cells) answers "which windows intersect the view" without scanning every window. The focused window is always kept.
- **Level-of-detail (LOD) canvas below 30% zoom.** LOD means drawing less detail when things are small. Below `LOD_ZOOM = 0.3`, every window except the focused one is drawn as a simple tile (panel, coloured title strip, app icon) on a single `<canvas>`. If all tiles fit in one bitmap (at most 4096 px a side and 3,000,000 px in area), the bitmap is drawn once per layout and zoom, and panning only slides it. Otherwise the canvas covers the viewport and redraws on pan. Clicking a tile flies the camera to that window at 100%.
- **Dot grid.** The background dots are one small bitmap tile, drawn once per size and theme, repeated by the browser and moved with a GPU transform. The spacing never drops below 16 screen pixels; far out, it steps to every 4th or 16th dot.
- **Minimap.** An SVG overview in the corner. Its frame comes from the window positions only, and the window rectangles are memoized, so panning redraws just the view rectangle. Clicking it moves the camera there.
- **Tray, fit and layouts.** Minimized windows go to a tray. "Fit" frames all windows; if that would be below 30% (many windows, or a phone), it can frame one preferred window at a readable size instead. "Arrange" lays windows out by formula: grid, ring, stack, rack or golden-angle spiral (`arrange` in [virtual.js](../packages/multiomni/src/virtual.js)).
- **Undo and redo.** Layout changes keep a history of about the last 40 layouts (Ctrl+Z, Ctrl+Shift+Z, "undo", or a thumbs-down sign).
- **Clean-up by voice.** "Clear everything" closes all windows ("undo" brings them back), "close others" keeps the focused one, "clear the whiteboard", "clear notifications" and "clear the log" do what they say. "Reset" erases windows, datasets, meetings and tasks only after "confirm reset" within 30 seconds.
- **Stack view.** "Stack view" swaps the board for one vertical column ([StackView.jsx](../apps/web/src/board/StackView.jsx)): every open app full width, grouped as Office, Create, Data, AI and Help, with category tabs and app chips. Scrolling snaps to each app. "Show data apps" filters it; "board view" goes back.

### Input channels and how they are split

Five inputs drive the app. Each has a clear job ([commands.js](../packages/hands-voice/src/commands.js), `HAND_INTENTS`, `intentChannel`, `allowedFor`):

| Channel | Owns | Examples |
|---|---|---|
| Hands (camera) | **Space**: where things are and how you see them | pan, zoom, arrange, focus, minimize, maximize, full screen, close, hand mode, lock and unlock a lattice box; plus grab, carry, scroll, draw and air touch |
| Voice | **Meaning**: what to create, ask, compute, write, save, share | "new document", "average of revenue", "schedule a meeting with Ana tomorrow at 3", "ask ai summarise this week" |
| Keyboard palette (Ctrl/⌘+K) | **Everything**: the accessibility fallback | any command |
| Mouse and touch | ordinary pointer use | drag, click, pinch |
| Finger snap (camera, or microphone if switched on) | one shared shell control | fold or unfold the app sidebar |

A few shell controls (`dock`, `launch`, `handsens`) are shared by every channel. If voice asks for a space action, or a hand tries to ask a question, the command is refused with a hint. This keeps the channels from fighting: a spoken word cannot move a window you are carrying, and a hand twitch cannot start a data query.

**Hands.** [HandsController.jsx](../apps/web/src/input/HandsController.jsx) runs MediaPipe's hand landmarker on the device (GPU, falling back to CPU), up to two hands, once per new video frame. Only the 21 landmark points per hand go further; camera frames never leave the device. The landmarks feed `HandEngine` ([gestures.js](../packages/hands-voice/src/gestures.js)):

1. The cursor is the index fingertip. The `ComfortModel` ([ergonomics.js](../packages/hands-voice/src/ergonomics.js)) maps the camera through an input zone that drifts lower as arm fatigue builds.
2. `MotionCursor` holds the last few positions of x and y as a live AP rule (a straight line in time, see [rolling rules](multi-omnidimensional.md#rolling-rules-for-live-signals)). The rule gives a position without lag, the hand's speed, and its tremor. A 1-euro filter then smooths it, and a dead band holds the cursor still while the hand rests.
3. Poses (point, open, pinch, thumbs up and down, and others) must hold for several frames before they count.
4. The pinch is the only acting gesture. Its ratio is thumb-to-index distance divided by hand size, so it does not change with distance from the camera. It uses hysteresis (a lower threshold to start than to end) and the median of the last 3 frames, so one bad frame cannot click.
5. What a pinch does depends on the hand mode chosen on the rail ([HandRail.jsx](../apps/web/src/shell/HandRail.jsx)): select (carry a window), move (pan), zoom (hand height and depth), scroll, or draw.
6. **Air touch** presses buttons without touching them: hold the cursor still on a control (dwell), pinch on it, or push toward the screen. Dwell only runs while the hand is still and shaped to aim. A cool-down allows one press per intent. Destructive controls need a 1.6× longer hold.
7. Two pinching hands stretch the board. Thumbs up confirms (for example, approves a waiting twin action). Thumbs down undoes.
8. A finger snap seen by the camera folds or unfolds the app sidebar (`SnapGesture`). It needs the thumb on the middle fingertip for 2 frames, then within 260 ms the middle finger curled into the palm with the thumb resting by the index finger. A slow change between those shapes, a fist, a pinch, pointing or a thumbs-up do not count.

Grabs, drags and ink are sent as synthetic pointer events, so windows, sheets and the whiteboard need no special hand code. Sensitivity has three levels, `low`, `medium` and `high` (`SENSITIVITY` in [gestures.js](../packages/hands-voice/src/gestures.js)). Each level sets the rule window, filter cutoffs, dead zone, pinch thresholds, dwell times and cool-down.

**Voice.** [VoiceController.jsx](../apps/web/src/input/VoiceController.jsx) uses the browser's Web Speech API. Inside the Android and iPhone apps the WebView has none, so [speech.js](../apps/web/src/input/speech.js) puts the device's own recognizer behind the same interface (`NativeSpeech`). That recognizer gives partial results only, so a phrase counts as final when it stops by itself or when the words have not changed for 1.1 s. Hold Space (or the talk button) to talk, or switch on always-listening (∞, or say "always listen"). Browsers stop recognition on their own, so always-listening restarts it, with a growing pause (0.3 s up to 8 s) after quick failures. Each final phrase runs as a voice command.

**Finger snap.** The camera always sees snaps (step 8 above), so no microphone is needed. With "Hear finger snaps too (mic)" on, [SnapController.jsx](../apps/web/src/input/SnapController.jsx) also reads microphone samples about every 16 ms into `SnapDetector` ([snap.js](../packages/hands-voice/src/snap.js)). The detector looks at the high-frequency level (the RMS of the sample-to-sample difference). Mains hum, fans and the low tones of a voice barely reach it, while a snap, which peaks around 1.5 to 3.5 kHz, jumps far above the room's floor. The burst must come out of a quiet frame, measured above 300 Hz so hum does not count, which rejects the "t" inside a word. It must also die away within 140 ms. An audio context that starts suspended is resumed at once and on the next click, key or touch. Audio stays on the device.

### One executor, one synchronous store

Every channel ends in the same place ([execute.js](../apps/web/src/commands/execute.js)):

```
text (voice, palette, twin, AI tool)
   -> parseCommand(text, { columns })      @omni/hands-voice: text -> intent object
   -> gate(intent, edition)                edition check
   -> allowedFor(intent, channel)          channel check (hands = space, voice = meaning)
   -> run(intent)                          the executor
   -> dispatch(action)                     synchronous store
```

`parseCommand` turns free text into an **intent**: a small object such as `{ intent: 'stat', op: 'median', column: 'revenue' }`. It knows numbers spoken as words, days ("next friday"), times ("at 3" means 3 pm), durations and repeats ("every weekday"). Spoken text that matches nothing is dictated into the focused Notepad, Docs or Sticky window; elsewhere the person gets a hint.

The **store** ([store.jsx](../apps/web/src/state/store.jsx)) is one reducer behind a tiny synchronous store. `dispatch` applies the reducer at once, and React subscribes through `useSyncExternalStore`. So when the twin, a script or the AI runs several commands back to back, each command reads the state the previous one left, not the state of the last React render.

### Apps and exports

Each app is its own lazily loaded chunk ([registry.js](../apps/web/src/apps/registry.js)): Docs, Sheets, Slides, Calendar, Tasks, Notepad, Whiteboard, Sticky notes, Lattice box, Chart, Analysis, Import, AI chat, AI Studio, Digital twin, AR studio, Templates, Kaggle and Assistant.

Files are written in the browser by `@omni/office-writers`; nothing is uploaded ([exporters.js](../apps/web/src/lib/exporters.js)):

| From | To | Notes |
|---|---|---|
| Docs, Notepad, Sticky | `.docx` | headings, lists and paragraphs from the text |
| Sheets, Tasks | `.xlsx` | dataset rows (up to 100,000 per export), or the editable grid with its formulas |
| Slides | `.pptx` | master, layout, theme, bullets, and native bar charts from `groupBy` |
| Calendar | `.ics` | a recurring meeting stays one rule (`RRULE:FREQ=…;COUNT=…`) |
| Whiteboard | `.png` | the canvas |
| AR studio | `.glb`, `.png` | glTF 2.0 binary with the photo as texture; a snapshot |
| Kaggle notebook | `.ipynb`, `.py` | nbformat 4, or percent-cell script |

[testing.md](testing.md) records that Word, Excel and PowerPoint open the generated files.

The **calendar** ([calendar.js](../apps/web/src/lib/calendar.js)) stores a recurring meeting as one rule: start, length, step and count. Occurrence *k* starts at `start + k × step`. "Which occurrences fall in this week" inverts that formula to find the first index, then lists only the visible ones. Weekday series map working days to calendar days in closed form. Free-slot search walks a 15-minute grid inside working hours.

**Lattice boxes** fold nearby windows into one box (lock) and unfold them onto a grid under it (unlock), optionally guarded by a passcode or a finger-tap key.

**AR studio.** A photo becomes a 3D element in the browser ([relief3d.js](../apps/web/src/lib/relief3d.js)), in these steps:

1. The object is cut out: from the alpha channel, or else by clustering the border colours and taking an Otsu threshold.
2. The cut-out is cleaned, keeping the largest connected part and filling its holes.
3. An exact distance field to the outline is computed.
4. The distance field is inflated into a rounded relief, with fine detail from the photo's light.
5. The relief becomes a closed (watertight) mesh.

The window keeps only the depth, as multiomni rules, and one JPEG texture of at most 512 px. The mesh is rebuilt from those. [ARApp.jsx](../apps/web/src/apps/ARApp.jsx) draws it with a small WebGL viewer ([glview.js](../apps/web/src/lib/glview.js)). You can turn it by drag or hand pinch, view it as a hologram, show it over the live rear camera, or place it on a real surface with WebXR hit testing where the browser supports it. It exports as `.glb`.

**Templates.** [TemplatesApp.jsx](../apps/web/src/apps/TemplatesApp.jsx) holds 107 business and product templates in 6 families: business analysis, product, technical, discipline, industry and regional. Each opens as a real Docs, Sheets, Slides or Whiteboard window ([templates.js](../apps/web/src/lib/templates.js)); diagrams become shapes and connectors on the whiteboard ([diagram.js](../apps/web/src/lib/diagram.js)) with editable labels. With your own AI key, the AI tab designs a flow diagram from a description through one tool call (`create_flow_diagram`). The result is repaired before it is drawn: missing ids, unknown shapes and edges to nowhere are fixed, and nodes are laid out in layers.

**Kaggle.** [KaggleApp.jsx](../apps/web/src/apps/KaggleApp.jsx) uses the same REST API as the official kaggle CLI (`POST https://api.kaggle.com/v1/<service>/<Method>`, [kaggle.js](../apps/web/src/lib/kaggle.js)). It covers notebooks (write cells, push to Kaggle to run there, see status and output), competitions (data, leaderboard, submissions), datasets, models and benchmarks. The workspace never runs Python; Kaggle runs the notebooks you push. In the server edition the calls go through `/api/kaggle/relay`, which passes your token through and never keeps it.

### The data engine: CSV to rules

When a CSV is imported (or the 57,600-row sales demo is built), it is encoded to rules in a Web Worker ([encode.worker.js](../apps/web/src/state/encode.worker.js)), so the page stays responsive. `encodeTable` in [codec.js](../packages/multiomni/src/codec.js) detects each column's type (number, date, category or text) and stores numbers, dates and category codes as rule segments plus exceptions. Before it accepts an encoding, it decodes the column again and checks the cells are identical; if not, it falls back to a plainer encoding. The raw CSV text is then dropped. The dataset registry ([datasets.js](../apps/web/src/state/datasets.js)) keeps the rules and their `MultiOmni` columns; React state holds only small metadata.

Questions such as "sum of revenue", "median of revenue", "p90 of revenue", "group revenue by region" and "correlate revenue and units" are answered from the rules in closed form. A virtual column ("generate an AP starting at 5 step 3 with 1e12 rows") is one rule of 10<sup>12</sup> rows. The sheet decodes only the rows on screen, and the chart draws one closed-form range query per pixel column. How this works is in [multi-omnidimensional.md](multi-omnidimensional.md).

### Persistence: browser, file, cloud, share link

| Where | What is stored | How |
|---|---|---|
| Browser (`localStorage`, key `omni.workspace.v1`) | windows, camera, settings, meetings, tasks, AI components, MCP server list (URL only), twin jobs, datasets **as rules** | saved 400 ms after the last change; restored on load (`?fresh` skips it) |
| `.omniws` file ([omniws.js](../apps/web/src/lib/omniws.js)) | the whole app in one JSON file, datasets as rules | "export workspace" / "import workspace file"; import validates every part before replacing anything |
| Cloud (server edition) | the same rules-only document | `POST /api/workspaces` returns an id and a secret token; `PUT` needs the token and an optional `If-Match` version, so a stale save gets `409 conflict` |
| Lifetime link ([sharelink.js](../apps/web/src/lib/sharelink.js)) | the board itself, inside the link: `#w=z` + base64url of the deflate-compressed `.omniws` document, cut down to windows, camera, meetings, tasks and datasets | "share" or "share QR code"; nothing is stored anywhere, so it never expires |
| Cloud link | `?ws=<id>` | "share cloud link"; saves first, then opens the latest save as a read-only copy; saving it creates your own workspace |

**Lifetime links.** The part of an address after `#` is never sent to any server, including the one hosting the app. So a lifetime link carries the board without uploading it, and it keeps opening as long as the app does: every app version reads older `.omniws` versions. The link holds no settings, AI components, MCP servers or twin, and the `.omniws` builder removes any field that looks like a secret. The share dialog ([ShareDialog.jsx](../apps/web/src/shell/ShareDialog.jsx)) shows the link as a QR code (drawn with the `uqr` encoder), with copy, the phone's share sheet and a downloadable 1024 px QR picture. Links are offered up to 100,000 characters, and QR codes up to 2,900. A larger board falls back to the cloud link, or to a `.omniws` file without a cloud. Opening a link replaces the board on screen, so the board that was there is saved first (`omni.beforeshare.v1`), and "restore previous workspace" brings it back. Cloud opens are backed up the same way. In the phone apps, links point at the public GitHub Pages site, because the app's own pages come from `https://localhost`.

**Cloud links.** The server never expires a cloud workspace. But on Render's free plan the disk is wiped on every redeploy (see [Limits](#limits)), so a lasting cloud link needs a paid disk.

Secrets are kept apart. API keys, MCP tokens and the Kaggle token live in their own storage entry ([keys.js](../apps/web/src/ai/keys.js)): `sessionStorage` by default, `localStorage` only with "remember on this device". They are never written into the workspace document, the `.omniws` file, a cloud save or a share link; the export also strips any field whose name looks like a key, token, secret or password. The e2e tests assert this. On the server ([store.js](../apps/api/src/store.js)), each workspace is one JSON file; the token is stored only as a SHA-256 hash and compared in constant time. Raw CSV or raw number arrays sent by a client are encoded to rules before they are written (`rulesOnly` in [app.js](../apps/api/src/app.js)). A workspace may hold at most 4 MB of rules.

### AI: bring your own key, tools, MCP, relays

**Bring your own key (BYOK).** The person pastes their own provider key; there is no shared server key. Four providers sit behind one adapter shape ([providers.js](../apps/web/src/ai/providers.js)):

| Provider | How it is called |
|---|---|
| Claude (Anthropic) | the official `@anthropic-ai/sdk` in browser mode; default model `claude-opus-5-5` |
| OpenAI, Grok (xAI) | the OpenAI-compatible Chat Completions endpoint |
| Gemini (Google) | `generateContent` |

Calls go straight from the browser to the provider. In the server edition the person can switch on the relay instead (below).

**Agent loop.** `runAgent` ([agent.js](../apps/web/src/ai/agent.js)) sends the prompt, runs any tool calls the model makes, returns the results, and repeats, for at most 8 steps. Tool arguments are checked against each tool's JSON schema before the tool runs. Tools that change the workspace can require the person's approval first. Tool output is cut at 20,000 characters.

**Tools.** Built-in tools ([tools.js](../apps/web/src/ai/tools.js)) are `get_workspace`, `run_command`, `describe_column`, `write_document`, `create_slides`, `add_sticky_note` and `list_agenda`. They act through the same executor as voice, so the AI can do exactly what a person can, and every action lands in the log. AI Studio builds custom **AI components**: a name, a system prompt, the tool groups it may use (workspace, data, office, planner, mcp), and a brief of Purpose (why it exists), Intent (what you want from it each time) and Outcome (what done looks like). The brief is added to its instructions; with an outcome set, the model is told to check its result against it before it stops.

**MCP.** The Model Context Protocol lets the AI use tools hosted by other servers. [mcp.js](../apps/web/src/ai/mcp.js) is a small client over Streamable HTTP (JSON-RPC 2.0): `initialize`, `notifications/initialized`, `tools/list`, `tools/call`. MCP tools are named `mcp_<server>_<tool>`.

**Relays.** Some providers and MCP servers refuse requests from a browser page on another origin (CORS). The API offers pass-through relays ([relay.js](../apps/api/src/relay.js)):

- `/api/ai/relay/:provider/*` forwards only to four fixed provider hosts and only an allowlist of headers.
- `/api/mcp/relay?url=` forwards only to `https` URLs whose host resolves to public addresses. Loopback, private, link-local and similar ranges are refused (an SSRF guard; SSRF means tricking a server into calling internal addresses). Credentials in the URL are refused and redirects are not followed.
- `/api/kaggle/relay/:service/:method` forwards only to `api.kaggle.com/v1` with only `content-type` and `authorization`. Its upload route accepts only Kaggle's storage hosts.
- All of them can be switched off with `RELAY_ENABLED=false`.

### The digital twin

The twin ([twin.js](../apps/web/src/lib/twin.js), [TwinRunner.jsx](../apps/web/src/twin/TwinRunner.jsx)) is a holographic avatar that works through assigned tasks while the person is away.

- **Avatar.** A photo is turned into a stylised hologram in the browser: luminance in bands, Sobel edges as bright lines, a teal tint, scanlines and an oval mask. A short identity code (FNV-1a hash) is derived from it. Only the hologram is kept, in this browser and outside the workspace document; the photo itself is not kept.
- **Presence.** The person counts as present when the page is visible and there was input in the last minute, or the camera saw a hand in the last ten seconds.
- **Plans.** For each task, `planJob` decides: run it as an Omni command (when the title parses as one, for example "schedule a meeting with Ana friday at 3"), hand it to the AI agent (when a key is set), or leave it for the person.
- **Policies.** In `approve` mode, anything that changes the workspace waits for approval (a click, "approve all", or thumbs up); read-only commands such as statistics run at once. In `auto` mode the twin completes tasks itself.
- **Runner.** `TwinRunner` is always mounted, checks once a second, and runs one job at a time. On return it shows (and, if enabled, speaks) a welcome-back summary.

### Deployment

| Target | What runs | How it is built |
|---|---|---|
| **Render** ([render.yaml](../render.yaml)) | one web service: the API at `/api` and the full app at `/` | `npm ci --include=dev && npm run build:render`, then `npm start`; health check `/api/health` |
| **GitHub Pages** ([pages.yml](../.github/workflows/pages.yml)) | the full app at `/omniworkspace/`, using the Render API | `npm run build:pages`; `index.html` is copied to `404.html` because Pages has no rewrites |
| **Netlify** ([netlify.toml](../netlify.toml)) | the full app, using the Render API | `npm run build:netlify`; every route rewrites to `index.html` |
| **Android and iPhone apps** ([apps/mobile](../apps/mobile/capacitor.config.json), [mobile.yml](../.github/workflows/mobile.yml)) | the full app packaged inside a Capacitor shell, using the Render API | `npm run build:mobile` (to `apps/web/dist-mobile`), then in CI: `cap add`, [mobile-native.mjs](../scripts/mobile-native.mjs), icons, `cap sync`, and a Gradle debug APK (Android) or an unsigned simulator build plus the Xcode project (iOS) |

[build-web.mjs](../scripts/build-web.mjs) sets the edition, base path and API address per target. On Render, `VITE_API_URL=same-origin` makes the app call `/api` on its own host. The server ([server.js](../apps/api/src/server.js)) finds the built app and serves it: hashed files under `/assets/` are cached for a year, everything else revalidates, and unknown paths without a file extension get `index.html` (so `?ws=` links and deep links work). On app start, the client pings `/api/health` to wake a sleeping free Render service before the first save.

**Android and iPhone apps.** The app files ship inside the package, so no remote page is needed to start. Pages load from `https://localhost` (Android) or `capacitor://localhost` (iOS); `render.yaml` adds both to `CORS_ORIGIN`. `mobile-native.mjs` gives the generated projects camera, microphone and speech permissions: on Android the manifest permissions, optional camera and microphone features and the speech-service query; on iOS the usage texts. It is safe to run again. Inside the app the service worker is skipped ([main.jsx](../apps/web/src/main.jsx)), and voice uses the device recognizer. The workflow uploads `omni-workspace-android` (debug APK, plus a signed release APK and AAB when the four `ANDROID_*` signing secrets are set), `omni-workspace-ios-sim` and `omni-workspace-ios`. Installing on an iPhone needs your own Apple signing in Xcode.

**Installable app (PWA).** A web manifest and a service worker ([sw.js](../apps/web/public/sw.js)) make the app installable on Android, iPhone, iPad and desktop. The service worker handles same-origin GET requests only. Page loads go to the network first (so a new deploy wins) and fall back to the cached shell offline. Hashed assets are served from the cache first. API calls, AI providers, MCP servers and the hand-model CDN are never cached.

---

## Part 2. How it is optimized compared with typical approaches

This part compares **techniques**, not products. "Typical" means the common way a web whiteboard or office app is built. No claims are made about any other product's speed. All Omni Workspace numbers are from [quality-performance.md](quality-performance.md) (measured 2026-12-22). They come from headless browsers with software rendering: Desktop Chrome 1280×720 ("desktop"), and a Pixel 7 emulation with the CPU slowed 4× ("phone"). WebKit numbers are discussed under [Limits](#limits).

| # | Typical approach | What Omni Workspace does | Measured here |
|---|---|---|---|
| 1 | one DOM tree per window, always | visible windows only; one cached canvas below 30% zoom | 500 windows at fit-all: 1 DOM window, 55.5 fps desktop, 60.4 fps phone (was < 2 fps) |
| 2 | dot grid from CSS gradients | one pre-drawn bitmap tile, moved on the GPU | WebKit empty-board pan 1.3 → 6.7 fps (software compositor) |
| 3 | decoration animates all the time | decoration pauses while the person works | iPad idle board 4 fps before; blank-board ceiling reachable again |
| 4 | store raw rows | store rules plus exceptions, verified lossless | 3,191,170 B CSV → 280,272 B rules, 11.4× |
| 5 | read state from the last render | synchronous store | stale-state bug in back-to-back commands fixed; worst command 31.9 ms desktop |
| 6 | one large bundle | each app a lazy chunk; editions skip whole features | entry 140.3 KB gzip of 342.8 KB; lite downloads no AI or data chunks |
| 7 | materialize every row | a virtual column computes only visible values | 10<sup>12</sup> rows: build and show in 61 ms desktop |
| 8 | scan or sort all rows per statistic | closed forms per segment, O(segments) | median of 57,600 rows in 7 ms desktop |
| 9 | moving-average cursor, timer-only dwell | on-device tracking, rolling AP rule, 1-euro filter, still-only dwell | hand engine 0.04 ms per frame desktop (see note) |
| 10 | network only | service worker caches the shell | offline launch after one visit |
| 11 | front end and API on separate hosts | one Render service, same origin | no CORS preflight, no API address to configure |

### 1. One DOM tree per window vs the LOD cached canvas

**Typical.** Each window or card on a board is its own tree of DOM elements (title bar, borders, text, icons), and all of them stay mounted. Panning or zooming makes the browser re-rasterise every one. Cost grows with the number of windows, not with what is visible.

**Here.**
- The `OmniGrid` spatial index returns only the windows that intersect the view (plus a margin), so at 100% only those are mounted ([Board.jsx](../apps/web/src/board/Board.jsx)).
- Below 30% zoom, windows become tiles on one canvas. When the tiles fit in one bitmap, it is drawn once per layout and zoom, and a pan only changes a CSS `translate3d`, which the compositor (the browser stage that moves finished layers) handles without repainting. Icons are rendered once per size and stamped with `drawImage`, because text drawing is the slow part. The canvas runs at pixel ratio 1, a quarter of the pixels on a 2× screen.
- A window that slides into view during a swipe first shows its frame, and mounts its app at the next idle moment (`requestIdleCallback`, 250 ms timeout) ([Window.jsx](../apps/web/src/board/Window.jsx)).
- A window's app body is memoized, so it re-renders only when its own window changes, not on every pan or zoom.

**Measured.** With 500 windows at fit-all (zoom 0.12): 500 tiles on the canvas, 1 DOM window mounted, swipe at 55.5 fps desktop and 60.4 fps on the phone. At 100%, 26 of 500 windows are mounted on desktop. Before the canvas, fit-all with 500 windows painted at under 2 fps on desktop.

### 2. CSS gradient dot grids vs the bitmap dot tile

**Typical.** A dotted background is built from CSS `radial-gradient` layers. That is easy to write, but some engines (WebKit in these runs) re-evaluate hundreds of gradient dots on every frame the board moves.

**Here.** `dotTile()` draws one period of the grid (4 × 4 minor dots and a major dot) into a small canvas at 2× for sharpness, caches its data URL per size and theme, and lets the browser repeat it. The grid layer is shifted by less than one period with `translate3d`, so a pan moves a layer on the GPU instead of repainting it.

**Measured.** Empty-board pan on the iPad engine: 1.3 → 6.7 fps in a diagnostic probe. WebKit on Windows composites in software, so read this as a relative gain, not an iPad frame rate.

### 3. Always-animating decor vs "yield to the user"

**Typical.** Backgrounds, glows and particles animate at 60 frames a second whether or not the person is working, competing with the work for every frame.

**Here.** [busy.js](../apps/web/src/lib/busy.js) adds a `busy` class to the page on wheel, pointer-down, touch-move, key-down, mouse drags and any camera move, and removes it 1.2 s after the last input. While busy, the starfield holds still and the orb's CSS animations pause. The starfield ([Starfield.jsx](../apps/web/src/shell/Starfield.jsx)) is also cheap when it does run: the backdrop gradient is static CSS, stars are drawn at pixel ratio 1, the drift runs at 30 fps (20 on touch screens), it stops when the tab is hidden, and reduced-motion users get a still frame. The orb's glow animates opacity, not `filter`.

**Measured.** Before this change the iPad idle board ran at 4 fps (a full-screen gradient repainted 60 times a second at 2× pixel ratio, and an animated glow `filter`). After it, the blank-board ceiling was reachable again. On desktop the idle board with decoration runs at 60 fps, and the empty board while panning at 58.6 fps.

### 4. Storing raw rows vs rules plus exceptions

**Typical.** A spreadsheet or data app keeps every cell: as text, as typed arrays, or as a columnar format with general-purpose compression. Each statistic then reads the values.

**Here.** Each column is scanned once and stored as rules (arithmetic, geometric and harmonic progressions, polynomials, repeating cycles, and nested repeats) plus **exceptions**: the positions where the real value differs from its rule. Stretches with no rule are kept as literal RAW blocks, so noisy data is stored honestly rather than forced into a rule. Every table encode is decoded again during encoding, and must give back the same cells.

**Measured.** The 57,600-row sales demo: 3,191,170 bytes of CSV become 280,272 bytes of rules, 11.4× smaller, lossless. Encoding and opening it took 2,510 ms on desktop, in a worker. The demo includes a deliberately noisy temperature column ([demo.js](../apps/web/src/data/demo.js)), so the ratio is not inflated by perfect data.

### 5. Per-render state reads vs the synchronous store

**Typical.** In many React apps, handlers read state captured at the last render. Two commands run back to back can then see stale state: the second one does not see what the first one did.

**Here.** `createStore` in [store.jsx](../apps/web/src/state/store.jsx) applies each action immediately and notifies subscribers; React reads it through `useSyncExternalStore`. The executor, the twin and the AI read `getState()`, which is always current.

**Measured.** This fixed a real bug found in the WebKit runs (back-to-back commands saw stale state). Command latency, typed text to executed result, is at most 31.9 ms on desktop and 162 ms on the phone (budget: 250 ms × the CPU factor).

### 6. Lazy app chunks per edition

**Typical.** The whole app ships as one or a few large bundles, so the first screen waits for code it does not need yet.

**Here.** Each app window is a `React.lazy` chunk ([registry.js](../apps/web/src/apps/registry.js)). The hands controller and MediaPipe load only when the camera is switched on ([App.jsx](../apps/web/src/App.jsx)). The twin loads the AI code only when a job actually needs AI ([TwinRunner.jsx](../apps/web/src/twin/TwinRunner.jsx)). An edition that does not offer an app never requests its chunk.

**Measured.** Entry JavaScript is 140.3 KB gzip out of 342.8 KB in 26 chunks (server edition; budget < 200 KB). The lite build's files are the same total size on disk; the saving is in what it fetches, and the e2e test "lite: no AI or data-engine chunks are downloaded" asserts that. First contentful paint is 200 ms on desktop and 612 ms on the phone.

### 7. A virtual 10<sup>12</sup>-row column computing only visible values

**Typical.** A grid either holds every row in memory or pages rows in from a server. Neither works for a trillion rows, and native scroll areas cannot be that tall.

**Here.** `virtualColumn("AP 5 3 1e12")` is one rule ([virtual.js](../packages/multiomni/src/virtual.js)). The sheet ([SheetApp.jsx](../apps/web/src/apps/SheetApp.jsx)) keeps only the index of the first visible row, decodes `window(first, last)` for the rows on screen, and draws its own scrollbar whose thumb position is `first / maxFirst`, so any row is reachable. The chart ([ChartApp.jsx](../apps/web/src/apps/ChartApp.jsx)) splits the visible range into about one bucket per two pixels and asks each bucket for its mean, minimum and maximum in closed form (`sampleBuckets`).

**Measured.** Building and showing a 10<sup>12</sup>-row column: 61 ms desktop, 465 ms phone. Sheet scroll: 45.1 fps desktop.

### 8. Closed-form statistics: O(segments) instead of O(n)

**Typical.** A sum or mean reads every value, O(n). A median or percentile sorts or selects, O(n log n) or O(n).

**Here.** A sum of any power over any row range is a few closed-form steps: the partial first segment, a precomputed running total over whole segments, and the partial last segment. Variance comes from the power-1 and power-2 sums. Counting values below a threshold bisects each segment's sorted runs, and the median is found by a pivot search over those counts, without sorting the values. The work grows with the number of segments K, not the number of rows N. Details: [multi-omnidimensional.md](multi-omnidimensional.md#multiomni-many-rules-plus-exceptions).

**Measured** on the 57,600-row demo, desktop: sum 14.9 ms, median 7 ms, p90 7.1 ms, group by region 28.2 ms, correlation 13.7 ms. Each time runs from the typed command text to the executed result.

### 9. Hand tracking on the device, with a rolling rule

**Typical.** Air-gesture interfaces often smooth the cursor with a moving average (which trails the hand by about half its window), press on a dwell timer that also fires while the hand is just passing over a button, and sometimes send video to a server.

**Here.**
- MediaPipe runs in the browser. Only landmarks reach the engine, and no frames leave the device.
- `MotionCursor` fits a straight line in time to the last 5 to 10 positions with `RollingRule` ([rolling.js](../packages/multiomni/src/rolling.js)). It keeps five running sums and updates them in O(1) per frame: add the new sample's terms, subtract the oldest one's. The line's value at the newest time is the position estimate, which has no lag for steady motion. Its slope is the speed. The spread of the samples around it is the tremor.
- A 1-euro filter (a low-pass filter whose cutoff rises with speed: smooth when slow, responsive when fast) then smooths the estimate. The `ComfortModel` lowers its cutoff further for a shaky hand.
- While the hand is still, a dead band of `deadZone + 2σ` pixels (σ is the measured tremor) holds the cursor in place, then follows like a rubber band once the hand moves past it.
- Dwell presses run only while the measured speed is below the level's `steadyPx` and the hand is in an aiming pose, so travelling across controls never presses them. The pinch ratio is the median of the last 3 frames (`RollingMoments`). A pinch is anchored where the cursor was 80 to 150 ms earlier, because closing the fingers drags the fingertip.

**Measured.** The hand engine costs 0.04 ms per camera frame on desktop and 2.47 ms on the phone, against a 33 ms camera frame (budget 8 ms × the CPU factor). **Note:** these numbers were measured on 2026-12-22, before `RollingRule` and `MotionCursor` were added (the perf result file is older than [rolling.js](../packages/multiomni/src/rolling.js)). The rule adds a constant amount of work per frame, but it has not yet been measured in the performance suite.

### 10. The service worker

**Typical.** A web app needs the network to start, every time.

**Here.** After one visit, [sw.js](../apps/web/public/sw.js) serves the app shell offline. Navigations try the network first, so a new deploy is picked up at once. Hashed assets are served from the cache first; their names change when their content does, so they are never stale. Nothing private or remote is cached: API calls, AI providers, MCP servers and the hand-model CDN are all excluded.

### 11. A single Render service with the same origin

**Typical.** The front end is on a static host and the API on another host. The browser then sends CORS preflight requests, and every build needs the API's address.

**Here.** On Render one Node service serves both ([server.js](../apps/api/src/server.js), [app.js](../apps/api/src/app.js)). The build sets `VITE_API_URL=same-origin`, so the app calls `/api` on its own host: no CORS, and nothing to configure. Cache headers are set per file type: hashed assets for a year, `index.html` and `sw.js` revalidated on every load. GitHub Pages and Netlify still work, calling the Render API through an allowlist of origins (`CORS_ORIGIN`, with one-label wildcards such as `https://*.netlify.app`).

---

## Limits

These are the known limits of the code and of the measurements.

- **No GPU compositing for WebKit in the tests.** Playwright's WebKit on Windows composites in software. The iPhone and iPad frame rates (for example 5.7 fps for a 100% swipe on the iPhone emulation) are regression checks against that engine's own reference pan, not frame rates of a real iPhone or iPad. True on-device numbers need Safari Web Inspector on a device.
- **Emulation is not a device.** Thermal throttling, real camera and microphone pipelines, and real GPUs are not exercised. Hands are tested with synthetic landmark frames and voice with text. The 4× CPU slowdown approximates a mid-range Android phone.
- **The hand-engine cost predates the rolling rule.** See section 9 above.
- **The free Render disk is temporary.** Cloud saves are JSON files in `DATA_DIR`, which the free plan clears on each deploy or restart. Lasting saves need a paid plan with a disk ([render.yaml](../render.yaml)). The free service also sleeps after 15 idle minutes, and the first request can then take up to a minute; the app pings it early to hide some of that.
- **The rate limit is per instance.** It is an in-memory fixed window per client IP (240 requests a minute by default), suitable for one instance only.
- **Speech needs browser support.** Voice uses the Web Speech API (the device recognizer in the phone apps). Where neither is there, the microphone switch is disabled; the palette, mouse, touch and hands still work. Some browsers ask for a click before opening the microphone.
- **The phone apps are built in CI only.** No automated test runs inside the native apps, and the native speech recognizer has no automated test. The tests cover the same build in the same engines (Chromium for Android, WebKit for iOS); a real-device check is still needed.
- **Lifetime links have a size limit and cannot be withdrawn.** Very large boards do not fit (above 100,000 characters the cloud link or a `.omniws` file is offered). Anyone who has a lifetime link can open that copy of the board for good.
- **Microphone snaps are tested only in Chromium.** The end-to-end tests feed generated sound through Chromium's fake microphone; WebKit has no such input, so on Safari only the camera snap is tested.
- **Hands need the model download.** The MediaPipe runtime and hand model are fetched from public CDNs when the camera is switched on, and the service worker does not cache them.
- **Rules only help structured data.** Random or noisy columns stay as RAW blocks with little or no compression, and their statistics cost O(n) inside those blocks. The engine's own list of such cases is in [multi-omnidimensional.md](multi-omnidimensional.md#where-ordinary-structures-win).
- **Some answers are estimates.** Harmonic sums beyond 2,048 terms, float display paths and the rolling rule use floating point. The exact-versus-estimate table is in [multi-omnidimensional.md](multi-omnidimensional.md#exact-or-estimate-the-guarantees-table).
- **Export and storage caps.** A dataset exports at most 100,000 rows to .xlsx. A cloud workspace may hold at most 4 MB of rules.
- **MCP servers must allow the page's origin,** or be reached through the relay (server edition only).

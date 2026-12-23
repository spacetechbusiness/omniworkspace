# Omni Workspace: Software Requirements Specification (SRS)

| Item | Value |
|---|---|
| Product | Omni Workspace 1.0 |
| Document | Software Requirements Specification, structured after ISO/IEC/IEEE 29148 (and IEEE 830) |
| Readers | Engineers, architects, QA |
| Companion documents | `PRD.md` (`PR-<AREA>-nn`), `FRD.md` (`FR-<AREA>-nn`, inputs, processing, outputs, rules, acceptance), `quality-performance.md` (measured numbers), `testing.md` (how to run the tests) |
| Requirement IDs | `SRS-F-nn` (functional), `SRS-NF-nn` (non-functional) |
| Basis | The code in this repository, including the working tree on 2026-12-23 (AR studio, input switches, rolling motion rules, Templates, Kaggle, stack view, lifetime share links and QR codes, camera and microphone finger snaps, the Android and iPhone/iPad apps). |

## 1. Introduction

### 1.1 Purpose

This SRS specifies the software requirements of Omni Workspace: what each component shall do, the interfaces it shall offer and use, the qualities it shall have, and the data it shall keep. Section 7 traces every requirement to the functional requirements in `FRD.md` and to the automated tests that verify them.

### 1.2 Scope

Omni Workspace is a browser application in which the user works on an infinite board of application windows (documents, sheets, slides, calendar, tasks, notes, whiteboard, data analysis, AI agents, a digital twin, a photo-to-3D studio, business templates, Kaggle). It is controlled by camera hand gestures, voice, keyboard and pointer/touch, with a strict division of labour between the channels. Data is stored as compact closed-form "rules" (multi-omni segments). A board can be shared as a lifetime link that carries the board itself. An optional Node.js REST service adds cloud save and cloud share links, server-side rules services and pass-through relays for AI providers, MCP servers and Kaggle. The same web build also ships as Android and iPhone/iPad apps (Capacitor).

The software consists of:

| Component | Path | Role |
|---|---|---|
| Web app | `apps/web` | React 19 single-page app built with Vite 7; three editions; installable PWA |
| API service | `apps/api` | Express 5 REST service; optionally serves the built web app |
| Rules engine | `packages/multiomni` | Segment families (AP, GP, HP, CYC, POLY, NEST), number/table/stroke codecs, virtual columns, spatial grid, layouts, rolling rules |
| Hands and voice | `packages/hands-voice` | Gesture engine, comfort model, command parser, snap detector, wellbeing helpers |
| Office writers | `packages/office-writers` | Dependency-free .docx, .xlsx, .pptx, .ics writers and a STORED zip |
| Phone apps | `apps/mobile`, `scripts/mobile-native.mjs`, `scripts/mobile-icons.mjs`, `.github/workflows/mobile.yml` | Capacitor 9.2.1 shell for Android and iOS/iPadOS around the `mobile` web build; native projects generated in CI (SRS-F-40) |

Out of scope: any server-side AI processing, running Python or notebooks in the workspace (Kaggle runs pushed notebooks), user accounts, app-store submission.

### 1.3 Definitions, acronyms and abbreviations

| Term | Meaning |
|---|---|
| Board | The infinite canvas. Positions are in world units; the camera `{x, y, zoom}` maps them to screen px. |
| Window | An app instance on the board: `{id, kind, title, x, y, w, h, z, props, min, boxed?, max?}`. |
| Rules | A compact closed-form description of a sequence (segments of arithmetic, geometric, harmonic, cyclic, polynomial or nested progressions plus exceptions) from which values, sums and statistics are computed without the raw data. |
| Dataset | A table kept as a rule table (or a virtual spec), with column names and kinds. |
| Virtual column | A column defined only by a rule spec (for example `AP 5 3 1e12`), of any length up to the largest safe integer. |
| Channel | The source of an intent: `hands`, `voice`, `keyboard` (palette, Assistant, AI tool, twin), or a shared control. |
| Intent | The parsed meaning of a command (`{intent, …fields, text, confidence}`). |
| Air touch | Pressing an on-screen control with the hand cursor by dwell, pinch or push. |
| Dwell | Holding the hand still over a control for the hold time. |
| Pinch ratio | Thumb-index tip distance divided by hand span (wrist to middle knuckle). |
| Sensitivity | One of low, medium, high: a set of hand-engine parameters (FRD FR-HANDS-11). |
| Comfort model | The hidden ergonomic adaptation of input zone, dwell and tolerance (FR-HANDS-15). |
| Lattice box | A window that folds other windows into itself (locked) and lays them out on a lattice (unlocked). |
| Twin | The user's digital twin: a background worker plus a holographic avatar. |
| BYOK | Bring your own key: the user's own AI provider key, kept in the browser. |
| MCP | Model Context Protocol; here its Streamable HTTP transport. |
| Relay | The API's pass-through proxy for AI providers and MCP servers. |
| .omniws | The portable workspace file (JSON, format `omniws`, version 1). |
| Edition | Build-time product variant: server, client, lite. |
| PWA | Progressive web app (manifest plus service worker). |
| LOD | Level of detail (tile rendering of the board below zoom 0.3). |
| FCP, DCL | First contentful paint, DOMContentLoaded. |
| SSRF | Server-side request forgery. |
| glTF / GLB | Khronos 3D transmission format; GLB is its binary container. |

### 1.4 References

- ISO/IEC/IEEE 29148:2018, Systems and software engineering: Life cycle processes: Requirements engineering.
- IEEE 830-1998, Recommended Practice for Software Requirements Specifications.
- RFC 5545 (iCalendar), ECMA-376 / ISO/IEC 29500 (Office Open XML), glTF 2.0 (Khronos), Model Context Protocol specification 2025-06-18, Web Speech API, Media Capture and Streams, WebXR Device API, Web App Manifest, Service Workers.
- MediaPipe Tasks Vision hand landmarker 1.5.0.
- Repository documents: `PRD.md`, `FRD.md`, `quality-performance.md`, `testing.md`, `test-results.md`.

### 1.5 Overview

Section 2 describes the product context. Section 3 specifies the external interfaces. Section 4 states the functional requirements and section 5 the non-functional ones. Section 6 specifies the data. Section 7 is the traceability matrix. Section 8 lists open issues.

---

## 2. Overall description

### 2.1 Product perspective

Omni Workspace is a self-contained product. The web app runs entirely in the browser; every feature except cloud save, cloud share links and the relays works without the API service (lifetime share links need no server). When present, the API service is stateless apart from its workspace store.

```
 Browser (one tab)                                                   Optional services
 +---------------------------------------------------------------+
 | Shell: launch bay, top bar, orb/dock, rail, palette, toasts   |
 | Board: camera, windows, LOD tiles, minimap                    |
 | Apps (lazy chunks): docs, sheets, slides, calendar, tasks,... |
 | Input: HandsController (MediaPipe, camera)                    |---> MediaPipe CDN (WASM + model)
 |        VoiceController (Web Speech, or the device recognizer) |---> browser / phone speech service
 |        SnapController (Web Audio)                             |
 | Command pipeline: parse -> edition gate -> channel -> execute |
 | State store (React reducer) -> localStorage                   |
 | AI: providers, agent loop, tools, MCP client                  |---> AI providers / MCP servers
 | Kaggle client, Templates, Share (#w= links, QR)               |---> Kaggle API
 | Twin runner, AR studio (WebGL, WebXR)                         |        (direct, or via relay)
 +---------------------------------------------------------------+
   (in the phone apps the same page runs inside a Capacitor WebView)
                  | HTTPS (fetch)
                  v
 API service (Node 22, Express 5): /api/health, rules services, workspaces store (DATA_DIR),
 AI relay, MCP relay, Kaggle relay; optionally serves the built web app at /
```

Deployments (all automated by `scripts/build-web.mjs` and CI):

| Target | Web app | API | Notes |
|---|---|---|---|
| Render | served by the API at `/` | same origin `/api` | one service; free plan sleeps after 15 idle minutes; disk is ephemeral |
| Netlify | static (`apps/web/dist-netlify`) | Render API | SPA redirect, security headers in `netlify.toml` |
| GitHub Pages | static, base `/omniworkspace/` | Render API | `404.html` copy of `index.html`, `.nojekyll`; the public site that phone-app share links point at |
| Android and iPhone/iPad apps | packaged (`apps/web/dist-mobile`, `npm run build:mobile`) | Render API | Capacitor; pages served from `https://localhost`; built by `.github/workflows/mobile.yml` |
| Local | Vite dev server or `npm start` | `localhost:8787` | `WEB_DIR=none` for API only |

### 2.2 Product functions

- An infinite, virtualised board of windows with layouts, undo/redo, lattice boxes, themes and wellbeing cues; a stack view that shows the same apps in one vertical column by category; voice clean-up commands.
- Four input channels with a strict ownership rule: hands move space, voice gives meaning, keyboard can do everything.
- Camera hand gestures: cursor, poses, pinch, five pinch modes, air touch by dwell/pinch/push, two-hand stretch, signs, three sensitivity levels and hidden ergonomic adaptation.
- Voice: push-to-talk and always-on recognition with automatic restart; an offline rule-based command language.
- Finger snaps seen by the camera or heard by the microphone.
- Office apps with real .docx, .xlsx, .pptx, .ics, .txt and PNG exports built in the browser; a library of business-analysis and product templates and AI-designed flow diagrams on the whiteboard.
- Calendar with recurring meetings as single rules, free-slot search, conflicts; tasks with priority and due dates.
- A data engine storing datasets as rules, with closed-form statistics, analysis, virtual trillion-row columns and charts.
- BYOK AI agents (Claude, OpenAI, Grok, Gemini) with workspace tools, custom components (with a purpose, intent and outcome brief) and MCP servers.
- Kaggle from the workspace: notebooks written as cells and pushed to run on Kaggle, competitions, datasets, models and benchmarks, with the user's own Kaggle token.
- A digital twin that works through assigned tasks while the user is away, with approval modes.
- An AR studio that turns a photo into a closed 3D element, stored as depth rules and exported as .glb.
- Local autosave, .omniws export/import, lifetime share links with QR codes, cloud save and cloud share links.
- Three editions and four build targets; installable on phones and tablets, and as Android and iPhone/iPad apps.

### 2.3 User classes and characteristics

| Class | Characteristics | Main channels |
|---|---|---|
| Knowledge worker | Daily office use; may stand or sit away from the keyboard | Voice, hands, mouse |
| Data analyst | Large CSV files; needs exact answers | Voice, keyboard, Sheets |
| Presenter / facilitator | Stands at a large screen | Hands, voice |
| Mobile user | Phone or tablet, touch only | Touch, voice |
| User with limited motor control | Tremor, fatigue, or no use of hands | Low sensitivity, voice, keyboard |
| Keyboard-only user | Screen reader or no camera/microphone | Keyboard palette |
| Administrator / operator | Deploys and runs the API service | Environment variables, health endpoint |
| AI power user | Own provider keys and MCP servers | AI Studio |

### 2.4 Operating environment

| Item | Requirement |
|---|---|
| Browsers | Current Chromium-based browsers and Safari/WebKit (desktop, iPhone, iPad), as covered by the Playwright projects `web`, `lite`, `phone` (Pixel 7 profile), `iphone` (iPhone 15, WebKit) and `ipad` (iPad Pro 11, WebKit). Other browsers are not in the automated matrix. |
| Phone apps | Android (system WebView) and iOS/iPadOS (WKWebView) through Capacitor 9.2.1; the same engines as the `phone`, `iphone` and `ipad` projects. Built in CI only. |
| Optional browser capabilities | `getUserMedia` (camera hands, twin photo, AR studio camera, snap), Web Speech recognition (voice), speech synthesis (twin summary), Web Workers (CSV encode), WebGL 1 or 2 (AR studio viewer), WebXR `immersive-ar` (AR studio "In my room"), Clipboard and `navigator.share` (share links), `CompressionStream` / `DecompressionStream` (compressed lifetime links), service workers (offline shell). Each feature degrades as stated in SRS-NF-23 when its capability is missing. |
| Hardware | Front camera for hands (640 x 480 is enough); microphone for voice and snaps; touch screen optional. |
| Server runtime | Node.js 20 or newer (22 in `.nvmrc` and on Render); npm workspaces. |
| Network | Needed for the first load, the hand model download, speech recognition (browser dependent), AI, MCP, Kaggle, cloud save and cloud share. Opening a lifetime link needs only the app itself. |

### 2.5 Design and implementation constraints

| ID | Constraint |
|---|---|
| C-1 | JavaScript only (ES modules) for every component, build script and test. No Python anywhere in the product, its build or its tests. (The multiomni package includes a "python-compatible scan" mode that reproduces a reference algorithm's output in JavaScript; it is not Python code. The Kaggle starter notebooks hold Python source as text that Kaggle runs when the user pushes a notebook; the workspace never runs it.) |
| C-2 | Office files, zip, iCalendar and glTF are written by in-repository code without third-party format libraries. QR codes use `uqr` (MIT, no dependencies). |
| C-3 | Camera frames are processed in the page; no image leaves the device for hand tracking. |
| C-4 | AI keys, MCP tokens and the Kaggle token never enter any saved or exported workspace document or share link. |
| C-5 | Datasets are stored and transmitted as rules, never as raw cells. |
| C-6 | The visual design is an original starship-bridge look. |
| C-7 | The web bundle is split so that each edition downloads only the code for its features. |
| C-8 | The API's free hosting plan has an ephemeral disk and sleeps when idle; the app must tolerate both (warm-up call, local save first). |

### 2.6 Assumptions and dependencies

- The MediaPipe WASM files (jsDelivr CDN) and hand model (Google storage) remain available at their versioned URLs.
- The browser's speech recognition service is available where the API exists; some browsers send audio to a vendor service, which is outside this product's control.
- AI providers keep their documented endpoints; CORS behaviour of each provider determines whether the relay is needed.
- MCP servers implement the Streamable HTTP transport.
- Users supply their own AI keys.

### 2.7 Status conventions

Requirements marked **(provisional)** would describe features in development. None is marked at present: the AR studio and the Android and iPhone/iPad apps, earlier provisional, are implemented. The phone apps are built by CI only; their on-device checks are not yet recorded (section 8).

---

## 3. External interface requirements

### 3.1 User interfaces

| UI element | Description | FRD |
|---|---|---|
| Launch bay | Brand, pacer ring, PUNCH IT, hint, Camera/Microphone switches, sensitivity radiogroup, snap option ("Hear finger snaps too (mic) · the camera always sees them"), edition chip, original-design footer | FR-BOARD-11, FR-INPUT-03, FR-INPUT-07 |
| Top bar | Edition chip, comms line, hold-to-talk microphone, always-on toggle (infinity), camera toggle (hand), snap toggle, palette, menu (input switches, Board / Stack view, theme, save, export/import .omniws, share, API URL in the server edition, help); in stack view only voice, camera and the menu stay in the bar | FR-INPUT-03, FR-SYNC, FR-BOARD-17 |
| Board | Dot grid, windows, tile canvas below zoom 0.3, zoom controls, minimap (hidden at 720 px or less), tray, board meta line | FR-BOARD-01, -08, -09 |
| Stack view | One vertical column of full-width apps by category (Office, Create, Data, AI, Help), category tabs, app chips, scroll snapping | FR-BOARD-17 |
| Share dialog | Lifetime / Cloud tabs, QR code (SVG), link field, Copy link, Share… (where the device has a share sheet), Download QR (1,024 px PNG), validity note | FR-SYNC-05, FR-SYNC-08 |
| Window | Title bar (drag, double-click maximize), minimize, maximize/restore, full screen, close (deliberate), resize corner | FR-BOARD-03, -04 |
| Orb and dock | Window count; app groups; locked tiles; Fold all / Restore N | FR-BOARD-10, FR-EDITION-03 |
| Hand rail | Mode buttons and space actions (camera on only) | FR-HANDS-16 |
| Hand cursors | One per hand: pose, pinch, dwell ring, depth scale; `aria-hidden` | FR-HANDS-02 |
| Camera preview | Mirrored, "stays on this device", hidden on narrow screens | FR-HANDS-01 |
| Command palette | Text field, up to 9 suggestions | FR-INPUT-04 |
| Toasts | Up to 4, polite live region | FR-BOARD-15 |
| Apps | Docs, Sheets, Slides, Calendar, Tasks, Notepad, Whiteboard, Sticky, Lattice box, Chart, Analysis, Import, AI chat, AI Studio, Digital twin, AR studio, Templates, Kaggle, Assistant | FRD sections 6 to 11 |

### 3.2 Hardware interfaces

| Device | Use | Constraints | Requirement |
|---|---|---|---|
| Front camera | Hand tracking, including camera finger snaps | `facingMode: user`, ideal 640 x 480, video only; only while the Camera switch is on | SRS-F-11, SRS-F-10 |
| Front camera | Twin photo and twin AR view | only while the twin camera is open | SRS-F-33 |
| Rear camera | AR studio photo and passthrough AR | `facingMode: environment`, ideal 1280 x 720; only while capture or AR mode is on | SRS-F-35 |
| Microphone | Speech recognition | through the browser's recogniser, or the device recognizer in the phone apps; only while push-to-talk is held or always-on is on | SRS-F-18, SRS-F-19 |
| Microphone | Finger snap | raw audio with echo cancellation, noise suppression and AGC off, analysed in the page; only while the snap option is on | SRS-F-10 |
| Touch screen | Pan, pinch zoom, taps | Pointer Events | SRS-F-09 |
| GPU | MediaPipe GPU delegate (CPU fallback); WebGL viewer | | SRS-F-11, SRS-F-35 |
| AR-capable device | WebXR immersive AR with hit test | only where `immersive-ar` is supported | SRS-F-35 |

### 3.3 Software interfaces

#### 3.3.1 Browser APIs

| API | Used for | Absent behaviour |
|---|---|---|
| Media Capture (`getUserMedia`) | camera hands, twin, AR studio, snap | camera switch disabled; toasts on failure; mouse/touch/voice/keyboard keep working |
| Web Speech `SpeechRecognition` / `webkitSpeechRecognition` (in the phone apps: `NativeSpeech`, 3.3.8) | voice | microphone switch disabled, "speech not supported in this browser" |
| `speechSynthesis` | twin welcome-back summary | summary shown as a toast only |
| Web Audio (`AudioContext`, `AnalyserNode`) | snap detector | snap unavailable toast |
| Web Workers | CSV encode | encode runs inline |
| `requestIdleCallback` | deferred window mount | 60 ms timeout instead |
| Canvas 2D | tiles, charts, whiteboard, hologram, AR image preparation | none (required) |
| WebGL 2 / WebGL 1 | AR studio viewer | message; build and export still work |
| WebXR | AR studio "In my room" | button hidden |
| `localStorage`, `sessionStorage` | workspace, keys, avatar, board kept before a shared link, own templates | in-memory session only; a shared link still opens without the backup |
| Service Worker, Web App Manifest | offline shell, install (not registered inside the phone apps) | online-only, not installable |
| Clipboard | share links | the link is shown in the share dialog's field, selected for copying |
| `navigator.share` | share sheet for a link | "Share…" button hidden |
| `CompressionStream` / `DecompressionStream` (`deflate-raw`) | compressed lifetime links (`#w=z`) | making: uncompressed `#w=j` links; opening a `#w=z` link: "This browser cannot open compressed links; update it." |
| Pointer Events, WheelEvent, KeyboardEvent | all pointer and keyboard input; synthetic pen pointer events (`pointerId` 7301) and wheel events from the hand controller | none (required) |
| Window CustomEvents | internal bus (3.3.6) | none |

#### 3.3.2 MediaPipe Tasks Vision

| Item | Value |
|---|---|
| Package | `@mediapipe/tasks-vision` 1.5.0, loaded on demand in its own chunk |
| WASM base | `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm` |
| Model | `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task` |
| Options | `runningMode: VIDEO`, `numHands: 2`, delegate GPU then CPU |
| Output used | 21 normalised landmarks and handedness per hand, per video frame |

#### 3.3.3 Web Speech

Continuous recognition with interim results, language `navigator.language` (default en-US). Finals are commands; interims are shown. Error codes handled: `not-allowed`, `service-not-allowed` (permission), others retried (SRS-F-19). `recognizer()` (`apps/web/src/input/speech.js`) picks the Web Speech constructor in browsers and `NativeSpeech` inside the phone apps (3.3.8); the voice controller, top bar and input switches use it.

#### 3.3.4 AI provider APIs

| Provider | Endpoint (direct) | Auth header | Request shape | Relay path |
|---|---|---|---|---|
| Claude (Anthropic) | `https://api.anthropic.com` via the official SDK (browser mode) | `x-api-key` | Messages API; `max_tokens` 16,000; `output_config.effort` for models that accept it; server-side refusal fallback beta for the listed models; 2 retries | `/api/ai/relay/anthropic/…` |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `Authorization: Bearer` | Chat Completions, function tools, `max_completion_tokens` 8,000 | `/api/ai/relay/openai/…` |
| Grok (xAI) | `https://api.x.ai/v1/chat/completions` | `Authorization: Bearer` | as OpenAI | `/api/ai/relay/grok/…` |
| Gemini (Google) | `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | `x-goog-api-key` | generateContent, function declarations with a schema subset | `/api/ai/relay/gemini/…` |

Model lists are fetched from each provider's models endpoint on request.

#### 3.3.5 MCP servers

| Item | Value |
|---|---|
| Transport | Streamable HTTP: JSON-RPC 2.0 over POST; replies as JSON or an SSE stream |
| Protocol version | `2025-06-18` |
| Client info | `omni-workspace` |
| Methods | `initialize`, `notifications/initialized`, `tools/list` (cursor paging, at most 500 tools), `tools/call` |
| Headers sent | `Content-Type: application/json`, `Accept: application/json, text/event-stream`, `Authorization: Bearer <token>` if set, `mcp-session-id` once received, `mcp-protocol-version` after initialise |
| Tool naming | `mcp_<server name, max 16>_<tool>`, max 64 characters; mutating unless `readOnlyHint` |
| Relay | `/api/mcp/relay?url=<encoded MCP URL>` |

#### 3.3.6 Internal event bus (window CustomEvents)

`omni:voice-start`, `omni:voice-stop`, `omni:voice-state`, `omni:voice-interim`, `omni:hand-frame`, `omni:intent`, `omni:warp`, `omni:importws`, `omni:twin-approve`, `omni:twin-run`, `omni:presence`, `omni:undo`, `omni:ar3d`, `omni:share` (opens the share dialog with `{lifetime, cloud, mode, tooLong, getCloud}`).

Test hooks: `window.__omni` (`run`, `say`, `snap`, `state`, `dispatch`, `presence`, `edition`, `executor`) and `window.__omniHands` (synthetic hand frames). URL flags: `?fresh` (ignore saved workspace), `?nosw` (no service worker), `?fakehands` (synthetic hands instead of the camera), `?ws=<id>` (open a shared cloud workspace). URL fragment: `#w=z…` / `#w=j…` (a lifetime link: the board itself, compressed or not; never sent to a server; removed from the address bar once opened).

#### 3.3.7 Kaggle API

| Item | Value |
|---|---|
| Endpoint | `POST https://api.kaggle.com/v1/<service>/<Method>` with a camelCase JSON body (the API the official kaggle CLI uses) |
| Auth | `Authorization: Bearer <Kaggle API token>`, or `Basic` with a legacy username and key |
| Services used | competitions (list, get, data files, leaderboard, submissions, start submission upload, create submission), datasets (list, files, create), blobs (start upload), kernels (list, save, session status, output, get), models (list, get, create), benchmarks (models, leaderboard, tasks) |
| Uploads | `PUT` of the file bytes to the signed upload URL returned by the start-upload call |
| Relay (server edition) | `/api/kaggle/relay/<service>/<Method>` and `/api/kaggle/relay/upload?url=<signed URL>` (3.4.2) |
| Notebook formats | `.ipynb` (nbformat 4) and `.py` (percent cells), written and read in the browser |

#### 3.3.8 Phone app shell (Capacitor)

| Item | Value |
|---|---|
| Shell | Capacitor 9.2.1 (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`), app id `com.andrometocs.omniworkspace`, `webDir` `../web/dist-mobile`, Android scheme `https`, host `localhost`, background `#04060f` |
| Native detection | `window.Capacitor.isNativePlatform()`: skips the service worker, picks `NativeSpeech`, makes share links point at `https://spacetechbusiness.github.io/omniworkspace/` (or `VITE_PUBLIC_URL`) |
| Speech | `@capacitor-community/speech-recognition` 9 behind the Web Speech surface (`lang`, `interimResults`, `continuous`, `start`, `stop`, `abort`, `onstart`, `onresult`, `onend`, `onerror`); partial results; a phrase is final when the recognizer stops or the words are unchanged for 1.1 s; permission checked and requested on start |
| Native permissions | Android: `INTERNET`, `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, optional camera and microphone features, `RecognitionService` query; iOS: camera, microphone and speech-recognition usage strings (`scripts/mobile-native.mjs`) |
| API | the Render API; its `CORS_ORIGIN` includes `https://localhost` and `capacitor://localhost` |

### 3.4 Communications interfaces

#### 3.4.1 REST API

All bodies are JSON unless stated; request bodies (JSON or text) are limited to 12 MB. Errors are `{error: <message>}`.

| Method and path | Request | Success response | Errors |
|---|---|---|---|
| GET `/api` | | `{name: "omniworkspace-api", version, docs: "/api/health", web}` | |
| GET `/api/health` | | `{ok: true, version, uptimeSec}` | |
| GET `/api/guarantees` | | `{guarantees, whereNormalWins}` | |
| POST `/api/omni/encode` | `{values}` (at most 2,000,000) or `{payload}` or `{spec}` | `{payload, stats {n, segments, exceptions, families, rawBytes, ruleBytes, ratio}}` | 400 `send payload, spec or values`; 413 `at most 2000000 values` |
| POST `/api/omni/decode` | `{payload}` | `{values}` | 400 `send payload`; 413 `too many values to write out; use /api/omni/query with op window` |
| POST `/api/omni/query` | `{payload or spec or values, op, args}` or `{…, ops: [{op, args}]}` (at most 50) | `{op, …}` or `{results}` | 400 `unknown op`, `<name> must be an integer`, `at most 50 ops per request` |
| POST `/api/table/encode` | `text/csv` body or `{csv}` | `{table, stats}` | 400 `send CSV text (text/csv body or {csv})` |
| POST `/api/table/decode` | `{table}` | `text/csv` | 400 `send table` |
| POST `/api/table/analyze` | `{table or csv, groupBy?, value?}` | `{rows, columns, correlations [{a, b, r}], groups or null}` | 400 `send table or csv` |
| POST `/api/virtual` | `{spec, from = 0, count = 50 (max 10,000)}` | `{n, from, values, total (string), mean, median, min, max, segments}` | 400 `send spec, e.g. "AP 5 3 1e12"` |
| POST `/api/command` | `{text (first 500 characters used), columns (max 500)}` | the parser's intent object | 400 `send text` |
| POST `/api/workspaces` | `{doc}` | 201 `{id, token, version: 1, createdAt}` | 400 `workspace document must be an object`; 413 `workspace larger than 4 MB of rules` |
| GET `/api/workspaces/:id` | | `{id, createdAt, updatedAt, version, doc}` | 400 `bad id`; 404 `workspace not found` |
| PUT `/api/workspaces/:id` | header `x-omni-token`, optional `If-Match: <version>`; `{doc}` | `{status: 200, version, updatedAt}` | 403 `wrong or missing x-omni-token`; 404; 409 `{error: "version conflict", version}` |
| DELETE `/api/workspaces/:id` | header `x-omni-token` | 204 | 400, 403, 404 |
| ANY `/api/ai/relay/:provider/*` | provider request | provider response, streamed | 404 `unknown provider <name>` or `relay disabled`; 502 upstream failure or timeout |
| POST, GET, DELETE `/api/mcp/relay?url=` | MCP request | MCP response, streamed | 400 refused URL; 404 `relay disabled`; 405 `method not allowed` for other methods; 502 |
| POST `/api/kaggle/relay/:service/:method` | Kaggle JSON body, `Authorization` | Kaggle response | 400 `not a Kaggle API method`; 404 `relay disabled`; 502 |
| PUT `/api/kaggle/relay/upload?url=` | file bytes | upload response | 400 refused URL; 403 `not a Kaggle upload URL`; 404 `relay disabled`; 502 |
| any other `/api/*` | | | 404 `no route <METHOD> <path>` |

Query operations (`op`): `rangeSum` / `sum` `{from, to, p}` (value and exact string), `total {p}`, `mean`, `variance`, `std`, `min`, `max`, `count` `{from, to}`, `median`, `quantile {q = 0.5}`, `kth {k}`, `countLE {x}`, `indexOf {v}`, `value {i}`, `window {from, count (default 100, max 10,000)}`, `describe`, `histogram {bins (default 20, max 200)}`, `trend`, `forecast {k (default 10, max 1000)}`, `buckets {buckets (default 100, max 2000)}`, `segments` (first 200).

Error mapping: `RangeError`, `SyntaxError` and `TypeError` from input give 400; an oversized body gives 413; any other failure gives 500 with `{error: "internal error"}` and no internal detail.

#### 3.4.2 Relays

| Item | AI relay | MCP relay |
|---|---|---|
| Upstream | fixed: `api.anthropic.com`, `api.openai.com`, `api.x.ai`, `generativelanguage.googleapis.com` | the `url` parameter, which must be `https:` (or `http:` with `RELAY_ALLOW_HTTP`), without credentials, and not resolve to localhost, `.localhost`, `.internal`, `.local`, loopback, private, link-local or other non-public addresses |
| Request headers forwarded | content-type, accept, authorization, x-api-key, anthropic-version, anthropic-beta, x-goog-api-key | content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id |
| Response headers returned | content-type, request-id, retry-after, mcp-session-id, x-request-id | same |
| Redirects | not followed | not followed |
| Timeout | 120 s, then 502 | 120 s, then 502 |
| Switch | `RELAY_ENABLED=false` gives 404 `relay disabled` | same |

The Kaggle relay forwards to the fixed host `api.kaggle.com/v1` only, accepts only service names of the form `<word>.<Name>Service` and method names of the form `<Name>`, forwards only `content-type` and `authorization` (plus a fixed `user-agent`), and sends uploads only to public https URLs on `googleapis.com`, `kaggle.com` or `kaggleusercontent.com` hosts. Like the other relays it does not store, log or inspect tokens or bodies.

#### 3.4.3 HTTP headers, CORS and rate limiting

| Item | Value |
|---|---|
| API security headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` |
| Web app headers (served by the API and by Netlify; GitHub Pages cannot set headers) | `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff` |
| Web app caching | `/assets/*` immutable for one year; other files `no-cache`; `sw.js` with `Service-Worker-Allowed: /`; manifest served as `application/manifest+json` |
| CORS | `CORS_ORIGIN` is `*` or a comma-separated list of origins, each allowing one-label wildcards (`https://*.netlify.app`); `render.yaml` lists GitHub Pages, `*.netlify.app`, and `https://localhost` and `capacitor://localhost` for the phone apps; methods GET, POST, PUT, DELETE; headers Content-Type, x-omni-token, If-Match; max age 600 s. Relay preflights reflect the requested headers (methods GET, POST, DELETE) and expose mcp-session-id, request-id and retry-after |
| Rate limit | on `/api` only: fixed 60 s window per client IP, `RATE_LIMIT` requests (default 240); excess gives 429 `{error: "too many requests"}`; `RateLimit-Limit` and `RateLimit-Remaining` headers |
| Configuration | `PORT` (8787), `CORS_ORIGIN`, `RATE_LIMIT`, `RELAY_ENABLED`, `RELAY_ALLOW_HTTP`, `DATA_DIR`, `WEB_DIR` (`none` for API only); web build: `VITE_EDITION`, `VITE_API_URL` (`same-origin` allowed), `OMNI_API_URL` |
| Shutdown | SIGTERM and SIGINT close the server gracefully |

---

## 4. Functional requirements

Each requirement lists the FRD requirements that refine it. The detailed inputs, processing, outputs, rules and acceptance criteria are in `FRD.md`.

### 4.1 Board and shell

**SRS-F-01 Board camera and rendering.** The web app shall provide a board camera with pan and zoom (zoom always within [0.12, 3]) from mouse, wheel, Ctrl/Cmd + wheel, buttons, touch, hands and keyboard; a fit-all that frames every window (zoom within [0.12, 1.2], preferring a readable window when the fit would be below 0.3); virtual rendering that mounts only windows in view (512-unit spatial index, 200/zoom margin) and draws a cached tile canvas below zoom 0.3; a minimap, a tray of minimized windows and a meta line. Refined by FR-BOARD-01, FR-BOARD-07, FR-BOARD-08, FR-BOARD-09.

**SRS-F-02 Windows.** The web app shall open windows at kind-specific sizes clamped to the viewport, cascade-placed at the view centre, single-instance for calendar, tasks, assistant, import, AI Studio, twin, AR studio, Templates and Kaggle; move and resize them with any pointer, snapping to 24 units, minimum 260 x 180; and support minimize, restore, maximize, full screen and close. Refined by FR-BOARD-02, FR-BOARD-03, FR-BOARD-04.

**SRS-F-03 Layout history and arrangement.** The web app shall keep an undo history of up to 41 layout snapshots with redo, and arrange all windows as grid, ring, rack, stack or spiral. Refined by FR-BOARD-05, FR-BOARD-06.

**SRS-F-04 Shell.** The web app shall provide the launch bay and warp, the app orb and dock with locked tiles, five themes, toasts, the comms line, a command log of 200 entries, non-blocking wellbeing cues, a remembered stack view (one vertical column of full-width apps by category, fewest top-bar controls), and clean-up commands (close all as one undo step, close others, reset only after "confirm reset" within 30 s, clear ink, notifications and log). Refined by FR-BOARD-10, FR-BOARD-11, FR-BOARD-12, FR-BOARD-15, FR-BOARD-16, FR-BOARD-17, FR-BOARD-18.

**SRS-F-05 Lattice boxes.** The web app shall fold member windows into a lattice box and unfold them on a lattice, with an optional salted-hash passcode or a four-finger key entered by taps or by the camera; voice shall not lock or unlock. Refined by FR-BOARD-13, FR-BOARD-14.

### 4.2 Input channels

**SRS-F-06 Command pipeline and channel policy.** All text commands shall go through one parser, then the edition gate, then the channel check, then execution, with a result and a log entry. Hand intents (arrange, zoom, pan, focus, maximize, minimize, restore, fullscreen, close, handmode, lock, unlock) shall be refused from voice; every other intent except the shared ones (dock, launch, handsens) shall be refused from hands; the keyboard may run any intent. Refined by FR-INPUT-01, FR-INPUT-02.

**SRS-F-07 Camera and microphone switches.** The launch bay and the workspace menu shall offer Camera and Microphone switches (`role="switch"`) that take effect at once (including on the launch bay), are remembered per device, are restored only when explicitly on, and are disabled where the browser lacks the capability. Refined by FR-INPUT-03.

**SRS-F-08 Keyboard, palette and Assistant.** The web app shall provide the command palette (Ctrl/Cmd+K, up to 9 suggestions), the keyboard shortcuts (Esc, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z outside text fields, Space push-to-talk) and the Assistant window (command field, voice help, gesture guide, log). Refined by FR-INPUT-04, FR-INPUT-05, FR-INPUT-08.

**SRS-F-09 Pointer and touch.** One finger shall pan the board and two fingers shall pinch-zoom it around their midpoint; windows and app content shall receive ordinary pointer events. Refined by FR-INPUT-06.

**SRS-F-10 Finger snap.** A finger snap shall toggle the dock when it is (a) heard: while the snap option is on, from raw microphone audio analysed in the page (a high-frequency onset above 0.003 and 6 times the floor, out of a quiet frame on a 300 Hz high-passed level, brightness of at least a 900 Hz tone, decay to 25 % within 140 ms, 450 ms cool-down; a suspended audio context resumed at once and on the next pointer, key or touch), or (b) seen: while the Camera switch is on, from hand landmarks (thumb on the middle fingertip held 2 frames, then within 260 ms the middle finger curled into the palm with the thumb resting by the index finger, 700 ms cool-down), with no microphone. Speech (including a hard "t"), thumps, hum and hiss, and slow hand movements, fists, pinches, pointing and thumbs-up shall not count. Refined by FR-INPUT-07, FR-INPUT-09.

### 4.3 Camera hands

**SRS-F-11 Hand tracking acquisition.** While the Camera switch is on, the web app shall track up to two hands with the MediaPipe hand landmarker in the page (GPU, CPU fallback), once per new video frame, and shall report failure with a fallback message. Refined by FR-HANDS-01.

**SRS-F-12 Cursor, pose and pinch.** The hand engine shall derive a lag-free, tremor-holding cursor from a rolling rule fit and a 1-euro filter, classify ten poses with frame debouncing, and detect pinches by a depth-invariant ratio with median filtering, hysteresis, frame debouncing and a look-back anchor. Refined by FR-HANDS-02, FR-HANDS-03, FR-HANDS-04.

**SRS-F-13 Modes, carry and rail.** A pinch shall carry a window in select mode (from anywhere on the window, except a resize corner or a `data-hand-own` surface), pan in move mode, zoom by height and depth in zoom mode, scroll in scroll mode and draw in draw mode; a rail of large controls shall offer the modes and space actions. Refined by FR-HANDS-05, FR-HANDS-06, FR-HANDS-16.

**SRS-F-14 Air touch.** The hand engine shall press on-screen controls by dwell (still hand, allowed pose), pinch or push; each element shall keep a stable target identity so that a held control presses once and is not pressed again until the hand leaves; presses shall be separated by the sensitivity's cool-down; deliberate controls shall need 1.6 times the hold. Refined by FR-HANDS-07, FR-HANDS-08, FR-HANDS-09, FR-HANDS-10, FR-HANDS-14.

**SRS-F-15 Sensitivity levels.** The hand engine shall offer low, medium (default) and high sensitivity with the parameters of FRD FR-HANDS-11, settable from any channel and from radio buttons, applied at once, remembered per device, and rejecting unknown levels. Refined by FR-HANDS-11.

**SRS-F-16 Two hands and signs.** Two pinching hands shall stretch the board around a fixed pivot; thumbs-up shall approve the first waiting twin action or close the palette, and thumbs-down shall undo, each once per hold. Refined by FR-HANDS-12, FR-HANDS-13.

**SRS-F-17 Ergonomics and calibration.** The hand engine shall adapt, without user action, the input zone to arm fatigue, the dwell to slips and clean presses, and the tolerance and smoothing to tremor; the launch bay shall calibrate the hand-openness range. Refined by FR-HANDS-15, FR-HANDS-17.

### 4.4 Voice

**SRS-F-18 Speech capture.** The web app shall capture speech with the browser's recogniser (inside the phone apps, the device recognizer behind the same interface), run each final phrase as a voice command, show interim text, and support push-to-talk by Space or the microphone button with a 350 ms tail. Refined by FR-VOICE-01, FR-VOICE-02.

**SRS-F-19 Always-on voice, restart and permission.** Always-on voice shall keep recognition running without a key held, restart it after browser stops (50 ms after a normal end, backing off from 300 ms to 8 s after quick failures, at once on becoming visible, never while hidden), wait for a first user gesture when the browser requires one, and switch itself off with a message when the microphone is blocked. Refined by FR-VOICE-03, FR-VOICE-04, FR-VOICE-05.

**SRS-F-20 Command language.** The parser shall be offline and rule-based, normalise spoken numbers, fuzzy-match column names, recognise the intent catalogue of FRD Appendix A, turn unrecognised text into dictation for a focused text app, and provide command help. Refined by FR-VOICE-06, FR-VOICE-07, FR-VOICE-08, FR-VOICE-09.

### 4.5 Office

**SRS-F-21 Documents, notes and whiteboard.** The web app shall provide Docs (markdown-style, .docx), Notepad (.txt, .docx), Sticky notes and a Whiteboard whose strokes are stored as rules within 0.75 px and exported as PNG. Refined by FR-OFFICE-01, FR-OFFICE-05, FR-OFFICE-06.

**SRS-F-22 Sheets and slides.** The web app shall provide an editable grid with range formulas, a virtual dataset grid that decodes only visible rows and exports up to 100,000 rows to .xlsx, and a slides editor with chart-from-data, presenter mode and .pptx export. Refined by FR-OFFICE-02, FR-OFFICE-03, FR-OFFICE-04.

**SRS-F-23 Export.** Spoken or typed export commands shall route by format and focus to .ics, .docx, .pptx, .xlsx, .csv or .omni.json; every Office file shall be a valid, reproducible package. Refined by FR-OFFICE-07, FR-OFFICE-08.

**SRS-F-43 Templates and diagrams.** The web app shall load the business-analysis and product template library on demand, search it, and open each template as a real Docs, Sheets, Slides or Whiteboard window; draw `{nodes, edges}` diagrams on the whiteboard with editable labels; and design flow diagrams with the user's own AI key through one tool call, repairing the model's output (ids, shapes, dangling edges, layout) before drawing. Refined by FR-OFFICE-09, FR-OFFICE-10.

### 4.6 Calendar and tasks

**SRS-F-24 Scheduling.** The web app shall turn spoken meeting requests into meeting rules (people, title, day, time, duration, repetition), store each series as one rule with closed-form occurrences, find free slots on a 15-minute grid within 09:00 to 18:00, report conflicts, list the agenda and cancel meetings. Refined by FR-CAL-01, FR-CAL-02, FR-CAL-03, FR-CAL-04, FR-CAL-05.

**SRS-F-25 Calendar window and iCalendar.** The web app shall show a week view with a meeting form and export RFC 5545 iCalendar with recurrence kept as RRULE. Refined by FR-CAL-06, FR-CAL-07.

**SRS-F-26 Tasks.** The web app shall add, complete and clear tasks by voice and in the Tasks window, with priority and due dates, and export them to .xlsx. Refined by FR-CAL-08.

### 4.7 Data engine

**SRS-F-27 Import and storage.** The web app shall import CSV (at most 64 MB) by encoding it to rules in a worker, verified lossless at the cell level, keep only the rules, offer the 57,600-row demo, and export datasets as CSV or rules. Refined by FR-DATA-01, FR-DATA-02, FR-DATA-03, FR-DATA-08.

**SRS-F-28 Queries and analysis.** The web app shall answer statistics (with row ranges where defined), describe, trend, forecast, histogram, chart, correlation, group-by and find from the rules in closed form, draw charts by pixel buckets, and publish its exactness guarantees. Refined by FR-DATA-04, FR-DATA-05, FR-DATA-07, FR-DATA-09.

**SRS-F-29 Virtual columns.** The web app shall create columns from AP, GP, HP, CYC and POLY specs of up to the largest safe integer rows, computing only visible values. Refined by FR-DATA-06.

**SRS-F-44 Kaggle.** In the server and client editions the web app shall call the Kaggle API (3.3.7) with the user's own token, kept in the browser, through the API relay in the server edition; write notebooks as cells, convert them to and from `.ipynb` and `.py`, push them to run on Kaggle and show status and outputs; and browse and act on competitions (including submissions), datasets, models and benchmarks. The workspace shall not run notebook code itself. Refined by FR-DATA-11.

### 4.8 AI

**SRS-F-30 Keys and providers.** The web app shall keep the user's AI keys in the browser (local or session storage), show them masked, and talk to Claude, OpenAI, Grok and Gemini through one adapter interface with readable errors. Refined by FR-AI-01, FR-AI-02.

**SRS-F-31 Agents, tools, chat and components.** The agent loop shall run at most 8 steps, validate tool calls, ask approval before mutating tools when configured, truncate tool output at 20,000 characters and be stoppable; built-in workspace, data, office and planner tools, the AI chat window and user-defined components (with an optional purpose, intent and outcome brief added to their instructions) shall be provided. Refined by FR-AI-03, FR-AI-04, FR-AI-05, FR-AI-06.

**SRS-F-32 MCP client.** The web app shall connect to user-listed MCP servers over Streamable HTTP and expose their tools to agents. Refined by FR-AI-07.

### 4.9 Digital twin

**SRS-F-33 Avatar and twin AR view.** The web app shall turn a photo into a holographic avatar with a stable identity code, keep only the hologram, and show it over the live camera. Refined by FR-TWIN-01, FR-TWIN-08.

**SRS-F-34 Twin worker.** The web app shall let the user assign tasks to the twin, plan each as a command, AI or manual job, run one job at a time while the user is away (or at once when allowed), wait for approval of mutating actions in approve mode, report on return, and show status. Refined by FR-TWIN-02 to FR-TWIN-07.

### 4.10 AR

**SRS-F-35 Photo to 3D element.** The AR studio shall turn an image (file, rear-camera photo or sample) into a foreground mask, a relief height field and a closed textured mesh on the board; let the user turn and zoom it by pointer, touch or hand pinch; store the depth as rules with a reduced texture; show it over the camera (and in the room with WebXR where supported); and export it as glTF 2.0 binary. Refined by FR-AR-01 to FR-AR-08.

### 4.11 Saving and sharing

**SRS-F-36 Local save and .omniws files.** The web app shall autosave the workspace to local storage 400 ms after a change, restore it with normalisation, and export and import the whole workspace as a scrubbed, validated `.omniws` file. Refined by FR-SYNC-01, FR-SYNC-02, FR-SYNC-03.

**SRS-F-37 Cloud save and share.** In the server edition the web app shall save to the API with a write token and optimistic versioning, share a `?ws=<id>` link (saved first, so it opens the latest save) that opens a copy, and warm up the API on open; the API shall store documents as rules, atomically, with hashed tokens, and shall not expire them (a lasting store needs a persistent disk). Refined by FR-SYNC-04, FR-SYNC-05, FR-SYNC-06, FR-SYNC-07.

**SRS-F-45 Lifetime share links.** In every edition the web app shall share the board inside the link fragment (`#w=z` deflate-raw or `#w=j` plain, base64url), carrying only windows, camera, meetings, tasks and datasets as rules from the scrubbed .omniws document; offer it with a QR code (ECC M below 1,200 characters, L above, up to 2,900 characters), copy, the device share sheet and a 1,024 px QR PNG; fall back to the cloud link or the .omniws file above 100,000 characters; point links made in the phone apps at the public site; on opening, validate the link, keep the board on screen under `omni.beforeshare.v1`, import the shared board as the user's own copy, and bring the kept board back on "restore previous workspace"; and explain a damaged link without changing the board. Refined by FR-SYNC-08, FR-SYNC-09.

### 4.12 Editions, hosting and mobile

**SRS-F-38 Editions and hosting.** The build shall produce the server, client and lite editions with the capabilities of FRD FR-EDITION-01, refuse locked features with a message naming the edition that unlocks them, show locked tiles, load each feature's code on demand, and build for Render, Netlify, GitHub Pages and the phone apps (`mobile` target). Refined by FR-EDITION-01 to FR-EDITION-05.

**SRS-F-39 Installable web app and touch layout.** The web app shall be installable (manifest, service worker caching the shell), adapt its layout to touch and narrow screens, and keep every feature usable by touch. Refined by FR-MOBILE-01, FR-MOBILE-02, FR-MOBILE-03.

**SRS-F-40 Android and iPhone/iPad apps.** Android and iOS/iPadOS apps shall carry the `mobile` web build in a Capacitor 9.2.1 shell (3.3.8); declare camera, microphone and speech permissions (added idempotently by `scripts/mobile-native.mjs`) requested only on use; use the device speech recognizer behind the Web Speech interface; skip the service worker; be built by `.github/workflows/mobile.yml` (Android debug APK always, signed release APK and AAB when the four signing secrets exist; iOS unsigned simulator build and a packed Xcode project, signed by the user in Xcode); and be verified on devices. Refined by FR-MOBILE-04 to FR-MOBILE-07.

### 4.13 API services

**SRS-F-41 Rules services.** The API shall provide number encode/decode/query, table encode/decode/analyze, virtual column windows, command parsing and the guarantees list as specified in 3.4.1. Refined by FR-DATA-10.

**SRS-F-42 Relays.** The API shall provide opt-in pass-through relays for the four AI providers, for public MCP servers and for the Kaggle API and its upload URLs, with the header allowlists, address checks, timeouts and switch of 3.4.2, without storing or logging keys, tokens or bodies. Refined by FR-AI-08, FR-PRIV-07.

---

## 5. Non-functional requirements

### 5.1 Performance

Budgets are asserted by `e2e/perf.spec.js`. Time budgets are multiplied by the profile factor: web 1, phone 4 (4x CPU throttling), iPhone and iPad 1.5. Measured values are from `quality-performance.md` (2026-12-22), in the order web / phone / iPhone / iPad unless stated.

| ID | Requirement | Budget (asserted) | Measured |
|---|---|---|---|
| SRS-NF-01 | Entry bundle size per edition | entry JS < 200 KB gzip | server 140.3, client 137.6, lite 140.3 KB (all JS 342.8 / 340.0 / 342.8 KB; CSS 7.8 / 7.6 / 7.8 KB) |
| SRS-NF-02 | Load time | FCP (or DCL where FCP is unavailable) < 2500 ms x factor | FCP 200 / 612 / 138 / 174 ms; launch bay visible 198 / 864 / 193 / 205 ms; PUNCH IT to board 1451 / 1970 / 1942 / 1978 ms including the 1.1 s warp |
| SRS-NF-03 | Command latency (text to parsed and executed) | max < 250 ms x factor | worst 31.9 / 162 / 12 / 71 ms |
| SRS-NF-04 | Board scale: 500 windows | more than 300 tiles at fit-all; DOM windows at fit at most 1; at 100 % fewer than 60; swipe frame rate at fit and at 100 % at least the floor (web 24 fit / 30 pan, phone 15 / 20, WebKit 25 % of the re-measured reference pan) | DOM at 100 %: 26 / 25 / 13 / 36; fit swipe 55.5 / 60.4 / 6.6 / 4.0 fps; 100 % swipe 54.1 / 43.9 / 5.7 / 3.0 fps; open 500 windows 557 / 2318 / 704 / 872 ms |
| SRS-NF-05 | Data engine | each closed-form query < 300 ms x factor; sheet scroll frame rate above the fit floor | sum 14.9 / 77.9 / 12 / 15 ms; median 7 / 64 / 15 / 31; p90 7.1 / 52 / 9 / 19; group 28.2 / 154 / 38 / 62; correlate 13.7 / 140.6 / 31 / 47; encode and open the demo 2510 / 7891 / 2843 / 3293 ms; 3,191,170 B CSV to 280,272 B rules (11.4x); virtual 10^12 rows 61 / 465 / 87 / 208 ms; sheet scroll 45.1 / 26.1 / 48.7 / 13 fps |
| SRS-NF-06 | Hand engine cost | per frame < 8 ms x factor (camera budget 33.3 ms at 30 fps) | 0.04 / 2.47 / 0.02 / 0.04 ms |
| SRS-NF-07 | Memory and DOM in a busy session | JS heap < 250 MB; DOM nodes < 15,000 | heap 15.4 MB (Chromium); DOM 723 / 722 / 722 / 722; long tasks 6 (web) and 23 (phone), longest 408 and 2472 ms |
| SRS-NF-08 | Responsiveness under input | decorative motion shall pause during input and resume 1.2 s after; windows entering view while panning shall mount when idle; encoding shall run in a worker (FR-PERF-01, FR-PERF-02, FR-PERF-04) | engine ceiling: blank page 60.7 / 60.7 / 54.7 / 54.7 fps; reference pan 60.7 / 60 / 12.9 / 15; idle board 60 / 60 / 8 / 6.7; busy board pan 58.6 / 60.3 / 7.6 / 6 (only "blank page > 20 fps" is asserted) |

FR-PERF-03 (on-demand code) is verified through SRS-NF-01 and the lite chunk test.

### 5.2 Security

**SRS-NF-09 Security headers.** The API shall send the security headers of 3.4.3 on every response, and the web app hosts shall send the web app headers of 3.4.3.

**SRS-NF-10 CORS.** The API shall allow cross-origin calls only from the configured origins (exact or one-label wildcard), with the methods and headers of 3.4.3.

**SRS-NF-11 Rate limiting.** The API shall limit each client IP to `RATE_LIMIT` requests per 60 s window (default 240) and answer excess requests with 429.

**SRS-NF-12 Input limits.** The API shall enforce the limits of 3.4.1 (12 MB bodies, 2,000,000 values, 50 ops, 10,000-value windows, 200 bins, 1000 forecast steps, 2000 buckets, 500 characters of command text, 500 columns, 4,000,000 characters of workspace JSON) and shall answer bad input with a 4xx status, never 500.

**SRS-NF-13 Workspace credentials.** Workspace IDs shall be 9 random bytes and write tokens 18 random bytes (base64url); tokens shall be stored only as SHA-256 hashes, compared in constant time, required for update and delete, and never returned after creation; IDs shall match `^[A-Za-z0-9_-]{6,40}$` before any file access.

**SRS-NF-14 Relay safety.** The relays shall prevent SSRF and header leakage as specified in 3.4.2.

### 5.3 Privacy

**SRS-NF-15 Camera on device.** Camera frames shall be processed only in the page; only hand landmarks shall be used for gestures, including camera finger snaps; no frame shall be transmitted (FR-PRIV-01).

**SRS-NF-16 Secrets stay in the browser.** AI keys, MCP tokens and the Kaggle token shall be kept only in browser storage, sent only to their own provider, server or the Kaggle API (or through the relay), and never written into the workspace document, local workspace record, cloud document, .omniws file or share link (FR-PRIV-02). A lifetime link's fragment shall never be sent to a server by the app.

**SRS-NF-17 Twin photo.** The twin's source photo shall never be stored; only the hologram, identity code and time shall be kept, in the browser only (FR-PRIV-03).

**SRS-NF-18 No raw data at rest.** Raw CSV text and value arrays shall not be stored by the browser or the API (FR-PRIV-04).

**SRS-NF-19 Passcodes.** Lattice passcodes shall be stored only as salted SHA-256 hashes (FR-PRIV-05).

**SRS-NF-20 Microphone use.** The microphone shall be used only while push-to-talk is held, always-on voice is on or the snap option is on; the app shall not record or store audio, and snap audio shall be analysed only in the page (FR-PRIV-06).

**SRS-NF-21 Permission scope.** The served app shall restrict camera and microphone to its own origin and deny geolocation by Permissions-Policy (FR-PRIV-08).

### 5.4 Reliability

**SRS-NF-22 Concurrency and durability.** Workspace writes on the API shall be atomic (temporary file then rename); concurrent saves shall be detected by version (`If-Match`) and rejected with 409 and the current version.

**SRS-NF-23 Correctness and graceful degradation.** Table encoding shall be verified lossless during encode; exactness shall follow the published guarantees; imported files shall be validated and malformed parts dropped; every missing capability (camera, speech, workers, WebGL, WebXR, clipboard, cloud) and every external failure (model download, AI, MCP, cloud) shall produce a readable message and leave the other features working.

**SRS-NF-24 State consistency.** On load, the stored workspace shall be normalised: camera and microphone restored only when strictly true; snap, launched and dock reset; invalid sensitivity reset to medium; an unknown view or stack category reset to board / all; legacy theme names mapped; twin jobs that were working requeued; z-order recomputed. A failed local write shall not interrupt the user.

### 5.5 Availability

**SRS-NF-25 Availability and offline use.** After a first visit, the production web app shall open offline from the service-worker cache (navigation network-first with cached fallback; API, AI, MCP and model CDN calls never cached). Camera hands need the model download once per browser cache; AI, MCP, cloud save and share need the network. With the free Render plan, the app shall warm the API at open and save locally first so that a sleeping or restarted service loses no local work.

### 5.6 Portability

**SRS-NF-26 Browsers and platforms.** Every functional e2e test shall pass on the Chromium and WebKit projects (desktop, phone, iPhone, iPad); the API shall run on Node 20 or newer on any OS; the web build shall run from the API, Netlify, GitHub Pages or inside the Android and iPhone/iPad apps without code changes (the app detects the native shell at run time).

**SRS-NF-27 No Python.** The product, its build, its CI and its tests shall contain no Python code and need no Python runtime.

### 5.7 Maintainability

**SRS-NF-28 Structure and CI.** The code shall stay split into the workspaces of 1.2 with the engines as dependency-light packages testable in Node; CI (`.github/workflows/ci.yml`) shall run the unit tests, build the three editions and the Netlify, Pages and Render targets, smoke-test the Render build (`scripts/smoke-render.mjs`) and run the e2e suite on Chromium and WebKit for every change; `.github/workflows/mobile.yml` shall build the Android and iOS apps on pushes to main that touch the app (and on manual dispatch); the performance suite runs on demand.

**SRS-NF-29 Testability.** The web app shall expose the test hooks and URL flags of 3.3.6 so that hands, voice, presence and state can be driven deterministically without devices.

### 5.8 Accessibility

**SRS-NF-30 Equivalent input.** Every intent shall be available from the keyboard palette and every hand action shall have a mouse, touch or keyboard equivalent (FR-A11Y-01, FR-A11Y-02).

**SRS-NF-31 Semantics.** Controls shall expose roles and states (`switch`, `radiogroup`/`radio` with `aria-checked`, `aria-pressed`), labels, polite live regions and `aria-hidden` decoration (FR-A11Y-03).

**SRS-NF-32 Reduced motion.** With `prefers-reduced-motion: reduce`, the warp shall last 50 ms and the starfield shall not drift (FR-A11Y-04).

**SRS-NF-33 Motor inclusivity.** Hand input shall remain usable for unsteady or tiring hands through the low level, adaptive tolerance and dwell, and deliberate holds (FR-A11Y-05).

**SRS-NF-34 Visible focus.** Interactive elements shall show a visible keyboard focus indicator (FR-A11Y-06).

---

## 6. Data requirements

### 6.1 Logical data model (client state)

| Entity | Fields | Notes |
|---|---|---|
| settings | theme, hands, voice, snap, apiUrl, handMode, handSens, handCal, layout, stackCat, launched, dock, ai {provider, models, effort, relay} | defaults: universe, false, false, false, '', select, medium, -, board, all, false, false, {claude, {claude: claude-opus-5-5}, medium, false} |
| camera | x, y, zoom | |
| window | id, kind, title, x, y, w, h, z, min, boxed, max (saved geometry), props (app content) | props hold app content: text, cells, slides, strokes (as rules), chat transcript (last 60), lattice members and passcode hash and finger key, AR rules and texture, whiteboard diagram, Kaggle notebook cells, template id |
| dataset | id, name, kind (table or virtual), rules (table or spec), columns, kinds | rebuilt from rules on load |
| meeting | id, title, with[], start (ms), minutes, every (null, day, weekday, week), count | one rule per series |
| task | id, title, done, priority (high, normal, low), due, created, doneAt, by | |
| aiComponent | id, icon, name, provider, model, instructions, purpose, intent, outcome, tools[], approve | purpose, intent and outcome are optional |
| mcpServer | id, name, url, enabled | token kept separately (6.2) |
| twin | name, mode (approve, auto), workWhilePresent, speak, jobs[] | job: id, taskId, title, plan {kind, intent or prompt, mutates}, status, created, log[], pending, now |
| history, future | snapshots of {windows, camera} | at most 41; not persisted |
| log | source, text, intent, result, refused, at | at most 200; not persisted |
| toasts, focus, viewport, cloud | | cloud = {id, token, version} |

### 6.2 Persistent stores

| Store | Key or location | Content | Lifetime |
|---|---|---|---|
| Browser localStorage | `omni.workspace.v1` | workspace document (6.3) plus all settings and the cloud link {id, token, version} | until cleared |
| Browser localStorage or sessionStorage | `omni.ai.secrets.v1` | AI keys per provider, MCP tokens per server, and the Kaggle token (or legacy username and key); localStorage when "remember on this device" is on, else sessionStorage | until "Forget all keys", or until the tab closes |
| Browser localStorage | `omni.twin.avatar.v1` | `{img (hologram PNG data URL), id, at}` only | until "Delete avatar" |
| Browser localStorage | `omni.beforeshare.v1` | the board that was on screen when a shared link was opened, in the shared-board form (6.3, lifetime link column) | until "restore previous workspace" takes it, or the next shared link replaces it |
| Browser localStorage | `omni.mytemplates.v1` | flow diagrams the user kept as own templates | until removed |
| Service worker cache | `omni-shell-v1` | app shell and hashed assets | until a new cache version |
| API disk | `DATA_DIR/<id>.json` | `{id, tokenHash, createdAt, updatedAt, version, doc}` with `doc` converted to rules | until DELETE (ephemeral on the free Render plan) |
| API memory | LRU of 200 records; rate-limit counters | | process lifetime |

### 6.3 What each output contains

| Data | Local workspace record | .omniws export | Cloud document | Lifetime link (`#w=`) | Never |
|---|---|---|---|---|---|
| windows, camera | yes | yes | yes | yes | |
| meetings, tasks | yes | yes | yes | yes | |
| datasets | rules | rules | rules (server converts any `csv` or `values` to rules) | rules | raw cells |
| AI components | yes | yes | yes | no | |
| MCP servers | id, name, URL, enabled | id, name, URL (http/https only), enabled | id, name, URL, enabled | no | tokens |
| twin settings and jobs | yes | yes, without pending actions | yes | no | |
| twin avatar | no (separate key) | no | no | no | the source photo |
| settings | all | theme, apiUrl, handMode, ai | theme, apiUrl | no | |
| cloud link | id, token, version | no | no | no | |
| AI keys, MCP tokens, Kaggle token | no | no (also scrubbed by key name at any depth) | no | no (scrubbed as in .omniws) | everywhere except 6.2 |
| lattice passcode | salted hash | salted hash | salted hash | salted hash | the passcode text |
| AR element | rules, grid size, reduced JPEG texture, view options | same | same | same | raw heights, mesh |
| history, log, toasts, focus | no | no | no | no | |

### 6.4 File formats produced

| Format | Producer | Key properties |
|---|---|---|
| `.omniws` | omniws.js | JSON `{format: "omniws", version: 1, app, edition, exportedAt, workspace}`; MIME `application/vnd.omniworkspace+json`; file name `omni-workspace-YYYY-MM-DD.omniws` |
| `.docx`, `.xlsx`, `.pptx` | office-writers | OOXML in STORED zip with CRC-32; reproducible bytes |
| `.ics` | office-writers | RFC 5545, CRLF, 75-octet folding, floating time, RRULE |
| `.csv`, `.omni.json` | datasets | decoded cells; rules |
| `.txt`, `.png` | Notepad; Whiteboard and AR snapshot; share dialog QR code | QR PNG: 1,024 px, black on white |
| `.glb` | relief3d.js | glTF 2.0 binary, metres, embedded JPEG texture |
| `.ipynb`, `.py` | kaggle.js | nbformat 4; percent-cell Python script (text only, not run by the workspace) |
| Lifetime link | sharelink.js | `<base>#w=z<base64url(deflate-raw(JSON))>` or `#w=j<base64url(JSON)>`; at most 100,000 characters; JSON is the .omniws document reduced to windows, camera, meetings, tasks, datasets |

### 6.5 Data integrity rules

- Table encoding shall decode to the identical cells before it is accepted.
- Whiteboard strokes shall decode within 0.75 px of every input point.
- Number rules shall give exact sums for AP and GP families; HP sums are estimates with a stated relative error; the list is served at `/api/guarantees`.
- .omniws import shall reject non-JSON, wrong-format and newer-version files and drop malformed records (FR-SYNC-03); a lifetime link shall be checked by the same parser after decoding, and a damaged link shall change nothing (FR-SYNC-08).
- Workspace versions on the API shall increase by one per update.

---

## 7. Traceability matrix

### 7.1 Test catalogue

The matrix refers to tests by the codes below. E2E tests are Playwright specs run on the `web`, `lite`, `phone`, `iphone` and `ipad` projects as configured in `playwright.config.js`; unit tests use the Node test runner. Unit tests now number 127 in total: multiomni 37, hands-voice 31, office-writers 8, api 17, web 34. `e2e/share.spec.js` passed 12 of 12 (3 tests on 4 devices); `e2e/snap.spec.js` passed 8 with 4 skipped (WebKit has no fake audio input, so the two microphone tests run on the Chromium projects only). Full-suite rerun: see docs/test-results.md.

**End-to-end (`e2e/`)**

| Code | File | Test name |
|---|---|---|
| E-LB1 | launch-board.spec.js | PUNCH IT launches the bridge; voice "punch it" plays the warp too |
| E-LB2 | launch-board.spec.js | orb folds and unfolds the app sidebar by click, voice and a finger snap |
| E-LB3 | launch-board.spec.js | windows: minimize to tray, restore, maximize, full screen + Esc, zoom controls |
| E-LB4 | launch-board.spec.js | drag a window by its title bar; it snaps to the 24-unit lattice; undo restores |
| E-LB5 | launch-board.spec.js | no overlap: voice cannot move space, hands cannot ask; keyboard can do both |
| E-LB6 | launch-board.spec.js | cosmic themes switch the whole bridge |
| E-HA1 | hands.spec.js | air touch: hold an open hand over the orb and the apps unfold (dwell) |
| E-HA2 | hands.spec.js | rail: pick move mode by air touch, then a pinch pans the board |
| E-HA3 | hands.spec.js | select mode: pinch a title bar and carry the window |
| E-HA4 | hands.spec.js | two pinching hands stretch the board (zoom); thumbs down undoes a layout change |
| E-HA5 | hands.spec.js | destructive controls need a longer, deliberate hold |
| E-HA6 | hands.spec.js | select mode: pinch a notepad or a document anywhere on its page and drag-drop the window |
| E-HA7 | hands.spec.js | sensitivity: travelling over the dock opens nothing; resting on one app opens it exactly once |
| E-HA8 | hands.spec.js | sensitivity levels: chosen by voice or the menu, low needs a longer hold than high |
| E-VO1 | voice.spec.js | voice always on: ∞ keeps listening through browser stops, is remembered, and "stop listening" ends it |
| E-VO2 | voice.spec.js | voice always on: waits for a first click when the browser asks for one; a blocked microphone switches it off |
| E-VO3 | voice.spec.js | camera and microphone: switched on at the launch bay, on inside the app, remembered next visit |
| E-WS1 | workspace.spec.js | lattice box: lock folds windows away, passcode unlock unfolds them on a lattice |
| E-WS2 | workspace.spec.js | lattice finger key unlocks by tapping fingers in order; voice lock is refused (space action) |
| E-WS3 | workspace.spec.js | .omniws: export the whole app, import it into a fresh board; keys never exported |
| E-WS4 | workspace.spec.js | cloud save + share link (server edition, real Render API) |
| E-WS5 | workspace.spec.js | AI: without a key the chat explains BYOK; a saved key is masked and never exported |
| E-WS6 | workspace.spec.js | AI component builder + MCP server list (URL only, token kept local) |
| E-OF1 | office.spec.js | Docs -> real .docx (valid zip, heading and text inside) |
| E-OF2 | office.spec.js | data demo -> Sheets virtual grid -> .xlsx; voice stats are exact |
| E-OF3 | office.spec.js | Slides -> .pptx with slide parts |
| E-OF4 | office.spec.js | calendar: schedule by voice, recurring rule, free slot, .ics export |
| E-OF5 | office.spec.js | tasks by voice: add, complete, export .xlsx |
| E-OF6 | office.spec.js | whiteboard stores strokes as rules; notepad exports .txt |
| E-TW1 | twin.spec.js | photo -> holographic AR twin with an identity code; the photo itself is not kept |
| E-TW2 | twin.spec.js | approve mode: the twin prepares while you are away and waits; you approve when back |
| E-TW3 | twin.spec.js | auto mode: the twin completes tasks on its own while you are away |
| E-TW4 | twin.spec.js | approve all by voice |
| E-AR1 | ar.spec.js | AR studio: a photo becomes a closed 3D element, kept as depth rules, exported as glTF |
| E-AR2 | ar.spec.js | AR studio: turn the element by drag or by hand pinch; the window stays where it is |
| E-AR3 | ar.spec.js | AR studio: hologram look, and voice export |
| E-SH1 | share.spec.js | share: lifetime link with a QR code opens the same board in another browser |
| E-SH2 | share.spec.js | share: opening a link keeps your own board; "restore previous workspace" brings it back |
| E-SH3 | share.spec.js | share: a damaged link explains itself and leaves the board alone |
| E-SN1 | snap.spec.js | finger snap seen by the camera opens and closes the apps sidebar, microphone off |
| E-SN2 | snap.spec.js | finger snap from a real (fake) microphone: a snap opens the apps sidebar, the next one closes it (Chromium projects; skipped on WebKit) |
| E-SN3 | snap.spec.js | finger snap from a real (fake) microphone: speech with a hard "t" never counts as a snap (Chromium projects; skipped on WebKit) |
| E-ST1 | studio.spec.js | templates: find the BRD and open it as a Doc; a flowchart opens as a Whiteboard diagram with editable labels |
| E-ST2 | studio.spec.js | stack view: apps in one vertical, full-width column by category; fewer icons; back to the board |
| E-ST3 | studio.spec.js | voice clean-up: clear everything (undoable), close others, reset only after confirm |
| E-ST4 | studio.spec.js | Kaggle: start a notebook from a starter, edit cells, download .ipynb and .py; pages by voice |
| E-ST5 | studio.spec.js | AI component: purpose, intent and outcome are part of the component |
| E-LI1 | lite.spec.js | lite edition: essentials + camera hands + AR twin; AI and data engine are locked lattice tiles |
| E-LI2 | lite.spec.js | lite: no AI or data-engine chunks are downloaded |
| E-MO1 | mobile.spec.js | phone/iPad: installable (manifest + service worker file), launch by tap |
| E-MO2 | mobile.spec.js | phone/iPad: windows fit the screen; the orb opens the apps sheet; tap opens an app |
| E-MO3 | mobile.spec.js | phone/iPad: two-finger pinch zooms the board, one finger pans |
| E-MO4 | mobile.spec.js | phone/iPad: twin and tasks work by touch |
| E-PF1 | perf.spec.js | engine ceiling: blank page, reference pan, idle board (decor on), busy board (decor yields) |
| E-PF2 | perf.spec.js | bundle sizes per edition (gzip) |
| E-PF3 | perf.spec.js | launch: first paint, launch bay, PUNCH IT to interactive board |
| E-PF4 | perf.spec.js | command latency: typed/voice text -> parsed -> executed |
| E-PF5 | perf.spec.js | virtual board: 500 windows; light-tile canvas at fit-all, only visible windows at 100% |
| E-PF6 | perf.spec.js | data engine: encode 57,600-row demo, closed-form queries, virtual 10^12 rows, sheet scroll |
| E-PF7 | perf.spec.js | hands pipeline: per-frame engine cost against the 30 fps camera budget |
| E-PF8 | perf.spec.js | memory and long tasks during a busy session |

**Unit and integration**

| Code | File | Test name |
|---|---|---|
| U-API1 | apps/api/test/api.test.js | health, guarantees, security headers, CORS |
| U-API2 | apps/api/test/api.test.js | encode -> query -> decode round trip, book scan example |
| U-API3 | apps/api/test/api.test.js | table encode/analyze/decode: CSV in, rules out, same cells back |
| U-API4 | apps/api/test/api.test.js | virtual trillion-row column |
| U-API5 | apps/api/test/api.test.js | command parsing endpoint |
| U-API6 | apps/api/test/api.test.js | workspaces: create, read, update with token, conflicts, rules-only storage, delete |
| U-API7 | apps/api/test/api.test.js | bad input gives 4xx, never 500 |
| U-RL1 | apps/api/test/relay.test.js | AI relay: forwards to the fixed provider host with only allowlisted headers |
| U-RL2 | apps/api/test/relay.test.js | AI relay preflight allows provider headers |
| U-RL3 | apps/api/test/relay.test.js | MCP relay: public https only, session header passes back, private hosts refused |
| U-RL4 | apps/api/test/relay.test.js | private address detection |
| U-RL5 | apps/api/test/relay.test.js | relay can be turned off |
| U-RL6 | apps/api/test/relay.test.js | Kaggle relay: only api.kaggle.com service methods, the token passed through; uploads only to Kaggle storage |
| U-WB1 | apps/api/test/web.test.js | parseOrigins: any, exact and one-label wildcards |
| U-WB2 | apps/api/test/web.test.js | serves the app at /, deep links and assets with the right caching |
| U-WB3 | apps/api/test/web.test.js | the API keeps working beside the app; CORS for Pages and Netlify |
| U-WB4 | apps/api/test/web.test.js | without a web app the root still describes the API |
| U-AI1 | apps/web/test/ai.test.js | Claude adapter: SDK request shape, refusal fallbacks on Opus 5.5, tool_result round trip |
| U-AI2 | apps/web/test/ai.test.js | Claude adapter: older model uses plain messages.create without effort; refusal and typed errors |
| U-AI3 | apps/web/test/ai.test.js | OpenAI and Grok adapters: function tools, tool_calls, role=tool results, relay URL |
| U-AI4 | apps/web/test/ai.test.js | Gemini adapter: schema subset, functionCall without id, functionResponse, x-goog-api-key |
| U-AI5 | apps/web/test/ai.test.js | agent loop: approval, unknown tool, invalid arguments, max steps |
| U-AI6 | apps/web/test/ai.test.js | MCP client: initialize over SSE, session id, protocol header, tools/list paging, tools/call |
| U-CA1 | apps/web/test/calendar.test.js | day resolution: today, tomorrow, weekdays, next weekday, ISO dates |
| U-CA2 | apps/web/test/calendar.test.js | every weekday: Mon-Fri only, closed form, weekend start moves to Monday, RRULE BYDAY |
| U-CA3 | apps/web/test/calendar.test.js | a 500-week series is one rule; a week view finds its occurrence by AP inversion |
| U-CA4 | apps/web/test/calendar.test.js | free slots skip busy time on a 15-minute grid inside working hours |
| U-CA5 | apps/web/test/calendar.test.js | voice -> meeting rule, with clash detection |
| U-OW1 | apps/web/test/omniws.test.js | .omniws round trip: windows, planner, AI components, datasets as rules; secrets never written |
| U-OW2 | apps/web/test/omniws.test.js | .omniws import rejects bad files with readable errors and drops malformed parts |
| U-OW3 | apps/web/test/omniws.test.js | editions: lite locks AI and data but keeps camera hands and the AR twin; client has no cloud |
| U-TU1 | apps/web/test/twin.test.js | twin voice commands |
| U-TU2 | apps/web/test/twin.test.js | twin plans: commands run as commands, other work goes to AI or stays with the person |
| U-TU3 | apps/web/test/twin.test.js | presence: works while you are away, welcome-back summary |
| U-TU4 | apps/web/test/twin.test.js | hologram: android-style avatar from a photo; stable identity code |
| U-RF1 | apps/web/test/relief3d.test.js | mask: an object on a plain background is cut out, with or without alpha |
| U-RF2 | apps/web/test/relief3d.test.js | mask: a full-bleed photo with no clear object becomes a rounded card |
| U-RF3 | apps/web/test/relief3d.test.js | distance field: exact Euclidean distance to the outline |
| U-RF4 | apps/web/test/relief3d.test.js | otsu splits a two-level histogram between the levels |
| U-RF5 | apps/web/test/relief3d.test.js | heights: highest inside, zero outside; the depth is stored as rules and comes back |
| U-RF6 | apps/web/test/relief3d.test.js | mesh: a closed solid (every edge shared by exactly two triangles), normals unit length |
| U-RF7 | apps/web/test/relief3d.test.js | GLB: a valid glTF 2.0 binary with the texture embedded |
| U-SL1 | apps/web/test/sharelink.test.js | lifetime link: round trip, compressed, only the board travels |
| U-SL2 | apps/web/test/sharelink.test.js | lifetime link: a small board fits in a QR code |
| U-SL3 | apps/web/test/sharelink.test.js | lifetime link: uncompressed form, damaged links, other fragments |
| U-SL4 | apps/web/test/sharelink.test.js | share base: the page address, or the public site inside the phone apps |
| U-SL5 | apps/web/test/sharelink.test.js | opening a link keeps the board that was there |
| U-TK1 | apps/web/test/templates-kaggle.test.js | templates: the whole ootw library loads and every template opens as a real window |
| U-TK2 | apps/web/test/templates-kaggle.test.js | AI diagrams: model output is repaired (ids, shapes, dangling edges) and laid out in layers |
| U-TK3 | apps/web/test/templates-kaggle.test.js | Kaggle: calls are POST <service>/<Method> with camelCase JSON, Bearer or Basic auth, via the relay |
| U-TK4 | apps/web/test/templates-kaggle.test.js | notebooks: cells <-> .ipynb (nbformat 4) and .py percent format round-trip; starters are valid |
| U-HV1 | packages/hands-voice/test/hands-voice.test.js | synthetic hands classify to their pose (several sizes and places) |
| U-HV2 | same | pinch ratio is depth invariant (same gesture near or far) |
| U-HV3 | same | pinch detector: hysteresis band and 2-frame debounce |
| U-HV4 | same | pose tracker debounces flicker; latch fires once per hold |
| U-HV5 | same | 1-euro filter smooths jitter but follows real motion |
| U-HV6 | same | dwell and air targets |
| U-HV7 | same | two-hand stretch keeps the pivot under the hands |
| U-HV8 | same | cover-crop mapping |
| U-HV9 | same | engine: select mode pinch grabs and carries, open releases |
| U-HV10 | same | engine: the same pinch pans in move mode and zooms in zoom mode (up = in, closer = in) |
| U-HV11 | same | engine: air touch presses controls by dwell, pinch, or a 3D push; board suppressed |
| U-HV12 | same | engine sensitivity: no press while travelling across controls, one press per hold, cool-down between presses |
| U-HV13 | same | MotionCursor: holds still through tremor, follows real movement without lag |
| U-HV14 | same | engine: two pinching hands stretch; signs fire once |
| U-HV15 | same | depth sensor: rest distance, push detection |
| U-HV16 | same | spoken numbers |
| U-HV17 | same | column matching |
| U-HV18 | same | command intents |
| U-HV19 | same | hands and voice never overlap: every intent belongs to exactly one channel |
| U-HV20 | same | calendar and task intents (voice owns meaning) |
| U-HV21 | same | whiteboard, sticky notes, notepad and window states |
| U-HV22 | same | app orb: show/hide apps by voice, shared with hands and snaps |
| U-HV23 | same | finger snap: bright click that dies fast; speech, thumps and hiss are ignored |
| U-HV24 | same | AI ask, .omniws files, lattice lock/unlock, cosmic themes |
| U-HV25 | same | wellbeing: hand openness, breathing pacer adherence, opposition sequences, breaks |
| U-HV26 | same | hidden ergonomics: arm load lowers the input zone, slips lengthen dwell, tremor widens targets |
| U-HV27 | same | explicit task phrasing wins over meeting words; priority prefixes; weekday due dates |
| U-HV28 | same | finger snap: a real-sounding snap (2.2 kHz ring, quiet mic, mains hum) the way the app polls |
| U-HV29 | same | commands: clear, reset (with confirm), stack view by category, templates, AI diagrams, Kaggle, AR |
| U-HV30 | same | commands: share (lifetime by default, cloud on request), QR code, restore previous workspace |
| U-HV31 | same | finger snap seen by the camera: fast set -> release fires once; slow, fist, pinch and open never do |
| U-MO-FX | packages/multiomni/test/fixtures.test.js | USAGE 1 to USAGE 9 and the book chapter tests (for example "book ch16: segmentation scan finds 3 segments and the stray at position 6") |
| U-MO-G | packages/multiomni/test/fixtures.test.js | USAGE 10: guarantees |
| U-PR1 | packages/multiomni/test/property.test.js | random structured data, seed N: lossless, sums, stats, search |
| U-PR2 | same | decimals stay decimals (0.1 is 1/10) and scale away |
| U-PR3 | same | virtual trillion-row column answers in closed form |
| U-PR4 | same | table codec: lossless cells, MB of CSV into KB of rules |
| U-PR5 | same | stroke codec keeps every point within tolerance |
| U-PR6 | same | analysis: describe, histogram, correlation, groupBy |
| U-RO1 | packages/multiomni/test/rolling.test.js | RollingRule: an exact AP is recovered with zero exceptions, over a sliding window |
| U-RO2 | same | RollingRule: the sums equal a fresh least-squares fit of the window at every step |
| U-RO3 | same | RollingMoments: mean, variance and median of the window |
| U-RO4 | same | RingBuffer keeps the newest values in order and reports what fell out |
| U-OX1 | packages/office-writers/test/office.test.js | crc32 matches the standard check value |
| U-OX2 | same | zip round trip, UTF-8 names, reproducible bytes, corrupt data detected |
| U-OX3 | same | xml escaping removes illegal control characters |
| U-OX4 | same | docx: package is complete and contains the text, headings, lists and table |
| U-OX5 | same | xlsx: sheets, types, formulas, frozen header, names |
| U-OX6 | same | pptx: master, layout, theme, slides with bullets and a native bar chart |
| U-OX7 | same | ics: RFC 5545 escaping, folding, CRLF, recurrence kept as a rule |
| U-OX8 | same | docx from markdown-ish text |
| S-SMOKE | scripts/smoke-render.mjs | the 13 Render smoke checks run in CI (for example "/ allows camera and microphone", "CORS allows GitHub Pages", "cloud save works", "unknown API routes are JSON 404") |

Status values: **Automated** (the acceptance criteria are covered by the tests listed), **Partial** (some criteria covered; the gap is noted), **Not yet automated** (manual or design verification only).

### 7.2 Functional requirements

| SRS | FR | Verified by | Status | Gap or note |
|---|---|---|---|---|
| SRS-F-01 | FR-BOARD-01 | E-LB3, E-MO3, E-HA2, U-HV10 | Automated | |
| | FR-BOARD-07 | E-LB3, E-PF5 | Partial | readable-window preference not asserted |
| | FR-BOARD-08 | E-PF5 | Automated | |
| | FR-BOARD-09 | E-LB3 | Partial | tray covered; minimap and meta line not asserted |
| SRS-F-02 | FR-BOARD-02 | E-MO2 | Automated | single-instance rule not asserted |
| | FR-BOARD-03 | E-LB4, E-HA3 | Automated | |
| | FR-BOARD-04 | E-LB3, U-HV21 | Automated | |
| SRS-F-03 | FR-BOARD-05 | E-LB4, E-HA4 | Partial | redo not tested |
| | FR-BOARD-06 | U-HV18, E-HA4, E-PF5 | Partial | layout geometry not asserted |
| SRS-F-04 | FR-BOARD-10 | E-LB2, E-HA1, E-LI1, U-HV22 | Automated | |
| | FR-BOARD-11 | E-LB1, E-MO1 | Automated | |
| | FR-BOARD-12 | E-LB6, E-LI1, U-HV24 | Automated | |
| | FR-BOARD-15 | E-LB5, E-TW2, E-VO1 | Automated | |
| | FR-BOARD-16 | U-HV25 | Partial | orb glow not tested in the browser |
| | FR-BOARD-17 | E-ST2, U-HV29 | Automated | |
| | FR-BOARD-18 | E-ST3, U-HV29 | Automated | clear ink, notifications and log are parsed (U-HV29) but not run in the browser |
| SRS-F-05 | FR-BOARD-13 | E-WS1, E-WS2, U-HV24 | Automated | |
| | FR-BOARD-14 | E-WS1, E-WS2, U-HV25 | Automated | |
| SRS-F-06 | FR-INPUT-01 | E-LB5, U-API5 | Automated | |
| | FR-INPUT-02 | U-HV19, E-LB5, E-WS2 | Automated | |
| SRS-F-07 | FR-INPUT-03 | E-VO3 | Automated | |
| SRS-F-08 | FR-INPUT-04 | E-LB3 | Automated | |
| | FR-INPUT-05 | E-LB3, E-LB4 | Partial | redo shortcut and slide presenter keys not tested |
| | FR-INPUT-08 | none | Not yet automated | |
| SRS-F-09 | FR-INPUT-06 | E-MO3, E-LB4 | Automated | |
| SRS-F-10 | FR-INPUT-07 | U-HV23, U-HV28, E-SN2, E-SN3, E-LB2 | Automated | microphone path through Chromium's fake audio capture only (WebKit skips); a real microphone and room still need a device check |
| | FR-INPUT-09 | U-HV31, E-SN1 | Automated | synthetic landmarks; a real hand on a real camera needs a device check |
| SRS-F-11 | FR-HANDS-01 | none | Not yet automated | tests use `?fakehands`; the real camera and MediaPipe path is a manual device check |
| SRS-F-12 | FR-HANDS-02 | U-HV13, U-HV5, U-RO1, U-RO2, E-HA1 | Automated | |
| | FR-HANDS-03 | U-HV1, U-HV4 | Automated | |
| | FR-HANDS-04 | U-HV2, U-HV3 | Automated | |
| SRS-F-13 | FR-HANDS-05 | U-HV9, U-HV10, E-HA2 | Partial | scroll and draw modes not tested |
| | FR-HANDS-06 | E-HA6, E-HA3, U-HV9 | Automated | |
| | FR-HANDS-16 | E-HA2 | Automated | |
| SRS-F-14 | FR-HANDS-07 | U-HV11, U-HV6, E-HA1 | Automated | |
| | FR-HANDS-08 | E-HA7, U-HV12 | Automated | |
| | FR-HANDS-09 | U-HV12 | Automated | |
| | FR-HANDS-10 | U-HV11, U-HV15 | Automated | |
| | FR-HANDS-14 | E-HA5 | Automated | |
| SRS-F-15 | FR-HANDS-11 | E-HA8, U-HV11, U-HV12 | Automated | |
| SRS-F-16 | FR-HANDS-12 | U-HV7, U-HV14, E-HA4 | Automated | |
| | FR-HANDS-13 | U-HV14, E-HA4 | Partial | thumbs-up approval path not tested |
| SRS-F-17 | FR-HANDS-15 | U-HV26 | Automated | |
| | FR-HANDS-17 | U-HV25 | Partial | launch calibration UI not tested |
| SRS-F-18 | FR-VOICE-01 | E-VO1 | Automated | fake recogniser |
| | FR-VOICE-02 | none | Not yet automated | |
| SRS-F-19 | FR-VOICE-03 | E-VO1, E-VO3, U-HV18 | Automated | |
| | FR-VOICE-04 | E-VO1 | Partial | back-off delays and visibility restart not tested |
| | FR-VOICE-05 | E-VO2 | Automated | |
| SRS-F-20 | FR-VOICE-06 | U-HV16, U-HV17, U-HV18, U-API5 | Automated | |
| | FR-VOICE-07 | U-HV18, U-HV20, U-HV21, U-HV22, U-HV24, U-HV27, U-HV29, U-HV30, U-TU1 | Automated | |
| | FR-VOICE-08 | U-HV18 | Partial | dictation into a focused window not tested |
| | FR-VOICE-09 | none | Not yet automated | |
| SRS-F-21 | FR-OFFICE-01 | E-OF1, U-OX4 | Automated | |
| | FR-OFFICE-05 | E-LB3, E-WS3 | Partial | Notepad .txt export not asserted (named in E-OF6 but not checked) |
| | FR-OFFICE-06 | E-OF6, U-PR5 | Partial | tools, undo, clear and PNG not tested |
| SRS-F-22 | FR-OFFICE-02 | U-OX5 | Partial | grid editing and formula evaluation in the browser not tested |
| | FR-OFFICE-03 | E-OF2 | Automated | |
| | FR-OFFICE-04 | E-OF3, U-OX6 | Partial | editor, chart from data and presenter mode not tested |
| SRS-F-23 | FR-OFFICE-07 | E-OF3, E-OF4, E-OF5 | Partial | docx, csv and json routes by voice not tested |
| | FR-OFFICE-08 | U-OX1, U-OX2, U-OX3, U-OX4, U-OX5, U-OX6, U-OX8, E-OF1, E-OF2, E-OF3 | Automated | opening in Office is a manual check (`testing.md`) |
| SRS-F-43 | FR-OFFICE-09 | U-TK1, E-ST1, U-HV29 | Automated | |
| | FR-OFFICE-10 | U-TK2, E-ST1, U-HV29 | Automated | AI design is tested on model output; no live provider call |
| SRS-F-24 | FR-CAL-01 | U-CA1, U-CA5, U-HV20, E-OF4 | Automated | |
| | FR-CAL-02 | U-CA2, U-CA3, E-OF4 | Automated | |
| | FR-CAL-03 | U-CA4 | Automated | not asserted in E-OF4 despite its name |
| | FR-CAL-04 | U-CA5 | Automated | |
| | FR-CAL-05 | U-HV20 | Partial | agenda and cancellation execution not tested |
| SRS-F-25 | FR-CAL-06 | E-OF4 | Partial | meeting form not tested |
| | FR-CAL-07 | U-OX7, U-CA2, E-OF4 | Automated | |
| SRS-F-26 | FR-CAL-08 | E-OF5, U-HV27 | Partial | Tasks window filters and clear-completed not tested |
| SRS-F-27 | FR-DATA-01 | U-PR4, U-API3 | Partial | browser file import, 64 MB limit and report not tested |
| | FR-DATA-02 | U-OW1, U-API6 | Automated | |
| | FR-DATA-03 | E-OF2, E-PF6 | Automated | |
| | FR-DATA-08 | none | Not yet automated | |
| SRS-F-28 | FR-DATA-04 | E-OF2, U-PR1, U-HV18 | Automated | |
| | FR-DATA-05 | U-PR6, U-API3, U-HV18 | Partial | Analysis window and toasts not tested in the browser |
| | FR-DATA-07 | E-PF6, E-OF2 | Partial | chart drawing not asserted |
| | FR-DATA-09 | U-MO-G, U-API1 | Automated | |
| SRS-F-29 | FR-DATA-06 | U-PR3, U-API4, E-PF6, U-HV18 | Automated | |
| SRS-F-44 | FR-DATA-11 | U-TK3, U-TK4, U-RL6, E-ST4, U-HV29 | Automated | fake transports; no live Kaggle call or notebook run |
| SRS-F-30 | FR-AI-01 | E-WS5, E-WS3 | Partial | session-only storage and "Forget all keys" not tested |
| | FR-AI-02 | U-AI1, U-AI2, U-AI3, U-AI4 | Automated | |
| SRS-F-31 | FR-AI-03 | U-AI5 | Automated | |
| | FR-AI-04 | none | Not yet automated | built-in tool bodies are not unit-tested |
| | FR-AI-05 | E-WS5 | Partial | only the no-key path is tested |
| | FR-AI-06 | E-WS6, E-ST5 | Partial | purpose, intent and outcome tested; edit, delete and templates not tested |
| SRS-F-32 | FR-AI-07 | U-AI6, E-WS6 | Automated | |
| SRS-F-33 | FR-TWIN-01 | E-TW1, U-TU4 | Automated | |
| | FR-TWIN-08 | none | Not yet automated | |
| SRS-F-34 | FR-TWIN-02 | E-TW2, E-TW3, E-TW4, E-MO4, U-TU1 | Automated | |
| | FR-TWIN-03 | U-TU2 | Automated | |
| | FR-TWIN-04 | U-TU3, E-TW2, E-TW3 | Automated | |
| | FR-TWIN-05 | E-TW2, E-TW3, E-TW4 | Automated | |
| | FR-TWIN-06 | E-TW2, U-TU3 | Automated | |
| | FR-TWIN-07 | U-TU1 | Partial | status execution, rename and clear finished not tested |
| SRS-F-35 | FR-AR-01 | E-AR1 | Automated | |
| | FR-AR-02 | U-RF1, U-RF2, U-RF4, E-AR1 | Automated | |
| | FR-AR-03 | U-RF3, U-RF5 | Automated | |
| | FR-AR-04 | U-RF6, E-AR1 | Automated | |
| | FR-AR-05 | E-AR2 | Automated | |
| | FR-AR-06 | E-AR1, U-RF5 | Partial | restore after reload and .omniws round trip not tested |
| | FR-AR-07 | E-AR3 | Partial | hologram toggle only; camera passthrough, WebXR and snapshot not tested |
| | FR-AR-08 | E-AR1, E-AR3, U-RF7 | Automated | |
| SRS-F-36 | FR-SYNC-01 | E-VO1, E-VO3 | Partial | restoring windows, meetings and tasks after reload not asserted |
| | FR-SYNC-02 | E-WS3, E-WS5, E-WS6, U-OW1 | Automated | |
| | FR-SYNC-03 | E-WS3, U-OW2 | Automated | |
| SRS-F-37 | FR-SYNC-04 | E-WS4, U-API6 | Automated | needs the live Render API |
| | FR-SYNC-05 | E-WS4 | Automated | |
| | FR-SYNC-06 | none | Not yet automated | |
| | FR-SYNC-07 | U-API6, S-SMOKE | Automated | |
| SRS-F-45 | FR-SYNC-08 | U-SL1, U-SL2, U-SL3, U-SL4, E-SH1, E-SH3, U-HV30 | Automated | |
| | FR-SYNC-09 | U-SL5, E-SH2, U-HV30 | Automated | |
| SRS-F-38 | FR-EDITION-01 | U-OW3, E-LI1 | Automated | |
| | FR-EDITION-02 | E-LI1, U-OW3 | Automated | |
| | FR-EDITION-03 | E-LI1 | Automated | |
| | FR-EDITION-04 | E-LI2, E-PF2 | Automated | |
| | FR-EDITION-05 | U-WB2, U-WB3, U-WB4, S-SMOKE | Automated | Netlify and Pages builds checked by CI build steps only |
| SRS-F-39 | FR-MOBILE-01 | E-MO1 | Partial | offline start from the cache not tested |
| | FR-MOBILE-02 | E-MO2, E-LB3 | Automated | |
| | FR-MOBILE-03 | E-MO4 | Automated | |
| SRS-F-40 | FR-MOBILE-04 | none | Not yet automated | built by `mobile.yml`; no automated launch test of the installed app; the same engines are covered by the phone, iPhone and iPad projects |
| | FR-MOBILE-05 | none | Not yet automated | manifest patch checked by hand after a local `cap add android`; `NativeSpeech` has no unit test |
| | FR-MOBILE-06 | none | Not yet automated | verified by the workflow's own runs (artifacts) |
| | FR-MOBILE-07 | none | Not yet automated | on-device runs not yet recorded |
| SRS-F-41 | FR-DATA-10 | U-API2, U-API3, U-API4, U-API5, U-MO-FX | Automated | |
| SRS-F-42 | FR-AI-08 | U-RL1, U-RL2, U-RL5, U-AI3 | Automated | |
| | FR-PRIV-07 | U-RL1, U-RL3, U-RL4, U-RL6 | Automated | |

### 7.3 Non-functional requirements

| SRS | FR | Verified by | Status | Gap or note |
|---|---|---|---|---|
| SRS-NF-01 | FR-PERF-03 | E-PF2, E-LI2 | Automated | |
| SRS-NF-02 | | E-PF3 | Automated | |
| SRS-NF-03 | | E-PF4 | Automated | |
| SRS-NF-04 | | E-PF5 | Automated | |
| SRS-NF-05 | FR-PERF-04 | E-PF6, E-OF2 | Automated | FR-PERF-04 itself is Partial: the worker is exercised indirectly |
| SRS-NF-06 | | E-PF7 | Automated | |
| SRS-NF-07 | | E-PF8 | Automated | |
| SRS-NF-08 | FR-PERF-01, FR-PERF-02 | E-PF1, E-PF5 | Partial | only the blank-page floor is asserted; decor yield is measured, not asserted; FR-PERF-01 and FR-PERF-02 are Partial |
| SRS-NF-09 | | U-API1, U-WB2, S-SMOKE | Automated | |
| SRS-NF-10 | | U-API1, U-WB1, U-WB3, S-SMOKE | Automated | |
| SRS-NF-11 | | none | Not yet automated | |
| SRS-NF-12 | | U-API7 | Partial | not every limit is exercised |
| SRS-NF-13 | | U-API6 | Automated | |
| SRS-NF-14 | | U-RL1, U-RL3, U-RL4, U-RL6 | Automated | |
| SRS-NF-15 | FR-PRIV-01 | none | Not yet automated | manual network inspection |
| SRS-NF-16 | FR-PRIV-02 | E-WS3, E-WS5, E-WS6, U-OW1, U-SL1 | Automated | |
| SRS-NF-17 | FR-PRIV-03 | E-TW1, U-TU4 | Automated | |
| SRS-NF-18 | FR-PRIV-04 | U-OW1, U-API6 | Automated | |
| SRS-NF-19 | FR-PRIV-05 | E-WS1 | Automated | |
| SRS-NF-20 | FR-PRIV-06 | E-VO1 | Partial | snap microphone release not tested |
| SRS-NF-21 | FR-PRIV-08 | U-WB2, S-SMOKE | Automated | |
| SRS-NF-22 | | U-API6 | Partial | version conflict tested; atomic rename not tested |
| SRS-NF-23 | | U-PR4, U-OW2, U-MO-G | Partial | degraded paths (no camera, no speech, no WebGL) mostly untested |
| SRS-NF-24 | | E-VO3, E-VO1 | Partial | other load normalisations not tested |
| SRS-NF-25 | | E-MO1 | Partial | offline start and warm-up not tested |
| SRS-NF-26 | | all functional e2e specs on the five projects | Automated | |
| SRS-NF-27 | | none | Not yet automated | verified by repository inspection |
| SRS-NF-28 | | none | Not yet automated | process requirement; CI configuration inspected |
| SRS-NF-29 | | used by every e2e spec | Automated | |
| SRS-NF-30 | FR-A11Y-01, FR-A11Y-02 | E-LB5, E-LB3, E-MO3 | Partial | FR-A11Y-01 Automated; FR-A11Y-02 Partial (not every hand action has a non-hand test) |
| SRS-NF-31 | FR-A11Y-03 | E-VO3, E-HA8, E-VO1 | Partial | aria states asserted for switches, radios and the voice toggle only |
| SRS-NF-32 | FR-A11Y-04 | none | Not yet automated | |
| SRS-NF-33 | FR-A11Y-05 | U-HV26, E-HA8 | Automated | |
| SRS-NF-34 | FR-A11Y-06 | none | Not yet automated | |

### 7.4 Coverage summary

| Set | Total | Automated | Partial | Not yet automated |
|---|--:|--:|--:|--:|
| FRD functional requirements (FR) | 145 | 94 | 36 | 15 |
| SRS functional requirements (SRS-F), by their FRs | 45 | 17 | 26 | 2 |
| SRS non-functional requirements (SRS-NF) | 34 | 19 | 9 | 6 |

An SRS-F requirement counts as Automated only when every FR under it is Automated, and as Not yet automated only when none of its FRs has a test. Of the 15 FRs without tests, 4 are the Android and iPhone/iPad app requirements (built in CI, no automated device test) and 2 depend on real devices (FR-HANDS-01 camera and MediaPipe, FR-PRIV-01 network inspection). The FR counts per status are: BOARD 13/5/0, INPUT 7/1/1, HANDS 13/3/1, VOICE 5/2/2, OFFICE 5/5/0, CAL 5/3/0, DATA 7/3/1, AI 4/3/1, TWIN 6/1/1, AR 6/2/0, SYNC 7/1/1, EDITION 5/0/0, MOBILE 2/1/4, PERF 1/3/0, PRIV 6/1/1, A11Y 2/2/2 (Automated / Partial / Not yet automated).

---

## 8. Open issues

| No. | Issue | Affects |
|---|---|---|
| 1 | The Assistant's gesture guide says a push is the hand growing at least 14 % in 240 ms; that is the high level only. Medium needs 20 % and low has push off. The guide should show the current level's value. | FR-INPUT-08, FR-HANDS-10 |
| 2 | `e2e/office.spec.js` test names mention a free slot and a Notepad .txt export that the tests do not assert. | FR-CAL-03, FR-OFFICE-05 |
| 3 | The API rate limit has no automated test. | SRS-NF-11 |
| 4 | The AR studio's window keeps a reduced JPEG copy of the source photo (at most 512 px) as a window property, so the copy goes into local saves, cloud saves, .omniws exports and lifetime share links. This differs from the twin, whose photo is never kept. Product should confirm whether that is intended. If it is not, the texture should be removed from exports and links or made optional. | FR-AR-06, FR-SYNC-08, SRS-NF-16 to SRS-NF-18 |
| 5 | The AR relief comes from the photo's light and an inflation of the outline. No learnt depth model is used, so true depth is not recovered. | FR-AR-03 |
| 6 | The Android and iPhone/iPad apps are built only in CI (`mobile.yml`); the development machine has no Java or Android SDK, so only `cap add android` and the manifest patch were run locally. No automated test launches the installed apps, `NativeSpeech` has no unit test, and no on-device run is recorded yet. iPhone and iPad installs need the user's own Apple signing in Xcode; the workflow ships an unsigned simulator build and the Xcode project. | SRS-F-40, FR-MOBILE-04 to FR-MOBILE-07 |
| 7 | The live camera, MediaPipe and microphone paths are covered only by synthetic frames, a fake recogniser and (for snaps on Chromium) generated audio through the browser's fake microphone. WebKit has no fake audio input, so microphone snaps are not tested there. A device check is needed for each release. | SRS-F-10, SRS-F-11, SRS-F-18, SRS-NF-15 |
| 8 | The lattice finger key is stored as plain finger names. Unlike the passcode, it is not hashed. | FR-BOARD-14, SRS-NF-19 |
| 9 | Free-plan hosting loses cloud workspaces when the service restarts or is redeployed (ephemeral disk). The server never expires cloud links, but lasting cloud links need a paid persistent disk. Lifetime links (SRS-F-45) do not depend on the server. | SRS-F-37, SRS-NF-25 |
| 10 | A lifetime link holds the whole shared board, so anyone who has the link can read it; it cannot be revoked once sent. Boards above 100,000 characters fall back to the cloud link or a file. | SRS-F-45 |

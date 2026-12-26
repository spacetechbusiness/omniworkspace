# Omni Workspace: High-Level Design (HLD)

This is the high-level design of Omni Workspace: a hands-and-voice infinite board that stores rules, not raw data. It states the goals and non-goals, the design principles, the major subsystems and how they talk to each other, the editions and packs, the security model, and the strategies for performance, scalability, availability, privacy, accessibility and testing. It ends with the main risks and how the design answers them. Diagrams live in [architecture.md](architecture.md); module-level detail lives in [design-lld.md](design-lld.md).

Last updated: 2026-12-26

## Contents

1. [Goals and non-goals](#1-goals-and-non-goals)
2. [Design principles](#2-design-principles)
3. [Major subsystems](#3-major-subsystems)
4. [Interfaces between subsystems](#4-interfaces-between-subsystems)
5. [Editions](#5-editions)
6. [Packs](#6-packs)
7. [Security model summary](#7-security-model-summary)
8. [Performance strategy](#8-performance-strategy)
9. [Scalability](#9-scalability)
10. [Availability](#10-availability)
11. [Privacy](#11-privacy)
12. [Accessibility](#12-accessibility)
13. [Testing strategy](#13-testing-strategy)
14. [Risks and mitigations](#14-risks-and-mitigations)

---

## 1. Goals and non-goals

### Goals

| # | Goal | How the design meets it |
|---|---|---|
| G1 | Drive a whole workspace by hands and voice, with mouse, touch and keyboard as equals | One executor for every input (`createExecutor`); hands own space, voice owns meaning; Ctrl+K runs any intent |
| G2 | Start minimal, grow on demand | `core` pack always on (notepad, sticky, tasks, calendar); six optional packs, lazy loaded |
| G3 | Work offline and on the device first | Rules engine, parser, gestures and NAHM run in the page; service worker caches the shell; API is optional |
| G4 | Store rules, not raw data | Datasets are encoded to `@omni/multiomni` rules on import; meetings are recurrence rules; the saved document holds rules |
| G5 | Never act on a guess that could hurt | Unclear sentences get top-3 suggestions; RISKY intents never run from a model guess; spoken meetings wait for review; reset needs a confirm |
| G6 | One person can own the app on their device | Owner-only input gates; one-person lock with passphrase and optional passkey; sealed workspace |
| G7 | Same app on desktop, phone, tablet, installed PWA and native shells | One React build per host target; Capacitor shells for Android and iOS; Playwright on five device projects |
| G8 | Bring your own AI | Keys stay in the browser; direct calls or a pass-through relay; the app never holds a shared key |

### Non-goals

- Not a cloud collaboration suite. There is no real-time multi-user editing. Cloud save is last-writer-wins with a version check (409 on conflict).
- Not a biometric authentication product. Hand and voice checks are convenience gates, not locks.
- Not a medical or therapeutic tool. The mind gym and break cues make no health claims.
- Not an AI model host. The app runs a small intent classifier only; larger models are the person's own provider accounts.
- Not a general speech recogniser. The app takes words from the browser or device recogniser.
- Not a store of raw CSV cells or photos. Raw inputs are turned into rules or small derived pictures, then dropped.

---

## 2. Design principles

1. **Minimal core plus packs.** The app opens with four apps. Everything else is a pack with its own folder, manifest and lazy chunks. A pack that is off costs nothing at load time. See [architecture.md section 3](architecture.md#3-pack-architecture).
2. **Hands own space, voice owns meaning.** `HAND_INTENTS` (arrange, zoom, pan, focus, maximize, minimize, restore, fullscreen, close, handmode, lock, unlock) belong to hands. Everything that creates, asks, computes, writes, saves or shares belongs to voice. `SHARED_INTENTS` (dock, dockside, launch, handsens, actionmode, meetapprove, meetreject, tour, mindgym, companion) are open to every channel. The keyboard may run anything (`allowedFor`). A crossed intent is refused with a hint, not silently run.
3. **Rules, not raw data.** A column becomes a few arithmetic, geometric or other segments plus exceptions; statistics come from closed forms. A recurring meeting is one rule with `every` and `count`. The board document is small enough to fit in a link.
4. **Offline first.** All core features run without a network. The API adds cloud save, a share link by id, relays and Omnistack. The service worker serves the shell offline once visited.
5. **Exact rules first, model second, ask third.** `parseCommand` (exact, offline regex rules) reads most sentences. The NAHM context engine reads the rest. When it is not sure it asks (clarify), and it never runs a removing or rejecting intent from a guess.
6. **Owner-only, zero-trust input gate.** With owner-only on, every camera frame and every sentence passes a gate before the executor sees it. With the lock on, nothing is read until it is opened, and nothing is saved in plain text.
7. **Honesty about soft biometrics.** The code says it plainly (`biometrics.js`): the handprint and voiceprint are a convenience gate; a lookalike hand or a good recording can pass. Encryption comes only from the passphrase and the passkey's PRF output.
8. **Undo over confirm.** Layout changes go on an undo stack. A voice-to-action batch can be taken back for 120 s. Only `reset` asks for a spoken confirmation.
9. **Pure logic, thin UI.** Gestures, parser, biometrics, calendar, twin planning, vault, LifePass, mind gym and NAHM are plain functions and classes, tested with `node --test`. React components wire them up.

---

## 3. Major subsystems

| Subsystem | Code | Responsibility |
|---|---|---|
| Shell | `apps/web/src/shell/` | Launch bay, top bar, orb dock grouped by pack, hand rail, palette, suggestions, packs dialog, tour, toasts, share dialog, starfield |
| Board | `apps/web/src/board/` | Infinite board with camera, windows, full screen, stack view, LOD tile overview below zoom 0.3 |
| Packs | `apps/web/src/packs/` | Pack registry and the apps of each pack |
| Input | `apps/web/src/input/` | Camera hands, voice and the ear, finger snap from the microphone, native speech bridge |
| Command core | `apps/web/src/commands/execute.js`, `features.js`, `packs/index.js` | Parse, gate (edition, pack, channel), run, log, suggest, batch, undo |
| State | `apps/web/src/state/` | Synchronous store and reducer, dataset registry, encode worker |
| Security | `apps/web/src/security/`, identity pack `lib/` | Owner profiles and gates, lock state, vault, fractal key tree, passkey, LifePass |
| Libraries | `apps/web/src/lib/`, `ai/`, `learn/` | Calendar and time zones, share links, .omniws, exporters, API client, twin logic, AI adapters and agent, MCP client, lessons, mind gym |
| Hands-voice package | `packages/hands-voice` | Gesture engine, parser, biometrics, voice to action, snap, ergonomics, wellbeing, NAHM |
| Rules engine | `packages/multiomni` | Formulas, segments, `MultiOmni`, codec, virtual columns, spatial grid, rolling rules, analysis |
| Office writers | `packages/office-writers` | `.docx`, `.xlsx`, `.pptx`, `.ics` without dependencies |
| API | `apps/api` | Workspace store, rules endpoints, command endpoint, relays, Omnistack and its key vault, serving the built app |
| Mobile shells | `apps/mobile` | Capacitor projects for Android and iOS around `dist-mobile` |

The subsystems at a glance (detailed component diagrams: [architecture.md section 2](architecture.md#2-containers-and-components)):

```mermaid
flowchart LR
  inputs["Input: hands, voice, snap, mouse, touch, keyboard"]
  gates["Gates: lock, owner-only, edition, pack, channel"]
  core["Command core: parser, NAHM, executor"]
  state["State: store, datasets"]
  ui["Shell, board, pack apps"]
  sec["Security: vault, LifePass"]
  libs["Packages: hands-voice, multiomni, office-writers"]
  api["Optional API on Render"]
  inputs --> gates --> core --> state --> ui
  core --> libs
  state <--> sec
  core -.-> api
  ui --> core
```

---

## 4. Interfaces between subsystems

| From | To | Interface | Contract |
|---|---|---|---|
| Shell, board, palette | Executor | `run(intent)`, `runText(text, 'keyboard')`, `hand(intent)` | Intent objects with `intent` plus slots |
| VoiceController | Executor | `hearSentence(...)` then `runVoice(text)` | Final transcripts only; owner gate first |
| HandsController | Executor | `executor.run(signAction(...))` | Sign map is fixed and context-aware |
| SnapController | Executor | `run({ intent: 'dock', toggle: true })` | One action |
| Executor | Store | `getState()`, `dispatch(action)` | Synchronous; reducer actions listed in the LLD |
| Executor | NAHM | `loadNahm()` then `engine.decide`, `suggest`, `remember`, `noteOutcome` | Lazy chunk; returns `{intent, source, confidence, alternatives}` |
| Executor | UI parts outside React state | `window` CustomEvents (`omni:suggest`, `omni:simple`, `omni:share`, `omni:speak`, `omni:work`, `omni:lock`, ...) | Fire-and-forget; full list in the LLD |
| Store | localStorage or vault | `savedText(state)`, `restoreSaved(saved)`, `sealWorkspace(json)` | Debounced 400 ms |
| App | API | `lib/api.js`: `createWorkspace`, `getWorkspace`, `updateWorkspace` | JSON; `x-omni-token`; `If-Match` version |
| AI pack | Providers | `ai/providers.js` adapters, `ai/agent.js` `runAgent` | BYOK; direct or via `/api/ai/relay` |
| Web package users | `@omni/hands-voice` | `parseCommand`, `parseActions`, `HandEngine`, gates | Pure ESM |
| API | `@omni/hands-voice`, `@omni/multiomni` | Same parser and rules engine as the browser | `/api/command`, `/api/omni/*`, `/api/table/*` |

---

## 5. Editions

Chosen at build time with `VITE_EDITION` (`apps/web/src/features.js`).

| Edition | Apps | Hands | AI | MCP | Data engine | Cloud | Relay | Themes |
|---|---|---|---|---|---|---|---|---|
| server | all 21 kinds | yes | yes | yes | yes | yes | yes | all 13 |
| client | all 21 kinds | yes | yes | yes | yes | no | no | all 13 |
| lite | 13 kinds: doc, sheet, calendar, tasks, note, whiteboard, sticky, lattice, twin, ar3d, templates, assistant, lifepass | yes | no | no | no | no | no | universe, nebula, aurora, light |

`gate(intent, FEATURES)` turns an edition gap into a readable message ("... locked in the Lite edition (unlocked in Client)"). `save` and `share` are never refused: they fall back to local storage and the `.omniws` file. Apps missing from an edition show as locked tiles in the orb.

---

## 6. Packs

| Pack id | Folder | Apps | Intents it owns |
|---|---|---|---|
| core (always on) | `packs/core` | note, sticky, tasks, calendar | none |
| office | `packs/omni_office_pack` | doc, sheet, slides, whiteboard, templates, lattice, import, chart, analysis | template, lattice, lock, unlock, export, demo, virtual, stat, describe, histogram, trend, chart, forecast, correlate, groupby, find, compress, clearink |
| ai | `packs/omni_ai_pack` | ai, aistudio, kaggle | ask, aidiagram, kaggle |
| ar | `packs/omni_ar_pack` | ar3d (plus the Companion overlay) | ar3dmode, ar3dexport, companion |
| assist | `packs/omni_assist_pack` | twin, assistant (plus TwinRunner) | twinassign, twinapprove, twinmode, twinstatus |
| virtual | `packs/omni_virtual_pack` | vlattice | vlattice |
| identity | `packs/omni_identity_pack` | lifepass (plus LockScreen) | lifepass, lockapp |

Packs are switched on by voice ("add ai pack", "all packs", "minimal mode"), the orb, `PacksDialog`, the launch screen or `?packs=all|none|office,ai`. Opening an app turns its pack on.

---

## 7. Security model summary

The full design and threat model are in [securityfeature.md](securityfeature.md).

| Layer | What it does | Strength |
|---|---|---|
| Owner-only hands | `OwnerHandGate` drops hands whose 19-number handprint is not within the owner's tolerance | Convenience gate. A lookalike hand can pass |
| Owner-only voice | `NearFieldGate` requires a near, bright voice; `matchVoice` compares band shape and pitch | Convenience gate. A good recording near the mic can pass |
| One-person lock | Vault with a passphrase (PBKDF2-SHA-256, 600 000 rounds) and an optional passkey PRF mixed into the root by HKDF-Extract; AES-256-GCM leaves | Cryptographic. Without the passphrase (and PRF when enrolled) the sealed data cannot be read |
| Voice liveness at unlock | Three random words from a 256-word list must be heard, then the voice is matched | Raises the bar against replay; still a soft check |
| Unlock backoff | 1, 2, 4 ... up to 60 s after wrong tries, kept across reloads | Slows guessing in the UI |
| LifePass | ECDSA P-256 signed profile, PBKDF2 (200 000 rounds) and AES-256-GCM encrypted QR payload; omni-ID is a hash of the public key | Cryptographic integrity and confidentiality of the QR payload |
| Secrets | AI keys, MCP tokens and the Kaggle token stay in browser storage and are never exported | Depends on the device's own security |
| API | Per-workspace token stored as a SHA-256 hash, constant-time compare; rate limit; security headers; SSRF-guarded relays; Omnistack vault keeps ciphertext only | Server side; standard practice |

Security parameters are listed in [design-lld.md section 9](design-lld.md#9-security-parameters).

---

## 8. Performance strategy

| Technique | Where | Effect |
|---|---|---|
| Lazy chunks | `App.jsx` (`lazy()`), `packs/index.js` (`APPS`), `loadNahm`, `loadVault`, `exporters()` | First paint loads the shell and core only |
| Idle model training | `warmNahm()` uses `requestIdleCallback` (timeout 4 s) | The first unusual sentence has no pause |
| Synchronous store | `createStore` plus `useSyncExternalStore` | No stale reads between back-to-back commands |
| Debounced save | 400 ms timer in `StoreProvider` | One write per burst of changes |
| Visible windows only | `Board` asks an `OmniGrid` spatial index (512-unit cells) | Cost follows what is on screen, not the board size |
| LOD tiles | Below `LOD_ZOOM` 0.3 the board draws tiles on one canvas, cached up to 4096 px a side and 3 000 000 px area | Large boards stay smooth when zoomed out |
| Two-canvas starfield | Still layer painted once per resize; moving stars at 30 fps (20 on touch), paused while busy or hidden, one still frame with reduced motion | Background costs O(N stars) per frame and nothing while the person works |
| O(1) sign latches | Only the latch of the current pose can fire per frame | Sign detection does not grow with the number of signs |
| Ring buffers and running sums | `Ring` (NAHM), `RollingRule` and `RollingMoments` (cursor, pinch median), `VoiceSampler` and `NearFieldGate` sums | Constant memory per hand and per sentence |
| Air-touch target cache | `makeTargets()` caches visible controls for 200 ms | DOM queries do not run every frame |
| Off-thread encode | `encode.worker.js` | CSV to rules does not block the UI |
| Downsampled pitch | `voiceear.js` autocorrelates a 4x downsampled buffer | About 16x cheaper than the raw buffer (code comment) |

Big-O of the hot paths (from the code comments):

| Path | Cost per event |
|---|---|
| `HandEngine.update` | O(h x 21) landmark math plus O(T) air-touch targets, h hands, T targets |
| `OwnerHandGate.filter` | O(h x 21) |
| `voiceFrame` | O(F) for F frequency bins; `pitchOf` O(N x L) on the downsampled buffer |
| `NearFieldGate.add`, `VoiceSampler.add` | O(1) and O(24) |
| `parseCommand` | one pass of fixed regexes, O(n) in the sentence |
| `parseActions` | O(n) to parse, then one action each |
| `IntentModel` forward pass | O(a x H + H x C), a active features, H = 64 hidden, C classes |
| `ContextEngine.decide` | parser O(n) plus one forward pass plus a few re-parses |
| `occurrences` (calendar) | O(1) to find the first index plus O(visible) |
| Vault leaf key | O(depth) HKDF calls; root costs one PBKDF2 |
| `seal`, `open` | O(n) in the plaintext |

Performance budgets and device results are in [quality-performance.md](quality-performance.md).

---

## 9. Scalability

- **Data size.** Rules scale with structure, not row count. A virtual column can describe 10^12 rows from one rule (`create virtual AP 5 3 a trillion rows`); only visible values are computed.
- **Board size.** Rendering follows the viewport through `OmniGrid` and LOD tiles. The performance suite exercises a 500-window board ([testing.md](testing.md)).
- **Share size.** A lifetime link carries the board itself up to `LINK_MAX` (100 000 characters). Larger boards use the cloud link or an `.omniws` file. QR codes are offered up to `QR_MAX` (2900).
- **API.** One Render instance. The rate limiter and the Omnistack vault are in memory; the workspace store is one JSON file per workspace with a 200-entry cache. Scaling out would need a shared store and a shared limiter; that is not in scope today.
- **Users.** Most work happens on the person's device, so server load grows only with cloud saves, relays and Omnistack calls.

---

## 10. Availability

- **Offline.** The service worker serves the shell once visited. Everything except cloud save, the cloud link, relays, Omnistack, live feeds and AI calls works without a network.
- **Cold starts.** The Render free plan sleeps when idle. `warmApi` pings `/api/health` when the app opens, before the first save.
- **Graceful fallbacks.** No API URL: save stays local, share uses the lifetime link or a file. No camera: a toast says mouse, touch, voice and Ctrl+K still work. Microphone blocked: always-on voice turns off with instructions. No WebAuthn or PRF: the lock uses the passphrase (and voice check) only. No `CompressionStream`: links and LifePass use uncompressed JSON.
- **Recognizer restarts.** Always-on voice restarts after the browser ends a session, with back-off of 0.3 s doubling to 8 s after quick failures.
- **Data durability.** Local data lives in browser storage. Free-plan cloud saves are lost on redeploy (stated in `render.yaml`); a paid disk is the documented option.

---

## 11. Privacy

- Camera frames and microphone audio are processed in the page and never sent.
- The ear keeps only running sums for one sentence and resets after each verdict.
- Photos are never kept: the twin keeps a stylised hologram, LifePass keeps a 24 by 24 grey and depth avatar.
- Secrets (AI keys, MCP tokens, Kaggle token) stay in `omni.ai.secrets.v1` and are scrubbed from every export, share link and cloud document.
- Owner profiles are kept out of exports, the cloud and share links, and move into the vault once the lock is set up.
- Share links put the board after `#`, which browsers do not send to servers. A shared board carries no settings, AI components, MCP servers or twin.
- Live feeds are plain public GETs and start only on request.

---

## 12. Accessibility

- **Keyboard first-class.** Ctrl+K (Cmd+K) opens the palette, which may run any intent regardless of channel. Ctrl+Z and Ctrl+Shift+Z undo and redo. Space is push-to-talk. Esc leaves full screen.
- **Reduced motion.** The starfield draws one still frame; the launch warp is shortened; CSS has `prefers-reduced-motion` rules.
- **Level of detail.** Below zoom 0.3 windows become readable tiles; `fit` prefers one readable window on small screens.
- **Stack view.** "stack view" shows every app full width in one column, by category, for narrow screens or linear reading.
- **Motor comfort.** Three hand sensitivity levels; dwell time adapts (`ComfortModel`) between per-level bounds; destructive controls need a longer hold; one press per cool-down.
- **Speech help.** Top-3 suggestions after an unclear sentence; after three misses, short phrases with say-it-like spellings.
- **Semantics.** Dialogs use `role="dialog"` and labels; toggles use `aria-pressed`; the comms line is `aria-live="polite"`.
- **Themes.** A light theme alongside the dark space themes.

---

## 13. Testing strategy

| Layer | Tool | Scope |
|---|---|---|
| Unit | `node --test` in every workspace | Rules engine, parser, gestures, snap, ergonomics, biometrics and voice to action, NAHM, Office writers, API and relays, Omnistack, calendar, AI adapters, .omniws, share links, packs and lessons, fractal vault, LifePass, twin, photo to 3D, templates and Kaggle, virtual lattice |
| Functional end-to-end | Playwright, projects `web`, `lite`, `phone` (Pixel 7), `iphone` (iPhone 15), `ipad` (iPad Pro 11) | The built app against the real API |
| Performance end-to-end | Playwright `perf-*` projects, one worker | Load, commands, large boards, data engine, hands cost, memory |

Test seams built into the app:

- `?fresh` (empty workspace), `?nosw` (no service worker), `?fakehands` (no camera), `?fakevoice` (synthetic speaker), `?packs=` (pack set).
- `window.__omni` with `run`, `say`, `ear`, `snap`, `state`, `dispatch`, `presence`, `edition`, `executor`.
- `window.__omniHands(frames, t)` feeds synthetic landmarks from `syntheticHand`.
- `data-testid` on every control the tests touch.

Method and history are in [testing.md](testing.md); the latest numbers are in [test-results.md](test-results.md).

---

## 14. Risks and mitigations

| Risk | Impact | Mitigation in the design |
|---|---|---|
| Speech recognisers mishear | Wrong or no action | Exact rules first; NAHM fallback; top-3 suggestions; simple phrases after three misses; RISKY intents never run from a guess; spoken meetings wait for review |
| A model guess removes data | Data loss | `RISKY` set (unschedule, meetreject, taskdelete, close, closeall, clear, reset, twinreject, undo) always goes to clarify when the source is the model |
| Soft biometrics spoofed | Someone else drives the app | Documented as a convenience gate; the lock is cryptographic; voice liveness words at unlock |
| Forgotten passphrase | Sealed workspace cannot be opened | By design nothing that rebuilds a key is stored; the UI asks for the passphrase twice at setup |
| No passkey PRF on the device | Passphrase is the only factor | Detected at setup and stated in the UI; the passkey is then a presence gate |
| Browser storage limits or private mode | Save fails | Rules keep documents small; every storage call is in try/catch; profiles live for the session |
| Free Render plan | Slow first call, lost cloud saves | `warmApi`; local save is primary; paid disk documented |
| External CDN for MediaPipe | Hands unavailable offline or if the CDN fails | Clear toast; every other input still works |
| Hands bypass the channel gate | Signs call `executor.run` directly | The sign map is fixed in `signAction` and maps only to opening core apps, approving, focus, layout, minimize, action mode and undo; the lock gate and the owner gate run first in `feed` |
| Single API instance | Limits on scale | Most work is client side; stateless endpoints except the store and vaults |
| Cloud save conflicts | Overwrite | `If-Match` version; the API returns 409 and the app explains it |
| Brain-training claims | Misleading users | No medical claims; break cues are optional; see [wellness-neuroscience.md](wellness-neuroscience.md) |

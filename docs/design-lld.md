# Omni Workspace: Low-Level Design (LLD)

This is the low-level design of Omni Workspace. For each module it gives the file path, the responsibility, the public API with signatures, the data structures and the algorithms with their time and space cost. It then lists the shared contracts: the store state and reducer actions, the window, meeting and task objects, the `window` CustomEvent bus, every localStorage key, the intent catalogue with its channel and pack owners, the hand-sign map, the NAHM thresholds, the security parameters, error handling and the test-id conventions. Every value is read from the code. The high-level view is in [design-hld.md](design-hld.md); diagrams are in [architecture.md](architecture.md).

Last updated: 2026-12-26

## Contents

1. [Module reference: apps/web](#1-module-reference-appsweb)
2. [Module reference: packages](#2-module-reference-packages)
3. [Module reference: apps/api](#3-module-reference-appsapi)
4. [State shape and reducer](#4-state-shape-and-reducer)
5. [Event bus](#5-event-bus)
6. [Storage keys](#6-storage-keys)
7. [Intent catalogue](#7-intent-catalogue)
8. [Hand signs, gestures and NAHM thresholds](#8-hand-signs-gestures-and-nahm-thresholds)
9. [Security parameters](#9-security-parameters)
10. [Error handling](#10-error-handling)
11. [Test-id and test-hook conventions](#11-test-id-and-test-hook-conventions)

Paths starting with `src/` are under `apps/web/src/`.

---

## 1. Module reference: apps/web

### 1.1 `src/App.jsx`

**Responsibility.** Root component. Creates the executor, wires lock events, opens share and LifePass links, sets theme classes, keyboard shortcuts, test hooks, and mounts lazy parts.

**Behaviour.**

- `executor = createExecutor(() => ref.current, dispatch)` where `ref.current` is a getter over `getState()`.
- Listens to `omni:lock`, `omni:vault-setup`, `omni:vault-disabled`, `omni:importws`, `omni:share`.
- `#lp=...` after launch opens the LifePass window (tab `profile`, prop `open`). `#w=...` decodes a lifetime link and imports it (after `saveShareBackup`). `?ws=<id>` loads a cloud workspace (server edition).
- Lazy: `HandsController`, `ShareDialog`, `TwinRunner` (assist pack on), `LockScreen` (when locked), `Companion` (AR pack on and `settings.companion.on`).
- Keys: Ctrl/Cmd+K palette; Esc closes palette or full screen; Ctrl/Cmd+Z undo, with Shift redo (also emits `omni:undo`).
- `window.__omni = { run, say, ear, snap, state, dispatch, presence, edition, executor }`.

### 1.2 `src/state/store.jsx`

**Responsibility.** The single store, reducer, persistence and restore.

| Export | Signature | Notes |
|---|---|---|
| `initialState` | object | See section 4 |
| `reducer` | `(s, a) => s` | Pure; returns the same object when nothing changes |
| `restoreSaved` | `(saved) => statePatch` | Validates settings (see 4.2), rebuilds datasets, re-queues `working` twin jobs |
| `savedText` | `(state) => string` | `JSON.stringify({ ...workspaceDoc(state), settings, cloud })` |
| `workspaceDoc` | `(s) => doc` | `{v: 1, title, windows, camera, settings: {theme, apiUrl}, aiComponents, mcpServers (id, name, url, enabled), meetings, tasks, twin, datasets}` |
| `viewCenter` | `(s) => {x, y}` | World coordinates of the viewport centre |
| `StoreProvider` | component | Creates the store once; `?fresh` skips load; `?packs=` sets packs |
| `useStore` | `() => {state, dispatch, getState}` | |
| `WINDOW_KINDS` | string array | Keys of `SIZES` (21 kinds) |

**`createStore(init)`** (not exported): `{ getState, dispatch, subscribe }`. `dispatch(a)` applies the reducer synchronously, and notifies subscribers only when the state object changed. React reads it with `useSyncExternalStore(subscribe, getState)`. Cost: O(reducer) + O(subscribers).

**Persistence.** A 400 ms debounced effect on `windows, camera, datasets, settings, cloud, meetings, tasks, aiComponents, mcpServers, twin`:

- no vault: `localStorage.setItem('omni.workspace.v1', savedText(state))`;
- vault set up and unlocked: `vault.sealWorkspace(savedText(state))`;
- vault set up and locked: nothing.

`load()` returns `null` when a vault is set up, so nothing plain loads before unlock. `animating` clears after 450 ms.

**Undo model.** `withHistory(s, next)` pushes `snapshot(s) = {windows, camera}` and keeps the last 41 entries (`slice(-40)` plus the new one). Undo and redo restore layout only. Meetings, tasks and datasets are not on the undo stack; voice-to-action batches have their own undo (1.3).

### 1.3 `src/commands/execute.js`

**Responsibility.** The one executor for every input.

| Export | Signature | Notes |
|---|---|---|
| `createExecutor` | `(getState, dispatch) => Executor` | |
| `loadNahm` | `() => Promise<{m, engine}>` | Memoised dynamic `import('@omni/hands-voice/nahm')`; `engine = new m.ContextEngine({ parse: parseCommand })` |
| `warmNahm` | `() => void` | Trains the model on idle (`requestIdleCallback`, timeout 4000 ms, else `setTimeout` 1500 ms); skipped when `navigator.webdriver` |
| `appContext` | `(state, extra) => app` | `{focusKind, pendingMeetings, twinAwaiting, actionMode, ...extra}`; O(meetings + jobs) |
| `activeContext` | `(state) => ctx` | `{focus, datasetId, ds, column, numeric, columns}` |
| `MAX_TRIES` | `3` | Misses in a row before simple phrases |
| `SIMPLE_PHRASES` | array of `{say, sounds}` | Six short phrases with say-it-like spellings |

**Executor object.**

| Method | Signature | What it does |
|---|---|---|
| `run` | `async (intent) => string` | The big `switch (intent.intent)`; dispatches actions; returns a result message |
| `runText` | `async (text, source = 'keyboard', forced = null) => {intent, result, refused?, clarify?, simple?, attempt?}` | Parse, NAHM fallback, gates, run, log |
| `runActions` | `async (text, source = 'voice') => {actions, results, result}` | Voice to action batch |
| `runVoice` | `(text) => Promise` | `settings.voiceAction ? runActions : runText(text, 'voice')` |
| `pickSuggestion` | `async (i, source = 'keyboard')` | Runs option i (0 to 2) of the last clarify |
| `suggestions` | `() => miss` | Current clarify state |
| `undoBatch` | `() => string` | Removes the last batch's meetings, tasks and windows |
| `hasBatch` | `() => boolean` | A batch younger than 120 s exists |
| `hand` | `(intent) => Promise` | Runs a hands-rail intent and logs it with source `hands` |
| `loadDemo` | `async () => string` | Builds the sales demo (57,600 rows) and encodes it to rules |
| `centerWorld` | `() => {x, y}` | `viewCenter(getState())` |

**`runText` algorithm.** O(n) parse plus at most one NAHM forward pass.

```mermaid
flowchart TB
  start["runText(text, source, forced)"]
  locked{"appLocked()?"}
  pick{"miss options shown and text matches PICK?"}
  parse["intent = forced or parseCommand(text, columns)"]
  concrete{"concrete(intent)? not dictate, none, or ask below 0.7"}
  decide["engine.decide(text, appContext)"]
  clar{"source clarify, or model guess of a RISKY intent?"}
  miss{"n above MAX_TRIES?"}
  sugg["engine.suggest 3, emit omni:suggest, toast, log clarify"]
  simple["emit omni:simple and omni:speak, reset miss, log simple"]
  take["use model or memory reading when concrete"]
  edition{"gate(intent, FEATURES) message?"}
  pack{"intentPack on?"}
  chan{"allowedFor(intent, channel) or voice dictate?"}
  run["run with source channel, clearMiss, engine.remember"]
  refuse["toast hint, log refused"]
  start --> locked
  locked -->|"yes"| lockedout["return locked"]
  locked -->|"no"| pick
  pick -->|"yes"| picked["pickSuggestion(i)"]
  pick -->|"no"| parse --> concrete
  concrete -->|"yes"| edition
  concrete -->|"no"| decide --> clar
  clar -->|"yes"| miss
  miss -->|"no"| sugg
  miss -->|"yes"| simple
  clar -->|"no"| take --> edition
  edition -->|"blocked"| refuse
  edition -->|"ok"| pack
  pack -->|"off"| refuse
  pack -->|"on"| chan
  chan -->|"no"| refuse
  chan -->|"yes"| run
```

The miss counter `n` is `miss.n + 1` when the previous miss was less than `MISS_WINDOW` (3 minutes) ago, else 1. `PICK` matches "1", "two", "the third one", "pick the second", "go with one" and similar.

**`runActions` algorithm.** `parseActions` is O(n) in the sentence. Before running, it records sets of window, meeting and task ids. Each action is gated like `runText` (edition, pack, `allowedFor(..., 'voice')`) and run with `source: 'voice'`. After the loop it diffs the state, O(w + m + t), to build `lastBatch = {at, windows, meetings, tasks}`, appends one entry to the note with `props.voiceLog` (or opens a "Voice actions" note), and emits `omni:work` on and off around the loop. A single clause, or no clause, falls back to `runText`.

**Safety rules inside `run`.**

- `RISKY = {unschedule, meetreject, taskdelete, close, closeall, clear, reset, twinreject, undo}` never runs from a model guess (handled in `runText`).
- `reset` arms a 30 s window; only `confirm reset` inside it erases.
- `undo` takes back the last batch when it is younger than 120 s, else a layout undo.
- `schedule` with `source === 'voice'` (or `intent.review`) creates `status: 'pending'` with `heard: intent.text`.
- A bare `twinapprove` ("approve") settles pending meetings first when there are any.
- `share` tries a lifetime link; if it is longer than `LINK_MAX` it uses the cloud link, or exports `.omniws` when there is no API.

### 1.4 `src/features.js`

| Export | Signature or value |
|---|---|
| `EDITION` | `'server' \| 'client' \| 'lite'` from `VITE_EDITION`, default `server` |
| `THEMES` | `universe, galaxy, multiverse, omniverse, nebula, aurora, blackhole, pulsar, deepfield, solar, cosmicweb, comet, light` |
| `EDITIONS` | `{server, client, lite}`: `{label, apps, hands, ai, mcp, data, cloud, relay, themes}` |
| `FEATURES` | `EDITIONS[EDITION]` |
| `hasApp` | `(kind, ed = FEATURES) => boolean` |
| `unlockedIn` | `(kindOrFeature) => 'Lite' \| 'Client' \| 'Server' \| null` |
| `gate` | `(intent, ed = FEATURES) => string \| null` |

`gate` needs: `ask, aidiagram` need `ai`; `demo, virtual, stat, describe, histogram, trend, chart, forecast, correlate, groupby, find, compress` need `data`; `hands` needs `hands`; `save, share` need `cloud` but return `null` (local fallback). It also checks `kaggle` and `templates` apps, `open` of an app the edition lacks, and themes.

### 1.5 `src/packs/index.js` and `packs/*/pack.js`

**Manifest shape.** `{ id, name, label, icon, blurb, always?, aliases?, apps: { kind: { label, icon, group, load: () => Promise<Component> } }, intents: string[] }`.

| Export | Signature | Cost |
|---|---|---|
| `PACKS` | `[core, office, ai, ar, assist, virtual, identity]` | |
| `PACK_BY_ID` | id to manifest | |
| `OPTIONAL_PACKS` | ids except core | |
| `APP_META` | kind to `{label, icon, group, pack}` | built once |
| `APPS` | kind to `React.lazy` component | built once |
| `packOf` | `(kind) => packId \| null` | O(1) |
| `intentPack` | `(intent) => packId \| null` | O(1) |
| `packOn` | `(settings, id) => boolean` | O(1) |
| `packApps` | `(id, ed) => kinds` | O(apps) |
| `availablePacks` | `() => PACKS` | |
| `appOn` | `(kind, settings, ed) => boolean` | O(1) |
| `packsFor` | `(windows) => {packId: true}` | O(w) |
| `packFromWords` | `(text) => packId \| null` | O(packs x names) |
| `packsFromQuery` | `(value) => packs \| null` | `all`, `none` or `core`, or a comma list |

### 1.6 `src/input/HandsController.jsx`

**Responsibility.** Camera to `HandEngine` to board actions.

| Export | Signature |
|---|---|
| `signAction` | `(name, state, { paletteOpen = false } = {}) => {intent...} \| {event} \| {close} \| null` (O(1) plus O(meetings + jobs) for the context) |
| `HandsController` | `({executor, palette, closePalette})` |

**Pipeline per video frame.** `HandLandmarker.detectForVideo` (MediaPipe tasks-vision 1.5.0, GPU delegate with CPU fallback, `runningMode: 'VIDEO'`, `numHands` 4 with owner-only, else 2) then `feed(frames, t, aspect)`:

1. `appLocked()` means `eng.update([], t)` and return.
2. Emit `omni:hand-frame` with the first raw hand (enrolment, launch meter, lattice finger keys, twin presence).
3. With `settings.ownerOnly`, `ownerHandGate().filter(frames, aspect)`; emit `omni:hands-refused` at most every 4000 ms when hands were dropped.
4. `eng.update(mine, t)`.

**`onAction` handling.** `cursor` moves a `div.hand-cursor`; `press` clicks the target element; `grab*` and `stroke*` become synthetic `PointerEvent`s (`pointerId` 7301, `pointerType: 'pen'`) so windows, sheets and the whiteboard react as to a mouse; a pinch on a window body carries the window by its title bar unless it is inside `.win-resize`, `.win-title` or `[data-hand-own]`; `pan*` and `zoom*` and `stretch*` change the camera (zoom clamped 0.12 to 3); `scrollMove` dispatches a `WheelEvent` (`deltaY = dy * 4`); `snap` toggles the dock; `sign`, `swipe`, `clap` go through `signAction`.

**Air-touch targets.** `makeTargets()` returns visible `button:not([disabled]), [data-air], label.tool, a.tool`, cached 200 ms; ids are stable per element through a `WeakMap`. Elements matching `.danger, [data-deliberate]` are marked `deliberate` (longer hold).

### 1.7 `src/input/VoiceController.jsx`, `voiceear.js`, `speech.js`

| Export | Signature | Notes |
|---|---|---|
| `ear` | `createEar({ fake })` | One ear for the app; `?fakevoice` makes it synthetic |
| `hearSentence` | `(executor, getState, dispatch, text) => Promise` | Lock check, owner gate (`ear.verdict()`), then `executor.runVoice(text)`; refused sentences are logged with `intent: 'owner'` and emit `omni:voice-refused` |
| `VoiceController` | `({executor})` | Web Speech or `NativeSpeech`; `interimResults` and `continuous` true; push-to-talk (Space, the talk button, `omni:voice-start` and `omni:voice-stop`) and always-on (`settings.voice`) |
| `createEar` | `({fake}) => {start, stop, speak, take, verdict, reset, live}` | `voiceear.js` |
| `SPEAKERS` | `{owner, other, far}` synthetic speakers | test voices |
| `recognizer` | `() => Constructor \| null` | `speech.js`; `NativeSpeech` inside Capacitor |
| `NativeSpeech` | class | Same surface as Web Speech; a phrase is final when the recognizer stops or words are unchanged for `SETTLE_MS` 1100 ms |
| `isNativeApp` | `() => boolean` | `window.Capacitor.isNativePlatform()` |

**Ear algorithm.** With owner-only and voice on, `ear.start()` opens the microphone (`echoCancellation: true, noiseSuppression: false, autoGainControl: false`), an `AnalyserNode` with `fftSize` 2048 and smoothing 0, and every 40 ms (25 per second) computes `voiceFrame(freq, rate, fftSize)` (O(F), F = 1024 bins) and `pitchOf(downsample(time, 4), rate / 4)` (O(N x L) on 512 samples). Frames feed `NearFieldGate.add` and `VoiceSampler.add`. `verdict()` returns `ownerVoiceVerdict(sampler.sample(), near.verdict())` and resets the sums (the room noise floor carries over). Memory: O(24) per sentence plus at most 2000 pitch values.

**Restart policy.** After a normal end: restart in 50 ms. After quick failures (ended within 2 s): wait `min(8000, 300 x 2^(fails - 1))` ms. `not-allowed` before any user gesture waits for the first click or key; after a gesture it switches always-on off with a toast.

### 1.8 `src/input/SnapController.jsx`

Microphone with all processing off, `AnalyserNode` `fftSize` 1024, polled every 16 ms into `SnapDetector.update(buf, now)`. A snap runs `{intent: 'dock', toggle: true}`. A suspended `AudioContext` resumes on the next pointer, key or touch.

### 1.9 `src/security/owner.js` and `src/security/lockstate.js`

| Export | Signature | Notes |
|---|---|---|
| `getOwner` | `() => {hand?, voice?, sealed?}` | Cached read of `omni.identity.v1` |
| `setOwner` | `(patch)` | Writes plain unless `sealed` (then removes the plain key) |
| `clearOwner` | `()` | |
| `onOwner` | `(f) => unsubscribe` | |
| `loadSealedOwner` | `(profiles)` | Profiles from the vault, kept in memory only |
| `ownerHandGate` | `() => OwnerHandGate \| null` | Cached until the profile changes |
| `nearGate` | `() => NearFieldGate` | Fresh gate per listening session, with the voice profile |
| `ownerVoiceVerdict` | `(sample, near) => {ok, reason, ...}` | `far` when not near; passes without a voiceprint |
| `vaultSetUp` | `() => boolean` | `!!localStorage['omni.vault.v1']`; O(1) |
| `appLocked` | `() => boolean` | Starts as `vaultSetUp()` |
| `setAppLocked` | `(v)` | Notifies subscribers |
| `onLockChange` | `(f) => unsubscribe` | |
| `loadVault` | `() => Promise<module>` | Dynamic import of the identity pack's `vault.js` |

### 1.10 Identity pack: `packs/omni_identity_pack/lib/`

**`fractal.js`**

| Export | Signature | Cost |
|---|---|---|
| `PBKDF2_ROUNDS` | `600_000` | |
| `randomBytes` | `(n) => Uint8Array` | `crypto.getRandomValues` |
| `normalizePassphrase` | `(p) => string` | NFKC, lower case, single spaces, trimmed |
| `toB64`, `fromB64` | base64url without padding | O(n) |
| `deriveRoot` | `async ({passphrase, salt, prf = null, iterations}) => Uint8Array(32)` | one PBKDF2; then `HMAC-SHA-256(prf, stretched)` when PRF is present; salt at least 16 bytes |
| `deriveNode` | `async (parent, path, salt) => Uint8Array(32)` | HKDF-SHA-256 with info `omni/<path>`; salt at least 16 bytes |
| `deriveLeaf` | `async (root, path, salts) => Uint8Array(32)` | O(depth) |
| `aesKeyFrom` | `(bytes) => CryptoKey` | non-extractable AES-256-GCM |
| `seal` | `async (key, plaintext, aad = '') => {iv, ct}` | fresh 12-byte IV; O(n) |
| `open` | `async (key, {iv, ct}, aad = '') => Uint8Array` | throws on any change; O(n) |
| `WORDS` | 256 words | one random byte picks one word |
| `randomChallenge` | `(n = 3) => string[]` | |
| `canonical` | `(x) => string` | sorted-key JSON |
| `omniId` | `async (publicJwk) => 'XXXX-XXXX-XXXX-XXXX-XXXX'` | base32 of SHA-256 of the canonical public JWK, first 20 characters |

**`vault.js`** (state `mem = {root, vault}` in memory while unlocked)

| Export | Signature | Notes |
|---|---|---|
| `VAULT_KEY`, `SEALED_WS_KEY`, `PLAIN_WS_KEY` | `omni.vault.v1`, `omni.workspace.sealed.v1`, `omni.workspace.v1` | |
| `setup` | `async ({passphrase, passkey = null, owner = null, voiceGate = false, iterations}) => {ok}` | Normalised passphrase at least 8 characters |
| `unlock` | `async ({passphrase, prf = null}) => {ok}` | Proves keys on `check`; errors listed in section 10 |
| `lock` | `() => void` | Zero-fills `root` and `vault`, drops them |
| `isSetUp`, `isLocked`, `isUnlocked` | `() => boolean` | |
| `sealWorkspace` | `async (json, {removePlain = true}) => true` | Leaf `vault/workspace`, aad `workspace` |
| `openWorkspace` | `async () => string \| null` | |
| `sealOwner`, `openOwner` | profiles in leaf `vault/owner`, aad `owner` | |
| `sealItem`, `openItem` | `(id, text)`, `(id)` | Leaf `vault/items/<id>`, aad `item:<id>` |
| `disable` | `async () => {workspace, owner}` | Deletes the vault, returns plaintext for plain storage |
| `getMeta`, `onVaultChange` | | |

`nodeKey(path)` creates a fresh 16-byte salt for a new leaf and stores it in `meta.nodes`.

**`passkey.js`**

| Export | Signature |
|---|---|
| `passkeySupported` | `() => boolean` |
| `register` | `async ({name}) => {credentialId, prfSalt, prf, prfSupported} \| {unsupported}` |
| `assert` | `async ({credentialId, prfSalt}) => {ok, prf} \| {unsupported}` |

**`lifepass.js`**

| Export | Signature |
|---|---|
| `LP_PREFIX`, `LP_HASH`, `LP_ROUNDS`, `LP_KEY_STORE` | `'LP1.'`, `'#lp='`, `200_000`, `'omni.lifepass.v1'` |
| `makeIdentity` | `async () => {publicJwk, privateJwk, omniId}` |
| `signProfile` | `async (fields, identity) => profile` (name cut to 60 characters) |
| `verifyProfile` | `async (profile) => {signed, idMatches, valid}` |
| `encodeLifePass` | `async (profile, passphrase, {iterations}) => 'LP1.' + base64url(salt16, iv12, ct)` |
| `decodeLifePass` | `async (payload, passphrase, {iterations}) => {profile, signed, idMatches, valid}` |
| `lifePassLink`, `isLifePassHash` | link helpers |
| `shrinkAvatar` | `(a) => a \| null` (box average by half; null at 8 px or less) |
| `makeLifePass` | `async (fields, identity, passphrase, {base, maxLen = 2900, iterations}) => {profile, payload, link}` |
| `sealIdentity`, `openIdentity` | private JWK under PBKDF2 and AES-GCM, aad `lifepass-key` |
| `avatarFromImage` | `async (img, size = 24) => {w, h, gray, depth}` |

**Profile payload.** `{v, name, omniId, created, avatar?: {w, h, gray, depth}, voice?: {bands, f0}, hand?: {v}, publicKey, sig}`. Inner bytes start with `0x7a` (`z`, deflate-raw) or `0x6a` (`j`, plain JSON). `makeLifePass` loops sign, encode, measure, shrink until the link is at most `maxLen` (throws "profile too large for a QR code" when it cannot).

**`LockScreen.jsx`.** Passkey first (when registered), voice challenge of three `randomChallenge` words (3.5 s listening, when `voiceGate`), then `vault.unlock`, `openOwner`, `matchVoice` (mismatch re-locks), `loadSealedOwner`, `openWorkspace`, `onUnlock`. Wrong tries raise `omni.vault.fails` and set `omni.vault.fails.until = now + waitFor(n)` with `waitFor(n) = min(60000, 1000 x 2^(n - 1))`.

### 1.11 `src/lib/calendar.js`

A meeting is a rule: occurrence k starts at `start + k x step` in local time.

| Export | Signature | Cost |
|---|---|---|
| `stepDays` | `(m) => 1 \| 1.4 \| 7 \| 0` | O(1) |
| `countOf` | `(m) => number` | O(1) |
| `dayOffset` | `(m, k) => days`; weekdays: `7 x floor((w + k) / 5) + ((w + k) mod 5) - w` | O(1) |
| `occurrenceStart` | `(m, k) => ms` | O(1) |
| `occurrences` | `(m, from, to) => [{...m, k, at, end}]` | O(1) to the first index, then O(visible) |
| `agenda` | `(meetings, from, to)` | O(sum of visible) plus sort |
| `startOfDay`, `startOfWeek`, `addDays`, `resolveDay` | day helpers | O(1) |
| `findFreeSlot` | `(meetings, day, minutes, {workStart = 9, workEnd = 18, notBefore = 0, grid = 15})` | O(occurrences that day) |
| `conflicts` | `(meetings, candidate)` | O(occurrences in the span) |
| `meetingFromIntent` | `(intent, meetings, now, id) => {meeting, clash}` | No time: first free slot today (after now), then tomorrow, else 09:00 tomorrow; `in N minutes` rounds up to 5 minutes; a weekday series starting on a weekend moves to Monday |
| `zoneOffset` | `(zone, t) => minutes east of UTC` | via `Intl.DateTimeFormat` with `timeZone`; no zone tables |
| `zonedTime` | `(y, mo, d, h, m, tz) => ms` | two passes settle DST edges |
| `formatZoned` | `(t, tz) => 'HH:MM LABEL'` | |
| `formatTime`, `formatDay`, `ruleSavings` | | |

Time-zone phrases come from `parseZone` in `commands.js`: `UTC+5:30`, `GMT-8`, abbreviations after a time ("3 pm IST"), and place names ("10 London time", "4 pm New York time").

### 1.12 `src/lib/sharelink.js`, `src/lib/omniws.js`

| Export | Signature | Notes |
|---|---|---|
| `LINK_PREFIX`, `LINK_MAX`, `QR_MAX` | `'#w='`, `100_000`, `2900` | |
| `shareBase` | `(loc) => url` | Native apps use the public site URL |
| `shareDoc` | `(state, opts)` | `.omniws` cut to windows, camera, meetings, tasks, datasets |
| `encodeFragment` | `async (state, opts) => '#w=z' + base64url(deflate-raw)` or `'#w=j' + base64url(json)` | |
| `lifetimeLink` | `async (state, {base}) => url` | |
| `isShareFragment`, `decodeFragment` | | Decode validates via `parseOmniws`, then drops settings, AI components, MCP servers and twin |
| `saveShareBackup`, `takeShareBackup` | `omni.beforeshare.v1` | "restore previous workspace" |
| `OMNIWS_FORMAT`, `OMNIWS_VERSION`, `OMNIWS_MIME` | `'omniws'`, `1`, `'application/vnd.omniworkspace+json'` | |
| `buildOmniws` | `(state, {edition, now})` | `scrub()` drops keys matching `/(api[_-]?key\|token\|secret\|password\|authorization)/i` (except `tokens`), depth limit 12 |
| `omniwsText`, `parseOmniws` | | Parse rejects wrong format and newer versions; filters malformed windows, meetings, tasks, AI components and MCP servers |

### 1.13 Other web modules

| Module | Responsibility | Key API |
|---|---|---|
| `src/lib/api.js` | REST client | `apiBase(settings)`, `warmApi(base)`, `api.{health, createWorkspace, getWorkspace, updateWorkspace, analyze, command}`; 60 s default timeout; errors carry `status` |
| `src/lib/exporters.js` | Office and canvas exports (lazy) | `exportDoc(win)`, `exportSheet(win, state)`, `exportTasks(tasks)`, `exportSlides(win)`, `exportCalendar(meetings)`, `exportCanvasPNG(canvas, title)`, `chartFromDataset(id, col)` |
| `src/lib/twin.js` | Twin logic, pure | `TWIN_MODES`, `planJob(task, {columns, hasAI})` (command, ai or manual), `newJob`, `isPresent` (visible and input under 60 s or a hand seen under 10 s), `shouldStart`, `commandStep`, `welcomeBack`, `hologram`, `twinId` |
| `src/ai/keys.js` | BYOK secrets | `loadSecrets`, `saveSecrets`, `getKey`, `setKey`, `getMcpToken`, `setMcpToken`, `forgetAll`, `mask` |
| `src/ai/agent.js` | Agent loop | `runAgent({provider, key, model, system, prompt, tools, approve, onEvent, maxSteps = 8, adapter, relay, effort, signal})`, `validate` |
| `src/ai/providers.js` | Adapters for claude, openai, grok, gemini | `PROVIDERS`, `createAdapter`, `listModels` |
| `src/ai/mcp.js`, `ai/tools.js` | MCP client and workspace tools | `McpClient`, `workspaceTools`, `mcpTools`, `pickTools`, `DEFAULT_SYSTEM` |
| `src/state/datasets.js` | Dataset registry (rules in memory, metadata in state) | `addCSV`, `addCSVAsync` (worker), `addTable`, `addVirtual`, `getColumn`, `columnMeta`, `serializeDatasets`, `hydrateDatasets`, `exportCSV`, `formatNumber`, `formatBytes` |
| `src/learn/content.js` | Lessons | `LESSONS`, `GESTURE_GUIDE`, `lessonFor(topic)` (Map lookup, O(1) per word) |
| `src/learn/mindgym.js` | Mind gym logic | `GYM_SIGNS`, `rng(seed)`, `makeSequence`, `scoreAnswer`, `nextSpan`, `mirrorPattern`, `calibration`, `breathTarget(t, bpm = 6)` |
| `src/board/Board.jsx` | Board | `OmniGrid` visibility; `LodCanvas` below `LOD_ZOOM` 0.3; `MAX_LOD_PX` 4096; `MAX_LOD_AREA` 3,000,000 |
| `src/shell/Starfield.jsx` | Background | Still canvas once per resize; moving canvas O(N) per frame at 30 fps (20 on touch); pauses while busy or hidden; `omni:warp` streaks |
| `packs/omni_virtual_pack/lib/vlattice.js` | Virtual lattice | Box index by formula O(1); pages of 256 boxes; running sums for totals, means, variance, slopes |
| `packs/omni_ar_pack/ARApp.jsx` | AR studio | Depth grid long side 160 samples (under 65,536 vertices), texture 512 px JPEG; `photoTo3D`, `toGLB` |

---

## 2. Module reference: packages

### 2.1 `packages/hands-voice/src/gestures.js`

| Export | Signature | Cost |
|---|---|---|
| `LM` | landmark indices (WRIST 0 ... PINKY_TIP 20) | |
| `DEFAULT_PINCH` | `{onThreshold: 0.34, offThreshold: 0.46, frames: 2}` | |
| `pinchRatio` | `(lm, aspect) => thumb-index distance / hand span` | O(1) |
| `classifyPose` | `(lm, aspect) => 'pinch' \| 'fist' \| 'point' \| 'peace' \| 'three' \| 'open' \| 'thumbs-up' \| 'thumbs-down' \| 'horns' \| 'pinky' \| 'call' \| 'unknown' \| 'none'` | O(21) |
| `SIGNS` | `thumbs-up, thumbs-down, peace, three, horns, pinky, call` | |
| `SwipeDetector` | `new ({minTravel = 0.24, windowMs = 280, straightness = 2, cooldownMs = 700})`, `update(p, t, pose) => dir \| null` | O(1) amortised, O(k) points in the window |
| `ClapDetector` | `new ({apart = 0.3, together = 0.1, windowMs = 500, cooldownMs = 900})`, `update(a, b, t) => boolean` | O(1) |
| `SnapGesture` | `new ({setRatio = 0.32, releaseRatio = 0.6, sideRatio = 0.5, setFrames = 2, windowMs = 260, cooldownMs = 700})` | O(1) |
| `PinchDetector`, `PoseTracker`, `PoseLatch(requiredFrames)` | hysteresis, hold, latch | O(1) |
| `OneEuroFilter`, `PointFilter` | 1-euro filter (clamped dt) | O(1) |
| `DwellTracker` | `update(target, tMs, holdMs) => {progress, fired}` | O(1) |
| `AIR_TOLERANCE`, `targetAt(targets, cursor, tolerance)` | 10 px | O(T) |
| `twoHandAnchor`, `twoHandTransform` | stretch zoom, zoom 0.12 to 3, `MIN_SPAN` 24 | O(1) |
| `DepthSensor` | `new ({pushGain = 0.14, pushMs = 240, cooldownMs = 450})` | O(k) samples in 240 ms |
| `SENSITIVITY` | `low`, `medium`, `high` (table in 8.3) | |
| `MotionCursor` | `RollingRule` on x and y, 1-euro, dead band | O(1) per frame, O(window) memory |
| `HAND_MODES` | `select, move, zoom, scroll, draw` | |
| `HandEngine` | `new ({width, height, mirrored = true, aspect, holdMs, signFrames = 12, onAction, targets, comfort, sensitivity = 'medium'})`; `setSensitivity(level)`, `setMode(mode)`, `resize(w, h)`, `noteUndo(t)`, `update(frames, t)` | O(h x 21 + T) per frame |
| `syntheticHand` | `(pose, {x, y, size, shape})` | tests |

**`HandEngine.update` algorithm.** For each hand: pinch point (mirrored), input-zone mapping, `MotionCursor.update`, `PoseTracker.update(classifyPose)`, pinch ratio median of the last 3 frames (`RollingMoments(3)`) into `PinchDetector`, `DepthSensor.update(handSpan)`; on pinch down, anchor the cursor where it was `lookbackMs` ago; only the current pose's `PoseLatch` can fire (O(1)); swipe while idle; camera snap. Then: clap for two open hands; comfort-model tuning; stretch for two pinching hands (not in draw mode); air touch before board verbs (dwell only while still and in a `dwellPoses` shape, pinch or 3D push presses at once, one press per cool-down); otherwise the mode verb (`grab`, `pan`, `zoom`, `scroll`, `stroke`). Zoom factor: `exp((startY - y) / (0.35 x height)) x (depth / startDepth)^1.5`.

Emitted events: `cursor, press, dwell, grabStart/Move/End, panStart/Move/End, zoomStart/Move/End, scrollStart/Move/End, strokeStart/Move/End, stretchStart/stretch/stretchEnd, sign, swipe, clap, snap, lost`.

### 2.2 `packages/hands-voice/src/commands.js`

| Export | Signature | Notes |
|---|---|---|
| `parseCommand` | `(text, {columns}) => {intent, text, confidence, ...slots}` | Ordered regex rules, one pass each; dictation fallback with confidence 0.3 |
| `wordsToNumbers` | `(text) => text` | "two hundred fifty", "a trillion" |
| `matchColumn` | `(phrase, columns)` | Levenshtein-tolerant |
| `parseDay`, `parseTime`, `parseZone`, `stripZone`, `parseDuration`, `parseRepeat` | slot parsers | O(n) |
| `HAND_INTENTS` | arrange, zoom, pan, focus, maximize, minimize, restore, fullscreen, close, handmode, lock, unlock | |
| `SHARED_INTENTS` | dock, dockside, launch, handsens, actionmode, meetapprove, meetreject, tour, mindgym, companion | |
| `intentChannel` | `(intent) => 'hands' \| 'voice'` | |
| `allowedFor` | `(intent, source) => boolean` | keyboard: always; shared: always; `none`: never; else channel must match |
| `COMMAND_HELP` | `[say, meaning]` pairs | |

`parseTime` treats a bare "at 3" as 15:00 (1 to 7 without am or pm become pm). Meetings default to 30 minutes. `parseRepeat` defaults to 12 weeks or 10 days.

### 2.3 `packages/hands-voice/src/actions.js`

| Export | Signature | Cost |
|---|---|---|
| `cleanSpeech` | `(text) => text` | drops fillers, polite openings and closings; O(n) |
| `splitClauses` | `(text) => clauses` | splits at `. ; ! ?`, then, after that, also, plus, next, and "and" before an action word; O(n) |
| `parseActions` | `(text, {columns}) => [{clause, intent}]` | O(n) |
| `describeAction` | `(a) => line` | one line per action for the "Voice actions" note |

Implicit readings for clauses `parseCommand` does not settle: meeting words with a day, time or "with" become `schedule`; "need to / have to / remember to" become `task`; three or more words with a note-worthy verb become `note` (confidence 0.6, or 0.4 for stray fragments). A day said once carries forward to later clauses without one.

### 2.4 `packages/hands-voice/src/biometrics.js`

| Export | Signature | Cost |
|---|---|---|
| `HANDPRINT_SIZE` | 19 (15 bones + 4 palm lengths) | |
| `handprint` | `(lm, aspect) => Float32Array(19) \| null` | O(21) |
| `handDistance` | `(a, b) => mean relative difference` | O(19) |
| `enrollHand` | `(frames, aspect) => {v, poses, spread, n} \| null` | needs 5 or more prints; O(n x 19) |
| `ownerDistance` | `(profile, lm, aspect)` | per-pose mean when enrolled |
| `OwnerHandGate` | `new (profile, {threshold, alpha = 0.3, maxHands = 2})`, `filter(frames, aspect)`, `refused(frames)` | O(h x 21) |
| `VOICE_BANDS` | 24 bands, 100 Hz to 6 kHz, log spaced | |
| `voiceFrame` | `(freqDb, sampleRate, fftSize) => {bands, level, tilt}` | loudness and tilt removed; O(F) |
| `pitchOf` | `(buf, sampleRate) => Hz \| 0` | 70 to 400 Hz, normalised autocorrelation above 0.5; O(N x L) |
| `VoiceSampler` | `new ({floorDb = -85})`, `add(frame, f0)`, `sample()` (null under 4 frames) | O(24) |
| `NearFieldGate` | `new ({minSnrDb = 14, minBright = -4, profile, riseDb = 0.02})`, `add(frame)`, `verdict()` | O(1) |
| `enrollVoice` | `(samples) => {bands, f0, tilt, self, n} \| null` | needs 2 or more samples |
| `matchVoice` | `(profile, sample, {minCosine = 0.86, maxSemitones = 4})` | O(24) |
| `syntheticVoiceFrame` | tests | |

### 2.5 `packages/hands-voice/src/nahm/`

| Module | Exports |
|---|---|
| `lexicon.js` | `SLOTS`, `OPENINGS`, `CLOSINGS`, `INTENT_GRAMMAR`, `CLASS_IDS`, `GRAMMAR_BY_ID`, `fillCanonical(template)`, `expandLexicon({perClass = 700, limit, classes})` (generator), `LEXICON_STATS` |
| `model.js` | `DEFAULTS`, `fnv1a(s)`, `words(text)`, `features(text, dims)`, `IntentModel`, `trainingSet({perClass})`, `getModel(opts)`, `resetModel()` |
| `context.js` | `RULES_MIN`, `OVERRIDE_MIN`, `OVERRIDE_MARGIN`, `OVERRIDABLE`, `MODEL_MIN`, `MODEL_MARGIN`, `MEMORY_SIZE`, `Ring`, `resolveSign`, `suggestBreak`, `stripPolite`, `ContextEngine` |

**Grammar class shape.** `{ id, match: {intent, ...}, canonical, prefix, verbs?, objects?, forms?, fixed? }`. `LEXICON_STATS` reports 88 classes over 51 distinct intents.

**`IntentModel`.** Feature hashing (FNV-1a) of word unigrams, bigrams and character trigrams into `dims` buckets, values scaled by `1/sqrt(n)`; one ReLU hidden layer; softmax output. Plain SGD with cross-entropy, a seeded shuffle (same weights every run), learning rate `lr / (1 + 0.5 x epoch)`. Forward O(a x H + H x C). Memory O(D x H + H x C).

**`ContextEngine.decide(text, app)`.**

```mermaid
flowchart TB
  t["normalise text"]
  ana{"anaphora: again, cancel that, make it 4 pm?"}
  mem["source memory: repeat, undo or reschedule"]
  rules["parse text, and text without polite words"]
  rank["rank: model probabilities times app priors"]
  agree{"a concrete rule reading matches the top class?"}
  sure{"rule confidence at least RULES_MIN and not overridden?"}
  model{"top p at least MODEL_MIN (0.8 when a note is focused) and margin at least MODEL_MARGIN?"}
  rewrite["rewrite into the class form, re-parse"]
  ruled{"rules found an intent?"}
  low{"note focused or top p below 0.3?"}
  clar["source clarify with two alternatives"]
  t --> ana
  ana -->|"yes"| mem
  ana -->|"no"| rules --> rank --> agree
  agree -->|"yes"| okr["source rules"]
  agree -->|"no"| sure
  sure -->|"yes"| okr
  sure -->|"no"| model
  model -->|"yes"| rewrite --> okm["source model"]
  model -->|"no"| ruled
  ruled -->|"yes"| okr
  ruled -->|"no"| low
  low -->|"yes"| okd["source rules, dictation"]
  low -->|"no"| clar
```

Priors (`_prior`): calendar focused x1.6 for calendar classes; tasks focused x1.6 for task classes; a text app focused x1.4 for note classes; pending meetings x2 for meetapprove and meetreject; twin awaiting x2 for twinapprove.

### 2.6 Other hands-voice modules

| Module | Key exports |
|---|---|
| `snap.js` | `SnapDetector({sampleRate = 48000, onsetRatio = 6, minLevel = 0.003, minHz = 900, jump = 2.5, hpHz = 300, decayMs = 140, decayTo = 0.25, cooldownMs = 450})`, `synthAudio`, `detectSnaps` |
| `ergonomics.js` | `COMFORT_DEFAULTS = {holdMs: 650, minHoldMs: 450, maxHoldMs: 1100, tolerance: 10, slipWindowMs: 2500}`, `ComfortModel`, `enduranceTime`, `shoulderLoad`, `mapZone` |
| `wellbeing.js` | `handOpenness`, `BreathPacer({bpm = 6, inhale = 0.4})`, `OppositionSequence`, `breakDue({activeMs, sinceBreakMs, everyMin = 50})` |

### 2.7 `packages/multiomni` and `packages/office-writers`

Described in depth in [multi-omnidimensional.md](multi-omnidimensional.md) and [specification.md](specification.md). The app uses: `MultiOmni` (rangeSum, mean, std, variance, rangeMinMax, median, quantile, kthSmallest, indexOf), `encodeTable`, `decodeTable`, `virtualColumn`, `arrange(n, mode, view)`, `OmniGrid`, `RollingRule`, `RollingMoments`, `trend`, `forecast`, `correlation`, `groupBy`, `histogram`. Office writers export `docx`, `xlsx`, `pptx`, `ics`, `zip`, `unzip`, `crc32`.

---

## 3. Module reference: apps/api

| File | Responsibility |
|---|---|
| `src/server.js` | Binds `PORT` (default 8787); serves `WEB_DIR`, `dist-render` or `dist` when present |
| `src/app.js` | `createApp({dataDir, corsOrigins, webDir, store, relayFetch, relayResolve, relay, omnistack})`; security headers; rate limit; routes |
| `src/store.js` | `WorkspaceStore(dir, {maxCache = 200})`: `create(doc)`, `get(id)`, `authorize(id, token)`, `update(id, token, doc, baseVersion)`, `remove(id, token)`; token stored as SHA-256 hex; `timingSafeEqual` |
| `src/ratelimit.js` | `rateLimit({windowMs = 60000, max = 240})`, fixed window per IP, `RateLimit-*` headers, 429 |
| `src/relay.js` | `relayRouters({origins, enabled, fetchImpl, resolve})`: AI, MCP (SSRF guard), Kaggle |
| `src/omnistack/index.js` | `omnistackRouter`; `LIMITS` (8 files, 40 MB a file, 64 MB total, 100,000 text characters, 40 images, 12 frames per video) |
| `src/omnistack/engines.js` | `CAPS`, `PROVIDERS`, `DEFAULT_MODELS`, `answer`, `transcribe` |
| `src/omnistack/vault.js` | `Vault({maxEntries = 5000, sweepMs = 60000})`: `put(secrets, ttlSec)`, `open(token)`, `remove(token)`, `sweep()`; `cleanSecrets`, `describeSecrets`, `mask` |
| `src/omnistack/media.js`, `kaggle.js` | Media conversion (ffmpeg), model card from Kaggle |

**Routes.**

| Method and path | Purpose |
|---|---|
| `GET /api/health` | `{ok, version, uptimeSec}` |
| `GET /api/guarantees` | Exact vs estimate table |
| `POST /api/omni/encode`, `/decode`, `/query` | Numbers to rules and back; closed-form queries |
| `POST /api/table/encode`, `/decode`, `/analyze` | CSV and rule tables |
| `POST /api/virtual` | Window of a virtual column |
| `POST /api/command` | Text to intent with the same `parseCommand` |
| `POST /api/workspaces` | Create; returns `{id, token, version}` |
| `GET /api/workspaces/:id` | Read |
| `PUT /api/workspaces/:id` | Update with `x-omni-token` and optional `If-Match`; 409 on version conflict |
| `DELETE /api/workspaces/:id` | Delete with `x-omni-token` |
| `ANY /api/ai/relay/:provider/*` | BYOK pass-through (anthropic, openai, grok, gemini) |
| `POST /api/mcp/relay?url=` | Public MCP pass-through |
| `POST /api/kaggle/relay/:service/:method`, `PUT /api/kaggle/relay/upload?url=` | Kaggle pass-through and upload |
| `GET`, `POST /api/omnistack` | Capabilities; multimodal request |
| `POST`, `GET`, `DELETE /api/omnistack/vault` | Short-lived key vault (`x-omni-vault`) |

---

## 4. State shape and reducer

### 4.1 Store state (`initialState`)

| Field | Type | Default | Notes |
|---|---|---|---|
| `windows` | `Win[]` | `[]` | See 4.3 |
| `camera` | `{x, y, zoom}` | `{0, 0, 1}` | zoom 0.12 to 3 |
| `focusId` | string or null | null | |
| `nextZ` | number | 1 | |
| `datasets` | `{id: meta}` | `{}` | metadata only: `{id, name, rows, kind, spec, columns, stats}` |
| `settings` | `Settings` | see 4.2 | |
| `aiComponents` | array | `[]` | |
| `mcpServers` | array | `[]` | tokens are not here |
| `meetings` | `Meeting[]` | `[]` | sorted by `start` |
| `tasks` | `Task[]` | `[]` | |
| `twin` | `{name, mode, workWhilePresent, speak, jobs}` | `{'My twin', 'approve', false, true, []}` | |
| `fullscreenId` | string or null | null | |
| `log` | entries | `[]` | newest first, at most 200: `{id, t, source, text, intent, result, refused?, batch?}` |
| `toasts` | `{id, kind, text}[]` | `[]` | at most 4; kinds `info, success, error, result, warn` |
| `history`, `future` | snapshots | `[]` | layout undo and redo |
| `cloud` | `{id, token, version}` or null | null | |
| `viewport` | `{w, h}` | `{1280, 800}` | |
| `animating` | boolean | false | |
| `dragBase` | snapshot or null | (transient) | set by live `move` and `resize` |

### 4.2 Settings

| Field | Values | Default | Checked in `restoreSaved` |
|---|---|---|---|
| `theme` | `THEMES` | `universe` | `dark` becomes `universe` |
| `hands` | boolean | false | must be `true` |
| `voice` | boolean (always listen) | false | must be `true` |
| `snap` | boolean | false | always starts false |
| `apiUrl` | string | `''` | |
| `handMode` | `select, move, zoom, scroll, draw` | `select` | |
| `handSens` | `low, medium, high` | `medium` | yes |
| `layout` | `board, stack` | `board` | yes |
| `stackCat` | `all, office, create, data, ai, help` | `all` | yes |
| `launched` | boolean | false | always starts false |
| `dock` | boolean | false | always starts false |
| `dockSide` | `left, right, top, bottom` | `left` | yes |
| `dockGroups` | `{pack: boolean}` | `{}` | object check |
| `packs` | `{packId: true}` | `{}` | only optional pack ids with `true`, plus `packsFor(windows)` |
| `voiceAction` | boolean | false | must be `true` |
| `ai` | `{provider, models, effort, relay}` | `{claude, {claude: 'claude-opus-5-5'}, medium, false}` | merged |
| `ownerOnly` | boolean | (unset) | set by the `owneronly` intent |
| `companion` | `{on, mode}` | (unset) | mode `auto, follow, stay` |

### 4.3 Window, meeting, task and twin job objects

**Window (`Win`).** `{ id, kind, title, x, y, w, h, z, props, min, boxed?, restore? }`. Size from `SIZES[kind]`, clamped to the viewport on phones; minimum 260 by 180. `boxed` holds the lattice box id while folded. `restore` holds the pre-maximise rectangle.

Common `props` by kind:

| Kind | Props |
|---|---|
| `note` | `text`, `voiceLog` (the "Voice actions" note) |
| `sticky` | `color` (amber, cyan, violet, lime, rose), `text` |
| `sheet`, `chart`, `analysis` | `datasetId`, `column`, `mode` (`hist`, `line`), `forecast`, `groupBy`, `scrollTo`, `highlight`, `nonce` |
| `slides` | `title`, `slides: [{title, subtitle, body}]` |
| `whiteboard` | `strokes`, `diagram` |
| `lattice` | `name`, `members`, `locked`, `lockedAt`, `pass` |
| `calendar` | `focusDay`, `review`, `highlight` |
| `assistant` | `tab` (learn, say, hands, gym, log), `topic`, `nonce` |
| `lifepass` | `tab` (profile, owner, lock), `open`, `enroll`, `nonce` |
| `templates` | `q`, `tab`, `family`, `brief` |
| `kaggle` | `page`, `cells`, `pushed` |
| `vlattice` | `feed`, `nonce` |
| `ai` | `componentId`, `prompt`, `nonce` |

**Meeting.** `{ id, title, with: string[], start: ms, minutes, every: null | 'day' | 'weekday' | 'week', count, tz?: {label, zone? | offset?}, status?: 'pending', heard?: string, approved?: ms }`.

**Task.** `{ id, title, priority: 'low' | 'normal' | 'high', due: ms | null, done: boolean, created: ms, doneAt?: ms }`.

**Twin job.** `{ id, taskId, title, plan: {kind: 'command' | 'ai' | 'manual', ...}, status: 'queued' | 'working' | 'awaiting' | 'done' | 'declined' | 'failed', created, updated, log (last 40), pending }`.

### 4.4 Reducer actions

| Action | Payload | Undo stack |
|---|---|---|
| `hydrate` | `state` | clears history; adds `packsFor(windows)` |
| `importws` | `ws` (from `parseOmniws`) | clears history; merges `settingsPatch` |
| `open` | `kind, id?, title?, props?, size?, pos?` | yes; turns on the kind's pack |
| `close` | `id` | yes |
| `minimize` | `id` or `all` | yes |
| `restore` | `id` or `all` | yes |
| `maximize` | `id` | yes (toggles with `restore`) |
| `fullscreen` | `id`, `on` | no |
| `focus` | `id` | no |
| `move`, `resize` | `id, x, y` or `id, w, h`, `live` | via `commit` |
| `commit` | | pushes `dragBase` |
| `props` | `id, props, title?` | no |
| `camera` | `camera` | no |
| `zoomAt` | `factor, sx, sy` | no |
| `fit` | `prefer?` | no |
| `arrange` | `mode` (grid, ring, stack, rack, spiral) | yes |
| `lock`, `unlock` | `id, members?, pass?` (lattice box) | yes |
| `closeAll` | `keep?` | yes; keeps boxed windows |
| `undo`, `redo` | | |
| `meeting`, `unmeeting` | `meeting` or `id` | no |
| `task`, `untask` | `task` or `id` or `done` | no |
| `twin`, `twinJob`, `twinClear` | | no |
| `dataset`, `removeDataset` | `meta` or `id` | no |
| `settings` | partial settings | no |
| `aiComponent`, `removeAiComponent`, `mcpServer`, `removeMcpServer` | | no |
| `log`, `clearLog`, `toast`, `clearToasts`, `dismiss` | | no |
| `viewport`, `animDone`, `cloud`, `reset` | | `reset` clears content and history |

---

## 5. Event bus

`window` CustomEvents. Found with `grep "new CustomEvent("` and the executor's `emit()` helper.

| Event | Dispatched by | Listened by | `detail` |
|---|---|---|---|
| `omni:ar3d` | executor (`ar3dmode`, `ar3dexport`) | `ARApp.jsx` | `{action}` |
| `omni:companion` | executor (`companion`) | `Companion.jsx` | `{action}` |
| `omni:hand-frame` | `HandsController` | `Launch.jsx`, `LifePassApp.jsx`, `LatticeApp.jsx`, `TwinRunner.jsx` | `{landmarks, t, aspect, count}` |
| `omni:hands-refused` | `HandsController` | (no listener in the app) | `{count}` |
| `omni:importws` | executor (`importws`) | `App.jsx` (file picker) | none |
| `omni:intent` | executor (`launch` before warp) | `Launch.jsx` | `{intent: 'launch'}` |
| `omni:listen-once` | `HandsController` (call sign) | (no listener; `omni:voice-start` follows) | `{}` |
| `omni:lock` | executor (`lockapp`), `LifePassApp.jsx` | `App.jsx` | none |
| `omni:packs` | executor (`pack` list), `Orb.jsx` | `PacksDialog.jsx` | none |
| `omni:presence` | `TwinRunner.jsx` | `TwinApp.jsx` | presence state |
| `omni:share` | executor (`share`) | `App.jsx` (opens `ShareDialog`) | `{lifetime, cloud, mode, tooLong, getCloud}` |
| `omni:sign` | `HandsController` | `AssistantApp.jsx` (mind gym) | `{name}` |
| `omni:simple` | executor (4th miss) | `Suggest.jsx` | `{text, tries, phrases: [{say, sounds}]}` |
| `omni:speak` | executor (timer, simple phrases) | `Companion.jsx` | `{text}` |
| `omni:suggest` | executor (clarify, clear) | `Suggest.jsx` | `{text, options, attempt, max}` or `null` |
| `omni:tour` | executor (`tour`), `AssistantApp.jsx` | `Tour.jsx` | `{start: true}` |
| `omni:twin-approve` | executor (`twinapprove`), `TwinApp.jsx`, hands (thumbs-up) | `TwinRunner.jsx` | `{all}` |
| `omni:twin-run` | `TwinApp.jsx` | `TwinRunner.jsx` | job |
| `omni:undo` | `App.jsx` (Ctrl+Z) | `HandsController` (comfort tuning) | none |
| `omni:vault-disabled` | `LifePassApp.jsx` | `App.jsx` | `{workspace, owner}` |
| `omni:vault-setup` | `LifePassApp.jsx` | `App.jsx` | none |
| `omni:voice-interim` | `VoiceController` | `TopBar.jsx` | `{text}` |
| `omni:voice-refused` | `hearSentence` | (no listener in the app) | `{reason}` |
| `omni:voice-start`, `omni:voice-stop` | `HandsController` (call sign) | `VoiceController` | none |
| `omni:voice-state` | `VoiceController` | `TopBar.jsx` | `{on}` |
| `omni:warp` | `Launch.jsx` | `Starfield.jsx` | none |
| `omni:work` | executor (`runActions`) | `Companion.jsx` | `{on, text?}` |

---

## 6. Storage keys

Found with `grep localStorage` and the `const ... = 'omni.'` declarations.

| Key | Store | Owner module | Content | Exported? |
|---|---|---|---|---|
| `omni.workspace.v1` | local | `state/store.jsx` | `savedText(state)`: rules document, full settings, cloud link | no (it is the local save); removed when sealed |
| `omni.workspace.sealed.v1` | local | `vault.js` | `{iv, ct}` of the workspace | no |
| `omni.vault.v1` | local | `vault.js`, `lockstate.js` | vault meta: KDF, salts, check, passkey id, voiceGate, sealed owner and items | no |
| `omni.vault.fails`, `omni.vault.fails.until` | local | `LockScreen.jsx` | wrong-try count and wait-until time | no |
| `omni.identity.v1` | local | `security/owner.js` | hand and voice profiles (removed once sealed) | never |
| `omni.lifepass.v1` | local | `LifePassApp.jsx` | LifePass draft and the sealed private key | never |
| `omni.ai.secrets.v1` | local or session | `ai/keys.js` | AI keys, MCP tokens, Kaggle token and user | never |
| `omni.ai.remember.v1` | local | `ai/keys.js` | `'1'` or `'0'` | no |
| `omni.twin.avatar.v1` | local | `TwinApp.jsx` | hologram picture | never |
| `omni.beforeshare.v1` | local | `lib/sharelink.js` | board before a shared link replaced it | no |
| `omni.mytemplates.v1` | local | `TemplatesApp.jsx` | the person's own templates | no |
| `omni.tour.v1` | local | `Tour.jsx` | `'1'` once the tour ran | no |

---

## 7. Intent catalogue

All 84 `case` labels of `run()` in `execute.js`. Channel: **hands** (`HAND_INTENTS`), **shared** (`SHARED_INTENTS`), else **voice**. The keyboard palette may run all of them. Pack: the pack whose manifest lists the intent (`intentPack`); empty means no pack gate. Edition: the capability `gate()` checks. RISKY: never run from a model guess.

| Intent | Channel | Pack | Edition | What it does |
|---|---|---|---|---|
| `launch` | shared | | | Warp into the board |
| `dock` | shared | | | Fold or unfold the apps menu |
| `dockside` | shared | | | Menu on left, right, top or bottom |
| `pack` | voice | | | List, add, remove, all, minimal |
| `open` | voice | (auto-on) | app in edition | Open or focus an app |
| `minimize`, `restore`, `maximize`, `fullscreen` | hands | | | Window states |
| `close` (RISKY) | hands | | | Close the focused window |
| `focus` | hands | | | Next or previous window, camera follows |
| `arrange` | hands | | | grid, ring, stack, rack, spiral, then fit |
| `zoom`, `pan` | hands | | | Camera |
| `handmode` | hands | | | select, move, zoom, scroll, draw |
| `handsens` | shared | | | low, medium, high |
| `hands`, `voice` | voice | | hands for `hands` | Camera and always-listen switches |
| `theme` | voice | | theme in edition | Theme |
| `layout` | voice | | | Board or stack view, category |
| `undo` (RISKY), `redo` | voice | | | Batch undo within 120 s, else layout |
| `closeall` (RISKY) | voice | | | Close all, or all but the focused |
| `reset` (RISKY) | voice | | | Asks, then `confirm reset` within 30 s |
| `cleartoasts`, `clearlog` | voice | | | Clean up |
| `note` | voice | | | Line into the notepad, or a sticky with text |
| `dictate` | voice | | | Text into the focused note, doc or sticky |
| `time`, `timer` | voice | | | Time, date, countdown with spoken alert |
| `task`, `taskdone`, `taskclear` | voice | | | Tasks |
| `taskdelete` (RISKY) | voice | | | Delete a task |
| `schedule` | voice | | | Meeting rule; pending when spoken |
| `reschedule` | voice | | | Move the last (pending) meeting |
| `unschedule` (RISKY) | voice | | | Cancel a meeting |
| `freeslot`, `agenda` | voice | | | Scheduler |
| `meetapprove` | shared | | | Book pending meetings |
| `meetreject` (RISKY) | shared | | | Discard pending meetings |
| `tour`, `mindgym` | shared | | | Tour; mind gym tab |
| `learn`, `help` | voice | | | Assistant tabs |
| `actionmode` | shared | | | Voice to action on or off |
| `owneronly` | voice | | | Owner-only input (needs enrolment) |
| `enroll` | voice | | | Open LifePass enrolment |
| `lockapp` | voice | identity | | Lock the app |
| `vfeed` | voice | | | Open the virtual lattice on a feed |
| `companion` | shared | ar | | summon, follow, stay, hide, spin, work, show |
| `ar3dmode`, `ar3dexport` | voice | ar | | AR placement, .glb export |
| `twinassign`, `twinapprove`, `twinmode`, `twinstatus` | voice | assist | | Digital twin |
| `ask` | voice | ai | ai | Ask the AI window |
| `aidiagram` | voice | ai | ai, templates app | AI flow diagram |
| `kaggle` | voice | ai | kaggle app | Kaggle pages |
| `template` | voice | office | templates app | Template search |
| `lattice` | voice | office | | New lattice box |
| `lock`, `unlock` | hands | office | | Fold or unfold a lattice box |
| `clearink` | voice | office | | Clear whiteboards |
| `export` | voice | office | | docx, xlsx, pptx, ics, csv, rules |
| `demo`, `virtual`, `compress` | voice | office | data | Demo data, virtual column, rules report |
| `stat`, `describe`, `histogram`, `trend`, `chart`, `forecast`, `correlate`, `groupby`, `find` | voice | office | data | Analysis |
| `save` | voice | | cloud (falls back) | Cloud or local save |
| `share` | voice | | cloud (falls back) | Lifetime or cloud link, QR |
| `restorews` | voice | | | Bring back the board before a shared link |
| `exportws`, `importws` | voice | | | .omniws file |
| `cancel` | voice | | | Nothing |

Manifest intents not emitted by the parser today: `vlattice` (virtual pack) and `lifepass` (identity pack). The parser opens those apps with `open`, and the reducer switches the pack on.

---

## 8. Hand signs, gestures and NAHM thresholds

### 8.1 Sign and motion map (`signAction` in `HandsController.jsx`)

| Sign or motion | Detected by | Condition | Action |
|---|---|---|---|
| thumbs-up | `PoseLatch` (12 frames) | a meeting is pending | `meetapprove` |
| thumbs-up | | else a twin job is awaiting | event `omni:twin-approve` |
| thumbs-up | | else the palette is open | close the palette |
| thumbs-up | | otherwise | `confirm` (logged, nothing runs) |
| thumbs-down | `PoseLatch` | always | `undo` (also tunes the comfort model) |
| peace (two fingers) | `PoseLatch` | | open `sticky` |
| three | `PoseLatch` | | open `tasks` |
| horns (index and little finger) | `PoseLatch` | | open `note` |
| pinky (little finger) | `PoseLatch` | | open `calendar` |
| call (thumb and little finger) | `PoseLatch` | | `omni:listen-once`, `omni:voice-start`, then `omni:voice-stop` after 5 s |
| swipe left, swipe right | `SwipeDetector` (open hand) | | `focus` prev, next |
| swipe up | `SwipeDetector` | | `arrange` grid |
| swipe down | `SwipeDetector` | | `minimize` |
| clap | `ClapDetector` (two open hands) | | `actionmode` toggle |
| finger snap | `SnapGesture` (camera) or `SnapDetector` (microphone) | | `dock` toggle |
| pinch | `PinchDetector` | by hand mode | grab, pan, zoom, scroll or stroke |
| two pinching hands | `HandEngine` | not in draw mode | stretch: pan and zoom the camera |
| dwell, pinch or push on a control | `DwellTracker`, `DepthSensor` | | press |

While the mind gym runs (`window.__omniGym`), signs other than thumbs-down are read as answers. `resolveSign` in `nahm/context.js` holds the same map for the context engine.

### 8.2 NAHM thresholds and model defaults

| Name | Value | Meaning |
|---|---|---|
| `RULES_MIN` | 0.9 | A rule reading at or above this stands |
| `OVERRIDE_MIN` | 0.95 | The model may override a broad rule only above this |
| `OVERRIDE_MARGIN` | 0.85 | and only with this lead over the second class |
| `OVERRIDABLE` | arrange, save, chart, stat, zoom, voice, share, export, cancel, pack, open, companion, hands | Broad rule intents that may be overridden |
| `MODEL_MIN` | 0.55 | Minimum model probability to act (0.8 when a text app is focused and no rule matched) |
| `MODEL_MARGIN` | 0.15 | Minimum lead over the second class |
| low cut | 0.3 | Below this, no clarify: falls back to the rule reading |
| `MEMORY_SIZE` | 4 | Working memory of recent actions |
| `Ring` size | 32 | Gesture and outcome timelines |
| `DEFAULTS.dims` | 4096 | Hashed feature buckets |
| `DEFAULTS.hidden` | 64 | Hidden ReLU units |
| `DEFAULTS.epochs` | 3 | |
| `DEFAULTS.lr` | 0.08 | |
| `DEFAULTS.perClass` | 80 | Training phrases per class |
| `DEFAULTS.seed` | 20261226 | Fixed seed |
| executor `MAX_TRIES` | 3 | Suggestions per run of misses |
| executor `MISS_WINDOW` | 3 minutes | Misses further apart start a new run |
| `concrete` ask cut | 0.7 | An `ask` below this confidence is not concrete |
| `suggestBreak` | calm at 4 errors in 2 minutes; mirror at 50 minutes; memory at 25 minutes and 2 errors; at most every 20 minutes | |

### 8.3 Hand sensitivity levels (`SENSITIVITY`)

| Field | low | medium | high |
|---|---|---|---|
| window (rule samples) | 10 | 7 | 5 |
| minCutoff, beta | 0.5, 0.006 | 0.85, 0.012 | 1.3, 0.025 |
| deadZone px | 7 | 4 | 2 |
| steadyPx per s | 110 | 170 | 280 |
| pinchOn, pinchOff, pinchFrames | 0.28, 0.48, 4 | 0.31, 0.47, 3 | 0.34, 0.46, 2 |
| poseFrames | 5 | 4 | 3 |
| holdMs (min to max) | 1100 (900 to 1600) | 850 (650 to 1300) | 600 (450 to 1100) |
| cooldownMs | 1100 | 750 | 400 |
| tolerance px | 6 | 8 | 10 |
| push gain | off | 0.2 | 0.14 |
| lookbackMs | 150 | 110 | 80 |
| dwellPoses | point, open | point, open, peace | point, open, peace, horns, unknown |

Deliberate controls (`.danger`, `[data-deliberate]`) hold 1.6 times longer when there is no comfort model.

---

## 9. Security parameters

| Parameter | Value | Where |
|---|---|---|
| Vault KDF | PBKDF2-SHA-256, 600,000 iterations, 32-byte random salt | `fractal.js`, `vault.js` |
| Passkey factor | PRF output (32 bytes) mixed by HKDF-Extract (HMAC-SHA-256 with PRF as salt) | `deriveRoot` |
| Tree step | HKDF-SHA-256, 16-byte random salt per node, info `omni/<path>`, 32-byte output | `deriveNode` |
| Cipher | AES-256-GCM, fresh 12-byte IV, AAD per leaf (`check`, `workspace`, `owner`, `item:<id>`) | `seal`, `open` |
| Check value | `omni-ok` under `vault/check` | `vault.js` |
| Passphrase | at least 8 characters after NFKC and whitespace folding; normalised to lower case for the key | `setup`, `normalizePassphrase` |
| Key lifetime | root and vault bytes in memory only; zero-filled on `lock()` | `vault.js` |
| Unlock challenge | 3 words, each picked by one random byte from 256 words | `randomChallenge` |
| Unlock backoff | `min(60000, 1000 x 2^(n - 1))` ms | `LockScreen.jsx` |
| Passkey | `ES256` (-7) or `RS256` (-257), `userVerification: 'required'`, `residentKey: 'preferred'`, `attestation: 'none'`, 60 s timeout, 32-byte PRF salt, `rp.id = location.hostname` | `passkey.js` |
| LifePass KDF | PBKDF2-SHA-256, 200,000 iterations, 16-byte salt | `lifepass.js` |
| LifePass cipher | AES-256-GCM, 12-byte IV, AAD `lifepass` (payload) or `lifepass-key` (private key) | `lifepass.js` |
| LifePass signature | ECDSA P-256 with SHA-256 over canonical JSON | `signProfile` |
| omni-ID | base32 of SHA-256 of the canonical public JWK, first 20 characters, groups of 4 | `omniId` |
| QR capacity | link at most 2900 characters (version 40, ECC L, byte mode holds 2953 bytes) | `QR_MAX` |
| Owner hand gate | threshold `max(0.025, 3 x spread)`, EMA alpha 0.3, at most 2 hands kept, 4 tracked | `OwnerHandGate`, `HandsController` |
| Owner voice | cosine at least 0.86, pitch within 4 semitones | `matchVoice` |
| Near field | SNR at least 14 dB, tilt at least -4 (or profile tilt - 1), 60 % of voiced frames near; frames under 6 dB SNR ignored | `NearFieldGate` |
| Export scrub | keys matching `api_key, token, secret, password, authorization` dropped | `omniws.js` |
| API workspace token | random, stored as SHA-256 hex, `timingSafeEqual` | `store.js` |
| API document limit | 4 MB of rules per workspace | `app.js` |
| API rate limit | 240 requests per minute per IP (env `RATE_LIMIT`) | `ratelimit.js` |
| API headers | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on the API; `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` on the app | `app.js` |
| Omnistack vault | AES-256-GCM under a random 256-bit key that lives only in the token `ov1.<id>.<key>`; TTL default 3600 s, 60 to 86,400 s; at most 5000 entries; memory only | `omnistack/vault.js` |

---

## 10. Error handling

| Where | Error | Handling |
|---|---|---|
| `runText`, `runActions` | any exception in `run` | caught; toast `error: <message>`; logged |
| Gates | edition, pack, channel refusal | toast with a hint; log entry with `refused: true`; nothing runs |
| `run` data intents | no dataset, unknown column, text column | toast with the next step ("Say load demo data ...") |
| `saveCloud` | HTTP 409 | toast "Someone else saved a newer version ..."; returns `conflict` |
| `saveCloud` | other failure | toast `Cloud save failed: ...` |
| `lib/api.js` | non-2xx | `Error` with `status` and `data` |
| `vault.setup` | short passphrase | "use a passphrase of at least 8 characters ..." |
| `vault.unlock` | no vault, missing passkey, bad check | "no lock is set up", "this lock needs your passkey", "wrong passphrase" |
| `vault.nodeKey` | locked | "locked" |
| `decodeLifePass` | bad prefix, bad passphrase | "not a LifePass", "wrong passphrase" |
| `makeLifePass` | too big | "profile too large for a QR code" |
| `decodeFragment` | damaged link, no `DecompressionStream`, unknown kind | readable messages; toast in `App.jsx` |
| `parseOmniws` | not JSON, wrong format, newer version | readable messages; toast on import |
| `HandEngine` | unknown mode or sensitivity | `RangeError` (callers wrap in try) |
| `HandsController` | camera or model failure | status text plus toast "Camera hands unavailable ... still work" |
| `VoiceController` | microphone blocked after a gesture | always-on off, toast with instructions |
| `SnapController` | microphone unavailable | toast, `snap` off |
| Store persistence | storage full or blocked | `console.warn`; app keeps running |
| API | `HttpError` 400, 403, 404, 413; 409 conflict; 429 rate limit | JSON `{error}`; unknown `/api` route 404 |

---

## 11. Test-id and test-hook conventions

**`data-testid`.** Kebab case. Patterns used across the app:

| Pattern | Examples |
|---|---|
| Area prefix plus control | `lp-tab-profile`, `lp-make`, `lp-lock-setup`, `cal-approve`, `cal-reject`, `cal-review-item`, `kg-who`, `suggest-close`, `simple-close` |
| Dynamic by kind or pack | `window-<kind>`, `dock-group-<pack>`, `dock-toggle-<pack>`, `pack-add-<pack>`, `dock-locked-<kind>` |
| Numbered options | `suggest-1` to `suggest-3`, `simple-1` to `simple-6` |
| Toggles | `toggle-voice`, `toggle-hands`, `toggle-action`, `toggle-snap`, `owner-badge` |
| Window chrome | `win-title`, `win-min`, `win-max`, `win-full`, `win-close`, `win-lod`, `fullscreen`, `fs-exit` |
| Shell | `launch`, `punch-it`, `shell`, `topbar`, `comms`, `talk`, `board`, `board-lod`, `zoom-controls`, `packs-dialog`, `lockscreen`, `lock-challenge`, `lock-voice`, `cam-preview`, `hand-cursor`, `omniws-input` |

Extra data attributes help tests: `data-attempt` on the suggestion panel, `data-intent` on each suggestion chip.

**URL switches.** `?fresh`, `?nosw`, `?fakehands`, `?fakevoice`, `?packs=all|none|<list>`, `?tour`, `?ws=<id>`.

**Hooks.** `window.__omni` (`run(text, source)`, `say(text, {voice})`, `ear`, `snap()`, `state()`, `dispatch`, `presence(v)`, `edition`, `executor`), `window.__omniHands(frames, t)`, `window.__omniGym` (set by the mind gym).

**E2E helpers** (`e2e/helpers.js`): `open(page, {launch, query, packs})`, `run`, `say`, `state`, `download`, `handAt(pose, sx, sy, W, H)`. Specs: `ar, dock, features, hands, launch-board, lite, mobile, office, perf, share, snap, studio, twin, voice, workspace`.

**Unit tests** (`node --test`): `packages/multiomni/test` (fixtures, property, rolling), `packages/hands-voice/test` (hands-voice, nahm, owner-actions), `packages/office-writers/test` (office), `apps/api/test` (api, omnistack, relay, web), `apps/web/test` (ai, calendar, fractal-vault, keys, lifepass, omniws, packs-learn, relief3d, sharelink, templates-kaggle, twin, vlattice).

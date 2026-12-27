# Omni Workspace: Architecture

Omni Workspace is an infinite board that a person drives with their hands (camera) and voice (microphone), with mouse, touch and keyboard always available. It runs almost entirely in the browser: the React app, the gesture engine, the offline command parser, the NAHM intent model and the rules engine all run on the device. An optional Express API on Render adds cloud save, share links, relays for AI providers and the Omnistack multimodal endpoint. This document shows the system as diagrams: context, containers, packs, classes, the main runtime sequences, deployment and data storage. Every name in it is taken from the code.

Last updated: 2026-12-27

The security features (LifePass, the one-person lock, owner-only input) were removed on 2026-12-27, to be reconsidered later; they remain in git history (commit e2a9847 and earlier).

## Contents

1. [System context](#1-system-context)
2. [Containers and components](#2-containers-and-components)
3. [Pack architecture](#3-pack-architecture)
4. [Class diagrams](#4-class-diagrams)
5. [Sequence diagrams](#5-sequence-diagrams)
6. [State machines](#6-state-machines)
7. [Deployment](#7-deployment)
8. [Data flow and storage](#8-data-flow-and-storage)
9. [Related documents](#9-related-documents)

How to read the diagrams: boxes are modules or files, arrows are calls or data. File paths are relative to the repository root unless they start with `src/`, which means `apps/web/src/`.

---

## 1. System context

Who and what the app talks to. Camera frames and microphone audio are processed on the device. Only text sentences (to an AI provider, with the person's own key) and saved workspace documents (to the API) ever leave it.

```mermaid
flowchart LR
  person(["Person"])

  subgraph device["Person's device"]
    cam["Camera"]
    mic["Microphone"]
    browser["Browser or app shell (WebView)"]
    app["Omni Workspace web app (React 19 + Vite PWA)"]
    ls[("localStorage and sessionStorage")]
  end

  subgraph hosts["Static hosting"]
    pages["GitHub Pages build"]
    netlify["Netlify build"]
  end

  subgraph render["Render web service"]
    api["Express 5 API (apps/api)"]
    files[("DATA_DIR JSON files")]
  end

  cdn["MediaPipe wasm and hand model (CDN)"]
  ai["AI providers: Claude, OpenAI, Grok, Gemini (user's own key)"]
  mcp["Public MCP servers"]
  kaggle["Kaggle API (user's own token)"]
  feeds["Public live feeds (ISS, quakes, weather, coins)"]

  person -->|"hands, voice, touch, keys"| browser
  cam --> app
  mic --> app
  browser --> app
  app <--> ls
  pages -->|"serves app"| browser
  netlify -->|"serves app"| browser
  api -->|"serves app (same origin)"| browser
  app -->|"cloud save, share, relays"| api
  api <--> files
  app -->|"loads at runtime"| cdn
  app -->|"direct (client edition)"| ai
  api -->|"AI relay (server edition)"| ai
  api -->|"MCP relay, SSRF guarded"| mcp
  api -->|"Kaggle relay, token not stored"| kaggle
  app -->|"read-only GETs, on request"| feeds
```

Notes:

- The camera feeds MediaPipe `HandLandmarker` inside the page (`src/input/HandsController.jsx`). No frames leave the device.
- Speech recognition is the browser's Web Speech API, or the device recognizer inside the Android and iPhone apps (`src/input/speech.js`, `NativeSpeech`). The app receives words, not audio.
- The API is optional. The `client` and `lite` editions never call it (see `src/features.js`).

---

## 2. Containers and components

### 2.1 Monorepo containers

npm workspaces (root `package.json`): three packages and two apps, plus the Capacitor shell in `apps/mobile` (installed on its own).

```mermaid
flowchart TB
  subgraph apps["apps"]
    web["apps/web: @omni/web (React 19, Vite 7, PWA)"]
    apiapp["apps/api: @omni/api (Express 5, Node 20+)"]
    mobile["apps/mobile: Capacitor 9 shell (Android, iOS)"]
  end
  subgraph packages["packages"]
    hv["packages/hands-voice: @omni/hands-voice"]
    mo["packages/multiomni: @omni/multiomni"]
    ow["packages/office-writers: @omni/office-writers"]
  end
  web --> hv
  web --> mo
  web --> ow
  apiapp --> hv
  apiapp --> mo
  hv --> mo
  mobile -->|"bundles dist-mobile"| web
  mobile -->|"calls"| apiapp
```

| Workspace | Role | Entry |
|---|---|---|
| `@omni/web` | The app: shell, board, packs, input controllers, executor, store | `apps/web/src/main.jsx`, `App.jsx` |
| `@omni/api` | REST API, workspace store, AI / MCP / Kaggle relays, Omnistack | `apps/api/src/server.js`, `app.js` |
| `@omni/hands-voice` | Gestures, command parser, voice to action, snap, ergonomics, wellbeing, NAHM (`./nahm` export) | `packages/hands-voice/src/index.js` |
| `@omni/multiomni` | Rules engine: formulas, segments, `MultiOmni`, codec, virtual columns, `OmniGrid`, rolling rules | `packages/multiomni/src/index.js` |
| `@omni/office-writers` | Dependency-free `.docx`, `.xlsx`, `.pptx`, `.ics` writers | `packages/office-writers/src/index.js` |
| `apps/mobile` | Capacitor project; `webDir` is `../web/dist-mobile` | `apps/mobile/capacitor.config.json` |

### 2.2 Components of apps/web

```mermaid
flowchart TB
  subgraph shell["Shell (src/shell)"]
    launch["Launch"]
    topbar["TopBar"]
    orb["Orb (dock grouped by pack)"]
    rail["HandRail"]
    palette["CommandPalette (Ctrl+K)"]
    suggest["Suggest (top-3 and simple phrases)"]
    packsdlg["PacksDialog"]
    tour["Tour"]
    toasts["Toasts"]
    share["ShareDialog (lazy)"]
    star["Starfield (two canvases)"]
  end

  subgraph board["Board (src/board)"]
    boardc["Board (OmniGrid visibility, LOD tiles)"]
    stack["StackView"]
    win["Window and FullscreenView"]
  end

  subgraph input["Input controllers (src/input)"]
    hands["HandsController (lazy)"]
    glide["glide: createGlide, cursor easing"]
    voice["VoiceController"]
    speech["speech: recognizer, NativeSpeech"]
    snap["SnapController"]
  end

  subgraph core["Command core"]
    exec["Executor (commands/execute.js)"]
    features["features.js: EDITION, FEATURES, gate"]
    packsidx["packs/index.js: PACKS, packOn, intentPack"]
  end

  subgraph stategrp["State (src/state)"]
    store["store.jsx: createStore, reducer"]
    ds["datasets.js registry"]
    worker["encode.worker.js"]
  end

  subgraph lazy["Lazy chunks"]
    nahm["@omni/hands-voice/nahm: ContextEngine, IntentModel"]
    packapps["Pack apps (one chunk per app)"]
    exporters["lib/exporters.js and office-writers"]
  end

  topbar --> exec
  orb --> exec
  rail -->|"executor.hand"| exec
  palette -->|"runText keyboard"| exec
  suggest -->|"pickSuggestion"| exec
  packsdlg --> exec
  voice -->|"runVoice"| exec
  hands -->|"run signAction"| exec
  snap -->|"run dock toggle"| exec
  speech --> voice
  hands -->|"set, jump, flush"| glide
  exec --> features
  exec --> packsidx
  exec -.->|"import on first unclear sentence"| nahm
  exec -.->|"import on first export"| exporters
  exec -->|"dispatch"| store
  exec --> ds
  ds --> worker
  store -->|"useSyncExternalStore"| boardc
  store --> stack
  boardc --> win
  win -.->|"React.lazy"| packapps
```

Key points:

- One executor serves every input. `createExecutor(getState, dispatch)` is created once in `App.jsx`.
- The store is synchronous (`createStore` in `state/store.jsx`), so commands that run back to back always read the latest state through `getState`.
- Heavy parts load lazily: `HandsController`, `ShareDialog`, `Companion`, `TwinRunner`, every pack app, the NAHM model and the Office writers.

### 2.3 Components of the packages

```mermaid
flowchart LR
  subgraph hv["@omni/hands-voice"]
    gestures["gestures.js: HandEngine, detectors, filters, classifyPose"]
    commands["commands.js: parseCommand, parseDay, parseTime, parseZone, allowedFor"]
    actions["actions.js: parseActions, splitClauses, describeAction"]
    snapjs["snap.js: SnapDetector"]
    ergo["ergonomics.js: ComfortModel, mapZone"]
    well["wellbeing.js: BreathPacer, breakDue"]
    subgraph nahmpkg["nahm (separate export)"]
      lex["lexicon.js: INTENT_GRAMMAR, expandLexicon"]
      model["model.js: IntentModel, getModel, features"]
      ctx["context.js: ContextEngine, Ring, resolveSign"]
    end
  end
  subgraph mo["@omni/multiomni"]
    multi["multi.js: MultiOmni"]
    seg["segment.js: AP, GP, HP, Poly, Cyc, Raw, Nest segments"]
    codec["codec.js: encodeTable, decodeTable"]
    virt["virtual.js: arrange, OmniGrid, virtualColumn"]
    roll["rolling.js: RingBuffer, RollingRule, RollingMoments"]
    ana["analysis.js: trend, forecast, correlation, groupBy, histogram"]
  end
  subgraph owp["@omni/office-writers"]
    zip["zip.js"]
    docx["docx.js"]
    xlsx["xlsx.js"]
    pptx["pptx.js"]
    ics["ics.js"]
  end
  actions --> commands
  ctx --> commands
  ctx --> lex
  ctx --> model
  model --> lex
  gestures --> roll
  gestures --> ergo
  multi --> seg
  codec --> multi
  docx --> zip
  xlsx --> zip
  pptx --> zip
```

---

## 3. Pack architecture

The workspace starts minimal. `core` is always on. Every other feature is an optional pack, switched on from the apps menu, the launch screen, `PacksDialog`, a `?packs=` URL value, or by voice ("add office pack"). Each pack is a folder with a manifest (`pack.js`) that lists its apps (each with a lazy `load()`), and the voice intents it owns.

```mermaid
flowchart TB
  subgraph registry["packs/index.js"]
    PACKS["PACKS list"]
    META["APP_META: kind to label, icon, group, pack"]
    APPS["APPS: kind to React.lazy component"]
    INTENT["INTENT_PACK: intent to pack id"]
  end

  subgraph corep["core (always on)"]
    noteapp["note: Notepad"]
    sticky["sticky: Sticky"]
    tasks["tasks: Tasks"]
    cal["calendar: Calendar"]
  end
  subgraph office["office: omni_office_pack"]
    o1["doc, sheet, slides, whiteboard"]
    o2["templates, lattice, import, chart, analysis"]
  end
  subgraph aip["ai: omni_ai_pack"]
    a1["ai, aistudio, kaggle"]
  end
  subgraph arp["ar: omni_ar_pack"]
    r1["ar3d (Companion mounts outside a window)"]
  end
  subgraph assist["assist: omni_assist_pack"]
    s1["twin, assistant (TwinRunner mounts outside a window)"]
  end
  subgraph virtualp["virtual: omni_virtual_pack"]
    v1["vlattice"]
  end

  corep --> PACKS
  office --> PACKS
  aip --> PACKS
  arp --> PACKS
  assist --> PACKS
  virtualp --> PACKS
  PACKS --> META
  PACKS --> APPS
  PACKS --> INTENT

  edition{"Edition has the app? (features.js hasApp)"}
  packgate{"Pack on? (packOn)"}
  open["Window opens: APPS kind loads its chunk"]
  refuse["Toast: say add pack name"]
  APPS --> edition
  edition -->|"no"| locked["Locked tile: unlocked in a bigger edition"]
  edition -->|"yes"| packgate
  packgate -->|"yes"| open
  packgate -->|"no, voice intent of the pack"| refuse
  packgate -->|"no, open app"| autoon["reducer open: packsFor turns the pack on"]
  autoon --> open
```

Rules the code enforces:

- `packOn(settings, id)` is true for `core` and for any `settings.packs[id] === true`.
- `runText` refuses an intent whose pack is off (`intentPack(intent)` and `packOn`), with a hint to add the pack.
- Opening an app is never refused for a pack reason: the reducer's `open` case calls `packsFor([win])` and switches the pack on. The executor tells the person which pack it turned on.
- `hydrate`, `importws` and `restoreSaved` call `packsFor(windows)`, so a saved or shared board never loses a window because its pack is off.
- A pack cannot be removed while its windows are open ("Close the ... windows first").

---

## 4. Class diagrams

### 4.1 Hands and the cursor glide

`HandEngine` (in `packages/hands-voice/src/gestures.js`) keeps one record per tracked hand, each with its own detectors. `HandsController` tracks at most 2 hands. The glide (`src/input/glide.js`) eases what is drawn for a hand toward the hand's real position at the display's frame rate. Camera frames come at about 30 per second; screens refresh at 60 to 120 Hz.

```mermaid
classDiagram
  class HandEngine {
    +width number
    +height number
    +mode string
    +hands Map
    +stretching boolean
    +clap ClapDetector
    +comfort ComfortModel
    +sens object
    +holdMs number
    +setSensitivity(level)
    +setMode(mode)
    +resize(width, height)
    +noteUndo(t)
    +update(frames, t)
    -_hand(key)
    -_tune(h)
    -_press(h, t, data)
    -_release(h)
    -_canPress(t)
    -_emit(type, data)
  }
  class HandRecord {
    +key string
    +signs object
    +swipe SwipeDetector
    +depth DepthSensor
    +dwell DwellTracker
    +snap SnapGesture
    +pinch PinchDetector
    +pose PoseTracker
    +cursor MotionCursor
    +ratio RollingMoments
    +active string
  }
  class SwipeDetector {
    +minTravel number
    +windowMs number
    +straightness number
    +cooldownMs number
    +pts Array
    +update(p, t, pose)
    +reset()
  }
  class ClapDetector {
    +apart number
    +together number
    +windowMs number
    +cooldownMs number
    +update(a, b, t)
  }
  class PoseLatch {
    +required number
    +armed boolean
    +fired(state, pose)
  }
  class PinchDetector {
    +update(ratio)
    +reset()
  }
  class PoseTracker {
    +holdFrames number
    +update(raw)
    +reset()
  }
  class MotionCursor {
    +speed number
    +jitter number
    +still boolean
    +configure(sens)
    +update(p, t, opts)
    +at(t, ms)
    +reset()
  }
  class DepthSensor {
    +update(span, tMs)
    +rebase()
    +reset()
  }
  class DwellTracker {
    +update(target, tMs, holdMs)
    +reset()
  }
  class SnapGesture {
    +update(lm, t, aspect)
  }
  class ComfortModel {
    +configure(o)
    +update(hand, t, opts)
    +notePress(t)
    +noteUndo(t)
    +holdFor(target)
  }
  class Glide {
    <<object>>
    +tau 55
    +snapPx 900
    +set(hand, x, y)
    +jump(hand, x, y)
    +flush(hand)
    +get(hand)
    +remove(hand)
    +clear()
    +tick()
  }
  class HandsController {
    <<component>>
    +feed(frames, t, aspect)
    +onAction(e)
  }

  HandEngine "1" *-- "0..*" HandRecord : one per hand
  HandEngine *-- ClapDetector
  HandEngine o-- ComfortModel
  HandRecord *-- SwipeDetector
  HandRecord *-- "7" PoseLatch : one per sign
  HandRecord *-- PinchDetector
  HandRecord *-- PoseTracker
  HandRecord *-- MotionCursor
  HandRecord *-- DepthSensor
  HandRecord *-- DwellTracker
  HandRecord *-- SnapGesture
  HandsController --> HandEngine : update
  HandsController *-- Glide : createGlide
```

How the glide works:

- `HandsController` calls `glide.set(hand, x, y)` on each `cursor` event. The glide moves the drawn cursor, and sends `pointermove` for a window the hand carries.
- Each display frame a point moves a fraction `a = 1 - exp(-dt / tau)` of the way to its target, with `tau` 55 ms. It never overshoots. The `requestAnimationFrame` loop stops when every point is within 0.35 px.
- A first sighting, or a jump of more than `snapPx` (900 px), lands at once.
- `grabStart` and `strokeStart` call `jump()`, so a carry starts exactly where the hand is. `grabEnd` and `strokeEnd` call `flush()`, then send `pointerup` at the hand's exact point.
- Presses and dwell still use the hand's real position. Only the picture is smoothed.
- Measured in a 600 px reach: the biggest single on-screen step fell from 85 px to 22 px, settling about 90 ms later.

`DepthSensor.rebase()` restarts push detection when the pose changes, so a change of hand shape is not read as a push toward the screen.

### 4.2 NAHM: context engine and intent model

Loaded lazily by `loadNahm()` in `src/commands/execute.js` as `new m.ContextEngine({ parse: parseCommand })`.

```mermaid
classDiagram
  class ContextEngine {
    +parse function
    +memorySize number
    +memory Array
    +gestures Ring
    +outcomes Ring
    +model IntentModel
    +remember(intent)
    +lastOf(pred)
    +rank(text, app)
    +decide(text, app)
    +suggest(text, app, k)
    +sign(sign, app, t)
    +noteOutcome(o, t)
    +breakHint(o, now)
    -_anaphora(t)
    -_prior(id, app)
  }
  class IntentModel {
    +dims number
    +hidden number
    +classes Array
    +index Map
    +W1 Float32Array
    +b1 Float32Array
    +W2 Float32Array
    +b2 Float32Array
    +trained boolean
    +train(examples, opts)
    +predict(text, k)
    +serialize()
    +deserialize(o)$
    -_forward(f, h, p)
  }
  class Ring {
    +buf Array
    +size number
    +n number
    +push(x)
    +recent(ms, now)
    +last
  }
  class Lexicon {
    <<module>>
    +INTENT_GRAMMAR Array
    +GRAMMAR_BY_ID Map
    +OPENINGS Array
    +CLOSINGS Array
    +expandLexicon(o)
    +fillCanonical(template)
    +LEXICON_STATS
  }
  class ModelModule {
    <<module>>
    +DEFAULTS
    +features(text, dims)
    +fnv1a(s)
    +getModel(opts)
    +resetModel()
    +trainingSet(o)
  }
  class Executor {
    <<module>>
    +runText(text, source, forced)
    +pickSuggestion(i, source)
  }
  ContextEngine *-- "2" Ring : gestures and outcomes
  ContextEngine --> IntentModel : rank uses predict
  ContextEngine ..> Lexicon : GRAMMAR_BY_ID, fillCanonical
  ModelModule ..> IntentModel : getModel trains shared
  IntentModel ..> Lexicon : classes from INTENT_GRAMMAR
  Executor --> ContextEngine : decide, suggest, remember, noteOutcome
```

### 4.3 Store and executor

```mermaid
classDiagram
  class Store {
    <<object>>
    -state WorkspaceState
    -subs Set
    +getState()
    +dispatch(action)
    +subscribe(f)
  }
  class Reducer {
    <<function>>
    +reducer(s, a) WorkspaceState
  }
  class StoreProvider {
    <<component>>
    +load()
    +saveDebounceMs 400
  }
  class Executor {
    <<object>>
    -miss object
    -lastBatch object
    -resetAsked number
    +run(intent)
    +runText(text, source, forced)
    +runActions(text, source)
    +runVoice(text)
    +pickSuggestion(i, source)
    +suggestions()
    +undoBatch()
    +hasBatch()
    +hand(intent)
    +loadDemo()
    +centerWorld()
  }
  class WorkspaceState {
    +windows Array
    +camera object
    +focusId string
    +nextZ number
    +datasets object
    +settings Settings
    +meetings Array
    +tasks Array
    +twin object
    +aiComponents Array
    +mcpServers Array
    +log Array
    +toasts Array
    +history Array
    +future Array
    +cloud object
    +viewport object
    +fullscreenId string
    +animating boolean
  }
  class Settings {
    +theme string
    +hands boolean
    +voice boolean
    +snap boolean
    +handMode string
    +handSens string
    +layout string
    +packs object
    +voiceAction boolean
    +ai object
  }
  class Win {
    +id string
    +kind string
    +title string
    +x number
    +y number
    +w number
    +h number
    +z number
    +props object
    +min boolean
  }
  class Meeting {
    +id string
    +title string
    +with Array
    +start number
    +minutes number
    +every string
    +count number
    +tz object
    +status string
    +heard string
  }
  class Task {
    +id string
    +title string
    +priority string
    +due number
    +done boolean
    +created number
  }
  class ContextEngine
  class Features {
    <<module>>
    +EDITION
    +FEATURES
    +gate(intent, ed)
  }
  class Packs {
    <<module>>
    +packOn(settings, id)
    +intentPack(intent)
    +packOf(kind)
  }
  class Channels {
    <<module>>
    +parseCommand(text, ctx)
    +allowedFor(intent, source)
    +intentChannel(intent)
  }
  StoreProvider *-- Store
  Store --> Reducer : applies
  Store *-- WorkspaceState
  WorkspaceState *-- Settings
  WorkspaceState *-- "0..*" Win
  WorkspaceState *-- "0..*" Meeting
  WorkspaceState *-- "0..*" Task
  Executor --> Store : getState, dispatch
  Executor --> Features : gate
  Executor --> Packs : packOn, intentPack
  Executor --> Channels : parseCommand, allowedFor
  Executor ..> ContextEngine : lazy loadNahm
```

---

## 5. Sequence diagrams

### 5.1 A voice command, end to end

The path of one spoken sentence, "open calendar". Hooks for tests (`window.__omni.say`) enter at `executor.runVoice`.

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant MIC as Microphone
  participant SR as SpeechRecognition or NativeSpeech
  participant VC as VoiceController
  participant EX as Executor
  participant CE as ContextEngine lazy
  participant ST as Store
  participant UI as React UI and Toasts

  P->>MIC: speaks
  MIC->>SR: audio (stays on device)
  SR-->>VC: onresult, final transcript
  VC->>EX: runVoice(text)
  alt settings.voiceAction
    EX->>EX: runActions(text, voice), see 5.5
  else one command
    EX->>EX: runText(text, voice)
    EX->>EX: parseCommand(text, columns)
    opt intent not concrete, such as dictate or none
      EX->>CE: loadNahm then decide(text, appContext)
      CE-->>EX: rules, memory, model or clarify
    end
    EX->>EX: gate(intent, FEATURES) edition check
    EX->>EX: intentPack and packOn pack check
    EX->>EX: allowedFor(intent, voice) channel check
    EX->>EX: run(intent with source voice)
    EX->>ST: dispatch open calendar
    ST->>ST: reducer, then notify subscribers
    ST-->>UI: useSyncExternalStore re-render, window lazy-loads
    EX->>ST: dispatch toast and log
    ST-->>UI: toast shown
    EX-)CE: remember(intent) for follow-ups
  end
```

### 5.2 Spoken meeting, pending review, approve

Spoken meetings are never booked straight away. They wait as `status: 'pending'` with the words heard, until the person approves them by voice, a thumbs-up or a click.

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant EX as Executor
  participant CAL as lib/calendar.js
  participant ST as Store
  participant CA as CalendarApp
  participant HC as HandsController

  P->>EX: voice: schedule a call with Sam tomorrow at 3 pm IST
  EX->>EX: parseCommand gives schedule with day, time, zone label IST
  EX->>CAL: meetingFromIntent(intent, meetings, now, id)
  CAL->>CAL: resolveDay, zonedTime via Intl zoneOffset, conflicts
  CAL-->>EX: meeting and clash list
  EX->>ST: dispatch meeting with status pending and heard text
  EX->>ST: openOrFocus calendar with focusDay and review id
  ST-->>CA: re-render, review panel lists pending meetings
  EX-->>P: toast: Review, say approve meeting or show a thumbs up
  opt follow-up words
    P->>EX: voice: make it 4 pm
    EX->>EX: NAHM memory reads reschedule
    EX->>ST: dispatch meeting moved, still pending
  end
  alt approve by voice
    P->>EX: voice: approve meeting
    EX->>EX: meetapprove is a shared intent, allowed for voice
  else approve by thumbs-up
    P->>HC: holds thumbs up
    HC->>HC: signAction sees a pending meeting
    HC->>EX: run meetapprove
  else approve by click
    P->>CA: clicks Approve
    CA->>EX: run meetapprove with id
  end
  EX->>ST: dispatch meeting without status and heard, approved now
  EX-->>P: toast: Booked
  Note over CA: Discard runs meetreject, which removes the meeting
```

### 5.3 Unclear sentence: top-3 suggestions, then simple phrases

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant EX as Executor runText
  participant CE as ContextEngine
  participant SG as Suggest
  participant UI as Toasts and speech

  P->>EX: an unclear sentence
  EX->>EX: parseCommand gives dictate or none
  EX->>CE: decide(text, appContext)
  CE-->>EX: source clarify (or a model guess of a RISKY intent)
  EX->>CE: noteOutcome refused
  EX->>EX: n is miss.n plus 1 inside 3 minutes, else 1
  alt n at most MAX_TRIES, which is 3
    EX->>CE: suggest(text, appContext, 3)
    CE-->>EX: three options with label, example and run
    EX->>SG: event omni:suggest with options, attempt n, max 3
    EX->>UI: toast: Did you mean 1, 2, 3. Try n of 3
    alt pick by tap
      P->>SG: taps option 2
      SG->>EX: pickSuggestion(1)
    else pick by voice
      P->>EX: the second one
      EX->>EX: PICK regex matches, pickSuggestion(1)
    end
    alt option has a ready run intent
      EX->>EX: runText(option text, source, forced run)
      EX->>SG: clearMiss, event omni:suggest null
    else option needs details
      EX->>UI: toast: Say it with the details, like the example
    end
    opt person rephrases and it is understood
      P->>EX: a clearer sentence
      EX->>EX: concrete intent runs, clearMiss
    end
  else fourth miss in a row
    EX->>CE: suggest(text, appContext, 2) for near phrases
    EX->>SG: event omni:simple with up to 6 phrases and spellings
    EX->>UI: toast and event omni:speak: please use short, simple English phrases
    EX->>EX: miss counter reset
    P->>SG: taps a phrase such as open calendar
    SG->>EX: runText(phrase, keyboard)
  end
```

### 5.4 A hand sign

```mermaid
sequenceDiagram
  autonumber
  participant CAM as Camera video
  participant HL as MediaPipe HandLandmarker
  participant HC as HandsController feed
  participant GL as Glide
  participant HE as HandEngine
  participant EX as Executor
  participant ST as Store

  loop every new video frame, about 30 per second
    CAM->>HL: detectForVideo(video, now)
    HL-->>HC: landmarks and handedness, at most 2 hands
    HC-)HC: event omni:hand-frame with the first raw hand
    HC->>HE: update(frames, t)
    HE->>HE: per hand: MotionCursor, PoseTracker, pinch median, DepthSensor
    HE->>HE: a pose change calls DepthSensor.rebase()
    HE-->>HC: onAction cursor with hand, x, y
    HC->>GL: set(hand, x, y)
    HE->>HE: PoseLatch of the current pose fires after 12 still frames
    HE-->>HC: onAction sign with name, for example peace
  end
  loop every display frame until within 0.35 px
    GL->>GL: move a = 1 - exp(-dt / 55 ms) of the way, draw the cursor
  end
  HC-)HC: event omni:sign with name
  alt mind gym running and sign is not thumbs-down
    HC->>HC: the gym reads the sign as an answer
  else normal
    HC->>HC: signAction(name, state, paletteOpen)
    HC->>EX: run open sticky
    EX->>ST: dispatch open
    HC->>ST: dispatch log with source hands
  end
```

### 5.5 Voice to action: one long sentence, a batch, undo

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant EX as Executor runActions
  participant ACT as parseActions
  participant ST as Store
  participant CO as Companion AR pack

  P->>EX: tomorrow I have a meeting with Priya at 3 and I need to send the slides before that
  EX->>ACT: parseActions(text, columns)
  ACT->>ACT: cleanSpeech removes fillers, splitClauses at connectors
  ACT->>ACT: parseCommand per clause, implicit reading, day carried forward
  ACT-->>EX: schedule clause and task clause
  EX->>EX: note ids of windows, meetings, tasks before
  EX-)CO: event omni:work on
  loop each action
    EX->>EX: gate, pack check, allowedFor voice
    alt allowed
      EX->>ST: run with source voice (a meeting becomes pending)
    else blocked
      EX->>EX: result skipped with the reason
    end
    EX->>ST: dispatch log with batch true
  end
  EX->>EX: lastBatch holds the new window, meeting and task ids
  EX->>ST: append to the Voice actions note, or open it
  EX-)CO: event omni:work off
  EX-->>P: toast: Did 2 things. Say undo that to take them back
  alt within 120 s: undo that, or thumbs down
    P->>EX: undo
    EX->>EX: undoBatch()
    EX->>ST: unmeeting, untask and close for each id in the batch
    EX-->>P: toast: Took back the last batch
  else later
    EX->>ST: plain layout undo
  end
```

---

## 6. State machines

### 6.1 Meeting status

```mermaid
stateDiagram-v2
  [*] --> Pending : spoken by voice or review flag
  [*] --> Booked : typed, palette or form
  Pending --> Pending : reschedule, make it 4 pm
  Pending --> Booked : meetapprove by voice, thumbs-up or click
  Pending --> [*] : meetreject, discard
  Booked --> [*] : unschedule, cancel the meeting
```

Pending meetings are left out of the `.ics` export.

---

## 7. Deployment

```mermaid
flowchart LR
  subgraph repo["Repository"]
    src["apps/web, apps/api, packages"]
    bw["scripts/build-web.mjs targets"]
  end

  subgraph builds["Vite builds of apps/web"]
    dserver["dist (VITE_EDITION server)"]
    dclient["dist-client"]
    dlite["dist-lite"]
    drender["dist-render (API same-origin)"]
    dnetlify["dist-netlify (Render API URL)"]
    dpages["dist-pages (base /omniworkspace/, 404.html, .nojekyll)"]
    dmobile["dist-mobile (Render API URL)"]
  end

  subgraph ci["GitHub Actions"]
    ciy["ci.yml: unit tests, all editions, Netlify and Pages builds, Render smoke, e2e"]
    pagesy["pages.yml: deploy dist-pages"]
    mobiley["mobile.yml: Android APK and AAB, iOS project and simulator build"]
  end

  subgraph runtime["Runtime"]
    gh["GitHub Pages"]
    nl["Netlify (netlify.toml)"]
    rd["Render web service (render.yaml): node apps/api/src/server.js"]
    android["Android app (Capacitor)"]
    ios["iPhone and iPad app (Capacitor)"]
    pwa["Installed PWA (sw.js caches the shell)"]
  end

  src --> bw
  bw --> drender
  bw --> dnetlify
  bw --> dpages
  bw --> dmobile
  src --> dserver
  src --> dclient
  src --> dlite
  ciy --> dserver
  ciy --> dclient
  ciy --> dlite
  pagesy --> dpages --> gh
  dnetlify --> nl
  drender --> rd
  mobiley --> dmobile
  dmobile --> android
  dmobile --> ios
  gh --> pwa
  nl --> pwa
  rd --> pwa
  gh -->|"API calls"| rd
  nl -->|"API calls"| rd
  android -->|"API calls from https://localhost"| rd
  ios -->|"API calls from capacitor://localhost"| rd
```

| Target | Command | Edition | API |
|---|---|---|---|
| Render (app and API in one service) | `npm run build:render`, start `npm start` | server | same origin (`VITE_API_URL=same-origin`) |
| Netlify | `npm run build:netlify` | server (overridable) | Render URL (`OMNI_API_URL` overrides) |
| GitHub Pages | `npm run build:pages` | server | Render URL |
| Android and iOS | `npm run build:mobile`, then Capacitor | server | Render URL |
| Client or lite (static only) | `VITE_EDITION=client` or `lite` with `npm run build -w @omni/web` | client, lite | none |

Render notes from `render.yaml`: health check `/api/health`, `CORS_ORIGIN` lists the other front ends and the app shells (`https://localhost`, `capacitor://localhost`), `RATE_LIMIT` 240, `RELAY_ENABLED` true, `DATA_DIR` for JSON files. The free plan disk is temporary and the service sleeps when idle; `warmApi` pings `/api/health` at app start.

The service worker (`apps/web/public/sw.js`) caches only same-origin GETs: navigations network-first, hashed assets cache-first. It never caches `/api/`, AI providers, MCP servers or the hand-model CDN. It is not registered in the native apps or with `?nosw`.

---

## 8. Data flow and storage

```mermaid
flowchart TB
  subgraph mem["Memory only"]
    ds["Dataset registry: rules and MultiOmni columns"]
    nahmw["NAHM weights, trained in the page"]
  end

  subgraph local["localStorage on this device"]
    ws["omni.workspace.v1: savedText (rules document, settings, cloud link)"]
    sec["omni.ai.secrets.v1: AI keys, MCP tokens, Kaggle token"]
    pref["omni.ai.remember.v1"]
    av["omni.twin.avatar.v1: hologram picture"]
    bk["omni.beforeshare.v1: board before a shared link opened"]
    tpl["omni.mytemplates.v1"]
    tour["omni.tour.v1"]
  end

  subgraph session["sessionStorage"]
    sec2["omni.ai.secrets.v1 when remember is off"]
  end

  subgraph out["Leaves the device only on request"]
    omniws[".omniws file: scrubbed of keys and tokens"]
    sharelk["Lifetime link hash w=: board only"]
    cloud["Cloud save: workspaceDoc to /api/workspaces"]
    prompts["AI prompts to the chosen provider, with the user's key"]
  end

  store["Store (state)"] -->|"debounced 400 ms"| ws
  ds -->|"serializeDatasets: rules only"| ws
  store --> omniws
  store --> sharelk
  store --> cloud
  sec --> prompts
  sec -.->|"never written"| omniws
  sec -.->|"never written"| cloud
  sec -.->|"never written"| sharelk
  av -.->|"never exported"| omniws
```

What never leaves the device:

| Item | Where it lives | Guard in code |
|---|---|---|
| Camera frames | the page only | `HandsController` runs MediaPipe locally |
| Microphone audio | the page only | the recognizer hands `VoiceController` words, not audio; `SnapController` keeps only analyser buffers |
| AI keys, MCP tokens, Kaggle token | `omni.ai.secrets.v1` (local or session) | `ai/keys.js`; `omniws.js` `scrub()` drops keys matching `api_key, token, secret, password, authorization`; `workspaceDoc` keeps only `id, name, url, enabled` of MCP servers |
| Twin photo | never stored; only the hologram in `omni.twin.avatar.v1` | `lib/twin.js`, `omniws.js` |

Relays (`apps/api/src/relay.js`) forward keys per request and never store them. The Omnistack vault (`apps/api/src/omnistack/vault.js`) keeps only ciphertext in memory; its key exists only inside the caller's token.

---

## 9. Related documents

- [design-hld.md](design-hld.md): goals, principles, subsystems, risks.
- [design-lld.md](design-lld.md): module APIs, data structures, event bus, storage keys, intents, parameters.
- [purpose.md](purpose.md): why each part exists and what it deliberately does not do.
- [specification.md](specification.md): repository specification, file by file.
- [how-it-works.md](how-it-works.md): narrative of how the app works and is optimized.
- [NAHM-NAHAI.md](NAHM-NAHAI.md): the intent model and context engine in depth.
- [multi-omnidimensional.md](multi-omnidimensional.md): the rules engine.
- [testing.md](testing.md) and [test-results.md](test-results.md): test layers and latest results.

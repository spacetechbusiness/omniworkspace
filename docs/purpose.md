# Omni Workspace: purpose and context

Omni Workspace is an infinite board of windows that a person drives with their hands and voice, with mouse, touch and keyboard as equal partners. It starts small: a notepad, sticky notes, tasks and a calendar. Everything else comes in optional packs that load only when switched on. It runs in the browser first and works offline. It keeps rules instead of raw data where it can. It never acts on a risky guess, and it asks before it adds anything it heard to the calendar. This document explains why each part exists, who it is for, when to use it, and what it deliberately does not do. It is written for product readers and engineers alike. For the structure see [architecture.md](architecture.md); for the design see [design-hld.md](design-hld.md) and [design-lld.md](design-lld.md).

Last updated: 2026-12-26

## Contents

1. [Why Omni Workspace exists](#1-why-omni-workspace-exists)
2. [Who it is for](#2-who-it-is-for)
3. [The shape of the product](#3-the-shape-of-the-product)
4. [Core pack (always on)](#4-core-pack-always-on)
5. [Office pack](#5-office-pack)
6. [AI pack](#6-ai-pack)
7. [AR pack](#7-ar-pack)
8. [Assist pack](#8-assist-pack)
9. [Virtual pack](#9-virtual-pack)
10. [Identity pack](#10-identity-pack)
11. [Cross-cutting features](#11-cross-cutting-features)
12. [What Omni Workspace is not](#12-what-omni-workspace-is-not)

---

## 1. Why Omni Workspace exists

Most work tools assume a mouse, a keyboard and a desk. Many moments do not fit that. A person may stand at a whiteboard, cook with messy hands, present to a room, or simply prefer to talk. Omni Workspace treats hands and voice as first-class input, not as add-ons.

The product rests on a few ideas, each visible in the code:

| Idea | What it means in practice |
|---|---|
| One executor for every input | A spoken sentence, a hand sign, a palette command (Ctrl+K) and a button all become the same intent object and run through one executor (`apps/web/src/commands/execute.js`). |
| Hands own space, voice owns meaning | Hands move, pinch, swipe and approve. Voice says what to make. Each intent is allowed only on the channels that fit it. |
| Start minimal, grow on demand | The core pack is always on. Six optional packs (office, AI, AR, assist, virtual, identity) load lazily when switched on, or when one of their apps is opened. |
| Offline and on the device first | The command parser, gesture engine, intent model and rules engine all run in the page. A service worker caches the app shell. The API is optional. |
| Rules, not raw data | Imported tables are encoded into rules by `@omni/multiomni`. A recurring meeting is one rule, not a list of copies. |
| Never act on a harmful guess | An unclear sentence gets up to three suggestions. Risky intents never run from a model guess. Spoken meetings wait for review. |
| The device belongs to one person | Owner-only input can ignore other hands and voices. A one-person lock seals the workspace behind a passphrase and an optional passkey. |

The look is an original starship-bridge style: a starfield, a launch bay you enter by saying "punch it", a warp effect, an orb dock and hologram panels. It is the product's own design.

## 2. Who it is for

| Reader | Why they would use it |
|---|---|
| Knowledge workers | Notes, tasks, meetings, documents, sheets and slides on one board, with exports to Word, Excel, PowerPoint and `.ics`. |
| People who prefer to talk | Whole sentences become a batch of actions ("tomorrow I have a meeting with Priya at 3, and I need to send the slides to John"). |
| People who cannot or would rather not use a mouse | Camera hands, a finger snap, an air touch mode and voice cover the common actions. |
| Presenters and people at a distance from the screen | Swipes, claps and hand signs work from across a room. |
| Phone and tablet users | The same app runs as a PWA and as Android and iOS shells (Capacitor). |
| Data and AI tinkerers | Bring-your-own-key AI chat and agent, MCP servers, Kaggle, data import, charts and analysis on rules. |
| Learners | A built-in Assistant teaches every voice command and gesture, with practice. |

## 3. The shape of the product

The diagram shows the packs and what each one holds. Editions (section 11.8) decide which apps a build can offer at all.

```mermaid
flowchart TB
  board["Infinite board and starfield"]
  core["Core pack: notepad, sticky, tasks, calendar"]
  office["Office pack: docs, sheets, slides, whiteboard, templates, lattice, import, chart, analysis"]
  ai["AI pack: AI chat, AI Studio, Kaggle"]
  ar["AR pack: AR studio, holo companion"]
  assist["Assist pack: Assistant, digital twin"]
  virtual["Virtual pack: virtual lattice"]
  identity["Identity pack: LifePass, one-person lock"]
  input["Hands, voice, snap, keyboard, mouse, touch"]
  input --> board
  board --> core
  board -.-> office
  board -.-> ai
  board -.-> ar
  board -.-> assist
  board -.-> virtual
  board -.-> identity
```

Solid line: always present. Dotted line: optional, loaded when switched on in the Packs dialog, by voice ("enable the AI pack"), or by opening one of the pack's apps.

---

## 4. Core pack (always on)

The core pack (`omni_core`) is the smallest useful workspace. It is always on and cannot be switched off.

### 4.1 Notepad

- **Purpose.** Quick free text, by keyboard or by voice dictation.
- **Who and when.** Anyone capturing a thought, meeting notes, or a dictated paragraph.
- **Context.** Voice to action writes every batch it runs into a notepad titled "Voice actions", so there is a plain record of what was heard and done.
- **Does not.** Format rich text or sync live with other people. Rich documents live in Docs (office pack).

### 4.2 Sticky notes

- **Purpose.** Short coloured reminders placed anywhere on the board.
- **Who and when.** Visual thinkers who arrange ideas spatially.
- **Context.** Five colours: amber, cyan, violet, lime and rose. Notes can be grouped into lattice boxes (office pack).
- **Does not.** Hold long text, due dates or reminders. Use tasks for anything with a deadline.

### 4.3 Tasks

- **Purpose.** A to-do list with priority and due days, made by hand or by saying "I need to ...".
- **Who and when.** Anyone tracking work; also the digital twin, which can work through tasks while the person is away.
- **Context.** Voice to action turns "need to", "have to" and "remember to" clauses into tasks, and carries a day said earlier in the sentence ("tomorrow ... before that").
- **Does not.** Assign tasks to other people or send notifications outside the app.

### 4.4 Calendar

- **Purpose.** Plan meetings by voice or by hand, with time zones, recurrence and review.
- **Who and when.** Anyone who schedules, especially across time zones.
- **Context.**
  - A meeting is a rule (start, duration, repeat), not a list of copies. Repeats can be every day, every weekday or every week.
  - Without a time, it takes the first free slot inside working hours (9 to 18 by default) on a 15-minute grid.
  - A time with a zone ("3 pm IST") is read as that wall-clock time in that zone, using the browser's `Intl` data.
  - Meetings heard by voice arrive as pending. The person approves them by voice, with a thumbs up, or in the review panel. Saying "reject the meeting" or "don't book it" drops them.
  - `.ics` export leaves pending meetings out.
- **Does not.** Invite attendees, read or write other calendar services, or add a spoken meeting without approval.

---

## 5. Office pack

The office pack (`omni_office_pack`) adds the document and data tools. Its own blurb: "Docs, Sheets, Slides with Word / Excel / PowerPoint export, whiteboard, 107 templates, lattice boxes, data import, charts and analysis."

### 5.1 Docs, Sheets and Slides

- **Purpose.** Write, calculate and present on the board, then hand the result to people who use standard office files.
- **Who and when.** Anyone producing a report, a budget or a deck.
- **Context.** Exports to `.docx`, `.xlsx` and `.pptx` are written by `packages/office-writers`, with no third-party dependencies.
- **Does not.** Edit together in real time, or open and round-trip every feature of existing Office files.

### 5.2 Whiteboard and templates

- **Purpose.** Free drawing and ready starting points for common documents and diagrams.
- **Who and when.** Workshops, brainstorming, and anyone who does not want to start from a blank page.
- **Context.** Templates can be saved as the person's own. With an AI key, a flow diagram can be drafted from a short brief.
- **Does not.** Replace a dedicated vector design tool.

### 5.3 Lattice boxes

- **Purpose.** Tidy a busy board. A box locks to fold its member windows away, and unlocks to lay them out again on a lattice under the box.
- **Who and when.** People with many windows, or who want some windows out of sight.
- **Context.** A box can carry a key: a passcode (kept only as a salted SHA-256 hash, never the text) and/or a finger key, a sequence of finger-to-thumb touches played with a real hand on camera or tapped on four buttons.
- **Does not.** Encrypt the windows inside. A box key hides and guards against casual use. Encryption at rest comes from the one-person lock (section 10.2).

### 5.4 Import, chart and analysis

- **Purpose.** Bring a table in, turn it into rules, then chart and analyse it.
- **Who and when.** Analysts and curious users with CSV data.
- **Context.** Import encodes rows into `@omni/multiomni` rules and keeps the rules, not the raw cells. A sales demo builds 57,600 rows to try it out. Charts and analysis read from the rules.
- **Does not.** Keep the original raw rows, or act as a database server.

---

## 6. AI pack

The AI pack (`omni_ai_pack`): "AI chat and agent with your own Claude / OpenAI / Grok / Gemini key, AI Studio (keys, MCP servers, components) and Kaggle."

### 6.1 AI chat and agent

- **Purpose.** Ask a model questions, or let an agent use the workspace's tools to do a job.
- **Who and when.** People who already have an account with an AI provider.
- **Context.**
  - Bring your own key. Keys stay in the browser. Calls go straight to the provider, or through a pass-through relay in the server edition.
  - The agent runs at most 8 steps by default. Tools that change the workspace ask for approval first.
- **Does not.** Supply a shared key, host a large model, or act on mutating tools without approval.

### 6.2 AI Studio

- **Purpose.** One place to manage provider keys, MCP servers and reusable components.
- **Who and when.** Power users connecting extra tools to the agent.
- **Does not.** Run MCP servers itself. It connects to servers the person provides.

### 6.3 Kaggle

- **Purpose.** Browse notebooks, competitions, datasets, models and benchmarks from inside the workspace.
- **Who and when.** Data scientists and learners who use Kaggle.
- **Context.** Uses the person's own Kaggle token.
- **Does not.** Train models or submit competition entries on the person's behalf.

---

## 7. AR pack

The AR pack (`omni_ar_pack`): a photo becomes a 3D element, and a holo companion lives on the board.

### 7.1 AR studio

- **Purpose.** Turn a photo into a 3D relief to turn by hand, place in the room through the camera, or export as `.glb`.
- **Who and when.** Makers, presenters and anyone who wants a quick 3D object from a picture.
- **Does not.** Do full photogrammetry or reconstruct hidden sides. It is a relief built from one image.

### 7.2 Holo companion

- **Purpose.** An AR element that moves on the board by itself or by hand, and speaks results.
- **Who and when.** People who like a visible, spoken helper.
- **Context.** Modes: auto, follow and stay. Its speech pitch follows the owner's registered voice pitch (F0), so it sounds like a relative of the owner's voice, not a clone of it.
- **Does not.** Clone a voice or synthesise speech from voice samples.

---

## 8. Assist pack

The assist pack (`omni_assist_pack`): "Digital twin: a hologram that works through your tasks while you are away, with or without your approval. The Assistant: every voice command and gesture."

### 8.1 Assistant

- **Purpose.** Teach the product inside the product.
- **Who and when.** New users, and anyone who forgot a phrase or a gesture.
- **Context.** Tabs for Learn (lessons), Voice (what to say), Hands (every gesture), Mind gym and Log (what ran). It can start the guided tour.
- **Does not.** Need a network connection or an AI key.

### 8.2 Mind gym

- **Purpose.** Short, playful hand-sign exercises with a self-awareness check.
- **Who and when.** A break between tasks, or practice with the hand signs.
- **Context.**
  - Memory: a sequence of signs to repeat; it grows by one after a perfect round and shrinks after two misses in a row (span 2 to 9).
  - Mirror: a two-hand pattern to copy quickly.
  - Calm: open and close the hand with a slow breath, 6 per minute, with feeling rated before and after.
  - Calibration: before each answer the person says how sure they are (1 to 5); the app compares confidence with results.
- **Does not.** Make medical, therapeutic or cognitive-improvement claims. Whether brain-training gains carry over to everyday life (far transfer) is contested in research. The mind gym is a game and a practice tool, nothing more.

### 8.3 Digital twin

- **Purpose.** A hologram that works through queued tasks while the person is away.
- **Who and when.** People who leave tasks that the app can do by itself.
- **Context.**
  - The person counts as present when the page is visible and there was input in the last 60 seconds, or the camera saw a hand in the last 10 seconds.
  - Two modes: approve (each step waits for a yes, by button or thumbs up) and auto.
  - It runs one job at a time. In the lite edition it runs command-style tasks without AI.
  - The avatar is built from a photo; only the hologram is kept, the photo is discarded.
- **Does not.** Act as the person outside the app, or keep their photo.

---

## 9. Virtual pack

### 9.1 Virtual lattice

- **Purpose.** Show how a lattice of boxes can be laid out from one rule first, then filled with real values from live feeds, with storage only where values landed.
- **Who and when.** People exploring the rules engine, and demos of live data.
- **Context.** Feeds include the ISS position, earthquakes, weather and coin prices, or the person's own link. Memory is paged in pages of 256 boxes. Totals, means and slopes come from the `MultiOmni` store and are checked against plain adding. Feeds start only on request.
- **Does not.** Store a full copy of every feed, or poll anything before the person asks.

---

## 10. Identity pack

The identity pack (`omni_identity_pack`): "LifePass: your digital identity with an encrypted QR code, and the one-person lock (passkey + your spoken passphrase + your voice tone)."

### 10.1 LifePass

- **Purpose.** A personal digital identity card, signed and encrypted, that fits in a QR code.
- **Who and when.** Someone who wants to carry a portable identity card they control.
- **Context.** The card is encrypted with a key derived from the holder's passphrase and signed (ECDSA P-256), so a reader can tell if it was changed.
- **Does not.** Act as government ID or verify identity with any authority.

### 10.2 One-person lock

- **Purpose.** Keep the workspace private on a shared or lost device.
- **Who and when.** Anyone whose device others can reach.
- **Context.**
  - Setup asks for a spoken passphrase, with an optional passkey (WebAuthn PRF). Unlock can also ask for a few spoken liveness words.
  - Once set up, the workspace is sealed with AES-256-GCM under keys derived from the passphrase or passkey. Hand and voice profiles move into the sealed vault.
  - Repeated wrong attempts trigger a waiting period.
- **Does not.** Recover a forgotten passphrase. There is no server copy of the keys.

### 10.3 Owner-only input

- **Purpose.** Make hands and voice respond only to the registered person.
- **Who and when.** Shared rooms, open offices, family devices.
- **Context.** A handprint (hand proportions) and a voiceprint (spectral bands and pitch) are compared with what the camera and microphone pick up. A near-field gate ignores hands far from the camera.
- **Does not.** Provide security. Hand and voice are soft biometrics: they are a convenience gate that filters out other people. They can be fooled and are not a lock. Encryption comes only from the passphrase or passkey (section 10.2).

---

## 11. Cross-cutting features

### 11.1 Hand gestures

- **Purpose.** Move, select and act without touching anything.
- **Who and when.** Standing, presenting, cooking, or for people who find a mouse hard.
- **Context.** The camera tracks hands on the device (MediaPipe). Pinch drives the board; hand signs, swipes, claps, a finger snap from the microphone and an air touch mode cover common actions. Sensitivity is adjustable. A thumbs up approves whatever is waiting.
- **Does not.** Send video anywhere, or run actions that need words (for example naming a document).

### 11.2 Voice commands

- **Purpose.** Say what to make or do.
- **Who and when.** Anyone who can speak to the device.
- **Context.** The browser or device recogniser turns speech into words. An offline parser turns words into intents. Push-to-talk or always-on.
- **Does not.** Recognise speech itself or send audio to Omni servers.

### 11.3 Voice to action

- **Purpose.** Let people talk naturally and get several actions from one sentence.
- **Who and when.** Busy people dictating a plan in one breath.
- **Context.** Fillers are dropped, the sentence is split into clauses, and each clause becomes a meeting, a task or a note. Every batch is logged to the "Voice actions" note. "Undo" within two minutes reverses the whole batch.
- **Does not.** Commit meetings without review (they arrive as pending).

### 11.4 Time-zone scheduling with review

- **Purpose.** Book across time zones without mental arithmetic, and never book something misheard.
- **Context.** Section 4.4. Spoken meetings are pending until approved; a spoken "move it to 4 pm" keeps a pending meeting pending.
- **Does not.** Guess a zone that was not said; a time without a zone is read in the device's local time.

### 11.5 NAHM suggestions

- **Purpose.** Understand new wordings without acting on a guess.
- **Context.** The NAHM context engine fuses the rule parser, a small on-device intent model and the app's state, and keeps a short working memory of the last 4 actions so follow-ups work ("do that again", "make it 4 pm"). When a sentence is unclear it offers up to three suggestions to pick or rephrase. After 3 misses in a row it shows simple phrases instead. Risky intents (such as reset) never run from a guess.
- **Does not.** Learn from the person's speech or send it anywhere. The model is trained in the page on first use from the app's own phrase lexicon.

### 11.6 Themes and look

- **Purpose.** A calm, original starship-bridge look that people can tune.
- **Context.** 13 themes (universe, galaxy, multiverse, omniverse, nebula, aurora, blackhole, pulsar, deepfield, solar, cosmicweb, comet, light); the lite edition offers 4. Reduced-motion settings are respected. When zoomed out below 0.3 the board draws simple tiles instead of full windows.
- **Does not.** Copy any existing franchise's interface.

### 11.7 Sharing and export

- **Purpose.** Hand a workspace to someone else, or keep a copy.
- **Context.**
  - Lifetime link: the workspace is packed into the link itself, so it needs no server and does not expire. Small workspaces also fit a QR code.
  - Cloud link (server edition): the workspace is saved on the API and shared by id.
  - `.omniws` file: a full export that can be imported again.
  - Opening a shared workspace keeps the previous one so it can be restored.
  - Secrets (AI keys, identity profiles, vault) are never exported.
- **Does not.** Offer live co-editing. Cloud save is last-writer-wins with a version check.

### 11.8 Editions and devices

- **Purpose.** One code base for different hosts and needs.

| Edition | What it has |
|---|---|
| Server | Everything, plus cloud save and share, server-side encoding and the AI and MCP relay. |
| Client | Everything in the browser; files and `.omniws` instead of the cloud; AI calls go straight to the provider. |
| Lite | The essentials: office apps, planner, whiteboard, notes, camera hands, the AR twin, voice, keyboard and snap. No AI and no data engine windows. |

- **Devices.** Web browsers, an installable PWA, and Android and iOS shells built with Capacitor. End-to-end tests (Playwright) run on web, lite, phone, iPhone and iPad profiles.
- **Does not.** Ship different features per device; the edition, not the device, decides.

---

## 12. What Omni Workspace is not

- Not a real-time collaboration suite.
- Not a biometric security product. Hand and voice are soft biometrics and a convenience gate; encryption comes from the passphrase or passkey.
- Not a medical, therapeutic or brain-training product.
- Not an AI model host. It runs a small intent classifier; larger models are the person's own provider accounts.
- Not a speech recogniser. Words come from the browser or device.
- Not a store of raw rows or photos. Raw inputs become rules or small derived pictures, then are dropped.

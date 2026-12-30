# Omni Workspace: feature catalogue

Omni Workspace is an infinite board that holds windows: documents, sheets, slides, a calendar, tasks, notes, a whiteboard, data views, AI tools and more. You move things with your hands (camera), mouse or touch, and you say what you want by voice or by typing. Data is stored as compact "rules" instead of raw rows. The app starts with a small core; everything else comes in packs you switch on. This file lists every feature the app has today, down to small details, as found in the code.

Last updated: 2026-12-30

**How to keep this file updated.** Every change that adds, removes or changes behaviour must update the matching row here in the same commit. If a feature is removed, move it to [Removed](#removed) with the date. Write what the user sees and does, not how it is built.

---

## Contents

1. [Editions](#editions)
2. [Launch and onboarding](#launch-and-onboarding)
3. [Top bar, menu and notices](#top-bar-menu-and-notices)
4. [Apps menu (the orb) and packs](#apps-menu-the-orb-and-packs)
5. [Board and windows](#board-and-windows)
6. [Stack view](#stack-view)
7. [Keyboard and command palette](#keyboard-and-command-palette)
8. [Voice](#voice)
9. [Voice command reference](#voice-command-reference)
10. [NAHM: understanding unusual sentences](#nahm-understanding-unusual-sentences)
11. [Hands (camera gestures)](#hands-camera-gestures)
12. [Core pack: notepad, sticky notes, tasks, calendar](#core-pack-notepad-sticky-notes-tasks-calendar)
13. [Meetings and time zones](#meetings-and-time-zones)
14. [Time and timers](#time-and-timers)
15. [Office pack](#office-pack)
16. [Exports and file formats](#exports-and-file-formats)
17. [Data engine](#data-engine)
18. [AI pack: Omnistack, AI chat, Voice mode, Sign talk, Live view, AI Studio, Kaggle](#ai-pack-omnistack-ai-chat-voice-mode-sign-talk-live-view-ai-studio-kaggle)
19. [AR pack: AR studio and holo companion](#ar-pack-ar-studio-and-holo-companion)
20. [Assist pack: digital twin and Assistant](#assist-pack-digital-twin-and-assistant)
21. [Virtual pack: virtual lattice](#virtual-pack-virtual-lattice)
22. [Learn, tour, gesture guide, mind gym](#learn-tour-gesture-guide-mind-gym)
23. [Themes](#themes)
24. [Saving and sharing](#saving-and-sharing)
25. [REST API](#rest-api)
26. [Privacy](#privacy)
27. [Performance features](#performance-features)
28. [Platforms](#platforms)
29. [URL options](#url-options)
30. [Removed](#removed)

---

## Editions

The edition is chosen when the app is built (`VITE_EDITION`). All public builds (Render, Netlify, GitHub Pages, phone apps) are the **Server** edition.

| Capability | Server | Client | Lite |
|---|---|---|---|
| Where it runs | Web front end plus the Render REST API | Static site only, everything in the browser | Static site, essentials only |
| Apps | All 20 | All 20 | 12: Docs, Sheets, Calendar, Tasks, Notepad, Whiteboard, Sticky, Lattice box, Digital twin, AR studio, Templates, Assistant |
| Apps not in Lite | | | Slides, Chart, Analysis, Import, AI chat, AI Studio, Kaggle, Virtual lattice |
| Camera hands | Yes | Yes | Yes |
| AI (chat, agent, AI diagrams, twin AI jobs) | Yes | Yes | No |
| MCP servers | Yes | Yes | No |
| Data engine commands (demo data, stats, charts, virtual columns, find, compress) | Yes | Yes | No |
| Cloud save and cloud share link | Yes | No (saves in the browser; "share" still makes a lifetime link) | No |
| Relay through the Omni API (AI, MCP, Kaggle) | Yes | No | No |
| Themes | All 13 | All 13 | Universe, Nebula, Aurora, Daylight |

- The edition name shows as a chip in the top bar and on the launch screen.
- Apps an edition lacks show in the apps menu as locked tiles: "⬢ {app}" with "Unlocked in the {edition} edition".
- A locked command says so, for example "Kaggle is locked in the Lite edition (unlocked in Server)." or "… needs AI, locked in the Lite edition (unlocked in Client)."
- In Lite the twin runs only command-style tasks (no AI). Lattice boxes still lock and unlock.

## Launch and onboarding

| Feature | How to use it | Details |
|---|---|---|
| Launch screen | Shown on every visit | Title "OMNI WORKSPACE", subtitle "Infinite board · hands move space · voice gives meaning · rules, not raw data". |
| Bridge view (new 2026-12-29, redesigned 2026-12-30) | Around the launch panel | The launch bay is seen from the helm of a sleek, modern starship (an original design in the theme's colours). A panoramic viewscreen fills almost the whole screen, with the live starfield streaming past through it. Around it are a thin curved canopy above, slim light pillars at the sides and a low glass console below with two computing panels, blinking keys and two gauges. A faint reflection crosses the glass, and a targeting ring turns slowly in the middle of the view. Readouts top left and right: "HELM · IMPULSE · STANDBY" and "HEADING 042 MARK 7". Pure decoration: it takes no clicks and screen readers skip it. |
| PUNCH IT | Click or tap the button, press it by hand (push, pinch or hold), or say "punch it" (also "okay punch it", "punch it now", "let's go", "engage", "launch", "warp 9", "warp speed", "go to warp", "start the engines", and what recognisers often hear instead: "punchit", "punch at", "bunch it", "launch it"). Before PUNCH IT every voice and hand may act: the crew is asked after it. | Plays a warp animation (about 1.1 s; 50 ms with reduced motion): the stars stretch into streaks, the helm readout turns to "WARP 9 · ENGAGED", the gauges fill, the console keys flash, the hull shakes and the viewscreen flashes white. Then the board opens. |
| Who is at the helm? (new 2026-12-29) | Asked right after PUNCH IT, on every visit | See [Who is at the helm (crew)](#who-is-at-the-helm-crew). |
| Breathing ring | Always on the launch screen | The ring grows and shrinks on a slow 4 s in / 6 s out rhythm. |
| Hand calibration | Turn the camera on before launch | A second ring follows how open your hand is. Hint: "Calibrating: open your hand as the ring grows, close it as it shrinks." After about 90 frames with enough range it says "Hand range set. Push toward the button, pinch it, or say “punch it”." The range is saved. |
| Hint line | Changes with inputs | No inputs on: "Click, tap, or hold Space and say “punch it”." Voice on: "Listening: say “punch it”, or click or tap." |
| Input switches | On the launch screen | Camera, Microphone, Hand sensitivity (see [Hands](#hands-camera-gestures)). |
| Pack chips | "Core ✓" (always on), then "+ Office", "+ AI", "+ AR", "+ Assist", "+ Virtual" | Tap to switch a pack on (✓) or off before launch. Tooltip is the pack description. |
| Edition chip | "{Edition} edition" | Lite adds the footer "Lite: the essentials, fast." |
| First-run tour | Starts after the first launch | See [Learn, tour, gesture guide, mind gym](#learn-tour-gesture-guide-mind-gym). |

### Who is at the helm (crew)

New 2026-12-29. One person uses the app by default; others join only when that person allows it. Browsers have no proximity sensor, so "near" is measured with the camera and the microphone. Details and limits: [crew.md](crew.md).

| Feature | How to use it | Details |
|---|---|---|
| The question | Right after PUNCH IT | "Who is at the helm?" with a name field (the last name is filled in), "✋ Teach hand", "🎙 Teach voice", and **Just me** (Enter), **With a crew**, **Skip**. Note: "Hand and voice prints are a few numbers kept on this device only. They tell you from someone across the room; they are not a lock." |
| Solo (default) | "Just me", "solo mode", "only me", "crew mode off" | Only the person at the helm is obeyed: their hands (by hand print, once taught) and their voice (by voice print, once taught), and, if a closeness is chosen, only when near the device. Nothing is filtered until then. At most two hands (one person's) act; the nearest win. |
| Crew mode | "With a crew", "crew mode on", "collaborative mode", "allow collaboration", "let others in", the 👥 Crew switch | Everyone named in the crew is obeyed. "In crew mode, let in people the app does not know" lets guests in too. Only words can switch it (hands never can), so in solo mode only the person at the helm can let others in. |
| Closeness | Crew panel → "Near enough": Close (about an arm's length), Near (about a metre), Anywhere in the room (default since 2026-12-30) | Hands: the palm must fill at least 8% / 5.5% / any of the camera's width. Voice: at least 18 / 12 / 0 dB over the room's noise. Off by default because "near" turned away people sitting back from the screen. A level meter (a second microphone stream) opens only while a closeness is chosen or a voice print is taught, so speech recognition otherwise has the microphone to itself. |
| Hand print | "✋ Teach hand": hold one open hand up near the camera for about a second | The palm's proportions (wrist to knuckles, knuckle to knuckle) in any pose, and each finger's length against the palm when the hand is open. Distance to the camera does not change it. Each hand in view is measured over its first 4 frames, then keeps its verdict while it stays. |
| Voice print | "🎙 Teach voice": say "Omni, this is {name}, at the helm." (3.5 s) | The median pitch, the spectral centroid and the share of energy in six bands, over the voiced part. Teaching it again in another sentence makes it surer ("🎙 ✓ ×2"). |
| Match | Crew panel → "Match": strict, medium (default), loose | How far a reading may be from the print. |
| Names | "add persona Priya", "add crew member Sam", "hand over to Priya", "my name is Kumar", "who is at the helm", "show crew" | Adding a person opens the Crew panel to teach their hand and voice. "Hand over" makes them the person at the helm. |
| Crew panel | 👤 in the top bar (👥 in crew mode, with the name), ☰ → "Crew", "show crew" | Solo / Crew switch; each person with ⎈ (at the helm), name, ✋ and 🎙 teach buttons, ✕ remove; "+ Add"; Near enough; Match; guests; "Forget everyone on this device". |
| Not run | Automatic | A phrase from someone else is logged as "not run: it did not sound like {name}" or "…it came from too far away", with a notice (at most one per 8 s). A hand that may not act moves no cursor. |
| Who did it | The command log | Each entry from voice or hands carries the name of the person it was matched to. |
| Where the voice check is off | iPhone, iPad and the phone apps | Their recognizer stops when a second microphone stream opens, so every heard phrase runs there; hands are still checked. |

## Top bar, menu and notices

| Control | Label / icon | What it does |
|---|---|---|
| Brand | ◈ OMNI + edition chip | Shows the edition. |
| Pages and screens (new 2026-12-29) | ◀ "Page 1 › Screen 2 2/3" ▶ + Screen | Where you are. ◀ ▶ the previous / next screen of this page, "+ Screen" a new one. The name opens the list of every page and screen (with how many windows each has), "+ Screen", "+ Page", "Remove screen", "Remove page". On phones only the name shows. See [Pages and screens](#pages-and-screens). |
| Comms line | Centre of the bar | While listening: "● {words heard so far}", or "● always listening…" / "● listening…". Otherwise the last action: source badge (voice, hands, keyboard, typed, timer), what was said or done, "→ result". Empty: "Ctrl+K or hold Space to talk". |
| Hold to talk | 🎙 | Press and hold to speak (same as holding Space). Hidden in stack view and when the browser has no speech recognition. |
| Voice always on | ∞ | Keeps listening without holding a key. Remembered on this device. |
| Camera | ✋ | Turns camera hand gestures on or off. Remembered. |
| Ship view (new 2026-12-30) | ☰ → "🚀 Inside view" / "🌌 Outside view"; say "inside view", "inside the ship", "bridge view", "show computing consoles" or "outside view", "clear the ship", "full universe", "hide the consoles", "toggle ship" | **Inside view** (default): you sit inside the ship. A thin hull runs round the screen edge, about 5 to 8% of it counting the top console. Slim side pillars carry running lights, and the lower sill holds small computing consoles ("NAV 042·7", "DRIVE CRUISE", "SHIELDS 100%", "COMMS OPEN") with live level bars; phones show the bars only. The board and every control at an edge (orb, apps menu, hand rail, camera preview, suggestions) move in by the hull's thickness, so the hull never covers anything. **Outside view**: no hull and no consoles, the top bar turns to faint glass, nothing but space. Remembered on this device. |
| Command palette | ⌘ | Opens the palette (Ctrl+K). Hidden in stack view (moves into the menu). |
| Crew (new 2026-12-29) | 👤 {name} (solo), 👥 {name} (crew) | Opens the Crew panel. See [Who is at the helm (crew)](#who-is-at-the-helm-crew). |
| Workspace menu | ☰ | Opens the menu below. |

**Workspace menu (☰)**

- Input switches: Camera, Microphone, Hand sensitivity.
- View: "▦ Board" or "☰ Stack".
- In stack view only: "⌘ Commands".
- Theme dropdown (the edition's themes).
- "👤 Crew: {name}" opens the Crew panel.
- "Save", "Export .omniws", "Import .omniws".
- Server edition only: "Share link" and an "API" URL field (placeholder "https://your-api.onrender.com").
- "Help" (opens the Assistant).
- "edition: {name}".
- The menu closes when the pointer leaves it.

**Notices (toasts)**

- Kinds: info, success, result, warn, error.
- Info and success notices close after 4.5 s. Results and errors stay 8 s. Tap a notice to close it.
- At most 4 show at once.
- "clear notifications" closes them all.

## Apps menu (the orb) and packs

### The orb

| Feature | How to use it | Details |
|---|---|---|
| Open or fold the apps menu | Click or tap the orb; hold a hand over it; say "show apps", "open the menu", "unfold", "apps", "hide apps", "fold", "toggle the dock" | The orb shows the number of open windows. |
| Menu side | ◧ ◨ ⬒ ⬓ buttons in the menu header, or say "apps menu on the left / right / top / bottom", "move the dock to the top" | Remembered. Saying it also opens the menu. |
| Rest cue | Automatic | After a long stretch of work the orb glows a little warmer, a quiet cue to look away. Checked every 30 s. Five minutes without a click or key counts as a break. |

### The apps menu

- One group per pack that is on: "Core", "Office", "AI", "AR", "Assist", "Virtual". Each header shows ▾/▸, the name and the app count. Click a header to collapse it (remembered). The tooltip is the pack description.
- App buttons show icon and label. Click to open the app.
- On screens up to 720 px wide, opening an app closes the menu.
- Locked apps (not in this edition): "⬢ {label}" with the edition that has them.
- "Add a pack when you need it:" then "＋ {Pack}" buttons for packs that are off.
- Footer:
  - "Packs…" opens the packs dialog.
  - "Fold all windows" minimises every window.
  - "Restore {n}" brings back all minimised windows (disabled when none).
  - "⬢ locked apps open in a bigger edition." (not shown in Server).

### Packs

A pack that is off costs nothing: its code is never downloaded. Opening an app of a pack (from any input) switches that pack on, with a notice like "Office pack switched on for doc. Say "remove office pack" to hide it again." A saved, shared or imported board switches on the packs its windows need.

| Pack | Apps (icon, label) | Voice commands it adds |
|---|---|---|
| Core (`omni_core`), always on | ✎ Notepad, ▤ Sticky, ✓ Tasks, ▦ Calendar | (none; core commands are always available) |
| Office (`omni_office_pack`) | W Docs, X Sheets, P Slides, ◩ Whiteboard, ❏ Templates, ⬢ Lattice box, ⇪ Import, ◠ Chart, Σ Analysis | templates, lattice boxes (new, lock, unlock), export, demo data, virtual columns, statistics, describe, histogram, trend, chart, forecast, correlate, group by, find, compress, clear the whiteboard |
| AI (`omni_ai_pack`) | ✺ AI chat, ⚙ AI Studio, K Kaggle | ask the AI, AI flow diagrams, Kaggle pages |
| AR (`omni_ar_pack`) | ◈ AR studio (plus the holo companion) | AR mode, export the 3D model, companion |
| Assist (`omni_assist_pack`) | ◉ Digital twin, ✦ Assistant | assign to twin, approve, twin mode, twin status |
| Virtual (`omni_virtual_pack`) | ⬚ Virtual lattice | open the virtual lattice (live feeds open it too) |

- A voice command from a pack that is off is refused with: "“{what you said}” is in the {Pack}. Say "add {id} pack" (or open it from the apps menu)." Note: "export …" and "lock box" belong to the Office pack, so they need it on.
- Voice: "show packs", "list packs", "what packs"; "add office pack", "enable the ai pack", "turn on ar pack"; "remove the virtual pack", "disable assist pack"; "enable all packs", "full mode", "everything mode"; "minimal mode", "core only", "basic setup", "remove all packs".
- A pack with open windows cannot be removed: "Close the {Pack} windows first, then remove it."
- "Minimal" keeps packs whose windows are still open.

**Packs dialog** ("Feature packs")

- Opened from "Packs…" or "show packs".
- Buttons "Minimal", "All" and "✕".
- Text: "Start minimal and add only what you use. A pack that is off costs nothing: its code is never downloaded."
- Each row shows icon, label, technical name, description and app list ("(locked)" for apps this edition lacks).
- Core shows "Always on". Other packs have a switch ("Add this pack" / "Remove this pack"), disabled with "Close its windows to remove it" while its windows are open.

## Board and windows

### The board

| Feature | How to use it | Details |
|---|---|---|
| Pan | Drag the empty background (mouse, one finger); mouse wheel or trackpad scroll; hand in move mode; two-hand stretch | Voice "pan left / right / up / down" moves 240 px (hands or keyboard only, see [Channels](#which-input-may-do-what)). |
| Zoom | Ctrl/⌘ + wheel or trackpad pinch (around the pointer); two-finger pinch on touch; zoom buttons; hand in zoom mode; two pinching hands | Range 12% to 300%. Buttons step ×1.25. |
| Zoom controls | "−", "{zoom}%", "+", "⤢" (bottom of the board) | Clicking the percentage resets to 100%. ⤢ fits all windows. |
| Fit all | ⤢, "fit", "show all", "overview", "home", "reset view", or the rail's ⤢ fit | Fits every window, at most 120%. On a narrow phone, if the overview would be too small to read, it shows one window at a readable size instead. |
| Minimap | Bottom corner, 168 × 104 px | Shows every window and the current view. Click to fly there. |
| Tray | Appears when windows are minimised | One button per minimised window. Click to restore it. |
| Board info | "{zoom}% · {n} tiles · {rendered}/{total} windows rendered" | |
| Dot grid | Background | The dots never get closer than 16 px on screen. Colours follow the theme. |
| Empty board | Shown when there are no windows | "Bridge ready" with quick tips for keyboard, hands, touch and voice. |

### Light tiles (level of detail)

- Below 30% zoom every window is drawn as a light tile (coloured header band, app icon) on one canvas. The app inside is not loaded.
- The focused window stays a real window, so you can still grab and read it.
- Click or tap a tile to fly to that window at 100%. A drag pans as usual.

### Windows

| Feature | How to use it | Details |
|---|---|---|
| Open | Apps menu, voice ("new document"), palette, hand signs | A new window opens near the centre of the view, each new one offset by 28 units. On phones and tablets it never opens bigger than the screen. |
| Default sizes | Automatic | Sheets 760×460, Chart 640×380, Analysis 620×560, Docs 680×620, Slides 760×520, Calendar 820×600, Tasks 440×520, Whiteboard 760×520, Sticky 260×240, Lattice box 340×300, AI 520×620, AI Studio 720×600, Digital twin 640×620, AR studio 720×600, Templates 820×600, Kaggle 860×640, Notepad 480×400, Import 560×520, Assistant 480×560, Virtual lattice 860×620. |
| Move | Drag the title bar; in hand select mode, pinch anywhere on the window | Snaps to a 24-unit grid on release. |
| Resize | Drag the bottom-right corner | Minimum 260 × 180. Snaps to the 24-unit grid. |
| Focus | Click or tap a window; "next window", "previous window", "show calendar"; flick an open hand left/right (when the page has one screen); rail ⇥ next | The focused window comes to the front and the view centres on it (next/previous). |
| Minimise | "–" button; "minimize", "minimize all", "minimize calendar"; "Fold all windows" | Goes to the tray. |
| Restore | Tray button; "restore", "restore all"; "Restore {n}" in the apps menu | |
| Maximise | "▢" button or double-click the title bar; "maximize" | Fills the view. Press "❐" (Restore size) or double-click again to go back. |
| Full screen | "⛶" button; "full screen"; rail ⛶ full | The app fills the screen with a bar: "Esc to return to the board" and "Exit full screen". Also "exit full screen". |
| Close | "✕" button (needs a longer hold by hand); "close", "close this window" | |
| Close all | "clear everything", "close all windows", "clear the board", "clear all" | Undoable: "closed {n} windows (say “undo” to bring them back)". Windows locked in a lattice box are kept. |
| Close others | "close others", "close all but this one" | Keeps the focused window. |
| Arrange | "arrange in a grid / ring / circle / rack / row / stack / cascade / spiral", "tidy", "organise", "grid layout"; rail ▦ arrange (cycles grid → ring → rack → stack → spiral) | Lays out all windows around the view centre, then fits them. |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z (not while typing); "undo", "redo"; 👎 thumbs down | Layout history: open, close, move, resize, arrange, minimise, restore, maximise, lock, unlock, close all. Keeps 40 steps. A move or resize is one step. Meetings and tasks are not part of this history (but see voice batch undo). |
| Reset | Say "reset" (or "start over", "factory reset", "new workspace", "wipe everything"), then "confirm reset" within 30 seconds | Erases every window, dataset, meeting, task and twin job. Keeps settings. |

### Pages and screens

New 2026-12-29. A page holds screens; each screen is its own board, with its own windows and its own view. Every window command works on the screen you see.

| Feature | How to use it | Details |
|---|---|---|
| New screen | "add new screen", "new screen called research", the "+ Screen" button | An empty board on this page, and you go there. Named "Screen N" unless you say a name. |
| New page | "add new page", "new page called planning", "+ Page" in the list | A page with its first screen, and you go there. |
| Move between them | "next screen", "previous screen", "next page", "previous page", "go to screen 2", "go to screen research", "go to page 2"; ◀ ▶; flick an open hand left / right; tap one in the list | "No next screen on Page 1. Say "add new screen"." at the end. Each switch shows "Page › Screen". |
| Rename | "rename screen to plans", "rename page to Q1" | |
| Remove | "delete this screen", "remove this page", the list's buttons | Nothing is lost: the windows move to the screen next to it (a page's windows to the first screen of the page next to it). The last screen and the last page stay. |
| List | "show screens", "list pages", the name in the top bar | |
| Saved | Automatic | Pages, screens and every screen's windows are saved, exported in .omniws files and carried by share links. |

## Stack view

| Feature | How to use it | Details |
|---|---|---|
| Switch to stack view | Menu "☰ Stack"; "stack view", "vertical stack", "one column", "stack the apps", "switch to stack" | Every open app is full width, one after another, grouped by category. Scroll moves through them and snaps to each. No pan or zoom. |
| Category tabs | "All", "Office", "Create", "Data", "AI", "Help" (with counts) | Filter the stack. Empty categories are disabled. Voice: "show office apps", "show data apps", "stack ai", "view creative apps". |
| App chips | Icons at the right of the tabs | Tap to jump to an app, or to restore a minimised one. |
| Window buttons | "–", "⛶", "✕" | No maximise in stack view. |
| Focus follows | Automatic | The focused app scrolls into view and its category shows. |
| Fewer controls | Automatic | The top bar hides 🎙 and ⌘; the hand rail hides the space actions. |
| Back to the board | Menu "▦ Board"; "board view", "back to board", "unstack", "exit stack view" | |

## Keyboard and command palette

| Key | What it does |
|---|---|
| Ctrl+K / ⌘+K | Open or close the command palette. |
| Hold Space | Push to talk (not while typing in a field). |
| Esc | Close the palette, else leave full screen. Also closes the share dialog. |
| Ctrl+Z / ⌘+Z | Undo (not while typing). |
| Ctrl+Shift+Z | Redo. |

**Command palette**

- Placeholder: "Say it in words: “new document”, “average of revenue”, “schedule a meeting friday at 3”".
- Lists up to 9 items: your last 6 successful commands, "open {app}" for every app in the edition, and the example phrases from the help list. Typing filters by text.
- Arrow keys pick an item. Enter runs the picked item, or exactly what you typed.
- The keyboard may run every command, including the space actions that voice may not.
- Note under the list: "Enter runs what you typed. Keyboard can run everything; voice gives meaning, hands move space."

The Assistant window also has a command bar ("Type a command… e.g. add task call the bank" + "Run").

## Voice

### Talking to the app

| Feature | How to use it | Details |
|---|---|---|
| Push to talk | Hold Space or hold 🎙 | Words show live in the comms line. Final phrases run as voice commands. |
| Fast commands (new 2026-12-30) | Automatic | Short, whole commands run as soon as the live words hold still for about 0.2 s, without waiting 0.5 to 1 s for the browser to mark the phrase final: "punch it", open / close / minimize / maximize / full screen {app}, show / hide apps, undo, redo, zoom, next / previous screen, inside / outside view, voice and hands on or off, help, the tour. The final words of the same phrase are not run again. Anything that takes content (a note, a task, a meeting, "new document", "add new screen") waits for the final words. |
| Who is heard (new 2026-12-29) | Automatic | Solo: only the person at the helm, near the device; crew mode: everyone in the crew. See [Who is at the helm (crew)](#who-is-at-the-helm-crew). |
| Always on | ∞ button; "always listen", "keep listening", "voice on", "turn on the microphone" | Remembered across visits. Stop with ∞ again or "stop listening", "voice off", "mic off". |
| Auto restart | Automatic | Browsers stop recognition on their own. Always-on restarts it at once after a normal end, waits 0.3 s, 0.6 s … up to 8 s after quick failures, and restarts when the tab is shown again. |
| Needs a click first | Automatic | If the browser wants a click before opening the microphone (Safari, a fresh visit), listening starts on the first click or key. |
| Microphone blocked | Automatic | Always-on switches off with: "The microphone is blocked for this site, so voice cannot stay on. Allow it in the browser’s site settings, then turn ∞ on again." |
| Language | Automatic | Uses the browser's language. |
| Dictation | Speak while a Notepad, Docs or Sticky window is focused | Speech that is not a command is added to that window's text. Otherwise: "Didn't catch a command in "…". Say "help" for examples." |
| Spoken numbers | Automatic | "two hundred fifty", "a trillion", "1.5 million" become digits. |

### Which input may do what

Changed 2026-12-29: voice and the keyboard may now do everything, space included ("zoom in", "arrange in a grid", "minimize calendar"). Hands move space and never ask or create: that needs words.

- **Hands:** arrange, zoom, pan, next/previous window, maximise, minimise, restore, full screen, close one window, hand mode, lock box, unlock box, and the shared actions below. Anything else from the hands is refused.
- **Every input:** apps menu (open, fold, side), launch, hand sensitivity, approve or reject a meeting, the twin's approval, undo, one window by name, pages and screens, tour, mind gym, companion, glasses mode.
- **Voice and keyboard only:** everything else, including who may use the app (crew mode).
- **Never by voice:** locking and unlocking a lattice box (a box can have a finger key, which a spoken "unlock" would skip). Refused with: "“…” is for your hands or Ctrl+K: a lattice box locks and unlocks only by hand (its finger key), never by voice."

## Voice command reference

Phrases below are what the rule parser accepts. Words in brackets are optional or alternatives. The same phrases work in the palette.

### Apps and windows

| Feature | Example phrases | Details |
|---|---|---|
| Open an app | "new document", "new presentation", "new sheet", "new chart", "new whiteboard", "new sticky note", "new notepad", "open tasks", "open calendar", "open analysis", "open import", "open assistant" | Words per app: doc (doc, docs, document, word, letter, report, writer); slides (slide, slides, presentation, deck, powerpoint); sheet (sheet, spreadsheet, table, grid, excel, workbook); calendar (calendar, schedule, scheduler, agenda, meetings); tasks (task, tasks, todo, to do list, checklist, task list); whiteboard (whiteboard, white board, canvas, sketch, drawing, sketchpad); sticky (sticky, stickies, sticky note, post-it); note (note, notes, notepad, text, txt); chart (chart, graph, plot); analysis (analysis, analytics, insights, dashboard, stats); import (import, upload, dataset, csv); assistant (assistant, guide). |
| Other apps | "templates", "open kaggle", "open ai studio", "api keys", "mcp servers", "open my twin", "open 3d", "photo to 3d", "hologram", "open virtual lattice", "live lattice" | See each pack. |
| Help | "help", "what can i say", "commands" | Opens the Assistant (switches the Assist pack on). |
| One app by name (new 2026-12-29) | "open calendar", "close notes", "minimize the calendar", "maximize tasks", "full screen docs", "make the calendar full screen", "calendar full screen", "restore notes", "show the whiteboard", "close budget report" (a window by its own title) | "open" brings the one you have forward (it opens one only when none is open; "new …" or "open a note" makes another). Asked to show, maximise or full-screen an app that is not open, it opens it first. "No calendar window is open." otherwise. |
| Window states | "minimize", "minimize all", "restore", "restore all", "maximize", "full screen", "exit full screen", "close", "close this window", "next window", "previous window" | The focused window. |
| Board | "zoom in", "closer", "bigger", "zoom out", "smaller", "fit", "show all", "overview", "pan left", "move up", "arrange in a grid" | |
| Pages and screens (new 2026-12-29) | "add new page", "add new screen", "next screen", "previous page", "go to screen 2", "rename screen to plans", "delete this screen", "show screens" | See [Pages and screens](#pages-and-screens). |
| Crew (new 2026-12-29) | "crew mode on", "solo mode", "who is at the helm", "add persona Priya", "hand over to Priya", "my name is Kumar", "show crew" | See [Who is at the helm (crew)](#who-is-at-the-helm-crew). |
| Clean up | "clear everything", "close others", "clear the whiteboard", "clear notifications", "clear the log", "reset" then "confirm reset" | |
| Modes | "hands on", "camera on", "hands off", "always listen", "stop listening", "hand sensitivity low / medium / high", "low sensitivity", "dark mode", "light mode" | "hand mode select / move / zoom / scroll / draw" (keyboard only). |
| Undo, redo, cancel | "undo", "redo", "stop", "cancel", "never mind" | |
| Layout | "stack view", "show office apps", "board view" | |
| Themes | "galaxy theme", "switch to nebula", "aurora", "black hole mode" | See [Themes](#themes). |
| Apps menu | "show apps", "hide apps", "apps menu on the right" | |

### Notes, tasks, meetings, time

| Feature | Example phrases | Details |
|---|---|---|
| Note | "take a note the vendor called", "note down …", "note that …", "make a note that …", "write in notes that …", "add to my notes …", "jot down …", "write down …" | Adds "• {text}" to the focused notepad, else the latest notepad (not the "Voice actions" log), else a new one. |
| Sticky note with text | "sticky note saying call mom", "add a sticky …", "new sticky with …", "post-it …" | A new sticky in the next colour. |
| Add task | "add task send the report tomorrow", "add a high priority task call the bank", "new urgent task …", "remind me to pay rent on friday", "todo …", "task …" | Due day from the words (today, tomorrow, a weekday, a date…). High priority from "high", "urgent", "important", "asap", "high priority"; low from "low priority". |
| Complete task | "complete task 2", "finish task …", "mark … as done", "tick …", "check off …" | By number or by words in the title. |
| Delete task | "delete task 3", "remove task …" | Asks first if the reading was a guess. |
| Clear done | "clear completed tasks", "remove done tasks" | |
| Schedule | "schedule a meeting with Alex tomorrow at 3pm for 30 minutes", "book a call with Sam on friday at 9 am PST", "set up a sync in 2 hours", "weekly standup every monday at 9" | See [Meetings and time zones](#meetings-and-time-zones). |
| Move a meeting | "make it 4 pm", "move it to friday", "change it to 3", "push it to tomorrow", "actually 5 pm" | Follow-up to the last meeting (working memory). |
| Cancel a meeting | "cancel the meeting with Priya", "delete the call about pricing" | Matches title or people. |
| Approve / reject | "approve meeting", "approve all meetings", "confirm the booking", "yes book it", "book it"; "reject meeting", "discard the meeting", "don't book it" | |
| Free slot | "find a free slot tomorrow for 45 minutes", "when am i free friday", "availability" | Between 9:00 and 18:00, not in the past. Default 30 min. |
| Agenda | "my agenda today", "what's on friday", "next meeting", "upcoming meetings", "my schedule" | With a day: that day's meetings. Without: the next meeting in two weeks. |
| Time and date | "what time is it", "what's the time", "current time", "what is the date", "what day is it" | |
| Timer | "set a timer for 5 minutes", "timer for 30 seconds called tea", "start a timer for half an hour", "remind me in 10 minutes to stretch" | See [Time and timers](#time-and-timers). |

### Data (Office pack)

| Feature | Example phrases | Details |
|---|---|---|
| Demo data | "load demo data", "sample data", "example dataset" | 57,600 sales rows. |
| Virtual column | "create virtual AP 5 3 a trillion rows", "generate geometric 1 2 1000 rows", "create virtual harmonic …" | Families AP, GP, HP (or arithmetic, geometric, harmonic). |
| Statistics | "average of price", "mean revenue", "sum of revenue from row 10 to 500", "median units", "max of price", "lowest units", "standard deviation of revenue", "variance of …", "count", "how many" | Exact results from the rules, with the number of rule segments. |
| Percentile | "90th percentile price", "p90 price" | |
| k-th value | "3rd largest units", "5th smallest price" | |
| Describe | "describe units", "summarise revenue", "analyse …", "stats", "insights" | Opens Analysis. |
| Histogram | "histogram of price", "distribution of …", "spread" | Opens a Chart in histogram mode and names the busiest bin. |
| Trend | "trend of revenue", "growth", "slope", "regression" | Slope per row and r². |
| Forecast | "forecast next 30 revenue", "predict …", "extrapolate …" | Default 10 values. |
| Correlate | "correlate units and revenue", "compare units with revenue", "relationship between … and …" | Pearson r. |
| Group by | "group revenue by region", "break down units per channel", "split … by …" | Needs a category column. |
| Find | "find 42", "where is 42", "locate …", "look for …" | Opens the sheet at the first row with that value and highlights it. |
| Chart | "chart revenue", "plot temperature", "graph …", "visualise …" | |
| Rules report | "compress", "compression", "rules", "encode" | Opens the rules report. |
| Import | "import", "upload", "open file", "load csv" | Opens Import. |

Column names are matched exactly, by letter ("column B"), ignoring spaces and underscores, by part of the name, or by close spelling. With no column named, the focused window's column or the second number column is used.

### Office, export, sharing

| Feature | Example phrases | Details |
|---|---|---|
| Templates | "templates", "brd template", "roadmap template", "template for RACI", "find a raci template" | Opens the library searched for those words. |
| AI flow diagram | "design a flow diagram for loan approval", "draw a flowchart", "create a process map for onboarding", "generate a diagram" | AI editions only. Opens Templates on "Design with AI" with the brief: "press Design". |
| Lattice box | "new lattice box called Q3", "create a lattice"; "lock box Q3", "seal the lattice", "unlock box", "unfold the box" | Lock and unlock are hands or keyboard only. |
| Export | "export as word", "export to excel", "export powerpoint", "export calendar", "download csv", "export json", "export" | See [Exports](#exports-and-file-formats). |
| Workspace file | "export workspace", "save everything", "back up everything", "download omniws"; "import workspace file", "load backup", "open omniws" | |
| Save | "save", "sync", "store" | |
| Share | "share", "share link", "publish", "share QR code", "share cloud link", "share lifetime link" | |
| Restore after a shared link | "restore previous workspace", "bring back my old board", "go back to my workspace" | |

### AI, twin, AR, virtual, learning

| Feature | Example phrases | Details |
|---|---|---|
| Ask the AI | "ask ai summarise this week", "ask claude …", "ask gpt …", "ask grok …", "ask gemini …", "ask the agent …", "hey omni …", "computer, plan my tomorrow", "agent …" | Sends the prompt to the focused or first AI window, or opens one. |
| Kaggle | "open kaggle", "kaggle competitions", "kaggle datasets", "kaggle models", "kaggle benchmarks", "kaggle account", "new kaggle notebook", "new python script", "new jupyter notebook" | "new … notebook/script" starts a fresh notebook. |
| Twin | "open my twin", "digital twin", "assign send the report to my twin", "give all tasks to my twin", "approve all", "approve twin", "twin works automatically", "twin on its own", "twin ask me first", "twin wait for my approval", "twin status", "twin report" | A bare "approve" settles a meeting waiting for review first. |
| AR studio | "open 3d", "ar studio", "photo to 3d", "make a photo into 3d", "create a 3d model", "place it in my room", "start ar", "enter ar", "export the 3d model", "download glb" | |
| Companion | "companion come here", "summon my companion", "companion follow me", "companion stay", "hide companion", "companion go away", "show companion", "companion dance", "companion work" | |
| Virtual lattice | "open virtual lattice", "live lattice", "virtual omni", "show iss live", "show the space station", "show earthquakes", "show weather", "show bitcoin prices", "stream crypto", "watch coins" | |
| Learning | "start the tour", "show me around", "how does this work", "learn about calendar", "teach me tasks", "how do i use the whiteboard", "gesture guide", "hand gestures", "mind gym", "brain exercise", "memory game" | |

## NAHM: understanding unusual sentences

NAHM is the app's own small intent engine (in `packages/hands-voice/src/nahm`). It runs in the browser, offline.

| Feature | Details |
|---|---|
| Rules first | The exact rule parser reads most sentences and fills the details (people, days, times). NAHM only reads sentences the rules could not settle. |
| Neural intent model | A small neural network (4,096 hashed word and letter features, 64 hidden units) trained on about 41,000 generated phrases for 82 action classes (48 distinct actions). It reads new wordings such as "could you pop open my calendar thing". Same weights every time. |
| Polite words | "please", "can you", "could you", "hey omni", "I would like to", "go ahead and", "thanks", "for me" are ignored. |
| App context | What is on screen makes readings likelier: calendar actions when the calendar is focused, task actions in Tasks, notes in a text app, approve when a meeting or twin action is waiting. |
| Dictation wins in text apps | With a notepad, doc or sticky focused, free speech stays dictation unless the model is very sure. |
| Working memory | The last 4 actions are remembered, so follow-ups work: "do that again", "again", "one more", "repeat that", "cancel that", "undo that", "make it 4 pm", "move it to friday". |
| "Did you mean…" | When unsure, a panel shows the 3 likeliest readings: "Did you mean… try {n} of 3". Tap one, say "the first one", "2", "pick two", "option 3", or say it another way. A reading that needs details answers "Say it with the details, like "…"". |
| Risky guesses never run | A guess that would remove or reject something (cancel a meeting, reject a meeting, delete a task, close, close all, clear, reset, decline a twin action, undo) is never run from a guess; it asks first. |
| Simple phrases | After 3 misses in a row (within 3 minutes) the app stops guessing: "Let's keep it simple", with up to 6 short phrases and how they sound, e.g. "new note" (nyoo · noht), "open calendar" (OH-pun · KAL-un-der), "schedule meeting tomorrow at 3 pm", "sticky note", "new task", "help". The message is also spoken when the companion is on. |
| Loads lazily | The engine loads only when needed, and the model trains when the browser is idle after launch, so the first unusual sentence has no pause. |
| Gesture context | The same sign means different things by situation, e.g. 👍 approves a meeting, else the twin, else closes the palette. |

## Hands (camera gestures)

### Camera

- Turn on with ✋, the "Camera" switch, or "hands on" / "camera on".
- Uses the front camera (640 × 480) and Google's MediaPipe hand model, up to 2 hands, on this device. No frames leave the device. The model files download from a CDN on first use.
- A small camera preview shows ("Camera preview (stays on this device)") with status: "starting camera…", "loading hand model…".
- If the camera fails: "Camera hands unavailable: … Mouse, touch, voice and Ctrl+K still work."

### Cursor

| Feature | Details |
|---|---|
| Hand cursor | One cursor per hand, at the index fingertip, mirrored like a selfie. It shows the pose, whether you are pinching, how close the hand is (it grows as the hand comes closer) and a ring that fills while you hold over a control. |
| Smooth and steady | The cursor follows a short motion rule (no lag), a 1-euro filter and a dead band that holds it still while the hand rests. An unsteady hand gets a wider dead band. |
| Glide (new 2026-12-27) | The cursor and a carried window ease toward the hand at the screen's frame rate instead of jumping at the camera's rate (about 30 per second). About 95% of a move is covered in about 165 ms; it never overshoots. A first sighting or a jump of more than 900 px lands at once. A grab starts exactly where the hand is and a release lands exactly where the hand let go. Presses and holds are still decided on the hand's real position. |
| Calmer medium filter (new 2026-12-27) | Medium sensitivity now smooths a resting hand more (lower filter cutoff), so the cursor jitters less. |
| Pinch anchoring | Closing the fingers drags the fingertip a little, so a pinch is placed where the cursor was just before it closed. |
| Pinch is robust | Pinch = thumb-index distance divided by hand size, so distance from the camera does not matter. It uses the median of the last 3 frames, so one bad frame cannot click. A fist never reads as a pinch. |

### Hand modes (the rail)

The hand rail shows when the camera is on. Each button works by hand, mouse or touch.

| Mode | Button | What a pinch does |
|---|---|---|
| Select | ☝ select | Carries a window. A pinch anywhere on a window (its text, a page) carries the whole window; the corner still resizes; the AR 3D view keeps the pinch to turn the model. |
| Move | ✥ move | Slides the board. |
| Zoom | ⊕ zoom | Raise the hand to zoom in, lower to zoom out; moving the hand closer to the screen also zooms in. |
| Scroll | ⇕ scroll | Scrolls whatever is under the cursor (sheet rows, chart range, stack view). |
| Draw | ✎ draw | Draws ink (whiteboard). Only the first hand draws. |

Rail space actions (hidden in stack view): ▦ arrange (cycles grid → ring → rack → stack → spiral), ＋ in, － out, ⤢ fit, ⇥ next, ⛶ full, ⬢ lock (lattice box; needs the longer hold), ⬡ unlock.

### Poses and what they do

Changed 2026-12-29: one gesture acts (the pinch, set by the hand mode), and only shapes that cannot be mistaken for one another do anything else. The vocabulary follows the spatial interfaces of films such as *Minority Report*: point to aim, pinch to take hold, both hands to stretch the world, a flick to throw it aside, a push to press. The full table and the reasons: [gestures.md](gestures.md). The overlaps that were removed: [overlaps.md](overlaps.md).

| Gesture | What it does |
|---|---|
| Point ☝ | Aim the cursor. |
| Rest the cursor on a control | Air touch: it presses after the hold time (the ring fills), while the hand is still and pointing or open. Moving across controls never presses. A pressed control does not press again until the hand leaves it. |
| Pinch 🤏 | Act in the current mode. Over a control: press it at once. |
| Open hand ✋ | Let go. |
| Pinch with both hands | Stretch: zoom and pan around the point between your hands (any mode but draw). Anchored where the grab started, so it does not drift. |
| Point, then push toward the screen | Press the control under the cursor, like tapping glass. Medium and high sensitivity only. |
| Flick an open hand left / right | The previous / next screen of this page; when the page has one screen, the previous / next window. |
| Hold 👍 thumbs up | Approve: a meeting waiting for review, else the first twin action waiting, else close the palette. Nothing waiting: nothing happens. |
| Hold 👎 thumbs down | Undo. Quick undos after a hand press also teach the app to wait a little longer before pressing. |
| Hold a hand over the orb | Unfold the apps. |
| Any other shape (✌ 🤘 ✊ 3 fingers, little finger, 🤙, a clap, a flick up or down) | Nothing, so a hand on its way from one shape to another never sets anything off. Sign talk and the mind gym still read them. |

Precision rules (new 2026-12-29):

- Each hand is followed by where it is in the frame, not by the camera's left/right label, which flips; a grab is not lost when the label flickers.
- A fist never pinches: the pinch counts only while the index finger reaches out.
- A pinch that is not yet accepted reads as pointing, so the pose and the pinch always agree.
- Held signs (👍 👎) fire only while the hand is still, about half a second, once per hold.
- No flick while carrying or stretching, or for 0.45 s after letting go of a pinch.
- Push presses only from a pointing hand.
- Where controls' margins overlap (a list of tiles), the control under the cursor wins; the margin counts only off every control, and then the nearest one wins.

### Hand sensitivity

Change it with the "Hand sensitivity" switch, or say "hand sensitivity low / medium / high". It takes effect at once and is remembered.

| Level | Label | Hold to press | Pause after a press | Push to press | Shapes that can hold-press |
|---|---|---|---|---|---|
| Low | "steadiest: long, still holds; pushing never clicks" | 1.1 s (adapts 0.9 to 1.6 s) | 1.1 s | Off | point, open |
| Medium (default) | "balanced: still holds and firm pinches" | 0.85 s (adapts 0.65 to 1.3 s) | 0.75 s | On (firm push) | point, open |
| High | "quickest: short holds, light pushes" | 0.6 s (adapts 0.45 to 1.1 s) | 0.4 s | On (light push) | point, open, other shapes |

Lower levels also need a firmer pinch, more frames to accept a pose, and a smaller target margin.

### Comfort (automatic, not shown)

- **Hold time adapts to you.** Clean presses shorten it a little; an undo within 2.5 s of a hand press lengthens it.
- **Close and other destructive controls** (✕, lock) need a hold about 1.6 times longer.
- **Arm fatigue.** When the hand is held high for long, the active camera area shifts down a little so you can keep your arm lower.
- **Unsteady hands.** Tremor is measured; the cursor gets smoother and the target margin wider.
- **Both hands** work the same.
- **Who may act.** Only near hands, and in solo mode only the hands of the person at the helm. See [Who is at the helm (crew)](#who-is-at-the-helm-crew).

## Core pack: notepad, sticky notes, tasks, calendar

### Notepad (✎)

- Plain text area, placeholder "Type, or hold Space and dictate…".
- Toolbar: "Wrap on" / "Wrap off", "Save .txt" (named after the window), ".docx".
- Status line: "Ln {lines} · {n} chars · UTF-8".
- Voice notes and dictation land here (see [Voice](#voice)). The "Voice actions" log is a notepad too.

### Sticky (▤)

- A coloured card with a text area, placeholder "Jot an idea…".
- Colour dots: amber, cyan, violet, lime, rose. New stickies cycle through these colours.
- Open with "new sticky note", the ✌ sign, or "sticky note saying …" (with text).
- Dictation lands in a focused sticky.

### Tasks (✓)

- Add form: "Add a task… (or say “add task …”)" + "Add". Typed tasks get normal priority and no due day.
- Filters: "open" (default), "done", "all".
- "Clear done" removes finished tasks. ".xlsx" exports all tasks.
- Each row: checkbox (done), number, title, due badge ("today" or "Mon, Dec 28", red when late), priority button "N" / "H" / "L" (click to cycle normal → high → low), "✕" delete.
- Order: open first, then high → normal → low, then due day, then creation time.
- Empty: "All clear. Say “add task …” to capture one." / "Nothing finished yet."
- Footer: "{n} open · {m} done".
- Due days and typed priority words come from voice.
- Tasks can be handed to the digital twin.

### Calendar (▦)

- Week view, Monday to Sunday, hours 07:00 to 20:00.
- Toolbar: "‹" previous week, "Today", "›" next week, the date range, "+ Meeting", ".ics" (export all booked meetings).
- Day headers like "Mon 21"; today is highlighted.
- Events show "HH:MM Title". Repeating and waiting-for-review meetings look different.
- Double-click a day column to start a meeting at that hour.
- A "free" marker shows the slot found by "find a free slot".
- Click an event for its details: "Title · day time · N min · with …". For a series: "every day|week × N: one {X}-byte rule instead of {Y} bytes of copies". Buttons "Edit" and "Delete".
- Meeting form:
  - Title.
  - "With (comma separated)".
  - Date and time (15-minute steps).
  - Duration: 15, 30, 45, 60, 90 or 120 min.
  - Repeat: "Once", "Daily", "Weekly", with 2 to 1000 occurrences (default 10).
  - "Find free slot": first free 15-minute-aligned slot that day between 9:00 and 18:00, not in the past, else "No free slot that day between 9:00 and 18:00."
  - "Save" (shows "Approve" when reviewing a spoken meeting), "Cancel".
  - Saving says `Saved "Title"`, or `Saved "Title" — overlaps "Other"`.
  - An empty title becomes "Meeting". The shortest meeting is 5 minutes.
- Repeating meetings are stored as one rule, not as copies.

## Meetings and time zones

| Feature | How to use it | Details |
|---|---|---|
| Spoken meetings wait for review | Say a meeting | The calendar opens at once on that day with a review card: "Heard: “{your words}”", title, "with …", full date, start–end "your time", the other side's time (e.g. "15:00 IST") when a zone was said, "every … × N" for a series, and "Overlaps “…”" on a clash. Nothing is booked until you approve. |
| Typed meetings | Palette or Assistant command bar | Booked at once: "Scheduled "…" Friday 15:00 for 30 min". |
| Approve | "✓ Approve", "approve meeting", "approve all meetings", "book it", 👍 | "Booked "…" …". |
| Edit before approving | "Edit" on the review card | Opens the meeting form. |
| Discard | "Discard", "reject meeting", "don't book it" | |
| Review hint | On the card | "Say “approve meeting”, show 👍, or edit the day and time first." |
| Change it after saying it | "make it 4 pm", "move it to friday" | Moves the meeting still waiting for review (or the latest one). The heard text records the change. |
| How a sentence becomes a meeting | Start with schedule, book, set up, plan, put, add, create or new, and include a meeting word (meeting, meet, call, sync, review, standup, 1:1, one on one, appointment, interview, demo, session, catch up, event) | People from "with Alex and Sam"; title from "about …", "called …", "titled …", else "Call with Alex". |
| Days understood | today, tonight, this morning/afternoon/evening, tomorrow, day after tomorrow, in 3 days, in 2 weeks, next week, friday, next monday, monday next week, 2026-12-24, december 30, 30th of december, on the 28th, 30/12 (day/month) | "the 28th" rolls to next month once passed; "december 30" rolls to next year once passed. |
| Times understood | at 3pm, 3:30 pm, at 15:30, at 9 am, noon, midday, midnight, half past 3, quarter past 4, quarter to 5, at 9 in the evening, this afternoon (14:00), this morning (9:00), this evening (18:00), tonight (19:00), in 2 hours, in 45 minutes | A bare "at 1" to "at 7" means pm (office hours). "in N minutes" rounds up to the next 5 minutes. |
| No time given | Automatic | First free slot today, else tomorrow, else 9:00 tomorrow. |
| Duration | "for 30 minutes", "for an hour", "for half an hour", "for 1.5 hours", "for 2 hours 15 minutes" | Default 30 minutes. |
| Repeats | "daily", "every day", "every weekday", "weekdays", "monday to friday", "weekly", "every week", "every monday", "for 10 weeks", "for 5 times" | Default 12 for weekly, 10 otherwise. A weekday series that starts on a weekend moves to Monday. Wall-clock time holds across daylight-saving changes. |
| Time zones | "3 pm IST", "9am PST", "at 10 London time", "4 pm New York time", "at 3 in Tokyo time", "noon Pacific", "UTC+5:30", "GMT-8" | Converted to your local time; the other side's time shows on the review card. Abbreviations: UTC, GMT, IST, PST, PDT, PT, EST, EDT, ET, CST, CDT, CT, MST, MDT, MT, BST, CET, CEST, JST, KST, SGT, HKT, AEST, AEDT, GST, SAST, NZST, NZDT, PKT, WIB. Names: Pacific, Eastern, Central, Mountain, India, London, UK, Paris, Berlin, Amsterdam, Madrid, Rome, Zurich, New York, Boston, Toronto, Chicago, Denver, Los Angeles, San Francisco, Seattle, Silicon Valley, São Paulo, Mexico, Tokyo, Japan, Seoul, Singapore, Hong Kong, Shanghai, Beijing, China, Sydney, Melbourne, Auckland, Dubai, Riyadh, Karachi, Jakarta, Nairobi, Johannesburg, Lagos, Cairo, Mumbai, Delhi, New Delhi, Bangalore, Bengaluru, Chennai, Hyderabad, Kolkata, Pune. |
| Clashes | Automatic | Checked against every occurrence of every series. |

## Time and timers

| Feature | How to use it | Details |
|---|---|---|
| Time | "what time is it" | "It is 15:04". |
| Date | "what is the date today" | Full weekday, month, day and year. |
| Timer | "set a timer for 5 minutes", "timer for 30 seconds called tea", "remind me in 10 minutes to stretch" | Hours, minutes, seconds; "a", "an", "half an" work. Shortest 1 s. Confirms "Timer set: {label}, 5 min (at 15:09)". When done: notice "⏰ {label}: time is up", a log entry, and a spoken line if the companion is on. Timers do not survive a page reload. |

## Office pack

### Docs (W)

- Title field (default "Untitled document"); the window title becomes "Docs · {title}".
- Toolbar:
  - "H1", "H2", "•" bullets, "1." numbers and "❝" quote toggle a line prefix.
  - **B** bold and *I* italic wrap the selection (or insert "text").
- "Preview" / "Edit" toggle. Preview is a page view with headings (H1 to H3), bullets, numbers, quotes, bold, italic and `code`.
- "Export .docx".
- The text area uses simple markup (`#`, `-`, `1.`, `>`, `**bold**`, `*italic*`), with spell check. Hold Space to dictate.
- Status: "{n} words · {n} characters · saved as text in the workspace".

### Sheets (X)

**Editable grid** (no dataset)

- 60 rows × 12 columns (A–L).
- Cell address pill, formula bar ("Value or =SUM(A1:A9)"), "Load demo data", "Export .xlsx".
- Keyboard:
  - Arrows move; Tab moves right; Enter moves down.
  - F2 or double-click edits; typing starts an edit; Delete/Backspace clears.
  - In an edit: Enter commits and moves down, Tab commits and moves right, Esc cancels.
- Formulas: `=SUM()`, `=AVERAGE()` (also `=AVG()`), `=MIN()`, `=MAX()`, `=COUNT()` over a range, and `=A1` references.
  - Errors: `#NAME?`, `#REF!`, `#CYCLE!`.
  - No arithmetic operators.
- Export keeps formulas.

**Data sheet** (a dataset is loaded)

- Toolbar: dataset name, "{rows} rows", "{raw} → {rules} rules", "Export .xlsx" (first 100,000 rows).
- Click a column header to select it.
- Only visible rows are computed, so it scrolls through any number of rows (even 10¹² virtual rows) with its own scrollbar.
- Keys: arrows (1 row), Page Up/Down (one screen), Home/End.
- Wheel scrolls rows; Shift+wheel jumps 10 screens; touch drag scrolls.
- Status: "rows a–b of N"; for a number column also sum, mean and segment count.
- "find 42" scrolls to and highlights the row.

### Slides (P)

- Deck title field; the window title becomes "Slides · {title}". A new deck has a cover slide "Untitled deck" / "Made in Omni Workspace".
- Toolbar:
  - "+ Slide", "Delete" (keeps at least one), "↑" / "↓" move.
  - "Chart from data": bar chart of the top 8 groups, from the sum of a number column per category. Without data: "Load data with a category column first (say "load demo data")."
  - "▶ Present", "Export .pptx".
- Numbered thumbnail rail.
- Fields: "Title", "Subtitle", "Bullets (one per line)", plus "Remove chart" when the slide has one.
- 16:9 preview with an accent band, bullets, bars with values, and the footer "n / total".
- Present mode is full screen:
  - Next: → arrow, Page Down, Space or click.
  - Back: ← arrow or Page Up.
  - End: Esc, or "End show (Esc)".

### Whiteboard (◩)

- Tools: "pen" (thin), "marker" (wide, see-through), "eraser" (removes whole strokes it touches).
- Colours: cyan, amber, pink, green, white.
- "Undo" (last stroke), "Clear" (all ink), "Clear diagram" (removes a diagram, keeps ink), "PNG" (downloads the canvas).
- Draw with mouse, pen, touch, or a hand in draw mode.
- Diagram layer from templates or AI:
  - Shapes: box, process, decision (diamond), terminator (pill), input/output (parallelogram), store (cylinder), component, interface, actor (stick figure), lifeline, message, entity, wide.
  - Arrows can carry labels.
  - Laid out automatically when it has no positions. At most 80 shapes.
  - Double-click a shape to rename it (up to 80 characters).
- Status: shape and connector counts, then strokes, points and their size as rules.
- Voice: "clear the whiteboard", "erase the ink", "clear the diagram".

### Templates (❏)

- 107 templates in the library:

  | Family | Count | Examples |
  |---|---|---|
  | Business Analysis (BABOK) | 16 | BRD, Use Case Specification, Requirements Traceability Matrix, RACI, SWOT, Risk Register, Data Dictionary, As-Is / To-Be process |
  | Product Management | 12 | PRD, RICE, OKR Planner, Persona, Journey Map, Roadmap Deck, Go-to-Market, Release Notes |
  | Technical | 9 | Process Flowchart, System Block Diagram, C4 System Context, Sequence Diagram, ERD, Data Flow Diagram, ADR |
  | Discipline | 38 | Application, Data, Integration, Systems, Quantum (incl. post-quantum migration), AI (incl. AI risk register aligned with the EU AI Act), AI App (incl. RAG spec), AI Agents (incl. multi-agent blueprint) |
  | Industry | 26 | Insurance, BFSI (KYC/AML, Open Banking), HealthTech (FHIR, IEC 62304), Spacetech, Retail, Manufacturing, Public Sector, Energy, Telecom, Logistics, EdTech |
  | Global & Regional | 6 | Data protection landscape, AI regulation landscape, market entry compliance, localisation readiness |

  By kind: 56 docs, 38 sheets, 2 decks, 11 diagrams.
- Tabs: "Library" and "Design with AI" (AI editions only). Counter "{N} templates + {k} of yours".
- Search box ("Search: BRD, roadmap, RACI, flowchart, insurance…"): every word must match.
- Family chips: "All", each family, and "Mine".
- List grouped by topic, each with a badge Doc / Sheet / Deck / Diagram. Click to preview; double-click to open.
- Preview: sections, slide titles, columns or diagram shapes; "Use template"; "Delete" for your own.
- Opening a template creates:
  - a Docs window (headings, guidance, prompts);
  - a Sheets grid (header plus seed rows);
  - a Slides deck (one slide per section);
  - or a Whiteboard diagram.
- **Design with AI**:
  - Runs on Omnistack (a pill shows "Omnistack · {tier}").
  - A brief box with 5 idea chips.
  - "Design diagram" (with "Stop"); the model is asked for 5 to 25 steps.
  - Result: "Open on a whiteboard" or "Keep as my template". Up to 100 own templates, kept in this browser.

### Lattice box (⬢)

- Fold a group of windows into one box and lock it.
- Unlocked view:
  - Box name; member checklist ("none ticked = every window on the board").
  - "Passcode (optional)" (kept as a salted hash, never as text).
  - "finger key" option: a 4-step order of index, middle, ring, pinky (default index → middle → ring → pinky).
  - "Lock box ⬢".
- Locking hides the member windows and makes them untouchable. By voice or rail with no members ticked, it takes the windows within 1,200 units of the box.
- Locked view:
  - "{n} windows folded in" with their icons.
  - Passcode field + "Unlock" ("Wrong passcode.").
  - Finger key buttons "index", "middle", "ring", "pinky". With the camera on, touch your thumb to each finger in order; a wrong touch says "Not the key; start again from the first finger."
  - A plain "Unlock" when no key is set.
- Unlocking unfolds the windows in a neat grid under the box. If the grid would not fit on the screen (a phone), the view moves and zooms out to show the box and every window.
- A box with a key cannot be unlocked by voice: "{box} has a key: enter its passcode or play the finger key on the box."

### Import (⇪)

- Drop a CSV, or "Choose file" (.csv, .tsv, .txt; several at once).
  - Up to 64 MB per file.
  - Encoded in a background worker; only the rules are kept.
- Demo buttons:
  - "Sales demo (57,600 rows)": 900 days × 4 regions × 2 channels × 8 products. It opens a Sheet, an Analysis, a Chart and a Rules report in a grid.
  - "Sensor demo" (5,000 rows).
  - Virtual presets: "AP · 10¹² rows", "Cycle · 10⁹ rows", "Triangular · 10⁶", "Harmonic · 10⁹".
- "Paste CSV" + "Import".
- CSV reading:
  - Quoted fields; comma, semicolon or tab detected.
  - Column types guessed: number, date, category or text.
  - Empty cells and number formatting are kept.
- After import: "{name}: raw → rules ({ratio}×), lossless." and a Sheets window opens.
- **Rules report**:
  - Tiles: raw size, rules size, ratio, gzip CSV vs rules, lossless check.
  - Per-column table: type, segments, exceptions, families, bytes. Noisy columns are flagged.

### Chart (◠)

- Column dropdown (number and date columns), "Line", "Histogram", "Reset range".
- Line: min/max band plus the mean per 2 pixels, gridlines, row labels. Wheel zooms (at least 16 rows), drag pans, hover shows "row i: value".
- Histogram: 24 bins with edge labels.
- Empty: "No data yet. Say “load demo data” or “create virtual AP 5 3 a trillion rows”."
- Status: "{n} rows shown · {k} rule segments · each pixel column is one closed-form range query".

### Analysis (Σ)

- Column dropdown, "Group by" dropdown, "{ms} ms from rules".
- Statistics grid: count, sum, mean, std, min, q1, median, q3, p90, max.
- Sections:
  - **Rules:** segments, exceptions, families, compression.
  - **Trend & forecast:** slope, r², the next 7 values (or as asked by voice).
  - **{column} by {category}:** top 8 groups with bars, average and count.
  - **Correlation:** Pearson r with up to 5 other number columns.

## Exports and file formats

All files are made in the browser; nothing is uploaded.

| What | Format | How | File name |
|---|---|---|---|
| Docs, Notepad, Sticky | .docx (Word) | "Export .docx" / ".docx"; "export as word" (focused text app, else the first one) | `{title}.docx` |
| Notepad | .txt | "Save .txt" | `{title}.txt` |
| Sheets | .xlsx (Excel) | "Export .xlsx"; "export to excel" | `{title}.xlsx` (data: up to 100,000 rows; grid: "Sheet1" with formulas) |
| Tasks | .xlsx | ".xlsx" in Tasks; "export" with Tasks focused | `tasks.xlsx` (done, task, priority, due) |
| Slides | .pptx (PowerPoint) | "Export .pptx"; "export powerpoint" | `{title}.pptx`, 16:9; charts become editable shapes |
| Calendar | .ics | ".ics"; "export calendar" | `omni-calendar.ics`; booked meetings only; series as repeat rules; 30 min default length |
| Whiteboard | .png | "PNG" | `{title}.png` |
| Dataset | .csv and .omni.json | "export csv"; "export json" or "export" with data loaded | `{name}.csv`, `{name}.omni.json` (the rules) |
| AR element | .glb (3D) | "Export .glb"; "export the 3d model" | named after the window, e.g. `ar-studio.glb` |
| AR snapshot | .png | "Snapshot" | `omni-ar-snapshot.png` |
| Kaggle notebook | .ipynb, .py | ".ipynb", ".py" | |
| Whole workspace | .omniws | Menu "Export .omniws"; "export workspace" | `omni-workspace-YYYY-MM-DD.omniws` |
| Share QR code | .png | "Download QR" | `omni-workspace-{lifetime or cloud}-qr.png` (1024 px) |

- "export" with no format follows the focused window: calendar → .ics, Docs/Notepad/Sticky → .docx, Slides → .pptx, Tasks → .xlsx, Sheets → .xlsx, else the dataset.
- The Word, Excel and PowerPoint writers are built in and need no other software.

## Data engine

The data engine (`packages/multiomni`) stores columns as short rules (arithmetic, geometric and harmonic runs, polynomials, cycles, nested rules) plus exceptions, instead of raw values, and answers questions straight from the rules.

| Feature | Details |
|---|---|
| Lossless storage | Each column is checked by decoding it; a column that does not decode exactly is kept as categories or text. Raw CSV text is dropped after encoding. |
| Exact answers | Sum, mean, variance, standard deviation, min, max, median, quantiles, k-th value, count, find, range sums, all from the rules. Each answer shows how many rule segments it used ("closed form"). |
| Virtual columns | A column defined by one rule, e.g. "AP 5 3 1e12" (start 5, step 3, a trillion rows). Only the values on screen are computed. Counts accept thousand, million, billion, trillion, k/m/b/t or eN. |
| Analysis | Describe, histogram, trend, forecast (continues the last rule, or a least-squares line), correlation, group by. |
| Whiteboard ink | Strokes are stored as rules within ±0.75 px. |
| Rolling rules | Sliding-window rules and moments, used by the hand cursor to give a lag-free, steady position. |
| Honest limits | A built-in table says which results are exact and which are estimates, and where normal structures win (`/api/guarantees`). |
| Workers | CSV encoding runs in a Web Worker, off the main thread. |

## AI pack: Omnistack, AI chat, Voice mode, Sign talk, Live view, AI Studio, Kaggle

AI answers come from **Omnistack**, your own model on Kaggle, through the Omni API, or (new 2026-12-29) from **Claude, OpenAI, Google Gemini or Grok** with your own key (see [Your own AI keys](#your-own-ai-keys-byok)). Setup: [omnistack.md](omnistack.md). Agents, web search and connectors: [agents-connectors.md](agents-connectors.md). Each device: [devices-and-glasses.md](devices-and-glasses.md). Step by step with pictures: [how-to-use.md](how-to-use.md). AI is not in the Lite edition.

### Omnistack connection

- **AI Studio → Omnistack → Key setup** (in this order): **1 · Kaggle key** (username + API token, or a whole kaggle.json; "Check & save" lists your Omnistack notebooks), **2 · Omnistack keys** ("Find URL on Kaggle" reads the notebook's latest output; or paste the URL; an `omni_…` key, or "Generate key" with the admin key, which is used once and never kept), **3 · Save as a secret token** (name, valid 1 / 7 / 30 / 90 / 365 days, "Generate & save token": an `omt1.…` token, shown once with Copy, then "Holds: …" masked and **Revoke**).
- **Auto setup: generate & save all keys**: one click does steps 1 to 3 (`POST /api/keys/auto`) and shows each step ✓ / ✗. Everything is saved in this browser, and every Omnistack and Kaggle call then sends the token. When Kaggle restarts the notebook and the tunnel URL changes, the server finds the new one through the Kaggle key and retries by itself.
- Below it, the connection in this browser: the tunnel URL and an `omni_…` key typed by hand. "Save", "Test" (shows the model's health and queue), a tier picker (auto, light, medium, high, best).
- Leave both empty when the API server has its own `OMNISTACK_URL` / `OMNISTACK_KEY`.
- The URL and key stay in this browser ("remember on this device", or this tab only), shown masked, and are never in workspaces, .omniws files, cloud saves or share links.
- Credits per answer: text 1, audio 2, image 5, video 20. A busy model returns a job; the app shows "thinking" and checks again until it is done (up to 10 minutes).
- Help in the app: say **"omnistack help"** (Assistant → Learn → Omnistack, with numbered steps).

### AI chat (✺)

- Window title "AI · {component}". Component picker: "Ship computer" (default), "Researcher", or your own components. Pill "Omnistack · {tier}". Buttons "Clear" and "Studio".
- **Fast path:** a short command (at most 8 words, one action, sure reading) runs at once with no AI call.
- **Agents:** anything else goes to an Omnistack agent with tools. Tick **Team** to let Omnistack split the request into up to 4 tasks: research agents run in parallel with web tools, board agents then use their findings. Each line shows which agent wrote it.
- Read-only tool calls in one step run in parallel; changes run in order.
- **Approval:** any action that changes something shows "Allow `{tool}` {input}?" with "Allow" / "Decline", unless the component's "ask before changes" is off.
- **Connecting a tool** always shows the connector card: name, address, protocol, tools, and **Connect** / **Connect once** / **Don't connect**.
- "Send" becomes "Stop" while it works.
- Limits: 8 steps ("Stopped after 8 steps; ask again to continue."); tool output cut at 20,000 characters; the last 60 messages are kept with the window.
- **What the AI can do:**
  - read the board (`get_workspace`), run any Omni command (`run_command`), column statistics (`describe_column`), write a document (`write_document`), make slides (`create_slides`), add a sticky note (`add_sticky_note`), list the agenda (`list_agenda`);
  - search the web (`web_search`), read a page (`read_page`), find connectors (`find_connectors`), connect one after you approve (`connect_connector`);
  - tools from your MCP servers and UTCP manuals.

### Voice mode (◉)

- Say **"voice mode"** or "talk to omnistack". A conversation by voice, like a phone call: tap the orb or **🎙 Start**, talk, and Omnistack answers aloud. Orb states: idle, listening, thinking, speaking. Tap the orb while it speaks to interrupt.
- Answers can be **text, a picture, speech or a video**: "🔊 Speech" on/off; "🖼 Picture" and "🎬 Video": auto (when you ask for one, e.g. "draw me…", "show me a video of…"), always, never.
- Attach up to 4 files (pictures, audio, video, PDF, text). Or type instead of talking.
- While Voice mode is listening, everything you say goes to it, not to the commands. Say "end the conversation", "stop voice mode", "goodbye" or "that's all" to finish.
- The last 8 turns are sent as context. The text of the conversation is kept with the window (pictures and audio are not saved).

### Sign talk (✋)

- Say **"sign talk"**. Hand signs become words and messages, or actions on a window. Full guide: [sign-talk.md](sign-talk.md); specification: [sign-talk-spec.md](sign-talk-spec.md).
- **Message mode:** each sign adds a word (✋ hello, 👍 yes, 👎 no, ✊ wait, ✌ thank you, 3 fingers help, 🤘 great, pinky sorry, 🤙 call me); swipe up sends; Omnistack turns the words into a sentence (or the rules do).
- **Action mode** (clap, or "⚙ Action mode"): on the target window, ✌ create, 3 fingers update, 🤘 read, pinky remove (minimise), ✊ delete (asks; 👍 within 8 s confirms, 👎 cancels), ✋ stop. Swipe left / right changes the target.
- Each message: 🔊 read aloud, 📌 Sticky, ▶ Do it (runs it as a command).
- While "● Signs here" is on, signs go to Sign talk instead of their usual shortcuts.

### Live view (👁)

- Say **"what am I looking at"**, "read this", "translate this to Spanish", "describe what you see", or "live view". The camera frame goes to Omnistack and the answer is shown and spoken.
- **Look**, **Read**, **● Live** (looks again by itself every 2.5 s, but only when the view has changed), 🔊.
- Frames are at most 768 px, JPEG; each answer shows the frame size and the time taken. One look at a time.

### Glasses mode

- Say **"glasses mode"** (or open the app with `?hud=1` / `?glasses=1`). Black background (see-through on glasses), large high-contrast text, one window at a time, and a HUD bar: the last thing heard, **🎙 Talk**, **👁 Look**, **✕ Exit**. "exit glasses mode" or "normal mode" goes back.
- Made for Meta Ray-Ban Display and other glasses with a browser. See [devices-and-glasses.md](devices-and-glasses.md).

### Your own AI keys (BYOK)

New 2026-12-29, in **AI Studio → "AI & keys"**.

| Feature | How to use it | Details |
|---|---|---|
| Choose the AI | Radio buttons: Omnistack, Claude (Anthropic), OpenAI, Google Gemini, Grok (xAI) | AI chat, the agents, the planner, AI templates and the twin use the chosen one. An AI component can pick its own. |
| Add a key | Open a provider, paste the key ("sk-ant-…", "sk-…", "AIza…", "xai-…"), "Save" | Shown masked afterwards. Saving a key while Omnistack is chosen switches to that provider. Each provider has a link to where its keys are made. |
| Model | "latest" (default for OpenAI, Gemini and Grok), a suggested id, or one from "List models" | "latest" asks the provider for its model list once per key and picks the newest general chat model: highest version first; a stable id beats a preview; the flagship beats mini, lite, nano, flash and haiku; an alias beats a dated snapshot. Claude starts on claude-opus-5-5 (also claude-sonnet-5-5, claude-haiku-5-5, claude-fable-5-2). |
| Claude | Automatic | The official Anthropic SDK, loaded only when Claude is first used. Effort follows the AI setting; refusal fallbacks are on for the models that support them; a refusal stops the turn with its reason. |
| OpenAI and Grok | Automatic | Chat Completions with function tools. |
| Gemini | Automatic | generateContent with function declarations (schemas made Gemini-safe). |
| Relay | "Send through the Omni API" checkbox | For a provider whose browser calls are blocked (CORS): requests go through `/api/ai/relay/{provider}/…`, which stores and logs nothing. |
| Status | Next to each provider | "key saved", "no key", or the last error in plain words ("Claude rejected the API key (401). Check it in AI Studio → Keys."). |
| Where keys live | This browser only | Never in workspaces, .omniws files, cloud saves or share links. "Forget all keys" removes them. |

### AI Studio (⚙)

**"AI & keys"**: choose the AI and add your own keys (above), and the Omnistack connection. "Remember keys on this device" (on by default). "Forget all keys" wipes the Omnistack key, Kaggle credentials and connector tokens.

**"Connectors"** (not in Lite)

- **Discover:** paste a link or words ("weather", "github"). The Omni API looks for MCP and UTCP endpoints at the link (and its `/.well-known/` files) or in the public MCP registry. Each result: protocol, name, version, tools, auth, and **Connect** / **Connect once** / **Don't connect**. Nothing connects until you choose. "Forget that list" clears the ones you said no to.
- Add one by hand: name, URL, optional bearer token, "Add server".
- Each connector: protocol pill (MCP / UTCP), enable checkbox, URL, "Test" ("N tools: …" or "failed: …"), "Remove".
- MCP uses Streamable HTTP, protocol 2025-06-18 with version negotiation. UTCP manuals describe tools as HTTP calls. Both go through the Omni API relay.

**"AI components"**

- Build your own AI window: icon, name, **Purpose**, **Intent**, **Outcome** (it checks itself against the outcome), instructions, tool groups (workspace, data, office, planner, mcp, web), "ask before changes".
- **Fully autonomous agents** checkbox (also "Autonomous" in AI chat; voice: "autonomous mode on" / "autonomous mode off" / "agents ask first"): agents carry whole jobs through without asking, up to 16 steps; deleting, removing, resetting, rejecting, revoking and new connectors still ask.
- Every agent knows every feature, voice phrase and hand gesture: its instructions are built from the app's own lessons each run, and the read-only tool `app_guide` gives any feature's full steps. See [agents-connectors.md](agents-connectors.md#what-the-agents-know).

**"REST API"**: every Omni API route (Omnistack and key setup), ready to send, with the answer (status, time, JSON, media players) and the same request as curl, PowerShell or fetch; copied snippets hold `$OMNI_TOKEN`, `$OMNISTACK_KEY` and the like, never your keys. Voice: "omnistack api". Reference: [omnistack-api.md](omnistack-api.md).
- Start from "New component" or a template:

  | Template | Icon | Tool groups | Asks before changes |
  |---|---|---|---|
  | Ship computer | ✦ | workspace, data, office, planner, mcp, web | Yes |
  | Researcher | ⌕ | web, office, workspace | Yes |
  | Data analyst | Σ | workspace, data | Yes |
  | Meeting planner | ▦ | planner, workspace | Yes |
  | Doc writer | W | office, workspace, data | No |

- Each component: "Open", "Edit", "Delete". Components are saved with the workspace and in .omniws files.

### Kaggle (K)

Pages: "Notebooks", "Competitions", "Datasets", "Models", "Benchmarks", "Account". Shows "● {username}" when signed in.

| Page | What you can do |
|---|---|
| Account | Paste your Kaggle username and API token ("KGAT_…"), or read a legacy kaggle.json. "Save", "Forget token". Kept in this browser only. |
| Notebooks | Start from 7 starters: Exploratory data analysis, Baseline model + submission, Dataset profile, Use a Kaggle model, Benchmark: compare models, LLM evaluation task, Blank notebook. Or "Open .ipynb / .py…", or "Pull" one of "My Kaggle notebooks" (up to 30). |
| Notebook editor | Title, kind (notebook or script), ".ipynb" / ".py" download, "New". Cells: "md"/"code", "↑", "↓", "+ code", "+ text", "✕". "Run on Kaggle": competition, datasets, "GPU", "internet", "public", "Push & run", "Status" (polled every 10 s), "Open on Kaggle", output files when complete. Python only. The workspace never runs Python itself; Kaggle does. |
| Competitions | Search, open a competition: description, reward, teams, deadline, metric, data files, leaderboard (top 15), your submissions. "New baseline notebook", "Submit a file…" (.csv, .zip, .gz), "Open on Kaggle". |
| Datasets | Search; "New dataset from files" (title of 6+ characters, subtitle, files, public; licence CC0-1.0); "Notebook" and "Open" per result. |
| Models | Search; "New model" (title, subtitle, model card, public; files are added on Kaggle); "Notebook" and "Open". |
| Benchmarks | Leaderboard of a benchmark (owner/slug or URL), "Benchmarked models", "New benchmark notebook", "New LLM eval notebook". |

- Server edition: Kaggle calls always go through the app's relay.
- Client edition: calls go straight from the browser. If Kaggle does not answer the browser, the app suggests the Server edition.

## AR pack: AR studio and holo companion

### AR studio (◈)

- **Make a 3D element from a photo:**
  - "Photo…" (or drag and drop an image), "Camera" (rear camera, "Take photo"), or "Sample".
  - An object on a plain background (or a PNG with transparency) is cut out and rounded into a solid.
  - Any other photo becomes a relief "photo card".
- **Toolbar:** "AR" / "Exit AR", "In my room", "Hologram", "Spin" (on by default), "Snapshot", "Export .glb".
  - "AR" draws the model over the live camera.
  - "In my room" uses WebXR on supported devices: tap a surface to place it, about 30 cm.
- **Controls:**
  - "Depth" slider (0.1 to 1.2).
  - "Cut": "object" or "photo card".
  - In AR: "Turn" / "Move" for dragging.
- **On the stage:**
  - Drag to turn; pinch or wheel to zoom (in AR: scale 0.25× to 3×); double-click to reset.
  - A hand pinch turns the model.
- **Stats line:** triangles, cut type, depth stored as rules and how much smaller, build time.
- **Export:** .glb (glTF 2.0) with the photo as texture, real-world scale (long side about 30 cm). Opens in 3D viewers, Blender and AR viewers. Toast "3D model saved (.glb, N KB)".
- **Saved compactly:** depth as rules plus one JPEG texture; rebuilt from the rules on reload.
- **No WebGL:** the element can still be built and exported.
- **Voice:** "place it in my room" or "start ar" (switches to camera AR mode), "export the 3d model".

### Holo companion

- A small glowing hologram (sphere with ◈, two spinning rings) that floats above the board. Turn it on with "show companion" or "companion come here".
- Modes:
  - "auto" (default): flies to the focused window.
  - "follow": follows the pointer or hand cursor ("companion follow me").
  - "stay": stays put ("companion stay").
- Drag it with mouse, touch or a hand pinch; dragging in auto switches it to stay.
- It speeds up and shows a beam while a voice batch or twin job runs. "companion dance" spins it.
- Shows the latest result in a speech bubble for 4.5 s and speaks results aloud with the device voice. It does not speak:
  - refusals and keyboard actions;
  - very short results;
  - results starting with "opened", "focused", "unknown" or "cancelled".
- With the companion on, timers and the "keep it simple" message are spoken too.
- "hide companion" turns it off. Reduced-motion stops its animation.

## Assist pack: digital twin and Assistant

### Digital twin (◉)

The twin works through your tasks while you are away, with or without your approval.

- **Avatar:**
  - "Take photo" (front camera, "Capture") or "Upload photo".
  - The photo becomes a hologram picture with an ID "OMNI-XXXX-XXXX". Only the hologram is kept, on this device; the photo is discarded and never exported.
  - "AR view" shows it floating over the camera with PRESENT/AWAY. "Delete avatar".
- **Settings:**
  - Twin name (default "My twin", up to 40 characters).
  - Presence line: "you are here" / "you are away: the twin is working".
  - Mode: "Ask me first" (default) or "Complete on its own".
  - "also work while I'm here".
  - "speak a summary when I return" (on by default).
- **"Waiting for you (N)":** each waiting action with "Approve" / "Decline", and "Approve all". Approve by voice ("approve all") or 👍 (first waiting action).
- **"Assign tasks":** "e.g. schedule a review with Ana friday at 3 · write a doc about Q3" + "Assign", or "Give to twin" on open tasks (first 20).
- **"Work log":** "Start now", "Clear finished"; each job shows status (queued, working, awaiting, done, declined, failed, manual), title, plan and last log line.
- **How it plans:**
  - A task that reads as an Omni command runs as that command.
  - Otherwise, with an AI key, it becomes an AI job (workspace, data, office and planner tools; no MCP).
  - Otherwise it is "manual" (needs you).
- **Approvals in "Ask me first":** reading commands (statistics, agenda, free slot, find, help, twin status…) run without asking; anything that changes something waits.
- **Presence:** you count as away when the page is hidden, or there has been no input for 60 s and no hand seen for 10 s.
- It works one job at a time, even with the twin window closed.
- **Welcome back:** "Welcome back. While you were away I finished N tasks, N actions need your approval, N could not be done." Shown, and spoken if turned on.
- Finished tasks are marked done by the twin. After a reload, pending AI approvals restart.

### Assistant (✦)

- Command bar: "Type a command… e.g. add task call the bank" + "Run" (runs any command).
- Tabs: "Learn", "Voice" (every command phrase), "Hands" (gesture guide), "Mind gym", "Log" (last 60 actions with source and result). "Tour" starts the tour.
- Opened by "help", "learn about …", "mind gym", "gesture guide", or the ☰ menu "Help".

## Virtual pack: virtual lattice

The virtual lattice shows the idea of the data engine on live data. Boxes and keys come first from one rule (expected time = start + step × position). Real values drop into their box with their exact millisecond. Memory is used only where values landed, 256 boxes at a time.

| Feature | Details |
|---|---|
| Steps panel | "Virtual layer first", "Real values drop in", "Physical storage follows", each lighting up as it happens. |
| Feeds | "Simulated" (offline, 4 values a second), "● Space station" (ISS latitude every 5 s), "● Earthquakes" (USGS, last day, each minute), "● Weather" (London hourly temperature, past 7 days, Open-Meteo), "● Six coins" (BTC, ETH, BNB, SOL, XRP, ADA live trades in USDT, Binance), "● Your link" (CSV/JSON time,value, or a wss:// stream), "A file" (CSV or JSON up to 25 MB, read in the browser). |
| Controls | "▶ Start" / "■ Stop", "⟲ Replay the last 2 minutes", coin chips (Six coins). |
| Grid | 4 pages of 16 × 16 boxes: "page N · memory" (solid, has storage) or "page N · virtual" (dashed). Filled boxes are coloured teal to gold. The newest box pulses. Tap a box to pick it. |
| "Answers from the store" | Values, Total, Mean, Slope / min, Pages with memory, and a check: "Checked against plain adding ✓". |
| "Size of the same values" | Bars for Omni lattice, CSV text and 8-byte numbers; how full the pages are. |
| "Picked box" | Box number, expected time, and either "none yet: a virtual box" or the key offset, original time and value. |
| Offline / tests | If a live feed is unreachable: "… is not reachable right now (…). The simulated feed works offline." Live feeds are replaced by Simulated in test sessions (`?nolive`). |
| Voice | "open virtual lattice", "show iss live", "show earthquakes", "show weather", "show bitcoin prices". |
| Network | Feed requests send no cookies and no referrer. |

## Learn, tour, gesture guide, mind gym

### Tour

Shown once after the first launch (and on "start the tour", "show me around", the Assistant's "Tour", or `?tour`). Each step highlights part of the screen. Buttons "Skip", "Back", "Next" / "Done". On phones the card sits across the bottom.

1. Welcome aboard
2. The orb: your apps (tap it, hover it with a hand or say "show apps")
3. Talk to it ("open calendar", "minimize notes", "full screen docs", …)
4. Pages and screens
5. Hands ✋ (point, pinch, stretch, rest to press, 👍 approves, 👎 undoes)
6. Packs and settings
7. Learn any time

### Lessons (Assistant → Learn)

15 lessons, each with what it does, "Say" phrase chips (tap to run them) and "Show" hand gestures:

- Getting started
- Notepad and sticky notes
- Tasks
- Calendar and meetings
- Pages and screens
- Hand gestures (with the gesture guide)
- Time and timers
- Feature packs
- Office pack
- AI pack
- AR pack and the holo companion
- Assist pack
- Virtual pack: the omni lattice live
- Mind gym
- Save, share and export

If a lesson's pack is off, "+ Add the {pack}" turns it on. "learn about meetings", "teach me the twin" and similar open the right lesson.

### Gesture guide

The Assistant's Hands tab and "gesture guide" show the gesture table from [Poses and what they do](#poses-and-what-they-do).

### Mind gym

Short hand-sign exercises. It is a training game; it makes no medical or health claims.

| Mode | What you do |
|---|---|
| Memory | Watch a sequence of signs, then repeat it. It starts at 3 and adapts (2 to 9) as you go. |
| Mirror | Copy a two-hand pattern (a different sign for each hand). |
| Calm | Say how you feel (😣 😕 😐 🙂 😌), follow a breathing ring (4 s in, 6 s out), press "Done", then say how you feel again. |

- Signs used: ✌ two fingers, three fingers, 🤘 index + little, little finger, 👍 thumbs up, 🤙 thumb + little. Hold them to the camera or tap them on screen.
- Before each answer: "How sure are you that you will get it right?" 1 to 5. The result shows "X of Y right · you were N/5 sure".
- A "Self-awareness N%" chip shows whether you tend to be over- or underconfident.
- While the gym is open, the sign shortcuts pause.
- Open with "mind gym", "brain exercise", "memory game", "focus exercise".

## Themes

13 themes. Each is a moving background behind the board.

| Theme | Label | Look | Voice |
|---|---|---|---|
| universe | Universe (default) | Drifting blue stars | "universe", "dark mode", "night mode" |
| galaxy | Galaxy | Violet and rose spiral arms | "galaxy theme", "galactic" |
| multiverse | Multiverse | Drifting coloured bubbles | "multiverse theme" |
| omniverse | Omniverse | Gold lattice lines | "omniverse theme" |
| nebula | Nebula | Pink, teal and violet clouds | "nebula theme" |
| aurora | Aurora | Swaying green and violet curtains | "aurora", "northern lights theme" |
| blackhole | Black hole | Dark disk with an orbiting ring of stars | "black hole theme" |
| pulsar | Pulsar | Two sweeping beams around a pulsing core | "pulsar", "neutron star theme" |
| deepfield | Deep field | Thousands of faint galaxies | "deep field", "hubble theme" |
| solar | Solar | Warm, breathing corona | "solar", "sun theme" |
| cosmicweb | Cosmic web | Glowing clusters joined by filaments | "cosmic web theme" |
| comet | Comet | Three comets with tails | "comet theme" |
| light | Daylight | Light background | "light mode", "day mode" |

- Pick a theme from the ☰ menu or by voice. A bare theme name works ("aurora").
- The background pauses while you work and when the tab is hidden. It runs at 30 frames a second (20 on touch screens).
- Reduced-motion shows a still frame.
- Lite has Universe, Nebula, Aurora and Daylight.

## Saving and sharing

| Feature | How to use it | Details |
|---|---|---|
| Automatic local save | Always | The board (windows and their contents, view, meetings, tasks, twin, AI components, MCP server list, settings, datasets as rules) is saved in this browser 0.4 s after each change. |
| Remembered settings | Always | Theme, camera on/off, always-on voice, hand mode, hand sensitivity, layout, menu side, packs, glasses mode, Omnistack tier, connectors you said no to. The launch screen shows on every visit. |
| Save | "save", menu "Save" | Server edition with an API: saves to the cloud ("Saved to cloud. Say "share" for a link." or "Saved to cloud (version N)."). Without an API URL: "Saved locally …". Client and Lite: "Saved in this browser. Say "export workspace" for a portable .omniws file." |
| Save conflict | Automatic | If someone saved a newer cloud version: "Someone else saved a newer version; reload it from the share link first." |
| Lifetime link | "share", "share QR code", "share lifetime link", menu "Share link" (Server) | The board travels inside the link (after `#`, compressed), so it never expires and is not stored on any server. Every edition can make and open one. The link is copied to the clipboard. Up to 100,000 characters; larger boards use the cloud link or a .omniws file. |
| Share dialog | Opens on "share" | "Lifetime link" / "Cloud link" tabs (when both are possible), a QR code (when the link fits, up to about 2,900 characters), the link, "Copy link" / "Copied ✓", "Share…" (phone share sheet), "Download QR". Notes explain each link type. |
| Cloud link | "share cloud link", the "Cloud link" tab (Server edition) | Saves first, then gives a short link (`?ws={id}`) that always opens the latest cloud save. |
| Opening a lifetime link | Open the link | The shared board replaces the one on screen as your own copy: "Opened the shared board: N windows, your own copy." Your previous board is kept; say "restore previous workspace" to get it back. The link is removed from the address bar so a reload keeps your edits. Shared links carry windows, view, meetings, tasks and datasets only; your settings, AI components, MCP servers and twin stay yours. |
| Opening a cloud link | Open `?ws={id}` (Server edition) | "Opened the shared workspace (read-only copy; save makes your own)." |
| .omniws file | "Export .omniws" / "export workspace"; "Import .omniws" / "import workspace file" | One JSON file with the whole workspace: windows, view, meetings, tasks, twin settings and jobs, AI components, MCP server list (no tokens), theme, API URL, hand mode, AI settings, datasets as rules. Import checks the file first: "Imported {file}: N windows." Files from newer app versions are refused with a clear message. |
| Phone apps share the public site | Automatic | Links made in the Android or iPhone app point at the public web app. |

## REST API

The API (`apps/api`, Express 5) runs on Render. It can also serve the built web app from the same address. All routes are under `/api`, rate limited (240 requests a minute by default).

| Method and path | What it does |
|---|---|
| `GET /api` | Name, version, whether the web app is served. |
| `GET /api/health` | Status, version, uptime. The web app calls it at startup to wake a sleeping server. |
| `GET /api/guarantees` | Which results are exact and which are estimates, and where normal structures win. |
| `POST /api/omni/encode` | Numbers → rules (compact payload) with stats (segments, exceptions, families, sizes). Up to 2,000,000 values. |
| `POST /api/omni/decode` | Rules → numbers. |
| `POST /api/omni/query` | Closed-form queries on rules, values or a virtual spec: sum, total, mean, variance, std, min, max, count, median, quantile, kth, countLE, indexOf, value, window (up to 10,000), describe, histogram, trend, forecast, buckets, segments. Up to 50 ops per request. |
| `POST /api/table/encode` | CSV → rule table with compression stats (JSON `{csv}` or a `text/csv` body). |
| `POST /api/table/decode` | Rule table → CSV. |
| `POST /api/table/analyze` | Per-column statistics, trend, correlations, optional group by. |
| `POST /api/virtual` | A window of values and stats of a virtual column, e.g. "AP 5 3 1e12". |
| `POST /api/command` | Text → intent, with the same parser as the app (up to 500 characters). |
| `POST /api/workspaces` | Save a workspace → `{id, token}`. Raw data is turned into rules before storing. Up to 4 MB. |
| `GET /api/workspaces/:id` | Read a saved workspace. |
| `PUT /api/workspaces/:id` | Update (needs `x-omni-token`; optional `If-Match` version, 409 on conflict). |
| `DELETE /api/workspaces/:id` | Delete (needs `x-omni-token`). |
| `POST /api/mcp/relay?url=` | Pass-through to a public https MCP server. Private networks are blocked. |
| `POST /api/kaggle/relay/:service/:method` | Pass-through to the Kaggle API with your token. |
| `PUT /api/kaggle/relay/upload?url=` | File upload to a Kaggle signed URL (Kaggle and Google hosts only). |
| `GET /api/omnistack` | Whether Omnistack is connected (from the caller or the server), output kinds, tiers, credits, limits. |
| `GET /api/omnistack/health` | The Kaggle server's health: loaded tier, queue. |
| `GET /api/omnistack/usage` | Credits used this minute and today. |
| `POST /api/omnistack` | `{text, outputs: [text, image, audio, video], tier, files}` → one answer. 202 with a job id when the model is busy. |
| `GET /api/omnistack/jobs/:id` | A queued answer, when it is ready. |
| `POST /api/omnistack/vault` | Store your Omnistack URL and key for a short time → a vault token for `x-omni-vault`. |
| `GET /api/omnistack/vault` | What the vault holds (masked) and until when. |
| `DELETE /api/omnistack/vault` | Wipe the vault now. |
| `GET /api/web/search?q=` | Web search (Brave, SearXNG, DuckDuckGo, Wikipedia). |
| `GET /api/web/read?url=` | The readable text of a public page. |
| `GET /api/discover?url=` or `?q=` | MCP servers and UTCP manuals at a link, or in the MCP registry. |

**Omnistack details**

- The Omni API forwards to your Kaggle Omnistack server (its tunnel URL) with your `omni_…` key. URL and key come per request (`x-omnistack-url`, `x-omnistack-key`), from the vault, or from the server (`OMNISTACK_URL`, `OMNISTACK_KEY`).
- A URL sent by a caller must be public https (private networks are blocked). The server's own `OMNISTACK_URL` is trusted as set.
- 30 requests a minute by default (`OMNISTACK_RATE_LIMIT`). Full details: [omnistack.md](omnistack.md).

**Server security**

- Security headers on every response; CORS limited by `CORS_ORIGIN`.
- Workspace write tokens are stored only as hashes.
- Relays, Omnistack and web search can be turned off (`RELAY_ENABLED=false`, `OMNISTACK_ENABLED=false`, `WEB_ENABLED=false`).

## Privacy

| Topic | What happens |
|---|---|
| Omnistack URL and key | Stay in this browser's storage ("remember on this device", or this tab only). They go only to the Omni API, which forwards them to your Omnistack server. Shown masked. "Forget all keys" removes them. They are not encrypted in the browser. |
| Connector tokens, Kaggle credentials | Kept with the Omnistack key in this browser only. Connectors are never connected without your choice (Connect / Connect once / Don't connect). |
| Never in exports | API keys and MCP tokens are never written into the saved workspace, .omniws files, cloud saves or share links. Any field named like a key, token, secret, password or authorization is removed from .omniws files and links. MCP servers are exported as name, URL and on/off only. |
| Share links | Carry only the board (windows, view, meetings, tasks, datasets). Settings, AI components, MCP servers and the twin are never in a link. The board part of a lifetime link is after `#`, which browsers never send to a server. |
| Camera | Hand tracking runs on this device; no video frames leave it. |
| Microphone | Speech recognition uses the browser's or the phone's recognizer, which may use the vendor's service. Where there is none, a phrase is recorded only after you start voice, and sent once to your Omnistack to be written out. |
| Live view | A frame is sent to your Omnistack only when you look (or, in Live, when the view changes). Frames are not stored by the app. |
| Twin avatar | Only the hologram picture is kept, on this device. The original photo is discarded and the avatar is never exported. |
| Relays | Pass requests through without storing, logging or inspecting keys or bodies, and forward only a fixed list of headers. |
| Omnistack vault | The Omnistack URL and key are sealed with AES-256-GCM under a key that exists only in your vault token, kept in memory only, never on disk. They expire after 1 hour by default (at most 24 hours), are gone on restart, and are never echoed back. |
| Live feeds | Requests send no cookies and no referrer. |
| Crew names and prints | Kept in this browser's storage only (`omni.crew.v1`): names, closeness and the hand and voice prints, which are a few averages, not pictures or recordings. Never in the saved workspace, .omniws files, cloud saves or share links, and never sent anywhere. "Forget everyone on this device" removes them. |

## Performance features

| Feature | Details |
|---|---|
| Lazy packs | A pack that is off is never downloaded. Each app loads only when its window opens. |
| Lazy extras | The Word/Excel/PowerPoint/calendar writers load on the first export. The hand tracker, share dialog, twin runner and companion load only when used. NAHM loads only when a sentence needs it and trains when the browser is idle. |
| Only visible windows | A spatial index finds the windows in view; the rest are not drawn. |
| Light tiles | Below 30% zoom, windows become tiles on one canvas (cached as one bitmap when it fits). |
| Idle mount | A window that slides into view while you pan shows its frame first and loads its app in the next idle moment. |
| Yield to the user | While you pan, zoom, scroll, drag or type, decorative motion (starfield, orb glow) pauses and resumes about 1.2 s later. |
| Cheap background | The dot grid is one small bitmap moved on the GPU. The starfield runs at 30 fps (20 on touch) with fewer stars on small screens. |
| Background encoding | CSV encoding runs in a Web Worker. |
| Rules, not rows | Datasets, recurring meetings, ink and AR depth are stored as rules, so saves, links and exports stay small. |
| Offline shell | A service worker keeps the app shell working offline once visited. API calls, Omnistack, MCP servers and the hand model are never cached. |
| API warm-up | The app pings the API at startup so the first save does not wait for a sleeping server. |

## Platforms

| Platform | Details |
|---|---|
| Web | Chrome, Edge, Safari and Firefox. Voice uses the browser's speech recognition; where there is none (Firefox, some phone and glasses browsers) Omnistack writes out what you say, and without Omnistack either the app says voice is not available here. |
| Glasses and headsets | Meta Ray-Ban Display (web app, glasses mode), Ray-Ban Meta / Oakley Meta as the phone's microphone and speaker, Android XR, Vision Pro, Quest and others: see [devices-and-glasses.md](devices-and-glasses.md). |
| Install as an app | The web app has a manifest (standalone or full screen) and works offline once visited. |
| Phones and tablets | One finger pans, two fingers pinch-zoom. Windows never open bigger than the screen. Fit uses smaller margins on narrow screens. The apps menu closes after picking an app on narrow screens. The tour card sits at the bottom. |
| Android and iPhone apps | The web app inside a Capacitor shell (app id `com.andrometocs.omniworkspace`), with the device camera, microphone and the device's own speech recognizer. A phrase counts as finished when the recognizer stops or the words stop changing for 1.1 s. The setup script adds the camera, microphone and speech permissions. Uses the Render API. |
| Hosting builds | Render (the app served by the API itself), Netlify, GitHub Pages and the phone apps, all in the Server edition by default. |

## URL options

| Option | What it does |
|---|---|
| `?fresh` | Start with an empty board (ignore the saved one). |
| `?packs=all`, `?packs=none`, `?packs=office,ai` | Which packs start switched on. |
| `?tour` / `?notour` | Force or skip the first-run tour. |
| `?ws={id}` | Open a cloud-shared workspace (Server edition). |
| `#w=…` | A lifetime share link. |
| `?nolive` | Use the simulated feed instead of live feeds in the virtual lattice. |
| `?fakehands` | Test mode: hand frames come from scripts instead of the camera. |
| `?crew` | Ask "Who is at the helm?" even in an automated browser (tests skip it otherwise). |
| `?hud=1`, `?glasses=1` | Start in glasses mode. |

## Removed

| Feature | Removed | Notes |
|---|---|---|
| Security features: LifePass, one-person lock and owner-only input | 2026-12-27 | Removed for now, to be reconsidered later. The code remains in git history (commit e2a9847 and earlier). "Who is at the helm" (2026-12-29) is a different thing: a filter for who is obeyed, not a lock. |
| Voice to action (⚡, "action mode on", the clap, the "Voice actions" notepad, the batch undo, Omnistack command lines) | 2026-12-29 | Replaced by plain commands: say one thing at a time, and name the app ("open calendar", "close notes"). Simpler and never surprising. |
| Sign shortcuts: ✌ sticky, three fingers tasks, 🤘 notepad, little finger calendar, 🤙 listen once; swipe up (arrange), swipe down (minimise), clap | 2026-12-29 | They overlapped with each other and with a hand changing shape. Say the app's name instead. Sign talk and the mind gym still read every shape. See [overlaps.md](overlaps.md). |
| Finger snap (camera and microphone): the ✧ button, "✧ Finger snap" in the stack menu, the launch checkbox "Hear finger snaps too (mic)" | 2026-12-30 | Removed at the user's request. The orb (click or tap), a hand held over it, and "show apps" / "hide apps" open and close the apps menu. |

# Omni Workspace: Marketing Document

| Item | Value |
|---|---|
| Product | Omni Workspace |
| Owner | Kumaran Kanniappan (Andrometocs) |
| Repository | github.com/spacetechbusiness/omniworkspace (MIT) |
| Live app | https://spacetechbusiness.github.io/omniworkspace/ and https://omniworkspace-f04j.onrender.com |
| Document status | Draft for review |
| Document date | 2026-12-23 |
| Readers | Marketing team and prospective users |
| Related documents | BRD.md, PRD.md, FRD.md / SRS.md, quality-performance.md, test-results.md |

## Ground rules for all copy

- Use only facts that are true in the product today. Mark anything not yet shipped as **in progress**. The AR "photo to 3D element" studio and the Android and iPhone apps are built; the apps are not yet in Google Play or the App Store, so do not say "download from the store" until they are.
- Every number must come from the project's own measured results, with its source and date. No invented statistics, customers, testimonials, revenue, market sizes, awards or partnerships.
- Do not compare with named competitor products. Differentiate by approach.
- Make no medical or health claims. Comfort features are hidden and are never described as wellness or health benefits.
- The visual style is an original starship-bridge design. Never reference any film, TV or game franchise or its trademarks.
- Do not publish personal email addresses. Use the placeholders in this document until a team address exists.

---

## 1. Positioning statement

For people who juggle documents, data, meetings and tasks across many apps, **Omni Workspace** is an infinite board that puts all of that work in one place and lets you run it with your hands, your voice, or your keyboard. It stores data as rules instead of raw rows, so large tables become small and fast, and it uses your own AI key, which never leaves your browser.

## 2. The one-liner

**One infinite board for all your work. Move it with your hands, tell it what you need, and keep your data and keys your own.**

Short form (for tight spaces): **Hands move space. Voice gives meaning.**

---

## 3. Value propositions

| # | Value proposition | Proof in the product |
|---|---|---|
| V1 | **Everything on one board.** Documents, sheets, slides, meetings, tasks, whiteboards, sticky notes, a notepad, charts and data sit side by side. | 19 app kinds; zoom from 12% to 300%; 500 windows tested. |
| V2 | **Work with your hands and voice.** Pinch to grab, stretch two hands to zoom, and say what you want: "schedule a meeting with Ana tomorrow at 3". | Camera hand tracking on the device; always-on voice; Ctrl/Cmd+K for everything. |
| V3 | **Real Office files out.** Export .docx, .xlsx, .pptx and calendar .ics that open in the apps you already use. | Word, Excel and PowerPoint opened the generated files in the project's checks. |
| V4 | **Data as rules, not raw rows.** Large structured tables become small, and answers come straight from the rules. | Measured demo: 3.19 MB of CSV became 280 KB of lossless rules, 11.4 times smaller (quality-performance.md, 2026-12-22). |
| V5 | **Your AI, your key.** Use Claude, OpenAI, Grok or Gemini with your own key. Keys stay in your browser. | Keys and MCP tokens are never in exports or cloud saves (checked in automated tests). |
| V6 | **A twin that keeps going while you are away.** Assign tasks; your twin prepares them and waits for your approval, or finishes them itself. | Approve and auto modes; read-only checks never wait. |
| V7 | **Comfortable over long sessions.** Gesture input quietly adapts to you. | Adaptive dwell, deliberate hold on destructive controls, hand sensitivity Low / Medium / High. |
| V8 | **Free and open.** MIT licensed, runs in the browser, installs like an app. | GitHub Pages, Netlify and Render deployments; installable web app. |

---

## 4. Audiences and segments

Segments are hypotheses to validate. No customer data exists yet.

| Segment | Who | What they care about | Lead message | Lead features |
|---|---|---|---|---|
| S1 Hands-free presenters | Consultants, trainers, people who present from a distance | Control without going back to the laptop | "Move your whole board with a pinch." | Camera hands, two-hand zoom, full screen, whiteboard |
| S2 Data-heavy office workers | Analysts and operations staff who live in CSV exports | Fast answers, smaller files | "Ask your data in plain words. Get exact answers from rules." | Data engine, voice statistics, Sheets, Chart, .xlsx |
| S3 Solo operators and small teams | Owners and freelancers running their own week | Calendar, tasks and documents in one place | "Plan your week by voice. Let your twin start on the list." | Calendar, recurring rules, Tasks, twin, .ics |
| S4 Privacy-minded AI users and developers | People with their own AI keys and MCP tools | Control of keys and data; extensibility | "Your keys stay in your browser. Bring your own tools." | BYOK, MCP servers, AI Studio, Client edition |
| S5 People who prefer voice and keyboard | Anyone who finds fine mouse work tiring | Reliable, forgiving input | "Say it, or press Ctrl+K. Everything is one command away." | Voice, palette, Low sensitivity, tremor-tolerant pointing |
| S6 Open-source and maker community | Developers interested in gesture UIs and data compression | Clean code, novel ideas | "An MIT board with a rules-not-raw-data engine inside." | Repository, packages, test docs |

Market size: not researched. Placeholder for the owner: ______ (source: ______).

---

## 5. Messaging pillars

| Pillar | Message | Supporting points | Avoid |
|---|---|---|---|
| **1. One board** | All your work in one infinite space. | 19 app kinds; minimise, maximise, full screen; a stack view with one app per screen; lattice boxes to lock windows away; fit-all overview. | "Replaces all your apps." |
| **2. Hands and voice** | Hands own space. Voice owns meaning. The keyboard runs everything. | No overlap: voice never moves windows, hands never ask questions. Always-on voice. Finger snap opens apps, seen by the camera or heard by the microphone. | Implying voice audio never leaves the device (speech recognition is a browser service). |
| **3. Rules, not raw data** | Your data, stored as the rules that make it. | Lossless; closed-form statistics; virtual columns of a trillion rows. Structured data compresses best. | Promising the same compression for every dataset. Noisy data compresses less. |
| **4. Yours: private by design** | Your keys, your device, your files. | BYOK; keys and tokens stay in the browser; hand tracking on the device; the twin's photo is never kept; real Office exports and a portable .omniws file. | "Nothing ever leaves your device." AI calls go to the provider you choose, and cloud save sends rules to the server. |
| **5. Built for comfort** | Input that adapts to you. | Hold times adjust to you; destructive controls need a steadier hold; three sensitivity levels. | Any health, medical or wellness claim. Do not mention the hidden pacing or break cues as features. |

---

## 6. Feature to benefit table

| Feature | Benefit | Status |
|---|---|---|
| Infinite board, zoom 12% to 300% | See the whole project at once, then dive into one window | Available |
| Tile overview below 30% zoom | Hundreds of windows stay smooth | Available |
| Camera hand tracking (on the device) | Grab, move and zoom without touching anything | Available |
| Hand sensitivity Low / Medium / High | Steady and deliberate, or quick and light: your choice | New |
| Camera and microphone switches on the launch screen | Choose your inputs before you start; the choice is remembered | New |
| Always-on voice | Talk without holding a key | Available |
| Ctrl/Cmd+K command palette | Every action, one shortcut away | Available |
| Docs, Sheets, Slides with .docx / .xlsx / .pptx export | Share work in the formats people already use | Available |
| Calendar with recurring rules and .ics export | Book a weekly series in one sentence and add it to any calendar | Available |
| Free-slot finder and clash detection | Find time without scanning the week | Available |
| Tasks with priority and due dates | Keep the to-do list next to the work | Available |
| Whiteboard, sticky notes, notepad | Sketch and jot without leaving the board | Available |
| Data engine (rules plus exceptions) | Smaller data and fast, exact answers | Available |
| Voice statistics, grouping, trend, forecast, correlation | Ask questions in plain words | Available |
| Virtual columns of 10^12 rows | Explore huge generated series without storing them | Available |
| BYOK AI: Claude, OpenAI, Grok, Gemini | Use the provider you trust, with your own key | Available (Server and Client editions) |
| AI agent with workspace tools | AI that writes docs, builds slides and runs commands on your board | Available (Server and Client editions) |
| MCP servers and custom AI components | Connect your own tools and build your own assistants | Available (Server and Client editions) |
| Digital twin from a photo | Tasks move forward while you are away | Available |
| Lattice boxes with passcode or finger key | Fold parts of the board away and lock them | Available |
| Four cosmic themes plus light | Pick the bridge that suits your mood or your room | Available |
| Cloud save and share links | Pick up on another device or send a link | Available (Server edition; free hosting may clear saves on redeploy) |
| Lifetime share link with a QR code | Send a board as a link or scan it onto a phone; the board is inside the link, so it never expires and is not stored on any server. Keys never travel. Your own board comes back with "restore previous workspace". | New (every edition) |
| .omniws workspace file | A full portable backup of your board, without keys | Available |
| Finger snap seen by the camera | Snap to open the apps, no microphone needed | New |
| Stack view | Every app full width, one after another, by category | New |
| Voice clean-up | "Clear everything" (undoable), "close others", "reset" only after you confirm | New |
| Templates | 107 business, product and technical templates that open as Docs, Sheets, Slides or diagrams; flow diagrams drawn by your own AI key | New |
| Kaggle | Write notebooks on the board and run them on Kaggle with your own token | New (Server edition, through its relay; the Client edition only where Kaggle accepts direct browser calls) |
| AI component brief | Give each assistant a purpose, an intent and an outcome to check its work against | New (Server and Client editions) |
| Installable web app | Add to the home screen on Android, iPhone, iPad and desktop | Available |
| Android and iPhone/iPad apps | The full board as a phone app, with the phone's own speech recognizer | Built (Android APK and iOS builds from CI); store listing **in progress** |
| AR "photo to 3D element" | Turn a photo into a 3D element on your board, see it over the live camera (or in your room where the browser supports WebXR), export it as .glb | New |

---

## 7. Differentiation (by approach)

| Approach | What it means for users |
|---|---|
| **Rules, not raw data** | Built on the owner's multi-omnidimensional formulas. Data is stored as rules plus exceptions. Statistics come from the rules in closed form. The project publishes which answers are exact and where ordinary data structures do better (`/api/guarantees`). |
| **Hands and voice with a strict split** | Hands handle space; voice handles meaning; the keyboard handles everything. Because the channels never overlap, a stray word cannot move a window and a stray gesture cannot send a request. |
| **Privacy and BYOK** | AI runs only with your own key. Keys and MCP tokens stay in your browser and are never exported or saved to the cloud. |
| **On-device hand tracking** | The camera image is processed in your browser. Only hand landmarks are used. The twin keeps a stylised hologram, never your photo. |
| **Open files and open source** | Real Office and calendar files out; MIT licence; the tests, results and every fix are documented in the repository. |

---

## 8. Channels

| Channel | Use | Owner |
|---|---|---|
| Live demo (GitHub Pages and Render) | The main call to action: "Try it in your browser." | Marketing |
| GitHub repository | README, docs, issues, releases | Engineering |
| Short demo videos (30 to 60 seconds) | Show hands, voice and an export in one take | Marketing |
| LinkedIn | Professional audiences (S1 to S3) | Marketing |
| X and Mastodon | Developer and maker audiences (S4, S6) | Marketing |
| Developer communities and launch sites (for example a "Show" post on a developer news site, relevant subreddits, Product Hunt) | Launch day reach | Marketing |
| Blog or long-form posts | Explain rules-not-raw-data, the input split and BYOK | Owner, engineering |
| App stores (Google Play, Apple App Store) | After the built native apps pass device tests and are signed and approved | Marketing, engineering |

---

## 9. Launch plan

Dates are placeholders for the owner to set.

| Phase | Timing | Activities | Exit criteria |
|---|---|---|---|
| 0. Ready | ______ | Confirm messaging; record demo videos; update README test counts; add a clear notice that free-hosting cloud saves may be cleared; decide on durable storage. | Copy approved; demo videos ready; notices live |
| 1. Soft launch | ______ | Share with a small group of early users; collect feedback through GitHub issues. | Feedback triaged; no blocking bugs |
| 2. Public web launch | ______ | Launch posts on LinkedIn, X, Mastodon and developer communities; blog post on rules-not-raw-data; pin the live demo. | Posts published; demo stable under load |
| 3. Follow-up content | ______ | One short video per pillar; a "how it was tested" post using the published results. | Five pillar videos published |
| 4. Mobile apps | ______ (apps are built by CI; after device tests and signing) | Store listings (copy in section 10.2); release posts. | Apps approved in both stores |
| 5. AR feature | ______ (built; after it is deployed) | Feature video and post. | Feature live |

Launch KPIs (targets to set, no data yet): demo visits ______; GitHub stars ______; issues opened ______; app installs ______ (after phase 4).

---

## 10. Sample copy

### 10.1 Website hero

> **One infinite board for all your work.**
>
> Documents, sheets, slides, meetings, tasks and data, side by side. Move them with your hands, tell them what you need, or press Ctrl+K. Your data is stored as rules, not raw rows. Your AI key stays in your browser.
>
> **[Try it in your browser]**  **[View on GitHub]**
>
> Free and open source (MIT). Installs on Android, iPhone, iPad and desktop as a web app.

Sub-sections under the hero:

- **Hands move space.** Pinch to grab a window. Stretch two hands to zoom. Hand tracking runs on your device.
- **Voice gives meaning.** "Schedule a weekly standup every Monday at 9." "Group revenue by region." "Export to Excel."
- **Rules, not raw data.** In our measured demo, a 57,600-row, 3.19 MB sales table became 280 KB of lossless rules. Structured data compresses best.
- **Your AI, your key.** Claude, OpenAI, Grok or Gemini. Keys stay in your browser, never in exports or cloud saves.

### 10.2 App store copy (for the store listings; the Android and iPhone/iPad apps are built, store submission in progress)

**Short description (Google Play, up to 80 characters):**

> An infinite board for docs, data and plans. Use your hands, voice or keyboard.

**Subtitle (App Store, up to 30 characters):**

> Hands, voice, one board

**Long description:**

> Omni Workspace is one infinite board for all your work: documents, sheets, slides, meetings, tasks, whiteboards, sticky notes, a notepad, charts and data.
>
> MOVE WITH YOUR HANDS
> Pinch to grab a window. Stretch two hands to zoom. Hand tracking runs on your device, and you choose how sensitive it is: Low, Medium or High.
>
> SAY WHAT YOU NEED
> "Schedule a meeting with Ana tomorrow at 3." "Add task send the report tomorrow." "Median of revenue." Keep voice on hands-free, or hold to talk.
>
> REAL OFFICE FILES
> Export Word (.docx), Excel (.xlsx), PowerPoint (.pptx) and calendar (.ics) files.
>
> DATA AS RULES
> Tables are stored as rules plus exceptions, so structured data is small and answers come fast.
>
> YOUR AI, YOUR KEY
> Use Claude, OpenAI, Grok or Gemini with your own key. Your key stays on your device. Connect your own MCP tools.
>
> A TWIN THAT KEEPS GOING
> Make a holographic twin from a photo (the photo is not kept). Assign tasks, and your twin prepares them while you are away and waits for your approval.
>
> SHARE WITH A QR CODE
> Share a board as a link or a QR code. The board travels inside the link, so it never expires and is not stored on any server. Your keys never travel.
>
> Also: recurring meetings, a free-slot finder, business templates, a photo-to-3D studio, lattice boxes that lock windows away, and four cosmic themes plus light.
>
> Free and open source (MIT).

### 10.3 Social posts

**LinkedIn**

> Omni Workspace is live: one infinite board for documents, sheets, slides, meetings, tasks and data.
>
> The idea is simple. Hands move space. Voice gives meaning. Ctrl+K runs everything.
>
> Underneath, data is stored as rules, not raw rows. In our own measured demo, a 3.19 MB sales table became 280 KB of lossless rules.
>
> Bring your own AI key. It stays in your browser.
>
> Free and MIT licensed. Try it: [link]

**X (short)**

> One infinite board. Pinch to move it. Say what you need. Export real Word, Excel and PowerPoint files. Your AI key stays in your browser. Free and open source: [link]

**X (data angle)**

> What if a spreadsheet stored the rules behind the numbers instead of every row? Omni Workspace does. Measured demo: 57,600 rows, 3.19 MB CSV, 280 KB of lossless rules. [link]

**Mastodon (developer angle)**

> Omni Workspace is an MIT-licensed infinite board in React and Node, with on-device hand tracking, voice commands and a rules-not-raw-data engine. Every test run and every fix is written up in the repo. [repo link]

**Video caption**

> No mouse. A pinch moves the window, two hands zoom, and one sentence books a weekly meeting. Then: export to Excel.

### 10.4 Press release draft

> **FOR RELEASE: [DATE]**
>
> **Omni Workspace launches: one infinite board run by hands, voice and keyboard, with data stored as rules**
>
> [CITY], [DATE]. Andrometocs today released Omni Workspace, a free, open-source infinite board for documents, sheets, slides, meetings, tasks, whiteboards, notes, charts and data. People control it with camera hand tracking that runs on their device, with their voice, or with touch, mouse and keyboard.
>
> Omni Workspace follows one rule for input: hands own space, voice owns meaning, and the Ctrl+K command palette runs everything. A pinch grabs a window and two hands stretch to zoom. A sentence such as "schedule a weekly standup every Monday at 9" books a recurring series.
>
> Underneath is a data engine built on the multi-omnidimensional formulas of Kumaran Kanniappan (Andrometocs). [Owner to confirm his title.] It stores data as rules plus exceptions rather than raw rows. In the project's published measurements (2026-12-22), a 57,600-row sales table of 3.19 MB became 280 KB of lossless rules, and statistics are computed from the rules directly.
>
> Omni Workspace exports real Word, Excel, PowerPoint and calendar files. AI features work with the user's own key for Claude, OpenAI, Grok or Gemini; keys stay in the browser and are never exported or saved to the cloud. A digital twin made from a photo (the photo itself is not kept) works through assigned tasks while the user is away and waits for approval.
>
> "[Quote from Kumaran Kanniappan to be supplied and approved by him.]"
>
> Omni Workspace runs in the browser and installs as a web app on Android, iPhone, iPad and desktop. Native Android and iPhone apps are built, and their store listings are in progress. An AR studio turns a photo into a 3D element that can be exported as a .glb file. Boards can be shared as a link or QR code that never expires, with nothing stored on a server.
>
> **Availability.** Free under the MIT licence. Live at https://spacetechbusiness.github.io/omniworkspace/. Source at github.com/spacetechbusiness/omniworkspace.
>
> **About Andrometocs.** [Boilerplate to be supplied by the owner.]
>
> **Press contact.** [Team contact address to be supplied. Do not use a personal email address.]

---

## 11. Brand guidelines

### 11.1 Visual language: an original starship bridge

- The look is an **original starship-bridge design**. Use its own elements: the launch bay, the **PUNCH IT** button and warp, the starfield, the glowing app orb, translucent panels, the dot-grid deck, lattice boxes and the hologram twin.
- Never use names, insignia, uniforms, ranks, ship names, catchphrases, fonts, sound cues or layouts from any film, TV or game franchise. Do not describe the style as "like" any franchise.
- Approved credit line: "An original starship-bridge design."

### 11.2 Themes and colours (from `apps/web/src/styles.css`)

| Theme | Background | Accent | Second accent |
|---|---|---|---|
| Universe (default) | #04060f | #5cc8ff | #ffb347 |
| Galaxy | #07030f | #c792ff | #ff7ac6 |
| Multiverse | #020a0c | #3ff0d0 | #ffd27f |
| Omniverse | #070502 | #ffd166 | #7fe7ff |
| Light | #eef2f8 | #1769e0 | #d97706 |

Use Universe for most marketing visuals. Use Light for print and for documents where contrast matters. Monospace type is used for readouts and data.

### 11.3 Vocabulary

| Use | Meaning |
|---|---|
| board, infinite board | The workspace |
| bridge | The whole interface, in light-hearted copy only |
| launch bay, PUNCH IT, warp | The start screen and launch |
| orb | The app sidebar control |
| lattice box | The window group that locks away |
| twin, digital twin | The avatar that works on tasks |
| rules, not raw data | The data engine idea |
| hands own space, voice owns meaning | The input split |

### 11.4 Tone

- Plain, calm and precise. Short sentences.
- Confident about what is built; clear about what is in progress.
- Show, then tell: lead with a gesture or a spoken sentence and what it does.
- Numbers only from published results, with the date.
- Playful touches (PUNCH IT, warp, cosmic themes) are welcome; the substance stays serious.
- No emojis in product copy. No hype words such as "revolutionary" or "the best".
- Never describe the comfort features as health, wellness or medical benefits. Say "adapts to you" or "comfortable over long sessions".

### 11.5 Claims checklist (before publishing)

| Check | Yes / No |
|---|---|
| Every number has a source and date from the project's results | |
| Store availability of the native mobile apps is marked as in progress until they are published | |
| Lifetime-link wording is accurate (anyone with the link opens their own copy; cloud links last only as long as the server keeps its data) | |
| No competitor product is named | |
| No health or medical claim | |
| No franchise reference | |
| Privacy wording is accurate (voice uses the browser's speech service; cloud save sends rules to the server) | |
| No personal email address | |

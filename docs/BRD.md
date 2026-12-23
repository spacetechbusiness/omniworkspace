# Omni Workspace: Business Requirements Document (BRD)

| Item | Value |
|---|---|
| Product | Omni Workspace |
| Owner | Kumaran Kanniappan (Andrometocs) |
| Repository | github.com/spacetechbusiness/omniworkspace |
| License | MIT |
| Document status | Draft for review |
| Document date | 2026-12-23 |
| Readers | Business stakeholders and sponsors |
| Related documents | PRD.md (product requirements), FRD.md / SRS.md (functional and system requirements), testing.md, test-results.md, quality-performance.md |

Every product fact in this document was checked against the repository's code and docs on the document date. Numbers that are targets or assumptions are labelled as such and must be confirmed by the owner.

---

## 1. Executive summary

Omni Workspace is an infinite board that holds documents, sheets, slides, meetings, tasks, whiteboards, sticky notes, a notepad, charts and data in one place. People control it with their hands (camera hand tracking that runs on the device), their voice, and touch, mouse or keyboard. The design rule is simple: **hands own space, voice owns meaning, and Ctrl/Cmd+K runs everything.**

Three things set the product apart in approach:

1. **Rules, not raw data.** A data engine built on the owner's multi-omnidimensional formulas stores data as rules plus exceptions. In the measured demo, a 57,600-row sales table of 3,191,170 bytes of CSV becomes 280,272 bytes of lossless rules (11.4 times smaller), and statistics are computed from the rules directly (quality-performance.md, measured 2026-12-22 19:45 UTC).
2. **Hands and voice as first-class input,** with hidden comfort features that adapt to the person over a long session.
3. **Privacy by design.** Bring-your-own-key AI (Claude, OpenAI, Grok, Gemini). Keys stay in the browser and are never exported or saved to the cloud. Hand tracking runs on the device.

The product is built and deployed today on Render (app plus API in one service), GitHub Pages and Netlify. It installs as a web app (PWA) on Android, iPhone, iPad and desktop. All test suites pass in the latest generated results (test-results.md, run of 2026-12-22 21:00 UTC): 100 of 100 unit tests, 130 of 130 functional end-to-end tests and 29 of 29 performance tests (3 skipped by design).

Two items that earlier drafts listed as in progress are now built in the working tree: the AR "photo to 3D element" studio (covered by unit and end-to-end tests), and native Android and iPhone apps (Capacitor), which a GitHub Actions workflow builds. The apps are not yet tested on real devices or submitted to the stores. Also new in the working tree: lifetime share links with QR codes, a camera finger snap, Templates, a Kaggle app, a stack view and voice clean-up commands. Published test results (test-results.md) do not include these yet.

This BRD asks sponsors to approve the business objectives, scope, success measures and hosting approach in sections 4 to 13.

---

## 2. Business problem and opportunity

### 2.1 Problem

| # | Problem | Who feels it |
|---|---|---|
| P1 | Office work is spread across many separate apps and tabs: documents, spreadsheets, slides, calendar, to-do lists, whiteboards. Context is lost when switching. | Knowledge workers, small teams |
| P2 | Input is limited to mouse and keyboard. People who present, work at a distance from the screen, or prefer speech and gesture have few practical options. | Presenters, people who want hands-free or low-touch work |
| P3 | Data tools store every raw row. Large tables are slow to move, share and summarise in a browser. | Analysts, operations staff |
| P4 | AI features often require sending data and keys through a vendor's servers, with keys stored remotely. | Privacy-conscious users and organisations |
| P5 | Routine tasks wait while the person is away from the desk. | Busy individuals |
| P6 | Long sessions of air or gesture input are tiring if the system does not adapt. | Anyone using gesture input |

### 2.2 Opportunity

- A single board where every work object lives side by side, with exports to the file formats people already use (.docx, .xlsx, .pptx, .ics).
- A clear input model (space by hand, meaning by voice, everything by keyboard) that is easy to learn.
- A data engine that makes large, structured data small and fast to query in the browser.
- A privacy-first AI model (BYOK, keys in the browser) that suits users who will not hand keys to a third party.
- A free, open (MIT) codebase that can run on free hosting tiers, which keeps the cost of trying it close to zero.

Market size has not been researched for this document. See section 9 (assumption A1).

---

## 3. Product summary (as built)

| Area | What exists in the repository today |
|---|---|
| Board | Infinite board, zoom 12% to 300%, windows minimise, maximise, full screen, snap to a 24-unit lattice, undo and redo. Below 30% zoom windows are drawn as tiles on one canvas so hundreds of windows stay smooth. |
| Apps | Docs, Sheets, Slides, Calendar, Tasks, Notepad, Whiteboard, Sticky notes, Chart, Analysis, Import, Lattice box, AI chat, AI Studio, Digital twin, AR studio, Templates, Kaggle, Assistant (19 app kinds in `apps/web/src/apps/registry.js`; AR studio, Templates and Kaggle are new). |
| Templates | 107 business-analysis, product, technical, discipline, industry and regional templates in 6 families, opened as Docs, Sheets, Slides or Whiteboard diagrams; flow diagrams designed with the user's own AI key (new). |
| Kaggle | Notebooks and scripts (.ipynb, .py) pushed to Kaggle to run, plus competitions, datasets, models and benchmarks, with the user's own Kaggle token (new). The workspace itself runs no Python. |
| AR studio | A photo becomes a closed 3D element: kept as depth rules, shown as a hologram, over the live camera or in the room (WebXR where supported), exported as `.glb` (new). |
| Office exports | Real .docx, .xlsx, .pptx and .ics files, written by the `office-writers` package. Word, Excel and PowerPoint were checked opening the files (testing.md, entry 10). Notepad exports .txt. |
| Calendar and tasks | Meetings by voice, recurring rules (daily, every weekday, weekly), free-slot finder on a 15-minute grid, clash detection, .ics export. Tasks with priority and due dates, .xlsx export. |
| Data engine | `@omni/multiomni`: rules plus exceptions, closed-form statistics, grouping, trend, forecast, correlation, virtual columns of up to 10^12 rows. |
| AI | BYOK for Claude, OpenAI, Grok and Gemini; an agent that uses workspace tools; custom MCP servers; custom AI components in AI Studio. |
| Digital twin | A holographic avatar made from a photo (only the hologram is kept). It works through assigned tasks while the person is away, in "approve" or "auto" mode. |
| Lattice boxes | Lock folds windows away; unlock by passcode or a finger key. |
| Themes | Four cosmic themes (universe, galaxy, multiverse, omniverse) plus light. Original starship-bridge design. |
| Input | Camera hands (MediaPipe, on-device, with 3D depth), always-on or hold-to-talk voice, finger snap (seen by the camera, or heard by the microphone), touch, mouse, keyboard, Ctrl/Cmd+K palette. Hand sensitivity Low / Medium / High (new). Camera and microphone switches on the launch screen and in the app. Voice clean-up commands (clear the board, close others, reset after a confirmation) and a stack view (new). |
| Hidden ergonomics | Comfort model, breath-paced launch ring, micro-break cue on the orb. Never shown as a wellness feature. |
| Editions | Server, Client, Lite (chosen at build time). |
| Workspace file | Whole workspace as one `.omniws` file; keys never included. |
| Sharing | Lifetime link with a QR code: the board travels inside the link (after `#`, never sent to a server), so it never expires and needs no storage (new). Cloud link (Server edition) to the latest cloud save; it lasts only as long as the Render disk keeps its data. Opening a link keeps the board that was there ("restore previous workspace"). Keys and tokens never travel. |
| Hosting | Render (one service: app and API), GitHub Pages, Netlify. Installable PWA. |
| Native apps | Android and iPhone apps (Capacitor 9.2.1, `apps/mobile`) with the full app inside and the Render API (new). `.github/workflows/mobile.yml` builds an Android debug APK (and a signed release APK and AAB when signing secrets are set), an unsigned iOS simulator build and a packed Xcode project. Installing on an iPhone needs the owner's Apple signing in Xcode. Not yet tested on real devices or submitted to the stores. |

---

## 4. Business objectives

SMART where possible. Targets marked "Target (to confirm)" are proposals, not commitments, and need owner sign-off.

| ID | Objective | Measure | Target | Time frame |
|---|---|---|---|---|
| OBJ-1 | Keep the product available to the public on three hosts | Render, GitHub Pages and Netlify deployments live and passing the Render smoke test (`scripts/smoke-render.mjs`) | All three live | Ongoing; review monthly |
| OBJ-2 | Keep quality gates green on every change | CI on every push and pull request: unit tests, builds of every edition and host, Render smoke test, functional end-to-end | 100% pass before release | Every release |
| OBJ-3 | Stay within published performance budgets | Budgets asserted in `e2e/perf.spec.js` (entry JS < 200 KB gzip; command latency < 250 ms × device CPU factor; hand engine < 8 ms × CPU factor per frame; DOM nodes < 15,000) | All budgets pass | Every release |
| OBJ-4 | Ship native app wrappers for Android and iPhone/iPad | Wrappers built, tested on device, submitted to stores | Built by CI (done); device tests and store submission: Target (to confirm): date ______ | ______ |
| OBJ-5 | Ship the AR "photo to 3D element" feature | Feature in the build, covered by tests | Done in the working tree (unit and end-to-end tests) | ______ |
| OBJ-6 | Grow adoption | Weekly active boards (needs an analytics method that respects the privacy constraints) | Target (to confirm): ______ | ______ |
| OBJ-7 | Keep cost of operation near zero during validation | Monthly hosting spend | Target (to confirm): free tiers only until ______ | Until OBJ-6 is validated |
| OBJ-8 | Make cloud saves durable before promoting cloud save to users | Paid Render disk attached, or other durable store | Target (to confirm): date ______ | Before marketing launch of cloud save |

---

## 5. Scope

### 5.1 In scope

- The infinite board and all 19 app kinds listed in section 3, and the stack view.
- Input by hands, voice, finger snap, touch, mouse and keyboard, with the channel split described in PRD.md.
- Real Office and calendar exports (.docx, .xlsx, .pptx, .ics) and the `.omniws` workspace file.
- The multi-omnidimensional data engine, in the browser and through the REST API.
- BYOK AI (Claude, OpenAI, Grok, Gemini), the agent, MCP servers, custom AI components.
- The digital twin (photo to hologram avatar, task worker).
- Lattice boxes, themes, hidden ergonomics.
- Three editions (Server, Client, Lite) and three hosts (Render, GitHub Pages, Netlify).
- Installable PWA on Android, iPhone, iPad and desktop.
- AR "photo to 3D element"; Android and iPhone/iPad apps (Capacitor), built by CI. Store submission remains open (OBJ-4).
- Lifetime share links with QR codes, and cloud share links (Server edition).
- Templates library and the Kaggle app.

### 5.2 Out of scope (this release)

- Real-time multi-user co-editing. Cloud save uses versioned documents with conflict detection (HTTP 409), not live collaboration.
- User accounts, sign-in and billing. Cloud workspaces are protected by a per-workspace token.
- A hosted AI service paid for by the product. Users bring their own keys.
- Storing raw photos, raw camera frames or raw audio.
- Medical, health or wellness features or claims.
- Any Python component (see constraint C1).
- Server-side storage of AI keys or MCP tokens.

---

## 6. Stakeholders

| Stakeholder | Role | Interest |
|---|---|---|
| Kumaran Kanniappan (Andrometocs) | Owner, sponsor, author of the multi-omnidimensional formulas | Vision, approval, IP of the formulas |
| Product management | Owns PRD.md and the roadmap | Scope, priorities |
| Engineering | Builds and tests the web app, API and packages | Feasibility, quality gates |
| Design | Starship-bridge visual language, input model | Consistency, accessibility |
| Marketing | Positioning and launch (see marketing.md) | Clear, honest messaging |
| End users | Individuals and small teams using the board | Productivity, privacy, comfort |
| Hosting providers (Render, GitHub Pages, Netlify) | Run the deployments | Terms of service, plan limits |
| AI providers (Anthropic, OpenAI, xAI, Google) | Serve AI calls made with the user's own key (no partnership implied) | API terms |
| Open-source contributors | Possible contributors under MIT | Clear contribution path |

---

## 7. Business requirements

Each business requirement (BR) is traced to product requirements in PRD.md (PR-<AREA>-nn) and, through those, to FRD.md / SRS.md.

| ID | Business requirement | Rationale | Traces to (PRD) |
|---|---|---|---|
| BR-01 | Provide one infinite board where documents, sheets, slides, meetings, tasks, whiteboards, sticky notes, notes, charts and data live side by side. | Reduce app switching (P1). | PR-BOARD |
| BR-02 | Let people control the board by hands, voice, touch, mouse and keyboard, with a clear split: hands own space, voice owns meaning, the keyboard palette runs everything. | New input options with a simple mental model (P2). | PR-INPUT, PR-HANDS, PR-VOICE |
| BR-03 | Export work to files people already use: .docx, .xlsx, .pptx and .ics, which open in Microsoft Office and calendar apps. | Interoperability; no lock-in. | PR-OFFICE, PR-CAL |
| BR-04 | Provide a calendar with recurring rules, free-slot finding and clash detection, and a task list. | Planning in the same place as the work. | PR-CAL |
| BR-05 | Store and query data as rules plus exceptions, so structured data is smaller and statistics are fast, without losing data. | Speed and size in the browser (P3). | PR-DATA |
| BR-06 | Offer AI with the user's own key for Claude, OpenAI, Grok and Gemini; keys stay in the browser and are never exported or saved to the cloud. | Privacy and cost control (P4). | PR-AI, PR-PRIV |
| BR-07 | Offer a digital twin that works through assigned tasks while the person is away, with an approval mode. | Progress while away (P5). | PR-TWIN |
| BR-08 | Provide a way to lock groups of windows away (lattice boxes) with a passcode or finger key. | Tidy and protect parts of the board. | PR-BOARD |
| BR-09 | Keep gesture input comfortable over long sessions through hidden adaptations; never present them as wellness or health features. | Comfort without health claims (P6). | PR-HANDS, PR-A11Y |
| BR-10 | Ship three editions from one codebase: Server (cloud save, share links, relays), Client (static, browser only) and Lite (essentials). | Fit different hosting and device needs. | PR-EDITION |
| BR-11 | Run on free hosting tiers: Render (app and API), GitHub Pages and Netlify. | Low cost during validation. | PR-SYNC, PR-EDITION |
| BR-12 | Install on Android, iPhone, iPad and desktop as a web app, and as native Android and iPhone apps (built; store release to follow). | Reach phones and tablets. | PR-MOBILE |
| BR-13 | Meet published performance budgets on desktop, Android phone, iPhone and iPad engines. | A board with hundreds of windows must stay usable. | PR-PERF |
| BR-14 | Use the camera and microphone only while the person has switched them on; process hand tracking on the device; never keep the twin's source photo. | Trust (P4). | PR-PRIV |
| BR-15 | Save a whole workspace as one portable `.omniws` file and restore it into a fresh board. | Portability without a server. | PR-SYNC |
| BR-16 | Support connecting custom MCP servers and building custom AI components. | Extensibility. | PR-AI |
| BR-17 | Deliver an AR "photo to 3D element" feature (built). | Extend the board into AR. | PR-AR |
| BR-18 | Keep the visual identity original (starship-bridge), with no reference to any film or TV franchise. | Brand and legal safety. | PR-BOARD (UX), marketing.md |
| BR-19 | Keep every release behind automated unit, functional end-to-end and performance end-to-end tests across desktop, Android phone, iPhone and iPad engines. | Quality. | PR-PERF, SRS.md |
| BR-20 | Let anyone share a board by a link or QR code that never expires and needs no server storage, without sending keys, tokens or settings. | Sharing that costs nothing to host and survives the free disk (C5). | PR-SYNC |
| BR-21 | Provide ready-made business, product and technical templates, and a Kaggle workspace, inside the board. | Faster starts on common deliverables and data-science work. | PR-OFFICE, PR-DATA |

---

## 8. Success metrics and KPIs

### 8.1 Quality and performance KPIs (measured today)

Sources: test-results.md (generated from the run of 2026-12-22 21:00 UTC) and quality-performance.md (measured 2026-12-22 19:45 UTC). Device projects are Playwright emulations: Desktop Chrome, Pixel 7 with the CPU slowed 4×, iPhone 15 and iPad Pro 11 in WebKit.

| KPI | Budget or target | Latest measured |
|---|---|---|
| Unit tests pass rate | 100% | 100 of 100 (5 packages) |
| Functional end-to-end pass rate | 100% | 130 of 130 (web, lite, Android phone, iPhone, iPad) |
| Performance end-to-end pass rate | 100% | 29 of 29 (3 skipped by design) |
| Entry JS size (gzip) | < 200 KB | 140.3 KB server, 137.6 KB client, 140.3 KB lite |
| Worst command latency | < 250 ms × CPU factor | 31.9 ms desktop; 162 ms Android phone (4× CPU) |
| Hand engine cost per camera frame | < 8 ms × CPU factor (frame = 33 ms) | 0.04 ms desktop; 2.47 ms Android phone |
| DOM nodes in a busy session | < 15,000 | 723 desktop |
| Data demo compression (lossless) | Report | 3,191,170 bytes CSV to 280,272 bytes of rules (11.4×) |
| 500 windows, fit-all swipe (desktop) | Floor 24 fps | 55.5 fps |

The iPhone and iPad frame rates in quality-performance.md are regression checks in a software-rendered engine, not real device frame rates. See section 11, risk R6.

### 8.2 Business KPIs (targets to confirm)

No usage data is collected today, and none is reported here. Any analytics must respect constraint C2.

| KPI | Definition | Target |
|---|---|---|
| Weekly active boards | Boards opened at least once in a week | Target (to confirm): ______ |
| Cloud saves per week | Successful `POST`/`PUT /api/workspaces` | Target (to confirm): ______ |
| Share links opened | Opens of `?ws=` cloud links. Lifetime links (`#w=`) are never sent to a server, so they cannot be counted server-side. | Target (to confirm): ______ |
| Office exports per active board | .docx/.xlsx/.pptx/.ics downloads | Target (to confirm): ______ |
| Users who switch on hands or voice | Share of sessions with camera or microphone on | Target (to confirm): ______ |
| Native app installs | Store installs after wrappers ship | Target (to confirm): ______ |
| Repository engagement | Stars, forks, issues on GitHub | Target (to confirm): ______ |

---

## 9. Assumptions

| ID | Assumption | To validate by |
|---|---|---|
| A1 | There is demand for a gesture-and-voice board with Office exports. Market size is not yet researched: ______ (placeholder). | Owner / marketing research |
| A2 | Users are willing to bring their own AI keys. | User interviews |
| A3 | Free hosting tiers are enough during validation. | Monitor Render limits and sleep behaviour |
| A4 | Browsers keep supporting the APIs used: Web Speech API for voice, `getUserMedia` for the camera, service workers for install. | Browser release tracking |
| A5 | MediaPipe hand tracking runs fast enough on mid-range phones. Emulated results are good (2.47 ms per frame on the 4×-slowed phone), but no real-device run is recorded. | Manual device tests |
| A6 | Native shells (Android WebView, iOS WKWebView) behave like the tested Chromium and WebKit engines, and the device speech recognizer works in the apps. | Device tests of the CI-built apps |
| A7 | The multi-omnidimensional formulas remain the owner's to license under MIT within this repository. | Owner confirmation |

---

## 10. Constraints

| ID | Constraint |
|---|---|
| C1 | **No Python.** The whole stack is JavaScript: React 19 and Vite (web), Express 5 on Node 20+ (API), and JavaScript packages. |
| C2 | **On-device privacy.** Hand tracking runs in the browser. The camera and microphone are used only while switched on. Camera frames and snap audio stay on the device. The twin's photo is never stored or uploaded; only the hologram is kept, locally. |
| C3 | **BYOK.** AI runs only with the user's own key. Keys, MCP tokens and the Kaggle token stay in the browser and are never in `.omniws` exports, cloud saves or share links (asserted in tests). |
| C4 | **HTTPS required** for camera and microphone; all three hosts provide it. |
| C5 | **Free-tier hosting** limits: Render's free disk is temporary and the service sleeps after 15 idle minutes. |
| C6 | **Original visual identity.** The starship-bridge look must not copy or reference any film or TV franchise. |
| C7 | **No health claims.** Ergonomic features are hidden comfort features only. |
| C8 | **Open source, MIT.** Copyright 2026 Kumaran Kanniappan (Andrometocs). |
| C9 | **Browser speech.** Voice uses the browser's speech recognition service, or the phone's own recognizer in the native apps. Depending on the browser or phone, audio may be processed by its vendor. The command parser itself is rule-based and offline. |

---

## 11. Dependencies

| Dependency | Used for | Notes |
|---|---|---|
| Render (free plan, Oregon) | App and API in one web service; cloud save, share links, AI and MCP relays | `render.yaml` Blueprint; health check `/api/health` |
| GitHub Pages | Static hosting of the full app | Deployed by `.github/workflows/pages.yml` on every push to `main` |
| Netlify | Static hosting of the full app | `netlify.toml`; publishes `apps/web/dist-netlify` |
| GitHub Actions | CI, Pages deploys and native app builds | `.github/workflows/ci.yml`, `pages.yml`, `mobile.yml` (Android on Ubuntu with Java 21; iOS on macOS) |
| MediaPipe Tasks Vision | Hand landmarks | WASM and model files are fetched from public CDNs (jsDelivr and Google storage) at run time; frames are processed on the device |
| Web Speech API | Voice | Browser-provided |
| AI providers: Anthropic, OpenAI, xAI, Google | AI calls with the user's key | Direct from the browser, or through the Render relay in the Server edition |
| Node 20+ (22 recommended), npm workspaces | Build and API | |
| Playwright 1.66.1 | End-to-end and performance tests | Chromium and WebKit |
| Capacitor 9.2.1 and `@capacitor-community/speech-recognition` 9 | Native Android and iOS apps; the device speech recognizer | `apps/mobile`; native projects are generated in CI, not committed |
| Kaggle API (api.kaggle.com/v1) | Kaggle app | With the user's own token; browsers go through the Server edition's relay `/api/kaggle/relay` |
| uqr (MIT) | QR codes in the share dialog | Zero-dependency encoder, runs in the browser |

---

## 12. Risks and mitigations

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Cloud saves lost on Render redeploy or restart (temporary free disk). | High | High | Tell users clearly; keep local save, `.omniws` export and lifetime share links (no server storage) as the safe copies; attach a paid disk (`render.yaml` has the commented `disk` block, 1 GB) before promoting cloud save. |
| R2 | First visit after 15 idle minutes waits up to a minute (Render sleep). | High | Medium | The app pings the API when it opens; local work never waits on the API; consider a paid plan. |
| R3 | Browser speech support varies; some browsers have none. | Medium | Medium | Keyboard palette runs every command; the microphone switch shows "speech not supported" when absent. |
| R4 | Users expect "private" to mean voice audio never leaves the device. | Medium | High | State plainly that speech recognition is a browser service (C9); "on-device" is claimed for hand tracking only. |
| R5 | Gesture fatigue or false presses. | Medium | Medium | Hidden comfort model, adaptive dwell, longer hold on destructive controls, hand sensitivity Low / Medium / High. |
| R6 | Emulated tests miss real-device issues (GPU, thermal, live camera and microphone). | Medium | Medium | Documented in testing.md; schedule manual device checks; add on-device runs of the CI-built native apps. |
| R7 | AI provider API changes break adapters. | Medium | Medium | Adapters are unit tested with fake transports; real keys needed for a live check. |
| R8 | Relay misuse (SSRF, header leakage). | Low | High | MCP relay allows only public HTTPS, refuses private ranges and credentials in URLs; AI relay uses fixed provider hosts and allowlisted headers; `RELAY_ENABLED=false` turns relays off; rate limit 240 requests per minute per IP by default. |
| R9 | Native apps fail on real devices or in store review (permissions, speech recognizer, signing). | Medium | Medium | Apps and AR are built; CI builds the apps on every change; permissions and usage texts are added by `scripts/mobile-native.mjs`; device tests before store submission; the PWA covers phones and tablets meanwhile. |
| R13 | A lifetime link holds a copy of the board that cannot be revoked once sent. | Medium | Medium | The share dialog says anyone with the link opens their own copy; secrets, settings, AI components and the twin never travel; use a cloud link when a board must change after sharing. |
| R10 | Visual style mistaken for a franchise. | Low | High | Original design; footer states "An original starship-bridge design"; marketing guidelines forbid franchise references. |
| R11 | Noisy data compresses less than structured data. | High | Low | Be honest in messaging (the demo's noisy temperature column is the largest part of its rules); `/api/guarantees` publishes where normal structures win. |
| R12 | CDN outage stops hand tracking loading. | Low | Medium | Consider self-hosting the MediaPipe WASM and model files. |

---

## 13. Cost and hosting considerations

| Item | Current state | Cost today | Notes |
|---|---|---|---|
| Render web service | Free plan, Oregon, one service for app and API | Free tier | Sleeps after 15 idle minutes; first visit up to a minute |
| Render storage | `DATA_DIR=./data` on a temporary disk | Free tier | Cleared on each deploy or restart. A paid plan with a 1 GB disk (block commented in `render.yaml`) gives lasting saves. Cost: ______ (to confirm against Render pricing) |
| GitHub Pages | Static app, built by Actions | Free tier for public repositories | |
| Netlify | Static app | Free tier | Custom domains must be added to the API's `CORS_ORIGIN` |
| AI usage | Paid by each user with their own key | None to the product | |
| Domain names | Default host addresses used | None | Custom domain: ______ (optional) |
| Apple and Google developer accounts | Needed to sign the native apps and submit them to the stores | ______ (to confirm) | Apps are built by CI; signing and submission wait on these accounts |

API controls that limit cost and abuse: rate limit (`RATE_LIMIT`, default 240 requests per minute per IP), workspace size cap (4 MB of rules), JSON body limit (12 MB), relays can be turned off (`RELAY_ENABLED=false`), CORS origins set by `CORS_ORIGIN`.

---

## 14. Approval and sign-off

| Role | Name | Decision (approve / approve with changes / reject) | Signature | Date |
|---|---|---|---|---|
| Owner and sponsor | | | | |
| Product lead | | | | |
| Engineering lead | | | | |
| Design lead | | | | |
| Marketing lead | | | | |
| Privacy / legal reviewer | | | | |

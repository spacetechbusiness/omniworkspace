# Omni Workspace

An infinite board for documents, sheets, slides, meetings, tasks, whiteboards and data, driven by **hands, voice and touch**. Underneath is a multi-omnidimensional data engine that **stores rules, not raw data**: a 3.2 MB CSV becomes about 280 KB of lossless rules, and statistics are computed from the rules directly.

- **Hands own space, voice owns meaning, Ctrl/⌘+K runs everything.** Camera hand tracking (MediaPipe, with 3D depth) moves, zooms, stretches and grabs; speech schedules, writes, asks and exports. Hold Space (or 🎙) to talk, or press **∞** (or say "always listen") to keep voice on hands-free; the choice is remembered on the device.
- **Minimal by default, packs when you need them.** The core is a notepad, sticky notes, tasks and a calendar. Everything else comes in packs you switch on from the apps menu, by voice ("add office pack") or by opening an app: **Office**, **AI**, **AR**, **Assist** and **Virtual**. A pack that is off is never downloaded. See [docs/purpose.md](docs/purpose.md).
- **Voice to action:** one long sentence ("tomorrow I have a meeting with Priya at 3 about the budget, and I need to send the slides to John, also note that the vendor called") becomes a meeting, a task and a note, logged in a "Voice actions" notepad. "Undo that" takes the whole batch back.
- **Meetings by voice, reviewed before booking.** The calendar opens with the exact day, time and time zone ("3 pm IST", "9 am Pacific", "London time", "UTC+5:30") and the words heard. You approve by voice, with a thumbs up or a tap, edit it, or discard it.
- **NAHM / NAHAI** ([docs/NAHM-NAHAI.md](docs/NAHM-NAHAI.md)): a small neural intent model, the app's context and a working memory read the sentences the exact rules miss. Follow-ups work too: "make it 4 pm", "do that again". When Omni is not sure, it shows the **3 likeliest readings** to tap or pick by voice ("the second one"), or you say it another way. After 3 misses it asks for short, simple English phrases and shows how they sound. A guess never deletes or rejects anything.
- **More hand signs:**
  - three fingers opens Tasks; the little finger, the Calendar; two fingers, a sticky note; index + little finger, the Notepad;
  - thumbs up approves; thumbs down undoes; the "call" sign listens once;
  - swipes move focus, arrange and minimise; a clap switches voice-to-action on and off.
- **Smooth hand cursor:** the camera sees about 30 frames a second while the screen paints 60–120, so the hand cursor and a carried window glide between camera frames at the display's frame rate instead of jumping. They never overshoot and land exactly where the hand lets go.
- **Security features removed for now:** LifePass, the one-person lock and owner-only input were taken out, to be reconsidered later. They remain in git history (commit e2a9847 and earlier).
- **Learn, tour and mind gym:** a first-launch tour, a lesson for every feature, a gesture guide, and a mind gym. The mind gym has memory, mirror and calm rounds with hand signs, and asks how sure you are (metacognition). No medical claims; see [docs/wellness-neuroscience.md](docs/wellness-neuroscience.md).
- **Holo companion** (AR pack): a small AR element that flies to the window it is working on and speaks results in the device's voice.
- **Virtual omni lattice** (Virtual pack): live feeds stored only where values landed, checked against plain adding.
- **Office-style apps** with real **.docx / .xlsx / .pptx** export (they open in Microsoft Word, Excel and PowerPoint), plus a calendar scheduler (.ics), tasks, whiteboard, sticky notes and a notepad.
- **Windows** minimise, maximise and open full screen; the board zooms from 12% to 300%; hundreds of windows stay smooth.
- **AI, bring your own key:** Claude, OpenAI, Grok or Gemini, an agent that uses the workspace's tools, custom MCP servers and custom AI components. Keys stay in the browser; they are never exported or saved to the cloud.
- **Digital twin:** a holographic avatar from a photo (only the hologram is kept). It works through assigned tasks while you are away, and waits for your approval or finishes on its own.
- **Whole-workspace files** (`.omniws`), **lattice boxes** that lock windows away, and 13 universe themes: universe, galaxy, multiverse, omniverse, nebula, aurora, black hole, pulsar, deep field, solar, cosmic web, comet and light. Sci-fi effects are kept light, and switch off for reduced motion. The look is an original starship-bridge design, not affiliated with any film or TV franchise.
- **Share with a QR code.** Say "share" for a **lifetime link**: the board travels inside the link, so it never expires and is never stored on a server. The dialog shows the link's QR code, with copy, the phone's share sheet and a QR picture to download. In the server edition a **cloud link** (the latest save) is the other tab. Opening a link keeps your own board; "restore previous workspace" brings it back.
- **Finger snap** opens and closes the apps sidebar. The **camera** sees a snap whenever hands are on, with no microphone needed: thumb on the middle finger, then a quick flick. The **microphone** can hear snaps too (✧).
- **Hand sensitivity** Low / Medium / High, and camera and microphone switches from the launch screen onward.
- **AR studio:** a 2D photo becomes a closed 3D element (depth stored as rules) to turn by hand, place in your room (camera AR, WebXR) or export as `.glb`.
- **Templates:** 107 business-analyst and product templates (BABOK, product, tech, discipline, industry, region) plus AI-designed flow diagrams (Claude or OpenAI).
- **Omnistack multimodal API:** one REST endpoint (`POST /api/omnistack`) takes text with images, audio, video and PDFs and returns one answer, the text found inside pictures and video frames, and what was said. Callers bring their own AI key (Claude, OpenAI, Gemini or Grok); the omnistack model card on Kaggle, loaded with the caller's Kaggle key, sets its instructions. Keys can go into a short-lived encrypted vault. See [Omnistack API](#omnistack-multimodal-api).
- **Kaggle:** notebooks and `.py` scripts (download or push and run), competitions and submissions, datasets, models and benchmarks, through the Kaggle API.
- **Stack view:** every app full width in one vertical column, grouped by category, with a lean top bar.
- **Voice clean-up:** "clear everything", "close others", "reset" (then "confirm reset").
- **Android and iPhone apps** (Capacitor) and an **installable web app** on Android, iPhone, iPad and desktop (manifest + service worker), with touch pinch and pan.

## Editions

| Edition | Hosting | What it adds |
|---|---|---|
| **Server** | Render, GitHub Pages and Netlify (all using the Render API) | cloud save and share links, server-side encoding, AI and MCP relays |
| **Client** | any static host | everything in the browser; AI calls go straight to the provider with your key |
| **Lite** | any static host | the core board, apps, camera hands and the twin; fewer apps and themes |

The edition is chosen at build time with `VITE_EDITION=server|client|lite`.

## Repository

```
packages/multiomni       rules engine: encode, query, virtual 10^12-row tables (no dependencies)
packages/hands-voice     gestures, 3D depth, ergonomics, voice parser, finger-snap detector
packages/office-writers  .docx / .xlsx / .pptx / .ics writers on a small zip writer
apps/api                 Express 5 REST API (Render), including the Omnistack multimodal endpoint
apps/web                 React 19 + Vite web app (Netlify / Render / GitHub Pages)
apps/mobile              Android and iPhone apps: the web app in a Capacitor shell (not an npm workspace)
e2e                      Playwright end-to-end and performance tests
docs                     purpose, architecture, design (HLD/LLD), benchmarks, NAHM, testing, evidence
```

Inside `apps/web/src/packs/`: `core` (notepad, sticky, tasks, calendar), `omni_office_pack`, `omni_ai_pack`, `omni_ar_pack`, `omni_assist_pack` and `omni_virtual_pack`. Each has a `pack.js` manifest with lazy app loaders.

### Documents

All of these are also a website, with search and pictures: **https://spacetechbusiness.github.io/omniworkspace-docs/** (built by `npm run build:docs`; the repository [omniworkspace-docs](https://github.com/spacetechbusiness/omniworkspace-docs) publishes it from these files, within 3 hours of a change or at once with "Run workflow").

| Document | What it covers |
|---|---|
| [docs/how-to-use.md](docs/how-to-use.md) | step by step, with screenshots from a laptop and a phone |
| [docs/omnistack.md](docs/omnistack.md) | connecting Omnistack (your Kaggle model), tiers, the REST API, troubleshooting |
| [docs/devices-and-glasses.md](docs/devices-and-glasses.md) | how the app works on each device: laptops, Android, iPhone, iPad, the phone apps, Meta and other glasses, headsets |
| [docs/agents-connectors.md](docs/agents-connectors.md) | the AI agents, web search, and MCP / UTCP connectors with your approval |
| [docs/sign-talk.md](docs/sign-talk.md) / [docs/sign-talk-spec.md](docs/sign-talk-spec.md) | hand signs as messages and actions: how to use it, and the specification |
| [docs/features.md](docs/features.md) | every feature, down to the small details: phrases, gestures, buttons, limits, per edition and pack (kept up to date with each change) |
| [docs/purpose.md](docs/purpose.md) | why the product, each app and each feature exist, and their context |
| [docs/architecture.md](docs/architecture.md) | block, component, class, sequence and deployment diagrams |
| [docs/design-hld.md](docs/design-hld.md) / [docs/design-lld.md](docs/design-lld.md) | high-level and low-level design |
| [docs/benchmarks.md](docs/benchmarks.md) | every measured benchmark, the breakthroughs (before → after, how), complexity and limits |
| [docs/NAHM-NAHAI.md](docs/NAHM-NAHAI.md) | the hand and voice context engine, and its scientific grounding |
| [docs/BRD.md](docs/BRD.md), [docs/PRD.md](docs/PRD.md), [docs/FRD.md](docs/FRD.md), [docs/SRS.md](docs/SRS.md), [docs/specification.md](docs/specification.md) | requirements and specification |
| [docs/testing.md](docs/testing.md), [docs/test-results.md](docs/test-results.md), `docs/test-evidence-*.md` | how it is tested, results, and timestamped evidence with the optimization log |

## Run locally

Requires Node 20+ (22 recommended, see `.nvmrc`).

```bash
npm install
npm run dev:api          # API on http://localhost:8787
npm run dev              # web app on http://localhost:5173 (server edition)
```

Set the API address in the app's menu, or build with `VITE_API_URL=http://localhost:8787`.

## Deploy

All three hosts run the full app (server edition). Render runs the app and the API together; GitHub Pages and Netlify use that Render API for cloud save, share links and the AI/MCP relays.

| Host | Address | Build |
|---|---|---|
| Render | <https://omniworkspace-f04j.onrender.com> | `npm run build:render`: the API serves the app at `/` and the API at `/api` |
| GitHub Pages | <https://spacetechbusiness.github.io/omniworkspace/> | `npm run build:pages` |
| Netlify | your Netlify site | `npm run build:netlify` |

`scripts/build-web.mjs` holds each host's settings. `OMNI_API_URL` points Pages and Netlify at a different Render API.

### Render (full app + API, one service)

For an existing Web Service, open **Settings → Build & Deploy** and set:

| Setting | Value |
|---|---|
| Build Command | `npm ci --include=dev && npm run build:render` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Then choose **Manual Deploy → Clear build cache & deploy**. For a new service, **New → Blueprint** with this repository applies `render.yaml`, which has the same settings.

`--include=dev` is needed because the web build uses Vite (a dev dependency), which npm skips when `NODE_ENV=production`. Run `node scripts/smoke-render.mjs https://omniworkspace-f04j.onrender.com` to check a deployment.

API settings (environment variables):

- `CORS_ORIGIN`: other sites that may call the API, comma-separated. Wildcards cover one subdomain level, e.g. `https://spacetechbusiness.github.io,https://*.netlify.app,https://localhost,capacitor://localhost` (the last two are the Android and iPhone apps). If unset, any site may call it.
- `RATE_LIMIT`: requests per minute per IP, default 240.
- `RELAY_ENABLED`: `false` turns off the AI/MCP relays.
- `DATA_DIR`: where workspaces are stored.
- `OMNISTACK_ENABLED`: `false` turns off `/api/omnistack`. `OMNISTACK_RATE_LIMIT` (default 30 a minute per IP), `OMNISTACK_MAX_FILE_MB` (default 40), `OMNISTACK_MAX_TOTAL_MB` (all files of a request, default 64), `OMNISTACK_KAGGLE_MODEL` (default `kumarandatascientist/omnistack/other/v1`), and `OMNISTACK_CLAUDE_MODEL` / `_OPENAI_MODEL` / `_GEMINI_MODEL` / `_GROK_MODEL` / `_TRANSCRIBE_MODEL` for the default models. `FFMPEG_PATH` uses your own ffmpeg instead of the bundled one.

On the free plan:

- The disk is temporary, so cloud saves (and so cloud links) are cleared on redeploy. Attach a disk on a paid plan for lasting saves (see `render.yaml`). Lifetime links do not depend on the server at all.
- The service sleeps after 15 idle minutes, and the first visit then takes up to a minute. The app pings the API when it opens, so it is usually awake by the first save.

### Netlify

`netlify.toml` builds from the repository root (so the workspace packages install) with `npm run build:netlify` and publishes `apps/web/dist-netlify`. Connect the repository in Netlify; no settings are needed. If you use a custom domain, add it to the API's `CORS_ORIGIN` (when that is set).

### GitHub Pages

`.github/workflows/pages.yml` runs `npm run build:pages` and deploys on every push to `main`. In the repository settings, Pages → Source must be **GitHub Actions**.

Camera and microphone need HTTPS, which all three hosts provide.

### Android and iPhone apps

`apps/mobile` wraps the full app (server edition, Render API) in [Capacitor](https://capacitorjs.com). Inside the apps, voice uses the phone's own speech recognizer (`@capacitor-community/speech-recognition`), because app web views have no Web Speech API. The camera and microphone ask for permission on first use. Share links point at the GitHub Pages site, so anyone can open them.

`.github/workflows/mobile.yml` builds both apps on every push that touches the app, and on demand (**Actions → Mobile apps → Run workflow**). Download from the run's artifacts:

| Artifact | What it is |
|---|---|
| `omni-workspace-android` | `app-debug.apk`: install on any Android phone (allow "install unknown apps"). With the signing secrets set, also a signed release `.apk` and an `.aab` for Google Play. |
| `omni-workspace-ios` | the Xcode project: open `ios/App/App.xcodeproj`, choose your Apple team, run it on an iPhone or archive it for TestFlight and the App Store. |
| `omni-workspace-ios-sim` | an unsigned simulator build (`App.app`) for the iOS Simulator. |

Android release signing uses four repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Installing on an iPhone always needs an Apple developer account, so that signing happens in Xcode.

To build on your own machine (Android Studio with JDK 21, or Xcode on a Mac):

```bash
npm run build:mobile                 # the web app -> apps/web/dist-mobile
cd apps/mobile && npm install
npm run add:android                  # or: npm run add:ios (macOS)
npx capacitor-assets generate        # icons and splash screens from apps/mobile/assets
npx cap sync
npm run apk                          # or open the project: npm run open:android / open:ios
```

`scripts/mobile-native.mjs` adds the camera, microphone and speech permissions to the generated projects, and `scripts/mobile-icons.mjs` redraws the icon sources from `apps/web/public/icon.svg`.

## Omnistack multimodal API

`POST /api/omnistack` on the API (for example `https://omniworkspace-f04j.onrender.com/api/omnistack`). Send text plus up to 8 files (40 MB each, 64 MB together) as `multipart/form-data`, or as JSON with `files: [{name, mime, data: base64}]`.

| Input | How it is read |
|---|---|
| text, `.txt` / `.md` / `.csv` / `.json` files | as text |
| pictures (PNG, JPEG, GIF, WebP; HEIC, TIFF, BMP and very large pictures are converted to JPEG first) | by the model's vision, which also reads the text inside them |
| PDFs | as documents (Claude, OpenAI, Gemini) |
| audio | turned into a transcript (OpenAI Whisper or Gemini, with your key); Gemini also hears it directly |
| video | evenly spaced frames with their time in seconds (text in the frames is read too), plus a transcript of the sound; Gemini also watches it directly |

The file type is taken from the file's bytes, not only from its name. Video and conversions use ffmpeg from the `ffmpeg-static` package, so there is no Python and nothing to install on Render. (`ffmpeg-static` downloads a GPL-licensed ffmpeg build at install time.)

Fields: `text` (the request), `provider` (`claude`, `openai`, `gemini` or `grok`; by default the first key you sent), `model`, `effort` (Claude: `low` to `max`, default `medium`), `frames` (per video, at most 12), `language` (for speech-to-text), `transcript` (if you already have one) and `kaggle_model` (another Kaggle model's card).

Keys are your own, used only for that request, never stored on disk, logged or echoed back. Send them as headers:

- `x-claude-key`, `x-openai-key`, `x-gemini-key`, `x-grok-key` (or `x-ai-provider` + `x-ai-key`);
- `x-kaggle-token` (or `x-kaggle-username` + `x-kaggle-key` from `kaggle.json`), which loads the omnistack model card from Kaggle: its description, overview and usage become the assistant's instructions;
- or put them in the **vault** once and send only `x-omni-vault`.

The vault: `POST /api/omnistack/vault` with `{"keys": {"claude": "..."}, "kaggle": {"token": "..."}, "ttlSec": 3600}` returns a token. Each entry is encrypted (AES-256-GCM) under a random key that exists only inside your token, so the server cannot read stored keys without it. Entries are kept in memory only, expire after 1 hour by default (24 hours at most) and disappear on restart. `GET` shows what a vault holds (masked) and `DELETE` wipes it at once.

```bash
API=https://omniworkspace-f04j.onrender.com/api/omnistack
VAULT=$(curl -s $API/vault -H 'content-type: application/json' \
  -d '{"keys":{"claude":"sk-ant-...","openai":"sk-..."},"kaggle":{"token":"KGAT_..."}}' | node -p 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s $API -H "x-omni-vault: $VAULT" \
  -F text='What does the sign say, and what is said in the clip?' \
  -F files=@sign.jpg -F files=@clip.mp4 -F files=@voice.m4a
```

The answer:

```json
{
  "provider": "claude", "model": "claude-opus-5-5",
  "omnistack": { "ref": "kumarandatascientist/omnistack/other/v1", "loaded": true, "title": "...", "files": [] },
  "answer": "...",
  "text_in_media": [{ "source": "image 1 (sign.jpg)", "text": "OPEN 9-5" }, { "source": "video 1 (clip.mp4) @ 4s", "text": "EXIT" }],
  "transcripts": [{ "source": "audio 1 (voice.m4a)", "text": "...", "by": "openai" }],
  "summary": "...", "modalities": ["text", "image", "video", "audio"],
  "inputs": [{ "source": "video 1 (clip.mp4)", "via": "frames", "frames": 12, "seconds": 31.2, "sound": "transcript (openai)" }],
  "usage": {}
}
```

Kaggle stores the omnistack model; the answering is done by your AI provider. Without a Kaggle key, or if Kaggle refuses, the request is still answered and `omnistack.note` says why the card was not loaded. With Claude, audio needs an OpenAI or Gemini key for the transcript. `GET /api/omnistack` lists the providers, what each reads directly, the limits and whether ffmpeg is available.

## Test

```bash
npx playwright install chromium webkit
npm test              # unit tests (138)
npm run test:e2e      # functional end-to-end: web, lite, Android phone, iPhone, iPad (242)
npm run test:perf     # performance end-to-end: web, Android phone, iPhone, iPad
npm run test:report   # regenerates docs/test-results.md and docs/quality-performance.md
```

- [docs/testing.md](docs/testing.md): how the tests were built, and every failure with its fix and rerun.
- [docs/test-results.md](docs/test-results.md): every test on every device.
- [docs/quality-performance.md](docs/quality-performance.md): performance per device, budgets and limits.

On every push and pull request, CI (`.github/workflows/ci.yml`):

- runs the unit tests;
- builds every edition and host;
- smoke-tests the Render service (full app and API);
- runs the functional end-to-end suite.

## Privacy

- API keys and MCP tokens are kept in the browser only, never in `.omniws` exports or cloud saves. "Remember keys on this device" is on by default, so a saved Kaggle token is still there next visit; turn it off to keep keys for the open tab only.
- The Omnistack API uses the keys sent with a request for that request only. Its vault keeps them encrypted, in memory, for at most 24 hours, and the server cannot open an entry without the caller's token.
- The twin's photo is never stored or uploaded; only the generated hologram is kept, locally.
- The camera and microphone are used only while hands, voice, snaps or the twin camera are switched on. Camera frames and snap audio stay on the device.
- The NAHM model is trained in the browser; sentences are never sent anywhere to be understood.
- A lifetime link carries the shared board in the part after `#`, which browsers never send to any server. It holds windows, meetings, tasks and data rules only: no settings, AI components, MCP servers or twin. Anyone with the link can open a copy.

## License

MIT, see [LICENSE](LICENSE).

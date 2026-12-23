# Omni Workspace

An infinite board for documents, sheets, slides, meetings, tasks, whiteboards and data, driven by **hands, voice and touch**. Underneath is a multi-omnidimensional data engine that **stores rules, not raw data**: a 3.2 MB CSV becomes about 280 KB of lossless rules, and statistics are computed from the rules directly.

- **Hands own space, voice owns meaning, Ctrl/⌘+K runs everything.** Camera hand tracking (MediaPipe, with 3D depth) moves, zooms, stretches and grabs; speech schedules, writes, asks and exports. Hold Space (or 🎙) to talk, or press **∞** (or say "always listen") to keep voice on hands-free; the choice is remembered on the device.
- **Office-style apps** with real **.docx / .xlsx / .pptx** export (they open in Microsoft Word, Excel and PowerPoint), plus a calendar scheduler (.ics), tasks, whiteboard, sticky notes and a notepad.
- **Windows** minimise, maximise and open full screen; the board zooms from 12% to 300%; hundreds of windows stay smooth.
- **AI, bring your own key:** Claude, OpenAI, Grok or Gemini, an agent that uses the workspace's tools, custom MCP servers and custom AI components. Keys stay in the browser; they are never exported or saved to the cloud.
- **Digital twin:** a holographic avatar from a photo (only the hologram is kept). It works through assigned tasks while you are away, and waits for your approval or finishes on its own.
- **Whole-workspace files** (`.omniws`), **lattice boxes** that lock windows away, and four cosmic themes. The look is an original starship-bridge design, not affiliated with any film or TV franchise.
- **Share with a QR code.** Say "share" for a **lifetime link**: the board travels inside the link, so it never expires and is never stored on a server. The dialog shows the link's QR code, with copy, the phone's share sheet and a QR picture to download. In the server edition a **cloud link** (the latest save) is the other tab. Opening a link keeps your own board; "restore previous workspace" brings it back.
- **Finger snap** opens and closes the apps sidebar. The **camera** sees a snap whenever hands are on, with no microphone needed: thumb on the middle finger, then a quick flick. The **microphone** can hear snaps too (✧).
- **Hand sensitivity** Low / Medium / High, and camera and microphone switches from the launch screen onward.
- **AR studio:** a 2D photo becomes a closed 3D element (depth stored as rules) to turn by hand, place in your room (camera AR, WebXR) or export as `.glb`.
- **Templates:** 107 business-analyst and product templates (BABOK, product, tech, discipline, industry, region) plus AI-designed flow diagrams (Claude or OpenAI).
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
apps/api                 Express 5 REST API (Render)
apps/web                 React 19 + Vite web app (Netlify / Render / GitHub Pages)
apps/mobile              Android and iPhone apps: the web app in a Capacitor shell (not an npm workspace)
e2e                      Playwright end-to-end and performance tests
docs                     testing, test results, quality and performance
```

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

## Test

```bash
npx playwright install chromium webkit
npm test              # unit tests (96)
npm run test:e2e      # functional end-to-end: web, lite, Android phone, iPhone, iPad (122)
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

- API keys and MCP tokens are kept in the browser only, never in `.omniws` exports or cloud saves.
- The twin's photo is never stored or uploaded; only the generated hologram is kept, locally.
- The camera and microphone are used only while hands, voice, snaps or the twin camera are switched on. Camera frames and snap audio stay on the device.
- A lifetime link carries the shared board in the part after `#`, which browsers never send to any server. It holds windows, meetings, tasks and data rules only: no settings, AI components, MCP servers or twin. Anyone with the link can open a copy.

## License

MIT, see [LICENSE](LICENSE).

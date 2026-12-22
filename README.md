# Omni Workspace

An infinite board for documents, sheets, slides, meetings, tasks, whiteboards and data, driven by **hands, voice and touch**. Underneath is a multi-omnidimensional data engine that **stores rules, not raw data**: a 3.2 MB CSV becomes about 280 KB of lossless rules, and statistics are computed from the rules directly.

- **Hands own space, voice owns meaning, Ctrl/⌘+K runs everything.** Camera hand tracking (MediaPipe, with 3D depth) moves, zooms, stretches and grabs; speech schedules, writes, asks and exports.
- **Office-style apps** with real **.docx / .xlsx / .pptx** export (they open in Microsoft Word, Excel and PowerPoint), plus a calendar scheduler (.ics), tasks, whiteboard, sticky notes and a notepad.
- **Windows** minimise, maximise and open full screen; the board zooms from 12% to 300%; hundreds of windows stay smooth.
- **AI, bring your own key:** Claude, OpenAI, Grok or Gemini, an agent that uses the workspace's tools, custom MCP servers and custom AI components. Keys stay in the browser; they are never exported or saved to the cloud.
- **Digital twin:** a holographic avatar from a photo (only the hologram is kept). It works through assigned tasks while you are away, and waits for your approval or finishes on its own.
- **Whole-workspace files** (`.omniws`), **lattice boxes** that lock windows away, and four cosmic themes. The look is an original starship-bridge design, not affiliated with any film or TV franchise.
- **Installable** on Android, iPhone, iPad and desktop as a web app (manifest + service worker), with touch pinch and pan.

## Editions

| Edition | Hosting | What it adds |
|---|---|---|
| **Server** | web app + REST API on Render | cloud save and share links, server-side encoding, AI and MCP relays |
| **Client** | static site (Netlify, GitHub Pages) | everything in the browser; AI calls go straight to the provider with your key |
| **Lite** | static site | the core board, apps, camera hands and the twin; fewer apps and themes |

The edition is chosen at build time with `VITE_EDITION=server|client|lite`.

## Repository

```
packages/multiomni       rules engine: encode, query, virtual 10^12-row tables (no dependencies)
packages/hands-voice     gestures, 3D depth, ergonomics, voice parser, finger-snap detector
packages/office-writers  .docx / .xlsx / .pptx / .ics writers on a small zip writer
apps/api                 Express 5 REST API (Render)
apps/web                 React 19 + Vite web app (Netlify / Render / GitHub Pages)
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

### Render (API + server edition)

`render.yaml` is a Render Blueprint: in Render choose **New → Blueprint** and select this repository. It creates:

- `omniworkspace-api`: Node web service, health check `/api/health`.
- `omniworkspace-web`: static site of the server edition.

Render asks for two values on first deploy:

| Variable | Service | Value |
|---|---|---|
| `CORS_ORIGIN` | API | the web origins that may call the API, comma-separated (e.g. your Render site, Netlify site and `https://spacetechbusiness.github.io`) |
| `VITE_API_URL` | web | the API's public URL, e.g. `https://omniworkspace-api.onrender.com` |

Other API settings: `RATE_LIMIT` (requests per minute per IP, default 240), `RELAY_ENABLED` (`false` turns off the AI/MCP relays), `DATA_DIR` (where workspaces are stored). On the free plan the disk is temporary, so cloud saves are cleared on redeploy; attach a disk on a paid plan for lasting saves (see the comment in `render.yaml`).

### Netlify (client edition)

`netlify.toml` builds from the repository root (so the workspace packages install) and publishes `apps/web/dist-netlify`. Connect the repository in Netlify; no settings are needed. To deploy the server edition instead, set `VITE_EDITION=server` and `VITE_API_URL=<your Render API URL>` under Site settings → Environment variables, and add the Netlify URL to the API's `CORS_ORIGIN`.

### GitHub Pages (client edition)

`.github/workflows/pages.yml` builds the client edition for `/omniworkspace/` and deploys it on every push to `main`: <https://spacetechbusiness.github.io/omniworkspace/>. In the repository settings, Pages → Source must be **GitHub Actions**.

Camera and microphone need HTTPS, which all three hosts provide.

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

CI (`.github/workflows/ci.yml`) runs the unit tests, builds all three editions and runs the functional end-to-end suite on every push and pull request.

## Privacy

- API keys and MCP tokens are kept in the browser only, never in `.omniws` exports or cloud saves.
- The twin's photo is never stored or uploaded; only the generated hologram is kept, locally.
- The camera and microphone are used only while hands, voice or the twin camera are switched on.

## License

MIT, see [LICENSE](LICENSE).

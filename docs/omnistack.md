# Omnistack in Omni Workspace

Omnistack is your own multimodal model. It runs in a Kaggle notebook, and Omni Workspace uses it for every AI feature:

- **AI chat**: an agent that can work on your board.
- **Voice mode**: you talk, and it answers with text, speech, a picture or a video.
- **Voice to action**: a sentence the rules can't read is turned into app commands.
- **Sign talk**: hand signs are turned into a sentence.
- **Templates**: AI diagrams.
- **Digital twin**: the twin's work.

No other AI provider is used.

In the app, you can open this guide's short version three ways: say or type **"omnistack help"**, open **Assistant → Learn → "Omnistack and Voice mode"**, or press **AI Studio → Omnistack**.

---

## 1. How it fits together

```
 browser (Omni Workspace)
   │  POST /api/omnistack      {text, outputs, tier, files}
   ▼
 Omni API (apps/api, Node + Express)        ← adds the Omnistack URL + key for this request only
   │  POST {tunnel}/v1/generate  Authorization: Bearer omni_…
   ▼
 Omnistack REST API (FastAPI, notebook omnistack-2-rest-api)
   │
   ▼
 Kaggle CPU / GPU (T4 x2): Qwen3, Qwen3-VL, Whisper, SDXL-Lightning, TTS, video
```

- **Why the API sits in between.** The FastAPI server sends no CORS headers, so a browser can't call the tunnel directly. The API also keeps the key out of URLs and logs. Pictures, sound and video come back inline (base64), so no link ever carries the key.
- **The notebooks.**
  - [omnistack-1-multimodal](https://www.kaggle.com/code/kumarandatascientist/omnistack-1-multimodal) builds the server (`api_server.py`) and publishes the model.
  - [omnistack-2-rest-api](https://www.kaggle.com/code/kumarandatascientist/omnistack-2-rest-api) starts the server and opens a public tunnel (ngrok or cloudflared).
- **The model page:** <https://kaggle.com/models/kumarandatascientist/omnistack/other/v1>.

## 2. Set up (once)

1. **Kaggle:** run *omnistack-1-multimodal* once, all cells. It writes the server and publishes the model.
2. **Kaggle:** run *omnistack-2-rest-api*. Turn on Internet. For pictures and video, also choose GPU T4 x2. When it is ready it prints two things:
   - the **public URL**, for example `https://something.trycloudflare.com` or `https://….ngrok-free.app`;
   - an **API key**, which starts with `omni_`.

   Keep the notebook running: the URL lives only while it does. A new run gives a new URL.
3. **Omni Workspace:** open **AI Studio → Omnistack → Key setup** and go in order:
   - **1 · Kaggle key**: your Kaggle username and API token (kaggle.com → Settings → API → Create new
     token), or paste the whole `kaggle.json`. **Check & save** lists your Omnistack notebooks.
   - **2 · Omnistack keys**: **Find URL on Kaggle**, or paste the URL. Paste the `omni_…` key, or open
     *No omni_… key yet?* and **Generate key** with the admin key the notebook prints (used once, never kept).
   - **3 · Save as a secret token**: **Generate & save token**. One `omt1.…` token now holds all of it;
     every Omnistack call from the app sends it.

   Or press **Auto setup: generate & save all keys** after step 1 (with the admin key or an `omni_…` key in
   step 2): it does all three. When Kaggle gives the notebook a new tunnel URL, the server finds it through
   your Kaggle key by itself. The routes behind it: [omnistack-api.md §2.7](omnistack-api.md#27-keys-and-secret-tokens-apikeys-kaggle-key-first-then-omnistack-keys).

   ![AI Studio, Key setup: 1 Kaggle key, 2 Omnistack keys (a key just generated), 3 the secret token](screenshots/14-key-setup-desktop.jpg)

   The simplest way still works too: paste the URL and the key into the connection below the key setup,
   press **Save**, then **Test**. Test should say *connected* and list the tiers the notebook loaded.

   ![AI Studio, the Omnistack tab: Auto setup and the three key setup steps](screenshots/10-omnistack-keys-desktop.jpg)

   Not sure of a step? Say **"omnistack help"**; the Assistant shows the same steps:

   ![The Omnistack lesson in the Assistant](screenshots/11-omnistack-help-desktop.jpg)
4. Pick a **tier**:

| Tier | Runs on | Good for | Credits × |
|---|---|---|---|
| `auto` | Omnistack picks | everything | n/a |
| `light` | CPU | quick text, speech | lowest |
| `medium` | CPU | better text | |
| `high` | GPU | pictures, vision, longer answers | |
| `best` | GPU | the biggest models, video | highest |

Credits per answer: text 1, speech 2, picture 5, video 20, times the tier's multiplier.

### Where the URL and key are kept

| Place | What | Who can see it |
|---|---|---|
| This browser (AI Studio) | URL and key (`omnistackUrl` / `omnistack`) | only you, in this browser |
| Server env (owner) | `OMNISTACK_URL`, `OMNISTACK_KEY` | the server; every visitor uses it without seeing it |
| Vault (`POST /api/omnistack/vault`) | URL and key for a set time | whoever holds the vault token |
| Omni token (`omt1.…`, Key setup / `POST /api/keys/token`) | Kaggle key, URL and key, sealed by the server | whoever holds the token, through this server only; revocable |

**Never in:** share links, `.omniws` exports, the cloud board, logs, or error messages.

Two rules on the server:
- The server's own key is never sent to a URL the caller supplied.
- A caller's URL must be public `https://`. Private and local addresses are refused (an SSRF guard).

### Running your own server

```bash
# the real Omnistack
OMNISTACK_URL=https://your-tunnel.example OMNISTACK_KEY=omni_… npm start

# or the stand-in for trying the app with no Kaggle at all
npm run mock:omnistack -w apps/api          # mock Omnistack on :8790, key omni_test
OMNISTACK_URL=http://127.0.0.1:8790 OMNISTACK_KEY=omni_test npm start
```

| Variable | Default | Meaning |
|---|---|---|
| `OMNISTACK_URL` | (none) | the tunnel URL from notebook 2 (trusted: it may be http or local) |
| `OMNISTACK_KEY` | (none) | its `omni_…` key |
| `OMNISTACK_ENABLED` | `true` | `false` turns `/api/omnistack` off |
| `OMNISTACK_RATE_LIMIT` | `30` | requests per minute per caller |
| `OMNISTACK_MAX_FILE_MB` | `25` | per attached file |
| `OMNISTACK_MAX_TOTAL_MB` | `40` | all files of one request |

The mock answers with plain text and tiny real files (a PNG, a WAV and a few bytes of MP4). It does not think. Put `[slow]` in a request to see the queue (202) path.

## 3. Using it in the app

### Voice mode (ChatGPT-voice style)
- Say **"voice mode"**, or open it from the apps menu (AI pack). If you said it, the conversation starts at once; otherwise tap the circle or press **🎙 Start**.
- Talk. Each turn goes to Omnistack, and the answer comes back as **text and speech**. The circle breathes while it listens, spins while it thinks, and pulses while it speaks.
- **Pictures and video:**
  - Say "draw…", "show me a…" or "picture of…" for a **picture**.
  - Say "make a video of…" or "animate…" for a **video**.
  - The toolbar toggles switch each one between *auto* (when you ask), *always* and *never*.
  - Video is slow and costs 20 credits.
- **📎** attaches up to 4 pictures, sounds, videos or documents to the next turn. Omnistack reads them, and can describe a photo or transcribe audio.
- **Ending it:** say **"stop voice mode"**, "end the conversation" or "goodbye", or press **End**. Tap the circle while it speaks to cut the answer short.
- **What is kept:**
  - The last turns are sent along, so it remembers the conversation.
  - The transcript (text only) stays with the window.
  - Pictures, sound and video last until the window closes.
- While Voice mode is live, what you say goes to Omnistack, not to the command parser.
- If Omnistack sends no speech, the browser reads the text aloud.

### AI chat (an agent)
- Say **"ask omnistack …"**, "ask ai …" or "computer, …", or open **AI chat**.
- Omnistack plans with tool calls (`CALL name {json}` lines) that work on your board. Anything that changes the board asks first, unless the component says otherwise.

### Voice to action
- Turn it on with a clap, or say *"voice to action on"*.
- Many actions in one sentence are split by the rules. A sentence the rules can't read goes to Omnistack, which answers with app commands ("add task …", "take a note …").
  - Each command is read again by the app's own parser, so Omnistack can only ask for things you could have said.
  - Commands that **remove or reject** something never run from the model's reading: say them yourself.
- The Voice actions notepad shows each sentence and what ran, marked *(read by Omnistack)*. "undo that" takes the whole batch back.

### Sign talk
Signs turn into words. Omnistack writes the sentence the signs mean (rules are used when it isn't connected). See [sign-talk.md](sign-talk.md).

## 4. The REST API (for other programs)

Every route is under the Omni API. You can authenticate in three ways:
- send an Omni token: `Authorization: Bearer omt1.…` (it holds your keys; see [omnistack-api.md](omnistack-api.md));
- send `x-omnistack-url` and `x-omnistack-key` headers;
- or send a vault token in `x-omni-vault`.

If the server has env vars set, you need neither.

| Method | Route | Body / answer |
|---|---|---|
| GET | `/api/omnistack` | `{connected: {url, key, from}, inputs, outputs, tiers, modes, limits}` |
| GET | `/api/omnistack/health` | the notebook's `{status, queued, tiers, loaded}` |
| GET | `/api/omnistack/usage` | the key's limits and credits used today |
| POST | `/api/omnistack` | `{text, outputs, tier, mode, max_tokens, language, voice, scenes, image_text, files:[{name, data(base64)}]}`, as JSON or `multipart/form-data` |
| GET | `/api/omnistack/jobs/:id` | a queued answer (poll until 200) |
| POST / GET / DELETE | `/api/omnistack/vault` | keep `{omnistack: {url, key}}` for `ttlSec` and get back a token |

**Answer:**
- `200`: `{id, tier, status: completed|partial|failed, output: {text, image: {data, mime_type, width, height, prompt}, audio: {data, mime_type, seconds, transcript}, video: {data, mime_type, seconds, scenes}}, errors: [], usage: {credits}, seconds}`.
- `202`: `{job_id, status, poll}` with `Retry-After`. The GPU queue is busy: poll `/api/omnistack/jobs/:id`. The API itself waits about 85 s before it hands back a job id.
- **Errors:** `{error, code}`.
  - `503 not_configured`: no URL is set.
  - `401 no_key` or `unauthorized`.
  - `400 bad_url`: a private or non-https URL.
  - `502 unreachable`: the notebook stopped or the tunnel changed.
  - `504`: timeout.
  - `429`: rate limit.

```bash
curl -s https://your-omni-api/api/omnistack \
  -H 'content-type: application/json' \
  -H 'x-omnistack-url: https://your-tunnel.example' -H 'x-omnistack-key: omni_…' \
  -d '{"text":"Draw a red rocket and say one line about it","outputs":["text","image","audio"],"tier":"auto"}'
```

From the browser code: `ask({ text, outputs, files, tier, settings })` in [apps/web/src/ai/omnistack.js](../apps/web/src/ai/omnistack.js). It returns `{text, image, audio, video}`, with media as `blob:` URLs, and polls queued jobs for you.

## 5. Troubleshooting

| You see | Why | Do |
|---|---|---|
| "Omnistack is not connected" | no URL is saved and the server has none | AI Studio → Omnistack → paste the URL → Save |
| "Omnistack needs the Omni API" | the static (Pages) build has no API | use the server edition, or set the API URL in settings to your own `npm start` |
| 502 *unreachable* | the notebook stopped, or a new run changed the URL | re-run notebook 2 and paste the new URL |
| 401 | wrong or revoked `omni_…` key | copy the key notebook 2 printed |
| 400 *bad_url* | `http://` or a private address | use the public `https://` tunnel URL |
| a picture or video "not made" | that tier has no image or video model loaded (CPU) | pick `high`/`best` with GPU T4 x2 |
| slow answers | GPU queue, or the model is loading | wait (it polls), or try `light` for text |

## 6. Where the code is

| Part | File |
|---|---|
| API route | [apps/api/src/omnistack/index.js](../apps/api/src/omnistack/index.js) |
| Upstream client (auth, polling, limits) | [apps/api/src/omnistack/upstream.js](../apps/api/src/omnistack/upstream.js) |
| Vault | [apps/api/src/omnistack/vault.js](../apps/api/src/omnistack/vault.js) |
| Mock Omnistack | [apps/api/src/omnistack/mock.js](../apps/api/src/omnistack/mock.js) |
| Browser client | [apps/web/src/ai/omnistack.js](../apps/web/src/ai/omnistack.js) |
| Agent adapter (tools as text) | [apps/web/src/ai/providers.js](../apps/web/src/ai/providers.js) |
| Voice mode | [apps/web/src/packs/omni_ai_pack/VoiceModeApp.jsx](../apps/web/src/packs/omni_ai_pack/VoiceModeApp.jsx), [apps/web/src/ai/voicemode.js](../apps/web/src/ai/voicemode.js) |
| Voice to action | [apps/web/src/commands/omnicommands.js](../apps/web/src/commands/omnicommands.js), `runActions` in [execute.js](../apps/web/src/commands/execute.js) |
| Settings UI | [apps/web/src/packs/omni_ai_pack/AIStudioApp.jsx](../apps/web/src/packs/omni_ai_pack/AIStudioApp.jsx) |
| Tests | `apps/api/test/omnistack.test.js`, `apps/web/test/ai.test.js`, `apps/web/test/signtalk-voicemode.test.js`, `e2e/omnistack.spec.js` |

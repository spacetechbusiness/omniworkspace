# Omnistack REST API reference

Every URL, header, request body and response body of the Omnistack REST API, in two places:

- **The Omni API** (`/api/omnistack/…`, and `/api/keys/…` for keys and secret tokens). This is what the
  app uses, and what other programs should use.
- **The Kaggle Omnistack server** (`{tunnel}/v1/…`). This is the FastAPI server the Kaggle notebook runs.
  The Omni API forwards to it.

It ends with ready-to-run tests (curl, PowerShell, Node, VS Code / JetBrains `.http`, Postman) and the
in-app console. Setup (running the notebook, getting the URL and key): [omnistack.md](omnistack.md).

The response bodies below were captured from the test server (`apps/api/src/omnistack/mock.js`),
which follows the same contract as the Kaggle server. Long base64 is cut short (`…`). A real
Omnistack answers with real text and media, and reports its own `version`, `hardware` and `models`.

---

## 1. How it works, from Kaggle to your program

```mermaid
sequenceDiagram
  participant P as Your program / the app
  participant A as Omni API (Node, apps/api)
  participant T as Tunnel (ngrok / cloudflared)
  participant K as Omnistack server on Kaggle (FastAPI)
  P->>A: POST /api/omnistack {text, outputs, tier, files}<br/>x-omnistack-url, x-omnistack-key (or the server's own)
  A->>A: checks the body, the limits, and that the URL is public https
  A->>T: POST {tunnel}/v1/generate<br/>Authorization: Bearer omni_…, Content-Length
  T->>K: same request
  K-->>A: 200 answer, or 202 {job_id} while the GPU queue works
  loop up to about 85 s
    A->>K: GET /v1/jobs/{job_id}
  end
  A-->>P: 200 answer (media inline, base64)<br/>or 202 {job_id, poll: /api/omnistack/jobs/{id}}
```

1. **Kaggle runs the model.** The notebook `omnistack-2-rest-api` starts the Omnistack FastAPI server
   (`api_server.py`, written by `omnistack-1-multimodal`) on Kaggle's CPU or GPU, and opens a public
   **tunnel URL** such as `https://….ngrok-free.app` or `https://….trycloudflare.com`. It also prints an
   **API key** (`omni_…`). The URL lives as long as the notebook runs; a new run gives a new URL.
2. **The Kaggle API** (`api.kaggle.com`, the `kaggle` command) starts, watches and stops that notebook.
   It doesn't answer prompts. Prompts go to the tunnel URL. See §5.
3. **The Omni API** sits between your program and the tunnel. The Kaggle server sends no CORS headers,
   so a browser can't call it directly. The Omni API also keeps the key out of URLs and logs, returns
   media inline, and waits through the GPU queue for you.

| | Omni API | Kaggle Omnistack server |
|---|---|---|
| Base URL | `https://<your Omni API>/api/omnistack` (Render, or `http://localhost:8787` for `npm start`) | `https://<tunnel>` (printed by the notebook) |
| Auth | `Authorization: Bearer omt1.…` (an Omni token, §2.7), or `x-omnistack-url` + `x-omnistack-key` headers, or `x-omni-vault`, or nothing when the server has `OMNISTACK_URL` / `OMNISTACK_KEY` | `Authorization: Bearer omni_…` (not needed for `/health`) |
| Browsers | Yes (CORS) | No (no CORS headers) |
| Busy GPU | waits up to about 85 s, then `202` + `poll` | `202` + `poll` after `wait_seconds` |
| Media | always inline base64 | `media: "base64"` inline, or `"url"` to fetch from `/v1/files/…` |
| Errors | `{"error": "…", "code": "…"}` | `{"error": {"code": "…", "message": "…"}}` |

---

## 2. The Omni API (`/api/omnistack`)

### 2.1 `GET /api/omnistack`: what it offers, and whether Omnistack is connected

No body.

```json
{
  "name": "omnistack",
  "engine": "Omnistack on Kaggle (the owner's own model, served by the omnistack-2-rest-api notebook)",
  "connected": { "url": true, "key": true, "from": "server" },
  "inputs": ["text", "image", "audio", "video", "text file"],
  "outputs": ["text", "image", "audio", "video"],
  "tiers": ["auto", "light", "medium", "high", "best"],
  "modes": ["auto", "fusion", "vote", "single"],
  "limits": { "files": 4, "fileMB": 25, "totalMB": 40, "textChars": 20000 },
  "keys": { "vault": "x-omni-vault", "headers": ["x-omnistack-url", "x-omnistack-key"] }
}
```

`connected.from` is `"server"` (its own env vars), `"caller"` (your headers or vault), or `null`.

### 2.2 `GET /api/omnistack/health`: the Kaggle server's health

```json
{ "status": "ok", "queued": 0, "tiers": ["light", "medium"], "loaded": "light" }
```

`tiers` are the tiers that notebook run loaded (a CPU session has `light` and `medium`; a GPU session also has `high` and `best`). `queued` is the GPU queue length.

### 2.3 `GET /api/omnistack/usage`: your key's limits and credits today

```json
{
  "key": "mock",
  "requests_this_minute": { "used": 4, "limit": 5 },
  "requests_today": { "used": 4, "limit": 100 },
  "credits_today": { "used": 11, "limit": 200 },
  "tiers": ["light", "medium"]
}
```

The limits are set per key on the Kaggle server; these numbers are the test server's.

### 2.4 `POST /api/omnistack`: ask

**Headers:** `content-type: application/json` (or `multipart/form-data`), plus the auth of §1.

**Request body (JSON):**

| Field | Type | Default | Meaning |
|---|---|---|---|
| `text` | string, ≤ 20,000 chars | `""` | The prompt. `prompt` is accepted too. |
| `outputs` | array of `text` `image` `audio` `video` | `["text"]` | What to answer with. Credits: text 1, audio 2, image 5, video 20. |
| `tier` | `auto` `light` `medium` `high` `best` | `auto` | Model size. `auto` lets Omnistack pick. |
| `mode` | `auto` `fusion` `vote` `single` | `auto` | How the models are combined. |
| `max_tokens` | 16–1024 | 300 | Longest text answer. |
| `language` | 2 letters | `en` | Answer language. |
| `voice` | e.g. `en_female` | | Speech voice (`xx_name`). |
| `scenes` | 1–6 | 3 | Video scenes. |
| `image_text` | string, ≤ 200 | | Words to draw into the picture. |
| `width`, `height` | 512–1280 | | Picture size. |
| `seed` | integer | 0 | Same seed, same picture. |
| `wait_seconds` | 0–90 | 60 | How long the Kaggle server holds the request before it answers 202. |
| `files` | up to 4 × `{name, mime, data}` | `[]` | `data` is base64 (a `data:…;base64,` prefix is fine). 25 MB each, 40 MB together. Pictures, audio, video, PDF, text. |

At least one of `text` and `files` is needed. Unknown values fall back to the defaults.

```json
{
  "text": "Draw a red rocket at sunset and say one line about it",
  "outputs": ["text", "image", "audio"],
  "tier": "auto",
  "max_tokens": 120
}
```

**Multipart** works the same way: each field is a form field (`outputs` as `text,image` or a JSON
array), and files are file parts (`curl -F "files=@photo.jpg"`).

**Response `200`: the answer**

```json
{
  "job_id": "0d72597a0eb64bb0baebdf9756082094",
  "status": "completed",
  "id": "0d72597a0eb64bb0",
  "object": "omnistack.response",
  "version": "mock",
  "tier": "light",
  "hardware": "mock",
  "inputs": [],
  "output": {
    "text": "Omnistack (mock) heard: \"Draw a red rocket at sunset and say one line about it\"",
    "image": {
      "mime_type": "image/png",
      "data": "iVBORw0KGgoAAAAN…",
      "width": 320,
      "height": 200,
      "prompt": "picture of: …",
      "text_in_image": null
    },
    "audio": {
      "mime_type": "audio/wav",
      "data": "UklGRiQyAABXQVZF…",
      "seconds": 0.4,
      "transcript": "Omnistack (mock) heard: …"
    }
  },
  "errors": [],
  "stack": { "mode": "auto", "models": ["mock"] },
  "usage": { "generated_tokens": 15, "credits": 8 },
  "seconds": { "total": 0.01 }
}
```

| Field | Meaning |
|---|---|
| `status` | `completed`; `partial` (some outputs failed, see `errors`); `failed` |
| `output.text` | the text answer |
| `output.image` / `audio` / `video` | `{mime_type, data (base64), …}`: pictures have `width`, `height`, `prompt`, `text_in_image`; audio has `seconds`, `transcript`; video has `seconds`, `scenes` |
| `inputs` | what Omnistack read from your files: `[{name, type, description}]` |
| `errors` | `[{…, message}]` for any output that failed |
| `usage.credits` | credits this answer cost |
| `seconds.total` | time on the Kaggle server |

**Response `202`: still in the GPU queue** (after about 85 s):

```http
HTTP/1.1 202 Accepted
Retry-After: 5

{"job_id": "467ca2701a5a4836be9b12b5610aeba3", "status": "queued", "poll": "/api/omnistack/jobs/467ca2701a5a4836be9b12b5610aeba3"}
```

Wait `Retry-After` seconds, then `GET` the `poll` URL until it answers `200`.

### 2.5 `GET /api/omnistack/jobs/{job_id}`: a queued answer

`202` with the same body while it works (`status` becomes `running`), then `200` with the answer of §2.4.
A `job_id` is 8–64 characters, `a-f` and `0-9`; anything else is `400 {"error": "not a job id"}`.

### 2.6 The vault: keep the URL and key on the server for a while

Use it when a program shouldn't hold the key in every request.

`POST /api/omnistack/vault`:

```json
{ "omnistack": { "url": "https://example-tunnel.ngrok-free.app", "key": "omni_example_key_123456" }, "ttlSec": 600 }
```

`201`:

```json
{
  "token": "ov1.ZKevQX49vPqyuWbZ.y6he7O3vyXGvXBWE-HVr2TQ8i5oka02rxTDdX54FgAs",
  "expiresAt": "2026-12-27T08:23:54.409Z",
  "holds": { "omnistack": { "url": "https://example-tunnel.ngrok-free.app", "key": "omni_e…3456" } },
  "header": "x-omni-vault"
}
```

Send the token as `x-omni-vault: ov1.…` instead of the URL and key.
`GET /api/omnistack/vault` (with the header) answers `{holds, expiresAt}` with the key masked.
`DELETE /api/omnistack/vault` answers `204`.
`ttlSec` defaults to 3600, and is at most 86,400. The vault is sealed with AES-256-GCM under a key
that exists only inside your token, kept in memory only, and gone when the server restarts.

### 2.7 Keys and secret tokens (`/api/keys`): Kaggle key first, then Omnistack keys

One **Omni token** (`omt1.…`) holds your Kaggle key and your Omnistack connection. Send it as
`Authorization: Bearer omt1.…` and nothing else:

- on `/api/omnistack/…`, the server uses the Omnistack URL and `omni_…` key inside it;
- on `/api/kaggle/relay/…`, the server puts the Kaggle key inside it in place of the token.

The server seals the token with AES-256-GCM under a key derived from its `OMNI_TOKEN_SECRET`. The
secrets travel inside the token, so the server stores nothing, and tokens keep working across
restarts and deploys. Only a server with the same secret can open one. Without `OMNI_TOKEN_SECRET`
the server makes a random secret at start, so tokens end when it restarts (`GET /api/keys` says
`"persistent": false`).

**Use the model straight from Kaggle.** A token with a Kaggle key doesn't need a fixed tunnel URL.
When it has none, or when the saved URL stops answering (Kaggle restarted the notebook and the quick
tunnel got a new URL), the server reads the notebook's latest output on Kaggle, takes the current URL,
remembers it for 6 hours, and tries again. Your program does nothing.

| Route | Body | Answer |
|---|---|---|
| `GET /api/keys` | | the steps, `tokens.persistent`, `admin` (is `OMNI_ADMIN_TOKEN` set) |
| `POST /api/keys/kaggle/check` | `{kaggle}` | `{username, notebooks, omnistack: [{ref, title}]}` |
| `POST /api/keys/omnistack/find` | `{kaggle, notebook?}` | `{notebook, status, url, foundIn, files, health, hint?}` |
| `POST /api/keys/omnistack/mint` | `{url, adminKey, name?}` | `201 {key, masked, name}`: the new `omni_…` key, shown once |
| `POST /api/keys/token` | `{kaggle?, omnistack?: {url?, key?, notebook?}, name?, days?, scopes?}` | `201 {token, id, name, scopes, expiresAt, holds}` |
| `POST /api/keys/auto` | `{kaggle, adminKey? or omnistack: {key}, notebook?, url?, name?, days?}` | `201 {token, ready, steps, holds, health}`: all steps in one call |
| `GET /api/keys/token` | header `Authorization: Bearer omt1.…` | `{id, name, scopes, issuedAt, expiresAt, holds}` (masked) |
| `DELETE /api/keys/token` | header `Authorization: Bearer omt1.…` | `204`: revoked |
| `DELETE /api/keys/token/{id}` | header `Authorization: Bearer <OMNI_ADMIN_TOKEN>` | `204`: the admin revokes any token |

`kaggle` is `{"username": "…", "token": "KGAT_…"}` (an API token from kaggle.com → Settings → API → Create
new token), or `{"username": "…", "key": "…"}` (the two fields of a `kaggle.json`). `days` is 1–365, 30 by
default. Keys are masked in every answer (`omni_e…3456`); the only key an answer shows in full is the one
`mint` just made for you.

**Step 1.** `POST /api/keys/kaggle/check`:

```json
{ "kaggle": { "username": "your-kaggle-name", "token": "KGAT_…" } }
```

```json
{
  "ok": true,
  "username": "your-kaggle-name",
  "notebooks": 3,
  "omnistack": [
    { "ref": "your-kaggle-name/omnistack-1-multimodal", "title": "omnistack 1 multimodal" },
    { "ref": "your-kaggle-name/omnistack-2-rest-api", "title": "omnistack 2 rest api" }
  ]
}
```

**Step 2a.** `POST /api/keys/omnistack/find` with the same `kaggle` (and optionally
`"notebook": "owner/slug"`; the default is `<username>/omnistack-2-rest-api`):

```json
{
  "notebook": "your-kaggle-name/omnistack-2-rest-api",
  "status": "complete",
  "url": "https://example-tunnel.trycloudflare.com",
  "foundIn": "log",
  "files": [],
  "health": { "status": "ok", "queued": 0, "tiers": ["light", "medium"], "loaded": "light" }
}
```

It looks for `OMNISTACK_URL=https://…` first, then for the last ngrok, cloudflared, localtunnel or pinggy
URL, in the log and then in small output files (`url.txt`, `tunnel.json`, …). **Kaggle publishes a
version's output when the version finishes.** While the server notebook is still running, its live log
isn't available through the API, so you may get `"url": null` and a `hint`. Then paste the URL the
notebook prints. To make it findable, have the notebook print `OMNISTACK_URL=<url>`, or write it to
`/kaggle/working/omnistack_url.txt`.

**Step 2b.** `POST /api/keys/omnistack/mint` makes an `omni_…` key on your Omnistack server (its
`POST /v1/admin/keys` route) with the admin key the notebook prints. The admin key is used for this one
call and never kept:

```json
{ "url": "https://example-tunnel.trycloudflare.com", "adminKey": "…", "name": "my laptop" }
```

```json
{ "key": "omni_ae40d5645b6c4559b774f632e9f833ae", "masked": "omni_a…33ae", "name": "my laptop", "note": "shown once: save it now (step 3 seals it into your Omni token)" }
```

**Step 3.** `POST /api/keys/token`:

```json
{
  "kaggle": { "username": "your-kaggle-name", "token": "KGAT_…" },
  "omnistack": { "url": "https://example-tunnel.trycloudflare.com", "key": "omni_…" },
  "name": "my laptop",
  "days": 30
}
```

```json
{
  "token": "omt1.rDF_Z5gP8-lbfC13jiCDssQYwQ6rs3XjOeh92Pk44Z0-5g_vEp8Rl9sEBH4OoGGy46WGF…",
  "id": "T-fX-V65SvVv",
  "name": "my laptop",
  "scopes": ["omnistack", "kaggle"],
  "expiresAt": "2027-01-26T08:52:55.914Z",
  "holds": {
    "kaggle": { "username": "your-kaggle-name", "token": "KGAT_e…3456", "key": null },
    "omnistack": { "url": "https://example-tunnel.trycloudflare.com", "key": "omni_e…3456", "notebook": null }
  },
  "persistent": true,
  "use": "Authorization: Bearer <token>"
}
```

**All in one: `POST /api/keys/auto`.** Send the Kaggle key and either the admin key or your `omni_…` key.
The server checks Kaggle, finds the URL, makes a key if you sent the admin key, and seals the token:

```json
{ "kaggle": { "username": "your-kaggle-name", "token": "KGAT_…" }, "adminKey": "…", "name": "my phone", "days": 90 }
```

```json
{
  "token": "omt1.bWyuMvLseoYZ0Ih0myj7L4wMTBMxQAdmLhVFgx0jstOQZdZdHPXxV6GdYvqHGjath…",
  "id": "gAIsB0IDc40O",
  "name": "my phone",
  "scopes": ["omnistack", "kaggle"],
  "expiresAt": "2027-03-27T08:52:55.974Z",
  "ready": true,
  "steps": [
    { "step": "kaggle", "ok": true, "detail": "key works for your-kaggle-name; 2 Omnistack notebook(s)" },
    { "step": "url", "ok": true, "detail": "https://example-tunnel.trycloudflare.com (from log of your-kaggle-name/omnistack-2-rest-api)" },
    { "step": "health", "ok": true, "detail": "answers: tiers light, medium" },
    { "step": "omni key", "ok": true, "detail": "made omni_3…dcb1 with the admin key (sealed into the token)" },
    { "step": "token", "ok": true, "detail": "sealed until 2027-03-27" }
  ],
  "holds": {
    "kaggle": { "username": "your-kaggle-name", "token": "KGAT_e…3456", "key": null },
    "omnistack": { "url": "https://example-tunnel.trycloudflare.com", "key": "omni_3…dcb1", "notebook": "your-kaggle-name/omnistack-2-rest-api" }
  },
  "health": { "status": "ok", "queued": 0, "tiers": ["light", "medium"], "loaded": "light" },
  "persistent": true,
  "use": "Authorization: Bearer <token>"
}
```

`ready: false` means a step failed (each step says why). Even then the token is made, and it looks for
the URL again on each call.

**Then ask** with only the token:

```bash
curl -sS -X POST "$OMNI_API/api/omnistack" -H "authorization: Bearer $OMNI_TOKEN" \
  -H "content-type: application/json" -d '{"text":"hello","outputs":["text"]}'
```

**In the app:** AI Studio → Omnistack → **Key setup** runs these steps with buttons, or all at once with
**Auto setup**, and saves the token in your browser:

![Key setup in AI Studio](screenshots/14-key-setup-desktop.jpg)

**Server owners.** Set `OMNI_TOKEN_SECRET` (any long random text) so tokens survive restarts. If the server
also has its own `OMNISTACK_URL` / `OMNISTACK_KEY`, set `OMNI_ADMIN_TOKEN` too. Then only tokens with the
`server` scope can use them, and only the admin can mint those:

```bash
curl -sS -X POST "$OMNI_API/api/keys/token" -H "authorization: Bearer $OMNI_ADMIN_TOKEN" \
  -H "content-type: application/json" -d '{"scopes":["server"],"name":"team","days":90}'
```

Callers who bring their own Omnistack URL and key never need a token. On Render, `render.yaml` makes both
secrets for you (`generateValue: true`); read them under the service's **Environment**. Changing
`OMNI_TOKEN_SECRET` revokes every token at once.

### 2.8 Errors

Every error is `{"error": "<what happened>", "code": "<code>"}` (`code` when there is one):

| Status | `code` | Example `error` | Do |
|---|---|---|---|
| 400 | | `send text and/or files` | add `text` or `files` |
| 400 | | `not a job id` | use the `job_id` from a 202 |
| 400 | `bad_url` | `Omnistack URL: only https URLs can be used` | a caller's URL must be public https (no `localhost`, `10.x`, `192.168.x`) |
| 401 | `no_key` | `send your Omnistack API key (omni_…): header x-omnistack-key, the vault, or OMNISTACK_KEY on the server` | send the key |
| 401 | `unauthorized` | `API key is unknown, expired or revoked` | check the key the notebook printed |
| 401 | | `the vault token is unknown or expired; …` | make a new vault token |
| 401 | | `the Omni token is unknown, expired or revoked; …` | make a new token (§2.7) |
| 401 | `server_token_required` | `this server's own Omnistack needs an Omni token with the "server" scope …` | ask the server admin for a token, or send your own URL and key |
| 401 | `kaggle_refused` | `Kaggle refused this key (401): …` | make a new Kaggle API token |
| 403 | `admin_required` | `the "server" scope needs the server admin token …` | only the admin mints `server` tokens |
| 503 | `url_not_found` | `no Omnistack URL in the latest output of Kaggle notebook …` | run the notebook, or save the URL in the token |
| 413 | | `each file can be at most 25 MB` | smaller or fewer files |
| 429 | | rate limit (30 requests a minute per client by default) | wait `Retry-After` |
| 502 | `unreachable` | `Omnistack is unreachable (…); is the Kaggle notebook running and the tunnel URL current?` | re-run notebook 2, use its new URL |
| 503 | `not_configured` | `Omnistack is not connected: …` | send a URL, or set `OMNISTACK_URL` |
| 504 | `timeout` | `Omnistack did not answer in time` | a lighter tier, fewer outputs |

---

## 3. The Kaggle Omnistack server (`{tunnel}/v1/…`)

Call it directly only from a server or a script; a browser can't (no CORS). Every route except `/health`
needs `Authorization: Bearer omni_…`. A `POST` needs a `Content-Length` header (curl, PowerShell and
`fetch` send one by themselves; a chunked body gets `411`).

### 3.1 `GET /health` (no key)

```json
{"status": "ok", "queued": 0, "tiers": ["light", "medium"], "loaded": "light"}
```

### 3.2 `POST /v1/generate`

The same body as §2.4, plus:

| Field | Values | Meaning |
|---|---|---|
| `media` | `base64` (the Omni API always sends this) or `url` | inline media, or a link to `/v1/files/{job_id}/{kind}` |
| `wait_seconds` | 0–90 | hold the request this long before answering 202 |
| `files` | `[{name, data}]` | base64, up to 4 |
| `include_drafts` | `true` | also return each model's draft (in `fusion` / `vote` modes) |

```bash
curl -sS -X POST "$OMNISTACK_URL/v1/generate" \
  -H "Authorization: Bearer $OMNISTACK_KEY" -H "content-type: application/json" \
  -d '{"text":"Draw a rocket","outputs":["image"],"media":"url"}'
```

`200`: the answer of §2.4. With `"media": "url"`, each media item has a `url` instead of `data`:

```json
"image": { "mime_type": "image/png", "url": "/v1/files/1ce95abe5f434b8a92a06b880e48d7eb/image", "width": 320, "height": 200, "prompt": "picture of: …", "text_in_image": null }
```

Fetch it with the same `Authorization` header: `GET {tunnel}/v1/files/{job_id}/image` (or `audio`, `video`).

`202` while the GPU queue works:

```http
HTTP/1.1 202 Accepted
retry-after: 1

{"job_id": "467ca2701a5a4836be9b12b5610aeba3", "status": "queued", "poll": "/v1/jobs/467ca2701a5a4836be9b12b5610aeba3"}
```

### 3.3 `GET /v1/jobs/{job_id}`

`202 {job_id, status: "running", poll}` while it works, `200` with the answer when done, `404 not_found` for an unknown id.

### 3.4 `GET /v1/usage`

The body of §2.3.

### 3.5 Errors

`{"error": {"code": "…", "message": "…"}}`:

| Status | `code` | `message` |
|---|---|---|
| 400 | `bad_request` | `Send text, at least one file, or both` |
| 401 | `unauthorized` | `Send 'Authorization: Bearer <api key>'` / `API key is unknown, expired or revoked` |
| 403 | `forbidden` | `Admin key required` (the `/v1/admin/…` routes) |
| 404 | `not_found` | `No such job` / `Not Found` |
| 411 | `length_required` | `Send a Content-Length header` |
| 422 | `invalid_request` | the body is not valid JSON, or a field is wrong |
| 429 | | over the key's per-minute or per-day limit |

**Keys** are made by the owner with the admin key (`/v1/admin/…`, in notebook 2). Never put the admin key
in an app or a script that others run; give each program its own `omni_…` key.

---

## 4. Test it from outside

All of these are in [examples/omnistack/](../examples/omnistack/). Set the three values once:

| Variable | Value |
|---|---|
| `OMNI_API` | your Omni API, e.g. `https://omniworkspace-f04j.onrender.com` or `http://localhost:8787` |
| `OMNISTACK_URL` | the tunnel URL the notebook printed (leave unset if the Omni API server has its own) |
| `OMNISTACK_KEY` | your `omni_…` key (same) |
| `OMNI_TOKEN` | or, instead of the two above, your Omni token `omt1.…` (§2.7) |

```bash
# bash / Git Bash / macOS / Linux
export OMNI_API=http://localhost:8787 OMNISTACK_URL=https://….ngrok-free.app OMNISTACK_KEY=omni_…
```

```powershell
# PowerShell
$env:OMNI_API = 'http://localhost:8787'; $env:OMNISTACK_URL = 'https://….ngrok-free.app'; $env:OMNISTACK_KEY = 'omni_…'
```

### 4.1 One command: the smoke test (Node 18+)

```bash
node examples/omnistack/test-omnistack.mjs            # through the Omni API
node examples/omnistack/test-omnistack.mjs --media    # also a picture and speech (6 more credits)
node examples/omnistack/test-omnistack.mjs --direct   # straight to the Kaggle server
```

```text
Omnistack REST API test: through the Omni API at http://127.0.0.1:8787
✔ info: GET / → 200 in 44 ms
    connected: url true, key true, from server
✔ health: GET /health → 200 in 53 ms
✔ usage: GET /usage → 200 in 25 ms
✔ text: POST / → 200 in 72 ms
    status completed · tier light · credits 1 · text: "…"
✔ text + picture + speech: POST / → 200 in 27 ms
    status completed · tier light · credits 8 · text: "…" · image image/png · audio audio/wav
✔ no text and no files → 400: POST / → 400 in 9 ms
✔ a job id that is not one → 400: GET /jobs/not-a-job → 400 in 12 ms

All checks passed.
```

It never prints the key, polls queued jobs by itself, and exits with 1 if a check fails.

### 4.2 curl

```bash
# what the API offers
curl -sS "$OMNI_API/api/omnistack" -H "x-omnistack-url: $OMNISTACK_URL" -H "x-omnistack-key: $OMNISTACK_KEY"

# ask: text
curl -sS -X POST "$OMNI_API/api/omnistack" \
  -H "content-type: application/json" \
  -H "x-omnistack-url: $OMNISTACK_URL" -H "x-omnistack-key: $OMNISTACK_KEY" \
  -d '{"text":"In one sentence, what can you do?","outputs":["text"],"tier":"auto","max_tokens":200}'

# ask about a picture (multipart), and save the answer's picture
curl -sS -X POST "$OMNI_API/api/omnistack" \
  -H "x-omnistack-url: $OMNISTACK_URL" -H "x-omnistack-key: $OMNISTACK_KEY" \
  -F "text=What is in this photo? Then draw it as a poster" -F "outputs=text,image" -F "files=@photo.jpg" \
  -o answer.json
node -e "const a=require('./answer.json');require('fs').writeFileSync('poster.png',Buffer.from(a.output.image.data,'base64'))"

# a queued job
curl -sS "$OMNI_API/api/omnistack/jobs/467ca2701a5a4836be9b12b5610aeba3" -H "x-omnistack-url: $OMNISTACK_URL" -H "x-omnistack-key: $OMNISTACK_KEY"
```

Ready-made: [examples/omnistack/test-omnistack.sh](../examples/omnistack/test-omnistack.sh).

### 4.3 PowerShell

```powershell
$h = @{ 'x-omnistack-url' = $env:OMNISTACK_URL; 'x-omnistack-key' = $env:OMNISTACK_KEY }
Invoke-RestMethod "$env:OMNI_API/api/omnistack/health" -Headers $h

$body = @{ text = 'In one sentence, what can you do?'; outputs = @('text'); tier = 'auto'; max_tokens = 200 } | ConvertTo-Json
$a = Invoke-RestMethod -Method Post "$env:OMNI_API/api/omnistack" -Headers $h -ContentType 'application/json' -Body $body
$a.output.text
```

Ready-made: [examples/omnistack/test-omnistack.ps1](../examples/omnistack/test-omnistack.ps1).

### 4.4 VS Code (REST Client) or JetBrains (HTTP Client)

Open [examples/omnistack/omnistack.http](../examples/omnistack/omnistack.http) and press **Send Request**
above any request. It reads `OMNI_API`, `OMNISTACK_URL` and `OMNISTACK_KEY` from your environment.

### 4.5 Postman or Insomnia

Import [examples/omnistack/omnistack.postman_collection.json](../examples/omnistack/omnistack.postman_collection.json).
Set the collection variables `omniApi`, `omnistackUrl` and `omnistackKey` (keep the key in the
*Current value* column, so it's never synced). Every request has tests that check the status and the body.

### 4.6 Without Kaggle: the test server

To try all of this with no notebook running:

```bash
node apps/api/src/omnistack/mock.js --port 8790 --key omni_test                            # the test Omnistack
OMNISTACK_URL=http://127.0.0.1:8790 OMNISTACK_KEY=omni_test PORT=8787 node apps/api/src/server.js   # the Omni API
OMNI_API=http://127.0.0.1:8787 node examples/omnistack/test-omnistack.mjs --media
```

It answers like Omnistack with canned replies (`Omnistack (mock) heard: "…"`), a generated picture, a short
tone and a few bytes of video. Put `[slow]` in the text to get a queued job.

### 4.7 Inside the app: AI Studio → REST API

Say **"omnistack api"** (or "test the omnistack api", "api console"), or open **AI Studio** and its
**REST API** tab:

1. Pick an endpoint. POST endpoints come with an example body you can edit.
2. **Use my saved connection** sends your saved Omni token (`Authorization: Bearer`) and the URL and key
   saved on the Omnistack tab as headers. Turn it off to test the server's own settings, or paste a vault
   token. The key setup routes (§2.7) are in the list too.
3. **Send.** You see the status (green, amber for 202, red), the time, `Retry-After`, the JSON (long base64
   shortened), and pictures, sound and video as players. On a 202, **Poll this job** fills in the job id.
4. **Test it from outside** shows the same request as curl, PowerShell or JavaScript. **Copy** copies it
   with `$OMNISTACK_URL`, `$OMNISTACK_KEY`, `$OMNI_VAULT`, `$OMNI_TOKEN`, `$KAGGLE_API_TOKEN` and
   `$OMNISTACK_ADMIN_KEY` in place of your values, so a copied snippet never contains a key.

![AI Studio, the REST API tab: a request to the Omni API and its answer](screenshots/13-rest-api-console-desktop.jpg)

---

## 5. The Kaggle API: starting and stopping the notebook

The Kaggle API manages the notebook; it doesn't answer prompts. With the `kaggle` command (your token in
`~/.kaggle/kaggle.json`, or `KAGGLE_API_TOKEN`):

```bash
kaggle kernels status kumarandatascientist/omnistack-2-rest-api      # running, complete, error
kaggle kernels output kumarandatascientist/omnistack-2-rest-api -p ./out   # its log and files (the URL is printed in the log)
kaggle kernels pull kumarandatascientist/omnistack-2-rest-api -p ./nb -m  # the notebook and its settings
kaggle kernels push -p ./nb                                           # run it again (a new run gives a new URL)
```

Inside the app, the **Kaggle** window (AI pack) does the same through the Omni API's Kaggle relay
(`POST /api/kaggle/relay/:service/:method`, for example `kernels.KernelsApiService/SaveKernel` to push and
`…/GetKernelSessionStatus` for the status), with your Kaggle token kept in your browser.

The flow end to end:

1. `kaggle kernels push` (or **Run on Kaggle** in the app) starts notebook 2 with Internet on.
2. The notebook prints `https://….ngrok-free.app` and an `omni_…` key.
3. Save both in **AI Studio → Omnistack → Key setup** (or **Auto setup** with your Kaggle key), or set them as `OMNISTACK_URL` / `OMNISTACK_KEY` on the Omni API.
4. Check with `GET /api/omnistack/health`, then ask with `POST /api/omnistack`.

---

## 6. Code map

| What | File |
|---|---|
| The Omni API routes | `apps/api/src/omnistack/index.js` |
| The call to the Kaggle server (body, auth, polling, URL check) | `apps/api/src/omnistack/upstream.js` |
| The vault | `apps/api/src/omnistack/vault.js` |
| Key setup routes (`/api/keys`) | `apps/api/src/keys.js` |
| Sealed Omni tokens | `apps/api/src/tokens.js` |
| Kaggle: check a key, find the tunnel URL | `apps/api/src/kaggle.js` |
| The app's Key setup | `apps/web/src/ai/omnikeys.js`, `apps/web/src/packs/omni_ai_pack/KeySetup.jsx` |
| The test server | `apps/api/src/omnistack/mock.js` |
| The app's client (`ask`, `status`, `health`) | `apps/web/src/ai/omnistack.js` |
| The REST API console | `apps/web/src/ai/restconsole.js`, `apps/web/src/packs/omni_ai_pack/ApiConsole.jsx` |
| External tests | `examples/omnistack/` |
| Unit tests | `apps/api/test/omnistack.test.js`, `apps/api/test/keys.test.js`, `apps/web/test/restconsole.test.js`, `apps/web/test/omnikeys.test.js` |
| End-to-end | `e2e/omnistack.spec.js`, `e2e/keys.spec.js` |

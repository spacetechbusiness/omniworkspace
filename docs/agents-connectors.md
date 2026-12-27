# AI agents, web search and connectors (MCP and UTCP)

How the app's internal AI agents work, how they search the web, and how they find, ask about and
connect outside tools (MCP servers and UTCP manuals). Every agent runs on **Omnistack**, your
model on Kaggle: see [omnistack.md](omnistack.md) to connect it.

---

## 1. The agents

A request typed in **AI chat** (or said as "ask ai …", "computer, …") goes through these steps,
fastest first:

| Step | What happens | Time |
|---|---|---|
| 1. Fast path | A short command (at most 8 words, no "and / then / also", rules confidence ≥ 0.9) runs at once with no AI call: "open notes", "new chart". | milliseconds |
| 2. Rules | Commands the rules engine knows run on the device. | milliseconds |
| 3. One agent | Anything else goes to an agent: Omnistack with the tools of the chosen component. It answers, or asks for tools with `CALL name {json}` lines; the app runs them and sends the results back, for up to the step limit. | one Omnistack call per step |
| 4. A team (when **Team** is ticked and web tools are on) | Omnistack first splits the request into at most 4 tasks (`TASK research: …`, `TASK board: …`). **Research** agents run **in parallel** with web tools only; **board** agents then run in order, with the research findings, and change the board. One task means one agent, with no extra planning call. | |

![AI chat answering through Omnistack, with Team ticked](screenshots/12-ai-chat-desktop.jpg)

Speed rules that apply at every step:

- **Read-only tool calls in one step run in parallel** (e.g. three `web_search` calls at once).
  Tools that change something run one after another, in the order asked.
- The chat shows each agent's tag (research / board) and its tool calls as they run.
- The **Stop** button stops the agents through an abort signal; no new calls start.

Components (AI Studio → Components) choose the tool groups an agent may use: `workspace`, `data`,
`office`, `planner`, `mcp`, `web`. Templates include **Ship computer** (everything, web included)
and **Researcher** (web tools, no board changes).

### What the agents know

Every agent knows the whole app without being taught. Its instructions are built each time from
the app's own guide (`apps/web/src/ai/manual.js`):

- one line per feature (the Assistant's lessons): what it is, what to say, what to show with the hands;
- every hand gesture and what it does;
- the agent's own tools.

The read-only tool **`app_guide`** gives the full steps of one feature ("calendar", "sign talk",
"omnistack"), every voice command ("voice") or every gesture ("gestures"). A feature added to the
lessons, or a phrase added to the command list, is known to every agent on its next run. And because
an agent acts through `run_command`, it can do anything a person can say or type.

### Fully autonomous agents

| | Asks before | Turn it on |
|---|---|---|
| **Ask** (default) | every change | |
| **Autonomous** | only deleting, removing, resetting, rejecting or revoking, and connecting a new MCP / UTCP server | say **"autonomous mode on"** (or "fully autonomous", "autopilot", "let the agents work on their own"); or tick **Autonomous** in AI chat, or in AI Studio → AI components |

In autonomous mode an agent plans the whole job, carries it out step by step (up to 16 steps instead
of 8), checks the board after each change, and stops when the outcome is met. Say **"autonomous mode
off"** or "agents ask first" to go back; **Stop** in AI chat stops it at once. A component with "ask
before changes" turned off is autonomous too, and it now also asks before deleting. The digital twin's
**auto** mode uses the same instructions.

### Voice and hands drive the AI

| You | The AI |
|---|---|
| Say "ask ai …", "computer, …", "hey omni …" | AI chat opens with your request; the agents run it |
| Say "voice mode" | a spoken conversation; answers in text, speech, pictures, video |
| Say "what am I looking at", "read this" | Live view: Omnistack looks through the camera |
| Hold 🤙 (thumb + little finger) | listen once, then speak your request |
| Sign talk: hand signs | become messages, and create / update / delete actions |
| Clap two open hands | voice to action on / off (sentences the rules can't read go to Omnistack) |

Code: `apps/web/src/ai/agent.js` (the loop, parallel calls, consent), `apps/web/src/ai/team.js`
(planning and the team), `apps/web/src/ai/tools.js` (the tools), `apps/web/src/ai/manual.js`
(what the agents know, which calls wait for the person), `AIChatApp.jsx` (fast path, consent
card, autonomy).

---

## 2. Web search

Agents have four web tools:

| Tool | What it does | Changes anything? |
|---|---|---|
| `web_search` | Search results: title, link, snippet | no |
| `read_page` | The readable text of one page (scripts, styles and markup removed) | no |
| `find_connectors` | MCP servers and UTCP manuals at a link, or in the public MCP registry for some words | no |
| `connect_connector` | Adds one found connector, **after you approve** (§4) | yes |

The search runs on the **Omni API**, not in the browser, so it works the same on every device and
no search keys reach the browser.

| Engine | Used when | Key |
|---|---|---|
| Brave Search API | `BRAVE_API_KEY` is set | your Brave key |
| SearXNG | `SEARXNG_URL` is set (your own instance) | none |
| DuckDuckGo (HTML) | always, after the above | none |
| Wikipedia | always, last | none |

They are tried in that order; the first that answers wins. Results and pages are cached on the
server for a short time.

### Server settings

| Variable | Default | Meaning |
|---|---|---|
| `WEB_ENABLED` | `true` | `false` turns off web search, page reading and discovery (the three routes answer 404; the rest of the API is not affected) |
| `WEB_RATE_LIMIT` | `40` | Requests per minute per client, for these routes only |
| `BRAVE_API_KEY` | – | Use Brave Search first |
| `SEARXNG_URL` | – | Use your SearXNG instance |

### Routes

| Route | Returns |
|---|---|
| `GET /api/web/search?q=…&n=8` | `{query, engine, results: [{title, url, snippet}]}` (at most 20 results) |
| `GET /api/web/read?url=…` | `{url, title, text}`; `cached: true` on a repeat |
| `GET /api/discover?url=…` | `{url, candidates: [...]}`, found at that link |
| `GET /api/discover?q=…` | `{q, candidates: [...]}`, from the MCP registry |

### Safety

- Only public `http(s)` addresses are fetched. Every redirect hop is checked again, so a public
  link can't redirect to a private address (`localhost`, `10.x`, `192.168.x`, cloud metadata).
- Each fetch has a time limit and a size limit.
- A page can't call tools by itself: only the model can ask for a tool, and anything that changes
  the board runs through the normal rules, while connecting a tool always asks you (§4).

---

## 3. Connectors: MCP and UTCP

| | MCP | UTCP |
|---|---|---|
| What it is | Model Context Protocol: a server that lists tools and runs them | Universal Tool Calling Protocol: a JSON **manual** that describes tools as ordinary HTTP calls |
| Version | `2025-06-18` (the current spec), with version negotiation: the app sends the newest it knows and accepts what the server answers | `utcp_version` 1.x manuals; older v0 manuals (`tool_provider`) are read too |
| Transport | Streamable HTTP (one HTTPS endpoint). The older SSE-only servers are listed as **not supported** | HTTPS calls to the API the manual describes |
| Auth | None, a bearer token, or OAuth (OAuth servers are found but need a token pasted for now) | None, an API key (query or `Authorization` header), or basic auth. OAuth2 manuals are refused for now |
| How a call goes | Browser → Omni API relay → the MCP server | Browser → Omni API relay → the API the manual points at |

**About "UDP".** A browser can't send raw UDP packets, and the Android and iPhone apps run the
same web code, so UDP isn't used. The protocol for describing tools as direct API calls is
**UTCP**, and that is what the app supports, alongside MCP. Both run over HTTPS, so they work on
every device the app runs on.

### Which tools can change things

- MCP tools follow the server's hints (`readOnlyHint`); without one, a tool counts as one that
  changes things.
- UTCP tools count as read-only only if they are HTTP `GET`, or tagged read-only. Every other
  method, and any non-HTTP call, counts as one that changes things.
- Tools that change things run one at a time, in order, and are logged.

---

## 4. Finding connectors, and your approval

The app can find connectors by itself and **never connects one without asking you**.

### Where they are found

From a link (`/api/discover?url=https://example.com`), the server checks:

1. the link itself (is it an MCP endpoint, or a UTCP manual?),
2. `/mcp` and `/utcp`,
3. `/.well-known/utcp`, `/.well-known/utcp.json`,
4. `/.well-known/mcp`, `/.well-known/mcp.json`, `/.well-known/mcp/server.json`,
5. links in the page's HTML that point to any of those.

From words (`/api/discover?q=weather`): the public MCP registry,
`https://registry.modelcontextprotocol.io`. Only servers with a remote Streamable HTTP address are
listed; addresses with placeholders in them are skipped.

![Discover in AI Studio: two example connectors waiting for your choice (examples, not real services)](screenshots/50-connectors-discover-desktop.jpg)

### Asking you

When a connector is found (by an agent's `find_connectors`, or in **AI Studio → Connectors →
Discover**), you see its name, address, protocol (MCP / UTCP), version, tools and auth, and three
buttons:

| Button | What happens |
|---|---|
| **Connect** | Added to your connectors and saved with your settings. Its tools are available to agents from the next step on. |
| **Connect once** | Added for this session only: not saved, not exported, gone after a reload. |
| **Don't connect** | Not added. The app remembers that you said no, and won't suggest it again (AI Studio → Connectors → **Forget that list** clears it). The agent is told "The user chose Don't connect" and carries on without it. |

Rules that always hold:

- `connect_connector` **always** asks, even inside a team or a long agent run. If there's no one to
  ask (no approval card on screen), the answer is "Don't connect".
- Tokens you paste for a connector stay in this browser. They are never written into workspaces,
  `.omniws` exports, the cloud or share links.
- A connector you approved can be turned off or removed at any time in AI Studio → Connectors.

Code: `apps/api/src/web.js` (search, read, discovery), `apps/web/src/ai/web.js` (client),
`apps/web/src/ai/utcp.js` (reading manuals, building calls), `apps/web/src/ai/mcp.js` (MCP
client), `AIStudioApp.jsx` (Discover).

---

## 5. On each device

Agents, web search and connectors work the same on every device: the work runs on Omnistack and
the Omni API, and the device only shows the results and the approval card. See
[devices-and-glasses.md](devices-and-glasses.md).

---

## 6. Tests

- `apps/api/test/websearch.test.js`: the search parsers, caching, page reading with redirects and
  private addresses refused, discovery at a link, the registry, and that `WEB_ENABLED` and the rate
  limit touch only these routes.
- `apps/web/test/agents-connectors.test.js`: reading UTCP manuals and building calls, discovery
  queries, the team plan, parallel read-only calls, and the three consent answers.

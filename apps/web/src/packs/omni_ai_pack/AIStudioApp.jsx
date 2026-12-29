import { useEffect, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { PROVIDERS, BYOK_PROVIDERS, PROVIDER_IDS, providerOf, listModels, pickLatest } from '../../ai/providers.js';
import { health, status } from '../../ai/omnistack.js';
import { loadSecrets, setKey, getKey, setMcpToken, getMcpToken, forgetAll, mask, saveSecrets } from '../../ai/keys.js';
import { McpClient } from '../../ai/mcp.js';
import { COMPONENT_TEMPLATES, TOOL_GROUPS, DEFAULT_SYSTEM, connectorFrom, utcpTools } from '../../ai/tools.js';
import { discover, discoverQuery, candidateKey, webReady } from '../../ai/web.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';
import { ApiConsole } from './ApiConsole.jsx';
import { KeySetup } from './KeySetup.jsx';

let n = 0;
const id = (p) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

/**
 * AI Studio: pick the AI (Omnistack, your model on Kaggle, or Claude, OpenAI, Gemini or Grok with your
 * own key), connect Omnistack (its tunnel URL and omni_… key), connect
 * MCP servers, and build custom AI components (name + tier + instructions + which tools it may use).
 * The URL and key stay in this browser and are never exported.
 */
export function AIStudioApp({ win, executor }) {
  const [tab, setTab] = useState(win?.props?.tab || 'keys');
  // "omnistack api" while the studio is open: switch to the asked tab
  const asked = win?.props?.tab;
  const nonce = win?.props?.nonce;
  useEffect(() => {
    if (asked) setTab(asked);
  }, [asked, nonce]);
  return (
    <div className="app aistudio">
      <nav className="tabs" role="tablist">
        {[
          ['keys', 'AI & keys'],
          ['mcp', 'Connectors'],
          ['components', 'AI components'],
          ['api', 'REST API'],
        ].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} data-testid={`studio-${k}`}>
            {label}
          </button>
        ))}
      </nav>
      <div className="studio-body" data-own-wheel>
        {tab === 'keys' && <Keys />}
        {tab === 'mcp' && <Mcp />}
        {tab === 'components' && <Components executor={executor} />}
        {tab === 'api' && <ApiConsole />}
      </div>
    </div>
  );
}

function Keys() {
  const { state, dispatch } = useStore();
  const ai = state.settings.ai || {};
  const [secrets, setSecrets] = useState(loadSecrets);
  const [url, setUrl] = useState(getKey('omnistackUrl'));
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState('');
  const [tiers, setTiers] = useState(null);
  const setAi = (patch) => dispatch({ type: 'settings', settings: { ai: { ...ai, ...patch } } });
  const tier = ai.models?.omnistack || 'auto';

  const save = () => {
    const u = url.trim().replace(/\/+$/, '');
    if (u && !/^https?:\/\//i.test(u)) return setMsg('The Omnistack URL starts with https:// (the tunnel URL the notebook prints).');
    setKey('omnistackUrl', u, secrets.remember);
    if (draft) setKey('omnistack', draft.trim(), secrets.remember);
    setDraft('');
    setSecrets(loadSecrets());
    setMsg(`Omnistack connection saved ${secrets.remember ? 'on this device' : 'for this tab only'}.`);
  };
  const test = async () => {
    setMsg('Asking Omnistack…');
    try {
      const st = await status(state.settings);
      const h = await health(state.settings);
      setTiers(h.tiers || []);
      setMsg(`Connected${st.connected?.from === 'server' ? ' (through this API server\'s own Omnistack settings)' : ''}: ${h.status}, tiers ${(h.tiers || []).join(', ') || 'none'}${h.loaded ? `, ${h.loaded} loaded` : ''}, ${h.queued ?? 0} queued.`);
    } catch (e) {
      setMsg(`Omnistack: ${e.message}`);
    }
  };

  return (
    <div className="studio-keys">
      <ChooseAI secrets={secrets} onSaved={() => setSecrets(loadSecrets())} />
      <p className="muted small">
        <b>Omnistack</b> is your own model on Kaggle. Run the notebook <a href={PROVIDERS.omnistack.keyUrl} target="_blank" rel="noreferrer">omnistack-2-rest-api</a>, then paste the tunnel URL it prints and an <code>omni_…</code> API key. Requests go from this browser to the Omni API, which forwards them to Omnistack. The URL and key stay in this browser ({secrets.remember ? 'localStorage' : 'sessionStorage, cleared when the tab closes'}) and are never saved into workspaces or .omniws files. Leave them empty when the API server has its own Omnistack settings.
      </p>
      <KeySetup onSaved={() => { setSecrets(loadSecrets()); setUrl(getKey('omnistackUrl')); }} />
      <label className="row small">
        <input type="checkbox" checked={!!secrets.remember} onChange={(e) => { const s2 = { ...loadSecrets(), remember: e.target.checked }; saveSecrets(s2); setSecrets(loadSecrets()); }} data-testid="keys-remember" /> Remember on this device
      </label>
      <fieldset className="provider current">
        <legend>Omnistack (Kaggle): connection in this browser</legend>
        <div className="row">
          <input className="grow" type="url" placeholder="https://….ngrok-free.app" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Omnistack URL" data-testid="omnistack-url" />
        </div>
        <div className="row">
          <input className="grow" type="password" autoComplete="off" placeholder={secrets.keys?.omnistack ? `saved ${mask(secrets.keys.omnistack)}` : 'omni_… API key'} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Omnistack API key" data-testid="key-omnistack" />
          <button className="btn" onClick={save} data-testid="omnistack-save">Save</button>
          <button className="tool" onClick={test} data-testid="omnistack-test">Test connection</button>
        </div>
        <div className="row small">
          <label>
            Tier{' '}
            <select value={tier} onChange={(e) => setAi({ models: { ...(ai.models || {}), omnistack: e.target.value } })} data-testid="omnistack-tier">
              {PROVIDERS.omnistack.models.map((t) => <option key={t} value={t}>{t}{tiers && t !== 'auto' && !tiers.includes(t) ? ' (not running)' : ''}</option>)}
            </select>
          </label>
          <span className="muted">auto = light on a CPU session, high on a GPU session</span>
        </div>
      </fieldset>
      <div className="row">
        <span className="spacer" />
        <button className="tool danger" onClick={() => { forgetAll(); setSecrets(loadSecrets()); setUrl(''); setMsg('All keys and tokens forgotten.'); }}>Forget all keys</button>
      </div>
      {msg && <p className="statusline" role="status" data-testid="omnistack-status">{msg}</p>}
    </div>
  );
}

/**
 * Which AI answers (chat, agents, the twin, AI diagrams), and the bring-your-own-key providers:
 * key, model ("latest" = the newest the provider lists for this key) and a model list. Keys stay in
 * this browser. Voice mode, Live view and Sign talk's pictures stay on Omnistack (multimodal).
 */
function ChooseAI({ secrets, onSaved }) {
  const { state, dispatch } = useStore();
  const ai = state.settings.ai || {};
  const current = providerOf(state.settings);
  const [drafts, setDrafts] = useState({});
  const [lists, setLists] = useState({});
  const [msg, setMsg] = useState({});
  const setAi = (patch) => dispatch({ type: 'settings', settings: { ai: { ...ai, ...patch } } });
  const setModel = (p, m) => setAi({ models: { ...(ai.models || {}), [p]: m } });
  const say = (p, text) => setMsg((m) => ({ ...m, [p]: text }));

  const save = (p) => {
    const k = (drafts[p] || '').trim();
    if (!k) return say(p, 'Paste the key first.');
    setKey(p, k, secrets.remember);
    setDrafts((d) => ({ ...d, [p]: '' }));
    onSaved();
    say(p, `Key saved ${secrets.remember ? 'on this device' : 'for this tab only'}.`);
    if (current === 'omnistack') setAi({ provider: p });
  };
  const load = async (p) => {
    say(p, 'Asking for the models…');
    try {
      const ids = await listModels(p, { settings: state.settings });
      setLists((l) => ({ ...l, [p]: ids }));
      say(p, `${ids.length} models. Latest: ${pickLatest(p, ids) || 'none found'}.`);
    } catch (e) {
      say(p, e.message);
    }
  };

  return (
    <fieldset className="provider choose-ai" data-testid="choose-ai">
      <legend>AI that answers</legend>
      <div className="seg ai-seg" role="radiogroup" aria-label="AI that answers">
        {PROVIDER_IDS.map((p) => {
          const ok = p === 'omnistack' || !!secrets.keys?.[p];
          return (
            <button key={p} role="radio" aria-checked={current === p} className={current === p ? 'on' : ''} onClick={() => setAi({ provider: p })} title={ok ? PROVIDERS[p].label : `${PROVIDERS[p].label}: add its key below first`} data-testid={`ai-pick-${p}`}>
              {PROVIDERS[p].label.replace(/ \(.*\)$/, '')}{ok ? '' : ' ·'}
            </button>
          );
        })}
      </div>
      <p className="muted small">Chat, agents, the twin and AI diagrams use this one. Voice mode, Live view and pictures always use Omnistack. Keys stay in this browser and are never exported.</p>
      {BYOK_PROVIDERS.map((p) => {
        const meta = PROVIDERS[p];
        const model = ai.models?.[p] || meta.model;
        const options = [...new Set(['latest', ...meta.models, ...(lists[p] || []), model])];
        return (
          <details key={p} className="byok" open={current === p} data-testid={`byok-${p}`}>
            <summary>
              <b>{meta.label}</b> <span className="muted small">{secrets.keys?.[p] ? `key ${mask(secrets.keys[p])} · ${model}` : 'no key yet'}</span>
            </summary>
            <div className="row">
              <input className="grow" type="password" autoComplete="off" placeholder={secrets.keys?.[p] ? `saved ${mask(secrets.keys[p])}` : `${meta.keyHint} API key`} value={drafts[p] || ''} onChange={(e) => setDrafts((d) => ({ ...d, [p]: e.target.value }))} aria-label={`${meta.label} API key`} data-testid={`key-${p}`} />
              <button className="btn" onClick={() => save(p)} data-testid={`key-save-${p}`}>Save</button>
            </div>
            <div className="row small">
              <label>
                Model{' '}
                <select value={model} onChange={(e) => setModel(p, e.target.value)} data-testid={`model-${p}`}>
                  {options.map((m) => <option key={m} value={m}>{m === 'latest' ? 'latest (newest for this key)' : m}</option>)}
                </select>
              </label>
              <button className="tool" disabled={!secrets.keys?.[p]} onClick={() => load(p)} data-testid={`models-${p}`}>List models</button>
              <a className="muted" href={meta.keyUrl} target="_blank" rel="noreferrer">get a key</a>
            </div>
            {msg[p] && <p className="statusline small" role="status" data-testid={`byok-status-${p}`}>{msg[p]}</p>}
          </details>
        );
      })}
      {FEATURES.relay && (
        <label className="small">
          <input type="checkbox" checked={!!ai.relay} onChange={(e) => setAi({ relay: e.target.checked })} data-testid="ai-relay" /> Send AI and MCP calls through my Omni API relay (for providers or servers that refuse browser requests; it stores nothing)
        </label>
      )}
    </fieldset>
  );
}

function Mcp() {
  const { state, dispatch } = useStore();
  const [form, setForm] = useState({ name: '', url: '', token: '' });
  const [status, setStatus] = useState({});
  const relay = FEATURES.relay && state.settings.ai?.relay ? apiBase(state.settings) : '';

  if (!FEATURES.mcp) return <p className="muted">MCP is not part of the {FEATURES.label} edition.</p>;

  const add = (e) => {
    e.preventDefault();
    let url;
    try {
      url = new URL(form.url);
      if (!/^https?:$/.test(url.protocol)) throw new Error('http(s) only');
    } catch {
      setStatus({ form: 'Enter a full http(s) URL of a Streamable HTTP MCP endpoint.' });
      return;
    }
    const sid = id('mcp');
    const name = (form.name || url.hostname).replace(/[^\w-]+/g, '_').slice(0, 24);
    dispatch({ type: 'mcpServer', server: { id: sid, name, url: url.href, enabled: true } });
    if (form.token) setMcpToken(sid, form.token);
    setForm({ name: '', url: '', token: '' });
    setStatus({});
  };
  const test = async (srv) => {
    setStatus((s) => ({ ...s, [srv.id]: 'connecting…' }));
    try {
      if (srv.protocol === 'utcp') {
        const tools = await utcpTools(srv, { relay });
        setStatus((s) => ({ ...s, [srv.id]: `${tools.length} callable tools: ${tools.slice(0, 6).map((t) => t.name).join(', ')}` }));
        return;
      }
      const url = relay ? `${relay}/api/mcp/relay?url=${encodeURIComponent(srv.url)}` : srv.url;
      const c = new McpClient({ url, token: getMcpToken(srv.id), name: srv.name });
      const tools = await c.listTools();
      setStatus((s) => ({ ...s, [srv.id]: `${tools.length} tools: ${tools.slice(0, 6).map((t) => t.name).join(', ')}${tools.length > 6 ? '…' : ''}` }));
    } catch (e) {
      setStatus((s) => ({ ...s, [srv.id]: `failed: ${e.message}` }));
    }
  };

  return (
    <div className="studio-mcp">
      <Discover />
      <h4>Connected</h4>
      <p className="muted small">MCP servers (Streamable HTTP) and UTCP manuals (tools that call their own HTTP APIs). AI components that include “MCP” may call their tools; each call that changes something asks you first. Tokens stay in this browser.</p>
      <ul className="mcp-list">
        {state.mcpServers.map((m) => (
          <li key={m.id}>
            <label>
              <input type="checkbox" checked={m.enabled !== false} onChange={(e) => dispatch({ type: 'mcpServer', server: { id: m.id, enabled: e.target.checked } })} /> <strong>{m.name}</strong> <span className="pill small">{(m.protocol || 'mcp').toUpperCase()}{m.once ? ' · this session' : ''}</span>
            </label>
            <code className="small">{m.url}</code>
            <span className="spacer" />
            <button className="tool" onClick={() => test(m)}>Test</button>
            <button className="tool danger" onClick={() => dispatch({ type: 'removeMcpServer', id: m.id })}>Remove</button>
            {status[m.id] && <div className="small muted">{status[m.id]}</div>}
          </li>
        ))}
        {!state.mcpServers.length && <li className="muted">No servers yet.</li>}
      </ul>
      <form className="mcp-form" onSubmit={add}>
        <input placeholder="name (e.g. github)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="https://…/mcp" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} data-testid="mcp-url" required />
        <input type="password" autoComplete="off" placeholder="bearer token (optional)" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} />
        <button className="btn" type="submit" data-testid="mcp-add">Add server</button>
      </form>
      {status.form && <p className="error">{status.form}</p>}
    </div>
  );
}

/**
 * Find MCP servers and UTCP manuals from a link (the site, its docs, or the endpoint) or from words
 * (the public MCP registry). Finding connects nothing: each result asks Connect, Connect once (this
 * session only, never saved) or Don't connect (remembered, so it is not offered again).
 */
function Discover() {
  const { state, dispatch } = useStore();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState('');
  const [tokens, setTokens] = useState({});
  const declined = new Set(state.settings.connectorsDeclined || []);
  const have = new Set(state.mcpServers.map((m) => candidateKey({ kind: m.protocol || 'mcp', url: m.url })));

  const find = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setMsg('Looking…');
    try {
      const r = await discover(discoverQuery(q), { settings: state.settings });
      setList(r.candidates);
      const hidden = r.candidates.filter((c) => declined.has(candidateKey(c))).length;
      setMsg(r.candidates.length ? `Found ${r.candidates.length}${hidden ? ` (${hidden} you chose not to connect are hidden)` : ''}. Nothing is connected until you choose.` : 'No MCP or UTCP endpoints found. Try the provider\'s docs page, or other words.');
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };
  const connect = (c, once) => {
    const server = connectorFrom(c, { once });
    dispatch({ type: 'mcpServer', server });
    if (tokens[c.url]) setMcpToken(server.id, tokens[c.url]);
    setMsg(`Connected ${server.name}${once ? ' for this session' : ''}. Turn on “MCP” in an AI component to use its tools.`);
  };
  const refuse = (c) => {
    dispatch({ type: 'settings', settings: { connectorsDeclined: [...new Set([...(state.settings.connectorsDeclined || []), candidateKey(c)])].slice(-200) } });
    setMsg(`Not connected: ${c.name}. It will not be offered again (forget the list below to undo).`);
  };
  const shown = (list || []).filter((c) => !declined.has(candidateKey(c)));

  return (
    <section className="discover" data-testid="discover">
      <h4>Discover</h4>
      <p className="muted small">Paste a link (a site, an API's docs, an MCP endpoint or a UTCP manual), or words such as “github” or “weather”. The Omni API looks for MCP and UTCP endpoints there, or in the public MCP registry. {webReady(state.settings) ? '' : 'This needs the Omni API (server edition).'}</p>
      <form className="row" onSubmit={find}>
        <input className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="https://example.com or “weather”" aria-label="Link or words" data-testid="discover-q" />
        <button className="btn" type="submit" disabled={busy} data-testid="discover-find">{busy ? 'Looking…' : 'Find'}</button>
      </form>
      {msg && <p className="statusline small" role="status" data-testid="discover-status">{msg}</p>}
      <ul className="mcp-list">
        {shown.map((c) => {
          const k = candidateKey(c);
          return (
            <li key={k} className="candidate" data-testid="discover-item">
              <div>
                <span className="pill small">{c.kind.toUpperCase()}</span> <strong>{c.name}</strong> {c.version && <span className="muted small">{c.version}</span>}
                <div><code className="small">{c.url}</code></div>
                {c.description && <div className="small">{c.description}</div>}
                {c.tools?.length > 0 && <div className="muted small">tools: {c.tools.slice(0, 8).join(', ')}{c.toolCount > 8 ? '…' : ''}</div>}
                <div className="muted small">found via {c.source}{c.auth && c.auth !== 'none' ? ` · needs ${c.auth === 'oauth' ? 'a sign-in (OAuth is not supported yet; a token may work)' : 'a token or key'}` : ''}{c.supported === false ? ' · old SSE transport: not supported' : ''}</div>
              </div>
              {have.has(k) ? (
                <span className="muted small">connected</span>
              ) : (
                <div className="row small">
                  {c.auth && c.auth !== 'none' && <input type="password" autoComplete="off" placeholder="token / key (optional)" value={tokens[c.url] || ''} onChange={(e) => setTokens({ ...tokens, [c.url]: e.target.value })} aria-label={`Token for ${c.name}`} />}
                  <button className="btn" disabled={c.supported === false} onClick={() => connect(c, false)} data-testid="discover-connect">Connect</button>
                  <button className="tool" disabled={c.supported === false} onClick={() => connect(c, true)} data-testid="discover-once">Connect once</button>
                  <button className="tool" onClick={() => refuse(c)} data-testid="discover-no">Don't connect</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {declined.size > 0 && (
        <p className="muted small">
          {declined.size} chosen not to connect. <button className="tool" onClick={() => dispatch({ type: 'settings', settings: { connectorsDeclined: [] } })} data-testid="discover-forget">Forget that list</button>
        </p>
      )}
    </section>
  );
}

function Components({ executor }) {
  const { state, dispatch } = useStore();
  const ai = state.settings.ai || {};
  const blank = { name: '', icon: '✺', provider: '', model: '', system: DEFAULT_SYSTEM, purpose: '', intent: '', outcome: '', groups: ['workspace'], ask: true };
  const [edit, setEdit] = useState(null);
  const groups = { ...TOOL_GROUPS, ...(FEATURES.mcp ? { mcp: 'Tools from your MCP servers' } : {}) };

  const save = (e) => {
    e.preventDefault();
    const c = { ...edit, id: edit.id || id('ai'), name: edit.name.trim() || 'My AI' };
    dispatch({ type: 'aiComponent', component: c });
    setEdit(null);
  };

  if (edit) {
    return (
      <form className="comp-form" onSubmit={save} data-testid="comp-form">
        <div className="row">
          <input className="icon-input" maxLength={2} value={edit.icon} onChange={(e) => setEdit({ ...edit, icon: e.target.value })} aria-label="Icon" />
          <input className="grow" placeholder="Component name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="comp-name" />
        </div>
        <div className="row small">
          <label>
            AI{' '}
            <select value={PROVIDERS[edit.provider] ? edit.provider : ''} onChange={(e) => setEdit({ ...edit, provider: e.target.value, model: '' })} aria-label="AI for this component" data-testid="comp-provider">
              <option value="">default ({PROVIDERS[ai.provider || 'omnistack']?.label.replace(/ \(.*\)$/, '')})</option>
              {PROVIDER_IDS.map((p) => <option key={p} value={p}>{PROVIDERS[p].label}</option>)}
            </select>
          </label>
          <label>
            {edit.provider === 'omnistack' || !edit.provider ? 'Tier' : 'Model'}{' '}
            {edit.provider && edit.provider !== 'omnistack' ? (
              <input value={edit.model || ''} placeholder={ai.models?.[edit.provider] || PROVIDERS[edit.provider].model} onChange={(e) => setEdit({ ...edit, model: e.target.value.trim() })} aria-label="Model" />
            ) : (
              <select value={PROVIDERS.omnistack.models.includes(edit.model) ? edit.model : ''} onChange={(e) => setEdit({ ...edit, model: e.target.value })} aria-label="Omnistack tier">
                <option value="">default ({ai.models?.omnistack || 'auto'})</option>
                {PROVIDERS.omnistack.models.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
          </label>
        </div>
        <div className="comp-brief">
          <label>
            Purpose <span className="muted small">why this component exists</span>
            <input value={edit.purpose || ''} onChange={(e) => setEdit({ ...edit, purpose: e.target.value })} placeholder="e.g. Prepare investor updates from the board" data-testid="comp-purpose" />
          </label>
          <label>
            Intent <span className="muted small">what you want from it each time</span>
            <input value={edit.intent || ''} onChange={(e) => setEdit({ ...edit, intent: e.target.value })} placeholder="e.g. Summarise this month's numbers and risks" data-testid="comp-intent" />
          </label>
          <label>
            Outcome <span className="muted small">what done looks like (it checks itself against this)</span>
            <input value={edit.outcome || ''} onChange={(e) => setEdit({ ...edit, outcome: e.target.value })} placeholder="e.g. A one-page doc with 3 KPIs and next steps" data-testid="comp-outcome" />
          </label>
        </div>
        <textarea rows={6} value={edit.system} onChange={(e) => setEdit({ ...edit, system: e.target.value })} aria-label="Instructions" />
        <div className="row small wrap">
          {Object.entries(groups).map(([g, desc]) => (
            <label key={g} title={desc}>
              <input type="checkbox" checked={edit.groups.includes(g)} onChange={(e) => setEdit({ ...edit, groups: e.target.checked ? [...edit.groups, g] : edit.groups.filter((x) => x !== g) })} /> {g}
            </label>
          ))}
          <label>
            <input type="checkbox" checked={edit.ask !== false} onChange={(e) => setEdit({ ...edit, ask: e.target.checked })} /> ask before changes
          </label>
        </div>
        <div className="row">
          <button className="btn" type="submit" data-testid="comp-save">Save component</button>
          <button className="tool" type="button" onClick={() => setEdit(null)}>Cancel</button>
        </div>
      </form>
    );
  }

  return (
    <div className="studio-comps">
      <p className="muted small">Build your own AI component: instructions, a model, and the tools it may use. It opens as its own window and can be exported with the workspace. Every component knows all the app's features, voice phrases and hand gestures (built from the app's own guide each time it runs).</p>
      <label className="row small" title="Or say: autonomous mode on / autonomous mode off">
        <input type="checkbox" checked={ai.autonomy === 'auto'} onChange={(e) => dispatch({ type: 'settings', settings: { ai: { ...ai, autonomy: e.target.checked ? 'auto' : 'ask' } } })} data-testid="studio-autonomy" /> Fully autonomous agents: carry whole jobs through without asking (deleting, resetting and new connectors still ask)
      </label>
      <div className="row wrap">
        <button className="btn" onClick={() => setEdit(blank)} data-testid="comp-new">New component</button>
        {COMPONENT_TEMPLATES.map((t) => (
          <button key={t.name} className="tool" onClick={() => setEdit({ ...blank, ...t, name: `${t.name}` })}>From “{t.name}”</button>
        ))}
      </div>
      <ul className="comp-list">
        {state.aiComponents.map((c) => (
          <li key={c.id}>
            <span className="win-icon g-ai">{c.icon || '✺'}</span>
            <strong>{c.name}</strong>
            <span className="muted small" title={[c.purpose, c.intent, c.outcome].filter(Boolean).join(' · ')}>{c.purpose ? `${c.purpose.slice(0, 60)}${c.purpose.length > 60 ? '…' : ''}` : (c.groups || []).join(' · ')}</span>
            <span className="spacer" />
            <button className="tool" onClick={() => dispatch({ type: 'open', kind: 'ai', title: `AI · ${c.name}`, props: { componentId: c.id } })}>Open</button>
            <button className="tool" onClick={() => setEdit(c)}>Edit</button>
            <button className="tool danger" onClick={() => dispatch({ type: 'removeAiComponent', id: c.id })}>Delete</button>
          </li>
        ))}
        {!state.aiComponents.length && <li className="muted">No custom components yet.</li>}
      </ul>
    </div>
  );
}

import { useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { PROVIDERS, listModels } from '../../ai/providers.js';
import { loadSecrets, setKey, getKey, setMcpToken, getMcpToken, forgetAll, mask, saveSecrets } from '../../ai/keys.js';
import { McpClient } from '../../ai/mcp.js';
import { COMPONENT_TEMPLATES, TOOL_GROUPS, DEFAULT_SYSTEM } from '../../ai/tools.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';

let n = 0;
const id = (p) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

/**
 * AI Studio: bring your own keys (Claude, OpenAI, Grok, Gemini), connect MCP servers, and build
 * custom AI components (name + provider + model + instructions + which tools it may use).
 * Keys stay in this browser and are never exported.
 */
export function AIStudioApp({ executor }) {
  const [tab, setTab] = useState('keys');
  return (
    <div className="app aistudio">
      <nav className="tabs" role="tablist">
        {[
          ['keys', 'Keys & models'],
          ['mcp', 'MCP servers'],
          ['components', 'AI components'],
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
      </div>
    </div>
  );
}

function Keys() {
  const { state, dispatch } = useStore();
  const ai = state.settings.ai || {};
  const [secrets, setSecrets] = useState(loadSecrets);
  const [drafts, setDrafts] = useState({});
  const [models, setModels] = useState({});
  const [msg, setMsg] = useState('');
  const setAi = (patch) => dispatch({ type: 'settings', settings: { ai: { ...ai, ...patch } } });
  const relay = FEATURES.relay && ai.relay ? apiBase(state.settings) : '';

  const save = (p) => {
    setKey(p, drafts[p] || '', secrets.remember);
    setDrafts({ ...drafts, [p]: '' });
    setSecrets(loadSecrets());
    setMsg(`${PROVIDERS[p].label} key saved ${secrets.remember ? 'on this device' : 'for this tab only'}.`);
  };
  const fetchModels = async (p) => {
    setMsg(`Listing ${PROVIDERS[p].label} models…`);
    try {
      const list = await listModels(p, { key: getKey(p), relay });
      setModels({ ...models, [p]: list });
      setMsg(`${list.length} models.`);
    } catch (e) {
      setMsg(`${PROVIDERS[p].label}: ${e.message}`);
    }
  };

  return (
    <div className="studio-keys">
      <p className="muted small">Your own API keys. They stay in this browser ({secrets.remember ? 'localStorage' : 'sessionStorage, cleared when the tab closes'}), go only to the provider{FEATURES.relay ? ' or your own relay' : ''}, and are never saved into workspaces or .omniws files.</p>
      <label className="row small">
        <input type="checkbox" checked={!!secrets.remember} onChange={(e) => { const s = { ...loadSecrets(), remember: e.target.checked }; saveSecrets(s); setSecrets(loadSecrets()); }} data-testid="keys-remember" /> Remember keys on this device
      </label>
      {Object.entries(PROVIDERS).map(([p, meta]) => (
        <fieldset key={p} className={`provider${ai.provider === p ? ' current' : ''}`}>
          <legend>
            <label>
              <input type="radio" name="provider" checked={ai.provider === p} onChange={() => setAi({ provider: p })} data-testid={`provider-${p}`} /> {meta.label}
            </label>
          </legend>
          <div className="row">
            <input type="password" autoComplete="off" placeholder={secrets.keys?.[p] ? `saved ${mask(secrets.keys[p])}` : meta.keyHint} value={drafts[p] || ''} onChange={(e) => setDrafts({ ...drafts, [p]: e.target.value })} aria-label={`${meta.label} API key`} data-testid={`key-${p}`} />
            <button className="btn" disabled={!drafts[p]} onClick={() => save(p)}>Save</button>
            <a className="tool" href={meta.keyUrl} target="_blank" rel="noreferrer">Get a key</a>
          </div>
          <div className="row">
            <input list={`models-${p}`} placeholder="model id" value={ai.models?.[p] ?? meta.model} onChange={(e) => setAi({ models: { ...(ai.models || {}), [p]: e.target.value.trim() } })} aria-label={`${meta.label} model`} data-testid={`model-${p}`} />
            <datalist id={`models-${p}`}>
              {[...new Set([...(meta.models || []), ...(models[p] || [])])].map((m) => <option key={m} value={m} />)}
            </datalist>
            <button className="tool" disabled={!secrets.keys?.[p]} onClick={() => fetchModels(p)}>List models</button>
          </div>
        </fieldset>
      ))}
      <div className="row">
        <label className="small">
          Effort (Claude){' '}
          <select value={ai.effort || 'medium'} onChange={(e) => setAi({ effort: e.target.value })}>
            {['low', 'medium', 'high', 'xhigh', 'max'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        {FEATURES.relay && (
          <label className="small">
            <input type="checkbox" checked={!!ai.relay} onChange={(e) => setAi({ relay: e.target.checked })} /> Send through my Omni API relay
          </label>
        )}
        <span className="spacer" />
        <button className="tool danger" onClick={() => { forgetAll(); setSecrets(loadSecrets()); setMsg('All keys and tokens forgotten.'); }}>Forget all keys</button>
      </div>
      {msg && <p className="statusline" role="status">{msg}</p>}
    </div>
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
      <p className="muted small">Custom MCP links (Streamable HTTP). AI components that include “MCP” may call their tools; each call that changes something asks you first. Tokens stay in this browser.</p>
      <ul className="mcp-list">
        {state.mcpServers.map((m) => (
          <li key={m.id}>
            <label>
              <input type="checkbox" checked={m.enabled !== false} onChange={(e) => dispatch({ type: 'mcpServer', server: { id: m.id, enabled: e.target.checked } })} /> <strong>{m.name}</strong>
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
          <select value={edit.provider} onChange={(e) => setEdit({ ...edit, provider: e.target.value })} aria-label="Provider">
            <option value="">Default provider ({PROVIDERS[ai.provider || 'claude'].label})</option>
            {Object.entries(PROVIDERS).map(([p, m]) => <option key={p} value={p}>{m.label}</option>)}
          </select>
          <input placeholder="model (blank = default)" value={edit.model} onChange={(e) => setEdit({ ...edit, model: e.target.value.trim() })} />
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
      <p className="muted small">Build your own AI component: instructions, a model, and the tools it may use. It opens as its own window and can be exported with the workspace.</p>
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

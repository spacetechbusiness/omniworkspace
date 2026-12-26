import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { runAgent } from '../../ai/agent.js';
import { workspaceTools, mcpTools, pickTools, COMPONENT_TEMPLATES, componentSystem } from '../../ai/tools.js';
import { getKey } from '../../ai/keys.js';
import { PROVIDERS } from '../../ai/providers.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';

const DEFAULT_COMPONENT = { id: null, ...COMPONENT_TEMPLATES[0] };

/**
 * An AI component in a window: chat with an agent that can operate the workspace (and the user's
 * MCP servers) through tools. Uses the user's own key; mutating actions ask first when the
 * component says so.
 */
export function AIChatApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const comp = state.aiComponents.find((c) => c.id === win.props.componentId) || DEFAULT_COMPONENT;
  const ai = state.settings.ai || {};
  const provider = comp.provider || ai.provider || 'claude';
  const model = comp.model || ai.models?.[provider] || PROVIDERS[provider].model;
  const [input, setInput] = useState('');
  const [log, setLog] = useState(win.props.log || []);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const stop = useRef(null);
  const end = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    // braces matter: newer browsers return a Promise from scrollIntoView, which React would take as a cleanup
    end.current?.scrollIntoView({ block: 'end' });
  }, [log, pending]);
  const push = (e) => setLog((l) => [...l, { ...e, at: Date.now() }].slice(-200));

  const ask = async (prompt) => {
    if (!prompt.trim() || busy) return;
    const key = getKey(provider);
    push({ role: 'user', text: prompt });
    if (!key) {
      push({ role: 'error', text: `No ${PROVIDERS[provider].label} key yet. Open AI Studio → Keys and paste your own key (it stays in this browser).` });
      return;
    }
    setBusy(true);
    const ctrl = new AbortController();
    stop.current = ctrl;
    try {
      const relay = FEATURES.relay && ai.relay ? apiBase(stateRef.current.settings) : '';
      const builtin = workspaceTools({ getState: () => stateRef.current, dispatch, executor });
      const mcp = FEATURES.mcp && comp.groups?.includes('mcp') ? await mcpTools(stateRef.current.mcpServers, { relay, onError: (srv, e) => push({ role: 'error', text: `MCP ${srv.name}: ${e.message}` }) }) : [];
      const tools = pickTools([...builtin, ...mcp], comp.groups || ['workspace']);
      const r = await runAgent({
        provider,
        key,
        model,
        relay,
        effort: comp.effort || ai.effort || 'medium',
        system: componentSystem(comp),
        prompt,
        tools,
        signal: ctrl.signal,
        approve: comp.ask === false ? null : (call) => new Promise((resolve) => setPending({ call, resolve })),
        onEvent: (e) => {
          if (e.type === 'text') push({ role: 'ai', text: e.text, model: e.model });
          else if (e.type === 'call') push({ role: 'tool', text: `${e.call.name}(${JSON.stringify(e.call.input)})` });
          else if (e.type === 'result') push({ role: 'result', text: e.output.length > 400 ? `${e.output.slice(0, 400)}…` : e.output, error: e.isError });
          else if (e.type === 'denied') push({ role: 'result', text: 'declined', error: true });
          else if (e.type === 'refusal') push({ role: 'error', text: `The model declined (${e.category}).` });
        },
      });
      if (r.stop === 'max_steps') push({ role: 'error', text: 'Stopped after 8 steps; ask again to continue.' });
    } catch (e) {
      push({ role: 'error', text: e.message });
    } finally {
      setBusy(false);
      setPending(null);
      stop.current = null;
    }
  };

  // prompts arriving by voice ("ask ai …") or from another window
  const lastNonce = useRef(null);
  useEffect(() => {
    if (win.props.prompt && win.props.nonce !== lastNonce.current) {
      lastNonce.current = win.props.nonce;
      ask(win.props.prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.props.nonce]);

  // keep the transcript with the window (it is part of the workspace and of .omniws exports)
  useEffect(() => {
    const t = setTimeout(() => dispatch({ type: 'props', id: win.id, props: { log: log.slice(-60) } }), 500);
    return () => clearTimeout(t);
  }, [log, win.id, dispatch]);

  return (
    <div className="app aichat">
      <div className="toolbar small">
        <select value={win.props.componentId || ''} onChange={(e) => dispatch({ type: 'props', id: win.id, props: { componentId: e.target.value || null }, title: `AI · ${state.aiComponents.find((c) => c.id === e.target.value)?.name || 'Ship computer'}` })} aria-label="AI component">
          <option value="">Ship computer</option>
          {state.aiComponents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <span className="pill">{PROVIDERS[provider].label.split(' ')[0]} · {model || 'pick a model'}</span>
        <span className="spacer" />
        <button className="tool" onClick={() => setLog([])}>Clear</button>
        <button className="tool" onClick={() => executor.run({ intent: 'open', kind: 'aistudio' })}>Studio</button>
      </div>
      <ol className="chat" data-own-wheel data-testid="ai-chat">
        {!log.length && <li className="muted">Ask anything about the board: “summarise revenue by region and write a one-page doc”. The AI acts through the same commands you use{comp.ask === false ? '' : ', and asks before changing anything'}.</li>}
        {log.map((m, i) => (
          <li key={i} className={`msg ${m.role}${m.error ? ' err' : ''}`}>{m.text}</li>
        ))}
        {pending && (
          <li className="msg approve" data-testid="ai-approve">
            Allow <code>{pending.call.name}</code> {JSON.stringify(pending.call.input)}?
            <button className="btn" onClick={() => { pending.resolve(true); setPending(null); }}>Allow</button>
            <button className="tool" onClick={() => { pending.resolve(false); setPending(null); }}>Decline</button>
          </li>
        )}
        <li ref={end} />
      </ol>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); const t = input; setInput(''); ask(t); }}>
        <input className="grow" placeholder={busy ? 'Working…' : 'Message the ship computer'} value={input} onChange={(e) => setInput(e.target.value)} data-testid="ai-input" />
        {busy ? <button type="button" className="tool danger" onClick={() => stop.current?.abort()}>Stop</button> : <button className="btn" type="submit">Send</button>}
      </form>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { parseCommand } from '@omni/hands-voice';
import { runTeam } from '../../ai/team.js';
import { workspaceTools, webTools, mcpTools, pickTools, COMPONENT_TEMPLATES, componentSystem, needsPerson } from '../../ai/tools.js';
import { candidateKey } from '../../ai/web.js';
import { PROVIDERS, providerOf } from '../../ai/providers.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';

const DEFAULT_COMPONENT = { id: null, ...COMPONENT_TEMPLATES[0] };

/**
 * An AI component in a window: chat with an agent that can operate the workspace (and the user's
 * MCP servers) through tools. The model is the one chosen in AI Studio: Omnistack (the owner's, on
 * Kaggle, through the Omni API) or Claude, OpenAI, Gemini or Grok with your own key;
 * mutating actions ask first when the component says so.
 */
export function AIChatApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const comp = state.aiComponents.find((c) => c.id === win.props.componentId) || DEFAULT_COMPONENT;
  const ai = state.settings.ai || {};
  // the component's own AI and model when it names one, else the one chosen in AI Studio
  const provider = PROVIDERS[comp.provider] ? comp.provider : providerOf(state.settings);
  const model = comp.provider === provider && comp.model ? comp.model : provider === 'omnistack' && PROVIDERS.omnistack.models.includes(comp.model) ? comp.model : ai.models?.[provider] || PROVIDERS[provider].model;
  // fully autonomous: the setting (AI Studio, or "autonomous mode on") or this component's own
  // "ask before changes" turned off; removing things and new connectors still ask
  const autonomous = ai.autonomy === 'auto' || comp.ask === false;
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
    push({ role: 'user', text: prompt });
    setBusy(true);
    const ctrl = new AbortController();
    stop.current = ctrl;
    try {
      const relay = FEATURES.relay && ai.relay ? apiBase(stateRef.current.settings) : '';
      const getState = () => stateRef.current;
      const builtin = [...workspaceTools({ getState, dispatch, executor }), ...webTools({ getState, dispatch })];
      const mcp = FEATURES.mcp && comp.groups?.includes('mcp') ? await mcpTools(stateRef.current.mcpServers, { relay, onError: (srv, e) => push({ role: 'error', text: `MCP ${srv.name}: ${e.message}` }) }) : [];
      const tools = pickTools([...builtin, ...mcp], comp.groups || ['workspace']);
      const ask = (call, tool) => new Promise((resolve) => setPending({ call, tool, resolve }));
      const r = await runTeam({
        request: prompt,
        model,
        settings: { ...stateRef.current.settings, ai: { ...(stateRef.current.settings.ai || {}), provider } },
        system: componentSystem(comp, { tools, autonomous }),
        tools,
        maxSteps: autonomous ? 16 : 8,
        signal: ctrl.signal,
        // the rules first: a plain command runs at once, with no model call
        fast: win.props.team === false ? null : async (text) => {
          // only a short, single command: anything longer is for the agents
          if (text.split(/\s+/).length > 8 || /\b(and|then|also)\b/i.test(text)) return null;
          const i = parseCommand(text, { columns: [] });
          if (!i || ['none', 'dictate', 'ask', 'clarify', 'help'].includes(i.intent) || (i.confidence ?? 1) < 0.9) return null;
          const out = await executor.run({ ...i, source: 'typed' });
          return `Done by the rules (no model needed): ${String(out ?? i.intent)}`;
        },
        // connecting a server and removing things always ask; other changes ask unless autonomous
        approve: (call, tool) => (!autonomous || needsPerson(call, tool) ? ask(call, tool) : Promise.resolve(true)),
        onEvent: (e) => {
          const who = e.agent && e.agent !== 'agent' ? `[${e.agent}] ` : '';
          if (e.type === 'text') push({ role: 'ai', text: `${who}${e.text}`, model: e.model });
          else if (e.type === 'plan') push({ role: 'tool', text: `plan: ${e.tasks.map((t, i) => `${i + 1}. ${t.role}: ${t.text}`).join('  ')}` });
          else if (e.type === 'note') push({ role: 'result', text: `${who}${e.text}` });
          else if (e.type === 'call') push({ role: 'tool', text: `${who}${e.call.name}(${JSON.stringify(e.call.input)})` });
          else if (e.type === 'result') push({ role: 'result', text: `${who}${e.output.length > 400 ? `${e.output.slice(0, 400)}…` : e.output}`, error: e.isError });
          else if (e.type === 'denied') push({ role: 'result', text: `${who}declined`, error: true });
          else if (e.type === 'refusal') push({ role: 'error', text: `The model declined (${e.category}).` });
        },
      });
      if (r.via === 'team') push({ role: 'result', text: `Agent team: ${r.tasks.length} tasks in ${(r.ms / 1000).toFixed(1)} s` });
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
        <span className="pill" data-testid="ai-engine">{PROVIDERS[provider].label.replace(/ \(.*\)$/, '')} · {model}</span>
        <label className="small" title="Autonomous: the agents carry the whole job through without asking; deleting, resetting and new connectors still ask">
          <input type="checkbox" checked={ai.autonomy === 'auto'} onChange={(e) => dispatch({ type: 'settings', settings: { ai: { ...ai, autonomy: e.target.checked ? 'auto' : 'ask' } } })} data-testid="ai-autonomy" /> Autonomous
        </label>
        <label className="small" title="Rules first, then a team of agents: research in parallel, then the board work">
          <input type="checkbox" checked={win.props.team !== false} onChange={(e) => dispatch({ type: 'props', id: win.id, props: { team: e.target.checked } })} data-testid="ai-team" /> Team
        </label>
        <span className="spacer" />
        <button className="tool" onClick={() => setLog([])}>Clear</button>
        <button className="tool" onClick={() => executor.run({ intent: 'open', kind: 'aistudio' })}>Studio</button>
      </div>
      <ol className="chat" data-own-wheel data-testid="ai-chat">
        {!log.length && <li className="muted">Ask anything about the board: “summarise revenue by region and write a one-page doc”. The AI knows every feature of the app and acts through the same commands you use{autonomous ? ', on its own (it still asks before deleting or connecting anything)' : ', and asks before changing anything'}.</li>}
        {log.map((m, i) => (
          <li key={i} className={`msg ${m.role}${m.error ? ' err' : ''}`}>{m.text}</li>
        ))}
        {pending && pending.tool?.consent && (
          <li className="msg approve consent" data-testid="ai-consent">
            <div>
              Connect <b>{pending.call.input.name || pending.call.input.url}</b> ({String(pending.call.input.kind).toUpperCase()})?
              <div className="small"><code>{pending.call.input.url}</code></div>
              <div className="muted small">Its tools become usable by AI components that include MCP; each tool that changes something still asks first. Its token, if any, stays in this browser.</div>
            </div>
            <button className="btn" onClick={() => { pending.resolve(true); setPending(null); }} data-testid="consent-connect">Connect</button>
            <button className="tool" onClick={() => { pending.resolve('once'); setPending(null); }} data-testid="consent-once">Connect once</button>
            <button className="tool" onClick={() => { const k = candidateKey(pending.call.input); const d = stateRef.current.settings.connectorsDeclined || []; dispatch({ type: 'settings', settings: { connectorsDeclined: [...new Set([...d, k])].slice(-200) } }); pending.resolve(false); setPending(null); }} data-testid="consent-no">Don't connect</button>
          </li>
        )}
        {pending && !pending.tool?.consent && (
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

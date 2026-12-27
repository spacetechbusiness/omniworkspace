import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { ask, omnistackReady } from '../../ai/omnistack.js';
import { packOn } from '../index.js';
import { FEATURES } from '../../features.js';
import { SIGN_TABLE, initialSignState, step, planOp, glossToText, glossPrompt, readMessage } from '../../signtalk/signtalk.js';

const OPEN_WAIT_MS = 900;
const MOTION_PAD = [
  ['swipe-up', '↑', 'Send'],
  ['swipe-left', '←', 'Back'],
  ['swipe-right', '→', 'Speak last'],
  ['swipe-down', '↓', 'Clear'],
  ['clap', '👏', 'Switch mode'],
];

/**
 * Sign talk: talk and work with hand signs only (see src/signtalk/signtalk.js and
 * docs/sign-talk.md). While this window is on, held signs, swipes and claps come here instead of
 * doing their usual shortcuts (HandsController checks window.__omniSignTalk). The pad on screen
 * does the same as the camera, for anyone without one.
 */
export function SignTalkApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const p = win.props;
  const on = p.on !== false;
  const [st, setSt] = useState(() => ({ ...initialSignState(p.mode || 'message'), messages: p.messages || [] }));
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef({});
  const lastTarget = useRef(null);
  ref.current = { st, state };

  // the target: the focused window, or the last one focused before this one
  // (when Sign talk has just opened, that is the top-most other window: the one in use before)
  const focused = state.windows.find((w) => w.id === state.focusId);
  if (focused && focused.kind !== 'signtalk') lastTarget.current = focused.id;
  const others = state.windows.filter((w) => w.kind !== 'signtalk' && !w.min);
  const targetWin = others.find((w) => w.id === lastTarget.current) || (lastTarget.current ? null : others.reduce((top, w) => (!top || w.z > top.z ? w : top), null));
  const target = targetWin ? { id: targetWin.id, kind: targetWin.kind, title: targetWin.title } : null;
  const targetRef = useRef(target);
  targetRef.current = target;

  const speak = (text) => {
    if (!text || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  };

  const aiOn = () => FEATURES.ai && packOn(ref.current.state.settings, 'ai') && omnistackReady(ref.current.state.settings);

  /** Words -> one message: Omnistack when connected (it reads intent from the signs), else the rules. */
  const send = async (words) => {
    let text = '';
    let via = 'rules';
    if (aiOn()) {
      setBusy(true);
      setLine('Omnistack is reading your signs…');
      try {
        const r = await ask({ text: glossPrompt(words), outputs: ['text'], tier: ref.current.state.settings.ai?.models?.omnistack || 'auto', settings: ref.current.state.settings, extra: { max_tokens: 120 } });
        text = readMessage(r.text);
        if (text) via = 'Omnistack';
      } catch (e) {
        setLine(`Omnistack could not read it (${e.message}); used the rules.`);
      } finally {
        setBusy(false);
      }
    }
    if (!text) text = glossToText(words);
    const msg = { text, words, via, at: Date.now() };
    setSt((s) => ({ ...s, messages: [...s.messages, msg].slice(-50) }));
    if (via === 'Omnistack' || !aiOn()) setLine(`Sent: ${text}`);
    if (p.speak !== false) speak(text);
    dispatch({ type: 'log', entry: { source: 'signs', text: words.join(' · '), intent: 'signmessage', result: text } });
  };

  /** An operation on the target window. */
  const operate = async (eff) => {
    const t = eff.target;
    const s = ref.current.state;
    const plan = planOp(eff.op, t, { text: eff.text, tasks: s.tasks });
    let result = '';
    if (plan.none) result = plan.none;
    else if (plan.action) {
      dispatch(plan.action);
      result = plan.done;
    } else if (plan.intent) {
      dispatch({ type: 'focus', id: t?.id });
      result = String((await executor.run({ ...plan, source: 'hands' })) ?? '');
    } else if (plan.run) result = String((await executor.runText(plan.run, 'typed'))?.result ?? 'done');
    else if (plan.props) {
      const w = s.windows.find((x) => x.id === t.id);
      if (w && ['note', 'sticky'].includes(w.kind)) {
        const old = w.props.text || '';
        dispatch({ type: 'props', id: w.id, props: { text: `${old}${old ? '\n' : ''}${plan.props.text}` } });
        result = `Wrote “${plan.props.text}” into ${w.title || w.kind}.`;
      } else result = `Signs can write into a note or a sticky; for ${t.kind}, sign without a draft to edit it by voice.`;
    } else if (plan.edit) {
      const node = document.querySelector(`[data-window-id="${t.id}"]`)?.querySelector('textarea, [contenteditable="true"], input:not([type=hidden]):not([type=file])');
      node?.focus();
      window.dispatchEvent(new CustomEvent('omni:voice-start'));
      setTimeout(() => window.dispatchEvent(new CustomEvent('omni:voice-stop')), 5000);
      result = node ? `Editing ${t.title || t.kind}: say or type the change.` : `Listening: say what to change in ${t.title || t.kind}.`;
    } else if (plan.read) {
      const w = s.windows.find((x) => x.id === t.id);
      const body = w?.kind === 'tasks' ? `${s.tasks.filter((x) => !x.done).length} open tasks${s.tasks[0] ? `, first: ${s.tasks.find((x) => !x.done)?.title || 'none open'}` : ''}` : typeof w?.props?.text === 'string' ? w.props.text.slice(0, 160) || 'empty' : `a ${w?.kind} window`;
      result = `${w?.title || w?.kind}: ${body}.`;
      speak(result);
    }
    setLine(result || 'Done.');
    dispatch({ type: 'log', entry: { source: 'signs', text: `${eff.op} ${t?.title || t?.kind || ''}`.trim(), intent: `sign${eff.op}`, result } });
  };

  const apply = (name) => {
    if (busy) return;
    const { state: next, effect } = step(ref.current.st, name, { target: targetRef.current });
    setSt(next);
    if (!effect) return;
    if (effect.type === 'say') setLine(effect.text);
    else if (effect.type === 'send') send(effect.words);
    else if (effect.type === 'speak') speak(effect.text);
    else if (effect.type === 'command') {
      setLine(`Running: ${effect.text}`);
      executor.runActions(effect.text, 'typed').then((r) => setLine(String(r?.result ?? r ?? 'done')));
    } else if (effect.type === 'op') operate(effect);
    else if (effect.type === 'focus') executor.run({ intent: 'focus', dir: effect.dir });
    else if (effect.type === 'listen') {
      window.dispatchEvent(new CustomEvent('omni:voice-start'));
      setTimeout(() => window.dispatchEvent(new CustomEvent('omni:voice-stop')), 5000);
      setLine('Listening once…');
    }
  };
  const applyRef = useRef(apply);
  applyRef.current = apply;

  // the camera's signs come here while this window is on
  useEffect(() => {
    if (!on) return undefined;
    window.__omniSignTalk = win.id;
    // a swipe starts from an open hand: an open hand counts only if no swipe follows within OPEN_WAIT_MS
    let openTimer = null;
    const onSign = (e) => {
      const name = e.detail?.name;
      if (name === 'open') {
        clearTimeout(openTimer);
        openTimer = setTimeout(() => applyRef.current('open'), OPEN_WAIT_MS);
        return;
      }
      if (name?.startsWith('swipe-')) clearTimeout(openTimer);
      applyRef.current(name);
    };
    window.addEventListener('omni:sign', onSign);
    return () => {
      clearTimeout(openTimer);
      window.removeEventListener('omni:sign', onSign);
      if (window.__omniSignTalk === win.id) window.__omniSignTalk = null;
    };
  }, [on, win.id]);

  // keep mode and messages with the window
  useEffect(() => {
    const t = setTimeout(() => dispatch({ type: 'props', id: win.id, props: { mode: st.mode, messages: st.messages.slice(-30) } }), 400);
    return () => clearTimeout(t);
  }, [st.mode, st.messages, win.id, dispatch]);

  const action = st.mode === 'action';
  return (
    <div className={`app signtalk mode-${st.mode}`} data-testid="signtalk">
      <div className="toolbar small">
        <button className={`tool${on ? ' on' : ''}`} aria-pressed={on} onClick={() => dispatch({ type: 'props', id: win.id, props: { on: !on } })} data-testid="st-on" title="While on, signs come here instead of their usual shortcuts">{on ? '● Signs here' : '○ Signs off'}</button>
        <button className="tool" onClick={() => apply('clap')} data-testid="st-mode">{action ? '⚙ Action mode' : '✎ Message mode'}</button>
        <button className={`tool${p.speak !== false ? ' on' : ''}`} onClick={() => dispatch({ type: 'props', id: win.id, props: { speak: p.speak === false } })} data-testid="st-speak">🔊 Read aloud</button>
        <span className="spacer" />
        <span className="pill" data-testid="st-engine">{aiOn() ? 'Omnistack' : 'Rules'}</span>
      </div>
      {action ? (
        <div className="st-target" data-testid="st-target">Target: {target ? <b>{target.title || target.kind}</b> : <i>none — focus a window (swipe left / right)</i>}{st.pending && <span className="st-pending" data-testid="st-pending"> · waiting for 👍 to delete</span>}</div>
      ) : (
        <div className="st-draft" data-testid="st-draft" aria-live="polite">{st.draft.length ? st.draft.map((w, i) => <span key={i} className="st-word">{w}</span>) : <span className="muted">Hold a sign to add a word · swipe up to send</span>}</div>
      )}
      <div className="st-line" data-testid="st-line" aria-live="polite">{line}</div>
      <div className="st-pad" role="group" aria-label="Signs">
        {SIGN_TABLE.map((r) => (
          <button key={r.sign} className="st-sign" onClick={() => apply(r.sign)} data-testid={`st-sign-${r.sign}`} title={r.label}>
            <span className="st-icon">{r.icon}</span>
            <span>{action ? r.op : r.word}</span>
          </button>
        ))}
      </div>
      <div className="st-motions">
        {MOTION_PAD.map(([n, icon, label]) => (
          <button key={n} className="tool" onClick={() => apply(n)} data-testid={`st-${n}`} title={n}>{icon} {n === 'swipe-up' && action ? 'Run' : label}</button>
        ))}
      </div>
      <ol className="chat" data-own-wheel data-testid="st-messages">
        {st.messages.map((m, i) => (
          <li key={i} className="msg user" data-testid="st-message">
            {m.text}
            <div className="muted small">{m.words.map((w) => SIGN_TABLE.find((r) => r.word === w)?.icon || '').join(' ')} · {m.via}</div>
            <div className="st-msg-tools">
              <button className="tool" onClick={() => speak(m.text)}>🔊</button>
              <button className="tool" onClick={() => executor.run({ intent: 'note', kind: 'sticky', content: m.text, source: 'hands' })} data-testid="st-to-sticky">📌 Sticky</button>
              <button className="tool" onClick={() => executor.runActions(m.text, 'typed').then((r) => setLine(String(r?.result ?? 'done')))} data-testid="st-run">▶ Do it</button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

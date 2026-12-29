import { useEffect, useMemo, useRef, useState } from 'react';
import { COMMAND_HELP } from '@omni/hands-voice';
import { useStore } from '../../state/store.jsx';
import { LESSONS, GESTURE_GUIDE, lessonFor } from '../../learn/content.js';
import { GYM_SIGNS, SIGN_ICON, SIGN_NAME, rng, makeSequence, scoreAnswer, nextSpan, mirrorPattern, calibration, breathTarget } from '../../learn/mindgym.js';
import { PACK_BY_ID, packOn } from '../../packs/index.js';

const TABS = [
  ['learn', 'Learn'],
  ['say', 'Voice'],
  ['hands', 'Hands'],
  ['gym', 'Mind gym'],
  ['log', 'Log'],
];

/** Assistant: learn every feature, what to say, the gesture guide, the mind gym and the log. */
export function AssistantApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const [text, setText] = useState('');
  const tab = win?.props?.tab && TABS.some(([k]) => k === win.props.tab) ? win.props.tab : 'learn';
  const setTab = (t) => dispatch({ type: 'props', id: win.id, props: { tab: t } });
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    await executor.runText(text, 'keyboard');
    setText('');
  };
  return (
    <div className="app assistant" data-own-wheel>
      <form className="toolbar" onSubmit={submit}>
        <input className="grow" data-testid="assistant-input" placeholder="Type a command… e.g. add task call the bank" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit">Run</button>
      </form>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tool${tab === k ? ' on' : ''}`} data-testid={`as-tab-${k}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
        <span className="spacer" />
        <button className="tool" data-testid="as-tour" onClick={() => window.dispatchEvent(new CustomEvent('omni:tour', { detail: { start: true } }))}>Tour</button>
      </div>
      {tab === 'learn' && <Learn topic={win?.props?.topic} nonce={win?.props?.nonce} settings={state.settings} executor={executor} />}
      {tab === 'say' && (
        <table className="help">
          <tbody>
            {COMMAND_HELP.map(([say, what]) => (
              <tr key={say}>
                <td>
                  <em>{say}</em>
                </td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {tab === 'hands' && (
        <>
          <table className="help" data-testid="gesture-guide">
            <tbody>
              {GESTURE_GUIDE.map(([g, w]) => (
                <tr key={g}>
                  <td>
                    <b>{g}</b>
                  </td>
                  <td>{w}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">Hands move space (aim, grab, carry, stretch, flick between screens); voice can say anything, by name. Only 👍 and 👎 are held signs.</p>
        </>
      )}
      {tab === 'gym' && <MindGym />}
      {tab === 'log' && (
        <ol className="log" data-testid="assistant-log">
          {state.log.slice(0, 60).map((l) => (
            <li key={l.id} className={l.refused ? 'refused' : ''}>
              <span className={`src src-${l.source}`}>{l.source}</span> <b>{l.text}</b> → {l.result}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Learn({ topic, nonce, settings, executor }) {
  const [pick, setPick] = useState(() => lessonFor(topic) || 'start');
  useEffect(() => {
    const id = lessonFor(topic);
    if (id) setPick(id);
  }, [topic, nonce]);
  const l = LESSONS.find((x) => x.id === pick) || LESSONS[0];
  const on = packOn(settings, l.pack);
  return (
    <div className="learn" data-testid="learn">
      <nav className="learn-list" aria-label="Lessons">
        {LESSONS.map((x) => (
          <button key={x.id} className={`tool${x.id === pick ? ' on' : ''}`} data-testid={`lesson-${x.id}`} onClick={() => setPick(x.id)}>
            {x.title}
          </button>
        ))}
      </nav>
      <article className="learn-body holo-in" key={l.id} data-testid="lesson">
        <h3>{l.title}</h3>
        <p>{l.what}</p>
        {l.steps?.length > 0 && (
          <>
            <h4>Set up</h4>
            <ol className="learn-steps" data-testid="lesson-steps">
              {l.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </>
        )}
        {l.say.length > 0 && (
          <>
            <h4>Say</h4>
            <ul className="say-list">
              {l.say.map((s) => (
                <li key={s}>
                  <button className="say-chip" title="Try it" onClick={() => executor.runText(s.split('  ·  ')[0], 'keyboard')}>
                    “{s}”
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {l.hands.length > 0 && (
          <>
            <h4>Show</h4>
            <ul>
              {l.hands.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </>
        )}
        {l.id === 'gestures' && (
          <table className="help">
            <tbody>
              {GESTURE_GUIDE.map(([g, w]) => (
                <tr key={g}>
                  <td>
                    <b>{g}</b>
                  </td>
                  <td>{w}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {l.pack !== 'core' && !on && (
          <button className="btn" data-testid="lesson-add-pack" onClick={() => executor.run({ intent: 'pack', id: l.pack, on: true })}>
            + Add the {PACK_BY_ID[l.pack].label}
          </button>
        )}
      </article>
    </div>
  );
}

/**
 * Mind gym: memory (repeat a growing sequence of hand signs), mirror (copy a two-hand pattern),
 * calm (open and close the hand with a slow breath). Answers come from held hand signs (the
 * camera) or the buttons; before each answer: "how sure are you?" (self-awareness).
 */
function MindGym() {
  const [mode, setMode] = useState('memory');
  const rand = useMemo(() => rng(new URLSearchParams(location.search).has('fresh') ? 7 : Date.now()), []);
  const [span, setSpan] = useState(3);
  const [seq, setSeq] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | show | sure | answer | done
  const [answer, setAnswer] = useState([]);
  const [conf, setConf] = useState(null);
  const [rounds, setRounds] = useState([]);
  const [mirror, setMirror] = useState(null);
  const [feel, setFeel] = useState({ before: null, after: null });
  const [breath, setBreath] = useState(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // while the gym is open its answers come from hand signs (the app's sign shortcuts pause)
  useEffect(() => {
    window.__omniGym = true;
    const onSign = (e) => {
      const name = e.detail?.name;
      if (!GYM_SIGNS.includes(name)) return;
      if (phaseRef.current === 'answer') press(name);
    };
    window.addEventListener('omni:sign', onSign);
    return () => {
      window.__omniGym = false;
      window.removeEventListener('omni:sign', onSign);
    };
  });

  useEffect(() => {
    if (mode !== 'calm' || phase !== 'show') return;
    const t0 = performance.now();
    const iv = setInterval(() => setBreath(breathTarget(performance.now() - t0)), 100);
    return () => clearInterval(iv);
  }, [mode, phase]);

  const start = () => {
    setAnswer([]);
    setConf(null);
    if (mode === 'memory') {
      setSeq(makeSequence(rand, span));
      setPhase('show');
      setTimeout(() => setPhase((p) => (p === 'show' ? 'sure' : p)), 900 * span + 600);
    } else if (mode === 'mirror') {
      setMirror(mirrorPattern(rand));
      setSeq(null);
      setPhase('sure');
    } else setPhase('show');
  };
  const press = (sign) => {
    setAnswer((a) => {
      const next = [...a, sign];
      const target = mode === 'mirror' ? [mirror.left, mirror.right] : seq;
      if (target && next.length >= target.length) {
        const r = { ...scoreAnswer(target, next), confidence: conf };
        const all = [...rounds, r];
        setRounds(all);
        if (mode === 'memory') setSpan(nextSpan(span, all));
        setPhase('done');
      }
      return next;
    });
  };
  const last = rounds[rounds.length - 1];
  const cal = calibration(rounds);

  return (
    <div className="gym" data-testid="mind-gym">
      <div className="row">
        {[
          ['memory', 'Memory'],
          ['mirror', 'Mirror'],
          ['calm', 'Calm'],
        ].map(([k, l]) => (
          <button key={k} className={`tool${mode === k ? ' on' : ''}`} data-testid={`gym-mode-${k}`} onClick={() => { setMode(k); setPhase('idle'); }}>
            {l}
          </button>
        ))}
        <span className="spacer" />
        {cal && (
          <span className="chip" data-testid="gym-calibration" title="How closely your confidence matched your results">
            Self-awareness {Math.round(cal.score * 100)}%{cal.bias !== 'even' ? ` · ${cal.bias}confident` : ''}
          </span>
        )}
      </div>
      {mode === 'memory' && <p className="small muted">Watch the signs, then repeat them with your hand (hold each one) or tap them. The sequence grows when you get it right. Span: {span}.</p>}
      {mode === 'mirror' && <p className="small muted">Make the left sign with your left hand and the right sign with your right, then tap them in order.</p>}
      {mode === 'calm' && <p className="small muted">How do you feel? Then open your hand as the ring grows (breathe in 4 s) and close it as it shrinks (out 6 s), for a minute.</p>}

      {phase === 'idle' && (
        <>
          {mode === 'calm' && (
            <FeelRow label="Now I feel" value={feel.before} onPick={(v) => setFeel({ ...feel, before: v })} id="before" />
          )}
          <button className="btn" data-testid="gym-start" onClick={start}>Start</button>
        </>
      )}
      {phase === 'show' && mode === 'memory' && (
        <div className="gym-seq" data-testid="gym-seq">
          {seq.map((s, i) => (
            <span key={i} className="gym-sign holo-in" style={{ animationDelay: `${i * 0.9}s` }} data-sign={s} title={SIGN_NAME[s]}>
              {SIGN_ICON[s]}
            </span>
          ))}
        </div>
      )}
      {phase === 'show' && mode === 'calm' && (
        <div className="gym-breath" aria-label="Breathing ring">
          <div className="ring" style={{ transform: `scale(${0.5 + breath * 0.5})` }} />
          <button className="tool" data-testid="gym-calm-done" onClick={() => setPhase('done')}>Done</button>
        </div>
      )}
      {phase === 'sure' && (
        <div className="gym-sure" data-testid="gym-sure">
          {mode === 'mirror' && mirror && (
            <p className="gym-seq">
              <span className="gym-sign">{SIGN_ICON[mirror.left]}</span> left · right <span className="gym-sign">{SIGN_ICON[mirror.right]}</span>
            </p>
          )}
          <p>How sure are you that you will get it right?</p>
          <div className="row">
            {[1, 2, 3, 4, 5].map((c) => (
              <button key={c} className="tool" data-testid={`gym-sure-${c}`} onClick={() => { setConf(c); setPhase('answer'); }}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      {phase === 'answer' && (
        <div className="gym-pad" data-testid="gym-pad">
          <p className="small">Your answer: {answer.map((a) => SIGN_ICON[a]).join(' ') || '…'}</p>
          <div className="row wrap">
            {GYM_SIGNS.map((s) => (
              <button key={s} className="gym-sign btn-sign" data-testid={`gym-sign-${s}`} title={SIGN_NAME[s]} onClick={() => press(s)}>
                {SIGN_ICON[s]}
              </button>
            ))}
          </div>
        </div>
      )}
      {phase === 'done' && (
        <div className="gym-done holo-in" data-testid="gym-result">
          {mode === 'calm' ? (
            <>
              <FeelRow label="Now I feel" value={feel.after} onPick={(v) => setFeel({ ...feel, after: v })} id="after" />
              {feel.before != null && feel.after != null && <p>{feel.after > feel.before ? 'Calmer than before.' : feel.after === feel.before ? 'About the same — that is fine too.' : 'Naming how you feel already helps.'}</p>}
            </>
          ) : (
            last && (
              <p>
                {last.right} of {last.of} right{last.perfect ? ' — perfect!' : ''} · you were {last.confidence}/5 sure
              </p>
            )
          )}
          <button className="btn" data-testid="gym-again" onClick={start}>Again</button>
        </div>
      )}
    </div>
  );
}

function FeelRow({ label, value, onPick, id }) {
  const faces = ['😣', '😕', '😐', '🙂', '😌'];
  return (
    <div className="row" data-testid={`gym-feel-${id}`}>
      <span className="small">{label}:</span>
      {faces.map((f, i) => (
        <button key={f} className={`tool${value === i ? ' on' : ''}`} aria-pressed={value === i} onClick={() => onPick(i)}>
          {f}
        </button>
      ))}
    </div>
  );
}

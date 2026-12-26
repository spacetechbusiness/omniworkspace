import { useEffect, useMemo, useRef, useState } from 'react';
import { OppositionSequence, FINGERS } from '@omni/hands-voice';
import { useStore, APP_META } from '../../state/store.jsx';

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Lattice box: a container on the board. Lock folds its member windows into the box (hidden and
 * untouchable); unlock unfolds them on an arithmetic lattice under the box. A box can carry a key:
 * a passcode (stored as a salted SHA-256, never the text) and/or a finger key, a finger-to-thumb
 * sequence played with a real hand (camera) or tapped on the four finger buttons.
 */
export function LatticeApp({ win }) {
  const { state, dispatch } = useStore();
  const p = win.props;
  const locked = !!p.locked;
  const [pass, setPass] = useState('');
  const [taps, setTaps] = useState([]);
  const [err, setErr] = useState('');
  const others = state.windows.filter((w) => w.id !== win.id && w.kind !== 'lattice' && (!w.boxed || w.boxed === win.id));
  const members = p.members || [];
  const folded = state.windows.filter((w) => w.boxed === win.id);
  const key = p.fingerKey || null;

  const setProps = (props) => dispatch({ type: 'props', id: win.id, props, title: props.name !== undefined ? `Lattice · ${props.name || 'Box'}` : undefined });
  const lock = async () => {
    const salt = Math.random().toString(36).slice(2, 10);
    const hash = pass ? `${salt}:${await sha256(salt + pass)}` : null;
    dispatch({ type: 'lock', id: win.id, members: members.length ? members : others.map((w) => w.id), pass: hash });
    setPass('');
    setErr('');
  };
  const tryUnlock = async () => {
    if (!p.pass) return dispatch({ type: 'unlock', id: win.id });
    const [salt, h] = p.pass.split(':');
    if ((await sha256(salt + pass)) === h) {
      dispatch({ type: 'unlock', id: win.id });
      setPass('');
      setErr('');
    } else setErr('Wrong passcode.');
  };
  const unlockByKey = () => {
    dispatch({ type: 'unlock', id: win.id });
    setTaps([]);
  };

  // finger key with a real hand: landmarks arrive from the hands controller
  const seq = useMemo(() => (key ? new OppositionSequence({ order: key }) : null), [key && key.join()]);
  const [handProgress, setHandProgress] = useState(0);
  const unlockRef = useRef(unlockByKey);
  unlockRef.current = unlockByKey;
  useEffect(() => {
    if (!locked || !seq) return;
    seq.reset();
    const on = (e) => {
      const r = seq.update(e.detail.landmarks, e.detail.t, e.detail.aspect);
      if (r.event === 'touch') setHandProgress(seq.i);
      if (r.event === 'wrong') setHandProgress(0);
      if (r.event === 'sequence') unlockRef.current();
    };
    window.addEventListener('omni:hand-frame', on);
    return () => window.removeEventListener('omni:hand-frame', on);
  }, [locked, seq]);

  const tap = (f) => {
    const next = [...taps, f];
    if (key[next.length - 1] !== f) {
      setTaps([]);
      setErr('Not the key; start again from the first finger.');
      return;
    }
    setErr('');
    if (next.length === key.length) unlockByKey();
    else setTaps(next);
  };

  if (locked) {
    return (
      <div className="app lattice locked" data-testid="lattice-locked">
        <div className="lattice-core" aria-hidden><i /><i /><i /><i /><i /><i /><i /></div>
        <b>{p.name || 'Box'}</b>
        <span className="muted">{folded.length} window{folded.length === 1 ? '' : 's'} folded in · {folded.map((w) => APP_META[w.kind]?.icon || '◇').join(' ')}</span>
        {p.pass && (
          <form className="row" onSubmit={(e) => { e.preventDefault(); tryUnlock(); }}>
            <input type="password" placeholder="Passcode" value={pass} onChange={(e) => setPass(e.target.value)} data-testid="lattice-pass" autoComplete="off" />
            <button className="btn" type="submit">Unlock</button>
          </form>
        )}
        {key && (
          <div className="finger-key">
            <span className="muted small">Finger key: touch thumb to each finger in order{state.settings.hands ? ' (your hand works too)' : ''}</span>
            <div className="row">
              {FINGERS.map((f) => (
                <button key={f} className={`tool${taps.includes(f) ? ' on' : ''}`} onClick={() => tap(f)} data-testid={`key-${f}`}>{f}</button>
              ))}
            </div>
            {state.settings.hands && <div className="key-progress">{key.map((f, i) => <i key={f + i} className={i < handProgress ? 'on' : ''} />)}</div>}
          </div>
        )}
        {!p.pass && !key && <button className="btn" onClick={tryUnlock} data-testid="lattice-unlock">Unlock</button>}
        {err && <span className="error">{err}</span>}
      </div>
    );
  }

  return (
    <div className="app lattice" data-own-wheel>
      <input className="title-input" value={p.name || ''} placeholder="Box name" onChange={(e) => setProps({ name: e.target.value })} aria-label="Box name" />
      <span className="muted small">Members (none ticked = every window on the board)</span>
      <ul className="member-list">
        {others.map((w) => (
          <li key={w.id}>
            <label>
              <input type="checkbox" checked={members.includes(w.id)} onChange={(e) => setProps({ members: e.target.checked ? [...members, w.id] : members.filter((x) => x !== w.id) })} />
              {APP_META[w.kind]?.icon} {w.title}
            </label>
          </li>
        ))}
        {!others.length && <li className="muted">Open some windows first.</li>}
      </ul>
      <div className="row">
        <input type="password" placeholder="Passcode (optional)" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" data-testid="lattice-setpass" />
        <label className="small"><input type="checkbox" checked={!!key} onChange={(e) => setProps({ fingerKey: e.target.checked ? ['index', 'middle', 'ring', 'pinky'] : null })} /> finger key</label>
      </div>
      {key && (
        <div className="row small">
          {key.map((f, i) => (
            <select key={i} value={f} onChange={(e) => setProps({ fingerKey: key.map((x, k) => (k === i ? e.target.value : x)) })}>
              {FINGERS.map((x) => <option key={x}>{x}</option>)}
            </select>
          ))}
        </div>
      )}
      <button className="btn" onClick={lock} data-deliberate data-testid="lattice-lock">Lock box ⬢</button>
    </div>
  );
}

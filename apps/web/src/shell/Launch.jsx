import { useEffect, useRef, useState } from 'react';
import { BreathPacer, handOpenness } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';
import { EDITION, FEATURES } from '../features.js';
import { InputSwitches } from './InputSwitches.jsx';
import { OPTIONAL_PACKS, PACK_BY_ID } from '../packs/index.js';

/**
 * Launch bay. "PUNCH IT" (button, air-touch push, or the words) jumps to warp and opens the board.
 * With hands on, the ring is the hand calibration: open as it grows, close as it shrinks. It
 * learns the person's open/closed range (used for finger keys) and, quietly, it paces a slow
 * 4 s in / 6 s out rhythm.
 */
export function Launch({ executor }) {
  const { state, dispatch } = useStore();
  const [warp, setWarp] = useState(false);
  const ring = useRef(null);
  const meter = useRef(null);
  const cal = useRef({ min: 1, max: 0, n: 0 });
  const [calibrated, setCalibrated] = useState(false);

  const punch = () => {
    if (warp) return;
    setWarp(true);
    window.dispatchEvent(new CustomEvent('omni:warp'));
    setTimeout(() => executor.run({ intent: 'launch', now: true }), matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 1100);
  };

  // voice / palette "punch it" arrive as the launch intent; animate the same way
  useEffect(() => {
    const on = (e) => e.detail?.intent === 'launch' && punch();
    window.addEventListener('omni:intent', on);
    return () => window.removeEventListener('omni:intent', on);
  });

  // pacer ring (always animates; with hands it also measures)
  useEffect(() => {
    const pacer = new BreathPacer({ bpm: 6 });
    pacer.reset(performance.now());
    let raf;
    const loop = () => {
      const tg = pacer.target(performance.now());
      if (ring.current) ring.current.style.transform = `scale(${0.62 + 0.38 * tg.level})`;
      raf = requestAnimationFrame(loop);
    };
    loop();
    const onHand = (e) => {
      const { landmarks, aspect = 1 } = e.detail || {};
      if (!landmarks) return;
      const o = handOpenness(landmarks, aspect);
      const c = cal.current;
      c.min = Math.min(c.min, o);
      c.max = Math.max(c.max, o);
      c.n++;
      if (meter.current) meter.current.style.transform = `scale(${0.62 + 0.38 * o})`;
      if (c.n > 90 && c.max - c.min > 0.5 && !calibrated) {
        setCalibrated(true);
        dispatch({ type: 'settings', settings: { handCal: { min: +c.min.toFixed(3), max: +c.max.toFixed(3) } } });
      }
    };
    window.addEventListener('omni:hand-frame', onHand);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('omni:hand-frame', onHand);
    };
  }, [calibrated, dispatch]);

  return (
    <div className={`launch${warp ? ' warping' : ''}`} data-testid="launch">
      <div className="launch-frame">
        <div className="launch-brand">
          <span className="brand-mark" aria-hidden>◈</span>
          <h1>OMNI WORKSPACE</h1>
          <p className="launch-sub">Infinite board · hands move space · voice gives meaning · rules, not raw data</p>
        </div>
        <div className="launch-core">
          <div className="pacer" ref={ring} aria-hidden />
          {state.settings.hands && <div className="pacer meter" ref={meter} aria-hidden />}
          <button className="punch" data-testid="punch-it" data-air onClick={punch} aria-label="Punch it: launch the workspace">
            PUNCH IT
          </button>
        </div>
        <p className="launch-hint">
          {state.settings.hands
            ? calibrated
              ? 'Hand range set. Push toward the button, pinch it, or say “punch it”.'
              : 'Calibrating: open your hand as the ring grows, close it as it shrinks.'
            : state.settings.voice
              ? 'Listening: say “punch it”, or click or tap.'
              : 'Click, tap, or hold Space and say “punch it”.'}
        </p>
        <InputSwitches where="launch" />
        <div className="launch-packs" role="group" aria-label="Feature packs">
          <span className="chip on" title="Notepad, sticky notes, tasks and calendar">Core ✓</span>
          {OPTIONAL_PACKS.map((id) => {
            const p = PACK_BY_ID[id];
            const on = !!state.settings.packs?.[id];
            return (
              <button key={id} className={`chip${on ? ' on' : ''}`} data-testid={`pack-chip-${id}`} aria-pressed={on} title={p.blurb} onClick={() => dispatch({ type: 'settings', settings: { packs: { ...state.settings.packs, [id]: !on } } })}>
                {on ? '✓ ' : '+ '}
                {p.label.replace(/ pack$/, '')}
              </button>
            );
          })}
        </div>
        <div className="launch-opts">
          <label>
            <input type="checkbox" checked={!!state.settings.snap} onChange={(e) => dispatch({ type: 'settings', settings: { snap: e.target.checked } })} /> Hear finger snaps too (mic) · the camera always sees them
          </label>
          <span className="chip">{FEATURES.label} edition</span>
        </div>
      </div>
      <p className="launch-foot">An original starship-bridge design. {EDITION === 'lite' ? 'Lite: the essentials, fast.' : ''}</p>
    </div>
  );
}

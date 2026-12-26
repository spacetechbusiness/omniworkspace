import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { getOwner } from '../../security/owner.js';
import './companion.css';

/**
 * The holo companion: your AR element living inside the app. It is a small 3D hologram (your
 * LifePass avatar when you have one) that:
 *   - moves by hand: drag it with the mouse, a finger or a pinch (it is a [data-air] target);
 *   - moves on its own ("auto"): it flies to the window it is working on — the one a voice batch
 *     or a command just opened or changed — and works there (beam + spin) while the action runs;
 *   - follows the hand cursor or the pointer ("follow"), or stays put ("stay");
 *   - speaks results in a voice tuned to yours: the speech pitch follows your registered voice's
 *     pitch (F0), so it sounds like a relative of your voice, not a clone of it.
 * Human–machine (hands, voice) → human–AI (the executor, the twin) → back through the AR element.
 *
 * Position updates are O(1) per frame (one transform), driven by requestAnimationFrame only while
 * it travels; resting, it costs nothing.
 */
export function Companion() {
  const { state, dispatch, getState } = useStore();
  const c = state.settings.companion || {};
  const el = useRef(null);
  const pos = useRef({ x: innerWidth - 140, y: innerHeight - 200 });
  const goal = useRef(null);
  const [working, setWorking] = useState(false);
  const [say, setSay] = useState('');
  const [target, setTarget] = useState(null);
  const mode = c.mode || 'auto';

  // fly toward goal: critically damped ease, only while far from it
  useEffect(() => {
    let raf;
    const tick = () => {
      const g = goal.current;
      const p = pos.current;
      if (g) {
        const dx = g.x - p.x;
        const dy = g.y - p.y;
        if (Math.abs(dx) + Math.abs(dy) < 0.5) {
          goal.current = null;
        } else {
          p.x += dx * 0.14;
          p.y += dy * 0.14;
        }
        if (el.current) el.current.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
      }
      raf = requestAnimationFrame(tick);
    };
    if (el.current) el.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const flyTo = (x, y) => {
    goal.current = { x: Math.max(8, Math.min(innerWidth - 96, x)), y: Math.max(60, Math.min(innerHeight - 120, y)) };
  };
  // the screen corner of a window (world -> screen through the camera)
  const toWindow = (id) => {
    const node = document.querySelector(`[data-window-id="${id}"]`);
    if (!node) return false;
    const r = node.getBoundingClientRect();
    flyTo(r.right - 40, r.top - 70);
    setTarget(id);
    return true;
  };

  // auto: go to the focused window whenever focus changes (the window being worked on)
  useEffect(() => {
    if (mode !== 'auto' || !state.focusId) return;
    const t = setTimeout(() => toWindow(state.focusId), 60);
    return () => clearTimeout(t);
  }, [state.focusId, mode, state.windows.length]);

  // follow: the hand cursor or the pointer
  useEffect(() => {
    if (mode !== 'follow') return;
    const on = (e) => flyTo(e.clientX + 30, e.clientY + 30);
    window.addEventListener('pointermove', on, { passive: true });
    return () => window.removeEventListener('pointermove', on);
  }, [mode]);

  // working: a voice batch or a twin job is running
  useEffect(() => {
    const onWork = (e) => setWorking(!!e.detail?.on);
    const onCmd = (e) => {
      const a = e.detail?.action;
      if (a === 'summon') flyTo(innerWidth / 2 - 48, innerHeight / 2 - 60);
      if (a === 'spin') {
        setWorking(true);
        setTimeout(() => setWorking(false), 1600);
      }
      if (a === 'work' && getState().focusId) toWindow(getState().focusId);
    };
    const onSpeak = (e) => speak(e.detail?.text);
    window.addEventListener('omni:work', onWork);
    window.addEventListener('omni:companion', onCmd);
    window.addEventListener('omni:speak', onSpeak);
    return () => {
      window.removeEventListener('omni:work', onWork);
      window.removeEventListener('omni:companion', onCmd);
      window.removeEventListener('omni:speak', onSpeak);
    };
  }, []);

  // speak the newest result (not refusals, not its own lines), in a voice tuned to the owner's
  const lastLog = state.log[0];
  useEffect(() => {
    if (!lastLog || lastLog.refused || !lastLog.result || lastLog.source === 'keyboard') return;
    const text = String(lastLog.result);
    if (text.length < 4 || /^(opened|focused|unknown|cancelled)/.test(text)) return;
    setSay(text.slice(0, 120));
    if (c.speak !== false) speak(text);
    const t = setTimeout(() => setSay(''), 4500);
    return () => clearTimeout(t);
  }, [lastLog?.id]);

  function speak(text) {
    if (!text || !('speechSynthesis' in window) || c.speak === false) return;
    try {
      const u = new SpeechSynthesisUtterance(String(text).slice(0, 200));
      const f0 = getOwner().voice?.f0;
      // a typical synthetic voice sits near 150-200 Hz: scale pitch toward the owner's own F0
      u.pitch = f0 ? Math.max(0.5, Math.min(1.8, f0 / 160)) : 1;
      u.rate = 1.02;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      /* no voices on this device */
    }
  }

  // drag: mouse, touch, or a hand pinch (synthetic pointer events)
  const drag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, px: pos.current.x, py: pos.current.y };
    const move = (m) => {
      goal.current = null;
      pos.current = { x: start.px + m.clientX - start.x, y: start.py + m.clientY - start.y };
      if (el.current) el.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (mode === 'auto') dispatch({ type: 'settings', settings: { companion: { ...getState().settings.companion, mode: 'stay' } } });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const avatar = getOwner().avatar;
  return (
    <div ref={el} className={`companion${working ? ' working' : ''}`} data-testid="companion" data-mode={mode} data-target={target || ''} data-air onPointerDown={drag} title="Your companion: drag it, or say “companion follow me / stay / come here”">
      <div className="holo-stage" aria-hidden>
        <div className="holo-ring r1" />
        <div className="holo-ring r2" />
        <div className="holo-body">{avatar ? <img src={avatar} alt="" draggable={false} /> : <span>◈</span>}</div>
        <div className="holo-base" />
        {working && <div className="holo-beam" />}
      </div>
      {say && (
        <p className="holo-say" role="status" data-testid="companion-say">
          {say}
        </p>
      )}
    </div>
  );
}

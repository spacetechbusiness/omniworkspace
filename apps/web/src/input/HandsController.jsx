import { useEffect, useRef, useState } from 'react';
import { HandEngine, ComfortModel, HandGate, twoHandAnchor, twoHandTransform } from '@omni/hands-voice';
import { getCrew, onCrew, noteWho } from '../lib/crew.js';
import { useStore } from '../state/store.jsx';
import { createGlide } from './glide.js';

/**
 * Held signs and motions -> what they do, read in context. Only these act outside Sign talk:
 *   thumbs up    approve what waits (a meeting to review, the twin's work), else close the palette
 *   thumbs down  undo
 *   flick left / right (open hand, fast, sideways)   previous / next screen, or window when the
 *                page has one screen
 * Every other hand shape (two fingers, horns, fist, …) does nothing here, so a hand passing through
 * a shape on its way to another can never open, close or move anything. O(1) per event.
 */
export function signAction(name, s, { paletteOpen = false } = {}) {
  const pendingMeeting = s.meetings.some((m) => m.status === 'pending');
  const twinAwaiting = s.twin.jobs.some((j) => j.status === 'awaiting');
  const screensHere = (s.screens || []).filter((sc) => sc.pageId === (s.screens || []).find((x) => x.id === s.screenId)?.pageId).length;
  switch (name) {
    case 'thumbs-up':
      return pendingMeeting ? { intent: 'meetapprove' } : twinAwaiting ? { event: 'omni:twin-approve' } : paletteOpen ? { close: 'palette' } : null;
    case 'thumbs-down':
      return { intent: 'undo' };
    case 'swipe-left':
      return screensHere > 1 ? { intent: 'screen', op: 'prev', level: 'screen' } : { intent: 'focus', dir: 'prev' };
    case 'swipe-right':
      return screensHere > 1 ? { intent: 'screen', op: 'next', level: 'screen' } : { intent: 'focus', dir: 'next' };
    default:
      return null;
  }
}

const SIGN_TEXT = { 'thumbs-up': 'thumbs up', 'thumbs-down': 'thumbs down', 'swipe-left': 'flick left', 'swipe-right': 'flick right' };

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const PID = 7301; // pointerId of the synthetic hand pointer
// a hand must look like a hand before it counts (fewer ghost hands in a busy room), and is followed
// through fast moves once found
const TRACKING = { runningMode: 'VIDEO', minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5 };

/**
 * Air-touch targets: visible buttons and [data-air] elements, cached for 200 ms. Each element keeps
 * one id for its whole life (WeakMap), so when a press adds or removes buttons (a window opens) the
 * control under the hand is still the same target: its dwell does not restart and press it again.
 */
const targetIds = new WeakMap();
let nextTarget = 0;
const idOf = (el) => {
  let id = targetIds.get(el);
  if (!id) targetIds.set(el, (id = `t${++nextTarget}`));
  return id;
};

function makeTargets() {
  let at = 0;
  let list = [];
  const map = new Map();
  return {
    get() {
      const now = performance.now();
      if (now - at < 200) return list;
      at = now;
      map.clear();
      list = [];
      for (const el of document.querySelectorAll('button:not([disabled]), [data-air], label.tool, a.tool')) {
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
        if (el.closest('[aria-hidden="true"]')) continue;
        const id = idOf(el);
        map.set(id, el);
        list.push({ id, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, deliberate: el.matches('.danger, [data-deliberate]') });
      }
      return list;
    },
    el: (id) => map.get(id),
  };
}

const pointer = (type, x, y, extra = {}) => new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true, pointerId: PID, pointerType: 'pen', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, ...extra });

/**
 * Camera hands: MediaPipe hand landmarks (on this device; no frames leave it) -> HandEngine ->
 * board actions. Grabs, drags and ink are synthetic pointer events, so windows, sheets and the
 * whiteboard respond exactly as to a mouse. The ComfortModel tunes dwell, tolerance, smoothing
 * and the input zone underneath; nothing about it is shown.
 *
 * Who may act: HandGate (persona.js) lets through only near hands, and in solo mode only the
 * hands of the person at the helm (by their hand print, once taught), at most two. Everyone named
 * in the crew in crew mode.
 */
export function HandsController({ executor, palette, closePalette }) {
  const { state, dispatch } = useStore();
  const ref = useRef(state);
  ref.current = state;
  const video = useRef(null);
  const cursors = useRef({});
  const engine = useRef(null);
  const [status, setStatus] = useState('starting camera…');
  const fake = new URLSearchParams(location.search).has('fakehands');
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  useEffect(() => {
    const targets = makeTargets();
    let grab = null; // element-level drag in progress
    let grabHand = null; // which hand carries it
    // the cursor and a carried window glide toward the hand at the display's frame rate (glide.js)
    const glide = createGlide({
      onFrame: (key, x, y) => {
        const el = cursors.current[key];
        if (el) el.style.transform = `translate(${x}px, ${y}px)`;
        if (grab && key === grabHand) window.dispatchEvent(pointer('pointermove', x, y));
      },
    });
    let cam0 = null;
    let anchor = null;
    let zoomAt = null;

    const onAction = (e) => {
      const s = ref.current;
      switch (e.type) {
        case 'cursor': {
          const el = cursors.current[e.hand] || (cursors.current[e.hand] = spawnCursor(e.hand));
          glide.set(e.hand, e.x, e.y);
          el.dataset.pose = e.pose;
          el.classList.toggle('pinching', !!e.pinching);
          el.style.setProperty('--depth', Math.max(0.6, Math.min(1.6, e.depth || 1)));
          el.style.setProperty('--dwell', 0);
          break;
        }
        case 'dwell': {
          for (const el of Object.values(cursors.current)) el.style.setProperty('--dwell', e.progress);
          break;
        }
        case 'press': {
          const el = e.id ? targets.el(e.id) : document.elementFromPoint(e.x, e.y)?.closest('button, [data-air]');
          if (el) {
            el.classList.add('air-pressed');
            setTimeout(() => el.classList.remove('air-pressed'), 260);
            el.click();
          }
          break;
        }
        case 'grabStart':
        case 'strokeStart': {
          let el = document.elementFromPoint(e.x, e.y);
          if (!el) break;
          if (e.type === 'grabStart') {
            // select mode: a pinch anywhere on a window (a note's text, a document page) carries the
            // whole window, as a hand picks up a sheet of paper; the corner still resizes it, and a
            // surface that owns the pinch ([data-hand-own], the 3D view: pinch turns the model) keeps it
            const win = el.closest('.win');
            if (win && !el.closest('.win-resize, .win-title, [data-hand-own]')) el = win.querySelector('.win-title') || el;
          }
          grab = el;
          grabHand = e.hand;
          glide.jump(e.hand, e.x, e.y); // the carry starts exactly where the hand is
          el.dispatchEvent(pointer('pointerdown', e.x, e.y));
          break;
        }
        case 'grabMove':
        case 'strokeMove':
          if (grab) glide.set(e.hand, e.x, e.y); // the glide sends the pointer moves
          break;
        case 'grabEnd':
        case 'strokeEnd':
          if (grab) {
            // land exactly where the hand let go: finish the glide, then release
            glide.set(e.hand, e.x, e.y);
            glide.flush(e.hand);
            window.dispatchEvent(pointer('pointerup', e.x, e.y));
          }
          grab = null;
          grabHand = null;
          break;
        case 'panStart':
          cam0 = { ...s.camera, x0: e.x, y0: e.y };
          break;
        case 'panMove':
          if (cam0) dispatch({ type: 'camera', camera: { x: cam0.x + e.x - cam0.x0, y: cam0.y + e.y - cam0.y0 } });
          break;
        case 'panEnd':
          cam0 = null;
          break;
        case 'zoomStart':
          zoomAt = { ...s.camera, sx: e.x, sy: e.y - 52 };
          break;
        case 'zoomMove':
          if (zoomAt) {
            const zoom = Math.min(3, Math.max(0.12, zoomAt.zoom * e.factor));
            const k = zoom / zoomAt.zoom;
            dispatch({ type: 'camera', camera: { zoom, x: zoomAt.sx - (zoomAt.sx - zoomAt.x) * k, y: zoomAt.sy - (zoomAt.sy - zoomAt.y) * k } });
          }
          break;
        case 'zoomEnd':
          zoomAt = null;
          break;
        case 'scrollMove': {
          const el = document.elementFromPoint(e.x, e.y);
          el?.dispatchEvent(new WheelEvent('wheel', { deltaY: e.dy * 4, clientX: e.x, clientY: e.y, bubbles: true, cancelable: true }));
          break;
        }
        case 'stretchStart':
          anchor = twoHandAnchor(e.a, e.b, s.camera);
          break;
        case 'stretch':
          if (anchor) dispatch({ type: 'camera', camera: twoHandTransform(anchor, e.a, e.b) });
          break;
        case 'stretchEnd':
          anchor = null;
          break;
        case 'sign':
        case 'swipe':
        case 'clap': {
          const name = e.type === 'sign' ? e.name : e.type === 'swipe' ? `swipe-${e.dir}` : 'clap';
          window.dispatchEvent(new CustomEvent('omni:sign', { detail: { name } }));
          if (window.__omniGym && e.type === 'sign' && name !== 'thumbs-down') break; // the mind gym reads the signs
          if (window.__omniSignTalk && s.windows.some((w) => w.id === window.__omniSignTalk)) break; // Sign talk reads every sign and motion
          const act = signAction(name, s, { paletteOpen: !!paletteRef.current });
          if (!act) break; // every other shape means something only in Sign talk
          let result = 'nothing';
          if (act?.close === 'palette') {
            closePalette();
            result = 'closed palette';
          } else if (act?.event) {
            window.dispatchEvent(new CustomEvent(act.event, { detail: {} }));
            if (act.event === 'omni:listen-once') {
              window.dispatchEvent(new CustomEvent('omni:voice-start'));
              setTimeout(() => window.dispatchEvent(new CustomEvent('omni:voice-stop')), 5000);
            }
            result = act.event.replace('omni:', '');
          } else if (act?.intent && act.intent !== 'confirm') {
            if (act.intent === 'undo') engine.current?.noteUndo(performance.now());
            executor.run(act).then((r) => dispatch({ type: 'log', entry: { source: 'hands', text: SIGN_TEXT[name] || name, intent: act.intent, result: String(r ?? '') } }));
            break;
          }
          dispatch({ type: 'log', entry: { source: 'hands', text: SIGN_TEXT[name] || name, intent: act?.intent || 'sign', result } });
          break;
        }
        case 'handGone': {
          // one of two hands left the frame: its cursor goes with it
          if (grab && grabHand === e.hand) {
            window.dispatchEvent(pointer('pointerup', 0, 0));
            grab = null;
            grabHand = null;
          }
          cursors.current[e.hand]?.remove();
          delete cursors.current[e.hand];
          break;
        }
        case 'lost':
          if (grab) window.dispatchEvent(pointer('pointerup', 0, 0));
          grab = null;
          grabHand = null;
          glide.clear();
          for (const el of Object.values(cursors.current)) el.remove();
          cursors.current = {};
          break;
        default:
      }
    };

    const spawnCursor = (hand) => {
      const el = document.createElement('div');
      el.className = 'hand-cursor';
      el.dataset.hand = hand;
      el.setAttribute('aria-hidden', 'true');
      el.dataset.testid = 'hand-cursor';
      document.body.appendChild(el);
      return el;
    };

    const eng = new HandEngine({ width: innerWidth, height: innerHeight, comfort: new ComfortModel(), sensitivity: ref.current.settings.handSens || 'medium', targets: () => targets.get(), onAction });
    eng.setMode(ref.current.settings.handMode || 'select');
    engine.current = eng;
    const onResize = () => eng.resize(innerWidth, innerHeight);
    window.addEventListener('resize', onResize);
    const onUndo = () => eng.noteUndo(performance.now());
    window.addEventListener('omni:undo', onUndo);

    const gate = new HandGate({ crew: getCrew() });
    const offCrew = onCrew((c) => gate.setCrew(c));
    const feed = (all, t, aspect) => {
      // teaching the app a hand (the crew dialog) sees every hand, near or not
      window.__omniTeachHand?.(all, aspect);
      const frames = ref.current.settings.launched ? gate.filter(all, t, aspect) : all;
      noteWho('hands', gate.lastWho);
      // the launch meter, the twin and the lattice see the first hand's landmarks
      if (frames.length) window.dispatchEvent(new CustomEvent('omni:hand-frame', { detail: { landmarks: frames[0].landmarks, t, aspect, count: frames.length } }));
      eng.update(frames, t);
    };
    // test/automation hook: feed synthetic landmark frames
    window.__omniHands = (frames, t = performance.now()) => feed(frames, t, innerWidth / innerHeight);

    let stop = () => {};
    if (!fake) {
      let alive = true;
      let raf;
      let stream;
      (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
          if (!alive) return stream.getTracks().forEach((t) => t.stop());
          const v = video.current;
          v.srcObject = stream;
          await v.play();
          setStatus('loading hand model…');
          const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
          const files = await FilesetResolver.forVisionTasks(WASM);
          let lm;
          const numHands = 2;
          try {
            lm = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, ...TRACKING, numHands });
          } catch {
            lm = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, ...TRACKING, numHands });
          }
          if (!alive) return;
          setStatus('');
          let lastTs = -1;
          let lastStamp = -1;
          const loop = () => {
            if (!alive) return;
            raf = requestAnimationFrame(loop); // first: one bad frame must never stop the loop
            if (v.readyState < 2 || !v.videoWidth || v.currentTime === lastTs) return; // the same frame twice wastes a detection
            lastTs = v.currentTime;
            // VIDEO mode rejects a timestamp that does not grow
            const now = performance.now();
            const stamp = now <= lastStamp ? lastStamp + 1 : now;
            lastStamp = stamp;
            try {
              const r = lm.detectForVideo(v, stamp);
              const frames = (r.landmarks || []).map((landmarks, i) => ({ landmarks, handedness: r.handedness?.[i]?.[0]?.categoryName }));
              feed(frames, stamp, v.videoWidth / v.videoHeight);
            } catch {
              // a GPU or context hiccup skips this frame only
            }
          };
          loop();
        } catch (e) {
          setStatus(`Hands unavailable: ${e.message}`);
          dispatch({ type: 'toast', kind: 'error', text: `Camera hands unavailable: ${e.message}. Mouse, touch, voice and Ctrl+K still work.` });
        }
      })();
      stop = () => {
        alive = false;
        cancelAnimationFrame(raf);
        stream?.getTracks().forEach((t) => t.stop());
      };
    } else setStatus('');

    return () => {
      stop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('omni:undo', onUndo);
      delete window.__omniHands;
      offCrew();
      glide.clear();
      for (const el of Object.values(cursors.current)) el.remove();
      cursors.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      engine.current?.setMode(state.settings.handMode || 'select');
    } catch {}
  }, [state.settings.handMode]);

  useEffect(() => {
    try {
      engine.current?.setSensitivity(state.settings.handSens || 'medium');
    } catch {}
  }, [state.settings.handSens]);

  return (
    <div className="cam-preview" data-testid="cam-preview" aria-label="Camera preview (stays on this device)">
      <video ref={video} playsInline muted />
      {status && <span className="cam-status">{status}</span>}
    </div>
  );
}

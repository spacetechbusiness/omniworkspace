import { useEffect, useRef, useState } from 'react';
import { HandEngine, ComfortModel, twoHandAnchor, twoHandTransform } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const PID = 7301; // pointerId of the synthetic hand pointer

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
    let cam0 = null;
    let anchor = null;
    let zoomAt = null;

    const onAction = (e) => {
      const s = ref.current;
      switch (e.type) {
        case 'cursor': {
          const el = cursors.current[e.hand] || (cursors.current[e.hand] = spawnCursor(e.hand));
          el.style.transform = `translate(${e.x}px, ${e.y}px)`;
          el.dataset.pose = e.pose;
          el.classList.toggle('pinching', !!e.pinching);
          el.style.setProperty('--depth', Math.max(0.6, Math.min(1.6, e.depth || 1)));
          el.style.setProperty('--dwell', 0);
          if (grab) window.dispatchEvent(pointer('pointermove', e.x, e.y));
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
          el.dispatchEvent(pointer('pointerdown', e.x, e.y));
          break;
        }
        case 'grabMove':
        case 'strokeMove':
          if (grab) window.dispatchEvent(pointer('pointermove', e.x, e.y));
          break;
        case 'grabEnd':
        case 'strokeEnd':
          if (grab) window.dispatchEvent(pointer('pointerup', e.x, e.y));
          grab = null;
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
        case 'snap':
          // a finger snap the camera saw: same as a heard snap (no microphone needed)
          executor.run({ intent: 'dock', toggle: true });
          dispatch({ type: 'log', entry: { source: 'snap', text: 'finger snap (camera)', intent: 'dock', result: 'toggled apps' } });
          break;
        case 'sign':
          if (e.name === 'thumbs-up') {
            // confirm: a waiting twin action, else close the palette
            if (s.twin.jobs.some((j) => j.status === 'awaiting')) window.dispatchEvent(new CustomEvent('omni:twin-approve', { detail: {} }));
            else if (paletteRef.current) closePalette();
            dispatch({ type: 'log', entry: { source: 'hands', text: 'thumbs up', intent: 'confirm', result: 'confirmed' } });
          } else {
            dispatch({ type: 'undo' });
            engine.current?.noteUndo(performance.now());
            dispatch({ type: 'log', entry: { source: 'hands', text: 'thumbs down', intent: 'undo', result: 'undo' } });
          }
          break;
        case 'lost':
          if (grab) window.dispatchEvent(pointer('pointerup', 0, 0));
          grab = null;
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

    const feed = (frames, t, aspect) => {
      eng.update(frames, t);
      if (frames.length) window.dispatchEvent(new CustomEvent('omni:hand-frame', { detail: { landmarks: frames[0].landmarks, t, aspect } }));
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
          try {
            lm = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2 });
          } catch {
            lm = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2 });
          }
          if (!alive) return;
          setStatus('');
          let lastTs = -1;
          const loop = () => {
            if (!alive) return;
            const now = performance.now();
            if (v.readyState >= 2 && v.currentTime !== lastTs) {
              lastTs = v.currentTime;
              const r = lm.detectForVideo(v, now);
              const frames = (r.landmarks || []).map((landmarks, i) => ({ landmarks, handedness: r.handedness?.[i]?.[0]?.categoryName }));
              feed(frames, now, v.videoWidth / v.videoHeight);
            }
            raf = requestAnimationFrame(loop);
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

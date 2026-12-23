import { useEffect } from 'react';
import { SnapDetector } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';

/**
 * Finger snap from the microphone (audio stays on this device): a bright, sudden click that dies
 * within ~120 ms folds or unfolds the app orb. Speech, claps of low pitch and steady noise are
 * ignored by the detector.
 */
export function SnapController({ executor }) {
  const { dispatch } = useStore();
  useEffect(() => {
    let alive = true;
    let ctx;
    let stream;
    let iv;
    let unwake = () => {};
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        // a context made without a click (snaps restored on a new visit, or after the permission
        // prompt) starts suspended and hears only silence: resume it now and on the next click or key
        const wake = () => ctx?.state === 'suspended' && ctx.resume().catch(() => {});
        wake();
        unwake = () => ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.removeEventListener(ev, wake, true));
        ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.addEventListener(ev, wake, true));
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 1024;
        src.connect(an);
        const det = new SnapDetector({ sampleRate: ctx.sampleRate });
        const buf = new Float32Array(an.fftSize);
        // the analyser holds the last 1024 samples (~21 ms); poll a little faster than that
        iv = setInterval(() => {
          an.getFloatTimeDomainData(buf);
          const r = det.update(buf, performance.now());
          if (r.snap) {
            executor.run({ intent: 'dock', toggle: true });
            dispatch({ type: 'log', entry: { source: 'snap', text: 'finger snap', intent: 'dock', result: 'toggled apps' } });
          }
        }, 16);
      } catch (e) {
        dispatch({ type: 'toast', kind: 'error', text: `Microphone unavailable for snaps: ${e.message}` });
        dispatch({ type: 'settings', settings: { snap: false } });
      }
    })();
    return () => {
      alive = false;
      clearInterval(iv);
      unwake();
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
    };
  }, [executor, dispatch]);
  return null;
}

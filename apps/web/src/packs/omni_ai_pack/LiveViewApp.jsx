import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { ask, omnistackReady, blobToBase64 } from '../../ai/omnistack.js';
import { fitSize, toGrey, frameDiff, lookPrompt, lookKind, isQuiet, JPEG_QUALITY, THUMB, CHANGE } from '../../ai/vision.js';

const LIVE_EVERY_MS = 2500;

/**
 * Live view: the camera (the glasses' own camera when this runs as a glasses web app, else the
 * phone's back camera or the laptop's) and Omnistack's eyes. Say "what am I looking at", "read
 * this" or "translate this" (or tap Look) and one small frame goes to Omnistack; the answer is shown
 * and spoken. Live mode looks again only when the view has changed, one request at a time.
 * Frames are never stored; only the answers stay with the window.
 */
export function LiveViewApp({ win }) {
  const { state, dispatch } = useStore();
  const p = win.props;
  const video = useRef(null);
  const stream = useRef(null);
  const busy = useRef(false);
  const lastThumb = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [cam, setCam] = useState('starting'); // starting | on | off | error
  const [err, setErr] = useState('');
  const [answers, setAnswers] = useState(p.answers || []);
  const [working, setWorking] = useState(false);
  const facing = p.facing || 'environment';
  const speak = p.speak !== false;

  // camera on while the window is open
  useEffect(() => {
    let stop = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCam('error');
        setErr('This device gives no camera to web pages.');
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (stop) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setCam('on');
      } catch (e) {
        setCam('error');
        setErr(e.name === 'NotAllowedError' ? 'The camera is blocked for this site: allow it in the browser’s site settings.' : `No camera (${e.message}).`);
      }
    })();
    return () => {
      stop = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [facing]);

  /** The current frame: a small JPEG to send, and a grey thumbnail to compare. */
  const grab = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return null;
    const { w, h } = fitSize(v.videoWidth, v.videoHeight);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    const t = document.createElement('canvas');
    t.width = THUMB.w;
    t.height = THUMB.h;
    const tc = t.getContext('2d', { willReadFrequently: true });
    tc.drawImage(v, 0, 0, THUMB.w, THUMB.h);
    const thumb = toGrey(tc.getImageData(0, 0, THUMB.w, THUMB.h).data);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', JPEG_QUALITY));
    return { blob, thumb, w, h };
  };

  const say = (text) => {
    if (!speak || !text || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  };

  /** One look. kind 'live' is quiet when nothing changed. */
  const look = async (question, { live = false } = {}) => {
    if (busy.current) return;
    const s = stateRef.current;
    if (!omnistackReady(s.settings)) {
      setErr('Live view needs Omnistack through the Omni API (AI Studio → Omnistack).');
      return;
    }
    const f = await grab();
    if (!f) return;
    if (live && frameDiff(f.thumb, lastThumb.current) < CHANGE) return; // the same view: nothing to send
    busy.current = true;
    setWorking(true);
    const t0 = performance.now();
    try {
      const kind = live ? 'live' : lookKind(question);
      const r = await ask({ text: lookPrompt(question, kind), outputs: ['text'], files: [{ name: 'view.jpg', data: await blobToBase64(f.blob) }], tier: s.settings.ai?.models?.omnistack || 'auto', settings: s.settings, extra: { max_tokens: kind === 'read' || kind === 'translate' ? 400 : 120 } });
      lastThumb.current = f.thumb;
      if (live && isQuiet(r.text)) return;
      const a = { q: question || (live ? 'live' : 'look'), text: r.text || '(no answer)', ms: Math.round(performance.now() - t0), size: `${f.w}×${f.h}`, kb: Math.round(f.blob.size / 1024), at: Date.now() };
      setAnswers((x) => [...x, a].slice(-30));
      say(a.text);
      setErr('');
    } catch (e) {
      setErr(`Omnistack: ${e.message}`);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };
  const lookRef = useRef(look);
  lookRef.current = look;

  // questions arriving by voice ("what am I looking at") or another window
  const lastNonce = useRef(null);
  useEffect(() => {
    if (p.nonce && p.nonce !== lastNonce.current && cam === 'on') {
      lastNonce.current = p.nonce;
      lookRef.current(p.ask || '');
    }
  }, [p.nonce, p.ask, cam]);

  // live mode: look again every few seconds, but only when the view changed
  useEffect(() => {
    if (!p.live || cam !== 'on') return undefined;
    const t = setInterval(() => !document.hidden && lookRef.current('', { live: true }), LIVE_EVERY_MS);
    return () => clearInterval(t);
  }, [p.live, cam]);

  useEffect(() => {
    const t = setTimeout(() => dispatch({ type: 'props', id: win.id, props: { answers: answers.slice(-20) } }), 400);
    return () => clearTimeout(t);
  }, [answers, win.id, dispatch]);

  const set = (props) => dispatch({ type: 'props', id: win.id, props });
  return (
    <div className="app liveview" data-testid="liveview">
      <div className="toolbar small">
        <button className="btn" onClick={() => look('What am I looking at?')} disabled={working || cam !== 'on'} data-testid="lv-look">👁 Look</button>
        <button className="tool" onClick={() => look('Read this')} disabled={working || cam !== 'on'} data-testid="lv-read">Read</button>
        <button className={`tool${p.live ? ' on' : ''}`} aria-pressed={!!p.live} onClick={() => set({ live: !p.live })} data-testid="lv-live" title="Looks again by itself when the view changes">● Live</button>
        <button className={`tool${speak ? ' on' : ''}`} onClick={() => set({ speak: !speak })} data-testid="lv-speak">🔊</button>
        <button className="tool" onClick={() => set({ facing: facing === 'environment' ? 'user' : 'environment' })} title="Front / back camera">⇄</button>
        <span className="spacer" />
        <span className="pill" data-testid="lv-state">{working ? 'looking…' : cam === 'on' ? (p.live ? 'live' : 'ready') : cam}</span>
      </div>
      <video ref={video} className="lv-video" muted playsInline autoPlay data-testid="lv-video" />
      {err && <p className="error small" data-testid="lv-error">{err}</p>}
      <ol className="chat" data-own-wheel data-testid="lv-answers">
        {!answers.length && <li className="muted">Say “what am I looking at”, “read this” or “translate this”, or tap Look. Live looks again by itself when the view changes.</li>}
        {answers.map((a, i) => (
          <li key={i} className="msg ai" data-testid="lv-answer">
            {a.text}
            <div className="muted small">{a.q} · {a.size}, {a.kb} kB · {(a.ms / 1000).toFixed(1)} s</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

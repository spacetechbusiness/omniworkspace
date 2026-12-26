import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { hologram, twinId, AVATAR_KEY, planJob, newJob } from '../../lib/twin.js';
import { presence } from './TwinRunner.jsx';
import { getKey } from '../../ai/keys.js';
import { FEATURES } from '../../features.js';

const W = 192;
const H = 240;

function loadAvatar() {
  try {
    return JSON.parse(localStorage.getItem(AVATAR_KEY) || 'null');
  } catch {
    return null;
  }
}

/** Cover-crop any image source into a W x H canvas and return its ImageData. */
function grab(src, sw, sh) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const k = Math.max(W / sw, H / sh);
  g.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
  return g.getImageData(0, 0, W, H);
}

function toDataUrl(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return c.toDataURL('image/png');
}

/**
 * Digital twin: photo -> holographic android avatar (AR over the live camera), and a worker that
 * progresses assigned tasks while you are away, asking first or completing on its own.
 */
export function TwinApp() {
  const { state, dispatch } = useStore();
  const twin = state.twin;
  const [avatar, setAvatar] = useState(loadAvatar);
  const [cam, setCam] = useState(null); // 'photo' | 'ar' | null
  const [here, setHere] = useState(presence.present);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  const video = useRef(null);
  const stream = useRef(null);

  useEffect(() => {
    const on = (e) => setHere(e.detail.present);
    window.addEventListener('omni:presence', on);
    return () => window.removeEventListener('omni:presence', on);
  }, []);

  // ---- camera (front-facing on phones and iPads)
  useEffect(() => {
    if (!cam) return;
    let alive = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
      } catch (e) {
        setErr(`Camera unavailable: ${e.message}. You can upload a photo instead.`);
        setCam(null);
      }
    })();
    return () => {
      alive = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [cam]);

  const make = (img) => {
    const holo = hologram(img);
    const a = { img: toDataUrl(holo), id: twinId(img), at: Date.now() };
    try {
      localStorage.setItem(AVATAR_KEY, JSON.stringify(a)); // the hologram only; the photo is discarded
    } catch {}
    setAvatar(a);
    setErr('');
  };
  const snap = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    make(grab(v, v.videoWidth, v.videoHeight));
    setCam(null);
  };
  const upload = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      make(grab(im, im.naturalWidth, im.naturalHeight));
      URL.revokeObjectURL(url);
    };
    im.onerror = () => setErr('Could not read that image.');
    im.src = url;
  };

  const assign = (task) => {
    const hasAI = FEATURES.ai && !!getKey(state.settings.ai?.provider || 'claude');
    dispatch({ type: 'twinJob', job: newJob(task, planJob(task, { hasAI })) });
  };
  const addAndAssign = (e) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    const t = { id: `t${Date.now().toString(36)}`, title, priority: 'normal', due: null, done: false, created: Date.now() };
    dispatch({ type: 'task', task: t });
    assign(t);
    setDraft('');
  };

  const busyIds = new Set(twin.jobs.filter((j) => !['done', 'declined', 'failed'].includes(j.status)).map((j) => j.taskId));
  const open = state.tasks.filter((t) => !t.done && !busyIds.has(t.id));
  const approve = (id, yes) => window.dispatchEvent(new CustomEvent('omni:twin-approve', { detail: { id, yes } }));
  const waiting = twin.jobs.filter((j) => j.status === 'awaiting');

  return (
    <div className="app twin" data-own-wheel>
      <section className="twin-head">
        <div className={`holo${cam === 'ar' ? ' ar' : ''}`} data-testid="twin-avatar">
          {cam && <video ref={video} className="twin-video" playsInline muted />}
          {avatar ? <img src={avatar.img} alt="Your holographic twin" className={cam === 'ar' ? 'float' : ''} /> : !cam && <div className="holo-empty">◉</div>}
          <div className="holo-scan" aria-hidden />
          {cam === 'ar' && <div className="ar-hud" aria-hidden><span>{avatar?.id || 'OMNI-····'}</span><span>{here ? 'PRESENT' : 'AWAY'}</span></div>}
        </div>
        <div className="twin-meta">
          <input className="title-input" value={twin.name} onChange={(e) => dispatch({ type: 'twin', twin: { name: e.target.value.slice(0, 40) } })} aria-label="Twin name" />
          <div className="small muted">
            {avatar ? <>ID <code data-testid="twin-id">{avatar.id}</code></> : 'No avatar yet'} · <span className={`dot ${here ? 'on' : 'off'}`} /> {here ? 'you are here' : 'you are away: the twin is working'}
          </div>
          <div className="row wrap">
            {cam === 'photo' ? (
              <>
                <button className="btn" onClick={snap} data-testid="twin-capture">Capture</button>
                <button className="tool" onClick={() => setCam(null)}>Cancel</button>
              </>
            ) : (
              <>
                <button className="btn" onClick={() => setCam('photo')}>Take photo</button>
                <label className="tool file">
                  Upload photo <input type="file" accept="image/*" capture="user" onChange={(e) => upload(e.target.files[0])} data-testid="twin-upload" hidden />
                </label>
                {avatar && <button className="tool" onClick={() => setCam(cam === 'ar' ? null : 'ar')} data-testid="twin-ar">{cam === 'ar' ? 'Close AR' : 'AR view'}</button>}
                {avatar && <button className="tool danger" onClick={() => { localStorage.removeItem(AVATAR_KEY); setAvatar(null); }}>Delete avatar</button>}
              </>
            )}
          </div>
          {err && <p className="error small">{err}</p>}
          <div className="seg" role="radiogroup" aria-label="Approval">
            <button role="radio" aria-checked={twin.mode === 'approve'} className={twin.mode === 'approve' ? 'on' : ''} onClick={() => dispatch({ type: 'twin', twin: { mode: 'approve' } })} data-testid="twin-mode-approve">Ask me first</button>
            <button role="radio" aria-checked={twin.mode === 'auto'} className={twin.mode === 'auto' ? 'on' : ''} onClick={() => dispatch({ type: 'twin', twin: { mode: 'auto' } })} data-testid="twin-mode-auto">Complete on its own</button>
          </div>
          <label className="small row">
            <input type="checkbox" checked={!!twin.workWhilePresent} onChange={(e) => dispatch({ type: 'twin', twin: { workWhilePresent: e.target.checked } })} /> also work while I'm here
          </label>
          <label className="small row">
            <input type="checkbox" checked={twin.speak !== false} onChange={(e) => dispatch({ type: 'twin', twin: { speak: e.target.checked } })} /> speak a summary when I return
          </label>
        </div>
      </section>

      {waiting.length > 0 && (
        <section className="twin-approvals" data-testid="twin-approvals">
          <h4>Waiting for you ({waiting.length})</h4>
          {waiting.map((j) => (
            <div key={j.id} className="approval">
              <span className="grow">
                <strong>{j.title}</strong>
                <br />
                <span className="small muted">{j.pending?.type === 'command' ? `run “${j.pending.text}”` : `${j.pending?.name} ${JSON.stringify(j.pending?.input || {}).slice(0, 120)}`}</span>
              </span>
              <button className="btn" onClick={() => approve(j.id, true)} data-testid="twin-approve">Approve</button>
              <button className="tool" onClick={() => approve(j.id, false)}>Decline</button>
            </div>
          ))}
          {waiting.length > 1 && <button className="tool" onClick={() => window.dispatchEvent(new CustomEvent('omni:twin-approve', { detail: { all: true } }))}>Approve all</button>}
        </section>
      )}

      <section className="twin-assign">
        <h4>Assign tasks</h4>
        <form className="row" onSubmit={addAndAssign}>
          <input className="grow" placeholder="e.g. schedule a review with Ana friday at 3 · write a doc about Q3" value={draft} onChange={(e) => setDraft(e.target.value)} data-testid="twin-task" />
          <button className="btn" type="submit" data-testid="twin-assign">Assign</button>
        </form>
        <ul className="twin-open">
          {open.slice(0, 20).map((t) => (
            <li key={t.id}>
              <span className="grow">{t.title}</span>
              <button className="tool" onClick={() => assign(t)}>Give to twin</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="twin-jobs">
        <div className="row">
          <h4 className="grow">Work log</h4>
          <button className="tool" onClick={() => window.dispatchEvent(new CustomEvent('omni:twin-run'))} data-testid="twin-run">Start now</button>
          <button className="tool" onClick={() => dispatch({ type: 'twinClear' })}>Clear finished</button>
        </div>
        <ol className="job-list" data-testid="twin-jobs">
          {[...twin.jobs].reverse().map((j) => (
            <li key={j.id} className={`job ${j.status}`} data-status={j.status}>
              <span className={`chip ${j.status}`}>{j.status}</span> <strong>{j.title}</strong> <span className="muted small">· {j.plan.kind}</span>
              {j.log?.length > 0 && <div className="small muted">{j.log[j.log.length - 1].text}</div>}
            </li>
          ))}
          {!twin.jobs.length && <li className="muted">Hand over tasks; the twin works on them when you step away{twin.mode === 'approve' ? ' and asks before changing anything' : ''}.</li>}
        </ol>
      </section>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import { enrollHand, enrollVoice, syntheticHand } from '@omni/hands-voice';
import { useStore } from '../../state/store.jsx';
import { getOwner, onOwner, setOwner } from '../../security/owner.js';
import { ear } from '../../input/VoiceController.jsx';
import { QR_MAX, shareBase } from '../../lib/sharelink.js';
import { makeIdentity, sealIdentity, openIdentity, makeLifePass, decodeLifePass, avatarFromImage, LP_KEY_STORE } from './lib/lifepass.js';
import * as vault from './lib/vault.js';
import { register as registerPasskey, passkeySupported } from './lib/passkey.js';
import { AvatarHolo } from './AvatarHolo.jsx';
import './identity.css';

const q = () => new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const FAKE_VOICE = q().has('fakevoice');
const FAKE_HANDS = q().has('fakehands');
const HAND_FRAMES = 30;

/** LifePass draft (name, avatar, sealed key): its own storage key, never in the workspace, a link or an export. */
function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(LP_KEY_STORE) || 'null') || {};
  } catch {
    return {};
  }
}
function writeDraft(d) {
  try {
    localStorage.setItem(LP_KEY_STORE, JSON.stringify(d));
  } catch {}
}

function qrPath(text) {
  if (!text || text.length > QR_MAX) return null;
  try {
    const qr = encode(text, { ecc: text.length < 1200 ? 'M' : 'L', border: 0 });
    let d = '';
    qr.data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x + 4} ${y + 4}h1v1h-1z`)));
    return { d, size: qr.size + 8 };
  } catch {
    return null;
  }
}

async function qrPngUrl(qr, px = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, px, px);
  g.fillStyle = '#000';
  g.scale(px / qr.size, px / qr.size);
  g.fill(new Path2D(qr.d));
  return c.toDataURL('image/png');
}

/** Keep the owner profiles sealed too when the lock is open. */
async function persistOwner() {
  if (vault.isUnlocked()) await vault.sealOwner({ hand: getOwner().hand || null, voice: getOwner().voice || null });
}

/**
 * LifePass: your digital identity (profile tab), owner-only input (owner tab) and the one-person
 * lock (lock tab). props: tab, enroll ('hand' | 'voice' | 'face'), open (a LifePass payload).
 */
export function LifePassApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const tab = win.props.tab || (win.props.open ? 'profile' : 'profile');
  const setTab = (t) => dispatch({ type: 'props', id: win.id, props: { tab: t } });
  const [owner, setOwnerState] = useState(getOwner());
  useEffect(() => onOwner(setOwnerState), []);
  useEffect(() => {
    if (win.props.enroll === 'hand' || win.props.enroll === 'voice') setTab('owner');
  }, [win.props.enroll, win.props.nonce]);

  return (
    <div className="app lifepass" data-own-wheel data-testid="lifepass">
      <div className="tabs" role="tablist">
        {[
          ['profile', 'LifePass'],
          ['owner', 'Owner only'],
          ['lock', 'Lock'],
        ].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} data-testid={`lp-tab-${k}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'profile' && <ProfileTab win={win} owner={owner} />}
      {tab === 'owner' && <OwnerTab owner={owner} executor={executor} ownerOnly={!!state.settings.ownerOnly} autostart={win.props.enroll} nonce={win.props.nonce} />}
      {tab === 'lock' && <LockTab owner={owner} />}
    </div>
  );
}

function ProfileTab({ win, owner }) {
  const [draft, setDraft] = useState(readDraft);
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [made, setMade] = useState(null); // {link, profile}
  const [png, setPng] = useState(null);
  const [openText, setOpenText] = useState(win.props.open || '');
  const [openPass, setOpenPass] = useState('');
  const [opened, setOpened] = useState(null);
  const qr = useMemo(() => (made ? qrPath(made.link) : null), [made]);
  useEffect(() => {
    setPng(null);
    if (qr) qrPngUrl(qr).then(setPng);
  }, [qr]);
  const save = (patch) => {
    const d = { ...readDraft(), ...patch };
    writeDraft(d);
    setDraft(d);
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const img = await createImageBitmap(file);
      save({ avatar: await avatarFromImage(img) }); // the photo itself is not kept
      img.close?.();
    } catch (x) {
      setErr(`Could not read the photo: ${x.message}`);
    }
  };

  const make = async () => {
    setErr('');
    if (String(pass).trim().length < 8) return setErr('Use a passphrase of at least 8 characters (three or four words is best).');
    setBusy(true);
    try {
      let identity;
      const d = readDraft();
      if (d.sealed) identity = await openIdentity(d.sealed, pass);
      else {
        identity = await makeIdentity();
        save({ sealed: await sealIdentity(identity, pass) });
      }
      const fields = { name: d.name || 'Me', avatar: d.avatar || null, voice: owner.voice || null, hand: owner.hand || null };
      const out = await makeLifePass(fields, identity, pass, { base: shareBase(), maxLen: QR_MAX });
      save({ omniId: identity.omniId, made: Date.now() });
      setMade(out);
    } catch (x) {
      setErr(x.message === 'wrong passphrase' ? 'That is not the passphrase this LifePass was made with.' : x.message);
    } finally {
      setBusy(false);
    }
  };

  const openPassAction = async () => {
    setErr('');
    setOpened(null);
    setBusy(true);
    try {
      setOpened(await decodeLifePass(openText.trim(), openPass));
    } catch (x) {
      setErr(x.message === 'wrong passphrase' ? 'Wrong passphrase for this LifePass.' : x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lp-body">
      <div className="lp-id">
        <AvatarHolo avatar={draft.avatar} size={150} />
        <div className="lp-fields">
          <label className="small muted">
            Name on the pass
            <input data-testid="lp-name" value={draft.name || ''} maxLength={60} placeholder="Your name" onChange={(e) => save({ name: e.target.value })} />
          </label>
          <label className="tool lp-file">
            📷 Photo → AR avatar
            <input type="file" accept="image/*" capture="user" data-testid="lp-photo" onChange={onPhoto} hidden />
          </label>
          <p className="small muted">The photo stays on this device only long enough to make a 24 × 24 avatar with depth; it is not kept.</p>
          {draft.omniId && (
            <p className="small">
              omni-ID <code data-testid="lp-omniid">{draft.omniId}</code>
            </p>
          )}
          <p className="small muted">
            Voice tone {owner.voice ? '✓' : '—'} · hand {owner.hand ? '✓' : '—'} (register them in Owner only)
          </p>
        </div>
      </div>
      <div className="row wrap">
        <input type="password" data-testid="lp-pass" placeholder="Passphrase (opens the QR code)" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
        <button className="btn" data-testid="lp-make" disabled={busy} onClick={make}>
          {busy ? 'Sealing…' : 'Make my LifePass QR'}
        </button>
      </div>
      {err && (
        <p className="lp-error" role="alert" data-testid="lp-error">
          {err}
        </p>
      )}
      {made && (
        <div className="lp-made holo-in">
          {qr ? (
            <svg className="lp-qr" data-testid="lp-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="LifePass QR code">
              <rect width={qr.size} height={qr.size} fill="#fff" />
              <path d={qr.d} fill="#000" />
            </svg>
          ) : (
            <p className="muted">Too long for a QR code; use the link.</p>
          )}
          <div className="lp-made-side">
            <p className="small">Everything in this code is encrypted (AES-256-GCM) and signed (ECDSA P-256). Without the passphrase it reads as random bytes.</p>
            <input readOnly className="lp-link" data-testid="lp-link" value={made.link} onFocus={(e) => e.target.select()} />
            <div className="row wrap">
              <button className="tool" onClick={() => navigator.clipboard?.writeText(made.link)}>
                Copy link
              </button>
              {png && (
                <a className="tool" href={png} download="lifepass-qr.png" data-testid="lp-png">
                  Download PNG
                </a>
              )}
            </div>
          </div>
        </div>
      )}
      <details className="lp-open" open={!!win.props.open}>
        <summary>Open a LifePass</summary>
        <div className="row wrap">
          <input data-testid="lp-open-input" placeholder="LifePass link or code" value={openText} onChange={(e) => setOpenText(e.target.value)} />
          <input type="password" data-testid="lp-open-pass" placeholder="Its passphrase" value={openPass} onChange={(e) => setOpenPass(e.target.value)} />
          <button className="btn" data-testid="lp-open" disabled={busy || !openText} onClick={openPassAction}>
            Open
          </button>
        </div>
        {opened && (
          <div className="lp-opened" data-testid="lp-opened">
            <AvatarHolo avatar={opened.profile.avatar} size={110} testid="lp-opened-avatar" />
            <div>
              <strong data-testid="lp-opened-name">{opened.profile.name}</strong>
              <p className="small">
                omni-ID <code>{opened.profile.omniId}</code>
              </p>
              <p className={`small ${opened.valid ? 'ok' : 'lp-error'}`} data-testid="lp-opened-valid">
                {opened.valid ? '✓ Signature valid: made by the holder of this omni-ID and unchanged.' : '✕ Signature does not match: this pass was changed or forged.'}
              </p>
              <p className="small muted">Made {new Date(opened.profile.created).toLocaleString()}</p>
            </div>
          </div>
        )}
      </details>
    </div>
  );
}

function Ring({ value }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg className="lp-ring" viewBox="0 0 44 44" aria-hidden>
      <circle cx="22" cy="22" r={r} className="track" />
      <circle cx="22" cy="22" r={r} className="fill" strokeDasharray={`${c * value} ${c}`} />
    </svg>
  );
}

function OwnerTab({ owner, executor, ownerOnly, autostart, nonce }) {
  const [hand, setHand] = useState(null); // {frames, aspect} while recording
  const [voice, setVoice] = useState([]); // samples
  const [msg, setMsg] = useState('');
  const [rec, setRec] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    if (autostart === 'hand') setHand({ frames: [], aspect: 1 });
    if (autostart === 'voice') setVoice([]);
  }, [autostart, nonce]);

  // hand enrolment: frames from the camera (HandsController emits omni:hand-frame)
  useEffect(() => {
    if (!hand) return;
    const on = (e) => {
      const { landmarks, aspect = 1, t = performance.now() } = e.detail || {};
      if (!landmarks || t - last.current < 60) return;
      last.current = t;
      setHand((h) => (h ? { frames: [...h.frames, landmarks], aspect } : h));
    };
    window.addEventListener('omni:hand-frame', on);
    return () => window.removeEventListener('omni:hand-frame', on);
  }, [!!hand]);
  useEffect(() => {
    if (!hand || hand.frames.length < HAND_FRAMES) return;
    const p = enrollHand(hand.frames, hand.aspect);
    setHand(null);
    if (!p) return setMsg('Could not read the hand clearly; try again in better light.');
    setOwner({ hand: p });
    persistOwner();
    setMsg(`Hand registered (${p.n} frames, ${Object.keys(p.poses).length} poses).`);
  }, [hand]);

  const fakeHand = () => {
    const poses = ['open', 'point', 'peace', 'fist'];
    const frames = Array.from({ length: 32 }, (_, i) => syntheticHand(poses[i % 4], { x: 0.4 + i * 0.005, size: 0.16 + i * 0.002 }));
    const p = enrollHand(frames, 1);
    setHand(null);
    setOwner({ hand: p });
    persistOwner();
    setMsg(`Hand registered (${p.n} frames, ${Object.keys(p.poses).length} poses).`);
  };

  const sample = async () => {
    setMsg('');
    let s;
    if (FAKE_VOICE) {
      ear.reset();
      ear.speak('owner');
      s = ear.take();
    } else {
      try {
        await ear.start();
      } catch {
        return setMsg('The microphone is needed to learn your voice.');
      }
      ear.reset();
      setRec(true);
      await new Promise((ok) => setTimeout(ok, 2600));
      setRec(false);
      s = ear.take();
      if (!ownerOnly) ear.stop();
    }
    if (!s) return setMsg('Did not hear enough voice; say the whole passphrase, close to the microphone.');
    const next = [...voice, s];
    if (next.length < 3) return setVoice(next);
    const p = enrollVoice(next);
    setVoice([]);
    if (!p) return setMsg('The three samples did not agree; try again in a quiet place.');
    setOwner({ voice: p });
    persistOwner();
    setMsg(`Voice registered (pitch ${Math.round(p.f0)} Hz, consistency ${Math.round(p.self * 100)} %).`);
  };

  return (
    <div className="lp-body">
      <p className="small">
        Owner only: the app follows <b>your</b> hand and <b>your</b> voice, close to the microphone. Other hands in view and voices from across the room are ignored — useful in an office, a café, a crowd.
      </p>
      <section className="lp-card">
        <h4>✋ Your hand</h4>
        <p className="small muted" data-testid="lp-hand-status">
          {owner.hand ? `Registered · ${owner.hand.n} frames · ${Object.keys(owner.hand.poses || {}).length} poses` : 'Not registered'}
        </p>
        {hand ? (
          <div className="row">
            <Ring value={hand.frames.length / HAND_FRAMES} />
            <span className="small">Show your open hand, then point, then two fingers, then a fist… ({hand.frames.length}/{HAND_FRAMES})</span>
            <button className="tool" data-testid="lp-hand-cancel" onClick={() => setHand(null)}>
              Cancel
            </button>
            {FAKE_HANDS && (
              <button className="tool" data-testid="lp-hand-fake" onClick={fakeHand}>
                Use test hand
              </button>
            )}
          </div>
        ) : (
          <div className="row wrap">
            <button className="btn" data-testid="lp-hand-start" onClick={() => setHand({ frames: [], aspect: 1 })}>
              {owner.hand ? 'Register again' : 'Register my hand'}
            </button>
            {FAKE_HANDS && (
              <button className="tool" data-testid="lp-hand-fake" onClick={fakeHand}>
                Use test hand
              </button>
            )}
            {owner.hand && (
              <button className="tool" onClick={() => setOwner({ hand: null })}>
                Forget
              </button>
            )}
          </div>
        )}
        {hand && <p className="small muted">Turn the camera on (✋) if the count does not move.</p>}
      </section>
      <section className="lp-card">
        <h4>🎙 Your voice</h4>
        <p className="small muted" data-testid="lp-voice-status">
          {owner.voice ? `Registered · pitch ${Math.round(owner.voice.f0)} Hz` : 'Not registered'}
        </p>
        <div className="row wrap">
          <button className={`btn${rec ? ' on' : ''}`} data-testid="lp-voice-sample" disabled={rec} onClick={sample}>
            {rec ? 'Listening… say your passphrase' : `Say your passphrase (${voice.length + 1} of 3)`}
          </button>
          {owner.voice && (
            <button className="tool" onClick={() => setOwner({ voice: null })}>
              Forget
            </button>
          )}
        </div>
        <p className="small muted">Kept: 24 numbers for the shape of your voice and its pitch. No recording is kept.</p>
      </section>
      <label className="row lp-switch-row">
        <button className={`switch${ownerOnly ? ' on' : ''}`} role="switch" aria-checked={ownerOnly} data-testid="lp-owner-only" disabled={!owner.hand && !owner.voice} onClick={() => executor.run({ intent: 'owneronly', on: !ownerOnly })}>
          <span />
        </button>
        <span>Owner only {ownerOnly ? 'on' : 'off'}</span>
      </label>
      {msg && (
        <p className="small lp-msg" role="status" data-testid="lp-msg">
          {msg}
        </p>
      )}
      <p className="small muted">Honest limits: a hand shape and a voice tone are soft signs. A lookalike hand or a good recording can pass them. They keep strangers out of your controls; the lock (passkey + passphrase) is what keeps your data.</p>
    </div>
  );
}

function LockTab({ owner }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [usePasskey, setUsePasskey] = useState(passkeySupported());
  const [voiceGate, setVoiceGate] = useState(!!owner.voice);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [, force] = useState(0);
  useEffect(() => vault.onVaultChange(() => force((n) => n + 1)), []);
  const meta = vault.getMeta();

  const setup = async () => {
    setMsg('');
    if (p1 !== p2) return setMsg('The two passphrases are not the same.');
    setBusy(true);
    try {
      let passkey = null;
      if (usePasskey) {
        const r = await registerPasskey({ name: readDraft().name || 'Omni owner' });
        if (!r.unsupported) passkey = r;
      }
      await vault.setup({ passphrase: p1, passkey, owner: { hand: owner.hand || null, voice: owner.voice || null }, voiceGate: voiceGate && !!owner.voice });
      window.dispatchEvent(new CustomEvent('omni:vault-setup'));
      setP1('');
      setP2('');
      setMsg(passkey ? (passkey.prf ? 'Lock set: passkey + passphrase both needed.' : 'Lock set: this passkey cannot give a secret (no PRF), so it is checked as a gate and the passphrase does the encryption.') : 'Lock set with your passphrase.');
    } catch (x) {
      setMsg(x.name === 'NotAllowedError' ? 'The passkey was cancelled.' : x.message);
    } finally {
      setBusy(false);
    }
  };

  const off = async () => {
    setBusy(true);
    try {
      const out = await vault.disable();
      window.dispatchEvent(new CustomEvent('omni:vault-disabled', { detail: out }));
      setMsg('Lock removed; the workspace is kept in plain storage on this device again.');
    } catch (x) {
      setMsg(x.message === 'locked' ? 'Unlock first.' : x.message);
    } finally {
      setBusy(false);
    }
  };

  if (meta?.check) {
    return (
      <div className="lp-body">
        <p data-testid="lp-lock-status">
          ⛨ One-person lock is on{meta.passkey ? ` · passkey${meta.passkey.prf ? ' (key material)' : ' (gate)'}` : ''}
          {meta.voiceGate ? ' · voice check' : ''} · PBKDF2 {meta.kdf.iterations.toLocaleString()} rounds
        </p>
        <div className="row wrap">
          <button className="btn" data-testid="lp-lock-now" onClick={() => window.dispatchEvent(new CustomEvent('omni:lock'))}>
            Lock now
          </button>
          <button className="tool danger" data-testid="lp-lock-off" disabled={busy || !vault.isUnlocked()} onClick={off}>
            Remove the lock
          </button>
        </div>
        {msg && <p className="small lp-msg">{msg}</p>}
        <FactorList />
      </div>
    );
  }

  return (
    <div className="lp-body">
      <p className="small">The one-person lock keeps this workspace on this device only as ciphertext. Opening it needs your passphrase{passkeySupported() ? ', your passkey' : ''}{owner.voice ? ' and your voice saying three random words' : ''}.</p>
      <div className="lp-form">
        <input type="password" data-testid="lp-lock-pass" placeholder="Passphrase (3-4 words)" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" />
        <input type="password" data-testid="lp-lock-pass2" placeholder="Same passphrase again" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
        <label className="small">
          <input type="checkbox" data-testid="lp-lock-passkey" checked={usePasskey} disabled={!passkeySupported()} onChange={(e) => setUsePasskey(e.target.checked)} /> Use a passkey (Touch ID, Face ID, Windows Hello, phone screen lock){passkeySupported() ? '' : ' — not available in this browser, so the passphrase and voice check are used'}
        </label>
        <label className="small">
          <input type="checkbox" data-testid="lp-lock-voice" checked={voiceGate} disabled={!owner.voice} onChange={(e) => setVoiceGate(e.target.checked)} /> Also check my voice at unlock{owner.voice ? '' : ' (register your voice in Owner only first)'}
        </label>
        <button className="btn" data-testid="lp-lock-setup" disabled={busy || !p1} onClick={setup}>
          {busy ? 'Setting up…' : 'Set up the lock'}
        </button>
      </div>
      {msg && (
        <p className="small lp-msg" role="status" data-testid="lp-lock-msg">
          {msg}
        </p>
      )}
      <FactorList />
    </div>
  );
}

function FactorList() {
  return (
    <ul className="lp-factors small">
      <li>
        <b>Passphrase</b> — turned into the root key with PBKDF2-SHA-256 (600 000 rounds), so guessing is slow. It is never stored.
      </li>
      <li>
        <b>Passkey</b> — kept by your device&apos;s secure hardware; it needs you (fingerprint, face, PIN). With PRF it adds secret key material: a stolen passphrase alone cannot open the vault.
      </li>
      <li>
        <b>Voice + three random words</b> — a liveness check: a recording made earlier does not contain today&apos;s words. It is a gate, not a key: a skilled voice clone could pass it.
      </li>
      <li>
        <b>Fractal key tree</b> — every part (workspace, owner profiles, each sealed item) gets its own key from the root through HKDF, each with its own random salt. AES-256-GCM seals them; one changed byte and opening fails.
      </li>
    </ul>
  );
}

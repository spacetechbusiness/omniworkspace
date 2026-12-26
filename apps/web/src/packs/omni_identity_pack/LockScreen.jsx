import { useEffect, useMemo, useRef, useState } from 'react';
import { matchVoice } from '@omni/hands-voice';
import { ear } from '../../input/VoiceController.jsx';
import { recognizer } from '../../input/speech.js';
import { loadSealedOwner } from '../../security/owner.js';
import { randomChallenge } from './lib/fractal.js';
import { assert as assertPasskey } from './lib/passkey.js';
import * as vault from './lib/vault.js';
import './identity.css';

const FAKE_VOICE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakevoice');
const FAILS = 'omni.vault.fails';
const fails = () => Number(localStorage.getItem(FAILS) || 0);
/** Wait after n wrong tries: 0, 1, 2, 4, 8 … 60 s (kept across reloads). */
const waitFor = (n) => (n <= 0 ? 0 : Math.min(60000, 1000 * 2 ** (n - 1)));

/**
 * The one-person lock screen. Opening needs the passphrase (it rebuilds the root key), the
 * passkey when one was registered (its PRF output is part of the key), and, when the voice check
 * is on, your voice saying three random words (a liveness gate: a recording made earlier does not
 * have today's words). The voice is checked after the vault opens, against the sealed voiceprint;
 * a mismatch locks it again.
 *
 * onUnlock({workspace, owner}): workspace is the sealed workspace JSON (string) or null.
 */
export function LockScreen({ onUnlock }) {
  const meta = useMemo(() => vault.getMeta(), []);
  const words = useMemo(() => randomChallenge(3), []);
  const [pass, setPass] = useState('');
  const [prf, setPrf] = useState(null);
  const [keyOk, setKeyOk] = useState(!meta?.passkey);
  const [spoken, setSpoken] = useState(null); // {sample, heard}
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const input = useRef(null);
  const needVoice = !!meta?.voiceGate;

  useEffect(() => {
    input.current?.focus();
    const until = Number(localStorage.getItem(`${FAILS}.until`) || 0);
    if (until > Date.now()) setWait(until - Date.now());
  }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => Math.max(0, w - 1000)), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const usePasskey = async () => {
    setErr('');
    try {
      const r = await assertPasskey({ credentialId: meta.passkey.credentialId, prfSalt: meta.passkey.prfSalt });
      if (r.unsupported) return setErr('This browser cannot use the passkey.');
      setPrf(r.prf || null);
      setKeyOk(!!r.ok);
    } catch {
      setErr('The passkey was cancelled or not recognised.');
    }
  };

  const listen = async () => {
    setErr('');
    if (FAKE_VOICE) {
      ear.reset();
      ear.speak('owner');
      setSpoken({ sample: ear.take(), heard: words.join(' ') });
      return;
    }
    try {
      await ear.start();
    } catch {
      return setErr('The microphone is needed for the voice check.');
    }
    ear.reset();
    setListening(true);
    let heard = '';
    const SR = recognizer();
    let r = null;
    if (SR) {
      r = new SR();
      r.lang = navigator.language || 'en-US';
      r.interimResults = false;
      r.continuous = true;
      r.onresult = (ev) => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) heard += ` ${ev.results[i][0].transcript}`;
      };
      try {
        r.start();
      } catch {}
    }
    await new Promise((ok) => setTimeout(ok, 3500));
    try {
      r?.stop();
    } catch {}
    await new Promise((ok) => setTimeout(ok, 400));
    setListening(false);
    setSpoken({ sample: ear.take(), heard: SR ? heard.trim().toLowerCase() : null });
  };

  const unlock = async (e) => {
    e?.preventDefault();
    if (wait > 0 || busy) return;
    setErr('');
    setBusy(true);
    try {
      if (needVoice) {
        if (!spoken?.sample) throw new Error('Say the three words first (🎙).');
        if (spoken.heard !== null && !words.every((w) => spoken.heard.includes(w))) throw new Error(`I did not hear "${words.join(' ')}". Try again.`);
      }
      await vault.unlock({ passphrase: pass, prf });
      const owner = await vault.openOwner();
      if (needVoice) {
        const m = matchVoice(owner?.voice, spoken.sample);
        if (!m.ok) {
          vault.lock();
          throw new Error('That did not sound like the registered voice.');
        }
      }
      if (owner) loadSealedOwner(owner);
      const workspace = await vault.openWorkspace();
      localStorage.removeItem(FAILS);
      localStorage.removeItem(`${FAILS}.until`);
      setPass('');
      onUnlock?.({ workspace, owner });
    } catch (x) {
      const wrong = x.message === 'wrong passphrase' || /voice/.test(x.message);
      if (wrong) {
        const n = fails() + 1;
        localStorage.setItem(FAILS, String(n));
        const w = waitFor(n);
        if (w) localStorage.setItem(`${FAILS}.until`, String(Date.now() + w));
        setWait(w);
      }
      setErr(x.message === 'wrong passphrase' ? 'Wrong passphrase.' : x.message === 'this lock needs your passkey' ? 'Use your passkey first.' : x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lockscreen" data-testid="lockscreen" role="dialog" aria-modal="true" aria-label="Workspace locked">
      <form className="lock-card holo-in" onSubmit={unlock}>
        <div className="lock-mark" aria-hidden>
          ⛨
        </div>
        <h2>Workspace locked</h2>
        <p className="small muted">Only its owner can open it on this device.</p>
        {needVoice && (
          <div className="lock-challenge">
            <p className="small">Say these words:</p>
            <p className="lock-words" data-testid="lock-challenge">
              {words.join(' · ')}
            </p>
            <div className="row">
              <button type="button" className={`tool${listening ? ' on' : ''}`} data-testid="lock-voice" disabled={listening} onClick={listen}>
                {listening ? 'Listening…' : spoken ? '🎙 Say again' : '🎙 Say them'}
              </button>
              {FAKE_VOICE && (
                <button type="button" className="tool" data-testid="lock-voice-fake" onClick={listen}>
                  test voice
                </button>
              )}
              <span className="small muted" data-testid="lock-voice-status">
                {spoken ? '✓ heard' : 'not yet'}
              </span>
            </div>
          </div>
        )}
        {meta?.passkey && (
          <button type="button" className={`tool${keyOk ? ' on' : ''}`} data-testid="lock-passkey" onClick={usePasskey}>
            {keyOk ? '✓ Passkey' : '🔑 Use my passkey'}
          </button>
        )}
        <input ref={input} type="password" data-testid="lock-pass" placeholder="Passphrase" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
        <button className="btn" type="submit" data-testid="lock-unlock" disabled={busy || wait > 0 || !pass || !keyOk}>
          {busy ? 'Opening…' : wait > 0 ? `Wait ${Math.ceil(wait / 1000)} s` : 'Unlock'}
        </button>
        {err && (
          <p className="lp-error" role="alert" data-testid="lock-error">
            {err}
          </p>
        )}
        <p className="small muted lock-honest">The passphrase{meta?.passkey?.prf ? ' and passkey hold' : ' holds'} the key that decrypts your workspace. The voice words prove someone is speaking now; they are a check, not the key.</p>
      </form>
    </div>
  );
}

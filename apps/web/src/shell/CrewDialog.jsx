import { useEffect, useRef, useState } from 'react';
import { handPrint, learnHand, learn, voicePrint, palmWidth, PROXIMITY, MATCH } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';
import { FEATURES } from '../features.js';
import { getCrew, setCrew, onCrew, owner, isConfirmed, confirm, addPerson, updatePerson, removePerson, forgetCrew } from '../lib/crew.js';
import { capture } from '../input/voicemeter.js';

// automated browsers (the e2e tests) are not asked, unless the address has ?crew
const ASK = typeof navigator === 'undefined' || !navigator.webdriver || new URLSearchParams(globalThis.location?.search || '').has('crew');
const HAND_SAMPLES = 30; // frames of one hand (about a second); 12 of them open

/** Teach the app one person's hand: the largest hand in view, a frame at a time. */
function useHandTeach(onDone) {
  const [progress, setProgress] = useState(null); // null | 0..1
  const stop = () => {
    delete window.__omniTeachHand;
    setProgress(null);
  };
  const start = (personId) => {
    let model = {};
    let n = 0;
    let open = 0;
    setProgress(0);
    window.__omniTeachHand = (frames, aspect) => {
      const f = [...frames].sort((a, b) => palmWidth(b.landmarks, aspect) - palmWidth(a.landmarks, aspect))[0];
      const p = f && handPrint(f.landmarks, aspect);
      if (!p) return;
      model = learnHand(model, p);
      n++;
      if (p.fingers) open++;
      setProgress(Math.min(1, Math.min(n / HAND_SAMPLES, open / 12)));
      if (n >= HAND_SAMPLES && open >= 12) {
        stop();
        updatePerson(personId, { hand: model });
        onDone?.('hand');
      }
    };
  };
  useEffect(() => stop, []);
  return { progress, start, stop };
}

/**
 * "Who is at the helm?" Asked after PUNCH IT on every visit (the last name is filled in): one
 * person by default; a crew when that person says so. Also the Crew panel (☰ menu, "show crew",
 * the name in the top bar): names, hand and voice prints, closeness, guests.
 * Prints and names stay on this device (lib/crew.js).
 */
export function CrewDialog() {
  const { state, dispatch } = useStore();
  const [crew, setLocal] = useState(getCrew);
  const [view, setView] = useState(() => (isConfirmed() || !ASK ? null : 'helm'));
  const [name, setName] = useState(() => owner(getCrew()).name || '');
  const [teaching, setTeaching] = useState(null); // person id being taught
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [note, setNote] = useState('');
  const [newName, setNewName] = useState('');
  const input = useRef(null);
  const hand = useHandTeach((what) => setNote(`${what === 'hand' ? 'Hand' : 'Voice'} learned.`));

  useEffect(() => onCrew(setLocal), []);
  useEffect(() => {
    const show = (e) => {
      setView('crew');
      if (e.detail?.teach) setTeaching(e.detail.teach);
    };
    window.addEventListener('omni:crew', show);
    return () => window.removeEventListener('omni:crew', show);
  }, []);
  useEffect(() => {
    if (view === 'helm') setTimeout(() => input.current?.focus(), 50);
  }, [view]);

  if (!view) return null;
  const me = owner(crew);
  const handsOn = FEATURES.hands && state.settings.hands;

  const teachVoice = async (p) => {
    setVoiceBusy(true);
    setNote(`Say: “Omni, this is ${p.name || 'me'}, at the helm.”`);
    const frames = await capture(3500);
    setVoiceBusy(false);
    if (!frames) return setNote('The microphone could not be opened here; voice goes by closeness only.');
    const print = voicePrint(frames, { minVoiced: 8 });
    if (!print) return setNote('Not enough voice heard. Try again, a little closer or louder.');
    updatePerson(p.id, { voice: learn(p.voice, print.vec) });
    setNote('Voice learned. Teaching it again (in another sentence) makes it surer.');
  };
  const teachHand = (p) => {
    if (!handsOn) {
      dispatch({ type: 'settings', settings: { hands: true } });
      setNote('Camera on. Hold one open hand up near the camera, then press Teach hand again.');
      return;
    }
    setTeaching(p.id);
    setNote('Hold one open hand up near the camera, fingers spread; turn it a little.');
    hand.start(p.id);
  };

  const begin = (mode) => {
    setCrew((c) => ({ ...c, mode, people: c.people.map((p) => (p.id === c.ownerId ? { ...p, name: name.trim().slice(0, 40) } : p)) }));
    confirm();
    hand.stop();
    setView(null);
    if (name.trim()) dispatch({ type: 'toast', kind: 'success', text: mode === 'solo' ? `Welcome aboard, ${name.trim()}. Solo: only you, near the device, are heard and seen.` : `Welcome aboard, ${name.trim()}. Crew mode: everyone in the crew can join.` });
  };
  const skip = () => {
    confirm();
    hand.stop();
    setView(null);
  };

  const Teach = ({ p }) => (
    <span className="crew-teach">
      {FEATURES.hands && (
        <button className={`tool${p.hand?.palm?.n ? ' on' : ''}`} onClick={() => teachHand(p)} data-testid={`crew-teach-hand-${p.id}`} title="Learn this person’s hand (its proportions, not a picture)">
          {p.hand?.palm?.n ? '✋ ✓' : '✋ Teach hand'}
        </button>
      )}
      <button className={`tool${p.voice?.n ? ' on' : ''}`} onClick={() => teachVoice(p)} disabled={voiceBusy} data-testid={`crew-teach-voice-${p.id}`} title="Learn this person’s voice (pitch and tone, not a recording)">
        {voiceBusy ? '● listening…' : p.voice?.n ? `🎙 ✓${p.voice.n > 1 ? ` ×${p.voice.n}` : ''}` : '🎙 Teach voice'}
      </button>
      {teaching === p.id && hand.progress !== null && <progress max="1" value={hand.progress} aria-label="Learning the hand" />}
    </span>
  );

  if (view === 'helm') {
    return (
      <div className="crew-backdrop" data-testid="crew-dialog">
        <form className="crew-card" onSubmit={(e) => (e.preventDefault(), begin('solo'))} aria-label="Who is at the helm">
          <h2>Who is at the helm?</h2>
          <p className="muted small">One person by default: only you, near the device, are heard and seen. You can let a crew in later (“crew mode on”).</p>
          <input ref={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} data-testid="crew-name" aria-label="Your name" autoComplete="nickname" />
          <div className="crew-teach-row">
            <Teach p={{ ...me, name }} />
          </div>
          {note && <p className="small" data-testid="crew-note">{note}</p>}
          <div className="row">
            <button type="submit" className="tool primary" data-testid="crew-start">Just me</button>
            <button type="button" className="tool" onClick={() => begin('crew')} data-testid="crew-start-crew" title="Several people: everyone named in the crew">With a crew</button>
            <button type="button" className="tool" onClick={skip} data-testid="crew-skip">Skip</button>
          </div>
          <p className="muted small">Hand and voice prints are a few numbers kept on this device only. They tell you from someone across the room; they are not a lock.</p>
        </form>
      </div>
    );
  }

  return (
    <div className="crew-backdrop" data-testid="crew-panel" onPointerDown={(e) => e.target === e.currentTarget && setView(null)}>
      <div className="crew-card wide" role="dialog" aria-label="Crew">
        <h2>Crew</h2>
        <div className="seg" role="radiogroup" aria-label="Who may use the app">
          <button role="radio" aria-checked={crew.mode === 'solo'} className={crew.mode === 'solo' ? 'on' : ''} onClick={() => setCrew((c) => ({ ...c, mode: 'solo' }))} data-testid="crew-mode-solo">👤 Solo</button>
          <button role="radio" aria-checked={crew.mode === 'crew'} className={crew.mode === 'crew' ? 'on' : ''} onClick={() => setCrew((c) => ({ ...c, mode: 'crew' }))} data-testid="crew-mode-crew">👥 Crew</button>
        </div>
        <ul className="crew-list">
          {crew.people.map((p) => (
            <li key={p.id} className={p.id === crew.ownerId ? 'helm' : ''} data-testid={`crew-person-${p.id}`}>
              <label className="crew-helm" title="At the helm">
                <input type="radio" name="helm" checked={p.id === crew.ownerId} onChange={() => setCrew((c) => ({ ...c, ownerId: p.id }))} /> ⎈
              </label>
              <input className="crew-person-name" value={p.name} placeholder="Name" maxLength={40} onChange={(e) => updatePerson(p.id, { name: e.target.value })} aria-label="Name" />
              <Teach p={p} />
              {p.id !== crew.ownerId && (
                <button className="tool danger" onClick={() => removePerson(p.id)} aria-label={`Remove ${p.name}`}>✕</button>
              )}
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={(e) => (e.preventDefault(), newName.trim() && (setTeaching(addPerson(newName)), setNewName('')))}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add a person (name)" maxLength={40} data-testid="crew-add-name" />
          <button className="tool" type="submit" data-testid="crew-add">+ Add</button>
        </form>
        {note && <p className="small" data-testid="crew-note">{note}</p>}
        <div className="crew-opts">
          <label>
            Near enough{' '}
            <select value={crew.closeness} onChange={(e) => setCrew((c) => ({ ...c, closeness: e.target.value, closenessChosen: true }))} data-testid="crew-closeness">
              {Object.entries(PROXIMITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label>
            Match{' '}
            <select value={crew.match} onChange={(e) => setCrew((c) => ({ ...c, match: e.target.value }))} data-testid="crew-match">
              {Object.keys(MATCH).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={!!crew.guests} onChange={(e) => setCrew((c) => ({ ...c, guests: e.target.checked }))} data-testid="crew-guests" /> In crew mode, let in people the app does not know
          </label>
        </div>
        <p className="muted small">Solo: only {me.name || 'the person at the helm'}. Crew: everyone above. A hand or voice the app was not taught goes by closeness alone. Prints stay on this device, never in exports or share links.</p>
        <div className="row">
          <button className="tool" onClick={() => setView(null)} data-testid="crew-close">Done</button>
          <button className="tool danger" onClick={() => (forgetCrew(), setView('helm'), setName(''))} data-testid="crew-forget">Forget everyone on this device</button>
        </div>
      </div>
    </div>
  );
}

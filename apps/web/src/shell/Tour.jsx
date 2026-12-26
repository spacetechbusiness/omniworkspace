import { useEffect, useLayoutEffect, useState } from 'react';
import { useStore } from '../state/store.jsx';

const DONE = 'omni.tour.v1';

/**
 * The app tour: shown once, after the first launch (and again with "start the tour"). Each
 * step points at one part of the screen and says what it does and what to say or show.
 * Automated browsers (tests) skip the first-run tour; ?tour forces it.
 */
export const TOUR = [
  { at: null, title: 'Welcome aboard', body: 'Omni Workspace starts minimal: notepad, sticky notes, tasks and calendar. Everything else is a pack you add when you need it.' },
  { at: 'orb', title: 'The orb: your apps', body: 'Tap it, hover it with a hand, snap your fingers or say "show apps". Apps are grouped by pack; "+ Office pack" and the others add more.' },
  { at: 'talk', title: 'Talk to it', body: 'Hold Space or 🎙 and speak: "schedule a call with Sam tomorrow at 3 pm IST", "add task send the report", "take a note the vendor called".' },
  { at: 'toggle-action', title: 'Voice to action ⚡', body: 'Turn it on and say whole sentences: "tomorrow I have a meeting with Priya at 3 and I need to send the slides before that". Each part is done and written in "Voice actions".' },
  { at: 'toggle-hands', title: 'Hands ✋', body: 'Pinch to grab, open hand to let go, two hands to zoom. Signs: ✌ sticky, three fingers tasks, 🤘 notepad, little finger calendar, 🤙 listen once, 👍 approve, 👎 undo. Swipe to switch windows, clap for action mode.' },
  { at: 'menu', title: 'Packs and settings', body: 'Office, AI, AR, Assist, Virtual and Identity packs. The Identity pack gives you LifePass and owner-only mode: only your hand and your voice drive the app.' },
  { at: null, title: 'Learn any time', body: 'Say "help", "learn about calendar", "gesture guide" or "mind gym" — the Assistant teaches every feature, and the mind gym trains memory and focus with hand sequences.' },
];

export function Tour() {
  const { state } = useStore();
  const [step, setStep] = useState(-1);
  const [box, setBox] = useState(null);

  useEffect(() => {
    const start = () => setStep(0);
    window.addEventListener('omni:tour', start);
    const q = new URLSearchParams(location.search);
    let seen = false;
    try {
      seen = localStorage.getItem(DONE) === '1';
    } catch {}
    if (state.settings.launched && (q.has('tour') || (!seen && !navigator.webdriver && !q.has('notour')))) setStep(0);
    return () => window.removeEventListener('omni:tour', start);
  }, [state.settings.launched]);

  const cur = step >= 0 ? TOUR[step] : null;
  useLayoutEffect(() => {
    if (!cur?.at) return setBox(null);
    const el = document.querySelector(`[data-testid="${cur.at}"]`);
    const r = el?.getBoundingClientRect();
    // only a target that is on screen gets a spotlight (on phones some sit in a closed sheet)
    const onScreen = r && r.width && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    setBox(onScreen ? { x: r.x, y: r.y, w: r.width, h: r.height } : null);
  }, [cur]);

  if (!cur) return null;
  const end = () => {
    setStep(-1);
    try {
      localStorage.setItem(DONE, '1');
    } catch {}
  };
  const last = step === TOUR.length - 1;
  // phones: the card sits across the bottom, always fully on screen; wider screens: next to the target
  const narrow = innerWidth < 600;
  const card = narrow ? { left: 12, right: 12, bottom: 12, width: 'auto' } : box ? { left: Math.min(Math.max(12, box.x), innerWidth - 332), top: box.y + box.h + 14 > innerHeight - 200 ? Math.max(12, box.y - 190) : box.y + box.h + 14 } : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
  return (
    <div className="tour" data-testid="tour" role="dialog" aria-label="App tour">
      {box && <div className="tour-spot" style={{ left: box.x - 6, top: box.y - 6, width: box.w + 12, height: box.h + 12 }} aria-hidden />}
      <div className="tour-card holo-in" style={card} key={step}>
        <p className="small muted">
          {step + 1} / {TOUR.length}
        </p>
        <h3>{cur.title}</h3>
        <p>{cur.body}</p>
        <div className="row">
          <button className="tool" onClick={end} data-testid="tour-skip">
            Skip
          </button>
          <span className="spacer" />
          {step > 0 && (
            <button className="tool" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button className="btn" data-testid="tour-next" onClick={() => (last ? end() : setStep(step + 1))}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}

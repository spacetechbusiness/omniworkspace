import { useEffect, useState } from 'react';
import { useStore } from '../state/store.jsx';

/**
 * Glasses (HUD) mode: what smart-glasses displays need. A few big words, high contrast on pure
 * black (black is see-through on glasses displays), voice first, three large targets (talk, look,
 * exit). The windows below show one at a time (the stacked layout). Turn on with ?hud=1 in the
 * address (how a glasses web app is added), "glasses mode", or the TopBar; off with "exit glasses
 * mode".
 */
export function HudBar({ executor }) {
  const { state, dispatch } = useStore();
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const toast = state.toasts?.[state.toasts.length - 1];

  useEffect(() => {
    const st = (e) => setListening(!!e.detail?.on);
    const im = (e) => setHeard(e.detail?.text || '');
    window.addEventListener('omni:voice-state', st);
    window.addEventListener('omni:voice-interim', im);
    return () => {
      window.removeEventListener('omni:voice-state', st);
      window.removeEventListener('omni:voice-interim', im);
    };
  }, []);

  const talk = () => {
    // one phrase, as if Space were held: the recognizer stops on a pause
    window.dispatchEvent(new CustomEvent('omni:voice-start'));
    setTimeout(() => window.dispatchEvent(new CustomEvent('omni:voice-stop')), 6000);
  };

  return (
    <div className="hud-bar" role="status" aria-live="polite" data-testid="hud-bar">
      <div className="hud-line" data-testid="hud-line">{heard ? `“${heard}”` : listening ? 'Listening…' : toast?.text || 'Say a command'}</div>
      <div className="hud-actions">
        <button className={`hud-btn${listening ? ' on' : ''}`} onClick={talk} aria-label="Talk" data-testid="hud-talk">🎙</button>
        <button className="hud-btn" onClick={() => executor.run({ intent: 'look', prompt: 'What am I looking at?' })} aria-label="Look" data-testid="hud-look">👁</button>
        <button className="hud-btn" onClick={() => dispatch({ type: 'settings', settings: { hud: false, layout: state.settings.hudPrevLayout || 'board' } })} aria-label="Exit glasses mode" data-testid="hud-exit">✕</button>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useStore } from '../state/store.jsx';
import { FEATURES, EDITION } from '../features.js';
import { apiBase } from '../lib/api.js';

const THEME_LABEL = { universe: 'Universe', galaxy: 'Galaxy', multiverse: 'Multiverse', omniverse: 'Omniverse', light: 'Daylight' };

/** Bridge console: comms line, talk button (press and hold) and the always-on voice switch (∞), inputs, theme, file. */
export function TopBar({ executor, onPalette }) {
  const { state, dispatch } = useStore();
  const s = state.settings;
  const [heard, setHeard] = useState('');
  const [listening, setListening] = useState(false);
  const [menu, setMenu] = useState(false);
  const voiceOk = typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    const on = (e) => setHeard(e.detail.text || '');
    const st = (e) => setListening(!!e.detail.on);
    window.addEventListener('omni:voice-interim', on);
    window.addEventListener('omni:voice-state', st);
    return () => {
      window.removeEventListener('omni:voice-interim', on);
      window.removeEventListener('omni:voice-state', st);
    };
  }, []);

  const last = state.log[0];
  const talk = (on) => window.dispatchEvent(new CustomEvent(on ? 'omni:voice-start' : 'omni:voice-stop'));
  const set = (patch) => dispatch({ type: 'settings', settings: patch });

  return (
    <header className="topbar" data-testid="topbar">
      <div className="tb-brand">
        <span className="brand-mark" aria-hidden>◈</span>
        <span className="tb-title">OMNI</span>
        <span className="chip">{FEATURES.label}</span>
      </div>
      <div className="comms" aria-live="polite" data-testid="comms">
        {listening ? <span className="live">● {heard || (s.voice ? 'always listening…' : 'listening…')}</span> : last ? <span><span className={`src src-${last.source}`}>{last.source}</span> {last.text} <span className="muted">→ {last.result}</span></span> : <span className="muted">Ctrl+K or hold Space to talk</span>}
      </div>
      <div className="tb-actions">
        {voiceOk && (
          <button className={`tb-btn talk${listening ? ' on' : ''}`} aria-label="Hold to talk" title="Hold to talk (or hold Space)" data-testid="talk" onPointerDown={(e) => { e.preventDefault(); talk(true); }} onPointerUp={() => talk(false)} onPointerLeave={() => listening && talk(false)} onContextMenu={(e) => e.preventDefault()}>
            🎙
          </button>
        )}
        {voiceOk && (
          <button className={`tb-btn always${s.voice ? ' on' : ''}`} onClick={() => set({ voice: !s.voice })} aria-pressed={!!s.voice} aria-label="Voice always on" data-testid="toggle-voice" title={s.voice ? 'Voice always on: listening for commands. Click (or say “stop listening”) to turn off.' : 'Voice always on: keep listening without holding a key (remembered on this device)'}>
            ∞
          </button>
        )}
        {FEATURES.hands && (
          <button className={`tb-btn${s.hands ? ' on' : ''}`} onClick={() => set({ hands: !s.hands })} aria-pressed={!!s.hands} data-testid="toggle-hands" title="Camera hands">
            ✋
          </button>
        )}
        <button className={`tb-btn${s.snap ? ' on' : ''}`} onClick={() => set({ snap: !s.snap })} aria-pressed={!!s.snap} data-testid="toggle-snap" title="Finger snap folds/unfolds apps">
          ✧
        </button>
        <button className="tb-btn" onClick={onPalette} data-testid="open-palette" title="Command palette (Ctrl+K)">
          ⌘
        </button>
        <button className="tb-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu} data-testid="menu" title="Workspace">
          ☰
        </button>
      </div>
      {menu && (
        <div className="tb-menu" role="menu" onPointerLeave={() => setMenu(false)}>
          <label>
            Theme{' '}
            <select value={s.theme} onChange={(e) => executor.runText(`${e.target.value === 'light' ? 'light mode' : `${e.target.value} theme`}`, 'keyboard')} data-testid="theme-select">
              {FEATURES.themes.map((t) => <option key={t} value={t}>{THEME_LABEL[t]}</option>)}
            </select>
          </label>
          <button className="tool" onClick={() => executor.runText('save', 'keyboard')}>Save</button>
          <button className="tool" onClick={() => executor.run({ intent: 'exportws' })} data-testid="export-ws">Export .omniws</button>
          <button className="tool" onClick={() => executor.run({ intent: 'importws' })} data-testid="import-ws">Import .omniws</button>
          {FEATURES.cloud && <button className="tool" onClick={() => executor.runText('share', 'keyboard')}>Share link</button>}
          {FEATURES.cloud && (
            <label>
              API{' '}
              <input placeholder={apiBase({}) || 'https://your-api.onrender.com'} value={s.apiUrl} onChange={(e) => set({ apiUrl: e.target.value })} />
            </label>
          )}
          <button className="tool" onClick={() => executor.runText('help', 'keyboard')}>Help</button>
          <span className="muted small">edition: {EDITION}</span>
        </div>
      )}
    </header>
  );
}

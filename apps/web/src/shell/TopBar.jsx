import { useEffect, useState } from 'react';
import { useStore } from '../state/store.jsx';
import { FEATURES, EDITION } from '../features.js';
import { apiBase } from '../lib/api.js';
import { InputSwitches } from './InputSwitches.jsx';
import { recognizer } from '../input/speech.js';
import { ScreenBar } from './ScreenBar.jsx';
import { getCrew, onCrew, owner } from '../lib/crew.js';

const THEME_LABEL = { universe: 'Universe', galaxy: 'Galaxy', multiverse: 'Multiverse', omniverse: 'Omniverse', nebula: 'Nebula', aurora: 'Aurora', blackhole: 'Black hole', pulsar: 'Pulsar', deepfield: 'Deep field', solar: 'Solar', cosmicweb: 'Cosmic web', comet: 'Comet', light: 'Daylight' };

/** Bridge console: comms line, talk button (press and hold) and the always-on voice switch (∞), inputs, theme, file. */
export function TopBar({ executor, onPalette }) {
  const { state, dispatch } = useStore();
  const s = state.settings;
  const [heard, setHeard] = useState('');
  const [listening, setListening] = useState(false);
  const [menu, setMenu] = useState(false);
  const voiceOk = !!recognizer();
  const [crew, setCrewView] = useState(getCrew);
  useEffect(() => onCrew(setCrewView), []);
  const showCrew = () => window.dispatchEvent(new CustomEvent('omni:crew', { detail: { open: true } }));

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
  // stack view: the fewest icons (voice, camera, menu); the rest move into the menu
  const lean = s.layout === 'stack';

  return (
    <header className="topbar" data-testid="topbar">
      <div className="tb-brand">
        <span className="brand-mark" aria-hidden>◈</span>
        <span className="tb-title">OMNI</span>
        <span className="chip">{FEATURES.label}</span>
      </div>
      <ScreenBar executor={executor} />
      <div className="comms" aria-live="polite" data-testid="comms">
        {listening ? <span className="live">● {heard || (s.voice ? 'always listening…' : 'listening…')}</span> : last ? <span><span className={`src src-${last.source}`}>{last.source}</span> {last.text} <span className="muted">→ {last.result}</span></span> : <span className="muted">Ctrl+K or hold Space to talk</span>}
      </div>
      <div className="tb-actions">
        {voiceOk && !lean && (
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
          <button className={`tb-btn${s.hands ? ' on' : ''}`} onClick={() => set({ hands: !s.hands })} aria-pressed={!!s.hands} data-testid="toggle-hands" title={s.hands ? 'Camera on (hand gestures). Click to turn off.' : 'Camera off. Click to use hand gestures.'}>
            ✋
          </button>
        )}
        {!lean && (
          <button className="tb-btn" onClick={onPalette} data-testid="open-palette" title="Command palette (Ctrl+K)">
            ⌘
          </button>
        )}
        {!lean && (
          <button className={`tb-btn crew-chip${crew.mode === 'crew' ? ' on' : ''}`} onClick={showCrew} data-testid="crew-chip" title={crew.mode === 'solo' ? `Solo: only ${owner(crew).name || 'the person at the helm'} is heard and seen. Click for the crew.` : 'Crew mode: everyone in the crew. Click to manage.'}>
            {crew.mode === 'solo' ? '👤' : '👥'}
            {owner(crew).name && <span className="crew-chip-name">{owner(crew).name}</span>}
          </button>
        )}
        <button className="tb-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu} data-testid="menu" title="Workspace">
          ☰
        </button>
      </div>
      {menu && (
        <div className="tb-menu" role="menu" onPointerLeave={() => setMenu(false)}>
          <button className="tool menu-new" onClick={() => { setMenu(false); executor.run({ intent: 'screen', op: 'add', level: 'page' }); }} data-testid="menu-new" title="A completely new page: an empty board, nothing carried over. Your other pages stay as they are.">＋ Create new</button>
          <InputSwitches where="menu" />
          <div className="seg view-seg" role="radiogroup" aria-label="View">
            <button role="radio" aria-checked={!lean} className={!lean ? 'on' : ''} onClick={() => set({ layout: 'board' })} data-testid="menu-view-board" title="The infinite board: windows anywhere, pan and zoom">▦ Board</button>
            <button role="radio" aria-checked={lean} className={lean ? 'on' : ''} onClick={() => set({ layout: 'stack' })} data-testid="menu-view-stack" title="One vertical column of full-width apps, by category, fewest controls">☰ Stack</button>
          </div>
          {lean && (
            <div className="row">
              <button className="tool" onClick={() => { setMenu(false); onPalette(); }} data-testid="menu-palette">⌘ Commands</button>
            </div>
          )}
          <label>
            Theme{' '}
            <select value={s.theme} onChange={(e) => executor.runText(`${e.target.value === 'light' ? 'light mode' : `${e.target.value} theme`}`, 'keyboard')} data-testid="theme-select">
              {FEATURES.themes.map((t) => <option key={t} value={t}>{THEME_LABEL[t]}</option>)}
            </select>
          </label>
          <button className={`tool${s.ship !== 'out' ? ' on' : ''}`} onClick={() => executor.run({ intent: 'ship', toggle: true })} aria-pressed={s.ship !== 'out'} data-testid="menu-ship" title="Inside view: a thin hull with computing consoles. Outside view: nothing but space.">{s.ship === 'out' ? '🌌 Outside view' : '🚀 Inside view'}</button>
          <button className="tool" onClick={() => { setMenu(false); showCrew(); }} data-testid="menu-crew">{crew.mode === 'solo' ? '👤' : '👥'} Crew{owner(crew).name ? `: ${owner(crew).name}` : ''}</button>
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

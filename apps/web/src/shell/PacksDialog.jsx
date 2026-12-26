import { useEffect, useState } from 'react';
import { useStore, APP_META } from '../state/store.jsx';
import { PACKS, packOn } from '../packs/index.js';
import { hasApp } from '../features.js';

/**
 * Packs: switch features on only when you need them. Core (notepad, sticky notes, tasks,
 * calendar) is always on; every other pack adds its apps to the menu and its voice commands.
 * Opened from the apps menu ("Packs…") or by voice ("show packs").
 */
export function PacksDialog({ executor }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('omni:packs', on);
    return () => window.removeEventListener('omni:packs', on);
  }, []);
  if (!open) return null;
  const inUse = new Set(state.windows.map((w) => APP_META[w.kind]?.pack));
  return (
    <div className="modal-back" onClick={() => setOpen(false)}>
      <div className="modal packs-dialog holo-in" role="dialog" aria-label="Feature packs" data-testid="packs-dialog" onClick={(e) => e.stopPropagation()}>
        <header className="row">
          <strong>Feature packs</strong>
          <span className="spacer" />
          <button className="tool" data-testid="packs-minimal" onClick={() => executor.run({ intent: 'pack', none: true })}>Minimal</button>
          <button className="tool" data-testid="packs-all" onClick={() => executor.run({ intent: 'pack', all: true, on: true })}>All</button>
          <button className="tool" aria-label="Close" data-testid="packs-close" onClick={() => setOpen(false)}>✕</button>
        </header>
        <p className="muted small">Start minimal and add only what you use. A pack that is off costs nothing: its code is never downloaded.</p>
        <ul className="packs-list">
          {PACKS.map((p) => {
            const on = packOn(state.settings, p.id);
            const busy = inUse.has(p.id) && !p.always;
            return (
              <li key={p.id} className={`pack-row${on ? ' on' : ''}`}>
                <span className="pack-icon" aria-hidden>{p.icon}</span>
                <div className="pack-text">
                  <strong>{p.always ? 'Core' : p.label}</strong>
                  <span className="small muted"> · {p.name}</span>
                  <p className="small">{p.blurb}</p>
                  <p className="small muted">
                    {Object.entries(p.apps)
                      .map(([k, a]) => `${a.icon} ${a.label}${hasApp(k) ? '' : ' (locked)'}`)
                      .join('  ·  ')}
                  </p>
                </div>
                {p.always ? (
                  <span className="chip on">Always on</span>
                ) : (
                  <button
                    className={`pk-switch${on ? ' on' : ''}`}
                    role="switch"
                    aria-checked={on}
                    disabled={busy && on}
                    title={busy && on ? 'Close its windows to remove it' : on ? 'Remove this pack' : 'Add this pack'}
                    data-testid={`pack-toggle-${p.id}`}
                    onClick={() => executor.run({ intent: 'pack', id: p.id, on: !on })}
                  >
                    <span />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

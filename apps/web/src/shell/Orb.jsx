import { useEffect, useState } from 'react';
import { breakDue } from '@omni/hands-voice';
import { useStore, APP_META } from '../state/store.jsx';
import { EDITIONS, FEATURES, hasApp, unlockedIn } from '../features.js';
import { PACKS, packOn } from '../packs/index.js';
export const DOCK_SIDES = ['left', 'right', 'top', 'bottom'];
const SIDES = [
  ['left', '◧', 'left'],
  ['right', '◨', 'right'],
  ['top', '⬒', 'top'],
  ['bottom', '⬓', 'bottom'],
];

/**
 * The app orb: all apps fold into a sphere in the corner. Hover it with a hand, tap or click it,
 * say "show apps", or snap your fingers to unfold the sidebar; the same folds it again.
 * Its glow drifts on a slow 10-second rhythm (4 s brighter, 6 s dimmer); after a long stretch
 * of work it glows a little warmer, a quiet cue to look away for a moment.
 */
export function Orb({ executor }) {
  const { state, dispatch } = useStore();
  const open = !!state.settings.dock;
  const [rest, setRest] = useState(false);

  useEffect(() => {
    const start = Date.now();
    let lastBreak = Date.now();
    let lastActive = Date.now();
    const act = () => {
      const now = Date.now();
      if (now - lastActive > 5 * 60000) lastBreak = now; // came back after five minutes away: that was a break
      lastActive = now;
    };
    window.addEventListener('pointerdown', act, { passive: true });
    window.addEventListener('keydown', act);
    const iv = setInterval(() => setRest(breakDue({ activeMs: Date.now() - start, sinceBreakMs: Date.now() - lastBreak })), 30000);
    return () => {
      clearInterval(iv);
      window.removeEventListener('pointerdown', act);
      window.removeEventListener('keydown', act);
    };
  }, []);

  const toggle = () => executor.run({ intent: 'dock', toggle: true });
  const launch = (kind) => {
    executor.run({ intent: 'open', kind });
    dispatch({ type: 'log', entry: { source: 'keyboard', text: `open ${APP_META[kind].label}`, intent: 'open', result: `opened ${kind}` } });
    if (matchMedia('(max-width: 720px)').matches) dispatch({ type: 'settings', settings: { dock: false } });
  };
  const minimized = state.windows.filter((w) => w.min && !w.boxed).length;
  const side = DOCK_SIDES.includes(state.settings.dockSide) ? state.settings.dockSide : 'left';
  const setSide = (s) => executor.run({ intent: 'dockside', side: s });
  const groupOpen = (g) => state.settings.dockGroups?.[g] !== false;
  const toggleGroup = (g) => dispatch({ type: 'settings', settings: { dockGroups: { ...(state.settings.dockGroups || {}), [g]: !groupOpen(g) } } });

  return (
    <>
      <button className={`orb orb-${side}${open ? ' open' : ''}${rest ? ' rest' : ''}`} data-testid="orb" data-air aria-expanded={open} aria-label={open ? 'Fold apps' : 'Unfold apps'} onClick={toggle}>
        <span className="orb-core" aria-hidden />
        <span className="orb-ring" aria-hidden />
        <span className="orb-count" aria-hidden>{state.windows.length || ''}</span>
      </button>
      <aside className={`dock dock-${side}${open ? ' open' : ''}`} data-testid="dock" data-side={side} aria-hidden={!open} aria-label="Apps">
        <div className="dock-head">
          <strong>Apps</strong>
          <span className="spacer" />
          <span className="dock-sides" role="group" aria-label="Menu position">
            {SIDES.map(([s, icon, label]) => (
              <button key={s} className={`tool${side === s ? ' on' : ''}`} data-testid={`dock-side-${s}`} data-air aria-pressed={side === s} title={`Menu on the ${label}`} onClick={() => setSide(s)} tabIndex={open ? 0 : -1}>
                {icon}
              </button>
            ))}
          </span>
        </div>
        <div className="dock-body">
          {PACKS.filter((p) => packOn(state.settings, p.id)).map((p, gi) => {
            const g = p.id;
            const kinds = Object.keys(p.apps);
            const shown = groupOpen(g);
            return (
              <section key={g} className={`dock-group${shown ? ' open' : ''}`} data-testid={`dock-group-${g}`} style={{ '--i': gi }}>
                <button className="dock-group-head" data-testid={`dock-toggle-${g}`} data-air aria-expanded={shown} onClick={() => toggleGroup(g)} tabIndex={open ? 0 : -1} title={p.blurb}>
                  <span className="chev" aria-hidden>{shown ? '▾' : '▸'}</span>
                  <span>{p.always ? 'Core' : p.label.replace(/ pack$/, '')}</span>
                  <span className="muted small">{kinds.length}</span>
                </button>
                {shown && (
                  <ul className="dock-list">
                    {kinds.map((k, i) =>
                      hasApp(k) ? (
                        <li key={k} style={{ '--i': i }}>
                          <button className="dock-app" data-testid={`dock-${k}`} data-air onClick={() => launch(k)} tabIndex={open ? 0 : -1}>
                            <span className={`win-icon g-${APP_META[k].group}`}>{APP_META[k].icon}</span>
                            <span>{APP_META[k].label}</span>
                          </button>
                        </li>
                      ) : (
                        <li key={k}>
                          <div className="dock-app locked" title={`Unlocked in the ${unlockedIn(k)} edition`} data-testid={`dock-locked-${k}`}>
                            <span className="win-icon lattice-lock">⬢</span>
                            <span>{APP_META[k].label}</span>
                            <span className="small muted">{unlockedIn(k)}</span>
                          </div>
                        </li>
                      ),
                    )}
                  </ul>
                )}
              </section>
            );
          })}
          {PACKS.some((p) => !packOn(state.settings, p.id)) && (
            <section className="dock-add" data-testid="dock-add">
              <p className="muted small">Add a pack when you need it:</p>
              {PACKS.filter((p) => !packOn(state.settings, p.id)).map((p) => (
                <button key={p.id} className="dock-app add" data-testid={`pack-add-${p.id}`} data-air title={p.blurb} tabIndex={open ? 0 : -1} onClick={() => executor.run({ intent: 'pack', id: p.id, on: true })}>
                  <span className="win-icon">＋</span>
                  <span>{p.label}</span>
                </button>
              ))}
            </section>
          )}
        </div>
        <div className="dock-foot">
          <button className="tool" onClick={() => window.dispatchEvent(new CustomEvent('omni:packs'))} data-testid="dock-packs">Packs…</button>
          <button className="tool" onClick={() => dispatch({ type: 'minimize', all: true })} data-testid="dock-min-all">Fold all windows</button>
          <button className="tool" disabled={!minimized} onClick={() => dispatch({ type: 'restore', all: true })} data-testid="dock-restore-all">Restore {minimized || ''}</button>
          {FEATURES !== EDITIONS.server && <p className="muted small">⬢ locked apps open in a bigger edition.</p>}
        </div>
      </aside>
    </>
  );
}

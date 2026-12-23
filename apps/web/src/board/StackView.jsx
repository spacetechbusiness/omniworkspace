import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useStore, APP_META } from '../state/store.jsx';
import { APPS } from '../apps/registry.js';

/** Categories, in stack order (the app's group in APP_META). */
export const CATEGORIES = [
  ['office', 'Office'],
  ['create', 'Create'],
  ['data', 'Data'],
  ['ai', 'AI'],
  ['help', 'Help'],
];
const catOf = (w) => APP_META[w.kind]?.group || 'data';

/**
 * Stack view: the board as one vertical, linear column, in categories (Office, Create, Data, AI,
 * Help). Every open app is full width and (nearly) full height, one after another; scroll (wheel,
 * touch, hand scroll mode) moves through them and snaps to each. No panning or zooming and the
 * fewest controls: the screen goes to the apps. Category tabs filter the stack; app chips jump to
 * any app.
 */
export function StackView({ executor }) {
  const { state, dispatch } = useStore();
  const list = useRef(null);
  const filter = state.settings.stackCat || 'all';
  const wins = useMemo(() => state.windows.filter((w) => !w.boxed), [state.windows]);
  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map(([c]) => [c, wins.filter((w) => catOf(w) === c).length])), [wins]);
  const sections = CATEGORIES.filter(([c]) => (filter === 'all' || filter === c) && counts[c] > 0).map(([c, label]) => ({ c, label, wins: wins.filter((w) => catOf(w) === c) }));
  const setFilter = (c) => dispatch({ type: 'settings', settings: { stackCat: c } });

  // the focused app (opened, picked by voice, "next window") scrolls into view, its category shown
  useEffect(() => {
    const w = wins.find((x) => x.id === state.focusId);
    if (!w) return;
    if (filter !== 'all' && catOf(w) !== filter) setFilter('all');
    requestAnimationFrame(() => list.current?.querySelector(`[data-window-id="${w.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [state.focusId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack-view" data-testid="stack-view">
      <nav className="stack-cats" role="tablist" aria-label="Categories">
        <button role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'on' : ''} data-air onClick={() => setFilter('all')} data-testid="stack-cat-all">
          All <small>{wins.length}</small>
        </button>
        {CATEGORIES.map(([c, label]) => (
          <button key={c} role="tab" aria-selected={filter === c} className={`${filter === c ? 'on' : ''} g-${c}`} data-air disabled={!counts[c]} onClick={() => setFilter(c)} data-testid={`stack-cat-${c}`}>
            {label} <small>{counts[c]}</small>
          </button>
        ))}
        <span className="grow" />
        <span className="stack-chips" aria-label="Open apps">
          {wins
            .filter((w) => filter === 'all' || catOf(w) === filter)
            .map((w) => (
              <button key={w.id} className={`stack-chip${w.id === state.focusId ? ' on' : ''}${w.min ? ' min' : ''}`} data-air onClick={() => (w.min ? dispatch({ type: 'restore', id: w.id }) : dispatch({ type: 'focus', id: w.id }))} title={w.min ? `${w.title} (minimized: tap to restore)` : w.title}>
                <span className={`win-icon g-${catOf(w)}`}>{APP_META[w.kind]?.icon || '◇'}</span>
              </button>
            ))}
        </span>
      </nav>
      <div ref={list} className="stack-list" data-testid="stack-list" data-own-wheel data-gesture-scroll>
        {sections.map((s) => (
          <div key={s.c} className={`stack-section g-${s.c}`} data-testid={`stack-section-${s.c}`}>
            <h3 className="stack-head">
              <span className={`win-icon g-${s.c}`}>{CATEGORIES.find(([c]) => c === s.c)[1][0]}</span> {s.label} <small>{s.wins.length}</small>
            </h3>
            {s.wins
              .filter((w) => !w.min)
              .map((w) => (
                <StackItem key={w.id} win={w} focused={w.id === state.focusId} executor={executor} dispatch={dispatch} />
              ))}
            {s.wins.some((w) => w.min) && <p className="muted small stack-min">{s.wins.filter((w) => w.min).length} minimized: tap its icon above to bring it back.</p>}
          </div>
        ))}
        {!wins.length && (
          <div className="stack-empty">
            <strong>Stack view</strong>
            <span>Open an app (say “new document”, or unfold the apps) and it fills the screen here, in its category. Say “board view” to go back to the infinite board.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function StackItem({ win, focused, executor, dispatch }) {
  const App = APPS[win.kind];
  const meta = APP_META[win.kind] || {};
  return (
    <section className={`win stacked kind-${win.kind}${focused ? ' focused' : ''}`} data-window-id={win.id} data-kind={win.kind} data-testid={`window-${win.kind}`} onPointerDown={() => !focused && dispatch({ type: 'focus', id: win.id })}>
      <header className="win-title" data-testid="win-title">
        <span className={`win-icon g-${meta.group || 'data'}`}>{meta.icon || '◇'}</span>
        <span className="win-name">{win.title}</span>
        <span className="win-actions">
          <button title="Minimize" aria-label="Minimize" data-testid="win-min" onClick={() => dispatch({ type: 'minimize', id: win.id })}>–</button>
          <button title="Full screen" aria-label="Full screen" data-testid="win-full" onClick={() => dispatch({ type: 'fullscreen', id: win.id })}>⛶</button>
          <button title="Close" aria-label="Close" className="danger" data-deliberate data-testid="win-close" onClick={() => dispatch({ type: 'close', id: win.id })}>✕</button>
        </span>
      </header>
      <div className="win-body">
        {App ? (
          <Suspense fallback={<div className="app loading">Loading…</div>}>
            <App win={win} executor={executor} />
          </Suspense>
        ) : (
          <p>Unknown app {win.kind}</p>
        )}
      </div>
    </section>
  );
}

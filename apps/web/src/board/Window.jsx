import { memo, Suspense, useEffect, useMemo, useState } from 'react';
import { isBusy } from '../lib/busy.js';
import { snapPoint } from '@omni/multiomni';
import { useStore, APP_META } from '../state/store.jsx';
import { APPS } from '../apps/registry.js';

/**
 * A draggable, resizable window with minimize / maximize / full screen / close. Drags listen on
 * `window`, so synthetic pointer events from the hand tracker drive them exactly like a mouse.
 * Positions snap to a 24-unit lattice on release.
 */
/** Below this zoom a window is a light tile (icon + title): the app body is not mounted. */
export const LOD_ZOOM = 0.3;

function WindowImpl({ win, focused, executor, zoom, dispatch }) {
  const App = APPS[win.kind];
  // A window that slides into view while the user is panning shows its frame first and mounts its
  // app in the next idle moment, so a swipe never stalls on mounting a whole app.
  const [ready, setReady] = useState(() => focused || !isBusy());
  useEffect(() => {
    if (ready) return;
    const ric = window.requestIdleCallback;
    const id = ric ? ric(() => setReady(true), { timeout: 250 }) : setTimeout(() => setReady(true), 60);
    return () => (ric ? window.cancelIdleCallback(id) : clearTimeout(id));
  }, [ready]);
  // the app body only re-renders when its own window changes, not on every pan or zoom
  const body = useMemo(() => (!ready ? <div className="app loading" aria-busy="true" /> : App ? <Suspense fallback={<div className="app loading">Loading…</div>}><App win={win} executor={executor} /></Suspense> : <p>Unknown app {win.kind}</p>), [App, win, executor, ready]);

  const drag = (e, kind) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button, input, select, textarea, [contenteditable="true"]')) return;
    e.stopPropagation();
    dispatch({ type: 'focus', id: win.id });
    const start = { x: e.clientX, y: e.clientY, wx: win.x, wy: win.y, ww: win.w, wh: win.h };
    let last = { x: win.x, y: win.y, w: win.w, h: win.h };
    document.body.classList.add('dragging');
    const move = (ev) => {
      const dx = (ev.clientX - start.x) / zoom;
      const dy = (ev.clientY - start.y) / zoom;
      if (kind === 'move') {
        last = { ...last, x: start.wx + dx, y: start.wy + dy };
        dispatch({ type: 'move', id: win.id, x: last.x, y: last.y, live: true });
      } else {
        last = { ...last, w: start.ww + dx, h: start.wh + dy };
        dispatch({ type: 'resize', id: win.id, w: last.w, h: last.h, live: true });
      }
    };
    const up = () => {
      document.body.classList.remove('dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (kind === 'move') {
        const p = snapPoint(last.x, last.y, 24);
        dispatch({ type: 'move', id: win.id, x: p.x, y: p.y });
      } else {
        const p = snapPoint(last.w, last.h, 24);
        dispatch({ type: 'resize', id: win.id, w: p.x, h: p.y });
      }
      dispatch({ type: 'commit' });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const meta = APP_META[win.kind] || {};
  return (
    <section
      className={`win kind-${win.kind}${focused ? ' focused' : ''}`}
      data-window-id={win.id}
      data-kind={win.kind}
      data-testid={`window-${win.kind}`}
      style={{ left: win.x, top: win.y, width: win.w, height: win.h, zIndex: win.z }}
      onPointerDown={() => !focused && dispatch({ type: 'focus', id: win.id })}
    >
      <header className="win-title" data-testid="win-title" onPointerDown={(e) => drag(e, 'move')} onDoubleClick={() => dispatch({ type: 'maximize', id: win.id })}>
        <span className={`win-icon g-${meta.group || 'data'}`}>{meta.icon || '◇'}</span>
        <span className="win-name">{win.title}</span>
        <span className="win-actions">
          <button title="Minimize" aria-label="Minimize" data-testid="win-min" onClick={() => dispatch({ type: 'minimize', id: win.id })}>–</button>
          <button title={win.restore ? 'Restore size' : 'Maximize'} aria-label="Maximize" data-testid="win-max" onClick={() => dispatch({ type: 'maximize', id: win.id })}>{win.restore ? '❐' : '▢'}</button>
          <button title="Full screen" aria-label="Full screen" data-testid="win-full" onClick={() => dispatch({ type: 'fullscreen', id: win.id })}>⛶</button>
          <button title="Close" aria-label="Close" className="danger" data-deliberate data-testid="win-close" onClick={() => dispatch({ type: 'close', id: win.id })}>✕</button>
        </span>
      </header>
      <div className="win-body">
        {zoom < LOD_ZOOM ? (
          <div className="win-lod" data-testid="win-lod" aria-hidden>
            <span className={`win-icon g-${meta.group || 'data'}`}>{meta.icon || '◇'}</span>
          </div>
        ) : (
          body
        )}
      </div>
      <div className="win-resize" onPointerDown={(e) => drag(e, 'resize')} aria-hidden />
    </section>
  );
}

export const Window = memo(WindowImpl);

/** The same app outside the board: fills the screen, Esc or the button returns. */
export function FullscreenView({ executor }) {
  const { state, dispatch } = useStore();
  const win = state.windows.find((w) => w.id === state.fullscreenId);
  const App = win && APPS[win.kind];
  if (!win || !App) return null;
  return (
    <div className="fullscreen" data-testid="fullscreen" role="dialog" aria-label={`${win.title} full screen`}>
      <header className="fs-bar">
        <span className={`win-icon g-${APP_META[win.kind]?.group || 'data'}`}>{APP_META[win.kind]?.icon}</span>
        <span className="win-name">{win.title}</span>
        <span className="fs-hint">Esc to return to the board</span>
        <button className="btn" data-testid="fs-exit" onClick={() => dispatch({ type: 'fullscreen', on: false })}>Exit full screen</button>
      </header>
      <div className="fs-body">
        <Suspense fallback={<div className="app loading">Loading…</div>}>
          <App win={win} executor={executor} fullscreen />
        </Suspense>
      </div>
    </div>
  );
}

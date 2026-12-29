import { useEffect, useState } from 'react';
import { useStore, whereAmI } from '../state/store.jsx';

/**
 * Where you are (Page 1 › Screen 2), with ◀ ▶ for the screens of this page, + Screen and + Page.
 * The crumb opens the list of every page and screen ("show screens" opens it too). Every button is
 * big enough to air-touch.
 */
export function ScreenBar({ executor }) {
  const { state, dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const here = whereAmI(state);
  const run = (op, level = 'screen') => executor.run({ intent: 'screen', op, level });

  useEffect(() => {
    const show = (e) => setOpen(e.detail?.open !== false);
    window.addEventListener('omni:screens', show);
    return () => window.removeEventListener('omni:screens', show);
  }, []);

  const many = state.screens.length > 1 || state.pages.length > 1;
  return (
    <nav className="screenbar" aria-label="Pages and screens" data-testid="screens">
      <button className="sb-btn" onClick={() => run('prev')} disabled={here.screenIndex < 1} data-testid="screen-prev" title="Previous screen (flick left)" aria-label="Previous screen">◀</button>
      <button className="sb-crumb" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="screen-bar" title="Every page and screen">
        {many && <span className="sb-page">{here.page.name} ›</span>} <span className="sb-screen">{here.screen.name}</span>
        {here.pageScreens.length > 1 && <span className="sb-count"> {here.screenIndex + 1}/{here.pageScreens.length}</span>}
      </button>
      <button className="sb-btn" onClick={() => run('next')} disabled={here.screenIndex >= here.pageScreens.length - 1} data-testid="screen-next" title="Next screen (flick right)" aria-label="Next screen">▶</button>
      <button className="sb-btn add" onClick={() => run('add')} data-testid="screen-add" title='New screen on this page (say "add new screen")'>+ Screen</button>
      {open && (
        <div className="sb-list" role="menu" data-testid="screen-list" onPointerLeave={() => setOpen(false)}>
          {state.pages.map((p) => (
            <div key={p.id} className="sb-group">
              <div className="sb-group-name">{p.name}</div>
              {state.screens
                .filter((sc) => sc.pageId === p.id)
                .map((sc) => {
                  const n = sc.id === state.screenId ? state.windows.length : (sc.windows || []).length;
                  return (
                    <button key={sc.id} role="menuitem" className={`sb-item${sc.id === state.screenId ? ' on' : ''}`} onClick={() => { dispatch({ type: 'screenGo', id: sc.id }); setOpen(false); }} data-testid={`screen-item-${sc.id}`}>
                      {sc.name} <span className="muted small">{n} {n === 1 ? 'window' : 'windows'}</span>
                    </button>
                  );
                })}
            </div>
          ))}
          <div className="row">
            <button className="tool" onClick={() => { run('add'); setOpen(false); }}>+ Screen</button>
            <button className="tool" onClick={() => { run('add', 'page'); setOpen(false); }} data-testid="page-add">+ Page</button>
            {state.screens.length > 1 && <button className="tool" onClick={() => { run('remove'); setOpen(false); }} data-testid="screen-remove" title="Its windows move to the screen next to it">Remove screen</button>}
            {state.pages.length > 1 && <button className="tool" onClick={() => { run('remove', 'page'); setOpen(false); }} data-testid="page-remove" title="Its windows move to the page next to it">Remove page</button>}
          </div>
        </div>
      )}
    </nav>
  );
}

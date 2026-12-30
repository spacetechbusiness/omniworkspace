import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { OmniGrid } from '@omni/multiomni';
import { twoHandAnchor, twoHandTransform } from '@omni/hands-voice';
import { useStore, APP_META } from '../state/store.jsx';
import { Window, LOD_ZOOM } from './Window.jsx';
import { markBusy } from '../lib/busy.js';

/**
 * Infinite board. Pan by dragging the background (mouse, touch or a hand in move mode), zoom with
 * ctrl/⌘ + wheel, a trackpad pinch, the zoom buttons, or two pinching hands. Only windows inside
 * the viewport are rendered: an OmniGrid spatial index (512-unit cells) answers "what is visible"
 * without scanning every window (virtual omni layout).
 */
/**
 * The browser scrolls to show a focused field or a button out of view. The windows sit in a pane
 * whose scroll rests in the middle of a large room (ROOM px on every side), so it can scroll any way;
 * any scroll becomes a camera pan and the pane goes back to the middle. The view moves there, and
 * the windows stay where the camera says. (Resting at 0 instead would trap a window above or left of
 * the view: a scroll cannot go below 0.)
 */
const ROOM = 50000;

export function Board({ executor }) {
  const { state, dispatch } = useStore();
  const ref = useRef(null);
  const paneRef = useRef(null);
  const cam = state.camera;
  const camRef = useRef(cam);
  camRef.current = cam;

  useEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(() => {
      dispatch({ type: 'viewport', viewport: { w: el.clientWidth, h: el.clientHeight } });
      paneRef.current?.scrollTo(ROOM, ROOM); // a board laid out at no size had its scroll held at 0
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [dispatch]);

  useLayoutEffect(() => {
    paneRef.current?.scrollTo(ROOM, ROOM);
    // the real size at once: the resize observer's first report can come frames later (WebKit on
    // Linux), and a window opened before it would be placed and sized for the 1280 x 800 default
    const el = ref.current;
    if (el?.clientWidth) dispatch({ type: 'viewport', viewport: { w: el.clientWidth, h: el.clientHeight } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPaneScroll = (e) => {
    const el = e.currentTarget;
    const dx = el.scrollLeft - ROOM;
    const dy = el.scrollTop - ROOM;
    if (!dx && !dy) return;
    // the room is far larger than any real scroll: a jump this big is the layout, not a pan
    if (Math.abs(dx) > ROOM / 2 || Math.abs(dy) > ROOM / 2) return el.scrollTo(ROOM, ROOM);
    // two scrolls can come before the next render: keep the ref current so neither is lost
    camRef.current = { ...camRef.current, x: camRef.current.x - dx, y: camRef.current.y - dy };
    // the pan and the return to the middle land in the same frame: nothing jumps
    flushSync(() => dispatch({ type: 'camera', camera: { x: camRef.current.x, y: camRef.current.y } }));
    el.scrollTo(ROOM, ROOM);
  };

  // the board moving (by any input: mouse, touch, hands, voice) counts as working: decor yields
  useEffect(() => {
    markBusy();
  }, [cam.x, cam.y, cam.zoom, state.windows]);

  // first visit: centre the world origin
  useEffect(() => {
    if (cam.x === 0 && cam.y === 0 && cam.zoom === 1 && ref.current) {
      dispatch({ type: 'camera', camera: { x: ref.current.clientWidth / 2, y: ref.current.clientHeight / 2 } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = ref.current;
    const onWheel = (e) => {
      if (e.target.closest('[data-own-wheel]')) return; // sheets and charts scroll themselves
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        dispatch({ type: 'zoomAt', factor: Math.exp(-e.deltaY * 0.0022), sx: e.clientX - rect.left, sy: e.clientY - rect.top });
      } else {
        const c = camRef.current;
        dispatch({ type: 'camera', camera: { x: c.x - e.deltaX, y: c.y - e.deltaY } });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [dispatch]);

  // touch: one finger pans, two fingers pinch-zoom around their midpoint (phones, iPad)
  const touches = useRef(new Map());
  const pinch = useRef(null);
  const onTouchPointer = (e) => {
    const el = ref.current;
    const rect = el.getBoundingClientRect();
    touches.current.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      pinch.current = twoHandAnchor(a, b, camRef.current);
    }
    if (touches.current.size > 1) return;
    const start = { x: e.clientX, y: e.clientY, cx: camRef.current.x, cy: camRef.current.y };
    el.classList.add('panning');
    const move = (ev) => {
      if (!touches.current.has(ev.pointerId)) return;
      touches.current.set(ev.pointerId, { x: ev.clientX - rect.left, y: ev.clientY - rect.top });
      if (pinch.current && touches.current.size >= 2) {
        const [a, b] = [...touches.current.values()];
        dispatch({ type: 'camera', camera: twoHandTransform(pinch.current, a, b) });
      } else if (!pinch.current) dispatch({ type: 'camera', camera: { x: start.cx + ev.clientX - start.x, y: start.cy + ev.clientY - start.y } });
    };
    const up = (ev) => {
      touches.current.delete(ev.pointerId);
      if (touches.current.size < 2) pinch.current = null;
      if (touches.current.size === 0) {
        el.classList.remove('panning');
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const onPointerDown = (e) => {
    if (e.target !== ref.current && !e.target.classList.contains('board-pane') && !e.target.classList.contains('board-world') && !e.target.classList.contains('board-lod')) return;
    if (e.pointerType === 'touch') return onTouchPointer(e);
    if (e.button !== undefined && e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY, cx: camRef.current.x, cy: camRef.current.y };
    ref.current.classList.add('panning');
    const move = (ev) => dispatch({ type: 'camera', camera: { x: start.cx + ev.clientX - start.x, y: start.cy + ev.clientY - start.y } });
    const up = () => {
      ref.current?.classList.remove('panning');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const open = useMemo(() => state.windows.filter((w) => !w.min && !w.boxed), [state.windows]);
  const grid = useMemo(() => {
    const g = new OmniGrid(512);
    for (const w of open) g.set(w.id, { x: w.x, y: w.y, w: w.w, h: w.h });
    return g;
  }, [open]);

  const { w: vw, h: vh } = state.viewport;
  const margin = 200 / cam.zoom;
  const view = { x: -cam.x / cam.zoom - margin, y: -cam.y / cam.zoom - margin, w: vw / cam.zoom + 2 * margin, h: vh / cam.zoom + 2 * margin };
  const visibleIds = new Set(grid.query(view));
  if (state.focusId) visibleIds.add(state.focusId);
  const inView = open.filter((w) => visibleIds.has(w.id));
  // zoomed far out: every window is a rectangle on one canvas (no DOM per window); the focused
  // window stays a real window so it can still be grabbed and read
  const lodMode = cam.zoom < LOD_ZOOM;
  const visible = lodMode ? inView.filter((w) => w.id === state.focusId) : inView;

  // dot grid: never closer than 16 px on screen (zoomed far out it steps to every 4th, 16th… dot),
  // otherwise tens of thousands of gradient tiles repaint on every pan
  let step = 32 * cam.zoom;
  while (step < 16) step *= 4;
  const lod = lodMode;
  // the grid is its own compositor layer, shifted by less than one major period: panning moves it
  // on the GPU instead of repainting a full-screen gradient every frame
  const period = step * 4;
  const gx = (((cam.x % period) + period) % period) - period;
  const gy = (((cam.y % period) + period) % period) - period;
  return (
    <div
      ref={ref}
      className={`board${state.animating ? ' animating' : ''}${lod ? ' lod' : ''}`}
      data-testid="board"
      onPointerDown={onPointerDown}
      /* the board itself holds only decor; should it ever scroll, it goes back (the pane pans) */
      onScroll={(e) => {
        const el = e.currentTarget;
        if (el.scrollLeft || el.scrollTop) el.scrollTo(0, 0);
      }}
    >
      <div className="board-grid" aria-hidden style={{ backgroundImage: `url(${dotTile(period, state.settings?.theme)})`, backgroundSize: `${period}px ${period}px`, transform: `translate3d(${gx}px, ${gy}px, 0)` }} />
      {lodMode && <LodCanvas wins={open} cam={cam} viewport={state.viewport} focusId={state.focusId} theme={state.settings?.theme} dispatch={dispatch} />}
      <div className="board-pane" ref={paneRef} data-testid="board-pane" onScroll={onPaneScroll}>
        <div className="board-room" aria-hidden />
        <div className="board-world" style={{ transform: `translate(${cam.x + ROOM}px, ${cam.y + ROOM}px) scale(${cam.zoom})` }}>
          {visible.map((w) => (
            <Window key={w.id} win={w} focused={w.id === state.focusId} executor={executor} zoom={cam.zoom} dispatch={dispatch} />
          ))}
        </div>
      </div>
      {!state.windows.length && <EmptyHint />}
      <BoardHud rendered={visible.length} tiles={lodMode ? open.length : 0} />
    </div>
  );
}

/**
 * One period of the dot grid (4 x 4 minor dots, a major dot at the corner) drawn once into a small
 * bitmap. Repeating a bitmap is far cheaper than hundreds of CSS radial gradients, which some engines
 * (WebKit) re-evaluate on every frame the board moves.
 */
const tiles = new Map();
function dotTile(period, theme) {
  const p = Math.max(16, Math.round(period * 2) / 2);
  const key = `${p}|${theme}`;
  let url = tiles.get(key);
  if (url) return url;
  // read the theme's colours from a probe carrying its class (the <html> class may not be updated yet)
  const probe = document.createElement('i');
  probe.className = `theme-${theme || 'universe'}`;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const minor = cs.getPropertyValue('--grid').trim() || 'rgba(120,170,255,0.12)';
  const major = cs.getPropertyValue('--grid-major').trim() || 'rgba(120,170,255,0.28)';
  probe.remove();
  const k = 2; // drawn at 2x so dots stay crisp on retina screens
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(p * k);
  const g = c.getContext('2d');
  const s = p / 4;
  g.fillStyle = minor;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      if (!i && !j) continue;
      g.beginPath();
      g.arc((i * s + s / 2) * k, (j * s + s / 2) * k, 1.1 * k, 0, Math.PI * 2);
      g.fill();
    }
  g.fillStyle = major;
  g.beginPath();
  g.arc((s / 2) * k, (s / 2) * k, 1.7 * k, 0, Math.PI * 2);
  g.fill();
  url = c.toDataURL();
  if (tiles.size > 64) tiles.clear();
  tiles.set(key, url);
  return url;
}

const GROUP_VAR ={ office: '--accent', create: '--accent-2', data: '--ok', ai: '--accent-2', help: '--muted' };
const glyphs = new Map();
/** One emoji/icon rendered once per size, then stamped with drawImage (text is the slow part). */
function glyph(icon, px, color) {
  const key = `${icon}|${px}|${color}`;
  let c = glyphs.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.font = `${Math.round(px * 0.8)}px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(icon, px / 2, px / 2 + px * 0.04);
    glyphs.set(key, c);
  }
  return c;
}

/**
 * Light-tile overview: below LOD_ZOOM every open window is drawn as a tile on a single canvas,
 * once per layout/zoom; panning just slides the bitmap (500 DOM windows would cost tens of ms a frame).
 * Click or tap a tile to fly to it at 100%; drag the canvas to pan as usual.
 */
const MAX_LOD_PX = 4096; // largest side of the cached tile bitmap
const MAX_LOD_AREA = 3_000_000; // about 12 MB of pixels: safe on phones

function LodCanvas({ wins, cam, viewport, focusId, theme, dispatch }) {
  const ref = useRef(null);
  const colors = useRef(null);
  useEffect(() => {
    colors.current = null; // theme changed: re-read the CSS variables on the next draw
  }, [theme]);
  const z = cam.zoom;
  // World bounds of the tiles in screen pixels. If they fit one bitmap, the tiles are drawn once per
  // layout/zoom and panning only slides that bitmap on the compositor (no redraw). Otherwise the
  // canvas covers the viewport and redraws on pan.
  const bounds = useMemo(() => {
    if (!wins.length) return { x0: 0, y0: 0, w: 1, h: 1 };
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const w of wins) {
      x0 = Math.min(x0, w.x);
      y0 = Math.min(y0, w.y);
      x1 = Math.max(x1, w.x + w.w);
      y1 = Math.max(y1, w.y + w.h);
    }
    return { x0, y0, w: Math.ceil((x1 - x0) * z) + 2, h: Math.ceil((y1 - y0) * z) + 2 };
  }, [wins, z]);
  const cached = bounds.w <= MAX_LOD_PX && bounds.h <= MAX_LOD_PX && bounds.w * bounds.h <= MAX_LOD_AREA;
  // what the drawing depends on: in cached mode the pan offset is not part of it
  const ox = cached ? -bounds.x0 * z + 1 : cam.x;
  const oy = cached ? -bounds.y0 * z + 1 : cam.y;
  const W = cached ? bounds.w : viewport.w;
  const H = cached ? bounds.h : viewport.h;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // tiles are an overview: pixel ratio 1 keeps a phone or iPad at a quarter of the pixels
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    if (!colors.current) {
      const cs = getComputedStyle(c);
      const v = (n) => cs.getPropertyValue(n).trim() || '#888';
      colors.current = { panel: v('--panel'), line: v('--line'), text: v('--text'), focus: v('--accent'), group: Object.fromEntries(Object.entries(GROUP_VAR).map(([g, n]) => [g, v(n)])) };
    }
    const col = colors.current;
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    for (const w of wins) {
      if (w.id === focusId) continue; // drawn by the DOM window
      const x = ox + w.x * z;
      const y = oy + w.y * z;
      const ww = w.w * z;
      const hh = w.h * z;
      if (x > W || y > H || x + ww < 0 || y + hh < 0) continue;
      const meta = APP_META[w.kind] || {};
      const accent = col.group[meta.group] || col.focus;
      g.fillStyle = col.panel;
      g.fillRect(x, y, ww, hh);
      g.fillStyle = accent;
      g.globalAlpha = 0.55;
      g.fillRect(x, y, ww, Math.max(2, 30 * z));
      g.globalAlpha = 1;
      g.strokeStyle = col.line;
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, ww - 1, hh - 1);
      const px = Math.floor(Math.min(ww, hh) * 0.45);
      if (px >= 12 && meta.icon) {
        const s = Math.min(64, px);
        g.drawImage(glyph(meta.icon, s, accent), x + ww / 2 - s / 2, y + hh / 2 - s / 2 + 15 * z, s, s);
      }
    }
  }, [wins, z, ox, oy, W, H, focusId, theme]);

  const pick = (e) => {
    const r = e.currentTarget.parentElement.getBoundingClientRect(); // the board
    const wx = (e.clientX - r.left - cam.x) / cam.zoom;
    const wy = (e.clientY - r.top - cam.y) / cam.zoom;
    // the topmost window under the pointer in one pass: O(n) (was filter + sort, O(n log n))
    let hit = null;
    for (const w of wins) if (wx >= w.x && wx <= w.x + w.w && wy >= w.y && wy <= w.y + w.h && (!hit || w.z > hit.z)) hit = w;
    if (!hit) return;
    dispatch({ type: 'focus', id: hit.id });
    dispatch({ type: 'camera', camera: { zoom: 1, x: viewport.w / 2 - (hit.x + hit.w / 2), y: viewport.h / 2 - (hit.y + hit.h / 2) } });
  };
  // a click (not the end of a drag) picks a tile
  const down = useRef(null);
  return (
    <canvas
      ref={ref}
      className="board-lod"
      data-testid="board-lod"
      data-tiles={wins.length}
      data-mode={cached ? 'cached' : 'redraw'}
      style={{ width: W, height: H, transform: cached ? `translate3d(${cam.x - ox}px, ${cam.y - oy}px, 0)` : 'none' }}
      onPointerDownCapture={(e) => (down.current = { x: e.clientX, y: e.clientY })}
      onClick={(e) => {
        const d = down.current;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
        pick(e);
      }}
      aria-label={`${wins.length} windows, zoomed out. Click one to open it.`}
      role="img"
    />
  );
}

function BoardHud({ rendered, tiles }) {
  const { state, dispatch } = useStore();
  const cam = state.camera;
  const { w: vw, h: vh } = state.viewport;
  const center = { sx: vw / 2, sy: vh / 2 };
  const minimized = state.windows.filter((w) => w.min && !w.boxed);
  return (
    <>
      <div className="zoom-ctl" data-testid="zoom-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button className="zbtn" aria-label="Zoom out" data-testid="zoom-out" onClick={() => dispatch({ type: 'zoomAt', factor: 1 / 1.25, ...center })}>−</button>
        <button className="zbtn zval" title="Reset to 100%" data-testid="zoom-value" onClick={() => dispatch({ type: 'zoomAt', factor: 1 / cam.zoom, ...center })}>{Math.round(cam.zoom * 100)}%</button>
        <button className="zbtn" aria-label="Zoom in" data-testid="zoom-in" onClick={() => dispatch({ type: 'zoomAt', factor: 1.25, ...center })}>+</button>
        <button className="zbtn" title="Fit all windows" data-testid="zoom-fit" onClick={() => dispatch({ type: 'fit' })}>⤢</button>
      </div>
      <Minimap />
      {minimized.length > 0 && (
        <div className="tray" data-testid="tray" onPointerDown={(e) => e.stopPropagation()}>
          {minimized.map((w) => (
            <button key={w.id} className="tray-item" data-testid="tray-item" onClick={() => dispatch({ type: 'restore', id: w.id })} title={`Restore ${w.title}`}>
              <span className={`win-icon g-${APP_META[w.kind]?.group}`}>{APP_META[w.kind]?.icon}</span> {w.title}
            </button>
          ))}
        </div>
      )}
      <div className="board-meta" data-testid="board-meta">
        {Math.round(cam.zoom * 100)}% · {tiles ? `${tiles} tiles · ` : ''}{rendered}/{state.windows.length} windows rendered
      </div>
    </>
  );
}

/** Whole-board overview; click to fly there. */
const MM_W = 168;
const MM_H = 104;
/** The window rectangles only change with the layout, never on pan or zoom. */
const MinimapRects = memo(function MinimapRects({ wins, x0, y0, k, focusId }) {
  return wins.map((w) => <rect key={w.id} x={(w.x - x0) * k} y={(w.y - y0) * k} width={Math.max(2, w.w * k)} height={Math.max(2, w.h * k)} className={w.id === focusId ? 'mm-win focus' : 'mm-win'} />);
});

function Minimap() {
  const { state, dispatch } = useStore();
  const windows = state.windows;
  const wins = useMemo(() => windows.filter((w) => !w.min && !w.boxed), [windows]);
  const cam = state.camera;
  const { w: vw, h: vh } = state.viewport;
  const viewRect = { x: -cam.x / cam.zoom, y: -cam.y / cam.zoom, w: vw / cam.zoom, h: vh / cam.zoom };
  // the map's frame comes from the windows (plus a margin), so panning never re-lays out the rects;
  // the view rectangle is drawn on top and may run past the edge
  const frame = useMemo(() => {
    if (!wins.length) return null;
    const x0 = Math.min(...wins.map((r) => r.x));
    const y0 = Math.min(...wins.map((r) => r.y));
    const x1 = Math.max(...wins.map((r) => r.x + r.w));
    const y1 = Math.max(...wins.map((r) => r.y + r.h));
    const mx = (x1 - x0) * 0.15 + 200;
    const my = (y1 - y0) * 0.15 + 200;
    return { x0: x0 - mx, y0: y0 - my, w: x1 - x0 + 2 * mx, h: y1 - y0 + 2 * my };
  }, [wins]);
  const f = frame || { x0: viewRect.x, y0: viewRect.y, w: viewRect.w, h: viewRect.h };
  const x0 = f.x0;
  const y0 = f.y0;
  const W = MM_W;
  const H = MM_H;
  const k = Math.min(W / (f.w || 1), H / (f.h || 1));
  const go = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const wx = x0 + (e.clientX - r.left) / k;
    const wy = y0 + (e.clientY - r.top) / k;
    dispatch({ type: 'camera', camera: { x: vw / 2 - wx * cam.zoom, y: vh / 2 - wy * cam.zoom } });
  };
  return (
    <svg className="minimap" width={W} height={H} data-testid="minimap" onPointerDown={(e) => e.stopPropagation()} onClick={go} aria-label="Minimap">
      <MinimapRects wins={wins} x0={x0} y0={y0} k={k} focusId={state.focusId} />
      <rect x={(viewRect.x - x0) * k} y={(viewRect.y - y0) * k} width={viewRect.w * k} height={viewRect.h * k} className="mm-view" />
    </svg>
  );
}

function EmptyHint() {
  return (
    <div className="empty-hint">
      <h1>Bridge ready</h1>
      <p>An infinite board for documents, sheets, slides, meetings, tasks, whiteboards and data. Hands move space; voice gives meaning; everything is stored as rules.</p>
      <ul>
        <li><kbd>Ctrl</kbd> <kbd>K</kbd> or say <em>“load demo data”</em>, <em>“new document”</em>, <em>“schedule a meeting tomorrow at 3”</em></li>
        <li><strong>Hands</strong>: pick a mode on the left rail, pinch to act, two hands to stretch, push toward the screen to press</li>
        <li><strong>Touch</strong> (phone, iPad): drag the background to pan, pinch with two fingers to zoom, tap the orb for apps</li>
        <li><strong>Voice</strong>: hold <kbd>Space</kbd> (or the 🎙 button) and speak: <em>“average of revenue”</em>, <em>“add task send the report”</em>. Press <strong>∞</strong> (or say <em>“always listen”</em>) to keep voice on.</li>
      </ul>
    </div>
  );
}

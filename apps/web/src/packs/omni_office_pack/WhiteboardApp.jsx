import { useEffect, useRef, useState } from 'react';
import { encodeStroke, decodeStroke } from '@omni/multiomni';
import { useStore } from '../../state/store.jsx';
import { exportCanvasPNG } from '../../lib/exporters.js';
import { drawDiagram, diagramFit, hitNode } from './lib/diagram.js';

const COLORS = ['#35e0ff', '#ffb547', '#f472b6', '#4ade80', '#e6f1ff'];
const TOOLS = { pen: { w: 3, a: 1 }, marker: { w: 14, a: 0.35 }, eraser: { w: 18, a: 1 } };
const decoded = new WeakMap();
const pointsOf = (s) => {
  let p = decoded.get(s);
  if (!p) {
    p = decodeStroke(s.enc);
    decoded.set(s, p);
  }
  return p;
};

/**
 * Whiteboard: ink with a mouse, pen, finger, or a hand in draw mode (synthetic pointer events).
 * Each stroke is stored as rules (encodeStroke: a clock AP and AP pieces within ±0.75 px), not as
 * a raw point list; the status line shows the saving.
 */
export function WhiteboardApp({ win }) {
  const { dispatch } = useStore();
  const cv = useRef(null);
  const live = useRef(null);
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(COLORS[0]);
  const strokes = win.props.strokes || [];
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const diagram = win.props.diagram || null;
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  const [editing, setEditing] = useState(null); // { id, label, x, y } of a diagram node being relabelled

  const draw = () => {
    const c = cv.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const line = (pts, s) => {
      if (!pts.length) return;
      g.globalAlpha = TOOLS[s.tool]?.a ?? 1;
      g.strokeStyle = s.c;
      g.lineWidth = s.w;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (const p of pts) g.lineTo(p.x, p.y);
      if (pts.length === 1) g.lineTo(pts[0].x + 0.1, pts[0].y);
      g.stroke();
    };
    if (diagramRef.current) drawDiagram(g, diagramRef.current, diagramFit(diagramRef.current, w, h));
    for (const s of strokesRef.current) line(pointsOf(s), s);
    if (live.current && live.current.tool !== 'eraser') line(live.current.pts, live.current);
    g.globalAlpha = 1;
  };

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv.current);
    return () => ro.disconnect();
  });

  const local = (e) => {
    const r = cv.current.getBoundingClientRect();
    const k = r.width / cv.current.clientWidth || 1;
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k, t: e.timeStamp || performance.now() };
  };
  const erase = (p) => {
    const keep = strokesRef.current.filter((s) => !pointsOf(s).some((q) => Math.hypot(q.x - p.x, q.y - p.y) < TOOLS.eraser.w));
    if (keep.length !== strokesRef.current.length) dispatch({ type: 'props', id: win.id, props: { strokes: keep } });
  };

  const down = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const p = local(e);
    live.current = { tool, c: color, w: TOOLS[tool].w, pts: [p] };
    if (tool === 'eraser') erase(p);
    const move = (ev) => {
      if (!live.current) return;
      const q = local(ev);
      if (tool === 'eraser') erase(q);
      else live.current.pts.push(q);
      draw();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const s = live.current;
      live.current = null;
      if (!s || s.tool === 'eraser' || !s.pts.length) return;
      const enc = encodeStroke(s.pts, 0.75);
      dispatch({ type: 'props', id: win.id, props: { strokes: [...strokesRef.current, { tool: s.tool, c: s.c, w: s.w, enc, raw: s.pts.length }] } });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const rawPts = strokes.reduce((n, s) => n + (s.raw || 0), 0);
  const ruleBytes = JSON.stringify(strokes.map((s) => s.enc)).length;
  return (
    <div className="app whiteboard">
      <div className="toolbar">
        {Object.keys(TOOLS).map((t) => (
          <button key={t} className={`tool${tool === t ? ' on' : ''}`} onClick={() => setTool(t)} data-testid={`wb-${t}`}>{t}</button>
        ))}
        {COLORS.map((c) => (
          <button key={c} className={`dot${color === c ? ' on' : ''}`} style={{ background: c }} aria-label={`colour ${c}`} onClick={() => setColor(c)} />
        ))}
        <span className="spacer" />
        <button className="tool" disabled={!strokes.length} onClick={() => dispatch({ type: 'props', id: win.id, props: { strokes: strokes.slice(0, -1) } })}>Undo</button>
        <button className="tool" disabled={!strokes.length} onClick={() => dispatch({ type: 'props', id: win.id, props: { strokes: [] } })}>Clear</button>
        {diagram && <button className="tool" title="Remove the diagram, keep the ink" onClick={() => dispatch({ type: 'props', id: win.id, props: { diagram: null } })}>Clear diagram</button>}
        <button className="btn" onClick={() => exportCanvasPNG(cv.current, win.title)}>PNG</button>
      </div>
      <div className="wb-stage">
        <canvas
          ref={cv}
          className="wb-canvas"
          data-testid="wb-canvas"
          onPointerDown={down}
          onDoubleClick={(e) => {
            if (!diagram) return;
            const p = local(e);
            const n = hitNode(diagram, diagramFit(diagram, cv.current.clientWidth, cv.current.clientHeight), p.x, p.y);
            if (n) setEditing({ id: n.id, label: n.label, x: p.x, y: p.y });
          }}
        />
        {editing && (
          <form
            className="wb-edit"
            style={{ left: editing.x, top: editing.y }}
            onSubmit={(e) => {
              e.preventDefault();
              dispatch({ type: 'props', id: win.id, props: { diagram: { ...diagram, nodes: diagram.nodes.map((n) => (n.id === editing.id ? { ...n, label: editing.label.slice(0, 80) } : n)) } } });
              setEditing(null);
            }}
          >
            <input autoFocus value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} onBlur={() => setEditing(null)} aria-label="Shape label" data-testid="wb-label" />
          </form>
        )}
      </div>
      <footer className="statusline" data-testid="wb-status">
        {diagram ? `${diagram.nodes.length} shapes, ${diagram.edges.length} connectors (double-click a shape to rename) · ` : ''}
        {strokes.length} strokes · {rawPts.toLocaleString('en-US')} points ({(rawPts * 24).toLocaleString('en-US')} B raw) → {ruleBytes.toLocaleString('en-US')} B of rules
      </footer>
    </div>
  );
}

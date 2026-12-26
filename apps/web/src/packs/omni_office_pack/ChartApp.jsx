import { useEffect, useRef, useState } from 'react';
import { sampleBuckets, histogram } from '@omni/multiomni';
import { useStore } from '../../state/store.jsx';
import { getColumn, getDataset, formatNumber } from '../../state/datasets.js';

/**
 * Chart: level-of-detail line (min/max band + mean per pixel bucket, each a closed-form range
 * query) or histogram (countLE at bin edges). Wheel zooms the row range around the cursor, drag
 * pans it; a 10^12-row column draws as fast as 100 rows.
 */
export function ChartApp({ win }) {
  const { dispatch } = useStore();
  const cv = useRef(null);
  const d = win.props.datasetId && getDataset(win.props.datasetId);
  const numeric = d ? d.cols.filter((c) => c.type === 'number' || c.type === 'date') : [];
  const col = win.props.column && numeric.some((c) => c.name === win.props.column) ? win.props.column : numeric[0]?.name;
  const m = d && col ? getColumn(win.props.datasetId, col) : null;
  const N = m ? m.length : 0;
  const [range, setRange] = useState([0, N]);
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const [hover, setHover] = useState(null);
  const mode = win.props.mode || 'line';

  useEffect(() => {
    setRange([0, N]);
  }, [N, col]);

  useEffect(() => {
    const c = cv.current;
    if (!c || !m) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const W = c.clientWidth;
      const H = c.clientHeight;
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const P = { l: 56, r: 12, t: 12, b: 26 };
      const w = W - P.l - P.r;
      const h = H - P.t - P.b;
      if (w < 20 || h < 20) return;
      const css = getComputedStyle(c);
      const accent = css.getPropertyValue('--accent').trim() || '#35e0ff';
      const muted = css.getPropertyValue('--muted').trim() || '#8fa3bf';
      const grid = css.getPropertyValue('--line').trim() || 'rgba(120,160,220,.15)';
      g.font = '11px ui-monospace, monospace';
      g.fillStyle = muted;
      g.strokeStyle = grid;
      let lo;
      let hi;
      const yOf = (v) => P.t + h - ((v - lo) / (hi - lo || 1)) * h;
      if (mode === 'hist') {
        const hs = histogram(m, 24);
        const max = Math.max(1, ...hs.counts);
        lo = 0;
        hi = max;
        const bw = w / hs.counts.length;
        hs.counts.forEach((n, i) => {
          g.fillStyle = i % 2 ? accent : `${accent}cc`;
          const y = yOf(n);
          g.fillRect(P.l + i * bw + 1, y, bw - 2, P.t + h - y);
        });
        g.fillStyle = muted;
        g.fillText(formatNumber(hs.edges[0]), P.l, H - 8);
        g.textAlign = 'right';
        g.fillText(formatNumber(hs.edges[hs.edges.length - 1]), W - P.r, H - 8);
        g.fillText(max.toLocaleString('en-US'), P.l - 6, P.t + 10);
        g.textAlign = 'left';
        return;
      }
      const [a, b] = rangeRef.current;
      const buckets = sampleBuckets(m, Math.max(2, Math.floor(w / 2)), a, Math.max(a + 1, b));
      lo = Math.min(...buckets.map((x) => x.min));
      hi = Math.max(...buckets.map((x) => x.max));
      if (lo === hi) {
        lo -= 1;
        hi += 1;
      }
      for (let k = 0; k <= 4; k++) {
        const v = lo + ((hi - lo) * k) / 4;
        const y = yOf(v);
        g.beginPath();
        g.moveTo(P.l, y);
        g.lineTo(W - P.r, y);
        g.stroke();
        g.textAlign = 'right';
        g.fillText(formatNumber(v), P.l - 6, y + 4);
      }
      g.textAlign = 'left';
      const xOf = (i) => P.l + (i / buckets.length) * w;
      g.fillStyle = `${accent}33`;
      g.beginPath();
      buckets.forEach((x, i) => (i ? g.lineTo(xOf(i), yOf(x.max)) : g.moveTo(xOf(i), yOf(x.max))));
      for (let i = buckets.length - 1; i >= 0; i--) g.lineTo(xOf(i), yOf(buckets[i].min));
      g.closePath();
      g.fill();
      g.strokeStyle = accent;
      g.lineWidth = 1.6;
      g.beginPath();
      buckets.forEach((x, i) => (i ? g.lineTo(xOf(i), yOf(x.mean)) : g.moveTo(xOf(i), yOf(x.mean))));
      g.stroke();
      g.fillStyle = muted;
      g.fillText(`row ${(a + 1).toLocaleString('en-US')}`, P.l, H - 8);
      g.textAlign = 'right';
      g.fillText(`${b.toLocaleString('en-US')}`, W - P.r, H - 8);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [m, range, mode]);

  useEffect(() => {
    const c = cv.current;
    if (!c || !m) return;
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const [a, b] = rangeRef.current;
      const r = c.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (e.clientX - r.left - 56) / (r.width - 68)));
      const span = b - a;
      const ns = Math.max(Math.min(N, 16), Math.min(N, Math.round(span * Math.exp(e.deltaY * 0.002))));
      let na = Math.round(a + f * span - f * ns);
      na = Math.max(0, Math.min(N - ns, na));
      setRange([na, na + ns]);
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [m, N]);

  const pan = (e) => {
    if (mode === 'hist') return;
    e.stopPropagation();
    const r = cv.current.getBoundingClientRect();
    const [a0, b0] = rangeRef.current;
    const x0 = e.clientX;
    const move = (ev) => {
      const span = b0 - a0;
      let na = Math.round(a0 - ((ev.clientX - x0) / (r.width - 68)) * span);
      na = Math.max(0, Math.min(N - span, na));
      setRange([na, na + span]);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onMove = (e) => {
    if (!m || mode === 'hist') return setHover(null);
    const r = cv.current.getBoundingClientRect();
    const f = (e.clientX - r.left - 56) / (r.width - 68);
    if (f < 0 || f > 1) return setHover(null);
    const i = Math.min(N - 1, Math.floor(range[0] + f * (range[1] - range[0])));
    setHover({ i, v: m.value(i), x: e.clientX - r.left });
  };

  if (!d) return <div className="app empty-app">No data yet. Say <em>“load demo data”</em> or <em>“create virtual AP 5 3 a trillion rows”</em>.</div>;
  return (
    <div className="app chart">
      <div className="toolbar">
        <select value={col} onChange={(e) => dispatch({ type: 'props', id: win.id, props: { column: e.target.value }, title: `Chart · ${e.target.value}` })} aria-label="Column">
          {numeric.map((c) => <option key={c.name}>{c.name}</option>)}
        </select>
        <button className={`tool${mode === 'line' ? ' on' : ''}`} onClick={() => dispatch({ type: 'props', id: win.id, props: { mode: 'line' } })}>Line</button>
        <button className={`tool${mode === 'hist' ? ' on' : ''}`} onClick={() => dispatch({ type: 'props', id: win.id, props: { mode: 'hist' } })}>Histogram</button>
        <span className="spacer" />
        <button className="tool" onClick={() => setRange([0, N])}>Reset range</button>
      </div>
      <div className="chart-wrap">
        <canvas ref={cv} className="chart-canvas" data-own-wheel data-gesture-scroll data-testid="chart-canvas" onPointerDown={pan} onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        {hover && <div className="chart-tip" style={{ left: hover.x }}>row {(hover.i + 1).toLocaleString('en-US')}: {formatNumber(hover.v)}</div>}
      </div>
      <footer className="statusline">{(range[1] - range[0]).toLocaleString('en-US')} rows shown · {m.numSegments} rule segments · each pixel column is one closed-form range query</footer>
    </div>
  );
}

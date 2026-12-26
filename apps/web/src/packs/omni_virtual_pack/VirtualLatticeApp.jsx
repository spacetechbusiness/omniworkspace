import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { VirtualLattice } from './lib/vlattice.js';
import { FEEDS, FEED_ORDER, COINS, ReplayRing, iso } from './lib/feeds.js';
import './vlattice.css';

const PAGE = 256;
const SIDE = 16; // a page drawn as 16 x 16 boxes
const TILES = 4; // pages on screen: the newest and the three before it
const NOLIVE = typeof location !== 'undefined' && (new URLSearchParams(location.search).has('nolive') || (typeof navigator !== 'undefined' && navigator.webdriver));
const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const fmt = (v, d = 2) => (Number.isFinite(v) ? (Math.abs(v) >= 1e6 ? v.toExponential(2) : v.toLocaleString('en-US', { maximumFractionDigits: d })) : '—');
const bytes = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
const clock = (t) => new Date(t).toISOString().replace('T', ' ').replace('Z', '');

/** teal (low) -> gold (high) for a value z standardised to [-1, 1]. */
function shade(z) {
  const u = Math.max(0, Math.min(1, (z + 1) / 2));
  const a = [111, 227, 211];
  const b = [201, 133, 0];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * u)},${Math.round(a[1] + (b[1] - a[1]) * u)},${Math.round(a[2] + (b[2] - a[2]) * u)})`;
}

/**
 * The virtual omni lattice on live data: boxes and keys first (one rule), real values drop into
 * their box by formula, memory only where values landed, answers from running sums checked
 * against plain adding.
 */
export function VirtualLatticeApp({ win }) {
  const { dispatch } = useStore();
  const [feedId, setFeedId] = useState(win.props?.feed && FEEDS[win.props.feed] ? win.props.feed : 'sim');
  const [running, setRunning] = useState(false);
  const [, setTick] = useState(0);
  const [picked, setPicked] = useState(null);
  const [slice, setSlice] = useState(0);
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const lat = useRef(null);
  const ring = useRef(new ReplayRing());
  const stopRef = useRef(null);
  const canvas = useRef(null);
  const fileRef = useRef(null);
  const dirty = useRef(true);
  const pulseAt = useRef(0);
  const uiTimer = useRef(null);

  const bump = useCallback(() => {
    dirty.current = true;
    if (uiTimer.current) return;
    uiTimer.current = setTimeout(() => {
      uiTimer.current = null;
      setTick((k) => k + 1);
    }, 250);
  }, []);

  const make = useCallback((feed, t0, step) => {
    const s = step || feed.step || 1000;
    const start = feed.startFor ? feed.startFor(Date.now()) : Math.floor(t0 / s) * s;
    lat.current = new VirtualLattice({ start, dims: [{ name: 'time', size: Infinity, step: s }, ...(feed.dims || [])] });
  }, []);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    setRunning(false);
  }, []);

  const start = useCallback(
    (id, opts = {}) => {
      stop();
      let feed = FEEDS[id];
      setFeedId(id);
      setPicked(null);
      setSlice(0);
      ring.current.clear();
      lat.current = null;
      if (feed.live && NOLIVE && id !== 'link') {
        setNote(`Live feeds are off in this session; the simulated feed stands in for ${feed.label}.`);
        feed = FEEDS.sim;
      } else setNote(feed.note);
      // the virtual layer first: a feed with a known step gets its boxes before any value
      if (feed.step) make(feed, Date.now(), feed.step);
      const onValue = (t, v, meta = {}) => {
        if (!lat.current) make(feed, t, meta.step);
        const idx = lat.current.place(t, v, meta.coords || []);
        if (idx < 0) return;
        ring.current.push(t, v, meta.coords?.[0] || 0);
        pulseAt.current = performance.now();
        bump();
      };
      const onError = (msg) => {
        setNote(msg);
        dispatch({ type: 'toast', kind: 'error', text: msg });
      };
      stopRef.current = feed.start(onValue, { onError, url: opts.url ?? url, file: opts.file });
      setRunning(true);
      dirty.current = true;
    },
    [stop, make, bump, dispatch, url],
  );

  // asked by voice ("show iss live") or opened fresh: start that feed
  useEffect(() => {
    start(win.props?.feed && FEEDS[win.props.feed] ? win.props.feed : 'sim');
    return () => {
      stopRef.current?.();
      clearTimeout(uiTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.props?.feed, win.props?.nonce]);

  /** Rebuild the lattice from the last two minutes, a slice at a time, so the boxes fill again. */
  const replay = () => {
    const rows = ring.current.since(Date.now());
    const old = lat.current;
    if (!old || !rows.length) return;
    const fresh = new VirtualLattice({ start: old.start, dims: old.dims, pageSize: old.pageSize });
    lat.current = fresh;
    let k = 0;
    const per = Math.max(1, Math.ceil(rows.length / 40));
    const iv = setInterval(() => {
      for (let n = 0; n < per && k < rows.length; n++, k++) fresh.place(rows[k][0], rows[k][1], fresh.dims.length > 1 ? [rows[k][2]] : []);
      pulseAt.current = performance.now();
      bump();
      if (k >= rows.length) clearInterval(iv);
    }, 50);
  };

  // draw: only when something changed (and while the newest box pulses)
  useEffect(() => {
    let raf;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = canvas.current;
      const L = lat.current;
      const pulsing = !REDUCED && performance.now() - pulseAt.current < 900;
      if (!cv || (!dirty.current && !pulsing)) return;
      dirty.current = false;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const gap = 10;
      const tile = Math.min((w - gap * (TILES + 1)) / TILES, h - 30);
      const cell = tile / SIDE;
      const newest = L?.last ? Math.floor(L.last.index / PAGE) : 0;
      const first = Math.max(0, newest - TILES + 1);
      const st = L ? L.stats(L.dims.length > 1 ? slice : null) : null;
      cv.dataset.first = first;
      cv.dataset.tile = tile;
      for (let k = 0; k < TILES; k++) {
        const no = first + k;
        const x0 = gap + k * (tile + gap);
        const y0 = 22;
        const real = L?.hasPage(no);
        g.fillStyle = real ? 'rgba(201,133,0,0.9)' : 'rgba(142,163,199,0.8)';
        g.font = '11px system-ui, sans-serif';
        g.fillText(real ? `page ${no} · memory` : `page ${no} · virtual`, x0, 14);
        if (!real) {
          g.setLineDash([4, 4]);
          g.strokeStyle = 'rgba(111,227,211,0.35)';
          g.strokeRect(x0 + 0.5, y0 + 0.5, tile - 1, tile - 1);
          g.setLineDash([]);
          g.strokeStyle = 'rgba(111,227,211,0.08)';
          for (let i = 1; i < SIDE; i++) {
            g.beginPath();
            g.moveTo(x0 + i * cell, y0);
            g.lineTo(x0 + i * cell, y0 + tile);
            g.moveTo(x0, y0 + i * cell);
            g.lineTo(x0 + tile, y0 + i * cell);
            g.stroke();
          }
          continue;
        }
        for (let j = 0; j < PAGE; j++) {
          const bx = x0 + (j % SIDE) * cell;
          const by = y0 + Math.floor(j / SIDE) * cell;
          const box = L.get(no * PAGE + j);
          if (box) {
            const s2 = L.dims.length > 1 ? L.stats(box.index % L.S) : st;
            g.fillStyle = shade(s2.std ? (box.value - s2.mean) / (2 * s2.std) : 0);
            g.fillRect(bx + 1, by + 1, cell - 2, cell - 2);
          } else {
            g.strokeStyle = 'rgba(111,227,211,0.22)';
            g.strokeRect(bx + 1.5, by + 1.5, cell - 3, cell - 3);
          }
        }
      }
      // the newest box pulses; the picked one is ringed
      const ring2 = (index, color, grow) => {
        const no = Math.floor(index / PAGE);
        if (no < first || no >= first + TILES) return;
        const j = index % PAGE;
        const x0 = gap + (no - first) * (tile + gap) + (j % SIDE) * cell;
        const y0 = 22 + Math.floor(j / SIDE) * cell;
        g.strokeStyle = color;
        g.lineWidth = 2;
        g.strokeRect(x0 - grow, y0 - grow, cell + 2 * grow, cell + 2 * grow);
        g.lineWidth = 1;
      };
      if (L?.last && pulsing) {
        const p = (performance.now() - pulseAt.current) / 900;
        ring2(L.last.index, `rgba(255,214,120,${1 - p})`, 1 + p * 5);
      }
      if (picked) ring2(picked.index, '#ffffff', 1);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [picked, slice]);

  const onPick = (e) => {
    const cv = canvas.current;
    const L = lat.current;
    if (!cv || !L) return;
    const r = cv.getBoundingClientRect();
    const tile = Number(cv.dataset.tile);
    const first = Number(cv.dataset.first);
    const gap = 10;
    const x = e.clientX - r.left;
    const y = e.clientY - 22 - r.top;
    const k = Math.floor((x - gap) / (tile + gap));
    const xin = x - gap - k * (tile + gap);
    if (k < 0 || k >= TILES || xin < 0 || xin > tile || y < 0 || y > tile) return;
    const cell = tile / SIDE;
    const index = (first + k) * PAGE + Math.floor(y / cell) * SIDE + Math.floor(xin / cell);
    const box = L.get(index);
    setPicked(box || { index, expected: L.expectedAt(index), empty: true, coords: L.coordsOf(index) });
    dirty.current = true;
  };

  const L = lat.current;
  const multi = L && L.dims.length > 1;
  const st = L ? L.stats(multi ? slice : null) : null;
  const size = L ? L.sizeReport() : null;
  const check = L ? L.checkPlain() : null;
  const maxSize = size ? Math.max(size.lattice, size.csv, size.plain, 1) : 1;

  return (
    <div className="app vlattice" data-testid="vlattice" data-feed={feedId} data-own-wheel>
      <ol className="vl-steps" aria-label="How it works">
        <li className="on">
          <b>1</b> Virtual layer first <span className="muted small">one rule: start + step × position</span>
        </li>
        <li className={st?.count ? 'on' : ''}>
          <b>2</b> Real values drop in <span className="muted small">straight to their box, the original ms kept</span>
        </li>
        <li className={size?.pages ? 'on' : ''}>
          <b>3</b> Physical storage follows <span className="muted small">256 boxes at a time, only where values landed</span>
        </li>
      </ol>
      <div className="vl-feeds" role="radiogroup" aria-label="Feed">
        {FEED_ORDER.map((id) => (
          <button key={id} role="radio" aria-checked={feedId === id} className={`chip${feedId === id ? ' on' : ''}`} data-testid={`vl-feed-${id}`} title={FEEDS[id].note} onClick={() => (id === 'file' ? fileRef.current?.click() : id === 'link' ? setFeedId('link') : start(id))}>
            {FEEDS[id].live ? '● ' : ''}
            {FEEDS[id].label}
          </button>
        ))}
        <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" hidden data-testid="vl-file" onChange={(e) => e.target.files?.[0] && start('file', { file: e.target.files[0] })} />
      </div>
      {feedId === 'link' && (
        <form
          className="row vl-link"
          onSubmit={(e) => {
            e.preventDefault();
            start('link', { url });
          }}
        >
          <input className="grow" placeholder="https://…/data.csv  or  wss://…" value={url} onChange={(e) => setUrl(e.target.value)} data-testid="vl-url" />
          <button className="btn" type="submit">Load</button>
        </form>
      )}
      <div className="row vl-ctl">
        {running ? (
          <button className="tool" data-testid="vl-stop" onClick={stop}>■ Stop</button>
        ) : (
          <button className="tool" data-testid="vl-start" onClick={() => start(feedId)}>▶ Start</button>
        )}
        <button className="tool" data-testid="vl-replay" onClick={replay} disabled={!ring.current.size}>⟲ Replay the last 2 minutes</button>
        {multi && (
          <span className="vl-slices" role="radiogroup" aria-label="Coin">
            {COINS.map((c, i) => (
              <button key={c} role="radio" aria-checked={slice === i} className={`chip small${slice === i ? ' on' : ''}`} data-testid={`vl-slice-${i}`} onClick={() => setSlice(i)}>
                {c.toUpperCase()}
              </button>
            ))}
          </span>
        )}
        <span className="muted small grow vl-note">{note}</span>
      </div>
      <canvas ref={canvas} className="vl-grid" data-testid="vl-grid" onClick={onPick} aria-label="Lattice boxes: dashed pages are virtual, solid pages have memory" />
      <div className="vl-panels">
        <section className="vl-stats" data-testid="vl-stats" aria-live="polite">
          <h4>Answers from the store{multi ? ` · ${COINS[slice].toUpperCase()}` : ''}</h4>
          <dl>
            <dt>Values</dt>
            <dd data-testid="vl-count">{st ? st.count.toLocaleString('en-US') : 0}</dd>
            <dt>Total</dt>
            <dd>{fmt(st?.total)}</dd>
            <dt>Mean</dt>
            <dd data-testid="vl-mean">{fmt(st?.mean, 3)}</dd>
            <dt>Slope / min</dt>
            <dd>{fmt(st ? st.slopePerMs * 60000 : NaN, 4)}</dd>
            <dt>Pages with memory</dt>
            <dd data-testid="vl-pages">{size?.pages ?? 0}</dd>
          </dl>
          <p className={`vl-check${check && check.ok ? ' ok' : ''}`} data-testid="vl-check" data-ok={check ? String(check.ok) : 'false'}>
            {check ? (check.ok ? 'Checked against plain adding ✓' : `Plain adding differs by ${check.diff}`) : 'Waiting for values…'}
          </p>
        </section>
        <section className="vl-size" data-testid="vl-size">
          <h4>Size of the same values</h4>
          {size &&
            [
              ['Omni lattice', size.lattice, 'gold'],
              ['CSV text', size.csv, 'teal'],
              ['8-byte numbers', size.plain, 'muted'],
            ].map(([label, b, cls]) => (
              <div key={label} className="vl-bar">
                <span className="small">{label}</span>
                <span className={`vl-fill ${cls}`} style={{ width: `${Math.max(2, (100 * b) / maxSize)}%` }} />
                <span className="small muted">{bytes(b)}</span>
              </div>
            ))}
          {size && <p className="small muted">Pages are {Math.round(size.fill * 100)}% full; empty boxes cost nothing until their page is needed.</p>}
        </section>
        <section className="vl-picked" data-testid="vl-picked">
          <h4>Picked box</h4>
          {picked ? (
            <dl>
              <dt>Box</dt>
              <dd>
                #{picked.index}
                {multi ? ` · ${COINS[picked.coords?.[1]]?.toUpperCase() || ''}` : ''}
              </dd>
              <dt>Expected time</dt>
              <dd>{clock(picked.expected)}</dd>
              {picked.empty ? (
                <>
                  <dt>Value</dt>
                  <dd className="muted">none yet: a virtual box</dd>
                </>
              ) : (
                <>
                  <dt>Key</dt>
                  <dd>{picked.key >= 0 ? '+' : ''}{picked.key} ms</dd>
                  <dt>Original time</dt>
                  <dd>{iso(picked.t)}</dd>
                  <dt>Value</dt>
                  <dd>{fmt(picked.value, 4)}</dd>
                </>
              )}
            </dl>
          ) : (
            <p className="muted small">Tap a box to pick it.</p>
          )}
        </section>
      </div>
    </div>
  );
}

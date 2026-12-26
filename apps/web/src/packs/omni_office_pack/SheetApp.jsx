import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { displayWindow, getColumn, columnMeta, getDataset, formatNumber, formatBytes } from '../../state/datasets.js';
import { exportSheet } from '../../lib/exporters.js';
import { colName } from '@omni/office-writers';

const ROW_H = 26;

/**
 * Sheets. With a dataset: a virtual grid over the rules. Only visible rows are decoded
 * (window(i, j) per column, O(K + visible)), and the custom scrollbar addresses any row of a
 * 10^12-row virtual column (a native scroll area cannot be that tall). Without a dataset: an
 * editable grid with SUM/AVERAGE/MIN/MAX/COUNT formulas. Both export to .xlsx.
 */
export function SheetApp({ win, executor }) {
  const d = win.props.datasetId && getDataset(win.props.datasetId);
  return d ? <DataSheet win={win} d={d} /> : <GridSheet win={win} executor={executor} />;
}

function DataSheet({ win, d }) {
  const { state, dispatch } = useStore();
  const body = useRef(null);
  const [first, setFirst] = useState(0);
  const [h, setH] = useState(300);
  const rows = d.rows;
  const visible = Math.max(1, Math.floor(h / ROW_H));
  const maxFirst = Math.max(0, rows - visible);
  const clamp = (v) => Math.max(0, Math.min(maxFirst, Math.round(v)));
  const firstRef = useRef(first);
  firstRef.current = first;

  useEffect(() => {
    if (win.props.scrollTo !== undefined) setFirst(clamp(win.props.scrollTo - 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.props.scrollTo, win.props.nonce]);

  useEffect(() => {
    const el = body.current;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? visible * 10 : Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / ROW_H));
      setFirst(clamp(firstRef.current + (e.shiftKey ? Math.sign(e.deltaY) * step : step)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  });

  const onKey = (e) => {
    const map = { ArrowDown: 1, ArrowUp: -1, PageDown: visible, PageUp: -visible, End: rows, Home: -rows };
    if (map[e.key] === undefined) return;
    e.preventDefault();
    setFirst(clamp(first + map[e.key]));
  };

  const last = Math.min(rows, first + visible + 1);
  const cols = d.cols;
  const data = cols.map((c) => displayWindow(win.props.datasetId, c.name, first, last));
  const selCol = win.props.column;
  const m = selCol && getColumn(win.props.datasetId, selCol);

  // custom scrollbar: thumb position is first / maxFirst, works for any row count
  const track = useRef(null);
  const thumbH = Math.max(24, Math.min(1, visible / rows) * (h - 8));
  const thumbTop = maxFirst ? (first / maxFirst) * (h - 8 - thumbH) : 0;
  const dragThumb = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const r = track.current.getBoundingClientRect();
    const span = r.height - thumbH;
    const off = e.target.classList.contains('thumb') ? e.clientY - (r.top + thumbTop) : thumbH / 2;
    const at = (y) => setFirst(clamp(((y - r.top - off) / span) * maxFirst));
    at(e.clientY);
    const move = (ev) => at(ev.clientY);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="app sheet" tabIndex={0} onKeyDown={onKey}>
      <div className="toolbar">
        <span className="muted">{d.name}</span>
        <span className="pill">{rows.toLocaleString('en-US')} rows</span>
        {d.stats && <span className="pill accent">{formatBytes(d.stats.rawBytes)} → {formatBytes(d.stats.ruleBytes)} rules</span>}
        <span className="spacer" />
        <button className="btn" data-testid="export-xlsx" onClick={() => exportSheet(win, state)} title={rows > 100000 ? 'First 100,000 rows' : ''}>Export .xlsx</button>
      </div>
      <div className="grid-head" style={{ gridTemplateColumns: `72px repeat(${cols.length}, minmax(96px, 1fr))` }}>
        <span>#</span>
        {cols.map((c) => (
          <button key={c.name} className={`colh t-${c.type}${c.name === selCol ? ' on' : ''}`} onClick={() => dispatch({ type: 'props', id: win.id, props: { column: c.name } })} title={`${c.type} column, click to select`}>
            {c.name}
          </button>
        ))}
      </div>
      <div className="grid-wrap">
        <div ref={body} className="grid-body" data-own-wheel data-gesture-scroll data-testid="sheet-body" onPointerDown={(e) => {
          // touch: drag the rows (phones and iPad have no wheel)
          if (e.pointerType !== 'touch') return;
          e.stopPropagation();
          const y0 = e.clientY;
          const f0 = firstRef.current;
          const move = (ev) => setFirst(clamp(f0 + (y0 - ev.clientY) / ROW_H));
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}>
          {Array.from({ length: last - first }, (_, k) => {
            const i = first + k;
            return (
              <div key={i} className={`grid-row${i === win.props.highlight ? ' hl' : ''}`} style={{ gridTemplateColumns: `72px repeat(${cols.length}, minmax(96px, 1fr))` }}>
                <span className="rn">{(i + 1).toLocaleString('en-US')}</span>
                {cols.map((c, ci) => (
                  <span key={c.name} className={`cell t-${c.type}`}>{String(data[ci][k] ?? '')}</span>
                ))}
              </div>
            );
          })}
        </div>
        <div ref={track} className="vscroll" onPointerDown={dragThumb} aria-hidden>
          <div className="thumb" style={{ height: thumbH, top: thumbTop + 4 }} />
        </div>
      </div>
      <footer className="statusline" data-testid="sheet-status">
        rows {(first + 1).toLocaleString('en-US')}–{last.toLocaleString('en-US')} of {rows.toLocaleString('en-US')}
        {m && columnMeta(win.props.datasetId, selCol)?.type === 'number' && (
          <> · {selCol}: sum {formatNumber(m.total(1))} · mean {formatNumber(m.mean())} · {m.numSegments} segments</>
        )}
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------- editable grid

const GRID_ROWS = 60;
const GRID_COLS = 12;
const ref = (r, c) => `${r}:${c}`;
const parseRef = (s) => {
  const m = /^([A-Z]+)(\d+)$/.exec(s.toUpperCase());
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { r: Number(m[2]) - 1, c: c - 1 };
};

/** =SUM(A1:B3), =AVERAGE, =MIN, =MAX, =COUNT over a range, or =A1 (no arithmetic, no cycles). */
export function evaluate(cells, raw, seen = new Set()) {
  const v = String(raw ?? '');
  if (!v.startsWith('=')) return v;
  const f = /^=\s*(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\s*\(\s*([A-Z]+\d+)\s*:\s*([A-Z]+\d+)\s*\)\s*$/i.exec(v);
  const one = /^=\s*([A-Z]+\d+)\s*$/i.exec(v);
  const num = (k) => {
    if (seen.has(k)) return NaN;
    const x = evaluate(cells, cells[k], new Set([...seen, k]));
    return x === '' ? null : Number(x);
  };
  if (one) {
    const p = parseRef(one[1]);
    return p ? String(evaluate(cells, cells[ref(p.r, p.c)], new Set([...seen, ref(p.r, p.c)]))) : '#REF!';
  }
  if (!f) return '#NAME?';
  const a = parseRef(f[2]);
  const b = parseRef(f[3]);
  if (!a || !b) return '#REF!';
  const vals = [];
  for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) {
    for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) {
      const x = num(ref(r, c));
      if (Number.isNaN(x)) return '#CYCLE!';
      if (x !== null && Number.isFinite(x)) vals.push(x);
    }
  }
  const op = f[1].toUpperCase();
  if (op === 'COUNT') return String(vals.length);
  if (!vals.length) return '0';
  const s = vals.reduce((p, q) => p + q, 0);
  const out = op === 'SUM' ? s : op === 'MIN' ? Math.min(...vals) : op === 'MAX' ? Math.max(...vals) : s / vals.length;
  return String(Math.round(out * 1e10) / 1e10);
}

function GridSheet({ win, executor }) {
  const { state, dispatch } = useStore();
  const cells = win.props.cells || {};
  const [edit, setEdit] = useState(null);
  const [sel, setSel] = useState({ r: 0, c: 0 });
  const setCell = (r, c, v) => {
    const next = { ...cells };
    if (v === '') delete next[ref(r, c)];
    else next[ref(r, c)] = v;
    dispatch({ type: 'props', id: win.id, props: { cells: next } });
  };
  const commit = (v, dr = 1, dc = 0) => {
    setCell(edit.r, edit.c, v);
    setEdit(null);
    setSel({ r: Math.min(GRID_ROWS - 1, edit.r + dr), c: Math.min(GRID_COLS - 1, edit.c + dc) });
  };
  const onKey = (e) => {
    if (edit) return;
    const mv = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, 1], Enter: [1, 0] }[e.key];
    if (e.key === 'F2') {
      setEdit({ ...sel, v: cells[ref(sel.r, sel.c)] || '' });
      e.preventDefault();
    } else if (e.key === 'Delete' || e.key === 'Backspace') setCell(sel.r, sel.c, '');
    else if (mv) {
      e.preventDefault();
      setSel({ r: Math.max(0, Math.min(GRID_ROWS - 1, sel.r + mv[0])), c: Math.max(0, Math.min(GRID_COLS - 1, sel.c + mv[1])) });
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) setEdit({ ...sel, v: e.key });
  };
  return (
    <div className="app sheet grid-sheet" tabIndex={0} onKeyDown={onKey}>
      <div className="toolbar">
        <span className="pill">{colName(sel.c)}{sel.r + 1}</span>
        <input className="grow formula" aria-label="Formula bar" value={edit ? edit.v : cells[ref(sel.r, sel.c)] || ''} onChange={(e) => (edit ? setEdit({ ...edit, v: e.target.value }) : setEdit({ ...sel, v: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && edit && commit(edit.v)} placeholder="Value or =SUM(A1:A9)" />
        <button className="tool" onClick={() => executor.runText('load demo data', 'keyboard')}>Load demo data</button>
        <button className="btn" data-testid="export-xlsx" onClick={() => exportSheet(win, state)}>Export .xlsx</button>
      </div>
      <div className="egrid" data-own-wheel>
        <table>
          <thead>
            <tr><th />{Array.from({ length: GRID_COLS }, (_, c) => <th key={c}>{colName(c)}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: GRID_ROWS }, (_, r) => (
              <tr key={r}>
                <th>{r + 1}</th>
                {Array.from({ length: GRID_COLS }, (_, c) => {
                  const on = sel.r === r && sel.c === c;
                  const raw = cells[ref(r, c)];
                  const shown = evaluate(cells, raw);
                  return (
                    <td key={c} className={`${on ? 'sel' : ''}${raw?.startsWith?.('=') ? ' fx' : ''}${shown !== '' && Number.isFinite(Number(shown)) ? ' n' : ''}`} onClick={() => setSel({ r, c })} onDoubleClick={() => setEdit({ r, c, v: raw || '' })} data-testid={`cell-${colName(c)}${r + 1}`}>
                      {edit && edit.r === r && edit.c === c ? (
                        <input autoFocus value={edit.v} onChange={(e) => setEdit({ ...edit, v: e.target.value })} onBlur={() => commit(edit.v, 0, 0)} onKeyDown={(e) => {
                          if (e.key === 'Enter') commit(edit.v);
                          else if (e.key === 'Tab') { e.preventDefault(); commit(edit.v, 0, 1); }
                          else if (e.key === 'Escape') setEdit(null);
                        }} />
                      ) : shown}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="statusline">Type to edit · Enter/Tab to move · formulas: SUM AVERAGE MIN MAX COUNT · Export keeps formulas</footer>
    </div>
  );
}

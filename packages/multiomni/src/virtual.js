/**
 * Virtual omni: layouts and data that are computed, never stored.
 *
 *   layout*        position of item i from an AP formula: O(1) per item, no layout pass
 *   visibleRange   which rows/items of an AP-spaced list are on screen: O(1)
 *   OmniGrid       spatial hash with fixed cells (default 512 units): O(cells touched) queries
 *   virtualColumn  a 10^12-row column from one rule ("AP 5 3 1e12"); values exist only on screen
 */
import { MultiOmni } from './multi.js';
import { APSegment, GPSegment, CycSegment, PolySegment, HPSegment } from './segment.js';
import { toExact } from './rational.js';

// -------------------------------------------------------------- layouts (AP.valueAt)

/** Row-major grid: x = x0 + (i mod cols)(w + gap), y = y0 + floor(i / cols)(h + gap). */
export function layoutGrid(i, { cols = 3, w = 480, h = 320, gap = 24, x0 = 0, y0 = 0 } = {}) {
  return { x: x0 + (i % cols) * (w + gap), y: y0 + Math.floor(i / cols) * (h + gap), w, h };
}

/** Ring: angle is an AP, theta_i = theta0 + i * 2 pi / n. */
export function layoutRing(i, n, { cx = 0, cy = 0, r = 600, w = 420, h = 300, theta0 = -Math.PI / 2 } = {}) {
  const th = theta0 + (i * 2 * Math.PI) / Math.max(1, n);
  return { x: cx + r * Math.cos(th) - w / 2, y: cy + r * Math.sin(th) - h / 2, w, h };
}

/** Cascade stack: offsets are an AP in x and y. */
export function layoutStack(i, { x0 = 0, y0 = 0, dx = 36, dy = 36, w = 560, h = 380 } = {}) {
  return { x: x0 + i * dx, y: y0 + i * dy, w, h };
}

/** Rack: one row of columns, widths an AP of equal width. */
export function layoutRack(i, n, { x0 = 0, y0 = 0, w = 380, h = 640, gap = 20 } = {}) {
  return { x: x0 + i * (w + gap), y: y0, w, h };
}

/** Golden-angle spiral: radius ~ sqrt(i), angle an AP with step 137.5 degrees. */
export function layoutSpiral(i, { cx = 0, cy = 0, c = 260, w = 380, h = 260 } = {}) {
  const th = i * 2.399963229728653;
  const r = c * Math.sqrt(i + 0.5);
  return { x: cx + r * Math.cos(th) - w / 2, y: cy + r * Math.sin(th) - h / 2, w, h };
}

/** Lay out n items with one of the formulas, sized to fit a viewport. */
export function arrange(n, mode, view = { w: 1600, h: 900 }) {
  const out = [];
  const cols = Math.max(1, Math.ceil(Math.sqrt(n * (view.w / view.h))));
  const rows = Math.max(1, Math.ceil(n / cols));
  const gap = 28;
  const w = Math.max(320, Math.min(640, (view.w - gap * (cols + 1)) / cols));
  const h = Math.max(240, Math.min(460, (view.h - gap * (rows + 1)) / rows));
  for (let i = 0; i < n; i++) {
    switch (mode) {
      case 'ring':
        out.push(layoutRing(i, n, { r: Math.max(420, (n * (w + gap)) / (2 * Math.PI)), w, h }));
        break;
      case 'stack':
        out.push(layoutStack(i, { x0: -280, y0: -200 }));
        break;
      case 'rack':
        out.push(layoutRack(i, n, { x0: (-(n * (w + gap)) / 2), y0: -320, w }));
        break;
      case 'spiral':
        out.push(layoutSpiral(i, { w, h }));
        break;
      default:
        out.push(layoutGrid(i, { cols, w, h, gap, x0: (-(cols * (w + gap)) / 2), y0: (-(rows * (h + gap)) / 2) }));
    }
  }
  return out;
}

/** Visible items of an AP-spaced list: first = floor(scroll / size), O(1). */
export function visibleRange(scroll, viewport, itemSize, total, overscan = 3) {
  const first = Math.max(0, Math.floor(scroll / itemSize) - overscan);
  const last = Math.min(total, Math.ceil((scroll + viewport) / itemSize) + overscan);
  return { first, last, offset: first * itemSize };
}

/** Snap a point to the nearest lattice point (step) or AP slot. */
export function snapPoint(x, y, step = 24) {
  return { x: Math.round(x / step) * step, y: Math.round(y / step) * step };
}

// -------------------------------------------------------------- spatial index

export class OmniGrid {
  constructor(cell = 512) {
    this.cell = cell;
    this.cells = new Map();
    this.items = new Map();
  }

  _keys(r) {
    const c = this.cell;
    const x0 = Math.floor(r.x / c);
    const y0 = Math.floor(r.y / c);
    const x1 = Math.floor((r.x + r.w) / c);
    const y1 = Math.floor((r.y + r.h) / c);
    const out = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(`${x},${y}`);
    return out;
  }

  set(id, rect) {
    this.delete(id);
    const keys = this._keys(rect);
    this.items.set(id, { rect, keys });
    for (const k of keys) {
      let s = this.cells.get(k);
      if (!s) this.cells.set(k, (s = new Set()));
      s.add(id);
    }
    return this;
  }

  delete(id) {
    const it = this.items.get(id);
    if (!it) return false;
    for (const k of it.keys) {
      const s = this.cells.get(k);
      if (s) {
        s.delete(id);
        if (!s.size) this.cells.delete(k);
      }
    }
    this.items.delete(id);
    return true;
  }

  /** Ids whose rectangles intersect r. */
  query(r) {
    const out = new Set();
    for (const k of this._keys(r)) {
      const s = this.cells.get(k);
      if (!s) continue;
      for (const id of s) {
        if (out.has(id)) continue;
        const q = this.items.get(id).rect;
        if (q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y) out.add(id);
      }
    }
    return [...out];
  }

  /** Topmost-free test: first id under point (x, y). */
  hit(x, y) {
    return this.query({ x, y, w: 0, h: 0 });
  }
}

// -------------------------------------------------------------- virtual data

const WORDS = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };

function parseCount(s) {
  const t = String(s).toLowerCase().replace(/[,_]/g, '');
  if (WORDS[t]) return WORDS[t];
  const m = /^(\d+(?:\.\d+)?)(k|m|b|t|e\d+)?$/.exec(t);
  if (!m) return Number(t);
  const base = Number(m[1]);
  const suf = m[2];
  if (!suf) return base;
  if (suf[0] === 'e') return base * 10 ** Number(suf.slice(1));
  return base * { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[suf];
}

/**
 * A virtual column from a rule spec. Examples:
 *   "AP 5 3 1e12"        5, 8, 11, ... a trillion rows
 *   "GP 1 2 60"          1, 2, 4, ...
 *   "HP 1 1 1e9"         1, 1/2, 1/3, ...
 *   "CYC 1,2,3,2 1e9"    repeating pattern
 *   "POLY 0,1,2 1e6"     difference ladder (here the triangular numbers)
 *   or { family, a, h|r, n } / an array of such specs (concatenated)
 */
export function virtualColumn(spec) {
  const specs = Array.isArray(spec) ? spec : [spec];
  const segs = specs.map((s) => {
    if (typeof s !== 'string') {
      const f = String(s.family).toUpperCase();
      if (f === 'AP') return new APSegment(s.a, s.h ?? 0, s.n);
      if (f === 'GP') return new GPSegment(s.a, s.r, s.n);
      if (f === 'HP') return new HPSegment(s.a, s.h, s.n);
      if (f === 'CYC') return new CycSegment(s.pattern, s.n);
      if (f === 'POLY') return new PolySegment(s.ladder, s.n);
      throw new RangeError(`unknown family ${s.family}`);
    }
    const parts = s.trim().split(/\s+/);
    const f = parts[0].toUpperCase();
    const n = parseCount(parts[parts.length - 1]);
    if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError(`bad row count in "${s}"`);
    if (f === 'CYC' || f === 'POLY') {
      const list = parts.slice(1, -1).join(',').split(',').filter(Boolean).map(toExact);
      return f === 'CYC' ? new CycSegment(list, n) : new PolySegment(list, n);
    }
    const [a, b] = parts.slice(1, 3);
    if (f === 'AP') return new APSegment(a, b ?? 0, n);
    if (f === 'GP') return new GPSegment(a, b, n);
    if (f === 'HP') return new HPSegment(a, b, n);
    throw new RangeError(`unknown family ${f}`);
  });
  return new MultiOmni(segs);
}

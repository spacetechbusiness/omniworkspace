/**
 * The virtual omni lattice.
 *
 *   1. The virtual layer comes first. One rule gives every box its place and its expected time:
 *        expected(p) = start + Σ_d step_d · p_d
 *      Boxes exist before any value arrives and take no memory.
 *   2. Real values drop in. Each one goes straight to its box by formula (O(1), no search):
 *        p_time = round((t - start - Σ_{d≥1} step_d · p_d) / step_time)
 *      and keeps its original millisecond as a key: expected(p) + key === t.
 *   3. Physical storage follows. Memory is made a page of 256 boxes at a time, only where values
 *      landed. Running sums (count, Σv, Σv², Σx, Σx², Σxv; x = time position) answer totals,
 *      means, variance and slopes in O(1), for the whole lattice and for each slice of the other
 *      dimensions (e.g. one coin of six).
 *
 * Layout: the time dimension (dims[0]) is the slowest, the others are row-major inside one time
 * step, so index = p_time · S + Σ_{d≥1} p_d · stride_d with S = Π_{d≥1} size_d. A page therefore
 * holds consecutive time steps of every slice.
 *
 * Space: O(P · 256) for the P pages that hold at least one value, plus O(S) for slice sums.
 */

const BOX_BYTES = 8 + 8 + 1; // value (f64) + key (f64 ms delta) + filled flag (u8)

const emptyAgg = () => ({ n: 0, sum: 0, sumSq: 0, sumX: 0, sumXX: 0, sumXV: 0 });

function addAgg(a, x, v, sign) {
  a.n += sign;
  a.sum += sign * v;
  a.sumSq += sign * v * v;
  a.sumX += sign * x;
  a.sumXX += sign * x * x;
  a.sumXV += sign * x * v;
}

/** Bytes of one CSV line "2026-12-26T10:00:00.000Z,value\n" (ISO time is always 24 chars). */
const csvLine = (v) => 24 + 1 + String(v).length + 1;

export class VirtualLattice {
  /**
   * @param {{start: number, dims: Array<{name: string, size?: number, step: number}>, pageSize?: number}} o
   *   dims[0] is time (step in ms, size may be Infinity); other dims need a finite size.
   * O(D) for D dimensions.
   */
  constructor({ start = 0, dims = [{ name: 'time', size: Infinity, step: 1000 }], pageSize = 256 } = {}) {
    if (!dims.length || !(dims[0].step > 0)) throw new RangeError('dims[0] must be time with a positive step');
    this.start = start;
    this.dims = dims.map((d, i) => ({ name: d.name || `d${i}`, size: i === 0 ? d.size ?? Infinity : d.size, step: d.step || 0 }));
    for (let i = 1; i < this.dims.length; i++) if (!(this.dims[i].size >= 1)) throw new RangeError(`dimension ${this.dims[i].name} needs a size`);
    this.pageSize = pageSize;
    // strides of the inner dimensions (row-major), and S = boxes per time step
    this.strides = new Array(this.dims.length).fill(1);
    let s = 1;
    for (let i = this.dims.length - 1; i >= 1; i--) {
      this.strides[i] = s;
      s *= this.dims[i].size;
    }
    this.S = s;
    this.strides[0] = s;
    this.pages = new Map();
    this.agg = emptyAgg();
    this.slices = new Map(); // slice offset (index mod S) -> agg
    this.csvBytes = 0;
    this.last = null; // the newest placement {index, t, value}
    this.rejected = 0;
  }

  /** Inner offset of coords [p1, p2, ...] (dims 1..D-1). O(D). */
  offsetOf(coords = []) {
    let off = 0;
    for (let i = 1; i < this.dims.length; i++) {
      const p = coords[i - 1] ?? 0;
      if (p < 0 || p >= this.dims[i].size || !Number.isInteger(p)) return -1;
      off += p * this.strides[i];
    }
    return off;
  }

  /** Position vector of a box index. O(D). */
  coordsOf(index) {
    const out = [Math.floor(index / this.S)];
    let rest = index % this.S;
    for (let i = 1; i < this.dims.length; i++) {
      out.push(Math.floor(rest / this.strides[i]));
      rest %= this.strides[i];
    }
    return out;
  }

  /** The rule: expected time of a box, before any value. O(D). */
  expectedAt(index) {
    const p = this.coordsOf(index);
    let t = this.start;
    for (let i = 0; i < p.length; i++) t += this.dims[i].step * p[i];
    return t;
  }

  /** Which box a time (and inner coords) belongs to, without placing anything; -1 if outside. O(D). */
  boxOf(t, coords = []) {
    const off = this.offsetOf(coords);
    if (off < 0) return -1;
    let inner = 0;
    for (let i = 1; i < this.dims.length; i++) inner += this.dims[i].step * (coords[i - 1] ?? 0);
    const p0 = Math.round((t - this.start - inner) / this.dims[0].step);
    if (p0 < 0 || p0 >= this.dims[0].size) return -1;
    return p0 * this.S + off;
  }

  _page(no, create) {
    let pg = this.pages.get(no);
    if (!pg && create) {
      pg = { values: new Float64Array(this.pageSize), keys: new Float64Array(this.pageSize), filled: new Uint8Array(this.pageSize), n: 0 };
      this.pages.set(no, pg);
    }
    return pg;
  }

  /**
   * Drop a value into its box by formula. A box that already holds a value is replaced, and the
   * running sums take the old value out first. Returns the box index, or -1 if t is before the
   * lattice starts (or past its end). O(D) time; O(1) amortised memory (one page per 256 boxes).
   */
  place(t, value, coords = []) {
    const v = Number(value);
    const index = this.boxOf(t, coords);
    if (index < 0 || !Number.isFinite(v)) {
      this.rejected++;
      return -1;
    }
    const key = t - this.expectedAt(index);
    const pg = this._page(Math.floor(index / this.pageSize), true);
    const j = index % this.pageSize;
    const x = Math.floor(index / this.S);
    const off = index % this.S;
    let sl = this.slices.get(off);
    if (!sl) this.slices.set(off, (sl = emptyAgg()));
    if (pg.filled[j]) {
      const old = pg.values[j];
      addAgg(this.agg, x, old, -1);
      addAgg(sl, x, old, -1);
      this.csvBytes -= csvLine(old);
    } else {
      pg.filled[j] = 1;
      pg.n++;
    }
    pg.values[j] = v;
    pg.keys[j] = key;
    addAgg(this.agg, x, v, 1);
    addAgg(sl, x, v, 1);
    this.csvBytes += csvLine(v);
    this.last = { index, t, value: v };
    return index;
  }

  /** One box: {index, expected, key, t, value, coords} or null when it holds nothing (still virtual). O(D). */
  get(index) {
    const pg = this.pages.get(Math.floor(index / this.pageSize));
    const j = index % this.pageSize;
    if (!pg || !pg.filled[j]) return null;
    const expected = this.expectedAt(index);
    return { index, expected, key: pg.keys[j], t: expected + pg.keys[j], value: pg.values[j], coords: this.coordsOf(index) };
  }

  /** Is a page allocated (has physical memory)? O(1). */
  hasPage(no) {
    return this.pages.has(no);
  }

  /**
   * Filled boxes with i0 <= index < i1, in order. Visits only allocated pages: O(min(span pages,
   * P) + 256 · pages visited).
   */
  *range(i0 = 0, i1 = Infinity) {
    const p0 = Math.floor(i0 / this.pageSize);
    const p1 = Number.isFinite(i1) ? Math.floor((i1 - 1) / this.pageSize) : Infinity;
    const nos = p1 - p0 + 1 <= this.pages.size ? Array.from({ length: p1 - p0 + 1 }, (_, k) => p0 + k).filter((no) => this.pages.has(no)) : [...this.pages.keys()].filter((no) => no >= p0 && no <= p1).sort((a, b) => a - b);
    for (const no of nos) {
      const pg = this.pages.get(no);
      for (let j = 0; j < this.pageSize; j++) {
        if (!pg.filled[j]) continue;
        const index = no * this.pageSize + j;
        if (index < i0 || index >= i1) continue;
        const expected = this.expectedAt(index);
        yield { index, expected, key: pg.keys[j], t: expected + pg.keys[j], value: pg.values[j] };
      }
    }
  }

  /**
   * Answers from the running sums, O(1): count, total, mean, variance, std, slope (per time step
   * and per ms, least squares over time position), intercept and area (Σv · step: the rectangle
   * rule, exact for one value per box). Pass a slice offset (or coords) for one slice.
   */
  stats(slice = null) {
    const a = slice === null ? this.agg : this.slices.get(Array.isArray(slice) ? this.offsetOf(slice) : slice) || emptyAgg();
    const n = a.n;
    const mean = n ? a.sum / n : 0;
    const variance = n ? Math.max(0, a.sumSq / n - mean * mean) : 0;
    const den = n * a.sumXX - a.sumX * a.sumX;
    const slopePerStep = n > 1 && den !== 0 ? (n * a.sumXV - a.sumX * a.sum) / den : 0;
    const intercept = n ? (a.sum - slopePerStep * a.sumX) / n : 0;
    return {
      count: n,
      total: a.sum,
      mean,
      variance,
      std: Math.sqrt(variance),
      slopePerStep,
      slopePerMs: slopePerStep / this.dims[0].step,
      intercept,
      area: a.sum * this.dims[0].step,
      pages: this.pages.size,
    };
  }

  /**
   * Size of the same values three ways: this lattice (pages · 256 · 17 bytes), a CSV of
   * "iso,value" lines, and plain pairs of 8-byte numbers (time + value). O(1).
   */
  sizeReport() {
    const n = this.agg.n;
    const lattice = this.pages.size * this.pageSize * BOX_BYTES;
    return { count: n, lattice, csv: this.csvBytes, plain: n * 16, pages: this.pages.size, fill: lattice ? n / (this.pages.size * this.pageSize) : 0 };
  }

  /**
   * Check the running sums against plain adding over every stored value. O(P · 256).
   * @returns {{ok: boolean, diff: number, plainSum: number, plainMean: number, count: number}}
   */
  checkPlain() {
    let sum = 0;
    let count = 0;
    for (const pg of this.pages.values()) {
      for (let j = 0; j < this.pageSize; j++) {
        if (!pg.filled[j]) continue;
        sum += pg.values[j];
        count++;
      }
    }
    const diff = Math.abs(sum - this.agg.sum);
    const ok = count === this.agg.n && diff <= 1e-9 * Math.max(1, Math.abs(sum));
    return { ok, diff, plainSum: sum, plainMean: count ? sum / count : 0, count };
  }
}

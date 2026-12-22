/**
 * MultiOmni: a sequence stored as many OmniSegments (each with its own family) plus exceptions
 * (positions whose real value differs from the formula: the book's pads and clips).
 *
 *   Omega(p) = sum_k S_k(p) - sum pads^p + sum clips^p
 *
 *   total / range sum at any power : left piece + running totals + right piece (three steps)
 *   fromValues                      : one O(N) scan turns raw values into segments + exceptions
 *   refit                           : recursive leftover refit (the omni tree)
 *   countLE / kthSmallest / indexOf : search and order statistics without writing out N values
 */
import { Rat, R0, toExact, lcm } from './rational.js';
import {
  APSegment,
  GPSegment,
  HPSegment,
  PolySegment,
  CycSegment,
  RawSegment,
  NestSegment,
  isShiftOf,
  segmentFromDict,
  isSegment,
  bisectCount,
} from './segment.js';
import { differenceLadder } from './formulas.js';

const SCALE_LIMIT = 10n ** 12n;
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);

function sortedKeys(map) {
  if (!map._keys) map._keys = [...map.keys()].sort((a, b) => a - b);
  return map._keys;
}

/** Prefix sums of (exception^p - formula^p) over the sorted exception keys of one segment. */
function exceptionPrefix(e, g, p) {
  if (!e._pre) e._pre = {};
  let pre = e._pre[p];
  if (!pre) {
    const keys = sortedKeys(e);
    pre = new Array(keys.length + 1);
    pre[0] = R0;
    for (let q = 0; q < keys.length; q++) pre[q + 1] = pre[q].add(e.get(keys[q]).pow(p).sub(g.value(keys[q]).pow(p)));
    e._pre[p] = pre;
  }
  return pre;
}

function lowerBound(arr, x) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const m = Math.floor((lo + hi) / 2);
    if (arr[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

class Parts {
  constructor() {
    this.ex = R0;
    this.est = 0;
    this.nEst = 0;
  }

  take(v) {
    if (typeof v === 'number') {
      this.est += v;
      this.nEst += 1;
    } else this.ex = this.ex.add(v);
    return this;
  }

  addParts(o) {
    this.ex = this.ex.add(o.ex);
    this.est += o.est;
    this.nEst += o.nEst;
    return this;
  }

  /** Rat when everything was exact, a number estimate otherwise. */
  join() {
    return this.nEst ? this.ex.toNumber() + this.est : this.ex;
  }

  num() {
    return this.ex.toNumber() + this.est;
  }
}

export class MultiOmni {
  /**
   * @param {Array} segments  OmniSegments or their dicts
   * @param {Object|Map} [exceptions]  global position -> real value
   */
  constructor(segments, exceptions = {}) {
    this.segs = segments.map((s) => (isSegment(s) ? s : segmentFromDict(s)));
    this.ex = this.segs.map(() => new Map());
    this._reindex();
    const entries = exceptions instanceof Map ? [...exceptions] : Object.entries(exceptions);
    for (const [i, v] of entries) {
      const [k, t] = this.locate(Number(i));
      this.ex[k].set(t, toExact(v));
    }
    this._run = {};
  }

  // ------------------------------------------------------------ layout

  _reindex() {
    this.starts = new Array(this.segs.length);
    let s = 0;
    for (let k = 0; k < this.segs.length; k++) {
      this.starts[k] = s;
      s += this.segs[k].n;
    }
    this.N = s;
    this._run = {};
  }

  get length() {
    return this.N;
  }

  get numSegments() {
    return this.segs.length;
  }

  get numExceptions() {
    let c = 0;
    for (const e of this.ex) c += e.size;
    return c;
  }

  get exact() {
    return this.segs.every((g) => g.exact);
  }

  /** Global position -> [segment number, local position]. O(log K). */
  locate(i) {
    if (!(i >= 0 && i < this.N)) throw new RangeError(`position ${i} out of range`);
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      if (this.starts[mid] <= i) lo = mid;
      else hi = mid - 1;
    }
    while (this.segs[lo].n === 0) lo++;
    return [lo, i - this.starts[lo]];
  }

  exceptions() {
    const out = new Map();
    this.ex.forEach((e, k) => {
      for (const t of sortedKeys(e)) out.set(this.starts[k] + t, e.get(t));
    });
    return out;
  }

  // ------------------------------------------------------------ values

  valueExact(i) {
    const [k, t] = this.locate(i);
    const e = this.ex[k];
    return e.has(t) ? e.get(t) : this.segs[k].value(t);
  }

  value(i) {
    return this.valueExact(i).toNumber();
  }

  at(i) {
    return this.value(i < 0 ? this.N + i : i);
  }

  toList() {
    const out = [];
    this.segs.forEach((g, k) => {
      const e = this.ex[k];
      for (let t = 0; t < g.n; t++) out.push(e.has(t) ? e.get(t) : g.value(t));
    });
    return out;
  }

  toNumbers() {
    return this.window(0, this.N);
  }

  /** Values i .. j-1 as numbers, generated segment by segment: the virtual-window path. */
  window(i, j) {
    i = Math.max(0, i);
    j = Math.min(this.N, j);
    if (j <= i) return [];
    const out = [];
    let [k, t] = this.locate(i);
    let left = j - i;
    while (left > 0 && k < this.segs.length) {
      const g = this.segs[k];
      const take = Math.min(left, g.n - t);
      const part = g.window(t, t + take);
      const e = this.ex[k];
      if (e.size) {
        const keys = sortedKeys(e);
        for (let q = lowerBound(keys, t); q < keys.length && keys[q] < t + take; q++) {
          part[keys[q] - t] = e.get(keys[q]).toNumber();
        }
      }
      for (const x of part) out.push(x);
      left -= take;
      k += 1;
      t = 0;
    }
    return out;
  }

  // ------------------------------------------------------------ sums

  _part(k, t0, t1, p, fast) {
    const g = this.segs[k];
    const e = this.ex[k];
    const parts = new Parts();
    if (t1 <= t0) return parts;
    const keys = e.size ? sortedKeys(e) : [];
    const a = lowerBound(keys, t0);
    const b = lowerBound(keys, t1);
    if (fast && g.family === 'RAW') {
      parts.take(g.powerSumNum(t0, t1, p));
      for (let q = a; q < b; q++) parts.take(e.get(keys[q]).pow(p).toNumber() - g.value(keys[q]).pow(p).toNumber());
      return parts;
    }
    const whole = g.powerSum(t0, t1, p);
    if (typeof whole !== 'number') {
      parts.take(whole);
      if (b > a) {
        const pre = exceptionPrefix(e, g, p);
        parts.take(pre[b].sub(pre[a]));
      }
      return parts;
    }
    // An estimate is involved: add closed forms over the gaps between exceptions and the
    // exceptions themselves (exactly), so a huge estimate never swallows a small exception.
    let cur = t0;
    for (let q = a; q < b; q++) {
      const t = keys[q];
      if (t > cur) parts.take(g.powerSum(cur, t, p));
      parts.take(e.get(t).pow(p));
      cur = t + 1;
    }
    if (cur < t1) parts.take(g.powerSum(cur, t1, p));
    return parts;
  }

  segmentTotal(k, p = 1) {
    return this._part(k, 0, this.segs[k].n, p, false).join();
  }

  _running(p) {
    let r = this._run[p];
    if (!r) {
      const K = this.segs.length;
      const ex = new Array(K + 1);
      const est = new Float64Array(K + 1);
      const nEst = new Int32Array(K + 1);
      ex[0] = R0;
      for (let k = 0; k < K; k++) {
        const part = this._part(k, 0, this.segs[k].n, p, false);
        ex[k + 1] = ex[k].add(part.ex);
        est[k + 1] = est[k] + part.est;
        nEst[k + 1] = nEst[k] + part.nEst;
      }
      r = this._run[p] = { ex, est, nEst };
    }
    return r;
  }

  _between(k0, k1, p) {
    const parts = new Parts();
    if (k1 <= k0) return parts;
    const r = this._running(p);
    parts.ex = r.ex[k1].sub(r.ex[k0]);
    parts.est = r.est[k1] - r.est[k0];
    parts.nEst = r.nEst[k1] - r.nEst[k0];
    return parts;
  }

  _rangeParts(i, j, p, fast) {
    i = Math.max(0, i);
    j = Math.min(this.N, j);
    if (j <= i) return new Parts();
    const [kl, tl] = this.locate(i);
    const [kr, tr] = this.locate(j - 1);
    if (kl === kr) return this._part(kl, tl, tr + 1, p, fast);
    return this._part(kl, tl, this.segs[kl].n, p, fast)
      .addParts(this._between(kl + 1, kr, p))
      .addParts(this._part(kr, 0, tr + 1, p, fast));
  }

  /** sum of value^p over positions i .. j-1, exact: Rat (or a number when an estimate is involved). */
  rangeSumExact(i, j, p = 1) {
    return this._rangeParts(i, j, p, false).join();
  }

  /** sum of value^p over positions i .. j-1 as a JS number (fast path for UI). */
  rangeSum(i, j, p = 1) {
    return this._rangeParts(i, j, p, true).num();
  }

  totalExact(p = 1) {
    return this._between(0, this.segs.length, p).join();
  }

  total(p = 1) {
    return this._between(0, this.segs.length, p).num();
  }

  mean(i = 0, j = this.N) {
    const n = Math.min(this.N, j) - Math.max(0, i);
    return n > 0 ? this.rangeSum(i, j, 1) / n : NaN;
  }

  meanExact(i = 0, j = this.N) {
    const n = Math.min(this.N, j) - Math.max(0, i);
    const s = this.rangeSumExact(i, j, 1);
    return typeof s === 'number' ? s / n : s.div(Rat.int(n));
  }

  /** Population variance, from the power-1 and power-2 sums (exact when both are). */
  varianceExact(i = 0, j = this.N) {
    const n = Math.min(this.N, j) - Math.max(0, i);
    if (n <= 0) return NaN;
    const s1 = this.rangeSumExact(i, j, 1);
    const s2 = this.rangeSumExact(i, j, 2);
    if (typeof s1 === 'number' || typeof s2 === 'number') {
      const m = Number(s1) / n;
      return Number(s2) / n - m * m;
    }
    const N = Rat.int(n);
    const m = s1.div(N);
    return s2.div(N).sub(m.mul(m));
  }

  variance(i = 0, j = this.N) {
    const v = this.varianceExact(i, j);
    return typeof v === 'number' ? v : v.toNumber();
  }

  std(i = 0, j = this.N) {
    return Math.sqrt(Math.max(0, this.variance(i, j)));
  }

  // ------------------------------------------------------------ min / max

  /** [min, max] over positions i .. j-1 as Rats, exceptions included. */
  rangeMinMaxExact(i = 0, j = this.N) {
    i = Math.max(0, i);
    j = Math.min(this.N, j);
    if (j <= i) return [null, null];
    let lo = null;
    let hi = null;
    const take = (v) => {
      if (v === null) return;
      if (lo === null || v.lt(lo)) lo = v;
      if (hi === null || hi.lt(v)) hi = v;
    };
    const [kl, tl] = this.locate(i);
    const [kr, tr] = this.locate(j - 1);
    for (let k = kl; k <= kr; k++) {
      const g = this.segs[k];
      const t0 = k === kl ? tl : 0;
      const t1 = k === kr ? tr + 1 : g.n;
      const e = this.ex[k];
      if (!e.size) {
        const [a, b] = this._segMinMax(k, t0, t1);
        take(a);
        take(b);
        continue;
      }
      const keys = sortedKeys(e);
      let cur = t0;
      for (let q = lowerBound(keys, t0); q < keys.length && keys[q] < t1; q++) {
        const t = keys[q];
        if (t > cur) {
          const [a, b] = g.minMax(cur, t);
          take(a);
          take(b);
        }
        take(e.get(t));
        cur = t + 1;
      }
      if (cur < t1) {
        const [a, b] = g.minMax(cur, t1);
        take(a);
        take(b);
      }
    }
    return [lo, hi];
  }

  _segMinMax(k, t0, t1) {
    const g = this.segs[k];
    if (t0 === 0 && t1 === g.n) {
      if (!this._mm) this._mm = new Map();
      let mm = this._mm.get(k);
      if (!mm) this._mm.set(k, (mm = g.minMax(0, g.n)));
      return mm;
    }
    return g.minMax(t0, t1);
  }

  rangeMinMax(i = 0, j = this.N) {
    const [a, b] = this.rangeMinMaxExact(i, j);
    return [a === null ? NaN : a.toNumber(), b === null ? NaN : b.toNumber()];
  }

  min() {
    return this.rangeMinMax()[0];
  }

  max() {
    return this.rangeMinMax()[1];
  }

  // ------------------------------------------------------------ search and order statistics

  _runs() {
    if (!this._runsCache) {
      const runs = [];
      this.segs.forEach((g) => {
        for (const r of g.sortedRuns()) runs.push(r);
      });
      this._runsCache = runs;
    }
    return this._runsCache;
  }

  /** How many values are <= x (or < x). O(K log n + E); no values are written out. */
  countLE(x, strict = false) {
    const X = toExact(x);
    let c = 0;
    for (const r of this._runs()) c += bisectCount(r.val, r.c, X, strict);
    this.ex.forEach((e, k) => {
      const g = this.segs[k];
      for (const [t, v] of e) {
        const fv = g.value(t);
        const has = strict ? v.lt(X) : v.le(X);
        const had = strict ? fv.lt(X) : fv.le(X);
        c += (has ? 1 : 0) - (had ? 1 : 0);
      }
    });
    return c;
  }

  countLT(x) {
    return this.countLE(x, true);
  }

  /** k-th smallest value (k from 0), exact Rat. Pivot search over sorted runs; never sorts N values. */
  kthSmallestExact(k) {
    if (!(k >= 0 && k < this.N)) throw new RangeError('k out of range');
    const runs = this._runs();
    const win = runs.map((r) => [0, r.c]);
    let lo = null;
    let hi = null;
    const excVals = [];
    for (const e of this.ex) for (const v of e.values()) excVals.push(v);
    for (let iter = 0; iter < 400; iter++) {
      let mass = 0;
      for (const [l, r] of win) mass += r - l;
      if (mass <= 64) break;
      const mids = [];
      win.forEach(([l, r], q) => {
        if (r > l) mids.push([runs[q].val(Math.floor((l + r) / 2)), r - l]);
      });
      mids.sort((x, y) => x[0].cmp(y[0]));
      let acc = 0;
      let pivot = mids[mids.length - 1][0];
      for (const [v, w] of mids) {
        acc += w;
        if (acc >= mass / 2) {
          pivot = v;
          break;
        }
      }
      const le = this.countLE(pivot);
      const lt = this.countLT(pivot);
      if (lt <= k && k < le) return pivot;
      if (le <= k) lo = pivot;
      else hi = pivot;
      runs.forEach((r, q) => {
        win[q][0] = lo !== null ? bisectCount(r.val, r.c, lo, false) : 0;
        win[q][1] = hi !== null ? bisectCount(r.val, r.c, hi, true) : r.c;
      });
    }
    const cands = [];
    win.forEach(([l, r], q) => {
      for (let i = l; i < r; i++) cands.push(runs[q].val(i));
    });
    for (const v of excVals) if ((lo === null || lo.lt(v)) && (hi === null || v.lt(hi))) cands.push(v);
    cands.sort((x, y) => x.cmp(y));
    let prev = null;
    for (const v of cands) {
      if (prev && prev.eq(v)) continue;
      prev = v;
      if (this.countLT(v) <= k && k < this.countLE(v)) return v;
    }
    throw new Error('k-th value not found');
  }

  kthSmallest(k) {
    return this.kthSmallestExact(k).toNumber();
  }

  medianLow() {
    return this.kthSmallest(Math.floor((this.N - 1) / 2));
  }

  /** Median (mean of the two middle values when N is even). */
  median() {
    if (!this.N) return NaN;
    const a = this.kthSmallestExact(Math.floor((this.N - 1) / 2));
    if (this.N % 2) return a.toNumber();
    const b = this.kthSmallestExact(Math.floor(this.N / 2));
    return a.add(b).toNumber() / 2;
  }

  /** Quantile q in [0,1] with linear interpolation between order statistics. */
  quantile(q) {
    if (!this.N) return NaN;
    const pos = Math.min(1, Math.max(0, q)) * (this.N - 1);
    const f = Math.floor(pos);
    const a = this.kthSmallest(f);
    if (pos === f) return a;
    return a + (this.kthSmallest(f + 1) - a) * (pos - f);
  }

  /** First position holding v, or -1. O(K log n + E). */
  indexOf(v) {
    const V = toExact(v);
    for (let k = 0; k < this.segs.length; k++) {
      const e = this.ex[k];
      let best = this.segs[k].indexOf(V, e);
      for (const [t, x] of e) if (x.eq(V) && (best < 0 || t < best)) best = t;
      if (best >= 0) return this.starts[k] + best;
    }
    return -1;
  }

  contains(v) {
    return this.indexOf(v) >= 0;
  }

  // ------------------------------------------------------------ construction

  /**
   * One O(N) scan from raw values to segments + exceptions. Lossless: toList() returns exactly
   * the values given (decimals are read as decimals, so 0.1 stays 1/10).
   *
   * opts.families   which rule families to try (default all)
   * opts.raw        keep unstructured stretches as RAW blocks (default true). With raw: false and
   *                 families ['AP','GP','HP'] the scan follows the Python library's from_values.
   * opts.maxStrayFrac  exceptions allowed per run (book: 1 per 4 values)
   */
  static fromValues(values, opts = {}) {
    const vals = Array.from(values, toExact);
    if (opts.compat === 'python') return pythonScan(vals, opts);
    // Scale decimals to integers first: every family keeps its shape under scaling, and
    // integer arithmetic skips all gcd work.
    let D = 1n;
    for (const v of vals) {
      if (v.d !== 1n) {
        D = lcm(D, v.d);
        if (D > SCALE_LIMIT) break;
      }
    }
    let scaled = vals;
    let intMode = true;
    if (D !== 1n) {
      if (D > SCALE_LIMIT) intMode = false;
      else scaled = vals.map((v) => new Rat((v.n * D) / v.d, 1n));
    }
    if (intMode) for (const v of scaled) if (v.n > SAFE || v.n < -SAFE) intMode = false;
    const { segs, exc } = scan(intMode ? scaled : vals, opts, intMode ? D : null);
    if (intMode && D !== 1n) {
      const inv = Rat.of(1n, D);
      const unscaled = segs.map((g) => unscale(g, D, inv));
      const ex = new Map([...exc].map(([i, v]) => [i, v.mul(inv)]));
      return new MultiOmni(unscaled, ex);
    }
    return new MultiOmni(segs, exc);
  }

  /**
   * Recursive leftover refit (the omni tree): a range that is not one exact progression is split
   * into b parts and each is refit. Returns { multi, depth }; depth <= ceil(log_b(N/2)) + 1.
   */
  static refit(values, b = 2, families = ['AP', 'GP']) {
    if (b < 2) throw new RangeError('b must be >= 2');
    const vals = Array.from(values, toExact);
    const segs = [];
    let depth = 0;
    const fits = (lo, hi) => {
      const n = hi - lo;
      if (n <= 2) return new APSegment(vals[lo], n === 2 ? vals[lo + 1].sub(vals[lo]) : 0, n);
      if (families.includes('AP')) {
        const a = vals[lo];
        const h = vals[lo + 1].sub(a);
        let ok = true;
        for (let t = 0; t < n && ok; t++) ok = vals[lo + t].eq(a.add(h.mulInt(t)));
        if (ok) return new APSegment(a, h, n);
      }
      if (families.includes('GP') && !vals[lo].isZero()) {
        const r = vals[lo + 1].div(vals[lo]);
        let ok = true;
        let cur = vals[lo];
        for (let t = 0; t < n && ok; t++) {
          ok = vals[lo + t].eq(cur);
          cur = cur.mul(r);
        }
        if (ok) return new GPSegment(vals[lo], r, n);
      }
      return null;
    };
    const go = (lo, hi, lvl) => {
      depth = Math.max(depth, lvl);
      const s = fits(lo, hi);
      if (s) {
        segs.push(s);
        return;
      }
      const n = hi - lo;
      const parts = Math.min(b, n);
      const cuts = [];
      for (let q = 0; q <= parts; q++) cuts.push(lo + Math.floor((n * q) / parts));
      for (let q = 0; q < parts; q++) if (cuts[q + 1] > cuts[q]) go(cuts[q], cuts[q + 1], lvl + 1);
    };
    if (vals.length) go(0, vals.length, 1);
    return { multi: new MultiOmni(segs), depth };
  }

  /** Merge neighbouring AP / GP segments that continue one progression (no exceptions). */
  compact() {
    const S = [];
    const E = [];
    this.segs.forEach((g, k) => {
      const e = this.ex[k];
      if (g.n === 0) return;
      const p = S[S.length - 1];
      if (p && !e.size && !E[E.length - 1].size && p.family === g.family && (g.family === 'AP' || g.family === 'GP')) {
        let step = null;
        if (p.n >= 2) step = g.family === 'AP' ? p.h : p.r;
        else if (g.family === 'AP') step = g.a.sub(p.a);
        else if (!p.a.isZero()) step = g.a.div(p.a);
        if (step) {
          const cont = g.family === 'AP' ? new APSegment(p.a, step, p.n + g.n) : new GPSegment(p.a, step, p.n + g.n);
          const gStep = g.family === 'AP' ? g.h : g.r;
          if (cont.value(p.n).eq(g.a) && (g.n === 1 || gStep.eq(step))) {
            S[S.length - 1] = cont;
            return;
          }
        }
      }
      if (p && p.family === 'RAW' && g.family === 'RAW' && !e.size && !E[E.length - 1].size) {
        S[S.length - 1] = new RawSegment([...p.values(), ...g.values()]);
        return;
      }
      S.push(g);
      E.push(e);
    });
    this.segs = S;
    this.ex = E;
    this._reindex();
    this._runsCache = null;
    this._mm = null;
    return this;
  }

  // ------------------------------------------------------------ interchange

  toDict() {
    const exc = {};
    for (const [i, v] of this.exceptions()) exc[String(i)] = v.toJSON();
    return { segments: this.segs.map((g) => g.toDict()), exceptions: exc };
  }

  static fromDict(d) {
    return new MultiOmni(d.segments.map(segmentFromDict), d.exceptions || {});
  }

  /** Numbers stored by the rules (8 bytes each), versus 8 * N for the raw values. */
  storedNumbers() {
    let c = 0;
    for (const g of this.segs) c += g.cost;
    return c + 2 * this.numExceptions;
  }

  nbytesModel() {
    return 8 * this.storedNumbers();
  }

  /** Segment summary for people and AI context: family, position, rule. */
  describeSegments(limit = 50) {
    return this.segs.slice(0, limit).map((g, k) => ({
      start: this.starts[k],
      n: g.n,
      family: g.family,
      rule: g.describe(),
      exceptions: this.ex[k].size,
    }));
  }

  familyCounts() {
    const out = {};
    for (const g of this.segs) out[g.family] = (out[g.family] || 0) + g.n;
    return out;
  }
}

// -------------------------------------------------------------- scan internals

function unscale(g, D, inv) {
  switch (g.family) {
    case 'AP':
      return new APSegment(g.a.mul(inv), g.h.mul(inv), g.n);
    case 'GP':
      return new GPSegment(g.a.mul(inv), g.r, g.n);
    case 'HP':
      return new HPSegment(g.a.mulInt(D), g.h.mulInt(D), g.n);
    case 'POLY':
      return new PolySegment(g.L.map((x) => x.mul(inv)), g.n);
    case 'CYC':
      return new CycSegment(g.P.map((x) => x.mul(inv)), g.n);
    case 'NEST':
      return new NestSegment(unscale(g.inner, D, inv), g.n, g.delta.mul(inv));
    case 'RAW':
      return g; // already built with scale D
    default:
      return g;
  }
}

const ALL = ['AP', 'GP', 'HP', 'POLY', 'CYC'];
const ORDER = { AP: 0, GP: 1, POLY: 2, HP: 3, CYC: 4 };

/**
 * Greedy longest-rule scan. At each position every family proposes its longest run (with
 * strays allowed as exceptions); the run that saves the most stored numbers wins. Positions no
 * rule covers go into RAW blocks.
 */
function scan(vals, opts, scale) {
  const families = opts.families || ALL;
  const allowRaw = opts.raw !== false;
  const frac = opts.maxStrayFrac ?? 0.25;
  const maxPeriod = opts.maxPeriod ?? 16;
  const maxDegree = Math.min(3, opts.maxDegree ?? 3);
  const N = vals.length;
  const segs = [];
  const exc = new Map();
  let raw = [];
  const flush = () => {
    if (!raw.length) return;
    if (scale !== null) segs.push(new RawSegment(raw.map((v) => Number(v.n)), scale));
    else segs.push(new RawSegment(raw));
    raw = [];
  };
  const has = (f) => families.includes(f);
  // Float shadow of the values: a cheap filter that rejects most positions of unstructured data
  // before any exact BigInt check runs. Exact checks still decide every accepted rule.
  const fv = new Float64Array(N);
  for (let q = 0; q < N; q++) fv[q] = vals[q].d === 1n ? Number(vals[q].n) : vals[q].toNumber();
  const near = (x, y) => x === y || Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y), 1e-300);

  // Extend a run from position i using a predictor pred(t) (formula value at offset t, or null
  // when the formula stops), allowing isolated strays that the next values confirm.
  const extend = (i, t, pred, strays) => {
    const ex = new Map();
    while (i + t < N) {
      const p = pred(t);
      if (p === null) break;
      if (vals[i + t].eq(p)) {
        t++;
        continue;
      }
      if (!strays) break;
      const need = Math.min(2, N - (i + t + 1));
      if (need < 1) break;
      let ok = 0;
      for (let c = 1; c <= need; c++) {
        const q = pred(t + c);
        if (q !== null && vals[i + t + c].eq(q)) ok++;
        else break;
      }
      if (ok !== need || ex.size + 1 > frac * (t + 1 + ok)) break;
      ex.set(t, vals[i + t]);
      t += 1 + ok;
    }
    return { len: t, ex };
  };

  const best = (i) => {
    if (i + 1 >= N) return null;
    const cands = [];
    const v0 = vals[i];
    const v1 = vals[i + 1];
    const f0 = fv[i];
    const f1 = fv[i + 1];
    const f2 = i + 2 < N ? fv[i + 2] : NaN;
    const f3 = i + 3 < N ? fv[i + 3] : NaN;
    const apMaybe = near(f2 - f1, f1 - f0) || near(f3, f0 + 3 * (f1 - f0));
    if (has('AP') && apMaybe) {
      const h = v1.sub(v0);
      const r = extend(i, 2, (t) => v0.add(h.mulInt(t)), true);
      cands.push({ family: 'AP', ...r, make: () => new APSegment(v0, h, r.len), cost: 3 });
    }
    if (has('GP') && f0 !== 0 && f1 !== 0 && near(f1 * f1, f0 * f2) && !v0.isZero() && !v1.isZero() && !v1.eq(v0)) {
      const rr = v1.div(v0);
      const pows = [R0.add(v0)];
      const pred = (t) => {
        while (pows.length <= t) pows.push(pows[pows.length - 1].mul(rr));
        return pows[t];
      };
      if (i + 2 < N && vals[i + 2].eq(pred(2))) {
        const r = extend(i, 2, pred, true);
        cands.push({ family: 'GP', ...r, make: () => new GPSegment(v0, rr, r.len), cost: 3 });
      }
    }
    if (has('HP') && f0 !== 0 && f1 !== 0 && near(2 * f0 * f2, f1 * (f0 + f2)) && !v0.isZero() && !v1.isZero() && !v1.eq(v0) && i + 2 < N) {
      const ra = v0.inv();
      const rh = v1.inv().sub(ra);
      const s = ra.sign();
      const pred = (t) => {
        const d = ra.add(rh.mulInt(t));
        return d.sign() === s ? d.inv() : null;
      };
      const p2 = pred(2);
      if (p2 && vals[i + 2].eq(p2)) {
        const r = extend(i, 2, pred, false);
        cands.push({ family: 'HP', ...r, make: () => new HPSegment(ra, rh, r.len), cost: 3 });
      }
    }
    if (has('POLY')) {
      for (let m = 2; m <= maxDegree; m++) {
        if (i + m + 1 >= N) break;
        // (m+1)-th difference must vanish at i
        const zero = m === 2 ? near(fv[i + 3] + 3 * f1, 3 * f2 + f0) : near(fv[i + 4] + 6 * f2 + f0, 4 * fv[i + 3] + 4 * f1);
        if (!zero) continue;
        const L = differenceLadder(vals.slice(i, i + m + 1));
        if (L[m].isZero()) continue;
        const state = L.slice();
        let len = 1;
        while (i + len < N) {
          for (let j = 0; j < m; j++) state[j] = state[j].add(state[j + 1]);
          if (!vals[i + len].eq(state[0])) break;
          len++;
        }
        if (len > m + 1) cands.push({ family: 'POLY', len, ex: new Map(), make: () => new PolySegment(L, len), cost: m + 2 });
      }
    }
    if (has('CYC')) {
      for (let L = 2; L <= maxPeriod && i + 2 * L <= N; L++) {
        if (fv[i + L] !== fv[i] || !vals[i + L].eq(vals[i])) continue;
        let len = L;
        while (i + len < N && vals[i + len].eq(vals[i + len - L])) len++;
        if (len < 2 * L) continue;
        const P = vals.slice(i, i + L);
        if (smallerPeriod(P)) continue;
        cands.push({ family: 'CYC', len, ex: new Map(), make: () => new CycSegment(P, len), cost: L + 1 });
      }
    }
    let pick = null;
    for (const c of cands) {
      c.saving = c.len - c.cost - 2 * c.ex.size;
      if (c.saving <= 0) continue;
      if (!pick || c.saving > pick.saving || (c.saving === pick.saving && ORDER[c.family] < ORDER[pick.family])) pick = c;
    }
    return pick;
  };

  let i = 0;
  while (i < N) {
    const b = best(i);
    if (b) {
      flush();
      segs.push(b.make());
      for (const [t, x] of b.ex) exc.set(i + t, x);
      i += b.len;
    } else if (allowRaw) {
      raw.push(vals[i]);
      i++;
    } else {
      const n = Math.min(2, N - i);
      segs.push(new APSegment(vals[i], n === 2 ? vals[i + 1].sub(vals[i]) : 0, n));
      i += n;
    }
  }
  flush();
  if (opts.nest === false) return { segs, exc };
  // fold repeatedly: NEST of NEST captures blocks of blocks (e.g. 16 rows per region, 4 regions
  // per day, 900 days)
  let folded = segs;
  for (let level = 0; level < 4; level++) {
    const next = fold(folded);
    if (next.length === folded.length) break;
    folded = next;
  }
  return { segs: folded, exc };
}

/**
 * Second-level scan over the segments themselves: consecutive segments that are one rule shifted
 * by a constant (k * delta for the k-th copy) fold into one NEST segment. Exceptions are keyed by
 * global position, so they carry over unchanged.
 */
function fold(segs) {
  const out = [];
  let i = 0;
  while (i < segs.length) {
    const A = segs[i];
    if (A.n >= 2 && (A.family === 'AP' || A.family === 'POLY' || A.family === 'CYC' || A.family === 'NEST') && i + 2 < segs.length) {
      const B = segs[i + 1];
      if (B.n === A.n && B.family === A.family) {
        const c = B.value(0).sub(A.value(0));
        let k = 1;
        let total = A.n;
        while (i + k < segs.length) {
          const C = segs[i + k];
          if (!(C.n === A.n || (C.n < A.n && C.n > 0))) break;
          if (!isShiftOf(A, C, c.mulInt(k))) break;
          total += C.n;
          k++;
          if (C.n < A.n) break;
        }
        if (k >= 3 && k * A.cost > A.cost + 2) {
          out.push(new NestSegment(A, total, c));
          i += k;
          continue;
        }
      }
    }
    out.push(A);
    i++;
  }
  return out;
}

function smallerPeriod(P) {
  const L = P.length;
  for (let d = 1; d < L; d++) {
    if (L % d) continue;
    let ok = true;
    for (let t = d; t < L && ok; t++) ok = P[t].eq(P[t - d]);
    if (ok) return true;
  }
  return false;
}

/** Port of the Python library's MultiOmni.from_values (AP, GP, HP; no RAW blocks). */
function pythonScan(vals, opts) {
  const families = opts.families || ['AP', 'GP', 'HP'];
  const frac = opts.maxStrayFrac ?? 0.25;
  const segs = [];
  const exc = new Map();
  const N = vals.length;
  let i = 0;
  while (i < N) {
    if (i + 1 >= N) {
      segs.push(new APSegment(vals[i], 0, 1));
      break;
    }
    let best = null;
    if (families.includes('AP')) {
      const a = vals[i];
      const h = vals[i + 1].sub(a);
      let t = 2;
      const ex = new Map();
      while (i + t < N) {
        if (vals[i + t].eq(a.add(h.mulInt(t)))) {
          t++;
          continue;
        }
        if (i + t + 1 < N && vals[i + t + 1].eq(a.add(h.mulInt(t + 1))) && ex.size + 1 <= frac * t) {
          ex.set(t, vals[i + t]);
          t += 2;
          continue;
        }
        break;
      }
      best = { seg: () => new APSegment(a, h, t), n: t, ex };
    }
    if (families.includes('GP') && !vals[i].isZero() && !vals[i + 1].isZero()) {
      const r = vals[i + 1].div(vals[i]);
      let u = 2;
      let cur = vals[i + 1];
      while (i + u < N && cur.mul(r).eq(vals[i + u])) {
        cur = cur.mul(r);
        u++;
      }
      if (!best || u > best.n) best = { seg: () => new GPSegment(vals[i], r, u), n: u, ex: new Map() };
    }
    if (families.includes('HP') && !vals[i].isZero() && !vals[i + 1].isZero()) {
      const ra = vals[i].inv();
      const rh = vals[i + 1].inv().sub(ra);
      let u = ra.add(rh).sign() === ra.sign() ? 2 : 0;
      while (u && i + u < N && !vals[i + u].isZero() && ra.add(rh.mulInt(u)).sign() === ra.sign() && vals[i + u].inv().eq(ra.add(rh.mulInt(u)))) u++;
      if (u > 2 && (!best || u > best.n)) best = { seg: () => new HPSegment(ra, rh, u), n: u, ex: new Map() };
    }
    if (!best) best = { seg: () => new APSegment(vals[i], vals[i + 1].sub(vals[i]), 2), n: 2, ex: new Map() };
    segs.push(best.seg());
    for (const [t, x] of best.ex) exc.set(i + t, x);
    i += best.n;
  }
  return new MultiOmni(segs, exc);
}

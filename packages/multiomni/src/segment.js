/**
 * OmniSegment: one run of values stored as a rule instead of a list.
 *
 *   AP    a, a+h, a+2h, ...                 (a, h, n)
 *   GP    a, a r, a r^2, ...                (a, r, n)
 *   HP    1/a, 1/(a+h), 1/(a+2h), ...       (a, h, n)  reciprocal AP, like the Python library
 *   POLY  difference ladder [v0, D1, .., Dm] (degree <= 3: squares, triangular numbers, cubes)
 *   CYC   a repeating pattern P of length L (weekly cycles, repeated labels)
 *   RAW   literal values: the honest fallback for data with no rule (K ~ N, nothing to compress)
 *
 * Every segment answers value(t), powerSum(t0, t1, p), min/max, count and search in a few
 * closed-form steps (M, depending on p and the family, never on n), except RAW, which is O(len).
 */
import { Rat, R0, R1, toExact } from './rational.js';
import {
  apPowerSum,
  gpPowerSum,
  hpSumExact,
  hpSum,
  differenceLadder,
  ladderSum,
  ladderValue,
} from './formulas.js';
import { powerSums } from './powsum.js';

export const FAMILIES = ['AP', 'GP', 'HP', 'POLY', 'CYC', 'NEST', 'RAW'];
export const HP_EXACT_LIMIT = 2048;
const RAW_BLOCK = 256;

const big = (n) => BigInt(n);

/** sum_{t=t0}^{t1-1} t^j for j = 0..p, as BigInt. */
function rangePowerSums(t0, t1, p) {
  const a = powerSums(big(t1), p);
  const b = powerSums(big(t0), p);
  return a.map((x, j) => x - b[j]);
}

/** Bisection: count of i in [0, c) with val(i) <= x (or < x when strict); val non-decreasing. */
export function bisectCount(val, c, x, strict) {
  let lo = 0;
  let hi = c;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const k = val(mid).cmp(x);
    if (strict ? k < 0 : k <= 0) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

class Base {
  get exact() {
    return true;
  }

  /** Numbers stored by the rule (the memory model counts 8 bytes each). */
  get cost() {
    return 3;
  }

  values() {
    const out = [];
    for (let t = 0; t < this.n; t++) out.push(this.value(t));
    return out;
  }

  /** Fast float sum, used for charts and other display paths. */
  powerSumNum(t0, t1, p = 1) {
    const s = this.powerSum(t0, t1, p);
    return typeof s === 'number' ? s : s.toNumber();
  }

  total(p = 1) {
    return this.powerSum(0, this.n, p);
  }

  /** Monotone pieces as sorted runs: [{ val(i) -> Rat non-decreasing, c, pos(i) -> local t }]. */
  sortedRuns() {
    return this.monotonePieces().map(([p0, p1]) => {
      const c = p1 - p0 + 1;
      const up = this.value(p0).le(this.value(p1));
      return up
        ? { val: (i) => this.value(p0 + i), pos: (i) => p0 + i, c }
        : { val: (i) => this.value(p1 - i), pos: (i) => p1 - i, c };
    });
  }

  monotonePieces() {
    return this.n ? [[0, this.n - 1]] : [];
  }

  /** First local position holding v that is not overwritten by an exception, or -1. */
  indexOf(v, ex) {
    const V = toExact(v);
    let best = -1;
    for (const run of this.sortedRuns()) {
      let i = bisectCount(run.val, run.c, V, true);
      for (let guard = 0; i < run.c && run.val(i).eq(V) && guard < 64; i++, guard++) {
        const t = run.pos(i);
        if (!(ex && ex.has(t)) && (best < 0 || t < best)) best = t;
      }
    }
    return best;
  }

  /** [min, max] over local positions t0..t1-1 of the formula values. */
  minMax(t0, t1) {
    let lo = null;
    let hi = null;
    const take = (t) => {
      const v = this.value(t);
      if (lo === null || v.lt(lo)) lo = v;
      if (hi === null || hi.lt(v)) hi = v;
    };
    for (const [p0, p1] of this.monotonePieces()) {
      const a = Math.max(p0, t0);
      const b = Math.min(p1, t1 - 1);
      if (a > b) continue;
      take(a);
      take(b);
    }
    return [lo, hi];
  }

  /** sum_{t=t0}^{t1-1} t * value(t), local t (used for trends and regression). */
  weightedSum(t0, t1) {
    let acc = R0;
    for (let t = t0; t < t1; t++) acc = acc.add(this.value(t).mulInt(t));
    return acc;
  }

  weightedSumNum(t0, t1) {
    const s = this.weightedSum(t0, t1);
    return typeof s === 'number' ? s : s.toNumber();
  }

  /** Values t0..t1-1 as JS numbers (for virtual windows). */
  window(t0, t1) {
    const out = new Array(Math.max(0, t1 - t0));
    for (let t = t0; t < t1; t++) out[t - t0] = this.value(t).toNumber();
    return out;
  }
}

// ---------------------------------------------------------------- AP

export class APSegment extends Base {
  constructor(a, h, n) {
    super();
    this.family = 'AP';
    this.a = toExact(a);
    this.h = toExact(h);
    this.n = n;
  }

  value(t) {
    return this.a.add(this.h.mulInt(t));
  }

  powerSum(t0, t1, p = 1) {
    if (t1 <= t0) return R0;
    return apPowerSum(this.value(t0), this.h, t1 - t0, p);
  }

  slice(t0, t1) {
    return new APSegment(this.value(t0), this.h, t1 - t0);
  }

  indexOf(v, ex) {
    const V = toExact(v);
    if (this.h.isZero()) {
      if (!V.eq(this.a)) return -1;
      for (let t = 0; t < this.n; t++) if (!(ex && ex.has(t))) return t;
      return -1;
    }
    const q = V.sub(this.a).div(this.h);
    if (!q.isInt || q.n < 0n || q.n >= big(this.n)) return -1;
    const t = Number(q.n);
    return ex && ex.has(t) ? -1 : t;
  }

  weightedSum(t0, t1) {
    if (t1 <= t0) return R0;
    const S = rangePowerSums(t0, t1, 2);
    return this.a.mulInt(S[1]).add(this.h.mulInt(S[2]));
  }

  describe() {
    const h = this.h.sign() >= 0 ? `+${this.h}` : `${this.h}`;
    return this.h.isZero() ? `const ${this.a} x${this.n}` : `AP ${this.a}, ${h} x${this.n}`;
  }

  toDict() {
    return { family: 'AP', a: this.a.toJSON(), h: this.h.toJSON(), n: this.n };
  }
}

// ---------------------------------------------------------------- GP

export class GPSegment extends Base {
  constructor(a, r, n) {
    super();
    this.family = 'GP';
    this.a = toExact(a);
    this.r = toExact(r);
    this.n = n;
  }

  value(t) {
    return this.a.mul(this.r.pow(t));
  }

  powerSum(t0, t1, p = 1) {
    if (t1 <= t0) return R0;
    return gpPowerSum(this.value(t0), this.r, t1 - t0, p);
  }

  slice(t0, t1) {
    return new GPSegment(this.value(t0), this.r, t1 - t0);
  }

  monotonePieces() {
    // r < 0 alternates sign: handled in sortedRuns/minMax via even and odd sub-sequences.
    return this.n ? [[0, this.n - 1]] : [];
  }

  sortedRuns() {
    if (this.r.sign() >= 0 || this.n < 2) return super.sortedRuns();
    const runs = [];
    for (const off of [0, 1]) {
      const c = Math.floor((this.n - off + 1) / 2);
      if (c <= 0) continue;
      const first = this.value(off);
      const last = this.value(off + 2 * (c - 1));
      const up = first.le(last);
      runs.push(
        up
          ? { val: (i) => this.value(off + 2 * i), pos: (i) => off + 2 * i, c }
          : { val: (i) => this.value(off + 2 * (c - 1 - i)), pos: (i) => off + 2 * (c - 1 - i), c },
      );
    }
    return runs;
  }

  minMax(t0, t1) {
    if (this.r.sign() >= 0) return super.minMax(t0, t1);
    const cand = [t0, t0 + 1, t1 - 2, t1 - 1].filter((t) => t >= t0 && t < t1);
    let lo = null;
    let hi = null;
    for (const t of cand) {
      const v = this.value(t);
      if (lo === null || v.lt(lo)) lo = v;
      if (hi === null || hi.lt(v)) hi = v;
    }
    return [lo, hi];
  }

  indexOf(v, ex) {
    const V = toExact(v);
    if (V.isZero()) return -1;
    if (this.r.abs().eq(R1)) {
      for (let t = 0; t < this.n; t++) if (this.value(t).eq(V) && !(ex && ex.has(t))) return t;
      return -1;
    }
    const guess = Math.round((V.log2Abs() - this.a.log2Abs()) / this.r.log2Abs());
    for (let t = Math.max(0, guess - 2); t <= guess + 2 && t < this.n; t++) {
      if (this.value(t).eq(V)) return ex && ex.has(t) ? -1 : t;
    }
    return -1;
  }

  weightedSum(t0, t1) {
    if (t1 <= t0) return R0;
    const r = this.r;
    if (r.eq(R1)) {
      const S = rangePowerSums(t0, t1, 1);
      return this.a.mulInt(S[1]);
    }
    // f(T) = sum_{t<T} t r^t = r (1 - T r^(T-1) + (T-1) r^T) / (1 - r)^2
    const f = (T) => {
      if (T <= 1) return R0;
      const rT1 = r.pow(T - 1);
      const num = R1.sub(rT1.mulInt(T)).add(rT1.mul(r).mulInt(T - 1));
      return r.mul(num).div(R1.sub(r).pow(2));
    };
    return this.a.mul(f(t1).sub(f(t0)));
  }

  describe() {
    return `GP ${this.a}, x${this.r} x${this.n}`;
  }

  toDict() {
    return { family: 'GP', a: this.a.toJSON(), r: this.r.toJSON(), n: this.n };
  }
}

// ---------------------------------------------------------------- HP

export class HPSegment extends Base {
  /** Values 1/(a + h t): a and h are the reciprocal AP, exactly as the Python library stores them. */
  constructor(a, h, n) {
    super();
    this.family = 'HP';
    this.a = toExact(a);
    this.h = toExact(h);
    this.n = n;
  }

  get exact() {
    return this.n <= HP_EXACT_LIMIT;
  }

  den(t) {
    return this.a.add(this.h.mulInt(t));
  }

  value(t) {
    return this.den(t).inv();
  }

  powerSum(t0, t1, p = 1) {
    if (t1 <= t0) return R0;
    if (t1 - t0 <= HP_EXACT_LIMIT || this.h.isZero()) {
      if (this.h.isZero()) return this.value(0).pow(p).mulInt(t1 - t0);
      return hpSumExact(this.den(t0), this.h, t1 - t0, p);
    }
    return hpSum(this.den(t0), this.h, t1 - t0, p); // estimate (number)
  }

  powerSumNum(t0, t1, p = 1) {
    if (t1 <= t0) return 0;
    if (t1 - t0 <= 64 || this.h.isZero()) return super.powerSumNum(t0, t1, p);
    return hpSum(this.den(t0), this.h, t1 - t0, p);
  }

  slice(t0, t1) {
    return new HPSegment(this.den(t0), this.h, t1 - t0);
  }

  indexOf(v, ex) {
    const V = toExact(v);
    if (V.isZero()) return -1;
    const w = V.inv();
    if (this.h.isZero()) {
      if (!w.eq(this.a)) return -1;
      for (let t = 0; t < this.n; t++) if (!(ex && ex.has(t))) return t;
      return -1;
    }
    const q = w.sub(this.a).div(this.h);
    if (!q.isInt || q.n < 0n || q.n >= big(this.n)) return -1;
    const t = Number(q.n);
    return ex && ex.has(t) ? -1 : t;
  }

  weightedSum(t0, t1) {
    // t/(a+ht) = (1/h) (1 - a/(a+ht))
    if (t1 <= t0) return R0;
    if (this.h.isZero()) return this.value(0).mulInt(rangePowerSums(t0, t1, 1)[1]);
    const s = this.powerSum(t0, t1, 1);
    if (typeof s === 'number') {
      return ((t1 - t0) - this.a.toNumber() * s) / this.h.toNumber();
    }
    return Rat.int(t1 - t0).sub(this.a.mul(s)).div(this.h);
  }

  describe() {
    return `HP 1/(${this.a} + ${this.h}t) x${this.n}`;
  }

  toDict() {
    return { family: 'HP', a: this.a.toJSON(), h: this.h.toJSON(), n: this.n };
  }
}

// ---------------------------------------------------------------- POLY (difference ladder)

export class PolySegment extends Base {
  constructor(ladder, n) {
    super();
    this.family = 'POLY';
    this.L = ladder.map(toExact);
    this.n = n;
    this._pieces = null;
  }

  get degree() {
    return this.L.length - 1;
  }

  get cost() {
    return this.L.length + 1;
  }

  value(t) {
    return ladderValue(this.L, t);
  }

  powerSum(t0, t1, p = 1) {
    const N = t1 - t0;
    if (N <= 0) return R0;
    const D = this.degree * p;
    if (N <= D + 1) {
      let acc = R0;
      for (let t = t0; t < t1; t++) acc = acc.add(this.value(t).pow(p));
      return acc;
    }
    const w = [];
    for (let s = 0; s <= D; s++) w.push(this.value(t0 + s).pow(p));
    return ladderSum(differenceLadder(w), N);
  }

  slice(t0, t1) {
    const k = Math.min(this.L.length, t1 - t0);
    const vals = [];
    for (let s = 0; s < k; s++) vals.push(this.value(t0 + s));
    return new PolySegment(differenceLadder(vals), t1 - t0);
  }

  weightedSum(t0, t1) {
    const N = t1 - t0;
    if (N <= 0) return R0;
    const D = this.degree + 1;
    const w = [];
    for (let s = 0; s <= D && s < N; s++) w.push(this.value(t0 + s).mulInt(t0 + s));
    return ladderSum(differenceLadder(w), N);
  }

  /** Monotone pieces from the sign of the first difference (degree <= 2 polynomial in t). */
  monotonePieces() {
    if (this._pieces) return this._pieces;
    const n = this.n;
    const m = this.degree;
    if (n <= 2 || m <= 1) return (this._pieces = n ? [[0, n - 1]] : []);
    const D1 = this.L.slice(1);
    const step = (t) => ladderValue(D1, t).sign();
    const last = n - 2; // steps are 0..n-2
    const roots = [];
    const c1 = D1[0].toNumber();
    const c2 = D1[1] ? D1[1].toNumber() : 0;
    const c3 = D1[2] ? D1[2].toNumber() : 0;
    // D1(t) = c1 + c2 t + c3 t(t-1)/2
    const A = c3 / 2;
    const B = c2 - c3 / 2;
    if (A === 0) {
      if (B !== 0) roots.push(-c1 / B);
    } else {
      const disc = B * B - 4 * A * c1;
      if (disc >= 0) {
        const s = Math.sqrt(disc);
        roots.push((-B - s) / (2 * A), (-B + s) / (2 * A));
      }
    }
    const cand = new Set([0, last]);
    for (const r of roots) {
      if (!Number.isFinite(r)) continue;
      const f = Math.floor(r);
      for (let t = f - 1; t <= f + 2; t++) if (t >= 0 && t <= last) cand.add(t);
    }
    const cs = [...cand].sort((x, y) => x - y);
    // groups of steps with one sign: each candidate alone, and the open gaps between candidates.
    const groups = [];
    for (let i = 0; i < cs.length; i++) {
      groups.push([cs[i], cs[i], step(cs[i])]);
      if (i + 1 < cs.length && cs[i + 1] - cs[i] > 1) {
        const lo = cs[i] + 1;
        const hi = cs[i + 1] - 1;
        groups.push([lo, hi, step(Math.floor((lo + hi) / 2))]);
      }
    }
    const pieces = [];
    let start = 0;
    let dir = 0;
    for (const [lo, hi, g] of groups) {
      if (g === 0 || dir === 0 || g === dir) {
        if (g !== 0) dir = g;
        continue;
      }
      // the step at `lo` breaks the direction: piece ends at position lo
      pieces.push([start, lo]);
      start = lo + 1;
      dir = lo + 1 <= hi ? g : 0;
    }
    pieces.push([start, n - 1]);
    return (this._pieces = pieces.filter(([a, b]) => a <= b));
  }

  describe() {
    const names = ['const', 'AP', 'quadratic', 'cubic'];
    return `${names[this.degree] || 'poly'} ladder [${this.L.join(', ')}] x${this.n}`;
  }

  toDict() {
    return { family: 'POLY', ladder: this.L.map((x) => x.toJSON()), n: this.n };
  }
}

// ---------------------------------------------------------------- CYC (repeating pattern)

export class CycSegment extends Base {
  constructor(pattern, n) {
    super();
    this.family = 'CYC';
    this.P = pattern.map(toExact);
    this.n = n;
  }

  get L() {
    return this.P.length;
  }

  get cost() {
    return this.P.length + 1;
  }

  value(t) {
    return this.P[t % this.P.length];
  }

  /** How many t in [t0, t1) have t mod L = j. */
  occ(j, t0, t1) {
    const L = this.P.length;
    const cnt = (T) => (T > j ? Math.floor((T - j + L - 1) / L) : 0);
    return cnt(t1) - cnt(t0);
  }

  powerSum(t0, t1, p = 1) {
    if (t1 <= t0) return R0;
    let acc = R0;
    for (let j = 0; j < this.P.length; j++) {
      const c = this.occ(j, t0, t1);
      if (c) acc = acc.add(this.P[j].pow(p).mulInt(c));
    }
    return acc;
  }

  slice(t0, t1) {
    const L = this.P.length;
    const P = [];
    for (let k = 0; k < L; k++) P.push(this.P[(t0 + k) % L]);
    return new CycSegment(P, t1 - t0);
  }

  monotonePieces() {
    // Not monotone; sortedRuns and minMax are overridden.
    return [];
  }

  sortedRuns() {
    return this.P.map((v, j) => ({ val: () => v, pos: () => j, c: this.occ(j, 0, this.n) })).filter((r) => r.c > 0);
  }

  minMax(t0, t1) {
    let lo = null;
    let hi = null;
    const L = this.P.length;
    const end = Math.min(t1, t0 + L);
    for (let t = t0; t < end; t++) {
      const v = this.value(t);
      if (lo === null || v.lt(lo)) lo = v;
      if (hi === null || hi.lt(v)) hi = v;
    }
    return [lo, hi];
  }

  indexOf(v, ex) {
    const V = toExact(v);
    const L = this.P.length;
    let best = -1;
    for (let j = 0; j < L; j++) {
      if (!this.P[j].eq(V)) continue;
      for (let t = j; t < this.n; t += L) {
        if (ex && ex.has(t)) continue;
        if (best < 0 || t < best) best = t;
        break;
      }
    }
    return best;
  }

  weightedSum(t0, t1) {
    if (t1 <= t0) return R0;
    const L = this.P.length;
    let acc = R0;
    for (let j = 0; j < L; j++) {
      const c = this.occ(j, t0, t1);
      if (!c) continue;
      const first = t0 + ((j - (t0 % L) + L) % L);
      // positions first, first+L, ..., c of them
      const s = BigInt(c) * BigInt(first) + (BigInt(L) * BigInt(c) * BigInt(c - 1)) / 2n;
      acc = acc.add(this.P[j].mulInt(s));
    }
    return acc;
  }

  describe() {
    return `cycle [${this.P.join(', ')}] x${this.n}`;
  }

  toDict() {
    return { family: 'CYC', pattern: this.P.map((x) => x.toJSON()), n: this.n };
  }
}

// ---------------------------------------------------------------- RAW (literal fallback)

export class RawSegment extends Base {
  /**
   * @param {Array<number>|Float64Array|Array<Rat>} vals  scaled safe integers, or Rats
   * @param {bigint} [scale]  when vals are integers, value = vals[t] / scale
   */
  constructor(vals, scale = null) {
    super();
    this.family = 'RAW';
    if (scale === null && vals.length && !(vals[0] instanceof Rat)) {
      // plain JS numbers or strings: read exactly
      const rats = Array.from(vals, toExact);
      this.rats = rats;
      this.ints = null;
    } else if (scale === null) {
      this.rats = vals;
      this.ints = null;
    } else {
      this.ints = vals;
      this.scale = scale;
      this.rats = null;
      this._fscale = Number(scale);
    }
    this.n = vals.length;
    this._prefix = {};
    this._sorted = null;
    this._blocks = null;
  }

  get cost() {
    return this.n + 1;
  }

  value(t) {
    if (this.ints) return Rat.of(BigInt(this.ints[t]), this.scale);
    return this.rats[t];
  }

  num(t) {
    return this.ints ? this.ints[t] / this._fscale : this.rats[t].toNumber();
  }

  powerSum(t0, t1, p = 1) {
    if (t1 <= t0) return R0;
    if (this.ints) {
      let acc = 0n;
      const P = BigInt(p);
      for (let t = t0; t < t1; t++) acc += BigInt(this.ints[t]) ** P;
      return Rat.of(acc, this.scale ** P);
    }
    let acc = R0;
    for (let t = t0; t < t1; t++) acc = acc.add(this.rats[t].pow(p));
    return acc;
  }

  powerSumNum(t0, t1, p = 1) {
    if (t1 <= t0) return 0;
    if (t1 - t0 < 64) {
      let s = 0;
      for (let t = t0; t < t1; t++) s += this.num(t) ** p;
      return s;
    }
    let pre = this._prefix[p];
    if (!pre) {
      pre = new Float64Array(this.n + 1);
      for (let t = 0; t < this.n; t++) pre[t + 1] = pre[t] + this.num(t) ** p;
      this._prefix[p] = pre;
    }
    return pre[t1] - pre[t0];
  }

  slice(t0, t1) {
    if (this.ints) return new RawSegment(this.ints.slice(t0, t1), this.scale);
    return new RawSegment(this.rats.slice(t0, t1));
  }

  sortedRuns() {
    if (!this.n) return [];
    if (this.ints) {
      if (!this._sortedVals) this._sortedVals = Float64Array.from(this.ints).sort();
      const sv = this._sortedVals;
      return [{ val: (i) => Rat.of(BigInt(sv[i]), this.scale), pos: (i) => this._posOfRank(i), c: this.n }];
    }
    const s = this._rankIndex();
    return [{ val: (i) => this.rats[s[i]], pos: (i) => s[i], c: this.n }];
  }

  _rankIndex() {
    if (!this._sorted) {
      const idx = Array.from({ length: this.n }, (_, i) => i);
      if (this.ints) idx.sort((x, y) => this.ints[x] - this.ints[y] || x - y);
      else idx.sort((x, y) => this.rats[x].cmp(this.rats[y]) || x - y);
      this._sorted = idx;
    }
    return this._sorted;
  }

  _posOfRank(i) {
    return this._rankIndex()[i];
  }

  indexOf(v, ex) {
    const V = toExact(v);
    for (let t = 0; t < this.n; t++) if (!(ex && ex.has(t)) && this.value(t).eq(V)) return t;
    return -1;
  }

  minMax(t0, t1) {
    if (!this._blocks && this.n > 4 * RAW_BLOCK) {
      const nb = Math.ceil(this.n / RAW_BLOCK);
      this._blocks = { lo: new Int32Array(nb), hi: new Int32Array(nb) };
      for (let b = 0; b < nb; b++) {
        let lo = b * RAW_BLOCK;
        let hi = lo;
        const end = Math.min(this.n, lo + RAW_BLOCK);
        for (let t = lo + 1; t < end; t++) {
          if (this.cmpAt(t, lo) < 0) lo = t;
          if (this.cmpAt(t, hi) > 0) hi = t;
        }
        this._blocks.lo[b] = lo;
        this._blocks.hi[b] = hi;
      }
    }
    let lo = -1;
    let hi = -1;
    const take = (t) => {
      if (lo < 0 || this.cmpAt(t, lo) < 0) lo = t;
      if (hi < 0 || this.cmpAt(t, hi) > 0) hi = t;
    };
    let t = t0;
    if (this._blocks) {
      while (t < t1 && t % RAW_BLOCK) take(t++);
      while (t + RAW_BLOCK <= t1) {
        const b = t / RAW_BLOCK;
        take(this._blocks.lo[b]);
        take(this._blocks.hi[b]);
        t += RAW_BLOCK;
      }
    }
    while (t < t1) take(t++);
    return lo < 0 ? [null, null] : [this.value(lo), this.value(hi)];
  }

  cmpAt(x, y) {
    if (this.ints) return this.ints[x] - this.ints[y];
    return this.rats[x].cmp(this.rats[y]);
  }

  weightedSum(t0, t1) {
    if (this.ints) {
      let acc = 0n;
      for (let t = t0; t < t1; t++) acc += BigInt(this.ints[t]) * BigInt(t);
      return Rat.of(acc, this.scale);
    }
    return super.weightedSum(t0, t1);
  }

  weightedSumNum(t0, t1) {
    let s = 0;
    for (let t = t0; t < t1; t++) s += t * this.num(t);
    return s;
  }

  window(t0, t1) {
    const out = new Array(Math.max(0, t1 - t0));
    for (let t = t0; t < t1; t++) out[t - t0] = this.num(t);
    return out;
  }

  describe() {
    return `raw x${this.n}`;
  }

  toDict() {
    return { family: 'RAW', values: Array.from({ length: this.n }, (_, t) => this.value(t).toJSON()) };
  }
}

// ---------------------------------------------------------------- construction

/** Python-compatible constructor: OmniSegment('AP', 3, 2, 8). */
export function OmniSegment(family, a, b, n) {
  switch (String(family).toUpperCase()) {
    case 'AP':
      return new APSegment(a, b, n);
    case 'GP':
      return new GPSegment(a, b, n);
    case 'HP':
      return new HPSegment(a, b, n);
    case 'POLY':
      return new PolySegment(a, b);
    case 'CYC':
      return new CycSegment(a, b);
    case 'RAW':
      return new RawSegment(a);
    default:
      throw new RangeError(`unknown family ${family}`);
  }
}

export function segmentFromDict(d) {
  const f = String(d.family || d.f).toUpperCase();
  const n = d.n ?? d.length;
  switch (f) {
    case 'AP':
      return new APSegment(d.a, d.h ?? 0, n);
    case 'GP':
      return new GPSegment(d.a, d.r ?? d.h, n);
    case 'HP':
      return new HPSegment(d.a, d.h, n);
    case 'POLY':
      return new PolySegment(d.ladder, n);
    case 'CYC':
      return new CycSegment(d.pattern, n);
    case 'RAW':
      return new RawSegment(d.values.map(toExact));
    case 'NEST':
      return new NestSegment(segmentFromDict(d.inner), n, d.delta ?? 0);
    default:
      throw new RangeError(`unknown family ${f}`);
  }
}

export function isSegment(x) {
  return x instanceof Base;
}

// ---------------------------------------------------------------- NEST (omni of omni)

/**
 * A rule repeated with a shift: value(t) = inner(t mod m) + floor(t / m) * delta, t < n.
 * Staircases (each day repeated per region), sawtooth resets and shifted copies of any rule fold
 * into one segment. Sums stay closed form: per block, (g + k delta)^p expands binomially, and the
 * blocks add up with power sums of k.
 */
export class NestSegment extends Base {
  constructor(inner, n, delta) {
    super();
    this.family = 'NEST';
    this.inner = inner;
    this.m = inner.n;
    this.n = n;
    this.delta = toExact(delta);
    this._G = {};
  }

  get exact() {
    return this.inner.exact;
  }

  get cost() {
    return this.inner.cost + 2;
  }

  get reps() {
    return Math.ceil(this.n / this.m);
  }

  value(t) {
    const k = Math.floor(t / this.m);
    return this.inner.value(t - k * this.m).add(this.delta.mulInt(k));
  }

  _innerTotal(q) {
    if (!(q in this._G)) this._G[q] = q === 0 ? Rat.int(this.m) : this.inner.powerSum(0, this.m, q);
    return this._G[q];
  }

  /** Split [t0, t1) into [k, s0, s1] partial blocks and a full block range [k0, k1). */
  _split(t0, t1) {
    const m = this.m;
    const parts = [];
    let k0 = Math.floor(t0 / m);
    let k1 = Math.floor(t1 / m);
    if (k0 === k1) {
      parts.push([k0, t0 - k0 * m, t1 - k0 * m]);
      return { parts, full: [0, 0] };
    }
    if (t0 > k0 * m) {
      parts.push([k0, t0 - k0 * m, m]);
      k0 += 1;
    }
    if (t1 > k1 * m) parts.push([k1, 0, t1 - k1 * m]);
    return { parts, full: [k0, k1] };
  }

  _add(acc, v) {
    if (typeof acc === 'number' || typeof v === 'number') return Number(typeof acc === 'number' ? acc : acc.toNumber()) + Number(typeof v === 'number' ? v : v.toNumber());
    return acc.add(v);
  }

  _scale(v, r) {
    return typeof v === 'number' ? v * r.toNumber() : v.mul(r);
  }

  powerSum(t0, t1, p = 1) {
    if (t1 <= t0) return R0;
    const { parts, full } = this._split(t0, t1);
    let acc = R0;
    for (const [k, s0, s1] of parts) {
      const kd = this.delta.mulInt(k);
      for (let j = 0; j <= p; j++) {
        const inner = j === p ? Rat.int(s1 - s0) : this.inner.powerSum(s0, s1, p - j);
        acc = this._add(acc, this._scale(inner, kd.pow(j).mulInt(smallBinomial(p, j))));
      }
    }
    const [k0, k1] = full;
    if (k1 > k0) {
      const K = rangePowerSums(k0, k1, p);
      for (let j = 0; j <= p; j++) {
        if (j > 0 && this.delta.isZero()) break;
        const coef = this.delta.pow(j).mulInt(smallBinomial(p, j) * K[j]);
        acc = this._add(acc, this._scale(this._innerTotal(p - j), coef));
      }
    }
    return acc;
  }

  weightedSum(t0, t1) {
    if (t1 <= t0) return R0;
    const m = this.m;
    const d = this.delta;
    const { parts, full } = this._split(t0, t1);
    let acc = R0;
    for (const [k, s0, s1] of parts) {
      // sum_s (k m + s)(g(s) + k d)
      const g1 = this.inner.powerSum(s0, s1, 1);
      const w = this.inner.weightedSum(s0, s1);
      const ss = rangePowerSums(s0, s1, 1)[1];
      acc = this._add(acc, this._scale(g1, Rat.int(k * m)));
      acc = this._add(acc, w);
      acc = this._add(acc, d.mulInt(k).mul(Rat.int(BigInt(k * m) * BigInt(s1 - s0) + ss)));
    }
    const [k0, k1] = full;
    if (k1 > k0) {
      const K = rangePowerSums(k0, k1, 2);
      const G1 = this._innerTotal(1);
      const W = this.inner.weightedSum(0, m);
      const S1 = BigInt(m) * BigInt(m - 1) / 2n;
      acc = this._add(acc, this._scale(G1, Rat.int(BigInt(m) * K[1])));
      acc = this._add(acc, this._scale(W, Rat.int(K[0])));
      acc = this._add(acc, d.mulInt(BigInt(m) * BigInt(m) * K[2] + S1 * K[1]));
    }
    return acc;
  }

  slice(t0, t1) {
    const k = Math.floor(t0 / this.m);
    const s = t0 - k * this.m;
    if (s === 0) {
      const inner = this.inner.slice(0, this.m);
      const shifted = shiftSegment(inner, this.delta.mulInt(k));
      return new NestSegment(shifted, t1 - t0, this.delta);
    }
    // not block aligned: materialize (rare: inserts in the middle of a block)
    const vals = [];
    for (let t = t0; t < t1; t++) vals.push(this.value(t));
    return new RawSegment(vals);
  }

  sortedRuns() {
    if (this._runs) return this._runs;
    const reps = this.reps;
    const m = this.m;
    const last = this.n - (reps - 1) * m; // length of the final (maybe partial) block
    const innerRuns = this.inner.sortedRuns();
    // Whole nest monotone (staircases, rising saw blocks that never overlap): one run.
    if (innerRuns.length === 1 && this.inner.family !== 'CYC' && this.inner.family !== 'RAW') {
      const g0 = this.inner.value(0);
      const gl = this.inner.value(m - 1);
      const ds = this.delta.sign();
      const up = g0.le(gl) && ds >= 0 && gl.le(g0.add(this.delta));
      const down = gl.le(g0) && ds <= 0 && g0.add(this.delta).le(gl);
      if (up && (ds > 0 || g0.eq(gl))) return (this._runs = [{ val: (i) => this.value(i), pos: (i) => i, c: this.n }]);
      if (down) return (this._runs = [{ val: (i) => this.value(this.n - 1 - i), pos: (i) => this.n - 1 - i, c: this.n }]);
    }
    if (this.delta.isZero()) {
      const full = last === m ? reps : reps - 1;
      const runs = innerRuns.map((r) => ({ val: (i) => r.val(Math.floor(i / full)), pos: (i) => r.pos(Math.floor(i / full)) + (i % full) * m, c: r.c * full }));
      if (last !== m) {
        for (const r of this.inner.slice(0, last).sortedRuns()) runs.push({ val: r.val, pos: (i) => r.pos(i) + (reps - 1) * m, c: r.c });
      }
      return (this._runs = runs);
    }
    const runs = [];
    for (let k = 0; k < reps; k++) {
      const len = k === reps - 1 ? last : this.m;
      const g = len === this.m ? this.inner : this.inner.slice(0, len);
      const kd = this.delta.mulInt(k);
      for (const r of g.sortedRuns()) runs.push({ val: (i) => r.val(i).add(kd), pos: (i) => r.pos(i) + k * this.m, c: r.c });
    }
    return (this._runs = runs);
  }

  indexOf(v, ex) {
    const V = toExact(v);
    const reps = this.reps;
    let ks = null;
    if (!this.delta.isZero()) {
      const [lo, hi] = this.inner.minMax(0, this.m);
      // V - k d must lie within [lo, hi]
      const a = V.sub(hi).div(this.delta).toNumber();
      const b = V.sub(lo).div(this.delta).toNumber();
      const kmin = Math.max(0, Math.floor(Math.min(a, b)) - 1);
      const kmax = Math.min(reps - 1, Math.ceil(Math.max(a, b)) + 1);
      ks = [kmin, kmax];
    } else ks = [0, reps - 1];
    for (let k = ks[0]; k <= ks[1]; k++) {
      const len = Math.min(this.m, this.n - k * this.m);
      const local = new Set();
      if (ex) for (const t of ex.keys()) if (t >= k * this.m && t < k * this.m + len) local.add(t - k * this.m);
      const g = len === this.m ? this.inner : this.inner.slice(0, len);
      const s = g.indexOf(V.sub(this.delta.mulInt(k)), local);
      if (s >= 0) return k * this.m + s;
    }
    return -1;
  }

  minMax(t0, t1) {
    const { parts, full } = this._split(t0, t1);
    let lo = null;
    let hi = null;
    const take = (a, b, kd) => {
      if (a === null) return;
      const x = a.add(kd);
      const y = b.add(kd);
      if (lo === null || x.lt(lo)) lo = x;
      if (hi === null || hi.lt(y)) hi = y;
    };
    for (const [k, s0, s1] of parts) {
      const [a, b] = this.inner.minMax(s0, s1);
      take(a, b, this.delta.mulInt(k));
    }
    const [k0, k1] = full;
    if (k1 > k0) {
      const [a, b] = this.inner.minMax(0, this.m);
      take(a, b, this.delta.mulInt(k0));
      take(a, b, this.delta.mulInt(k1 - 1));
    }
    return [lo, hi];
  }

  window(t0, t1) {
    const out = new Array(Math.max(0, t1 - t0));
    let t = t0;
    while (t < t1) {
      const k = Math.floor(t / this.m);
      const s = t - k * this.m;
      const e = Math.min(this.m, s + (t1 - t));
      const part = this.inner.window(s, e);
      const kd = this.delta.mulInt(k).toNumber();
      for (let q = 0; q < part.length; q++) out[t - t0 + q] = part[q] + kd;
      t += e - s;
    }
    return out;
  }

  describe() {
    const d = this.delta.isZero() ? 'repeated' : `shifted ${this.delta.sign() > 0 ? '+' : ''}${this.delta} each`;
    return `${this.inner.describe()} ${d} x${this.reps} (${this.n})`;
  }

  toDict() {
    return { family: 'NEST', inner: this.inner.toDict(), n: this.n, delta: this.delta.toJSON() };
  }
}

function smallBinomial(p, j) {
  let r = 1n;
  for (let i = 0; i < j; i++) r = (r * BigInt(p - i)) / BigInt(i + 1);
  return r;
}

/** The same rule with every value shifted by c (null when the family cannot shift). */
export function shiftSegment(g, c) {
  if (c.isZero()) return g;
  switch (g.family) {
    case 'AP':
      return new APSegment(g.a.add(c), g.h, g.n);
    case 'POLY': {
      const L = g.L.slice();
      L[0] = L[0].add(c);
      return new PolySegment(L, g.n);
    }
    case 'CYC':
      return new CycSegment(g.P.map((x) => x.add(c)), g.n);
    case 'NEST':
      return new NestSegment(shiftSegment(g.inner, c), g.n, g.delta);
    default:
      return null;
  }
}

/** True when b is a, shifted by c, on b's length (b may be a shorter final block). */
export function isShiftOf(a, b, c) {
  if (b.n > a.n || b.n === 0) return false;
  if (a.family !== b.family && !(b.n < a.n)) return false;
  const probe = Math.min(b.n, 18);
  for (let s = 0; s < probe; s++) if (!b.value(s).eq(a.value(s).add(c))) return false;
  if (b.n > probe) {
    if (a.family !== b.family) return false;
    switch (a.family) {
      case 'AP':
        return a.h.eq(b.h);
      case 'POLY':
        return a.L.length === b.L.length && a.L.every((x, i) => i === 0 || x.eq(b.L[i]));
      case 'CYC':
        return a.P.length === b.P.length && a.P.every((x, i) => b.P[i].eq(x.add(c)));
      case 'NEST':
        return a.m === b.m && a.delta.eq(b.delta) && isShiftOf(a.inner, b.inner, c);
      default:
        return false;
    }
  }
  return true;
}

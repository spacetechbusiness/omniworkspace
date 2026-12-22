/**
 * Data analysis straight from the rules: every statistic is a handful of closed-form calls per
 * segment (O(K * M)), so it costs the same for 1,000 rows or 10^12 virtual rows.
 */
import { Rat, R0 } from './rational.js';
import { MultiOmni } from './multi.js';
import { differenceLadder, ladderSum } from './formulas.js';

/** Summary statistics of a MultiOmni (or raw values). */
export function describe(input) {
  const m = input instanceof MultiOmni ? input : MultiOmni.fromValues(input);
  const N = m.length;
  if (!N) return { count: 0 };
  const [min, max] = m.rangeMinMax();
  const sum = m.total(1);
  const mean = sum / N;
  const variance = m.variance();
  const stored = m.storedNumbers();
  return {
    count: N,
    sum,
    mean,
    variance,
    std: Math.sqrt(Math.max(0, variance)),
    min,
    max,
    median: m.median(),
    q1: m.quantile(0.25),
    q3: m.quantile(0.75),
    p90: m.quantile(0.9),
    segments: m.numSegments,
    exceptions: m.numExceptions,
    families: m.familyCounts(),
    storedNumbers: stored,
    rawNumbers: N,
    compression: N / Math.max(1, stored),
    exact: m.exact,
  };
}

/** Histogram from countLE at the bin edges: bins * O(K log n), no values written out. */
export function histogram(m, bins = 20, range) {
  const N = m.length;
  if (!N) return { edges: [], counts: [] };
  const [lo, hi] = range || m.rangeMinMax();
  const edges = [];
  for (let b = 0; b <= bins; b++) edges.push(lo + ((hi - lo) * b) / bins);
  const counts = [];
  let prev = m.countLT(edges[0]);
  for (let b = 1; b <= bins; b++) {
    const c = b === bins ? m.countLE(edges[b]) : m.countLT(edges[b]);
    counts.push(c - prev);
    prev = c;
  }
  return { edges, counts };
}

/** sum over all positions i of i * value(i), from each segment's closed form. */
export function indexMoment(m) {
  let ex = R0;
  let est = 0;
  m.segs.forEach((g, k) => {
    const s0 = m.starts[k];
    const tot = g.powerSum(0, g.n, 1);
    const ws = g.weightedSum(0, g.n);
    if (typeof tot === 'number' || typeof ws === 'number') est += s0 * Number(typeof tot === 'number' ? tot : tot.toNumber()) + Number(typeof ws === 'number' ? ws : ws.toNumber());
    else ex = ex.add(tot.mulInt(s0)).add(ws);
    for (const [t, v] of m.ex[k]) ex = ex.add(v.sub(g.value(t)).mulInt(s0 + t));
  });
  return est ? ex.toNumber() + est : ex;
}

/** Least-squares line value ~ intercept + slope * index, with r^2. */
export function trend(m) {
  const N = m.length;
  if (N < 2) return { slope: 0, intercept: N ? m.value(0) : 0, r2: 0 };
  const n = BigInt(N);
  const St = Rat.of((n * (n - 1n)) / 2n);
  const Stt = Rat.of(((n - 1n) * n * (2n * n - 1n)) / 6n);
  const Sy = m.totalExact(1);
  const Syy = m.totalExact(2);
  const Sty = indexMoment(m);
  const toNum = (x) => (typeof x === 'number' ? x : x.toNumber());
  const Nn = N;
  const st = toNum(St), stt = toNum(Stt), sy = toNum(Sy), syy = toNum(Syy), sty = toNum(Sty);
  const den = Nn * stt - st * st;
  const slope = (Nn * sty - st * sy) / den;
  const intercept = (sy - slope * st) / Nn;
  const ssTot = syy - (sy * sy) / Nn;
  const ssRes = Math.max(0, ssTot - slope * (sty - (st * sy) / Nn));
  return { slope, intercept, r2: ssTot > 0 ? 1 - ssRes / ssTot : 1 };
}

/**
 * Forecast the next k values. When the last segment is a rule, the rule itself continues (exact
 * for data that follows it); otherwise the least-squares line is used.
 */
export function forecast(m, k = 10) {
  const K = m.segs.length;
  const g = m.segs[K - 1];
  if (g && g.family !== 'RAW' && g.n >= 3) {
    const values = [];
    for (let t = 0; t < k; t++) values.push(g.value(g.n + t).toNumber());
    return { method: `continue ${g.describe()}`, values };
  }
  const { slope, intercept } = trend(m);
  const values = [];
  for (let t = 0; t < k; t++) values.push(intercept + slope * (m.length + t));
  return { method: 'least-squares line', values };
}

const POLYISH = new Set(['AP', 'POLY']);

function ladderOf(g, t0, deg) {
  if (g.family === 'AP') return [g.value(t0), g.h];
  const L = [];
  for (let s = 0; s <= deg; s++) L.push(g.value(t0 + s));
  return differenceLadder(L);
}

/**
 * sum_i x_i * y_i over aligned positions. Pieces where both sides are polynomial rules with no
 * exceptions use the product ladder (closed form); other pieces are added term by term.
 */
export function crossSum(x, y) {
  const N = Math.min(x.length, y.length);
  let acc = R0;
  let est = 0;
  let i = 0;
  while (i < N) {
    const [kx, tx] = x.locate(i);
    const [ky, ty] = y.locate(i);
    const gx = x.segs[kx];
    const gy = y.segs[ky];
    const len = Math.min(gx.n - tx, gy.n - ty, N - i);
    const exInside = (mm, k, t) => {
      for (const key of mm.ex[k].keys()) if (key >= t && key < t + len) return true;
      return false;
    };
    if (POLYISH.has(gx.family) && POLYISH.has(gy.family) && !exInside(x, kx, tx) && !exInside(y, ky, ty)) {
      const dx = gx.family === 'AP' ? 1 : gx.degree;
      const dy = gy.family === 'AP' ? 1 : gy.degree;
      const D = dx + dy;
      const w = [];
      for (let s = 0; s <= D && s < len; s++) w.push(gx.value(tx + s).mul(gy.value(ty + s)));
      acc = acc.add(len <= D + 1 ? w.reduce((a, b) => a.add(b), R0) : ladderSum(differenceLadder(w), len));
    } else {
      const a = x.window(i, i + len);
      const b = y.window(i, i + len);
      for (let s = 0; s < len; s++) est += a[s] * b[s];
    }
    i += len;
  }
  return acc.toNumber() + est;
}

/** Pearson correlation of two aligned columns. */
export function correlation(x, y) {
  const N = Math.min(x.length, y.length);
  if (N < 2) return NaN;
  const sx = x.rangeSum(0, N, 1);
  const sy = y.rangeSum(0, N, 1);
  const sxx = x.rangeSum(0, N, 2);
  const syy = y.rangeSum(0, N, 2);
  const sxy = crossSum(x, y);
  const cov = sxy - (sx * sy) / N;
  const vx = sxx - (sx * sx) / N;
  const vy = syy - (sy * sy) / N;
  return vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : NaN;
}

/**
 * Group a value column by a category-code column: where the code column is a constant run, the
 * value column's piece is summed in closed form.
 */
export function groupBy(codes, values, labels = null) {
  const N = Math.min(codes.length, values.length);
  const groups = new Map();
  const add = (code, n, s1, s2) => {
    const g = groups.get(code) || { count: 0, sum: 0, sumSq: 0 };
    g.count += n;
    g.sum += s1;
    g.sumSq += s2;
    groups.set(code, g);
  };
  let i = 0;
  while (i < N) {
    const [k, t] = codes.locate(i);
    const g = codes.segs[k];
    const len = Math.min(g.n - t, N - i);
    const constRun = (g.family === 'AP' && g.h.isZero()) && codes.ex[k].size === 0;
    if (constRun) {
      add(g.a.toNumber(), len, values.rangeSum(i, i + len, 1), values.rangeSum(i, i + len, 2));
    } else {
      const c = codes.window(i, i + len);
      const v = values.window(i, i + len);
      for (let s = 0; s < len; s++) add(c[s], 1, v[s], v[s] * v[s]);
    }
    i += len;
  }
  return [...groups.entries()]
    .map(([code, g]) => ({
      key: labels ? labels[code] : code,
      count: g.count,
      sum: g.sum,
      mean: g.sum / g.count,
      std: Math.sqrt(Math.max(0, g.sumSq / g.count - (g.sum / g.count) ** 2)),
    }))
    .sort((a, b) => b.sum - a.sum);
}

/**
 * Level-of-detail buckets for charts: for each of `buckets` slices of [i, j) the mean (closed
 * form range sum) and min/max. O(buckets * M), so a 10^12-row column draws as fast as 100 rows.
 */
export function sampleBuckets(m, buckets, i = 0, j = m.length) {
  const n = j - i;
  const out = [];
  if (n <= 0) return out;
  const B = Math.max(1, Math.min(buckets, n));
  for (let b = 0; b < B; b++) {
    const s = i + Math.floor((n * b) / B);
    const e = i + Math.floor((n * (b + 1)) / B);
    if (e <= s) continue;
    const [lo, hi] = m.rangeMinMax(s, e);
    out.push({ from: s, to: e, mean: m.rangeSum(s, e, 1) / (e - s), min: lo, max: hi });
  }
  return out;
}

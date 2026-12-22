/**
 * OmniFit (book Part V): fit rules to measured data.
 *
 *   snapTimes        k_i = round((t_i - t0) / h*): camera/landmark frame times as one AP + residuals
 *   irregularToDaily irregular reports -> daily values whose gap totals stay exact
 *   fitAP            one AP with the same totals of powers 1 and 2
 *   piecewiseFit     AP pieces within a tolerance (lossy, every point within +-tol): strokes, sensors
 */
import { Rat, R0, toExact } from './rational.js';
import { APSegment } from './segment.js';

function median(xs) {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Snap timestamps to a regular clock. Returns the rule (t0, h) plus, per sample, its tick k and the
 * residual. Dropped frames show up as gaps in k; duplicates as repeated k.
 */
export function snapTimes(times, opts = {}) {
  const n = times.length;
  if (!n) return { t0: 0, h: 0, k: new Int32Array(0), residuals: new Float64Array(0), maxResidual: 0, gaps: [], duplicates: 0 };
  const t0 = opts.t0 ?? times[0];
  let h = opts.h;
  if (!h) {
    const diffs = [];
    for (let i = 1; i < n; i++) if (times[i] > times[i - 1]) diffs.push(times[i] - times[i - 1]);
    h = diffs.length ? median(diffs) : 1;
  }
  const k = new Int32Array(n);
  const residuals = new Float64Array(n);
  const gaps = [];
  let duplicates = 0;
  let maxResidual = 0;
  for (let i = 0; i < n; i++) {
    k[i] = Math.round((times[i] - t0) / h);
    residuals[i] = times[i] - (t0 + k[i] * h);
    maxResidual = Math.max(maxResidual, Math.abs(residuals[i]));
    if (i) {
      const step = k[i] - k[i - 1];
      if (step > 1) gaps.push({ at: i, missing: step - 1 });
      if (step === 0) duplicates++;
    }
  }
  return { t0, h, k, residuals, maxResidual, gaps, duplicates };
}

/**
 * Irregular cumulative reports (day d_i, running total c_i) -> one value per day for days
 * d_0+1 .. d_last. Each gap's total (c_i - c_{i-1}) is kept exactly; inside a gap the days follow
 * an AP whose slope is the least-squares slope over all gaps.
 */
export function irregularToDaily(days, totals) {
  if (days.length !== totals.length || days.length < 2) throw new RangeError('need >= 2 matching reports');
  const D = days.map((x) => Number(x));
  const C = totals.map(toExact);
  const gaps = [];
  for (let g = 1; g < D.length; g++) {
    const L = D[g] - D[g - 1];
    if (L <= 0) throw new RangeError('days must increase');
    let st = 0n;
    for (let t = D[g - 1] + 1; t <= D[g]; t++) st += BigInt(t);
    gaps.push({ from: D[g - 1] + 1, L, T: C[g].sub(C[g - 1]), st: Rat.int(st) });
  }
  // Least squares for one AP v(t) = a + h t on the gap totals: T_g = L_g a + h st_g.
  let sLL = R0, sLs = R0, sss = R0, sLT = R0, ssT = R0;
  for (const { L, T, st } of gaps) {
    const l = Rat.int(L);
    sLL = sLL.add(l.mul(l));
    sLs = sLs.add(l.mul(st));
    sss = sss.add(st.mul(st));
    sLT = sLT.add(l.mul(T));
    ssT = ssT.add(st.mul(T));
  }
  const det = sLL.mul(sss).sub(sLs.mul(sLs));
  const h = det.isZero() ? R0 : sLL.mul(ssT).sub(sLs.mul(sLT)).div(det);
  const outDays = [];
  const values = [];
  const segs = [];
  for (const { from, L, T, st } of gaps) {
    const a = T.sub(h.mul(st)).div(Rat.int(L)); // intercept so the gap total is exact
    segs.push(new APSegment(a.add(h.mulInt(from)), h, L));
    for (let t = from; t < from + L; t++) {
      outDays.push(t);
      values.push(a.add(h.mulInt(t)));
    }
  }
  return { days: outDays, values, segments: segs };
}

/** One AP with the same count, sum and sum of squares as the values (slope sign from the trend). */
export function fitAP(values) {
  const v = values.map(Number);
  const n = v.length;
  if (n === 0) return { a: 0, h: 0, n: 0 };
  if (n === 1) return { a: v[0], h: 0, n: 1 };
  let s1 = 0, s2 = 0, st = 0;
  for (let t = 0; t < n; t++) {
    s1 += v[t];
    s2 += v[t] * v[t];
    st += t * v[t];
  }
  const mean = s1 / n;
  const varc = Math.max(0, s2 / n - mean * mean);
  const cov = st / n - ((n - 1) / 2) * mean;
  const h = Math.sign(cov || 1) * Math.sqrt((12 * varc) / (n * n - 1));
  return { a: mean - (h * (n - 1)) / 2, h, n };
}

/**
 * Lossy rule fit with a hard error bound: AP pieces such that every value is within +-tol of its
 * piece (swing-door filter, one pass, O(n)). Each piece keeps its first value exactly.
 */
export function piecewiseFit(values, tol = 0) {
  const v = Array.from(values, Number);
  const n = v.length;
  const pieces = [];
  let i = 0;
  while (i < n) {
    const a = v[i];
    let lo = -Infinity;
    let hi = Infinity;
    let j = i + 1;
    while (j < n) {
      const dt = j - i;
      const nlo = Math.max(lo, (v[j] - tol - a) / dt);
      const nhi = Math.min(hi, (v[j] + tol - a) / dt);
      if (nlo > nhi) break;
      lo = nlo;
      hi = nhi;
      j++;
    }
    const len = j - i;
    let h = len > 1 ? (lo + hi) / 2 : 0;
    if (tol === 0 && len > 1) h = (v[i + 1] - a);
    pieces.push({ a, h, n: len });
    i = j;
  }
  return pieces;
}

/** Expand pieces from piecewiseFit back to values. */
export function expandPieces(pieces) {
  const out = [];
  for (const { a, h, n } of pieces) for (let t = 0; t < n; t++) out.push(a + h * t);
  return out;
}

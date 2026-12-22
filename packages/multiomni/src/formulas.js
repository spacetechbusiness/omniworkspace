/**
 * Omnidimensional closed forms (book Parts I-III).
 *
 * A block of X = n^d terms of one family is summed by one formula: the work depends on the power p
 * (a few steps, "M"), never on X. Exact answers come back as Rat; estimates as JS numbers.
 */
import { Rat, R0, R1, toExact } from './rational.js';
import { powerSums, smallBinom, binom } from './powsum.js';

const ex = toExact;
const big = (n) => (typeof n === 'bigint' ? n : BigInt(n));

// ---------------------------------------------------------------- bridge X = n^d

/** X = n^d values on a d-dimensional grid with n points per side. */
export function omniCount(n, d) {
  if (!Number.isInteger(n) || !Number.isInteger(d) || n < 0 || d < 0) {
    throw new RangeError('n and d must be whole numbers >= 0');
  }
  const X = big(n) ** big(d);
  return X <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(X) : X;
}

export function omniCountSides(sides) {
  let X = 1n;
  for (const s of sides) {
    if (!Number.isInteger(s) || s < 0) throw new RangeError('sides must be whole numbers >= 0');
    X *= BigInt(s);
  }
  return X <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(X) : X;
}

/** Row-major linear index of coords. O(d). */
export function coordsToIndex(coords, sides) {
  if (coords.length !== sides.length) throw new RangeError('coords and sides need the same length');
  let k = 0;
  for (let i = 0; i < coords.length; i++) {
    if (coords[i] < 0 || coords[i] >= sides[i]) throw new RangeError('coordinate outside the grid');
    k = k * sides[i] + coords[i];
  }
  return k;
}

export function indexToCoords(k, sides) {
  const X = sides.reduce((a, b) => a * b, 1);
  if (k < 0 || k >= X) throw new RangeError('index outside the grid');
  const out = new Array(sides.length);
  for (let i = sides.length - 1; i >= 0; i--) {
    out[i] = k % sides[i];
    k = Math.floor(k / sides[i]);
  }
  return out;
}

/** Nearest lattice cell: round each coordinate to its stride, clamp to the grid. O(d). */
export function nearestGridCoords(point, origin, strides, sides) {
  return point.map((x, i) => {
    const q = Math.round((x - origin[i]) / strides[i]);
    return Math.max(0, Math.min(sides[i] - 1, q));
  });
}

// ---------------------------------------------------------------- AP: a, a+h, a+2h, ...

export function apTerm(a, h, k) {
  return ex(a).add(ex(h).mulInt(k));
}

/** sum_{k<n} (a + k h)^p, exact. p+1 terms of Faulhaber, whatever n is. */
export function apPowerSum(a, h, n, p = 1) {
  const A = ex(a);
  const H = ex(h);
  const N = big(n);
  if (N <= 0n) return R0;
  if (p === 0) return Rat.int(N);
  const S = powerSums(N, p);
  let acc = R0;
  let hj = R1;
  for (let j = 0; j <= p; j++) {
    const term = A.pow(p - j).mul(hj).mulInt(smallBinom(p, j) * S[j]);
    acc = acc.add(term);
    hj = hj.mul(H);
  }
  return acc;
}

export function apSum(a, h, n) {
  return apPowerSum(a, h, n, 1);
}

/** Terms i .. j-1 of the AP. */
export function apRangeSum(a, h, i, j, p = 1) {
  if (j <= i) return R0;
  return apPowerSum(apTerm(a, h, i), h, big(j) - big(i), p);
}

/** One block of X = n^d AP terms summed at power p. */
export function apOmniSum(a, h, n, d, p = 1) {
  return apPowerSum(a, h, big(n) ** big(d), p);
}

/**
 * Midpoint form: centre c = a + h (n-1)/2, offsets u_t = t - (n-1)/2 are symmetric, so the odd
 * moments vanish and only even j survive. Same answer as apPowerSum, about half the terms.
 */
export function apMidpointPowerSum(a, h, n, p = 1) {
  const A = ex(a);
  const H = ex(h);
  const N = big(n);
  if (N <= 0n) return R0;
  const half = Rat.of(N - 1n, 2n);
  const c = A.add(H.mul(half));
  const S = powerSums(N, p);
  let acc = R0;
  for (let j = 0; j <= p; j += 2) {
    // M_j = sum_t (t - half)^j = sum_i C(j,i) (-half)^(j-i) S_i
    let M = R0;
    for (let i = 0; i <= j; i++) M = M.add(half.neg().pow(j - i).mulInt(smallBinom(j, i) * S[i]));
    acc = acc.add(c.pow(p - j).mul(H.pow(j)).mul(M).mulInt(smallBinom(p, j)));
  }
  return acc;
}

/** Difference-ladder form: (a+kh)^p is a degree-p polynomial in k; sum = sum_j D^j w0 C(n, j+1). */
export function apPowerSumLadder(a, h, n, p = 1) {
  const w = [];
  for (let k = 0; k <= p; k++) w.push(apTerm(a, h, k).pow(p));
  return ladderSum(differenceLadder(w), n);
}

/** Forward-difference ladder [w0, D w0, D^2 w0, ...] of a list of Rats. */
export function differenceLadder(values) {
  let cur = values.slice();
  const out = [];
  while (cur.length) {
    out.push(cur[0]);
    const nxt = [];
    for (let i = 1; i < cur.length; i++) nxt.push(cur[i].sub(cur[i - 1]));
    cur = nxt;
  }
  return out;
}

/** sum_{t<n} f(t) where f has forward-difference ladder L: sum_j L_j C(n, j+1) (hockey stick). */
export function ladderSum(L, n) {
  let acc = R0;
  for (let j = 0; j < L.length; j++) if (!L[j].isZero()) acc = acc.add(L[j].mulInt(binom(n, j + 1)));
  return acc;
}

/** f(t) = sum_j L_j C(t, j) (Newton forward form). */
export function ladderValue(L, t) {
  let acc = R0;
  for (let j = 0; j < L.length; j++) if (!L[j].isZero()) acc = acc.add(L[j].mulInt(binom(t, j)));
  return acc;
}

/** Population variance of an AP: h^2 (n^2 - 1) / 12. */
export function apVariance(h, n) {
  const N = big(n);
  return ex(h).pow(2).mul(Rat.of(N * N - 1n, 12n));
}

/** Position of v in the AP, or -1. O(1). */
export function apIndexOf(a, h, n, v) {
  const A = ex(a);
  const H = ex(h);
  const V = ex(v);
  if (H.isZero()) return V.eq(A) && n > 0 ? 0 : -1;
  const q = V.sub(A).div(H);
  if (!q.isInt || q.n < 0n || q.n >= big(n)) return -1;
  return Number(q.n);
}

/** How many terms are <= x. O(1). */
export function apCountLE(a, h, n, x) {
  const A = ex(a);
  const H = ex(h);
  const X = ex(x);
  const N = big(n);
  if (H.isZero()) return A.le(X) ? Number(N) : 0;
  const q = X.sub(A).div(H); // a + k h <= x
  let c;
  if (H.sign() > 0) c = q.floor() + 1n; // k <= q
  else c = N - (ceilRat(q)); // k >= q
  if (c < 0n) c = 0n;
  if (c > N) c = N;
  return Number(c);
}

function ceilRat(q) {
  const f = q.floor();
  return Rat.int(f).eq(q) ? f : f + 1n;
}

// ---------------------------------------------------------------- GP: a, a r, a r^2, ...

export function gpTerm(a, r, k) {
  return ex(a).mul(ex(r).pow(k));
}

/** sum_{k<n} (a r^k)^p = a^p (R^n - 1)/(R - 1), R = r^p. O(log n) multiplications. */
export function gpPowerSum(a, r, n, p = 1) {
  const A = ex(a);
  const N = big(n);
  if (N <= 0n) return R0;
  const R = ex(r).pow(p);
  const ap = A.pow(p);
  if (R.eq(R1)) return ap.mulInt(N);
  return ap.mul(R.pow(N).sub(R1)).div(R.sub(R1));
}

export function gpSum(a, r, n) {
  return gpPowerSum(a, r, n, 1);
}

export function gpRangeSum(a, r, i, j, p = 1) {
  if (j <= i) return R0;
  return gpPowerSum(gpTerm(a, r, i), r, big(j) - big(i), p);
}

export function gpOmniSum(a, r, n, d, p = 1) {
  return gpPowerSum(a, r, big(n) ** big(d), p);
}

/** prod_{k<n} a r^k = a^n r^(n(n-1)/2). */
export function gpProduct(a, r, n) {
  const N = big(n);
  return ex(a).pow(N).mul(ex(r).pow((N * (N - 1n)) / 2n));
}

/** log|product| when the product is too big to write out (estimate). */
export function gpLogAbsProduct(a, r, n) {
  const A = Math.abs(ex(a).toNumber());
  const R = Math.abs(ex(r).toNumber());
  return n * Math.log(A) + ((n * (n - 1)) / 2) * Math.log(R);
}

/** Position of v in the GP, or -1. Exponent guessed with logs, then checked exactly. */
export function gpIndexOf(a, r, n, v) {
  const A = ex(a);
  const R = ex(r);
  const V = ex(v);
  if (V.isZero() || A.isZero()) return -1;
  if (R.isZero()) return V.eq(A) ? 0 : -1;
  if (R.abs().eq(R1)) {
    if (V.eq(A)) return 0;
    return R.sign() < 0 && V.eq(A.neg()) && n > 1 ? 1 : -1;
  }
  const guess = Math.round((V.log2Abs() - A.log2Abs()) / R.log2Abs());
  for (let k = guess - 2; k <= guess + 2; k++) {
    if (k >= 0 && k < n && A.mul(R.pow(k)).eq(V)) return k;
  }
  return -1;
}

// ---------------------------------------------------------------- HP: 1/a, 1/(a+h), ...

export function hpTerm(a, h, k) {
  return R1.div(apTerm(a, h, k));
}

/** Exact HP power sum, O(n): adds every term. */
export function hpSumExact(a, h, n, p = 1) {
  const A = ex(a);
  const H = ex(h);
  let acc = R0;
  let d = A;
  for (let k = 0; k < n; k++) {
    acc = acc.add(d.pow(-p));
    d = d.add(H);
  }
  return acc;
}

const B2K = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730, 7 / 6, -3617 / 510];

/** Digamma psi(x) for x > 0 (asymptotic series after shifting x up to >= 12). */
export function digamma(x) {
  if (!(x > 0)) throw new RangeError('digamma needs x > 0');
  let acc = 0;
  while (x < 12) {
    acc -= 1 / x;
    x += 1;
  }
  const x2 = 1 / (x * x);
  let series = 0;
  let pw = x2;
  for (let k = 1; k <= B2K.length; k++) {
    series += B2K[k - 1] / (2 * k) * pw;
    pw *= x2;
  }
  return acc + Math.log(x) - 1 / (2 * x) - series;
}

/** Hurwitz zeta zeta(s, q) = sum_{k>=0} (q+k)^-s for s > 1, q > 0 (Euler-Maclaurin). */
export function hurwitzZeta(s, q) {
  if (!(s > 1) || !(q > 0)) throw new RangeError('hurwitzZeta needs s > 1 and q > 0');
  const N = 12;
  let acc = 0;
  for (let k = 0; k < N; k++) acc += (q + k) ** -s;
  const a = q + N;
  acc += a ** (1 - s) / (s - 1) + 0.5 * a ** -s;
  // + sum_k B_2k/(2k)! * s(s+1)...(s+2k-2) * a^(-s-2k+1)
  let rising = s; // s(s+1)...(s+2k-2), k = 1 -> s
  let fact = 2; // (2k)!
  for (let k = 1; k <= B2K.length; k++) {
    acc += (B2K[k - 1] / fact) * rising * a ** (-s - 2 * k + 1);
    rising *= (s + 2 * k - 1) * (s + 2 * k);
    fact *= (2 * k + 1) * (2 * k + 2);
  }
  return acc;
}

/**
 * HP power sum estimate in constant work: sum_{k<n} (a + k h)^-p via digamma (p = 1) or the
 * Hurwitz zeta (p >= 2). Relative error about 1e-12. All denominators must share one sign.
 */
export function hpSum(a, h, n, p = 1) {
  let A = ex(a).toNumber();
  let H = ex(h).toNumber();
  if (n <= 0) return 0;
  const last = A + H * (n - 1);
  if (A === 0 || last === 0 || Math.sign(A) !== Math.sign(last)) {
    throw new RangeError('HP terms must keep one sign (no zero denominator)');
  }
  let sign = 1;
  if (A < 0) {
    A = -A;
    H = -H;
    sign = p % 2 ? -1 : 1;
  }
  if (H === 0) return (sign * n) / A ** p;
  if (H < 0) {
    A = A + H * (n - 1);
    H = -H;
  }
  const q = A / H;
  const s = p === 1 ? (digamma(q + n) - digamma(q)) / H : (hurwitzZeta(p, q) - hurwitzZeta(p, q + n)) / H ** p;
  return sign * s;
}

/** H(X) = 1 + 1/2 + ... + 1/X for huge X (Euler-Maclaurin, estimate). */
export function harmonicApprox(X) {
  const x = Number(X);
  if (x < 10) {
    let s = 0;
    for (let k = 1; k <= x; k++) s += 1 / k;
    return s;
  }
  const g = 0.5772156649015329;
  return Math.log(x) + g + 1 / (2 * x) - 1 / (12 * x * x) + 1 / (120 * x ** 4);
}

export function harmonicExact(X) {
  return hpSumExact(1, 1, X, 1);
}

// ---------------------------------------------------------------- geometry k(d) s^d

function gammaHalfInt(twiceX) {
  // Gamma(x) for x = twiceX/2, twiceX >= 1, as a number.
  let x = twiceX / 2;
  let r = twiceX % 2 === 0 ? 1 : Math.sqrt(Math.PI);
  let start = twiceX % 2 === 0 ? 1 : 0.5;
  for (let t = start; t < x; t += 1) r *= t;
  return r;
}

function factorial(k) {
  let r = 1n;
  for (let i = 2n; i <= BigInt(k); i++) r *= i;
  return r;
}

/** V_d(R) = coef * pi^m * R^d exactly: returns { coef: Rat, piPower: m }. */
export function ballVolumeExactParts(d) {
  if (d % 2 === 0) {
    const m = d / 2;
    return { coef: Rat.of(1n, factorial(m)), piPower: m };
  }
  const m = (d - 1) / 2;
  return { coef: Rat.of(2n * factorial(m) * 4n ** BigInt(m), factorial(d)), piPower: m };
}

/** Ball constant k(d) = pi^(d/2) / Gamma(d/2 + 1). */
export function ballConstant(d) {
  return Math.PI ** (d / 2) / gammaHalfInt(d + 2);
}

export function ballVolume(d, R) {
  return ballConstant(d) * R ** d;
}

export function ballSurface(d, R) {
  return d * ballConstant(d) * R ** (d - 1);
}

export function cubeVolume(d, s) {
  return ex(s).pow(d);
}

export function cubeSurface(d, s) {
  return ex(s).pow(d - 1).mulInt(2 * d);
}

export function cubeDiagonal(d, s) {
  return Math.sqrt(d) * ex(s).toNumber();
}

/** Regular d-simplex with side s: s^d / d! * sqrt((d+1)/2^d). */
export function simplexVolume(d, s) {
  return (s ** d / Number(factorial(d))) * Math.sqrt((d + 1) / 2 ** d);
}

/** Cross-polytope |x|_1 <= r: (2r)^d / d!, exact. */
export function crossPolytopeVolume(d, r) {
  return ex(r).mulInt(2).pow(d).div(Rat.int(factorial(d)));
}

/** Number of k-dimensional faces. */
export function shapeFaces(shape, d, k) {
  if (shape === 'cube') return 2n ** BigInt(d - k) * binom(d, k);
  if (shape === 'simplex') return binom(d + 1, k + 1);
  if (shape === 'cross') return 2n ** BigInt(k + 1) * binom(d, k + 1);
  throw new RangeError(`unknown shape ${shape}`);
}

export function shapeVolume(shape, d, s) {
  switch (shape) {
    case 'cube':
      return cubeVolume(d, s).toNumber();
    case 'ball':
      return ballVolume(d, s);
    case 'simplex':
      return simplexVolume(d, s);
    case 'cross':
      return crossPolytopeVolume(d, s).toNumber();
    default:
      throw new RangeError(`unknown shape ${shape}`);
  }
}

/** Fraction of the unit d-cube filled by its inscribed ball: k(d) / 2^d. */
export function fillFactor(d) {
  return ballConstant(d) / 2 ** d;
}

/** sum over k<n of (k(d) s_k^d)^p with s_k = s0 + k ds: an AP power sum at power d p. */
export function geometryPowerSum(shape, d, s0, ds, n, p = 1) {
  const S = apPowerSum(s0, ds, n, d * p);
  if (shape === 'cube') return S;
  if (shape === 'cross') return S.mul(Rat.of(2n ** BigInt(d), factorial(d)).pow(p));
  const k = shape === 'ball' ? ballConstant(d) : Math.sqrt((d + 1) / 2 ** d) / Number(factorial(d));
  return k ** p * S.toNumber();
}

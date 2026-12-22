/**
 * Power sums and binomials, exactly, in a few steps that depend on the power p, never on n.
 *
 *   S_j(n) = sum_{k=0}^{n-1} k^j,  from  n^(j+1) = sum_{m=0}^{j} C(j+1, m) S_m(n)
 *
 * That is O(p^2) BigInt steps for all of S_0..S_p (Faulhaber without stored Bernoulli tables).
 */
import { Rat } from './rational.js';

const PASCAL = [[1n]];
function row(r) {
  while (PASCAL.length <= r) {
    const prev = PASCAL[PASCAL.length - 1];
    const next = [1n];
    for (let i = 1; i < prev.length; i++) next.push(prev[i - 1] + prev[i]);
    next.push(1n);
    PASCAL.push(next);
  }
  return PASCAL[r];
}

/** C(r, k) for small r from the cached Pascal triangle. */
export function smallBinom(r, k) {
  if (k < 0 || k > r) return 0n;
  return row(r)[k];
}

/** C(n, k) for big n (number or bigint) and small k: k steps. */
export function binom(n, k) {
  const N = typeof n === 'bigint' ? n : BigInt(n);
  if (k < 0 || BigInt(k) > N) return 0n;
  if (N < 64n) return smallBinom(Number(N), k);
  let r = 1n;
  for (let i = 0n; i < BigInt(k); i++) r = (r * (N - i)) / (i + 1n);
  return r;
}

/** [S_0(n), ..., S_p(n)] with S_j(n) = sum_{k=0}^{n-1} k^j. */
export function powerSums(n, p) {
  const N = typeof n === 'bigint' ? n : BigInt(n);
  const S = [];
  for (let j = 0; j <= p; j++) {
    const r = row(j + 1);
    let acc = N ** BigInt(j + 1);
    for (let m = 0; m < j; m++) acc -= r[m] * S[m];
    S.push(acc / BigInt(j + 1));
  }
  return S;
}

/** sum_{k=1}^{n} k^p, the classic Faulhaber sum. */
export function powsum(n, p) {
  const N = typeof n === 'bigint' ? n : BigInt(n);
  return powerSums(N + 1n, p)[p];
}

/** Bernoulli numbers B_0..B_m (B_1 = -1/2), exact, for the HP error bounds and docs. */
export function bernoulli(m) {
  const B = [new Rat(1n, 1n)];
  for (let k = 1; k <= m; k++) {
    let acc = new Rat(0n, 1n);
    for (let j = 0; j < k; j++) acc = acc.add(B[j].mulInt(smallBinom(k + 1, j)));
    B.push(acc.neg().div(Rat.int(k + 1)));
  }
  return B;
}

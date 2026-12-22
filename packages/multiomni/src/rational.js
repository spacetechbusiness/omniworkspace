/**
 * Exact rational numbers on BigInt.
 *
 * Every closed form in multiomni is computed exactly with Rat and only turned into a JS number
 * at the edge (toNumber). Integers take a fast path that skips gcd work.
 */

export function gcd(a, b) {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

export function bitLength(x) {
  if (x < 0n) x = -x;
  return x === 0n ? 0 : x.toString(2).length;
}

export class Rat {
  /** Use Rat.of for unnormalized input; the constructor trusts its arguments. */
  constructor(n, d = 1n) {
    this.n = n;
    this.d = d;
  }

  static of(n, d = 1n) {
    if (typeof n !== 'bigint') n = BigInt(n);
    if (typeof d !== 'bigint') d = BigInt(d);
    if (d === 0n) throw new RangeError('division by zero');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    if (d !== 1n) {
      const g = gcd(n, d);
      if (g !== 1n) {
        n /= g;
        d /= g;
      }
    }
    return new Rat(n, d);
  }

  static int(n) {
    return new Rat(typeof n === 'bigint' ? n : BigInt(n), 1n);
  }

  get isInt() {
    return this.d === 1n;
  }

  isZero() {
    return this.n === 0n;
  }

  sign() {
    return this.n > 0n ? 1 : this.n < 0n ? -1 : 0;
  }

  add(o) {
    if (this.d === 1n && o.d === 1n) return new Rat(this.n + o.n, 1n);
    return Rat.of(this.n * o.d + o.n * this.d, this.d * o.d);
  }

  sub(o) {
    if (this.d === 1n && o.d === 1n) return new Rat(this.n - o.n, 1n);
    return Rat.of(this.n * o.d - o.n * this.d, this.d * o.d);
  }

  mul(o) {
    if (this.d === 1n && o.d === 1n) return new Rat(this.n * o.n, 1n);
    return Rat.of(this.n * o.n, this.d * o.d);
  }

  mulInt(k) {
    const b = typeof k === 'bigint' ? k : BigInt(k);
    if (this.d === 1n) return new Rat(this.n * b, 1n);
    return Rat.of(this.n * b, this.d);
  }

  div(o) {
    if (o.n === 0n) throw new RangeError('division by zero');
    return Rat.of(this.n * o.d, this.d * o.n);
  }

  neg() {
    return new Rat(-this.n, this.d);
  }

  abs() {
    return this.n < 0n ? new Rat(-this.n, this.d) : this;
  }

  inv() {
    if (this.n === 0n) throw new RangeError('division by zero');
    return this.n < 0n ? new Rat(-this.d, -this.n) : new Rat(this.d, this.n);
  }

  /** Integer power (negative allowed). */
  pow(k) {
    let e = typeof k === 'bigint' ? k : BigInt(k);
    if (e === 0n) return R1;
    if (e < 0n) return this.inv().pow(-e);
    if (e === 1n) return this;
    return new Rat(this.n ** e, this.d ** e);
  }

  cmp(o) {
    if (this.d === o.d) return this.n < o.n ? -1 : this.n > o.n ? 1 : 0;
    const l = this.n * o.d;
    const r = o.n * this.d;
    return l < r ? -1 : l > r ? 1 : 0;
  }

  eq(o) {
    return this.n === o.n && this.d === o.d;
  }

  lt(o) {
    return this.cmp(o) < 0;
  }

  le(o) {
    return this.cmp(o) <= 0;
  }

  /** Floor as BigInt. */
  floor() {
    if (this.d === 1n) return this.n;
    const q = this.n / this.d;
    return this.n < 0n && q * this.d !== this.n ? q - 1n : q;
  }

  toNumber() {
    const { n, d } = this;
    if (d === 1n) return Number(n);
    const nb = bitLength(n);
    const db = bitLength(d);
    if (nb < 1000 && db < 1000) return Number(n) / Number(d);
    // Keep 64 significant bits of each side, then scale back.
    const sn = Math.max(0, nb - 64);
    const sd = Math.max(0, db - 64);
    return (Number(n >> BigInt(sn)) / Number(d >> BigInt(sd))) * 2 ** (sn - sd);
  }

  /** log2 of |x|, approximate (used only to guess exponents that are then checked exactly). */
  log2Abs() {
    const n = this.n < 0n ? -this.n : this.n;
    if (n === 0n) return -Infinity;
    const l = (x) => {
      const b = bitLength(x);
      const s = Math.max(0, b - 60);
      return Math.log2(Number(x >> BigInt(s))) + s;
    };
    return l(n) - l(this.d);
  }

  toString() {
    return this.d === 1n ? this.n.toString() : `${this.n}/${this.d}`;
  }

  /** JSON: a plain number when that is exact, otherwise the string "p/q" or a big integer string. */
  toJSON() {
    if (this.d === 1n) {
      const x = Number(this.n);
      return Number.isSafeInteger(x) ? x : this.n.toString();
    }
    // Short decimals (denominator 2^a 5^b with small exponents) round-trip through JSON numbers.
    const x = this.toNumber();
    if (Number.isFinite(x) && sameDecimal(this, x)) return x;
    return this.toString();
  }
}

function sameDecimal(r, x) {
  try {
    return parseDecimal(String(x)).eq(r);
  } catch {
    return false;
  }
}

export const R0 = new Rat(0n, 1n);
export const R1 = new Rat(1n, 1n);

const DEC = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** Parse a decimal string ("12", "-3.25", "1e-7") exactly. Throws on bad input. */
export function parseDecimal(s) {
  const m = DEC.exec(s);
  if (!m || (!m[2] && !m[3])) throw new SyntaxError(`not a number: ${s}`);
  const frac = m[3] || '';
  const exp = (m[4] ? parseInt(m[4], 10) : 0) - frac.length;
  if (Math.abs(exp) > 4000) throw new RangeError('exponent too large');
  let n = BigInt((m[2] || '0') + frac);
  if (m[1] === '-') n = -n;
  return exp >= 0 ? new Rat(n * 10n ** BigInt(exp), 1n) : Rat.of(n, 10n ** BigInt(-exp));
}

/**
 * Read anything number-like exactly: Rat, bigint, number (read as its shortest decimal, so 0.1 is
 * 1/10), "p/q" strings and decimal strings.
 */
export function toExact(x) {
  if (x instanceof Rat) return x;
  if (typeof x === 'bigint') return new Rat(x, 1n);
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) throw new RangeError(`not a finite number: ${x}`);
    if (Number.isSafeInteger(x)) return new Rat(BigInt(x), 1n);
    return parseDecimal(String(x));
  }
  if (typeof x === 'string') {
    const s = x.trim();
    const slash = s.indexOf('/');
    if (slash > 0) {
      const p = parseDecimal(s.slice(0, slash).trim());
      const q = parseDecimal(s.slice(slash + 1).trim());
      return p.div(q);
    }
    return parseDecimal(s);
  }
  if (x && typeof x === 'object' && 'n' in x && 'd' in x) return Rat.of(BigInt(x.n), BigInt(x.d));
  throw new TypeError(`cannot read ${typeof x} as a number`);
}

/** Like toExact but returns null instead of throwing (for parsing CSV cells). */
export function tryExact(x) {
  try {
    return toExact(x);
  } catch {
    return null;
  }
}

/** Number or Rat to JS number. */
export function num(x) {
  return x instanceof Rat ? x.toNumber() : Number(x);
}

export function lcm(a, b) {
  return (a / gcd(a, b)) * b;
}

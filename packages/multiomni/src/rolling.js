/**
 * Rolling multi-omni rules for live signals (hand tracking, sensors): the last n samples of a
 * signal v(t) are held as ONE rule, an AP in time  v(t) ~ a + h t, plus exceptions (residuals).
 *
 * The rule comes from power sums kept up to date in O(1) per sample (add the new sample's terms,
 * subtract the oldest's), the same power-sum identities the exact engine uses, here in floating
 * point because a camera frame cannot wait for BigInt:
 *
 *   S0 = n,  St = sum t,  Stt = sum t^2,  Sv = sum v,  Stv = sum t v,  Svv = sum v^2
 *   h  = (n Stv - St Sv) / (n Stt - St^2)                 slope: the velocity of the rule
 *   a  = (Sv - h St) / n                                  intercept
 *   SSE = Svv - a Sv - h Stv                              residual energy: the exceptions
 *   sigma^2 = SSE / (n - 2)                               jitter (tremor) around the rule
 *
 * Times are kept relative to a base that is moved forward (and the sums rebuilt from the ring,
 * O(n)) once they grow large, so the sums never lose precision.
 */

/** Fixed-capacity ring buffer of numbers: push O(1), drops the oldest when full. */
export class RingBuffer {
  constructor(capacity) {
    if (!(capacity >= 1)) throw new RangeError('capacity must be at least 1');
    this.cap = capacity;
    this.buf = new Float64Array(capacity);
    this.start = 0;
    this.size = 0;
  }

  /** Push a value; returns the value that fell out, or undefined. */
  push(v) {
    let out;
    if (this.size === this.cap) {
      out = this.buf[this.start];
      this.buf[this.start] = v;
      this.start = (this.start + 1) % this.cap;
    } else {
      this.buf[(this.start + this.size) % this.cap] = v;
      this.size++;
    }
    return out;
  }

  /** i-th oldest (0) .. newest (size - 1). */
  at(i) {
    return this.buf[(this.start + i) % this.cap];
  }

  clear() {
    this.start = 0;
    this.size = 0;
  }
}

/**
 * The AP rule over a sliding window of (t, v) samples, in O(1) per sample.
 * rule() -> { n, a, h, sigma, value(t) }; value at the newest time is the lag-free estimate.
 */
export class RollingRule {
  constructor(window = 8) {
    this.t = new RingBuffer(window);
    this.v = new RingBuffer(window);
    this.reset();
  }

  reset() {
    this.t.clear();
    this.v.clear();
    this.base = null;
    this.St = this.Stt = this.Sv = this.Stv = this.Svv = 0;
  }

  get n() {
    return this.t.size;
  }

  _add(t, v, sign) {
    this.St += sign * t;
    this.Stt += sign * t * t;
    this.Sv += sign * v;
    this.Stv += sign * t * v;
    this.Svv += sign * v * v;
  }

  _rebuild() {
    this.St = this.Stt = this.Sv = this.Stv = this.Svv = 0;
    for (let i = 0; i < this.t.size; i++) this._add(this.t.at(i), this.v.at(i), 1);
  }

  /** Add a sample at time tAbs (any unit, e.g. ms). */
  push(tAbs, v) {
    if (this.base === null) this.base = tAbs;
    let t = tAbs - this.base;
    if (Math.abs(t) > 1e6) {
      // move the time origin forward, rebuild the sums from the ring (rare)
      const shift = t;
      for (let i = 0; i < this.t.size; i++) this.t.buf[(this.t.start + i) % this.t.cap] -= shift;
      this.base = tAbs;
      t = 0;
      this._rebuild();
    }
    const full = this.t.size === this.t.cap;
    const oldT = full ? this.t.at(0) : 0;
    const oldV = full ? this.v.at(0) : 0;
    this.t.push(t);
    this.v.push(v);
    if (full) this._add(oldT, oldV, -1);
    this._add(t, v, 1);
  }

  /** The AP rule of the window and the spread of its exceptions. */
  rule() {
    const n = this.t.size;
    if (n === 0) return { n, a: 0, h: 0, sigma: 0, value: () => 0 };
    const base = this.base;
    if (n === 1) {
      const v0 = this.v.at(0);
      return { n, a: v0, h: 0, sigma: 0, value: () => v0 };
    }
    const den = n * this.Stt - this.St * this.St;
    const h = Math.abs(den) < 1e-9 ? 0 : (n * this.Stv - this.St * this.Sv) / den;
    const a = (this.Sv - h * this.St) / n;
    const sse = Math.max(0, this.Svv - a * this.Sv - h * this.Stv);
    const sigma = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
    return { n, a, h, sigma, value: (tAbs) => a + h * (tAbs - base) };
  }

  /** The newest sample's time (absolute). */
  get lastT() {
    return this.t.size ? this.t.at(this.t.size - 1) + this.base : null;
  }
}

/** Running mean / variance of a window from S0, S1, S2 (O(1) per sample). */
export class RollingMoments {
  constructor(window = 8) {
    this.ring = new RingBuffer(window);
    this.s1 = 0;
    this.s2 = 0;
  }

  push(v) {
    const out = this.ring.push(v);
    if (out !== undefined) {
      this.s1 -= out;
      this.s2 -= out * out;
    }
    this.s1 += v;
    this.s2 += v * v;
  }

  get mean() {
    return this.ring.size ? this.s1 / this.ring.size : 0;
  }

  get variance() {
    const n = this.ring.size;
    return n > 1 ? Math.max(0, (this.s2 - (this.s1 * this.s1) / n) / (n - 1)) : 0;
  }

  /** Median of the window (small windows: copy and sort). */
  median() {
    const n = this.ring.size;
    if (!n) return NaN;
    const a = Array.from({ length: n }, (_, i) => this.ring.at(i)).sort((x, y) => x - y);
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }

  clear() {
    this.ring.clear();
    this.s1 = 0;
    this.s2 = 0;
  }
}

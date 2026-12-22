/**
 * Finger-snap detector for microphone frames (Web Audio AnalyserNode time-domain data).
 *
 * A snap is a click: (1) energy jumps far above the room's noise floor within one frame,
 * (2) the burst is bright, i.e. most of its energy is high-frequency (first-difference energy vs
 * signal energy, ~0 for low tones, ~2 for white noise), and (3) it dies away fast: within
 * `decayMs` the energy falls below `decayTo` of the peak. Speech and music fail (3), thumps and
 * bass fail (2), a steady fan fails (1). The decision is made after the decay window, so a
 * detection is reported ~120 ms after the snap.
 */
export class SnapDetector {
  constructor({ sampleRate = 48000, onsetRatio = 8, minLevel = 0.02, brightness = 0.35, decayMs = 120, decayTo = 0.2, cooldownMs = 450 } = {}) {
    Object.assign(this, { sampleRate, onsetRatio, minLevel, brightness, decayMs, decayTo, cooldownMs });
    this.reset();
  }

  reset() {
    this.floor = null;
    this.cand = null;
    this.last = -Infinity;
  }

  /** Features of one frame: RMS level and brightness (HF energy ratio). */
  static features(samples) {
    let e = 0;
    let de = 0;
    let prev = samples[0] || 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      e += s * s;
      const d = s - prev;
      de += d * d;
      prev = s;
    }
    const n = Math.max(1, samples.length);
    return { rms: Math.sqrt(e / n), bright: e > 0 ? de / e : 0 };
  }

  /**
   * @param {Float32Array|number[]} samples one frame, values in [-1, 1]
   * @param {number} tMs frame time
   * @returns {{snap: boolean, rms: number, bright: number, floor: number}}
   */
  update(samples, tMs) {
    const { rms, bright } = SnapDetector.features(samples);
    if (this.floor === null) this.floor = Math.max(rms, 1e-4);
    let snap = false;
    if (this.cand) {
      const c = this.cand;
      c.peak = Math.max(c.peak, rms);
      if (rms <= c.peak * this.decayTo) {
        snap = tMs - this.last > this.cooldownMs;
        if (snap) this.last = tMs;
        this.cand = null;
      } else if (tMs - c.t > this.decayMs) {
        this.cand = null; // sustained: speech, music, a long noise
        this.floor = Math.max(this.floor, rms * 0.2);
      }
    } else if (rms > this.minLevel && rms > this.floor * this.onsetRatio && bright >= this.brightness) {
      this.cand = { t: tMs, peak: rms };
    }
    // the floor follows quiet frames quickly and loud ones slowly
    if (!this.cand) this.floor += (rms - this.floor) * (rms < this.floor ? 0.3 : 0.02);
    this.floor = Math.max(this.floor, 1e-4);
    return { snap, rms, bright, floor: this.floor };
  }
}

/** Synthetic audio for tests and the e2e fake microphone. */
export function synthAudio(kind, { sampleRate = 48000, ms = 400, seed = 7, at = 100 } = {}) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
  const n = Math.round((sampleRate * ms) / 1000);
  const out = new Float32Array(n);
  const t0 = Math.round((sampleRate * at) / 1000);
  for (let i = 0; i < n; i++) {
    const t = (i - t0) / sampleRate;
    let v = rnd() * 0.004; // room noise
    if (i >= t0) {
      if (kind === 'snap') v += rnd() * 1.6 * Math.exp(-t / 0.012); // bright click, ~12 ms decay
      else if (kind === 'speech') v += 0.25 * (Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 360 * t) + 0.3 * Math.sin(2 * Math.PI * 540 * t)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t));
      else if (kind === 'thump') v += 0.8 * Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.03); // low, fast decay
      else if (kind === 'hiss') v += rnd() * 0.4; // bright but sustained
    }
    out[i] = Math.max(-1, Math.min(1, v));
  }
  return out;
}

/** Feed a signal through a detector in frames; returns detection times (ms). */
export function detectSnaps(signal, { sampleRate = 48000, frame = 512, detector } = {}) {
  const d = detector || new SnapDetector({ sampleRate });
  const hits = [];
  for (let i = 0; i + frame <= signal.length; i += frame) {
    const t = (i / sampleRate) * 1000;
    if (d.update(signal.subarray ? signal.subarray(i, i + frame) : signal.slice(i, i + frame), t).snap) hits.push(t);
  }
  return hits;
}

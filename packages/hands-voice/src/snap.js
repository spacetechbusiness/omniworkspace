/**
 * Finger-snap detector for microphone frames (Web Audio AnalyserNode time-domain data).
 *
 * A snap is a click: (1) its HIGH-FREQUENCY energy (the RMS of the first difference, which a
 * 50/60 Hz hum, a fan or a voice's low tones barely reach) jumps far above the room's floor in
 * one frame, out of a quiet frame, (2) the burst's own spectrum sits above ~1 kHz (real snaps
 * peak around 1.5–3.5 kHz), and (3) it dies away fast: within `decayMs` the high-frequency energy
 * falls below `decayTo` of its peak. Speech fails (3) or the quiet-before test (a "t" inside a
 * word follows a vowel), thumps and bass fail (2), a steady fan or hiss fails (1) or (3).
 * The decision comes after the burst has decayed, ~30–120 ms after the snap.
 */
export class SnapDetector {
  constructor({ sampleRate = 48000, onsetRatio = 6, minLevel = 0.003, minHz = 900, jump = 2.5, hpHz = 300, decayMs = 140, decayTo = 0.25, cooldownMs = 450 } = {}) {
    // brightness (first-difference energy / energy) of a pure tone at minHz: 2(1 - cos(2π f / fs))
    const brightness = 2 * (1 - Math.cos((2 * Math.PI * minHz) / sampleRate));
    Object.assign(this, { sampleRate, onsetRatio, minLevel, brightness, jump, hpHz, decayMs, decayTo, cooldownMs });
    this.reset();
  }

  reset() {
    this.floor = null; // high-frequency noise floor
    this.recent = []; // mid level of the last few frames (the quiet before a snap)
    this.cand = null;
    this.last = -Infinity;
  }

  /**
   * Features of one frame: RMS level, mid level (RMS above ~hpHz: no hum or rumble, voices kept),
   * high-frequency level (first-difference RMS) and brightness (HF energy / energy).
   */
  static features(samples, sampleRate = 48000, hpHz = 300) {
    let e = 0;
    let de = 0;
    let mean = 0;
    const n = Math.max(1, samples.length);
    for (let i = 0; i < samples.length; i++) mean += samples[i];
    mean /= n;
    const rc = 1 / (2 * Math.PI * hpHz);
    const a = rc / (rc + 1 / sampleRate); // first-order high-pass
    let prev = (samples[0] || 0) - mean;
    let y = 0;
    let me = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i] - mean;
      e += s * s;
      const d = s - prev;
      de += d * d;
      y = a * (y + d);
      me += y * y;
      prev = s;
    }
    return { rms: Math.sqrt(e / n), mid: Math.sqrt(me / n), hf: Math.sqrt(de / n), bright: e > 0 ? de / e : 0 };
  }

  /**
   * @param {Float32Array|number[]} samples one frame, values in [-1, 1]
   * @param {number} tMs frame time
   * @returns {{snap: boolean, rms: number, hf: number, bright: number, floor: number}}
   */
  update(samples, tMs) {
    const { rms, mid, hf, bright } = SnapDetector.features(samples, this.sampleRate, this.hpHz);
    if (this.floor === null) this.floor = Math.max(hf, 1e-5);
    let snap = false;
    if (this.cand) {
      const c = this.cand;
      c.peak = Math.max(c.peak, hf);
      if (hf <= c.peak * this.decayTo) {
        snap = tMs - this.last > this.cooldownMs;
        if (snap) this.last = tMs;
        this.cand = null;
      } else if (tMs - c.t > this.decayMs) {
        this.cand = null; // sustained: speech, music, a long noise
        this.floor = Math.max(this.floor, hf * 0.2);
      }
    } else if (hf > this.minLevel && hf > this.floor * this.onsetRatio && bright >= this.brightness && mid > Math.min(...this.recent, Infinity) * this.jump) {
      this.cand = { t: tMs, peak: hf };
    }
    // the floor follows quiet frames quickly and loud ones slowly
    if (!this.cand) this.floor += (hf - this.floor) * (hf < this.floor ? 0.3 : 0.02);
    this.floor = Math.max(this.floor, 1e-5);
    this.recent.push(mid);
    if (this.recent.length > 3) this.recent.shift();
    return { snap, rms, hf, bright, floor: this.floor };
  }
}

/** Synthetic audio for tests and the e2e fake microphone. */
export function synthAudio(kind, { sampleRate = 48000, ms = 400, seed = 7, at = 100, hum = 0 } = {}) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
  const n = Math.round((sampleRate * ms) / 1000);
  const out = new Float32Array(n);
  const t0 = Math.round((sampleRate * at) / 1000);
  const vowel = (t) => 0.25 * (Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 360 * t) + 0.3 * Math.sin(2 * Math.PI * 540 * t)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t));
  for (let i = 0; i < n; i++) {
    const t = (i - t0) / sampleRate;
    const ta = i / sampleRate;
    let v = rnd() * 0.004 + hum * Math.sin(2 * Math.PI * 50 * ta); // room noise (+ mains hum)
    if (i >= t0) {
      if (kind === 'snap') v += rnd() * 1.6 * Math.exp(-t / 0.012); // bright click, ~12 ms decay
      // a real snap: a ~2.2 kHz ring with some noise, ~15 ms decay, much quieter than full scale
      else if (kind === 'realsnap') v += (0.18 * Math.sin(2 * Math.PI * 2200 * t) + 0.08 * rnd()) * Math.exp(-t / 0.015);
      else if (kind === 'speech') v += vowel(t);
      // a word with a "t": vowel, a short bright burst 120 ms in, then the vowel goes on
      else if (kind === 'plosive') v += vowel(t) + (t > 0.12 && t < 0.135 ? rnd() * 0.5 * Math.exp(-(t - 0.12) / 0.006) : 0);
      else if (kind === 'thump') v += 0.8 * Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.03); // low, fast decay
      else if (kind === 'hiss') v += rnd() * 0.4; // bright but sustained
    }
    out[i] = Math.max(-1, Math.min(1, v));
  }
  return out;
}

/**
 * Feed a signal through a detector; returns detection times (ms). `hop` below `frame` overlaps the
 * frames the way the app polls its analyser (1024 samples every ~16 ms).
 */
export function detectSnaps(signal, { sampleRate = 48000, frame = 512, hop = frame, detector } = {}) {
  const d = detector || new SnapDetector({ sampleRate });
  const hits = [];
  for (let i = 0; i + frame <= signal.length; i += hop) {
    const t = ((i + frame) / sampleRate) * 1000;
    if (d.update(signal.subarray ? signal.subarray(i, i + frame) : signal.slice(i, i + frame), t).snap) hits.push(t);
  }
  return hits;
}

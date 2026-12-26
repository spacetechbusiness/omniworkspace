/**
 * Owner-only input: the registered person's hands and voice drive the app, anyone else's are
 * ignored (a crowd, a colleague leaning in, a video playing nearby).
 *
 * Two soft biometrics, both computed on the device and never sent anywhere:
 *
 *   handprint  the proportions of the hand: 15 finger-bone lengths and 4 palm lengths, in 3D,
 *              divided by the palm size. Bone lengths do not change when the hand turns or bends,
 *              so the same vector comes back for any pose. O(21) per frame, 19 numbers stored.
 *
 *   voiceprint the shape of the voice: energy in 24 log-spaced bands from 100 Hz to 6 kHz
 *              (loudness and spectral tilt removed, so the formant shape is left) and the median pitch (F0). O(F) per
 *              audio frame for F frequency bins, 25 numbers stored.
 *
 * Both are matched with a tolerance and smoothed over frames. They are a convenience gate, not a
 * lock: a lookalike hand or a good recording can pass. The lock is the passkey (see
 * docs/securityfeature.md).
 */

import { classifyPose } from './gestures.js';

const BONES = [
  // thumb
  [1, 2], [2, 3], [3, 4],
  // index, middle, ring, pinky: mcp -> pip -> dip -> tip
  [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [17, 18], [18, 19], [19, 20],
];
const PALM = [[0, 5], [0, 17], [5, 17], [0, 9]];
export const HANDPRINT_SIZE = BONES.length + PALM.length;

const d3 = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y, ((a.z || 0) - (b.z || 0)) * aspect);

/** 19 scale-free hand proportions, or null without a full hand. */
export function handprint(lm, aspect = 1) {
  if (!lm || lm.length < 21) return null;
  const palm = PALM.map(([a, b]) => d3(lm[a], lm[b], aspect));
  const size = palm.reduce((s, v) => s + v, 0);
  if (!(size > 0)) return null;
  const out = new Float32Array(HANDPRINT_SIZE);
  BONES.forEach(([a, b], i) => (out[i] = d3(lm[a], lm[b], aspect) / size));
  palm.forEach((v, i) => (out[BONES.length + i] = v / size));
  return out;
}

/** Mean relative difference of two handprints (0 = identical). O(19). */
export function handDistance(a, b) {
  if (!a || !b) return Infinity;
  let s = 0;
  for (let i = 0; i < HANDPRINT_SIZE; i++) s += Math.abs(a[i] - b[i]) / Math.max(1e-6, b[i]);
  return s / HANDPRINT_SIZE;
}

const meanOf = (prints) => {
  const mean = new Array(HANDPRINT_SIZE).fill(0);
  for (const p of prints) for (let i = 0; i < HANDPRINT_SIZE; i++) mean[i] += p[i] / prints.length;
  return mean;
};
const round = (v) => v.map((x) => +x.toFixed(5));

/**
 * Average enrolment frames (~30, the hand shown open, pointing, as a fist ...) into one profile:
 * an overall mean and a mean per pose, because a curled finger looks shorter to a camera.
 * A hand is compared with the same pose's mean when there is one. O(n·19).
 */
export function enrollHand(frames, aspect = 1) {
  const byPose = {};
  const all = [];
  for (const lm of frames) {
    const p = handprint(lm, aspect);
    if (!p) continue;
    all.push(p);
    (byPose[classifyPose(lm, aspect)] ||= []).push(p);
  }
  if (all.length < 5) return null;
  const mean = meanOf(all);
  const kept = Object.entries(byPose).filter(([k, ps]) => k !== 'unknown' && ps.length >= 2);
  const poses = Object.fromEntries(kept.map(([k, ps]) => [k, round(meanOf(ps))]));
  // how much the owner's own frames wobble around their pose mean (tracking noise)
  let wob = 0;
  let cnt = 0;
  for (const [k, ps] of kept) for (const p of ps) {
    wob += handDistance(p, poses[k]);
    cnt++;
  }
  const spread = cnt ? wob / cnt : all.reduce((s, p) => s + handDistance(p, mean), 0) / all.length;
  return { v: round(mean), poses, spread: +spread.toFixed(4), n: all.length };
}

/** Distance of one hand to the profile: against the same pose when enrolled, else the mean. */
export function ownerDistance(profile, lm, aspect = 1) {
  const p = handprint(lm, aspect);
  if (!p || !profile) return Infinity;
  const ref = profile.poses?.[classifyPose(lm, aspect)] || profile.v;
  return handDistance(p, ref);
}

/**
 * Per-hand owner gate. Each tracked hand keeps a smoothed distance to the profile; a hand is the
 * owner's once its smoothed distance falls under the threshold, and stays so while it holds.
 * Hands that do not match are dropped from the frame list before the gesture engine sees them,
 * so in a crowd only the owner's hand moves the cursor. O(h·21) per frame for h hands.
 */
export class OwnerHandGate {
  constructor(profile, { threshold = null, alpha = 0.3, maxHands = 2 } = {}) {
    this.profile = profile;
    // tight by default: three times the owner's own tracking wobble, at least 2.5 %
    this.threshold = threshold ?? Math.max(0.025, 3 * (profile?.spread || 0));
    this.alpha = alpha;
    this.maxHands = maxHands;
    this.ema = new Map();
  }

  /**
   * frames: [{landmarks, handedness}] -> only the owner's hands (closest match first).
   * A hand is judged while it shows a pose the owner enrolled (an open hand as it comes into view);
   * once it is the owner's it stays so through other signs (three fingers, horns ...) for as long
   * as it is tracked, because a curled finger changes the projected proportions. A hand that never
   * matched is never trusted, whatever sign it makes. Leaving the camera forgets the hand.
   */
  filter(frames, aspect = 1) {
    if (!this.profile) return frames;
    const keep = [];
    const seen = new Set();
    const poses = this.profile.poses;
    frames.forEach((f, i) => {
      const key = f.id ?? f.handedness ?? i;
      seen.add(key);
      const prev = this.ema.get(key);
      const enrolled = !poses || !!poses[classifyPose(f.landmarks, aspect)];
      let e = prev?.e;
      if (enrolled || !prev) {
        const d = ownerDistance(this.profile, f.landmarks, aspect);
        e = prev === undefined ? d : prev.e + this.alpha * (d - prev.e);
      }
      // hysteresis: an accepted hand is dropped only when an enrolled pose clearly disagrees
      const ok = enrolled ? e <= this.threshold || (!!prev?.ok && e <= 2 * this.threshold) : !!prev?.ok;
      this.ema.set(key, { e, ok });
      if (ok) keep.push({ f, e });
    });
    for (const k of [...this.ema.keys()]) if (!seen.has(k)) this.ema.delete(k);
    keep.sort((a, b) => a.e - b.e);
    return keep.slice(0, this.maxHands).map((k) => k.f);
  }

  /** How many hands were refused in the last frame list (for the "others ignored" hint). */
  refused(frames) {
    return Math.max(0, frames.length - this.filter(frames).length);
  }
}

// ---------------------------------------------------------------- voice

export const VOICE_BANDS = 24;
const F_LO = 100;
const F_HI = 6000;
const EDGES = Array.from({ length: VOICE_BANDS + 1 }, (_, i) => F_LO * (F_HI / F_LO) ** (i / VOICE_BANDS));

/**
 * One audio frame's band shape from an analyser's dB spectrum (getFloatFrequencyData).
 * Returns {bands, level} where bands are mean-removed dB (timbre only). O(F).
 */
export function voiceFrame(freqDb, sampleRate, fftSize = freqDb.length * 2) {
  const hz = sampleRate / fftSize;
  const sum = new Float64Array(VOICE_BANDS);
  const cnt = new Uint16Array(VOICE_BANDS);
  let b = 0;
  const first = Math.ceil(F_LO / hz);
  const last = Math.min(freqDb.length - 1, Math.floor(F_HI / hz));
  for (let i = first; i <= last; i++) {
    const f = i * hz;
    while (b < VOICE_BANDS - 1 && f >= EDGES[b + 1]) b++;
    const v = freqDb[i];
    if (Number.isFinite(v)) {
      sum[b] += v;
      cnt[b]++;
    }
  }
  const bands = new Float32Array(VOICE_BANDS);
  let mean = 0;
  let n = 0;
  for (let i = 0; i < VOICE_BANDS; i++) {
    bands[i] = cnt[i] ? sum[i] / cnt[i] : -120;
    mean += bands[i];
    n++;
  }
  mean /= n;
  // remove loudness (mean) and spectral tilt (best-fit line): what is left is the formant shape
  const c = (VOICE_BANDS - 1) / 2;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < VOICE_BANDS; i++) {
    sxy += (i - c) * (bands[i] - mean);
    sxx += (i - c) * (i - c);
  }
  const slope = sxy / sxx;
  for (let i = 0; i < VOICE_BANDS; i++) bands[i] -= mean + slope * (i - c);
  return { bands, level: mean, tilt: slope };
}

/** Pitch (Hz) of a time-domain frame by normalised autocorrelation, 70-400 Hz, or 0 if unvoiced. O(N·L). */
export function pitchOf(buf, sampleRate) {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.01) return 0;
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.min(n - 1, Math.ceil(sampleRate / 70));
  let best = 0;
  let bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    let e1 = 0;
    let e2 = 0;
    for (let i = 0; i + lag < n; i++) {
      c += buf[i] * buf[i + lag];
      e1 += buf[i] * buf[i];
      e2 += buf[i + lag] * buf[i + lag];
    }
    const r = c / Math.sqrt(e1 * e2 || 1);
    if (r > best) {
      best = r;
      bestLag = lag;
    }
  }
  return best > 0.5 && bestLag ? sampleRate / bestLag : 0;
}

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Collects voiced frames of one utterance (running sums: O(24) memory whatever its length) and
 * turns them into a sample {bands, f0, frames}.
 */
export class VoiceSampler {
  constructor({ floorDb = -85 } = {}) {
    this.floorDb = floorDb;
    this.reset();
  }
  reset() {
    this.sum = new Float64Array(VOICE_BANDS);
    this.n = 0;
    this.tilt = 0;
    this.pitches = [];
  }
  /** Add one frame: {bands, level} from voiceFrame and an optional pitch. */
  add(frame, f0 = 0) {
    if (!frame || frame.level < this.floorDb) return;
    for (let i = 0; i < VOICE_BANDS; i++) this.sum[i] += frame.bands[i];
    this.tilt += frame.tilt ?? 0;
    this.n++;
    if (f0 > 0 && this.pitches.length < 2000) this.pitches.push(f0);
  }
  sample() {
    if (this.n < 4) return null;
    return { bands: Array.from(this.sum, (v) => +(v / this.n).toFixed(3)), f0: +median(this.pitches).toFixed(1), tilt: +(this.tilt / this.n).toFixed(3), frames: this.n };
  }
}

/**
 * Near-field gate: accept only speech close to the microphone. A near voice stands well above
 * the room's noise floor and keeps its high frequencies; a far voice (across the room, the next
 * table, a loudspeaker down the hall) arrives quieter, duller (air and walls absorb the highs)
 * and smeared by echo. The floor is a slow minimum follower over all frames: O(1) per frame,
 * O(1) memory. Use the microphone with autoGainControl off so levels stay comparable.
 */
export class NearFieldGate {
  constructor({ minSnrDb = 14, minBright = -4, profile = null, riseDb = 0.02 } = {}) {
    // with an enrolled voice, "bright enough" is relative to the owner's own close-up voice
    Object.assign(this, { minSnrDb, minBright: profile?.tilt != null ? profile.tilt - 1 : minBright, riseDb });
    this.floor = null;
    this.resetUtterance();
  }
  resetUtterance() {
    this.n = 0;
    this.snr = 0;
    this.bright = 0;
    this.near = 0;
  }
  /** One frame from voiceFrame: tracks the floor and scores the frame. Returns true if it is near. */
  add(frame) {
    if (!frame) return false;
    const lv = frame.level;
    // the floor drops at once to a quieter frame and creeps up slowly (minimum statistics)
    this.floor = this.floor === null ? lv : lv < this.floor ? lv : this.floor + this.riseDb;
    const snr = lv - this.floor;
    if (snr < 6) return false; // silence or the room: not part of the utterance
    this.n++;
    this.snr += snr;
    this.bright += frame.tilt ?? 0;
    const near = snr >= this.minSnrDb && (frame.tilt ?? 0) >= this.minBright;
    if (near) this.near++;
    return near;
  }
  /** Verdict for the utterance so far: most voiced frames must be near. */
  verdict() {
    if (!this.n) return { near: false, snr: 0, bright: 0, share: 0 };
    const share = this.near / this.n;
    return { near: share >= 0.6, snr: +(this.snr / this.n).toFixed(1), bright: +(this.bright / this.n).toFixed(2), share: +share.toFixed(2) };
  }
}

const cosine = (a, b) => {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < VOICE_BANDS; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb || 1);
};

/** Average several enrolment samples (say the passphrase three times) into one voiceprint. */
export function enrollVoice(samples) {
  const ok = samples.filter(Boolean);
  if (ok.length < 2) return null;
  const bands = new Array(VOICE_BANDS).fill(0);
  for (const s of ok) for (let i = 0; i < VOICE_BANDS; i++) bands[i] += s.bands[i] / ok.length;
  const f0s = ok.map((s) => s.f0).filter((f) => f > 0);
  const f0 = f0s.length ? median(f0s) : 0;
  const self = Math.min(...ok.map((s) => cosine(s.bands, bands)));
  const tilt = median(ok.map((s) => s.tilt ?? 0));
  return { bands: bands.map((v) => +v.toFixed(3)), f0: +f0.toFixed(1), tilt: +tilt.toFixed(3), self: +self.toFixed(3), n: ok.length };
}

/**
 * Does this utterance sound like the owner? Timbre (cosine of band shapes) and pitch (within
 * ~4 semitones) must both agree. O(24).
 */
export function matchVoice(profile, sample, { minCosine = 0.86, maxSemitones = 4 } = {}) {
  if (!profile || !sample) return { ok: false, score: 0, semitones: Infinity, reason: 'no sample' };
  const score = cosine(profile.bands, sample.bands);
  const semitones = profile.f0 > 0 && sample.f0 > 0 ? Math.abs(12 * Math.log2(sample.f0 / profile.f0)) : 0;
  const ok = score >= minCosine && semitones <= maxSemitones;
  return { ok, score: +score.toFixed(3), semitones: +semitones.toFixed(2), reason: ok ? 'match' : score < minCosine ? 'timbre' : 'pitch' };
}

/**
 * A synthetic speaker for tests and the fake microphone: a source-filter voice (harmonics of f0
 * shaped by formant peaks), returned as one dB spectrum frame.
 */
export function syntheticVoiceFrame({ f0 = 140, formants = [500, 1500, 2500], bins = 1024, sampleRate = 48000, jitter = 0, distance = 0.3 } = {}) {
  // distance in metres: -6 dB per doubling past 0.3 m, and air/room absorb the highs (duller)
  const fall = -20 * Math.log10(Math.max(1, distance / 0.3));
  const dull = Math.max(0, Math.log2(distance / 0.3)) * 4;
  const hz = sampleRate / (bins * 2);
  const out = new Float32Array(bins);
  const f = f0 * (1 + jitter);
  for (let i = 0; i < bins; i++) {
    const fr = i * hz;
    const h = fr / f;
    const harm = Math.exp(-((h - Math.round(h)) ** 2) / 0.02); // peaks at the harmonics
    let env = 0;
    for (const fm of formants) env += Math.exp(-(((fr - fm) / (fm * 0.18)) ** 2));
    const tilt = -12 * Math.log2(Math.max(fr, 50) / 100); // -12 dB per octave
    out[i] = -10 + fall + tilt - dull * Math.log2(Math.max(fr, 100) / 100) + 20 * Math.log10(1e-3 + harm * (0.15 + env));
  }
  return out;
}

/**
 * Evidence-based hand exercises, offered gently inside the workspace (never required, no streaks):
 *
 *  - Hand-paced slow breathing: open the hand to breathe in, close it to breathe out, ~6 breaths a
 *    minute (resonance-frequency breathing; Lehrer & Gevirtz 2014, Zaccaro et al. 2018). The camera
 *    measures how well the hand follows the pacer; it does not measure the heart.
 *  - Finger-to-thumb opposition sequences: the motor-sequence task of Karni et al. 1995 (Nature).
 *    The camera detects each thumb-to-fingertip touch and times the sequence.
 *  - Micro-break suggestion after long focus (Albulescu et al. 2022 meta-analysis).
 * See research.md for the citations and what is deliberately left out.
 */
import { LM, distance2d, handSpan, syntheticHand } from './gestures.js';

const TIPS = [LM.INDEX_TIP, LM.MIDDLE_TIP, LM.RING_TIP, LM.PINKY_TIP];
export const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** 0 = closed fist, 1 = fully open hand (fingertip reach from the wrist, size-invariant). */
export function handOpenness(lm, aspect = 1) {
  const span = handSpan(lm, aspect);
  const reach = TIPS.reduce((s, i) => s + distance2d(lm[LM.WRIST], lm[i], aspect), 0) / TIPS.length / span;
  return clamp01((reach - 0.95) / (2.0 - 0.95));
}

/**
 * Breathing pacer. level(t) is the target openness: a smooth cosine from 0 (exhaled) to 1
 * (inhaled). Feed measured openness to get adherence (1 = the hand followed perfectly).
 */
export class BreathPacer {
  constructor({ bpm = 6, inhale = 0.4 } = {}) {
    this.period = 60000 / bpm;
    this.inhale = inhale; // share of the cycle spent breathing in (a longer out-breath)
    this.reset();
  }

  reset(t0 = 0) {
    this.t0 = t0;
    this.err = 0;
    this.n = 0;
  }

  target(t) {
    const c = ((((t - this.t0) % this.period) + this.period) % this.period) / this.period;
    const inhaling = c < this.inhale;
    const p = inhaling ? c / this.inhale : (c - this.inhale) / (1 - this.inhale);
    const level = inhaling ? (1 - Math.cos(Math.PI * p)) / 2 : (1 + Math.cos(Math.PI * p)) / 2;
    return { phase: inhaling ? 'in' : 'out', progress: p, level, breaths: Math.floor((t - this.t0) / this.period) };
  }

  /** @returns {{target, openness, adherence}} adherence is the running mean of 1 - |gap|. */
  update(t, openness) {
    const tg = this.target(t);
    if (openness !== null && openness !== undefined) {
      this.err += Math.abs(tg.level - openness);
      this.n++;
    }
    return { ...tg, openness, adherence: this.n ? 1 - this.err / this.n : null };
  }
}

/**
 * Finger-to-thumb opposition sequence (index -> middle -> ring -> pinky by default). A touch is
 * the thumb tip within touchRatio * hand span of a fingertip; it must be released (beyond
 * releaseRatio) before the next touch counts, so holding still does not repeat.
 */
export class OppositionSequence {
  constructor({ order = FINGERS, touchRatio = 0.3, releaseRatio = 0.45 } = {}) {
    Object.assign(this, { order, touchRatio, releaseRatio });
    this.reset();
  }

  reset() {
    this.i = 0;
    this.touching = null;
    this.started = null;
    this.sequences = 0;
    this.errors = 0;
    this.times = [];
  }

  update(lm, t, aspect = 1) {
    const span = handSpan(lm, aspect);
    const d = TIPS.map((tip) => distance2d(lm[LM.THUMB_TIP], lm[tip], aspect) / span);
    const k = d.indexOf(Math.min(...d));
    if (this.touching !== null) {
      if (d[this.touching] > this.releaseRatio) this.touching = null;
      return { event: null, next: this.order[this.i], sequences: this.sequences };
    }
    if (d[k] >= this.touchRatio) return { event: null, next: this.order[this.i], sequences: this.sequences };
    this.touching = k;
    const finger = FINGERS[k];
    const want = this.order[this.i];
    if (finger !== want) {
      this.errors++;
      return { event: 'wrong', finger, next: want, sequences: this.sequences };
    }
    if (this.i === 0) this.started = t;
    this.i++;
    if (this.i === this.order.length) {
      this.i = 0;
      this.sequences++;
      this.times.push(t - this.started);
      return { event: 'sequence', finger, ms: t - this.started, next: this.order[0], sequences: this.sequences };
    }
    return { event: 'touch', finger, next: this.order[this.i], sequences: this.sequences };
  }

  stats() {
    const n = this.times.length;
    return { sequences: this.sequences, errors: this.errors, bestMs: n ? Math.min(...this.times) : null, meanMs: n ? this.times.reduce((a, b) => a + b, 0) / n : null };
  }
}

/** Suggest a short break after `everyMin` minutes of active use since the last one. */
export function breakDue({ activeMs, sinceBreakMs, everyMin = 50 }) {
  return activeMs >= 10 * 60000 && sinceBreakMs >= everyMin * 60000;
}

// ---------------------------------------------------------------- synthetic hands for tests

/** A hand part-way between a fist (0) and open (1). */
export function syntheticOpenness(level, opts = {}) {
  const a = syntheticHand('fist', opts);
  const b = syntheticHand('open', opts);
  return a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * level, y: p.y + (b[i].y - p.y) * level, z: 0 }));
}

/** An open hand with the thumb tip touching one fingertip (or null: thumb away). */
export function syntheticOpposition(finger, opts = {}) {
  const lm = syntheticHand('open', opts);
  if (finger) {
    const tip = lm[TIPS[FINGERS.indexOf(finger)]];
    const s = opts.size ?? 0.18;
    lm[4] = { x: tip.x - 0.03 * s, y: tip.y + 0.05 * s, z: 0 };
  }
  return lm;
}

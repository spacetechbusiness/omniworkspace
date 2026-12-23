/**
 * Adaptive hand ergonomics: the hidden layer under the ordinary gestures. Nothing here is shown
 * as a feature; it quietly tunes the HandEngine so that air interaction stays accurate, inclusive
 * and kind to the body over a long session. Each rule is grounded in published work (research.md):
 *
 *  - Arm fatigue ("gorilla arm"): Consumed Endurance (Hincapie-Ramos et al. 2014) estimates the
 *    shoulder load from how high the hand is held, using Rohmert's endurance curve. As load builds,
 *    the active input zone drifts down and the control-display gain rises a little, so the same
 *    reach needs a lower, smaller arm movement. Rest (hands down) recovers it.
 *  - Speed-accuracy (Fitts 1954) and self-calibration: dwell time adapts to the person's own error
 *    rate. A hand press undone within a few seconds counts as a slip and lengthens the dwell; a run
 *    of clean presses shortens it. People get the pace their motor control supports.
 *  - Deliberate action (metacognitive monitoring, the "stop and think" of Flavell 1979): controls
 *    that destroy or lock things need a longer, steadier hold than navigation.
 *  - Tremor-inclusive pointing: resting jitter is measured; target tolerance and cursor smoothing
 *    (the 1-euro filter of Casiez et al. 2012) grow with it, so unsteady hands still hit targets.
 *  - Bimanual balance: both hands are first-class; the engine follows whichever hand is working,
 *    and two-hand stretch is the natural way to zoom (bilateral coordination).
 */

export const COMFORT_DEFAULTS = { holdMs: 650, minHoldMs: 450, maxHoldMs: 1100, tolerance: 10, slipWindowMs: 2500 };

/** Rohmert-style endurance time (seconds) for a force fraction f (0..1) of maximum. */
export function enduranceTime(f) {
  const pct = f * 100;
  if (pct <= 15) return Infinity; // below ~15% of maximum the load is sustainable
  return 1236.5 / (pct - 15) ** 0.618 - 72.5;
}

/**
 * Shoulder load fraction from hand height in the camera image (y: 0 top .. 1 bottom). A hand at
 * the bottom of the frame (arm resting) is ~10%; a hand at the top (arm raised) ~50%.
 */
export function shoulderLoad(y) {
  const elev = Math.max(0, Math.min(1, (0.9 - y) / 0.8));
  return 0.1 + 0.4 * elev;
}

export class ComfortModel {
  constructor(opts = {}) {
    this.o = { ...COMFORT_DEFAULTS, ...opts };
    this.reset();
  }

  /** New base timings (the hand sensitivity level); learnt fatigue and tremor are kept. */
  configure({ holdMs, minHoldMs, maxHoldMs, tolerance } = {}) {
    Object.assign(this.o, Object.fromEntries(Object.entries({ holdMs, minHoldMs, maxHoldMs, tolerance }).filter(([, v]) => v !== undefined)));
    this.holdMs = this.o.holdMs;
    this.clean = 0;
  }

  reset() {
    this.ce = 0; // consumed endurance, 0..1+ (fraction of endurance used)
    this.holdMs = this.o.holdMs;
    this.clean = 0;
    this.lastPress = -Infinity;
    this.jitter = 0;
    this.prev = null;
    this.lastT = null;
    this.presses = 0;
    this.slips = 0;
  }

  /**
   * Feed one frame. hand: {x, y} normalised image coords of the working hand, or null.
   * moving: true while a gesture is in progress (no jitter sampling then).
   * Returns the current tuning for the engine.
   */
  update(hand, t, { moving = false } = {}) {
    const dt = this.lastT === null ? 0 : Math.min(0.25, (t - this.lastT) / 1000);
    this.lastT = t;
    if (hand) {
      const f = shoulderLoad(hand.y);
      const et = enduranceTime(f);
      // load accumulates while the arm is raised, and recovers (faster) while it is low
      if (Number.isFinite(et)) this.ce += dt / Math.max(10, et);
      else this.ce = Math.max(0, this.ce - dt / 60);
      if (!moving && this.prev) {
        const d = Math.hypot(hand.x - this.prev.x, hand.y - this.prev.y);
        // jitter: slow average of small frame-to-frame movement (large moves are intent, not tremor)
        if (d < 0.02) this.jitter += (d - this.jitter) * 0.05;
      }
      this.prev = { x: hand.x, y: hand.y };
    } else {
      this.ce = Math.max(0, this.ce - dt / 20); // hands down: rest
      this.prev = null;
    }
    return this.tuning();
  }

  /** Engine parameters for the current state. */
  tuning() {
    const load = Math.min(1, this.ce / 0.6);
    // input zone: the camera rectangle that maps onto the whole screen. It drifts downward and
    // shrinks slightly with load, so reaching the top of the screen needs a lower arm.
    const shrink = 0.12 * load;
    const drop = 0.14 * load;
    const zone = { x0: 0.04 + shrink / 2, x1: 0.96 - shrink / 2, y0: 0.04 + drop + shrink / 2, y1: Math.min(1, 0.96 + drop - shrink / 2) };
    const tremor = Math.min(1, this.jitter / 0.004); // 0 steady .. 1 strong resting tremor
    return {
      holdMs: Math.round(this.holdMs),
      tolerance: Math.round(this.o.tolerance + 22 * tremor),
      smoothing: { minCutoff: 1.2 - 0.7 * tremor, beta: 0.02 },
      zone,
      load,
    };
  }

  /** A press made by hand (dwell, pinch or push). */
  notePress(t) {
    this.lastPress = t;
    this.presses++;
    this.clean++;
    if (this.clean >= 5) {
      this.holdMs = Math.max(this.o.minHoldMs, this.holdMs - 30);
      this.clean = 0;
    }
  }

  /** An undo: if it follows a hand press closely, the press was probably a slip. */
  noteUndo(t) {
    if (t - this.lastPress <= this.o.slipWindowMs) {
      this.slips++;
      this.clean = 0;
      this.holdMs = Math.min(this.o.maxHoldMs, this.holdMs + 80);
    }
  }

  /** Hold time for a target: deliberate (destructive) controls need ~1.6x. */
  holdFor(target) {
    return target?.deliberate ? Math.round(this.holdMs * 1.6) : this.holdMs;
  }
}

/** Map a normalised camera point through the input zone onto 0..1 (clamped). */
export function mapZone(p, zone) {
  return {
    x: Math.max(0, Math.min(1, (p.x - zone.x0) / (zone.x1 - zone.x0))),
    y: Math.max(0, Math.min(1, (p.y - zone.y0) / (zone.y1 - zone.y0))),
  };
}

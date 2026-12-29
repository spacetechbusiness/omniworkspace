import { RollingRule, RollingMoments } from '@omni/multiomni';
import { mapZone } from './ergonomics.js';
/**
 * Hand gestures, ported from AirDraw (andrometocsglobal/humangeusterliveapp, MIT, Andrometocs
 * Global) and extended with depth (3D) sensing for Omni Workspace.
 *
 * The AirDraw rules, kept as they were:
 *   - ONE gesture acts: the pinch. What it does is decided by the hand MODE (select, move, zoom,
 *     scroll, draw). A hand held wrongly does nothing at all.
 *   - Pinch = thumb-index distance / hand span (wrist -> middle knuckle), so it is depth invariant.
 *     Starts <= 0.34, ends >= 0.46 (hysteresis), a change must hold 2 frames, and the index finger
 *     must reach out (> 1.3 spans) so a fist never reads as a pinch.
 *   - The cursor is the index fingertip alone (the thumb is a pure button); whole-hand motion uses
 *     the palm centre. 1-euro filtering with a clamped dt.
 *   - Two held signs only: thumbs up (board takes the screen) and thumbs down (camera back).
 *   - Air touch: rest the cursor on a control (dwell) to press it; a pinch presses at once.
 *   - Two-hand stretch: anchored at the grab, so a long gesture cannot drift.
 *
 * Precision rules taken back from AirDraw (they are why its hands feel exact):
 *   - Each hand is followed by WHERE it is, not by MediaPipe's Left/Right label. The label can
 *     flip between frames, and a flip used to drop the window the hand was carrying.
 *   - The pinch detector only sees the thumb-index ratio while the index finger reaches out. Inside
 *     a fist the tips touch too, so without this gate a fist could pick up a window.
 *   - A pinch is only "pinch" once the detector's hysteresis agrees; before that it is "point".
 *   - Held signs count only while the hand is still: a hand moving between shapes never signs.
 *
 * The gesture vocabulary is the spatial-interface one (point to aim, pinch to grab, two hands to
 * stretch, flick to page, push to press). It is listed in GESTURES below and in docs/gestures.md.
 *
 * Added here (3D space sensing):
 *   - depth: the hand span relative to its calibrated rest span gives a z estimate (closer = >1),
 *     smoothed with a 1-euro filter. MediaPipe's own z is relative to the wrist, not the camera.
 *   - push-to-press: a quick push toward the screen (span grows >= 14 % within 240 ms) while
 *     pointing presses the control under the cursor, like tapping glass.
 *   - depth zoom: in zoom mode a pinch zooms with the hand's distance as well as its height.
 */

export const LM = {
  WRIST: 0, THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_TIP: 20,
};

export const DEFAULT_PINCH = { onThreshold: 0.34, offThreshold: 0.46, frames: 2 };

export function distance2d(a, b, aspect = 1) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

export function handSpan(lm, aspect = 1) {
  const s = distance2d(lm[LM.WRIST], lm[LM.MIDDLE_MCP], aspect);
  return s > 1e-4 ? s : 1e-4;
}

export function pinchRatio(lm, aspect = 1) {
  if (!lm || lm.length < 21) return Infinity;
  return distance2d(lm[LM.THUMB_TIP], lm[LM.INDEX_TIP], aspect) / handSpan(lm, aspect);
}

/** The pen tip / cursor: index fingertip (bias 1), mirrored for a selfie view. */
export function pinchPoint(lm, mirrored = true, bias = 1) {
  const t = lm[LM.THUMB_TIP];
  const i = lm[LM.INDEX_TIP];
  const x = t.x * (1 - bias) + i.x * bias;
  const y = t.y * (1 - bias) + i.y * bias;
  return { x: mirrored ? 1 - x : x, y };
}

/** Palm centre (wrist + knuckle row): stable while fingers open and close. */
export function palmPoint(lm, mirrored = true) {
  const ids = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.PINKY_MCP];
  let x = 0;
  let y = 0;
  for (const id of ids) {
    x += lm[id].x;
    y += lm[id].y;
  }
  x /= ids.length;
  y /= ids.length;
  return { x: mirrored ? 1 - x : x, y };
}

/**
 * Undo `object-fit: cover`: landmarks are normalized to the camera frame, the preview is cropped
 * to the element. Maps a normalized frame point to element pixels.
 */
export function coverMap(p, video, box) {
  const vw = video.w || 1;
  const vh = video.h || 1;
  const scale = Math.max(box.w / vw, box.h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  return { x: p.x * dw - (dw - box.w) / 2, y: p.y * dh - (dh - box.h) / 2 };
}

// ---------------------------------------------------------------- poses

const FINGERS = [
  ['index', LM.INDEX_TIP, LM.INDEX_PIP],
  ['middle', LM.MIDDLE_TIP, LM.MIDDLE_PIP],
  ['ring', LM.RING_TIP, LM.RING_PIP],
  ['pinky', LM.PINKY_TIP, LM.PINKY_PIP],
];

export function isThumbExtended(lm, aspect = 1) {
  const anchor = lm[LM.PINKY_MCP];
  return distance2d(lm[LM.THUMB_TIP], anchor, aspect) > distance2d(lm[LM.THUMB_IP], anchor, aspect) * 1.08;
}

export function fingerStates(lm, aspect = 1) {
  const wrist = lm[LM.WRIST];
  const s = { thumb: false, index: false, middle: false, ring: false, pinky: false };
  for (const [k, tip, pip] of FINGERS) s[k] = distance2d(wrist, lm[tip], aspect) > distance2d(wrist, lm[pip], aspect) * 1.15;
  s.thumb = isThumbExtended(lm, aspect);
  return s;
}

export function thumbDirection(lm, aspect = 1) {
  const rise = (lm[LM.THUMB_MCP].y - lm[LM.THUMB_TIP].y) / handSpan(lm, aspect);
  if (rise > 0.45) return 'up';
  if (rise < -0.45) return 'down';
  return 'side';
}

export function indexReach(lm, aspect = 1) {
  return distance2d(lm[LM.WRIST], lm[LM.INDEX_TIP], aspect) / handSpan(lm, aspect);
}

/** 'pinch' | 'fist' | 'point' | 'peace' | 'three' | 'open' | 'thumbs-up' | 'thumbs-down' | 'horns' | 'pinky' | 'call' | 'unknown' | 'none'. O(21) per frame. */
export function classifyPose(lm, aspect = 1) {
  if (!lm || lm.length < 21) return 'none';
  if (pinchRatio(lm, aspect) <= DEFAULT_PINCH.onThreshold && indexReach(lm, aspect) > 1.3) return 'pinch';
  const f = fingerStates(lm, aspect);
  if (!f.index && !f.middle && !f.ring && !f.pinky) {
    if (!f.thumb) return 'fist';
    const dir = thumbDirection(lm, aspect);
    return dir === 'up' ? 'thumbs-up' : dir === 'down' ? 'thumbs-down' : 'unknown';
  }
  if (f.index && !f.middle && !f.ring && !f.pinky) return 'point';
  if (f.index && f.middle && !f.ring && !f.pinky) return 'peace';
  if (f.index && !f.middle && !f.ring && f.pinky) return 'horns';
  if (f.index && f.middle && f.ring && !f.pinky) return 'three';
  if (!f.index && !f.middle && !f.ring && f.pinky) return f.thumb ? 'call' : 'pinky';
  if (f.index && f.middle && f.ring && f.pinky) return 'open';
  return 'unknown';
}

/**
 * Held signs (each held ~12 frames, hand still, not pinching). The app maps them to actions:
 * thumbs up/down are approve/undo; the others open the core apps or listen once. Fist and open
 * hand are signs too, but only Sign talk gives them a meaning (an open hand is also "let go").
 */
export const SIGNS = ['thumbs-up', 'thumbs-down', 'peace', 'three', 'horns', 'pinky', 'call', 'fist', 'open'];

/**
 * Swipe: an open hand that travels fast across the camera (a quarter of the frame inside
 * 280 ms, mostly in one direction). Ring buffer of recent palm points: O(1) per frame,
 * O(k) memory for the k frames inside the window.
 */
export class SwipeDetector {
  constructor({ minTravel = 0.24, windowMs = 280, straightness = 2, cooldownMs = 700 } = {}) {
    Object.assign(this, { minTravel, windowMs, straightness, cooldownMs });
    this.pts = [];
    this.last = -Infinity;
  }
  update(p, t, pose) {
    if (pose !== 'open') {
      this.pts.length = 0;
      return null;
    }
    this.pts.push({ x: p.x, y: p.y, t });
    while (this.pts.length && t - this.pts[0].t > this.windowMs) this.pts.shift();
    if (t - this.last < this.cooldownMs || this.pts.length < 3) return null;
    const a = this.pts[0];
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    let dir = null;
    if (ax >= this.minTravel && ax > ay * this.straightness) dir = dx > 0 ? 'right' : 'left';
    else if (ay >= this.minTravel && ay > ax * this.straightness) dir = dy > 0 ? 'down' : 'up';
    if (!dir) return null;
    this.last = t;
    this.pts.length = 0;
    return dir;
  }
  reset() {
    this.pts.length = 0;
  }
}

/**
 * Clap: two open hands far apart that meet (palms within a small gap) inside 500 ms.
 * O(1) per frame.
 */
export class ClapDetector {
  constructor({ apart = 0.3, together = 0.1, windowMs = 500, cooldownMs = 900 } = {}) {
    Object.assign(this, { apart, together, windowMs, cooldownMs });
    this.apartAt = -Infinity;
    this.last = -Infinity;
  }
  update(a, b, t) {
    if (!a || !b) return false;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d >= this.apart) this.apartAt = t;
    if (d <= this.together && t - this.apartAt <= this.windowMs && t - this.last >= this.cooldownMs) {
      this.last = t;
      this.apartAt = -Infinity;
      return true;
    }
    return false;
  }
}

export const POSE_LABELS = {
  none: 'No hand', pinch: 'Pinch — act', fist: 'Fist', point: 'Point — aim', peace: 'Two fingers',
  open: 'Open hand — release', 'thumbs-up': 'Thumbs up — full board', 'thumbs-down': 'Thumbs down — camera back',
  horns: 'Horns', three: 'Three fingers', pinky: 'Little finger', call: 'Call sign', unknown: 'Hand tracked',
};

/**
 * The whole gesture vocabulary that acts outside Sign talk, one row per gesture. Every gesture has
 * a different hand shape or a different motion, so no two can be mistaken for each other:
 *   point and pinch differ by the thumb; a flick is an OPEN hand moving fast and sideways; a push
 *   is a POINTING hand moving toward the screen; thumbs up/down are a closed hand held still.
 */
export const GESTURES = [
  { id: 'point', shape: 'Index finger out', does: 'Aim. Rest on a button to press it (air touch).' },
  { id: 'pinch', shape: 'Thumb and index together', does: 'Grab and carry a window (select mode), slide the board (move), zoom, scroll or draw. On a button: press it now.' },
  { id: 'push', shape: 'Point, then move toward the screen', does: 'Press the button under the cursor, like tapping glass.' },
  { id: 'stretch', shape: 'Pinch with both hands', does: 'Hold the board between your hands: pull apart to zoom in, together to zoom out, move to pan.' },
  { id: 'flick', shape: 'Open hand, fast sideways', does: 'Next or previous screen (or window, when there is one screen).' },
  { id: 'thumbs-up', shape: 'Thumbs up, held still', does: 'Approve (a meeting waiting for review, the twin’s work).' },
  { id: 'thumbs-down', shape: 'Thumbs down, held still', does: 'Undo.' },
];

/** Pinch state with hysteresis and frame debounce. Losing the hand lifts the pinch at once. */
export class PinchDetector {
  constructor(opts = {}) {
    this.o = { ...DEFAULT_PINCH, ...opts };
    if (this.o.offThreshold <= this.o.onThreshold) throw new Error('offThreshold must be greater than onThreshold');
    this.state = false;
    this.n = 0;
  }

  get pinching() {
    return this.state;
  }

  update(ratio) {
    const v = ratio ?? Infinity;
    if (!Number.isFinite(v)) {
      this.n = 0;
      if (this.state) {
        this.state = false;
        return { pinching: false, event: 'up', ratio: v };
      }
      return { pinching: false, event: null, ratio: v };
    }
    const wants = this.state ? v < this.o.offThreshold : v <= this.o.onThreshold;
    if (wants === this.state) {
      this.n = 0;
      return { pinching: this.state, event: null, ratio: v };
    }
    this.n += 1;
    if (this.n < this.o.frames) return { pinching: this.state, event: null, ratio: v };
    this.n = 0;
    this.state = wants;
    return { pinching: wants, event: wants ? 'down' : 'up', ratio: v };
  }

  reset() {
    this.state = false;
    this.n = 0;
  }
}

/** Debounced pose: a pose must be seen for holdFrames frames to count. */
export class PoseTracker {
  constructor(holdFrames = 3) {
    this.holdFrames = holdFrames;
    this.reset();
  }

  update(raw) {
    if (raw === this.current) {
      this.candidate = raw;
      this.cf = 0;
      this.held += 1;
      return { pose: this.current, justEntered: false, heldFrames: this.held };
    }
    if (raw === 'none') {
      const entered = this.current !== 'none';
      this.reset();
      return { pose: 'none', justEntered: entered, heldFrames: 0 };
    }
    if (raw !== this.candidate) {
      this.candidate = raw;
      this.cf = 1;
    } else this.cf += 1;
    if (this.cf >= this.holdFrames) {
      this.current = raw;
      this.cf = 0;
      this.held = 0;
      return { pose: raw, justEntered: true, heldFrames: 0 };
    }
    return { pose: this.current, justEntered: false, heldFrames: this.held };
  }

  reset() {
    this.current = 'none';
    this.candidate = 'none';
    this.cf = 0;
    this.held = 0;
  }
}

/** Fires once per entry into a pose, after it has been held requiredFrames. */
export class PoseLatch {
  constructor(requiredFrames = 10) {
    this.required = requiredFrames;
    this.armed = true;
  }

  fired(state, pose) {
    if (state.pose !== pose) {
      this.armed = true;
      return false;
    }
    if (this.armed && state.heldFrames >= this.required) {
      this.armed = false;
      return true;
    }
    return false;
  }
}

// ---------------------------------------------------------------- filters

export class OneEuroFilter {
  constructor(minCutoff = 1.0, beta = 0.02, dCutoff = 1.0) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }

  static alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value, tMs) {
    if (this.x === null) {
      this.x = value;
      this.t = tMs;
      return value;
    }
    const dt = Math.min(Math.max((tMs - this.t) / 1000, 1 / 240), 1 / 5);
    this.t = tMs;
    const dx = (value - this.x) / dt;
    this.dx += OneEuroFilter.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuroFilter.alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }

  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }
}

export class PointFilter {
  constructor(minCutoff = 1.2, beta = 0.02) {
    this.fx = new OneEuroFilter(minCutoff, beta);
    this.fy = new OneEuroFilter(minCutoff, beta);
  }

  filter(p, t) {
    return { x: this.fx.filter(p.x, t), y: this.fy.filter(p.y, t) };
  }

  reset() {
    this.fx.reset();
    this.fy.reset();
  }
}

// ---------------------------------------------------------------- air touch (dwell)

export class DwellTracker {
  constructor() {
    this.reset();
  }

  update(target, tMs, holdMs) {
    if (target !== this.current) {
      this.current = target;
      this.since = tMs;
      this.latched = false;
    }
    if (target === null) return { target: null, progress: 0, fired: false };
    if (this.latched) return { target, progress: 1, fired: false };
    const progress = holdMs > 0 ? Math.min(1, Math.max(0, tMs - this.since) / holdMs) : 1;
    if (progress >= 1) {
      this.latched = true;
      return { target, progress: 1, fired: true };
    }
    return { target, progress, fired: false };
  }

  reset() {
    this.current = null;
    this.since = 0;
    this.latched = false;
  }
}

export const AIR_TOLERANCE = 10;

/** Target under the cursor (rects grown by the tolerance); later targets win overlaps. */
export function targetAt(targets, cursor, tolerance = AIR_TOLERANCE) {
  if (!cursor) return null;
  // a target the cursor is inside wins (the topmost: the last drawn); only when it is inside none
  // does the tolerance count, and then the nearest edge wins. So neighbours whose margins overlap
  // (a list of tiles) never take a press meant for the tile under the cursor.
  let near = null;
  let nearD = Infinity;
  for (let i = targets.length - 1; i >= 0; i--) {
    const r = targets[i].rect;
    const dx = Math.max(r.x - cursor.x, 0, cursor.x - (r.x + r.w));
    const dy = Math.max(r.y - cursor.y, 0, cursor.y - (r.y + r.h));
    if (!dx && !dy) return targets[i];
    const d = Math.max(dx, dy);
    if (d <= tolerance && d < nearD) {
      near = targets[i];
      nearD = d;
    }
  }
  return near;
}

// ---------------------------------------------------------------- two hands

export const MIN_SPAN = 24;

/** Anchor at the grab: span, midpoint, and the world point under the midpoint. */
export function twoHandAnchor(a, b, camera) {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return {
    span: Math.max(MIN_SPAN, Math.hypot(a.x - b.x, a.y - b.y)),
    mid,
    pivot: { x: (mid.x - camera.x) / camera.zoom, y: (mid.y - camera.y) / camera.zoom },
    zoom: camera.zoom,
  };
}

/** Camera that keeps the pivot under the hands' midpoint, zoom following their spread. */
export function twoHandTransform(anchor, a, b, { minZoom = 0.12, maxZoom = 3 } = {}) {
  const span = Math.max(MIN_SPAN, Math.hypot(a.x - b.x, a.y - b.y));
  const zoom = Math.min(maxZoom, Math.max(minZoom, anchor.zoom * (span / anchor.span)));
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return { zoom, x: mid.x - anchor.pivot.x * zoom, y: mid.y - anchor.pivot.y * zoom };
}

// ---------------------------------------------------------------- depth (3D)

/**
 * Hand depth from apparent size. The rest span is learnt with a slow average while the hand is
 * steady; depth = span / rest (1 = usual distance, > 1 closer to the screen). Push events fire when
 * the span grows by `pushGain` within `pushMs`.
 */
export class DepthSensor {
  constructor({ pushGain = 0.14, pushMs = 240, cooldownMs = 450 } = {}) {
    Object.assign(this, { pushGain, pushMs, cooldownMs });
    this.filter = new OneEuroFilter(0.8, 0.01);
    this.reset();
  }

  /** Start the push window afresh (after a pose change): O(1). The resting distance is kept. */
  rebase() {
    this.hist = [];
    this.filter = new OneEuroFilter(0.8, 0.01);
  }

  update(span, tMs) {
    const s = this.filter.filter(span, tMs);
    if (this.rest === null) this.rest = s;
    this.hist.push({ s, t: tMs });
    while (this.hist.length && tMs - this.hist[0].t > this.pushMs) this.hist.shift();
    const oldest = this.hist[0].s;
    let push = false;
    if (s / oldest - 1 >= this.pushGain && tMs - this.lastPush > this.cooldownMs) {
      push = true;
      this.lastPush = tMs;
      this.hist = [{ s, t: tMs }];
    }
    // learn the resting distance only when the hand is not moving in depth
    if (Math.abs(s / oldest - 1) < 0.03) this.rest += (s - this.rest) * 0.02;
    return { depth: s / this.rest, push };
  }

  reset() {
    this.rest = null;
    this.hist = [];
    this.lastPush = -Infinity;
    this.filter.reset();
  }
}

// ---------------------------------------------------------------- sensitivity

/**
 * How readily the hands act. Low is the steadiest (slow, deliberate presses; nothing fires while
 * the hand travels), high the most responsive. Medium is the default.
 *
 *   window      samples in the motion rule (AP fit of the last frames)
 *   minCutoff   1-euro cutoff at rest (lower = smoother), beta its speed response
 *   deadZone    px the cursor ignores while the hand is still (plus 2 sigma of measured tremor)
 *   steadyPx    px/s below which the hand counts as still (dwell only runs while still)
 *   pinch*      pinch thresholds (thumb-index / hand span) and frames a change must hold
 *   poseFrames  frames a pose must hold before it counts
 *   holdMs      dwell to press (the comfort model adapts it between minHoldMs and maxHoldMs)
 *   cooldownMs  after any press, no other press for this long (one action per intent)
 *   push        3D push-to-press gain (null = off), lookbackMs where a pinch is anchored
 *   dwellPoses  hand shapes allowed to dwell-press
 */
export const SENSITIVITY = {
  low: { window: 10, minCutoff: 0.5, beta: 0.006, deadZone: 7, steadyPx: 110, pinchOn: 0.28, pinchOff: 0.48, pinchFrames: 4, poseFrames: 5, holdMs: 1100, minHoldMs: 900, maxHoldMs: 1600, cooldownMs: 1100, tolerance: 6, push: null, lookbackMs: 150, dwellPoses: ['point', 'open'] },
  medium: { window: 7, minCutoff: 0.7, beta: 0.009, deadZone: 4, steadyPx: 170, pinchOn: 0.31, pinchOff: 0.47, pinchFrames: 3, poseFrames: 4, holdMs: 850, minHoldMs: 650, maxHoldMs: 1300, cooldownMs: 750, tolerance: 8, push: 0.2, lookbackMs: 110, dwellPoses: ['point', 'open'] },
  high: { window: 5, minCutoff: 1.3, beta: 0.025, deadZone: 2, steadyPx: 280, pinchOn: 0.34, pinchOff: 0.46, pinchFrames: 2, poseFrames: 3, holdMs: 600, minHoldMs: 450, maxHoldMs: 1100, cooldownMs: 400, tolerance: 10, push: 0.14, lookbackMs: 80, dwellPoses: ['point', 'open', 'unknown'] },
};
export const SENSITIVITY_LEVELS = Object.keys(SENSITIVITY);

/**
 * The cursor of one hand, as a multi-omni rule: the last frames of x(t) and y(t) are each held as
 * an AP rule (RollingRule: O(1) power-sum update). The rule gives
 *   - a lag-free position (the rule's value now) instead of a lagging average,
 *   - the speed (its slope), so dwell runs only while the hand is still, and
 *   - the tremor (spread of the exceptions), which widens the dead band for an unsteady hand.
 * On top: a 1-euro filter (Casiez 2012) and a dead band that holds the cursor still while the hand
 * rests, then follows it (rubber band) once it moves past the band.
 */
export class MotionCursor {
  constructor(sens = SENSITIVITY.medium) {
    this.configure(sens);
  }

  configure(sens) {
    this.s = sens;
    this.rx = new RollingRule(sens.window);
    this.ry = new RollingRule(sens.window);
    this.f = new PointFilter(sens.minCutoff, sens.beta);
    this.held = null;
    this.trail = []; // recent output {t, x, y}, for anchoring a pinch where it began
    this.speed = 0;
    this.jitter = 0;
  }

  /** p in screen px; tremorScale from the comfort model (1 = steady). */
  update(p, t, { cutoffScale = 1 } = {}) {
    this.rx.push(t, p.x);
    this.ry.push(t, p.y);
    const X = this.rx.rule();
    const Y = this.ry.rule();
    this.speed = Math.hypot(X.h, Y.h) * 1000; // px per second
    this.jitter = Math.hypot(X.sigma, Y.sigma);
    const est = X.n >= 3 ? { x: X.value(t), y: Y.value(t) } : p;
    // smoother while slow and shaky, quick when travelling
    this.f.fx.minCutoff = this.f.fy.minCutoff = this.s.minCutoff * cutoffScale;
    let c = this.f.filter(est, t);
    const still = this.speed < this.s.steadyPx;
    const band = this.s.deadZone + 2 * this.jitter;
    if (this.held && still) {
      const d = Math.hypot(c.x - this.held.x, c.y - this.held.y);
      if (d <= band) c = this.held;
      else {
        const k = (d - band) / d; // follow, keeping the band's slack
        c = { x: this.held.x + (c.x - this.held.x) * k, y: this.held.y + (c.y - this.held.y) * k };
      }
    }
    this.held = c;
    this.still = still;
    this.trail.push({ t, x: c.x, y: c.y });
    while (this.trail.length > 2 && t - this.trail[0].t > 400) this.trail.shift();
    return c;
  }

  /** Where the cursor was `ms` ago (the newest sample at or before then). */
  at(t, ms) {
    let best = this.trail[this.trail.length - 1];
    for (let i = this.trail.length - 1; i >= 0; i--) {
      if (this.trail[i].t <= t - ms) return this.trail[i];
      best = this.trail[i];
    }
    return best;
  }

  reset() {
    this.configure(this.s);
  }
}

// ---------------------------------------------------------------- the engine

export const HAND_MODES = ['select', 'move', 'zoom', 'scroll', 'draw'];

/**
 * HandEngine: landmarks in, spatial actions out. It owns space only (aim, grab, carry, pan, zoom,
 * scroll, draw, air-touch). Meaning (data questions, creating documents) belongs to voice.
 *
 * Emits via onAction:
 *   cursor {x, y, pose, depth, hand, pinching}
 *   press {x, y}                         air touch on a control (dwell, pinch, or 3D push)
 *   dwell {x, y, progress, id}           progress ring for the control under the cursor
 *   grabStart/grabMove/grabEnd {x, y}    select mode: carry a window
 *   panStart/panMove/panEnd {x, y}       move mode: slide the board
 *   zoomStart/zoomMove/zoomEnd {x, y, factor}  zoom mode (height + depth)
 *   scrollStart/scrollMove/scrollEnd {x, y, dy} scroll mode: rows / chart range under the cursor
 *   strokeStart/strokeMove/strokeEnd {x, y, t} draw mode: ink
 *   stretchStart/stretch/stretchEnd {a, b}     two pinching hands (any mode but draw)
 *   sign {name}                          a held sign (SIGNS): thumbs-up, thumbs-down, peace, three, horns, pinky, call, fist, open
 *   swipe {dir}                          an open hand swiped left / right / up / down
 *   clap {}                              two hands clapped
 *   handGone {hand}                      one of two hands left the frame
 *   lost {}
 */
export class HandEngine {
  constructor({ width = 1, height = 1, mirrored = true, aspect = null, holdMs = null, signFrames = 12, onAction = () => {}, targets = () => [], comfort = null, sensitivity = 'medium' } = {}) {
    Object.assign(this, { width, height, mirrored, signFrames, onAction, targets, comfort });
    this.zone = null; // input zone (ergonomics): camera rect mapped onto the screen
    this.smoothing = null;
    this.aspect = aspect;
    this.mode = 'select';
    this.hands = new Map();
    this.stretching = false;
    this.lastSeen = 0;
    this.lastPress = -Infinity;
    this.clap = new ClapDetector();
    this.setSensitivity(sensitivity);
    if (holdMs) this.holdMs = holdMs;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  /** 'low' | 'medium' | 'high': see SENSITIVITY. Takes effect at once, also mid-session. */
  setSensitivity(level) {
    const s = SENSITIVITY[level];
    if (!s) throw new RangeError(`unknown sensitivity ${level}`);
    this.level = level;
    this.sens = s;
    this.holdMs = s.holdMs;
    this.tolerance = s.tolerance;
    this.comfort?.configure?.({ holdMs: s.holdMs, minHoldMs: s.minHoldMs, maxHoldMs: s.maxHoldMs, tolerance: s.tolerance });
    for (const h of this.hands.values()) {
      this._release(h);
      this._tune(h);
    }
  }

  _tune(h) {
    const s = this.sens;
    h.pinch = new PinchDetector({ onThreshold: s.pinchOn, offThreshold: s.pinchOff, frames: s.pinchFrames });
    h.pose = new PoseTracker(s.poseFrames);
    h.cursor = new MotionCursor(s);
    h.ratio = new RollingMoments(3);
    h.depth.pushGain = s.push ?? Infinity;
    h.offset = { x: 0, y: 0 };
  }

  /** Tell the engine an undo happened (a quick undo after a hand press tunes the dwell). */
  noteUndo(t) {
    this.comfort?.noteUndo(t);
  }

  setMode(mode) {
    if (!HAND_MODES.includes(mode)) throw new RangeError(`unknown hand mode ${mode}`);
    for (const h of this.hands.values()) this._release(h);
    this.mode = mode;
  }

  _hand(key) {
    let h = this.hands.get(key);
    if (!h) {
      h = { key, signs: Object.fromEntries(SIGNS.map((n) => [n, new PoseLatch(this.signFrames)])), swipe: new SwipeDetector(), depth: new DepthSensor(), dwell: new DwellTracker(), x: 0, y: 0, d: 1, active: null, onTarget: null };
      this._tune(h);
      this.hands.set(key, h);
    }
    return h;
  }

  /**
   * Which tracked hand each frame belongs to: nearest palm first (greedy over all pairs, at most
   * 2 x 2), within half the frame. A new hand takes a free slot, A then B. O(n·m) with n, m <= 2.
   */
  _assign(frames) {
    const palms = frames.map((f) => palmPoint(f.landmarks, this.mirrored));
    const pairs = [];
    for (const [key, h] of this.hands) {
      if (!h.palm) continue;
      palms.forEach((p, i) => pairs.push({ key, i, d: Math.hypot(p.x - h.palm.x, p.y - h.palm.y) }));
    }
    pairs.sort((a, b) => a.d - b.d);
    const keyOf = new Array(frames.length).fill(null);
    const used = new Set();
    for (const { key, i, d } of pairs) {
      if (d > 0.5 || used.has(key) || keyOf[i] !== null) continue;
      keyOf[i] = key;
      used.add(key);
    }
    for (let i = 0; i < keyOf.length; i++) {
      if (keyOf[i] !== null) continue;
      // a hand that left while another arrived far away: the new one takes the departed slot, so
      // there are never more than two slots (and two cursors)
      let k = [...this.hands.keys()].find((x) => !used.has(x));
      if (k) {
        this._release(this.hands.get(k));
        this.hands.delete(k);
      } else k = ['A', 'B', 'C'].find((x) => !used.has(x) && !this.hands.has(x));
      keyOf[i] = k;
      used.add(k);
    }
    return { keyOf, palms };
  }

  _emit(type, data = {}) {
    this.onAction({ type, ...data });
  }

  _release(h) {
    if (h.active) {
      this._emit(`${h.active}End`, { x: h.x, y: h.y, hand: h.key });
      h.active = null;
    }
  }

  /** One press per intent: after any press, presses wait out the cool-down. */
  _canPress(t) {
    return t - this.lastPress >= this.sens.cooldownMs;
  }

  _press(h, t, data) {
    this.lastPress = t;
    this._emit('press', data);
    this.comfort?.notePress(t);
  }

  /**
   * @param {Array<{landmarks: Array<{x,y,z}>, handedness?: string}>} frames
   * @param {number} t timestamp in ms
   */
  update(frames, t) {
    if (!frames || !frames.length) {
      if (this.comfort) {
        const tune = this.comfort.update(null, t);
        this.zone = tune.zone;
      }
      if (this.hands.size) {
        for (const h of this.hands.values()) this._release(h);
        if (this.stretching) this._emit('stretchEnd', {});
        this.stretching = false;
        this.hands.clear();
        this._emit('lost', {});
      }
      return;
    }
    const aspect = this.aspect ?? this.width / this.height;
    const s = this.sens;
    // tremor measured by the comfort model makes the cursor smoother (lower 1-euro cutoff)
    const cutoffScale = this.smoothing ? this.smoothing.minCutoff / 1.2 : 1;
    const seen = new Set();
    const { keyOf, palms } = this._assign(frames.slice(0, 2));
    frames.slice(0, 2).forEach((f, i) => {
      const key = keyOf[i];
      seen.add(key);
      const h = this._hand(key);
      const lm = f.landmarks;
      const raw = pinchPoint(lm, this.mirrored);
      h.raw = raw;
      h.palm = palms[i];
      h.side = f.handedness || null;
      const p = this.zone ? mapZone(raw, this.zone) : raw;
      const c = h.cursor.update({ x: p.x * this.width, y: p.y * this.height }, t, { cutoffScale });
      // pinch ratio: median of the last 3 frames, so one bad frame cannot click; and only while the
      // index finger reaches out (in a fist the thumb also touches the index tip: that is no pinch)
      const reaching = indexReach(lm, aspect) > 1.3;
      h.ratio.push(reaching ? Math.min(10, pinchRatio(lm, aspect)) : 10); // finite, so the running sums stay valid
      const pin = h.pinch.update(h.ratio.median());
      // the pose agrees with the detector: a pinch the hysteresis has not accepted yet is a point
      const rawPose = classifyPose(lm, aspect);
      const ps = h.pose.update(pin.pinching ? 'pinch' : rawPose === 'pinch' ? 'point' : rawPose);
      if (pin.event === 'up') h.releasedAt = t;
      // a push is the hand moving toward the screen, not a change of shape: opening or closing the
      // hand changes the span too, so depth growth is only compared within one pose
      if (ps.pose !== h.lastPose) {
        if (h.lastPose !== undefined) h.depth.rebase();
        h.lastPose = ps.pose;
      }
      const dep = h.depth.update(handSpan(lm, aspect), t);
      if (pin.event === 'down') {
        // closing the fingers drags the fingertip: anchor the pinch where the cursor was just before
        const before = h.cursor.at(t, s.lookbackMs);
        h.offset = { x: before.x - c.x, y: before.y - c.y };
      } else if (!pin.pinching) {
        h.offset = { x: h.offset.x * 0.7, y: h.offset.y * 0.7 }; // ease back after release
      }
      h.x = c.x + h.offset.x;
      h.y = c.y + h.offset.y;
      h.d = dep.depth;
      h.pinching = pin.pinching;
      h.event = pin.event;
      h.poseName = ps.pose;
      h.still = h.cursor.still;
      // a push presses only from a pointing hand: an open palm moving closer is a hand reaching in
      h.push = dep.push && ps.pose === 'point';
      // held signs: only the latch of the current pose can fire, and only while the hand is still
      const latch = ps.pose !== 'pinch' && h.signs[ps.pose];
      for (const n of SIGNS) if (n !== ps.pose) h.signs[n].armed = true;
      if (latch && h.still && latch.fired(ps, ps.pose)) this._emit('sign', { name: ps.pose, hand: key });
      // a flick: never while carrying, stretching, or just after a pinch let go (opening the hand
      // after a drag moves it fast too)
      if (!h.active && !this.stretching && t - (h.releasedAt ?? -Infinity) > 450) {
        const dir = h.swipe.update(palms[i], t, ps.pose);
        if (dir) this._emit('swipe', { dir, hand: key });
      } else h.swipe.reset();
      this._emit('cursor', { x: h.x, y: h.y, pose: ps.pose, depth: h.d, hand: key, pinching: h.pinching, still: h.still });
    });
    for (const [key, h] of [...this.hands]) {
      if (!seen.has(key)) {
        this._release(h);
        this.hands.delete(key);
        this._emit('handGone', { hand: key });
      }
    }
    const hs = [...this.hands.values()];
    if (hs.length === 2 && hs.every((h) => h.poseName === 'open') && this.clap.update(hs[0].raw, hs[1].raw, t)) this._emit('clap', {});
    if (this.comfort) {
      // the working hand: the one carrying something, else the most recently seen
      const work = hs.find((h) => h.active) || hs[hs.length - 1];
      const tune = this.comfort.update(work ? work.raw : null, t, { moving: hs.some((h) => h.active) || this.stretching });
      this.holdMs = tune.holdMs;
      this.tolerance = tune.tolerance;
      this.zone = tune.zone;
      this.smoothing = tune.smoothing;
    }
    // two pinching hands: the stretch, except while drawing (a stroke belongs to one hand)
    if (this.mode !== 'draw' && hs.length === 2 && hs.every((h) => h.pinching)) {
      for (const h of hs) if (h.active) this._release(h);
      if (!this.stretching) {
        this.stretching = true;
        this._emit('stretchStart', { a: { x: hs[0].x, y: hs[0].y }, b: { x: hs[1].x, y: hs[1].y } });
      } else this._emit('stretch', { a: { x: hs[0].x, y: hs[0].y }, b: { x: hs[1].x, y: hs[1].y } });
      return;
    }
    if (this.stretching) {
      this.stretching = false;
      this._emit('stretchEnd', {});
      for (const h of hs) h.blockUntilRelease = h.pinching;
    }
    const drawHand = this.mode === 'draw' ? hs[0] : null;
    for (const h of hs) {
      if (drawHand && h !== drawHand) continue;
      if (h.blockUntilRelease) {
        if (!h.pinching) h.blockUntilRelease = false;
        continue;
      }
      // air touch first: over a control the board is suppressed
      const target = h.active ? null : targetAt(this.targets(), { x: h.x, y: h.y }, this.tolerance);
      if (h.pressedId && h.pressedId !== target?.id) h.pressedId = null; // left the pressed control
      if (target) {
        const hold = this.comfort ? this.comfort.holdFor(target) : target.deliberate ? Math.round(this.holdMs * 1.6) : this.holdMs;
        // dwell runs only while the hand is still and shaped to aim; travelling across controls never
        // presses, and a pressed control does not dwell-press again until the hand leaves it
        const aiming = h.still && s.dwellPoses.includes(h.poseName) && h.pressedId !== target.id;
        const dw = h.dwell.update(aiming || h.pinching ? target.id : null, t, hold);
        this._emit('dwell', { x: h.x, y: h.y, progress: h.pinching ? 1 : dw.progress, id: target.id });
        if ((dw.fired || h.event === 'down' || h.push) && this._canPress(t)) {
          this._press(h, t, { x: h.x, y: h.y, id: target.id, via: h.event === 'down' ? 'pinch' : h.push ? 'push' : 'dwell' });
          h.dwell.latched = true;
          h.pressedId = target.id;
          h.blockUntilRelease = h.pinching;
        } else if (dw.fired) h.dwell.latched = false; // fired inside the cool-down: keep waiting
        continue;
      }
      h.dwell.update(null, t, this.holdMs);
      if (h.push && !h.pinching && !h.active && this._canPress(t)) this._press(h, t, { x: h.x, y: h.y, id: null, via: 'push' });
      const verb = { select: 'grab', move: 'pan', zoom: 'zoom', scroll: 'scroll', draw: 'stroke' }[this.mode];
      if (h.event === 'down' && !h.active) {
        h.active = verb;
        h.start = { x: h.x, y: h.y, d: h.d };
        this._emit(`${verb}Start`, { x: h.x, y: h.y, t, hand: h.key });
      } else if (h.active && h.pinching) {
        const data = { x: h.x, y: h.y, t, hand: h.key };
        if (verb === 'zoom') {
          // up = zoom in; closer to the screen = zoom in (3D)
          const byHeight = Math.exp((h.start.y - h.y) / (this.height * 0.35));
          const byDepth = (h.d / h.start.d) ** 1.5;
          data.factor = byHeight * byDepth;
        }
        if (verb === 'scroll') data.dy = h.y - (h.lastY ?? h.start.y);
        h.lastY = h.y;
        this._emit(`${verb}Move`, data);
      } else if (h.active && !h.pinching) {
        this._release(h);
        h.lastY = undefined;
      }
    }
  }
}

// ---------------------------------------------------------------- synthetic hands (tests, demo)

/**
 * A plausible right hand in image coordinates, for tests and the e2e fake camera.
 * pose: 'open' | 'fist' | 'point' | 'pinch' | 'peace' | 'thumbs-up' | 'thumbs-down'.
 * size scales the hand: bigger = closer to the camera (3D depth).
 */
export function syntheticHand(pose = 'open', { x = 0.5, y = 0.5, size = 0.18, shape = null } = {}) {
  const s = size;
  const P = (dx, dy) => ({ x: x + dx * s, y: y + dy * s, z: 0 });
  const lm = new Array(21);
  lm[0] = P(0, 1); // wrist below the palm
  const ext = {
    open: [1, 1, 1, 1],
    pinch: [1, 1, 1, 1],
    point: [1, 0, 0, 0],
    peace: [1, 1, 0, 0],
    fist: [0, 0, 0, 0],
    'thumbs-up': [0, 0, 0, 0],
    'thumbs-down': [0, 0, 0, 0],
    three: [1, 1, 1, 0],
    horns: [1, 0, 0, 1],
    pinky: [0, 0, 0, 1],
    call: [0, 0, 0, 1],
  }[pose];
  const baseX = [-0.3, -0.1, 0.1, 0.3];
  for (let f = 0; f < 4; f++) {
    const mcp = 5 + f * 4;
    const bx = baseX[f];
    lm[mcp] = P(bx, 0);
    if (ext[f]) {
      lm[mcp + 1] = P(bx, -0.45);
      lm[mcp + 2] = P(bx, -0.75);
      lm[mcp + 3] = P(bx, -1.0);
    } else {
      // curled toward the palm: tip ends nearer the wrist than the PIP joint
      lm[mcp + 1] = P(bx, -0.3);
      lm[mcp + 2] = P(bx, -0.05);
      lm[mcp + 3] = P(bx, 0.2);
    }
  }
  // thumb
  lm[1] = P(-0.45, 0.75);
  lm[2] = P(-0.6, 0.55);
  if (pose === 'thumbs-up') {
    lm[3] = P(-0.62, 0.0);
    lm[4] = P(-0.64, -0.45);
  } else if (pose === 'thumbs-down') {
    lm[2] = P(-0.6, 0.2);
    lm[3] = P(-0.62, 0.8);
    lm[4] = P(-0.64, 1.3);
  } else if (pose === 'fist' || pose === 'pinky' || pose === 'three') {
    lm[3] = P(-0.35, 0.45);
    lm[4] = P(-0.15, 0.35);
  } else {
    lm[3] = P(-0.75, 0.3);
    lm[4] = P(-0.9, 0.05);
  }
  if (pose === 'pinch') {
    const tip = lm[8];
    lm[4] = { x: tip.x - 0.04 * s, y: tip.y + 0.04 * s, z: 0 };
    lm[3] = P(-0.5, -0.4);
  }
  return shape ? reshape(lm, shape) : lm;
}

/**
 * Another person's hand for tests: finger length, palm width and thumb length factors
 * ({finger: 1.1, palm: 0.9, thumb: 1}). Joints scale about their knuckle, knuckles about the palm.
 */
function reshape(lm, { finger = 1, palm = 1, thumb = 1 } = {}) {
  const out = lm.map((p) => ({ ...p }));
  const cx = lm[9].x;
  for (let f = 0; f < 4; f++) {
    const mcp = 5 + f * 4;
    const nx = cx + (lm[mcp].x - cx) * palm;
    out[mcp] = { ...lm[mcp], x: nx };
    for (let j = 1; j <= 3; j++) out[mcp + j] = { x: nx + (lm[mcp + j].x - lm[mcp].x) * finger, y: lm[mcp].y + (lm[mcp + j].y - lm[mcp].y) * finger, z: 0 };
  }
  for (let j = 2; j <= 4; j++) out[j] = { x: lm[1].x + (lm[j].x - lm[1].x) * thumb, y: lm[1].y + (lm[j].y - lm[1].y) * thumb, z: 0 };
  return out;
}

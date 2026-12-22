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

/** 'pinch' | 'fist' | 'point' | 'peace' | 'open' | 'thumbs-up' | 'thumbs-down' | 'horns' | 'unknown' | 'none' */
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
  if (f.index && f.middle && f.ring && f.pinky) return 'open';
  return 'unknown';
}

export const POSE_LABELS = {
  none: 'No hand', pinch: 'Pinch — act', fist: 'Fist', point: 'Point — aim', peace: 'Two fingers',
  open: 'Open hand — release', 'thumbs-up': 'Thumbs up — full board', 'thumbs-down': 'Thumbs down — camera back',
  horns: 'Horns', unknown: 'Hand tracked',
};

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
  for (let i = targets.length - 1; i >= 0; i--) {
    const r = targets[i].rect;
    if (cursor.x >= r.x - tolerance && cursor.x <= r.x + r.w + tolerance && cursor.y >= r.y - tolerance && cursor.y <= r.y + r.h + tolerance) return targets[i];
  }
  return null;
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
 *   sign {name: 'thumbs-up' | 'thumbs-down'}
 *   lost {}
 */
export class HandEngine {
  constructor({ width = 1, height = 1, mirrored = true, aspect = null, holdMs = 650, signFrames = 12, onAction = () => {}, targets = () => [], comfort = null } = {}) {
    Object.assign(this, { width, height, mirrored, holdMs, signFrames, onAction, targets, comfort });
    this.tolerance = AIR_TOLERANCE;
    this.zone = null; // input zone (ergonomics): camera rect mapped onto the screen
    this.smoothing = null;
    this.aspect = aspect;
    this.mode = 'select';
    this.hands = new Map();
    this.stretching = false;
    this.lastSeen = 0;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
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
      h = { key, pinch: new PinchDetector(), pose: new PoseTracker(3), up: new PoseLatch(this.signFrames), down: new PoseLatch(this.signFrames), cursor: new PointFilter(1.2, 0.02), depth: new DepthSensor(), dwell: new DwellTracker(), x: 0, y: 0, d: 1, active: null, onTarget: null };
      this.hands.set(key, h);
    }
    return h;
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
    const seen = new Set();
    frames.forEach((f, i) => {
      const key = f.handedness || (i ? 'B' : 'A');
      seen.add(key);
      const h = this._hand(key);
      const lm = f.landmarks;
      const raw = pinchPoint(lm, this.mirrored);
      h.raw = raw;
      const p = this.zone ? mapZone(raw, this.zone) : raw;
      if (this.smoothing) {
        h.cursor.fx.minCutoff = h.cursor.fy.minCutoff = this.smoothing.minCutoff;
      }
      const c = h.cursor.filter({ x: p.x * this.width, y: p.y * this.height }, t);
      h.x = c.x;
      h.y = c.y;
      const ps = h.pose.update(classifyPose(lm, aspect));
      const pin = h.pinch.update(pinchRatio(lm, aspect));
      const dep = h.depth.update(handSpan(lm, aspect), t);
      h.d = dep.depth;
      h.pinching = pin.pinching;
      h.event = pin.event;
      h.poseName = ps.pose;
      h.push = dep.push && (ps.pose === 'point' || ps.pose === 'open');
      if (h.up.fired(ps, 'thumbs-up')) this._emit('sign', { name: 'thumbs-up', hand: key });
      if (h.down.fired(ps, 'thumbs-down')) this._emit('sign', { name: 'thumbs-down', hand: key });
      this._emit('cursor', { x: h.x, y: h.y, pose: ps.pose, depth: h.d, hand: key, pinching: h.pinching });
    });
    for (const [key, h] of [...this.hands]) {
      if (!seen.has(key)) {
        this._release(h);
        this.hands.delete(key);
      }
    }
    const hs = [...this.hands.values()];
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
      if (target) {
        const hold = this.comfort ? this.comfort.holdFor(target) : target.deliberate ? Math.round(this.holdMs * 1.6) : this.holdMs;
        const dw = h.dwell.update(target.id, t, hold);
        this._emit('dwell', { x: h.x, y: h.y, progress: h.pinching ? 1 : dw.progress, id: target.id });
        if (dw.fired || h.event === 'down' || h.push) {
          this._emit('press', { x: h.x, y: h.y, id: target.id, via: h.event === 'down' ? 'pinch' : h.push ? 'push' : 'dwell' });
          this.comfort?.notePress(t);
          h.dwell.latched = true;
          h.blockUntilRelease = h.pinching;
        }
        continue;
      }
      h.dwell.update(null, t, this.holdMs);
      if (h.push && !h.pinching && !h.active) this._emit('press', { x: h.x, y: h.y, id: null, via: 'push' });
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
export function syntheticHand(pose = 'open', { x = 0.5, y = 0.5, size = 0.18 } = {}) {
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
  } else if (pose === 'fist') {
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
  return lm;
}

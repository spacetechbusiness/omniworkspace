/**
 * Who is at the helm: one person by default, a crew when that person allows it.
 *
 * Browsers have no proximity sensor (the Proximity Sensor API never shipped), so "near" comes from
 * what the app already has:
 *   hands   the palm's width in the camera frame. A palm about 7 cm wide fills ~10% of a laptop
 *           camera's view at 60 cm and ~4% at 1.5 m, so a minimum width is a distance limit.
 *   voice   how far the voice stands above the room's own noise (dB over the noise floor).
 *
 * And "the same person" comes from two light prints, kept only on this device:
 *   hand    the palm's proportions (wrist to knuckles, knuckle to knuckle: rigid in every pose) and,
 *           when the hand is open, each finger's length against the palm width. Scale-free, so the
 *           distance to the camera does not change it.
 *   voice   the median pitch, the spectral centroid and the share of energy in six bands, over the
 *           voiced part of what was said.
 * Each print keeps a mean and a spread per number (Welford); a new reading is compared by its
 * average squared z-score. This tells one person from a bystander or a TV in the room. It is NOT
 * security: a webcam and a laptop microphone cannot stop someone set on imitating you.
 *
 * Everything here is pure (no DOM, no audio): the app feeds landmarks and audio frames in.
 */

const dist = (a, b, k = 1) => Math.hypot((a.x - b.x) * k, a.y - b.y);
const chain = (lm, ids, k) => {
  let s = 0;
  for (let i = 1; i < ids.length; i++) s += dist(lm[ids[i - 1]], lm[ids[i]], k);
  return s;
};

/** The palm's width (index knuckle to little-finger knuckle) as a share of the frame width. */
export function palmWidth(lm, aspect = 1) {
  return lm?.[5] && lm?.[17] ? dist(lm[5], lm[17], aspect) : 0;
}

/** How near a hand is: 'near' | 'far', against a minimum palm width (0 = any distance). */
export function handNear(lm, aspect = 1, minPalm = PROXIMITY.near.palm) {
  return palmWidth(lm, aspect) >= minPalm;
}

/** The closeness settings: how big a palm must look, how far a voice must stand out. */
export const PROXIMITY = {
  close: { palm: 0.08, db: 18, label: 'Close (about an arm’s length)' },
  near: { palm: 0.055, db: 12, label: 'Near (about a metre)' },
  room: { palm: 0, db: 0, label: 'Anywhere in the room' },
};

/** Is the hand open enough to measure the fingers (every fingertip far from the wrist)? */
function fingersOut(lm, k) {
  const w = palmWidth(lm, k);
  return [8, 12, 16, 20].every((i) => dist(lm[0], lm[i], k) > 1.9 * w);
}

/**
 * A hand print: {palm: [6 ratios], fingers: [5 ratios] | null}. The palm part is measured in any
 * pose; the fingers only when the hand is open. Null for a hand too small to measure.
 */
export function handPrint(lm, aspect = 1) {
  if (!lm || lm.length < 21) return null;
  const w = palmWidth(lm, aspect);
  if (!(w > 1e-3)) return null;
  const d = (a, b) => dist(lm[a], lm[b], aspect) / w;
  const palm = [d(0, 5), d(0, 17), d(0, 9), d(5, 9), d(9, 13), d(13, 17)];
  const fingers = fingersOut(lm, aspect) ? [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].map((ids) => chain(lm, ids, aspect) / w) : null;
  return { palm, fingers };
}

// ------------------------------------------------------------------ voice

/** Six bands (Hz) whose share of the energy describes a voice's colour. */
export const VOICE_BANDS = [
  [100, 300],
  [300, 700],
  [700, 1500],
  [1500, 3000],
  [3000, 5000],
  [5000, 8000],
];

/** Pitch of one frame by autocorrelation (70-400 Hz), or 0 when it is not voiced. O(n·lags). */
export function pitchOf(samples, rate) {
  const n = samples.length;
  let e = 0;
  for (let i = 0; i < n; i++) e += samples[i] * samples[i];
  if (e / n < 1e-6) return 0;
  const lo = Math.floor(rate / 400);
  const hi = Math.min(n - 1, Math.ceil(rate / 70));
  let best = 0;
  let lag = 0;
  for (let L = lo; L <= hi; L++) {
    let c = 0;
    for (let i = 0; i + L < n; i++) c += samples[i] * samples[i + L];
    if (c > best) {
      best = c;
      lag = L;
    }
  }
  return lag && best / e > 0.45 ? rate / lag : 0;
}

/**
 * One audio frame's features: {db, pitch, centroid, bands}. spectrum is the magnitude (dB, as
 * AnalyserNode.getFloatFrequencyData gives it) for bins of binHz each; samples the time-domain
 * frame (optional: no pitch without it).
 */
export function voiceFrame({ spectrum, binHz, samples = null, rate = 0, db = null }) {
  let total = 0;
  let weighted = 0;
  const bands = VOICE_BANDS.map(() => 0);
  for (let i = 1; i < spectrum.length; i++) {
    const f = i * binHz;
    if (f < 80 || f > 8000) continue;
    const p = 10 ** (spectrum[i] / 10);
    total += p;
    weighted += p * f;
    for (let b = 0; b < VOICE_BANDS.length; b++) if (f >= VOICE_BANDS[b][0] && f < VOICE_BANDS[b][1]) bands[b] += p;
  }
  const level = db ?? (total > 0 ? 10 * Math.log10(total) : -120);
  return { db: level, pitch: samples ? pitchOf(samples, rate) : 0, centroid: total ? weighted / total : 0, bands: total ? bands.map((b) => b / total) : bands };
}

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/**
 * A voice print from frames over an utterance: only the voiced frames (pitch found, louder than
 * the floor) count. Returns {vec, voiced, db, floor} or null when too little was voiced.
 */
export function voicePrint(frames, { floor = null, minVoiced = 6 } = {}) {
  if (!frames?.length) return null;
  const nf = floor ?? noiseFloor(frames);
  const voiced = frames.filter((f) => f.pitch > 0 && f.db > nf + 6);
  if (voiced.length < minVoiced) return null;
  const vec = [Math.log(median(voiced.map((f) => f.pitch))), median(voiced.map((f) => f.centroid)) / 1000, ...VOICE_BANDS.map((_, b) => median(voiced.map((f) => f.bands[b])) * 10)];
  return { vec, voiced: voiced.length, db: median(voiced.map((f) => f.db)), floor: nf };
}

/** The room's noise level: the quietest tenth of the frames. */
export function noiseFloor(frames) {
  const s = frames.map((f) => f.db).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length * 0.1)] : -120;
}

/** Is the voice near: this far over the noise floor (dB)? */
export const voiceNear = (print, minDb = PROXIMITY.near.db) => !!print && print.db - print.floor >= minDb;

// ------------------------------------------------------------------ prints: learn and compare

/** Mean and spread per number, learned one sample at a time (Welford). Plain data: saved as JSON. */
export function learn(model, vec) {
  if (!vec) return model;
  const m = model && model.n && model.mean.length === vec.length ? { n: model.n, mean: [...model.mean], m2: [...model.m2] } : { n: 0, mean: vec.map(() => 0), m2: vec.map(() => 0) };
  m.n++;
  for (let i = 0; i < vec.length; i++) {
    const d = vec[i] - m.mean[i];
    m.mean[i] += d / m.n;
    m.m2[i] += d * (vec[i] - m.mean[i]);
  }
  return m;
}

/**
 * How unlike the print a reading is: the root mean squared z-score. The spread is never taken
 * below floorShare of the mean (one steady enrolment would otherwise make every later reading
 * look foreign). ~1 is the person; above `tolerance` is someone else. Infinity without a print.
 */
export function unlike(model, vec, floorShare = 0.04) {
  if (!model?.n || !vec || model.mean.length !== vec.length) return Infinity;
  let s = 0;
  for (let i = 0; i < vec.length; i++) {
    const sd = Math.max(Math.sqrt(model.m2[i] / Math.max(1, model.n - 1)), Math.abs(model.mean[i]) * floorShare, 1e-3);
    const z = (vec[i] - model.mean[i]) / sd;
    s += z * z;
  }
  return Math.sqrt(s / vec.length);
}

/** A hand print model is two models: the palm (always) and the fingers (open hand). */
export function learnHand(model = {}, print) {
  if (!print) return model;
  return { palm: learn(model.palm, print.palm), fingers: print.fingers ? learn(model.fingers, print.fingers) : model.fingers || null };
}
export function unlikeHand(model, print) {
  if (!model?.palm?.n || !print) return Infinity;
  const a = unlike(model.palm, print.palm);
  if (!print.fingers || !model.fingers?.n) return a;
  return Math.max(a, unlike(model.fingers, print.fingers));
}

/** How strict the match is (higher = more forgiving). */
export const MATCH = { strict: 2.2, medium: 3.2, loose: 4.5 };

// ------------------------------------------------------------------ the crew and the rule

/**
 * The crew: {mode: 'solo'|'crew', ownerId, people: [{id, name, hand?, voice?}], guests,
 * closeness: 'close'|'near'|'room', match: 'strict'|'medium'|'loose'}.
 * Solo: only the owner. Crew (only the owner can switch it on): everyone named; guests too if
 * the owner lets them.
 */
export function defaultCrew(name = '') {
  return { mode: 'solo', ownerId: 'p1', people: [{ id: 'p1', name: String(name).slice(0, 40) }], guests: false, closeness: 'room', match: 'medium' };
}

/** The person a print belongs to: {person, d} for the closest one within tolerance, else null. */
export function whoIs(crew, kind, print) {
  const tol = MATCH[crew?.match] || MATCH.medium;
  let best = null;
  for (const p of crew?.people || []) {
    const d = kind === 'hand' ? unlikeHand(p.hand, print) : unlike(p.voice, print?.vec ?? print);
    if (d <= tol && (!best || d < best.d)) best = { person: p, d };
  }
  return best;
}

/**
 * May this hand or voice act? {ok, person, why}. Without a print of that kind for the people who
 * may act, only closeness counts (the owner has not taught the app their hand or voice yet).
 */
export function mayAct(crew, kind, print, { near = true } = {}) {
  if (!crew) return { ok: true, person: null, why: 'no crew' };
  if (!near) return { ok: false, person: null, why: 'too far' };
  const owner = crew.people.find((p) => p.id === crew.ownerId) || crew.people[0];
  const allowed = crew.mode === 'crew' ? crew.people : [owner];
  const taught = allowed.filter((p) => (kind === 'hand' ? p.hand?.palm?.n : p.voice?.n));
  const match = whoIs({ ...crew, people: allowed }, kind, print);
  if (match) return { ok: true, person: match.person, why: 'matched' };
  if (crew.mode === 'crew' && crew.guests) return { ok: true, person: null, why: 'guest' };
  if (!taught.length) return { ok: true, person: crew.mode === 'solo' ? owner : null, why: 'closeness only' };
  return { ok: false, person: null, why: crew.mode === 'solo' ? `not ${owner?.name || 'the owner'}` : 'not in the crew' };
}

/**
 * The hands gate, frame by frame. Each hand is followed by where its palm is (as the gesture
 * engine does); a hand's verdict is kept while it stays, so a print measured once (or a few open
 * frames) decides for the whole time it is in view. Far hands never pass; in solo mode at most
 * two hands (one person's) pass, the nearest first. O(hands²) per frame, hands <= 4.
 */
export class HandGate {
  constructor({ crew = null, aspect = 1, need = 4, goneMs = 600 } = {}) {
    this.crew = crew;
    this.aspect = aspect;
    this.need = need;
    this.goneMs = goneMs;
    this.tracks = [];
    this.lastWho = null;
  }
  setCrew(crew) {
    this.crew = crew;
    for (const t of this.tracks) t.verdict = null; // judge again under the new rule
  }
  /** frames: [{landmarks, handedness}] -> the frames that may act (same objects). */
  filter(frames, t, aspect = this.aspect) {
    const crew = this.crew;
    if (!crew) return frames;
    const minPalm = (PROXIMITY[crew.closeness] || PROXIMITY.near).palm;
    const seen = [];
    for (const f of frames) {
      const lm = f.landmarks;
      if (!lm?.[9]) continue;
      const palm = { x: lm[9].x * aspect, y: lm[9].y };
      let tr = null;
      let bestD = 0.25;
      for (const x of this.tracks) {
        if (seen.includes(x)) continue;
        const d = Math.hypot(x.palm.x - palm.x, x.palm.y - palm.y);
        if (d < bestD) {
          bestD = d;
          tr = x;
        }
      }
      if (!tr) {
        tr = { palm, print: null, samples: 0, verdict: null, person: null, seen: t };
        this.tracks.push(tr);
      }
      tr.palm = palm;
      tr.seen = t;
      tr.frame = f;
      tr.size = palmWidth(lm, aspect);
      seen.push(tr);
      if (tr.verdict === null || tr.verdict === 'pending') {
        tr.print = learnHand(tr.print || {}, handPrint(lm, aspect));
        tr.samples++;
        const reading = tr.print.palm?.n ? { palm: tr.print.palm.mean, fingers: tr.print.fingers?.n ? tr.print.fingers.mean : null } : null;
        if (tr.samples >= this.need) {
          const r = mayAct(crew, 'hand', reading);
          tr.verdict = r.ok ? 'ok' : 'no';
          tr.person = r.person;
          tr.why = r.why;
        } else tr.verdict = 'pending';
      }
    }
    this.tracks = this.tracks.filter((x) => t - x.seen < this.goneMs);
    // near and allowed (a hand still being measured may act: a print needs a few frames)
    let pass = seen.filter((x) => x.size >= minPalm && x.verdict !== 'no');
    if (crew.mode === 'solo') pass = pass.sort((a, b) => b.size - a.size).slice(0, 2);
    this.lastWho = pass.find((x) => x.person)?.person || null;
    this.blocked = seen.length - pass.length;
    return frames.filter((f) => pass.some((x) => x.frame === f));
  }
}

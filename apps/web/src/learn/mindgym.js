/**
 * Mind gym: hand-sign exercises with a self-awareness check. Pure logic (the Assistant draws it).
 *
 *   memory   a sequence of signs is shown, hidden, and repeated; it grows by one after a correct
 *            answer and shrinks after a miss (adaptive span, like a digit-span test).
 *   mirror   a two-hand pattern (left sign, right sign) to copy quickly: focus and coordination.
 *   calm     open and close the hand with a slow breath (6 per minute), feeling rated before
 *            and after.
 *
 * Before each answer the person says how sure they are (1-5). Calibration compares confidence
 * with results: the closer they track, the better one knows one's own mind (metacognition).
 * All O(n) in the sequence or history length.
 */
export const GYM_SIGNS = ['peace', 'three', 'horns', 'pinky', 'thumbs-up', 'call'];
export const SIGN_ICON = { peace: '✌', three: '🖖', horns: '🤘', pinky: '☝︎', 'thumbs-up': '👍', call: '🤙', 'thumbs-down': '👎', open: '✋', fist: '✊' };
export const SIGN_NAME = { peace: 'two fingers', three: 'three fingers', horns: 'index + little', pinky: 'little finger', 'thumbs-up': 'thumbs up', call: 'thumb + little', 'thumbs-down': 'thumbs down' };

/** Small seeded generator (mulberry32) so a session can be replayed in tests. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n signs, no sign twice in a row (easier to see, harder to guess). */
export function makeSequence(rand, n, signs = GYM_SIGNS) {
  const out = [];
  while (out.length < n) {
    const s = signs[Math.floor(rand() * signs.length)];
    if (s !== out[out.length - 1]) out.push(s);
  }
  return out;
}

/** Score an answer: exact positions right, and whether all of it was right. */
export function scoreAnswer(seq, answer) {
  let right = 0;
  for (let i = 0; i < seq.length; i++) if (answer[i] === seq[i]) right++;
  return { right, of: seq.length, perfect: right === seq.length && answer.length === seq.length };
}

/** Next span: up one after a perfect round, down one after two misses in a row (min 2, max 9). */
export function nextSpan(span, history) {
  const last = history[history.length - 1];
  const prev = history[history.length - 2];
  if (last?.perfect) return Math.min(9, span + 1);
  if (last && !last.perfect && prev && !prev.perfect) return Math.max(2, span - 1);
  return span;
}

/** A two-hand pattern for the mirror drill. */
export function mirrorPattern(rand) {
  const [l, r] = makeSequence(rand, 2);
  return { left: l, right: r };
}

/**
 * How well confidence (1-5) matched results (share right, 0-1) over the rounds:
 * 1 - mean |confidence/5 scaled to 0-1 - accuracy|. 1 = perfectly calibrated.
 */
export function calibration(rounds) {
  const rs = rounds.filter((r) => r.confidence);
  if (!rs.length) return null;
  const err = rs.reduce((s, r) => s + Math.abs((r.confidence - 1) / 4 - r.right / r.of), 0) / rs.length;
  const over = rs.reduce((s, r) => s + ((r.confidence - 1) / 4 - r.right / r.of), 0) / rs.length;
  return { score: +(1 - err).toFixed(2), bias: over > 0.15 ? 'over' : over < -0.15 ? 'under' : 'even', rounds: rs.length };
}

/** Breath pacing for the calm drill: hand openness target 0..1 at time t (ms), 6 breaths a minute. */
export function breathTarget(t, bpm = 6) {
  const period = 60000 / bpm;
  const ph = (t % period) / period;
  // breathe in 4 s (open), out 6 s (close)
  return ph < 0.4 ? 0.5 - 0.5 * Math.cos((Math.PI * ph) / 0.4) : 0.5 + 0.5 * Math.cos((Math.PI * (ph - 0.4)) / 0.6);
}

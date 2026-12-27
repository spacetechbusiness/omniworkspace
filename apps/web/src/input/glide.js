/**
 * Glide: what is drawn for a hand (its cursor, and the window it carries) eases toward the hand's
 * position at the display's frame rate instead of jumping at the camera's (about 30 per second).
 *
 * Per frame each point moves a fraction 1 - e^(-dt/tau) of the way to its target: an
 * exponential (critically damped, first order) approach. It never overshoots, and it covers 95 %
 * of a jump in about 3·tau whatever the frame rate. Where presses and dwell land is unchanged:
 * the engine still decides on the hand's real position; only the picture is smoothed.
 *
 * Cost: O(h) per animation frame for h hands; the loop stops when every point has arrived.
 */
export const GLIDE_TAU_MS = 55;
const ARRIVED_PX = 0.35;

export function createGlide({ tau = GLIDE_TAU_MS, snapPx = 900, onFrame, raf = globalThis.requestAnimationFrame?.bind(globalThis), caf = globalThis.cancelAnimationFrame?.bind(globalThis), now = () => performance.now() } = {}) {
  const pts = new Map(); // key -> {x, y, tx, ty}
  let id = 0;
  let last = 0;

  const step = (t = now()) => {
    const dt = Math.min(64, Math.max(1, t - (last || t - 16)));
    last = t;
    const a = 1 - Math.exp(-dt / tau);
    let moving = false;
    for (const [key, p] of pts) {
      p.x += (p.tx - p.x) * a;
      p.y += (p.ty - p.y) * a;
      if (Math.abs(p.tx - p.x) < ARRIVED_PX && Math.abs(p.ty - p.y) < ARRIVED_PX) {
        p.x = p.tx;
        p.y = p.ty;
      } else moving = true;
      onFrame?.(key, p.x, p.y);
    }
    id = moving && raf ? raf(step) : 0;
    if (!moving) last = 0;
  };
  const kick = () => {
    if (!id && raf) id = raf(step);
  };

  return {
    /** New target for a hand. A first sighting, or a jump farther than snapPx, lands at once. */
    set(key, x, y) {
      const p = pts.get(key);
      if (!p || Math.hypot(x - p.x, y - p.y) > snapPx) {
        pts.set(key, { x, y, tx: x, ty: y });
        onFrame?.(key, x, y);
        return;
      }
      p.tx = x;
      p.ty = y;
      kick();
    },
    /** Put a point exactly on (x, y) now (a grab starts where the hand is). */
    jump(key, x, y) {
      pts.set(key, { x, y, tx: x, ty: y });
      onFrame?.(key, x, y);
    },
    /** Finish the glide for a point at once (a release lands exactly where the hand let go). */
    flush(key) {
      const p = pts.get(key);
      if (!p) return null;
      p.x = p.tx;
      p.y = p.ty;
      onFrame?.(key, p.x, p.y);
      return { x: p.x, y: p.y };
    },
    get(key) {
      const p = pts.get(key);
      return p ? { x: p.x, y: p.y } : null;
    },
    remove(key) {
      pts.delete(key);
    },
    clear() {
      pts.clear();
      if (id && caf) caf(id);
      id = 0;
      last = 0;
    },
    /** For tests: run one frame at time t. */
    tick: step,
  };
}

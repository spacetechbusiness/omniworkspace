// Run: node scripts/bench-smoothing.mjs
// Hand smoothing: old vs new medium filter, with and without the display glide.
// Camera 30 fps with 3 px landmark noise; screen 120 Hz. A hand at rest, then a 600 px reach in 0.5 s.
import { MotionCursor, SENSITIVITY } from '../packages/hands-voice/src/gestures.js';
import { createGlide } from '../apps/web/src/input/glide.js';
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const truth = (t) => { if (t < 1000) return 300; if (t > 1500) return 900; const u = (t - 1000) / 500; return 300 + 600 * (u * u * (3 - 2 * u)); };
function run(sens, glide) {
  seed = 7; const mc = new MotionCursor(sens); let cam = null; const out = [];
  let q = null; const g = glide ? createGlide({ raf: (f) => ((q = f), 1), caf: () => (q = null), onFrame: () => {} }) : null;
  for (let t = 0; t <= 2500; t += 1000 / 120) {
    if (!cam || t - cam.t >= 1000 / 30) { const c = mc.update({ x: truth(t) + 3 * gauss(), y: 400 + 3 * gauss() }, t); cam = { t, x: c.x, y: c.y }; g?.set('R', c.x, c.y); }
    if (g) { q?.(t); const p = g.get('R'); out.push({ t, x: p.x, y: p.y }); } else out.push({ t, x: cam.x, y: cam.y });
  }
  const rest = out.filter((p) => p.t > 300 && p.t < 1000), still = out.filter((p) => p.t > 1900);
  const shake = (a) => { let s = 0; for (let i = 1; i < a.length; i++) s += Math.hypot(a[i].x - a[i - 1].x, a[i].y - a[i - 1].y); return s / (a.length - 1); };
  // biggest single screen step during the reach (what reads as a "jump")
  let jump = 0; for (let i = 1; i < out.length; i++) if (out[i].t > 1000 && out[i].t < 1700) jump = Math.max(jump, Math.abs(out[i].x - out[i - 1].x));
  const arrive = out.find((p) => p.t > 1000 && Math.abs(p.x - 900) < 5).t - 1500;
  return { rest_px_per_frame: +shake(rest).toFixed(3), still_after_px_per_frame: +shake(still).toFixed(3), biggest_step_px: +jump.toFixed(1), within5px_after_reach_ms: Math.round(arrive) };
}
const oldMed = { ...SENSITIVITY.medium, minCutoff: 0.85, beta: 0.012 };
console.table({ 'before (old medium, camera frames)': run(oldMed, false), 'new filter only': run(SENSITIVITY.medium, false), 'new filter + glide (shipped)': run(SENSITIVITY.medium, true) });

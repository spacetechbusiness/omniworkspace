// Hot-path micro-benchmark (docs/testing.md entry 50): old vs new board/store algorithms.
// Run: node scripts/bench-hotpaths.mjs
import { upsertSorted } from '../apps/web/src/lib/sorted.js';
const time = (f, n) => { const t = performance.now(); for (let i = 0; i < n; i++) f(i); return ((performance.now() - t) / n * 1000).toFixed(1) + ' µs'; };
for (const N of [100, 1000, 5000]) {
  const base = Array.from({ length: N }, (_, i) => ({ id: 'm' + i, start: i * 1000 }));
  const m = (i) => ({ id: 'm' + (i % N), start: Math.floor(Math.random() * N * 1000) });
  console.log(`meetings N=${N}: old filter+sort ${time((i) => [...base.filter((x) => x.id !== m(i).id), m(i)].sort((p, q) => p.start - q.start), 300)}  new upsertSorted ${time((i) => upsertSorted(base, m(i)), 300)}`);
  const wins = Array.from({ length: N }, (_, i) => ({ id: 'w' + i, x: (i % 40) * 50, y: Math.floor(i / 40) * 50, w: 400, h: 300, z: i }));
  const wx = 600, wy = 400;
  console.log(`hit test   N=${N}: old filter+sort ${time(() => wins.filter((w) => wx >= w.x && wx <= w.x + w.w && wy >= w.y && wy <= w.y + w.h).sort((p, q) => q.z - p.z)[0], 2000)}  new one pass ${time(() => { let h = null; for (const w of wins) if (wx >= w.x && wx <= w.x + w.w && wy >= w.y && wy <= w.y + w.h && (!h || w.z > h.z)) h = w; return h; }, 2000)}`);
  const ids = Array.from({ length: N }, (_, i) => 'w' + (i * 2));
  console.log(`lock/min   N=${N}: old includes ${time(() => wins.map((w) => (ids.includes(w.id) ? 1 : 0)), 50)}  new Set ${time(() => { const s = new Set(ids); return wins.map((w) => (s.has(w.id) ? 1 : 0)); }, 50)}`);
}

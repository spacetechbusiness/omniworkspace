import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGlide, GLIDE_TAU_MS } from '../src/input/glide.js';

// a manual frame clock: raf() queues, tick(t) runs a frame
const clock = () => {
  let cb = null;
  return { raf: (f) => ((cb = f), 1), caf: () => (cb = null), run: (t) => { const f = cb; cb = null; f?.(t); }, pending: () => !!cb };
};

test('glide: eases toward the hand without overshoot, lands, then stops its loop', () => {
  const c = clock();
  const seen = [];
  const g = createGlide({ raf: c.raf, caf: c.caf, onFrame: (k, x, y) => seen.push({ k, x, y }) });
  g.set('R', 100, 100); // first sighting lands at once
  assert.deepEqual(g.get('R'), { x: 100, y: 100 });
  g.set('R', 200, 100);
  assert.ok(c.pending(), 'a frame is scheduled');
  let t = 1000;
  const xs = [];
  for (let i = 0; i < 40 && c.pending(); i++) {
    c.run((t += 16.7));
    xs.push(g.get('R').x);
  }
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] >= xs[i - 1] && xs[i] <= 200, 'monotone, no overshoot');
  assert.ok(xs[0] > 100 && xs[0] < 150, 'first frame moves part of the way');
  assert.equal(g.get('R').x, 200, 'arrives exactly');
  assert.ok(!c.pending(), 'loop stops once arrived');
  // about 95 % of the way after 3·tau
  const g2 = createGlide({ raf: c.raf, caf: c.caf });
  g2.set('L', 0, 0);
  g2.set('L', 100, 0);
  let t2 = 0;
  for (let ms = 0; ms < 3 * GLIDE_TAU_MS; ms += 10) c.run((t2 += 10));
  assert.ok(Math.abs(g2.get('L').x - 95) < 3, `3·tau ≈ 95 % (${g2.get('L').x.toFixed(1)})`);
});

test('glide: flush lands at the hand at once; a far jump snaps; jump starts a carry in place', () => {
  const c = clock();
  const g = createGlide({ raf: c.raf, caf: c.caf, snapPx: 500 });
  g.set('R', 0, 0);
  g.set('R', 300, 40);
  c.run(16);
  assert.ok(g.get('R').x < 300);
  assert.deepEqual(g.flush('R'), { x: 300, y: 40 });
  g.set('R', 1200, 40); // farther than snapPx: a new hand, not a glide
  assert.deepEqual(g.get('R'), { x: 1200, y: 40 });
  g.jump('R', 10, 10);
  assert.deepEqual(g.get('R'), { x: 10, y: 10 });
  g.clear();
  assert.equal(g.get('R'), null);
});

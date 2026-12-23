import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RingBuffer, RollingRule, RollingMoments } from '../src/index.js';

test('RingBuffer keeps the newest values in order and reports what fell out', () => {
  const r = new RingBuffer(3);
  assert.equal(r.push(1), undefined);
  r.push(2);
  r.push(3);
  assert.equal(r.push(4), 1);
  assert.deepEqual([r.at(0), r.at(1), r.at(2)], [2, 3, 4]);
  assert.throws(() => new RingBuffer(0), RangeError);
});

test('RollingRule: an exact AP is recovered with zero exceptions, over a sliding window', () => {
  const r = new RollingRule(6);
  // v = 7 + 0.5 t, sampled every 33 ms, far from t = 0 (base handling)
  for (let i = 0; i < 40; i++) r.push(1e5 + i * 33, 7 + 0.5 * (1e5 + i * 33));
  const rule = r.rule();
  assert.equal(rule.n, 6);
  assert.ok(Math.abs(rule.h - 0.5) < 1e-9, `slope ${rule.h}`);
  assert.ok(rule.sigma < 1e-6, `sigma ${rule.sigma}`);
  assert.ok(Math.abs(rule.value(1e5 + 39 * 33) - (7 + 0.5 * (1e5 + 39 * 33))) < 1e-6);
});

test('RollingRule: the sums equal a fresh least-squares fit of the window at every step', () => {
  const r = new RollingRule(5);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const ts = [];
  const vs = [];
  for (let i = 0; i < 200; i++) {
    const t = i * 33 + (i > 100 ? 2e6 : 0); // a jump in time forces a rebase
    const v = 100 + 3 * Math.sin(i / 7) + rnd();
    r.push(t, v);
    ts.push(t);
    vs.push(v);
    const w = Math.min(5, ts.length);
    const T = ts.slice(-w);
    const V = vs.slice(-w);
    if (w < 3) continue;
    const mt = T.reduce((a, b) => a + b) / w;
    const mv = V.reduce((a, b) => a + b) / w;
    let num = 0;
    let den = 0;
    for (let k = 0; k < w; k++) {
      num += (T[k] - mt) * (V[k] - mv);
      den += (T[k] - mt) ** 2;
    }
    const h = num / den;
    let sse = 0;
    for (let k = 0; k < w; k++) sse += (V[k] - (mv + h * (T[k] - mt))) ** 2;
    const rule = r.rule();
    assert.ok(Math.abs(rule.h - h) < 1e-6, `slope at ${i}: ${rule.h} vs ${h}`);
    assert.ok(Math.abs(rule.sigma - Math.sqrt(sse / (w - 2))) < 1e-5, `sigma at ${i}`);
    assert.ok(Math.abs(rule.value(t) - (mv + h * (t - mt))) < 1e-6, `value at ${i}`);
  }
});

test('RollingMoments: mean, variance and median of the window', () => {
  const m = new RollingMoments(4);
  for (const v of [9, 1, 2, 3, 4]) m.push(v);
  assert.equal(m.mean, 2.5);
  assert.ok(Math.abs(m.variance - 5 / 3) < 1e-12);
  assert.equal(m.median(), 2.5);
  m.push(100);
  assert.equal(m.median(), 3.5); // one outlier moves the median a little, the mean a lot
});

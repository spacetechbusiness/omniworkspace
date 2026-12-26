import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VirtualLattice } from '../src/packs/omni_virtual_pack/lib/vlattice.js';
import { simSignal, parseSeries, inferStep, ReplayRing, FEEDS } from '../src/packs/omni_virtual_pack/lib/feeds.js';

const T0 = Date.UTC(2026, 11, 26, 10, 0, 0);

test('a value goes to its box by formula and keeps its original millisecond', () => {
  const L = new VirtualLattice({ start: T0, dims: [{ name: 'time', step: 1000 }] });
  // boxes exist before any value: the rule gives every expected time, no memory yet
  assert.equal(L.expectedAt(42), T0 + 42000);
  assert.equal(L.pages.size, 0);
  for (const off of [0, 1, 499, 501, 1499, 123456789]) {
    const t = T0 + off;
    const i = L.place(t, off);
    assert.equal(i, Math.round(off / 1000));
    const box = L.get(i);
    assert.equal(box.expected + box.key, t, 'expected + key === original time');
    assert.equal(box.t, t);
    assert.ok(Math.abs(box.key) <= 500);
  }
  // before the start: refused, nothing stored
  assert.equal(L.place(T0 - 2000, 1), -1);
  assert.equal(L.rejected, 1);
});

test('memory follows: pages only where values landed', () => {
  const L = new VirtualLattice({ start: 0, dims: [{ name: 'time', step: 1 }] });
  L.place(5, 1);
  L.place(10_000, 2);
  L.place(9_999_999, 3);
  assert.equal(L.pages.size, 3);
  L.place(6, 4); // same page as the first
  assert.equal(L.pages.size, 3);
  const r = L.sizeReport();
  assert.equal(r.lattice, 3 * 256 * 17);
  assert.equal(r.plain, 4 * 16);
  assert.ok(r.csv > 4 * 26);
  assert.deepEqual([...L.range()].map((b) => b.value), [1, 4, 2, 3]);
  assert.deepEqual([...L.range(6, 10_001)].map((b) => b.index), [6, 10_000]);
});

test('running sums match plain adding after random inserts and replacements', () => {
  const L = new VirtualLattice({ start: 0, dims: [{ name: 'time', step: 10 }] });
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const truth = new Map();
  for (let k = 0; k < 5000; k++) {
    const t = Math.floor(rnd() * 200_000);
    const v = Math.round((rnd() - 0.3) * 1e4) / 100;
    const i = L.place(t, v);
    truth.set(i, v); // a second value in the same box replaces the first
  }
  const vals = [...truth.values()];
  const sum = vals.reduce((s, v) => s + v, 0);
  const st = L.stats();
  assert.equal(st.count, truth.size);
  assert.ok(Math.abs(st.total - sum) < 1e-6);
  assert.ok(Math.abs(st.mean - sum / vals.length) < 1e-9);
  const mean = sum / vals.length;
  const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  assert.ok(Math.abs(st.variance - variance) < 1e-6);
  const chk = L.checkPlain();
  assert.equal(chk.ok, true);
  assert.equal(chk.count, truth.size);
});

test('slope of a linear signal is the true slope', () => {
  const L = new VirtualLattice({ start: T0, dims: [{ name: 'time', step: 60000 }] });
  // 3 + 0.5 per minute, with jitter in the arrival millisecond
  for (let k = 0; k < 500; k++) L.place(T0 + k * 60000 + ((k * 37) % 900) - 450, 3 + 0.5 * k);
  const st = L.stats();
  assert.ok(Math.abs(st.slopePerStep - 0.5) < 1e-9);
  assert.ok(Math.abs(st.slopePerMs * 60000 - 0.5) < 1e-9);
  assert.ok(Math.abs(st.intercept - 3) < 1e-6);
  assert.equal(st.area, st.total * 60000);
});

test('more dimensions: time x coin, each coin its own slice', () => {
  const L = new VirtualLattice({ start: 0, dims: [{ name: 'time', step: 1000 }, { name: 'coin', size: 6, step: 0 }] });
  assert.equal(L.S, 6);
  const i = L.place(3000, 100, [2]);
  assert.equal(i, 3 * 6 + 2);
  assert.deepEqual(L.coordsOf(i), [3, 2]);
  assert.equal(L.expectedAt(i), 3000);
  L.place(4000, 110, [2]);
  L.place(3000, 5, [0]);
  assert.equal(L.stats([2]).count, 2);
  assert.equal(L.stats([2]).mean, 105);
  assert.equal(L.stats(0).total, 5);
  assert.equal(L.stats().count, 3);
  assert.equal(L.place(3000, 1, [6]), -1, 'outside the coin dimension');
  // an inner dimension with its own step shifts the expected time
  const M = new VirtualLattice({ start: 0, dims: [{ name: 'day', step: 86400000 }, { name: 'hour', size: 24, step: 3600000 }] });
  const j = M.place(86400000 + 5 * 3600000 + 12, 1, [5]);
  assert.deepEqual(M.coordsOf(j), [1, 5]);
  assert.equal(M.get(j).key, 12);
});

test('the simulated feed is deterministic; series parsing and step', () => {
  const a = simSignal(7);
  const b = simSignal(7);
  const xs = Array.from({ length: 50 }, (_, k) => a(k));
  assert.deepEqual(xs, Array.from({ length: 50 }, (_, k) => b(k)));
  assert.notDeepEqual(xs, Array.from({ length: 50 }, (_, k) => simSignal(8)(k)));
  assert.equal(FEEDS.sim.live, false);
  const csv = 'time,value\n2026-12-26T10:00:00Z,1\n2026-12-26T10:00:05Z,2\n2026-12-26T10:00:10Z,3.5\n';
  const rows = parseSeries(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[2][1], 3.5);
  assert.equal(inferStep(rows), 5000);
  assert.deepEqual(parseSeries('[[1766743200, 4], {"t": 1766743260, "value": 5}]').map((r) => r[1]), [4, 5]);
  const ring = new ReplayRing(4);
  for (let k = 0; k < 6; k++) ring.push(k * 1000, k);
  assert.deepEqual(ring.since(5000, 2500).map((r) => r[1]), [3, 4, 5]);
});

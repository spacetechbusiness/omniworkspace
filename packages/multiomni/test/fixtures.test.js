// Worked examples from the book and from the Python library's USAGE guide, as fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as mo from '../src/index.js';

const S = (x) => (typeof x === 'number' ? x : x.toString());
const F = (p, q) => mo.Rat.of(p, q);
const sumP = (v, p = 1) => v.reduce((a, x) => a.add(mo.toExact(x).pow(p)), mo.R0);

test('USAGE 1: arithmetic progressions', () => {
  assert.equal(S(mo.apSum(3, 2, 10)), '120');
  assert.equal(S(mo.apPowerSum(3, 2, 10, 2)), '1770');
  assert.equal(S(mo.apOmniSum(3, 2, 2, 3, 2)), '968');
  assert.equal(S(mo.apMidpointPowerSum(3, 2, 8, 2)), '968');
  assert.equal(S(mo.apPowerSumLadder(3, 2, 8, 2)), '968');
  assert.equal(mo.apIndexOf(3, 2, 100, 51), 24);
  assert.equal(mo.apCountLE(3, 2, 100, 50), 24);
});

test('USAGE 2: geometric progressions', () => {
  assert.equal(S(mo.gpSum(2, 3, 10)), '59048');
  assert.equal(S(mo.gpPowerSum(2, F(1, 2), 5, 2)), '341/64');
  assert.equal(S(mo.gpProduct(2, 3, 4)), '11664');
  assert.equal(S(mo.gpOmniSum(2, 3, 2, 2)), '80');
  assert.equal(mo.gpIndexOf(2, 3, 50, 2n * 3n ** 20n), 20);
});

test('USAGE 3: harmonic progressions', () => {
  assert.equal(S(mo.hpSumExact(1, 1, 10)), '7381/2520');
  assert.ok(Math.abs(mo.hpSum(1, 1, 10) - 2.9289682539682538) < 1e-12);
  assert.ok(Math.abs(mo.hpSum(1, 1, 1e12) - 28.208236780830582) < 1e-9);
  assert.ok(Math.abs(mo.harmonicApprox(1e100) - 230.8357249643061) < 1e-9);
});

test('USAGE 4-5: geometry and the bridge X = n^d', () => {
  assert.equal(S(mo.cubeVolume(4, 3)), '81');
  assert.ok(Math.abs(mo.ballVolume(4, 2.0) - 78.95683520871486) < 1e-9);
  const p = mo.ballVolumeExactParts(4);
  assert.equal(S(p.coef), '1/2');
  assert.equal(p.piPower, 2);
  assert.ok(Math.abs(mo.shapeVolume('simplex', 3, 2.0) - 0.9428090415820634) < 1e-12);
  assert.equal(mo.omniCount(10, 6), 1000000);
  assert.equal(mo.coordsToIndex([1, 2, 3], [4, 5, 6]), 45);
  assert.deepEqual(mo.indexToCoords(45, [4, 5, 6]), [1, 2, 3]);
});

test('USAGE 6: one segment', () => {
  const g = mo.OmniSegment('AP', 3, 2, 8);
  assert.deepEqual(g.values().map(S), ['3', '5', '7', '9', '11', '13', '15', '17']);
  assert.equal(S(g.total(2)), '968');
  assert.equal(S(g.powerSum(2, 5, 1)), '27');
});

test('USAGE 7: MultiOmni queries', () => {
  const vals = [5, 8, 11, 14, 17, 40, 80, 160, 320, 7];
  const m = mo.MultiOmni.fromValues(vals);
  assert.equal(S(m.rangeSumExact(2, 9, 3)), '37448988');
  assert.equal(S(m.totalExact()), '662');
  assert.equal(m.kthSmallest(4), 14);
  assert.equal(m.medianLow(), 14);
  assert.equal(m.countLE(100), 8);
  assert.equal(m.indexOf(160), 7);
  assert.equal(m.value(6), 80);
  assert.deepEqual(m.toNumbers(), vals);
  const r = mo.MultiOmni.refit([5, 8, 11, 14, 17, 20, 24, 26], 2);
  assert.equal(r.depth, 3);
  assert.equal(S(r.multi.totalExact()), '125');
  assert.deepEqual(r.multi.segs.map((g) => [g.family, S(g.a), S(g.h), g.n]), [
    ['AP', '5', '3', 4], ['AP', '17', '3', 2], ['AP', '24', '2', 2],
  ]);
});

test('USAGE 8: irregular reports to daily values', () => {
  const { days, values } = mo.irregularToDaily([0, 3, 7], [10, 40, 100]);
  assert.deepEqual(days, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(values.map(S), ['60/7', '10', '80/7', '90/7', '100/7', '110/7', '120/7']);
});

test('USAGE 9: hybrid structures', () => {
  const A = mo.OmniArray.fromValues(Array.from({ length: 334 }, (_, i) => 3 * i));
  A.set(10, 7);
  assert.equal(S(A.rangeSumExact(5, 50, 2)), '362704');
  const St = new mo.OmniStack();
  St.pushRun('AP', 0, 1, 1e12);
  assert.equal(S(St.popMany(5, 1)), '4999999999985');
  assert.equal(St.length, 999999999995);
  assert.equal(S(mo.boxSum(1, [2, 3], [0, 0], [3, 4], 2)), '842');
  assert.deepEqual(mo.gridCounts(3, 3), { nodes: 27, edges: 54 });
  assert.equal(mo.gridDist([0, 0, 0], [2, 3, 1]), 6);
  assert.equal(mo.gridPaths([0, 0], [3, 4]), 35);
});

test('USAGE 10: guarantees', () => {
  assert.equal(mo.guarantee('ap_power_sum'), 'exact');
  assert.match(mo.guarantee('hp_sum'), /^estimate/);
});

// ------------------------------------------------------------------ book worked examples

test('book ch5: multi-omni formula over 17 numbers', () => {
  const v = [4, 7, 10, 13, 16, 19, 22, 25, 50, 46, 42, 38, 34, 30, 26, 22, 13];
  const m = mo.MultiOmni.fromValues(v);
  assert.deepEqual([1, 2, 3].map((p) => S(m.totalExact(p))), ['417', '13269', '488853']);
  assert.equal(S(m.rangeSumExact(5, 13)), '276');
  assert.deepEqual(m.toNumbers(), v);
});

test('book ch16: segmentation scan finds 3 segments and the stray at position 6', () => {
  const v = [3, 5, 7, 9, 11, 13, 99, 17, 19, 21, 2, 6, 18, 54, 162, 40, 40, 40, 40];
  const m = mo.MultiOmni.fromValues(v);
  assert.equal(m.numSegments, 3);
  assert.deepEqual([...m.exceptions().keys()], [6]);
  assert.deepEqual(m.segs.map((g) => g.family), ['AP', 'GP', 'AP']);
  assert.equal(S(m.totalExact()), '606');
  assert.deepEqual(m.toNumbers(), v);
});

test('book: recursive refit of 8 values', () => {
  const r = mo.MultiOmni.refit([2, 4, 6, 8, 13, 10, 7, 9], 2);
  assert.equal(S(r.multi.totalExact()), '59');
  assert.equal(r.depth, 3);
});

test('book ch8: 32-number GP example sums exactly', () => {
  const a = Array.from({ length: 9 }, (_, j) => 3 * 2 ** j).filter((x) => x !== 48).concat([1000]);
  const b = Array.from({ length: 8 }, (_, j) => 5 * 3 ** j).filter((x) => x !== 135 && x !== 3645);
  const c = Array.from({ length: 15 }, (_, j) => mo.Rat.int(32768).mul(F(3, 2).pow(j))).concat([7, 11].map(mo.toExact));
  const all = [...a, ...b, ...c];
  assert.equal(all.length, 32);
  const m = mo.MultiOmni.fromValues(all);
  assert.equal(S(m.totalExact()), S(sumP(all)));
  assert.equal(S(m.totalExact()), '28647401');
  assert.equal(S(m.totalExact(2)), S(sumP(all, 2)));
});

test('book ch12: 34-number HP example has an exact total', () => {
  const d2 = Array.from({ length: 9 }, (_, k) => F(1, 2 + 3 * k)).filter((x) => !x.eq(F(1, 11))).concat([F(1, 100)]);
  const d3 = Array.from({ length: 8 }, (_, k) => F(1, 5 + 2 * k)).concat([F(1, 40), F(1, 60)]);
  const d4 = Array.from({ length: 16 }, (_, k) => F(1, 1 + k)).filter((x) => !x.eq(F(1, 7)) && !x.eq(F(1, 13))).concat([F(1, 3)]);
  const h = [...d2, ...d3, ...d4];
  assert.equal(h.length, 34);
  const m = mo.MultiOmni.fromValues(h);
  assert.equal(S(m.totalExact()), S(sumP(h)));
  assert.equal(S(m.totalExact()), '145449310639/26771144400');
  assert.ok(m.segs.some((g) => g.family === 'HP'));
});

test('book ch17: OmniArray range sums, then an insert', () => {
  const arr = [4, 7, 10, 13, 16, 19, 50, 45, 400, 35, 30, 1, 2, 4, 8];
  const A = mo.OmniArray.fromValues(arr);
  assert.equal(A.value(8), 400);
  assert.equal(S(A.rangeSumExact(2, 13)), '621');
  assert.equal(S(A.rangeSumExact(2, 13, 2)), '167541');
  A.insert(3, 100);
  assert.equal(S(A.rangeSumExact(2, 14)), '721');
  assert.deepEqual(A.toNumbers(), [4, 7, 10, 100, 13, 16, 19, 50, 45, 400, 35, 30, 1, 2, 4, 8]);
});

test('book ch18: affine tensor box sums', () => {
  const T = new mo.OmniTensor([4, 5]).addTile([0, 0], [4, 5], 5, [2, 3]);
  assert.equal(S(T.box([1, 2], [3, 5])), '102');
  assert.equal(S(T.box([1, 2], [3, 5], 2)), '1776');
  let full = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) full += 5 + 2 * i + 3 * j;
  assert.equal(S(T.box([0, 0], [4, 5])), String(full));
});

test('book ch19-21: stack, queue, linked list of runs', () => {
  const st = new mo.OmniStack();
  for (const x of [10, 15, 20, 25, 30, 35, 100, 103, 106, 7, 5, 3, 1]) st.push(x);
  assert.equal(st.runs.length, 3);
  assert.equal(S(st.popMany(6)), '225');
  const q = new mo.OmniQueue();
  for (const x of [1000, 1020, 1040, 1060, 1080, 7, 9, 11, 13, 500, 450, 400]) q.enqueue(x);
  q.dequeueMany(1);
  assert.equal(S(q.dequeueMany(6)), String(1020 + 1040 + 1060 + 1080 + 7 + 9));
  assert.equal(S(q.sumExact()), '1374');
  const L = new mo.OmniLinkedList([2, 5, 8, 11, 14, 17, 50, 45, 99, 40, 35, 100, 110, 120]);
  assert.equal(S(L.sumExact()), '656');
  L.insert(3, 1000);
  assert.equal(L.get(3), 1000);
  assert.equal(L.get(4), 11);
  L.delete(3);
  assert.equal(S(L.sumExact()), '656');
});

test('book ch22: AP range-add keeps rules (Fenwick over segments)', () => {
  const f = [4, 6, 8, 10, 12, 30, 27, 24, 21, 1, 2, 3, 4, 5, 6];
  const A = mo.OmniArray.fromValues(f);
  assert.equal(S(A.rangeSumExact(3, 12)), '130');
  A.addAP(2, 7, 5, 1);
  assert.equal(S(A.rangeSumExact(3, 12)), '160');
  const want = f.slice();
  for (let i = 2; i < 7; i++) want[i] += 5 + (i - 2);
  assert.deepEqual(A.toNumbers(), want);
});

test('book ch23: order statistics without sorting', () => {
  const v = [7, 11, 15, 19, 23, 27, 100, 91, 82, 73, 64, 3, 8, 13, 18];
  const m = mo.MultiOmni.fromValues(v);
  assert.equal(m.medianLow(), 19);
  const sorted = v.slice().sort((a, b) => a - b);
  for (let k = 0; k < v.length; k++) assert.equal(m.kthSmallest(k), sorted[k]);
});

test('formula edges: Dijkstra with chain contraction', () => {
  const g = new mo.OmniChainGraph();
  g.addChain('A', 'B', 1000, 2).addEdge('A', 'C', 5).addChain('C', 'B', 10, 1);
  const { dist, chainDist } = g.shortest('A');
  assert.equal(dist.get('B'), 15);
  assert.equal(chainDist('A~B', 990), Math.min(1980, 15 + 20));
});

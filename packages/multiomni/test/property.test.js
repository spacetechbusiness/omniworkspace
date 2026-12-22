// Property tests: every closed form against brute force on seeded random data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as mo from '../src/index.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ri = (r, a, b) => a + Math.floor(r() * (b - a + 1));

/** Structured data with noise: runs of every family plus random stretches and strays. */
function makeData(r, N) {
  const out = [];
  while (out.length < N) {
    const kind = ri(r, 0, 6);
    const n = ri(r, 2, 40);
    const a = ri(r, -50, 50);
    if (kind === 0) for (let t = 0; t < n; t++) out.push(a + ri(r, -9, 9) * 0 + t * (ri(r, -3, 3) || 1));
    else if (kind === 1) for (let t = 0, h = ri(r, -5, 5); t < n; t++) out.push(a + h * t);
    else if (kind === 2) for (let t = 0, q = ri(r, 2, 3); t < Math.min(n, 12); t++) out.push((a || 1) * q ** t);
    else if (kind === 3) for (let t = 0; t < n; t++) out.push(a + t * t);
    else if (kind === 4) for (let t = 0, P = [ri(r, 0, 5), ri(r, 0, 5), ri(r, 0, 5)]; t < n; t++) out.push(P[t % 3]);
    else if (kind === 5) for (let t = 0; t < n; t++) out.push(ri(r, -1000, 1000));
    else for (let t = 0; t < n; t++) out.push(t === 5 ? 9999 : a + 2 * t);
  }
  return out.slice(0, N);
}

const brute = (v, i, j, p) => v.slice(i, j).reduce((s, x) => s + BigInt(x) ** BigInt(p), 0n);

for (const seed of [1, 2, 3, 7, 42]) {
  test(`random structured data, seed ${seed}: lossless, sums, stats, search`, () => {
    const r = rng(seed);
    const v = makeData(r, 600);
    const m = mo.MultiOmni.fromValues(v);
    assert.deepEqual(m.toNumbers(), v, 'lossless');
    assert.ok(m.numSegments < v.length / 3, `segments ${m.numSegments}`);
    for (let q = 0; q < 60; q++) {
      const i = ri(r, 0, v.length - 1);
      const j = ri(r, i, v.length);
      const p = ri(r, 1, 3);
      assert.equal(m.rangeSumExact(i, j, p).toString(), brute(v, i, j, p).toString(), `sum ${i} ${j} ${p}`);
      if (j > i) {
        const sl = v.slice(i, j);
        assert.deepEqual(m.rangeMinMax(i, j), [Math.min(...sl), Math.max(...sl)], `minmax ${i} ${j}`);
      }
    }
    const sorted = v.slice().sort((a, b) => a - b);
    for (let q = 0; q < 25; q++) {
      const k = ri(r, 0, v.length - 1);
      assert.equal(m.kthSmallest(k), sorted[k], `kth ${k}`);
      const x = ri(r, -1200, 1200);
      assert.equal(m.countLE(x), sorted.filter((y) => y <= x).length, `countLE ${x}`);
      const target = v[ri(r, 0, v.length - 1)];
      assert.equal(m.indexOf(target), v.indexOf(target), `indexOf ${target}`);
    }
    // JSON round trips
    assert.deepEqual(mo.MultiOmni.fromDict(JSON.parse(JSON.stringify(m.toDict()))).toNumbers(), v);
    assert.deepEqual(mo.decodeNumbers(JSON.parse(JSON.stringify(mo.encodeNumbers(v)))), v);
    // trend vs brute force
    const tr = mo.trend(m);
    const n = v.length;
    const mt = (n - 1) / 2;
    const my = v.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0;
    v.forEach((y, t) => {
      sxy += (t - mt) * (y - my);
      sxx += (t - mt) ** 2;
    });
    assert.ok(Math.abs(tr.slope - sxy / sxx) < 1e-6 * Math.max(1, Math.abs(sxy / sxx)));
  });
}

test('decimals stay decimals (0.1 is 1/10) and scale away', () => {
  const v = [0.1, 0.2, 0.3, 0.4, 0.5, 12.5, 12.75, 13, 13.25, 13.5, 1.07, 3.33];
  const m = mo.MultiOmni.fromValues(v);
  assert.deepEqual(m.toNumbers(), v);
  assert.equal(m.segs[0].family, 'AP');
  assert.equal(m.rangeSumExact(0, 5).toString(), '3/2');
});

test('OmniArray mutations match a plain array', () => {
  const r = rng(9);
  const v = makeData(r, 300);
  const A = mo.OmniArray.fromValues(v);
  for (let q = 0; q < 200; q++) {
    const op = ri(r, 0, 4);
    const i = ri(r, 0, v.length - 1);
    const x = ri(r, -100, 100);
    if (op === 0) {
      A.set(i, x);
      v[i] = x;
    } else if (op === 1) {
      A.insert(i, x);
      v.splice(i, 0, x);
    } else if (op === 2 && v.length > 10) {
      A.delete(i);
      v.splice(i, 1);
    } else if (op === 3) {
      A.push(x);
      v.push(x);
    } else {
      const j = Math.min(v.length, i + ri(r, 1, 30));
      const c = ri(r, -5, 5), d = ri(r, -2, 2);
      A.addAP(i, j, c, d);
      for (let k = i; k < j; k++) v[k] += c + d * (k - i);
    }
    const a = ri(r, 0, v.length - 1);
    const b = ri(r, a, v.length);
    assert.equal(A.rangeSumExact(a, b, 1).toString(), brute(v, a, b, 1).toString(), `op ${q}`);
  }
  assert.deepEqual(A.toNumbers(), v);
});

test('virtual trillion-row column answers in closed form', () => {
  const m = mo.virtualColumn('AP 5 3 1e12');
  assert.equal(m.length, 1e12);
  // sum of 5 + 3t, t < 10^12 = 5e12 + 3 * (10^12 (10^12 - 1) / 2)
  const n = 10n ** 12n;
  assert.equal(m.totalExact().toString(), (5n * n + (3n * n * (n - 1n)) / 2n).toString());
  assert.equal(m.median(), 5 + 3 * (1e12 - 1) / 2);
  assert.deepEqual(m.window(999999999998, 1e12), [5 + 3 * 999999999998, 5 + 3 * 999999999999]);
  assert.equal(m.indexOf(5 + 3 * 123456789), 123456789);
  const b = mo.sampleBuckets(m, 100);
  assert.equal(b.length, 100);
  const c = mo.virtualColumn('CYC 1,2,3,2 1e9');
  assert.equal(c.total(), 2e9);
  assert.equal(c.countLE(2), 7.5e8);
});

test('table codec: lossless cells, MB of CSV into KB of rules', () => {
  const rows = [];
  const regions = ['North', 'South', 'East', 'West'];
  for (let i = 0; i < 20000; i++) {
    const day = new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 4) * 86400000).toISOString().slice(0, 10);
    rows.push([day, regions[i % 4], String(100 + (i % 50) * 2), (12.5 + (i % 10) * 0.25).toFixed(2), i === 777 ? '' : String(i * 3)]);
  }
  const csv = mo.toCSV(['date', 'region', 'units', 'price', 'id'], rows);
  const enc = mo.encodeTable(csv);
  assert.equal(mo.decodeTable(JSON.parse(JSON.stringify(enc.table))), csv);
  assert.ok(enc.stats.rawBytes > 600000);
  assert.ok(enc.stats.ruleBytes < 30000, `rules ${enc.stats.ruleBytes} bytes`);
  const cols = mo.tableColumns(enc.table);
  assert.equal(cols.units.total(), rows.reduce((a, r) => a + Number(r[2]), 0));
  // odd spellings survive as overrides
  const odd = 'a,b\n1.50,x\n2,y\n+3,"q,1"\n1e3,z\n';
  assert.equal(mo.decodeTable(mo.encodeTable(odd).table), odd);
});

test('stroke codec keeps every point within tolerance', () => {
  const pts = [];
  for (let i = 0; i < 400; i++) pts.push({ x: 100 + i * 1.5 + Math.sin(i / 9) * 4, y: 200 + Math.cos(i / 15) * 30, t: 1000 + i * 16.67 + (i % 3) * 0.4 });
  const enc = mo.encodeStroke(pts, 0.5);
  const dec = mo.decodeStroke(enc);
  assert.equal(dec.length, pts.length);
  for (let i = 0; i < pts.length; i++) {
    assert.ok(Math.abs(dec[i].x - pts[i].x) <= 0.5 + 1e-6);
    assert.ok(Math.abs(dec[i].y - pts[i].y) <= 0.5 + 1e-6);
    assert.ok(Math.abs(dec[i].t - pts[i].t) <= enc.h / 2 + 1e-6);
  }
  assert.ok(JSON.stringify(enc).length < JSON.stringify(pts).length / 3);
});

test('analysis: describe, histogram, correlation, groupBy', () => {
  const x = mo.MultiOmni.fromValues(Array.from({ length: 1000 }, (_, i) => i));
  const y = mo.MultiOmni.fromValues(Array.from({ length: 1000 }, (_, i) => 3 * i + 7));
  const d = mo.describe(x);
  assert.equal(d.count, 1000);
  assert.equal(d.sum, 499500);
  assert.equal(d.median, 499.5);
  assert.equal(d.segments, 1);
  assert.ok(Math.abs(mo.correlation(x, y) - 1) < 1e-12);
  const h = mo.histogram(x, 10);
  assert.equal(h.counts.reduce((a, b) => a + b, 0), 1000);
  const codes = mo.MultiOmni.fromValues(Array.from({ length: 1000 }, (_, i) => Math.floor(i / 250)));
  const g = mo.groupBy(codes, y, ['a', 'b', 'c', 'd']);
  assert.equal(g.length, 4);
  assert.equal(g.find((r) => r.key === 'a').count, 250);
  const f = mo.forecast(y, 3);
  assert.deepEqual(f.values, [3007, 3010, 3013]);
});

test('python-compatible scan', () => {
  const vals = [5, 8, 11, 14, 17, 40, 80, 160, 320, 7];
  const m = mo.MultiOmni.fromValues(vals, { compat: 'python' });
  assert.deepEqual(m.segs.map((g) => [g.family, g.n]), [['AP', 5], ['GP', 4], ['AP', 1]]);
});

test('NEST folds staircases and sawtooth resets into one rule', () => {
  const stairs = Array.from({ length: 4003 }, (_, i) => 20000 + Math.floor(i / 4));
  const saw = Array.from({ length: 5025 }, (_, i) => 100 + (i % 50) * 2);
  const shifted = Array.from({ length: 999 }, (_, i) => (i % 9) * (i % 9) + 7 * Math.floor(i / 9));
  for (const v of [stairs, saw, shifted]) {
    const m = mo.MultiOmni.fromValues(v);
    assert.ok(m.numSegments <= 2, `segments ${m.numSegments} ${m.segs.map((g) => g.family)}`);
    assert.deepEqual(m.toNumbers(), v);
    assert.deepEqual(mo.decodeNumbers(JSON.parse(JSON.stringify(mo.encodeNumbers(v)))), v);
    const r = rng(5);
    const sorted = v.slice().sort((a, b) => a - b);
    for (let q = 0; q < 30; q++) {
      const i = ri(r, 0, v.length - 1), j = ri(r, i, v.length), p = ri(r, 1, 3);
      assert.equal(m.rangeSumExact(i, j, p).toString(), brute(v, i, j, p).toString());
      if (j > i) assert.deepEqual(m.rangeMinMax(i, j), [Math.min(...v.slice(i, j)), Math.max(...v.slice(i, j))]);
      const k = ri(r, 0, v.length - 1);
      assert.equal(m.kthSmallest(k), sorted[k]);
      const target = v[ri(r, 0, v.length - 1)];
      assert.equal(m.indexOf(target), v.indexOf(target));
    }
    const tr = mo.trend(m);
    assert.ok(Number.isFinite(tr.slope));
    const A = mo.OmniArray.fromValues(v);
    A.insert(37, 5);
    const w = v.slice();
    w.splice(37, 0, 5);
    assert.equal(A.rangeSumExact(0, w.length).toString(), brute(w, 0, w.length, 1).toString());
  }
});

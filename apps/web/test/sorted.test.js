import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upsertSorted } from '../src/lib/sorted.js';

test('upsertSorted: binary insert keeps meetings in start order, replaces by id, keeps ties stable', () => {
  let list = [];
  const starts = [50, 10, 30, 30, 70, 0, 20];
  starts.forEach((start, i) => (list = upsertSorted(list, { id: `m${i}`, start })));
  assert.deepEqual(list.map((m) => m.start), [...starts].sort((a, b) => a - b));
  assert.deepEqual(list.filter((m) => m.start === 30).map((m) => m.id), ['m2', 'm3'], 'ties: arrival order');
  list = upsertSorted(list, { id: 'm0', start: 5 }); // moved
  assert.equal(list.length, 7);
  assert.deepEqual(list.map((m) => m.start), [0, 5, 10, 20, 30, 30, 70]);
  // the same result as the old filter + sort, on random data
  let a = [];
  let b = [];
  for (let i = 0; i < 500; i++) {
    const m = { id: `x${i % 120}`, start: Math.floor(Math.random() * 1000) };
    a = upsertSorted(a, m);
    b = [...b.filter((x) => x.id !== m.id), m].sort((p, q) => p.start - q.start);
  }
  assert.deepEqual(a.map((m) => m.start), b.map((m) => m.start));
});

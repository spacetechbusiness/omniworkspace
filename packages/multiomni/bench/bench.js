// Honest benchmark: scan cost, stored size, and query time vs a plain array / prefix sums.
import { MultiOmni, encodeNumbers } from '../src/index.js';

function time(fn, reps = 1) {
  const t = performance.now();
  let r;
  for (let i = 0; i < reps; i++) r = fn(i);
  return { ms: (performance.now() - t) / reps, r };
}

const N = Number(process.argv[2] || 1_000_000);
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const datasets = {
  'structured (AP runs + stairs + strays)': Array.from({ length: N }, (_, i) => (i % 1000 === 500 ? 99999 : 100 + (i % 5000) * 3 + Math.floor(i / 5000))),
  'daily staircase (4 rows per day)': Array.from({ length: N }, (_, i) => 20454 + Math.floor(i / 4)),
  'random (honest worst case)': Array.from({ length: N }, () => Math.floor(rnd() * 1e6)),
};

const rows = [];
for (const [name, v] of Object.entries(datasets)) {
  const scan = time(() => MultiOmni.fromValues(v));
  const m = scan.r;
  const payload = JSON.stringify(encodeNumbers(v));
  const rawJSON = JSON.stringify(v);
  const pre = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) pre[i + 1] = pre[i] + v[i];
  const Q = 2000;
  const qs = Array.from({ length: Q }, () => {
    const i = Math.floor(rnd() * N);
    return [i, i + Math.floor(rnd() * (N - i))];
  });
  const omni = time((k) => m.rangeSum(qs[k][0], qs[k][1]), Q);
  const prefix = time((k) => pre[qs[k][1]] - pre[qs[k][0]], Q);
  const loop = time((k) => {
    let s = 0;
    for (let i = qs[k][0]; i < qs[k][1]; i++) s += v[i];
    return s;
  }, 50);
  const med = time(() => m.median());
  rows.push({
    dataset: name,
    N,
    segments: m.numSegments,
    exceptions: m.numExceptions,
    'scan ms': scan.ms.toFixed(0),
    'raw JSON KB': (rawJSON.length / 1024).toFixed(0),
    'rules KB': (payload.length / 1024).toFixed(2),
    'rangeSum us': (omni.ms * 1000).toFixed(1),
    'prefix us': (prefix.ms * 1000).toFixed(2),
    'loop us': (loop.ms * 1000).toFixed(0),
    'median ms': med.ms.toFixed(1),
  });
}
console.table(rows);

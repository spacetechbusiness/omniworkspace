# Optimization metrics and KPIs, and how the multi-omnidimensional formulas and data structures get us there

For technical stakeholders and engineers. This document lists the optimization results Omni Workspace has measured, the KPIs that track them, and for each result the formula or hybrid data structure in `packages/multiomni` (`@omni/multiomni`) that produces it. Every number has a source. Numbers labelled **target** or **budget** are goals or test assertions, not results. Numbers labelled **estimate** are derived, not measured.

## Sources and measurement context

| Tag | Source | Date | What it is |
|---|---|---|---|
| **QP** | [quality-performance.md](quality-performance.md) | measured 2026-12-22 19:45 UTC | Browser runs of `e2e/perf.spec.js` against the production build: desktop Chromium, Pixel 7 Chromium with the CPU slowed 4x, iPhone 15 and iPad Pro 11 in WebKit. Budgets are assertions in that spec. |
| **TR** | [test-results.md](test-results.md) | 2026-12-22 21:00 UTC | Pass counts for unit, functional e2e and performance e2e suites. |
| **B** | `npm run bench` (`packages/multiomni/bench/bench.js`, N = 1,000,000) | 2026-12-23, two runs | Scan cost, stored size and range-sum time against a prefix-sum array and a loop. |
| **M1-M8** | Throwaway Node scripts written for this document (not in the repo), importing `packages/multiomni/src/index.js`, `packages/hands-voice/src/gestures.js` and `apps/web/src/data/demo.js` directly | 2026-12-23 | Described in each section, with the method and the median used. |
| **U** | `node --test` in `packages/multiomni` and `packages/hands-voice` | 2026-12-23 | Re-run of the two unit suites that hold the mechanisms below. |

Machine for B, M and U: Windows 11 Home 10.0.26300 x64, Intel Core i3-1305U (6 logical CPUs), 17 GB RAM as reported by `os.totalmem()`, Node v24.18.1. **Browser e2e tests and a web rebuild were running on the same machine during these runs**, so absolute times carry load noise. Each figure is a median of repeated runs; where runs differed noticeably, the range is shown.

## 1. Summary

| Area | KPI | Target / budget | Measured | Source | Mechanism |
|---|---|---|---|---|---|
| Storage | Demo sales table, lossless compression (57,600 rows x 9 columns) | No numeric target for the demo; lossless round trip is required (`encodeTable` decodes during encode) | **11.4x**: 3,191,170 bytes of CSV to 280,272 bytes of rules; decoded CSV identical | QP, M1 | Rules plus exceptions per column (AP, CYC, NEST), RAW fallback |
| Storage | Same table, the 8 rule-shaped columns only | none | **685x**: 2,905,302 to 4,240 bytes | M1 | as above |
| Storage | Same table, the deliberately noisy `temperature` column only | none | **1.04x**: 285,868 to 276,097 bytes (98.5% of the rule bytes) | M1 | RAW blocks: the honest worst case |
| Storage | Unit-test floor for a 20,000-row table | **target**: raw > 600,000 bytes into < 30,000 rule bytes | passes | U (`property.test.js`) | as above |
| Storage | 1,000,000 structured values (AP runs, stairs, strays) | none | 5,170 KB JSON to **14.6 KB** (about 354x); 1 segment, 1,000 exceptions | B | Greedy scan, then NEST folding |
| Storage | 1,000,000 random values | none | 6,725 KB to 6,724.5 KB (**1.0x**) | B | No structure: nothing to compress |
| Storage | Whiteboard stroke (120 points, 60 Hz) | **bound**: every point within the tolerance (app uses tol = 0.75 px) | circle 3.4x, straight line 16.9x; max error 0.374 px | M1 | Clock snap plus swing-door AP pieces |
| Query latency | Range sum over N = 10^7 values (median range 1.88 M values) | none in Node | **1.76 us** with closed forms vs **2,562 us** for a loop (about 1,450x); prefix-sum array 0.068 us | M2 | Power-sum closed forms plus running totals per segment |
| Query latency | Sum of squares (p = 2), N = 10^7 | none | 2.48 us vs 2,574 us loop | M2 | same, p = 2 |
| Query latency | Median of 10^6 values | none | 17.7 ms warm (47-53 ms first call, B) vs 70.4 ms for copy and sort | M8, B | Pivot search over sorted runs with closed-form counts |
| Query latency | In-app data queries on the 57,600-row demo (sum, median, p90, group by, correlate), worst | **budget** 300 ms x CPU factor (300 / 1,200 / 450 / 450 ms) | 28.2 / 154 / 38 / 62 ms (desktop / phone / iPhone / iPad) | QP | as above |
| Scale | Virtual column of 10^12 rows (`AP 5 3 1e12`) | none in Node | 3 stored numbers; exact total in 0.04-0.08 ms; 9 summary statistics (sum, mean, variance, min, max, median, q1, q3, p90) in 4.3-6.7 ms | M3 | Rule-only column; statistics in closed form |
| Scale | Same column built and shown in the app | not asserted | 61 / 465 / 87 / 208 ms | QP | `virtualColumn` plus virtual sheet window |
| UI | Swipe at 100% zoom with 500 windows (fps) | **floor** 30 / 20 / 2.9 / 1.6 | 54.1 / 43.9 / 5.7 / 3 | QP | OmniGrid visibility culling (26 / 25 / 13 / 36 of 500 windows mounted) |
| UI | Swipe at fit-all with 500 windows (fps) | **floor** 24 / 15 / 2.9 / 1.6 | 55.5 / 60.4 / 6.6 / 4 | QP | Canvas tiles below 30% zoom (rendering, not multiomni); 1 DOM window mounted |
| UI | Sheet scroll on the demo (fps) | **floor** = fit-all floor per device | 45.1 / 26.1 / 48.7 / 13 | QP | `window(i, j)` generates only the visible rows |
| UI | First contentful paint (ms) | **budget** 2,500 x CPU factor | 200 / 612 / 138 / 174 | QP | Lazy chunks: apps, AI providers, hands and the twin load on demand (not multiomni) |
| UI | Command latency, worst of 5 commands (ms) | **budget** 250 x CPU factor | 31.9 / 162 / 12 / 71 | QP | Not multiomni (parser and store) |
| UI | Entry JS (gzip) | **budget** < 200 KB | 140.3 KB (server edition); 342.8 KB all chunks | QP | Lazy apps; the lite edition downloads no data-engine chunks (TR) |
| UI | JS heap / DOM nodes, busy session | **budget** < 250 MB / < 15,000 | 15.4 MB / 723 (desktop) | QP | Virtual rendering; datasets held as rules |
| UI | Hand engine cost per camera frame (ms) | **budget** 8 x CPU factor; camera frame = 33 ms | 0.04 / 2.47 / 0.02 / 0.04, measured **before** RollingRule and MotionCursor were added (both are new in the working tree); the new MotionCursor alone costs 336 ns per frame in Node (M7) | QP, M7 | O(1) rolling rule per frame (new); re-measure with `npm run test:perf` |
| Interaction | Accidental presses while a hand travels across 8 tiles at about 200 px/s | **target** 0 | **0** | U (`hands-voice.test.js`, "engine sensitivity") | Rule slope = speed gates dwell |
| Interaction | Presses during one 3 s hold on a tile | **target** exactly 1 | **1** | U (same test) | Latch plus cool-down |
| Interaction | Second pinch inside the 1.1 s cool-down (low sensitivity) | **target** ignored | ignored (1 press total) | U (same test) | Cool-down per intent |
| Interaction | Resting cursor drift with +-3 px tremor | **target** < 1 px (unit test) | 0 px drift; cursor jitter suppressed 100% for +-1, +-3 and +-6 px tremor at all three sensitivity levels | U, M7 | Residual sigma widens the dead band |
| Interaction | Cursor lag after a 1 s sweep at 606 px/s | **target** < 25 px (unit test, medium) | 14.3 / 8.6 / 4.8 px (low / medium / high); speed estimate 606 px/s (true 606) | U, M7 | Lag-free rule value instead of a lagging average |
| Interaction | Same KPIs in the browser (`e2e/hands.spec.js`, "sensitivity" tests) | **target** sweep opens 0 apps, rest opens exactly 1 | asserted in the spec; **not part of the recorded 2026-12-22 run** | e2e spec | as above |
| Reliability | Unit tests, 5 packages | **target** 100% pass | 100 / 100 (TR); re-run 2026-12-23: multiomni 37 / 37, hands-voice 27 / 27 (new rolling-rule and sensitivity tests) | TR, U | |
| Reliability | Functional e2e, 5 device projects | **target** 100% pass | 130 / 130 | TR | |
| Reliability | Performance e2e, 4 device projects | **target** 100% pass | 29 / 29, 3 skipped by design (bundle size measured once) | TR | |

Device order in the UI rows is desktop / Android phone (4x CPU slowdown) / iPhone / iPad. The iPhone and iPad frame rates come from WebKit on Windows without GPU compositing; they are regression checks against that engine's ceiling, not iOS frame rates (see section 4).

## 2. Optimization areas

### 2.1 Storage: rules plus exceptions

**Problem.** A table such as the demo sales log (57,600 rows) is mostly structure: ids that count up, dates that repeat per day, categories that cycle, prices fixed per product. Storing every cell spends bytes on values a formula already determines.

**Formula and structure.** `MultiOmni` holds a sequence as segments, each a rule of one family, plus a map of exceptions (positions whose real value differs from the rule):

| Family | Rule | Stored numbers |
|---|---|---|
| AP | $v_t = a + t h$ | 3 ($a, h, n$) |
| GP | $v_t = a r^t$ | 3 |
| HP | $v_t = 1/(a + t h)$ | 3 |
| POLY | difference ladder $[v_0, \Delta v_0, \dots, \Delta^m v_0]$, $m \le 3$ | $m + 2$ |
| CYC | repeating pattern of length $L \le 16$ | $L + 1$ |
| NEST | $v_t = \text{inner}(t \bmod m) + \lfloor t/m \rfloor \delta$ | inner + 2 |
| RAW | literal values | $n$ |

`MultiOmni.fromValues` (`multi.js`, `scan`) is a greedy pass: at each position every family proposes its longest run, allowing up to one stray per four values as exceptions, and the run with the largest saving wins:

$$\text{saving} = \text{run length} - \text{rule cost} - 2 \cdot |\text{exceptions}|$$

Positions no rule covers go into RAW blocks. A second pass (`fold`) turns consecutive segments that are the same rule shifted by a constant into one NEST segment, up to four levels deep (for the demo: 16 rows per region, 4 regions per day, 900 days). Decimals are scaled to integers first (0.1 stays 1/10, exactly). `encodeTable` (`codec.js`) applies this per column (numbers, dates as day or second numbers, categories as dictionary codes), then decodes the result and compares it cell by cell; a column that would not round-trip falls back to a plainer encoding. The guarantee is "same cells back".

**Complexity.** Stored size goes from $O(N)$ to $O(K + E)$ for $K$ segments and $E$ exceptions. Building it costs one pass over the data, roughly linear in $N$ with a constant set by the families tried.

**Measured (M1, B).**

| Column of the demo table | Encoded as | Bytes |
|---|---|--:|
| order_id | 1 AP | 82 |
| date | 1 NEST | 98 |
| region | 1 NEST | 128 |
| channel | 1 CYC | 124 |
| product | 1 CYC | 153 |
| units | 21 CYC | 1,317 |
| unit_price | 1 CYC | 117 |
| revenue | 21 CYC | 2,148 |
| temperature (noise on purpose) | 363 segments: 182 RAW, 108 CYC, 50 AP, 23 POLY | 276,031 |
| **Whole table** | | **280,272 (from 3,191,170: 11.4x)** |

- Encode time for the whole table in Node: median 1,668 ms over 3 runs (1,179-1,749 ms). In the browser, encode plus open: 2,510 / 7,891 / 2,843 / 3,293 ms (QP). It runs in a Web Worker (`apps/web/src/state/encode.worker.js`), off the UI thread.
- Sensor demo (5,000 rows: quadratic warm-up, plateau, ramp, glitches): 92,144 to 501 bytes (183.9x), 34 ms.
- Byte compression on top of the rules (`packJSON` gzips the rule JSON): gzip of the raw CSV is 385,153 bytes; gzip of the rule JSON is 63,421 bytes. Rules and gzip work on different redundancy and add up.
- Benchmark B, 10^6 values: structured 5,170 KB to 14.6 KB, scan 264-313 ms; daily staircase 6,525 KB to 0.05 KB, scan 405-559 ms; random 6,725 KB to 6,724.5 KB, scan 309-371 ms.
- Where the app uses it: datasets (`state/datasets.js`), the `.omniws` export and the cloud workspace store keep datasets as rules (TR: "rules-only storage"), and the API endpoints `/api/omni/encode`, `/api/table/encode` and `/api/table/analyze`.

**Re-measure.**

```bash
# from the repo root (bash)
npm run bench
node --input-type=module -e "import { encodeTable } from './packages/multiomni/src/index.js'; import { salesCSV } from './apps/web/src/data/demo.js'; const { stats } = encodeTable(salesCSV(900)); console.log(stats.rawBytes, stats.ruleBytes, stats.ratio.toFixed(2));"
```

The second command printed `3191170 280272 11.39` on 2026-12-23.

### 2.2 Query latency: closed-form range sums at any power

**Problem.** Sum, mean, variance and sums of powers over a range normally read every value in the range: $O(j - i)$.

**Formula.** For an AP segment, the sum of $p$-th powers over $n$ terms expands by the binomial theorem into power sums of the index:

$$\sum_{k=0}^{n-1} (a + k h)^p = \sum_{j=0}^{p} \binom{p}{j} a^{p-j} h^j S_j(n), \qquad S_j(n) = \sum_{k=0}^{n-1} k^j$$

and all $S_0(n), \dots, S_p(n)$ come from one recurrence (`powsum.js`), with no stored Bernoulli tables:

$$n^{j+1} = \sum_{m=0}^{j} \binom{j+1}{m} S_m(n)$$

That is $O(p^2)$ exact BigInt steps, whatever $n$ is. The other families have their own closed forms: GP $\sum (a r^k)^p = a^p \frac{R^n - 1}{R - 1}$ with $R = r^p$; POLY by the hockey-stick identity $\sum_{t<n} f(t) = \sum_j \Delta^j f(0) \binom{n}{j+1}$; CYC as whole periods plus a partial period. Exceptions are corrected exactly: the book's identity

$$\Omega(p) = \sum_k S_k(p) - \sum \text{pads}^p + \sum \text{clips}^p$$

subtracts the formula's value and adds the real one at each exception, and each segment keeps a prefix sum of those corrections over its sorted exception keys.

A range $[i, j)$ is then three steps (`multi.js`, `_rangeParts`): the partial left segment, the whole segments between (a running-total array over the $K$ segment totals, one per power $p$), and the partial right segment. Locating a position is a binary search over segment starts.

**Complexity.**

| Method | Build | Per range query | Memory |
|---|---|---|---|
| Loop over the values | none | $O(j - i)$ | $O(N)$ values |
| Prefix-sum array | $O(N)$ | $O(1)$ | $O(N)$ |
| MultiOmni | one scan, then $O(K)$ running totals per power | $O(\log K + \log E + p^2)$ | $O(K + E)$ |

**Measured (M2).** Data: AP runs of 5,000 values (step 3, each run starting one higher) with a stray value every 1,000 positions, the benchmark's "structured" pattern. Built directly from rules so that 10^7 values fit in memory; at 10^5 and 10^6 the same values were also scanned with `fromValues`, which folds them into 1 NEST segment. 2,000 random ranges $[i, i + u(N - i))$; each figure is the median of 3 script runs, each run itself the median of 5-7 repetitions.

| N | K segments | E exceptions | Median range length | MultiOmni p = 1 | Loop p = 1 | MultiOmni p = 2 | Loop p = 2 | Prefix-sum array | Prefix build | `fromValues` scan |
|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 10^5 | 20 | 100 | 18,829 | 1.9 us | 13 us | 1.44 us | 24 us | 0.145 us | 0.4 ms | 24 ms |
| 10^6 | 200 | 1,000 | 188,285 | 2.0 us | 214 us | 1.7 us | 255 us | 0.087 us | 3.6 ms | 242 ms |
| 10^7 | 2,000 | 10,000 | 1,882,846 | **1.76 us** | **2,562 us** | 2.48 us | 2,574 us | 0.068 us | 36.9 ms | not run |

The closed-form time stays flat at about 2 us while the loop grows linearly (about 1.36 ns per value), so the gap grows with N: about 7x at 10^5, 100x at 10^6 and 1,450x at 10^7. A prefix-sum array, once built, is 13-26x faster per query than MultiOmni (see section 4); it costs $O(N)$ memory and an $O(N)$ rebuild after a change.

In the app (QP): "sum of revenue" on the 57,600-row demo takes 14.9 / 77.9 / 12 / 15 ms end to end, which includes parsing the command, the query and rendering the answer.

**Re-measure.** `npm run bench` (columns `rangeSum us`, `prefix us`, `loop us`). Pass a different N with `node packages/multiomni/bench/bench.js 100000`; large N needs a lot of memory, because `fromValues` first converts every value to an exact rational. The M2 table came from a scratch script that builds `new MultiOmni(segments, exceptions)` from `APSegment(100 + s, 3, 5000)` runs and times `rangeSum(i, j, p)` against a `Float64Array` loop and prefix array over the same ranges.

### 2.3 Order statistics without sorting

**Problem.** Median, quartiles and percentiles normally need a sort, $O(N \log N)$, or a selection pass, $O(N)$.

**Structure.** Each segment splits into monotone pieces ("sorted runs") whose values are a formula of the index. `countLE(x)` adds, per run, a binary search for $x$ over the run's formula values (nothing is materialised), then corrects for exceptions: $O(K \log n + E)$, with no values written out. `kthSmallestExact(k)` picks a weighted pivot from the runs' midpoints, counts, and narrows each run's window, until fewer than 64 candidates remain. `histogram` is `countLE` at the bin edges.

**Measured (M8, B).** 10^6 structured values (1 segment, 1,000 exceptions): median 17.7 ms warm (median of 5), against 70.4 ms to copy and sort the same values; both return 7706. Benchmark B's first-call median (including building the sorted runs) is 47-53 ms structured, 0.6-2.1 ms for the staircase and 85 ms for random data. In the app, "median of revenue" takes 7 / 64 / 15 / 31 ms and "p90 of revenue" 7.1 / 52 / 9 / 19 ms (QP).

**Re-measure.** `npm run bench` (column `median ms`).

### 2.4 Scale: virtual columns and the virtual sheet

**Problem.** A column of 10^12 rows cannot be held: as 8-byte floats it would need 8 TB (arithmetic, not a measurement).

**Structure.** `virtualColumn("AP 5 3 1e12")` (`virtual.js`) is a `MultiOmni` with one segment and no values. Everything is answered by the closed forms in 2.2 and 2.3: `total`, `variance` (for one AP, $h^2 (n^2 - 1)/12$), `rangeMinMax`, `median`, `quantile`. `window(i, j)` generates only rows $i$ to $j - 1$, which is what the Sheets app asks for as it scrolls (`state/datasets.js`, `SheetApp.jsx`, 26 px rows). `sampleBuckets(m, B)` draws a chart from $B$ closed-form range means and min/max values: $O(B)$ work, not $O(N)$.

**Complexity.** Per statistic, $O(K \cdot M)$, where $M$ is the few closed-form steps per segment; it is the same for 1,000 rows or 10^12 rows. A loop over 10^12 rows at the 1.36 ns per value measured in M2 would take about 1,360 s, about 23 minutes, per pass (**estimate**, extrapolated, not run).

**Measured (M3).** Medians of 5 calls (3 for charts), two script runs:

| Column | Rows | Stored numbers | Exact total | 9 summary statistics | 40 visible rows | 200-bucket chart |
|---|--:|--:|--:|--:|--:|--:|
| `AP 5 3 1e12` | 10^12 | 3 | 0.04-0.08 ms | 4.3-6.7 ms | 0.02 ms | 0.9-1.8 ms |
| `CYC 3,1,4,1,5,9,2,6 1e9` | 10^9 | 9 | 0.012 ms | 0.3-0.5 ms | 0.005-0.011 ms | 0.9-1.3 ms |
| `POLY 0,1,1 1e6` | 10^6 | 4 | 0.02 ms | 5.1-7.4 ms | 0.014 ms | 1.2 ms |
| `HP 1 1 1e9` (estimate, see 4) | 10^9 | 3 | 0.016-0.038 ms | 2.8-3.9 ms | 0.012 ms | 0.7-1.2 ms |

The exact total of the AP column, 1,500,000,000,003,500,000,000,000, equals $5n + 3n(n-1)/2$ for $n = 10^{12}$; the unit test `virtual trillion-row column answers in closed form` asserts it. In the app (QP), building and showing the 10^12-row column takes 61 / 465 / 87 / 208 ms, and the sheet scrolls the 57,600-row demo at 45.1 / 26.1 / 48.7 / 13 fps.

**Re-measure.**

```bash
node --input-type=module -e "import { virtualColumn, describe } from './packages/multiomni/src/index.js'; const t = performance.now(); const d = describe(virtualColumn('AP 5 3 1e12')); console.log((performance.now() - t).toFixed(1), 'ms', d.count, d.median);"
```

A single cold call printed 13.7 ms (it includes JIT compilation); the table above reports warm medians.

### 2.5 Dynamic updates: OmniArray with a Fenwick tree over segments

**Problem.** A prefix-sum array answers range sums in $O(1)$ but needs an $O(N)$ rebuild after any change; a loop needs no rebuild but costs $O(N)$ per query.

**Structure.** `OmniArray` (`dsa.js`) is a `MultiOmni` plus a Fenwick (binary indexed) tree over the $K$ segment totals, one tree per power $p$. A point update writes an exception (or into a RAW block) and adds $\text{new}^p - \text{old}^p$ to the tree in $O(\log K)$; the range sum uses tree prefixes for the whole segments between. `insert` splits one segment into at most three; `push` extends the last rule in $O(1)$ when the value continues it. `addAP(i, j, c, d)` adds an AP to a range and keeps rules as rules, because AP + AP = AP and ladder + AP = ladder.

**Complexity.**

| Method | Point update | Range sum |
|---|---|---|
| Array and loop | $O(1)$ | $O(N)$ |
| Array and prefix rebuild | $O(N)$ | $O(1)$ |
| Fenwick tree over all N values | $O(\log N)$ | $O(\log N)$ |
| OmniArray | $O(\log K)$ plus the exception | $O(\log K + \log E + p^2)$ |

**Measured (M5).** 400 operations, each one point update followed by one exact range sum, on the structured data of 2.2; median of 3 runs; build time excluded:

| N | OmniArray (exact rationals) | Array and loop | Array and prefix rebuild | Fenwick tree over N floats |
|--:|--:|--:|--:|--:|
| 10^5 | 21.3 us | 40 us | 456 us | 0.6 us |
| 10^6 | 26.3 us | 439 us | 4,344 us | 0.4 us |

All four methods returned the same checksums. OmniArray beats the loop by 17x and the prefix rebuild by 165x at 10^6. A plain Fenwick tree over all values is 35-65x faster still; OmniArray's advantages over it are $O(K + E)$ memory and exact rational answers, not speed (see section 4). `addAP(10000, 90000, 5, 1)` on a 10^5-value AP left 3 AP segments and 0 exceptions, took 0.145 ms, and matched the plain-array result.

OmniArray is a library structure; the web app does not use it today (it uses `MultiOmni` read-only).

### 2.6 Board, layout and calendar: formulas instead of stored positions

**Problem.** An infinite board with 500 windows must not lay out, hit-test or render all 500 on every pan. A recurring meeting should not be stored as hundreds of copies.

**Formulas and structures** (`virtual.js`, `apps/web/src/board`, `apps/web/src/lib/calendar.js`):

- `arrange(n, mode)`: grid, ring, stack, rack and spiral layouts are APs in position or angle, for example $x_i = x_0 + (i \bmod c)(w + g)$, $y_i = y_0 + \lfloor i / c \rfloor (h + g)$ and $\theta_i = \theta_0 + 2\pi i / n$: $O(1)$ per window, no layout pass.
- `snapPoint(x, y, 24)` (`Window.jsx`): windows snap to a 24-unit lattice, $x' = 24 \cdot \mathrm{round}(x/24)$.
- `OmniGrid` (`Board.jsx`): a spatial hash with 512-unit cells. "What is visible" costs the cells the viewport touches plus the windows in them, instead of a scan of every window.
- Calendar: a meeting series is one rule. Occurrence $k$ starts at $\text{start} + k \cdot \text{step}$; for weekdays, with $w$ the start's weekday (Monday = 0), the calendar-day offset is $7 \lfloor (w + k)/5 \rfloor + ((w + k) \bmod 5) - w$. The first occurrence in a view comes from inverting the AP, $k_0 = \lfloor (\text{from} - \text{len} - \text{start}) / (\text{step} \cdot \text{day}) \rfloor - 2$: $O(1)$, then $O(\text{visible})$ to list. Unit test: "a 500-week series is one rule; a week view finds its occurrence by AP inversion". The `.ics` export keeps recurrence as a rule (RRULE).

**Measured (QP).** With 500 windows open: at 100% zoom 26 / 25 / 13 / 36 windows are mounted (budget < 60) and swipes run at 54.1 / 43.9 / 5.7 / 3 fps (floors 30 / 20 / 2.9 / 1.6); at fit-all 1 window is mounted (budget at most 1) and swipes run at 55.5 / 60.4 / 6.6 / 4 fps. Opening 500 windows takes 557 / 2,318 / 704 / 872 ms. Busy session: 723 DOM nodes (budget < 15,000).

Not all of this is multiomni. The fit-all frame rate comes from drawing every window as a canvas tile below 30% zoom, and several fixes in QP ("What performance testing found and fixed": decoration that yields while you work, a pre-drawn dot-grid bitmap, a memoised minimap) are rendering changes. The formula parts are the layouts, the snapping, the OmniGrid visibility query and the calendar rules.

**Re-measure.** `npm run test:perf`, then `npm run test:report` (rewrites quality-performance.md). Requires the production build and Playwright browsers.

### 2.7 Graphs: chain contraction (OmniChainGraph)

**Problem.** In a graph where long chains of equal edges connect a few hubs (corridors, pipelines, timelines), plain Dijkstra visits every inner node.

**Formula.** `OmniChainGraph` (`dsa.js`) stores a chain of $L$ edges of weight $w$ between hubs $u$ and $v$ as one edge of weight $Lw$ and runs Dijkstra on the hubs only. The distance to inner node $k$ is a formula:

$$d(k) = \min\big(d(u) + k w,\; d(v) + (L - k) w\big)$$

**Complexity.** Plain Dijkstra with a binary heap is $O((V + E) \log V)$ with $V = H + C(L - 1)$ for $H$ hubs and $C$ chains. The contracted graph has $H$ nodes and $C$ edges; its cost does not depend on $L$. (The library's priority queue is a linear scan, which suits hub counts in the hundreds.)

**Measured (M6).** Random chain graphs; plain Dijkstra with a binary heap on the expanded graph in compressed sparse row form; medians of 5-7 runs; two script runs:

| Hubs | Chains | Edges per chain | Expanded nodes | OmniChainGraph | Plain Dijkstra |
|--:|--:|--:|--:|--:|--:|
| 50 | 150 | 100 | 14,900 | 0.08-0.13 ms | 1.4-2.2 ms |
| 100 | 300 | 1,000 | 299,800 | 0.04 ms | 41.8-42.9 ms |
| 200 | 600 | 1,000 | 599,600 | 0.09-0.13 ms | 84.5-85 ms |

The distance to every inner node of 20 chains matched plain Dijkstra exactly. This is a library structure; the app does not use it.

### 2.8 Live signals: RollingRule and the hand MotionCursor

**Problem.** A hand cursor from a 30 fps camera shakes with tremor and landmark noise. A moving average smooths it but lags behind real motion, and a dwell timer alone presses whatever the hand happens to pass over.

**Formula.** `RollingRule` (`rolling.js`) holds the last $n$ samples of a signal $v(t)$ as one AP rule in time, $v(t) \approx a + h t$, plus residuals (the exceptions). Six power sums are kept up to date in $O(1)$ per sample by adding the new sample's terms and subtracting the oldest's:

$$S_0 = n,\; S_t = \sum t,\; S_{tt} = \sum t^2,\; S_v = \sum v,\; S_{tv} = \sum t v,\; S_{vv} = \sum v^2$$

$$h = \frac{n S_{tv} - S_t S_v}{n S_{tt} - S_t^2}, \qquad a = \frac{S_v - h S_t}{n}, \qquad \sigma^2 = \frac{S_{vv} - a S_v - h S_{tv}}{n - 2}$$

Times are kept relative to a base that moves forward (with an $O(n)$ rebuild of the sums) once they pass $10^6$ ms, so precision does not drift.

`MotionCursor` (`packages/hands-voice/src/gestures.js`) runs one RollingRule for $x$ and one for $y$, with a window of 10 / 7 / 5 frames at low / medium / high sensitivity, and uses the rule three ways:

- **Position**: the rule's value at the current time, $a + h t$. A rule fitted to the window has no averaging lag on steady motion; a 1-euro filter follows.
- **Speed = slope**: $\text{speed} = 1000 \cdot \mathrm{hypot}(h_x, h_y)$ px/s. The hand counts as still only below 110 / 170 / 280 px/s, and dwell only runs while it is still. A hand that travels across controls presses nothing.
- **Tremor = residual sigma**: $\text{band} = \text{deadZone} + 2 \cdot \mathrm{hypot}(\sigma_x, \sigma_y)$, with deadZone 7 / 4 / 2 px. While the hand is still, the cursor holds inside the band, then follows with the band's slack, $c = \text{held} + (c - \text{held}) \cdot (d - \text{band})/d$. An unsteady hand gets a wider band automatically.

The pinch ratio goes through `RollingMoments(3)` and its median, so one bad frame cannot click. A cool-down after each press (1,100 / 750 / 400 ms) gives one action per intent.

**Measured (M4, M7, U, QP).**

Tremor suppression (M7): a resting hand at 30 fps with uniform random tremor of $\pm A$ px in $x$ and $y$, 300 frames, statistics after frame 60.

| Sensitivity | Tremor | Input jitter (sd) | Cursor jitter (sd) | Cursor movement span | Measured sigma |
|---|--:|--:|--:|--:|--:|
| low | +-1 / +-3 / +-6 px | 0.82 / 2.45 / 4.90 px | 0 px | 0 px | 0.67 / 2.00 / 3.99 px |
| medium | +-1 / +-3 / +-6 px | 0.82 / 2.45 / 4.90 px | 0 px | 0 px | 0.75 / 2.25 / 4.50 px |
| high | +-1 / +-3 / +-6 px | 0.82 / 2.45 / 4.90 px | 0 px | 0 px | 0.84 / 2.51 / 5.02 px |

Tracking (M7): after rest, a sweep at 606 px/s (20 px per 33 ms frame) for 1 s leaves a lag of 14.3 / 8.6 / 4.8 px (low / medium / high), and the speed estimate is 606 px/s at all levels. The unit test asserts lag < 25 px and speed between 400 and 800 px/s at medium.

Presses (U, `hands-voice.test.js`, "engine sensitivity"): a sweep across 8 dock tiles at about 200 px/s presses 0 times; resting 3 s on one tile presses exactly 1 time; a second pinch inside the 1.1 s cool-down is ignored. All 27 hands-voice tests passed on 2026-12-23.

Cost:

| Window | RollingRule per sample | Least-squares refit of the window per sample |
|--:|--:|--:|
| 5 | 32-37 ns | 26-31 ns |
| 7 | 37-38 ns | 31-34 ns |
| 10 | 34-37 ns | 43-52 ns |
| 32 | 32-45 ns | 90-94 ns |
| 128 | 28-32 ns | 293-301 ns |

(10^6 samples, median of 5, two script runs.) RollingRule's cost is constant in the window size; a refit grows linearly. At the window sizes the app uses (5 to 10), the two cost about the same, so the gain there is the constant per-frame cost and the slope and sigma that come with it, not raw speed. Agreement with a fresh refit: slope within 1.7e-4 px/ms and sigma within 0.011 px at window 7, closer at larger windows; the difference is floating-point cancellation in the running sums. A full `MotionCursor.update` costs 336 ns per frame (median of 5 x 200,000 frames), against a 33 ms camera frame. In the browser, the whole hand engine cost 0.04 / 2.47 / 0.02 / 0.04 ms per frame (QP; budget 8 ms x CPU factor), but that run of 2026-12-22 predates RollingRule and MotionCursor (`rolling.js` is not committed yet), so it does not yet measure this code.

**Re-measure.** `npm test -w @omni/hands-voice` and `npm test -w @omni/multiomni` (rolling-rule tests in `packages/multiomni/test/rolling.test.js`); the tables above came from scratch scripts that drive `new MotionCursor(SENSITIVITY[level]).update(p, t)` and `new RollingRule(w).push(t, v)` directly.

### 2.9 Whiteboard strokes as rules (bounded loss)

**Problem.** Pen and hand strokes arrive as dense point lists, around 60 points per second.

**Formula.** `encodeStroke` (`codec.js`) snaps the timestamps to one clock, $t_i \approx t_0 + k_i h$, with $h$ the median gap ($k_i$ stored as a MultiOmni, usually one AP), then fits $x$ and $y$ separately with a one-pass swing-door filter (`piecewiseFit`) into AP pieces such that every point is within the tolerance. The guarantee: $|dx|, |dy| \le \text{tol}$ and $|dt| \le h/2$. The app calls it with tol = 0.75 px (`WhiteboardApp.jsx`).

**Measured (M1).** 120 points at 60 Hz with $\pm 0.3$ px noise: a circle went from 3,861 to 1,137 bytes of JSON (3.4x; 25 + 27 pieces); a straight line from 3,861 to 229 bytes (16.9x; 1 + 5 pieces). The maximum error was 0.374 px in both, inside the bound. The e2e test "whiteboard stores strokes as rules" passes on all 4 touch and desktop projects (TR).

## 3. KPI definitions for ongoing tracking

Targets marked **(existing)** are assertions already in the tests. Targets marked **(proposed)** do not exist in the code yet; they are suggestions based on the 2026-12-22 and 2026-12-23 baselines.

| KPI | Formula | Unit | Target | How measured | Owner | Frequency |
|---|---|---|---|---|---|---|
| Lossless round-trip rate | tables whose `decodeTable(encodeTable(csv).table) === csv` / tables encoded | % | 100 (existing: enforced inside `encodeTable`, asserted in unit tests) | `npm test -w @omni/multiomni` | | every change |
| Demo compression ratio | `stats.rawBytes / stats.ruleBytes` for `salesCSV(900)` | x | >= 11.4 (proposed: no regression from the baseline) | `perf.spec.js` data-engine test, or the one-liner in 2.1 | | every release |
| Rule-table size floor | `stats.ruleBytes` for the 20,000-row unit-test table | bytes | < 30,000 (existing) | `property.test.js` | | every change |
| Scan throughput | `fromValues` time per 10^6 values | ms | <= 600 (proposed; baseline 264-559 across the three bench datasets) | `npm run bench`, column `scan ms` | | every release |
| Closed-form range-sum latency | median time of `rangeSum(i, j)` over 2,000 random ranges at N = 10^6 | us | < 20 (proposed; baseline 4.0-11.6 in B, 2.0 in M2) | `npm run bench`, column `rangeSum us` | | every release |
| Scan-avoidance factor | loop time / closed-form time on the same ranges | x | >= 10 at N = 10^6 (proposed; baseline 25-43 in B, about 100 in M2) | `npm run bench`, `loop us` / `rangeSum us` | | every release |
| In-app data query latency | worst of sum, median, p90, group by, correlate on the demo | ms | < 300 x CPU factor (existing) | `npm run test:perf` | | every release |
| Virtual-scale statistics | `describe(virtualColumn('AP 5 3 1e12'))` time, warm | ms | < 50 (proposed; baseline 4.3-6.7) | one-liner in 2.4 | | every release |
| Board frame rate | delivered animation frames per second during a 500-window swipe at 100% and at fit-all | fps | web 30 / 24, phone 20 / 15, WebKit 25% of the reference pan (existing) | `npm run test:perf` | | every release |
| Mounted windows | DOM windows mounted with 500 open | count | at most 1 at fit-all, < 60 at 100% (existing) | `npm run test:perf` | | every release |
| First contentful paint | FCP from the navigation timing | ms | < 2,500 x CPU factor (existing) | `npm run test:perf` | | every release |
| Command latency | worst of 5 typed or spoken commands, parse to executed | ms | < 250 x CPU factor (existing) | `npm run test:perf` | | every release |
| Entry bundle size | gzip size of the entry JS, server edition | KB | < 200 (existing) | `npm run test:perf` | | every release |
| Memory | JS heap (Chromium) and DOM nodes in the busy session | MB, count | < 250 MB, < 15,000 (existing) | `npm run test:perf` | | every release |
| Hand engine cost | engine time per camera frame | ms | < 8 x CPU factor (existing) | `npm run test:perf` | | every release |
| Accidental press rate | presses while sweeping across controls without stopping | presses per sweep | 0 (existing: unit and e2e) | `hands-voice.test.js`, `e2e/hands.spec.js` | | every change |
| Presses per hold | presses during one continuous rest on a control | count | exactly 1 (existing) | same | | every change |
| Rest jitter | cursor movement while the hand rests with +-3 px tremor | px | < 1 (existing) | `hands-voice.test.js` ("MotionCursor") | | every change |
| Tracking lag | cursor distance behind the hand after a 1 s sweep at about 600 px/s, medium | px | < 25 (existing) | same | | every change |
| Test pass rate | passed / (total - skipped by design), per suite | % | 100 (existing) | `npm test`, `npm run test:e2e`, `npm run test:perf`, `npm run test:report` | | every change (unit), every release (e2e) |

CPU factor: 1 for desktop, 4 for the phone project (4x CPU slowdown), 1.5 for the iPhone and iPad projects (`BUDGET` in `e2e/perf.spec.js`).

## 4. Honest limits

### Where ordinary structures win

`WHERE_NORMAL_WINS` in `packages/multiomni/src/guarantees.js` lists these. The measurements above confirm several of them.

1. **Random or noisy data**: segments approach values ($K \approx N$), so there is nothing to compress. Measured: random 10^6 values 1.0x (B); the demo's temperature column 1.04x (M1).
2. **A single lookup**: a plain array index is faster than locating a segment.
3. **A prefix-sum array that is already built** answers a range sum in fewer steps. The library cites 179 ns against 2.4 us from the book; measured here, 0.068-0.145 us against 1.76-2.0 us (M2).
4. **Single push, pop, enqueue or dequeue**: a native array does these faster.
5. **Many scattered range updates**: a lazy segment tree beats splitting segments. Related measurement: for point updates, a plain Fenwick tree over all values was 35-65x faster than OmniArray (0.4 us against 26.3 us per operation at 10^6, M5).
6. **Many lookups of arbitrary values**: a hash set is $O(1)$ after it is built.
7. **Graphs that are not grids or chains** (roads, social networks): use BFS, Dijkstra and adjacency lists. OmniChainGraph only helps when long equal-weight chains exist.
8. **HP sums** have no finite closed form: exact answers cost $O(n)$ (exact up to 2,048 terms per segment), fast answers are estimates.
9. **GP with huge n**: a constant number of formula calls, but the integers themselves get very long.
10. **Finding the structure costs one $O(N)$ scan**; the gains come after it. Measured: 225-559 ms per 10^6 values (B, M2); 1,668 ms for the demo table in Node and 2,510-7,891 ms in the browser (M1, QP).

Two more limits from reading the code:

- **RollingRule at small windows**: at the window sizes the app uses (5 to 10), refitting the window from scratch costs about the same (M4). The constant cost only pays off for larger windows.
- **Closed forms in `groupBy` and `correlation` apply only to some shapes.** `groupBy` sums a group in closed form only where the category column is a constant AP run; `crossSum` (used by `correlation`) only where both columns are AP or POLY pieces without exceptions. On the demo, region is a NEST staircase and units and revenue are CYC segments, so those two queries walk the values in windows, $O(N)$. They still meet budget ("group revenue by region" 28.2 / 154 / 38 / 62 ms, QP), but the closed-form claim does not cover them there.

### Measurement caveats

- **Machine load.** The 2026-12-23 Node measurements (B, M, U) ran while browser e2e tests and a web rebuild used the same 6-thread laptop CPU. Repeat runs varied by up to 2x on some cells (for example bench `rangeSum us` for the structured data was 5.2 in one run and 11.6 in the other). Ratios between methods measured in the same run are more reliable than absolute times.
- **Node is not the browser.** The M tables measure the library in Node 24. In-app numbers (QP) include parsing, React rendering and the browser engine, and are larger.
- **WebKit on Windows has no GPU compositing.** iPhone and iPad frame rates are measured in Playwright's WebKit build on Windows, which repaints in software; even the reference pan (one full-screen grid layer sliding) reaches only 12.9 / 15 fps there. The floors for those projects are 25% of a reference re-measured just before each check. They catch regressions; they are not iOS frame rates. Use Safari Web Inspector on a device for real numbers.
- **The phone is an emulation**: Chromium with a 4x CPU slowdown, not a specific Android model. Thermal throttling, real GPU compositing and the camera and microphone pipelines are not exercised.
- **Hands are synthetic.** The hand KPIs come from synthetic landmark frames (unit tests, M7, e2e), not from a camera. M7 uses uniform random tremor; real tremor has a frequency structure that this model does not reproduce.
- **First call against warm calls.** The benchmark's `median ms` is a single first call (it includes building sorted runs and JIT compilation); M3 and M8 report warm medians. The cold one-liner in 2.4 printed 13.7 ms against a warm median of 4.3-6.7 ms.
- **The benchmark's loop column** times 50 queries, not 2,000.
- **The recorded browser runs predate the new hand code.** QP and TR are from 2026-12-22; RollingRule (`packages/multiomni/src/rolling.js`) and MotionCursor (in `packages/hands-voice/src/gestures.js`) are uncommitted changes in the working tree, so the browser hand numbers in QP were measured with the previous cursor.
- **The new browser hand tests** (`e2e/hands.spec.js`, "sensitivity: travelling over the dock opens nothing..." and "sensitivity levels...") are in the working tree but were not part of the recorded 2026-12-22 run, so test-results.md does not include them yet. They were not run for this document.

### Which items are estimates

- The **10^12-row loop time** (about 23 minutes) and the **8 TB** for 10^12 floats are arithmetic from measured per-value costs, not measurements.
- Every target labelled **(proposed)** in section 3.
- Library answers that `GUARANTEES` marks as estimates or lossy: HP sums beyond 2,048 terms (digamma or Hurwitz zeta, relative error about 1e-12), so the `HP 1 1 1e9` column in 2.4 reports `exact: false`; `MultiOmni.rangeSum` (the fast float path; `rangeSumExact` is exact); `correlation` (float); `fitAP` and `irregularToDaily` daily values; `encodeStroke` (lossy with a stated bound); `ball_volume` and `simplex_volume` (floats).
- RollingRule's slope and sigma are floating-point (agreement with a fresh refit is given in 2.8).

### Not measured for this document

- multiomni's share of the JS bundle (would need a web build, which was out of scope).
- Heap bytes of MultiOmni objects in Node (`nbytesModel()` gives a model, not measured here).
- On-device iOS and Android frame rates, including inside the native Android and iPhone apps (`apps/mobile`, built by CI; not yet run on a device).
- The browser e2e hand tests (Playwright was out of scope).

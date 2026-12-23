# Multi-omnidimensional formulas and hybrid data structures: how they work and where the app uses them

Omni Workspace stores data as **rules, not raw values**. This document explains the rules engine behind that idea, `@omni/multiomni` ([packages/multiomni/src](../packages/multiomni/src/index.js)): its formulas, how raw values become rules, the hybrid data structures built on it, and every place the app calls it. The omnidimensional and multi-omnidimensional formulas are by Kumaran Kanniappan (Andrometocs). Code comments and tests cite the chapters of his book, and the engine follows his Python library (`multiomniandrometocs`); the guarantees table, for example, is shared with it.

How the whole app works, and the measured results, are in [how-it-works.md](how-it-works.md) and [quality-performance.md](quality-performance.md).

Contents

1. [The core idea](#1-the-core-idea)
2. [Exact arithmetic](#2-exact-arithmetic)
3. [The formulas](#3-the-formulas)
4. [Segments: one rule each](#4-segments-one-rule-each)
5. [MultiOmni: many rules plus exceptions](#multiomni-many-rules-plus-exceptions)
6. [Fitting measured data](#6-fitting-measured-data)
7. [Hybrid data structures](#7-hybrid-data-structures)
8. [Statistics from the rules](#8-statistics-from-the-rules)
9. [The codec and virtual columns](#9-the-codec-and-virtual-columns)
10. [Rolling rules for live signals](#rolling-rules-for-live-signals)
11. [Where the app uses them](#11-where-the-app-uses-them)
12. [Where ordinary structures win](#where-ordinary-structures-win)

**Notation used below.** N is the number of values, K the number of rule segments, E the number of exceptions, p the power in a power sum, and n the length of one segment. "M steps" means a small number of steps that depends on p and the rule family, but never on n or N.

---

## 1. The core idea

Most real data is not random. Order numbers count up by one. Dates repeat for each region and then step forward a day. Prices repeat per product. A list like that can be described by a few **rules** instead of every value.

A rule is a formula with a few parameters and a length. The main families are:

- **AP**, arithmetic progression: $a, a+h, a+2h, \dots$ (stored as $a$, $h$, $n$)
- **GP**, geometric progression: $a, ar, ar^2, \dots$ (stored as $a$, $r$, $n$)
- **HP**, harmonic progression: $1/a, 1/(a+h), 1/(a+2h), \dots$ (the reciprocal of an AP)

The code adds polynomials (POLY), repeating cycles (CYC), rules repeated with a shift (NEST) and literal blocks (RAW); see [section 4](#4-segments-one-rule-each).

An **exception** is a position whose real value differs from its rule. A sequence is then stored as rule segments plus exceptions. This is a **multi-omni**: many rules, each over its own stretch.

Worked example (book chapter 16, in [fixtures.test.js](../packages/multiomni/test/fixtures.test.js)):

```
values:  3 5 7 9 11 13 99 17 19 21 | 2 6 18 54 162 | 40 40 40 40
rules:   AP(3, +2, x10)            | GP(2, x3, x5) | AP(40, +0, x4)
exception: position 6 holds 99 (the rule says 15)
```

Nineteen values become three rules and one exception. `MultiOmni.fromValues` finds exactly this.

**Why it compresses.** The storage model ([multi.js](../packages/multiomni/src/multi.js), `storedNumbers`) counts 3 numbers per AP, GP or HP rule, a little more for POLY and CYC, and 2 per exception (position and value). Structured data has K and E much smaller than N. The 57,600-row demo table becomes 11.4× smaller, losslessly ([quality-performance.md](quality-performance.md)).

**Why queries are fast.** Every rule answers questions in closed form: its sum, the sum of its squares or any power, its minimum and maximum, how many of its values are below a threshold, where a value is. A query over the whole sequence asks each relevant rule once. Work grows with K (and the few exceptions involved), not with N.

**Why "omnidimensional".** A block of $X = n^d$ values, the points of a d-dimensional grid with n points a side, is summed by one formula. The work depends on the power p, never on X. `omniCount(n, d)` returns $n^d$ (as a BigInt when it is large), and `coordsToIndex` / `indexToCoords` convert between grid coordinates and a row-major position ([formulas.js](../packages/multiomni/src/formulas.js)).

---

## 2. Exact arithmetic

Floating-point numbers round. A sum of a trillion terms in floating point would be wrong in its last digits, and 0.1 cannot be written exactly in binary. So the engine computes every closed form exactly and turns it into a JavaScript number only at the edge.

[rational.js](../packages/multiomni/src/rational.js) defines `Rat`, a fraction $p/q$ of two BigInts (JavaScript's arbitrary-size integers), always in lowest terms with $q > 0$.

- `Rat.of(n, d)` normalises by the greatest common divisor. Integer-only operations skip that work.
- `toExact(x)` reads anything number-like exactly. A JavaScript number is read through its shortest decimal string, so `0.1` becomes exactly $1/10$. Strings may be `"p/q"` or decimals such as `"-3.25"` or `"1e-7"`.
- `toNumber()` converts at the edge. Very large numerators and denominators keep their top 64 bits each, so huge exact results still convert.
- `toJSON()` writes a plain number when that is exact (safe integers and short decimals), and a `"p/q"` string otherwise.

---

## 3. The formulas

### 3.1 Power sums by the binomial identity

Everything rests on the power sums

$$S_j(n) = \sum_{k=0}^{n-1} k^j .$$

[powsum.js](../packages/multiomni/src/powsum.js) computes all of $S_0(n), \dots, S_p(n)$ exactly from one identity. Summing $(k+1)^{j+1} - k^{j+1}$ over $k = 0 \dots n-1$ telescopes to $n^{j+1}$, and expanding $(k+1)^{j+1}$ with the binomial theorem gives

$$n^{j+1} = \sum_{m=0}^{j} \binom{j+1}{m} S_m(n)
\qquad\Longrightarrow\qquad
S_j(n) = \frac{1}{j+1}\left( n^{j+1} - \sum_{m=0}^{j-1} \binom{j+1}{m} S_m(n) \right).$$

This is Faulhaber's formula without a stored table of Bernoulli numbers. It takes $O(p^2)$ BigInt operations for all powers up to p, whatever n is. The binomial coefficients come from a cached Pascal triangle (`smallBinom`). `binom(n, k)` handles a huge n with a small k in k steps. `bernoulli(m)` is provided for error bounds and documentation.

### 3.2 Arithmetic progressions (AP)

For the AP $a, a+h, \dots$ with n terms ([formulas.js](../packages/multiomni/src/formulas.js)):

| Function | Formula | Work |
|---|---|---|
| `apTerm(a, h, k)` | $a + kh$ | O(1) |
| `apPowerSum(a, h, n, p)` | $\displaystyle\sum_{k=0}^{n-1}(a+kh)^p = \sum_{j=0}^{p}\binom{p}{j}\, a^{p-j}\, h^j\, S_j(n)$ | p + 1 terms |
| `apRangeSum(a, h, i, j, p)` | the same sum starting at term i, over $j - i$ terms | as above |
| `apOmniSum(a, h, n, d, p)` | the power sum over $X = n^d$ terms | as above |
| `apVariance(h, n)` | $h^2 (n^2 - 1) / 12$ | O(1) |
| `apIndexOf(a, h, n, v)` | $k = (v - a)/h$ if it is a whole number in $[0, n)$, else $-1$ | O(1) |
| `apCountLE(a, h, n, x)` | how many terms are $\le x$: $\lfloor (x-a)/h \rfloor + 1$ for $h > 0$, clamped to $[0, n]$ | O(1) |

Two other forms give the same answer and serve as cross-checks:

- **Midpoint form** (`apMidpointPowerSum`). Write each term as $c + h\,u_t$ with centre $c = a + h(n-1)/2$ and offsets $u_t = t - (n-1)/2$. The offsets are symmetric about zero, so their odd moments vanish, and only even j survive: about half the terms.
- **Difference-ladder form** (`apPowerSumLadder`). $(a+kh)^p$ is a polynomial of degree p in k. Its forward-difference ladder $[w_0, \Delta w_0, \Delta^2 w_0, \dots]$ gives the sum by the hockey-stick identity (section 3.5).

Example (test "USAGE 1"): `apOmniSum(3, 2, 2, 3, 2)` sums the squares of the $2^3 = 8$ terms $3, 5, \dots, 17$, and returns exactly `968`. All three forms agree.

### 3.3 Geometric progressions (GP)

| Function | Formula |
|---|---|
| `gpPowerSum(a, r, n, p)` | $\displaystyle\sum_{k=0}^{n-1}(a r^k)^p = a^p\,\frac{R^n - 1}{R - 1},\quad R = r^p$ (and $n\,a^p$ when $R = 1$) |
| `gpProduct(a, r, n)` | $\displaystyle\prod_{k=0}^{n-1} a r^k = a^n\, r^{n(n-1)/2}$ |
| `gpLogAbsProduct(a, r, n)` | $n \log\lvert a\rvert + \tfrac{n(n-1)}{2} \log\lvert r\rvert$ (an estimate, for products too big to write out) |
| `gpIndexOf(a, r, n, v)` | the exponent is guessed with logarithms, then the guess and its neighbours (±2) are checked exactly |

The sum costs one exact exponentiation, so the number of formula steps does not grow with n. The integers themselves do grow: $R^n$ for a large n has many digits. Example: `gpSum(2, 3, 10)` is `59048`.

### 3.4 Harmonic progressions (HP)

An HP $1/a, 1/(a+h), \dots$ has no finite closed form for its sum. The engine is explicit about this:

- `hpSumExact(a, h, n, p)` adds every term exactly: O(n). Example: `hpSumExact(1, 1, 10)` is `7381/2520`.
- `hpSum(a, h, n, p)` is an estimate in constant work, with a relative error of about $10^{-12}$. With $q = a/h$:

$$\sum_{k=0}^{n-1}\frac{1}{a+kh} = \frac{\psi(q+n) - \psi(q)}{h},
\qquad
\sum_{k=0}^{n-1}\frac{1}{(a+kh)^p} = \frac{\zeta(p, q) - \zeta(p, q+n)}{h^p}\quad (p \ge 2),$$

  where $\psi$ is the digamma function and $\zeta(s, q)$ the Hurwitz zeta function. `digamma` shifts its argument up to at least 12 and then uses the asymptotic series; `hurwitzZeta` uses an Euler-Maclaurin sum. All denominators must keep one sign.
- `harmonicApprox(X)` estimates $1 + 1/2 + \dots + 1/X$ as $\ln X + \gamma + \frac{1}{2X} - \frac{1}{12X^2} + \frac{1}{120X^4}$.

An HP segment answers exactly up to `HP_EXACT_LIMIT = 2048` terms and switches to the estimate beyond that ([segment.js](../packages/multiomni/src/segment.js)).

### 3.5 Difference ladders (polynomials)

A polynomial of degree m in t is fixed by its **forward-difference ladder** $L = [f(0), \Delta f(0), \dots, \Delta^m f(0)]$, where $\Delta f(t) = f(t+1) - f(t)$. Then ([formulas.js](../packages/multiomni/src/formulas.js), `ladderValue`, `ladderSum`):

$$f(t) = \sum_{j} L_j \binom{t}{j} \quad\text{(Newton's forward form)},
\qquad
\sum_{t=0}^{n-1} f(t) = \sum_{j} L_j \binom{n}{j+1} \quad\text{(hockey-stick identity)}.$$

Squares, triangular numbers and cubes are ladders of length 3 or 4. A power sum $\sum f(t)^p$ is also a ladder sum, because $f^p$ is a polynomial of degree $m\,p$: the engine evaluates its first $mp + 1$ values, builds their ladder, and applies the identity.

### 3.6 Geometry in d dimensions

The same idea covers shapes. With $k(d)$ the constant of a shape, its volume is $k(d)\,s^d$:

| Shape | Volume | Exact? |
|---|---|---|
| cube, side s | $s^d$ (surface $2d\,s^{d-1}$) | exact |
| ball, radius R | $\dfrac{\pi^{d/2}}{\Gamma(d/2+1)} R^d$ | `ballVolumeExactParts` returns the exact rational times $\pi^m$; `ballVolume` is a float |
| cross-polytope $\lvert x\rvert_1 \le r$ | $(2r)^d / d!$ | exact |
| regular simplex, side s | $\dfrac{s^d}{d!}\sqrt{\dfrac{d+1}{2^d}}$ | float (square root) |

`shapeFaces` counts k-dimensional faces exactly. `geometryPowerSum` sums the volumes of n shapes whose sides form an AP, as one AP power sum at power $d\,p$.

<a id="exact-or-estimate-the-guarantees-table"></a>
### 3.7 Exact or estimate: the guarantees table

[guarantees.js](../packages/multiomni/src/guarantees.js) lists, for every function, whether its answer is proven exact or an estimate. The API serves it at `GET /api/guarantees`. A summary:

| Exact | Estimate, or exact but slow |
|---|---|
| AP: term, sum, power sum, range sum, omni sum, midpoint form, variance, count, index | `hp_sum`: estimate, relative error about $10^{-12}$ |
| GP: term, sum, power sum, product, omni sum, index | `hp_sum_exact`, `harmonic_exact`: exact, but O(n) |
| ladder sums, `boxSum`, `OmniTensor.box`, `gridPaths`, `OmniChainGraph.chainDist` | `harmonic_approx`: Euler-Maclaurin estimate |
| cube volume and surface, cross-polytope volume, face counts, ball volume as rational × $\pi^m$ | `ball_volume`, `simplex_volume`, `gp_log_abs_product`: floats |
| `MultiOmni.kthSmallest`, `indexOf`, `countLE` | `OmniSegment.powerSum`: exact for AP, GP, POLY, CYC, RAW; HP exact up to 2,048 terms, estimate beyond |
| `MultiOmni.rangeSumExact`, when every segment involved is exact | `MultiOmni.rangeSum`: the float of the exact closed forms; RAW pieces use float prefix sums |
| `MultiOmni.fromValues`: lossless | `encodeStroke`, `piecewiseFit`: lossy with a stated bound |
| `encodeTable`: lossless per cell, checked by decoding | `fitAP`, `irregularToDaily` (daily values): estimates; `correlation`: float |

---

## 4. Segments: one rule each

[segment.js](../packages/multiomni/src/segment.js) turns each family into a class with the same methods: `value(t)`, `powerSum(t0, t1, p)`, `minMax`, `indexOf`, `sortedRuns` (the segment as non-decreasing runs, for counting and order statistics), `weightedSum` ($\sum t \cdot v(t)$, for trends), `window(t0, t1)` (values for display), `slice` and `toDict`.

| Family | Stored | Value at t | Power sum | Cost (stored numbers) |
|---|---|---|---|---|
| AP | a, h, n | $a + ht$ | Faulhaber (3.2) | 3 |
| GP | a, r, n | $a r^t$ | geometric series (3.3) | 3 |
| HP | a, h, n | $1/(a + ht)$ | exact up to 2,048 terms, then estimate | 3 |
| POLY | ladder $[v_0, \Delta^1, \dots, \Delta^m]$, $m \le 3$ in the scan | Newton form | ladder sum (3.5) | m + 2 |
| CYC | pattern P of length L | $P[t \bmod L]$ | $\sum_j P_j^p \cdot \text{occurrences}(j)$ | L + 1 |
| NEST | inner rule g of length m, shift δ | $g(t \bmod m) + \lfloor t/m \rfloor\,\delta$ | binomial over blocks (below) | inner + 2 |
| RAW | the literal values | the value | adds the values; float prefix sums for display | n + 1 |

**NEST**, "omni of omni", folds a rule that repeats with a constant shift: a staircase (each day repeated for every region), a sawtooth that resets, or shifted copies of any rule. A whole block range $k_0 \le k < k_1$ sums in closed form:

$$\sum_{k=k_0}^{k_1-1}\sum_{s=0}^{m-1}\bigl(g(s) + k\delta\bigr)^p = \sum_{j=0}^{p}\binom{p}{j}\,\delta^j\, G_{p-j}\, K_j,
\qquad G_q = \sum_{s} g(s)^q,\quad K_j = \sum_{k=k_0}^{k_1-1} k^j .$$

Partial blocks at either end are handled the same way with the inner rule's own range sums. NEST segments can nest again (up to four levels in the scan), so "16 rows per region, 4 regions per day, 900 days" can become one rule.

**RAW** is the honest fallback for stretches with no rule. It keeps the values, so it does not compress. It caches float prefix sums per power, a block summary of minima and maxima (blocks of 256 values, for runs longer than 1,024), and a sorted index, so repeated queries on it are still fast after the first.

---

<a id="multiomni-many-rules-plus-exceptions"></a>
## 5. MultiOmni: many rules plus exceptions

`MultiOmni` ([multi.js](../packages/multiomni/src/multi.js)) holds an array of segments, the start position of each, and per segment a map of exceptions (local position → real value).

**Locating a position.** `locate(i)` finds the segment holding global position i by binary search over the starts: $O(\log K)$.

**The multi-omni formula.** The total of the p-th powers is

$$\Omega(p) = \sum_{k} S_k(p) \;-\; \sum_{i \in E} f(i)^p \;+\; \sum_{i \in E} v_i^p ,$$

where $S_k(p)$ is segment k's closed-form power sum, $f(i)$ is the formula value at an exception position and $v_i$ is the real value there. (The code's comment writes this as "sum of pads^p subtracted, sum of clips^p added", the book's names for these two terms.) Each segment keeps a prefix array of these corrections over its sorted exception keys, built once per power.

**Range sums in three steps.** A sum over positions $i \dots j-1$ is the partial first segment, plus a running total over the whole segments in between (a prefix array over segment totals, built once per power), plus the partial last segment. After the first query at a power, each range sum costs $O(\log K)$ to locate, $O(\log E)$ to find the exceptions inside, and M steps per partial segment. `rangeSumExact` returns an exact `Rat`; `rangeSum` returns a number using float fast paths. If an estimate is involved (a long HP), the gaps between exceptions are summed separately, so a large estimate never swallows a small exact exception.

**Mean and variance.** The mean is the power-1 sum over the count. The population variance is $S_2/n - (S_1/n)^2$, exact when both sums are.

**Minimum and maximum.** Each segment splits into monotone pieces, whose extremes are at their ends. Exceptions are checked one by one. Whole-segment results are cached.

**Counting, order statistics and search.**
- `countLE(x)` adds, over every sorted run, a binary-search count of values $\le x$, then corrects for each exception (does its real value count, did its formula value count). Cost: $O(R \log n + E)$, with R the number of sorted runs. No values are written out.
- `kthSmallest(k)` is a pivot search: it takes the weighted median of the runs' midpoints, counts how many values are below it, and narrows each run's window, until at most 64 candidates are left. `median` and `quantile` use it. Values are never sorted.
- `indexOf(v)` asks each segment to invert its formula: O(1) for AP and HP, a logarithm guess for GP, a pattern scan for CYC.

**From raw values to rules: the scan.** `MultiOmni.fromValues(values)` makes one left-to-right greedy pass:

1. Decimals are scaled to integers first, by the least common multiple of their denominators (up to $10^{12}$), so the scan uses integer arithmetic. Every family keeps its shape under scaling.
2. At each position, every family proposes the longest run it can make from there. A cheap floating-point check rejects most positions of unstructured data before any exact check runs; exact checks still decide every accepted rule.
3. AP and GP runs may contain isolated **strays** (exceptions) when the next two values confirm the rule, at most one stray per four values (`maxStrayFrac = 0.25`). HP runs allow no strays.
4. Each candidate's saving is its length minus its cost minus 2 per stray. The largest saving wins; ties prefer AP, then GP, POLY, HP, CYC. Positions no rule covers go into RAW blocks.
5. A second pass over the segments folds consecutive shifted copies of one rule into NEST segments, up to four levels.

The result is lossless: `toList()` returns exactly the values given. Option `compat: 'python'` runs a port of the Python library's simpler AP/GP/HP scan instead.

**Other tools.** `refit(values, b)` splits any range that is not one exact progression into b parts and refits each (an "omni tree"), with depth at most $\lceil \log_b(N/2) \rceil + 1$. `compact()` merges neighbouring segments that continue one AP or GP. `describeSegments()` lists the rules in plain words; the API returns it from `/api/virtual` and from the `segments` query operation.

---

## 6. Fitting measured data

Sensor and camera data are not exact rules. [omnifit.js](../packages/multiomni/src/omnifit.js) fits rules to them with a stated loss:

| Function | What it does | Guarantee |
|---|---|---|
| `snapTimes(times)` | snaps timestamps to one clock $t_0 + k h^\ast$, with $h^\ast$ the median step; reports each sample's tick, residual, dropped frames (gaps in k) and duplicates | residual per sample is reported |
| `irregularToDaily(days, totals)` | turns irregular running totals into one value per day: each gap's total is kept exactly, and the days inside a gap follow an AP whose slope is the least-squares slope over all gaps | gap totals exact; daily values an estimate |
| `fitAP(values)` | one AP with the same count, sum and sum of squares as the values | powers 1 and 2 match; values estimated |
| `piecewiseFit(values, tol)` | AP pieces such that every value is within ±tol of its piece (a one-pass "swing-door" filter that narrows the allowed slope range until it closes) | every value within ±tol |

---

## 7. Hybrid data structures

[dsa.js](../packages/multiomni/src/dsa.js) combines classic data structures with rules. Each one keeps runs of values as segments instead of single values.

| Structure | Built from | Key operations and cost |
|---|---|---|
| `OmniArray` | MultiOmni + a Fenwick tree over segment totals | range sum $O(\log K + M)$; point update $O(\log K)$; insert/delete splits one segment into at most three |
| `OmniStack` | a stack of runs | push a run of any length O(1); pop k values with the sum of their powers in O(runs touched) |
| `OmniQueue` | a queue of runs | the same, first in first out |
| `OmniLinkedList` | linked nodes, each a whole segment | insert/delete splits one node into at most three; find is O(nodes) |
| `boxSum` | multinomial expansion | exact box sum in $\binom{p+d}{d}$ terms |
| `OmniTensor` | affine tiles + exceptions | exact box sums in any dimension |
| `gridCounts`, `gridDist`, `gridPaths`, `gridSphereCount` | closed forms | O(d) or O(min(d, k)) |
| `OmniChainGraph` | Dijkstra with chain contraction | work depends on hubs and chains, not on chain inner nodes |

### OmniArray: a Fenwick tree over segment totals

A **Fenwick tree** (binary indexed tree) stores partial sums so that any prefix sum and any point update take $O(\log K)$. `OmniArray` extends `MultiOmni` and builds one Fenwick tree per power p over the K segment totals, the first time that power is asked for. The sum over whole segments in a range is then `prefix(k1) - prefix(k0)`.

- `set(i, v)`: writes into a RAW block, or records an exception (or removes one when v equals the formula again), and adds $v^p - \text{old}^p$ to every Fenwick tree already built: $O(\log K)$ each.
- `insert(i, v)` / `delete(i)`: split the segment at i (at most three pieces), then rebuild the index. The Fenwick trees are rebuilt lazily at the next query.
- `push(v)`: if v continues the last rule, the rule simply grows by one; the segment index is then refreshed.
- `addAP(i, j, c, d)`: adds the AP $c, c+d, \dots$ to positions $i \dots j-1$. Rules stay rules where the algebra allows: AP + AP is an AP, a ladder + AP is a ladder, a cycle + a constant is a cycle. Other families in the range become RAW.

Totals that are estimates (long HP segments) enter the Fenwick tree rounded to six decimal places.

Example (book chapter 17): the array `4 7 10 13 16 19 50 45 400 35 30 1 2 4 8` gives a range sum over positions 2..12 of `621`; after `insert(3, 100)` the range 2..13 sums to `721`.

### OmniStack and OmniQueue: runs

Both keep a list of runs (AP, GP or HP segments) and a size.

- `pushRun('AP', 0, 1, 1e12)` pushes a trillion values in one step.
- `push(v)` extends the top run when v continues it, turns a one-value AP into a two-value AP, or starts a new run.
- `popMany(k, p)` removes the top k values and returns the exact sum of their p-th powers, using each run's closed form: O(runs touched). After the push above, `popMany(5)` returns `4999999999985` and the length is `999999999995` (test "USAGE 9").
- `OmniQueue.dequeueMany(k, p)` does the same from the front. It keeps a head index and compacts its array once more than 64 runs, and more than half of it, are consumed.

### OmniLinkedList: segment nodes

Each node holds a whole segment. `insert(i, v)` walks to the node holding i and replaces it with at most three nodes: the part before, the new value, and the part after. `delete(i)` is the same with no middle part. `sumExact(p)` adds one closed form per node. `compact()` merges neighbouring AP nodes that continue one progression. Finding a position walks the nodes, O(nodes), which is small when the data has structure.

### boxSum and OmniTensor: sums over d-dimensional boxes

`boxSum(a, hs, lo, hi, p)` sums $(a + \sum_i h_i x_i)^p$ over the box $lo_i \le x_i < hi_i$. The multinomial expansion splits it into $\binom{p+d}{d}$ terms; each term is a product of one-dimensional power sums, one per axis:

$$\sum_{\text{box}} \Bigl(a + \sum_{i=1}^{d} h_i x_i\Bigr)^p = \sum_{k_0 + \dots + k_d = p} \frac{p!}{k_0!\cdots k_d!}\; a^{k_0} \prod_{i=1}^{d} h_i^{k_i} \sum_{x_i = lo_i}^{hi_i - 1} x_i^{k_i}.$$

Example: `boxSum(1, [2, 3], [0, 0], [3, 4], 2)` is `842`, the sum of $(1 + 2x + 3y)^2$ over a 3 × 4 box.

`OmniTensor(shape)` covers a d-dimensional array with affine tiles, each holding $v(x) = a + \sum_i h_i x_i$ over its own box, plus single-cell exceptions. `box(lo, hi, p)` clips every tile to the query box, calls `boxSum` on each, and corrects for exceptions inside. Cost: $O(T \cdot \binom{p+d}{d} \cdot d + E)$ for T tiles. Example (book chapter 18): a 4 × 5 tile $5 + 2i + 3j$ gives `box([1, 2], [3, 5])` = `102`.

### Grid closed forms

For the grid graph with n points a side in d dimensions:

| Function | Closed form |
|---|---|
| `gridCounts(n, d)` | nodes $n^d$; edges $d\, n^{d-1} (n-1)$ |
| `gridDist(a, b)` | Manhattan distance $\sum_i \lvert a_i - b_i\rvert$ |
| `gridPaths(a, b)` | number of shortest paths $\dfrac{(\sum_i \lvert d_i\rvert)!}{\prod_i \lvert d_i\rvert!}$, built as a product of binomials; no search |
| `gridSphereCount(d, k)` | points of $\mathbb{Z}^d$ at Manhattan distance exactly k: $\sum_{i \ge 1} 2^i \binom{d}{i}\binom{k-1}{i-1}$ |

Example: `gridPaths([0, 0], [3, 4])` is `35`, and `gridCounts(3, 3)` is 27 nodes and 54 edges.

### OmniChainGraph: Dijkstra with chain contraction

Many graphs contain long chains of equal edges between two hub nodes. `addChain(u, v, length, weight)` stores such a chain as one edge of weight $length \times weight$; its inner nodes are never created. `shortest(src)` runs Dijkstra over the hubs. Afterwards `chainDist(name, k)` gives the distance to inner node k by formula:

$$\text{dist}(k) = \min\bigl(d_u + k\,w,\; d_v + (L - k)\,w\bigr).$$

Example (tests): a chain A~B of 1,000 edges of weight 2, an edge A–C of weight 5 and a chain C~B of 10 edges of weight 1. The distance to B is 15, and inner node 990 of A~B is at $\min(1980, 15 + 20) = 35$. The priority queue is a plain array scanned for its minimum, which suits a small graph of hubs.

---

## 8. Statistics from the rules

[analysis.js](../packages/multiomni/src/analysis.js) computes statistics from the closed forms, at about $O(K \cdot M)$ per statistic:

- `describe(m)`: count, sum, mean, variance, standard deviation, min, max, median, quartiles, p90, segment and exception counts, rule families, and the compression ratio.
- `histogram(m, bins)`: counts per bin from `countLE` at the bin edges; no values are written out.
- `trend(m)`: the least-squares line value ≈ intercept + slope × index, with $r^2$. It needs $\sum t$ and $\sum t^2$ (closed forms in N), the power-1 and power-2 totals, and $\sum t\,v(t)$, which each segment gives in closed form (`weightedSum`).
- `forecast(m, k)`: when the last segment is a rule, the rule simply continues; otherwise the least-squares line is used.
- `crossSum(x, y)` and `correlation(x, y)`: where both columns are AP or POLY pieces with no exceptions, the product $x\,y$ is a polynomial, so its sum is a ladder sum; other pieces are added term by term.
- `groupBy(codes, values)`: where the category-code column is a constant run, the value column's piece is summed in closed form.
- `sampleBuckets(m, buckets, i, j)`: mean, min and max for each slice of a range, for drawing charts. A $10^{12}$-row column draws as fast as 100 rows.

---

## 9. The codec and virtual columns

### The codec

[codec.js](../packages/multiomni/src/codec.js) turns rules into plain JSON and back.

**Numbers.** A segment becomes a short tuple: `['A', a, h, n]`, `['G', a, r, n]`, `['H', a, h, n]`, `['P', ladder, n]`, `['C', pattern, n]`, `['N', inner, n, delta]` or `['R', values]`. A whole sequence is `{ n, s: [tuples], x: [[position, value], …] }`.

**Tables.** `encodeTable(csv)` parses CSV (comma, semicolon or tab, quoted cells), infers each column's type, and encodes it:

| Type | Encoding |
|---|---|
| number | a MultiOmni of exact decimals. Empty cells are kept as runs and filled with the previous value, so runs stay unbroken. The column picks a fixed decimal count (prices such as "12.50") or the shortest form, whichever needs fewer spelled-out overrides. |
| date | days (or seconds, for date-times) since 1970 as a MultiOmni, plus the format; cells that do not print back the same way are overrides |
| category | a dictionary of distinct strings plus a MultiOmni of codes |
| text | the cells as they are |

Every encoded column is decoded again during encoding. If the cells differ in any way, the column falls back to a plainer encoding, ending at plain text. The guarantee is "the same cells back", always. `gzipSize`, `packJSON` and `unpackJSON` add optional byte compression on top, where `CompressionStream` is available.

**Strokes.** `encodeStroke(points, tol)` stores a pen or hand stroke as rules: the timestamps snap to one clock (usually a single AP of ticks), and x and y become `piecewiseFit` AP pieces. Every decoded point is within tol of the original in x and y, and within half a clock step in time.

### Virtual columns and layouts

[virtual.js](../packages/multiomni/src/virtual.js) holds data and layouts that are computed, never stored.

- `virtualColumn(spec)` builds a column from a rule. Specs look like `"AP 5 3 1e12"` (5, 8, 11, … for a trillion rows), `"GP 1 2 60"`, `"HP 1 1 1e9"`, `"CYC 1,2,3,2 1e9"` or `"POLY 0,1,2 1e6"`; counts accept words and suffixes such as `trillion`, `5k` and `1e12`. Every query runs on the rule. For `"AP 5 3 1e12"` the test checks the exact total $5 \cdot 10^{12} + 3 \cdot 10^{12}(10^{12} - 1)/2$, the median, the last two values and `indexOf`.
- Layout formulas give the position of item i in O(1): `layoutGrid` (row-major), `layoutRing` (angle an AP), `layoutStack` (cascade), `layoutRack` (one row), `layoutSpiral` (golden angle, radius $\propto \sqrt{i}$), and `arrange(n, mode, view)`, which sizes them to the viewport.
- `visibleRange(scroll, viewport, itemSize, total)` finds the visible items of an evenly spaced list in O(1).
- `snapPoint(x, y, step)` rounds a point to the nearest lattice point.
- `OmniGrid(cell)` is a spatial hash: rectangles are filed under fixed square cells (512 units by default), so "what intersects this rectangle" touches only the cells it covers.

---

<a id="rolling-rules-for-live-signals"></a>
## 10. Rolling rules for live signals

The exact engine works on stored data. A live signal, such as a fingertip position 30 times a second, needs the same idea in a different form: a rule over **the last n samples**, updated as each new sample arrives. [rolling.js](../packages/multiomni/src/rolling.js) provides it.

**`RingBuffer(capacity)`** is a fixed-size circular buffer of numbers in a `Float64Array`. `push(v)` is O(1) and returns the value that fell out when the buffer was full.

**`RollingRule(window)`** holds the last `window` samples $(t, v)$ as one AP in time, $v(t) \approx a + h\,t$, plus the spread of the samples around it. It keeps five running power sums:

$$S_t = \sum t,\quad S_{tt} = \sum t^2,\quad S_v = \sum v,\quad S_{tv} = \sum t\,v,\quad S_{vv} = \sum v^2 \qquad (n = \text{samples in the window}).$$

Each `push` adds the new sample's terms and subtracts the oldest sample's terms: O(1), whatever the window. `rule()` then reads off the least-squares line in O(1):

$$h = \frac{n\,S_{tv} - S_t\,S_v}{n\,S_{tt} - S_t^2},\qquad
a = \frac{S_v - h\,S_t}{n},\qquad
\text{SSE} = S_{vv} - a\,S_v - h\,S_{tv},\qquad
\sigma = \sqrt{\frac{\text{SSE}}{n-2}} .$$

- The **slope h** is the signal's velocity.
- The **residual σ** is the jitter around the rule: for a hand, its tremor. The residuals play the role of exceptions.
- **`value(t)`** at the newest time is the position estimate. For steady motion it has no lag, whereas a moving average trails by about half its window.

These are the same power-sum identities the exact engine uses, in floating point, because a camera frame cannot wait for BigInt arithmetic. To keep precision, times are stored relative to a base. When they drift more than $10^6$ units from it, the base moves forward and the sums are rebuilt from the ring (O(n), rare).

**`RollingMoments(window)`** keeps $S_1$ and $S_2$ of the last values for an O(1) mean and sample variance. Its `median()` copies and sorts the window, which is meant for small windows.

The tests ([rolling.test.js](../packages/multiomni/test/rolling.test.js)) check that an exact AP is recovered with zero spread, and that the rule equals a fresh least-squares fit of the window at every step, including across a forced rebase.

**How the hands use them.** In [gestures.js](../packages/hands-voice/src/gestures.js):

- `MotionCursor` keeps one `RollingRule` for x and one for y. The window is 10, 7 or 5 samples for the low, medium and high sensitivity levels (`SENSITIVITY`). Once 3 samples are in, the cursor follows the rules' value at the current time instead of the raw fingertip.
- Speed $= \sqrt{h_x^2 + h_y^2}$, converted to pixels per second. Dwell presses run only while it is below the level's `steadyPx` (110, 170 or 280 px/s), so a hand travelling across buttons never presses them.
- Jitter $= \sqrt{\sigma_x^2 + \sigma_y^2}$ widens the dead band that holds the cursor still at rest: `deadZone + 2 × jitter` pixels. An unsteady hand therefore gets a steadier cursor without slowing a steady one.
- `HandEngine` keeps a `RollingMoments(3)` of the pinch ratio and feeds its median to the pinch detector, so one bad frame cannot start or end a pinch.

---

## 11. Where the app uses them

These are the call sites, found by searching `apps/` and `packages/` for imports from `@omni/multiomni`, plus two places that apply the same AP idea in their own code.

**Board and layout**
- [Board.jsx](../apps/web/src/board/Board.jsx): `OmniGrid(512)` indexes the open windows; each render asks it which windows intersect the view, so only those are mounted.
- [Window.jsx](../apps/web/src/board/Window.jsx): `snapPoint(x, y, 24)` snaps a window's position and size to the 24-unit lattice when a drag or resize ends.
- [store.jsx](../apps/web/src/state/store.jsx): `arrange(n, mode, view)` places all windows for the grid, ring, stack, rack and spiral layouts. Unlocking a lattice box places its windows with the same AP grid formula, written inline.

**Data**
- [datasets.js](../apps/web/src/state/datasets.js): the dataset registry. `encodeTable` and `tableColumns` turn an import into rules and MultiOmni columns, `virtualColumn` builds virtual datasets, `decodeTable` / `decodeTableRows` export CSV and samples, and `describe` summarises a column. `displayWindow` calls `MultiOmni.window(from, to)`, which is how the sheet decodes only visible rows.
- [encode.worker.js](../apps/web/src/state/encode.worker.js): runs `encodeTable` in a Web Worker, so a large CSV never blocks the page.
- [SheetApp.jsx](../apps/web/src/apps/SheetApp.jsx) (through `displayWindow`): the virtual grid with its own scrollbar, able to reach any row of a $10^{12}$-row column.
- [ChartApp.jsx](../apps/web/src/apps/ChartApp.jsx): `sampleBuckets` draws the line chart as min/max bands and means, about one bucket per two pixels; `histogram` (24 bins) draws the distribution.
- [AnalysisApp.jsx](../apps/web/src/apps/AnalysisApp.jsx): `describe`, `trend`, `forecast`, `groupBy` and `correlation` for the analysis panel.
- [ImportApp.jsx](../apps/web/src/apps/ImportApp.jsx): `gzipSize` compares the gzip size of the CSV and of the rules in the rules report.
- [execute.js](../apps/web/src/commands/execute.js): spoken and typed statistics call `rangeSum`, `mean`, `std`, `variance`, `rangeMinMax`, `median`, `quantile`, `kthSmallest` and `indexOf` on the column, and `trend`, `forecast`, `correlation`, `groupBy` and `histogram` from the package.
- [exporters.js](../apps/web/src/lib/exporters.js): `groupBy` builds the native bar chart that Slides exports to .pptx.
- [tools.js](../apps/web/src/ai/tools.js): the AI tool `describe_column` returns `describe` results, so the model gets exact statistics instead of reading raw rows.

**Office apps**
- [WhiteboardApp.jsx](../apps/web/src/apps/WhiteboardApp.jsx): every stroke is stored as `encodeStroke(points, 0.75)` and redrawn with `decodeStroke`; the raw point list is not kept, only its count.
- [calendar.js](../apps/web/src/lib/calendar.js) (own code, no import): a recurring meeting is one AP rule in days; the week view finds the first visible occurrence by inverting the AP, and weekday series use a closed form. [ics.js](../packages/office-writers/src/ics.js) exports the rule as `RRULE:FREQ=…;COUNT=…`, not as copies.

**API** ([app.js](../apps/api/src/app.js))
- `POST /api/omni/encode` and `/api/omni/decode` (`MultiOmni.fromValues`, `multiToPayload`, `payloadToMulti`).
- `POST /api/omni/query`: up to 50 closed-form operations per request on a payload, raw values or a virtual spec (`rangeSum`, `median`, `quantile`, `kth`, `countLE`, `indexOf`, `window`, `describe`, `histogram`, `trend`, `forecast`, `buckets`, `segments`).
- `POST /api/table/encode`, `/decode` and `/analyze` (`encodeTable`, `decodeTable`, `tableColumns`, `describe`, `trend`, `correlation`, `groupBy`).
- `POST /api/virtual`: a window and statistics of a virtual column.
- `GET /api/guarantees`: the `GUARANTEES` table and `WHERE_NORMAL_WINS`.
- `rulesOnly`: before a cloud workspace is stored, raw CSV or raw number arrays in it are replaced by rules.

**Hands engine**
- [gestures.js](../packages/hands-voice/src/gestures.js): `RollingRule` in `MotionCursor` (position, speed and tremor of each hand) and `RollingMoments` in `HandEngine` (median pinch ratio). See [section 10](#rolling-rules-for-live-signals).

---

<a id="where-ordinary-structures-win"></a>
## 12. Where ordinary structures win

Rules are not always better. The engine lists the cases where ordinary data structures win (`WHERE_NORMAL_WINS` in [guarantees.js](../packages/multiomni/src/guarantees.js)), and the API serves the list next to the guarantees table:

1. **Random or noisy data.** Segments are about as many as values (K close to N), so there is nothing to compress.
2. **A single lookup.** A plain array index is faster than locating a segment.
3. **Range sums with a prefix-sum array already built.** It answers in fewer steps (the book measures 179 ns against 2.4 µs).
4. **Single push, pop, enqueue or dequeue.** A native array does these faster.
5. **Many scattered range updates.** A lazy segment tree beats splitting segments.
6. **Many lookups of arbitrary values.** A hash set is O(1) after it is built.
7. **Graphs that are not grids** (roads, social networks). Use BFS, Dijkstra and adjacency lists.
8. **HP sums.** There is no finite closed form: exact answers cost O(n), and fast answers are estimates.
9. **GP with a huge n.** The number of formula calls stays constant, but the integers themselves get very long.
10. **Finding the structure costs a scan.** Turning raw data into rules is one O(N) pass; the gains come after that.

The app is built with these limits in mind. Noisy columns, such as the demo's temperature sensor, stay as RAW blocks rather than being forced into rules. HP sums say when they are estimates. And the board's window index is an ordinary spatial hash, not a rule.

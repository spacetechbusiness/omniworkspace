# Benchmarks and breakthroughs

Every measured number about Omni Workspace's speed, size and accuracy, in one place, with where it came from and how to measure it again. The "breakthroughs" are the measured jumps that changed what the app can do: each one is stated with its before, its after and how it was achieved, and the limits are stated too.

Last updated: 2026-12-27

## Contents

1. [How these numbers were measured](#how-these-numbers-were-measured)
2. [Breakthroughs](#breakthroughs)
3. [Hot paths: old vs new algorithms](#hot-paths-old-vs-new-algorithms)
4. [Bundle size and lazy loading](#bundle-size-and-lazy-loading)
5. [NAHM / NAHAI: understanding what was meant](#nahm--nahai-understanding-what-was-meant)
6. [Hand cursor smoothing](#hand-cursor-smoothing)
7. [Rendering and frame rates](#rendering-and-frame-rates)
8. [Data engine: rules, not raw data](#data-engine-rules-not-raw-data)
9. [Complexity summary](#complexity-summary)
10. [Limits and honesty](#limits-and-honesty)
11. [Reproduce](#reproduce)

## How these numbers were measured

| Source | Where | Machine |
|---|---|---|
| Hot-path benchmark | `node scripts/bench-hotpaths.mjs` (old and new code side by side, same data) | development PC, Node 24.18 |
| Bundle sizes | `npx vite build` in `apps/web` (production build, gzip as Vite reports it) | development PC |
| NAHM accuracy and speed | `packages/hands-voice/test/nahm.test.js` and the measurement in [NAHM-NAHAI.md](NAHM-NAHAI.md#measured-results) | development PC, Node 24 |
| Hand cursor glide | `apps/web/test/glide.test.js` (a manual frame clock, 16.7 ms and 10 ms frames) | development PC, Node 24 |
| Frame rates, paint times | `npm run test:perf` → [quality-performance.md](quality-performance.md), real Chromium and WebKit engines, production build | development PC; the Android phone profile runs with the CPU slowed 4× |

Micro-benchmarks on a shared desktop move by 10–30 % between runs. Only differences that hold across runs are reported as gains.

## Breakthroughs

| # | Breakthrough | Before | After | How |
|---|---|---|---|---|
| 1 | **Understanding varied phrasing** (NAHM) | the exact rules read 36.8 % of 3,520 varied phrasings | **98.0 %** with the fused engine, and 0 correct rule readings broken | a phrase lexicon (now 41,216 phrases from 209,350 combinations), a small neural intent model trained in the browser in about 0.8 s, priors from the app's context, a 4-item working memory. Measured 2026-12-26 on the earlier 88-class lexicon |
| 2 | **Lock / minimise many windows** | 103–106 ms at 5,000 windows (O(n·m)) | **1.1–1.2 ms** (O(n+m)), about 90× faster | id lookups through a `Set` instead of `Array.includes` inside `map` |
| 3 | **Zoomed-out board with 500 windows** | under 2 fps on desktop while panning | 40–60 fps on desktop, 60 fps on the phone profile | below 30 % zoom one canvas draws every window as a tile, drawn once per layout and slid on pan |
| 4 | **Phone swipe (4× slower CPU)** | 15.9 fps; fit-all 12 fps | **53 fps**; fit-all 60 fps | the minimap stopped re-laying out 500 rects per pan; windows mount their app when the browser is idle |
| 5 | **Hand cursor that glides** | the cursor and a carried window jumped once per camera frame (about 30 a second) and felt too fast | they move at the display's frame rate (60–120 Hz), cover 95 % of a move in about 165 ms, never overshoot, and land exactly where the hand lets go | an exponential ease between camera frames (`glide.js`, tau 55 ms); a calmer One Euro filter at medium sensitivity (minCutoff 0.85 → 0.7, beta 0.012 → 0.009) |
| 6 | **A lighter app with more features** | main bundle 520.75 kB (gzip 173.24) | **498.45 kB (gzip 166.69)** with the packs, NAHM and the mind gym added (measured 2026-12-26) | Office writers, the twin, the companion and NAHM load only when used; packs that are off are never downloaded |
| 7 | **Data stored as rules** | raw values | the 57,600-row demo table is 11.4× smaller, losslessly; a 3.2 MB CSV becomes about 280 KB of rules | `@omni/multiomni`: rule segments plus exceptions, statistics computed from the rules ([multi-omnidimensional.md](multi-omnidimensional.md)) |

## Hot paths: old vs new algorithms

Measured with `node scripts/bench-hotpaths.mjs`. The times are per call, two runs on 2026-12-26.

| Hot path | Old | New | N = 1,000 | N = 5,000 |
|---|---|---|---|---|
| Meeting add / move (`meeting` reducer) | filter + full sort, O(n log n) | `upsertSorted`: binary-search the slot, O(log n) + O(n) copy | 137–326 → 34–59 µs | 596–677 → 193–230 µs |
| Board tile hit test (tap on a zoomed-out board) | filter + sort by z, O(n log n) | one pass keeping the top window, O(n) | 28–30 → 8–11 µs | 116–135 → 30–41 µs |
| Lattice lock / minimise all (`lock`, `minimize`) | `includes` per window, O(n·m) | `Set`, O(n+m) | 3.4–5.2 ms → 0.12–0.13 ms | 103–106 ms → 1.1–1.2 ms |

At N = 100 the old and new code are within noise of each other (a few µs either way), so no gain is claimed there. The gains grow with the number of windows and meetings, as the complexity predicts.

Other hot paths, built in this round:

| Hot path | Cost |
|---|---|
| Held hand signs | one latch per sign; only the current pose's latch can fire: O(1) per frame |
| Swipe | ring buffer of the last 280 ms: O(k) for k frames |
| Clap | O(1) per frame |
| Hand cursor glide | O(h) per animation frame for h hands; the loop stops once every point has arrived |
| NAHM prediction | O(a·H + H·C): a active features, H = 64 hidden units, C = 82 classes; about 27 µs |
| NAHM decision | rule parse O(n) + one prediction + a few re-parses: 0.07–0.12 ms |
| Working memory, gesture timeline | fixed arrays (4 and 32 items): O(1) push |
| Starfield | still layers painted once per resize; moving stars O(N) at 30 fps, paused while you work or the tab is hidden |

## Bundle size and lazy loading

Production build, 2026-12-27, after the security features were removed.

| Chunk | Size | gzip | Loads when |
|---|--:|--:|---|
| Main (`index`) | 482.74 kB | 160.53 kB | the page opens |
| NAHM (`nahm`) | 31.02 kB | 10.83 kB | the first sentence the exact rules cannot read, or for working memory |
| Office writers (`exporters`) | 30.54 kB | 9.65 kB | the first .docx / .xlsx / .pptx / .ics export |
| Virtual lattice | 19.59 kB | 8.12 kB | the Virtual pack's app opens |
| Assistant (learn, mind gym) | 18.15 kB | 7.24 kB | the Assist pack's assistant opens |
| Twin runner | 5.14 kB | 2.31 kB | the Assist pack is on |
| Companion | 3.61 kB | 1.54 kB | the AR pack is on and the companion is summoned |

Before this round the main chunk was 520.75 kB (gzip 173.24 kB), with fewer features. On 2026-12-26, with LifePass, the lock screen and owner-only input still in, the main chunk was 498.45 kB (gzip 166.69 kB) and NAHM 32.10 kB (gzip 11.10 kB): removing them saved 15.71 kB (gzip 6.16 kB) on first load.

## NAHM / NAHAI: understanding what was meant

From [NAHM-NAHAI.md](NAHM-NAHAI.md#measured-results).

| Measure | Result |
|---|---|
| Intent classes / executor intents | 82 / 48 |
| Lexicon combinations / unique phrases | 209,350 / 41,216 |
| Training | 6,560 sentences, 3 epochs, about 0.8 s (1–1.5 s inside the test run) |
| Accuracy on held-out lexicon phrases | 99.8 % |
| Hand-written paraphrases not in the lexicon | 22 / 22 |
| Varied phrasings: rules alone vs fused engine (earlier 88-class lexicon) | 36.8 % vs 98.0 % |
| Correct rule readings broken by the fusion | 0 |
| One prediction / one decision | about 27 µs / 0.07–0.12 ms |

When it is not sure, the engine never guesses:
- it shows the 3 likeliest readings, with up to 3 tries;
- after that it asks for short, simple English phrases, each shown with how it sounds;
- a guess never runs remove, reject, close, clear, reset or undo.

## Hand cursor smoothing

The camera delivers about 30 frames a second; the screen paints 60–120 times a second. Drawn at the camera's rate, the hand cursor and a carried window jumped and felt too fast. Now each one eases toward the hand's latest position on every display frame (`apps/web/src/input/glide.js`). From `glide.test.js`:

| Check | Result |
|---|---|
| Per frame | moves 1 − e^(−dt/τ) of the way, τ = 55 ms, whatever the frame rate |
| After 3·τ (about 165 ms) | about 95 % of the way |
| Overshoot | none: every frame is between the last position and the hand |
| Release | lands exactly where the hand let go (`flush`) |
| A jump farther than 900 px | snaps at once (a new hand, not a glide) |
| Idle | the animation loop stops once every point has arrived |

Simulated with `MotionCursor` and the glide in Node (`node scripts/bench-smoothing.mjs`): a 30 fps camera with 3 px of landmark noise, a 120 Hz screen, and a 600 px reach in 0.5 s (smooth-step), then a still hand.

| | Biggest on-screen step in one frame during the reach | Within 5 px of the target, after the hand stops |
|---|--:|--:|
| Before (old medium filter, drawn at camera rate) | 85.3 px | 50 ms before |
| New medium filter only | 85.8 px | 50 ms before |
| **New filter + glide (shipped)** | **21.6 px** | 42 ms after |

The glide makes the largest jump about 4× smaller, at the cost of about 90 ms more to settle. With the hand at rest, every variant stays still (the dead band holds the cursor). The filter change alone made no measurable difference in this simulation. Real cameras are noisier, so a check on real devices is still needed.

Only the picture is smoothed: presses and dwell still use the hand's real position. Before the glide, the One Euro filter at medium sensitivity was made calmer (minCutoff 0.85 → 0.7, beta 0.012 → 0.009), and the depth sensor re-bases when the hand changes pose (`DepthSensor.rebase()`), so a push is measured within one pose.

## Rendering and frame rates

From the performance suite ([quality-performance.md](quality-performance.md), measured 2026-12-22). The columns are Web (desktop), Android phone (CPU slowed 4×), iPhone and iPad.

| Measure | Web | Android | iPhone | iPad |
|---|--:|--:|--:|--:|
| Fit-all swipe (fps) | 55.5 | 60.4 | 6.6 | 4 |
| 100 % swipe (fps) | 54.1 | 43.9 | 5.7 | 3 |
| Sheet scroll (fps) | 45.1 | 26.1 | 48.7 | 13 |
| Hand engine per camera frame (ms; a frame is 33 ms) | 0.04 | 2.47 | 0.02 | 0.04 |

The iPhone and iPad columns are Playwright's WebKit on Windows, which has no GPU compositing. The suite checks them against that engine's own reference pan; a real iPhone or iPad composites on the GPU.

## Data engine: rules, not raw data

| Measure | Result |
|---|---|
| 57,600-row demo table | 11.4× smaller, lossless |
| 3.2 MB CSV | about 280 KB of rules |
| Virtual tables | up to 10^12 rows described by rules, queried without materialising them |
| Statistics | computed from the rules directly (sums, means, trends) |

## Complexity summary

| Area | Time | Space |
|---|---|---|
| Store reducers | O(n) per action (an immutable copy of the list is the floor) | O(n) |
| Meetings upsert | O(log n) search + O(n) copy | O(n) |
| Gesture engine | O(1) per hand per frame (21 landmarks) | O(1) per hand + a 280 ms swipe ring |
| Hand cursor glide | O(h) per display frame for h hands | O(h) points |
| NAHM | O(a·H + H·C) per sentence | 4096×64 + 64×82 weights, trained once per session |
| Board render | O(visible windows); below 30 % zoom one cached canvas | O(n) tiles |
| Rule queries (multiomni) | O(1) to O(M) for M rule segments | O(K + E) rules and exceptions instead of O(N) values |

## Limits and honesty

- **Machine.** Micro-benchmarks come from one desktop and move by 10–30 % between runs. Small sizes (N = 100) show no reliable gain.
- **WebKit frame rates.** These are a lower bound: no GPU compositing in the test engine.
- **Glide.** The glide numbers come from a manual frame clock in a unit test. How calm the cursor feels with a real camera still needs a check on real devices (see [testing.md](testing.md)).
- **NAHM accuracy.** It is measured on generated and hand-written English phrasings, not on recorded speech from many speakers. Speech recognition errors come before it.

## Reproduce

```bash
node scripts/bench-hotpaths.mjs          # hot paths, old vs new
npm test                                 # unit tests incl. NAHM measurements and the glide checks
cd apps/web && npx vite build            # bundle sizes
npm run test:perf && npm run test:report # frame rates -> docs/quality-performance.md
```

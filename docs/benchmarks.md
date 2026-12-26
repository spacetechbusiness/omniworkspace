# Benchmarks and breakthroughs

Every measured number about Omni Workspace's speed, size and accuracy, in one place, with where it came from and how to measure it again. The "breakthroughs" are the measured jumps that changed what the app can do: each one is stated with its before, its after and how it was achieved, and the limits are stated too.

Last updated: 2026-12-26

## Contents

1. [How these numbers were measured](#how-these-numbers-were-measured)
2. [Breakthroughs](#breakthroughs)
3. [Hot paths: old vs new algorithms](#hot-paths-old-vs-new-algorithms)
4. [Bundle size and lazy loading](#bundle-size-and-lazy-loading)
5. [NAHM / NAHAI: understanding what was meant](#nahm--nahai-understanding-what-was-meant)
6. [Owner only: hand and voice](#owner-only-hand-and-voice)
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
| Biometrics | `packages/hands-voice/test/owner-actions.test.js` (synthetic hands and voices) | development PC, Node 24 |
| Frame rates, paint times | `npm run test:perf` → [quality-performance.md](quality-performance.md), real Chromium and WebKit engines, production build | development PC; the Android phone profile runs with the CPU slowed 4× |

Micro-benchmarks on a shared desktop move by 10–30 % between runs. Only differences that hold across runs are reported as gains.

## Breakthroughs

| # | Breakthrough | Before | After | How |
|---|---|---|---|---|
| 1 | **Understanding varied phrasing** (NAHM) | the exact rules read 36.8 % of 3,520 varied phrasings | **98.0 %** with the fused engine, and 0 correct rule readings broken | a 43,666-phrase lexicon (221,100 combinations), a small neural intent model trained in the browser in about 0.8 s, priors from the app's context, a 4-item working memory |
| 2 | **Lock / minimise many windows** | 103–106 ms at 5,000 windows (O(n·m)) | **1.1–1.2 ms** (O(n+m)), about 90× faster | id lookups through a `Set` instead of `Array.includes` inside `map` |
| 3 | **Zoomed-out board with 500 windows** | under 2 fps on desktop while panning | 40–60 fps on desktop, 60 fps on the phone profile | below 30 % zoom one canvas draws every window as a tile, drawn once per layout and slid on pan |
| 4 | **Phone swipe (4× slower CPU)** | 15.9 fps; fit-all 12 fps | **53 fps**; fit-all 60 fps | the minimap stopped re-laying out 500 rects per pan; windows mount their app when the browser is idle |
| 5 | **Owner-only in a crowd** | any hand in view moved the cursor; any voice in the room ran commands | only the registered hand and voice act: the owner's voice matches at 0.976, a same-pitch stranger is refused at 0.837 (threshold 0.86), and speech from 1.5 m or more is refused | a 19-ratio handprint per pose, then trust held while the hand stays in view; a 24-band detrended voiceprint plus pitch; a near-field gate (SNR and brightness relative to the owner) |
| 6 | **A lighter app with more features** | main bundle 520.75 kB (gzip 173.24) | **498.45 kB (gzip 166.69)** with 6 packs, NAHM, LifePass, the lock and the mind gym added | Office writers, the twin, the companion, the lock screen and NAHM load only when used; packs that are off are never downloaded |
| 7 | **Data stored as rules** | raw values | the 57,600-row demo table is 11.4× smaller, losslessly; a 3.2 MB CSV becomes about 280 KB of rules | `@omni/multiomni`: rule segments plus exceptions, statistics computed from the rules ([multi-omnidimensional.md](multi-omnidimensional.md)) |
| 8 | **Voice pitch tracking cost** | about 1.2 M multiply-adds per frame | about 77 k (≈ 16× less) at 25 Hz | autocorrelation on a 4× downsampled buffer |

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
| Handprint, owner hand gate | O(21) per hand, O(h·21) per frame for h hands |
| Voiceprint frame | O(F) over the spectrum; utterance summaries are running sums, O(1) memory |
| NAHM prediction | O(a·H + H·C): a active features, H = 64 hidden units, C = 88 classes; about 27 µs |
| NAHM decision | rule parse O(n) + one prediction + a few re-parses: 0.07–0.12 ms |
| Working memory, gesture timeline | fixed arrays (4 and 32 items): O(1) push |
| Starfield | still layers painted once per resize; moving stars O(N) at 30 fps, paused while you work or the tab is hidden |

## Bundle size and lazy loading

Production build, 2026-12-26.

| Chunk | Size | gzip | Loads when |
|---|--:|--:|---|
| Main (`index`) | 498.45 kB | 166.69 kB | the page opens |
| NAHM (`nahm`) | 32.10 kB | 11.10 kB | the first sentence the exact rules cannot read, or for working memory |
| Office writers (`exporters`) | 30.54 kB | 9.65 kB | the first .docx / .xlsx / .pptx / .ics export |
| LifePass | 22.13 kB | 8.32 kB | the Identity pack's app opens |
| Virtual lattice | 19.59 kB | 8.12 kB | the Virtual pack's app opens |
| Assistant (learn, mind gym) | 18.90 kB | 7.51 kB | the Assist pack's assistant opens |
| Twin runner | 5.14 kB | 2.30 kB | the Assist pack is on |
| Lock screen | 4.59 kB | 2.13 kB | the one-person lock is set |
| Companion | 3.74 kB | 1.62 kB | the AR pack is on and the companion is summoned |

Before this round the main chunk was 520.75 kB (gzip 173.24 kB), with fewer features.

## NAHM / NAHAI: understanding what was meant

From [NAHM-NAHAI.md](NAHM-NAHAI.md#measured-results).

| Measure | Result |
|---|---|
| Intent classes / executor intents | 88 / 51 |
| Lexicon combinations / unique phrases | 221,100 / 43,666 |
| Training | 7,040 sentences, 3 epochs, about 0.8 s (1–1.5 s inside the test run) |
| Accuracy on held-out lexicon phrases | 99.8 % |
| Hand-written paraphrases not in the lexicon | 24 / 24 |
| Varied phrasings: rules alone vs fused engine | 36.8 % vs 98.0 % |
| Correct rule readings broken by the fusion | 0 |
| One prediction / one decision | about 27 µs / 0.07–0.12 ms |

When it is not sure, the engine never guesses:
- it shows the 3 likeliest readings, with up to 3 tries;
- after that it asks for short, simple English phrases, each shown with how it sounds;
- a guess never runs remove, reject, close, clear, reset or undo.

## Owner only: hand and voice

Synthetic hands and voices in the unit tests (`owner-actions.test.js`).

| Check | Result |
|---|---|
| Hand poses classified (11 poses) | all correct |
| Owner's hand among other hands | kept; the others are dropped before the gesture engine sees them |
| Owner's sign that was not enrolled (three fingers, horns …) | accepted once the hand was matched in an enrolled pose (fixed in this round) |
| Stranger's hand, any sign | never accepted |
| Owner's voice | match 0.976 |
| Same pitch, different timbre | refused (0.837 < 0.86) |
| Near-field gate | accepts speech at ≤ 0.6 m, refuses it at ≥ 1.5 m |

These are soft biometrics: a convenience gate that keeps strangers off your controls, not encryption. The passphrase and passkey do the encryption ([securityfeature.md](securityfeature.md)).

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
| Owner gates | O(h·21) hands, O(F) voice per frame | O(1) per tracked hand / utterance |
| NAHM | O(a·H + H·C) per sentence | 4096×64 + 64×88 weights, trained once per session |
| Board render | O(visible windows); below 30 % zoom one cached canvas | O(n) tiles |
| Rule queries (multiomni) | O(1) to O(M) for M rule segments | O(K + E) rules and exceptions instead of O(N) values |

## Limits and honesty

- **Machine.** Micro-benchmarks come from one desktop and move by 10–30 % between runs. Small sizes (N = 100) show no reliable gain.
- **WebKit frame rates.** These are a lower bound: no GPU compositing in the test engine.
- **Biometric numbers.** They come from synthetic hands and voices. Real cameras and microphones are noisier, so a manual check on real devices is still needed (see [testing.md](testing.md)). Hand and voice can be imitated; they are not the lock.
- **NAHM accuracy.** It is measured on generated and hand-written English phrasings, not on recorded speech from many speakers. Speech recognition errors come before it.

## Reproduce

```bash
node scripts/bench-hotpaths.mjs          # hot paths, old vs new
npm test                                 # unit tests incl. NAHM and biometrics measurements
cd apps/web && npx vite build            # bundle sizes
npm run test:perf && npm run test:report # frame rates -> docs/quality-performance.md
```

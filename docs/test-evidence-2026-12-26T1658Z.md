# Test evidence: 2026-12-26 (final run started 16:58 UTC)

Evidence for the release with:
- **packs:** a minimal core plus Office, AI, AR, Assist, Virtual and Identity;
- **voice:** voice to action, meetings booked by voice with time zones and a review step;
- **NAHM / NAHAI:** top-3 suggestions, then simple phrases;
- **hands:** new hand signs, owner-only hand and voice;
- **security and learning:** LifePass and the one-person lock, the tour, lessons and the mind gym;
- **look:** 13 universe themes.

It records every test run of this round with the commands and counts, what failed and how it was fixed, and the optimization log with measurements.

Last updated: 2026-12-26

## Contents

1. [Environment](#environment)
2. [Summary](#summary)
3. [Run log (timestamps)](#run-log-timestamps)
4. [Failures found, causes and fixes](#failures-found-causes-and-fixes)
5. [What the new tests cover](#what-the-new-tests-cover)
6. [Optimization log](#optimization-log)
7. [Documents produced](#documents-produced)
8. [Not covered](#not-covered)

## Environment

| Item | Value |
|---|---|
| OS | Windows 11 (development PC) |
| Node | 24.18.1 |
| Playwright | 1.66.1: Chromium (web, lite, Android phone profile) and WebKit (iPhone 15, iPad Pro 11 profiles) |
| Build under test | production build (`npm run build -w @omni/web`, served by `vite preview`), lite edition on its own port, API on 8787 |
| Base commit | 2b4e421 plus this round's changes |
| Workers | 2 (functional) |

## Summary

| Gate | Command | Result |
|---|---|---|
| Unit tests, 5 packages | `npm test` | **191 / 191 pass**: multiomni 37, hands-voice 60, office-writers 8, api 24, web 62 |
| Functional e2e, run 1 (all devices) | `npm run test:e2e` | 259 passed, 7 failed, 4 skipped |
| Rerun of the 3 failing tests on 4 devices, after fixes | `npx playwright test --project=web --project=phone --project=iphone --project=ipad e2e/features.spec.js -g "LifePass\|learn:\|not sure"` | 12 / 12 pass |
| Functional e2e, final (all devices) | `npm run test:e2e` | **266 passed, 0 failed, 4 skipped** (16.3 min): web, lite, Android phone, iPhone, iPad |
| Mermaid diagrams in docs | Mermaid 11 `mermaid.parse` in Chromium | 25 / 25 parse |
| Production build | `npx vite build` | clean, no warnings |

Skipped tests are by design: WebKit has no fake microphone input, so the 4 microphone snap tests run on Chromium only.

## Run log (timestamps)

All times are UTC on 2026-12-26.

| Time | Run | Scope | Result | Notes |
|---|---|---|---|---|
| morning | unit | hands-voice owner-actions + gestures | 46 / 46 | new biometrics, signs, swipes, clap, voice to action, time zones |
| morning | unit | web | 61 / 61 | packs and learn, virtual lattice, fractal vault, LifePass |
| ~14:40 | unit | all packages | 188 / 188 | after the NAHM engine arrived (nahm.test.js 12 / 12) |
| ~15:00 | e2e | web (64 tests) | 52 passed, 12 failed | first run of `features.spec.js`; see failures 1–9 |
| ~15:35 | e2e | web, 6 specs | 32 passed, 5 failed | after the first fixes |
| ~15:50 | e2e | web, features | 13 passed, 2 failed | the hand signs and owner-only tests left |
| ~16:20 | e2e | web, hand tests | 10 passed, 2 failed → all pass | aspect-correct synthetic hands, the `focusId` helper, the owner gate fix |
| 16:32–16:53 | e2e | **all devices** (270) | **259 passed, 7 failed, 4 skipped** | failures 10–12 |
| ~17:00 | e2e | 3 tests × 4 devices | 12 / 12 | after the fixes for failures 10–12 |
| ~16:57 | unit | all packages | **191 / 191** | + `sorted.test.js` and the owner-gate test |
| 16:58–17:15 | e2e | **all devices** (270) | **266 passed, 0 failed, 4 skipped** | final run on the final code |

## Failures found, causes and fixes

| # | Test (device) | Kind | Cause | Fix |
|---|---|---|---|---|
| 1 | launch: starfield visible (web) | test | the starfield is now 2 canvases (still + moving) | select the moving canvas |
| 2 | calendar .ics export (web) | test | spoken meetings now wait for review and are not exported until approved | the test approves first, and checks they were pending |
| 3 | stack view full width (web) | test | the width was measured during the window's materialise animation | poll until settled |
| 4 | swipes move focus (web) | test | the `state()` helper did not return `focusId` | added |
| 5 | thumbs-up approves (web) | test | synthetic hands were drawn in square units while the app corrects 16:9, so a thumbs-up read as a fist | `handAt` narrows hands by H/W, as a real camera frame does |
| 6 | owner only: the owner's three fingers (web) | **real bug** | the owner's signs that were not enrolled were refused (projected proportions change when fingers curl) | identity is judged in enrolled poses, then held while the hand is tracked; a stranger is never trusted (a unit test was added) |
| 7 | "register my hand" (web) | **real bug** | auto-start recording hid the test-hand button | the button is shown while recording too |
| 8 | "make it 4 pm" (web) | **real bug** | working memory recorded commands only after the model chunk had loaded | the engine module loads for memory without the model |
| 9 | many, at random (web) | load | every page trained the NAHM model at idle, starving the CPU | not warmed under webdriver; trained on first need |
| — | (found while probing) | **real bug (safety)** | a vague sentence ("do the usual thing") was read as *reject meeting* | model guesses of remove/reject/close/clear/reset/undo always go to the suggestions |
| 10 | suggestions: tap a simple phrase (phone, iPhone) | **real bug** | `holo-in` (`animation-fill-mode: both`) left `transform: none`, replacing the bar's `translateX(-50%)`: the bar was off-centre on every screen and half off-screen on phones | the animations use the composable `translate` / `scale`; the bar is centred with margins |
| 11 | tour: Next (phone, iPhone) | **real bug** | the tour card could be placed off-screen | on narrow screens the card sits across the bottom; off-screen targets get no spotlight |
| 12 | LifePass and lock (web, iPhone, iPad) | test | after the reload the lock screen covers the launch screen, so a "PUNCH IT" click retried until the timeout; Chromium also opened a real passkey prompt with no authenticator | no click behind the lock; the passkey is unchecked in the test (the passkey path is unit-tested) |
| — | (copy) | wording | "The passphrase hold the key" | "holds" |

Seven real bugs were found by the new tests and fixed: 6, 7, 8, the safety rule, 10, 11 and the copy.

## What the new tests cover

`e2e/features.spec.js` has 15 tests, run on web, Android phone, iPhone and iPad:

1. Minimal app: core only, packs added by voice, menu or by opening an app; the packs dialog.
2. Choosing packs on the launch screen.
3. A spoken meeting with IST:
   - the review card shows the exact UTC instant;
   - approve by voice, edit and save, discard;
   - typed meetings book at once.
4. Voice to action: one sentence becomes a meeting, a task and a note, logged; "undo that" takes the batch back.
5. Notes, sticky notes, a 2-second timer and "what time is it" by voice.
6. Hand signs:
   - three fingers, little finger, horns and peace open their apps;
   - thumbs up approves a pending meeting;
   - a swipe moves focus; a clap switches action mode.
7. Owner only:
   - register hand and voice;
   - another voice and a far voice are refused;
   - a stranger's hand is ignored; the owner's works.
8. Learn: lessons, the gesture guide, the tour.
9. Mind gym: a memory round with confidence and calibration; a calm round with a before/after feeling.
10. Themes: black hole, aurora, nebula, deep field, cosmic web; two starfield canvases.
11. Virtual lattice: values arrive and are checked against plain adding.
12. LifePass and the lock:
    - QR and `#lp=` link;
    - the seal leaves only ciphertext;
    - commands are refused while locked;
    - a wrong passphrase errors;
    - after a reload, the passphrase restores the note.
13. Holo companion: summoned, follows the focused window, stays, hides.
14. Not sure what you meant:
    - 3 readings, picked by tap and by voice;
    - "try n of 3";
    - simple phrases with their sounds after the 4th miss.
15. Working memory: "make it 4 pm" moves the meeting just set.

## Optimization log

| Change | Complexity | Measured |
|---|---|---|
| Office writers behind a dynamic import | — | main bundle 520.75 → 491.07 kB (gzip 173.24 → 164.09) at the time; the exporters chunk (30.54 kB) loads on first export |
| Twin runner, companion and lock screen lazy; packs that are off are never downloaded | — | twin 5.14 kB, lock 4.59 kB, companion 3.74 kB load only when used |
| NAHM as a lazy chunk, consulted only when the exact rules read no command | O(a·H + H·C) per sentence | 32.10 kB (gzip 11.10); about 27 µs per prediction, 0.07–0.12 ms per decision |
| Voice pitch on a 4× downsampled buffer | ~1.2 M → ~77 k multiply-adds per frame | ≈ 16× less work at 25 Hz |
| Two-canvas starfield: still layers painted once per resize | per frame O(N stars) only | at 30 fps; paused while busy or hidden |
| Hand signs: one latch per sign; only the current pose's can fire | O(1) per frame | — |
| Swipe ring buffer; clap detector | O(k) / O(1) | — |
| Owner gates: running sums | O(21) per hand, O(F) per voice frame, O(1) memory | — |
| Lock / minimise: `Set` instead of `includes` | O(n·m) → O(n+m) | N = 5,000: 103–106 ms → 1.1–1.2 ms |
| Board tile hit test: one pass | O(n log n) → O(n) | N = 5,000: 116–135 → 30–41 µs |
| Meetings: binary insert into the sorted list | O(n log n) → O(log n) + O(n) copy | N = 5,000: 596–677 → 193–230 µs |
| Owner import made static (it was already in the main chunk) | — | the build warning is gone |
| Animations on `translate`/`scale` instead of `transform` | — | fixes the off-centre bar; still GPU-composited (opacity + transform-class properties) |

**Final main bundle:** 498.45 kB (gzip 166.69 kB), smaller than at the start of the round with more features. Reproduce the micro-benchmarks with `node scripts/bench-hotpaths.mjs`. All benchmarks are in [benchmarks.md](benchmarks.md).

## Documents produced

| Document | Content |
|---|---|
| [purpose.md](purpose.md) | why the product, each pack, app and feature exists, and its context |
| [architecture.md](architecture.md) | 21 Mermaid diagrams: system context, components, packs, 4 class diagrams, 7 sequence diagrams, state machines, deployment, data flow |
| [design-hld.md](design-hld.md) / [design-lld.md](design-lld.md) | high-level and low-level design |
| [NAHM-NAHAI.md](NAHM-NAHAI.md) | the context engine, the suggestion flow, scientific grounding, measured results |
| [securityfeature.md](securityfeature.md) | the fractal key tree, the vault, LifePass, the lock, owner-only input, honest limits |
| [benchmarks.md](benchmarks.md) | every benchmark and the breakthroughs |
| [testing.md](testing.md) | entries 47–50 for this round |

## Not covered

- **Live hardware checks:** a real camera and microphone on real devices (owner-only voice, the near-field gate, hand enrolment). The automated tests use synthetic hands and voices.
- **Real passkeys:** they need an authenticator. The e2e uses a passphrase only, and the passkey path is unit-tested.
- **Native app builds:** they are only built in CI (`mobile.yml`); no automated test runs inside them.
- **Performance suite:** it was not rerun this round. The frame rates in benchmarks.md are from the 2026-12-22 performance run.

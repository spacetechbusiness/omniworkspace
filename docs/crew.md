# Who is at the helm (crew)

One person uses Omni Workspace by default. Their voice and their hands are obeyed. Closeness (only when they're near the device) is a choice in the Crew panel, off by default since 2026-12-30: the earlier default of "near" turned away people sitting back from the screen, and before PUNCH IT nothing is filtered at all. Others join when that person allows it: in crew mode, everyone named in the crew is obeyed. How to use it is in [features.md → Who is at the helm](features.md#who-is-at-the-helm-crew).

**This is a filter, not a lock.** It tells the person at the helm apart from someone across the room, a second person reaching past, or a TV. A webcam and a laptop microphone can't stop someone set on imitating you, so don't rely on it to keep anything secret.

## How "near" is measured

Browsers have no proximity sensor (the Proximity Sensor API never shipped in Chrome or Safari), so closeness comes from the camera and the microphone.

| | Measure | Close | Near | Anywhere (default) |
|---|---|---|---|---|
| Hands | The palm's width (index knuckle to little-finger knuckle) as a share of the camera's width. A 7 cm palm fills about 10% at 60 cm and 4% at 1.5 m. | ≥ 8% (about an arm's length) | ≥ 5.5% (about a metre) | any |
| Voice | How far the voice stands above the room's noise. The noise floor follows quiet moments down at once and creeps up 0.6 dB a second, so someone talking without a pause never becomes the floor. | ≥ 18 dB | ≥ 12 dB | any |

## How "the same person" is measured

| Print | What it is | When it's measured |
|---|---|---|
| Hand | 6 palm ratios (wrist to index, little and middle knuckles; knuckle to knuckle), plus 5 finger lengths against the palm width when the hand is open. Scale-free: distance to the camera doesn't change it. | Taught over about 30 frames (12 of them open). In use, each hand in view is measured over its first 4 frames, then keeps its verdict while it stays in view. |
| Voice | The median pitch (log), the spectral centroid, and the share of energy in six bands (100-300, 300-700, 700-1500, 1500-3000, 3000-5000, 5000-8000 Hz), over the voiced frames only. | Taught from a 3.5 s sentence ("Omni, this is {name}, at the helm."). In use, from the last 5 s of listening when a phrase is heard. |

Each print keeps a mean and a spread for each number (Welford's method). A reading is compared by its root-mean-square z-score, with the spread never taken below 4% of the mean (so a very steady teaching session doesn't make every later reading look foreign). Match levels: strict 2.2, medium 3.2, loose 4.5.

## The rule

| Mode | Who may act |
|---|---|
| Solo | The person at the helm. A hand or voice they haven't taught yet goes by closeness alone. At most two hands act (one person's), the nearest first. |
| Crew | Everyone named in the crew; also people the app doesn't know, if "let in people the app does not know" is on. Hands: the two nearest allowed hands act. |

Only words can change the mode or the crew; hands never can. In solo mode, that means only the person at the helm can let others in.

The level meter (a second microphone stream) opens only while a closeness is chosen or a voice print is taught, so speech recognition otherwise keeps the microphone to itself. When the app can't tell (no second microphone stream, less than a second of listening, too little voiced sound), it lets the words through: this is a comfort filter and must never lock the person out.

## Limits

- **iPhone, iPad and the phone apps:** their speech recognizers stop when a second microphone stream opens, so the voice check is off there (hands are still checked).
- **Light and pose:** a hand print from a webcam varies with tilt and lighting. Teach the hand in the light you use, and use "loose" if your own hand is refused.
- **Colds and rooms:** a voice print changes with a cold, a whisper or an echoing room. Teach it again in another sentence to widen it.
- **Hands at the edge:** a hand partly out of view measures badly; it's judged once it has been in view for 4 frames.

## Privacy

Names, settings and prints are kept in this browser's localStorage (`omni.crew.v1`) only. The prints are a few averages, not pictures or recordings, and the audio frames they're made from are dropped as they go. None of this is written to the saved workspace, .omniws files, cloud saves or share links, and none of it is sent anywhere. "Forget everyone on this device" removes it all.

## Code

| Part | File |
|---|---|
| Prints, closeness, the rule, the hands gate | [packages/hands-voice/src/persona.js](../packages/hands-voice/src/persona.js) |
| The microphone meter | [apps/web/src/input/voicemeter.js](../apps/web/src/input/voicemeter.js) |
| The voice gate | [apps/web/src/input/crewgate.js](../apps/web/src/input/crewgate.js) |
| Storage on this device | [apps/web/src/lib/crew.js](../apps/web/src/lib/crew.js) |
| The question and the Crew panel | [apps/web/src/shell/CrewDialog.jsx](../apps/web/src/shell/CrewDialog.jsx) |
| Tests | [packages/hands-voice/test/persona.test.js](../packages/hands-voice/test/persona.test.js), [e2e/crew.spec.js](../e2e/crew.spec.js) |

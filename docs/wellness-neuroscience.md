# Wellness, neuroscience and healthy interaction: the research behind Omni Workspace

Omni Workspace is driven by hands, voice and touch. Working with raised hands and a camera for long periods puts real demands on the body. This page lists the human-health, neuroscience and motor-learning ideas that shaped the app, where each one lives in the code, and what the research does and does not support.

None of this appears in the app as a "wellness" feature. There is no health screen, score or streak. The ideas are built into ordinary parts of the interface: the launch ring, the app orb, the hand cursor, the lattice box key and the hand sensitivity setting.

## Contents

1. [Purpose and principles](#1-purpose-and-principles)
2. [Mechanisms](#2-mechanisms)
   - [2.1 Arm fatigue: Consumed Endurance and a drifting input zone](#21-arm-fatigue-consumed-endurance-and-a-drifting-input-zone)
   - [2.2 Speed and accuracy: big targets and a self-calibrating dwell](#22-speed-and-accuracy-big-targets-and-a-self-calibrating-dwell)
   - [2.3 A pause before destructive actions](#23-a-pause-before-destructive-actions)
   - [2.4 Steadier pointing for unsteady hands](#24-steadier-pointing-for-unsteady-hands)
   - [2.5 Hand sensitivity levels](#25-hand-sensitivity-levels)
   - [2.6 Slow-paced rhythm on the launch ring](#26-slow-paced-rhythm-on-the-launch-ring)
   - [2.7 Micro-break cue on the app orb](#27-micro-break-cue-on-the-app-orb)
   - [2.8 Calm background while you work](#28-calm-background-while-you-work)
   - [2.9 Finger snap: an action without raising the arm](#29-finger-snap-an-action-without-raising-the-arm)
3. ["Brain exercise": motor-cognitive interaction](#3-brain-exercise-motor-cognitive-interaction)
4. [What was deliberately left out](#4-what-was-deliberately-left-out)
5. [Safety and limits](#5-safety-and-limits)
6. [References](#6-references)

## 1. Purpose and principles

The aim is simple: the app should be comfortable, accurate and inclusive to use with the hands for a long session. Four rules apply to every mechanism below.

- **Invisible by design.** The mechanisms tune the interface quietly. They do not interrupt, instruct, nag or reward. A person who never reads this page still gets the benefit, and a person who ignores the cues loses nothing.
- **No diagnosis.** The app estimates things such as arm load and hand jitter only to adjust the interface. These numbers are rough proxies from a webcam. They are not measurements of fatigue, tremor, breathing or heart activity, and the app never presents them as such.
- **No data leaves the device.** All of these calculations run in the browser. Hand landmarks, hand range, jitter and timing are never sent to the API, never written into cloud saves or `.omniws` files, and never shown as a report. See [Safety and limits](#5-safety-and-limits) for the details.
- **No health claims.** The research below informed design choices. The app has not been tested as a health intervention. Nothing here claims that using it improves health, mood, memory or cognition.

## 2. Mechanisms

Each section covers what the app does, the research behind it, what the evidence does and does not support, and how a person experiences it.

### 2.1 Arm fatigue: Consumed Endurance and a drifting input zone

**What the app does.** [ergonomics.js](../packages/hands-voice/src/ergonomics.js) contains a `ComfortModel` that runs under the hand engine in [gestures.js](../packages/hands-voice/src/gestures.js).

- It estimates shoulder load from how high the working hand is in the camera image (`shoulderLoad`): about 10% of maximum with the hand low, rising to about 50% with the hand at the top of the frame.
- It converts that load to an endurance time with a Rohmert-type curve (`enduranceTime`). Below 15% of maximum the load is treated as sustainable. Above it, endurance time falls steeply as load rises.
- It adds up "consumed endurance" over time: the share of the available endurance used so far. The total recovers slowly while the arm is low, and faster while the hands are out of view.
- As consumed endurance builds, the input zone (the part of the camera image that maps onto the whole screen) drifts down by up to 14% and shrinks by up to 12%. The same reach on screen then needs a lower, smaller arm movement. When the person rests, the zone returns.

The hand rail in [HandRail.jsx](../apps/web/src/shell/HandRail.jsx) is also placed at mid height, so the arm can stay low.

**The research.** Hincapié-Ramos et al. (2014) proposed Consumed Endurance as a metric for the "gorilla arm" effect: the fatigue that comes from holding the arm up for mid-air input. It is derived from a biomechanical model of the arm and is computed from a camera-based skeleton tracker. The authors reported that it correlated with people's own ratings of exertion. Rohmert (1960) studied static work and described how long a muscle contraction can be held as a function of the fraction of maximum force. That work is the origin of the idea that low static loads can be held for a long time while higher loads exhaust quickly.

**What the evidence supports.** Raising the arm for mid-air input is tiring, and the strain grows with arm elevation and time. Lowering the hand and reducing reach is a reasonable way to reduce that strain.

**What it does not support.** The app's model is much cruder than the published one. It uses only the height of the hand in a 2D image, not arm angles, arm mass or torque, and it has not been validated against ratings of exertion. The 15% threshold is a simplification. It should not be read as a guarantee that lower loads are free of fatigue over long periods. The model does not measure fatigue in the person; it only shapes the input zone.

**How it feels.** Over a long session, the person finds they can reach the top of the screen with a slightly lower hand. Nothing announces the change.

### 2.2 Speed and accuracy: big targets and a self-calibrating dwell

**What the app does.** In "air touch", a person rests the hand cursor on a control to press it (a dwell), or pinches. [ergonomics.js](../packages/hands-voice/src/ergonomics.js) adapts the dwell time to each person:

- A hand press that is undone within 2.5 seconds is counted as a slip. Each slip adds 80 ms to the dwell, up to a maximum.
- Every five clean presses in a row take 30 ms off the dwell, down to a minimum.
- Undo by thumbs-down is reported back to the model from [HandsController.jsx](../apps/web/src/input/HandsController.jsx).

The hand rail uses large, well-spaced targets ([HandRail.jsx](../apps/web/src/shell/HandRail.jsx)).

**The research.** Fitts (1954) showed that the time needed to point at a target grows with its distance and shrinks with its width, so there is a trade-off between speed and accuracy. This is one of the most replicated findings in human movement and in interface design.

**What the evidence supports.** Larger targets and shorter distances make pointing faster and more accurate. Different people, and the same person at different times, sit at different points on the speed-accuracy trade-off.

**What it does not support.** Fitts' law describes pointing time; it does not prescribe a dwell rule. Using quick undos as a signal of slips is a design choice made for this app. It has been tested in unit tests (see [testing.md](testing.md)), not in a user study.

**How it feels.** People who make slips get a little more time before a press fires. People with steady, accurate presses find the app gets slightly quicker. There is no setting to find and no message.

### 2.3 A pause before destructive actions

**What the app does.** Controls that close or lock things (marked `.danger` or `data-deliberate`, for example the window close button and the lattice box lock) need a dwell about 1.6 times longer than navigation controls (`holdFor` in [ergonomics.js](../packages/hands-voice/src/ergonomics.js); targets are tagged in [HandsController.jsx](../apps/web/src/input/HandsController.jsx)).

**The research.** Flavell (1979) introduced metacognition: people's knowledge about, and monitoring of, their own thinking. Cognitive monitoring includes noticing that an action may be a mistake before completing it.

**What the evidence supports.** Monitoring one's own actions is a real and widely studied part of cognition.

**What it does not support.** Flavell did not study interfaces, and his paper does not say that a longer hold prevents errors. The longer hold is a design interpretation: a brief moment in which a person can notice and move away. It has not been tested for its effect on errors in this app.

**How it feels.** Destructive controls simply take a little longer to fire. Moving the hand away cancels them.

### 2.4 Steadier pointing for unsteady hands

**What the app does.**

- The cursor is smoothed with a 1-euro filter (`OneEuroFilter` in [gestures.js](../packages/hands-voice/src/gestures.js)).
- The `ComfortModel` measures resting jitter: small frame-to-frame movement while no gesture is in progress. As jitter rises, target tolerance grows by up to 22 px and the filter's resting cut-off falls, so the cursor is smoother ([ergonomics.js](../packages/hands-voice/src/ergonomics.js)).
- The `MotionCursor` in [gestures.js](../packages/hands-voice/src/gestures.js) fits a short line to the last few positions. It uses the fit's slope as hand speed and the spread around the fit as jitter. A dead band, widened by the measured jitter, holds the cursor still while the hand rests. Dwell only runs while the hand is still, so passing over a control never presses it.
- A pinch is anchored where the cursor was just before the fingers closed, so the small drag caused by closing the fingers does not move the target.

**The research.** Casiez, Roussel and Vogel (2012) described the 1-euro filter, a low-pass filter whose cut-off rises with speed. At low speed it removes jitter; at high speed it reduces lag. It was designed for noisy input in interactive systems.

**What the evidence supports.** Speed-adaptive filtering is an effective, simple way to reduce jitter without making fast movement feel sluggish.

**What it does not support.** The filter was not designed or evaluated for clinical tremor. The app's "jitter" also includes camera and tracking noise, so it is not a tremor measurement. The app does not detect, grade or monitor tremor or any condition.

**How it feels.** A person with less steady hands finds targets a little easier to hit and the cursor a little calmer, without having to ask for it.

### 2.5 Hand sensitivity levels

**What the app does.** The hand sensitivity switch (Low, Medium, High) is visible on the launch screen and in the app menu ([InputSwitches.jsx](../apps/web/src/shell/InputSwitches.jsx)). The levels are defined in `SENSITIVITY` in [gestures.js](../packages/hands-voice/src/gestures.js). Low is the steadiest:

- long, still holds (about 1.1 s to start, adapting between 0.9 and 1.6 s);
- a stricter pinch that must hold for more frames;
- a longer pause after any press, so one intent gives one press;
- heavier smoothing and a wider dead band;
- no push-to-press, so a forward movement of the hand never clicks.

The `ComfortModel` keeps what it has learnt about fatigue and jitter when the level changes.

**The research.** This builds on the work in sections 2.2 and 2.4. No separate study is cited for the levels themselves.

**What the evidence supports, and what it does not.** Slower, more forgiving input settings are a common accessibility practice. They may help people who tire easily or whose hands are unsteady. The specific values were chosen and tested in this project; they have not been evaluated with people who have tremor or fatigue-related conditions.

**How it feels.** The switch is labelled as sensitivity, not as a health setting. Its hint for Low reads "steadiest: long, still holds; pushing never clicks".

### 2.6 Slow-paced rhythm on the launch ring

**What the app does.** On the launch screen ([Launch.jsx](../apps/web/src/shell/Launch.jsx)), a ring grows and shrinks on a 10-second cycle: about 4 seconds growing and 6 seconds shrinking, which is 6 cycles per minute. The timing comes from `BreathPacer` in [wellbeing.js](../packages/hands-voice/src/wellbeing.js), which uses a smooth cosine curve with a longer second half.

With the camera on, the ring doubles as hand calibration. The hint says "open your hand as the ring grows, close it as it shrinks". A second, dashed ring follows the person's actual hand openness (`handOpenness` in [wellbeing.js](../packages/hands-voice/src/wellbeing.js)). After enough frames with a wide enough range, the app stores the person's open and closed range on this device.

The library can also report how closely the hand followed the ring (`adherence`). The launch screen does not compute a score from it or show one.

**The research.** Lehrer and Gevirtz (2014) reviewed heart rate variability biofeedback. In that method, people breathe at their "resonance frequency", typically near 6 breaths per minute, while watching their heart rate. Breathing at this rate produces large swings in heart rate, and the authors discuss proposed mechanisms, including effects on the baroreflex. Zaccaro et al. (2018) systematically reviewed the psychological and physiological correlates of slow breathing (under 10 breaths per minute). The studies they included reported associations with increased heart rate variability, changes in brain activity, and feelings of relaxation and comfort.

**What the evidence supports.** Slow, paced breathing near 6 breaths per minute is associated with increased heart rate variability and with self-reported relaxation in several studies. Zaccaro et al. noted that the number of studies was small and that methods varied.

**What it does not support.**

- The app does not ask anyone to breathe, and it does not measure breathing or the heart. It is not biofeedback.
- The ring is shown for a short time, at launch. Most studies used longer, guided sessions.
- A person following the ring with their hand may or may not match their breathing to it. Any effect is unknown and has not been tested.

**How it feels.** The person sees a slow, calm ring and moves their hand with it to calibrate. A person who wants to can breathe with it; nothing tells them to.

### 2.7 Micro-break cue on the app orb

**What the app does.** The app orb in the corner ([Orb.jsx](../apps/web/src/shell/Orb.jsx), styles in `styles.css`) glows on the same slow 10-second rhythm: 4 seconds brighter, 6 seconds dimmer. The orb checks `breakDue` from [wellbeing.js](../packages/hands-voice/src/wellbeing.js) every 30 seconds. After at least 50 minutes of work since the last break, the orb's glow changes to a warmer accent colour and slows to a 12-second cycle. A return after more than five minutes without pointer or keyboard input counts as a break, and the orb goes back to normal.

**The research.** Albulescu et al. (2022) carried out a systematic review and meta-analysis of micro-breaks (short breaks of up to 10 minutes) during work. They found that micro-breaks were associated with higher vigour and lower fatigue. The effect on performance was smaller and less consistent, and it depended on the kind of task and the length of the break.

**What the evidence supports.** Short breaks may help people feel less tired and more energetic.

**What it does not support.** The review did not test a glowing orb, and it does not set a correct interval. The 50-minute interval is a design choice. The cue is deliberately subtle, so many people will not notice it, and the app does not check whether anyone takes a break. The app does not claim that the cue improves performance or health.

**How it feels.** After a long stretch, the orb looks a little warmer and slower. There is no popup, timer, sound or message.

### 2.8 Calm background while you work

**What the app does.** [busy.js](../apps/web/src/lib/busy.js) marks the app as busy while a person pans, scrolls, drags, touches or types. While busy, and for 1.2 seconds afterwards, the starfield in [Starfield.jsx](../apps/web/src/shell/Starfield.jsx) stops drifting and the orb's animation pauses. People who have asked their system for reduced motion get a still starfield, and CSS animations are cut short (`prefers-reduced-motion` in `styles.css`).

**The research.** No specific study is cited for this. It follows the general principle that decorative motion competes for attention, and it also keeps the board smooth on phones and tablets (see [testing.md](testing.md), item 29).

**What the evidence supports, and what it does not.** Respecting the reduced-motion setting is standard accessibility practice, and it matters for people who are sensitive to on-screen motion. The app does not claim a measured effect on attention or visual load.

**How it feels.** The background moves when the person is not working and holds still when they are.

### 2.9 Finger snap: an action without raising the arm

**What the app does.** When the option is turned on (it is off by default), a finger snap opens or folds the app orb ([SnapController.jsx](../apps/web/src/input/SnapController.jsx), detector in [snap.js](../packages/hands-voice/src/snap.js)). The detector looks for a sudden, bright click that dies away within about 120 ms, and ignores speech, low thumps and steady noise. The audio is analysed in the page and is not recorded or sent anywhere.

**The research.** No study is cited for this. It gives one more way to act that does not need the arm raised in front of the camera, alongside voice and the mouse.

**How it feels.** A snap of the fingers opens the apps. The hand can stay where it is.

## 3. "Brain exercise": motor-cognitive interaction

Some interactions in the app ask the hands and the mind to work together. They are designed to be engaging and are informed by research on motor learning and gesture. **They are not cognitive training, and the app does not claim that they improve memory, attention, intelligence or brain health.**

### Finger-to-thumb opposition sequence

**What the app does.** A lattice box can be locked with a finger key ([LatticeApp.jsx](../apps/web/src/apps/LatticeApp.jsx)). The owner picks an order of four fingers (by default index, middle, ring, pinky). To unlock, the person touches the thumb to each fingertip in that order in front of the camera. `OppositionSequence` in [wellbeing.js](../packages/hands-voice/src/wellbeing.js) detects each touch, requires the thumb to move away before the next touch counts, and resets on a wrong finger. The same key can be tapped on four on-screen buttons, so the camera is never required.

**The research.** Karni et al. (1995) trained adults on a finger-to-thumb opposition sequence in a short session each day over several weeks. Performance on the trained sequence improved, and functional MRI showed an enlarged area of activation in the primary motor cortex for the trained sequence compared with an untrained one. The gains were largely specific to the trained sequence.

**What the evidence supports.** Practising a motor sequence improves performance on that sequence, and this learning is associated with changes in motor cortex activity.

**What it does not support.** Unlocking a box now and then is far less practice than in the study. Because the learning in Karni et al. was specific to the trained sequence, the study gives no reason to expect general cognitive benefits. The app records no timing or accuracy data for the sequence.

### Two-hand stretch (bimanual coordination)

**What the app does.** Pinching with both hands and moving them apart or together zooms the board, anchored at the point between the hands (`twoHandAnchor` and `twoHandTransform` in [gestures.js](../packages/hands-voice/src/gestures.js)). The engine treats both hands as equal and follows whichever hand is working.

**The research and its limits.** No specific study is cited for this. Two-handed coordination is a natural way to control scale, and it lets either hand do the work. The app makes no claim about benefits of bimanual movement.

### Gesture plus speech

**What the app does.** The app splits the work: "hands move space, voice gives meaning". Hands aim, grab, pan, zoom and draw ([gestures.js](../packages/hands-voice/src/gestures.js)); speech schedules, writes, asks and exports ([VoiceController.jsx](../apps/web/src/input/VoiceController.jsx), [commands.js](../packages/hands-voice/src/commands.js)).

**The research.** Goldin-Meadow et al. (2001) asked children and adults to explain maths problems while holding a list of items in memory. People remembered more items when they gestured during their explanations than when they did not. The authors concluded that gesturing can lighten the cognitive load of speaking.

**What the evidence supports.** Spontaneous gestures that accompany speech appear to reduce the mental effort of explaining, at least in tasks like the one studied.

**What it does not support.** Those gestures were natural, spontaneous co-speech gestures. Gestures used as commands for software are different, and the study does not show that controlling an app with hands and voice reduces cognitive load. The split between hands and voice in this app is a design choice inspired by this line of research, not a tested benefit.

## 4. What was deliberately left out

Two sources were considered and not used.

- **Brain Gym.** Brain Gym is a commercial programme of movement exercises that is claimed to improve learning and brain function. Its claims are not supported by controlled research evidence, so the project does not rely on it and nothing in the app is based on it.
- **Inder et al. (2016).** This work was considered during design and judged not applicable to the interactions in this app. It is not used as support for any feature. This page does not describe or assess its findings.

## 5. Safety and limits

- **Not a medical device.** Omni Workspace is a productivity app. It does not diagnose, treat, monitor or prevent any condition. Its estimates of arm load and hand jitter exist only to tune the interface.
- **Listen to your body.** If mid-air gestures cause pain, numbness, tingling or discomfort, stop and use the mouse, touch, keyboard (Ctrl/Cmd+K) or voice instead. Every hand action has another way to do it.
- **Seek professional advice.** People with pain, injury, tremor, a neurological condition, a breathing or heart condition, or any other health concern should seek advice from a qualified health professional before relying on any movement or breathing practice. The launch ring is not a breathing exercise and is not a substitute for guided care.
- **Camera stays on the device.** Hand tracking runs in the browser with MediaPipe ([HandsController.jsx](../apps/web/src/input/HandsController.jsx)). Video frames are processed on the device and never leave it; the app works only with hand landmarks (21 points per hand). The tracking model files are downloaded from public content delivery networks when hands are switched on; no images are sent. The camera is used only while hands (or the twin camera) are switched on.
- **What is stored.** The hand sensitivity level and the open and closed hand range from calibration are stored in this browser's local storage. They are not included in cloud saves or `.omniws` files (`workspaceDoc` in `apps/web/src/state/store.jsx` keeps only the theme and API address from the settings). No arm load, jitter, timing or adherence values are stored. A lattice box's chosen finger order is saved with the box, like its other settings.
- **Microphone.** Finger-snap detection analyses audio in the page and does not record or send it. Voice commands use the browser's built-in speech recognition. Depending on the browser, speech audio may be processed by the browser maker's online service; the app receives only the recognised text. The microphone is used only while voice or snaps are switched on.

## 6. References

Albulescu, P., Macsinga, I., Rusu, A., Sulea, C., Bodnaru, A., & Tulbure, B. T. (2022). "Give me a break!" A systematic review and meta-analysis on the efficacy of micro-breaks for increasing well-being and performance. *PLOS ONE, 17*(8), e0272460. https://doi.org/10.1371/journal.pone.0272460

Casiez, G., Roussel, N., & Vogel, D. (2012). 1 € filter: A simple speed-based low-pass filter for noisy input in interactive systems. In *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI '12)* (pp. 2527–2530). ACM. https://doi.org/10.1145/2207676.2208639

Fitts, P. M. (1954). The information capacity of the human motor system in controlling the amplitude of movement. *Journal of Experimental Psychology, 47*(6), 381–391. https://doi.org/10.1037/h0055392

Flavell, J. H. (1979). Metacognition and cognitive monitoring: A new area of cognitive-developmental inquiry. *American Psychologist, 34*(10), 906–911. https://doi.org/10.1037/0003-066X.34.10.906

Goldin-Meadow, S., Nusbaum, H., Kelly, S. D., & Wagner, S. (2001). Explaining math: Gesturing lightens the load. *Psychological Science, 12*(6), 516–522. https://doi.org/10.1111/1467-9280.00395

Hincapié-Ramos, J. D., Guo, X., Moghadasian, P., & Irani, P. (2014). Consumed Endurance: A metric to quantify arm fatigue of mid-air interactions. In *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI '14)* (pp. 1063–1072). ACM. https://doi.org/10.1145/2556288.2557130

Karni, A., Meyer, G., Jezzard, P., Adams, M. M., Turner, R., & Ungerleider, L. G. (1995). Functional MRI evidence for adult motor cortex plasticity during motor skill learning. *Nature, 377*(6545), 155–158. https://doi.org/10.1038/377155a0

Lehrer, P. M., & Gevirtz, R. (2014). Heart rate variability biofeedback: How and why does it work? *Frontiers in Psychology, 5*, 756. https://doi.org/10.3389/fpsyg.2014.00756

Rohmert, W. (1960). Ermittlung von Erholungspausen für statische Arbeit des Menschen [Determining rest pauses for static work in humans]. *Internationale Zeitschrift für angewandte Physiologie einschließlich Arbeitsphysiologie, 18*(2), 123–164. https://doi.org/10.1007/BF00698869

Zaccaro, A., Piarulli, A., Laurino, M., Garbella, E., Menicucci, D., Neri, B., & Gemignani, A. (2018). How breath-control can change your life: A systematic review on psycho-physiological correlates of slow breathing. *Frontiers in Human Neuroscience, 12*, 353. https://doi.org/10.3389/fnhum.2018.00353

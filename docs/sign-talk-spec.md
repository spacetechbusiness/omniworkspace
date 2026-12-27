# Specification: AI hand gestures as communication ("Sign talk")

| | |
|---|---|
| Status | Implemented, version 1 |
| Feature | Sign talk window (`signtalk`), in the AI pack |
| Code | [apps/web/src/signtalk/signtalk.js](../apps/web/src/signtalk/signtalk.js) (rules, pure), [SignTalkApp.jsx](../apps/web/src/packs/omni_ai_pack/SignTalkApp.jsx) (window), [gestures.js](../packages/hands-voice/src/gestures.js) (signs) |
| How to use | [sign-talk.md](sign-talk.md) |
| Tests | `apps/web/test/signtalk-voicemode.test.js`, `packages/hands-voice/test/actions.test.js`, `e2e/omnistack.spec.js` |

## 1. Purpose

Sign talk lets a person communicate and work in Omni Workspace with no voice and no keyboard, only hand signs in front of the camera. It covers three needs:

1. **Signs to text messages.** A short sequence of signs becomes one natural sentence. That sentence can be read aloud, put on the board, or sent on.
2. **Signs to actions.** The same signs **create, read, update, remove and delete** things in the app, and **cancel** or **confirm** them.
3. **A bridge between the two.** A signed message can be run as a command, so signs reach every command the app has.

Who it is for:
- people who can't or don't want to speak, such as in a quiet room, during a call, or because of a speech impairment;
- people who can't use a keyboard;
- anyone who wants quick silent control.

**What it is not.** It is not a sign language: not ASL, BSL, ISL or any other. It uses a small set of hand shapes the camera can tell apart reliably. Each shape has one word and one operation. A real sign-language recognizer is listed as future work (section 11).

## 2. Terms

| Term | Meaning |
|---|---|
| **Sign** | A hand shape held still for about 0.4 s (12 camera frames), not pinching. |
| **Motion** | A whole-hand movement: a swipe (open hand, fast, one direction) or a clap (two open hands meeting). |
| **Draft** | The words signed so far, waiting to be sent. |
| **Message** | A sent draft, made into a sentence. |
| **Target** | The window an operation acts on: the focused window, or the last one focused before Sign talk. |
| **Pending** | A delete waiting for a thumbs up. |
| **Gloss** | The plain words of the signs, in order, for example `hello · wait · call me`. |

## 3. Recognition (input layer)

Signs come from the existing `HandEngine` in `packages/hands-voice` (MediaPipe hand landmarks, 21 points per hand). Nothing in this layer is learned or sent anywhere. It is geometry on landmarks, computed in the browser.

| Item | Rule | Source |
|---|---|---|
| Finger extended | tip is farther from the wrist than its middle joint × 1.15 | `fingerStates` |
| Thumb direction | thumb tip above or below its knuckle by more than 0.45 hand spans | `thumbDirection` |
| Pose debounce | a new pose must be seen for `poseFrames` frames (sensitivity: low 5, medium 4, high 3) | `PoseTracker` |
| Sign fires | the pose has been held `signFrames` = 12 frames, once per hold | `PoseLatch` |
| Swipe | an open hand travels ≥ 0.24 of the frame within 280 ms, mostly in one direction; 700 ms cool-down | `SwipeDetector` |
| Clap | two open hands go from ≥ 0.3 apart to ≤ 0.1 within 500 ms; 900 ms cool-down | `ClapDetector` |
| Open-hand guard | in Sign talk, an open hand counts only if no swipe follows within 900 ms (a swipe starts from an open hand) | `SignTalkApp` |
| Repeat guard | the same word twice in a row is kept once (a long hold can fire again after a wobble) | `step()` |

Version 1 added two held signs to `SIGNS`: **fist** and **open hand**. Outside Sign talk they do nothing, and they are not logged.

## 4. The sign set

Each sign has one **word** (message mode) and one **operation** (action mode).

| Sign | Shape | Word | Operation |
|---|---|---|---|
| ✋ open | all four fingers out | hello | **stop**: forget what is waiting |
| 👍 thumbs up | fist, thumb up | yes | **confirm** what is waiting |
| 👎 thumbs down | fist, thumb down | no | **cancel** what is waiting, else **undo** |
| ✊ fist | all fingers curled | wait | **delete** (asks for 👍 first) |
| ✌ two fingers | index + middle | thank you | **create** |
| 🖖 three fingers | index + middle + ring | help | **update** |
| 🤘 horns | index + little finger | great | **read** |
| ☝︎ little finger | little finger only | sorry | **remove** (fold away, can be undone) |
| 🤙 call | thumb + little finger | call me | **listen** once (microphone) |

| Motion | Message mode | Action mode |
|---|---|---|
| swipe up | send the draft | run the draft as a command |
| swipe left | take the last word back | previous window (target) |
| swipe right | read the last message aloud | next window (target) |
| swipe down | clear the draft | clear the draft |
| clap | switch to action mode | switch to message mode |

Every sign and motion can also be tapped on the on-screen pad. That gives the same result as the camera, and works for anyone without one.

## 5. Behaviour: the state machine

State: `{mode: 'message' | 'action', draft: string[], pending: {op, target, at} | null, messages: []}`.

`step(state, signOrMotion, {target, now}) → {state, effect}` is pure. The window carries out the effect.

```
            clap                          clap
 ┌──────────────────────┐  ───────►  ┌──────────────────────┐
 │       MESSAGE        │            │        ACTION        │
 │ sign   → draft += w  │  ◄───────  │ sign → op on target  │
 │ ↑      → send        │            │ ✊   → pending delete│
 │ ←      → draft.pop   │            │ 👍   → do pending    │
 │ →      → speak last  │            │ 👎   → cancel / undo │
 │ ↓      → clear       │            │ ↑    → run as command│
 └──────────────────────┘            └──────────────────────┘
```

Rules:
1. The draft survives a mode switch, so you can sign words and then clap. In action mode, 🖖 writes them into the target and ↑ runs them as a command.
2. The draft holds at most 24 words.
3. `pending` expires after **8 s**. A late 👍 does nothing.
4. A clap clears `pending`.
5. An operation with no target asks you to focus one first. It never guesses.
6. Delete needs **two** signs (✊ then 👍) within 8 s. 👎 cancels it.

## 6. Operations (CRUD on the target)

| Operation | Tasks | Note, Sticky | Calendar | Doc, Sheet, Slides | Anything else |
|---|---|---|---|---|---|
| create ✌ | new task "New task (from a sign)" | new sticky | meeting draft tomorrow 10:00 (for review) | a new one of the same kind | new sticky |
| read 🤘 | open tasks: how many, and the first | its text (first 160 characters) | "a calendar window" | its kind | its kind |
| update 🖖 | with a draft: n/a; without: edit by voice | with a draft: append it; without: cursor in it and listen once | edit by voice | edit by voice | edit by voice |
| remove ☝︎ | fold away | fold away | fold away | fold away | fold away |
| delete ✊ + 👍 | delete the first open task | close the window | close | close | close |
| cancel 👎 | cancel the pending delete, else undo the last change | | | | |

Every operation is written to the board log (`source: 'signs'`), and its result appears in the window.

- **Undoing.** Remove can always be undone ("restore all"). Delete can be undone with 👎, "undo", or Ctrl+Z.
- **Nothing else changes the board on its own.** "Run as a command" goes through voice to action, and so keeps its rule: commands that remove or reject something never run from a model's reading.

## 7. The AI layer (Omnistack)

AI is used for one step only: **gloss to sentence**. Signs give words, not grammar. "hello · wait · call me" most likely means "Hi! Give me a moment, then please call me."

**When it runs.** On send, if:
- the AI pack is on;
- the app has an Omni API;
- and Omnistack is reachable (see [omnistack.md](omnistack.md)).

**Request.** `POST /api/omnistack`, with `outputs: ['text']`, `max_tokens: 120`, and the user's chosen tier. The text has this shape:

```
[System]
Someone is talking with hand signs. Each sign is one word or phrase, in the order signed. Write the one short message they most likely mean, in plain friendly English, first person. Reply with the message only (one or two sentences), no quotes, no explanation.

[Request]
Signs: hello | wait | call me
```

**Answer.** The first non-empty line, with quotes dropped and at most 400 characters. `NONE` or an empty answer means the rules are used.

**Fallback (no AI, or on error).**
- The rules join the words, capitalize the first and end with a full stop: "Hello, wait, call me."
- The message shows **via rules** or **via Omnistack**.
- The rules give the same sentence every time. The AI does not, so its sentence is shown before anything acts on it.

**What is sent.** Only the words. Camera frames, landmarks and pictures of hands never leave the device.

**Actions never come from the model directly.** In action mode, signs map to operations by the fixed table in section 6. The model is involved only when you deliberately run a message as a command. Even then, each command line is re-read by the app's parser, and the risky ones are refused (see voice to action in [omnistack.md](omnistack.md)).

## 8. Integration

- `HandsController` puts every `sign`, `swipe` and `clap` on `omni:sign`. When a Sign talk window is on (`window.__omniSignTalk` = its id), the usual shortcuts don't run. While it is open, ✌ doesn't open a sticky.
- **"● Signs here"** in the window's toolbar turns this off, and the shortcuts come back. Closing the window does the same.
- **Opening the window:**
  - say or type "sign talk", "sign language", "sign mode", "hand talk" or "talk with my hands" (parser and NAHM);
  - or use the apps menu (AI pack);
  - "learn about sign talk" opens the lesson.
- The window keeps its mode and its last 30 messages, so they survive a reload and go into `.omniws` exports. The draft is not kept.
- Message tools: 🔊 speak, 📌 to a sticky note, ▶ run as a command (voice to action).

## 9. Non-functional requirements

| Requirement | Target | How |
|---|---|---|
| Latency, sign to word | ≤ 0.5 s after the hold starts | 12 frames at 30 fps, effect is synchronous |
| Latency, send (rules) | instant | pure function |
| Latency, send (Omnistack) | ≤ 3 s on `light` (CPU); the UI shows "reading your signs…" | one short text request |
| False signs | none while carrying, pinching or swiping | pinch excluded; latch once per hold; open-hand guard |
| Safety | no delete from one sign | two-step confirm with expiry |
| Privacy | no camera data leaves the device | landmarks are computed locally; only words are sent |
| Access | every sign is also a button; `aria-live` on draft and result | pad + live regions |
| Motion sensitivity | follows Settings → hand sensitivity | `SENSITIVITY` levels |

## 10. Acceptance criteria (tested)

1. Every sign the camera knows has exactly one word and one operation, and they are all different. *(unit)*
2. In message mode: signs build the draft, a repeated sign counts once, ← removes the last word, ↓ clears, ↑ sends, and an empty send explains itself. *(unit)*
3. Words become a sentence without a model, and Omnistack replies are cleaned. *(unit)*
4. In action mode: create, read, update (with the draft), remove and focus give the right effects, and there is no action without a target. *(unit)*
5. Delete asks first: 👍 deletes, 👎 cancels, a late 👍 does nothing, and 👎 with nothing waiting is undo. *(unit)*
6. Operations become the right intents or reducer actions. *(unit)*
7. Fist and open hand fire as held signs. *(unit, hands-voice)*
8. "sign talk" opens the window. Tapping signs and ↑ sends a message (via Omnistack when connected). Action mode ✊ + 👍 closes the target window. *(e2e)*

## 11. Future work

- **Custom vocabulary:** let each person set the word for each sign.
- **Two-hand signs and short movements** (signs that move), for a bigger vocabulary.
- **Fingerspelling,** for names.
- **A real sign-language model.** For example, a landmark-sequence classifier trained on a public dataset, run in the browser, or on Omnistack with landmarks only.
- **Sign replies:** Omnistack's answer shown as a sequence of sign icons.

# Overlaps found and removed (2026-12-29)

An overlap is when one action can be read as another, or one input can set off something the person didn't mean. Each row says what overlapped, what could go wrong, and what changed. Tests that cover the fix are named where there is one.

## Hands

| Overlap | What went wrong | Fix |
|---|---|---|
| Sign shortcuts and shape changes | ✌ (sticky note), three fingers (tasks), 🤘 (notepad), the little finger (calendar) and 🤙 (listen once) are shapes a hand passes through when it changes shape. A hand moving from point to open could open an app. | Removed. Only 👍 and 👎 are held signs outside Sign talk; apps open by name. Test: `hands: only the acting gestures act` (e2e/features.spec.js). |
| Clap and two-hand stretch | Two open hands coming together switched voice to action on, the same motion as ending a stretch. | The clap no longer acts outside Sign talk; voice to action is gone. |
| Swipe up / down and moving a window | Carrying a window up or down at speed could arrange the board (up) or minimise the focused window (down). | Swipe up and down no longer act. Flicks are left / right only, and never while carrying or stretching, or within 0.45 s of letting go. Test: `precision: no flick right after letting go` (packages/hands-voice/test/actions.test.js). |
| Flick: screens and windows | Both "next window" and "next screen" want a sideways flick. | One meaning at a time: with several screens on the page a flick changes screen; with one screen it changes the window. |
| Fist and pinch | A fist brings the thumb against the index finger, which measured as a pinch, so a fist could grab. | The pinch counts only while the index finger reaches out. Test: `precision: a fist never pinches`. |
| Half-pinch and point | The pose said "pinch" a few frames before the pinch detector accepted it, so some reactions saw a pinch and others didn't. | A pinch not yet accepted reads as "point". |
| Handedness flips | The camera's left/right label can flip for a frame; the app treated that as a new hand and dropped the grab. | Hands are followed by position. Test: `precision: a hand is followed by where it is`. |
| Moving thumbs up | A hand passing through 👍 approved a meeting. | Held signs need a still hand. Test: `precision: … a held sign needs a still hand`. |
| Push from an open hand | Moving an open hand toward the screen (to wave, or to reach for the keyboard) pressed buttons. | Push presses only from a pointing hand. |
| ✌ as an air-touch shape | Medium sensitivity let two fingers rest-press, so a hand forming ✌ over a button pressed it. | Medium rests with point or open only. |
| Overlapping button margins | In a list of tiles, the margin of the tile below covered part of the tile above; resting on Notepad pressed Sticky note (seen on iPhone). | The button under the cursor wins; margins count only off every button, nearest first. Test: `precision: overlapping margins never steal a press`, and `sensitivity: travelling over the dock…` (e2e/hands.spec.js). |
| Other people's hands | Anyone in view could act, including a second person reaching past. | Only near hands; in solo mode only the hands of the person at the helm (crew.md). Test: `hand gate` (packages/hands-voice/test/persona.test.js), `closeness` (e2e/crew.spec.js). |

## Voice

| Overlap | What went wrong | Fix |
|---|---|---|
| Voice to action and plain commands | With voice to action on, one sentence could become several actions, some read by Omnistack; with it off, the same sentence was dictation. The same words did different things depending on a switch. | Voice to action is removed. One phrase is one command. |
| "Space belongs to the hands" | "minimize calendar" or "zoom in" by voice was refused ("use your hands"), so voice couldn't do simple things. | Voice and keyboard may do everything; hands still can't create or ask. Test: `channels` (e2e/launch-board.spec.js). |
| Voice and the lattice box finger key | Letting voice do everything also let "unlock box keys" open a box locked with a finger key, so anyone in earshot could open it. | Lock and unlock stay hands and keyboard only. Test: `lattice finger key … voice unlock is refused` (e2e/workspace.spec.js). |
| "open notes" when notes are open | Opened a second notepad each time. | "open {app}" brings the one you have forward; "new …" or "open a note" makes another. Test: `one app by name` (e2e/features.spec.js). |
| "close this window" | Read "this" as a window title. | "this / that / the / current window" means the focused window. |
| "full screen notepad" vs "exit full screen" | Both start with or contain "full screen". | Exit phrases are checked first; "{app} full screen" and "make the {app} full screen" name an app. |
| Other people's voices | Anyone talking near the microphone (or a video playing) could run commands. | In solo mode only the voice of the person at the helm, near the device; crew mode lets the named crew in (crew.md). |

## AI

| Overlap | What went wrong | Fix |
|---|---|---|
| Two ways to set the AI | The provider and model were set in two places (AI Studio and each component), and only Omnistack was offered. | One "AI & keys" panel picks the AI for everything; a component may override it. |
| "latest" model names | Fixed model ids go stale. | "latest" asks each provider for its own list and picks the newest general chat model; dated snapshots count by version, not by their date. Test: `"latest" is the newest chat model` (apps/web/test/ai.test.js). |

# Hand gestures

Omni Workspace uses a small set of hand gestures that can't be mistaken for one another. The vocabulary follows the spatial interfaces seen in films such as *Minority Report* (and the real "g-speak" style systems behind them): you aim by pointing, take hold by pinching, stretch the world between two hands, flick it aside, and push to press. The precision rules come from the AirDraw app (`andrometocsglobal/humangeusterliveapp`), where they were first tuned.

The code is in [packages/hands-voice/src/gestures.js](../packages/hands-voice/src/gestures.js) (`GESTURES`, `HandEngine`, `targetAt`). How each gesture is used in the app is in [features.md → Poses and what they do](features.md#poses-and-what-they-do).

## The gestures

| Gesture | Shape | What it does |
|---|---|---|
| Point | Index finger out | Aim. Rest the cursor on a button to press it (air touch). |
| Pinch | Thumb and index together | The one acting gesture. What it does depends on the hand mode: carry a window (select), slide the board (move), zoom, scroll or draw. Over a button, it presses the button at once. |
| Push | Point, then move toward the screen | Press the button under the cursor, like tapping glass. |
| Stretch | Pinch with both hands | Hold the board between your hands: pull apart to zoom in, together to zoom out, move both to pan. |
| Flick | Open hand, fast sideways | The next or previous screen, or window when the page has one screen. |
| Thumbs up | 👍 held still | Approve: a meeting waiting for review, or the twin's work. |
| Thumbs down | 👎 held still | Undo. |

Every other shape (two fingers, three, horns, the little finger, the call sign, a fist, a clap, a flick up or down) does nothing outside Sign talk and the mind gym, which read them as words or answers.

## Why so few

A hand moving from one shape to another passes through other shapes on the way. When those in-between shapes had meanings (✌ opened a sticky note, three fingers opened tasks), a hand changing its mind could open an app nobody asked for. With one acting gesture and a few shapes that are far apart, there's nothing to pass through. [overlaps.md](overlaps.md) lists every overlap that was found and how it was removed.

## Precision rules

| Rule | Why |
|---|---|
| Each hand is followed by where its palm is, not by the camera's "left" / "right" label. A new hand takes the nearest free slot. | The label flips between frames, which used to drop a grab in the middle of a carry. |
| The pinch counts only while the index finger reaches out (reach > 1.3 palm widths). | In a fist the thumb rests on the index, which read as a pinch. |
| A pinch that isn't accepted yet reads as "point". | The pose and the pinch always agree, so nothing reacts to a half-pinch. |
| Held signs (👍 👎) fire only while the hand is still (about half a second), once per hold. | A hand moving through a thumbs-up on its way somewhere is not a sign. |
| No flick while carrying or stretching, or for 0.45 s after a pinch is released. | Letting go of a window with a little throw used to change screen. |
| Push presses only from a pointing hand. | An open hand coming closer to wave is not a press. |
| Air touch (resting on a button) works only with a pointing or open hand. | Other shapes are on their way somewhere. |
| Where buttons' margins overlap, the button under the cursor wins; the margin counts only when the cursor is on no button, and then the nearest one wins. | In a list of tiles, the next tile's margin took presses meant for the tile under the cursor. |
| Detection: monotonic timestamps, the next frame scheduled before the current one is read, a failed frame skipped instead of stopping the loop, MediaPipe confidences 0.6 / 0.6 / 0.5. | Fewer ghost hands in a busy room, and the camera never freezes after one bad frame. |

## Who may gesture

Only hands near the device act, and in solo mode only the hands of the person at the helm. See [crew.md](crew.md).

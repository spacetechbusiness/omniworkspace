# How to use Sign talk: talk and work with your hands

Sign talk turns hand signs into **messages** ("hello, wait, call me"). It also turns them into **actions**: create, read, update, remove and delete things on your board. You need no voice and no keyboard. The full specification is [sign-talk-spec.md](sign-talk-spec.md).

In the app, say or type **"learn about sign talk"**, or open **Assistant → Learn → Sign talk**.

## Start

1. Turn the camera on with the **📷 switch** in the top bar, and allow the camera.
2. Say or type **"sign talk"**, or open **Sign talk** from the apps menu (AI pack).
3. Sit about an arm's length from the camera, with your hand inside the frame and the room lit from the front.

While the window shows **● Signs here**, your signs go to it, and ✌ no longer opens a sticky note. Press the button (**○ Signs off**) or close the window to get the usual shortcuts back.

No camera? Tap the signs on the pad. They work the same way.

![Sign talk: the sign pad and a draft of two words](screenshots/30-sign-talk-draft-desktop.jpg)

## The signs

Hold each sign **still for about half a second**.

| Sign | Message mode word | Action mode |
|---|---|---|
| ✋ open hand | hello | stop |
| 👍 thumbs up | yes | confirm |
| 👎 thumbs down | no | cancel / undo |
| ✊ fist | wait | delete (then 👍) |
| ✌ two fingers | thank you | create |
| 🖖 three fingers | help | update |
| 🤘 index + little finger | great | read |
| ☝︎ little finger | sorry | remove (fold away) |
| 🤙 thumb + little finger | call me | listen once |

| Move | Message mode | Action mode |
|---|---|---|
| swipe ↑ (open hand, quickly up) | send | run the draft as a command |
| swipe ← | take back the last word | previous window |
| swipe → | read the last message aloud | next window |
| swipe ↓ | clear the draft | clear the draft |
| 👏 clap (two open hands meet) | go to action mode | go to message mode |

## Send a message

1. Sign the words: ✋ ✊ 🤙 makes the draft **hello · wait · call me**.
2. Made a mistake? Swipe ← to take the last word back.
3. Swipe ↑. The message appears, and is read aloud unless you turn off **🔊 Read aloud**:
   - with Omnistack connected, it writes the sentence you mean, for example *"Hi! Give me a moment, then please call me."*;
   - without it, the words are joined: *"Hello, wait, call me."*
4. On each message:
   - **🔊** reads it again;
   - **📌 Sticky** puts it on the board;
   - **▶ Do it** runs it as a command, through voice to action.

## Work on the board (CRUD)

1. 👏 Clap. The window says **Action mode** and shows **Target:**.
2. Pick the target: click a window, or swipe ← / → to move through them.
3. Sign the operation:
   - ✌ **create**: a new task in Tasks; a new sticky, document, sheet or deck elsewhere; a meeting draft in Calendar (for you to review).
   - 🤘 **read**: says what is in the target (open tasks, a note's text).
   - 🖖 **update**: words still in the draft are written into a note or sticky. With no draft, the cursor goes into the target and the app listens once, so you can say the change.
   - ☝︎ **remove**: folds the target away. "restore all" brings it back.
   - ✊ **delete**: asks first. 👍 within 8 seconds closes the window (in Tasks, deletes the first open task). 👎 cancels.
   - 👎 with nothing waiting **undoes** the last change.

**Example: write a reply into a note without a keyboard.** Sign ✌ 👍 ("thank you · yes"), clap, focus the note, then sign 🖖. The note gets "Thank you, yes."

![Action mode: delete waits for a thumbs-up](screenshots/31-sign-talk-action-desktop.jpg)

## Tips

- If a sign doesn't register, hold it stiller, and keep your fingers clearly apart or clearly curled.
- **Settings → hand sensitivity**: *low* is the steadiest and *high* the quickest.
- An open hand waits a moment before it counts as "hello", because swipes start from an open hand.
- Everything you sign is in the board log, marked **signs**.

## Privacy and safety

- The camera picture is processed in your browser. Only the **words** go to Omnistack, and only when you send.
- Nothing is deleted by one sign. Delete always needs ✊ then 👍.
- A message you run as a command goes through the same checks as voice. Anything that removes or rejects must be said or typed by you.

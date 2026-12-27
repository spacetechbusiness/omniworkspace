# How to use Omni Workspace, step by step

A walk through every main feature, with pictures from the app. The pictures come from the app
itself (`npm run docs:shots`), on a laptop screen and on an Android phone, with a test Omnistack
giving the answers, so the AI replies in them read "Omnistack (mock) heard: …". With your own
Omnistack connected, you get real answers in the same places.

Every feature in full detail: [features.md](features.md). Each device: [devices-and-glasses.md](devices-and-glasses.md).

---

## 1. Start

1. Open the app (the web address, the installed app, or the Android / iPhone app).
2. The launch screen shows. Press **Punch it** (or say it).

![The launch screen on a laptop](screenshots/01-launch-desktop.jpg)

3. The board opens. On a phone, windows are stacked one at a time; swipe between them.

You can work in four ways, mixed as you like:

| Way | How |
|---|---|
| **Voice** | The 🎙 button in the top bar, or ∞ for always-on. Say a command: "open notes", "add task call the supplier". |
| **Hands** | The ✋ button turns on the camera. Point to move the cursor, pinch to click. The gesture guide is in §9. |
| **Keyboard** | Ctrl+K (or the ⌘ button) opens the command palette. Type the same commands. |
| **Touch / mouse** | Everything has a button too. |

---

## 2. The board

Say or type **"open notes"**, **"open tasks"**, **"open calendar"**, **"add task review the launch plan"**.

![The board with notes, tasks and calendar](screenshots/02-board-desktop.jpg)

- Drag a window by its title bar, and resize it from its corner.
- Pan the board by dragging the empty space; pinch, or Ctrl + scroll, to zoom.
- "fit" shows all windows; the menu (☰) switches between the board and the stack view.

The command palette lists every command as you type:

![The command palette](screenshots/03-command-palette-desktop.jpg)

---

## 3. Connect Omnistack (once)

All the AI features use **Omnistack**, your model on Kaggle. Full setup: [omnistack.md](omnistack.md).

1. Run the Kaggle notebook **omnistack-2-rest-api**. It prints a tunnel URL (`https://….ngrok-free.app`)
   and you make an `omni_…` API key.
2. In the app say **"open ai studio"**. On the **Omnistack** tab, paste the URL and the key, and
   press **Save**, then **Test**.

![AI Studio, the Omnistack tab](screenshots/10-omnistack-keys-desktop.jpg)

3. Not sure? Say **"omnistack help"**. The Assistant opens the lesson with the steps:

![The Omnistack lesson in the Assistant](screenshots/11-omnistack-help-desktop.jpg)

If the server already has Omnistack set up (`OMNISTACK_URL` and `OMNISTACK_KEY`), leave the fields
empty: it just works.

---

## 4. AI chat and agents

Say **"ask ai"** and your request, e.g. **"ask ai plan my week around the launch"**, or open AI chat
and type.

![AI chat answering through Omnistack](screenshots/12-ai-chat-desktop.jpg)

- Short commands ("open notes") run straight away with no AI call.
- Other requests go to an Omnistack agent, which can read the board, run commands, write docs and
  slides, search the web, and use your connectors.
- Tick **Team** for big requests: research agents look things up in parallel, then board agents
  make the changes.
- Anything that changes your board asks first: **Allow** / **Decline**.

More: [agents-connectors.md](agents-connectors.md).

---

## 5. Voice mode

A spoken conversation with Omnistack, like a phone call.

1. Say **"voice mode"** (or "talk to omnistack").
2. Tap the orb or **🎙 Start**, and talk. Omnistack answers aloud.
3. Ask for a picture ("draw me a picture of a lighthouse") or a video ("show me a video of…") and it
   comes in the conversation. **🖼 Picture** and **🎬 Video** can be set to auto, always or never.
4. Say **"end the conversation"** or **"goodbye"** to stop. You can also type in the box.

![Voice mode with a text answer and a picture](screenshots/20-voice-mode-desktop.jpg)

On a phone:

![Voice mode on a phone](screenshots/20-voice-mode-phone.jpg)

---

## 6. Sign talk: hand signs as messages and actions

Say **"sign talk"**. Hold a sign in front of the camera, or tap it on the pad.

**Message mode.** Each sign adds a word to the draft: ✋ hello, 👍 yes, 👎 no, ✊ wait, ✌ thank you,
3 fingers help, 🤘 great, pinky sorry, 🤙 call me. **Swipe up** sends it. Omnistack turns the words into
a sentence, which can be read aloud, put on a sticky note, or run as a command.

![Sign talk: words in the draft](screenshots/30-sign-talk-draft-desktop.jpg)

**Action mode** (clap, or the **Action mode** button). Signs act on the target window, the one you
used last: ✌ create, 3 fingers update, 🤘 read, pinky remove, ✊ delete. Delete always asks first:
👍 confirms, 👎 cancels.

![Sign talk: delete waiting for a thumbs-up](screenshots/31-sign-talk-action-desktop.jpg)

The full guide: [sign-talk.md](sign-talk.md). The specification: [sign-talk-spec.md](sign-talk-spec.md).

---

## 7. Live view: ask about what the camera sees

Say **"what am I looking at"**, **"read this"**, **"translate this to Spanish"** or **"live view"**.
The camera picture goes to Omnistack and the answer is shown and spoken.

![Live view with an answer](screenshots/40-live-view-desktop.jpg)

- **Look** asks once; **Read** reads the text in view.
- **● Live** looks again every 2.5 seconds, but only when the view has changed.
- Each answer shows the picture size and how long it took.

On a phone, Live view uses the back camera:

![Live view on a phone](screenshots/40-live-view-phone.jpg)

---

## 8. Glasses mode

For smart glasses with a display (Meta Ray-Ban Display and others), or to try it on any screen.

1. Say **"glasses mode"**, or open the app with `?hud=1` at the end of the address.
2. The screen turns black (black is see-through on glasses), the text gets large, and one window
   shows at a time. The bar at the top shows what was heard, and three buttons: **🎙 Talk**,
   **👁 Look**, **✕ Exit**.
3. Say **"exit glasses mode"** to go back.

![Glasses mode on a phone screen](screenshots/41-glasses-mode-phone.jpg)

How to add the app to Meta glasses, and what works on each kind of glasses:
[devices-and-glasses.md](devices-and-glasses.md).

---

## 9. Connect tools from the internet (MCP and UTCP)

1. In AI Studio, open the **Connectors** tab.
2. Under **Discover**, paste a link (a website or an API's docs) or words like "weather", and press
   **Find**.
3. Each result shows its protocol, tools and sign-in. Choose **Connect**, **Connect once** (for this
   session only) or **Don't connect**. Nothing connects until you choose.

![Discover: two example connectors waiting for your choice](screenshots/50-connectors-discover-desktop.jpg)

(The two connectors in the picture are examples, not real services.)

Agents can find connectors too ("find a weather tool"). They always show you the same three choices.
More: [agents-connectors.md](agents-connectors.md).

---

## 10. Office apps and the gesture guide

Say **"open sheets"**, **"open docs"**, **"open slides"** or **"open whiteboard"**. Sheets has formulas,
charts and import; everything exports to Word, Excel and PowerPoint files.

![Sheets](screenshots/60-sheets-desktop.jpg)

Open the Assistant ("open assistant") and its **Hands** tab to see every hand sign and what it does ("show the gesture guide" opens the same list as a lesson):

![The gesture guide](screenshots/61-gesture-guide-desktop.jpg)

---

## 11. Phone pictures

The same features on an Android phone (the iPhone looks the same):

| | |
|---|---|
| ![The board on a phone](screenshots/02-board-phone.jpg) | ![AI chat on a phone](screenshots/12-ai-chat-phone.jpg) |
| ![Sign talk on a phone](screenshots/30-sign-talk-draft-phone.jpg) | ![Omnistack settings on a phone](screenshots/10-omnistack-keys-phone.jpg) |

---

## 12. Keep the pictures up to date

After a visible change:

```sh
npm run docs:shots    # retakes every picture in docs/screenshots/ (laptop and phone)
npm run build:docs    # rebuilds the docs website into docs-site/
```

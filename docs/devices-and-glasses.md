# Omni Workspace on every device

How the app works on each device: laptops and desktops, Android phones and tablets, iPhone and
iPad, the Android and iPhone apps, Meta Ray-Ban Display, Ray-Ban Meta and Oakley Meta glasses,
and other glasses and headsets.

All of them run **the same web app**. Nothing is rebuilt for each device. When the app starts it
checks what the device can do (camera, microphone, speech recognizer, touch, screen size) and
uses what it finds. If a feature can't run on a device, the app says so and offers another way
to do it. It never fails without telling you.

- Omnistack setup: [omnistack.md](omnistack.md)
- Sign talk (gestures as messages and actions): [sign-talk.md](sign-talk.md) and [sign-talk-spec.md](sign-talk-spec.md)
- Every feature, in detail: [features.md](features.md)

---

## 1. What every device needs

| Need | Why | Where it is set |
|---|---|---|
| **The Omni API** (Render, or your own `apps/api`) | Omnistack, web search, connector discovery, the MCP/UTCP relay, cloud save and share | Built into the `render`, `netlify`, `pages` and `mobile` builds; can be changed in **Settings → Server** |
| **Omnistack** (your Kaggle model, via its tunnel) | Chat, Voice mode, voice-to-action for sentences the rules don't know, Live view, Sign talk sentences, speech-to-text where the device has no recognizer | **AI Studio → Keys**: the tunnel URL and the `omni_…` key; or the server's `OMNISTACK_URL` / `OMNISTACK_KEY` |
| **HTTPS** | Browsers allow the camera and microphone only on secure pages | Every hosted build is HTTPS; `localhost` also counts |
| **Camera / microphone permission** | Hands, Live view, voice | Asked the first time a feature needs them; can be changed in the browser or OS settings |

Without Omnistack, everything that runs on the device itself keeps working: the office apps,
the board, hands, voice commands handled by the rules, glasses mode and Sign talk with rule-made
sentences. Only the AI answers stop.

---

## 2. One table for all devices

✅ works · ◐ works, with the limit in the note · ✖ not available · — not applicable

| Feature | Laptop / desktop | Android (Chrome) | Android app | iPhone / iPad (Safari) | iPhone / iPad app | Meta Ray-Ban Display | Ray-Ban / Oakley Meta (no display) | Android XR headset | Apple Vision Pro |
|---|---|---|---|---|---|---|---|---|---|
| Office apps, board, planner | ✅ | ✅ | ✅ | ✅ | ✅ | ◐ ¹ | via the phone | ✅ | ✅ |
| Camera hands | ✅ | ✅ | ✅ | ✅ | ✅ | ◐ ² | ✖ | ◐ ³ | ✖ ⁴ |
| Voice commands | ✅ Web Speech | ✅ Web Speech | ✅ native recognizer | ✅ Web Speech | ✅ native recognizer | ◐ Omnistack speech ⁵ | ✅ via the phone's mic | ✅ | ✅ |
| Voice mode | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ via the phone | ✅ | ✅ |
| Live view (camera → Omnistack) | ✅ webcam | ✅ back camera | ✅ back camera | ✅ back camera | ✅ back camera | ◐ ⁶ | ✖ ⁷ | ◐ ³ | ✖ ⁴ |
| Glasses mode (`?hud=1`) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ made for it | — | ✅ | ✅ |
| Sign talk | ✅ | ✅ | ✅ | ✅ | ✅ | ◐ ² | ✖ | ◐ ³ | ✖ |
| AI agents, web search | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | via the phone | ✅ | ✅ |
| MCP / UTCP connectors | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ ⁸ | via the phone | ✅ | ✅ |
| Cloud save and share links | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | via the phone | ✅ | ✅ |
| Install | browser / PWA | browser / PWA | APK | browser / Home Screen | Xcode build | Meta AI app (Developer mode) | — | browser | browser |

1. The display is small. Glasses mode switches to one window at a time with large text. Editing
   a long document is better done on the phone.
2. Hands work only if the glasses give the web app their camera and the wearer's hands are in
   view. Voice and the Neural Band are the main input there.
3. Depends on whether the headset browser gives web pages the camera (passthrough). Not yet
   tested on a device.
4. In visionOS Safari, web pages get the user's Persona as the camera, not the room. Look and
   pinch work as a pointer, and voice works.
5. If the glasses browser has no built-in speech recognizer, the app records the phrase and
   Omnistack writes it out (see §4). That takes about a second longer than a built-in recognizer.
6. Meta says Display web apps get the camera and microphone through the standard web APIs.
   Not yet tested by us on a device.
7. These glasses expose the camera only to native apps that use Meta's Wearables Device Access
   Toolkit. A web page can't reach it. See §6.3.
8. Connecting a new connector asks for approval each time. The approval card has three
   buttons on every device: Connect / Connect once / Don't connect.

---

## 3. Device by device

### 3.1 Laptop and desktop (Chrome, Edge, Firefox, Safari)

| | |
|---|---|
| Open it | The hosted URL, or `npm run dev` locally. Can be installed as an app (PWA) from Chrome or Edge. |
| Layout | Every layout: board, stack, split, focus. Windows drag, resize and snap. |
| Hands | The webcam and MediaPipe Hand Landmarker on the GPU, with the CPU as fallback. Two hands. Frames never leave the device. |
| Voice | **Chrome, Edge, Safari:** Web Speech API. **Firefox:** has no recognizer, so speech goes to Omnistack (§4). |
| Live view | Uses the webcam. Useful for reading a page or a label held up to it. |
| Glasses mode | Works here too. Good for trying it before putting the glasses on: open `…/?hud=1`. |
| Limits | None in particular. Firefox voice needs Omnistack. |

### 3.2 Android phones and tablets: browser (Chrome, Samsung Internet, Edge)

| | |
|---|---|
| Open it | The hosted URL. **Add to Home screen** installs the PWA: full screen, its own icon, and once visited, the app shell opens offline (anything that needs the server still needs a connection). |
| Layout | Phones get the stack layout (one window at a time, swipe between them), tablets get the board. Touch targets are made larger (`touch` class) and the dock is hidden on narrow screens. |
| Hands | The front camera. Works best with the phone propped up, 40–70 cm away. |
| Voice | Web Speech API in Chrome. Samsung Internet and some other browsers have no recognizer, so speech goes to Omnistack. |
| Live view | The back camera (`facingMode: environment`). Point it and ask "what am I looking at". |
| Limits | The browser stops the camera and microphone when the tab goes to the background. Battery: hands use the GPU, so turn hands off when not needed (**"hands off"**). |

### 3.3 Android app (Capacitor, `apps/mobile`)

| | |
|---|---|
| Build | `npm run build:mobile`, then `cd apps/mobile && npx cap sync && npm run apk`. `scripts/mobile-native.mjs android` adds the camera, microphone and speech permissions. |
| What changes from the browser | **Voice uses the phone's native speech recognizer** (`@capacitor-community/speech-recognition`), because the Android WebView has no Web Speech API. Recognition is faster and works with a Bluetooth headset or glasses as the microphone. |
| Camera | The WebView asks for camera permission the first time hands or Live view start. |
| Server | Uses the Render API (`VITE_API_URL` of the `mobile` build). |
| Limits | Same as the browser on background use. Phones without a camera can still install it (the camera is declared optional). |

### 3.4 iPhone and iPad: Safari

| | |
|---|---|
| Open it | The hosted URL. **Share → Add to Home Screen** installs it. |
| Layout | iPhone gets the stack layout, iPad the board. Both are tested on every change (see §7). |
| Hands | The front camera, MediaPipe on the GPU (WebGL). Hand tracking is lighter on older iPhones: fewer frames per second, the same gestures. |
| Voice | Safari's Web Speech API (`webkitSpeechRecognition`), which uses Apple's speech service. If dictation is turned off in iOS settings, speech goes to Omnistack instead; Safari records `audio/mp4`, which the app sends as `speech.m4a`. |
| Live view | The back camera. |
| Limits | iOS allows the camera and microphone only while the page is in front. Audio replies need one tap first (iOS blocks sound until the user touches the page); Voice mode's orb is that tap. |

### 3.5 iPhone and iPad app (Capacitor)

| | |
|---|---|
| Build | `npm run build:mobile`, then `npx cap add ios && node ../../scripts/mobile-native.mjs ios`, then `npx cap open ios` and build in Xcode. The script adds the camera, microphone and speech-recognition reasons to `Info.plist`. |
| What changes from Safari | Voice uses the native iOS speech recognizer. |
| Limits | Builds need a Mac with Xcode. CI builds the iOS app on a macOS runner; when GitHub has no free macOS runners that job can fail with no code problem. |

### 3.6 Meta Ray-Ban Display (glasses with a display and the Neural Band)

![Glasses mode on a phone-sized screen: the HUD bar with Talk, Look and Exit](screenshots/41-glasses-mode-phone.jpg) ![Live view on a phone, with the test camera picture](screenshots/40-live-view-phone.jpg)

Since December 2026, Meta Ray-Ban Display runs third-party **web apps** (HTML, CSS, JavaScript).
Omni Workspace is a web app, so it runs there as it is.

| | |
|---|---|
| Add it | In the **Meta AI** app on the phone, turn on **Developer mode**, then add the web app by URL, deeplink or QR code. Use the URL with `?hud=1` (or `?glasses=1`), e.g. `https://<your host>/?hud=1`. |
| Publish to others | Needs a verified Meta developer account and Meta's review. |
| What `?hud=1` does | Turns on **glasses mode**: the background is pure black (black shows as see-through on the glasses), the starfield, orb, hand rail and suggestions are hidden, windows are stacked one at a time, the text is large and high-contrast, and the HUD bar at the top shows the last thing heard or said. |
| Input | **Voice first.** The HUD bar has three large buttons, **Talk**, **Look** and **Exit**, which the Neural Band and the touch strip can reach. Every command also works by voice. |
| Voice | If the glasses browser has a speech recognizer, it is used. If not, the app records each phrase (it stops after 0.9 s of quiet, or 12 s at most) and Omnistack writes it out. |
| Live view | "what am I looking at", "read this", "translate this to Spanish", "describe what you see", or **Look** on the HUD bar. Answers are short and spoken. |
| Say | "glasses mode" / "exit glasses mode", "voice mode", "what am I looking at", "read this", "live view", "make a sticky note saying …", "remind me to …" |
| Limits | Small display: keep to one window. Camera and microphone access is as Meta describes it; we have not tested it on a device yet. Battery: Live mode looks again only when the view changes (see §5). |

### 3.7 Ray-Ban Meta and Oakley Meta (no display)

These glasses have a camera, microphones and open-ear speakers but no screen.

| | |
|---|---|
| Today | Pair them to the phone over Bluetooth, as you would earbuds. Run the app on the phone (browser or app) and open **Voice mode**. The glasses become the phone's microphone and speaker: you talk, Omnistack answers in your ear. The phone can stay in your pocket while Voice mode is listening (the screen must stay on in the browser; the app version is more reliable). |
| Camera | The glasses camera is open only to **native** apps built with Meta's **Wearables Device Access Toolkit (DAT)**. A web page can't use it, so Live view uses the **phone's** camera. |
| Later (not built) | A small native module for the Capacitor app using DAT would give Live view the glasses camera. It needs Meta's DAT SDK, a Meta developer account, and Meta's review to publish. |
| Limits | No visual output: everything comes back as speech. Turn **Speak replies** on in Voice mode. |

### 3.8 Android XR (glasses and headsets)

| | |
|---|---|
| Headsets (e.g. Galaxy XR) | Chrome is on the headset: open the URL. The board works as a large window, and hands, voice and agents work as on a laptop. Hands and Live view depend on the browser giving the page the camera (not yet tested). |
| Glasses | Android XR glasses extend **phone apps**. There is no confirmed browser on the glasses themselves yet. Run the app on the phone, using the glasses as microphone and speaker, as in §3.7. |

### 3.9 Other glasses and headsets

| Device type | How it works |
|---|---|
| **Glasses that are a screen for a phone or laptop** (Xreal, Viture, Rokid Max and similar) | They show the screen of the device they're plugged into, so the app runs on that device. Glasses mode (`?hud=1`) gives a see-through, high-contrast view. |
| **Android-based glasses with a browser** (some Vuzix and RealWear models) | Open the URL with `?hud=1`. Voice first; Live view uses the glasses camera if the browser gives it to the page. |
| **Display-only glasses paired to a phone app** (Even Realities, Halliday and similar) | No browser, so they can't run the app. Use the phone with the glasses as audio, if they have it. |
| **Apple Vision Pro** | Safari on visionOS. The board works as a large window, with look and pinch as the pointer and voice for commands. The camera gives web pages the Persona, not the room, so hands and Live view are not available. |
| **Meta Quest** | Meta Quest Browser. The board, voice and agents work. The camera passthrough is not given to web pages, so hands and Live view are not available. |

---

## 4. Voice on each device: which recognizer is used

The app picks one, in this order (`apps/web/src/input/speech.js`, `recognizer()`):

| Order | Recognizer | Used on | Speed |
|---|---|---|---|
| 1 | **Native recognizer** (Capacitor plugin) | Android and iPhone apps | Fastest. Words appear while you speak. |
| 2 | **Web Speech API** | Chrome, Edge, Safari (desktop and mobile), Android XR Chrome | Fast. Words appear while you speak. |
| 3 | **Omnistack speech** (`CloudSpeech`) | Firefox, Samsung Internet, glasses browsers, any browser that can record but has no recognizer | About 1 s after you stop speaking. |
| — | None | Browsers with no microphone access | The app says voice isn't available here; typing and hands still work. |

How Omnistack speech works:

1. The microphone opens only after you say or tap **Talk** / **voice on**. It is not always
   listening.
2. A level meter reads the microphone 20 times a second. The phrase ends after 0.9 s of quiet,
   after 12 s at most, or after 6 s if nothing was said.
3. The phrase is sent once to Omnistack (audio, about 2 credits) and the words come back as text.
4. Those words go through the same path as typed or spoken commands: the rules first, then
   Omnistack for sentences the rules don't know (voice to action).
5. If Omnistack isn't connected, the microphone is **not** opened, and a toast says that voice
   needs a speech recognizer or Omnistack on this device.

---

## 5. Fast and light: what the app does to keep it quick

| Area | What it does | Why |
|---|---|---|
| Live view frames | Each frame is scaled to at most 768 px on the long side and sent as a JPEG at quality 0.72 (usually 40–90 kB) | Keeps the upload short on mobile data and the glasses' Wi-Fi |
| Live mode | Looks every 2.5 s, but first compares a 32 × 24 grey thumbnail with the last one; if less than 12% changed, it **skips** the request | No credits or battery spent on an unchanged view |
| One request at a time | Live view never sends a new frame while one is still being answered | No queue of stale answers |
| Answer length | Look answers are capped at 120 tokens (400 for "read" and "translate") and asked for plain speech, no lists | Short answers come back faster and are easier to hear |
| Each answer shows | Its frame size (kB) and how long it took (seconds) | So you can see how fast it is on your connection |
| Voice to action | The rules answer first, on the device, in a few milliseconds. Omnistack is asked only when the rules find nothing, with `max_tokens: 200` and a 60 s timeout | Most commands never leave the device |
| Chat fast path | Short commands (at most 8 words, one action, rules confidence ≥ 0.9) run straight away with no AI call | "open notes" doesn't wait for a model |
| Agents | Read-only tool calls in one step run in parallel; research agents in a team run in parallel | Faster multi-step answers |
| Web search | Results are cached on the server for a short time; DuckDuckGo and Wikipedia need no key | Repeat searches are instant |
| Hands | MediaPipe on the GPU, with the CPU as fallback; the camera frames stay on the device | Smooth on phones; private |
| Glasses mode | Starfield animation and decorative layers are off; black background | Less GPU work, less battery, and black is see-through on the glasses |
| Omnistack tiers | Live view and voice to action use the tier chosen in AI Studio, `auto` by default, which lets Omnistack pick the model size | Simple requests can go to a lighter, faster model |

---

## 6. Limits we know about

1. **Web pages can't use the Ray-Ban Meta / Oakley Meta camera.** Only native DAT apps can. Live
   view uses the phone's camera with those glasses (§3.7).
2. **Meta Ray-Ban Display camera and microphone access** is as Meta describes it for web apps.
   It has not been tested by us on a device; the app falls back to voice and buttons if the camera
   is refused.
3. **Background use.** Browsers stop the camera and microphone when the page is hidden. That is
   a browser rule; the app can't change it.
4. **Raw UDP isn't possible from a browser.** Connectors use MCP (Streamable HTTP) and UTCP
   (tool manuals describing HTTP calls), both over HTTPS through the Omni API relay. That works the
   same on every device.
5. **Omnistack speed depends on the Kaggle notebook.** A sleeping notebook or a long queue returns
   a job to wait for (202). The app shows it as "thinking" and polls; see
   [omnistack.md](omnistack.md#5-troubleshooting).
6. **No medical use.** Sign talk and Live view are for convenience, not a medical or accessibility
   certification.

---

## 7. How each device is tested

| Device | How | Where |
|---|---|---|
| Desktop Chrome | Playwright, every push | `npm run test:e2e` (project `web`), `npm run test:perf` |
| Android phone (Pixel 7 profile) | Playwright emulation, every push | project `phone` |
| iPhone 15 profile | Playwright emulation (WebKit), every push | project `iphone` |
| iPad Pro 11 profile | Playwright emulation (WebKit), every push | project `ipad` |
| Lite edition | Playwright | project `lite` |
| Glasses mode, Voice mode, Sign talk, voice to action | Against a mock Omnistack, in all four device projects | `e2e/omnistack.spec.js` |
| Live view | Chromium's fake camera, desktop and Android profiles | `e2e/omnistack.spec.js` |
| Android app | CI builds the APK | `.github/workflows/mobile.yml` |
| iPhone app | CI builds on a macOS runner | `.github/workflows/mobile.yml` |
| Meta Ray-Ban Display, Android XR, Vision Pro | Not in CI; by hand on a device | — |

Unit tests for the parts behind these features: `apps/web/test/signtalk-voicemode.test.js`
(Voice mode, Sign talk, the Live view helpers), `apps/web/test/agents-connectors.test.js`,
`packages/hands-voice/test/actions.test.js` (the voice phrases for glasses mode and "look").

---

## 8. Code map

| What | File |
|---|---|
| Recognizer choice, native and Omnistack speech | `apps/web/src/input/speech.js` |
| The Omnistack transcriber hook, `?hud=1`, the glasses class | `apps/web/src/App.jsx` |
| HUD bar (Talk / Look / Exit) | `apps/web/src/shell/HudBar.jsx` |
| Live view window | `apps/web/src/packs/omni_ai_pack/LiveViewApp.jsx` |
| Frame size, change check, look prompts | `apps/web/src/ai/vision.js` |
| Voice mode | `apps/web/src/packs/omni_ai_pack/VoiceModeApp.jsx`, `apps/web/src/ai/voicemode.js` |
| Glasses and look phrases | `packages/hands-voice/src/commands.js` |
| Glasses mode styles | `apps/web/src/styles.css` (`html.hud`) |
| Mobile builds and permissions | `scripts/build-web.mjs`, `scripts/mobile-native.mjs`, `apps/mobile/` |

---

## 9. Sources (platform facts, checked December 2026)

- Meta, *Submissions open for AI glasses* (web apps on Meta Ray-Ban Display):
  https://developers.meta.com/blog/submissions-open-ai-glasses/
- Meta Wearables developer FAQ: https://developers.meta.com/wearables/faq/
- Meta, *Introducing the Wearables Device Access Toolkit*:
  https://developers.meta.com/blog/introducing-meta-wearables-device-access-toolkit/
- UploadVR on the DAT public preview:
  https://www.uploadvr.com/meta-wearables-device-access-toolkit-public-preview/
- gHacks, Meta opens Ray-Ban Display to third-party developers:
  https://www.ghacks.net/2026/05/18/meta-opens-ray-ban-display-glasses-to-third-party-developers-through-wearables-toolkit/
- 9to5Google, Meta Ray-Ban Display third-party apps:
  https://9to5google.com/2026/05/15/meta-ray-ban-display-glasses-third-party-apps/
- Android XR for developers: https://developer.android.com/xr and https://developer.android.com/develop/xr

Platform rules change. If something here no longer matches the device, the device's own developer
documentation is right and this page is out of date.

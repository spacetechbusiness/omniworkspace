/**
 * Everything the app can teach: one lesson per feature (what it does, what to say, what to show
 * with your hands), the gesture guide and the packs. The Assistant's Learn tab, "learn about
 * <topic>" and the tour all read from here. Lookup by word is a Map: O(1) per word.
 */
export const LESSONS = [
  {
    id: 'start',
    title: 'Getting started',
    pack: 'core',
    what: 'The workspace is an infinite board. Hands move space (grab, pan, zoom); voice gives meaning (create, schedule, write, ask). Ctrl+K runs any command by keyboard.',
    say: ['punch it', 'show apps', 'help', 'start the tour', 'show packs', 'inside view', 'outside view'],
    hands: ['Pinch a window title to carry it', 'Two pinching hands to zoom the board', 'Hover the orb to open the apps menu'],
  },
  {
    id: 'notes',
    title: 'Notepad and sticky notes',
    pack: 'core',
    what: 'Write by voice into the notepad, or put up sticky notes. Dictation goes into the focused note.',
    say: ['take a note the vendor called', 'write in notes that the budget is approved', 'sticky note saying call mom', 'new notepad'],
    hands: ['Say "open notepad" or "new sticky note"; pinch a note to carry it'],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    pack: 'core',
    what: 'A to-do list with due days and priorities. Tasks can also go to your digital twin.',
    say: ['add task send the report tomorrow', 'add a high priority task call the bank', 'complete task 2', 'delete task 3', 'clear completed tasks', 'remind me to pay rent on friday'],
    hands: ['Say "open tasks"; pinch the window to carry it'],
  },
  {
    id: 'calendar',
    title: 'Calendar and meetings',
    pack: 'core',
    what: 'Say a meeting the way you would to a person. The calendar opens at once with the exact day and time it understood and the words it heard; nothing is booked until you approve. Time zones convert to your local time.',
    say: [
      'schedule a meeting with Priya tomorrow at half past 3',
      'book a call with Sam on friday at 9 am PST',
      'schedule a review on December 30 at 4 pm London time',
      'set up a sync in 2 hours',
      'weekly standup every monday at 9',
      'approve meeting  ·  reject meeting',
      'find a free slot tomorrow for 45 minutes',
      'my agenda today',
    ],
    hands: ['👍 approves the meeting waiting for review'],
  },
  {
    id: 'screens',
    title: 'Pages and screens',
    pack: 'core',
    what: 'A page holds screens, and each screen is its own board of windows with its own view. Add as many as you like; the bar at the top shows where you are (Page 1 › Screen 2). Removing a screen or a page never loses a window: they move to the one next to it.',
    say: ['add new page', 'add new screen', 'new screen called research', 'next screen', 'previous page', 'go to screen 2', 'rename screen to plans', 'delete this screen'],
    hands: ['Flick an open hand left or right for the previous or next screen'],
  },
  {
    id: 'gestures',
    title: 'Hand gestures',
    pack: 'core',
    what: 'One gesture acts: the pinch, and what it does is set by the hand mode on the rail. Point to aim, rest on a button to press it, pinch with both hands to stretch the board, flick sideways to change screen, hold 👍 to approve and 👎 to undo. Every other hand shape does nothing, so a hand on its way from one shape to another never sets anything off.',
    say: ['hands on', 'hand sensitivity low', 'gesture guide'],
    hands: [],
  },
  {
    id: 'time',
    title: 'Time and timers',
    pack: 'core',
    what: 'Ask the time or set a timer; it rings with a notice and a spoken line.',
    say: ['what time is it', 'what is the date today', 'set a timer for 5 minutes', 'remind me in 10 minutes to stretch'],
    hands: [],
  },
  {
    id: 'packs',
    title: 'Feature packs',
    pack: 'core',
    what: 'The app starts minimal. Add packs when you need them; a pack that is off is never downloaded. Opening an app of a pack adds it.',
    say: ['show packs', 'add office pack', 'remove the ai pack', 'enable all packs', 'minimal mode'],
    hands: ['The apps menu has "+ pack" buttons at the end'],
  },
  {
    id: 'office',
    title: 'Office pack',
    pack: 'office',
    what: 'Docs, Sheets and Slides that export to Word, Excel and PowerPoint; a whiteboard; 107 templates; lattice boxes that fold windows away; data import, charts and analysis on rules instead of raw rows.',
    say: ['add office pack', 'new document', 'export as word', 'brd template', 'load demo data', 'median of revenue', 'forecast next 30 revenue', 'new lattice box called Q3'],
    hands: ['Draw on the whiteboard in draw hand mode'],
  },
  {
    id: 'ai',
    title: 'AI pack',
    pack: 'ai',
    what: 'An AI chat and agent powered by Omnistack, your own multimodal model on Kaggle (its URL and key stay in this browser), Voice mode that answers with text, pictures, speech and video, AI Studio for the Omnistack connection, components and MCP servers, and Kaggle notebooks and competitions.',
    say: ['add ai pack', 'ask ai summarise this week', 'computer, plan my tomorrow', 'voice mode', 'open kaggle'],
    hands: [],
  },
  {
    id: 'omnistack',
    title: 'Omnistack and Voice mode',
    pack: 'ai',
    what: 'Omnistack is your own multimodal model, running in a Kaggle notebook. The app reaches it through its own Omni API (browser → Omni API → Omnistack tunnel → Kaggle GPU), so the browser never calls Kaggle. It powers AI chat, Voice mode (talk; it answers with text, speech, pictures and video) and voice to action (a sentence the rules cannot read is turned into app commands; anything that removes or rejects still needs you to say it). The full guide is docs/omnistack.md.',
    steps: [
      'On Kaggle, run notebook omnistack-1-multimodal once (it builds the server and publishes the model).',
      'Run notebook omnistack-2-rest-api: it starts the server and prints a public tunnel URL (https://…) and an omni_… API key.',
      'Here, open AI Studio → Omnistack, paste the URL and the key, press Save, then Test: it should say connected and list the tiers.',
      'Pick a tier: auto, light and medium run on CPU (text, speech); high and best need the GPU (pictures, video, bigger models).',
      'Say “voice mode” and talk. Say “draw …” for a picture, “make a video of …” for a video, “stop voice mode” to end.',
      'The URL and key stay in this browser only: never in a share link, an export or the cloud. A server owner can set OMNISTACK_URL and OMNISTACK_KEY instead.',
    ],
    say: ['voice mode', 'talk to omnistack', 'open ai studio', 'ask omnistack what can you make', 'stop voice mode'],
    hands: [],
  },
  {
    id: 'glasses',
    title: 'Glasses, phones and Live view',
    pack: 'ai',
    what: 'The same app runs in a laptop browser, on Android and iPhone / iPad (browser or app), and on smart glasses that run web apps (Meta Ray-Ban Display, glasses and headsets with a browser such as Android XR). Glasses mode is a small, high-contrast, voice-first screen; Live view sends what the camera sees to Omnistack: “what am I looking at”, “read this”, “translate this”, or Live, which looks again only when the view changes. Where the browser has no speech recognizer, Omnistack writes out what you say. Glasses with no display (Ray-Ban Meta) work as the microphone and speaker of your phone. The full guide is docs/devices-and-glasses.md.',
    steps: [
      'On glasses that run web apps, add this app by its address with ?hud=1 at the end (in the Meta AI app: Developer mode → add web app by URL).',
      'Or say “glasses mode” on any device; “exit glasses mode” goes back.',
      'Connect Omnistack (AI Studio → Omnistack): it answers, sees through the camera and, if the browser cannot, writes out your speech.',
      'Say “what am I looking at”, “read this” or “translate this”; or open Live view and press ● Live.',
      'Audio-only glasses: pair them with your phone, open the app there; the glasses are the microphone and speaker.',
    ],
    say: ['glasses mode', 'what am I looking at', 'read this', 'translate this', 'live view', 'exit glasses mode'],
    hands: [],
  },
  {
    id: 'signtalk',
    title: 'Sign talk: talk and work with your hands',
    pack: 'ai',
    what: 'Communicate with no voice and no keyboard. In message mode each held sign is a word (✋ hello, 👍 yes, 👎 no, ✊ wait, ✌ thank you, 🖖 help, 🤘 great, ☝︎ sorry, 🤙 call me); swipe up and the words become one message (Omnistack writes the sentence when it is connected, else the rules join the words), which is read aloud and can go on a sticky or be run as a command. Clap for action mode: the same signs create (✌), update (🖖), read (🤘), remove (☝︎ folds away), delete (✊, then 👍 to confirm or 👎 to cancel) on the focused window. The full guide is docs/sign-talk.md.',
    steps: [
      'Turn the camera on (the 📷 switch) and say or type “sign talk”.',
      'Hold a sign still for about half a second: its word appears in the draft. Swipe left to take a word back, down to clear.',
      'Swipe up to send: the message appears, read aloud. 📌 puts it on a sticky; ▶ runs it as a command.',
      'Clap (two open hands together) for action mode. Swipe left / right to pick the target window.',
      '✌ creates, 🖖 writes the draft into a note or sticky (or edits by voice), 🤘 reads it out, ☝︎ folds it away, ✊ deletes after 👍.',
      'While Sign talk is on, signs do not do their usual shortcuts; press “● Signs here” to give them back.',
    ],
    say: ['sign talk', 'open sign talk', 'learn about sign talk'],
    hands: ['Hold a sign still about half a second', 'Swipe up = send · left = back · down = clear', 'Clap = message ↔ action mode', '✊ then 👍 = delete · 👎 = cancel'],
  },
  {
    id: 'ar',
    title: 'AR pack and the holo companion',
    pack: 'ar',
    what: 'Turn a photo into a 3D element, place it in your room, export it as .glb. Your companion — a 3D element made from your photo — lives on the board: drag it, or let it travel to the window it is working on and speak results aloud.',
    say: ['add ar pack', 'photo to 3d', 'companion come here', 'companion follow me', 'companion stay', 'hide companion'],
    hands: ['Pinch the companion to carry it like a window'],
  },
  {
    id: 'assist',
    title: 'Assist pack',
    pack: 'assist',
    what: 'Your digital twin takes tasks while you are away and asks before it finishes them; the Assistant (this window) teaches everything.',
    say: ['open my twin', 'assign send the report to my twin', 'approve all', 'twin works automatically'],
    hands: ['👍 approves what the twin is waiting on'],
  },
  {
    id: 'virtual',
    title: 'Virtual pack: the omni lattice live',
    pack: 'virtual',
    what: 'Boxes and keys come first, from one rule (expected time = start + step × position). Live values (the space station, earthquakes, weather, coin prices or your own link) drop into their box by formula, keeping their exact millisecond. Memory follows only where values landed, 256 boxes at a time, and totals, means and slopes come straight from the store — checked against plain adding.',
    say: ['add virtual pack', 'open virtual lattice', 'show iss live', 'show earthquakes', 'show bitcoin prices'],
    hands: ['Drag a dimension cube to turn it; tap a box to pick it'],
  },
  {
    id: 'mind',
    title: 'Mind gym',
    pack: 'core',
    what: 'Short hand-sign exercises: remember and repeat a growing sequence (memory), mirror a two-hand pattern (focus and coordination), and a slow open-and-close hand breath with a feeling check before and after (calm). Before each answer you say how sure you are; the gym shows how well your confidence matches your results (self-awareness).',
    say: ['mind gym', 'brain exercise'],
    hands: ['Use the signs ✌ three 🤘 little finger 👍 — or tap them on screen'],
  },
  {
    id: 'share',
    title: 'Save, share and export',
    pack: 'core',
    what: 'The board lives in this browser as rules. "Share" makes a lifetime link with a QR code (the board is inside the link); "export workspace" saves one .omniws file. Keys and tokens are never in a link or export.',
    say: ['share', 'share QR code', 'export workspace', 'import workspace file', 'undo'],
    hands: [],
  },
];

/**
 * Every gesture that acts outside Sign talk. Each one has its own hand shape or its own motion, so
 * none can be taken for another (docs/gestures.md has the full table and why).
 */
export const GESTURE_GUIDE = [
  ['Point ☝ (index finger out)', 'Aim the cursor with your fingertip'],
  ['Rest the cursor on a button', 'Air touch: it presses after a short hold (the ring fills)'],
  ['Pinch 🤏 on a button', 'Press it at once'],
  ['Pinch 🤏 on a window (select mode)', 'Grab it and carry it; open your fingers to put it down'],
  ['Pinch 🤏 in move mode', 'Slide the whole board'],
  ['Pinch 🤏 in zoom mode', 'Move up to zoom in, down to zoom out (or move closer)'],
  ['Pinch 🤏 in scroll mode', 'Scroll the rows or the page under the cursor'],
  ['Pinch 🤏 in draw mode', 'Draw on the whiteboard (one hand)'],
  ['Open hand ✋', 'Let go'],
  ['Pinch with both hands', 'Stretch: pull apart to zoom in, together to zoom out, move to pan'],
  ['Point, then push toward the screen', 'Press the button under the cursor, like tapping glass'],
  ['Flick an open hand left / right', 'Previous / next screen (or window, when the page has one screen)'],
  ['Hold 👍 thumbs up', 'Approve: a meeting waiting for review, the twin, or close the palette'],
  ['Hold 👎 thumbs down', 'Undo'],
  ['Hover the orb', 'Unfold the apps'],
  ['Any other shape (✌ 🤘 ✊ …)', 'Nothing, so a hand changing shape never triggers anything. Sign talk gives them words.'],
];

const INDEX = new Map();
for (const l of LESSONS) for (const w of [l.id, ...l.title.toLowerCase().split(/[^a-z]+/)]) if (w && w.length > 2 && !INDEX.has(w)) INDEX.set(w, l.id);
const ALIAS = { meeting: 'calendar', meetings: 'calendar', schedule: 'calendar', note: 'notes', notepad: 'notes', sticky: 'notes', task: 'tasks', todo: 'tasks', hand: 'gestures', hands: 'gestures', gesture: 'gestures', screen: 'screens', page: 'screens', pages: 'screens', lattice: 'virtual', twin: 'assist', hologram: 'ar', companion: 'ar', brain: 'mind', exercise: 'mind', timer: 'time', pack: 'packs' };

/** "calendar", "the meetings feature", "gestures" -> lesson id (or null). O(words). */
export function lessonFor(topic) {
  if (/\b(?:glasses|hud|live view|camera view|meta glasses|smart glasses)\b/i.test(String(topic || ''))) return 'glasses';
  if (/\b(?:sign talk|sign language|signing|hand talk|non ?verbal)\b/i.test(String(topic || ''))) return 'signtalk';
  if (/\b(?:omnistack|voice mode|voice chat|kaggle model|tunnel)\b/i.test(String(topic || ''))) return 'omnistack';
  const words = String(topic || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const w of words) if (ALIAS[w]) return ALIAS[w];
  for (const w of words) if (INDEX.has(w)) return INDEX.get(w);
  return null;
}

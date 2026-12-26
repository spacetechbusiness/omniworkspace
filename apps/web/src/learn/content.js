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
    say: ['punch it', 'show apps', 'help', 'start the tour', 'show packs'],
    hands: ['Pinch a window title to carry it', 'Two pinching hands to zoom the board', 'Snap your fingers to open the apps menu'],
  },
  {
    id: 'notes',
    title: 'Notepad and sticky notes',
    pack: 'core',
    what: 'Write by voice into the notepad, or put up sticky notes. Dictation goes into the focused note.',
    say: ['take a note the vendor called', 'write in notes that the budget is approved', 'sticky note saying call mom', 'new notepad'],
    hands: ['Hold 🤘 (index + little finger) to open the notepad', 'Hold ✌ (two fingers) for a new sticky note'],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    pack: 'core',
    what: 'A to-do list with due days and priorities. Tasks can also go to your digital twin.',
    say: ['add task send the report tomorrow', 'add a high priority task call the bank', 'complete task 2', 'delete task 3', 'clear completed tasks', 'remind me to pay rent on friday'],
    hands: ['Hold three fingers up to open tasks'],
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
    hands: ['Hold the little finger up to open the calendar', '👍 approves the meeting waiting for review'],
  },
  {
    id: 'action',
    title: 'Voice to action',
    pack: 'core',
    what: 'Turn on ⚡ (or say "action mode on", or clap) and talk in whole sentences. The app picks the right words, splits the sentence into actions, carries the day across ("before that"), does each one and writes them in the "Voice actions" notepad. "Undo that" or 👎 takes the whole batch back.',
    say: ['action mode on', 'tomorrow I have a meeting with Priya at 3 about the budget and I need to send the slides to John before that, also note that the vendor called', 'undo that'],
    hands: ['Clap with two open hands to switch action mode on or off'],
  },
  {
    id: 'gestures',
    title: 'Hand gestures',
    pack: 'core',
    what: 'The camera sees 11 hand shapes. Held signs (about half a second, hand still) are shortcuts; swipes and claps act on the whole board.',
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
    what: 'An AI chat and agent with your own Claude, OpenAI, Grok or Gemini key (kept in this browser only), AI Studio for components and MCP servers, and Kaggle notebooks and competitions.',
    say: ['add ai pack', 'ask ai summarise this week', 'computer, plan my tomorrow', 'open kaggle'],
    hands: [],
  },
  {
    id: 'ar',
    title: 'AR pack and the holo companion',
    pack: 'ar',
    what: 'Turn a photo into a 3D element, place it in your room, export it as .glb. Your companion — a 3D element made from your photo — lives on the board: drag it, or let it travel to the window it is working on and speak results in a voice tuned to yours.',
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
    id: 'identity',
    title: 'Identity pack: LifePass and owner only',
    pack: 'identity',
    what: 'LifePass is your digital identity: name, an AR avatar from your photo, your voice tone and a signing key, sealed inside a QR code that only your passphrase opens. Owner only means only your registered hand and your voice, close to the microphone, drive the app; other hands in view and far voices are ignored. The one-person lock (passkey + your spoken passphrase + your voice) seals the workspace on this device.',
    say: ['add identity pack', 'open lifepass', 'register my voice', 'register my hand', 'owner only on', 'lock the app'],
    hands: ['Show your open hand, then point, then a fist while it learns your hand'],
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
    what: 'The board lives in this browser as rules. "Share" makes a lifetime link with a QR code (the board is inside the link); "export workspace" saves one .omniws file. Keys, tokens and your identity are never in a link or export.',
    say: ['share', 'share QR code', 'export workspace', 'import workspace file', 'undo'],
    hands: [],
  },
];

export const GESTURE_GUIDE = [
  ['Point ☝', 'Aim the cursor with your index fingertip'],
  ['Pinch 🤏', 'Act in the hand mode: carry a window, pan, zoom, scroll or draw'],
  ['Open hand ✋', 'Let go'],
  ['Two hands pinching', 'Stretch: zoom and pan around the point between your hands'],
  ['Push toward the screen', 'Press the control under the cursor (3D push)'],
  ['Hold ✌ two fingers', 'New sticky note'],
  ['Hold three fingers', 'Open tasks'],
  ['Hold 🤘 index + little finger', 'Open the notepad'],
  ['Hold the little finger', 'Open the calendar'],
  ['Hold 🤙 thumb + little finger', 'Listen once (like holding Space)'],
  ['Hold 👍 thumbs up', 'Approve: a meeting waiting for review, the twin, or close the palette'],
  ['Hold 👎 thumbs down', 'Undo (the whole voice batch, within two minutes)'],
  ['Swipe an open hand left / right', 'Focus the previous / next window'],
  ['Swipe up', 'Arrange the windows in a grid'],
  ['Swipe down', 'Fold the focused window away'],
  ['Clap two open hands', 'Voice to action on / off'],
  ['Snap your fingers', 'Open or fold the apps menu'],
  ['Hover the orb', 'Unfold the apps'],
];

const INDEX = new Map();
for (const l of LESSONS) for (const w of [l.id, ...l.title.toLowerCase().split(/[^a-z]+/)]) if (w && w.length > 2 && !INDEX.has(w)) INDEX.set(w, l.id);
const ALIAS = { meeting: 'calendar', meetings: 'calendar', schedule: 'calendar', note: 'notes', notepad: 'notes', sticky: 'notes', task: 'tasks', todo: 'tasks', hand: 'gestures', hands: 'gestures', gesture: 'gestures', voice: 'action', lattice: 'virtual', lifepass: 'identity', security: 'identity', owner: 'identity', twin: 'assist', hologram: 'ar', companion: 'ar', brain: 'mind', exercise: 'mind', timer: 'time', pack: 'packs' };

/** "calendar", "the meetings feature", "lifepass" -> lesson id (or null). O(words). */
export function lessonFor(topic) {
  const words = String(topic || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const w of words) if (ALIAS[w]) return ALIAS[w];
  for (const w of words) if (INDEX.has(w)) return INDEX.get(w);
  return null;
}

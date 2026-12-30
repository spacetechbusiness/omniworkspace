/**
 * Voice and typed commands -> intents. Rule-based, offline, no model: the same parser serves the
 * microphone (Web Speech API transcripts), the command palette and the REST API.
 *
 *   parseCommand("average of price from row 10 to 500", { columns: ['date','price'] })
 *   -> { intent: 'stat', op: 'mean', column: 'price', from: 9, to: 500, ... }
 */

const SMALL = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, a: 1, an: 1,
};
const SCALE = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };

/** Replace spoken numbers ("two hundred fifty", "a trillion", "1.5 million") with digits. */
export function wordsToNumbers(text) {
  const tokens = text.split(/\s+/);
  const out = [];
  let cur = null;
  let total = 0;
  const flush = () => {
    if (cur !== null || total) {
      out.push(String(total + (cur || 0)));
      cur = null;
      total = 0;
    }
  };
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const w = raw.toLowerCase().replace(/[,]/g, '');
    const isNum = /^\d+(\.\d+)?$/.test(w);
    const next = (tokens[i + 1] || '').toLowerCase();
    if ((w === 'a' || w === 'an') && !SCALE[next]) {
      flush();
      out.push(raw);
      continue;
    }
    if (isNum && SCALE[next]) {
      cur = (cur || 0) + Number(w);
      continue;
    }
    if (isNum) {
      flush();
      out.push(w);
      continue;
    }
    if (w in SMALL) {
      cur = (cur || 0) + SMALL[w];
      continue;
    }
    if (w in SCALE) {
      const sc = SCALE[w];
      if (sc === 100) cur = (cur || 1) * 100;
      else {
        total += (cur || 1) * sc;
        cur = null;
      }
      continue;
    }
    if (w === 'and' && (cur !== null || total) && (next in SMALL || /^\d/.test(next))) continue;
    flush();
    out.push(raw);
  }
  flush();
  return out.join(' ');
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}

/** Find the column a phrase refers to: exact, contained, letter ("column B"), or fuzzy. */
export function matchColumn(phrase, columns = []) {
  if (!phrase || !columns.length) return null;
  const p = phrase.toLowerCase().trim().replace(/^(the|column|col)\s+/g, '').replace(/\s+column$/, '').trim();
  if (!p) return null;
  const lower = columns.map((c) => String(c).toLowerCase());
  let i = lower.indexOf(p);
  if (i >= 0) return columns[i];
  if (/^[a-z]$/.test(p)) {
    const k = p.charCodeAt(0) - 97;
    if (k < columns.length) return columns[k];
  }
  const norm = (s) => s.replace(/[\s_\-]+/g, '');
  i = lower.findIndex((c) => norm(c) === norm(p));
  if (i >= 0) return columns[i];
  i = lower.findIndex((c) => c.includes(p) || p.includes(c));
  if (i >= 0) return columns[i];
  let best = null;
  let bestD = Infinity;
  lower.forEach((c, k) => {
    const dd = levenshtein(norm(c), norm(p));
    if (dd < bestD) {
      bestD = dd;
      best = columns[k];
    }
  });
  return bestD <= Math.max(1, Math.floor(p.length / 4)) ? best : null;
}

const STAT_WORDS = [
  [/\b(sum|total)\b/, 'sum'],
  [/\b(average|mean|avg)\b/, 'mean'],
  [/\bmedian\b/, 'median'],
  [/\b(minimum|min|lowest|smallest)\b/, 'min'],
  [/\b(maximum|max|highest|largest|biggest)\b/, 'max'],
  [/\b(standard deviation|std|stdev|deviation)\b/, 'std'],
  [/\bvariance\b/, 'variance'],
  [/\b(count|how many)\b/, 'count'],
];

const KINDS = [
  [/\b(virtual lattice|live lattice|virtual omni)\b/, 'vlattice'],
  [/\b(templates?|business templates?|product templates?)\b/, 'templates'],
  [/\b(kaggle|jupyter|ipynb)\b/, 'kaggle'],
  [/\b(doc|docs|document|word|letter|report|writer)\b/, 'doc'],
  [/\b(slides?|presentation|deck|powerpoint)\b/, 'slides'],
  [/\b(sheet|sheets|spreadsheet|table|grid|excel|workbook)\b/, 'sheet'],
  [/\b(calendar|schedule|scheduler|agenda|meetings?)\b/, 'calendar'],
  [/\b(tasks?|to ?dos?|todo list|checklist|task list)\b/, 'tasks'],
  [/\b(whiteboard|white board|canvas|sketch|drawing|sketchpad)\b/, 'whiteboard'],
  [/\b(sticky|stickies|sticky notes?|post-?its?)\b/, 'sticky'],
  [/\b(note|notes|notepad|text|txt)\b/, 'note'],
  [/\b(chart|graph|plot)\b/, 'chart'],
  [/\b(analysis|analytics|insights?|dashboard|stats)\b/, 'analysis'],
  [/\b(import|upload|data ?set|csv)\b/, 'import'],
  [/\b(assistant|help|guide)\b/, 'assistant'],
];

function rowRange(t) {
  const m = /\b(?:rows?|from)\s+(\d+)\s+(?:to|through|until|-)\s+(?:row\s+)?(\d+)/.exec(t);
  if (!m) return {};
  const a = Number(m[1]);
  const b = Number(m[2]);
  return { from: Math.max(0, Math.min(a, b) - 1), to: Math.max(a, b) };
}

function columnPhrase(t, columns) {
  // "of price", "for column b", "in units", "price column"
  const m = /\b(?:of|for|in|on|by|column|col)\s+(?:the\s+)?(?:column\s+)?([a-z0-9_\- ]+?)(?:\s+(?:from|rows?|and|with|vs|versus|between|ascending|descending|next|to)\b|$)/.exec(t);
  if (m) {
    const c = matchColumn(m[1], columns);
    if (c) return c;
  }
  for (const c of columns) if (new RegExp(`\\b${String(c).toLowerCase().replace(/[^a-z0-9]+/g, '.?')}\\b`).test(t)) return c;
  return null;
}

/**
 * @param {string} text
 * @param {{columns?: string[]}} ctx
 * @returns {{intent: string, text: string, confidence: number, [k: string]: any}}
 */
export function parseCommand(text, ctx = {}) {
  const columns = ctx.columns || [];
  const original = String(text || '').trim();
  const t = wordsToNumbers(original.toLowerCase().replace(/[?!.,]+$/g, '').replace(/[“”"']/g, '')).replace(/\s+/g, ' ').trim();
  const out = (intent, extra = {}, confidence = 0.9) => ({ intent, text: original, confidence, ...extra });
  // share: a lifetime link (default; the board is inside the link) or the cloud link, with a QR code
  const shareOut = (t) => {
    const mode = /\bcloud\b/.test(t) ? 'cloud' : /\b(?:lifetime|forever|permanent|offline)\b/.test(t) ? 'lifetime' : null;
    return out('share', mode ? { mode } : {});
  };
  if (!t) return out('none', {}, 0);

  // ---- launch ("punch it", "engage")
  // natural ways to say it ("okay punch it", "punch it now", "lets go") and what recognisers often hear
  // instead ("punchit", "punch at", "bunch it", "launch it")
  if (/^(?:(?:ok(?:ay)?|alright|all right|right|so|and|now|lets|let us|come on|captain|computer|please|helm)[, ]+)*(?:punch ?it|punch(?:ed)? (?:it|at)|bunch it|engage|launch(?: it)?|warp(?: speed| (?:nine|9|one|1|factor \d+))?|go to warp|maximum warp|lets go|let us go|lift ?off|blast ?off|start(?: the)? (?:engines?|app))(?:[, ]+(?:now|please|captain|then|go|again|mister \w+))*$/.test(t)) return out('launch');

  // ---- feature packs ("add office pack", "remove the ai pack", "show packs", "minimal mode")
  if (/^(?:show|list|manage|open|see)(?: me)?(?: the| my| all)? (?:feature )?packs?$|^packs$|^what packs\b/.test(t)) return out('pack', { list: true });
  if (/^(?:enable|add|turn on|switch on|install|activate|load|give me)(?: me)? (?:all|every|the full set of|all the) (?:feature )?packs$|^(?:full|everything|all features?) mode$/.test(t)) return out('pack', { all: true, on: true });
  if (/^(?:minimal|minimum|core|basic|simple)(?: only)?(?: mode| setup| workspace)?$|^(?:disable|remove|turn off|switch off) (?:all|every)(?: the)? (?:feature )?packs$|^core only$/.test(t)) return out('pack', { none: true, on: false });
  const pk = /^(?:(enable|add|turn on|switch on|install|activate|load|use|get|give me)|(disable|remove|turn off|switch off|uninstall|hide|drop))\s+(?:the |my )?(.+?)\s+pack$/.exec(t);
  if (pk) return out('pack', { name: pk[3], on: !!pk[1] });

  // ---- who is at the helm: solo (one person) or crew (several, named)
  const cr = parseCrew(t, original);
  if (cr) return out('crew', cr);

  // ---- screens and pages: a page holds screens, a screen is its own board of windows
  const sc = parseScreen(t, original);
  if (sc) return out('screen', sc);

  // ---- virtual omni lattice on live data
  if (/^(?:open |show |start )?(?:the )?(?:virtual (?:omni )?(?:lattice|layer)|virtual omni|live lattice|omni lattice live)$/.test(t)) return out('open', { kind: 'vlattice' });
  const feed = /^(?:show|stream|watch|feed|track|load|open)(?: me)?(?: the)? (iss|space station|earthquakes?|quakes?|weather|bitcoin|crypto|coins?|wikipedia edits|wiki edits|electricity|simulated|demo feed)(?: live| feed| data| position| prices?)*$/.exec(t);
  if (feed) {
    const f = feed[1];
    return out('vfeed', { feed: /iss|space/.test(f) ? 'iss' : /quake/.test(f) ? 'quakes' : /weather/.test(f) ? 'weather' : /bitcoin|crypto|coin/.test(f) ? 'coins' : /wiki/.test(f) ? 'wiki' : /electric/.test(f) ? 'power' : 'sim' });
  }

  // ---- the holo companion (your AR element on the board)
  const comp = /^(?:(?:my |the )?(?:companion|hologram|holo|avatar|ar element|ar buddy|3d me))(?:,)?\s*(come here|come|follow(?: me)?|stay|stop|wait|go away|hide|show|appear|dance|spin|work|help)?$|^(summon|call|show|hide|dismiss) (?:my |the )?(?:companion|hologram|holo|ar element|ar buddy)$/.exec(t);
  if (comp) {
    const w = comp[1] || comp[2] || 'show';
    const action = /^(come|summon|call)/.test(w) ? 'summon' : /^follow/.test(w) ? 'follow' : /^(stay|stop|wait)/.test(w) ? 'stay' : /^(go away|hide|dismiss)/.test(w) ? 'hide' : /^(dance|spin)/.test(w) ? 'spin' : /^(work|help)/.test(w) ? 'work' : 'show';
    return out('companion', { action });
  }

  // ---- learning: the tour, how-to topics, the mind gym
  if (/^(?:start |show |take |begin |replay )?(?:the |an |a )?(?:app )?tour$|^(?:show me around|how does this (?:app )?work|getting started|onboarding)$/.test(t)) return out('tour');
  const learn = /^(?:learn|teach me|how do i use|how to use|explain|show me how to use|tutorial(?: for| on)?)\s+(?:about )?(?:the )?(.+?)(?: feature| app)?$/.exec(t);
  if (learn) return out('learn', { topic: learn[1] });
  if (/^(?:omnistack|voice mode) (?:help|guide|setup|set ?up)$|^(?:help|guide|setup|set ?up) (?:with |for )?(?:omnistack|voice mode)$|^(?:connect|set up|setup) omnistack$/.test(t)) return out('learn', { topic: 'omnistack' });
  if (/^(?:start |open |begin |play )?(?:the |a )?(?:mind gym|brain (?:exercise|training|game|gym)s?|memory (?:game|exercise)|gesture (?:exercise|game|training)s?|focus exercise)$/.test(t)) return out('mindgym');
  if (/^(?:show |open )?(?:the )?(?:gesture guide|hand gestures?|gestures list|list (?:of )?gestures)$/.test(t)) return out('learn', { topic: 'gestures' });

  // ---- meetings waiting for review ("approve the meeting", "book it")
  if (/^(?:approve|confirm|accept|ok|okay|yes)(?: the| that| this| all)?(?: pending)? (?:meetings?|bookings?|appointments?|events?|calls?|schedule)$|^(?:yes,? )?book it$/.test(t)) return out('meetapprove', { all: /\ball\b/.test(t) });
  if (/^(?:reject|decline|discard|drop|don'?t book|do not book)(?: the| that| this| all)?(?: pending)? (?:meetings?|bookings?|appointments?|events?|calls?)$|^don'?t book (?:it|that)$/.test(t)) return out('meetreject', { all: /\ball\b/.test(t) });

  // ---- notes with words, sticky notes with words
  const nt = /^(?:take a note|note down|note that|note|make a note(?: that)?|write (?:down |this )?(?:in|into|to|on) (?:my |the )?(?:notes?|notepad)(?: that)?|add (?:a |this )?(?:to (?:my )?notes|note)|jot down|write down)[:,]?\s+(.+)$/.exec(t);
  if (nt) return out('note', { kind: 'note', content: original.trim().slice(original.trim().length - nt[1].length) });
  const st = /^(?:(?:add |new |make |put up )?(?:a )?sticky(?: note)?|(?:add |new )?(?:a )?post-?it)(?: saying| that says| with| reading)?[:,]?\s+(.+)$/.exec(t);
  if (st && !/^(?:notes?|note app|app|window)$/.test(st[1])) return out('note', { kind: 'sticky', content: original.trim().slice(original.trim().length - st[1].length) });

  // ---- time, timers, reminders after a while
  if (/^(?:what(?:s| is) the time|what time is it|(?:tell me )?the time|time now|current time)$/.test(t)) return out('time');
  if (/^(?:what(?:s| is) (?:the )?(?:date|day)(?: today)?|what day is it|today'?s date)$/.test(t)) return out('time', { date: true });
  const tm = /^(?:set |start )?(?:a |an )?timer (?:for )?(\d+(?:\.\d+)?|an?|half an?) ?(hours?|minutes?|mins?|seconds?|secs?)(?: (?:for|to|called) (.+))?$|^remind me in (\d+(?:\.\d+)?|an?|half an?) ?(hours?|minutes?|mins?|seconds?|secs?)(?: to| about)? (.+)$/.exec(t);
  if (tm) {
    const n0 = tm[1] || tm[4];
    const unit = tm[2] || tm[5];
    const n = /^an?$/.test(n0) ? 1 : /^half/.test(n0) ? 0.5 : Number(n0);
    const minutes = /^h/.test(unit) ? n * 60 : /^s/.test(unit) ? n / 60 : n;
    return out('timer', { minutes, label: (tm[3] || tm[6] || '').trim() || 'Timer' });
  }

  // ---- delete a task
  const tdel = /^(?:delete|remove|drop|erase)\s+(?:the\s+)?task\s+(?:number\s+)?(.+)$/.exec(t);
  if (tdel) {
    const n = /^#?(\d+)$/.exec(tdel[1].trim());
    return out('taskdelete', n ? { index: Number(n[1]) - 1 } : { match: tdel[1].trim() });
  }

  // ---- whole-app file (.omniws)
  if (/\b(export|save|download|backup|back up)\b.*\b(workspace|everything|whole app|all|omniws)\b(?!.*\b(word|excel|powerpoint|csv|json|calendar)\b)/.test(t) && !/\bcloud\b/.test(t)) return out('exportws');
  if (/\b(import|open|load|restore)\b.*\b(workspace file|omniws|backup|workspace from file)\b/.test(t)) return out('importws');

  // ---- AI: "ask ai …", "hey omni …", "computer, …"
  const ask = /^(?:ask (?:the )?(?:ai|agent|computer|omnistack)|hey omni|computer|agent)[,:]?\s+(.+)$/.exec(original.toLowerCase().trim());
  if (ask) return out('ask', { prompt: original.trim().slice(original.trim().length - ask[1].length) });
  if (/^(?:open |show |new )?(?:ai studio|ai settings|ai components?|new ai component|mcp servers?|api keys?)$/.test(t)) return out('open', { kind: 'aistudio' });
  // Live view: the camera and Omnistack's eyes ("what am I looking at", "read this")
  if (/^(?:open |show |start |new )?(?:the )?(?:live view|live camera|camera view|vision mode|live vision)$/.test(t)) return out('open', { kind: 'liveview' });
  if (/^(?:hey omni,? )?(?:what am i looking at|what(?:'s| is) in front of me|what do you see|what can you see|describe what you see|describe (?:this|the view|my view|what i see)|look at this|what is (?:this|that)(?: thing)?|read (?:this|that|it)(?: (?:out|aloud|to me))?|what does (?:this|that|it) say|translate (?:this|that)(?: sign| text| menu| page)?|identify (?:this|that))[?.!]*$/.test(t)) return out('look', { prompt: original.trim() });
  // glasses (HUD) mode: a small, high-contrast, voice-first screen for smart glasses
  if (/^(?:start |enter |turn on |switch to )?(?:glasses|hud|heads[- ]up|smart glasses) (?:mode|view|display)(?: on)?$/.test(t)) return out('hud', { on: true });
  if (/^(?:exit|leave|stop|turn off|close) (?:the )?(?:glasses|hud|heads[- ]up) (?:mode|view)$|^(?:glasses|hud) (?:mode|view) off$|^normal (?:mode|view)$/.test(t)) return out('hud', { on: false });
  // ---- ship view: inside (a thin hull with computing consoles) or outside (nothing but space)
  if (/^(?:(?:switch to|go to|show|show me|turn on|enable) )?(?:the )?(?:inside|interior|bridge|cockpit|ship) (?:view|mode)(?: on)?$|^(?:go )?(?:inside|back inside|into) the ship$|^(?:show|turn on|bring back) (?:the )?(?:ship|hull|consoles?|computing consoles?)(?: frame)?$|^ship (?:frame|consoles?) on$/.test(t)) return out('ship', { on: true });
  if (/^(?:(?:switch to|go to|show|show me|turn on|enable) )?(?:the )?(?:outside|exterior|open space|space|universe) (?:view|mode)(?: on)?$|^(?:go )?(?:outside|out of) the ship$|^(?:hide|clear|clear out|remove|turn off) (?:the )?(?:ship|hull|consoles?|computing consoles?)(?: frame)?$|^ship (?:frame|consoles?|view) off$|^(?:full|pure|only) (?:universe|space)$/.test(t)) return out('ship', { on: false });
  if (/^(?:toggle|switch) (?:the )?ship(?: view)?$|^toggle (?:inside|outside) view$/.test(t)) return out('ship', { toggle: true });
  // Sign talk: hand signs as messages and actions
  if (/^(?:open |show |start |begin |launch |enter |new )?(?:the )?(?:sign talk|sign language|sign mode|signing|sign chat|hand talk|gesture talk|talk with (?:my )?hands)$/.test(t)) return out('open', { kind: 'signtalk' });
  // Voice mode: a spoken conversation with Omnistack (before "start voice" = always listen)
  // the REST API console (AI Studio → REST API)
  // ---- autonomous agents: the AI carries whole jobs through without asking (removing still asks)
  if (/^(?:turn |switch )off (?:the )?(?:fully )?(?:autonomous|autonomy|autopilot)(?: mode| agents?| ai)?$|^(?:the )?(?:fully )?(?:autonomous|autonomy|autopilot)(?: mode| agents?| ai)? off$|^(?:stop|end|exit) (?:the )?(?:autonomous|autonomy|autopilot)(?: mode)?$|^(?:the )?(?:ai|agents?) (?:should )?ask (?:me )?first$/.test(t)) return out('aiautonomy', { on: false });
  if (/^(?:turn |switch )on (?:the )?(?:fully )?(?:autonomous|autonomy|autopilot)(?: mode| agents?| ai)?$|^(?:the )?(?:fully )?(?:autonomous|autonomy|autopilot)(?: mode| agents?| ai)?(?: on)?$|^(?:go |be )?fully autonomous$|^(?:let )?(?:the )?(?:ai|agents?) work (?:on (?:its|their) own|autonomously|alone)$/.test(t)) return out('aiautonomy', { on: true });
  if (/^(?:open |show |start )?(?:the )?(?:omnistack )?(?:rest )?api (?:console|tester|explorer|playground)$|^(?:open |show )?(?:the )?omnistack (?:rest )?api$|^test (?:the )?(?:omnistack )?(?:rest )?api$|^(?:open |show )?(?:the )?rest api$/.test(t)) return out('open', { kind: 'aistudio', tab: 'api' });
  if (/^(?:open |show |start |begin |launch |enter |new )?(?:the )?(?:voice mode|voice chat|voice conversation|talk mode|conversation mode)$|^(?:let'?s )?(?:talk|chat) (?:to|with) (?:omnistack|the ai|ai|the computer)$/.test(t)) return out('open', { kind: 'voicemode' });

  // ---- digital twin (AR avatar that works on tasks while you are away)
  const TWIN = '(?:my\\s+)?(?:digital\\s+|ar\\s+)?(?:twin|avatar|double|digital me|digital human|android)';
  if (new RegExp(`^(?:open |show |start |new )?${TWIN}$`).test(t)) return out('open', { kind: 'twin' });

  // ---- AR studio: a photo becomes a 3D element that lives on the board (and in the room, in AR)
  if (/^(?:open |show |start |new |launch )?(?:the )?(?:ar|3d|ar 3d|3d ar|augmented reality|hologram|holo|photo to 3d|image to 3d|3d (?:photo|image|model|object|element|hologram))(?: app| studio| viewer| maker| mode)?$/.test(t)) return out('open', { kind: 'ar3d' });
  if (/^(?:make|turn|convert|create|build)\s+(?:a |an |this |my |the )?(?:photo|image|picture|pic)\s+(?:in)?to\s+(?:a\s+)?(?:3d|ar|hologram)\b/.test(t) || /^(?:make|create|build)\s+(?:a |an )?3d\s+(?:element|object|model|hologram)\b/.test(t)) return out('open', { kind: 'ar3d' });
  if (/^(?:place|put|show|view)\s+(?:it |the (?:model|element|object|hologram) )?in (?:ar|my room|the room|real world)$/.test(t) || /^(?:start|enter) ar$/.test(t)) return out('ar3dmode', { mode: 'ar' });
  if (/^(?:export|download|save)\s+(?:the\s+)?(?:3d|glb|model|ar model)(?:\s+(?:model|file|as glb))?$/.test(t)) return out('ar3dexport');
  const asg = new RegExp(`^(?:assign|give|delegate|hand(?: over)?|send)\\s+(?:the\\s+)?(?:task\\s+)?(.+?)\\s+to\\s+${TWIN}$`).exec(t);
  if (asg) return out('twinassign', { match: /^(all|all (?:the )?(?:open )?tasks|everything|my tasks)$/.test(asg[1]) ? 'all' : asg[1].replace(/^(?:task|the task)\s+/, '') });
  if (/^(approve|accept|allow|confirm)\b/.test(t) && (/\b(twin|avatar|double|digital|android)\b/.test(t) || /^(approve|accept)( all| everything)?$/.test(t))) return out('twinapprove', { all: /\b(all|everything)\b/.test(t) });
  if (new RegExp(`\\b${TWIN}\\b`).test(t)) {
    if (/\b(auto|automatic(?:ally)?|without (?:my )?approval|on (?:its|your) own|no approval|finish (?:it|them) yourself)\b/.test(t)) return out('twinmode', { mode: 'auto' });
    if (/\b(ask (?:me )?first|wait for (?:my )?approval|approval mode|need approval|check with me)\b/.test(t)) return out('twinmode', { mode: 'approve' });
    if (/\b(status|report|progress|what did)\b/.test(t)) return out('twinstatus');
  }

  // ---- clear, close, reset (reset asks to be confirmed: it erases the board's content)
  if (/^(?:clear|close|remove|clean(?: up)?|empty)(?: out)? (?:everything|all(?: (?:the )?(?:windows|apps))?|the (?:board|workspace|screen|desk)|board|workspace|screen)$|^close (?:all|everything)(?: (?:the )?(?:windows|apps))?$|^clear all$/.test(t)) return out('closeall');
  if (/^close (?:all )?(?:the )?others?(?: windows| apps)?$|^close other (?:windows|apps)$|^close (?:all )?but this(?: one)?$/.test(t)) return out('closeall', { keepFocus: true });
  if (/^(?:confirm|yes,? (?:please )?)(?: the)? (?:reset|wipe|erase)(?: everything| it| all)?$|^reset confirmed$|^confirm$/.test(t)) return out('reset', { confirmed: true });
  if (/^(?:reset|reset everything|reset (?:the )?(?:app|workspace|board|all)|start (?:over|fresh|again|from scratch)|factory reset|wipe (?:everything|the board|all)|erase everything|new workspace|fresh workspace)$/.test(t)) return out('reset');
  // after opening a shared link: bring your own board back
  if (/\b(?:restore|bring back|go back to|undo)\b.*\b(?:previous|my|old|own|earlier)\s+(?:workspace|board)\b/.test(t)) return out('restorews');
  // share: a lifetime link (default) or the cloud link, with its QR code
  if (/\bq ?r(?: code)?\b|\b(?:share|send|copy)\b.*\b(?:cloud|lifetime|permanent) link\b/.test(t)) return shareOut(t);
  if (/^(?:clear|erase|wipe|clean) (?:the )?(?:whiteboard|ink|drawings?|strokes|sketch(?:es)?|diagram)$/.test(t)) return out('clearink');
  if (/^(?:clear|dismiss|hide) (?:the |all )?(?:notifications|toasts|messages|alerts)$/.test(t)) return out('cleartoasts');
  if (/^(?:clear|erase) (?:the )?(?:command )?(?:log|history)$/.test(t)) return out('clearlog');

  // ---- stack view: one vertical column of full-width apps, in categories; board view: the infinite board
  const cat = /^(?:show|stack|view)(?: only| me)?(?: the| my)? (office|create|creative|data|ai|help) (?:apps|category|stack)$|^stack (office|create|data|ai|help)$/.exec(t);
  if (cat) return out('layout', { mode: 'stack', cat: (cat[1] || cat[2]) === 'creative' ? 'create' : cat[1] || cat[2] });
  if (/^(?:(?:vertical|linear|list|column|single column|stack(?:ed)?)(?: stack)? (?:view|mode|layout)|(?:vertical|linear) stack|stack (?:it|them|the apps|everything|apps)|(?:switch to|show|go to) (?:the )?(?:stack|vertical|linear)(?: view)?|stack all categories|one column)$/.test(t)) return out('layout', { mode: 'stack', cat: 'all' });
  if (/^(?:(?:board|canvas|infinite board|free|spatial|space) (?:view|mode|layout)|(?:switch to|show|go to|back to) (?:the )?(?:infinite )?board(?: view)?|exit (?:the )?stack(?: view)?|unstack)$/.test(t)) return out('layout', { mode: 'board' });

  // ---- templates (business analyst / product library) and AI flow diagrams
  const tpl = /^(?:(?:use|open|new|find|show|get|search)\s+)?(?:a |an |the )?(?:template (?:for |called |named )?(.+)|(.+?) templates?)$/.exec(t);
  if (tpl && !/^(?:(?:use|open|new|find|show|get|search) )?(?:the|my|all|business|product|biz|ba|office|business analyst|business product|ootw)?$|^(?:use|open|new|find|show|get|search)$/.test((tpl[1] || tpl[2] || '').trim())) return out('template', { q: (tpl[1] || tpl[2]).replace(/^(?:a|an|the)s+/, '').trim() });
  const dia = /^(?:design|draw|make|create|generate|build)\s+(?:me\s+)?(?:a |an )?(?:ai |custom |new )?(?:flow ?(?:chart|diagram)|process (?:flow|diagram|map)|diagram|flowchart)(?: (?:for|of|about|showing) (.+))?$/.exec(t);
  if (dia) return out('aidiagram', { brief: dia[1] ? original.trim().slice(original.trim().length - dia[1].length) : '' });

  // ---- Kaggle
  const kg = /^(?:open |show |new |create |start |browse |search )?(?:my |a |the )?kaggle(?: (notebooks?|notebook|script|competitions?|datasets?|models?|benchmarks?|account|token))?$|^(?:new|create|start) (?:a )?(?:kaggle |jupyter |python )?(notebook|script)$/.exec(t);
  if (kg) {
    const w = kg[1] || kg[2] || '';
    const page = /^comp/.test(w) ? 'competitions' : /^data/.test(w) ? 'datasets' : /^model/.test(w) ? 'models' : /^bench/.test(w) ? 'benchmarks' : /^(account|token)/.test(w) ? 'account' : 'notebooks';
    return out('kaggle', { page, fresh: /^(?:new|create|start)\b/.test(t) && /notebook|script/.test(w) });
  }

  // ---- lattice boxes: lock / unlock
  const lat = /^(lock|unlock|open|seal|fold|unfold)\s+(?:the\s+)?(?:lattice(?: box)?|box)(?:\s+(.+))?$/.exec(t);
  if (lat) return out(/^(lock|seal|fold)$/.test(lat[1]) ? 'lock' : 'unlock', { name: lat[2] || null });
  if (/^(?:new|create|make|add) (?:a )?lattice(?: box)?(?: (?:called|named) (.+))?$/.test(t)) return out('lattice', { name: (/(?:called|named) (.+)$/.exec(t) || [])[1] || null });

  // ---- cosmic themes
  const th = /\b(universe|galaxy|galactic|multiverse|omniverse|nebula|aurora|northern lights|black ?hole|pulsar|neutron star|deep ?field|hubble|solar|sun|cosmic ?web|comet)\b(?: (?:mode|theme|view|background))?$/.exec(t);
  if (th && /\b(theme|mode|view|background|travel|warp|go|switch|set)\b|^(universe|galaxy|multiverse|omniverse|nebula|aurora|black ?hole|pulsar|deep ?field|solar|cosmic ?web|comet)$/.test(t)) {
    const w = th[1].replace(/\s+/g, '');
    const theme = { galactic: 'galaxy', northernlights: 'aurora', neutronstar: 'pulsar', hubble: 'deepfield', sun: 'solar' }[w] || w;
    return out('theme', { theme });
  }

  // ---- export to an office format
  const ex = /\b(?:export|download|save)\b.*?\b(word|docx|excel|xlsx|spreadsheet|powerpoint|pptx|slides|csv|json|ics|ical|calendar)\b/.exec(t);
  if (ex) {
    const format = { word: 'docx', docx: 'docx', excel: 'xlsx', xlsx: 'xlsx', spreadsheet: 'xlsx', powerpoint: 'pptx', pptx: 'pptx', slides: 'pptx', csv: 'csv', json: 'json', ics: 'ics', ical: 'ics', calendar: 'ics' }[ex[1]];
    return out('export', { format });
  }

  // ---- the app orb / sidebar ("show apps", "fold", "unfold"): the one shared shell control
  if (/^(?:show|open|unfold|expand|reveal)(?: (?:the|all|my))? (?:apps|app (?:bar|menu|drawer)|sidebar|side bar|dock|launcher|menu)$|^unfold$|^apps$/.test(t)) return out('dock', { open: true });
  if (/^(?:hide|close|fold|collapse)(?: (?:the|all|my))? (?:apps|app (?:bar|menu|drawer)|sidebar|side bar|dock|launcher|menu)$|^fold( up)?$/.test(t)) return out('dock', { open: false });
  if (/^toggle (?:the )?(?:apps|dock|sidebar|menu)$/.test(t)) return out('dock', { toggle: true });
  const side = /^(?:(?:put|move|show|place|dock)\s+)?(?:the\s+)?(?:apps?(?: menu)?|menu|dock|sidebar|side bar|launcher)\s+(?:on|to|at)?\s*(?:the\s+)?(left|right|top|bottom)(?: side)?$/.exec(t);
  if (side) return out('dockside', { side: side[1] });

  // ---- one app by name: "open calendar", "close notes", "minimize docs", "maximize sheets",
  // "full screen slides", "restore tasks", "switch to the whiteboard"
  const wn = parseWindowCommand(t);
  if (wn) return out(wn.op === 'open' ? 'open' : 'window', wn.op === 'open' ? { kind: wn.kind, reuse: true } : wn);

  // ---- calendar and tasks (meaning: voice)
  // an explicit "add/new ... task X" is a task even when X sounds like a meeting ("review", "call")
  const explicitTask = /^(?:add|new|create)\s+(?:an?\s+)?(?:\w+[\s-]+(?:priority\s+)?)?(?:task|to ?do)\b/.test(t) ? parseTask(t, original) : null;
  if (explicitTask) return explicitTask;
  const sched = parseSchedule(t, original);
  if (sched) return sched;
  const task = parseTask(t, original);
  if (task) return task;

  // ---- hand mode by keyboard palette ("hand mode zoom")
  const hm = /\bhand ?mode\s+(select|move|zoom|scroll|draw)\b/.exec(t);
  if (hm) return out('handmode', { mode: hm[1] });

  // ---- "new sheet", "open a chart": short window commands win over data intents
  const win = /^(?:new|open|create|add|launch|show)\s+(?:a |an |the |new |my )?(\w+)(?: window| app)?$/.exec(t);
  if (win) {
    for (const [re, kind] of KINDS) if (re.test(win[1])) return out('open', { kind });
  }

  // ---- app / mode control
  const sens = /\bsensitiv\w*\b.*\b(low|medium|middle|normal|high)\b|\b(low|medium|middle|normal|high)\b\s+(?:hand\s+|gesture\s+)?sensitiv/.exec(t);
  if (sens) {
    const w = sens[1] || sens[2];
    return out('handsens', { level: w === 'low' ? 'low' : w === 'high' ? 'high' : 'medium' });
  }
  if (/\b(voice|microphone|mic|listening)\b.*\b(off|stop)\b|\bstop listening\b/.test(t)) return out('voice', { on: false });
  if (/^(stop|cancel|never ?mind)\b/.test(t)) return out('cancel');
  if (/\bundo\b/.test(t)) return out('undo');
  if (/\bredo\b/.test(t)) return out('redo');
  if (/\b(hands?|gestures?|camera)\b.*\b(on|start|enable)\b|\b(start|enable|turn on)\b.*\b(hands?|gestures?|camera)\b/.test(t)) return out('hands', { on: true });
  if (/\b(hands?|gestures?|camera)\b.*\b(off|stop|disable)\b|\b(stop|disable|turn off)\b.*\b(hands?|gestures?|camera)\b/.test(t)) return out('hands', { on: false });
  // always-on voice: keeps listening (and is remembered) until "voice off" / "stop listening"
  if (/\b(voice|microphone|mic|listening)\b.*\b(on|start|enable)\b|\b(start|enable|turn on)\b.*\b(voice|microphone|mic|listening)\b|\b(always|keep) listen(ing)?\b|\blisten(ing)? always\b/.test(t)) return out('voice', { on: true });
  if (/\b(dark|night) (mode|theme)\b/.test(t)) return out('theme', { theme: 'universe' });
  if (/\b(light|day) (mode|theme)\b/.test(t)) return out('theme', { theme: 'light' });
  if (/^(help|what can i say|commands)\b/.test(t)) return out('help');

  // ---- board navigation
  if (/\b(zoom in|closer|bigger)\b/.test(t)) return out('zoom', { dir: 'in' });
  if (/\b(zoom out|farther|smaller)\b/.test(t)) return out('zoom', { dir: 'out' });
  if (/\b(fit|show all|overview|reset (view|zoom)|home)\b/.test(t)) return out('zoom', { dir: 'fit' });
  const pan = /\b(?:pan|move|scroll|go)\s+(left|right|up|down)\b/.exec(t);
  if (pan) return out('pan', { dir: pan[1] });
  const arr = /\b(?:arrange|layout|lay out|organi[sz]e|tidy)\b.*?\b(grid|ring|circle|stack|cascade|rack|row|spiral)\b/.exec(t) || /\b(grid|ring|circle|stack|cascade|rack|spiral) (?:layout|view)\b/.exec(t);
  if (arr) {
    const mode = { circle: 'ring', cascade: 'stack', row: 'rack' }[arr[1]] || arr[1];
    return out('arrange', { mode });
  }
  if (/\b(arrange|organi[sz]e|tidy)\b/.test(t)) return out('arrange', { mode: 'grid' });
  if (/\b(close|remove) (this|the)? ?(window|app|it)\b|^close$/.test(t)) return out('close');
  if (/\b(exit|leave|close) full ?screen\b/.test(t)) return out('fullscreen', { on: false });
  if (/\bfull ?screen\b/.test(t)) return out('fullscreen', { on: true });
  if (/\bminimi[sz]e( all)?\b/.test(t)) return out('minimize', { all: /\ball\b/.test(t) });
  if (/\b(restore|unminimi[sz]e)( all)?( windows?)?\b/.test(t)) return out('restore', { all: /\ball\b/.test(t) });
  if (/\bmaximi[sz]e\b/.test(t)) return out('maximize');
  if (/\bnext window\b|\bfocus next\b/.test(t)) return out('focus', { dir: 'next' });
  if (/\b(previous|last) window\b/.test(t)) return out('focus', { dir: 'prev' });

  // ---- data
  const virt = /\b(?:virtual|generate|create)\b.*?\b(ap|gp|hp|arithmetic|geometric|harmonic)\b(?:\s+(?:progression|sequence|series))?(?:\s+(?:start(?:ing)?(?:\s+at)?\s+)?(-?\d+(?:\.\d+)?))?(?:\s+(?:step|ratio|by|times)?\s*(-?\d+(?:\.\d+)?))?.*?(\d+(?:\.\d+)?(?:e\d+)?)\s*(?:rows?|values?|terms?|items?)?$/.exec(t);
  if (virt) {
    const fam = { arithmetic: 'AP', geometric: 'GP', harmonic: 'HP' }[virt[1]] || virt[1].toUpperCase();
    const a = virt[2] ?? '1';
    const b = virt[3] ?? (fam === 'GP' ? '2' : '1');
    return out('virtual', { spec: `${fam} ${a} ${b} ${virt[4]}` });
  }
  if (/\b(demo|sample|example) (data|dataset|sales)\b|\bload demo\b/.test(t)) return out('demo');
  if (/\b(import|upload|open file|load file|load csv)\b/.test(t)) return out('open', { kind: 'import' });
  if (/\b(save|sync|store)\b/.test(t)) return out('save');
  if (/\b(share|publish|link)\b/.test(t)) return shareOut(t);
  if (/\b(export|download)\b/.test(t)) return out('export');
  if (/\b(compress|compression|rules|encode)\b/.test(t)) return out('compress', { column: columnPhrase(t, columns) });

  const corr = /\b(?:correlat\w*|compare|relationship)\b\s+(?:between\s+)?(.+?)\s+(?:and|with|vs|versus|to)\s+(.+)$/.exec(t);
  if (corr) return out('correlate', { a: matchColumn(corr[1], columns), b: matchColumn(corr[2], columns) });
  const fc = /\b(?:forecast|predict|extrapolate|project)\b(?:.*?\bnext\s+(\d+))?/.exec(t);
  if (fc) return out('forecast', { n: fc[1] ? Number(fc[1]) : 10, column: columnPhrase(t, columns) });
  if (/\b(trend|regression|slope|growth)\b/.test(t)) return out('trend', { column: columnPhrase(t, columns) });
  if (/\b(histogram|distribution|spread)\b/.test(t)) return out('histogram', { column: columnPhrase(t, columns) });
  const grp = /\b(?:group|break ?down|split)\b.*?\b(?:by|per)\s+([a-z0-9_\- ]+?)(?:\s|$)/.exec(t);
  if (grp) {
    const by = matchColumn(grp[1], columns);
    const rest = t.replace(/\b(?:by|per)\s+[a-z0-9_\- ]+$/, '');
    const of = columnPhrase(rest, columns.filter((c) => c !== by));
    return out('groupby', { by, column: of });
  }
  const q = /\b(\d{1,2})(?:st|nd|rd|th)? (?:percentile|quantile)\b/.exec(t) || /\bp(\d{1,2})\b/.exec(t);
  if (q) return out('stat', { op: 'quantile', q: Number(q[1]) / 100, column: columnPhrase(t, columns), ...rowRange(t) });
  const find = /\b(?:find|search|where is|locate|look for)\s+(-?\d+(?:\.\d+)?)/.exec(t);
  if (find) return out('find', { value: Number(find[1]), column: columnPhrase(t, columns) });
  const kth = /\b(\d+)(?:st|nd|rd|th) (smallest|largest|lowest|highest)\b/.exec(t);
  if (kth) return out('stat', { op: /small|low/.test(kth[2]) ? 'kth' : 'kthLargest', k: Number(kth[1]) - 1, column: columnPhrase(t, columns) });
  for (const [re, op] of STAT_WORDS) {
    if (re.test(t)) return out('stat', { op, column: columnPhrase(t, columns), ...rowRange(t) });
  }
  if (/\b(describe|analy[sz]e|summari[sz]e|summary|insights?|statistics|stats)\b/.test(t)) return out('describe', { column: columnPhrase(t, columns) });
  if (/\b(chart|plot|graph|visuali[sz]e|draw)\b/.test(t)) return out('chart', { column: columnPhrase(t, columns) });

  // ---- open windows
  if (/\b(new|open|create|add|show|launch)\b/.test(t)) {
    for (const [re, kind] of KINDS) if (re.test(t)) return out('open', { kind });
  }
  for (const [re, kind] of KINDS) if (new RegExp(`^${re.source}$`).test(t)) return out('open', { kind }, 0.6);

  // ---- dictation fallback for notes
  return out('dictate', { content: original }, 0.3);
}

/** Spoken app names -> window kind. Anchored: the whole name must match. */
const APP_NAMES = [
  [/^(?:ai chat|ai|chat|agent|ai agent)$/, 'ai'],
  [/^(?:ai studio|studio|ai settings|api keys?)$/, 'aistudio'],
  [/^(?:voice mode|voice chat|talk mode)$/, 'voicemode'],
  [/^(?:sign talk|sign language)$/, 'signtalk'],
  [/^(?:live view|camera view|live camera)$/, 'liveview'],
  [/^(?:(?:digital |ar )?twin|avatar)$/, 'twin'],
  [/^(?:ar studio|ar|3d|ar 3d|3d studio|hologram)$/, 'ar3d'],
  [/^(?:lattice box|lattice)$/, 'lattice'],
  ...KINDS.map(([re, kind]) => [new RegExp(`^${re.source}$`), kind]),
];

/** "the calendar app" -> 'calendar'; null when it is not an app name. O(apps). */
export function appKind(name) {
  const n = String(name || '').toLowerCase().trim().replace(/^(?:the|my|this|that)\s+/, '').replace(/\s+(?:app|application|window|apps|windows)$/, '').trim();
  if (!n) return null;
  for (const [re, kind] of APP_NAMES) if (re.test(n)) return kind;
  return null;
}

const WIN_VERBS = [
  [/^(?:open|launch|start|bring up)$/, 'open'],
  [/^(?:show|go to|switch to|focus|focus on|jump to)$/, 'focus'],
  [/^(?:close|quit|shut|exit)$/, 'close'],
  [/^(?:minimi[sz]e|hide)$/, 'minimize'],
  [/^(?:maximi[sz]e|expand|enlarge)$/, 'maximize'],
  [/^(?:full ?screen)$/, 'fullscreen'],
  [/^(?:restore|unminimi[sz]e|unhide)$/, 'restore'],
];
const NOT_A_NAME = /^(?:all|everything|it|this|that|this one|that one|window|windows|app|apps|others?|all (?:the )?(?:windows|apps)|full ?screen|(?:this|that|the|current|focused|active) (?:window|app|one))$/;

/**
 * A window command that names its app: {op, kind} (or {op, name} for a window's own title, for
 * the verbs that only act on an open window). null when the words are not that. O(apps).
 */
export function parseWindowCommand(t) {
  let m = /^(?:make |put |turn |show )?(?:the |my )?(.+?) (?:in |into |to )?full ?screen$/.exec(t);
  if (m && !/^(?:exit|leave|close|stop)\b/.test(m[1])) {
    const kind = appKind(m[1]);
    if (kind) return { op: 'fullscreen', kind };
  }
  m = /^(open|launch|start|bring up|show|go to|switch to|focus on|focus|jump to|close|quit|shut|exit|minimi[sz]e|hide|maximi[sz]e|expand|enlarge|full ?screen|restore|unminimi[sz]e|unhide)\s+(.+)$/.exec(t);
  if (!m) return null;
  const op = WIN_VERBS.find(([re]) => re.test(m[1]))[1];
  const rest = m[2].replace(/\s+(?:please|now)$/, '').trim();
  if (NOT_A_NAME.test(rest.replace(/^(?:the|my)\s+/, ''))) return null;
  const kind = appKind(rest);
  if (kind) return { op, kind };
  // a window by its own title ("close budget report"): only verbs that need an open window
  if (['close', 'minimize', 'maximize', 'fullscreen', 'restore'].includes(op) && /^[a-z0-9][a-z0-9 '\-]{1,40}$/.test(rest) && !/\b(?:screen|page|mode|view|theme|listening|voice|camera|hands?)\b/.test(rest)) return { op, name: rest.replace(/^(?:the|my)\s+/, '').replace(/\s+(?:window|app)$/, '') };
  return null;
}

/**
 * Screens and pages: "add new page", "add new screen", "new screen called research", "next screen",
 * "previous page", "go to screen 2", "page 3", "rename screen to plans", "delete this screen",
 * "show all screens". -> {op, level, n?, name?} or null.
 */
export function parseScreen(t, original = t) {
  let m;
  const nameOf = (s) => (s ? original.trim().slice(original.trim().length - s.length).trim() : null);
  if ((m = /^(?:(?:add|create|make|insert|open)(?: a| an)?(?: new)?|new|another) (screen|page)(?: (?:called|named|for) (.+))?$/.exec(t))) return { op: 'add', level: m[1], name: nameOf(m[2]) };
  if ((m = /^(?:(?:go to|switch to|show|open) (?:the )?)?(next|previous|prev|last) (screen|page)$/.exec(t))) return { op: m[1] === 'next' ? 'next' : 'prev', level: m[2] };
  if ((m = /^(?:(?:go to|switch to|show|open|jump to) (?:the )?)?(screen|page) (?:number )?(\d{1,3})$/.exec(t))) return { op: 'go', level: m[1], n: Number(m[2]) };
  if ((m = /^(?:go to|switch to|jump to) (?:the )?(screen|page) (?:called |named )?(.+)$/.exec(t))) return { op: 'go', level: m[1], name: nameOf(m[2]) };
  if ((m = /^(?:rename|call) (?:this |the )?(screen|page) (?:to |as )?(.+)$/.exec(t))) return { op: 'rename', level: m[1], name: nameOf(m[2]) };
  if ((m = /^(?:delete|remove|close) (?:this |the )?(screen|page)$/.exec(t))) return { op: 'remove', level: m[1] };
  if ((m = /^(?:show|list|see) (?:me )?(?:all |my |the )?(screens|pages)$|^(screens|pages)$/.exec(t))) return { op: 'list', level: (m[1] || m[2]).replace(/s$/, '') };
  return null;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MEETING = /\b(meeting|meet|call|sync|review|standup|stand-up|1:1|one on one|appointment|interview|demo|session|catch ?up|event)\b/;

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthOf = (w) => MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3)));

/**
 * The day in a sentence: "today", "tonight", "tomorrow", "day after tomorrow", "in 3 days",
 * "in 2 weeks", "next week", "friday", "next monday", "monday next week", "2026-12-24",
 * "on the 28th", "december 30", "30th of december", "30/12" (day/month) -> day spec.
 * One pass of fixed regexes over the sentence: O(n).
 */
export function parseDay(t) {
  let m;
  if (/\bday after tomorrow\b/.test(t)) return { offset: 2 };
  if (/\btoday\b|\btonight\b|\bthis (?:morning|afternoon|evening)\b/.test(t)) return { offset: 0 };
  if (/\btomorrow\b/.test(t)) return { offset: 1 };
  if ((m = /\bin (\d+) days?\b/.exec(t))) return { offset: Number(m[1]) };
  if ((m = /\bin (\d+) weeks?\b/.exec(t))) return { offset: 7 * Number(m[1]) };
  if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t))) return { date: `${m[1]}-${m[2]}-${m[3]}` };
  if ((m = new RegExp(`\\b${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(t))) return { month: monthOf(m[1]), dom: Number(m[2]) };
  if ((m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}\\b`).exec(t))) return { month: monthOf(m[2]), dom: Number(m[1]) };
  if ((m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t)) && Number(m[2]) <= 12 && Number(m[1]) <= 31) return { month: Number(m[2]) - 1, dom: Number(m[1]), ...(m[3] ? { year: Number(m[3].length === 2 ? `20${m[3]}` : m[3]) } : {}) };
  if ((m = /\b(?:on )?the (\d{1,2})(?:st|nd|rd|th)\b/.exec(t))) return { dom: Number(m[1]) };
  if ((m = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday) next week\b/.exec(t))) return { weekday: WEEKDAYS.indexOf(m[1]), next: true };
  if ((m = /\b(next |this |coming )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t))) return { weekday: WEEKDAYS.indexOf(m[2]), next: m[1] === 'next ' };
  if (/\bnext week\b/.test(t)) return { offset: 7 };
  return null;
}

const HOUR_WORDS = { noon: 12, midday: 12, midnight: 0 };

/** Zone words -> IANA zone (or a fixed offset for UTC/GMT). Abbreviations count only right after a time. */
const ZONE_ABBR = {
  utc: 'UTC', gmt: 'UTC', ist: 'Asia/Kolkata', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles', pt: 'America/Los_Angeles',
  est: 'America/New_York', edt: 'America/New_York', et: 'America/New_York', cst: 'America/Chicago', cdt: 'America/Chicago', ct: 'America/Chicago',
  mst: 'America/Denver', mdt: 'America/Denver', mt: 'America/Denver', bst: 'Europe/London', cet: 'Europe/Paris', cest: 'Europe/Paris',
  jst: 'Asia/Tokyo', kst: 'Asia/Seoul', sgt: 'Asia/Singapore', hkt: 'Asia/Hong_Kong', aest: 'Australia/Sydney', aedt: 'Australia/Sydney',
  gst: 'Asia/Dubai', sast: 'Africa/Johannesburg', nzst: 'Pacific/Auckland', nzdt: 'Pacific/Auckland', pkt: 'Asia/Karachi', wib: 'Asia/Jakarta',
};
const ZONE_NAMES = {
  pacific: 'America/Los_Angeles', eastern: 'America/New_York', central: 'America/Chicago', mountain: 'America/Denver', india: 'Asia/Kolkata', indian: 'Asia/Kolkata',
  london: 'Europe/London', uk: 'Europe/London', paris: 'Europe/Paris', berlin: 'Europe/Berlin', amsterdam: 'Europe/Amsterdam', madrid: 'Europe/Madrid', rome: 'Europe/Rome', zurich: 'Europe/Zurich',
  'new york': 'America/New_York', boston: 'America/New_York', toronto: 'America/Toronto', chicago: 'America/Chicago', denver: 'America/Denver', 'los angeles': 'America/Los_Angeles', 'san francisco': 'America/Los_Angeles', seattle: 'America/Los_Angeles', 'silicon valley': 'America/Los_Angeles',
  'sao paulo': 'America/Sao_Paulo', mexico: 'America/Mexico_City', tokyo: 'Asia/Tokyo', japan: 'Asia/Tokyo', seoul: 'Asia/Seoul', singapore: 'Asia/Singapore', 'hong kong': 'Asia/Hong_Kong', shanghai: 'Asia/Shanghai', beijing: 'Asia/Shanghai', china: 'Asia/Shanghai',
  sydney: 'Australia/Sydney', melbourne: 'Australia/Melbourne', auckland: 'Pacific/Auckland', dubai: 'Asia/Dubai', riyadh: 'Asia/Riyadh', karachi: 'Asia/Karachi', jakarta: 'Asia/Jakarta', nairobi: 'Africa/Nairobi', johannesburg: 'Africa/Johannesburg', lagos: 'Africa/Lagos', cairo: 'Africa/Cairo',
  mumbai: 'Asia/Kolkata', delhi: 'Asia/Kolkata', 'new delhi': 'Asia/Kolkata', bangalore: 'Asia/Kolkata', bengaluru: 'Asia/Kolkata', chennai: 'Asia/Kolkata', hyderabad: 'Asia/Kolkata', kolkata: 'Asia/Kolkata', pune: 'Asia/Kolkata', utc: 'UTC', gmt: 'UTC',
};
const NAME_RE = Object.keys(ZONE_NAMES).sort((a, b) => b.length - a.length).join('|');
const ABBR_RE = Object.keys(ZONE_ABBR).join('|');
const AFTER_TIME = '(?:\\d|am|pm|a\\.m\\.|p\\.m\\.|o ?clock|noon|midday|midnight)';
const title = (w) => w.replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Time zone in a sentence: "3 pm IST", "9am PST", "at 10 London time", "4 pm New York time",
 * "at 3 in Tokyo time", "noon Pacific", "UTC+5:30", "GMT-8" -> {zone, label} or {offset, label}
 * (offset in minutes east of UTC). null when the time is local. O(n) over the sentence.
 */
export function parseZone(t) {
  let m;
  if ((m = /\b(?:utc|gmt)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?\b/.exec(t))) {
    const off = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
    return { offset: off, label: 'UTC' + m[1] + m[2] + (m[3] ? ':' + m[3] : '') };
  }
  if ((m = new RegExp('\\b(?:in\\s+)?(?:the\\s+)?(' + NAME_RE + ')(?:\\s+(?:standard|daylight))?\\s+time\\b').exec(t))) return { zone: ZONE_NAMES[m[1]], label: title(m[1]) + ' time' };
  if ((m = new RegExp(AFTER_TIME + '\\s*(' + ABBR_RE + ')\\b').exec(t))) return { zone: ZONE_ABBR[m[1]], label: m[1].toUpperCase() };
  if ((m = new RegExp(AFTER_TIME + '\\s+(?:in\\s+)?(' + NAME_RE + ')\\b').exec(t))) return { zone: ZONE_NAMES[m[1]], label: title(m[1]) + ' time' };
  return null;
}

/** Drop a zone phrase from a title ("Review IST" -> "Review"). */
export function stripZone(s) {
  return s
    .replace(new RegExp('\\s+(?:in\\s+)?(?:' + NAME_RE + ')(?:\\s+time)?\\b', 'gi'), '')
    .replace(new RegExp('\\s+(?:' + ABBR_RE + ')$', 'i'), '')
    .replace(/\s+(?:utc|gmt)\s*[+-]\s*\d{1,2}(?::?\d{2})?/gi, '')
    .trim();
}


/**
 * The time in a sentence: "at 3pm", "3:30 pm", "at 15:30", "at 9 am", "noon", "midnight",
 * "half past 3", "quarter past 4", "quarter to 5", "at 9 in the evening", "this afternoon" ->
 * {h, m}; "in 2 hours" / "in 45 minutes" -> {in: minutes}. A bare "at 3" means 3 pm (office hours).
 */
export function parseTime(t) {
  let m;
  if ((m = /\bin (\d+(?:\.\d+)?|an?|half an?) (hours?|minutes?|mins?)\b/.exec(t)) && !/\bfor (\d+|an?) (hours?|minutes?)/.test(m[0])) {
    const n = /^an?$/.test(m[1]) ? 1 : /^half/.test(m[1]) ? 0.5 : Number(m[1]);
    return { in: Math.round(/^h/.test(m[2]) ? n * 60 : n) };
  }
  if ((m = /\b(?:at )?(noon|midday|midnight)\b/.exec(t))) return { h: HOUR_WORDS[m[1]], m: 0 };
  const pmCue = /\b(?:in the (?:afternoon|evening)|at night|tonight|this (?:afternoon|evening)|pm|p\.m\.)\b/.test(t);
  const amCue = /\b(?:in the morning|this morning|am|a\.m\.)\b/.test(t);
  const fix = (h) => (pmCue && h < 12 ? h + 12 : amCue && h === 12 ? 0 : !pmCue && !amCue && h >= 1 && h <= 7 ? h + 12 : h);
  if ((m = /\bhalf past (\d{1,2})\b/.exec(t))) return { h: fix(Number(m[1])), m: 30 };
  if ((m = /\bquarter past (\d{1,2})\b/.exec(t))) return { h: fix(Number(m[1])), m: 15 };
  if ((m = /\bquarter to (\d{1,2})\b/.exec(t))) return { h: fix((Number(m[1]) + 23) % 24 || 12), m: 45 };
  m = /\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|o ?clock)?(?!\s*(?:rows?|minutes?|hours?|mins?|days?|weeks?))\b/.exec(t) || /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=\s|$)/.exec(t) || /\b(\d{1,2}):(\d{2})\b()/.exec(t);
  if (!m) {
    if (/\bthis morning\b|\bin the morning\b/.test(t)) return { h: 9, m: 0 };
    if (/\bthis afternoon\b|\bin the afternoon\b/.test(t)) return { h: 14, m: 0 };
    if (/\bthis evening\b|\bin the evening\b/.test(t)) return { h: 18, m: 0 };
    if (/\btonight\b/.test(t)) return { h: 19, m: 0 };
    return null;
  }
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = m[3] && /^[ap]/.test(m[3]) ? m[3][0] : null;
  if (h > 23 || min > 59) return null;
  if (ap === 'p' && h < 12) h += 12;
  else if (ap === 'a' && h === 12) h = 0;
  else if (!ap) h = fix(h);
  return { h, m: min };
}

/** "for 30 minutes", "for an hour", "for 1.5 hours", "for 2 hours 15 minutes" -> minutes. */
export function parseDuration(t) {
  let m;
  if (/\bfor (an|a|one) hour\b/.test(t)) return 60;
  if (/\bfor (half an hour|a half hour|30 min)\b/.test(t)) return 30;
  if ((m = /\bfor (\d+(?:\.\d+)?) ?(?:hours?|hrs?|h)\b(?: (?:and )?(\d+) ?(?:minutes?|mins?|m)\b)?/.exec(t))) return Math.round(Number(m[1]) * 60 + Number(m[2] || 0));
  if ((m = /\bfor (\d+) ?(?:minutes?|mins?|m)\b/.exec(t))) return Number(m[1]);
  return null;
}

/** "every week for 10 weeks", "daily", "every weekday", "every monday" -> {every: 'day'|'weekday'|'week', count}. */
export function parseRepeat(t) {
  let every = null;
  if (/\b(every weekday|each weekday|weekdays|every working day|every business day|monday to friday)\b/.test(t)) every = 'weekday';
  else if (/\b(daily|every ?day|each day)\b/.test(t)) every = 'day';
  else if (/\b(weekly|every week|each week|every (sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/.test(t)) every = 'week';
  if (!every) return null;
  const m = /\bfor (\d+) (days?|weeks?|times|occurrences)\b/.exec(t);
  return { every, count: m ? Number(m[1]) : every === 'week' ? 12 : 10 };
}

function parseSchedule(t, original) {
  const free = /\b(free (slot|time)|when am i free|find (a )?(time|slot)|available slot|availability)\b/.test(t);
  if (free) return { intent: 'freeslot', text: original, confidence: 0.85, day: parseDay(t) || { offset: 0 }, minutes: parseDuration(t) || 30 };
  if (/\b(agenda|my (calendar|schedule|day)|whats on|what is on|next meeting|upcoming meetings?)\b/.test(t) && !/\b(schedule|book)\b.*\b(meeting|call)\b/.test(t)) {
    return { intent: 'agenda', text: original, confidence: 0.85, day: parseDay(t) };
  }
  const cancel = /^(?:cancel|delete|remove)\s+(?:the\s+)?(?:meeting|call|event)\s*(.*)$/.exec(t);
  if (cancel) return { intent: 'unschedule', text: original, confidence: 0.85, title: cancel[1].replace(/^(with|the|about|called)\s+/, '').trim() || null };
  if (!/^(?:schedule|book|set up|setup|plan|put|add|create|new)\b/.test(t) || !MEETING.test(t)) return null;
  const withM = /\bwith ([a-z][a-z .'-]*?)(?=\s+(?:about|on|at|for|tomorrow|today|tonight|this|day after|next|every|daily|weekly|half|quarter|noon|midday|midnight|in \d|in an?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d)\b|$)/.exec(t);
  const about = /\b(?:about|on the topic of|called|titled|named|re)\s+(.+?)(?=\s+(?:with|on|at|for|tomorrow|today|tonight|this|day after|next|every|daily|weekly|half|quarter|noon|midday|midnight|in \d|in an?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|$)/.exec(t);
  const kind = (MEETING.exec(t) || [])[1] || 'meeting';
  const people = withM ? withM[1].split(/\s*(?:,|\band\b)\s*/).map((p) => p.trim()).filter(Boolean).map((p) => p.replace(/\b\w/g, (c) => c.toUpperCase())) : [];
  const title = about ? about[1].replace(/\b\w/, (c) => c.toUpperCase()) : people.length ? `${kind[0].toUpperCase()}${kind.slice(1)} with ${people.join(', ')}` : `${kind[0].toUpperCase()}${kind.slice(1)}`;
  const time = parseTime(t);
  const zone = time && time.in === undefined ? parseZone(t) : null;
  return { intent: 'schedule', text: original, confidence: 0.9, title: zone ? stripZone(title) : title, with: people.map(stripZone).filter(Boolean), day: parseDay(t), time: zone ? { ...time, ...zone } : time, minutes: parseDuration(t) || 30, repeat: parseRepeat(t) };
}

function parseTask(t, original) {
  let m;
  // "add task X", "add a high priority task X", "new urgent task X"
  const lead = /^(?:(?:add|new|create)\s+(?:an?\s+)?(?:(high|urgent|important|low)(?:[\s-]+priority)?\s+)?(?:task|to ?do)|remind me to|to ?do|task)[:\s]+(.+)$/;
  if ((m = lead.exec(t)) && !/^(list|lists|app|window)$/.test(m[2])) {
    const body = m[2];
    const due = parseDay(body);
    const lvl = m[1] || (/\b(urgent|asap|high priority|important)\b/.test(body) ? 'high' : /\blow priority\b/.test(body) ? 'low' : '');
    const priority = lvl === 'low' ? 'low' : lvl ? 'high' : 'normal';
    const clean = original
      .replace(/^\s*(?:(?:add|new|create)\s+(?:an?\s+)?(?:(?:high|urgent|important|low)(?:[\s-]+priority)?\s+)?(?:task|to ?do)|remind me to|to ?do|task)[:\s]+/i, '')
      .replace(/\s+(by |on |due )?(today|tomorrow|next \w+|(?:on )?\d{4}-\d{2}-\d{2}|(?:this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\s*$/i, '')
      .replace(/\s*\b(urgent|asap|high priority|low priority)\b/i, '')
      .trim();
    return { intent: 'task', text: original, confidence: 0.9, title: clean || body, due, priority };
  }
  if ((m = /^(?:complete|finish|done|tick|check off|mark)\s+(?:task\s+)?(?:number\s+)?(.+?)(?:\s+(?:as\s+)?(?:done|complete|completed|finished))?$/.exec(t)) && !/^mark\s*$/.test(t)) {
    const ref = m[1].trim();
    const n = /^#?(\d+)$/.exec(ref);
    return { intent: 'taskdone', text: original, confidence: 0.85, ...(n ? { index: Number(n[1]) - 1 } : { match: ref }) };
  }
  if (/^(?:clear|remove|delete) (?:completed|done|finished) tasks$/.test(t)) return { intent: 'taskclear', text: original, confidence: 0.85 };
  return null;
}

/**
 * Input channels.
 *   hands  move SPACE only: aim, grab, carry, pan, zoom, scroll, draw, air touch, flick between
 *          screens, approve and undo. They never create or ask (no hand shape means "open notes").
 *   voice  may say anything, space included ("minimize calendar", "next screen"): a spoken command
 *          names exactly what it means, so it cannot be mistaken for another.
 * The keyboard palette (Ctrl+K) may run any intent.
 */
export const HAND_INTENTS = new Set(['screen', 'arrange', 'zoom', 'pan', 'focus', 'maximize', 'minimize', 'restore', 'fullscreen', 'close', 'handmode', 'lock', 'unlock']);

export function intentChannel(intent) {
  return HAND_INTENTS.has(intent) ? 'hands' : 'voice';
}

/** May this source run this intent? source: 'voice' | 'hands' | 'keyboard'. */
/** Shell controls every channel may use (hands, voice and keyboard). */
export const SHARED_INTENTS = new Set(['dock', 'dockside', 'launch', 'handsens', 'meetapprove', 'meetreject', 'tour', 'mindgym', 'companion', 'hud', 'ship', 'screen', 'window', 'undo', 'twinapprove']);

/**
 * Never by voice: locking and unlocking a lattice box. A box can be locked with a finger key, and
 * a spoken "unlock" would walk round it (anyone in earshot could say it).
 */
export const NOT_BY_VOICE = new Set(['lock', 'unlock']);

export function allowedFor(intent, source) {
  if (intent === 'none') return false;
  if (source === 'voice' && NOT_BY_VOICE.has(intent)) return false;
  if (source === 'keyboard' || source === 'voice' || SHARED_INTENTS.has(intent)) return true;
  return intentChannel(intent) === source;
}

export const COMMAND_HELP = [
  ['punch it', 'launch the workspace'],
  ['crew mode on · solo mode · who is at the helm · add persona Priya · hand over to Priya · show crew', 'one person by default; a named crew when the person at the helm allows it'],
  ['show apps / hide apps  ·  or hover the orb', 'unfold / fold the app sidebar'],
  ['inside view · outside view · toggle ship', 'inside the ship (a thin hull with consoles) or outside (nothing but space)'],
  ['new document / new presentation / new sheet / new chart / new whiteboard / new sticky note / new notepad', 'open an app'],
  ['open calendar · close notes · minimize docs · maximize sheets · full screen slides · restore tasks · switch to the whiteboard', 'one app by name (open shows the one you have, new makes another)'],
  ['minimize · maximize · full screen · exit full screen · close · restore all', 'the focused window'],
  ['add new page · add new screen · next screen · previous page · go to screen 2 · rename screen to plans · delete this screen · show all screens', 'pages hold screens; each screen is its own board of windows'],
  ['export as word / export to excel / export powerpoint / export calendar', 'office files (.docx .xlsx .pptx .ics)'],
  ['schedule a meeting with Alex tomorrow at 3pm for 30 minutes  ·  weekly standup every monday at 9', 'calendar (recurring meetings are stored as AP rules)'],
  ['find a free slot tomorrow for 45 minutes  ·  my agenda today', 'scheduler'],
  ['add task send the report tomorrow  ·  complete task 2  ·  clear completed tasks', 'to-do tasks'],
  ['ask ai summarise this week  ·  computer, plan my tomorrow', 'agentic AI powered by Omnistack, your model on Kaggle'],
  ['voice mode  ·  stop voice mode', 'talk with Omnistack: it answers with text, speech, pictures and video'],
  ['autonomous mode on  ·  autonomous mode off  ·  agents ask first', 'fully autonomous AI agents: they carry whole jobs through on their own (deleting, resetting and new connectors still ask)'],
  ['omnistack api  ·  test the omnistack api', 'the REST API console: send any Omnistack route and copy it as curl, PowerShell or fetch'],
  ['what am I looking at  ·  read this  ·  translate this  ·  live view', 'the camera (glasses, phone or laptop) and Omnistack\'s eyes'],
  ['glasses mode  ·  exit glasses mode', 'a small, high-contrast, voice-first screen for smart glasses'],
  ['sign talk', 'hand signs become messages, and create / update / delete actions'],
  ['export workspace  ·  import workspace file', 'the whole app as one .omniws file'],
  ['new lattice box called Q3  ·  lock box Q3  ·  unlock box', 'lattice boxes (lock folds windows in, unlock unfolds them)'],
  ['open my twin  ·  assign send the report to my twin  ·  approve all  ·  twin works automatically', 'digital twin: your AR avatar works on tasks while you are away'],
  ['open 3d  ·  photo to 3d  ·  hologram  ·  place it in my room  ·  export the 3d model', 'AR studio: a photo becomes a 3D element on the board, in AR, or as a .glb file'],
  ['clear everything  ·  close others  ·  clear the whiteboard  ·  clear notifications  ·  reset → confirm reset', 'clean up (clearing is undoable; reset erases the board after you confirm)'],
  ['share  ·  share QR code  ·  share cloud link  ·  restore previous workspace', 'lifetime link with a QR code (the board is inside the link, it never expires)'],
  ['stack view  ·  show office apps  ·  show data apps  ·  board view', 'stack view: every app full width in one vertical column, by category'],
  ['templates  ·  brd template  ·  roadmap template  ·  design a flow diagram for loan approval', 'business analyst / product templates, AI flow diagrams'],
  ['open kaggle  ·  new kaggle notebook  ·  kaggle competitions  ·  kaggle models  ·  kaggle benchmarks', 'Kaggle: notebooks (.ipynb / .py), competitions, datasets, models, benchmarks'],
  ['galaxy theme  ·  multiverse theme  ·  omniverse theme  ·  universe  ·  light mode', 'themes'],
  ['load demo data', 'a 57,600-row sales table, stored as rules'],
  ['average of price  ·  median units  ·  sum of revenue from row 10 to 500', 'statistics'],
  ['describe units  ·  histogram of price  ·  trend of revenue', 'analysis'],
  ['forecast next 30 revenue  ·  correlate units and revenue', 'prediction and relationships'],
  ['group revenue by region  ·  90th percentile price  ·  find 42', 'grouping and search'],
  ['create virtual AP 5 3 a trillion rows', 'virtual omni data (10^12 rows, only visible values computed)'],
  ['hands on / hands off  ·  always listen / stop listening  ·  dark mode', 'modes'],
  ['hand sensitivity low / medium / high', 'how readily hand gestures act (low = steadiest)'],
  ['save  ·  share  ·  export  ·  undo', 'workspace'],
];

/** A name as it was said ("priya k" -> "Priya K"). */
const titleName = (raw) => String(raw || '').trim().replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean).slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 40);

/**
 * Crew commands: {op: 'on'|'off'|'who'|'add'|'handover'|'show'|'name', name?}.
 * on/off: crew (several people) or solo (only the person at the helm). Null when not one.
 */
export function parseCrew(t, original = t) {
  const nameAfter = (re) => {
    const m = re.exec(original.replace(/[“”"]/g, '').trim());
    return m ? titleName(m[1]) : '';
  };
  if (/^(?:turn on |switch on |enable |start )?(?:crew|collaborative|collaboration|multi ?person|multiplayer|team) mode(?: on)?$/.test(t) || /^(?:allow|enable|turn on) (?:collaboration|collaborating|others|other people|the crew)$/.test(t) || /^let (?:others|other people|everyone|the crew) (?:in|join|use it|help)$/.test(t)) return { op: 'on' };
  if (/^(?:turn off |switch off |disable |stop |end )?(?:crew|collaborative|collaboration|multi ?person|team) mode(?: off)?$/.test(t) && /off|disable|stop|end/.test(t)) return { op: 'off' };
  if (/^(?:solo|single|one person|single person|private) mode(?: on)?$/.test(t) || /^(?:only me|just me|me only|go solo)$/.test(t)) return { op: 'off' };
  if (/^(?:who is|whos|who s) (?:at the helm|in charge|in control|talking|speaking|using (?:this|the app))$/.test(t) || /^who am i$/.test(t)) return { op: 'who' };
  if (/^(?:show|open|manage|edit) (?:the )?(?:crew|personas|people)$/.test(t) || /^(?:crew|personas)$/.test(t)) return { op: 'show' };
  let n = nameAfter(/^(?:add|new|create) (?:a )?(?:persona|crew member|person|member)(?: (?:called|named))? (.+)$/i);
  if (n) return { op: 'add', name: n };
  n = nameAfter(/^(?:hand (?:it )?over to|give the helm to|pass (?:the helm|control) to|switch (?:persona|person) to) (.+)$/i);
  if (n) return { op: 'handover', name: n };
  n = nameAfter(/^(?:my name is|call me) (.+)$/i);
  if (n) return { op: 'name', name: n };
  return null;
}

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
  if (/^(punch it|engage|launch|warp|go to warp|start( the)? (engines?|app))$/.test(t)) return out('launch');

  // ---- whole-app file (.omniws)
  if (/\b(export|save|download|backup|back up)\b.*\b(workspace|everything|whole app|all|omniws)\b(?!.*\b(word|excel|powerpoint|csv|json|calendar)\b)/.test(t) && !/\bcloud\b/.test(t)) return out('exportws');
  if (/\b(import|open|load|restore)\b.*\b(workspace file|omniws|backup|workspace from file)\b/.test(t)) return out('importws');

  // ---- AI: "ask ai …", "hey omni …", "computer, …"
  const ask = /^(?:ask (?:the )?(?:ai|agent|computer|claude|gpt|grok|gemini)|hey omni|computer|agent)[,:]?\s+(.+)$/.exec(original.toLowerCase().trim());
  if (ask) return out('ask', { prompt: original.trim().slice(original.trim().length - ask[1].length) });
  if (/^(?:open |show |new )?(?:ai studio|ai settings|ai components?|new ai component|mcp servers?|api keys?)$/.test(t)) return out('open', { kind: 'aistudio' });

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
  const th = /\b(universe|galaxy|galactic|multiverse|omniverse)\b(?: (?:mode|theme|view))?$/.exec(t);
  if (th && /\b(theme|mode|view|travel|warp|go|switch|set)\b|^(universe|galaxy|multiverse|omniverse)$/.test(t)) return out('theme', { theme: th[1] === 'galactic' ? 'galaxy' : th[1] });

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

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MEETING = /\b(meeting|meet|call|sync|review|standup|stand-up|1:1|one on one|appointment|interview|demo|session|catch ?up|event)\b/;

/** "tomorrow", "today", "friday", "next monday", "on 2026-12-24", "in 3 days" -> day spec. */
export function parseDay(t) {
  let m;
  if (/\btoday\b|\btonight\b/.test(t)) return { offset: 0 };
  if (/\btomorrow\b/.test(t)) return { offset: 1 };
  if ((m = /\bin (\d+) days?\b/.exec(t))) return { offset: Number(m[1]) };
  if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t))) return { date: `${m[1]}-${m[2]}-${m[3]}` };
  if ((m = /\b(next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t))) return { weekday: WEEKDAYS.indexOf(m[2]), next: !!m[1] };
  return null;
}

/** "at 3pm", "at 15:30", "at 9 am", "at noon" -> {h, m}. A bare "at 3" means 3 pm (office hours). */
export function parseTime(t) {
  if (/\bat noon\b|\bmidday\b/.test(t)) return { h: 12, m: 0 };
  const m = /\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?!\s*(?:rows?|minutes?|hours?|mins?))\b/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = m[3] ? m[3][0] : null;
  if (h > 23 || min > 59) return null;
  if (ap === 'p' && h < 12) h += 12;
  else if (ap === 'a' && h === 12) h = 0;
  else if (!ap && h >= 1 && h <= 7) h += 12;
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
  const withM = /\bwith ([a-z][a-z .'-]*?)(?=\s+(?:about|on|at|for|tomorrow|today|next|every|daily|weekly|in \d)\b|$)/.exec(t);
  const about = /\b(?:about|on the topic of|called|titled|named|re)\s+(.+?)(?=\s+(?:with|on|at|for|tomorrow|today|next|every|daily|weekly|in \d)\b|$)/.exec(t);
  const kind = (MEETING.exec(t) || [])[1] || 'meeting';
  const people = withM ? withM[1].split(/\s*(?:,|\band\b)\s*/).map((p) => p.trim()).filter(Boolean).map((p) => p.replace(/\b\w/g, (c) => c.toUpperCase())) : [];
  const title = about ? about[1].replace(/\b\w/, (c) => c.toUpperCase()) : people.length ? `${kind[0].toUpperCase()}${kind.slice(1)} with ${people.join(', ')}` : `${kind[0].toUpperCase()}${kind.slice(1)}`;
  return { intent: 'schedule', text: original, confidence: 0.9, title, with: people, day: parseDay(t), time: parseTime(t), minutes: parseDuration(t) || 30, repeat: parseRepeat(t) };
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
 * Input channels never overlap.
 *   hands  own SPACE   : where things are and how you see them (arrange, zoom, pan, focus,
 *                        minimize, maximize, full screen, restore, close, hand mode). Hands also grab, carry, scroll, draw and
 *                        air-touch, which are not text intents at all.
 *   voice  owns MEANING: what to create, ask, compute, write, save and share.
 * The keyboard palette (Ctrl+K) is the accessibility fallback and may run any intent.
 */
export const HAND_INTENTS = new Set(['arrange', 'zoom', 'pan', 'focus', 'maximize', 'minimize', 'restore', 'fullscreen', 'close', 'handmode', 'lock', 'unlock']);

export function intentChannel(intent) {
  return HAND_INTENTS.has(intent) ? 'hands' : 'voice';
}

/** May this source run this intent? source: 'voice' | 'hands' | 'keyboard'. */
/** Shell controls every channel may use (the user asked for hand, voice and finger-snap). */
export const SHARED_INTENTS = new Set(['dock', 'dockside', 'launch', 'handsens']);

export function allowedFor(intent, source) {
  if (source === 'keyboard' || SHARED_INTENTS.has(intent)) return true;
  if (intent === 'none') return false;
  return intentChannel(intent) === source;
}

export const COMMAND_HELP = [
  ['punch it', 'launch the workspace'],
  ['show apps / hide apps  ·  or snap your fingers  ·  or hover the orb', 'unfold / fold the app sidebar'],
  ['new document / new presentation / new sheet / new chart / new whiteboard / new sticky note / new notepad', 'open an app'],
  ['minimize · maximize · full screen · exit full screen · restore all', 'window states (hands rail or keyboard)'],
  ['export as word / export to excel / export powerpoint / export calendar', 'office files (.docx .xlsx .pptx .ics)'],
  ['schedule a meeting with Alex tomorrow at 3pm for 30 minutes  ·  weekly standup every monday at 9', 'calendar (recurring meetings are stored as AP rules)'],
  ['find a free slot tomorrow for 45 minutes  ·  my agenda today', 'scheduler'],
  ['add task send the report tomorrow  ·  complete task 2  ·  clear completed tasks', 'to-do tasks'],
  ['ask ai summarise this week  ·  computer, plan my tomorrow', 'agentic AI with your own Claude / OpenAI / Grok / Gemini key'],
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

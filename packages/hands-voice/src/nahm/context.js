/**
 * NAHM / NAHAI context engine: where the hand stream, the voice stream and the app's state meet.
 *
 *   voice context    the rule parser (exact, fills slots) and the neural intent model (wide,
 *                    tolerant of new wordings), fused with priors from the app's state
 *   gesture context  a timeline of recent signs, swipes and claps (ring buffer) and a sign map
 *                    that depends on the situation (thumbs up approves whatever is waiting)
 *   working memory   the last 4 actions (about the 3-5 chunks people hold in mind, Cowan
 *                    2001), so follow-ups work: "do that again", "cancel that", "make it 4 pm"
 *
 * decide() never guesses silently: a low-confidence reading comes back as 'clarify' with the two
 * best alternatives, so the interface can ask instead of acting.
 */
import { parseCommand, parseDay, parseTime, wordsToNumbers } from '../commands.js';
import { GRAMMAR_BY_ID, OPENINGS, CLOSINGS, fillCanonical } from './lexicon.js';
import { getModel } from './model.js';

export const RULES_MIN = 0.9;
/** The network overrides a confident rule only when it is nearly certain and its reading parses. */
export const OVERRIDE_MIN = 0.95;
export const OVERRIDE_MARGIN = 0.85;
/**
 * Rule intents whose patterns are broad catch-alls (a stray "save", "chart", "show all" or
 * "stack view" in a longer sentence): only these may be replaced by a near-certain network
 * reading. Exact rules (lattice lock, templates, layouts by category ...) always stand.
 */
export const OVERRIDABLE = new Set(['arrange', 'save', 'chart', 'stat', 'zoom', 'voice', 'share', 'export', 'cancel', 'pack', 'open', 'companion', 'hands']);
export const MODEL_MIN = 0.55;
export const MODEL_MARGIN = 0.15;
export const MEMORY_SIZE = 4;

const TEXT_APPS = new Set(['note', 'doc', 'sticky']);
const sub = (o, m) => Object.entries(m).every(([k, v]) => o[k] === v);
const norm = (t) => wordsToNumbers(String(t || '').toLowerCase().replace(/[?!.]+$/g, '').replace(/[“”"]/g, '')).replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- gesture context

/** Fixed-size timeline (ring buffer): push O(1), memory O(size). */
export class Ring {
  constructor(size = 32) {
    this.buf = new Array(size);
    this.size = size;
    this.n = 0;
  }
  push(x) {
    this.buf[this.n++ % this.size] = x;
  }
  /** Items newer than `ms` before `now`, newest first. O(size). */
  recent(ms, now) {
    const out = [];
    for (let i = 1; i <= Math.min(this.n, this.size); i++) {
      const x = this.buf[(this.n - i) % this.size];
      if (now - x.t > ms) break;
      out.push(x);
    }
    return out;
  }
  get last() {
    return this.n ? this.buf[(this.n - 1) % this.size] : null;
  }
}

/**
 * A sign, swipe or clap -> an intent, given what is on screen. O(1).
 * sign: 'thumbs-up' | 'thumbs-down' | 'peace' | 'three' | 'horns' | 'pinky' | 'call' |
 *       'swipe-left' | 'swipe-right' | 'swipe-up' | 'swipe-down' | 'clap' (or {name} / {type:'swipe', dir})
 * app:  {focusKind, pendingMeetings, twinAwaiting, paletteOpen, gymActive, actionMode}
 */
export function resolveSign(sign, app = {}) {
  const name = typeof sign === 'string' ? sign : sign?.type === 'swipe' ? `swipe-${sign.dir}` : sign?.type === 'clap' ? 'clap' : sign?.name;
  if (!name) return null;
  // the mind gym reads signs as answers while it runs (swipes and claps still act on the board)
  if (app.gymActive && !/^swipe-|^clap$/.test(name)) return { intent: 'gym-answer', sign: name };
  switch (name) {
    case 'thumbs-up':
      if (app.pendingMeetings > 0) return { intent: 'meetapprove' };
      if (app.twinAwaiting) return { intent: 'twinapprove' };
      if (app.paletteOpen) return { intent: 'closepalette' };
      return { intent: 'confirm' };
    case 'thumbs-down':
      return { intent: 'undo' };
    case 'peace':
      return { intent: 'open', kind: 'sticky' };
    case 'three':
      return { intent: 'open', kind: 'tasks' };
    case 'horns':
      return { intent: 'open', kind: 'note' };
    case 'pinky':
      return { intent: 'open', kind: 'calendar' };
    case 'call':
      return { intent: 'listen' };
    case 'swipe-left':
      return { intent: 'focus', dir: 'prev' };
    case 'swipe-right':
      return { intent: 'focus', dir: 'next' };
    case 'swipe-up':
      return { intent: 'arrange', mode: 'grid' };
    case 'swipe-down':
      return { intent: 'minimize' };
    case 'clap':
      return { intent: 'actionmode', on: !app.actionMode };
    default:
      return null;
  }
}

// ---------------------------------------------------------------- break suggestions

const MIN = 60000;

/**
 * A short, optional exercise when the context calls for one. Neutral, never forced. O(1).
 *   several undos or refusals in a short time -> 'calm'   (slow breath with the hand)
 *   about 50 minutes without a pause          -> 'mirror' (move both hands, look away)
 *   25+ minutes and a couple of slips          -> 'memory' (a quick refocus round)
 * At most one suggestion every 20 minutes.
 */
export function suggestBreak({ activeMs = 0, sinceBreakMs = activeMs, errorsRecent = 0, sinceSuggestMs = Infinity } = {}) {
  if (sinceSuggestMs < 20 * MIN) return null;
  if (errorsRecent >= 4) return { kind: 'calm', why: 'A few undos in a row. One minute of slow breathing with an open-and-close hand can help reset.' };
  if (sinceBreakMs >= 50 * MIN) return { kind: 'mirror', why: 'About 50 minutes without a pause. A short two-hand movement round and a look into the distance.' };
  if (sinceBreakMs >= 25 * MIN && errorsRecent >= 2) return { kind: 'memory', why: 'A quick sequence round to refocus.' };
  return null;
}

// ---------------------------------------------------------------- voice rewrite helpers

const OPEN_RE = new RegExp(`^(?:${OPENINGS.filter(Boolean).map((o) => o.trim()).sort((a, b) => b.length - a.length).join('|')})\\s+`);
const CLOSE_RE = new RegExp(`\\s+(?:${CLOSINGS.filter(Boolean).map((o) => o.trim()).join('|')})$`);

/** Drop polite openings and closings ("could you ... please"). O(len). */
export function stripPolite(t) {
  let s = t;
  for (let k = 0; k < 3; k++) s = s.replace(OPEN_RE, '').replace(CLOSE_RE, '');
  return s.trim();
}

/** The rest of a sentence once the class's own verb phrase is taken off the front. O(verbs·len). */
function remainder(g, t) {
  // the class's verbs, and the fixed words its sentence forms start with ("i need to", "i have")
  const leads = (g.forms || []).map((f) => f.split('{')[0].trim()).filter(Boolean);
  const verbs = [...new Set([...(g.verbs || []), ...leads])].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const v of verbs) {
    const re = new RegExp(`^(?:.*?\\b)?${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[\\s:,]*`);
    if (re.test(t)) return t.replace(re, '').trim();
  }
  return t.replace(/^[\s:,]+/, '');
}

const hasSlots = (g) => !g.fixed && /\{(?!v\}|o\})\w+\}/.test(`${g.canonical}`);

/** Sentences to give the rule parser for class g, best first. */
function rewrites(g, t) {
  const plain = stripPolite(t);
  const rest = remainder(g, plain);
  const out = [];
  if (g.prefix) out.push(`${g.prefix}${rest}`, `${g.prefix}${plain}`);
  out.push(plain);
  if (g.id === 'timer') {
    const m = /(\d+(?:\.\d+)?)\s*-?\s*(hours?|minutes?|mins?|seconds?|secs?)\b/.exec(plain);
    if (m) out.push(`set a timer for ${m[1]} ${m[2]}`);
  }
  if (!hasSlots(g)) out.push(fillCanonical(g.canonical));
  return [...new Set(out.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean))];
}

// ---------------------------------------------------------------- the engine

export class ContextEngine {
  /**
   * @param {object} opts  model: an IntentModel (default: the shared one, trained on first use)
   *                       parse: the rule parser (default parseCommand)
   */
  constructor({ model = null, parse = parseCommand, memory = MEMORY_SIZE, ring = 32 } = {}) {
    this._model = model;
    this.parse = parse;
    this.memorySize = memory;
    this.memory = []; // newest last
    this.gestures = new Ring(ring);
    this.outcomes = new Ring(ring);
  }

  get model() {
    if (!this._model) this._model = getModel();
    return this._model;
  }

  /** Keep an action in working memory (the last `memory` of them). O(1). */
  remember(intent) {
    if (!intent || ['clarify', 'none', 'dictate', 'cancel'].includes(intent.intent)) return;
    this.memory.push(intent);
    if (this.memory.length > this.memorySize) this.memory.shift();
  }

  lastOf(pred) {
    for (let i = this.memory.length - 1; i >= 0; i--) if (pred(this.memory[i])) return this.memory[i];
    return null;
  }

  /** Follow-ups that point back at working memory. O(len). */
  _anaphora(t) {
    if (/^(?:do (?:that|it|this) again|again|one more(?: time)?|and another(?: one)?|another one|repeat(?: that| it)?|same again|once more)$/.test(t)) {
      const last = this.lastOf((m) => m.intent !== 'undo');
      return last ? { intent: { ...last }, why: 'repeat' } : null;
    }
    if (/^(?:cancel|undo|scratch|forget|take back|drop) (?:that|it|this)$|^never ?mind that$/.test(t)) return { intent: { intent: 'undo', text: t }, why: 'undo' };
    const mv = /^(?:make it|move it(?: to)?|change it to|push it(?: to)?|shift it(?: to)?|reschedule it(?: to| for)?|actually(?: make it)?)\s+(.+)$/.exec(t);
    if (mv) {
      const last = this.lastOf((m) => m.intent === 'schedule' || m.intent === 'reschedule');
      if (!last) return null;
      const rest = mv[1];
      const time = parseTime(/^\d/.test(rest) ? `at ${rest}` : rest);
      const day = parseDay(rest);
      const minutes = /\bfor (\d+) ?(?:minutes?|mins?)\b/.exec(rest);
      if (!time && !day && !minutes) return null;
      return { intent: { intent: 'reschedule', text: t, ref: last.id ?? null, title: last.title, ...(time ? { time } : {}), ...(day ? { day } : {}), ...(minutes ? { minutes: Number(minutes[1]) } : {}) }, why: 'reschedule' };
    }
    return null;
  }

  /** Prior factors from what is on screen: O(1) per class. */
  _prior(id, app) {
    let f = 1;
    const k = app.focusKind;
    if (k === 'calendar' && /^(schedule|agenda|freeslot|meetapprove|meetreject|unschedule)$/.test(id)) f *= 1.6;
    if (k === 'tasks' && /^task/.test(id)) f *= 1.6;
    if (TEXT_APPS.has(k) && /^note/.test(id)) f *= 1.4;
    if (app.pendingMeetings > 0 && /^meet(approve|reject)$/.test(id)) f *= 2;
    if (app.twinAwaiting && id === 'twinapprove') f *= 2;
    return f;
  }

  /**
   * Every class for a sentence, most likely first: the network's probabilities times the
   * priors from the app's state, renormalised. O(a·H + H·C + C log C).
   */
  rank(text, app = {}) {
    const all = this.model.predict(text, this.model.classes.length);
    let sum = 0;
    for (const a of all) {
      a.p *= this._prior(a.intent, app);
      sum += a.p;
    }
    for (const a of all) a.p /= sum;
    return all.sort((a, b) => b.p - a.p);
  }

  /**
   * Fuse rules, memory and the neural model into one decision.
   * Returns {intent, source: 'memory' | 'rules' | 'model' | 'clarify', confidence, alternatives, rewritten?}.
   * Cost: the rule parser O(n) + one forward pass O(a·H + H·C) + at most a few re-parses.
   */
  decide(text, app = {}) {
    const t = norm(text);
    const done = (r) => {
      this.remember(r.intent);
      return r;
    };
    const ana = this._anaphora(t);
    if (ana) return done({ intent: ana.intent, source: 'memory', confidence: 0.9, alternatives: [], why: ana.why });

    const cols = { columns: app.columns || [] };
    const said = this.parse(text, cols);
    // the same sentence without polite words ("could you ... please", "hey omni ..."): anchored
    // rules often match only then
    const plain = stripPolite(t);
    const bare = plain !== t ? { ...this.parse(plain, cols), text: String(text).trim() } : said;
    const concrete = (r) => r.intent !== 'dictate' && r.intent !== 'none' && r.intent !== 'ask';
    let rules = !concrete(said) && concrete(bare) ? bare : said;
    // "hey omni ..." is how people address the app, so an AI question read from the wake word
    // alone is weak evidence: a confident network reading may replace it
    const weakAsk = rules.intent === 'ask' && /^(?:hey |ok |okay )?omni\b/.test(t);
    const ruled = rules.intent !== 'dictate' && rules.intent !== 'none';

    const all = this.rank(text, app);
    const [top, second] = all;
    const alternatives = all.slice(0, 2).map((a) => ({ intent: a.intent, p: +a.p.toFixed(3) }));
    const g = GRAMMAR_BY_ID.get(top.intent);
    // a rule reading the network agrees with wins (with or without the polite words)
    for (const r of [said, bare]) if (g && concrete(r) && sub(r, g.match)) return done({ intent: { ...r, text: String(text).trim() }, source: 'rules', confidence: r.confidence, alternatives });
    const sure = top.p >= OVERRIDE_MIN && top.p - (second?.p || 0) >= OVERRIDE_MARGIN;
    if (ruled && rules.confidence >= RULES_MIN && !weakAsk && !(sure && OVERRIDABLE.has(rules.intent))) return done({ intent: rules, source: 'rules', confidence: rules.confidence, alternatives });
    // a focused note takes free speech as dictation unless the model is very sure
    const need = !ruled && TEXT_APPS.has(app.focusKind) ? 0.8 : MODEL_MIN;
    if (g && top.p >= need && top.p - (second?.p || 0) >= MODEL_MARGIN) {
      for (const s of rewrites(g, t)) {
        const r = this.parse(s, { columns: app.columns || [] });
        if (sub(r, g.match)) return done({ intent: { ...r, text: String(text).trim() }, source: 'model', confidence: +top.p.toFixed(3), alternatives, rewritten: s });
      }
      if (!hasSlots(g)) return done({ intent: { ...g.match, text: String(text).trim(), confidence: top.p }, source: 'model', confidence: +top.p.toFixed(3), alternatives });
    }
    if (ruled) return done({ intent: rules, source: 'rules', confidence: rules.confidence, alternatives });
    if (TEXT_APPS.has(app.focusKind) || top.p < 0.3) return { intent: rules, source: 'rules', confidence: rules.confidence, alternatives };
    return { intent: { intent: 'clarify', text: String(text).trim(), options: alternatives }, source: 'clarify', confidence: +top.p.toFixed(3), alternatives };
  }

  /**
   * The k most likely readings of a sentence the engine could not settle, for the person to pick
   * from (or to say again in other words). Each one: {intent: classId, p, label, example, run}.
   *   run      a ready intent: the person's own words re-read under that class, or the class's
   *            fixed action when it needs no details; null when details are missing
   *   example  a full sentence of that class ("schedule a meeting with Priya tomorrow at 3 pm")
   * Cost: one forward pass + k·(rewrites) re-parses. O(a·H + H·C + C log C).
   */
  suggest(text, app = {}, k = 3) {
    const t = norm(text);
    const cols = { columns: app.columns || [] };
    const out = [];
    for (const a of this.rank(text, app)) {
      if (out.length >= k) break;
      const g = GRAMMAR_BY_ID.get(a.intent);
      if (!g) continue;
      let run = null;
      for (const r of rewrites(g, t)) {
        const p = this.parse(r, cols);
        if (sub(p, g.match)) {
          run = { ...p, text: String(text).trim() };
          break;
        }
      }
      if (!run && !hasSlots(g)) run = { ...g.match, text: String(text).trim() };
      const example = fillCanonical(g.canonical);
      out.push({ intent: a.intent, p: +a.p.toFixed(3), label: hasSlots(g) ? g.canonical.replace(/\{(\w+)\}/g, '…').replace(/\s+/g, ' ').trim() : example, example, run });
    }
    return out;
  }

  /** A sign, swipe or clap from the camera: mapped by situation, kept on the timeline. O(1). */
  sign(sign, app = {}, t = Date.now()) {
    const intent = resolveSign(sign, app);
    const name = typeof sign === 'string' ? sign : sign?.name || `${sign?.type}-${sign?.dir || ''}`;
    this.gestures.push({ sign: name, t, intent: intent?.intent || null });
    if (intent && !['gym-answer', 'confirm', 'closepalette', 'listen'].includes(intent.intent)) this.remember(intent);
    return intent;
  }

  /** Record how an action went (refused, undone), for break suggestions. O(1). */
  noteOutcome({ refused = false, undo = false } = {}, t = Date.now()) {
    if (refused || undo) this.outcomes.push({ t, refused, undo });
  }

  /** suggestBreak with this engine's own error count over the last two minutes. O(ring). */
  breakHint({ activeMs, sinceBreakMs, sinceSuggestMs } = {}, now = Date.now()) {
    const errorsRecent = this.outcomes.recent(2 * MIN, now).length + this.gestures.recent(2 * MIN, now).filter((g) => g.sign === 'thumbs-down').length;
    return suggestBreak({ activeMs, sinceBreakMs, errorsRecent, sinceSuggestMs });
  }
}

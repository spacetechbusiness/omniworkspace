/**
 * Voice to action. A person talks the way people talk:
 *
 *   "okay so tomorrow I have a meeting with Priya at 3 about the budget, and I need to send the
 *    slides to John before that, also note that the vendor called"
 *
 * parseActions turns that into a batch of commands, each one a normal parseCommand intent:
 *
 *   schedule "Budget" with Priya tomorrow 15:00
 *   task     "send the slides to John" due tomorrow
 *   note     "the vendor called"
 *
 * Steps, each one pass over the words (the whole parse is O(n) in the sentence length, with a
 * fixed set of regexes):
 *   1. drop fillers ("um", "okay so", "could you please", "I want to") that carry no meaning;
 *   2. split into clauses at connectors (". ", "; ", "then", "after that", "also", and "and"
 *      when a new action follows it, so "Alex and Sam" stays one clause);
 *   3. read each clause with parseCommand; a clause it does not recognise is read for intent
 *      words: meeting words with a day or time -> schedule, "need to / have to / remember to"
 *      -> task, anything else worth keeping -> a note;
 *   4. carry context: a day said once ("tomorrow ...") applies to the clauses after it that
 *      have none ("... before that", "... then").
 */
import { parseCommand, parseDay, parseTime } from './commands.js';

const FILLERS = [
  /\b(?:um+|uh+|erm+|hmm+|ah+|like,|you know,?|i mean,?|basically|actually|literally|kind of|sort of)\s*/g,
  /^(?:ok(?:ay)?|alright|right|so|well|hey omni|omni|hey|now|please)[,\s]+/,
  /^(?:ok(?:ay)?|alright|right|so|well|and|now|please)[,\s]+/,
  /^(?:can you|could you|would you|will you)(?: please)?\s+/,
  /^(?:i (?:want|would like|'d like|need) (?:you )?to|i'd like you to|let'?s|please)\s+(?=(?:schedule|book|add|create|make|open|write|note|set|start|show|put|plan|remind|take)\b)/,
  /\s*,?\s*(?:please|thanks|thank you)\s*$/,
];

const ACTION_START = '(?:i|we|please|add|schedule|book|remind|note|write|create|make|set|put|start|show|send|email|mark|complete|finish|open|plan|take|jot|remember|don\'?t forget|need to|have to|also)';
const SPLIT = new RegExp(`\\s*(?:[.;!?]+\\s+|,?\\s+(?:and then|then|after that|afterwards|and also|also|plus|next)\\s+|,\\s*and\\s+(?=${ACTION_START}\\b)|\\s+and\\s+(?=${ACTION_START}\\b)|,\\s+(?=${ACTION_START}\\b))`, 'i');

const MEETING = /\b(meeting|meet|call|sync|review|standup|stand-up|1:1|one on one|appointment|interview|demo|session|catch ?up|event)\b/;
const TODO = /^(?:i |we )?(?:need to|have to|must|should|got to|gotta|remember to|don'?t forget to|do not forget to|i'?ll need to|make sure (?:i|to)|todo|to do)\s+(.+)$/;
const NOTE_WORTHY = /\b(?:called|said|told|wants?|asked|is|are|was|were|will|has|have|idea|remember that|note)\b/;
const THAT_DAY = /\b(?:before that|by then|that day|same day|before it|before the meeting|after the meeting)\b/;

/** Remove fillers; keeps the original casing of what is left. */
export function cleanSpeech(text) {
  let s = String(text || '').replace(/\s+/g, ' ').trim();
  for (let k = 0; k < 2; k++) for (const re of FILLERS) s = s.replace(re, (m) => (re.flags.includes('g') ? '' : '')).trim();
  return s;
}

/** Split a cleaned sentence into clauses (one action each). */
export function splitClauses(text) {
  return cleanSpeech(text)
    .split(SPLIT)
    .map((c) => cleanSpeech(c).replace(/^(?:and|also|then)\s+/i, '').trim())
    .filter((c) => c && /\w/.test(c));
}

const dayWords = (t) => {
  const m = /\b(?:day after tomorrow|today|tonight|tomorrow|this (?:morning|afternoon|evening)|(?:next |this |coming )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: next week)?|next week|in \d+ (?:days?|weeks?)|on the \d{1,2}(?:st|nd|rd|th)|\d{4}-\d{2}-\d{2})\b/.exec(t);
  return m ? m[0] : null;
};

/** Read one clause that parseCommand did not recognise, from its intent words. */
function implicit(clause, lower, ctx) {
  const ctxOpts = { columns: ctx.columns || [] };
  // "I have a meeting with Priya at 3", "there's a call with Sam tomorrow"
  if (MEETING.test(lower) && (parseDay(lower) || parseTime(lower) || /\bwith\b/.test(lower))) {
    const body = lower.replace(/^(?:i |we )?(?:have|has|got|there(?:'s| is)|it'?s|have got)\s+(?:a |an |the )?/, '');
    return parseCommand(`schedule ${body}`, ctxOpts);
  }
  const todo = TODO.exec(lower);
  if (todo) return parseCommand(`add task ${clause.slice(clause.length - todo[1].length)}`, ctxOpts);
  if (/^(?:remind me to|remember to)\b/.test(lower)) return parseCommand(lower, ctxOpts);
  if (lower.split(' ').length >= 3 && NOTE_WORTHY.test(lower)) return { intent: 'note', kind: 'note', content: clause, text: clause, confidence: 0.6 };
  return null;
}

/**
 * Sentence -> [{clause, intent}] (intents that are 'none' or unrecognised dictation are left out,
 * unless the whole sentence is one clause, which then stays dictation for a focused note).
 */
export function parseActions(text, ctx = {}) {
  const clauses = splitClauses(text);
  const out = [];
  let carryDay = null; // the last day said, as words ("tomorrow")
  for (const clause of clauses) {
    const lower = clause.toLowerCase();
    let intent = parseCommand(clause, { columns: ctx.columns || [] });
    if (intent.intent === 'dictate' || intent.intent === 'none') intent = implicit(clause, lower, ctx) || intent;
    const said = dayWords(lower);
    if (said) carryDay = said;
    else if (carryDay) {
      // the day carries forward into clauses that have none
      if (intent.intent === 'schedule' && !intent.day) intent = { ...intent, day: parseDay(carryDay) };
      else if (intent.intent === 'task' && !intent.due && (THAT_DAY.test(lower) || out.some((a) => a.intent.intent === 'schedule'))) intent = { ...intent, due: parseDay(carryDay) };
    }
    if (intent.intent === 'dictate' && clauses.length > 1) {
      // a stray fragment in a long sentence: keep it as a note rather than losing it
      if (lower.split(' ').length >= 3) intent = { intent: 'note', kind: 'note', content: clause, text: clause, confidence: 0.4 };
      else continue;
    }
    if (intent.intent === 'none') continue;
    out.push({ clause, intent });
  }
  return out;
}

/** One line per action for the "Voice actions" notepad. */
export function describeAction(a) {
  const i = a.intent;
  switch (i.intent) {
    case 'schedule':
      return `📅 meeting: ${i.title}${i.with?.length ? ` with ${i.with.join(', ')}` : ''}`;
    case 'task':
      return `✓ task: ${i.title}`;
    case 'note':
      return `✎ ${i.kind === 'sticky' ? 'sticky' : 'note'}: ${i.content}`;
    case 'open':
      return `◇ open ${i.kind}`;
    default:
      return `• ${i.intent}: ${a.clause}`;
  }
}

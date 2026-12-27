/**
 * Sign talk: hand signs as a way to communicate, with no voice and no keyboard.
 * Spec: docs/sign-talk-spec.md · how to use it: docs/sign-talk.md
 *
 * Two modes (a clap switches between them):
 *
 *   message  each held sign adds a word to a draft ("hello", "wait", "call me"); swipe up sends it.
 *            Sending turns the words into one natural sentence (Omnistack when it is connected,
 *            else the rules here), which can be read aloud, put on the board, or run as a command.
 *   action   each held sign is an operation on the target (the focused window): create, update,
 *            remove, delete, cancel, read. Delete waits for a thumbs up; thumbs down cancels it.
 *
 * Everything here is pure (state in, state out) so it is tested without a camera:
 *   step(state, name, ctx) -> { state, effect }   effect: what the app should do, or null
 */

/** The signs the camera knows (HandEngine SIGNS), with their word and their operation. */
export const SIGN_TABLE = [
  { sign: 'open', icon: '✋', label: 'Open hand', word: 'hello', op: 'stop' },
  { sign: 'thumbs-up', icon: '👍', label: 'Thumbs up', word: 'yes', op: 'confirm' },
  { sign: 'thumbs-down', icon: '👎', label: 'Thumbs down', word: 'no', op: 'cancel' },
  { sign: 'fist', icon: '✊', label: 'Fist', word: 'wait', op: 'delete' },
  { sign: 'peace', icon: '✌', label: 'Two fingers', word: 'thank you', op: 'create' },
  { sign: 'three', icon: '🖖', label: 'Three fingers', word: 'help', op: 'update' },
  { sign: 'horns', icon: '🤘', label: 'Index + little finger', word: 'great', op: 'read' },
  { sign: 'pinky', icon: '☝︎', label: 'Little finger', word: 'sorry', op: 'remove' },
  { sign: 'call', icon: '🤙', label: 'Thumb + little finger', word: 'call me', op: 'listen' },
];
export const SIGN_BY = Object.fromEntries(SIGN_TABLE.map((r) => [r.sign, r]));

/** Motions (whole-hand movements): the same in both modes, except where noted. */
export const MOTIONS = {
  'swipe-up': 'send the draft (message) · run the draft as a command (action)',
  'swipe-left': 'take back the last word (message) · previous window (action)',
  'swipe-right': 'read the last message aloud (message) · next window (action)',
  'swipe-down': 'clear the draft',
  clap: 'switch between message and action mode',
};

/** What each operation does, by the kind of the target window. */
export const OPS = {
  create: 'a new item: a task in Tasks, a meeting draft in Calendar, a sticky note anywhere else',
  update: 'write the draft into the target (a note, a sticky, a document) or, with no draft, put the cursor in it and listen once',
  read: 'say what the target is and what is in it',
  remove: 'fold the target away (it comes back with “restore all”)',
  delete: 'close the target (in Tasks: delete the first open task) after a thumbs up',
  cancel: 'cancel what is waiting for a thumbs up, else undo the last change',
  confirm: 'do what is waiting for a thumbs up',
  stop: 'stop: nothing waits any more',
  listen: 'listen once (the microphone, like holding Space)',
};

export const MAX_DRAFT = 24;
export const CONFIRM_MS = 8000;

export function initialSignState(mode = 'message') {
  return { mode, draft: [], pending: null, messages: [] };
}

/** Sign words -> a sentence without any model: "hello wait call me" -> "Hello, wait, call me." */
export function glossToText(words) {
  const w = words.filter(Boolean);
  if (!w.length) return '';
  const s = w.join(', ');
  return `${s[0].toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}`;
}

/** The prompt for Omnistack: the words in order, one short message back. */
export function glossPrompt(words) {
  return [
    '[System]',
    'Someone is talking with hand signs. Each sign is one word or phrase, in the order signed. Write the one short message they most likely mean, in plain friendly English, first person. Reply with the message only (one or two sentences), no quotes, no explanation.',
    '',
    '[Request]',
    `Signs: ${words.join(' | ')}`,
  ].join('\n');
}

/** Omnistack's answer -> the message (first non-empty line, quotes dropped), or '' if unusable. */
export function readMessage(reply) {
  const line = String(reply || '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  if (!line || /^none$/i.test(line)) return '';
  return line.replace(/^["'“]+|["'”]+$/g, '').slice(0, 400);
}

const DELETE_WORDS = { task: 'the first open task', default: 'this window' };

/**
 * One sign or motion. ctx: {target: {id, kind, title} | null, now}. Returns the next state and the
 * effect for the app to carry out:
 *   {type: 'say', text}                       show (and maybe speak) a line
 *   {type: 'send', words}                     turn the draft into a message (the app asks Omnistack)
 *   {type: 'speak', text}                     read a message aloud
 *   {type: 'command', text}                   run text as a command (voice to action)
 *   {type: 'op', op, target, text?}           an operation on the target window
 *   {type: 'focus', dir}                      previous / next window
 *   {type: 'listen'}                          listen once
 */
export function step(state, name, { target = null, now = Date.now() } = {}) {
  const s = { ...state, draft: [...state.draft] };
  const say = (text) => ({ state: s, effect: { type: 'say', text } });
  // an expired confirmation is forgotten
  if (s.pending && now - s.pending.at > CONFIRM_MS) s.pending = null;

  if (name === 'clap') {
    s.mode = s.mode === 'message' ? 'action' : 'message';
    s.pending = null;
    return say(s.mode === 'action' ? 'Action mode: signs now create, update, remove and delete.' : 'Message mode: signs now spell words.');
  }
  if (name === 'swipe-down') {
    s.draft = [];
    return say('Draft cleared.');
  }

  if (s.mode === 'message') {
    if (name === 'swipe-up') {
      if (!s.draft.length) return say('Nothing to send yet: hold a sign to add a word.');
      const words = s.draft;
      s.draft = [];
      return { state: s, effect: { type: 'send', words } };
    }
    if (name === 'swipe-left') {
      const gone = s.draft.pop();
      return say(gone ? `Took back “${gone}”.` : 'The draft is empty.');
    }
    if (name === 'swipe-right') {
      const last = s.messages[s.messages.length - 1];
      return last ? { state: s, effect: { type: 'speak', text: last.text } } : say('No message yet.');
    }
    const row = SIGN_BY[name];
    if (!row) return { state: s, effect: null };
    if (s.draft.length >= MAX_DRAFT) return say('The draft is full: swipe up to send it.');
    // the same sign twice in a row is one word (a held hand can repeat)
    if (s.draft[s.draft.length - 1] !== row.word) s.draft.push(row.word);
    return { state: s, effect: { type: 'say', text: `+ ${row.word}` } };
  }

  // ---- action mode
  if (name === 'swipe-left' || name === 'swipe-right') return { state: s, effect: { type: 'focus', dir: name === 'swipe-left' ? 'prev' : 'next' } };
  if (name === 'swipe-up') {
    if (!s.draft.length) return say('No draft to run: clap, sign the words, clap back, then swipe up.');
    const text = glossToText(s.draft).replace(/[.]$/, '');
    s.draft = [];
    return { state: s, effect: { type: 'command', text } };
  }
  const row = SIGN_BY[name];
  if (!row) return { state: s, effect: null };
  const op = row.op;
  if (op === 'confirm') {
    if (!s.pending) return say('Nothing is waiting for a thumbs up.');
    const p = s.pending;
    s.pending = null;
    return { state: s, effect: { type: 'op', op: p.op, target: p.target, confirmed: true } };
  }
  if (op === 'cancel') {
    if (s.pending) {
      s.pending = null;
      return say('Cancelled: nothing was deleted.');
    }
    return { state: s, effect: { type: 'op', op: 'undo', target } };
  }
  if (op === 'stop') {
    s.pending = null;
    return say('Stopped.');
  }
  if (op === 'listen') return { state: s, effect: { type: 'listen' } };
  if (!target) return say('Focus a window first (swipe left or right), then sign again.');
  if (op === 'delete') {
    s.pending = { op: 'delete', target, at: now };
    return say(`Delete ${target.kind === 'tasks' ? DELETE_WORDS.task : `“${target.title || target.kind}”`}? Thumbs up to delete, thumbs down to cancel.`);
  }
  const text = op === 'update' && s.draft.length ? glossToText(s.draft) : undefined;
  if (text) s.draft = [];
  return { state: s, effect: { type: 'op', op, target, ...(text ? { text } : {}) } };
}

/** The intent (or other plan) for an operation on a target, for the executor. Pure. */
export function planOp(op, target, { text, tasks = [] } = {}) {
  const kind = target?.kind;
  switch (op) {
    case 'create':
      if (kind === 'tasks') return { intent: 'task', title: text || 'New task (from a sign)' };
      if (kind === 'calendar') return { run: 'schedule a meeting tomorrow at 10am' };
      if (kind === 'doc') return { intent: 'open', kind: 'doc' };
      if (kind === 'sheet') return { intent: 'open', kind: 'sheet' };
      if (kind === 'slides') return { intent: 'open', kind: 'slides' };
      return { intent: 'open', kind: 'sticky' };
    case 'update':
      return text ? { props: { kind, text } } : { edit: true };
    case 'read':
      return { read: true };
    case 'remove':
      return { action: { type: 'minimize', id: target.id }, done: `Folded away “${target.title || kind}”. Say or type “restore all” to bring it back.` };
    case 'delete': {
      if (kind === 'tasks') {
        const open = tasks.findIndex((t) => !t.done);
        return open >= 0 ? { intent: 'taskdelete', index: open } : { none: 'There are no open tasks to delete.' };
      }
      return { action: { type: 'close', id: target.id }, done: `Closed “${target.title || kind}”. Thumbs down (or “undo”) brings it back.` };
    }
    case 'undo':
      return { intent: 'undo' };
    default:
      return { none: `Unknown operation ${op}.` };
  }
}

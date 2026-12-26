import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCommand, INTENT_GRAMMAR, GRAMMAR_BY_ID, LEXICON_STATS, expandLexicon, fillCanonical, IntentModel, getModel, trainingSet,
  features, fnv1a, ContextEngine, resolveSign, suggestBreak, stripPolite, Ring,
} from '../src/index.js';

const sub = (o, m) => Object.entries(m).every(([k, v]) => o[k] === v);
const MIN = 60000;

test('lexicon: tens of thousands of expected phrasings over every class', () => {
  assert.ok(INTENT_GRAMMAR.length >= 80, `${INTENT_GRAMMAR.length} classes`);
  assert.ok(LEXICON_STATS.phrases > 10000, `${LEXICON_STATS.phrases} phrases`);
  assert.ok(LEXICON_STATS.combinations > LEXICON_STATS.phrases);
  for (const g of INTENT_GRAMMAR) assert.ok(LEXICON_STATS.perClass[g.id] > 0, g.id);
  // lazy: taking a few does not build the rest
  const first = [];
  for (const p of expandLexicon()) {
    first.push(p);
    if (first.length === 5) break;
  }
  assert.equal(first.length, 5);
  assert.ok(first.every((p) => p.text && p.intent && p.canonical));
  assert.equal([...expandLexicon({ limit: 100 })].length, 100);
});

test('lexicon: every canonical sentence parses to its intent with the rule parser', () => {
  const ids = new Set();
  for (const g of INTENT_GRAMMAR) {
    assert.ok(!ids.has(g.id), `duplicate ${g.id}`);
    ids.add(g.id);
    const r = parseCommand(fillCanonical(g.canonical));
    assert.ok(sub(r, g.match), `${g.id}: "${fillCanonical(g.canonical)}" -> ${JSON.stringify(r)}`);
  }
});

test('features: hashed, sparse and normalised', () => {
  assert.equal(fnv1a('abc'), fnv1a('abc'));
  assert.notEqual(fnv1a('abc'), fnv1a('abd'));
  const f = features('Open the CALENDAR!');
  assert.ok(f.idx.length > 5 && f.idx.length < 60);
  assert.ok([...f.idx].every((i) => i >= 0 && i < 4096));
  const norm = Math.hypot(...f.val);
  assert.ok(norm > 0.9);
  assert.deepEqual([...features('open the calendar').idx], [...f.idx]);
});

test('model: trains fast, generalises to unseen phrasings, deterministic', () => {
  const t0 = Date.now();
  const m = getModel();
  const ms = Date.now() - t0;
  assert.ok(m.trained);
  assert.ok(ms < 3000, `trained in ${ms} ms`);
  // held out: lexicon phrases that were not in the training sample
  const seen = new Set(trainingSet().map((e) => e.text));
  let n = 0;
  let ok = 0;
  for (const p of expandLexicon({ perClass: 250 })) {
    if (seen.has(p.text)) continue;
    n++;
    if (m.predict(p.text, 1)[0].intent === p.intent) ok++;
  }
  assert.ok(n > 5000, `${n} held-out phrases`);
  assert.ok(ok / n > 0.9, `held-out accuracy ${(ok / n).toFixed(3)}`);
  // hand-written paraphrases nobody put in the lexicon
  const para = [
    ['could you pop open my calendar thing', 'open:calendar'],
    ['jot this down: buy milk', 'note'],
    ['please fire up the notepad', 'open:note'],
    ['whats the time right now', 'time'],
    ['put up a post-it saying call mom', 'note:sticky'],
    ['turn on the office pack please', 'pack:on'],
    ['get rid of the ai pack', 'pack:off'],
    ['i need to renew my car insurance', 'task'],
    ['show me my diary', 'open:calendar'],
    ['let me see my to do list', 'open:tasks'],
    ['teach me how gestures work', 'learn'],
    ['start a five minute countdown', 'timer'],
    ['make a new excel workbook', 'open:sheet'],
    ['open a fresh slide deck', 'open:slides'],
    ['lock everything up', 'lockapp'],
    ['register my voiceprint', 'enroll:voice'],
    ['let us do the brain training', 'mindgym'],
    ['bring my companion over here', 'companion:summon'],
    ['stream the earthquake feed', 'vfeed'],
    ['give the report task to my avatar', 'twinassign'],
    ['switch on voice to action', 'actionmode:on'],
    ['yes go ahead and book that meeting', 'meetapprove'],
    ['scrap that booking', 'meetreject'],
    ['tidy up the windows in a grid', 'arrange'],
  ];
  const right = para.filter(([t, want]) => m.predict(t, 1)[0].intent === want).length;
  assert.ok(right / para.length >= 0.9, `paraphrases ${right}/${para.length}`);
  // same seed, same weights, same answers
  const a = new IntentModel({ seed: 7 });
  const b = new IntentModel({ seed: 7 });
  const sample = trainingSet({ perClass: 15 });
  a.train(sample, { epochs: 2 });
  b.train(sample, { epochs: 2 });
  assert.deepEqual(a.predict('open the calendar'), b.predict('open the calendar'));
  assert.deepEqual([...a.W2.slice(0, 32)], [...b.W2.slice(0, 32)]);
});

test('model: serialises and comes back identical', () => {
  const m = getModel();
  const copy = IntentModel.deserialize(JSON.parse(JSON.stringify(m.serialize(), (k, v) => (v instanceof Float32Array ? Array.from(v) : v))));
  for (const t of ['open calendar', 'jot down call the bank', 'what time is it']) assert.equal(copy.predict(t, 1)[0].intent, m.predict(t, 1)[0].intent);
});

test('fusion: confident rules win; the network rescues odd wordings and fills slots through the rules', () => {
  const e = new ContextEngine();
  const r1 = e.decide('schedule a meeting with Priya tomorrow at 3 pm');
  assert.equal(r1.source, 'rules');
  assert.equal(r1.intent.intent, 'schedule');
  assert.deepEqual(r1.intent.time, { h: 15, m: 0 });

  const r2 = e.decide('could you pop open my calendar thing');
  assert.equal(r2.intent.intent, 'open');
  assert.equal(r2.intent.kind, 'calendar');
  assert.equal(r2.source, 'model');

  const r3 = e.decide('jot this down: buy milk');
  assert.equal(r3.intent.intent, 'note');
  assert.equal(r3.intent.content, 'buy milk');

  const r4 = e.decide('turn on the office pack please');
  assert.equal(r4.intent.intent, 'pack');
  assert.equal(r4.intent.name, 'office');
  assert.equal(r4.intent.on, true);

  const r5 = e.decide('arrange a call with Sam tomorrow at 10');
  assert.equal(r5.intent.intent, 'schedule', 'a meeting, not a window layout');
  assert.deepEqual(r5.intent.time, { h: 10, m: 0 });

  const r6 = e.decide('hey omni bring up my planner');
  assert.equal(r6.intent.intent, 'open');
  assert.equal(r6.intent.kind, 'calendar');

  // exact rules the network has no class for stand
  assert.equal(e.decide('lock box Q3').intent.intent, 'lock');
  assert.equal(e.decide('show office apps').intent.intent, 'layout');
  assert.equal(e.decide('computer, plan my tomorrow').intent.intent, 'ask');
});

test('fusion: unclear speech asks instead of guessing; a focused note keeps dictation', () => {
  const e = new ContextEngine();
  const r = e.decide('the weather is lovely');
  assert.ok(['clarify', 'dictate'].includes(r.intent.intent), JSON.stringify(r.intent));
  if (r.intent.intent === 'clarify') assert.equal(r.intent.options.length, 2);
  assert.equal(e.decide('buy eggs and bread', { focusKind: 'note' }).intent.intent, 'dictate');
});

test('fusion: app context priors (a pending meeting, the focused app)', () => {
  const e = new ContextEngine();
  const pOf = (text, app, id) => e.rank(text, app).find((a) => a.intent === id).p;
  const t = 'yes that one is fine';
  assert.ok(pOf(t, { pendingMeetings: 1 }, 'meetapprove') > pOf(t, {}, 'meetapprove'));
  assert.ok(pOf('add one for friday', { focusKind: 'calendar' }, 'schedule') > pOf('add one for friday', {}, 'schedule'));
  assert.ok(pOf('add one for friday', { focusKind: 'tasks' }, 'task') > pOf('add one for friday', {}, 'task'));
  const ranks = e.rank(t, {});
  assert.ok(Math.abs(ranks.reduce((s2, a) => s2 + a.p, 0) - 1) < 1e-6);
});

test('working memory: again, cancel that, make it 4 pm, move it to friday (4 items kept)', () => {
  const e = new ContextEngine();
  e.decide('schedule a meeting with Priya tomorrow at 3 pm');
  const a = e.decide('make it 4 pm');
  assert.equal(a.source, 'memory');
  assert.equal(a.intent.intent, 'reschedule');
  assert.deepEqual(a.intent.time, { h: 16, m: 0 });
  assert.equal(a.intent.title, 'Meeting with Priya');
  const b = e.decide('move it to friday');
  assert.equal(b.intent.intent, 'reschedule');
  assert.equal(b.intent.day.weekday, 5);
  e.decide('new sticky note');
  const again = e.decide('do that again');
  assert.equal(again.intent.intent, 'open');
  assert.equal(again.intent.kind, 'sticky');
  assert.equal(e.decide('cancel that').intent.intent, 'undo');
  for (const t of ['open calendar', 'open tasks', 'open notepad', 'new document', 'zoom in']) e.decide(t);
  assert.ok(e.memory.length <= 4);
  assert.equal(e.decide('make it 4 pm').intent.intent !== 'reschedule', true, 'the meeting has left working memory');
});

test('gestures: signs mean what the situation needs', () => {
  assert.deepEqual(resolveSign('thumbs-up', { pendingMeetings: 2 }), { intent: 'meetapprove' });
  assert.deepEqual(resolveSign('thumbs-up', { twinAwaiting: true }), { intent: 'twinapprove' });
  assert.deepEqual(resolveSign('thumbs-up', { paletteOpen: true }), { intent: 'closepalette' });
  assert.deepEqual(resolveSign('thumbs-down'), { intent: 'undo' });
  assert.deepEqual(resolveSign('peace'), { intent: 'open', kind: 'sticky' });
  assert.deepEqual(resolveSign('three'), { intent: 'open', kind: 'tasks' });
  assert.deepEqual(resolveSign('horns'), { intent: 'open', kind: 'note' });
  assert.deepEqual(resolveSign('pinky'), { intent: 'open', kind: 'calendar' });
  assert.deepEqual(resolveSign('call'), { intent: 'listen' });
  assert.deepEqual(resolveSign({ type: 'swipe', dir: 'left' }), { intent: 'focus', dir: 'prev' });
  assert.deepEqual(resolveSign('swipe-right'), { intent: 'focus', dir: 'next' });
  assert.deepEqual(resolveSign('swipe-up'), { intent: 'arrange', mode: 'grid' });
  assert.deepEqual(resolveSign('swipe-down'), { intent: 'minimize' });
  assert.deepEqual(resolveSign('clap', { actionMode: false }), { intent: 'actionmode', on: true });
  assert.deepEqual(resolveSign('clap', { actionMode: true }), { intent: 'actionmode', on: false });
  // the mind gym takes signs as answers, swipes still move the board
  assert.deepEqual(resolveSign('peace', { gymActive: true }), { intent: 'gym-answer', sign: 'peace' });
  assert.deepEqual(resolveSign('swipe-left', { gymActive: true }), { intent: 'focus', dir: 'prev' });
  assert.equal(resolveSign('wave'), null);
});

test('gesture timeline and break suggestions', () => {
  const r = new Ring(4);
  for (let i = 0; i < 6; i++) r.push({ t: i * 1000, i });
  assert.equal(r.last.i, 5);
  assert.deepEqual(r.recent(2500, 5000).map((x) => x.i), [5, 4, 3]);

  assert.equal(suggestBreak({ sinceBreakMs: 10 * MIN }), null);
  assert.equal(suggestBreak({ sinceBreakMs: 55 * MIN }).kind, 'mirror');
  assert.equal(suggestBreak({ sinceBreakMs: 5 * MIN, errorsRecent: 5 }).kind, 'calm');
  assert.equal(suggestBreak({ sinceBreakMs: 30 * MIN, errorsRecent: 2 }).kind, 'memory');
  assert.equal(suggestBreak({ sinceBreakMs: 55 * MIN, sinceSuggestMs: 5 * MIN }), null, 'not again so soon');

  const e = new ContextEngine({ model: getModel() });
  const now = 1e9;
  for (let i = 0; i < 5; i++) e.sign('thumbs-down', {}, now - i * 1000);
  assert.equal(e.breakHint({ sinceBreakMs: 5 * MIN }, now).kind, 'calm');
});

test('polite words come off, meaning stays', () => {
  assert.equal(stripPolite('could you open the calendar please'), 'open the calendar');
  assert.equal(stripPolite('hey omni i want to take a note thanks'), 'take a note');
  assert.ok(GRAMMAR_BY_ID.get('schedule').verbs.includes('book'));
});

test('suggest: the 3 likeliest readings, each runnable or with an example to say', () => {
  const engine = new ContextEngine();
  const out = engine.suggest('i kinda want the thing with dates', {}, 3);
  assert.equal(out.length, 3);
  for (const o of out) {
    assert.ok(o.label && o.example, 'label and example');
    assert.ok(o.p > 0 && o.p <= 1);
    if (o.run) assert.ok(o.run.intent && o.run.intent !== 'dictate');
  }
  assert.ok(out[0].p >= out[1].p && out[1].p >= out[2].p, 'most likely first');
  // a class without details is runnable straight away
  const cal = engine.suggest('calendar thingy please', {}, 3).find((o) => o.intent === 'open:calendar');
  if (cal) assert.deepEqual({ intent: cal.run.intent, kind: cal.run.kind }, { intent: 'open', kind: 'calendar' });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIGN_TABLE, initialSignState, step, planOp, glossToText, glossPrompt, readMessage, CONFIRM_MS, MAX_DRAFT } from '../src/signtalk/signtalk.js';
import { outputsFor, turnPrompt, STOP_PHRASE } from '../src/ai/voicemode.js';
import { actionPrompt, readCommands, toActions } from '../src/commands/omnicommands.js';
import { SIGNS } from '@omni/hands-voice';

const play = (names, opts = {}, s = initialSignState()) => {
  const effects = [];
  for (const n of names) {
    const r = step(s, n, opts);
    s = r.state;
    effects.push(r.effect);
  }
  return { s, effects };
};

test('sign talk: every sign the camera knows has one word and one operation', () => {
  assert.deepEqual(SIGN_TABLE.map((r) => r.sign).sort(), [...SIGNS].sort());
  assert.equal(new Set(SIGN_TABLE.map((r) => r.word)).size, SIGN_TABLE.length);
  assert.equal(new Set(SIGN_TABLE.map((r) => r.op)).size, SIGN_TABLE.length);
});

test('sign talk message mode: signs add words, swipes edit and send', () => {
  const { s, effects } = play(['open', 'fist', 'fist', 'call', 'swipe-left', 'thumbs-up', 'swipe-up']);
  assert.deepEqual(effects.at(-1), { type: 'send', words: ['hello', 'wait', 'yes'] }); // the repeated fist is one word; swipe left took "call me" back
  assert.deepEqual(s.draft, []);
  assert.equal(play(['swipe-up']).effects[0].type, 'say'); // nothing to send
  assert.deepEqual(play(['peace', 'three', 'swipe-down']).s.draft, []);
  const full = play(Array.from({ length: MAX_DRAFT + 5 }, (_, i) => (i % 2 ? 'peace' : 'three')));
  assert.equal(full.s.draft.length, MAX_DRAFT);
});

test('sign talk: words become a sentence without a model, and Omnistack replies are cleaned', () => {
  assert.equal(glossToText(['hello', 'wait', 'call me']), 'Hello, wait, call me.');
  assert.equal(glossToText([]), '');
  assert.match(glossPrompt(['hello', 'call me']), /Signs: hello \| call me$/);
  assert.equal(readMessage('\n"Hi, please call me."\nextra'), 'Hi, please call me.');
  assert.equal(readMessage('NONE'), '');
});

test('sign talk action mode: create, update with the draft, read, remove, focus', () => {
  const target = { id: 'w1', kind: 'tasks', title: 'Tasks' };
  const a = play(['clap', 'peace'], { target });
  assert.equal(a.s.mode, 'action');
  assert.deepEqual(a.effects[1], { type: 'op', op: 'create', target });
  // words signed in message mode carry into action mode: update writes them into the target
  const note = { id: 'n1', kind: 'note', title: 'Notepad' };
  const u = play(['peace', 'thumbs-up', 'clap', 'three'], { target: note });
  assert.deepEqual(u.effects[3], { type: 'op', op: 'update', target: note, text: 'Thank you, yes.' });
  assert.equal(play(['clap', 'horns'], { target: note }).effects[1].op, 'read');
  assert.equal(play(['clap', 'pinky'], { target: note }).effects[1].op, 'remove');
  assert.deepEqual(play(['clap', 'swipe-right'], { target: note }).effects[1], { type: 'focus', dir: 'next' });
  // no target: it says how to pick one instead
  assert.equal(play(['clap', 'peace']).effects[1].type, 'say');
});

test('sign talk: delete waits for a thumbs up; thumbs down cancels; it expires', () => {
  const target = { id: 'w2', kind: 'doc', title: 'Report' };
  const del = play(['clap', 'fist', 'thumbs-up'], { target, now: 1000 });
  assert.equal(del.effects[1].type, 'say');
  assert.match(del.effects[1].text, /Delete “Report”\? Thumbs up/);
  assert.deepEqual(del.effects[2], { type: 'op', op: 'delete', target, confirmed: true });
  const no = play(['clap', 'fist', 'thumbs-down'], { target, now: 1000 });
  assert.match(no.effects[2].text, /Cancelled/);
  assert.equal(no.s.pending, null);
  // a thumbs up long after does not delete
  let s = play(['clap', 'fist'], { target, now: 1000 }).s;
  const late = step(s, 'thumbs-up', { target, now: 1000 + CONFIRM_MS + 1 });
  assert.equal(late.effect.type, 'say');
  // thumbs down with nothing waiting is undo
  assert.deepEqual(play(['clap', 'thumbs-down'], { target }).effects[1], { type: 'op', op: 'undo', target });
});

test('sign talk: operations become intents', () => {
  const tasks = { id: 't', kind: 'tasks', title: 'Tasks' };
  assert.equal(planOp('create', tasks).intent, 'task');
  assert.deepEqual(planOp('create', { id: 'x', kind: 'whiteboard' }), { intent: 'open', kind: 'sticky' });
  assert.deepEqual(planOp('delete', tasks, { tasks: [{ done: true }, { done: false }] }), { intent: 'taskdelete', index: 1 });
  assert.ok(planOp('delete', tasks, { tasks: [] }).none);
  assert.deepEqual(planOp('delete', { id: 'd', kind: 'doc', title: 'R' }).action, { type: 'close', id: 'd' });
  assert.deepEqual(planOp('remove', { id: 'd', kind: 'doc' }).action, { type: 'minimize', id: 'd' });
  assert.deepEqual(planOp('update', { id: 'n', kind: 'note' }, { text: 'Hi.' }), { props: { kind: 'note', text: 'Hi.' } });
  assert.deepEqual(planOp('update', { id: 'n', kind: 'note' }), { edit: true });
});

test('voice mode: outputs follow the words and the toggles', () => {
  assert.deepEqual(outputsFor('what is the weather like'), ['text', 'audio']);
  assert.deepEqual(outputsFor('draw me a red rocket'), ['text', 'audio', 'image']);
  assert.deepEqual(outputsFor('make a video of a red rocket'), ['text', 'audio', 'video']);
  assert.deepEqual(outputsFor('hello', { speak: false, image: 'always' }), ['text', 'image']);
  assert.deepEqual(outputsFor('draw a cat', { image: 'never' }), ['text', 'audio']);
});

test('voice mode: the turn prompt keeps recent turns, newest last, and ends with the request', () => {
  const h = [{ role: 'user', text: 'hi' }, { role: 'ai', text: 'Hello!' }, { role: 'error', text: 'x' }];
  const p = turnPrompt(h, 'and you?');
  assert.match(p, /\[Conversation\]\nUser: hi\nOmnistack: Hello!\n\n\[Request\]\nand you\?$/);
  assert.doesNotMatch(p, /error|: x/);
  const long = Array.from({ length: 30 }, (_, i) => ({ role: 'user', text: `turn ${i}` }));
  const q = turnPrompt(long, 'now', { maxTurns: 3 });
  assert.match(q, /turn 27\nUser: turn 28\nUser: turn 29/);
  assert.doesNotMatch(q, /turn 26/);
});

test('voice mode: stop phrases', () => {
  for (const s of ['stop voice mode', 'end the conversation', 'goodbye', 'bye omnistack', "that's all"]) assert.ok(STOP_PHRASE.test(s), s);
  for (const s of ['stop the timer', 'goodbye email draft', 'end of the report']) assert.ok(!STOP_PHRASE.test(s), s);
});

test('voice to action via Omnistack: prompt, reply lines, safe actions only', () => {
  assert.match(actionPrompt('remind me to call the plumber', { now: new Date(2026, 11, 27) }), /Sentence: "remind me to call the plumber"$/);
  assert.deepEqual(readCommands('1. add task call the plumber\n- "open calendar"\nNONE\n'), ['add task call the plumber', 'open calendar']);
  const { actions, dropped } = toActions(['add task call the plumber', 'close all windows', 'banana'], { risky: new Set(['closeall']) });
  assert.deepEqual(actions.map((a) => a.intent.intent), ['task']);
  assert.deepEqual(dropped.map((d) => d.clause), ['close all windows', 'banana']);
});

import { fitSize, toGrey, frameDiff, lookKind, lookPrompt, isQuiet } from '../src/ai/vision.js';

test('live view: frames are small, changes are measured, questions pick what to do', () => {
  assert.deepEqual(fitSize(1920, 1080), { w: 768, h: 432 });
  assert.deepEqual(fitSize(400, 300), { w: 400, h: 300 }); // never enlarged
  const g = toGrey(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]));
  assert.ok(Math.abs(g[0] - 1) < 1e-6 && g[1] === 0);
  assert.equal(frameDiff(new Float32Array([0, 1]), new Float32Array([0, 1])), 0);
  assert.equal(frameDiff(new Float32Array([0, 0]), new Float32Array([1, 0])), 0.5);
  assert.equal(frameDiff(null, new Float32Array([1])), 1);
  assert.equal(lookKind('read this'), 'read');
  assert.equal(lookKind('what does it say'), 'read');
  assert.equal(lookKind('translate this sign'), 'translate');
  assert.equal(lookKind('what is that'), 'identify');
  assert.equal(lookKind('what am I looking at'), 'describe');
  assert.match(lookPrompt('read this'), /Read out the text[\s\S]*\[Request\]\nread this$/);
  assert.ok(isQuiet('Nothing new.'));
  assert.ok(!isQuiet('A red car.'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPose, syntheticHand, HandEngine, SwipeDetector, ClapDetector, SIGNS,
  parseCommand, parseDay, parseTime, parseZone, parseActions, splitClauses, cleanSpeech, allowedFor,
} from '../src/index.js';

// ---------------------------------------------------------------- gestures

test('new poses: three, horns, little finger, call sign', () => {
  for (const p of ['three', 'horns', 'pinky', 'call', 'open', 'fist', 'point', 'peace', 'thumbs-up', 'thumbs-down', 'pinch']) {
    for (const size of [0.14, 0.2, 0.26]) assert.equal(classifyPose(syntheticHand(p, { size, x: 0.45 })), p, `${p} @ ${size}`);
  }
});

const run = (frames) => {
  const ev = [];
  const e = new HandEngine({ width: 1000, height: 800, onAction: (a) => !['cursor', 'dwell'].includes(a.type) && ev.push(a) });
  let t = 0;
  for (const f of frames) e.update(f, (t += 33));
  return ev;
};

test('every sign fires once when held, not again until released', () => {
  for (const sign of SIGNS) {
    const held = Array.from({ length: 30 }, () => [{ landmarks: syntheticHand(sign) }]);
    const ev = run(held).filter((a) => a.type === 'sign');
    assert.deepEqual(ev.map((a) => a.name), [sign], sign);
  }
});

test('swipes: fast open hand left/right/up/down; slow drift is not a swipe', () => {
  // an open hand held a moment (the pose settles), then swept
  const sweep = (dx, dy, n = 9) => [...Array.from({ length: 5 }, () => [{ landmarks: syntheticHand('open') }]), ...Array.from({ length: n }, (_, i) => [{ landmarks: syntheticHand('open', { x: 0.5 + dx * i, y: 0.5 + dy * i }) }])];
  // the camera is mirrored: moving right in the image is left on screen
  assert.equal(run(sweep(0.04, 0)).find((a) => a.type === 'swipe')?.dir, 'left');
  assert.equal(run(sweep(-0.04, 0)).find((a) => a.type === 'swipe')?.dir, 'right');
  assert.equal(run(sweep(0, -0.04)).find((a) => a.type === 'swipe')?.dir, 'up');
  assert.equal(run(sweep(0, 0.04)).find((a) => a.type === 'swipe')?.dir, 'down');
  assert.equal(run(sweep(0.004, 0, 40)).some((a) => a.type === 'swipe'), false);
  const s = new SwipeDetector();
  assert.equal(s.update({ x: 0, y: 0 }, 0, 'point'), null); // only an open hand swipes
});

test('clap: two open hands meet quickly', () => {
  const frames = Array.from({ length: 10 }, (_, i) => [
    { landmarks: syntheticHand('open', { x: 0.2 + i * 0.03 }), handedness: 'Left' },
    { landmarks: syntheticHand('open', { x: 0.8 - i * 0.03 }), handedness: 'Right' },
  ]);
  assert.equal(run(frames).filter((a) => a.type === 'clap').length, 1);
  const c = new ClapDetector();
  assert.equal(c.update({ x: 0.45, y: 0.5 }, { x: 0.5, y: 0.5 }, 0), false); // never apart: no clap
});

// ---------------------------------------------------------------- days, times, zones

test('days and times the way people say them', () => {
  assert.deepEqual(parseDay('day after tomorrow'), { offset: 2 });
  assert.deepEqual(parseDay('in 2 weeks'), { offset: 14 });
  assert.deepEqual(parseDay('on december 30'), { month: 11, dom: 30 });
  assert.deepEqual(parseDay('the 30th of december'), { month: 11, dom: 30 });
  assert.deepEqual(parseDay('on the 28th'), { dom: 28 });
  assert.deepEqual(parseDay('30/12'), { month: 11, dom: 30 });
  assert.deepEqual(parseDay('monday next week'), { weekday: 1, next: true });
  assert.deepEqual(parseTime('at half past 3'), { h: 15, m: 30 });
  assert.deepEqual(parseTime('quarter to 5'), { h: 16, m: 45 });
  assert.deepEqual(parseTime('quarter past 9 in the morning'), { h: 9, m: 15 });
  assert.deepEqual(parseTime('3:30 pm'), { h: 15, m: 30 });
  assert.deepEqual(parseTime('at 9 in the evening'), { h: 21, m: 0 });
  assert.deepEqual(parseTime('midnight'), { h: 0, m: 0 });
  assert.deepEqual(parseTime('in 2 hours'), { in: 120 });
  assert.deepEqual(parseTime('this evening'), { h: 18, m: 0 });
});

test('time zones in meetings', () => {
  assert.deepEqual(parseZone('at 3 pm ist'), { zone: 'Asia/Kolkata', label: 'IST' });
  assert.deepEqual(parseZone('9am pst'), { zone: 'America/Los_Angeles', label: 'PST' });
  assert.deepEqual(parseZone('at 10 london time'), { zone: 'Europe/London', label: 'London time' });
  assert.deepEqual(parseZone('at 4 pm new york time'), { zone: 'America/New_York', label: 'New York time' });
  assert.deepEqual(parseZone('at 9 utc+5:30'), { offset: 330, label: 'UTC+5:30' });
  assert.equal(parseZone('at 3 pm'), null);
  assert.equal(parseZone('send the report to ist team'), null); // an abbreviation counts only after a time
  const m = parseCommand('schedule a call with Sam friday 9am PST');
  assert.equal(m.intent, 'schedule');
  assert.deepEqual(m.with, ['Sam']);
  assert.equal(m.time.zone, 'America/Los_Angeles');
});

// ---------------------------------------------------------------- new commands

test('new intents: packs, action mode, notes, timers, approvals, companion, learning', () => {
  const cases = {
    'add office pack': { intent: 'pack', name: 'office', on: true },
    'remove the ai pack': { intent: 'pack', name: 'ai', on: false },
    'show packs': { intent: 'pack', list: true },
    'minimal mode': { intent: 'pack', none: true, on: false },
    'action mode on': { intent: 'actionmode', on: true },
    'turn off action mode': { intent: 'actionmode', on: false },
    'take a note buy milk': { intent: 'note', kind: 'note', content: 'buy milk' },
    'sticky note saying call mom': { intent: 'note', kind: 'sticky', content: 'call mom' },
    'set a timer for 5 minutes': { intent: 'timer', minutes: 5, label: 'Timer' },
    'delete task 2': { intent: 'taskdelete', index: 1 },
    'approve the meeting': { intent: 'meetapprove', all: false },
    'reject the meeting': { intent: 'meetreject', all: false },
    'companion come here': { intent: 'companion', action: 'summon' },
    'start the tour': { intent: 'tour' },
    'mind gym': { intent: 'mindgym' },
    'show iss live': { intent: 'vfeed', feed: 'iss' },
    'black hole theme': { intent: 'theme', theme: 'blackhole' },
  };
  for (const [say, want] of Object.entries(cases)) {
    const { text, confidence, ...got } = parseCommand(say);
    assert.deepEqual(got, want, say);
  }
  assert.equal(parseCommand('open virtual lattice').kind, 'vlattice');
  assert.equal(allowedFor('meetapprove', 'hands'), true);
  assert.equal(allowedFor('actionmode', 'hands'), true);
});

// ---------------------------------------------------------------- voice to action

test('voice to action: one long sentence becomes the right batch, the day carries over', () => {
  const a = parseActions('okay so tomorrow I have a meeting with Priya at 3 about the budget, and I need to send the slides to John before that, also note that the vendor called');
  assert.deepEqual(a.map((x) => x.intent.intent), ['schedule', 'task', 'note']);
  assert.deepEqual(a[0].intent.with, ['Priya']);
  assert.deepEqual(a[0].intent.time, { h: 15, m: 0 });
  assert.deepEqual(a[0].intent.day, { offset: 1 });
  assert.deepEqual(a[1].intent.due, { offset: 1 });
  assert.equal(a[2].intent.content, 'the vendor called');
});

test('voice to action: "Alex and Sam" stays one clause; fillers drop', () => {
  assert.deepEqual(splitClauses('schedule a call with Alex and Sam on friday at 10 then add task prepare the agenda'), ['schedule a call with Alex and Sam on friday at 10', 'add task prepare the agenda']);
  assert.equal(cleanSpeech('um could you please take a note buy milk thanks'), 'take a note buy milk');
  const a = parseActions('take a note buy milk. set a timer for 5 minutes. open calendar');
  assert.deepEqual(a.map((x) => x.intent.intent), ['note', 'timer', 'open']);
});

test('voice mode, sign talk and omnistack help open by name; "start voice" still means always listen', () => {
  for (const s of ['voice mode', 'start voice mode', 'talk to omnistack', "let's talk with the ai", 'open voice chat']) assert.deepEqual([parseCommand(s).intent, parseCommand(s).kind], ['open', 'voicemode'], s);
  for (const s of ['sign talk', 'open sign language', 'start sign mode', 'talk with my hands']) assert.deepEqual([parseCommand(s).intent, parseCommand(s).kind], ['open', 'signtalk'], s);
  for (const s of ['omnistack help', 'help with omnistack', 'connect omnistack', 'voice mode setup']) assert.deepEqual([parseCommand(s).intent, parseCommand(s).topic], ['learn', 'omnistack'], s);
  assert.equal(parseCommand('start voice').intent, 'voice');
  assert.equal(parseCommand('ask omnistack draw a cat').intent, 'ask');
});

test('fist and open hand are held signs too', () => {
  for (const sign of ['fist', 'open']) assert.ok(SIGNS.includes(sign), sign);
});

test('live view, looking and glasses mode by voice', () => {
  for (const s of ['what am i looking at', 'What am I looking at?', 'read this', 'translate this menu', 'what is that', 'describe what you see']) assert.equal(parseCommand(s).intent, 'look', s);
  assert.equal(parseCommand('read this').prompt, 'read this');
  assert.deepEqual([parseCommand('live view').intent, parseCommand('live view').kind], ['open', 'liveview']);
  assert.deepEqual([parseCommand('glasses mode').intent, parseCommand('glasses mode').on], ['hud', true]);
  assert.deepEqual([parseCommand('exit glasses mode').intent, parseCommand('exit glasses mode').on], ['hud', false]);
  assert.ok(allowedFor('hud', 'voice') && allowedFor('hud', 'hands'));
});

test('the Omnistack REST API console opens by voice', () => {
  for (const t of ['omnistack api', 'open the api console', 'test the omnistack api', 'rest api', 'open api tester']) {
    const r = parseCommand(t);
    assert.equal(r.intent, 'open', t);
    assert.equal(r.kind, 'aistudio', t);
    assert.equal(r.tab, 'api', t);
  }
  assert.equal(parseCommand('open ai studio').tab, undefined);
});

test('voice: autonomous agents on and off', () => {
  for (const s of ['autonomous mode on', 'turn on autonomous mode', 'fully autonomous', 'autopilot', 'let the agents work on their own']) assert.deepEqual([parseCommand(s).intent, parseCommand(s).on], ['aiautonomy', true], s);
  for (const s of ['autonomous mode off', 'turn off autopilot', 'stop autonomous mode', 'agents ask first']) assert.deepEqual([parseCommand(s).intent, parseCommand(s).on], ['aiautonomy', false], s);
});

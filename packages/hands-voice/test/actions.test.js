import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPose, syntheticHand, HandEngine, SwipeDetector, ClapDetector, SIGNS, GESTURES,
  parseCommand, parseDay, parseTime, parseZone, allowedFor, appKind, parseWindowCommand, parseScreen,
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

test('new intents: packs, notes, timers, approvals, companion, learning', () => {
  const cases = {
    'add office pack': { intent: 'pack', name: 'office', on: true },
    'remove the ai pack': { intent: 'pack', name: 'ai', on: false },
    'show packs': { intent: 'pack', list: true },
    'minimal mode': { intent: 'pack', none: true, on: false },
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
  assert.equal(allowedFor('screen', 'hands'), true);
});

// ---------------------------------------------------------------- one app by name, pages and screens

test('open / close / minimize / maximize / full screen <app>', () => {
  const w = (say) => {
    const { text, confidence, ...got } = parseCommand(say);
    return got;
  };
  assert.deepEqual(w('open calendar'), { intent: 'open', kind: 'calendar', reuse: true });
  assert.deepEqual(w('close notes'), { intent: 'window', op: 'close', kind: 'note' });
  assert.deepEqual(w('minimize the calendar'), { intent: 'window', op: 'minimize', kind: 'calendar' });
  assert.deepEqual(w('maximize tasks'), { intent: 'window', op: 'maximize', kind: 'tasks' });
  assert.deepEqual(w('full screen notepad'), { intent: 'window', op: 'fullscreen', kind: 'note' });
  assert.equal(parseCommand('close this window').intent, 'close'); // the focused window, as before
  assert.deepEqual(w('make the calendar full screen'), { intent: 'window', op: 'fullscreen', kind: 'calendar' });
  assert.equal(w('close budget report').name, 'budget report'); // a window by its own title
  // the old phrases keep their meaning
  assert.equal(parseCommand('minimize all').all, true);
  assert.equal(parseCommand('close it').intent, 'close');
  assert.equal(parseCommand('show apps').intent, 'dock');
  assert.equal(parseCommand('open a note').reuse, undefined); // "a note" is a new one
  assert.equal(appKind('the calendar'), 'calendar');
  assert.equal(appKind('banana'), null);
  assert.deepEqual(parseWindowCommand('restore notes'), { op: 'restore', kind: 'note' });
});

test('pages and screens by voice', () => {
  const sc = (say) => {
    const { text, confidence, ...got } = parseCommand(say);
    return got;
  };
  assert.deepEqual([sc('add new page').op, sc('add new page').level, sc('add new page').name], ['add', 'page', null]);
  assert.deepEqual([sc('add new screen').op, sc('add new screen').level], ['add', 'screen']);
  assert.equal(sc('new screen called research').name, 'research');
  assert.deepEqual([sc('next screen').op, sc('next screen').level], ['next', 'screen']);
  assert.deepEqual([sc('previous page').op, sc('previous page').level], ['prev', 'page']);
  assert.equal(sc('go to screen two').n, 2);
  assert.equal(sc('rename screen to plans').name, 'plans');
  assert.equal(sc('delete this screen').op, 'remove');
  assert.equal(sc('show screens').op, 'list');
  assert.equal(parseScreen('take a note on the next page'), null);
});

test('channels: voice may say anything; hands only move space', () => {
  for (const i of ['window', 'screen', 'arrange', 'closeall', 'task']) assert.equal(allowedFor(i, 'voice'), true, i);
  for (const i of ['window', 'screen', 'undo', 'meetapprove']) assert.equal(allowedFor(i, 'hands'), true, i);
  for (const i of ['task', 'note', 'closeall', 'schedule']) assert.equal(allowedFor(i, 'hands'), false, i);
  assert.equal(allowedFor('none', 'voice'), false);
  // a lattice box locks and unlocks by hand or keyboard only: a spoken unlock would skip its finger key
  for (const i of ['lock', 'unlock']) assert.deepEqual([allowedFor(i, 'voice'), allowedFor(i, 'hands'), allowedFor(i, 'keyboard')], [false, true, true], i);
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

// ---------------------------------------------------------------- precision: one gesture, no overlaps

test('precision: a fist never pinches; a pinch not yet accepted reads as pointing', () => {
  const ev = run(Array.from({ length: 20 }, () => [{ landmarks: syntheticHand('fist') }]));
  assert.ok(!ev.some((a) => a.type === 'grabStart' || a.type === 'panStart'), 'a fist does not grab');
  const one = run([[{ landmarks: syntheticHand('pinch') }]]);
  assert.ok(!one.some((a) => a.type === 'sign'), 'one pinch frame is no sign');
});

test('precision: a hand is followed by where it is, so a handedness flip keeps the grab', () => {
  const at = (x, label) => [{ landmarks: syntheticHand('pinch', { x }), handedness: label }];
  const seq = [
    ...Array.from({ length: 4 }, () => [{ landmarks: syntheticHand('point'), handedness: 'Right' }]),
    ...Array.from({ length: 4 }, () => at(0.5, 'Right')),
    ...Array.from({ length: 6 }, (_, i) => at(0.5 - i * 0.01, i % 2 ? 'Left' : 'Right')), // the label flickers
    ...Array.from({ length: 6 }, () => [{ landmarks: syntheticHand('open', { x: 0.44 }), handedness: 'Left' }]),
  ];
  const ev = run(seq);
  assert.equal(ev.filter((a) => a.type === 'grabStart').length, 1);
  assert.equal(ev.filter((a) => a.type === 'grabEnd').length, 1);
});

test('precision: no flick right after letting go; a held sign needs a still hand', () => {
  // pinch, let go and sweep at once: the release is not taken for a flick
  const seq = [
    ...Array.from({ length: 5 }, () => [{ landmarks: syntheticHand('pinch') }]),
    ...Array.from({ length: 9 }, (_, i) => [{ landmarks: syntheticHand('open', { x: 0.5 + 0.04 * i }) }]),
  ];
  assert.ok(!run(seq).some((a) => a.type === 'swipe'));
  // thumbs up carried across the view is not a sign; held still, it is
  const moving = Array.from({ length: 30 }, (_, i) => [{ landmarks: syntheticHand('thumbs-up', { x: 0.2 + i * 0.02 }) }]);
  assert.ok(!run(moving).some((a) => a.type === 'sign'));
  const still = Array.from({ length: 30 }, () => [{ landmarks: syntheticHand('thumbs-up') }]);
  assert.equal(run(still).filter((a) => a.type === 'sign').length, 1);
});

test('the gesture vocabulary: every acting gesture is distinct', () => {
  const names = GESTURES.map((g) => g.id);
  assert.equal(new Set(names).size, names.length);
  for (const g of ['point', 'pinch', 'push', 'stretch', 'flick', 'thumbs-up', 'thumbs-down']) assert.ok(names.includes(g), g);
  assert.ok(!names.includes('snap'), 'finger snaps were removed');
});

test('precision: overlapping margins never steal a press from the tile under the cursor', async () => {
  const { targetAt } = await import('../src/index.js');
  const tiles = [{ id: 'a', rect: { x: 0, y: 0, w: 100, h: 40 } }, { id: 'b', rect: { x: 0, y: 42, w: 100, h: 40 } }];
  assert.equal(targetAt(tiles, { x: 50, y: 35 }, 30).id, 'a'); // inside a, within b's margin
  assert.equal(targetAt(tiles, { x: 50, y: 41.5 }, 30).id, 'b'); // in the gap: the nearer edge
  assert.equal(targetAt(tiles, { x: 50, y: 120 }, 30), null);
});

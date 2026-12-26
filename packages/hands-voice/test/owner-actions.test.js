import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPose, syntheticHand, HandEngine, SwipeDetector, ClapDetector, SIGNS,
  handprint, handDistance, enrollHand, ownerDistance, OwnerHandGate,
  voiceFrame, VoiceSampler, enrollVoice, matchVoice, NearFieldGate, syntheticVoiceFrame, pitchOf,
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

// ---------------------------------------------------------------- owner hand

const ownerFrames = () => Array.from({ length: 32 }, (_, i) => syntheticHand(['open', 'point', 'peace', 'fist'][i % 4], { x: 0.4 + i * 0.005, size: 0.16 + i * 0.002 }));

test('handprint is scale and position free', () => {
  const a = handprint(syntheticHand('open', { size: 0.12, x: 0.3 }));
  const b = handprint(syntheticHand('open', { size: 0.3, x: 0.7 }));
  assert.ok(handDistance(a, b) < 1e-3);
});

test('owner hand gate keeps the registered hand and drops other hands in view', () => {
  const prof = enrollHand(ownerFrames());
  assert.ok(prof && prof.n === 32 && prof.poses.open && prof.poses.fist);
  for (const p of ['open', 'point', 'fist', 'peace']) assert.ok(ownerDistance(prof, syntheticHand(p, { size: 0.22 })) < 0.01, p);
  for (const shape of [{ finger: 1.15 }, { palm: 1.2 }, { thumb: 0.8 }, { finger: 0.9, palm: 1.1 }]) assert.ok(ownerDistance(prof, syntheticHand('open', { shape })) > 0.025, JSON.stringify(shape));
  const gate = new OwnerHandGate(prof);
  let kept;
  for (let i = 0; i < 5; i++) {
    kept = gate.filter([
      { id: 'a', landmarks: syntheticHand('point', { x: 0.25, shape: { finger: 1.2, palm: 0.85 } }) },
      { id: 'b', landmarks: syntheticHand('point', { x: 0.5, shape: { palm: 1.25 } }) },
      { id: 'owner', landmarks: syntheticHand('point', { x: 0.75 }) },
    ]);
  }
  assert.deepEqual(kept.map((f) => f.id), ['owner']);
  assert.equal(new OwnerHandGate(null).filter([{ id: 1 }]).length, 1); // no profile: everyone
});

// ---------------------------------------------------------------- owner voice + proximity

const speaker = (f0, formants, distance = 0.3) => {
  const s = new VoiceSampler({ floorDb: -200 });
  for (let i = 0; i < 20; i++) s.add(voiceFrame(syntheticVoiceFrame({ f0, formants, distance, jitter: ((i % 5) - 2) * 0.01 }), 48000), f0 * (1 + ((i % 3) - 1) * 0.02));
  return s.sample();
};

test('voiceprint matches the owner, refuses other voices', () => {
  const owner = enrollVoice([speaker(140, [500, 1500, 2500]), speaker(141, [510, 1480, 2520]), speaker(138, [495, 1510, 2490])]);
  assert.ok(owner.self > 0.9);
  assert.equal(matchVoice(owner, speaker(142, [505, 1490, 2510])).ok, true);
  assert.equal(matchVoice(owner, speaker(110, [650, 1100, 2400])).ok, false);
  assert.equal(matchVoice(owner, speaker(220, [400, 2000, 2900])).ok, false);
  assert.equal(matchVoice(owner, speaker(140, [300, 2300, 3000])).ok, false); // same pitch, other timbre
});

test('near-field gate: close speech passes, far speech is dropped', () => {
  const owner = enrollVoice([speaker(140, [500, 1500, 2500]), speaker(140, [500, 1500, 2500])]);
  const at = (d) => {
    const g = new NearFieldGate({ profile: owner });
    for (let i = 0; i < 30; i++) g.add(voiceFrame(new Float32Array(1024).fill(-130), 48000));
    for (let i = 0; i < 20; i++) g.add(voiceFrame(syntheticVoiceFrame({ distance: d }), 48000));
    return g.verdict().near;
  };
  assert.equal(at(0.3), true);
  assert.equal(at(0.6), true);
  assert.equal(at(1.5), false);
  assert.equal(at(5), false);
});

test('pitch of a tone', () => {
  const sr = 12000;
  const buf = Float32Array.from({ length: 512 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 150 * i) / sr));
  assert.ok(Math.abs(pitchOf(buf, sr) - 150) < 5);
  assert.equal(pitchOf(new Float32Array(512), sr), 0);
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

test('new intents: packs, action mode, owner only, notes, timers, approvals, companion, learning', () => {
  const cases = {
    'add office pack': { intent: 'pack', name: 'office', on: true },
    'remove the ai pack': { intent: 'pack', name: 'ai', on: false },
    'show packs': { intent: 'pack', list: true },
    'minimal mode': { intent: 'pack', none: true, on: false },
    'action mode on': { intent: 'actionmode', on: true },
    'turn off action mode': { intent: 'actionmode', on: false },
    'owner only on': { intent: 'owneronly', on: true },
    'register my hand': { intent: 'enroll', what: 'hand' },
    'lock the app': { intent: 'lockapp' },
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
  assert.equal(parseCommand('open lifepass').kind, 'lifepass');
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

test('owner gate: the owner, once matched, keeps control through signs not enrolled; a stranger never does', () => {
  const poses = ['open', 'point', 'peace', 'fist'];
  const p = enrollHand(Array.from({ length: 32 }, (_, i) => syntheticHand(poses[i % 4], { x: 0.4 + i * 0.005, size: 0.16 + i * 0.002 })), 1);
  const frame = (pose, shape) => [{ landmarks: syntheticHand(pose, { x: 0.5, size: 0.18, shape }), handedness: 'Right' }];
  const gate = new OwnerHandGate(p);
  for (let i = 0; i < 4; i++) assert.equal(gate.filter(frame('open'), 1).length, 1);
  for (let i = 0; i < 20; i++) assert.equal(gate.filter(frame('three'), 1).length, 1, 'three fingers (not enrolled) stays the owner');
  gate.filter([], 1); // the hand leaves the camera
  const stranger = { finger: 1.2, palm: 0.85 };
  for (let i = 0; i < 20; i++) assert.equal(gate.filter(frame('three', stranger), 1).length, 0, 'a stranger showing three fingers');
  gate.filter([], 1);
  for (let i = 0; i < 6; i++) assert.equal(gate.filter(frame('open', stranger), 1).length, 0, 'a stranger showing an open hand');
  for (let i = 0; i < 6; i++) assert.equal(gate.filter(frame('three', stranger), 1).length, 0);
});

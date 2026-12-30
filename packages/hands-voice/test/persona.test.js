import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syntheticHand, handPrint, palmWidth, handNear, learnHand, unlikeHand, learn, unlike, voiceFrame, voicePrint, voiceNear, pitchOf, defaultCrew, mayAct, whoIs, HandGate, PROXIMITY } from '../src/index.js';

// a different person's hand: longer fingers, a narrower palm
const other = (pose, opt = {}) => {
  const lm = syntheticHand(pose, opt);
  const c = lm[0];
  return lm.map((p, i) => (i >= 6 && i % 4 !== 1 ? { ...p, y: c.y + (p.y - c.y) * 1.25 } : i === 17 || i === 13 ? { ...p, x: p.x - 0.012 } : p));
};

test('hand print: scale-free, the same in any distance; another hand differs', () => {
  const a = handPrint(syntheticHand('open', { size: 0.18 }));
  const b = handPrint(syntheticHand('open', { size: 0.1, x: 0.3 }));
  for (let i = 0; i < a.palm.length; i++) assert.ok(Math.abs(a.palm[i] - b.palm[i]) < 1e-9);
  assert.ok(a.fingers && b.fingers);
  assert.equal(handPrint(syntheticHand('fist')).fingers, null); // fingers only from an open hand
  let model = {};
  for (let i = 0; i < 10; i++) model = learnHand(model, handPrint(syntheticHand('open', { size: 0.12 + i * 0.01 })));
  assert.ok(unlikeHand(model, handPrint(syntheticHand('open'))) < 1);
  assert.ok(unlikeHand(model, handPrint(other('open'))) > 4, 'another hand is unlike');
});

test('closeness: a far hand is small in the frame', () => {
  assert.ok(palmWidth(syntheticHand('open', { size: 0.18 })) > 0.1);
  assert.equal(handNear(syntheticHand('open', { size: 0.18 })), true);
  assert.equal(handNear(syntheticHand('open', { size: 0.06 })), false); // ~2 m away
  assert.equal(handNear(syntheticHand('open', { size: 0.06 }), 1, PROXIMITY.room.palm), true);
});

test('voice: pitch, a print over voiced frames, near against the noise floor', () => {
  const rate = 16000;
  const tone = (hz, amp = 0.5) => Float32Array.from({ length: 1024 }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
  assert.ok(Math.abs(pitchOf(tone(120), rate) - 120) < 4);
  assert.equal(pitchOf(new Float32Array(1024), rate), 0);
  const spectrum = (peakHz) => Float32Array.from({ length: 512 }, (_, i) => (Math.abs(i * 15.6 - peakHz) < 200 ? -20 : -90));
  const speak = (hz, peak, db) => Array.from({ length: 20 }, () => ({ ...voiceFrame({ spectrum: spectrum(peak), binHz: 15.6, samples: tone(hz), rate }), db }));
  const quiet = Array.from({ length: 10 }, () => ({ db: -70, pitch: 0, centroid: 0, bands: [0, 0, 0, 0, 0, 0] }));
  const me = voicePrint([...quiet, ...speak(120, 900, -30)]);
  assert.ok(me && me.voiced === 20);
  assert.equal(voiceNear(me), true);
  const far = voicePrint([...quiet, ...speak(120, 900, -62)]);
  assert.equal(voiceNear(far), false);
  let model;
  for (let i = 0; i < 4; i++) model = learn(model, voicePrint([...quiet, ...speak(118 + i * 2, 900, -30)]).vec);
  assert.ok(unlike(model, me.vec) < 2);
  assert.ok(unlike(model, voicePrint([...quiet, ...speak(220, 2400, -30)]).vec) > 5, 'another voice is unlike');
});

test('solo: only the owner; crew mode lets the named people in, guests only if allowed', () => {
  let hand = {};
  for (let i = 0; i < 8; i++) hand = learnHand(hand, handPrint(syntheticHand('open', { size: 0.12 + i * 0.01 })));
  let priya = {};
  for (let i = 0; i < 8; i++) priya = learnHand(priya, handPrint(other('open', { size: 0.12 + i * 0.01 })));
  const crew = { ...defaultCrew('Kumar'), people: [{ id: 'p1', name: 'Kumar', hand }, { id: 'p2', name: 'Priya', hand: priya }] };
  const mine = handPrint(syntheticHand('open'));
  const hers = handPrint(other('open'));
  assert.equal(mayAct(crew, 'hand', mine).person.name, 'Kumar');
  assert.equal(mayAct(crew, 'hand', hers).ok, false);
  assert.equal(mayAct(crew, 'hand', mine, { near: false }).ok, false);
  const team = { ...crew, mode: 'crew' };
  assert.equal(mayAct(team, 'hand', hers).person.name, 'Priya');
  assert.equal(whoIs(team, 'hand', hers).person.id, 'p2');
  // someone no one taught the app: refused in crew mode, let in when guests are welcome
  const stranger = handPrint(syntheticHand('open', { shape: null }).map((p, i) => (i % 4 === 0 && i ? { ...p, y: p.y - 0.06 } : p)));
  assert.equal(mayAct({ ...team, people: [crew.people[0]] }, 'hand', stranger).ok, false);
  assert.equal(mayAct({ ...team, people: [crew.people[0]], guests: true }, 'hand', stranger).ok, true);
  // nobody taught the app a voice yet: closeness alone decides
  assert.deepEqual([mayAct(crew, 'voice', [1, 2, 3]).ok, mayAct(crew, 'voice', [1, 2, 3]).why], [true, 'closeness only']);
});

test('hand gate: the owner\'s near hands pass; a far hand and another person\'s hand do not', () => {
  let hand = {};
  for (let i = 0; i < 8; i++) hand = learnHand(hand, handPrint(syntheticHand('open', { size: 0.12 + i * 0.01 })));
  // closeness is off by default (anywhere in the room): a far hand passes until the person picks near
  assert.equal(defaultCrew('').closeness, 'room');
  const crew = { ...defaultCrew('Kumar'), closeness: 'near', people: [{ id: 'p1', name: 'Kumar', hand }] };
  const g = new HandGate({ crew });
  let out;
  for (let t = 0; t < 10; t++) {
    const mine = { landmarks: syntheticHand('open', { x: 0.3 }) };
    const theirs = { landmarks: other('open', { x: 0.75 }) };
    const far = { landmarks: syntheticHand('open', { x: 0.5, y: 0.2, size: 0.05 }) };
    out = g.filter([mine, theirs, far], t * 33);
    if (t > 5) assert.deepEqual(out, [mine], `frame ${t}`);
  }
  assert.equal(g.lastWho.name, 'Kumar');
  // crew mode lets a crew member's hand in; once judged, a hand keeps its verdict while it stays
  g.setCrew({ ...crew, mode: 'crew', guests: true });
  const mine = { landmarks: syntheticHand('pinch', { x: 0.3 }) };
  const theirs = { landmarks: other('open', { x: 0.75 }) };
  for (let t = 10; t < 20; t++) out = g.filter([mine, theirs], t * 33);
  assert.equal(out.length, 2);
  // solo with no prints: closeness only, and at most one person's two hands
  const open = new HandGate({ crew: defaultCrew('') });
  const four = [0.2, 0.4, 0.6, 0.8].map((x, i) => ({ landmarks: syntheticHand('open', { x, size: 0.12 + i * 0.02 }) }));
  assert.equal(open.filter(four, 0).length, 2);
});

test('crew by voice: on, off, who, add, hand over, my name', async () => {
  const { parseCommand, allowedFor } = await import('../src/index.js');
  const c = (s) => {
    const { text, confidence, ...r } = parseCommand(s);
    return r;
  };
  assert.deepEqual(c('crew mode on'), { intent: 'crew', op: 'on' });
  assert.deepEqual(c('allow collaboration'), { intent: 'crew', op: 'on' });
  assert.deepEqual(c('turn off crew mode'), { intent: 'crew', op: 'off' });
  assert.deepEqual(c('solo mode'), { intent: 'crew', op: 'off' });
  assert.deepEqual(c('who is at the helm'), { intent: 'crew', op: 'who' });
  assert.deepEqual(c('add persona priya k'), { intent: 'crew', op: 'add', name: 'Priya K' });
  assert.deepEqual(c('hand over to Sam'), { intent: 'crew', op: 'handover', name: 'Sam' });
  assert.deepEqual(c('my name is Kumar'), { intent: 'crew', op: 'name', name: 'Kumar' });
  assert.equal(c('take a note crew mode').intent, 'note');
  // only words change who may use the app: hands never can
  assert.equal(allowedFor('crew', 'voice'), true);
  assert.equal(allowedFor('crew', 'hands'), false);
});

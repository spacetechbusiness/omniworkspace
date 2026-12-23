import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPose, syntheticHand, PinchDetector, PoseTracker, PoseLatch, OneEuroFilter, DwellTracker, targetAt,
  twoHandAnchor, twoHandTransform, HandEngine, DepthSensor, coverMap, pinchRatio,
  parseCommand, wordsToNumbers, matchColumn, intentChannel,
} from '../src/index.js';

const POSES = ['open', 'fist', 'point', 'pinch', 'peace', 'thumbs-up', 'thumbs-down'];

test('synthetic hands classify to their pose (several sizes and places)', () => {
  for (const pose of POSES) {
    for (const opt of [{}, { x: 0.3, y: 0.4, size: 0.1 }, { x: 0.7, y: 0.6, size: 0.3 }]) {
      assert.equal(classifyPose(syntheticHand(pose, opt)), pose, `${pose} ${JSON.stringify(opt)}`);
    }
  }
});

test('pinch ratio is depth invariant (same gesture near or far)', () => {
  const near = pinchRatio(syntheticHand('pinch', { size: 0.35 }));
  const far = pinchRatio(syntheticHand('pinch', { size: 0.08 }));
  assert.ok(Math.abs(near - far) < 1e-9);
});

test('pinch detector: hysteresis band and 2-frame debounce', () => {
  const p = new PinchDetector();
  assert.equal(p.update(0.3).event, null); // first frame below: not yet
  assert.equal(p.update(0.3).event, 'down');
  assert.equal(p.update(0.42).pinching, true); // inside the dead band: stays down
  assert.equal(p.update(0.5).event, null);
  assert.equal(p.update(0.5).event, 'up');
  p.update(0.2);
  p.update(0.2);
  assert.equal(p.update(null).event, 'up'); // losing the hand lifts immediately
  assert.throws(() => new PinchDetector({ onThreshold: 0.5, offThreshold: 0.4 }));
});

test('pose tracker debounces flicker; latch fires once per hold', () => {
  const t = new PoseTracker(3);
  t.update('open');
  t.update('horns'); // a one-frame flicker restarts the count
  t.update('open');
  assert.equal(t.update('open').pose, 'none', 'two clean frames are not enough');
  assert.equal(t.update('open').pose, 'open', 'three clean frames enter the pose');
  const latch = new PoseLatch(5);
  let fired = 0;
  const tr = new PoseTracker(1);
  for (let i = 0; i < 30; i++) if (latch.fired(tr.update('thumbs-up'), 'thumbs-up')) fired++;
  assert.equal(fired, 1);
});

test('1-euro filter smooths jitter but follows real motion', () => {
  const f = new OneEuroFilter(1.0, 0.02);
  let v = 0;
  for (let i = 0; i < 100; i++) v = f.filter(100 + (i % 2 ? 3 : -3), i * 16);
  assert.ok(Math.abs(v - 100) < 2.5);
  for (let i = 100; i < 160; i++) v = f.filter(500, i * 16);
  assert.ok(v > 490);
});

test('dwell and air targets', () => {
  const d = new DwellTracker();
  assert.equal(d.update('a', 0, 500).fired, false);
  assert.ok(d.update('a', 250, 500).progress > 0.45);
  assert.equal(d.update('a', 500, 500).fired, true);
  assert.equal(d.update('a', 600, 500).fired, false); // latched
  const targets = [{ id: 'x', rect: { x: 0, y: 0, w: 40, h: 40 } }];
  assert.equal(targetAt(targets, { x: 45, y: 20 })?.id, 'x'); // tolerance 10
  assert.equal(targetAt(targets, { x: 60, y: 20 }), null);
});

test('two-hand stretch keeps the pivot under the hands', () => {
  const cam = { x: 100, y: 50, zoom: 1 };
  const a = twoHandAnchor({ x: 400, y: 300 }, { x: 600, y: 300 }, cam);
  const next = twoHandTransform(a, { x: 300, y: 300 }, { x: 700, y: 300 });
  assert.equal(next.zoom, 2);
  // world pivot maps back to the same screen midpoint
  assert.equal(a.pivot.x * next.zoom + next.x, 500);
});

test('cover-crop mapping', () => {
  const p = coverMap({ x: 0.5, y: 0.5 }, { w: 640, h: 480 }, { w: 400, h: 600 });
  assert.deepEqual(p, { x: 200, y: 300 });
});

function drive(engine, seq, t0 = 0) {
  let t = t0;
  for (const [hands, n = 1] of seq) for (let k = 0; k < n; k++) engine.update(hands, (t += 33));
  return t;
}
const H = (pose, opt, handedness = 'Right') => ({ landmarks: syntheticHand(pose, opt), handedness });

test('engine: select mode pinch grabs and carries, open releases', () => {
  const ev = [];
  const e = new HandEngine({ width: 1000, height: 800, onAction: (a) => ev.push(a) });
  drive(e, [[[H('point')], 4], [[H('pinch')], 3], [[H('pinch', { x: 0.45 })], 5], [[H('open', { x: 0.45 })], 4]]);
  const types = ev.map((a) => a.type).filter((x) => x !== 'cursor' && x !== 'dwell');
  assert.equal(types.filter((x) => x === 'grabStart').length, 1);
  assert.ok(types.includes('grabMove'));
  assert.equal(types.filter((x) => x === 'grabEnd').length, 1);
  assert.ok(types.indexOf('grabStart') < types.indexOf('grabEnd'));
});

test('engine: the same pinch pans in move mode and zooms in zoom mode (up = in, closer = in)', () => {
  const ev = [];
  const e = new HandEngine({ width: 1000, height: 800, onAction: (a) => ev.push(a) });
  e.setMode('move');
  // medium sensitivity: a pinch must hold 3 frames (on a 3-frame median), so does the release
  drive(e, [[[H('pinch')], 4], [[H('pinch', { x: 0.4 })], 3], [[H('open')], 6]]);
  assert.ok(ev.some((a) => a.type === 'panStart') && ev.some((a) => a.type === 'panEnd'));
  assert.ok(!ev.some((a) => a.type === 'grabStart'));
  ev.length = 0;
  e.setMode('zoom');
  drive(e, [[[H('pinch', { y: 0.6 })], 4], [[H('pinch', { y: 0.35 })], 8], [[H('open')], 6]]);
  const z = ev.filter((a) => a.type === 'zoomMove');
  assert.ok(z.length && z[z.length - 1].factor > 1.2, 'moving up zooms in');
  ev.length = 0;
  drive(e, [[[H('pinch', { size: 0.15 })], 6], [[H('pinch', { size: 0.24 })], 14], [[H('open')], 3]]);
  const zd = ev.filter((a) => a.type === 'zoomMove');
  assert.ok(zd[zd.length - 1].factor > 1.3, `depth zoom ${zd[zd.length - 1].factor}`);
});

test('engine: air touch presses controls by dwell, pinch, or a 3D push; board suppressed', () => {
  const ev = [];
  const target = { id: 'btn', rect: { x: 480, y: 380, w: 60, h: 60 } }; // cursor near (500, 400)
  const e = new HandEngine({ width: 1000, height: 800, holdMs: 300, aspect: 1, onAction: (a) => ev.push(a), targets: () => [target] });
  const pt = { x: 0.5 + 0.3 * 0.18, y: 0.5 + 0.18 }; // index tip of a point pose ends at (x - 0.3s, y - s), mirrored
  drive(e, [[[H('point', pt)], 14]]);
  assert.ok(ev.some((a) => a.type === 'press' && a.via === 'dwell'), 'dwell press');
  assert.ok(!ev.some((a) => a.type === 'grabStart'), 'board suppressed over a control');
  // push toward the screen (the hand grows quickly): high takes a light push, medium a firm one,
  // low never presses by pushing
  const push = (sensitivity, frames) => {
    const got = [];
    const e2 = new HandEngine({ width: 1000, height: 800, holdMs: 5000, aspect: 1, sensitivity, onAction: (a) => got.push(a), targets: () => [target] });
    drive(e2, [[[H('point', { ...pt, size: 0.18 })], 6], [[H('point', { ...pt, size: 0.24 })], frames]]);
    return got.some((a) => a.type === 'press' && a.via === 'push');
  };
  assert.ok(push('high', 4), 'high: light push presses');
  assert.ok(!push('medium', 4) && push('medium', 8), 'medium: only a firm push presses');
  assert.ok(!push('low', 12), 'low: pushing never presses');
});

test('engine sensitivity: no press while travelling across controls, one press per hold, cool-down between presses', () => {
  const ev = [];
  // a row of 8 dock tiles, 60 px each
  const tiles = Array.from({ length: 8 }, (_, i) => ({ id: `tile${i}`, rect: { x: 100 + i * 60, y: 380, w: 56, h: 56 } }));
  const e = new HandEngine({ width: 1000, height: 800, aspect: 1, onAction: (a) => ev.push(a), targets: () => tiles });
  // the index tip of a point pose sits at (x - 0.3 s, y - s) in camera space, mirrored on screen
  const at = (sx, sy) => ({ x: 1 - sx / 1000 + 0.3 * 0.18, y: sy / 800 + 0.18 });
  // sweep across all tiles at ~200 px/s: about 300 ms over each, never still
  let t = 0;
  for (let i = 0; i <= 72; i++) e.update([{ landmarks: syntheticHand('point', at(110 + i * 6.6, 408)) }], (t += 33));
  assert.equal(ev.filter((a) => a.type === 'press').length, 0, 'travelling never presses');
  // rest on one tile for 3 s: exactly one press, even though the hand stays there
  for (let i = 0; i < 90; i++) e.update([{ landmarks: syntheticHand('point', at(130, 408)) }], (t += 33));
  const presses = ev.filter((a) => a.type === 'press');
  assert.equal(presses.length, 1, 'one press per hold');
  // a pinch right after the press waits out the cool-down
  ev.length = 0;
  const e3 = new HandEngine({ width: 1000, height: 800, aspect: 1, sensitivity: 'low', onAction: (a) => ev.push(a), targets: () => tiles });
  let t3 = 0;
  const pinchAt = (sx) => syntheticHand('pinch', at(sx, 408));
  for (let i = 0; i < 6; i++) e3.update([{ landmarks: syntheticHand('point', at(130, 408)) }], (t3 += 33));
  for (let i = 0; i < 8; i++) e3.update([{ landmarks: pinchAt(130) }], (t3 += 33));
  for (let i = 0; i < 8; i++) e3.update([{ landmarks: syntheticHand('point', at(130, 408)) }], (t3 += 33));
  for (let i = 0; i < 8; i++) e3.update([{ landmarks: pinchAt(130) }], (t3 += 33));
  assert.equal(ev.filter((a) => a.type === 'press').length, 1, 'second pinch inside the 1.1 s cool-down is ignored');
  assert.throws(() => e.setSensitivity('extreme'), RangeError);
});

test('MotionCursor: holds still through tremor, follows real movement without lag', async () => {
  const { MotionCursor, SENSITIVITY } = await import('../src/index.js');
  const m = new MotionCursor(SENSITIVITY.medium);
  let c;
  // resting hand with +-3 px tremor: the cursor stays within 1 px of where it settled
  for (let i = 0; i < 60; i++) c = m.update({ x: 500 + (i % 2 ? 3 : -3), y: 400 + (i % 3) - 1 }, i * 33);
  const settled = { ...c };
  for (let i = 60; i < 120; i++) c = m.update({ x: 500 + (i % 2 ? 3 : -3), y: 400 + (i % 3) - 1 }, i * 33);
  assert.ok(Math.hypot(c.x - settled.x, c.y - settled.y) < 1, 'still through tremor');
  // a steady sweep at 600 px/s: after it settles the cursor tracks within a few px
  for (let i = 0; i < 30; i++) c = m.update({ x: 500 + i * 20, y: 400 }, (120 + i) * 33);
  assert.ok(Math.abs(c.x - (500 + 29 * 20)) < 25, `tracks motion, lag ${500 + 29 * 20 - c.x} px`);
  assert.ok(m.speed > 400 && m.speed < 800, `speed ${m.speed}`);
});

test('engine: two pinching hands stretch; signs fire once', () => {
  const ev = [];
  const e = new HandEngine({ width: 1000, height: 800, signFrames: 5, onAction: (a) => ev.push(a) });
  const two = (gap) => [H('pinch', { x: 0.5 - gap }, 'Left'), H('pinch', { x: 0.5 + gap }, 'Right')];
  drive(e, [[two(0.1), 3], [two(0.2), 4], [[H('open')], 3]]);
  assert.ok(ev.some((a) => a.type === 'stretchStart'));
  assert.ok(ev.some((a) => a.type === 'stretch'));
  assert.ok(ev.some((a) => a.type === 'stretchEnd'));
  ev.length = 0;
  drive(e, [[[H('thumbs-up')], 30]]);
  assert.equal(ev.filter((a) => a.type === 'sign' && a.name === 'thumbs-up').length, 1);
});

test('depth sensor: rest distance, push detection', () => {
  const d = new DepthSensor();
  let r;
  for (let i = 0; i < 20; i++) r = d.update(0.2, i * 33);
  assert.ok(Math.abs(r.depth - 1) < 0.02);
  let pushed = false;
  for (let i = 20; i < 30; i++) pushed = d.update(0.28, i * 33).push || pushed;
  assert.ok(pushed);
});

test('spoken numbers', () => {
  assert.equal(wordsToNumbers('a trillion rows'), '1000000000000 rows');
  assert.equal(wordsToNumbers('two hundred fifty'), '250');
  assert.equal(wordsToNumbers('1.5 million'), '1500000');
  assert.equal(wordsToNumbers('rows ten to twenty'), 'rows 10 to 20');
  assert.equal(wordsToNumbers('open a sheet'), 'open a sheet');
});

test('column matching', () => {
  const cols = ['date', 'region', 'units', 'unit_price', 'revenue'];
  assert.equal(matchColumn('price', cols), 'unit_price');
  assert.equal(matchColumn('column c', cols), 'units');
  assert.equal(matchColumn('revenu', cols), 'revenue');
  assert.equal(matchColumn('zzz', cols), null);
});

test('command intents', () => {
  const ctx = { columns: ['date', 'region', 'units', 'price', 'revenue'] };
  const P = (s) => parseCommand(s, ctx);
  assert.deepEqual([P('new sheet').intent, P('new sheet').kind], ['open', 'sheet']);
  assert.equal(P('open a chart').kind, 'chart');
  assert.equal(P('new document').kind, 'doc');
  assert.equal(P('new presentation').kind, 'slides');
  const s = P('average of price from row 10 to 500');
  assert.deepEqual([s.intent, s.op, s.column, s.from, s.to], ['stat', 'mean', 'price', 9, 500]);
  assert.equal(P('what is the median units').op, 'median');
  assert.equal(P('total revenue').column, 'revenue');
  assert.deepEqual([P('arrange in a circle').intent, P('arrange in a circle').mode], ['arrange', 'ring']);
  assert.equal(P('zoom in').dir, 'in');
  assert.equal(P('forecast next 30 revenue').n, 30);
  const c = P('correlate units and revenue');
  assert.deepEqual([c.intent, c.a, c.b], ['correlate', 'units', 'revenue']);
  const g = P('group revenue by region');
  assert.deepEqual([g.intent, g.by, g.column], ['groupby', 'region', 'revenue']);
  assert.equal(P('create virtual AP 5 3 a trillion rows').spec, 'AP 5 3 1000000000000');
  assert.equal(P('90th percentile price').q, 0.9);
  assert.equal(P('find 42').value, 42);
  assert.equal(P('stop listening').intent, 'voice');
  assert.equal(P('stop listening').on, false);
  assert.equal(P('voice off').on, false);
  for (const s of ['voice on', 'always listen', 'keep listening', 'turn on the mic', 'enable voice', 'listen always']) {
    assert.deepEqual([P(s).intent, P(s).on], ['voice', true], s);
  }
  assert.equal(P('punch it').intent, 'launch');
  assert.equal(P('export as word').format, 'docx');
  assert.equal(P('export to excel').format, 'xlsx');
  assert.equal(P('export powerpoint').format, 'pptx');
  assert.equal(P('the quick brown fox').intent, 'dictate');
});

test('hands and voice never overlap: every intent belongs to exactly one channel', () => {
  const spatial = ['arrange', 'zoom', 'pan', 'focus', 'maximize', 'close', 'handmode'];
  for (const i of spatial) assert.equal(intentChannel(i), 'hands', i);
  for (const i of ['stat', 'describe', 'open', 'demo', 'virtual', 'save', 'export', 'dictate', 'forecast', 'launch']) assert.equal(intentChannel(i), 'voice', i);
});

test('calendar and task intents (voice owns meaning)', async () => {
  const { parseCommand, parseTime, parseDuration, parseDay, parseRepeat, allowedFor } = await import('../src/index.js');
  const p = (s) => parseCommand(s, { columns: ['revenue', 'units'] });
  let r = p('schedule a meeting with alex and priya tomorrow at 3pm for 30 minutes');
  assert.equal(r.intent, 'schedule');
  assert.deepEqual(r.with, ['Alex', 'Priya']);
  assert.deepEqual(r.day, { offset: 1 });
  assert.deepEqual(r.time, { h: 15, m: 0 });
  assert.equal(r.minutes, 30);
  r = p('set up weekly standup every monday at 9 for 10 weeks');
  assert.deepEqual(r.repeat, { every: 'week', count: 10 });
  assert.equal(r.day.weekday, 1);
  assert.equal(r.time.h, 9, '9 without am/pm stays morning');
  assert.equal(p('schedule review about Q3 budget next tuesday at 2 for 1.5 hours').title, 'Q3 budget');
  assert.deepEqual(parseTime('at 2'), { h: 14, m: 0 }, 'a bare 1-7 is afternoon');
  assert.deepEqual(parseTime('at 12 am'), { h: 0, m: 0 });
  assert.deepEqual(parseTime('at 10:30 am'), { h: 10, m: 30 });
  assert.equal(parseTime('at 25'), null);
  assert.equal(parseDuration('for 2 hours 15 minutes'), 135);
  assert.equal(parseDuration('for an hour'), 60);
  assert.deepEqual(parseDay('on 2026-12-24'), { date: '2026-12-24' });
  assert.deepEqual(parseDay('in 3 days'), { offset: 3 });
  assert.equal(parseRepeat('daily for 5 days').count, 5);
  assert.equal(p('find a free slot tomorrow for 45 minutes').intent, 'freeslot');
  assert.equal(p('find a free slot tomorrow for 45 minutes').minutes, 45);
  assert.equal(p('my agenda today').intent, 'agenda');
  assert.deepEqual([p('cancel meeting with alex').intent, p('cancel meeting with alex').title], ['unschedule', 'alex']);
  r = p('add task send the report tomorrow');
  assert.deepEqual([r.intent, r.title, r.due.offset, r.priority], ['task', 'send the report', 1, 'normal']);
  assert.equal(p('remind me to call the bank urgent').priority, 'high');
  assert.equal(p('complete task 2').index, 1);
  assert.equal(p('mark buy milk as done').match, 'buy milk');
  assert.equal(p('clear completed tasks').intent, 'taskclear');
  assert.deepEqual([p('new task').kind, p('open calendar').kind, p('new todo list').kind], ['tasks', 'calendar', 'tasks']);
  assert.equal(p('export calendar').format, 'ics');
  // existing intents are unaffected
  assert.equal(p('arrange grid').intent, 'arrange');
  assert.equal(p('average of revenue').column, 'revenue');
  // channel policy: scheduling is meaning (voice), layout is space (hands)
  assert.ok(allowedFor('schedule', 'voice') && !allowedFor('schedule', 'hands'));
  assert.ok(allowedFor('arrange', 'hands') && !allowedFor('arrange', 'voice'));
  assert.ok(allowedFor('arrange', 'keyboard'));
});

test('whiteboard, sticky notes, notepad and window states', async () => {
  const { parseCommand, intentChannel } = await import('../src/index.js');
  const p = (s) => parseCommand(s);
  assert.deepEqual(['new whiteboard', 'open sketch', 'new sticky note', 'add a post-it', 'open notepad', 'new note'].map((s) => p(s).kind), ['whiteboard', 'whiteboard', 'sticky', 'sticky', 'note', 'note']);
  assert.deepEqual([p('full screen').intent, p('full screen').on, p('exit full screen').on], ['fullscreen', true, false]);
  assert.deepEqual([p('minimize').intent, p('minimize all').all, p('restore all windows').intent], ['minimize', true, 'restore']);
  assert.equal(p('maximize').intent, 'maximize');
  for (const i of ['minimize', 'restore', 'fullscreen', 'maximize']) assert.equal(intentChannel(i), 'hands');
});

test('app orb: show/hide apps by voice, shared with hands and snaps', async () => {
  const { parseCommand, allowedFor } = await import('../src/index.js');
  const p = (s) => parseCommand(s);
  for (const s of ['show apps', 'unfold', 'open the sidebar', 'show all apps', 'apps', 'expand dock']) assert.deepEqual([p(s).intent, p(s).open], ['dock', true], s);
  for (const s of ['hide apps', 'fold', 'fold up', 'close the dock', 'collapse sidebar']) assert.deepEqual([p(s).intent, p(s).open], ['dock', false], s);
  assert.equal(p('toggle apps').toggle, true);
  assert.equal(p('open calendar').intent, 'open', 'opening an app is not the dock');
  assert.ok(allowedFor('dock', 'voice') && allowedFor('dock', 'hands') && allowedFor('launch', 'hands'));
});

test('finger snap: bright click that dies fast; speech, thumps and hiss are ignored', async () => {
  const { SnapDetector, synthAudio, detectSnaps } = await import('../src/index.js');
  const snap = detectSnaps(synthAudio('snap', { at: 150 }));
  assert.equal(snap.length, 1, `one snap, got ${snap}`);
  assert.ok(snap[0] >= 150 && snap[0] <= 150 + 130, `reported within the decay window: ${snap[0]} ms`);
  assert.equal(detectSnaps(synthAudio('speech', { ms: 800 })).length, 0, 'speech');
  assert.equal(detectSnaps(synthAudio('thump')).length, 0, 'low thump');
  assert.equal(detectSnaps(synthAudio('hiss', { ms: 800 })).length, 0, 'sustained hiss');
  assert.equal(detectSnaps(synthAudio('snap', { at: 150, seed: 3 }).map((v) => v * 0.004)).length, 0, 'too quiet');
  // two snaps 600 ms apart both count; two 200 ms apart count once (cooldown)
  const two = (gap) => {
    const a = synthAudio('snap', { ms: 1200, at: 100 });
    const b = synthAudio('snap', { ms: 1200, at: 100 + gap, seed: 11 });
    return detectSnaps(a.map((v, i) => Math.max(-1, Math.min(1, v + b[i]))));
  };
  assert.equal(two(600).length, 2);
  assert.equal(two(200).length, 1);
  const f = SnapDetector.features(new Float32Array([0, 1, 0, -1, 0, 1, 0, -1]));
  assert.ok(f.bright > 1.5, 'alternating signal is bright');
});

test('finger snap: a real-sounding snap (2.2 kHz ring, quiet mic, mains hum) the way the app polls', async () => {
  const { synthAudio, detectSnaps, SnapDetector } = await import('../src/index.js');
  // the app reads 1024 samples every ~16 ms (overlapping frames), at 48 kHz or 44.1 kHz
  for (const sampleRate of [48000, 44100]) {
    const poll = (sig) => detectSnaps(sig, { sampleRate, frame: 1024, hop: Math.round(sampleRate * 0.016), detector: new SnapDetector({ sampleRate }) });
    for (const at of [150, 157, 163]) {
      const hits = poll(synthAudio('realsnap', { sampleRate, at, hum: 0.05 }));
      assert.equal(hits.length, 1, `${sampleRate} Hz, snap at ${at} ms: ${hits}`);
      assert.ok(hits[0] - at < 160, `reported quickly: ${hits[0] - at} ms`);
    }
    assert.equal(poll(synthAudio('realsnap', { sampleRate, at: 150 }).map((v) => v * 0.3)).length, 1, `${sampleRate} Hz, a softer snap`);
    assert.equal(poll(synthAudio('speech', { sampleRate, ms: 900, hum: 0.05 })).length, 0, 'speech');
    assert.equal(poll(synthAudio('plosive', { sampleRate, ms: 900 })).length, 0, 'a "t" inside a word');
    assert.equal(poll(synthAudio('thump', { sampleRate, hum: 0.05 })).length, 0, 'thump');
    assert.equal(poll(synthAudio('hiss', { sampleRate, ms: 900 })).length, 0, 'hiss');
  }
});

test('AI ask, .omniws files, lattice lock/unlock, cosmic themes', async () => {
  const { parseCommand, intentChannel } = await import('../src/index.js');
  const p = (s) => parseCommand(s, { columns: ['revenue'] });
  assert.deepEqual([p('ask ai Summarise revenue by Region').intent, p('ask ai Summarise revenue by Region').prompt], ['ask', 'Summarise revenue by Region']);
  assert.equal(p('computer, plan my tomorrow').prompt, 'plan my tomorrow');
  assert.equal(p('hey omni what is on today').intent, 'ask');
  assert.equal(p('open ai studio').kind, 'aistudio');
  assert.equal(p('export workspace').intent, 'exportws');
  assert.equal(p('backup everything').intent, 'exportws');
  assert.equal(p('export to excel').intent, 'export', 'office export unaffected');
  assert.equal(p('import workspace file').intent, 'importws');
  assert.deepEqual([p('lock box q3').intent, p('lock box q3').name], ['lock', 'q3']);
  assert.equal(p('unlock lattice box').intent, 'unlock');
  assert.equal(p('new lattice box called Q3 plan').intent, 'lattice');
  assert.equal(p('new lattice box called Q3 plan').name, 'q3 plan');
  for (const th of ['universe', 'galaxy', 'multiverse', 'omniverse']) assert.deepEqual([p(`${th} theme`).intent, p(`${th} theme`).theme], ['theme', th]);
  assert.equal(p('switch to galactic view').theme, 'galaxy');
  assert.equal(p('light mode').theme, 'light');
  assert.equal(intentChannel('lock'), 'hands', 'locking is spatial');
  assert.equal(intentChannel('ask'), 'voice');
});

test('wellbeing: hand openness, breathing pacer adherence, opposition sequences, breaks', async () => {
  const { handOpenness, BreathPacer, OppositionSequence, breakDue, syntheticOpenness, syntheticOpposition, syntheticHand } = await import('../src/index.js');
  // openness is monotone and size-invariant
  const lv = [0, 0.25, 0.5, 0.75, 1].map((l) => handOpenness(syntheticOpenness(l)));
  for (let i = 1; i < lv.length; i++) assert.ok(lv[i] > lv[i - 1], `monotone ${lv}`);
  assert.ok(lv[0] < 0.15 && lv[4] > 0.85, `fist ~0, open ~1: ${lv}`);
  assert.ok(Math.abs(handOpenness(syntheticOpenness(0.5, { size: 0.3, x: 0.3 })) - lv[2]) < 1e-9, 'same at another size/place');
  // pacer: 6 breaths/min, 4 s in, 6 s out
  const p = new BreathPacer({ bpm: 6, inhale: 0.4 });
  assert.equal(p.target(0).level, 0);
  assert.ok(Math.abs(p.target(4000).level - 1) < 1e-9);
  assert.equal(p.target(2000).phase, 'in');
  assert.equal(p.target(7000).phase, 'out');
  assert.equal(p.target(30500).breaths, 3);
  // a hand that follows the pacer scores high; a still hand scores low
  const follow = new BreathPacer();
  const still = new BreathPacer();
  let a;
  let b;
  for (let t = 0; t <= 60000; t += 100) {
    a = follow.update(t, handOpenness(syntheticOpenness(follow.target(t).level)));
    b = still.update(t, handOpenness(syntheticOpenness(0.5)));
  }
  assert.ok(a.adherence > 0.9, `follower ${a.adherence}`);
  assert.ok(b.adherence < 0.75, `still ${b.adherence}`);
  // opposition sequence: index, middle, ring, pinky with releases between
  const seq = new OppositionSequence();
  const run = (fingers, t0 = 0) => {
    const ev = [];
    let t = t0;
    for (const f of fingers) {
      ev.push(seq.update(syntheticOpposition(f), (t += 150)));
      ev.push(seq.update(syntheticOpposition(f), (t += 50))); // held: no repeat
      ev.push(seq.update(syntheticOpposition(null), (t += 150)));
    }
    return ev.filter((e) => e.event);
  };
  let ev = run(['index', 'middle', 'ring', 'pinky']);
  assert.deepEqual(ev.map((e) => e.event), ['touch', 'touch', 'touch', 'sequence']);
  assert.equal(ev[3].ms, 3 * 350 + 0, 'timed from first to last touch');
  ev = run(['index', 'ring'], 5000);
  assert.deepEqual(ev.map((e) => e.event), ['touch', 'wrong']);
  assert.deepEqual(seq.stats().sequences, 1);
  assert.equal(seq.stats().errors, 1);
  assert.equal(seq.update(syntheticHand('open'), 9000).event, null, 'open hand is not a touch');
  // breaks
  assert.equal(breakDue({ activeMs: 55 * 60000, sinceBreakMs: 55 * 60000 }), true);
  assert.equal(breakDue({ activeMs: 5 * 60000, sinceBreakMs: 55 * 60000 }), false);
});

test('hidden ergonomics: arm load lowers the input zone, slips lengthen dwell, tremor widens targets', async () => {
  const { ComfortModel, enduranceTime, shoulderLoad, mapZone, HandEngine, syntheticHand } = await import('../src/index.js');
  // Rohmert curve: sustainable below 15%, shorter endurance with more load
  assert.equal(enduranceTime(0.1), Infinity);
  assert.ok(enduranceTime(0.5) < enduranceTime(0.3));
  assert.ok(shoulderLoad(0.1) > shoulderLoad(0.9));

  const c = new ComfortModel();
  let tune = c.update({ x: 0.5, y: 0.5 }, 0);
  const zone0 = tune.zone;
  // two minutes with the arm raised high
  for (let t = 0; t <= 120000; t += 50) tune = c.update({ x: 0.5, y: 0.12 }, t);
  assert.ok(tune.load > 0.5, `load ${tune.load}`);
  assert.ok(tune.zone.y0 > zone0.y0, 'zone drifts down so the arm can rest lower');
  // the same screen point is reached with a lower hand
  const top = mapZone({ x: 0.5, y: tune.zone.y0 }, tune.zone);
  assert.equal(top.y, 0);
  // rest recovers
  for (let t = 120000; t <= 240000; t += 50) tune = c.update(null, t);
  assert.ok(tune.load < 0.05);

  // self-calibrating dwell: slips (quick undo) lengthen it, clean presses shorten it
  const d = new ComfortModel();
  d.notePress(1000);
  d.noteUndo(1800);
  assert.equal(d.tuning().holdMs, 730);
  d.noteUndo(9000); // long after: not a slip
  assert.equal(d.tuning().holdMs, 730);
  for (let i = 0; i < 10; i++) d.notePress(20000 + i * 5000);
  assert.equal(d.tuning().holdMs, 670);
  assert.equal(d.holdFor({ deliberate: true }), Math.round(670 * 1.6));

  // tremor: small resting jitter widens target tolerance and smooths more
  const tr = new ComfortModel();
  let tt;
  for (let i = 0; i < 400; i++) tt = tr.update({ x: 0.5 + (i % 2 ? 0.004 : -0.004), y: 0.6 }, i * 33);
  assert.ok(tt.tolerance > 20, `tolerance ${tt.tolerance}`);
  assert.ok(tt.smoothing.minCutoff < 1.0);

  // engine integration: deliberate targets need a longer hold
  const presses = [];
  const eng = new HandEngine({ width: 1000, height: 1000, comfort: new ComfortModel(), targets: () => [{ id: 'close', deliberate: true, rect: { x: 0, y: 0, w: 1000, h: 1000 } }], onAction: (e) => e.type === 'press' && presses.push(e) });
  // medium sensitivity: dwell 850 ms, deliberate 1.6x = 1360 ms (after the pose settles)
  for (let t = 0; t <= 1100; t += 33) eng.update([{ landmarks: syntheticHand('open', { x: 0.5, y: 0.6 }) }], t);
  assert.equal(presses.length, 0, 'past a normal dwell, not yet the deliberate one');
  for (let t = 1133; t <= 1800; t += 33) eng.update([{ landmarks: syntheticHand('open', { x: 0.5, y: 0.6 }) }], t);
  assert.equal(presses.length, 1);
});

test('explicit task phrasing wins over meeting words; priority prefixes; weekday due dates', async () => {
  const { parseCommand: p } = await import('../src/index.js');
  const a = p('add high priority task book the venue by friday');
  assert.deepEqual([a.intent, a.title, a.priority, a.due], ['task', 'book the venue', 'high', { weekday: 5, next: false }]);
  assert.equal(p('add task review deck tomorrow').intent, 'task');
  assert.equal(p('new urgent task call ops').priority, 'high');
  assert.equal(p('add a low priority task tidy desk').priority, 'low');
  assert.equal(p('new todo list').kind, 'tasks');
  assert.equal(p('schedule a review friday at 2').intent, 'schedule');
});

test('commands: clear, reset (with confirm), stack view by category, templates, AI diagrams, Kaggle, AR', () => {
  const p = (t) => parseCommand(t);
  for (const t of ['clear everything', 'clear all', 'close all windows', 'close everything', 'clear the board']) assert.equal(p(t).intent, 'closeall', t);
  assert.deepEqual([p('close others').intent, p('close others').keepFocus], ['closeall', true]);
  for (const t of ['reset', 'reset everything', 'start over', 'new workspace', 'factory reset']) assert.deepEqual([p(t).intent, !!p(t).confirmed], ['reset', false], t);
  assert.equal(p('confirm reset').confirmed, true);
  assert.equal(p('reset view').intent, 'zoom'); // still the view reset
  assert.equal(p('clear the whiteboard').intent, 'clearink');
  assert.equal(p('clear notifications').intent, 'cleartoasts');
  assert.equal(p('clear completed tasks').intent, 'taskclear');
  for (const t of ['stack view', 'vertical stack', 'linear stack', 'stack layout']) assert.deepEqual([p(t).intent, p(t).mode, p(t).cat], ['layout', 'stack', 'all'], t);
  assert.deepEqual([p('show office apps').mode, p('show office apps').cat], ['stack', 'office']);
  assert.equal(p('stack data').cat, 'data');
  assert.equal(p('board view').mode, 'board');
  assert.deepEqual([p('arrange in a stack').intent, p('arrange in a stack').mode], ['arrange', 'stack']);
  assert.equal(p('show apps').intent, 'dock');
  assert.deepEqual([p('open templates').intent, p('open templates').kind], ['open', 'templates']);
  assert.deepEqual([p('brd template').intent, p('brd template').q], ['template', 'brd']);
  assert.equal(p('use template stakeholder raci').q, 'stakeholder raci');
  assert.deepEqual([p('design a flow diagram for loan approval').intent, p('design a flow diagram for loan approval').brief], ['aidiagram', 'loan approval']);
  assert.deepEqual([p('kaggle competitions').intent, p('kaggle competitions').page], ['kaggle', 'competitions']);
  assert.deepEqual([p('new kaggle notebook').page, p('new kaggle notebook').fresh], ['notebooks', true]);
  assert.equal(p('open kaggle benchmarks').page, 'benchmarks');
  assert.deepEqual([p('photo to 3d').intent, p('photo to 3d').kind], ['open', 'ar3d']);
  assert.equal(p('place it in my room').intent, 'ar3dmode');
  assert.equal(p('export the 3d model').intent, 'ar3dexport');
  assert.equal(p('open my twin').kind, 'twin');
  assert.equal(p('new document').kind, 'doc');
  assert.equal(p('open notepad').kind, 'note');
});

test('commands: share (lifetime by default, cloud on request), QR code, restore previous workspace', () => {
  const p = (s) => parseCommand(s);
  assert.equal(p('share').intent, 'share');
  assert.equal(p('share').mode, undefined);
  assert.equal(p('share link').intent, 'share');
  assert.equal(p('show the QR code').intent, 'share');
  assert.equal(p('share QR code').intent, 'share');
  assert.equal(p('share cloud link').mode, 'cloud');
  assert.equal(p('share a lifetime link').mode, 'lifetime');
  assert.equal(p('restore previous workspace').intent, 'restorews');
  assert.equal(p('bring back my board').intent, 'restorews');
  assert.equal(p('restore all').intent, 'restore', 'window restore is unchanged');
});

test('finger snap seen by the camera: fast set -> release fires once; slow, fist, pinch and open never do', async () => {
  const { HandEngine, SnapGesture, syntheticHand } = await import('../src/index.js');
  const frames = (poses, t0 = 0, dt = 33) => poses.map((p, i) => [syntheticHand(p, { x: 0.5, y: 0.5 }), t0 + i * dt]);
  const run = (seq) => {
    const g = new SnapGesture();
    return seq.filter(([lm, t]) => g.update(lm, t)).length;
  };
  // a snap: thumb on the middle fingertip for a few frames, then flicked within one or two frames
  assert.equal(run(frames(['open', 'snap-set', 'snap-set', 'snap-set', 'snap-release', 'snap-release', 'open'])), 1);
  // tracking dropped a blurred frame in the flick: still a snap (within 260 ms)
  assert.equal(run([...frames(['snap-set', 'snap-set', 'snap-set']), [syntheticHand('snap-release'), 66 + 200]]), 1);
  // too slow: the release comes 400 ms after the set
  assert.equal(run([...frames(['snap-set', 'snap-set']), [syntheticHand('open'), 150], [syntheticHand('open'), 300], [syntheticHand('snap-release'), 433]]), 0);
  // a single set frame (a glitch) is not armed
  assert.equal(run(frames(['open', 'snap-set', 'snap-release'])), 0);
  for (const pose of ['open', 'fist', 'pinch', 'point', 'peace', 'thumbs-up']) {
    assert.equal(run(frames(Array(20).fill(pose))), 0, pose);
    assert.equal(run(frames(['snap-set', 'snap-set', 'snap-set', pose, pose])), 0, `set -> ${pose}`);
  }
  // two snaps 1 s apart both count; a second flick 300 ms later is in the cool-down
  const seq = (t0) => frames(['snap-set', 'snap-set', 'snap-set', 'snap-release'], t0);
  assert.equal(run([...seq(0), ...seq(1000)]), 2);
  assert.equal(run([...seq(0), ...seq(300)]), 1);

  // through the engine: a 'snap' action, and no press, grab or pinch on the way
  const acts = [];
  const engine = new HandEngine({ width: 1000, height: 800, onAction: (a) => acts.push(a) });
  frames(['open', 'open', 'snap-set', 'snap-set', 'snap-set', 'snap-release', 'snap-release', 'open']).forEach(([lm, t]) => engine.update([{ landmarks: lm, handedness: 'Right' }], 1000 + t));
  assert.equal(acts.filter((a) => a.type === 'snap').length, 1);
  assert.equal(acts.some((a) => ['press', 'grabStart'].includes(a.type)), false);
  assert.equal(acts.some((a) => a.type === 'cursor' && a.pinching), false);
});

test('commands: apps menu position (left, right, top, bottom)', () => {
  const p = (s) => parseCommand(s);
  for (const [s, side] of [['menu on the right', 'right'], ['put the menu on the left', 'left'], ['move the dock to the top', 'top'], ['apps menu at the bottom', 'bottom'], ['sidebar right', 'right']]) {
    const r = p(s);
    assert.equal(r.intent, 'dockside', s);
    assert.equal(r.side, side, s);
  }
  assert.equal(p('show apps').intent, 'dock');
});

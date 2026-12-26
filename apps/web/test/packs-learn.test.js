import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACKS, PACK_BY_ID, OPTIONAL_PACKS, APP_META, packOf, intentPack, packOn, packsFor, packFromWords, packsFromQuery } from '../src/packs/index.js';
import { LESSONS, GESTURE_GUIDE, lessonFor } from '../src/learn/content.js';
import { rng, makeSequence, scoreAnswer, nextSpan, calibration, breathTarget, GYM_SIGNS } from '../src/learn/mindgym.js';
import { meetingFromIntent, zoneOffset, zonedTime, formatZoned, resolveDay } from '../src/lib/calendar.js';
import { parseCommand } from '@omni/hands-voice';

test('packs: core is the minimal app (notepad, sticky, tasks, calendar), always on', () => {
  assert.deepEqual(Object.keys(PACK_BY_ID.core.apps).sort(), ['calendar', 'note', 'sticky', 'tasks']);
  assert.equal(packOn({ packs: {} }, 'core'), true);
  assert.equal(packOn({ packs: {} }, 'office'), false);
  assert.deepEqual(OPTIONAL_PACKS, ['office', 'ai', 'ar', 'assist', 'virtual', 'identity']);
  assert.deepEqual(PACKS.map((p) => p.name), ['omni_core', 'omni_office_pack', 'omni_ai_pack', 'omni_ar_pack', 'omni_assist_pack', 'omni_virtual_pack', 'omni_identity_pack']);
});

test('packs: every app belongs to exactly one pack; intents map to their pack', () => {
  const seen = new Map();
  for (const p of PACKS) for (const k of Object.keys(p.apps)) {
    assert.ok(!seen.has(k), `${k} in two packs`);
    seen.set(k, p.id);
  }
  assert.equal(packOf('sheet'), 'office');
  assert.equal(packOf('note'), 'core');
  assert.equal(packOf('vlattice'), 'virtual');
  assert.equal(packOf('lifepass'), 'identity');
  assert.equal(intentPack('ask'), 'ai');
  assert.equal(intentPack('schedule'), null); // core intents need no pack
  assert.equal(APP_META.calendar.pack, 'core');
});

test('packs: a saved board keeps its packs; words and URLs pick packs', () => {
  assert.deepEqual(packsFor([{ kind: 'note' }, { kind: 'sheet' }, { kind: 'ar3d' }]), { office: true, ar: true });
  assert.equal(packFromWords('office pack'), 'office');
  assert.equal(packFromWords('the virtual omni'), 'virtual');
  assert.equal(packFromWords('lifepass'), 'identity');
  assert.equal(packFromWords('nothing here'), null);
  assert.deepEqual(packsFromQuery('none'), {});
  assert.deepEqual(Object.keys(packsFromQuery('all')), OPTIONAL_PACKS);
  assert.deepEqual(packsFromQuery('office,ai,bogus'), { office: true, ai: true });
});

test('learning: every pack has a lesson, every lesson example parses to an intent', () => {
  for (const p of PACKS) assert.ok(LESSONS.some((l) => l.pack === p.id), p.id);
  for (const l of LESSONS) for (const s of l.say) {
    const first = s.split('  ·  ')[0];
    const r = parseCommand(first);
    assert.notEqual(r.intent, 'none', first);
  }
  assert.equal(lessonFor('calendar'), 'calendar');
  assert.equal(lessonFor('the meetings feature'), 'calendar');
  assert.equal(lessonFor('hand gestures'), 'gestures');
  assert.equal(lessonFor('lifepass'), 'identity');
  assert.ok(GESTURE_GUIDE.length >= 15);
});

test('mind gym: sequences, scoring, adaptive span, confidence calibration, breath', () => {
  const r = rng(7);
  const seq = makeSequence(r, 6);
  assert.equal(seq.length, 6);
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1]);
  assert.ok(seq.every((s) => GYM_SIGNS.includes(s)));
  assert.deepEqual(makeSequence(rng(7), 6), seq); // seeded: replayable
  assert.deepEqual(scoreAnswer(['a', 'b', 'c'], ['a', 'x', 'c']), { right: 2, of: 3, perfect: false });
  assert.equal(nextSpan(3, [{ perfect: true }]), 4);
  assert.equal(nextSpan(4, [{ perfect: false }, { perfect: false }]), 3);
  assert.equal(nextSpan(4, [{ perfect: true }, { perfect: false }]), 4);
  const calm = calibration([{ confidence: 5, right: 3, of: 3 }, { confidence: 1, right: 0, of: 3 }]);
  assert.equal(calm.score, 1);
  assert.equal(calibration([{ confidence: 5, right: 0, of: 3 }]).bias, 'over');
  assert.ok(breathTarget(0) < 0.01 && Math.abs(breathTarget(4000) - 1) < 0.01 && breathTarget(10000 - 1) < 0.01);
});

test('calendar: meetings in another time zone land on the right instant', () => {
  const now = new Date(2026, 11, 26, 9, 0).getTime();
  // UTC offset arithmetic, independent of this machine's zone
  const t = zonedTime(2026, 11, 28, 15, 0, { offset: 330 });
  assert.equal(new Date(t).toISOString(), '2026-12-28T09:30:00.000Z');
  assert.equal(zoneOffset('Asia/Kolkata', t), 330);
  assert.equal(zoneOffset('America/New_York', t), -300);
  assert.equal(zoneOffset('America/New_York', Date.UTC(2026, 6, 1)), -240); // summer time
  assert.equal(formatZoned(t, { zone: 'Asia/Kolkata', label: 'IST' }), '15:00 IST');
  const pst = meetingFromIntent(parseCommand('book a call with Sam on december 30 at 9 am PST'), [], now, 'm1').meeting;
  assert.equal(new Date(pst.start).toISOString(), '2026-12-30T17:00:00.000Z');
  assert.equal(pst.tz.label, 'PST');
  assert.equal(formatZoned(pst.start, pst.tz), '09:00 PST');
  const lon = meetingFromIntent(parseCommand('schedule a review on the 30th of december at 10 London time'), [], now, 'm2').meeting;
  assert.equal(new Date(lon.start).toISOString(), '2026-12-30T10:00:00.000Z');
  const soon = meetingFromIntent(parseCommand('set up a sync in 2 hours'), [], now, 'm3').meeting;
  assert.equal(soon.start, now + 120 * 60000);
  assert.equal(resolveDay({ month: 0, dom: 3 }, now), new Date(2027, 0, 3).getTime()); // January 3rd is next year
});

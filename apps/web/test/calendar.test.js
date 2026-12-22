import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '@omni/hands-voice';
import { occurrences, agenda, findFreeSlot, conflicts, meetingFromIntent, resolveDay, startOfWeek, addDays, ruleSavings, occurrenceStart } from '../src/lib/calendar.js';

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const NOW = at(2026, 12, 22, 10, 7); // Tuesday 22 Dec 2026, 10:07

test('day resolution: today, tomorrow, weekdays, next weekday, ISO dates', () => {
  assert.equal(resolveDay({ offset: 0 }, NOW), at(2026, 12, 22));
  assert.equal(resolveDay({ offset: 1 }, NOW), at(2026, 12, 23));
  assert.equal(resolveDay({ weekday: 5 }, NOW), at(2026, 12, 25), 'friday = coming friday');
  assert.equal(resolveDay({ weekday: 2 }, NOW), at(2026, 12, 29), 'tuesday on a tuesday = a week later');
  assert.equal(resolveDay({ weekday: 5, next: true }, NOW), at(2027, 1, 1), 'next friday = friday of next week');
  assert.equal(resolveDay({ weekday: 1, next: true }, NOW), at(2026, 12, 28), 'next monday is already next week');
  assert.equal(resolveDay({ date: '2027-03-01' }, NOW), at(2027, 3, 1));
  assert.equal(startOfWeek(NOW), at(2026, 12, 21));
});

test('every weekday: Mon-Fri only, closed form, weekend start moves to Monday, RRULE BYDAY', async () => {
  const { meeting } = meetingFromIntent(parseCommand('schedule standup every weekday at 9 for 15 minutes'), [], NOW, 'w1');
  assert.equal(meeting.every, 'weekday');
  assert.equal(meeting.count, 10);
  const occ = occurrences(meeting, at(2026, 12, 1), at(2027, 2, 1));
  assert.equal(occ.length, 10);
  assert.ok(occ.every((o) => o.at === occurrenceStart(meeting, o.k)));
  assert.deepEqual(occ.map((o) => new Date(o.at).getDay()), [2, 3, 4, 5, 1, 2, 3, 4, 5, 1], 'Tue 22 Dec onwards, weekends skipped');
  // a long series: the week view of mid-2030 finds exactly Mon-Fri by inversion
  const long = { ...meeting, count: 5000 };
  const wk = startOfWeek(at(2030, 6, 12));
  assert.deepEqual(occurrences(long, wk, addDays(wk, 7)).map((o) => new Date(o.at).getDay()), [1, 2, 3, 4, 5]);
  const sat = at(2026, 12, 26, 10); // a Saturday
  const fromSat = meetingFromIntent(parseCommand('schedule standup every weekday at 9'), [], sat, 'w2').meeting;
  assert.equal(new Date(fromSat.start).getDay(), 1);
  const { ics } = await import('@omni/office-writers');
  assert.match(ics([{ ...meeting, start: new Date(meeting.start) }]), /RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=10/);
});

test('a 500-week series is one rule; a week view finds its occurrence by AP inversion', () => {
  const m = { id: 's', title: 'Standup', start: at(2026, 12, 21, 9), minutes: 15, every: 'week', count: 500 };
  const wk = startOfWeek(at(2034, 6, 14));
  const occ = occurrences(m, wk, addDays(wk, 7));
  assert.equal(occ.length, 1);
  assert.equal(new Date(occ[0].at).getHours(), 9, 'wall-clock time kept across DST changes');
  assert.equal(new Date(occ[0].at).getDay(), 1);
  assert.equal(occ[0].at, occurrenceStart(m, occ[0].k));
  assert.equal(occurrences(m, at(2040, 1, 1), at(2040, 2, 1)).length, 0, 'after the last occurrence');
  const daily = { id: 'd', title: 'Gym', start: at(2026, 12, 21, 7), minutes: 60, every: 'day', count: 10 };
  assert.equal(occurrences(daily, at(2026, 12, 21), at(2027, 1, 31)).length, 10);
  const s = ruleSavings(m);
  assert.ok(s.ruleBytes < 200 && s.listedBytes > 20000, `rule ${s.ruleBytes} B vs listed ${s.listedBytes} B`);
});

test('free slots skip busy time on a 15-minute grid inside working hours', () => {
  const ms = [
    { id: 'a', title: 'A', start: at(2026, 12, 23, 9), minutes: 60 },
    { id: 'b', title: 'B', start: at(2026, 12, 23, 10, 10), minutes: 50 },
    { id: 's', title: 'Standup', start: at(2026, 12, 21, 11), minutes: 15, every: 'day', count: 30 },
  ];
  const day = at(2026, 12, 23);
  // 9-10 busy, 10:00-10:10 too short for 30 min, 10:10-11:00 busy, 11:00-11:15 standup -> 11:15
  assert.equal(findFreeSlot(ms, day, 30), at(2026, 12, 23, 11, 15));
  assert.equal(findFreeSlot(ms, day, 10), at(2026, 12, 23, 10, 0), 'a 10-minute gap fits');
  assert.equal(findFreeSlot(ms, at(2026, 12, 22), 30, { notBefore: NOW }), at(2026, 12, 22, 10, 15), 'today starts after now, rounded up');
  assert.equal(findFreeSlot(ms, day, 600), null, 'longer than the free part of the day');
  assert.equal(agenda(ms, day, addDays(day, 1)).map((o) => o.title).join(), 'A,B,Standup');
});

test('voice -> meeting rule, with clash detection', () => {
  const existing = [{ id: 'x', title: 'Review', start: at(2026, 12, 23, 15, 15), minutes: 30 }];
  const cmd = (s) => parseCommand(s);
  let { meeting, clash } = meetingFromIntent(cmd('schedule a meeting with alex tomorrow at 3pm for 30 minutes'), existing, NOW, 'm1');
  assert.equal(meeting.start, at(2026, 12, 23, 15));
  assert.deepEqual(meeting.with, ['Alex']);
  assert.equal(clash.map((c) => c.title).join(), 'Review');
  ({ meeting, clash } = meetingFromIntent(cmd('book a call with sam tomorrow for an hour'), existing, NOW, 'm2'));
  assert.equal(meeting.start, at(2026, 12, 23, 9), 'no time given: first free slot');
  assert.equal(clash.length, 0);
  ({ meeting } = meetingFromIntent(cmd('set up weekly standup every monday at 9 for 10 weeks'), existing, NOW, 'm3'));
  assert.deepEqual([meeting.every, meeting.count, meeting.start], ['week', 10, at(2026, 12, 28, 9)]);
  assert.equal(conflicts([meeting], { id: 'y', start: at(2027, 2, 22, 9, 10), minutes: 5 }).length, 1, 'clash with the 9th occurrence');
});

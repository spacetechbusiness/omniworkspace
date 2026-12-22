/**
 * Calendar and scheduler logic (pure, no React). A meeting is a rule, not a list of copies:
 *
 *   { id, title, with, start (ms), minutes, every: null | 'day' | 'weekday' | 'week', count }
 *
 * Occurrence k starts at start + k * step (an arithmetic progression in days, applied in local
 * time so daylight-saving shifts keep the wall-clock time). Weekdays (Mon-Fri) are the same AP in
 * working days, mapped to calendar days in closed form: with w = the start's weekday (Mon = 0),
 * day(k) = 7 * floor((w + k) / 5) + ((w + k) mod 5) - w. "Which occurrences fall in this week"
 * is O(1) to find the first index plus O(visible) to list them, however long the series is.
 */
const DAY = 86400000;

/** Average calendar days per step (weekdays: 7 calendar days per 5 steps). */
export const stepDays = (m) => (m.every === 'day' ? 1 : m.every === 'weekday' ? 1.4 : m.every === 'week' ? 7 : 0);
export const countOf = (m) => (stepDays(m) ? Math.max(1, m.count || 1) : 1);

/** Calendar-day offset of occurrence k. */
export function dayOffset(m, k) {
  if (m.every !== 'weekday') return k * stepDays(m);
  const w = (new Date(m.start).getDay() + 6) % 7; // Mon = 0 … Sun = 6 (a series starts Mon-Fri)
  return 7 * Math.floor((w + k) / 5) + ((w + k) % 5) - w;
}

/** Start of occurrence k in local time. */
export function occurrenceStart(m, k) {
  const d = new Date(m.start);
  if (k) d.setDate(d.getDate() + dayOffset(m, k));
  return d.getTime();
}

/** All occurrences overlapping [from, to): first index by AP inversion, then walk. */
export function occurrences(m, from, to) {
  const len = (m.minutes || 30) * 60000;
  const step = stepDays(m);
  const n = countOf(m);
  if (!step) return m.start < to && m.start + len > from ? [{ ...m, k: 0, at: m.start, end: m.start + len }] : [];
  // k0 = first k whose end is after `from`; -2 covers the DST hour and the weekday rounding
  let k = Math.max(0, Math.floor((from - len - m.start) / (step * DAY)) - 2);
  const out = [];
  for (; k < n; k++) {
    const at = occurrenceStart(m, k);
    if (at >= to) break;
    if (at + len > from) out.push({ ...m, k, at, end: at + len });
  }
  return out;
}

export function agenda(meetings, from, to) {
  return meetings.flatMap((m) => occurrences(m, from, to)).sort((a, b) => a.at - b.at);
}

export function startOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfWeek(t, weekStartsOn = 1) {
  const d = new Date(startOfDay(t));
  const diff = (d.getDay() - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d.getTime();
}

export function addDays(t, n) {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** Day spec from the parser ({offset} | {weekday, next} | {date}) -> local midnight. */
export function resolveDay(day, now = Date.now()) {
  const today = startOfDay(now);
  if (!day) return today;
  if (day.date) {
    const [y, mo, d] = day.date.split('-').map(Number);
    return new Date(y, mo - 1, d).getTime();
  }
  if (day.offset !== undefined) return addDays(today, day.offset);
  if (day.weekday !== undefined) {
    // "friday" = the coming friday (today's weekday means a week from today);
    // "next friday" = the friday of next week when the coming one is still this week
    const diff = ((day.weekday - new Date(today).getDay() + 7) % 7) || 7;
    let target = addDays(today, diff);
    if (day.next && target < addDays(startOfWeek(today), 7)) target = addDays(target, 7);
    return target;
  }
  return today;
}

/**
 * First free slot of `minutes` on `day` inside working hours, after `notBefore`, on a 15-minute
 * grid. Busy intervals come from every meeting's occurrences that day.
 */
export function findFreeSlot(meetings, day, minutes, { workStart = 9, workEnd = 18, notBefore = 0, grid = 15 } = {}) {
  const d0 = startOfDay(day);
  const open = d0 + workStart * 3600000;
  const close = d0 + workEnd * 3600000;
  const g = grid * 60000;
  let t = Math.max(open, Math.ceil(notBefore / g) * g);
  const busy = agenda(meetings, d0, d0 + DAY);
  for (const b of busy) {
    if (b.at - t >= minutes * 60000) break;
    if (b.end > t) t = Math.ceil(b.end / g) * g;
  }
  return t + minutes * 60000 <= close ? t : null;
}

export function conflicts(meetings, candidate) {
  const span = occurrences(candidate, -Infinity, Infinity);
  if (!span.length) return [];
  const from = span[0].at;
  const to = span[span.length - 1].end;
  const others = agenda(meetings.filter((m) => m.id !== candidate.id), from, to);
  return others.filter((o) => span.some((s) => s.at < o.end && o.at < s.end));
}

/**
 * Parser intent -> meeting rule. Without a time it takes the first free slot (today: after now).
 * Returns { meeting, clash } where clash lists overlapping occurrences.
 */
export function meetingFromIntent(intent, meetings, now = Date.now(), id = `m${now.toString(36)}`) {
  const day = resolveDay(intent.day, now);
  const minutes = intent.minutes || 30;
  let start;
  if (intent.time) {
    const d = new Date(day);
    d.setHours(intent.time.h, intent.time.m, 0, 0);
    start = d.getTime();
  } else {
    start = findFreeSlot(meetings, day, minutes, { notBefore: now });
    if (start === null) start = findFreeSlot(meetings, addDays(day, 1), minutes, { notBefore: now });
    if (start === null) start = addDays(day, 1) + 9 * 3600000;
  }
  const every = intent.repeat?.every || null;
  if (every === 'weekday') {
    // a weekday series starts on a weekday: Saturday or Sunday moves to Monday
    const dow = new Date(start).getDay();
    if (dow === 6 || dow === 0) start = occurrenceStart({ start, every: 'day' }, dow === 6 ? 2 : 1);
  }
  const meeting = { id, title: intent.title || 'Meeting', with: intent.with || [], start, minutes, every, count: intent.repeat?.count || 1 };
  return { meeting, clash: conflicts(meetings, meeting) };
}

export function formatTime(t) {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDay(t) {
  return new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Stored size of a series vs listing every occurrence: the rule is O(1) whatever the count. */
export function ruleSavings(m) {
  const one = JSON.stringify({ title: m.title, start: m.start, minutes: m.minutes }).length;
  return { ruleBytes: JSON.stringify(m).length, listedBytes: one * countOf(m), occurrences: countOf(m) };
}

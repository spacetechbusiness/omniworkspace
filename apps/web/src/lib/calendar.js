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
  if (day.dom !== undefined) {
    // "the 28th" = this month's 28th, or next month's once it has passed; "december 30" = the
    // coming december 30th (next year once it has passed)
    const d = new Date(today);
    const y = day.year ?? d.getFullYear();
    if (day.month === undefined) {
      let t = new Date(y, d.getMonth(), day.dom).getTime();
      if (t < today) t = new Date(y, d.getMonth() + 1, day.dom).getTime();
      return t;
    }
    let t = new Date(y, day.month, day.dom).getTime();
    if (t < today && day.year === undefined) t = new Date(y + 1, day.month, day.dom).getTime();
    return t;
  }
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
  if (intent.time?.in !== undefined) {
    start = now + intent.time.in * 60000;
    start = Math.ceil(start / 300000) * 300000; // the next 5 minutes
  } else if (intent.time && (intent.time.zone || intent.time.offset !== undefined)) {
    // "3 pm IST": that wall-clock time in that zone, on the day asked for, as one instant
    const d = new Date(day);
    start = zonedTime(d.getFullYear(), d.getMonth(), d.getDate(), intent.time.h, intent.time.m, intent.time);
  } else if (intent.time) {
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
  if (intent.time?.label) meeting.tz = { label: intent.time.label, ...(intent.time.zone ? { zone: intent.time.zone } : { offset: intent.time.offset }) };
  return { meeting, clash: conflicts(meetings, meeting) };
}

/** Minutes east of UTC of an IANA zone at instant t (Intl, no tables). */
export function zoneOffset(zone, t) {
  if (zone === 'UTC') return 0;
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(t)).map((p) => [p.type, p.value]));
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
    return Math.round((asUtc - Math.floor(t / 1000) * 1000) / 60000);
  } catch {
    return 0;
  }
}

/** The instant of wall time y-mo-d h:m in a zone ({zone} or {offset}); two passes settle DST edges. */
export function zonedTime(y, mo, d, h, m, tz) {
  const guess = Date.UTC(y, mo, d, h, m);
  if (tz.offset !== undefined) return guess - tz.offset * 60000;
  let t = guess - zoneOffset(tz.zone, guess) * 60000;
  t = guess - zoneOffset(tz.zone, t) * 60000;
  return t;
}

/** "15:00 IST" for a meeting with a zone: its time as the other side sees it. */
export function formatZoned(t, tz) {
  if (!tz) return formatTime(t);
  const off = tz.offset !== undefined ? tz.offset : zoneOffset(tz.zone, t);
  const d = new Date(t + off * 60000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' ' + tz.label;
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

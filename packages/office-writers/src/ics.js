/**
 * iCalendar (.ics, RFC 5545) writer: opens in Outlook, Google Calendar and Apple Calendar.
 * Recurring meetings keep their rule (RRULE FREQ/COUNT): the file stores the AP, not the copies.
 *
 *   ics([{ id, title, start: Date, minutes, with: ['Alex'], every: 'week', count: 10, notes }])
 */
const pad = (n) => String(n).padStart(2, '0');

/** Floating local time: 20261223T150000 (the calendar shows it at the same wall-clock time). */
export function icsLocal(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function icsUTC(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets (UTF-8), continuation lines start with a space. */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length ? 74 : 75;
    if (bytes + b > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function ics(events = [], { name = 'Omni Workspace', now = new Date() } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Omni Workspace//Calendar//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(name)}`];
  for (const e of events) {
    const start = new Date(e.start);
    const end = new Date(start.getTime() + (e.minutes || 30) * 60000);
    lines.push('BEGIN:VEVENT', `UID:${icsText(e.id || `${start.getTime()}`)}@omniworkspace`, `DTSTAMP:${icsUTC(now)}`, `DTSTART:${icsLocal(start)}`, `DTEND:${icsLocal(end)}`, `SUMMARY:${icsText(e.title || 'Meeting')}`);
    if (e.every && (e.count || 1) > 1) lines.push(`RRULE:FREQ=${e.every === 'week' ? 'WEEKLY' : 'DAILY'}${e.every === 'weekday' ? ';BYDAY=MO,TU,WE,TH,FR' : ''};COUNT=${e.count}`);
    const desc = [e.with?.length ? `With: ${e.with.join(', ')}` : '', e.notes || ''].filter(Boolean).join('\n');
    if (desc) lines.push(`DESCRIPTION:${icsText(desc)}`);
    for (const p of e.with || []) lines.push(`ATTENDEE;CN=${icsText(p)};ROLE=REQ-PARTICIPANT:mailto:${p.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.invalid`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export const ICS_MIME = 'text/calendar';

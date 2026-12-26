import { useMemo, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { agenda, startOfWeek, addDays, startOfDay, formatTime, formatDay, formatZoned, findFreeSlot, conflicts, ruleSavings, countOf } from '../../lib/calendar.js';
import { exportCalendar } from '../../lib/exporters.js';

const H0 = 7;
const H1 = 21;
const HOUR = 3600000;
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Calendar + scheduler. A recurring series is one AP rule (start, step, count); the week view asks
 * each rule for its occurrences in the visible 7 days (O(1) to find, O(visible) to draw).
 */
export function CalendarApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const [week, setWeek] = useState(() => startOfWeek(win.props.focusDay || Date.now()));
  const [lastFocus, setLastFocus] = useState(win.props.focusDay);
  if (win.props.focusDay && win.props.focusDay !== lastFocus) {
    setLastFocus(win.props.focusDay);
    setWeek(startOfWeek(win.props.focusDay));
  }
  const [form, setForm] = useState(null);
  const [sel, setSel] = useState(null);
  const days = Array.from({ length: 7 }, (_, k) => addDays(week, k));
  const occ = useMemo(() => agenda(state.meetings, week, addDays(week, 7)), [state.meetings, week]);
  const today = startOfDay(Date.now());
  const hl = win.props.highlight;

  const newForm = (day = today, hour = 10) => setForm({ title: '', with: '', day: isoDay(day), time: `${pad(hour)}:00`, minutes: 30, every: '', count: 10 });
  const save = (e) => {
    e.preventDefault();
    const [y, mo, d] = form.day.split('-').map(Number);
    const [h, mi] = form.time.split(':').map(Number);
    const meeting = {
      id: form.id || `m${Date.now().toString(36)}`,
      ...(form.tz && form.keepZone ? { tz: form.tz } : {}),
      title: form.title.trim() || 'Meeting',
      with: form.with.split(',').map((x) => x.trim()).filter(Boolean),
      start: new Date(y, mo - 1, d, h, mi).getTime(),
      minutes: Math.max(5, Number(form.minutes) || 30),
      every: form.every || null,
      count: form.every ? Math.max(2, Number(form.count) || 2) : 1,
    };
    const clash = conflicts(state.meetings.filter((m) => m.id !== meeting.id), meeting);
    dispatch({ type: 'meeting', meeting: { ...meeting, ...(form.review ? { approved: Date.now() } : {}) } });
    dispatch({ type: 'toast', kind: clash.length ? 'info' : 'success', text: `Saved "${meeting.title}"${clash.length ? ` — overlaps "${clash[0].title}"` : ''}` });
    setWeek(startOfWeek(meeting.start));
    setForm(null);
  };
  const suggest = () => {
    const [y, mo, d] = form.day.split('-').map(Number);
    const t = findFreeSlot(state.meetings, new Date(y, mo - 1, d).getTime(), Number(form.minutes) || 30, { notBefore: Date.now() });
    if (t === null) dispatch({ type: 'toast', kind: 'info', text: 'No free slot that day between 9:00 and 18:00.' });
    else setForm({ ...form, time: formatTime(t) });
  };
  const selected = sel && state.meetings.find((m) => m.id === sel);
  // meetings heard by voice wait here until the person approves them (exact day, time and words)
  const pending = state.meetings.filter((m) => m.status === 'pending');
  const approve = (m) => (executor ? executor.run({ intent: 'meetapprove', id: m.id }) : dispatch({ type: 'meeting', meeting: { ...m, status: undefined } }));
  const reject = (m) => (executor ? executor.run({ intent: 'meetreject', id: m.id }) : dispatch({ type: 'unmeeting', id: m.id }));
  const editPending = (m) => setForm({ ...m, with: (m.with || []).join(', '), day: isoDay(m.start), time: formatTime(m.start), every: m.every || '', count: m.count || 10, review: true, keepZone: false });

  return (
    <div className="app calendar">
      <div className="toolbar">
        <button className="tool" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week">‹</button>
        <button className="tool" onClick={() => setWeek(startOfWeek(Date.now()))}>Today</button>
        <button className="tool" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week">›</button>
        <strong className="cal-range">{formatDay(week)} – {formatDay(addDays(week, 6))}</strong>
        <span className="spacer" />
        <button className="btn" data-testid="cal-new" onClick={() => newForm()}>+ Meeting</button>
        <button className="tool" data-testid="export-ics" onClick={() => exportCalendar(state.meetings.filter((m) => m.status !== 'pending'))}>.ics</button>
      </div>
      {pending.length > 0 && !form && (
        <div className="cal-review holo-in" data-testid="cal-review" role="region" aria-label="Meetings to review">
          {pending.map((m) => {
            const clash = conflicts(state.meetings.filter((x) => x.id !== m.id && x.status !== 'pending'), m);
            return (
              <div key={m.id} className="cal-review-item" data-testid="cal-review-item">
                <div className="grow">
                  <p className="small muted">Heard: “{m.heard}”</p>
                  <p>
                    <b data-testid="cal-review-title">{m.title}</b>
                    {m.with?.length ? <> with {m.with.join(', ')}</> : null}
                  </p>
                  <p data-testid="cal-review-when">
                    <b>{new Date(m.start).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b> · <b>{formatTime(m.start)}</b>–{formatTime(m.start + m.minutes * 60000)} your time
                    {m.tz && <span data-testid="cal-review-zone"> · {formatZoned(m.start, m.tz)}</span>}
                    {m.every ? ` · every ${m.every} × ${m.count}` : ''}
                  </p>
                  {clash.length > 0 && <p className="small warn">Overlaps “{clash[0].title}”</p>}
                </div>
                <div className="col">
                  <button className="btn" data-testid="cal-approve" onClick={() => approve(m)}>✓ Approve</button>
                  <button className="tool" data-testid="cal-edit" onClick={() => editPending(m)}>Edit</button>
                  <button className="tool danger" data-testid="cal-reject" onClick={() => reject(m)}>Discard</button>
                </div>
              </div>
            );
          })}
          <p className="small muted">Say “approve meeting”, show 👍, or edit the day and time first.</p>
        </div>
      )}
      <div className="cal-grid" data-own-wheel style={{ '--hours': H1 - H0 }}>
        <div className="cal-head">
          <span />
          {days.map((d) => (
            <span key={d} className={d === today ? 'today' : ''}>{new Date(d).toLocaleDateString('en-US', { weekday: 'short' })} <b>{new Date(d).getDate()}</b></span>
          ))}
        </div>
        <div className="cal-body">
          <div className="cal-hours">{Array.from({ length: H1 - H0 }, (_, k) => <span key={k}>{pad(H0 + k)}:00</span>)}</div>
          {days.map((d) => {
            const list = occ.filter((o) => o.at < addDays(d, 1) && o.end > d);
            return (
              <div key={d} className={`cal-day${d === today ? ' today' : ''}`} onDoubleClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                newForm(d, Math.min(H1 - 1, H0 + Math.floor(((e.clientY - r.top) / r.height) * (H1 - H0))));
              }}>
                {hl && hl >= d && hl < addDays(d, 1) && <div className="cal-free" style={{ top: `${((hl - d) / HOUR - H0) / (H1 - H0) * 100}%` }}>free</div>}
                {list.map((o) => {
                  const top = Math.max(0, ((o.at - d) / HOUR - H0) / (H1 - H0)) * 100;
                  const h = Math.max(2.2, ((o.end - o.at) / HOUR / (H1 - H0)) * 100);
                  return (
                    <button key={`${o.id}:${o.k}`} className={`cal-ev${o.every ? ' rec' : ''}${o.status === 'pending' ? ' pending' : ''}${sel === o.id ? ' on' : ''}`} data-testid="cal-event" style={{ top: `${top}%`, height: `${h}%` }} onClick={() => setSel(o.id)} title={`${o.title} ${formatTime(o.at)}–${formatTime(o.end)}`}>
                      <b>{formatTime(o.at)}</b> {o.title}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {selected && !form && (
        <div className="cal-detail">
          <b>{selected.title}</b> · {formatDay(selected.start)} {formatTime(selected.start)} · {selected.minutes} min
          {selected.with?.length ? ` · with ${selected.with.join(', ')}` : ''}
          {selected.every && (() => {
            const r = ruleSavings(selected);
            return ` · every ${selected.every} × ${countOf(selected)}: one ${r.ruleBytes}-byte rule instead of ${r.listedBytes.toLocaleString('en-US')} bytes of copies`;
          })()}
          <span className="spacer" />
          <button className="tool" onClick={() => setForm({ ...selected, with: (selected.with || []).join(', '), day: isoDay(selected.start), time: formatTime(selected.start), every: selected.every || '', count: selected.count || 10 })}>Edit</button>
          <button className="tool danger" onClick={() => { dispatch({ type: 'unmeeting', id: selected.id }); setSel(null); }}>Delete</button>
        </div>
      )}
      {form && (
        <form className="cal-form" onSubmit={save} data-testid="cal-form">
          <input autoFocus placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="cal-title" />
          <input placeholder="With (comma separated)" value={form.with} onChange={(e) => setForm({ ...form, with: e.target.value })} />
          <input type="date" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
          <input type="time" value={form.time} step={900} onChange={(e) => setForm({ ...form, time: e.target.value })} />
          <select value={form.minutes} onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })}>
            {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
          <select value={form.every} onChange={(e) => setForm({ ...form, every: e.target.value })}>
            <option value="">Once</option>
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
          </select>
          {form.every && <input type="number" min={2} max={1000} value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} title="Occurrences" />}
          <button type="button" className="tool" onClick={suggest}>Find free slot</button>
          <button className="btn" type="submit" data-testid="cal-save">{form.review ? 'Approve' : 'Save'}</button>
          <button type="button" className="tool" onClick={() => setForm(null)}>Cancel</button>
        </form>
      )}
    </div>
  );
}

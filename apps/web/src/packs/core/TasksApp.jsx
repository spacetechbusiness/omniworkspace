import { useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { exportTasks } from '../../lib/exporters.js';
import { formatDay, startOfDay } from '../../lib/calendar.js';

const PRI = { high: 0, normal: 1, low: 2 };

/** To-do tasks: add, tick, prioritise, due dates, filter; voice "add task …" lands here. */
export function TasksApp() {
  const { state, dispatch } = useStore();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('open');
  const today = startOfDay(Date.now());
  const list = state.tasks
    .map((t, index) => ({ ...t, index }))
    .filter((t) => (filter === 'open' ? !t.done : filter === 'done' ? t.done : true))
    .sort((a, b) => Number(a.done) - Number(b.done) || PRI[a.priority || 'normal'] - PRI[b.priority || 'normal'] || (a.due ?? Infinity) - (b.due ?? Infinity) || a.created - b.created);
  const add = (e) => {
    e.preventDefault();
    const title = text.trim();
    if (!title) return;
    dispatch({ type: 'task', task: { id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, title, priority: 'normal', due: null, done: false, created: Date.now() } });
    setText('');
  };
  const open = state.tasks.filter((t) => !t.done).length;
  return (
    <div className="app tasks">
      <form className="toolbar" onSubmit={add}>
        <input className="grow" data-testid="task-input" placeholder="Add a task… (or say “add task …”)" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit">Add</button>
      </form>
      <div className="toolbar small">
        {['open', 'done', 'all'].map((f) => (
          <button key={f} type="button" className={`tool${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>{f}</button>
        ))}
        <span className="spacer" />
        <button className="tool" type="button" onClick={() => dispatch({ type: 'untask', done: true })}>Clear done</button>
        <button className="tool" type="button" onClick={() => exportTasks(state.tasks)}>.xlsx</button>
      </div>
      <ul className="task-list" data-testid="task-list">
        {list.map((t) => (
          <li key={t.id} className={`task${t.done ? ' done' : ''} pri-${t.priority || 'normal'}`} data-testid="task">
            <label>
              <input type="checkbox" checked={!!t.done} onChange={() => dispatch({ type: 'task', task: { id: t.id, done: !t.done, doneAt: Date.now() } })} />
              <span className="task-n">{t.index + 1}</span>
              <span className="task-title">{t.title}</span>
            </label>
            {t.due && <span className={`due${!t.done && t.due < today ? ' late' : t.due === today ? ' today' : ''}`}>{t.due === today ? 'today' : formatDay(t.due)}</span>}
            <button type="button" className={`pri pri-${t.priority || 'normal'}`} title="Cycle priority" onClick={() => dispatch({ type: 'task', task: { id: t.id, priority: { normal: 'high', high: 'low', low: 'normal' }[t.priority || 'normal'] } })}>{(t.priority || 'normal')[0].toUpperCase()}</button>
            <button type="button" className="x" aria-label="Delete task" onClick={() => dispatch({ type: 'untask', id: t.id })}>✕</button>
          </li>
        ))}
        {!list.length && <li className="empty">{filter === 'done' ? 'Nothing finished yet.' : 'All clear. Say “add task …” to capture one.'}</li>}
      </ul>
      <footer className="statusline">{open} open · {state.tasks.length - open} done</footer>
    </div>
  );
}

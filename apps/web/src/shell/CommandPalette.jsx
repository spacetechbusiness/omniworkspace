import { useMemo, useState } from 'react';
import { COMMAND_HELP } from '@omni/hands-voice';
import { useStore, APP_META } from '../state/store.jsx';
import { hasApp } from '../features.js';

const EXAMPLES = COMMAND_HELP.flatMap(([say]) => say.split('  ·  ').map((s) => s.trim()));

/** Ctrl/⌘+K: type anything a voice could say, plus every app and space action. */
export function CommandPalette({ executor, onClose }) {
  const { state } = useStore();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const items = useMemo(() => {
    const apps = Object.keys(APP_META).filter((k) => hasApp(k)).map((k) => `open ${APP_META[k].label.toLowerCase()}`);
    const recent = [...new Set(state.log.filter((l) => !l.refused).map((l) => l.text))].slice(0, 6);
    const all = [...new Set([...recent, ...apps, ...EXAMPLES])];
    const t = q.trim().toLowerCase();
    return (t ? all.filter((x) => x.toLowerCase().includes(t)) : all).slice(0, 9);
  }, [q, state.log]);

  const run = async (text) => {
    if (!text.trim()) return;
    onClose();
    await executor.runText(text, 'keyboard');
  };

  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="palette" role="dialog" aria-label="Command palette" data-testid="palette" onPointerDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          data-testid="palette-input"
          placeholder="Say it in words: “new document”, “average of revenue”, “schedule a meeting friday at 3”"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setI(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setI((x) => Math.min(items.length - 1, x + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setI((x) => Math.max(-1, x - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(i >= 0 && items[i] ? items[i] : q);
            }
          }}
        />
        <ul>
          {items.map((x, k) => (
            <li key={x} className={k === i ? 'on' : ''} onPointerEnter={() => setI(k)} onClick={() => run(x)}>
              {x}
            </li>
          ))}
        </ul>
        <p className="muted small">Enter runs what you typed. Keyboard can run everything; voice gives meaning, hands move space.</p>
      </div>
    </div>
  );
}

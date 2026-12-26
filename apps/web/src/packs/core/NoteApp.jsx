import { useStore } from '../../state/store.jsx';
import { download, exportDoc } from '../../lib/exporters.js';

/** Notepad: plain text, monospace, line and character counts; save as .txt or .docx. */
export function NoteApp({ win }) {
  const { dispatch } = useStore();
  const text = win.props.text || '';
  const lines = text ? text.split('\n').length : 0;
  return (
    <div className="app notepad">
      <div className="toolbar">
        <span className="muted">Notepad</span>
        <span className="spacer" />
        <button className="tool" onClick={() => dispatch({ type: 'props', id: win.id, props: { wrap: !win.props.wrap } })}>{win.props.wrap === false ? 'Wrap off' : 'Wrap on'}</button>
        <button className="btn" onClick={() => download(`${(win.title || 'note').replace(/\W+/g, '-')}.txt`, text, 'text/plain')}>Save .txt</button>
        <button className="btn" onClick={() => exportDoc(win)}>.docx</button>
      </div>
      <textarea
        className="note-text"
        data-testid="note-text"
        value={text}
        wrap={win.props.wrap === false ? 'off' : 'soft'}
        placeholder="Type, or hold Space and dictate…"
        onChange={(e) => dispatch({ type: 'props', id: win.id, props: { text: e.target.value } })}
      />
      <footer className="statusline">Ln {lines} · {text.length} chars · UTF-8</footer>
    </div>
  );
}

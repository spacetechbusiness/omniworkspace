import { useRef, useState } from 'react';
import { textToBlocks } from '@omni/office-writers';
import { useStore } from '../../state/store.jsx';
import { exportDoc } from '../../lib/exporters.js';

const TOOLS = [
  ['H1', '# ', 'Heading 1'],
  ['H2', '## ', 'Heading 2'],
  ['•', '- ', 'Bulleted list'],
  ['1.', '1. ', 'Numbered list'],
  ['❝', '> ', 'Quote'],
];

/** Docs: a word processor with markdown-style marks and a print-like preview; exports .docx. */
export function DocsApp({ win }) {
  const { dispatch } = useStore();
  const ta = useRef(null);
  const [preview, setPreview] = useState(false);
  const text = win.props.text || '';
  const title = win.props.title ?? 'Untitled document';
  const set = (props) => dispatch({ type: 'props', id: win.id, props, title: props.title !== undefined ? `Docs · ${props.title || 'Untitled'}` : undefined });

  const linePrefix = (prefix) => {
    const el = ta.current;
    const s = el.selectionStart;
    const start = text.lastIndexOf('\n', s - 1) + 1;
    const line = text.slice(start).split('\n')[0];
    const stripped = line.replace(/^(#{1,3} |- |\d+\. |> )/, '');
    const next = text.slice(0, start) + (line.startsWith(prefix) ? stripped : prefix + stripped) + text.slice(start + line.length);
    set({ text: next });
    requestAnimationFrame(() => el.focus());
  };
  const wrap = (mark) => {
    const el = ta.current;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    const sel = text.slice(a, b) || 'text';
    set({ text: text.slice(0, a) + mark + sel + mark + text.slice(b) });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + mark.length, a + mark.length + sel.length);
    });
  };
  const words = (text.match(/\S+/g) || []).length;

  return (
    <div className="app docs">
      <div className="toolbar">
        <input className="title-input" value={title} aria-label="Document title" onChange={(e) => set({ title: e.target.value })} />
        {TOOLS.map(([label, prefix, tip]) => (
          <button key={label} className="tool" title={tip} onClick={() => linePrefix(prefix)}>{label}</button>
        ))}
        <button className="tool" title="Bold" onClick={() => wrap('**')}><b>B</b></button>
        <button className="tool" title="Italic" onClick={() => wrap('*')}><i>I</i></button>
        <span className="spacer" />
        <button className={`tool${preview ? ' on' : ''}`} onClick={() => setPreview(!preview)} data-testid="doc-preview">{preview ? 'Edit' : 'Preview'}</button>
        <button className="btn" data-testid="export-docx" onClick={() => exportDoc(win)}>Export .docx</button>
      </div>
      {preview ? (
        <article className="page" data-testid="doc-page">
          <h1 className="doc-title">{title}</h1>
          {textToBlocks(text).map((b, i) => <Block key={i} b={b} />)}
        </article>
      ) : (
        <textarea
          ref={ta}
          className="doc-text"
          data-testid="doc-text"
          value={text}
          placeholder={'# Heading\nWrite here. **bold**, *italic*, - bullets, 1. numbers, > quotes.\nOr hold Space and dictate.'}
          onChange={(e) => set({ text: e.target.value })}
          spellCheck
        />
      )}
      <footer className="statusline">{words} words · {text.length} characters · saved as text in the workspace</footer>
    </div>
  );
}

function Runs({ runs }) {
  return runs.map((r, i) => (r.b ? <b key={i}>{r.text}</b> : r.i ? <i key={i}>{r.text}</i> : r.code ? <code key={i}>{r.text}</code> : <span key={i}>{r.text}</span>));
}

function Block({ b }) {
  if (b.type === 'h1') return <h2>{b.text}</h2>;
  if (b.type === 'h2') return <h3>{b.text}</h3>;
  if (b.type === 'h3') return <h4>{b.text}</h4>;
  if (b.type === 'bullet') return <p className="li">• {b.text}</p>;
  if (b.type === 'number') return <p className="li num">{b.text}</p>;
  if (b.type === 'quote') return <blockquote>{b.text}</blockquote>;
  return <p><Runs runs={b.runs || [{ text: b.text }]} /></p>;
}

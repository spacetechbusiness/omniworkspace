import { useStore } from '../../state/store.jsx';

export const STICKY_COLORS = ['amber', 'cyan', 'violet', 'lime', 'rose'];

/** Sticky note: a small coloured card on the board. Dictation lands here when it is focused. */
export function StickyApp({ win }) {
  const { dispatch } = useStore();
  const color = win.props.color || 'amber';
  return (
    <div className={`app sticky sticky-${color}`}>
      <textarea
        className="sticky-text"
        data-testid="sticky-text"
        value={win.props.text || ''}
        placeholder="Jot an idea…"
        onChange={(e) => dispatch({ type: 'props', id: win.id, props: { text: e.target.value } })}
      />
      <div className="sticky-colors" role="radiogroup" aria-label="Note colour">
        {STICKY_COLORS.map((c) => (
          <button key={c} role="radio" aria-checked={c === color} aria-label={c} className={`dot sticky-${c}${c === color ? ' on' : ''}`} onClick={() => dispatch({ type: 'props', id: win.id, props: { color: c } })} />
        ))}
      </div>
    </div>
  );
}

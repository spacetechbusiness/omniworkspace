import { useEffect } from 'react';
import { useStore } from '../state/store.jsx';

/** Comms messages: polite live region, auto-dismiss (longer for results people read). */
export function Toasts() {
  const { state, dispatch } = useStore();
  useEffect(() => {
    const timers = state.toasts.map((t) => setTimeout(() => dispatch({ type: 'dismiss', id: t.id }), t.kind === 'result' || t.kind === 'error' ? 8000 : 4500));
    return () => timers.forEach(clearTimeout);
  }, [state.toasts, dispatch]);
  return (
    <div className="toasts" role="status" aria-live="polite" data-testid="toasts">
      {state.toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} data-testid="toast" onClick={() => dispatch({ type: 'dismiss', id: t.id })}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

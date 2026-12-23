import { HAND_MODES } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';

const MODE_ICON = { select: '☝', move: '✥', zoom: '⊕', scroll: '⇕', draw: '✎' };
const ARRANGE = ['grid', 'ring', 'rack', 'stack', 'spiral'];

/**
 * Air-touch rail for the hands: modes and the space actions. Big targets with spacing (Fitts),
 * reachable at mid height so the arm can stay low. Every action also works by mouse or touch.
 */
export function HandRail({ executor }) {
  const { state } = useStore();
  const mode = state.settings.handMode;
  const hand = (intent) => executor.hand(intent);
  return (
    <nav className="hand-rail" data-testid="hand-rail" aria-label="Hand modes and space actions" onPointerDown={(e) => e.stopPropagation()}>
      {HAND_MODES.map((m) => (
        <button key={m} className={`rail-btn${mode === m ? ' on' : ''}`} data-air data-testid={`mode-${m}`} onClick={() => hand({ intent: 'handmode', mode: m, label: `${m} mode` })} title={`${m} mode`}>
          <span aria-hidden>{MODE_ICON[m]}</span>
          <small>{m}</small>
        </button>
      ))}
      {state.settings.layout !== 'stack' && (
        <>
      <hr />
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'arrange', mode: ARRANGE[(state.log.filter((l) => l.intent === 'arrange').length) % ARRANGE.length], label: 'arrange' })} title="Arrange windows (cycles grid, ring, rack, stack, spiral)">
        <span aria-hidden>▦</span>
        <small>arrange</small>
      </button>
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'zoom', dir: 'in', label: 'zoom in' })} title="Zoom in"><span aria-hidden>＋</span><small>in</small></button>
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'zoom', dir: 'out', label: 'zoom out' })} title="Zoom out"><span aria-hidden>－</span><small>out</small></button>
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'zoom', dir: 'fit', label: 'fit' })} title="Fit all"><span aria-hidden>⤢</span><small>fit</small></button>
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'focus', dir: 'next', label: 'next window' })} title="Next window"><span aria-hidden>⇥</span><small>next</small></button>
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'fullscreen', on: !state.fullscreenId, label: 'full screen' })} title="Full screen"><span aria-hidden>⛶</span><small>full</small></button>
      <button className="rail-btn" data-air data-deliberate onClick={() => hand({ intent: 'lock', name: null, label: 'lock box' })} title="Lock the lattice box"><span aria-hidden>⬢</span><small>lock</small></button>
      <button className="rail-btn" data-air onClick={() => hand({ intent: 'unlock', name: null, label: 'unlock box' })} title="Unlock the lattice box"><span aria-hidden>⬡</span><small>unlock</small></button>
        </>
      )}
    </nav>
  );
}

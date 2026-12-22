import { useState } from 'react';
import { COMMAND_HELP, HAND_INTENTS } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';

const GESTURES = [
  ['Point', 'aim the cursor (index fingertip)'],
  ['Pinch', 'act in the current mode: select = carry a window, move = pan, zoom = up/closer zooms in, scroll = rows, draw = ink'],
  ['Hover a rail button', 'air touch: hold still (ring fills), pinch, or push toward the screen to press'],
  ['Push toward the screen', '3D press: hand grows ≥14% in 240 ms'],
  ['Two hands pinching', 'stretch: zoom and pan the board around the point between your hands'],
  ['Thumbs up', "confirm: approve the twin's waiting action, or close the palette"],
  ['Thumbs down', 'undo the last layout change'],
  ['Hover the orb', 'unfold or fold the app sidebar (or snap your fingers)'],
  ['Touch screens', 'drag the board to pan, pinch with two fingers to zoom, hold 🎙 to talk'],
];

/** Assistant: type a command, see what you can say, the gesture guide and the comms log. */
export function AssistantApp({ executor }) {
  const { state } = useStore();
  const [text, setText] = useState('');
  const [tab, setTab] = useState('say');
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    await executor.runText(text, 'keyboard');
    setText('');
  };
  return (
    <div className="app assistant" data-own-wheel>
      <form className="toolbar" onSubmit={submit}>
        <input className="grow" data-testid="assistant-input" placeholder="Type a command… e.g. median of revenue" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit">Run</button>
      </form>
      <div className="tabs">
        {[['say', 'Voice'], ['hands', 'Hands'], ['log', 'Log']].map(([k, l]) => (
          <button key={k} className={`tool${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'say' && (
        <table className="help">
          <tbody>
            {COMMAND_HELP.map(([say, what]) => (
              <tr key={say}><td><em>{say}</em></td><td>{what}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {tab === 'hands' && (
        <>
          <table className="help">
            <tbody>{GESTURES.map(([g, w]) => <tr key={g}><td><b>{g}</b></td><td>{w}</td></tr>)}</tbody>
          </table>
          <p className="muted small">No overlap: hands own space ({[...HAND_INTENTS].join(', ')}); voice owns meaning (create, ask, compute, write, schedule, save). Ctrl+K runs anything. The app orb is the one shared control: hand, voice or a finger snap.</p>
        </>
      )}
      {tab === 'log' && (
        <ol className="log" data-testid="assistant-log">
          {state.log.slice(0, 60).map((l) => (
            <li key={l.id} className={l.refused ? 'refused' : ''}><span className={`src src-${l.source}`}>{l.source}</span> <b>{l.text}</b> → {l.result}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

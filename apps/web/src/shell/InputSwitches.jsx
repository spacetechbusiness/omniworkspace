import { SENSITIVITY_LEVELS } from '@omni/hands-voice';
import { useStore } from '../state/store.jsx';
import { FEATURES } from '../features.js';
import { recognizer } from '../input/speech.js';

const SENS_LABEL = { low: 'Low', medium: 'Medium', high: 'High' };
const SENS_HINT = {
  low: 'steadiest: long, still holds; pushing never clicks',
  medium: 'balanced: still holds and firm pinches',
  high: 'quickest: short holds, light pushes',
};

/**
 * Camera, microphone and hand sensitivity, the same switches on the launch bay and in the app
 * menu. Both are remembered on this device. The camera stays on this device (hand landmarks
 * only); the microphone only turns speech into commands while it is on.
 */
export function InputSwitches({ where }) {
  const { state, dispatch } = useStore();
  const s = state.settings;
  const set = (patch) => dispatch({ type: 'settings', settings: patch });
  const voiceOk = !!recognizer();
  // ?fakehands: the test/demo hand feed stands in for a camera
  const camOk = typeof navigator !== 'undefined' && (!!navigator.mediaDevices?.getUserMedia || new URLSearchParams(location.search).has('fakehands'));
  const sens = s.handSens || 'medium';
  return (
    <div className="input-switches" data-testid={`${where}-inputs`}>
      {FEATURES.hands && (
        <button type="button" role="switch" aria-checked={!!s.hands} className={`switch${s.hands ? ' on' : ''}`} onClick={() => set({ hands: !s.hands })} disabled={!camOk} data-air data-testid={`${where}-camera`}>
          <span className="sw-icon" aria-hidden>📷</span>
          <span className="sw-text">
            Camera
            <small>{!camOk ? 'not available here' : s.hands ? 'on · hand gestures' : 'off'}</small>
          </span>
          <span className="sw-knob" aria-hidden />
        </button>
      )}
      <button type="button" role="switch" aria-checked={!!s.voice} className={`switch${s.voice ? ' on' : ''}`} onClick={() => set({ voice: !s.voice })} disabled={!voiceOk} data-air data-testid={`${where}-mic`}>
        <span className="sw-icon" aria-hidden>🎙</span>
        <span className="sw-text">
          Microphone
          <small>{!voiceOk ? 'speech not supported in this browser' : s.voice ? 'on · always listening' : 'off · hold Space to talk'}</small>
        </span>
        <span className="sw-knob" aria-hidden />
      </button>
      {FEATURES.hands && (
        <div className="sens" role="radiogroup" aria-label="Hand gesture sensitivity" data-testid={`${where}-sens`}>
          <span className="sens-label">Hand sensitivity</span>
          <span className="seg">
            {SENSITIVITY_LEVELS.map((l) => (
              <button key={l} type="button" role="radio" aria-checked={sens === l} className={sens === l ? 'on' : ''} onClick={() => set({ handSens: l })} title={SENS_HINT[l]} data-air data-testid={`${where}-sens-${l}`}>
                {SENS_LABEL[l]}
              </button>
            ))}
          </span>
          <small className="muted">{SENS_HINT[sens]}</small>
        </div>
      )}
    </div>
  );
}

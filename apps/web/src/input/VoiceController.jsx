import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.jsx';
import { recognizer } from './speech.js';
import { createEar } from './voiceear.js';
import { appLocked } from '../security/lockstate.js';

const FAKE_VOICE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakevoice');
/** One ear for the app (the LifePass enrolment uses it too). */
export const ear = createEar({ fake: FAKE_VOICE });

/**
 * A heard sentence, through the owner gate when owner-only is on: the registered voice, close to
 * the microphone. Refused sentences are dropped (logged, never run).
 */
export function hearSentence(executor, getState, dispatch, text) {
  if (appLocked()) return Promise.resolve({ refused: true, result: 'locked' }); // the lock screen listens for itself
  const s = getState();
  if (s.settings.ownerOnly && ear.live) {
    const v = ear.verdict();
    if (!v.ok) {
      const why = v.reason === 'far' ? 'too far from the microphone' : 'not the registered voice';
      dispatch({ type: 'log', entry: { source: 'voice', text: '(ignored)', intent: 'owner', result: `ignored: ${why}`, refused: true } });
      window.dispatchEvent(new CustomEvent('omni:voice-refused', { detail: { reason: v.reason } }));
      return Promise.resolve({ refused: true, result: why });
    }
  } else ear.reset();
  return executor.runVoice(text);
}

/**
 * Voice: Web Speech recognition (Chrome, Edge, Safari on iPhone/iPad), or the device recognizer
 * inside the Android / iPhone app (see speech.js). Final phrases run as
 * source 'voice'. Two ways to talk:
 *   - push to talk: hold Space, or hold the 🎙 button
 *   - always on: the ∞ button or "always listen" / "voice on"; it is remembered across visits
 *     and stops with the button again or "stop listening" / "voice off"
 *
 * Browsers end recognition on their own (silence, network, tab hidden, about a minute of speech),
 * so always-on restarts it: at once after a normal end, with a growing pause after quick
 * failures, and when the tab is shown again. If the browser needs a click before it opens the
 * microphone (Safari, or a fresh visit), it starts on the first click or key. If the microphone
 * is refused after a click, always-on switches off and says how to allow it.
 */
export function VoiceController({ executor }) {
  const { state, dispatch, getState } = useStore();
  const ownerOnly = state.settings.ownerOnly === true;

  // owner-only: the ear listens while voice is on (it only keeps per-sentence sums)
  useEffect(() => {
    if (!ownerOnly || !(state.settings.voice || FAKE_VOICE)) return;
    ear.start().catch(() => dispatch({ type: 'toast', kind: 'error', text: 'Owner only needs the microphone to check your voice.' }));
    return () => ear.stop();
  }, [ownerOnly, state.settings.voice, dispatch]);
  const ctl = useRef(null);
  const always = state.settings.voice === true;
  const alwaysRef = useRef(always);
  alwaysRef.current = always;

  useEffect(() => {
    const SR = recognizer();
    if (!SR) return;
    const r = new SR();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

    let running = false;
    let push = false; // push-to-talk held
    let fails = 0; // quick ends in a row
    let startedAt = 0;
    let retry = null;
    let waitGesture = false; // the browser wants a click or key before the microphone opens
    let afterGesture = false; // this start came right after one
    const wanted = () => push || alwaysRef.current;

    const begin = () => {
      clearTimeout(retry);
      retry = null;
      if (running || waitGesture || document.hidden || !wanted()) return;
      try {
        r.start();
      } catch {}
    };
    const again = () => {
      if (!wanted()) return;
      // a normal session restarts at once; quick failures wait 0.3 s, 0.6, 1.2 … up to 8 s
      fails = Date.now() - startedAt < 2000 ? fails + 1 : 0;
      clearTimeout(retry);
      retry = setTimeout(begin, fails ? Math.min(8000, 300 * 2 ** Math.min(fails - 1, 5)) : 50);
    };
    const halt = () => {
      clearTimeout(retry);
      if (running) {
        try {
          r.stop();
        } catch {}
      }
    };

    r.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) {
          const text = res[0].transcript.trim();
          if (text) hearSentence(executor, getState, dispatch, text);
          emit('omni:voice-interim', { text: '' });
        } else interim += res[0].transcript;
      }
      if (interim) emit('omni:voice-interim', { text: interim });
    };
    r.onstart = () => {
      running = true;
      startedAt = Date.now();
      afterGesture = false;
      emit('omni:voice-state', { on: true });
    };
    r.onend = () => {
      running = false;
      emit('omni:voice-state', { on: false });
      again();
    };
    r.onerror = (e) => {
      if (e.error !== 'not-allowed' && e.error !== 'service-not-allowed') return; // no-speech, network, aborted: onend retries
      push = false;
      if (!alwaysRef.current) return;
      if (!afterGesture) {
        // no click yet this visit (or Safari): try again on the first click or key
        waitGesture = true;
        return;
      }
      dispatch({ type: 'settings', settings: { voice: false } });
      dispatch({ type: 'toast', kind: 'error', text: 'The microphone is blocked for this site, so voice cannot stay on. Allow it in the browser’s site settings, then turn ∞ on again.' });
    };

    const gesture = () => {
      if (!waitGesture) return;
      waitGesture = false;
      afterGesture = true;
      begin();
    };
    const start = () => {
      push = true;
      if (waitGesture) gesture();
      else {
        afterGesture = true;
        begin();
      }
    };
    const stop = () => {
      push = false;
      // let the last words finish arriving; always-on keeps listening
      if (!alwaysRef.current) setTimeout(() => !push && !alwaysRef.current && halt(), 350);
    };
    const shown = () => {
      if (!document.hidden) {
        fails = 0;
        begin();
      }
    };
    const typing = (e) => e.target.closest?.('input, textarea, select, [contenteditable="true"]');
    const down = (e) => {
      if (e.code === 'Space' && !e.repeat && !typing(e) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        start();
      }
    };
    const up = (e) => {
      if (e.code === 'Space' && !typing(e)) stop();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('pointerdown', gesture, true);
    window.addEventListener('keydown', gesture, true);
    window.addEventListener('omni:voice-start', start);
    window.addEventListener('omni:voice-stop', stop);
    document.addEventListener('visibilitychange', shown);
    ctl.current = {
      // byUser: switched on just now (a click or a spoken command), so a refusal is a real block
      on: (byUser) => {
        fails = 0;
        if (byUser) {
          waitGesture = false;
          afterGesture = true;
        }
        begin();
      },
      off: () => !push && halt(),
    };
    if (alwaysRef.current) begin();
    return () => {
      push = false;
      ctl.current = null;
      clearTimeout(retry);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('pointerdown', gesture, true);
      window.removeEventListener('keydown', gesture, true);
      window.removeEventListener('omni:voice-start', start);
      window.removeEventListener('omni:voice-stop', stop);
      document.removeEventListener('visibilitychange', shown);
      r.onend = null;
      try {
        r.abort();
      } catch {}
    };
  }, [executor, dispatch, getState]);

  // switched on or off after the first render (a restored setting starts in the effect above)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (always) ctl.current?.on(true);
    else ctl.current?.off();
  }, [always]);

  return null;
}

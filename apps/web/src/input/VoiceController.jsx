import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.jsx';
import { recognizer, isNativeApp } from './speech.js';
import { meterStart, meterStop } from './voicemeter.js';
import { voiceGate, voiceFilterOn } from './crewgate.js';
import { noteWho, getCrew, owner, nameOf } from '../lib/crew.js';
import { quickCommand, sameCommand } from './quickvoice.js';

// how long the words must hold still before a short, complete command runs from the live
// transcript (the browser's own "final" comes 0.5 to 1 s after the speaker stops)
const SETTLE_MS = 220;

// iPhone / iPad Safari and the native apps stop recognising when a second microphone stream opens:
// there the voice gate goes by nothing (every heard phrase runs)
const canMeter = () => typeof navigator !== 'undefined' && !isNativeApp() && !/iPad|iPhone|iPod/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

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
 *
 * Who is talking: in solo mode only the person at the helm, near the device, is obeyed; in crew
 * mode everyone named in the crew (crewgate.js, persona.js). A phrase from someone else is logged
 * as not run, with a short note.
 */
export function VoiceController({ executor }) {
  const { state, dispatch } = useStore();
  const ctl = useRef(null);
  const always = state.settings.voice === true;
  const alwaysRef = useRef(always);
  alwaysRef.current = always;
  const launchedRef = useRef(state.settings.launched);
  launchedRef.current = state.settings.launched;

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
    let metering = false;
    let meterOff = null;
    let lastNote = 0;
    const meterOn = () => {
      clearTimeout(meterOff);
      // the level meter is a second microphone stream: open it only when a filter needs it, so
      // recognition keeps the microphone to itself (best quality, fastest)
      if (metering || !canMeter() || !voiceFilterOn()) return;
      metering = true;
      meterStart();
    };
    const meterLater = () => {
      clearTimeout(meterOff);
      meterOff = setTimeout(() => {
        if (metering && !running && !wanted()) {
          metering = false;
          meterStop();
        }
      }, 3000);
    };
    const heard = (text) => {
      // before PUNCH IT nobody is at the helm yet: every voice may launch
      const g = launchedRef.current ? voiceGate() : { ok: true, person: null };
      if (!g.ok) {
        const crew = getCrew();
        const why = g.why === 'too far' ? 'it came from too far away' : crew.mode === 'solo' ? `it did not sound like ${nameOf(owner(crew))}` : 'it did not sound like anyone in the crew';
        dispatch({ type: 'log', entry: { source: 'voice', text, intent: 'crew', result: `not run: ${why}`, refused: true } });
        if (Date.now() - lastNote > 8000) {
          lastNote = Date.now();
          dispatch({ type: 'toast', kind: 'info', text: `Heard “${text}”, but ${why}. ${crew.mode === 'solo' ? 'Solo mode: only the person at the helm. Say “crew mode on” to let others in.' : 'Add them in Crew (☰ menu).'}` });
        }
        return;
      }
      noteWho('voice', g.person);
      executor.runVoice(text);
    };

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

    // fast path: a short, complete command (punch it, open notes, show apps, undo, next screen …)
    // runs as soon as the live words settle; its final result is then skipped, so it runs once
    const fired = new Map(); // result index -> the command already run from its live words
    let settle = null;
    r.onresult = (ev) => {
      let interim = '';
      let liveIdx = -1;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) {
          const text = res[0].transcript.trim();
          const early = fired.get(i);
          fired.delete(i);
          if (text && !(early && sameCommand(early, text))) heard(text);
          emit('omni:voice-interim', { text: '' });
        } else {
          interim += res[0].transcript;
          liveIdx = i;
        }
      }
      clearTimeout(settle);
      if (interim) {
        emit('omni:voice-interim', { text: interim });
        const words = interim.trim();
        const idx = liveIdx;
        settle = setTimeout(() => {
          if (fired.has(idx)) return;
          const cmd = quickCommand(words);
          if (!cmd) return;
          fired.set(idx, cmd);
          heard(words);
        }, SETTLE_MS);
      }
    };
    r.onstart = () => {
      running = true;
      meterOn();
      startedAt = Date.now();
      afterGesture = false;
      emit('omni:voice-state', { on: true });
    };
    r.onend = () => {
      running = false;
      clearTimeout(settle);
      fired.clear(); // a new session counts its results from 0 again
      meterLater();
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
      clearTimeout(meterOff);
      clearTimeout(settle);
      if (metering) meterStop();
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
  }, [executor, dispatch]);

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

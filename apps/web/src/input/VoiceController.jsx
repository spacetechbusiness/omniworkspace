import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.jsx';

/**
 * Voice: Web Speech recognition (Chrome, Edge, Safari on iPhone/iPad). Hold Space, or hold the
 * talk button on touch screens; "voice on" keeps listening. Final phrases run as source 'voice'.
 */
export function VoiceController({ executor }) {
  const { state } = useStore();
  const rec = useRef(null);
  const want = useRef(false);
  const always = state.settings.voice;
  const alwaysRef = useRef(always);
  alwaysRef.current = always;

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    rec.current = r;
    let running = false;
    const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));
    r.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) {
          const text = res[0].transcript.trim();
          if (text) executor.runText(text, 'voice');
          emit('omni:voice-interim', { text: '' });
        } else interim += res[0].transcript;
      }
      if (interim) emit('omni:voice-interim', { text: interim });
    };
    r.onstart = () => {
      running = true;
      emit('omni:voice-state', { on: true });
    };
    r.onend = () => {
      running = false;
      emit('omni:voice-state', { on: false });
      if (want.current || alwaysRef.current) {
        try {
          r.start();
        } catch {}
      }
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        want.current = false;
        emit('omni:voice-state', { on: false });
      }
    };
    const start = () => {
      want.current = true;
      if (!running) {
        try {
          r.start();
        } catch {}
      }
    };
    const stop = () => {
      want.current = false;
      // let the last words finish arriving
      if (!alwaysRef.current) setTimeout(() => !want.current && running && r.stop(), 350);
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
    window.addEventListener('omni:voice-start', start);
    window.addEventListener('omni:voice-stop', stop);
    return () => {
      want.current = false;
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('omni:voice-start', start);
      window.removeEventListener('omni:voice-stop', stop);
      try {
        r.abort();
      } catch {}
    };
  }, [executor]);

  useEffect(() => {
    const r = rec.current;
    if (!r) return;
    if (always) {
      try {
        r.start();
      } catch {}
    } else if (!want.current) {
      try {
        r.stop();
      } catch {}
    }
  }, [always]);

  return null;
}

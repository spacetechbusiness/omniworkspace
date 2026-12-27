import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { ask, omnistackReady, TIERS } from '../../ai/omnistack.js';
import { outputsFor, turnPrompt, STOP_PHRASE } from '../../ai/voicemode.js';

const NEXT = { auto: 'always', always: 'never', never: 'auto' };

/**
 * Voice mode: a spoken conversation with Omnistack. Tap Start (or say "voice mode") and talk; each
 * turn goes to Omnistack, which answers with text and speech, and with a picture or a video when
 * the words ask for one ("draw…", "make a video of…") or the toggles say always. The reply plays,
 * then it listens again. Say "stop voice mode" or "goodbye" to end it.
 *
 * The microphone is the app's own (VoiceController): while the conversation is live, executor.
 * runVoice sends what it hears here (omni:voicemode-heard) instead of running it as a command.
 * What is heard while a reply is being made or played is ignored, so it does not answer itself.
 * The transcript (text only) stays with the window; pictures, sound and video live until it closes.
 */
export function VoiceModeApp({ win }) {
  const { state, dispatch } = useStore();
  const p = win.props;
  const prefs = { speak: p.speak !== false, image: p.image || 'auto', video: p.video || 'auto' };
  const tier = TIERS.includes(p.tier) ? p.tier : state.settings.ai?.models?.omnistack || 'auto';
  const [log, setLog] = useState(p.log || []);
  const [phase, setPhase] = useState('idle'); // idle | listening | thinking | speaking
  const [input, setInput] = useState('');
  const [files, setFiles] = useState([]);
  const [heard, setHeard] = useState('');
  const ref = useRef({});
  ref.current = { state, log, phase, prefs, tier, files, live: !!p.live };
  const ctrl = useRef(null);
  const player = useRef(null);
  const urls = useRef([]);
  const end = useRef(null);
  const ready = omnistackReady(state.settings);

  const setProps = (props) => dispatch({ type: 'props', id: win.id, props });
  const push = (e) => setLog((l) => [...l, { ...e, at: Date.now() }].slice(-100));

  const mic = (on) => window.dispatchEvent(new CustomEvent(on ? 'omni:voice-start' : 'omni:voice-stop'));

  const quiet = () => {
    player.current?.pause?.();
    player.current = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  };

  const afterReply = () => {
    player.current = null;
    if (ref.current.live) {
      setPhase('listening');
      mic(true);
    } else setPhase('idle');
  };

  const start = () => {
    setProps({ live: true });
    ref.current.live = true;
    setPhase('listening');
    mic(true);
  };
  const stop = () => {
    setProps({ live: false });
    ref.current.live = false;
    ctrl.current?.abort();
    quiet();
    mic(false);
    setPhase('idle');
    setHeard('');
  };

  /** One turn: ask Omnistack, show the answer, play it. */
  const turn = async (text) => {
    text = String(text || '').trim();
    if (!text || ref.current.phase === 'thinking') return;
    const { prefs: pr, tier: t, files: fl, log: history } = ref.current;
    const outputs = outputsFor(text, pr);
    push({ role: 'user', text, files: fl.map((f) => f.name) });
    setFiles([]);
    setPhase('thinking');
    mic(false); // while the answer is made and played (always-on voice keeps listening; ignored)
    const c = new AbortController();
    ctrl.current = c;
    try {
      const r = await ask({ text: turnPrompt(history, text), outputs, files: fl, tier: t, settings: ref.current.state.settings, signal: c.signal });
      for (const m of [r.image, r.audio, r.video]) if (m?.src) urls.current.push(m.src);
      const said = r.text || r.audio?.transcript || '';
      push({ role: 'ai', text: said, image: r.image?.src || null, imageAlt: r.image?.prompt || '', video: r.video?.src || null, audio: r.audio?.src || null, tier: r.tier, credits: r.credits, errors: r.errors.map((e) => e.message || String(e)) });
      setPhase('speaking');
      if (pr.speak && r.audio?.src) {
        const a = new Audio(r.audio.src);
        player.current = a;
        a.onended = afterReply;
        a.onerror = afterReply;
        await a.play().catch(afterReply);
      } else if (pr.speak && said && 'speechSynthesis' in window) {
        // Omnistack sent no speech (it failed or was not asked): the browser reads the text
        const u = new SpeechSynthesisUtterance(said);
        u.onend = afterReply;
        u.onerror = afterReply;
        player.current = { pause: () => speechSynthesis.cancel() };
        speechSynthesis.speak(u);
      } else afterReply();
    } catch (e) {
      if (e.name !== 'AbortError') push({ role: 'error', text: e.message });
      afterReply();
    } finally {
      ctrl.current = null;
    }
  };

  // what the app's microphone heard while live
  useEffect(() => {
    const on = (e) => {
      if (e.detail?.id !== win.id) return;
      const text = String(e.detail.text || '').trim();
      if (STOP_PHRASE.test(text)) return stop();
      if (ref.current.phase === 'thinking' || ref.current.phase === 'speaking') return; // its own voice, or talking over it
      setHeard('');
      turn(text);
    };
    const interim = (e) => ref.current.live && ref.current.phase === 'listening' && setHeard(e.detail?.text || '');
    window.addEventListener('omni:voicemode-heard', on);
    window.addEventListener('omni:voice-interim', interim);
    return () => {
      window.removeEventListener('omni:voicemode-heard', on);
      window.removeEventListener('omni:voice-interim', interim);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.id]);

  // a live conversation does not survive a reload (the microphone needs a fresh start); "voice mode" said aloud starts one
  const lastStart = useRef(null);
  const fresh = () => p.autostart && Date.now() - p.autostart < 15000;
  useEffect(() => {
    if (p.live && !fresh()) setProps({ live: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (fresh() && p.autostart !== lastStart.current) {
      lastStart.current = p.autostart;
      if (ready) start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.autostart]);

  // closing the window ends the conversation and frees the media
  useEffect(
    () => () => {
      ctrl.current?.abort();
      player.current?.pause?.();
      if (ref.current.live) mic(false);
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    []
  );

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [log, phase]);

  // keep the transcript (text only) with the window
  useEffect(() => {
    const t = setTimeout(() => setProps({ log: log.slice(-40).map(({ role, text, at, files: f }) => ({ role, text, at, files: f })) }), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log]);

  const status = { idle: p.live ? 'Live' : 'Not talking', listening: heard ? `Hearing: “${heard}”` : 'Listening…', thinking: 'Omnistack is thinking…', speaking: 'Speaking… (tap to cut it short)' }[phase];

  return (
    <div className="app voicemode" data-testid="voicemode">
      <div className="toolbar small">
        <span className="pill" data-testid="vm-engine">Omnistack · {tier}</span>
        <button className={`tool${prefs.speak ? ' on' : ''}`} aria-pressed={prefs.speak} onClick={() => setProps({ speak: !prefs.speak })} data-testid="vm-speak" title="Answer out loud">🔊 Speech</button>
        <button className="tool" onClick={() => setProps({ image: NEXT[prefs.image] })} data-testid="vm-image" title="Pictures: auto = when you ask for one">🖼 Picture: {prefs.image}</button>
        <button className="tool" onClick={() => setProps({ video: NEXT[prefs.video] })} data-testid="vm-video" title="Videos: auto = when you ask for one (slow and costly: 20 credits)">🎬 Video: {prefs.video}</button>
        <span className="spacer" />
        <button className="tool" onClick={() => setLog([])}>Clear</button>
      </div>
      <div className={`vm-orb ${phase}`} onClick={() => (phase === 'speaking' ? (quiet(), afterReply()) : p.live ? stop() : ready && start())} role="button" aria-label={p.live ? 'End the conversation' : 'Start talking'} data-testid="vm-orb">
        <span className="vm-ring" />
        <span className="vm-status" data-testid="vm-status">{ready ? status : 'Omnistack needs the Omni API (see AI Studio → Omnistack).'}</span>
      </div>
      <ol className="chat" data-own-wheel data-testid="vm-log">
        {!log.length && <li className="muted">Tap the circle and talk, or type below. Ask anything; say “draw…” for a picture or “make a video of…” for a video. Say “stop voice mode” to end.</li>}
        {log.map((m, i) => (
          <li key={i} className={`msg ${m.role === 'error' ? 'err' : m.role}`} data-testid={`vm-${m.role}`}>
            {m.text}
            {m.files?.length ? <div className="muted">📎 {m.files.join(', ')}</div> : null}
            {m.image && <img className="vm-media" src={m.image} alt={m.imageAlt || 'Omnistack picture'} data-testid="vm-img" />}
            {m.video && <video className="vm-media" src={m.video} controls playsInline data-testid="vm-vid" />}
            {m.audio && <audio src={m.audio} controls data-testid="vm-audio" />}
            {m.errors?.length ? <div className="muted">Not made: {m.errors.join('; ')}</div> : null}
            {m.role === 'ai' && (m.tier || m.credits != null) && <div className="muted small">{m.tier}{m.credits != null ? ` · ${m.credits} credits` : ''}</div>}
          </li>
        ))}
        {phase === 'thinking' && <li className="msg ai muted">…</li>}
        <li ref={end} />
      </ol>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); const t = input; setInput(''); turn(t); }}>
        <label className="tool" title="Attach pictures, sound, video or documents (up to 4)">
          📎{files.length ? ` ${files.length}` : ''}
          <input type="file" multiple hidden accept="image/*,audio/*,video/*,.pdf,.txt,.md,.csv,.docx" onChange={(e) => setFiles([...e.target.files].slice(0, 4))} data-testid="vm-files" />
        </label>
        <input className="grow" placeholder={phase === 'thinking' ? 'Thinking…' : 'Or type to Omnistack'} value={input} onChange={(e) => setInput(e.target.value)} data-testid="vm-input" />
        {phase === 'thinking' ? <button type="button" className="tool danger" onClick={() => ctrl.current?.abort()}>Stop</button> : <button className="btn" type="submit">Send</button>}
        <button type="button" className={p.live ? 'tool danger' : 'btn'} onClick={() => (p.live ? stop() : start())} disabled={!ready && !p.live} data-testid="vm-live">{p.live ? 'End' : '🎙 Start'}</button>
      </form>
    </div>
  );
}

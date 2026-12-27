/**
 * Speech recognition for every place the app runs.
 *
 * In a browser this is the Web Speech API (SpeechRecognition / webkitSpeechRecognition).
 * Inside the Android or iPhone app (Capacitor) the WebView has no working Web Speech API, so
 * NativeSpeech wraps the device recognizer (@capacitor-community/speech-recognition) behind the
 * same small surface VoiceController uses: lang, interimResults, continuous, start(), stop(),
 * abort(), and onstart / onresult / onend / onerror.
 *
 * The native recognizer gives partial phrases only. A phrase becomes final when the recognizer
 * stops by itself (Android ends on a pause) or when the words have not changed for SETTLE_MS
 * (iOS keeps listening), so commands run as soon as you stop talking.
 */

const SETTLE_MS = 1100;

export function isNativeApp() {
  return typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
}

let pluginPromise = null;
function plugin() {
  if (!pluginPromise) pluginPromise = import('@capacitor-community/speech-recognition').then((m) => m.SpeechRecognition);
  return pluginPromise;
}

const result = (text, isFinal) => {
  const alt = { transcript: text, confidence: 1 };
  const res = { 0: alt, length: 1, isFinal, item: () => alt };
  return { resultIndex: 0, results: { 0: res, length: 1, item: () => res } };
};

export class NativeSpeech {
  constructor() {
    this.lang = 'en-US';
    this.interimResults = true;
    this.continuous = true;
    this.maxAlternatives = 1;
    this.onstart = this.onresult = this.onend = this.onerror = null;
    this._busy = false; // between start() and the end of that session
    this._text = '';
    this._settle = null;
    this._subs = [];
    this._session = 0; // a stale stop timer must not end the next session
  }

  async _listen(sr) {
    if (this._subs.length) return;
    this._subs = await Promise.all([
      sr.addListener('partialResults', ({ matches }) => {
        const text = (matches?.[0] || '').trim();
        if (!text || text === this._text) return;
        this._text = text;
        if (this.interimResults) this.onresult?.(result(text, false));
        clearTimeout(this._settle);
        this._settle = setTimeout(() => this.stop(), SETTLE_MS);
      }),
      sr.addListener('listeningState', ({ status }) => {
        if (status === 'started') this.onstart?.();
        else this._finish(true);
      }),
    ]);
  }

  _finish(keep, session = this._session) {
    if (!this._busy || session !== this._session) return;
    clearTimeout(this._settle);
    const text = this._text;
    this._text = '';
    this._busy = false;
    if (keep && text) this.onresult?.(result(text, true));
    this.onend?.();
  }

  start() {
    if (this._busy) throw new Error('already started');
    this._busy = true;
    this._text = '';
    this._session++;
    (async () => {
      const sr = await plugin();
      let perm = await sr.checkPermissions();
      if (perm.speechRecognition !== 'granted') perm = await sr.requestPermissions();
      if (perm.speechRecognition !== 'granted') {
        this.onerror?.({ error: 'not-allowed' });
        this._finish(false);
        return;
      }
      await this._listen(sr);
      await sr.start({ language: this.lang, maxResults: 1, partialResults: true, popup: false });
    })().catch((e) => {
      this.onerror?.({ error: 'audio-capture', message: String(e?.message || e) });
      this._finish(false);
    });
  }

  stop() {
    clearTimeout(this._settle);
    const session = this._session;
    plugin()
      .then((sr) => sr.stop())
      .catch(() => {})
      // a recognizer that never reported "stopped" still ends the session
      .finally(() => setTimeout(() => this._finish(true, session), 400));
  }

  abort() {
    this._text = '';
    this.stop();
  }
}

/**
 * For browsers with no speech recognizer (smart-glasses browsers, Firefox, some webviews): record
 * one phrase with the microphone and let a transcriber (Omnistack's Whisper, set by the app when
 * it is connected) write it out. The phrase ends on a pause (SILENCE_MS under the level), after
 * MAX_MS, or on stop(). Same surface as the others; each start() is one phrase (always-on restarts).
 */
const SILENCE_MS = 900;
const MAX_MS = 12_000;
const LEVEL = 0.018; // RMS that counts as speech
let transcriber = null;
/** fn(blob) -> Promise<string>, or null to turn the fallback off. */
export function setTranscriber(fn) {
  transcriber = fn;
}
export const hasTranscriber = () => !!transcriber;

export class CloudSpeech {
  constructor() {
    this.lang = 'en-US';
    this.interimResults = true;
    this.continuous = false;
    this.onstart = this.onresult = this.onend = this.onerror = null;
    this._busy = false;
  }

  start() {
    if (this._busy) throw new Error('already started');
    this._busy = true;
    this._keep = true;
    if (!transcriber) {
      // nothing can write the words out (Omnistack not connected): do not open the microphone
      window.dispatchEvent(new CustomEvent('omni:voice-unavailable', { detail: { why: 'no-transcriber' } }));
      setTimeout(() => this._finish(), 0);
      return;
    }
    (async () => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        this.onerror?.({ error: e.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' });
        this._finish();
        return;
      }
      this._stream = stream;
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      this._rec = rec;
      // a pause ends the phrase: the level of the microphone, read about 20 times a second
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      let spoke = false;
      let quietSince = performance.now();
      const t0 = performance.now();
      this._tick = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        const loud = Math.sqrt(s / buf.length) > LEVEL;
        const now = performance.now();
        if (loud) {
          spoke = true;
          quietSince = now;
        }
        if ((spoke && now - quietSince > SILENCE_MS) || now - t0 > MAX_MS || (!spoke && now - t0 > 6000)) this.stop();
      }, 50);
      rec.onstop = async () => {
        clearInterval(this._tick);
        ctx.close().catch(() => {});
        stream.getTracks().forEach((t) => t.stop());
        if (this._keep && spoke && chunks.length && transcriber) {
          if (this.interimResults) this.onresult?.(result('…', false));
          try {
            const text = String((await transcriber(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))) || '').trim();
            if (text) this.onresult?.(result(text, true));
          } catch (e) {
            this.onerror?.({ error: 'network', message: e.message });
          }
        }
        this._finish();
      };
      rec.start(250);
      this.onstart?.();
    })();
  }

  _finish() {
    if (!this._busy) return;
    this._busy = false;
    this.onend?.();
  }

  stop() {
    clearInterval(this._tick);
    if (this._rec && this._rec.state !== 'inactive') this._rec.stop();
    else if (!this._rec) setTimeout(() => this._finish(), 0);
  }

  abort() {
    this._keep = false;
    this.stop();
  }
}

/** The recognizer constructor for this device, or null when there is none. */
export function recognizer() {
  if (typeof window === 'undefined') return null;
  if (isNativeApp()) return NativeSpeech;
  const native = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (native) return native;
  return typeof window.MediaRecorder === 'function' && navigator.mediaDevices?.getUserMedia ? CloudSpeech : null;
}

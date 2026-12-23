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

/** The recognizer constructor for this device, or null when there is none. */
export function recognizer() {
  if (typeof window === 'undefined') return null;
  if (isNativeApp()) return NativeSpeech;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * The microphone's level and voice colour while voice is listening, for "is this the person at
 * the helm, and are they near?". A small AnalyserNode reads the mic every 50 ms into a ring of
 * the last 8 seconds (about 160 frames of 14 numbers). Nothing is recorded or sent: the frames are
 * reduced to a print (persona.js) and dropped.
 *
 * The browser's speech recognizer gives words but no audio, so this opens its own audio stream
 * next to it (Chrome, Edge and Safari allow two). Where that fails, the voice gate falls back to
 * "anyone near" (closeness unknown: allowed).
 */
import { voiceFrame } from '@omni/hands-voice';

const STEP_MS = 50;
const KEEP_MS = 8000;

let stream = null;
let ctx = null;
let an = null;
let timer = null;
let ring = [];
let users = 0;
let failed = false;
// the room's noise: follows quiet moments down at once and creeps up slowly (0.6 dB a second), so
// someone talking without a pause never becomes the floor
let floor = null;
let startedAt = 0;

let opening = null;
function open() {
  if (an) return Promise.resolve(true);
  if (failed) return Promise.resolve(false);
  return (opening ||= reallyOpen().finally(() => (opening = null)));
}

async function reallyOpen() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false }, video: false });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    an = ctx.createAnalyser();
    an.fftSize = 1024;
    an.smoothingTimeConstant = 0;
    src.connect(an);
    const spec = new Float32Array(an.frequencyBinCount);
    const time = new Float32Array(an.fftSize);
    const binHz = ctx.sampleRate / an.fftSize;
    timer = setInterval(() => {
      an.getFloatFrequencyData(spec);
      an.getFloatTimeDomainData(time);
      let e = 0;
      for (let i = 0; i < time.length; i++) e += time[i] * time[i];
      const db = 10 * Math.log10(e / time.length + 1e-12);
      const t = performance.now();
      floor = floor === null ? db : db < floor ? db : floor + 0.03;
      ring.push({ t, ...voiceFrame({ spectrum: spec, binHz, samples: time, rate: ctx.sampleRate, db }) });
      while (ring.length && t - ring[0].t > KEEP_MS) ring.shift();
    }, STEP_MS);
    startedAt = performance.now();
    if (!users) close(); // stopped while the microphone was opening
    return !!an;
  } catch {
    failed = true; // no second stream here: the gate allows (closeness unknown)
    close();
    return false;
  }
}

function close() {
  clearInterval(timer);
  timer = null;
  try {
    stream?.getTracks().forEach((t) => t.stop());
  } catch {}
  try {
    ctx?.close();
  } catch {}
  stream = ctx = an = null;
  ring = [];
  floor = null;
}

/** Start measuring (counted: each start needs a stop). */
export async function meterStart() {
  users++;
  return open();
}

export function meterStop() {
  users = Math.max(0, users - 1);
  if (!users) close();
}

export const meterWorks = () => !!an;
/** The noise floor (dB), once the meter has listened for a second; else null. */
export const floorDb = () => (an && performance.now() - startedAt > 1000 ? floor : null);

/** The frames of the last ms milliseconds (oldest first). */
export function recent(ms = 4000) {
  const t = performance.now();
  return ring.filter((f) => t - f.t <= ms);
}

/** Listen for ms milliseconds and return those frames (for teaching the app a voice). */
export async function capture(ms = 3000) {
  const ok = await meterStart();
  if (!ok) return null;
  const t0 = performance.now();
  await new Promise((r) => setTimeout(r, ms));
  const frames = ring.filter((f) => f.t >= t0);
  meterStop();
  return frames;
}

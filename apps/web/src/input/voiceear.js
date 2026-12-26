/**
 * The ear: listens next to speech recognition and tells who spoke and from how far.
 *
 * The browser's recognizer gives words, not sound, so while owner-only mode is on the ear opens
 * the microphone itself (auto gain off, so a near voice stays louder than a far one) and, 25
 * times a second, turns the sound into one voice frame (24 band energies, O(F) for F = 1024
 * frequency bins) and a pitch (autocorrelation on a 4x downsampled buffer: 512 samples x 150
 * lags, about 16x cheaper than on the raw buffer). Frames go into the utterance's running sums
 * (VoiceSampler, NearFieldGate: O(1) memory however long the sentence is). When the recognizer
 * delivers a sentence, verdict() says whether it was the owner, near the microphone; then the
 * sums start again. Nothing is recorded or kept: only those sums, for one sentence.
 *
 * With ?fakevoice (tests) there is no microphone: speak('owner' | 'other' | 'far') feeds
 * synthetic frames of that speaker.
 */
import { VoiceSampler, voiceFrame, pitchOf, syntheticVoiceFrame } from '@omni/hands-voice';
import { nearGate, ownerVoiceVerdict } from '../security/owner.js';

export const SPEAKERS = {
  owner: { f0: 140, formants: [500, 1500, 2500], distance: 0.3 },
  other: { f0: 215, formants: [400, 2000, 2900], distance: 0.4 },
  far: { f0: 140, formants: [500, 1500, 2500], distance: 4 },
};

function downsample(buf, k) {
  const out = new Float32Array(Math.floor(buf.length / k));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let j = 0; j < k; j++) s += buf[i * k + j];
    out[i] = s / k;
  }
  return out;
}

export function createEar({ fake = false } = {}) {
  let sampler = new VoiceSampler();
  let near = nearGate();
  let ctx = null;
  let stream = null;
  let timer = null;
  let analyser = null;
  const reset = () => {
    sampler = new VoiceSampler();
    const floor = near.floor;
    near = nearGate();
    near.floor = floor; // the room's noise floor carries over between sentences
  };
  const feed = (freq, rate, f0) => {
    const fr = voiceFrame(freq, rate, freq.length * 2);
    near.add(fr);
    sampler.add(fr, f0);
  };

  return {
    async start() {
      if (fake || ctx) return;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      src.connect(analyser);
      const freq = new Float32Array(analyser.frequencyBinCount);
      const time = new Float32Array(analyser.fftSize);
      timer = setInterval(() => {
        analyser.getFloatFrequencyData(freq);
        analyser.getFloatTimeDomainData(time);
        feed(freq, ctx.sampleRate, pitchOf(downsample(time, 4), ctx.sampleRate / 4));
      }, 40);
    },
    stop() {
      clearInterval(timer);
      timer = null;
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close?.();
      ctx = stream = analyser = null;
      reset();
    },
    /** Test speaker: a few frames of room noise, then about half a second of that voice. */
    speak(who = 'owner') {
      const v = SPEAKERS[who] || SPEAKERS.owner;
      for (let i = 0; i < 6; i++) feed(new Float32Array(1024).fill(-130), 48000, 0);
      for (let i = 0; i < 14; i++) feed(syntheticVoiceFrame({ ...v, jitter: ((i % 5) - 2) * 0.01 }), 48000, v.f0 * (1 + ((i % 3) - 1) * 0.02));
    },
    /** The current utterance's sample (for enrolment), then start a new one. */
    take() {
      const s = sampler.sample();
      reset();
      return s;
    },
    /** Was the sentence just heard the owner's, near the microphone? Starts a new utterance. */
    verdict() {
      const v = ownerVoiceVerdict(sampler.sample(), near.verdict());
      reset();
      return v;
    },
    reset,
    get live() {
      return !!ctx || fake;
    },
  };
}

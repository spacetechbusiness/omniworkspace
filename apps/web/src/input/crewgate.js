/**
 * May this voice act? The voice gate for VoiceController (the hands gate is HandGate, fed in
 * HandsController). Soft by design: when the app cannot tell (no second microphone stream, less
 * than a second of listening, too little voiced sound) it lets the words through.
 */
import { voicePrint, voiceNear, mayAct, PROXIMITY } from '@omni/hands-voice';
import { getCrew, owner } from '../lib/crew.js';
import { recent, meterWorks, floorDb } from './voicemeter.js';

export function voiceGate(ms = 5000) {
  const crew = getCrew();
  const solo = crew.mode === 'solo' ? owner(crew) : null;
  const floor = floorDb();
  if (!meterWorks() || floor === null) return { ok: true, person: solo, why: 'not measured' };
  const print = voicePrint(recent(ms), { floor, minVoiced: 5 });
  if (!print) return { ok: true, person: solo, why: 'too short to tell' };
  const near = voiceNear(print, (PROXIMITY[crew.closeness] || PROXIMITY.near).db);
  return { ...mayAct(crew, 'voice', print.vec, { near }), print };
}

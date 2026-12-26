/**
 * The registered person: hand and voice profiles for owner-only input. They stay in this browser
 * (their own storage key, never in a workspace export, the cloud or a share link) and, once the
 * one-person lock is set up, inside the sealed vault (see packs/omni_identity_pack/lib/vault.js).
 *
 * The gates are tiny and pure (packages/hands-voice/src/biometrics.js); this module only keeps
 * the profiles and hands each controller its gate.
 */
import { OwnerHandGate, NearFieldGate, matchVoice } from '@omni/hands-voice';

const KEY = 'omni.identity.v1';
let cache = null;
const subs = new Set();

function read() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) || 'null') || {};
  } catch {
    cache = {};
  }
  return cache;
}

function write(next) {
  cache = next;
  try {
    if (next.sealed) localStorage.removeItem(KEY); // the vault keeps them
    else localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: profiles live for this session */
  }
  handGate = null;
  for (const f of subs) f(next);
}

export const getOwner = () => read();
export const onOwner = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const setOwner = (patch) => write({ ...read(), ...patch });
export const clearOwner = () => write({});
/** The vault opened: put its profiles in memory without writing them back in plain text. */
export const loadSealedOwner = (profiles) => {
  cache = { ...profiles, sealed: true };
  handGate = null;
  for (const f of subs) f(cache);
};

let handGate = null;
/** Hands gate for the camera frames, or null when no hand is registered. */
export function ownerHandGate() {
  const o = read();
  if (!o.hand) return null;
  if (!handGate) handGate = new OwnerHandGate(o.hand);
  return handGate;
}

/** A fresh near-field gate for one listening session. */
export const nearGate = () => new NearFieldGate({ profile: read().voice || null });

/**
 * Is this utterance the owner's? sample: a VoiceSampler sample; near: a NearFieldGate verdict.
 * Without a registered voice every voice passes the timbre check (only proximity applies).
 */
export function ownerVoiceVerdict(sample, near) {
  const o = read();
  if (near && !near.near) return { ok: false, reason: 'far', near };
  if (!o.voice) return { ok: true, reason: 'no voiceprint', near };
  const m = matchVoice(o.voice, sample);
  return { ...m, near };
}

/**
 * The crew on this device: who is at the helm (the owner), the other named people, solo or crew
 * mode, and each person's hand and voice prints. Kept in localStorage only: never part of the
 * workspace document, an .omniws export, a share link or a cloud save, and never sent anywhere.
 * The rules live in @omni/hands-voice (persona.js); this file stores them and tells listeners.
 */
import { defaultCrew } from '@omni/hands-voice';

const KEY = 'omni.crew.v1';
let crew = null;
let confirmed = false; // asked this visit ("who is at the helm?")
const subs = new Set();

function load() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) {
      const c = JSON.parse(raw);
      // closeness filters only when the person chose it (an older default of 'near' blocked people
      // sitting back from the screen)
      if (Array.isArray(c.people) && c.people.length) return { ...defaultCrew(''), ...c, ...(c.closenessChosen ? {} : { closeness: 'room' }) };
    }
  } catch {}
  return defaultCrew('');
}

export function getCrew() {
  return (crew ||= load());
}

export function setCrew(next) {
  crew = typeof next === 'function' ? next(getCrew()) : next;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(crew));
  } catch {}
  for (const f of subs) f(crew);
  return crew;
}

export function onCrew(f) {
  subs.add(f);
  return () => subs.delete(f);
}

export const owner = (c = getCrew()) => c.people.find((p) => p.id === c.ownerId) || c.people[0];
export const nameOf = (p) => p?.name || 'Captain';

let pid = 0;
export const newPersonId = () => `p${Date.now().toString(36)}${(pid++).toString(36)}`;

/** Add a person (by name) to the crew; returns their id. */
export function addPerson(name) {
  const id = newPersonId();
  setCrew((c) => ({ ...c, people: [...c.people, { id, name: String(name).trim().slice(0, 40) || `Crew ${c.people.length + 1}` }] }));
  return id;
}

export function updatePerson(id, patch) {
  setCrew((c) => ({ ...c, people: c.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
}

export function removePerson(id) {
  setCrew((c) => (id === c.ownerId ? c : { ...c, people: c.people.filter((p) => p.id !== id) }));
}

/** Forget every print and name on this device. */
export function forgetCrew() {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {}
  crew = defaultCrew('');
  confirmed = false;
  for (const f of subs) f(crew);
}

export const isConfirmed = () => confirmed;
export const confirm = () => {
  confirmed = true;
  for (const f of subs) f(getCrew());
};

// who acted last (hands or voice), for the command log
let lastWho = { hands: null, voice: null };
export function noteWho(source, person) {
  lastWho = { ...lastWho, [source]: person ? nameOf(person) : null };
}
export const whoFor = (source) => (source === 'voice' || source === 'hands' ? lastWho[source] : null);

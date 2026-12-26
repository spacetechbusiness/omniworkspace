/**
 * Feature packs. The workspace starts minimal (core: notepad, sticky notes, tasks, calendar); every
 * other feature is a pack the person turns on when they need it, from the apps menu, the launch
 * screen or by voice ("add office pack"). Each pack is a folder with its own apps, libraries and a
 * manifest (pack.js); its apps load only when opened, so a pack that is off costs nothing.
 *
 *   core               omni_core           always on
 *   office             omni_office_pack    docs, sheets, slides, whiteboard, templates, data
 *   ai                 omni_ai_pack        AI chat / agent, AI Studio, Kaggle
 *   ar                 omni_ar_pack        AR studio, holo companion
 *   assist             omni_assist_pack    digital twin, assistant
 *   virtual            omni_virtual_pack   virtual omni lattice on live data
 *   identity           omni_identity_pack  LifePass identity, one-person lock
 *
 * The build edition (features.js) still decides which apps exist at all; a pack shows only the
 * apps its edition has, and a pack with none of them is hidden.
 */
import { lazy } from 'react';
import { FEATURES, hasApp } from '../features.js';
import core from './core/pack.js';
import office from './omni_office_pack/pack.js';
import ai from './omni_ai_pack/pack.js';
import ar from './omni_ar_pack/pack.js';
import assist from './omni_assist_pack/pack.js';
import virtual from './omni_virtual_pack/pack.js';
import identity from './omni_identity_pack/pack.js';

export const PACKS = [core, office, ai, ar, assist, virtual, identity];
export const PACK_BY_ID = Object.fromEntries(PACKS.map((p) => [p.id, p]));
/** Optional packs (everything except core), in menu order. */
export const OPTIONAL_PACKS = PACKS.filter((p) => !p.always).map((p) => p.id);

/** kind -> { label, icon, group, pack } for every app of every pack. */
export const APP_META = Object.fromEntries(PACKS.flatMap((p) => Object.entries(p.apps).map(([kind, a]) => [kind, { label: a.label, icon: a.icon, group: a.group, pack: p.id }])));

/** kind -> lazily loaded React component. */
export const APPS = Object.fromEntries(PACKS.flatMap((p) => Object.entries(p.apps).map(([kind, a]) => [kind, lazy(() => a.load().then((C) => ({ default: C })))])));

const INTENT_PACK = Object.fromEntries(PACKS.flatMap((p) => (p.intents || []).map((i) => [i, p.id])));

export const packOf = (kind) => APP_META[kind]?.pack || null;
export const intentPack = (intent) => INTENT_PACK[intent] || null;

/** Is a pack on? Core always is. */
export const packOn = (settings, id) => id === 'core' || !!settings?.packs?.[id];

/** Apps of a pack that this edition has. */
export const packApps = (id, ed = FEATURES) => Object.keys(PACK_BY_ID[id]?.apps || {}).filter((k) => hasApp(k, ed));

/** Packs this edition offers: all of them; apps the edition lacks show as locked tiles. */
export const availablePacks = () => PACKS;

/** May this app be opened now: in the edition and its pack switched on. */
export const appOn = (kind, settings, ed = FEATURES) => hasApp(kind, ed) && packOn(settings, packOf(kind));

/** The packs that windows of these kinds need (so a shared or saved board never loses a window). */
export function packsFor(windows = []) {
  const need = {};
  for (const w of windows) {
    const p = packOf(w.kind);
    if (p && p !== 'core') need[p] = true;
  }
  return need;
}

/** "office pack", "the ai pack", "virtual omni" ... -> pack id, or null. */
export function packFromWords(t) {
  const s = String(t || '').toLowerCase();
  for (const p of PACKS) {
    if (p.always) continue;
    const names = [p.id, p.name.replace(/_/g, ' '), p.label.toLowerCase().replace(/ pack$/, ''), ...(p.aliases || [])];
    if (names.some((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s))) return p.id;
  }
  return null;
}

/** settings.packs from a URL value: "all", "none" or "office,ai". */
export function packsFromQuery(value) {
  if (value == null) return null;
  const v = String(value).trim().toLowerCase();
  if (v === 'all' || v === '') return Object.fromEntries(OPTIONAL_PACKS.map((id) => [id, true]));
  if (v === 'none' || v === 'core') return {};
  return Object.fromEntries(v.split(',').map((x) => x.trim()).filter((x) => OPTIONAL_PACKS.includes(x)).map((x) => [x, true]));
}

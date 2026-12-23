/**
 * Lifetime share links: the workspace travels INSIDE the link, so the link never expires and
 * nothing is stored on any server.
 *
 *   https://<app>/#w=z<base64url(deflate-raw(json))>     (or #w=j<base64url(json)> without
 *                                                          CompressionStream)
 *
 * The part after # is never sent to a server (not even the one hosting the app). The payload is
 * the .omniws format (omniws.js: secrets scrubbed, validated on open) cut down to what a shared
 * board needs: windows, camera, meetings, tasks and datasets as rules. AI components, MCP servers,
 * the twin and settings stay on the sender's device. Every app version reads every older link
 * (the omniws version check), so a link made today keeps opening.
 */
import { buildOmniws, parseOmniws } from './omniws.js';

export const LINK_PREFIX = '#w=';
/** Longest link we offer (chat apps and mail clients cut longer ones); beyond it: cloud link or file. */
export const LINK_MAX = 100_000;
/** Longest link a QR code holds (version 40, ECC L, byte mode: 2953 bytes). */
export const QR_MAX = 2900;

/** Where shared links point. The phone apps run from https://localhost, so they use the public site. */
export const PUBLIC_URL = 'https://spacetechbusiness.github.io/omniworkspace/';
export function shareBase(loc = globalThis.location) {
  const native = !!globalThis.window?.Capacitor?.isNativePlatform?.();
  const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  if (native || !loc || !/^https?:$/.test(loc.protocol)) return env.VITE_PUBLIC_URL || PUBLIC_URL;
  return `${loc.origin}${loc.pathname}`;
}

const b64url = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (text) => {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

/** The shared part of the workspace, as an .omniws document. */
export function shareDoc(state, opts) {
  const doc = buildOmniws(state, opts);
  const { windows, camera, meetings, tasks, datasets } = doc.workspace;
  return { ...doc, workspace: { windows, camera, meetings, tasks, datasets } };
}

/** The #w=… fragment for a workspace state. */
export async function encodeFragment(state, opts) {
  const bytes = new TextEncoder().encode(JSON.stringify(shareDoc(state, opts)));
  if (typeof CompressionStream === 'function') return `${LINK_PREFIX}z${b64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
  return `${LINK_PREFIX}j${b64url(bytes)}`;
}

/** A full lifetime link, e.g. https://…/omniworkspace/#w=z… */
export async function lifetimeLink(state, { base = shareBase(), ...opts } = {}) {
  return `${base.replace(/#.*$/, '')}${await encodeFragment(state, opts)}`;
}

/** Is this location.hash a lifetime link? */
export const isShareFragment = (hash) => typeof hash === 'string' && hash.startsWith(LINK_PREFIX) && hash.length > LINK_PREFIX.length + 1;

/** #w=… -> a validated state patch (see parseOmniws). Throws a readable Error. */
export async function decodeFragment(hash) {
  if (!isShareFragment(hash)) throw new Error('Not a workspace link.');
  const kind = hash[LINK_PREFIX.length];
  const body = decodeURIComponent(hash.slice(LINK_PREFIX.length + 1));
  let bytes;
  try {
    bytes = unb64url(body);
    if (kind === 'z') {
      if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open compressed links; update it.');
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    } else if (kind !== 'j') throw new Error('Unknown link format.');
  } catch (e) {
    throw new Error(/browser|format/.test(e.message) ? e.message : 'The link is damaged or cut short: copy the whole link again.');
  }
  return boardOnly(parseOmniws(new TextDecoder().decode(bytes)));
}

// a shared board carries no settings, AI components, MCP servers or twin: opening one keeps yours
function boardOnly(ws) {
  const { settingsPatch, aiComponents, mcpServers, twin, ...rest } = ws;
  return rest;
}

/**
 * Opening a link replaces the board on screen, so the board that was there is kept first
 * ("restore previous workspace" brings it back).
 */
const BACKUP_KEY = 'omni.beforeshare.v1';
export function saveShareBackup(state, storage = globalThis.localStorage) {
  if (!state?.windows?.length) return false;
  try {
    storage.setItem(BACKUP_KEY, JSON.stringify(shareDoc(state)));
    return true;
  } catch {
    return false; // storage full or blocked: the link still opens
  }
}
export function takeShareBackup(storage = globalThis.localStorage) {
  try {
    const text = storage.getItem(BACKUP_KEY);
    if (!text) return null;
    storage.removeItem(BACKUP_KEY);
    return boardOnly(parseOmniws(text));
  } catch {
    return null;
  }
}

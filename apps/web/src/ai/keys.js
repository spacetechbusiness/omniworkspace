/**
 * Bring-your-own-key storage. Keys and MCP tokens live only in this browser: localStorage when
 * "remember on this device" is on, sessionStorage (gone when the tab closes) otherwise. They are
 * never part of the workspace document, the .omniws export, or a cloud save.
 */
const KEY = 'omni.ai.secrets.v1';

function stores() {
  const out = [];
  try {
    out.push(sessionStorage);
  } catch {}
  try {
    out.push(localStorage);
  } catch {}
  return out;
}

export function loadSecrets() {
  for (const s of stores().reverse()) {
    try {
      const raw = s.getItem(KEY);
      if (raw) return { remember: s === globalThis.localStorage, ...JSON.parse(raw) };
    } catch {}
  }
  return { remember: false, keys: {}, mcp: {} };
}

export function saveSecrets(sec) {
  const { remember, ...data } = sec;
  for (const s of stores()) s.removeItem(KEY);
  const target = remember ? globalThis.localStorage : globalThis.sessionStorage;
  target?.setItem(KEY, JSON.stringify(data));
}

export function getKey(provider) {
  return loadSecrets().keys?.[provider] || '';
}

export function setKey(provider, key, remember) {
  const s = loadSecrets();
  s.keys = { ...(s.keys || {}), [provider]: key.trim() };
  if (remember !== undefined) s.remember = remember;
  saveSecrets(s);
}

export function getMcpToken(id) {
  return loadSecrets().mcp?.[id] || '';
}

export function setMcpToken(id, token) {
  const s = loadSecrets();
  s.mcp = { ...(s.mcp || {}), [id]: token.trim() };
  saveSecrets(s);
}

export function forgetAll() {
  for (const s of stores()) s.removeItem(KEY);
}

/** "sk-ant-…1234" for display. */
export function mask(key) {
  if (!key) return '';
  return key.length <= 10 ? '••••' : `${key.slice(0, 6)}…${key.slice(-4)}`;
}

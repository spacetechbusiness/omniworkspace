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

// "remember on this device" is its own stored choice, on unless someone turned it off: keys saved
// once (Kaggle, AI providers, MCP) are still there on the next visit
const PREF = 'omni.ai.remember.v1';

function rememberPref() {
  try {
    return globalThis.localStorage.getItem(PREF) !== '0';
  } catch {
    return false;
  }
}

export function loadSecrets() {
  const remember = rememberPref();
  for (const s of stores().reverse()) {
    try {
      const raw = s.getItem(KEY);
      if (!raw) continue;
      const { remember: _old, ...data } = JSON.parse(raw);
      // keys kept for this tab only (the old default) move onto the device while remember is on
      if (remember && s !== globalThis.localStorage) {
        globalThis.localStorage.setItem(KEY, raw);
        s.removeItem(KEY);
      }
      return { keys: {}, mcp: {}, ...data, remember };
    } catch {}
  }
  return { remember, keys: {}, mcp: {} };
}

export function saveSecrets(sec) {
  const { remember = rememberPref(), ...data } = sec;
  try {
    globalThis.localStorage.setItem(PREF, remember ? '1' : '0');
  } catch {}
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

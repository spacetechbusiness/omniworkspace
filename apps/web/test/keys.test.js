import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class MemStore {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

beforeEach(() => {
  globalThis.localStorage = new MemStore();
  globalThis.sessionStorage = new MemStore();
});

const { loadSecrets, setKey, getKey, saveSecrets } = await import('../src/ai/keys.js');
const KEY = 'omni.ai.secrets.v1';

test('keys: a Kaggle token is kept on the device by default', () => {
  assert.equal(loadSecrets().remember, true);
  setKey('kaggle', ' KGAT_token ');
  setKey('kaggleUser', 'ann');
  assert.ok(localStorage.getItem(KEY), 'stored in localStorage');
  assert.equal(sessionStorage.getItem(KEY), null);
  // a new tab: only localStorage survives
  globalThis.sessionStorage = new MemStore();
  assert.equal(getKey('kaggle'), 'KGAT_token');
  assert.equal(getKey('kaggleUser'), 'ann');
});

test('keys: tab-only keys from the old default move onto the device', () => {
  sessionStorage.setItem(KEY, JSON.stringify({ keys: { claude: 'sk-ant-x' }, mcp: {} }));
  assert.equal(loadSecrets().remember, true);
  assert.equal(sessionStorage.getItem(KEY), null);
  setKey('kaggle', 'KGAT_2');
  globalThis.sessionStorage = new MemStore();
  assert.equal(getKey('claude'), 'sk-ant-x');
  assert.equal(getKey('kaggle'), 'KGAT_2');
});

test('keys: turning remember off keeps every key for this tab only, and the choice sticks', () => {
  setKey('kaggle', 'KGAT_3', false);
  assert.equal(localStorage.getItem(KEY), null);
  assert.equal(getKey('kaggle'), 'KGAT_3');
  assert.equal(loadSecrets().remember, false);
  setKey('claude', 'sk-ant-y'); // no explicit choice: the stored one (off) applies
  assert.equal(localStorage.getItem(KEY), null);
  saveSecrets({ ...loadSecrets(), remember: true });
  globalThis.sessionStorage = new MemStore();
  assert.equal(getKey('kaggle'), 'KGAT_3');
});

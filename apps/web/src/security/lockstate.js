/**
 * Is the one-person lock set up, and is the app locked right now? Tiny and synchronous, so the
 * store, the voice and the hands can ask on every save, sentence and frame (O(1)). The vault
 * itself (keys, sealing) lives in the identity pack and loads only when it is used.
 */
const VAULT = 'omni.vault.v1';
let locked = null;
const subs = new Set();

export function vaultSetUp() {
  try {
    return !!localStorage.getItem(VAULT);
  } catch {
    return false;
  }
}

/** Locked: the vault is set up and has not been opened in this visit. */
export function appLocked() {
  if (locked === null) locked = vaultSetUp();
  return locked;
}

export function setAppLocked(v) {
  locked = !!v;
  for (const f of subs) f(locked);
}

export function onLockChange(f) {
  subs.add(f);
  return () => subs.delete(f);
}

export const loadVault = () => import('../packs/omni_identity_pack/lib/vault.js');

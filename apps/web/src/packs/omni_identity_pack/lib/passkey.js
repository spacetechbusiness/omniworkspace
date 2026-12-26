/**
 * Passkeys (WebAuthn): a key pair made and kept by the device's authenticator (Touch ID, Face ID,
 * Windows Hello, Android screen lock, a security key). The private key never leaves it; using it
 * needs the person (user verification). With the PRF extension the authenticator also returns
 * 32 secret bytes for a given salt, which the lock mixes into its root key, so the passphrase
 * alone cannot open the vault.
 *
 * Where WebAuthn or PRF is missing (older browsers, some WebViews) the functions say so and the
 * lock works with the passphrase (+ voice check) only.
 */
import { randomBytes, toB64, fromB64 } from './fractal.js';

export const passkeySupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials?.create;

const prfOf = (cred) => {
  const r = cred.getClientExtensionResults?.()?.prf;
  const first = r?.results?.first;
  return first ? new Uint8Array(first) : null;
};

/**
 * Make a passkey for this app on this device. Returns
 * {credentialId, prfSalt, prf: Uint8Array|null, prfSupported} or {unsupported: true}.
 */
export async function register({ name = 'Omni owner' } = {}) {
  if (!passkeySupported()) return { unsupported: true };
  const prfSalt = randomBytes(32);
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Omni Workspace', id: location.hostname },
      user: { id: randomBytes(16), name, displayName: name },
      challenge: randomBytes(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
      timeout: 60000,
      attestation: 'none',
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  });
  let prf = prfOf(cred);
  const prfSupported = !!cred.getClientExtensionResults?.()?.prf?.enabled || !!prf;
  const credentialId = toB64(new Uint8Array(cred.rawId));
  // some authenticators only return PRF output on a get(), not at creation
  if (prfSupported && !prf) {
    const a = await assert({ credentialId, prfSalt: toB64(prfSalt) });
    prf = a.prf || null;
  }
  return { credentialId, prfSalt: toB64(prfSalt), prf, prfSupported };
}

/** Use the passkey: {ok, prf: Uint8Array|null} or {unsupported: true}. Throws if the person cancels. */
export async function assert({ credentialId, prfSalt }) {
  if (!passkeySupported()) return { unsupported: true };
  const cred = await navigator.credentials.get({
    publicKey: {
      rpId: location.hostname,
      challenge: randomBytes(32),
      allowCredentials: [{ type: 'public-key', id: fromB64(credentialId) }],
      userVerification: 'required',
      timeout: 60000,
      extensions: prfSalt ? { prf: { eval: { first: fromB64(prfSalt) } } } : {},
    },
  });
  return { ok: !!cred, prf: prfOf(cred) };
}

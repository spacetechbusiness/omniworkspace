# One-person security: LifePass, owner-only input and the fractal key tree

Omni Workspace can be set up so that it works for one person only, on their own device. This
document describes the design. It covers what each part protects against, which standard
primitives it uses, and where its limits are.

> Everything here is built from standard, reviewed primitives exposed by the browser's WebCrypto
> API: CSPRNG, PBKDF2-SHA-256, HKDF-SHA-256, AES-256-GCM, SHA-256, ECDSA P-256 and WebAuthn.
> No new cryptography is invented. The "multiomni" part is the structure: a self-similar
> (fractal) tree of keys with a fresh random salt at every node, and the way several factors
> are combined.

Code lives in `apps/web/src/packs/omni_identity_pack/` (the Identity pack):

| File | What it does |
| --- | --- |
| `lib/fractal.js` | CSPRNG, the passphrase-to-root step (PBKDF2), the HKDF tree, AES-GCM seal/open, the random spoken challenge, the omni-ID |
| `lib/vault.js` | The one-person lock: sets it up, locks and unlocks it, seals the workspace, the owner profiles and items |
| `lib/passkey.js` | WebAuthn passkeys with the PRF extension |
| `lib/lifepass.js` | The LifePass identity: ECDSA P-256 keys, signed profile, encrypted QR payload |
| `LifePassApp.jsx`, `LockScreen.jsx`, `AvatarHolo.jsx` | The interface |
| `src/security/owner.js` | Hand and voice profiles for owner-only input |
| `src/input/voiceear.js` | Turns microphone sound into per-sentence voice features |
| `packages/hands-voice/src/biometrics.js` | Handprint, voiceprint, near-field gate (pure functions) |

## 1. Goals

1. **Only the owner drives the app.** Other people's hands in the camera and other voices
   (across the room, the next table, a loudspeaker) are ignored, including in a crowd.
2. **Only the owner opens the data.** On this device the workspace is kept only as ciphertext.
   Opening it needs the owner's secrets. Nothing that could rebuild a key is stored.
3. **A portable identity.** LifePass carries the owner's profile, AR avatar, voice tone and
   public key in one QR code. It is encrypted and signed.
4. **Zero trust in the network.** None of this is sent to any server. The API server, Render
   and GitHub Pages never see a key, a profile or a passphrase.

## 2. Factors

| Factor | What it is | Role | Strength |
| --- | --- | --- | --- |
| Passphrase | Words the owner knows (3–4 words is best) | **Key material.** It becomes the root key through PBKDF2-SHA-256 with 600,000 rounds and a 32-byte random salt | Strong if the passphrase is long. Each guess costs about half a second, on purpose |
| Passkey (WebAuthn) | A key pair held by the device's secure hardware (Touch ID, Face ID, Windows Hello, Android screen lock, a security key) | **Key material** with the PRF extension: 32 secret bytes are mixed into the root through HKDF-Extract. Without PRF it is only a gate | Strong. The private key never leaves the authenticator, and using it needs the person (user verification) |
| Spoken random challenge | Three words drawn by the CSPRNG from a 256-word list, said aloud at unlock | **Liveness gate.** A recording made earlier does not contain today's words | 24 bits of freshness. It defeats replay, not live voice cloning |
| Voice tone | 24 band energies (formant shape, with loudness and tilt removed) plus median pitch | **Gate.** Checked against the sealed voiceprint after the vault opens; a mismatch locks it again | Soft biometric. A good recording or clone can pass |
| Near-field voice | SNR above the room's noise floor, plus high-frequency brightness compared with the owner's close-up voice | **Gate** for commands: far voices are dropped | Physical: a far voice is quieter and duller. A loudspeaker held close passes |
| Owner hand | 19 hand proportions (15 bone lengths and 4 palm lengths, in 3D, divided by palm size), compared pose by pose | **Gate** for gestures: other hands are dropped before the gesture engine sees them | Soft biometric. A similar-sized hand can pass |

**Rule: biometrics are gates, never keys.** They are fuzzy, so they cannot be turned into a
stable key without fuzzy extractors, and those are not used here. The keys come only from the
passphrase and the passkey.

## 3. The fractal key tree

```
                    passphrase (NFKC, lower case, single spaces)
                                │  PBKDF2-SHA-256, 600 000 rounds, 32-byte random salt
                                ▼
   passkey PRF (32 B) ──► HKDF-Extract ──► ROOT (32 bytes, memory only)
                                │
        ┌──────────────┬────────┴───────┬───────────────┐
        ▼              ▼                ▼               ▼
      vault         lifepass          sign          challenge        node(parent, path) =
   ┌────┼──────┬──────────┐                                            HKDF-SHA-256(
   ▼    ▼      ▼          ▼                                              ikm  = parent,
 check workspace owner  items/<id> …                                    salt = 16 fresh random bytes,
                                                                        info = "omni/<path>")
```

- **Self-similar (fractal).** Every level uses the same step, `node = HKDF(parent, salt_node,
  "omni/" + path)`. That step can repeat to any depth, for example one leaf per sealed record.
  A leaf at depth *d* costs *d* HKDF calls.
- **Random at every node.** Each node gets its own 16-byte salt from the operating system's
  CSPRNG (`crypto.getRandomValues`) when it is first used. The salt is stored next to the
  ciphertext. Because of these salts, leaves are independent: knowing one leaf key tells you
  nothing about its siblings or its parent.
- **Domain separation.** The `info` string carries the path. A key made for `vault/workspace`
  can never equal one made for `vault/owner`, even with the same salt.
- **Additional data binds the context.** AES-GCM is given an AAD (`workspace`, `owner`,
  `item:<id>`, `check`, `lifepass`). A ciphertext moved to another slot fails to open.

## 4. What is sealed and how

All sealing is AES-256-GCM with a fresh random 12-byte IV for every seal. The authentication
tag makes any change to the ciphertext, or the wrong key, fail loudly.

| Data | Key (leaf) | Stored at |
| --- | --- | --- |
| A fixed check string (proves the key at unlock) | `vault/check` | `omni.vault.v1` → `check` |
| The whole workspace (windows, meetings, tasks, datasets as rules) | `vault/workspace` | `omni.workspace.sealed.v1`. The plain `omni.workspace.v1` is removed |
| The owner's hand and voice profiles | `vault/owner` | `omni.vault.v1` → `owner` |
| Small secrets (for example the LifePass private key) | `vault/items/<id>` | `omni.vault.v1` → `items` |

`omni.vault.v1` holds only public parameters and ciphertext:
`{v, kdf: {name, iterations}, salt, nodes: {path: salt}, check, passkey: {credentialId,
prfSalt, prf: bool}, voiceGate, items, owner}`.
It never holds the passphrase, the root, any node key or the PRF output.

**Unlocking.** The passphrase (and PRF bytes) rebuild the root. The vault node and check leaf
are derived again, and the check string is opened. A wrong passphrase fails the GCM tag, and
nothing else is revealed. Wrong tries wait 1, 2, 4 … up to 60 seconds, and the wait is kept
across reloads. When the voice check is on, the spoken sample is compared with the voiceprint
only after the vault opens. If they do not match, the vault is locked again at once.

**Locking.** The root and vault node bytes are overwritten with zeros and dropped. Only the
ciphertext remains.

## 5. LifePass

```
profile = { v, name, omniId, created,
            avatar: { w, h, gray, depth },      24 × 24 grey + depth (the photo is not kept)
            voice:  { bands[24], f0 },          voice tone
            hand:   { v[19] },                  hand proportions
            publicKey: ECDSA P-256 JWK }
sig     = ECDSA-SHA-256( canonical JSON of profile )       (keys sorted, so the bytes are stable)
omniId  = base32( SHA-256( canonical public JWK ) )[0..20]  grouped XXXX-XXXX-XXXX-XXXX-XXXX

payload = "LP1." + base64url( salt(16) ‖ iv(12) ‖ AES-256-GCM_k( flag ‖ deflate-raw(JSON) ) )
k       = PBKDF2-SHA-256( passphrase, salt, 200 000 )
link    = <app>/#lp=<payload>
```

- **The whole profile is encrypted.** Without the passphrase the QR code reads as random bytes,
  including the name.
- **Signed.** A changed profile fails the signature. A profile signed by a different key fails
  the omni-ID check, because the ID is the hash of the public key.
- **Fits one QR code.** If the link is longer than the QR capacity (2,900 characters), the
  avatar is halved until it fits.
- **The private key** is never in the QR code. It is stored only encrypted: with the LifePass
  passphrase (PBKDF2 + AES-GCM) in `omni.lifepass.v1`, and in the vault when the lock is on.
- **The `#…` part of a link is never sent to any server**, not even the one hosting the app.

## 6. Owner-only input

**Hands** (`OwnerHandGate`):
- At enrolment, about 30 frames are taken across several poses. The gate keeps a mean per pose,
  because a curled finger looks shorter to a camera.
- Each tracked hand keeps a smoothed (EMA) distance to the owner's profile for its current pose.
- A hand is accepted only below a threshold: three times the owner's own tracking wobble, and at
  least 2.5%.
- Unmatched hands are removed from the frame list before the gesture engine runs, so in a crowd
  only the owner's hand moves the cursor.

**Voice** (`voiceear.js`, `NearFieldGate`, `matchVoice`):
- While owner-only is on, the microphone is opened next to speech recognition, with automatic
  gain off so loudness stays honest.
- Each sentence is reduced to running sums: band shape, pitch, and how far above the noise floor
  it was.
- A sentence runs only if it was near the microphone (most voiced frames at least 14 dB above
  the floor, and not duller than the owner's close-up voice) and its timbre and pitch match
  (cosine ≥ 0.86, within 4 semitones).
- Everything else is dropped and logged as ignored. No audio is recorded or kept.

## 7. Threat model

| Threat | Covered? | How |
| --- | --- | --- |
| Someone else at the keyboard or in front of the camera while the app is open | Partly | Owner-only input ignores their hands and far voices. The keyboard still works (it is the accessibility path), so **lock the app** before walking away |
| Stolen or borrowed device, app closed | **Yes** | The workspace is only ciphertext. Opening it needs the passphrase, plus the passkey when PRF is on. Guessing is slowed by PBKDF2 (600,000 rounds) and by backoff |
| Copy of the browser storage taken offline | **Yes**, as strong as the passphrase | An offline attacker can try passphrases at PBKDF2 speed. Backoff does not apply offline. A passkey with PRF makes this infeasible without the authenticator. Use 3–4 random words |
| Shoulder surfing of the passphrase | Partly | With a passkey + PRF, the passphrase alone is not enough |
| Replaying a recording of the owner's voice | **Yes**, for old recordings | The random three-word challenge changes every time |
| Live voice clone or deepfake | **No** | Voice is a gate only; the keys do not depend on it |
| Lookalike hand | **No** | The hand gate is a convenience filter, not authentication |
| A colleague talking nearby or a video playing | **Yes** (commands) | The near-field gate and the voiceprint drop them |
| Server compromise (API, hosting) | **Yes** | Nothing sensitive is ever sent. Share links carry no keys, profiles or identity |
| Malicious browser extension, XSS, a compromised device or OS | **No** (out of scope) | Code running in the page sees what the page sees while it is unlocked. Keep the device and browser trustworthy |
| Forgotten passphrase | **No recovery, by design** | No one else holds a key. Export the workspace (`export workspace`) while it is open if you want a backup |

## 8. Complexity

| Operation | Time | Space |
| --- | --- | --- |
| Root from passphrase | Fixed cost of 600,000 PBKDF2 rounds (about 0.3–1 s, on purpose) | O(1) |
| Leaf key at depth *d* | O(d) HKDF calls (microseconds each) | O(d) salts |
| Seal / open *n* bytes | O(n) AES-GCM | O(n) |
| LifePass encode / decode | One PBKDF2 (200,000 rounds) + O(n) deflate and AES-GCM | O(n), and n ≤ the QR capacity |
| Hand gate per frame | O(h·21) for h hands | O(19) per profile pose |
| Voice frame | O(F) bands (F = 1024 bins); pitch O(N·L) on a 4× downsampled buffer (512 × ~150) | O(24) running sums per sentence |
| Random challenge | O(n) bytes from the CSPRNG; one byte → one of 256 words, so no modulo bias | O(1) |

## 9. How to test

- Unit tests: `cd apps/web && node --test test/fractal-vault.test.js test/lifepass.test.js`.
  They check:
  - the tree is deterministic for given salts;
  - every different salt, path, passphrase or PRF gives a different key;
  - seal/open round-trips, and a wrong key, a wrong context or one flipped bit fails;
  - the challenge words are unbiased;
  - the omni-ID is stable;
  - the vault stores nothing readable;
  - the passphrase alone cannot open a PRF vault;
  - LifePass round-trips, and wrong passphrases and forged profiles are caught;
  - the payload fits a QR code, with and without CompressionStream.
- Biometric gates: `cd packages/hands-voice && npm test` (`biometrics` tests with synthetic
  hands and synthetic voices at several distances).
- In the browser, test hooks avoid real hardware:
  - `?fakevoice` feeds synthetic speakers (`owner`, `other`, `far`) to the ear;
  - `?fakehands` offers a synthetic hand for enrolment;
  - Chromium's virtual authenticator (CDP `WebAuthn.addVirtualAuthenticator`) stands in for a
    passkey.

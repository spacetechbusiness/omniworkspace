/**
 * omni_identity_pack: LifePass, your digital identity (name, AR avatar from your photo, voice
 * tone, signing key) as an encrypted QR code, and the one-person lock: passkey + spoken
 * passphrase + voice-tone match open the workspace. See docs/securityfeature.md.
 */
export default {
  id: 'identity',
  name: 'omni_identity_pack',
  label: 'Identity pack',
  icon: '⛨',
  aliases: ['lifepass', 'life pass', 'security', 'one person', 'zero trust'],
  blurb: 'LifePass: your digital identity with an encrypted QR code, and the one-person lock (passkey + your spoken passphrase + your voice tone).',
  apps: {
    lifepass: { label: 'LifePass', icon: '⛨', group: 'help', load: () => import('./LifePassApp.jsx').then((m) => m.LifePassApp) },
  },
  intents: ['lifepass', 'lockapp'],
};

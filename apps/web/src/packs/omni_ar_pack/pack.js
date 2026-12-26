/** omni_ar_pack: photo -> closed 3D element (depth as rules), AR placement, .glb export, the holo companion. */
export default {
  id: 'ar',
  name: 'omni_ar_pack',
  label: 'AR pack',
  icon: '◈',
  blurb: 'AR studio: a photo becomes a 3D element to turn by hand, place in your room or export as .glb. The holo companion: your AR element moves on the board by itself or by hand and answers in a voice tuned to yours.',
  apps: {
    ar3d: { label: 'AR studio', icon: '◈', group: 'create', load: () => import('./ARApp.jsx').then((m) => m.ARApp) },
  },
  intents: ['ar3dmode', 'ar3dexport', 'companion'],
};

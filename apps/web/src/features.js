/**
 * Editions, chosen at build time with VITE_EDITION:
 *
 *   server  Netlify (or GitHub Pages) front end + Render REST API: everything, plus cloud
 *           save/share, server-side encoding, and the AI / MCP relay.
 *   client  Static only (Netlify, GitHub Pages): everything runs in the browser; files and
 *           .omniws exports instead of the cloud; AI calls go straight to the provider.
 *   lite    The essentials: office apps, planner, whiteboard, notes, camera hands, the AR
 *           digital twin, voice + keyboard + snap. No AI, no data engine windows; lattice boxes
 *           still lock/unlock. (The twin runs command-style tasks without AI.)
 */
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};
export const EDITION = ['server', 'client', 'lite'].includes(env.VITE_EDITION) ? env.VITE_EDITION : 'server';

const ALL_APPS = ['doc', 'sheet', 'slides', 'calendar', 'tasks', 'note', 'whiteboard', 'sticky', 'lattice', 'chart', 'analysis', 'import', 'ai', 'aistudio', 'voicemode', 'signtalk', 'liveview', 'twin', 'ar3d', 'templates', 'kaggle', 'assistant', 'vlattice'];
const LITE_APPS = ['doc', 'sheet', 'calendar', 'tasks', 'note', 'whiteboard', 'sticky', 'lattice', 'twin', 'ar3d', 'templates', 'assistant'];
export const THEMES = ['universe', 'galaxy', 'multiverse', 'omniverse', 'nebula', 'aurora', 'blackhole', 'pulsar', 'deepfield', 'solar', 'cosmicweb', 'comet', 'light'];

export const EDITIONS = {
  server: { label: 'Server', apps: ALL_APPS, hands: true, ai: true, mcp: true, data: true, cloud: true, relay: true, themes: THEMES },
  client: { label: 'Client', apps: ALL_APPS, hands: true, ai: true, mcp: true, data: true, cloud: false, relay: false, themes: THEMES },
  lite: { label: 'Lite', apps: LITE_APPS, hands: true, ai: false, mcp: false, data: false, cloud: false, relay: false, themes: ['universe', 'nebula', 'aurora', 'light'] },
};

export const FEATURES = EDITIONS[EDITION];
export const hasApp = (kind, ed = FEATURES) => ed.apps.includes(kind);

/** Which edition first offers an app or capability (for the locked lattice tiles). */
export function unlockedIn(kindOrFeature) {
  for (const k of ['lite', 'client', 'server']) {
    const e = EDITIONS[k];
    if (e.apps.includes(kindOrFeature) || e[kindOrFeature] === true) return e.label;
  }
  return null;
}

/** Intents that need a capability the edition lacks -> message. */
export function gate(intent, ed = FEATURES) {
  const need = {
    ask: 'ai', aidiagram: 'ai', demo: 'data', virtual: 'data', stat: 'data', describe: 'data', histogram: 'data', trend: 'data', chart: 'data', forecast: 'data', correlate: 'data', groupby: 'data', find: 'data', compress: 'data',
    hands: 'hands', save: 'cloud', share: 'cloud',
  }[intent.intent];
  if (intent.intent === 'kaggle' && !hasApp('kaggle', ed)) return `Kaggle is locked in the ${ed.label} edition (unlocked in ${unlockedIn('kaggle')}).`;
  if (['template', 'aidiagram'].includes(intent.intent) && !hasApp('templates', ed)) return 'Templates are not in this edition.';
  if (intent.intent === 'open' && !hasApp(intent.kind, ed)) return `${intent.kind} is locked in the ${ed.label} edition (unlocked in ${unlockedIn(intent.kind)}).`;
  if (intent.intent === 'theme' && !ed.themes.includes(intent.theme)) return `The ${intent.theme} theme is locked in the ${ed.label} edition.`;
  if (need && !ed[need]) {
    if (need === 'cloud') return null; // save/share fall back to local + .omniws
    return `"${intent.text || intent.intent}" needs ${need === 'ai' ? 'AI' : need === 'data' ? 'the data engine' : 'camera hands'}, locked in the ${ed.label} edition (unlocked in ${unlockedIn(need)}).`;
  }
  return null;
}

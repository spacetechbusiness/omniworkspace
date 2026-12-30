/**
 * Board state: windows, camera, datasets (metadata), settings, log, toasts. One reducer, one
 * context. Layout changes keep an undo history. The board is saved to localStorage as rules.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { arrange } from '@omni/multiomni';
import { hydrateDatasets, serializeDatasets } from './datasets.js';
import { APP_META, packsFor, packsFromQuery, OPTIONAL_PACKS } from '../packs/index.js';
import { upsertSorted } from '../lib/sorted.js';
import { DEFAULT_PAGES, DEFAULT_SCREENS, screenReducer, savedScreens, allWindows, cleanScreens, whereAmI } from './screens.js';
export { allWindows, whereAmI };

const KEY = 'omni.workspace.v1';
/** The AIs the app can use: Omnistack (your Kaggle model) and four bring-your-own-key providers. */
export const AI_PROVIDERS = ['omnistack', 'claude', 'openai', 'gemini', 'grok'];
const SIZES = {
  sheet: [760, 460],
  chart: [640, 380],
  analysis: [620, 560],
  doc: [680, 620],
  slides: [760, 520],
  calendar: [820, 600],
  tasks: [440, 520],
  whiteboard: [760, 520],
  sticky: [260, 240],
  lattice: [340, 300],
  ai: [520, 620],
  aistudio: [720, 600],
  voicemode: [520, 640],
  signtalk: [520, 640],
  liveview: [560, 640],
  twin: [640, 620],
  ar3d: [720, 600],
  templates: [820, 600],
  kaggle: [860, 640],
  note: [480, 400],
  import: [560, 520],
  assistant: [480, 560],
  vlattice: [860, 620],
};
const TITLES = { sheet: 'Sheets', chart: 'Chart', analysis: 'Analysis', doc: 'Docs', slides: 'Slides', calendar: 'Calendar', tasks: 'Tasks', whiteboard: 'Whiteboard', sticky: 'Sticky note', note: 'Notepad', import: 'Import data', assistant: 'Assistant', lattice: 'Lattice box', ai: 'AI', aistudio: 'AI Studio', voicemode: 'Voice mode', signtalk: 'Sign talk', liveview: 'Live view', twin: 'Digital twin', ar3d: 'AR studio', templates: 'Templates', kaggle: 'Kaggle', vlattice: 'Virtual lattice' };
export { APP_META };

let wid = 0;
const newWid = () => `w${Date.now().toString(36)}${(wid++).toString(36)}`;

export const initialState = {
  pages: DEFAULT_PAGES,
  screens: DEFAULT_SCREENS,
  screenId: 's1',
  windows: [],
  camera: { x: 0, y: 0, zoom: 1 },
  focusId: null,
  nextZ: 1,
  datasets: {},
  settings: { theme: 'universe', hands: false, voice: false, ship: 'in', apiUrl: '', handMode: 'select', handSens: 'medium', layout: 'board', stackCat: 'all', launched: false, dock: false, dockSide: 'left', dockGroups: {}, packs: {}, ai: { provider: 'omnistack', models: { omnistack: 'auto', claude: 'claude-opus-5-5', openai: 'latest', gemini: 'latest', grok: 'latest' }, effort: 'medium', relay: false } },
  aiComponents: [],
  mcpServers: [],
  meetings: [],
  tasks: [],
  twin: { name: 'My twin', mode: 'approve', workWhilePresent: false, speak: true, jobs: [] },
  fullscreenId: null,
  log: [],
  toasts: [],
  history: [],
  future: [],
  cloud: null,
  viewport: { w: 1280, h: 800 },
  animating: false,
};

function snapshot(s) {
  return { windows: s.windows, camera: s.camera };
}

function withHistory(s, next) {
  return { ...next, history: [...s.history.slice(-40), snapshot(s)], future: [] };
}

/** World coordinates of the viewport centre. */
export function viewCenter(s) {
  const { camera: c, viewport: v } = s;
  return { x: (v.w / 2 - c.x) / c.zoom, y: (v.h / 2 - c.y) / c.zoom };
}

function placeNew(s, w, h) {
  const c = viewCenter(s);
  const k = s.windows.length % 8;
  return { x: Math.round(c.x - w / 2 + k * 28), y: Math.round(c.y - h / 2 + k * 28) };
}

export function reducer(s, a) {
  const sc = screenReducer(s, a);
  if (sc) return sc;
  switch (a.type) {
    case 'hydrate': {
      const next = { ...s, ...a.state, toasts: [], history: [], future: [] };
      if (a.state.meetings) next.meetings = [...a.state.meetings].sort((p, q) => p.start - q.start); // kept sorted (upsertSorted)
      return { ...next, settings: { ...next.settings, packs: { ...next.settings.packs, ...packsFor(allWindows(next)) } } };
    }
    case 'importws': {
      const { settingsPatch = {}, edition, exportedAt, ...rest } = a.ws;
      if (rest.meetings) rest.meetings = [...rest.meetings].sort((p, q) => p.start - q.start);
      const sp = cleanScreens(rest);
      return { ...s, ...rest, ...sp, settings: { ...s.settings, ...settingsPatch, packs: { ...s.settings.packs, ...packsFor(rest.windows || s.windows) }, ai: { ...s.settings.ai, ...(settingsPatch.ai || {}) } }, focusId: null, fullscreenId: null, history: [], future: [], animating: true };
    }
    case 'aiComponent':
      return { ...s, aiComponents: s.aiComponents.some((c) => c.id === a.component.id) ? s.aiComponents.map((c) => (c.id === a.component.id ? { ...c, ...a.component } : c)) : [...s.aiComponents, a.component] };
    case 'removeAiComponent':
      return { ...s, aiComponents: s.aiComponents.filter((c) => c.id !== a.id) };
    case 'mcpServer':
      return { ...s, mcpServers: s.mcpServers.some((m) => m.id === a.server.id) ? s.mcpServers.map((m) => (m.id === a.server.id ? { ...m, ...a.server } : m)) : [...s.mcpServers, a.server] };
    case 'removeMcpServer':
      return { ...s, mcpServers: s.mcpServers.filter((m) => m.id !== a.id) };
    case 'lock': {
      // fold member windows into the lattice box (hidden, read-only until unlocked)
      const box = s.windows.find((w) => w.id === a.id);
      if (!box) return s;
      // O(n + m) with id sets (was O(n·m) with some/includes per window)
      const ids = new Set(s.windows.map((w) => w.id));
      const members = (a.members || box.props.members || []).filter((id) => id !== a.id && ids.has(id));
      const inBox = new Set(members);
      return withHistory(s, {
        ...s,
        focusId: a.id,
        windows: s.windows.map((w) => (w.id === a.id ? { ...w, props: { ...w.props, locked: true, members, lockedAt: Date.now(), pass: a.pass ?? w.props.pass ?? null } } : inBox.has(w.id) ? { ...w, boxed: a.id } : w)),
      });
    }
    case 'unlock': {
      // unfold members on an AP lattice under the box: x = x0 + (i mod c)·(w+g), y = y0 + floor(i / c)·(h+g)
      const box = s.windows.find((w) => w.id === a.id);
      if (!box) return s;
      const members = s.windows.filter((w) => w.boxed === a.id);
      const cols = Math.max(1, Math.ceil(Math.sqrt(members.length)));
      const cw = Math.max(260, ...members.map((m) => m.w));
      const ch = Math.max(180, ...members.map((m) => m.h));
      const g = 48;
      const x0 = box.x + box.w / 2 - (cols * (cw + g) - g) / 2;
      const y0 = box.y + box.h + g;
      const pos = new Map(members.map((m, i) => [m.id, { x: Math.round(x0 + (i % cols) * (cw + g)), y: Math.round(y0 + Math.floor(i / cols) * (ch + g)) }]));
      // a narrow screen (a phone) cannot show the whole lattice at the current zoom: frame the box
      // and its unfolded windows so none lands off screen (zoom stays readable, never above now)
      let camera = s.camera;
      const vp = s.viewport;
      if (members.length && vp?.w && vp?.h) {
        const rects = [box, ...members.map((m) => ({ ...m, ...pos.get(m.id) }))];
        const bx0 = Math.min(...rects.map((r) => r.x)), by0 = Math.min(...rects.map((r) => r.y));
        const bx1 = Math.max(...rects.map((r) => r.x + r.w)), by1 = Math.max(...rects.map((r) => r.y + r.h));
        const z = s.camera.zoom;
        const sx0 = bx0 * z + s.camera.x, sy0 = by0 * z + s.camera.y, sx1 = bx1 * z + s.camera.x, sy1 = by1 * z + s.camera.y;
        if (sx0 < 0 || sy0 < 0 || sx1 > vp.w || sy1 > vp.h) {
          const pad = vp.w < 720 ? 16 : 80;
          const zoom = Math.max(0.32, Math.min(z, (vp.w - pad * 2) / (bx1 - bx0), (vp.h - pad * 2 - 60) / (by1 - by0)));
          camera = { zoom, x: vp.w / 2 - ((bx0 + bx1) / 2) * zoom, y: vp.h / 2 + 20 - ((by0 + by1) / 2) * zoom };
        }
      }
      return withHistory(s, {
        ...s,
        animating: true,
        camera,
        windows: s.windows.map((w) => (w.id === a.id ? { ...w, props: { ...w.props, locked: false } } : pos.has(w.id) ? { ...w, ...pos.get(w.id), boxed: null, min: false } : w)),
      });
    }
    case 'viewport':
      return { ...s, viewport: a.viewport };
    case 'open': {
      // phones and tablets: never open wider or taller than the screen (in world units)
      const z = s.camera.zoom || 1;
      const [w0, h0] = a.size || SIZES[a.kind] || [520, 380];
      const w = Math.round(Math.min(w0, Math.max(260, (s.viewport.w - 24) / z)));
      const h = Math.round(Math.min(h0, Math.max(180, (s.viewport.h - 140) / z)));
      const pos = a.pos || placeNew(s, w, h);
      const win = { id: a.id || newWid(), kind: a.kind, title: a.title || TITLES[a.kind] || a.kind, x: pos.x, y: pos.y, w, h, z: s.nextZ, props: a.props || {}, min: false };
      const need = packsFor([win]);
      const settings = Object.keys(need).some((k) => !s.settings.packs?.[k]) ? { ...s.settings, packs: { ...s.settings.packs, ...need } } : s.settings;
      return withHistory(s, { ...s, settings, windows: [...s.windows, win], focusId: win.id, nextZ: s.nextZ + 1 });
    }
    case 'close':
      return withHistory(s, { ...s, windows: s.windows.filter((w) => w.id !== a.id), focusId: s.focusId === a.id ? null : s.focusId, fullscreenId: s.fullscreenId === a.id ? null : s.fullscreenId });
    case 'minimize': {
      const ids = new Set(a.all ? s.windows.map((w) => w.id) : [a.id || s.focusId]); // O(1) lookups
      return withHistory(s, { ...s, windows: s.windows.map((w) => (ids.has(w.id) ? { ...w, min: true } : w)), focusId: ids.has(s.focusId) ? null : s.focusId, fullscreenId: ids.has(s.fullscreenId) ? null : s.fullscreenId });
    }
    case 'restore': {
      if (a.all) return withHistory(s, { ...s, windows: s.windows.map((w) => ({ ...w, min: false })) });
      const id = a.id || [...s.windows].filter((w) => w.min).sort((p, q) => q.z - p.z)[0]?.id;
      if (!id) return s;
      return withHistory(s, { ...s, focusId: id, nextZ: s.nextZ + 1, windows: s.windows.map((w) => (w.id === id ? { ...w, min: false, z: s.nextZ } : w)) });
    }
    case 'fullscreen': {
      const id = a.on === false ? null : a.id || s.focusId;
      if (id && !s.windows.some((w) => w.id === id)) return s;
      return { ...s, fullscreenId: id, focusId: id || s.focusId, windows: id ? s.windows.map((w) => (w.id === id ? { ...w, min: false } : w)) : s.windows };
    }
    case 'twin':
      return { ...s, twin: { ...s.twin, ...a.twin } };
    case 'twinJob': {
      const j = { ...a.job, updated: Date.now() };
      const jobs = s.twin.jobs.some((x) => x.id === j.id) ? s.twin.jobs.map((x) => (x.id === j.id ? { ...x, ...j, log: a.log ? [...(x.log || []), ...a.log].slice(-40) : x.log } : x)) : [...s.twin.jobs, j];
      return { ...s, twin: { ...s.twin, jobs } };
    }
    case 'twinClear':
      return { ...s, twin: { ...s.twin, jobs: s.twin.jobs.filter((j) => !['done', 'declined', 'failed'].includes(j.status)) } };
    case 'meeting':
      return { ...s, meetings: upsertSorted(s.meetings, a.meeting) };
    case 'unmeeting':
      return { ...s, meetings: s.meetings.filter((m) => m.id !== a.id) };
    case 'task':
      return { ...s, tasks: s.tasks.some((t) => t.id === a.task.id) ? s.tasks.map((t) => (t.id === a.task.id ? { ...t, ...a.task } : t)) : [...s.tasks, a.task] };
    case 'untask':
      return { ...s, tasks: s.tasks.filter((t) => (a.done ? !t.done : t.id !== a.id)) };
    case 'focus':
      if (s.focusId === a.id && s.windows.find((w) => w.id === a.id)?.z === s.nextZ - 1) return s;
      return { ...s, focusId: a.id, nextZ: s.nextZ + 1, windows: s.windows.map((w) => (w.id === a.id ? { ...w, z: s.nextZ } : w)) };
    // live drags remember the layout they started from (dragBase); 'commit' puts that one on the undo stack
    case 'move':
      return { ...s, dragBase: a.live ? s.dragBase || snapshot(s) : s.dragBase, windows: s.windows.map((w) => (w.id === a.id ? { ...w, x: a.x, y: a.y } : w)) };
    case 'resize':
      return { ...s, dragBase: a.live ? s.dragBase || snapshot(s) : s.dragBase, windows: s.windows.map((w) => (w.id === a.id ? { ...w, w: Math.max(260, a.w), h: Math.max(180, a.h) } : w)) };
    case 'commit': {
      // after a drag ends: the pre-drag layout goes on the undo stack (a click without movement records nothing)
      if (!s.dragBase) return s;
      return { ...s, dragBase: null, history: [...s.history.slice(-40), s.dragBase], future: [] };
    }
    case 'props':
      return { ...s, windows: s.windows.map((w) => (w.id === a.id ? { ...w, props: { ...w.props, ...a.props }, title: a.title ?? w.title } : w)) };
    case 'camera':
      return { ...s, camera: { ...s.camera, ...a.camera } };
    case 'zoomAt': {
      const c = s.camera;
      const zoom = Math.min(3, Math.max(0.12, c.zoom * a.factor));
      const k = zoom / c.zoom;
      return { ...s, camera: { zoom, x: a.sx - (a.sx - c.x) * k, y: a.sy - (a.sy - c.y) * k } };
    }
    case 'fit': {
      if (!s.windows.length) return { ...s, camera: { x: s.viewport.w / 2, y: s.viewport.h / 2, zoom: 1 } };
      const x0 = Math.min(...s.windows.map((w) => w.x));
      const y0 = Math.min(...s.windows.map((w) => w.y));
      const x1 = Math.max(...s.windows.map((w) => w.x + w.w));
      const y1 = Math.max(...s.windows.map((w) => w.y + w.h));
      // a narrow phone cannot spare 80 px a side: that alone would push two windows into tiles
      const pad = s.viewport.w < 720 ? 16 : 80;
      const zoom = Math.min(1.2, Math.max(0.12, Math.min((s.viewport.w - pad * 2) / (x1 - x0), (s.viewport.h - pad * 2 - 60) / (y1 - y0))));
      // `prefer`: if the overview would be too small to read (a phone, many windows), show that
      // window at a readable size instead of everything as tiles
      const pref = a.prefer && zoom < 0.3 && s.windows.find((w) => w.id === a.prefer);
      if (pref) {
        const z = Math.min(1, (s.viewport.w - 24) / pref.w, (s.viewport.h - 140) / pref.h);
        return { ...s, animating: true, focusId: pref.id, camera: { zoom: z, x: s.viewport.w / 2 - (pref.x + pref.w / 2) * z, y: s.viewport.h / 2 + 20 - (pref.y + pref.h / 2) * z } };
      }
      return { ...s, animating: true, camera: { zoom, x: s.viewport.w / 2 - ((x0 + x1) / 2) * zoom, y: s.viewport.h / 2 + 20 - ((y0 + y1) / 2) * zoom } };
    }
    case 'arrange': {
      const list = [...s.windows].sort((p, q) => p.z - q.z);
      const view = { w: s.viewport.w / s.camera.zoom, h: s.viewport.h / s.camera.zoom };
      const pos = arrange(list.length, a.mode, view);
      const c = viewCenter(s);
      const byId = new Map(list.map((w, i) => [w.id, pos[i]]));
      const windows = s.windows.map((w) => {
        const p = byId.get(w.id);
        return { ...w, x: Math.round(c.x + p.x), y: Math.round(c.y + p.y), w: Math.round(p.w), h: Math.round(p.h) };
      });
      return withHistory(s, { ...s, windows, animating: true });
    }
    case 'maximize': {
      const id = a.id || s.focusId;
      const z = s.camera.zoom;
      const cur = s.windows.find((w) => w.id === id);
      if (!cur) return s;
      if (cur.restore) return withHistory(s, { ...s, animating: true, windows: s.windows.map((w) => (w.id === id ? { ...w, ...w.restore, restore: null } : w)) });
      return withHistory(s, {
        ...s,
        animating: true,
        windows: s.windows.map((w) => (w.id === id ? { ...w, min: false, restore: { x: w.x, y: w.y, w: w.w, h: w.h }, x: Math.round((24 - s.camera.x) / z), y: Math.round((76 - s.camera.y) / z), w: Math.round((s.viewport.w - 48) / z), h: Math.round((s.viewport.h - 150) / z) } : w)),
      });
    }
    case 'animDone':
      return { ...s, animating: false };
    case 'undo': {
      if (!s.history.length) return s;
      const prev = s.history[s.history.length - 1];
      return { ...s, ...prev, animating: true, history: s.history.slice(0, -1), future: [snapshot(s), ...s.future] };
    }
    case 'redo': {
      if (!s.future.length) return s;
      const [next, ...rest] = s.future;
      return { ...s, ...next, animating: true, future: rest, history: [...s.history, snapshot(s)] };
    }
    case 'dataset':
      return { ...s, datasets: { ...s.datasets, [a.meta.id]: a.meta } };
    case 'removeDataset': {
      const { [a.id]: _, ...rest } = s.datasets;
      return { ...s, datasets: rest };
    }
    case 'settings':
      return { ...s, settings: { ...s.settings, ...a.settings } };
    case 'log':
      return { ...s, log: [{ id: newWid(), t: Date.now(), ...a.entry }, ...s.log].slice(0, 200) };
    case 'toast':
      return { ...s, toasts: [...s.toasts.slice(-3), { id: newWid(), kind: a.kind || 'info', text: a.text }] };
    case 'closeAll':
      return withHistory(s, { ...s, windows: s.windows.filter((w) => w.id === a.keep || w.boxed), focusId: a.keep || null, fullscreenId: null });
    case 'reset':
      return { ...s, pages: DEFAULT_PAGES, screens: DEFAULT_SCREENS, screenId: 's1', windows: [], datasets: {}, meetings: [], tasks: [], twin: { ...initialState.twin }, camera: initialState.camera, focusId: null, fullscreenId: null, log: [], toasts: [], history: [], future: [], nextZ: 1, settings: { ...s.settings, layout: 'board', stackCat: 'all', dock: false } };
    case 'clearToasts':
      return { ...s, toasts: [] };
    case 'clearLog':
      return { ...s, log: [] };
    case 'dismiss':
      return { ...s, toasts: s.toasts.filter((t) => t.id !== a.id) };
    case 'cloud':
      return { ...s, cloud: a.cloud };
    default:
      return s;
  }
}

const Ctx = createContext(null);

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return restoreSaved(JSON.parse(raw));
  } catch (e) {
    console.warn('could not load workspace', e);
    return null;
  }
}

/** A saved workspace (local storage or the opened vault) -> state, with settings checked. */
export function restoreSaved(saved) {
  {
    const metas = hydrateDatasets(saved.datasets || {});
    const datasets = Object.fromEntries(metas.map((m) => [m.id, m]));
    // camera (hands) and microphone (always listening) are remembered choices
    const st = { ...initialState.settings, ...(saved.settings || {}), hands: saved.settings?.hands === true, voice: saved.settings?.voice === true, launched: false, dock: false };
    delete st.snap; // finger snaps were removed: drop the old setting
    if (!['low', 'medium', 'high'].includes(st.handSens)) st.handSens = 'medium';
    if (!['board', 'stack'].includes(st.layout)) st.layout = 'board';
    if (!['left', 'right', 'top', 'bottom'].includes(st.dockSide)) st.dockSide = 'left';
    if (!st.dockGroups || typeof st.dockGroups !== 'object') st.dockGroups = {};
    if (!['all', 'office', 'create', 'data', 'ai', 'help'].includes(st.stackCat)) st.stackCat = 'all';
    if (st.theme === 'dark') st.theme = 'universe';
    st.packs = Object.fromEntries(Object.entries(st.packs && typeof st.packs === 'object' ? st.packs : {}).filter(([k, v]) => OPTIONAL_PACKS.includes(k) && v === true));
    const sp = cleanScreens(saved);
    Object.assign(st.packs, packsFor([...(saved.windows || []), ...sp.screens.flatMap((sc) => sc.windows || [])]));
    delete st.voiceAction; // voice to action was removed
    const ai = { ...initialState.settings.ai, ...(saved.settings?.ai || {}) };
    st.ai = { ...ai, provider: AI_PROVIDERS.includes(ai.provider) ? ai.provider : 'omnistack', models: { ...initialState.settings.ai.models, ...(ai.models || {}) } };
    return { ...sp, windows: saved.windows || [], camera: saved.camera || initialState.camera, settings: st, datasets, meetings: [...(saved.meetings || [])].sort((p, q) => p.start - q.start), tasks: saved.tasks || [], twin: { ...initialState.twin, ...(saved.twin || {}), jobs: (saved.twin?.jobs || []).map((j) => (j.status === 'working' ? { ...j, status: 'queued' } : j)) }, aiComponents: saved.aiComponents || [], mcpServers: saved.mcpServers || [], cloud: saved.cloud || null, nextZ: (saved.windows || []).reduce((z, w) => Math.max(z, w.z + 1), 1) };
  }
}

/** What local storage (or the vault) keeps: the rules document plus settings and the cloud link. */
export const savedText = (state) => JSON.stringify({ ...workspaceDoc(state), settings: state.settings, cloud: state.cloud });

/** The whole workspace as a rules-only document (what local storage and the API keep). */
export function workspaceDoc(s) {
  return {
    v: 1,
    title: 'Omni Workspace',
    pages: s.pages,
    screens: savedScreens(s),
    screenId: s.screenId,
    windows: s.windows,
    camera: s.camera,
    settings: { theme: s.settings.theme, apiUrl: s.settings.apiUrl },
    aiComponents: s.aiComponents,
    mcpServers: s.mcpServers.filter((m) => !m.once).map(({ id, name, url, enabled, protocol }) => ({ id, name, url, enabled, ...(protocol ? { protocol } : {}) })),
    meetings: s.meetings,
    tasks: s.tasks,
    twin: s.twin,
    datasets: serializeDatasets(Object.keys(s.datasets)),
  };
}

/**
 * A synchronous store: dispatch applies the reducer at once, so the executor, the twin and scripts
 * that run several commands back to back always read the latest state (getState), not the state of
 * the last React render. React subscribes through useSyncExternalStore.
 */
function createStore(init) {
  let state = init;
  const subs = new Set();
  return {
    getState: () => state,
    dispatch: (a) => {
      const next = reducer(state, a);
      if (next === state) return;
      state = next;
      for (const f of subs) f();
    },
    subscribe: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

export function StoreProvider({ children }) {
  const storeRef = useRef(null);
  if (!storeRef.current) {
    const fresh = new URLSearchParams(location.search).has('fresh');
    const saved = fresh ? null : load();
    let init = saved ? { ...initialState, ...saved } : initialState;
    // ?packs=all | none | office,ai picks the packs that start switched on
    const q = packsFromQuery(new URLSearchParams(location.search).get('packs'));
    if (q) init = { ...init, settings: { ...init.settings, packs: { ...q, ...packsFor(init.windows) } } };
    storeRef.current = createStore(init);
  }
  const { getState, dispatch, subscribe } = storeRef.current;
  const state = useSyncExternalStore(subscribe, getState);
  const saveTimer = useRef(null);
  useEffect(() => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(KEY, savedText(state));
      } catch (e) {
        console.warn('save failed', e);
      }
    }, 400);
  }, [state.windows, state.screens, state.pages, state.camera, state.datasets, state.settings, state.cloud, state.meetings, state.tasks, state.aiComponents, state.mcpServers, state.twin]);
  useEffect(() => {
    if (!state.animating) return;
    const t = setTimeout(() => dispatch({ type: 'animDone' }), 450);
    return () => clearTimeout(t);
  }, [state.animating]);
  const value = useMemo(() => ({ state, dispatch, getState }), [state, dispatch, getState]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  return useContext(Ctx);
}

export const WINDOW_KINDS = Object.keys(SIZES);

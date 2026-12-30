/**
 * One executor for every input: voice transcripts, the command palette, gesture shortcuts and the
 * assistant window all become intents (from @omni/hands-voice parseCommand) and land here.
 */
import { parseCommand, allowedFor, HAND_MODES } from '@omni/hands-voice';
import { PACK_BY_ID, OPTIONAL_PACKS, intentPack, packOf, packOn, packFromWords, availablePacks } from '../packs/index.js';
import { trend, forecast, correlation, groupBy, histogram } from '@omni/multiomni';
import { addCSVAsync, addVirtual, getColumn, columnMeta, getDataset, formatNumber, exportCSV, serializeDatasets, formatBytes } from '../state/datasets.js';
import { salesCSV } from '../data/demo.js';
import { api, apiBase } from '../lib/api.js';
import { viewCenter, workspaceDoc, whereAmI } from '../state/store.jsx';
import { meetingFromIntent, findFreeSlot, resolveDay, agenda, addDays, formatTime, formatDay, startOfDay } from '../lib/calendar.js';
import { download as saveFile } from '../lib/download.js';
// the Office writers (docx, xlsx, pptx, ics) load on the first export, not with the app
const exporters = () => import('../lib/exporters.js');
import { omniwsText, OMNIWS_MIME } from '../lib/omniws.js';
import { lifetimeLink, shareBase, takeShareBackup, LINK_MAX } from '../lib/sharelink.js';
import { EDITION, FEATURES, gate } from '../features.js';
import { planJob, newJob } from '../lib/twin.js';
import { aiReady } from '../ai/providers.js';
import { getCrew, setCrew, owner, nameOf, addPerson, whoFor } from '../lib/crew.js';

const TEXT_APPS = new Set(['note', 'doc', 'sticky']);

/**
 * NAHM / NAHAI (docs/NAHM-NAHAI.md): the neural intent model and the context engine load lazily,
 * off the first paint, and only read sentences the exact rule parser could not.
 */
let nahmLoad = null;
export const loadNahm = () =>
  (nahmLoad ||= import('@omni/hands-voice/nahm').then((m) => ({ m, engine: new m.ContextEngine({ parse: parseCommand }) })));
/** Train the model when the browser is idle, so the first unusual sentence has no pause. */
export function warmNahm() {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return; // automated tests train on demand
  const go = () => loadNahm().then(({ m }) => m.getModel()).catch(() => {});
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
}
/** What the context engine needs from the app's state. O(meetings + jobs). */
export const appContext = (state, extra = {}) => ({
  focusKind: state.windows.find((w) => w.id === state.focusId)?.kind || null,
  pendingMeetings: state.meetings.filter((m) => m.status === 'pending').length,
  twinAwaiting: (state.twin?.jobs || []).some((j) => j.status === 'awaiting'),
  ...extra,
});
/** Misunderstood sentences in a row before Omni stops guessing and asks for simple phrases. */
export const MAX_TRIES = 3;
const MISS_WINDOW = 3 * 60000;
const PICK = /^(?:(?:pick|choose|select|option|number|go with|do)\s+)?(?:the\s+)?(1|2|3|one|two|three|first|second|third)(?:\s+one)?$/i;
const PICK_N = { 1: 0, 2: 1, 3: 2, one: 0, two: 1, three: 2, first: 0, second: 1, third: 2 };
const emit = (name, detail) => typeof window !== 'undefined' && window.dispatchEvent(new CustomEvent(name, { detail }));
/**
 * Short, plain-English commands with a say-it-like spelling, shown when Omni has missed a
 * sentence MAX_TRIES times in a row: speech recognisers hear short common words best.
 */
export const SIMPLE_PHRASES = [
  { say: 'new note', sounds: 'nyoo · noht' },
  { say: 'new task', sounds: 'nyoo · task' },
  { say: 'open calendar', sounds: 'OH-pun · KAL-un-der' },
  { say: 'schedule meeting tomorrow at 3 pm', sounds: 'SKEJ-ool · MEE-ting · tuh-MOR-oh · at three · pee-em' },
  { say: 'sticky note', sounds: 'STIK-ee · noht' },
  { say: 'help', sounds: 'help' },
];
/** Actions that remove or reject something: a guess by the model never runs them, it asks first. */
const RISKY = new Set(['unschedule', 'meetreject', 'taskdelete', 'close', 'closeall', 'clear', 'reset', 'twinreject', 'undo']);
const concrete = (i) => i && !['dictate', 'none'].includes(i.intent) && !(i.intent === 'ask' && (i.confidence ?? 1) < 0.7);
let seq = 0;
const uid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

const OP_LABEL = { sum: 'sum', mean: 'mean', median: 'median', min: 'min', max: 'max', std: 'std dev', variance: 'variance', count: 'count', quantile: 'quantile', kth: 'k-th smallest', kthLargest: 'k-th largest' };

export function activeContext(state) {
  const focus = state.windows.find((w) => w.id === state.focusId);
  const ids = Object.keys(state.datasets);
  const datasetId = focus?.props?.datasetId && state.datasets[focus.props.datasetId] ? focus.props.datasetId : ids[ids.length - 1] || null;
  const ds = datasetId ? state.datasets[datasetId] : null;
  const numeric = ds ? ds.columns.filter((c) => c.type === 'number').map((c) => c.name) : [];
  const column = focus?.props?.datasetId === datasetId && focus?.props?.column ? focus.props.column : numeric[numeric.length > 1 ? 1 : 0] || ds?.columns[0]?.name || null;
  return { focus, datasetId, ds, column, numeric, columns: ds ? ds.columns.map((c) => c.name) : [] };
}

const download = (name, text, type = 'text/plain') => saveFile(name, text, type);

export function createExecutor(getState, dispatch) {
  const say = (text, kind = 'info') => dispatch({ type: 'toast', text, kind });
  let resetAsked = 0; // "reset" arms a confirmation for 30 s; "confirm reset" then erases
  const packsInUse = (st) => {
    const need = {};
    for (const w of st.windows) {
      const p = packOf(w.kind);
      if (p && p !== 'core') need[p] = true;
    }
    return need;
  };

  const findWindow = (kind, datasetId) => getState().windows.find((w) => w.kind === kind && (!datasetId || w.props.datasetId === datasetId));

  const openOrFocus = (kind, props = {}, title) => {
    const ex = findWindow(kind, props.datasetId);
    if (ex) {
      dispatch({ type: 'props', id: ex.id, props, title });
      dispatch({ type: 'focus', id: ex.id });
      return ex.id;
    }
    const id = `w${Math.random().toString(36).slice(2, 9)}`;
    dispatch({ type: 'open', kind, props, title, id });
    return id;
  };

  /** Bring a window forward and into the middle of the view (restoring it if it was minimized). */
  const bringIntoView = (w) => {
    if (w.min) dispatch({ type: 'restore', id: w.id });
    dispatch({ type: 'focus', id: w.id });
    const st = getState();
    const z = st.camera.zoom;
    dispatch({ type: 'camera', camera: { x: st.viewport.w / 2 - (w.x + w.w / 2) * z, y: st.viewport.h / 2 - (w.y + w.h / 2) * z } });
  };

  /** The window a spoken name means: the focused one of that kind, else the frontmost. */
  const windowFor = ({ kind, name }) => {
    const st = getState();
    const pool = st.windows.filter((w) => !w.boxed && (kind ? w.kind === kind : String(w.title || '').toLowerCase().includes(String(name || '').toLowerCase())));
    return pool.find((w) => w.id === st.focusId) || [...pool].sort((a, b) => (a.min === b.min ? b.z - a.z : a.min ? 1 : -1))[0] || null;
  };
  const appLabel = (kind) => ({ note: 'notepad', doc: 'docs', sheet: 'sheets', ai: 'AI chat', aistudio: 'AI Studio', voicemode: 'voice mode', signtalk: 'sign talk', liveview: 'live view', ar3d: 'AR studio', vlattice: 'virtual lattice' }[kind] || kind);

  const needColumn = (ctx, column) => {
    const col = column || ctx.column;
    if (!ctx.datasetId) return { error: 'No data yet. Say "load demo data" or open Import.' };
    const meta = columnMeta(ctx.datasetId, col);
    if (!meta) return { error: `No column "${col}" in ${ctx.ds.name}.` };
    const m = getColumn(ctx.datasetId, col);
    if (!m) return { error: `"${col}" is a text column; pick a number column.` };
    return { col, meta, m };
  };

  async function loadDemo() {
    say('Building 57,600 sales rows and encoding them to rules…');
    const csv = salesCSV();
    const meta = await addCSVAsync('Sales demo', csv);
    dispatch({ type: 'dataset', meta });
    const s = meta.stats;
    const sheetId = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    dispatch({ type: 'open', id: sheetId, kind: 'sheet', props: { datasetId: meta.id, column: 'revenue' }, title: `Sheet · ${meta.name}` });
    dispatch({ type: 'open', kind: 'analysis', props: { datasetId: meta.id, column: 'revenue' }, title: 'Analysis · revenue' });
    dispatch({ type: 'open', kind: 'chart', props: { datasetId: meta.id, column: 'temperature' }, title: 'Chart · temperature' });
    dispatch({ type: 'open', kind: 'import', props: { datasetId: meta.id }, title: 'Rules report' });
    dispatch({ type: 'arrange', mode: 'grid' });
    setTimeout(() => dispatch({ type: 'fit', prefer: sheetId }), 30);
    const msg = `Sales demo: ${formatBytes(s.rawBytes)} CSV → ${formatBytes(s.ruleBytes)} of rules (${s.ratio.toFixed(1)}×), lossless.`;
    say(msg, 'success');
    return msg;
  }

  async function saveCloud() {
    const s = getState();
    const base = FEATURES.cloud ? apiBase(s.settings) : '';
    if (!base) {
      say(FEATURES.cloud ? 'Saved locally (rules in this browser). Set an API URL to save to the cloud.' : 'Saved in this browser. Say "export workspace" for a portable .omniws file.', 'success');
      return 'saved locally';
    }
    const doc = workspaceDoc(s);
    try {
      if (s.cloud?.id && s.cloud?.token) {
        const r = await api.updateWorkspace(base, s.cloud.id, s.cloud.token, doc, s.cloud.version);
        dispatch({ type: 'cloud', cloud: { ...s.cloud, version: r.version } });
        say(`Saved to cloud (version ${r.version}).`, 'success');
      } else {
        const r = await api.createWorkspace(base, doc);
        dispatch({ type: 'cloud', cloud: { id: r.id, token: r.token, version: r.version } });
        say('Saved to cloud. Say "share" for a link.', 'success');
      }
      return 'saved';
    } catch (e) {
      if (e.status === 409) {
        say('Someone else saved a newer version; reload it from the share link first.', 'error');
        return 'conflict';
      }
      say(`Cloud save failed: ${e.message}`, 'error');
      return 'failed';
    }
  }

  async function run(intent) {
    const state = getState();
    const ctx = activeContext(state);
    switch (intent.intent) {
      case 'ask': {
        const ex = state.windows.find((w) => w.kind === 'ai' && (!state.focusId || w.id === state.focusId)) || state.windows.find((w) => w.kind === 'ai');
        const props = { prompt: intent.prompt, nonce: Math.random() };
        if (ex) {
          dispatch({ type: 'props', id: ex.id, props });
          dispatch({ type: 'focus', id: ex.id });
        } else dispatch({ type: 'open', kind: 'ai', props: { componentId: state.aiComponents[0]?.id || null, ...props } });
        return `asked the AI: ${intent.prompt}`;
      }
      case 'aiautonomy': {
        const ai = state.settings.ai || {};
        dispatch({ type: 'settings', settings: { ai: { ...ai, autonomy: intent.on ? 'auto' : 'ask' } } });
        const msg = intent.on ? 'Autonomous agents on: the AI carries whole jobs through on its own. It still asks before deleting, resetting or connecting anything. Say "autonomous mode off" to stop.' : 'Autonomous agents off: the AI asks before every change.';
        say(msg, 'success');
        return intent.on ? 'autonomous on' : 'autonomous off';
      }
      case 'exportws': {
        const name = `omni-workspace-${new Date().toISOString().slice(0, 10)}.omniws`;
        download(name, omniwsText(state, { edition: EDITION }), OMNIWS_MIME);
        say(`Exported the whole workspace as ${name} (keys and tokens are never included).`, 'success');
        return name;
      }
      case 'importws':
        window.dispatchEvent(new CustomEvent('omni:importws'));
        return 'choose a .omniws file';
      case 'lattice': {
        const name = intent.name ? intent.name.replace(/\b\w/g, (c) => c.toUpperCase()) : `Box ${state.windows.filter((w) => w.kind === 'lattice').length + 1}`;
        dispatch({ type: 'open', kind: 'lattice', title: `Lattice · ${name}`, props: { name, members: [], locked: false } });
        return `lattice box ${name}`;
      }
      case 'lock':
      case 'unlock': {
        const boxes = state.windows.filter((w) => w.kind === 'lattice');
        const q = (intent.name || '').toLowerCase();
        const box = (q && boxes.find((b) => (b.props.name || '').toLowerCase().includes(q))) || boxes.find((b) => b.id === state.focusId) || boxes[boxes.length - 1];
        if (!box) {
          say('No lattice box yet. Say "new lattice box called …".', 'info');
          return 'no box';
        }
        if (intent.intent === 'lock') {
          let members = box.props.members || [];
          if (!members.length) {
            // nearest open windows around the box (within 1,200 units of its centre)
            const cx = box.x + box.w / 2;
            const cy = box.y + box.h / 2;
            members = state.windows.filter((w) => w.id !== box.id && !w.boxed && w.kind !== 'lattice' && Math.hypot(w.x + w.w / 2 - cx, w.y + w.h / 2 - cy) < 1200).map((w) => w.id);
          }
          dispatch({ type: 'lock', id: box.id, members });
          say(`Locked ${members.length} window${members.length === 1 ? '' : 's'} into ${box.props.name}.`, 'success');
          return `locked ${box.props.name}`;
        }
        if (box.props.pass) {
          openOrFocus('lattice', {}, undefined);
          dispatch({ type: 'focus', id: box.id });
          say(`${box.props.name} has a key: enter its passcode or play the finger key on the box.`, 'info');
          return 'needs key';
        }
        dispatch({ type: 'unlock', id: box.id });
        return `unlocked ${box.props.name}`;
      }
      case 'twinassign': {
        const open = state.tasks.filter((t) => !t.done && !state.twin.jobs.some((j) => j.taskId === t.id && !['done', 'declined', 'failed'].includes(j.status)));
        const q = String(intent.match || '').toLowerCase();
        let picked = intent.match === 'all' ? open : open.filter((t) => t.title.toLowerCase().includes(q));
        if (!picked.length && q && intent.match !== 'all') {
          // not on the list yet: add it as a task first
          const t = { id: uid('t'), title: intent.match, priority: 'normal', due: null, done: false, created: Date.now() };
          dispatch({ type: 'task', task: t });
          picked = [t];
        }
        if (!picked.length) {
          say('No open tasks to hand over.', 'info');
          return 'nothing assigned';
        }
        const hasAI = FEATURES.ai && aiReady(state.settings);
        for (const t of picked) dispatch({ type: 'twinJob', job: newJob(t, planJob(t, { columns: ctx.columns, hasAI })) });
        openOrFocus('twin', {}, undefined);
        const msg = `Assigned ${picked.length} task${picked.length === 1 ? '' : 's'} to ${state.twin.name} (${state.twin.mode === 'auto' ? 'completes on its own' : 'waits for your approval'}).`;
        say(msg, 'success');
        return msg;
      }
      case 'twinapprove':
        // a bare "approve" settles meetings waiting for review first
        if (!/\b(twin|avatar|double|digital|android)\b/i.test(intent.text || '') && state.meetings.some((m) => m.status === 'pending')) return run({ ...intent, intent: 'meetapprove' });
        window.dispatchEvent(new CustomEvent('omni:twin-approve', { detail: { all: !!intent.all } }));
        return intent.all ? 'approved all' : 'approved';
      case 'twinmode':
        dispatch({ type: 'twin', twin: { mode: intent.mode } });
        say(intent.mode === 'auto' ? `${state.twin.name} will complete tasks without waiting for approval.` : `${state.twin.name} will wait for your approval before changing anything.`, 'success');
        return `twin ${intent.mode}`;
      case 'twinstatus': {
        const by = (st) => state.twin.jobs.filter((j) => j.status === st).length;
        const msg = `${state.twin.name}: ${by('queued')} queued · ${by('working')} working · ${by('awaiting')} awaiting approval · ${by('done')} done`;
        openOrFocus('twin', {}, undefined);
        say(msg, 'result');
        return msg;
      }
      case 'dock': {
        const open = intent.toggle ? !state.settings.dock : intent.open;
        dispatch({ type: 'settings', settings: { dock: open } });
        return open ? 'apps unfolded' : 'apps folded';
      }
      case 'dockside': {
        // the apps menu on the left, right, top or bottom (remembered); it opens there
        if (!['left', 'right', 'top', 'bottom'].includes(intent.side)) return 'left, right, top or bottom';
        dispatch({ type: 'settings', settings: { dockSide: intent.side, dock: true } });
        return `apps menu on the ${intent.side}`;
      }
      case 'launch':
        // from voice or the palette: let the launch bay play the warp, which then calls back with now
        if (!intent.now && !state.settings.launched && typeof document !== 'undefined' && document.querySelector('[data-testid=launch]')) {
          window.dispatchEvent(new CustomEvent('omni:intent', { detail: { intent: 'launch' } }));
          return 'engaging';
        }
        dispatch({ type: 'settings', settings: { launched: true } });
        return 'engaged';
      case 'open': {
        // "open calendar": the calendar you have, brought forward; "new calendar" makes another
        if (intent.reuse) {
          const have = windowFor({ kind: intent.kind });
          if (have) {
            bringIntoView(have);
            return `showing ${appLabel(intent.kind)}`;
          }
        }
        const pk = packOf(intent.kind);
        if (pk && !packOn(state.settings, pk)) say(`${PACK_BY_ID[pk].label} switched on for ${intent.kind}. Say "remove ${pk} pack" to hide it again.`, 'info');
        let props = ['sheet', 'chart', 'analysis'].includes(intent.kind) && ctx.datasetId ? { datasetId: ctx.datasetId, column: ctx.column } : {};
        if (intent.kind === 'sticky') props = { color: ['amber', 'cyan', 'violet', 'lime', 'rose'][state.windows.filter((w) => w.kind === 'sticky').length % 5], text: '' };
        if (intent.kind === 'slides') props = { title: 'Untitled deck', slides: [{ title: 'Untitled deck', subtitle: 'Made in Omni Workspace', body: '' }] };
        if (intent.kind === 'lattice') return run({ intent: 'lattice', name: null });
        if (intent.kind === 'ai') props = { componentId: state.aiComponents[0]?.id || null };
        if (intent.kind === 'liveview') {
          openOrFocus('liveview', {}, undefined);
          return 'opened live view';
        }
        if (intent.kind === 'voicemode') {
          // opened by voice: the conversation starts at once (a nonce, so asking again restarts it)
          openOrFocus('voicemode', intent.source === 'voice' ? { autostart: Date.now() } : {}, undefined);
          return 'opened voice mode';
        }
        if (intent.kind === 'aistudio' && intent.tab) {
          openOrFocus('aistudio', { tab: intent.tab, nonce: Date.now() }, undefined);
          return `opened AI Studio (${intent.tab === 'api' ? 'REST API' : intent.tab})`;
        }
        if (['calendar', 'tasks', 'assistant', 'import', 'aistudio', 'signtalk', 'twin', 'ar3d', 'templates', 'kaggle'].includes(intent.kind)) {
          openOrFocus(intent.kind, {}, undefined);
          return `opened ${intent.kind}`;
        }
        dispatch({ type: 'open', kind: intent.kind, props });
        return `opened ${intent.kind}`;
      }
      case 'look': {
        // one look through the camera: Live view takes the question and answers it
        openOrFocus('liveview', { ask: intent.prompt || 'What am I looking at?', nonce: Date.now() }, undefined);
        return 'looking';
      }
      case 'ship': {
        const inside = intent.toggle ? state.settings.ship === 'out' : intent.on !== false;
        dispatch({ type: 'settings', settings: { ship: inside ? 'in' : 'out' } });
        return inside ? 'inside view: the ship around you' : 'outside view: nothing but space';
      }
      case 'hud': {
        const s = state.settings;
        if (intent.on === false) {
          dispatch({ type: 'settings', settings: { hud: false, layout: s.hudPrevLayout || 'board' } });
          return 'glasses mode off';
        }
        dispatch({ type: 'settings', settings: { hud: true, hudPrevLayout: s.hud ? s.hudPrevLayout : s.layout || 'board', layout: 'stack' } });
        say('Glasses mode: say a command, “what am I looking at”, or “exit glasses mode”.', 'info');
        return 'glasses mode on';
      }
      case 'window': {
        // one app by name: close / minimize / maximize / full screen / restore / show
        const w = windowFor(intent);
        const what = intent.kind ? appLabel(intent.kind) : `"${intent.name}"`;
        if (!w) {
          if (intent.kind && ['focus', 'maximize', 'fullscreen', 'restore'].includes(intent.op)) {
            // asked to show an app that is not open: open it, then do the rest
            await run({ intent: 'open', kind: intent.kind, source: intent.source });
            const made = windowFor(intent);
            if (made && intent.op === 'maximize') dispatch({ type: 'maximize', id: made.id });
            if (made && intent.op === 'fullscreen') dispatch({ type: 'fullscreen', id: made.id });
            return `opened ${what}`;
          }
          say(`No ${what} window is open.`, 'info');
          return 'not open';
        }
        switch (intent.op) {
          case 'close':
            dispatch({ type: 'close', id: w.id });
            return `closed ${what}`;
          case 'minimize':
            dispatch({ type: 'minimize', id: w.id });
            return `minimized ${what}`;
          case 'maximize':
            if (w.min) dispatch({ type: 'restore', id: w.id });
            if (!w.restore) dispatch({ type: 'maximize', id: w.id });
            dispatch({ type: 'focus', id: w.id });
            return `maximized ${what}`;
          case 'fullscreen':
            dispatch({ type: 'fullscreen', id: w.id });
            return `${what} full screen`;
          default:
            bringIntoView(w);
            return `showing ${what}`;
        }
      }
      case 'crew': {
        // who is at the helm: one person (solo) by default; a named crew when that person allows it
        const c = getCrew();
        const names = (list) => list.map(nameOf).join(', ');
        const tell = (msg) => {
          say(msg, 'success');
          return msg;
        };
        const find = (name) => c.people.find((p) => p.name.toLowerCase() === String(name).toLowerCase());
        switch (intent.op) {
          case 'on':
            setCrew({ ...c, mode: 'crew' });
            return tell(c.people.length > 1 ? `Crew mode: ${names(c.people)} can all use voice and hands.` : 'Crew mode on. Add people by name ("add persona Priya") so the app knows them; until then only the people near the device are heard.');
          case 'off':
            setCrew({ ...c, mode: 'solo' });
            return tell(`Solo: only ${nameOf(owner(c))}, near the device, is heard and seen.`);
          case 'who':
            return tell(c.mode === 'solo' ? `${nameOf(owner(c))} is at the helm (solo).` : `${nameOf(owner(c))} is at the helm; crew: ${names(c.people)}.`);
          case 'add': {
            if (find(intent.name)) return tell(`${intent.name} is already in the crew.`);
            const id = addPerson(intent.name);
            window.dispatchEvent(new CustomEvent('omni:crew', { detail: { open: true, teach: id } }));
            return tell(`Added ${intent.name}. Teach the app their hand and voice in Crew.`);
          }
          case 'handover': {
            const p = find(intent.name) || getCrew().people.find((x) => x.id === addPerson(intent.name));
            setCrew((cur) => ({ ...cur, ownerId: p.id }));
            return tell(`${p.name} is at the helm now.`);
          }
          case 'name':
            setCrew((cur) => ({ ...cur, people: cur.people.map((p) => (p.id === cur.ownerId ? { ...p, name: intent.name } : p)) }));
            return tell(`Hello, ${intent.name}.`);
          default:
            window.dispatchEvent(new CustomEvent('omni:crew', { detail: { open: true } }));
            return 'crew';
        }
      }
      case 'screen': {
        // pages hold screens; each screen is its own board of windows
        const here = whereAmI(state);
        const isPage = intent.level === 'page';
        const tell = (msg) => {
          say(msg, 'success');
          return msg;
        };
        const where = () => {
          const w = whereAmI(getState());
          return `${w.page.name} › ${w.screen.name}`;
        };
        switch (intent.op) {
          case 'add':
            dispatch({ type: isPage ? 'pageAdd' : 'screenAdd', name: intent.name || undefined });
            return tell(`New ${intent.level}: ${where()}`);
          case 'next':
          case 'prev': {
            const step = intent.op === 'next' ? 1 : -1;
            if (isPage) {
              const p = state.pages[here.pageIndex + step];
              if (!p) return tell(`No ${intent.op === 'next' ? 'next' : 'previous'} page. Say "add new page".`);
              dispatch({ type: 'screenGo', id: state.screens.find((sc) => sc.pageId === p.id).id });
            } else {
              const sc = here.pageScreens[here.screenIndex + step];
              if (!sc) return tell(`No ${intent.op === 'next' ? 'next' : 'previous'} screen on ${here.page.name}. Say "add new screen".`);
              dispatch({ type: 'screenGo', id: sc.id });
            }
            return tell(where());
          }
          case 'go': {
            const list = isPage ? state.pages : here.pageScreens;
            const q = String(intent.name || '').toLowerCase();
            const hit = intent.n ? list[intent.n - 1] : list.find((x) => x.name.toLowerCase() === q) || list.find((x) => x.name.toLowerCase().includes(q));
            if (!hit) return tell(`No ${intent.level} ${intent.n || `"${intent.name}"`} (there ${list.length === 1 ? 'is' : 'are'} ${list.length}).`);
            dispatch({ type: 'screenGo', id: isPage ? state.screens.find((sc) => sc.pageId === hit.id).id : hit.id });
            return tell(where());
          }
          case 'rename':
            if (!intent.name) return 'say the new name';
            dispatch({ type: isPage ? 'pageRename' : 'screenRename', name: intent.name });
            return tell(`Renamed: ${where()}`);
          case 'remove': {
            if (isPage ? state.pages.length < 2 : state.screens.length < 2) return tell(`This is the only ${intent.level}; it stays.`);
            const n = isPage ? state.windows.length + state.screens.filter((sc) => sc.pageId === here.page.id && sc.id !== state.screenId).reduce((k, sc) => k + (sc.windows || []).length, 0) : state.windows.length;
            dispatch({ type: isPage ? 'pageRemove' : 'screenRemove' });
            return tell(`Removed the ${intent.level}${n ? `; its ${n} window${n === 1 ? '' : 's'} moved here` : ''}: ${where()}`);
          }
          case 'list':
            window.dispatchEvent(new CustomEvent('omni:screens', { detail: { open: true } }));
            return `${state.pages.length} page${state.pages.length === 1 ? '' : 's'}, ${state.screens.length} screen${state.screens.length === 1 ? '' : 's'}`;
          default:
            return 'unknown';
        }
      }
      case 'minimize':
        if (!intent.all && !ctx.focus) return 'nothing focused';
        dispatch({ type: 'minimize', id: ctx.focus?.id, all: intent.all });
        return intent.all ? 'minimized all' : 'minimized';
      case 'restore':
        dispatch({ type: 'restore', all: intent.all });
        return intent.all ? 'restored all' : 'restored';
      case 'fullscreen':
        if (intent.on !== false && !ctx.focus) return 'nothing focused';
        dispatch({ type: 'fullscreen', id: ctx.focus?.id, on: intent.on });
        return intent.on === false ? 'left full screen' : 'full screen';
      case 'handmode':
        if (!HAND_MODES.includes(intent.mode)) return 'unknown mode';
        dispatch({ type: 'settings', settings: { handMode: intent.mode } });
        return `hand mode ${intent.mode}`;
      case 'schedule': {
        const made = meetingFromIntent(intent, state.meetings, Date.now(), uid('m'));
        const { clash } = made;
        // spoken meetings wait for the person to review them (exact day and time, the words heard)
        const review = intent.source === 'voice' || intent.review;
        const meeting = review ? { ...made.meeting, status: 'pending', heard: intent.text } : made.meeting;
        dispatch({ type: 'meeting', meeting });
        openOrFocus('calendar', { focusDay: startOfDay(meeting.start), review: review ? meeting.id : null }, 'Calendar');
        if (review) {
          const msg = `Review: "${meeting.title}" ${formatDay(meeting.start)} ${formatTime(meeting.start)} for ${meeting.minutes} min${clash.length ? ` — overlaps "${clash[0].title}"` : ''}. Say "approve meeting" or show a thumbs up.`;
          say(msg, 'info');
          return msg;
        }
        const rep = meeting.every ? `, every ${meeting.every} × ${meeting.count} (one rule)` : '';
        const msg = `Scheduled "${meeting.title}" ${formatDay(meeting.start)} ${formatTime(meeting.start)} for ${meeting.minutes} min${rep}${clash.length ? ` — overlaps "${clash[0].title}"` : ''}`;
        say(msg, clash.length ? 'info' : 'success');
        return msg;
      }
      case 'reschedule': {
        // "make it 4 pm" / "move it to friday" after a meeting was set (NAHM working memory)
        const q = (intent.title || '').toLowerCase();
        const pool = [...state.meetings].reverse().filter((x) => !q || x.title.toLowerCase() === q);
        const m = pool.find((x) => x.status === 'pending') || pool[0];
        if (!m) {
          say('No meeting to move yet.', 'info');
          return 'not found';
        }
        const d = new Date(m.start);
        const pad = (n) => String(n).padStart(2, '0');
        const day = intent.day || { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
        const time = intent.time || { h: d.getHours(), m: d.getMinutes() };
        const made = meetingFromIntent({ intent: 'schedule', title: m.title, day, time, minutes: intent.minutes || m.minutes }, state.meetings.filter((x) => x.id !== m.id), Date.now(), m.id);
        const moved = { ...m, start: made.meeting.start, minutes: made.meeting.minutes, ...(made.meeting.tz ? { tz: made.meeting.tz } : {}) };
        if (intent.source === 'voice' && m.status === 'pending') moved.heard = `${m.heard || ''} → ${intent.text}`.trim();
        dispatch({ type: 'meeting', meeting: moved });
        openOrFocus('calendar', { focusDay: startOfDay(moved.start), review: moved.status === 'pending' ? moved.id : null }, 'Calendar');
        const msg = `Moved "${m.title}" to ${formatDay(moved.start)} ${formatTime(moved.start)}${moved.status === 'pending' ? ' (still waiting for your approval)' : ''}`;
        say(msg, 'success');
        return msg;
      }
      case 'unschedule': {
        const q = (intent.title || '').toLowerCase();
        const m = [...state.meetings].reverse().find((x) => !q || x.title.toLowerCase().includes(q) || (x.with || []).some((p) => p.toLowerCase().includes(q)));
        if (!m) {
          say(`No meeting matches "${intent.title || ''}".`, 'error');
          return 'not found';
        }
        dispatch({ type: 'unmeeting', id: m.id });
        say(`Cancelled "${m.title}".`, 'success');
        return `cancelled ${m.title}`;
      }
      case 'freeslot': {
        const day = resolveDay(intent.day);
        const t = findFreeSlot(state.meetings, day, intent.minutes, { notBefore: Date.now() });
        const msg = t === null ? `No free ${intent.minutes}-minute slot on ${formatDay(day)} (9:00–18:00).` : `First free ${intent.minutes} min on ${formatDay(day)}: ${formatTime(t)}–${formatTime(t + intent.minutes * 60000)}`;
        openOrFocus('calendar', { focusDay: day, highlight: t }, 'Calendar');
        say(msg, 'result');
        return msg;
      }
      case 'agenda': {
        const from = intent.day ? resolveDay(intent.day) : Date.now();
        const to = intent.day ? addDays(from, 1) : addDays(startOfDay(from), 14);
        const list = agenda(state.meetings, from, to);
        openOrFocus('calendar', { focusDay: startOfDay(from) }, 'Calendar');
        const items = intent.day ? list : list.slice(0, 1);
        const msg = items.length ? items.map((o) => `${formatDay(o.at)} ${formatTime(o.at)} ${o.title}`).join(' · ') : intent.day ? `Nothing on ${formatDay(from)}.` : 'No upcoming meetings in the next two weeks.';
        say(msg, 'result');
        return msg;
      }
      case 'task': {
        const due = intent.due ? resolveDay(intent.due) : null;
        dispatch({ type: 'task', task: { id: uid('t'), title: intent.title, priority: intent.priority, due, done: false, created: Date.now() } });
        openOrFocus('tasks', {}, 'Tasks');
        const msg = `Task added: ${intent.title}${due ? ` (due ${formatDay(due)})` : ''}${intent.priority === 'high' ? ' · high priority' : ''}`;
        say(msg, 'success');
        return msg;
      }
      case 'taskdone': {
        const open = state.tasks.filter((t) => !t.done);
        const t = intent.index !== undefined ? state.tasks[intent.index] : open.find((x) => x.title.toLowerCase().includes(String(intent.match).toLowerCase()));
        if (!t) {
          say('No such task.', 'error');
          return 'not found';
        }
        dispatch({ type: 'task', task: { id: t.id, done: true, doneAt: Date.now() } });
        say(`Done: ${t.title}`, 'success');
        return `done ${t.title}`;
      }
      case 'taskclear': {
        const n = state.tasks.filter((t) => t.done).length;
        dispatch({ type: 'untask', done: true });
        return `cleared ${n} completed task${n === 1 ? '' : 's'}`;
      }
      case 'close':
        if (ctx.focus) dispatch({ type: 'close', id: ctx.focus.id });
        return 'closed';
      case 'maximize':
        if (ctx.focus) dispatch({ type: 'maximize', id: ctx.focus.id });
        return 'maximized';
      case 'focus': {
        const order = [...state.windows].sort((a, b) => a.y - b.y || a.x - b.x);
        if (!order.length) return 'no windows';
        const i = Math.max(0, order.findIndex((w) => w.id === state.focusId));
        const next = order[(i + (intent.dir === 'prev' ? order.length - 1 : 1)) % order.length];
        dispatch({ type: 'focus', id: next.id });
        const z = state.camera.zoom;
        dispatch({ type: 'camera', camera: { x: state.viewport.w / 2 - (next.x + next.w / 2) * z, y: state.viewport.h / 2 - (next.y + next.h / 2) * z } });
        return `focused ${next.title}`;
      }
      case 'arrange':
        dispatch({ type: 'arrange', mode: intent.mode });
        setTimeout(() => dispatch({ type: 'fit' }), 20);
        return `arranged ${intent.mode}`;
      case 'zoom':
        if (intent.dir === 'fit') dispatch({ type: 'fit' });
        else dispatch({ type: 'zoomAt', factor: intent.dir === 'in' ? 1.25 : 0.8, sx: state.viewport.w / 2, sy: state.viewport.h / 2 });
        return `zoom ${intent.dir}`;
      case 'pan': {
        const d = { left: [240, 0], right: [-240, 0], up: [0, 240], down: [0, -240] }[intent.dir];
        dispatch({ type: 'camera', camera: { x: state.camera.x + d[0], y: state.camera.y + d[1] } });
        return `pan ${intent.dir}`;
      }
      case 'undo':
        dispatch({ type: 'undo' });
        return 'undo';
      case 'redo':
        dispatch({ type: 'redo' });
        return 'redo';
      case 'theme':
        dispatch({ type: 'settings', settings: { theme: intent.theme } });
        return `${intent.theme} theme`;
      case 'hands':
        dispatch({ type: 'settings', settings: { hands: intent.on } });
        return intent.on ? 'hands on' : 'hands off';
      case 'voice':
        dispatch({ type: 'settings', settings: { voice: intent.on } });
        return intent.on ? 'voice on' : 'voice off';
      case 'closeall': {
        const n = state.windows.length - (intent.keepFocus && ctx.focus ? 1 : 0);
        if (!n) return 'nothing to clear';
        dispatch({ type: 'closeAll', keep: intent.keepFocus ? ctx.focus?.id : null });
        return `closed ${n} window${n === 1 ? '' : 's'} (say “undo” to bring ${n === 1 ? 'it' : 'them'} back)`;
      }
      case 'reset':
        if (!intent.confirmed) {
          resetAsked = Date.now();
          say('Reset erases every window, dataset, meeting and task on this board. Say “confirm reset” within 30 seconds to go ahead.', 'warn');
          return 'say “confirm reset” to erase everything';
        }
        if (Date.now() - resetAsked > 30000) return 'say “reset” first, then “confirm reset”';
        resetAsked = 0;
        dispatch({ type: 'reset' });
        return 'workspace reset: a clean board';
      case 'clearink': {
        const boards = ctx.focus?.kind === 'whiteboard' ? [ctx.focus] : state.windows.filter((w) => w.kind === 'whiteboard');
        if (!boards.length) return 'no whiteboard open';
        for (const w of boards) dispatch({ type: 'props', id: w.id, props: { strokes: [], diagram: null } });
        return `cleared ${boards.length === 1 ? 'the whiteboard' : `${boards.length} whiteboards`}`;
      }
      case 'cleartoasts':
        dispatch({ type: 'clearToasts' });
        return 'notifications cleared';
      case 'clearlog':
        dispatch({ type: 'clearLog' });
        return 'history cleared';
      case 'layout':
        dispatch({ type: 'settings', settings: { layout: intent.mode, ...(intent.cat ? { stackCat: intent.cat } : {}) } });
        return intent.mode === 'stack' ? `stack view${intent.cat && intent.cat !== 'all' ? `: ${intent.cat} apps` : ''}` : 'board view';
      case 'template':
        openOrFocus('templates', { q: intent.q, tab: 'library', family: '' }, undefined);
        return `templates: ${intent.q}`;
      case 'aidiagram':
        openOrFocus('templates', { tab: 'ai', brief: intent.brief || '' }, undefined);
        return intent.brief ? `designing a flow diagram for ${intent.brief}: press Design` : 'describe the process to diagram';
      case 'kaggle':
        openOrFocus('kaggle', { page: intent.page, ...(intent.fresh ? { cells: null, pushed: null } : {}) }, undefined);
        return `kaggle ${intent.page}`;
      case 'ar3dmode':
      case 'ar3dexport': {
        // the AR studio window acts on it (opening one first if needed)
        if (!state.windows.some((w) => w.kind === 'ar3d')) openOrFocus('ar3d', {}, undefined);
        const action = intent.intent === 'ar3dexport' ? 'export' : intent.mode;
        setTimeout(() => window.dispatchEvent(new CustomEvent('omni:ar3d', { detail: { action } })), 0);
        return intent.intent === 'ar3dexport' ? 'exporting the 3D model' : 'AR view';
      }
      case 'handsens':
        dispatch({ type: 'settings', settings: { handSens: intent.level } });
        return `hand sensitivity ${intent.level}`;
      case 'help':
        openOrFocus('assistant', { tab: 'help' }, 'Assistant');
        return 'help';
      case 'pack': {
        const packs = { ...(state.settings.packs || {}) };
        const offered = availablePacks().filter((p) => !p.always).map((p) => p.id);
        if (intent.list) {
          window.dispatchEvent(new CustomEvent('omni:packs'));
          const on = offered.filter((id) => packs[id]).map((id) => PACK_BY_ID[id].label);
          const msg = `Core is always on. ${on.length ? `On: ${on.join(', ')}.` : 'No packs on yet.'} Say "add office pack", "add ai pack", "add ar pack", "add assist pack" or "add virtual pack".`;
          say(msg, 'result');
          return msg;
        }
        if (intent.all) {
          for (const id of offered) packs[id] = true;
          dispatch({ type: 'settings', settings: { packs } });
          say('Every pack is on.', 'success');
          return 'all packs on';
        }
        if (intent.none) {
          const kept = packsInUse(state);
          const next = Object.fromEntries(Object.keys(kept).map((k) => [k, true]));
          dispatch({ type: 'settings', settings: { packs: next } });
          const msg = Object.keys(kept).length ? `Minimal: core only, plus ${Object.keys(kept).map((k) => PACK_BY_ID[k].label).join(', ')} while their windows are open.` : 'Minimal: notepad, sticky notes, tasks and calendar.';
          say(msg, 'success');
          return msg;
        }
        const id = OPTIONAL_PACKS.includes(intent.id) ? intent.id : packFromWords(`${intent.name || ''} pack`) || packFromWords(intent.name);
        if (!id) {
          say(`No pack called "${intent.name}". Packs: ${OPTIONAL_PACKS.map((k) => PACK_BY_ID[k].label).join(', ')}.`, 'error');
          return 'unknown pack';
        }
        if (intent.on) {
          packs[id] = true;
          dispatch({ type: 'settings', settings: { packs } });
          const msg = `${PACK_BY_ID[id].label} on: ${Object.values(PACK_BY_ID[id].apps).map((a) => a.label).join(', ')}.`;
          say(msg, 'success');
          return msg;
        }
        if (packsInUse(state)[id]) {
          const msg = `Close the ${PACK_BY_ID[id].label} windows first, then remove it.`;
          say(msg, 'info');
          return msg;
        }
        delete packs[id];
        dispatch({ type: 'settings', settings: { packs } });
        say(`${PACK_BY_ID[id].label} removed. Say "add ${id} pack" to bring it back.`, 'success');
        return `${id} pack off`;
      }
      case 'vfeed':
        openOrFocus('vlattice', { feed: intent.feed, nonce: Math.random() }, 'Virtual lattice');
        return `feed ${intent.feed}`;
      case 'companion': {
        const c = state.settings.companion || {};
        const next = intent.action === 'hide' ? { ...c, on: false } : { ...c, on: true, mode: intent.action === 'follow' ? 'follow' : intent.action === 'stay' ? 'stay' : c.mode || 'auto' };
        dispatch({ type: 'settings', settings: { companion: next } });
        window.dispatchEvent(new CustomEvent('omni:companion', { detail: { action: intent.action } }));
        return `companion ${intent.action}`;
      }
      case 'tour':
        window.dispatchEvent(new CustomEvent('omni:tour', { detail: { start: true } }));
        return 'tour';
      case 'learn':
        openOrFocus('assistant', { tab: 'learn', topic: intent.topic || null, nonce: Math.random() }, 'Assistant');
        return `learn ${intent.topic || ''}`.trim();
      case 'mindgym':
        openOrFocus('assistant', { tab: 'gym', nonce: Math.random() }, 'Assistant');
        return 'mind gym';
      case 'meetapprove':
      case 'meetreject': {
        const pending = state.meetings.filter((m) => m.status === 'pending');
        if (!pending.length) {
          say('No meeting is waiting for review.', 'info');
          return 'nothing pending';
        }
        const pick = intent.all ? pending : intent.id ? pending.filter((m) => m.id === intent.id) : [pending[pending.length - 1]];
        for (const m of pick) {
          if (intent.intent === 'meetapprove') {
            const { status, heard, ...rest } = m;
            dispatch({ type: 'meeting', meeting: { ...rest, ...(intent.patch || {}), approved: Date.now() } });
          } else dispatch({ type: 'unmeeting', id: m.id });
        }
        const msg = intent.intent === 'meetapprove' ? `Booked ${pick.map((m) => `"${m.title}" ${formatDay((intent.patch?.start ?? m.start))} ${formatTime(intent.patch?.start ?? m.start)}`).join(', ')}` : `Discarded ${pick.map((m) => `"${m.title}"`).join(', ')}`;
        say(msg, 'success');
        return msg;
      }
      case 'note': {
        if (intent.kind === 'sticky') {
          const n = state.windows.filter((w) => w.kind === 'sticky').length;
          dispatch({ type: 'open', kind: 'sticky', props: { color: ['amber', 'cyan', 'violet', 'lime', 'rose'][n % 5], text: intent.content } });
          say(`Sticky: ${intent.content}`, 'success');
          return 'sticky added';
        }
        // write it in the notepad: the focused one, else the latest (not the voice log), else a new one
        const focusNote = ctx.focus?.kind === 'note' && !ctx.focus.props.voiceLog ? ctx.focus : null;
        const w = focusNote || [...state.windows].reverse().find((x) => x.kind === 'note' && !x.props.voiceLog && !x.boxed);
        const line = `• ${intent.content}`;
        if (w) {
          dispatch({ type: 'props', id: w.id, props: { text: `${w.props.text || ''}${w.props.text ? '\n' : ''}${line}` } });
          if (w.min) dispatch({ type: 'restore', id: w.id });
          dispatch({ type: 'focus', id: w.id });
        } else dispatch({ type: 'open', kind: 'note', props: { text: line }, title: 'Notepad' });
        say(`Noted: ${intent.content}`, 'success');
        return 'noted';
      }
      case 'time': {
        const d = new Date();
        const msg = intent.date ? d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : `It is ${formatTime(d.getTime())}`;
        say(msg, 'result');
        return msg;
      }
      case 'timer': {
        const ms = Math.max(1000, Math.round(intent.minutes * 60000));
        const label = intent.label || 'Timer';
        setTimeout(() => {
          say(`⏰ ${label}: time is up`, 'success');
          window.dispatchEvent(new CustomEvent('omni:speak', { detail: { text: `${label}. Time is up.` } }));
          dispatch({ type: 'log', entry: { source: 'timer', text: label, intent: 'timer', result: 'done' } });
        }, ms);
        const msg = `Timer set: ${label}, ${ms >= 60000 ? `${+(ms / 60000).toFixed(1)} min` : `${Math.round(ms / 1000)} s`} (at ${formatTime(Date.now() + ms)})`;
        say(msg, 'success');
        return msg;
      }
      case 'taskdelete': {
        const t = intent.index !== undefined ? state.tasks[intent.index] : state.tasks.find((x) => x.title.toLowerCase().includes(String(intent.match).toLowerCase()));
        if (!t) {
          say(`No task matches "${intent.match ?? intent.index + 1}".`, 'error');
          return 'not found';
        }
        dispatch({ type: 'untask', id: t.id });
        say(`Deleted task: ${t.title}`, 'success');
        return `deleted ${t.title}`;
      }
      case 'demo':
        return loadDemo();
      case 'virtual': {
        try {
          const meta = addVirtual(intent.spec);
          dispatch({ type: 'dataset', meta });
          dispatch({ type: 'open', kind: 'sheet', props: { datasetId: meta.id, column: 'value' }, title: `Virtual · ${intent.spec}` });
          dispatch({ type: 'open', kind: 'chart', props: { datasetId: meta.id, column: 'value' }, title: `Chart · ${intent.spec}` });
          const msg = `Virtual column ${intent.spec}: ${meta.rows.toLocaleString('en-US')} rows from one rule (${JSON.stringify(intent.spec).length} bytes).`;
          say(msg, 'success');
          return msg;
        } catch (e) {
          say(`Could not build "${intent.spec}": ${e.message}`, 'error');
          return 'error';
        }
      }
      case 'save':
        return saveCloud();
      case 'share': {
        // lifetime link (the board inside the link, never expires) + QR code; the cloud link
        // (latest save, needs the API) is the other tab, or the only one for very large boards
        const hasCloud = FEATURES.cloud && !!apiBase(getState().settings);
        let lifetime = null;
        try {
          lifetime = await lifetimeLink(getState(), { edition: EDITION });
        } catch {}
        const tooLong = !lifetime || lifetime.length > LINK_MAX;
        if (tooLong) lifetime = null;
        const cloudUrl = () => (getState().cloud?.id ? `${shareBase()}?ws=${getState().cloud.id}` : null);
        const getCloud = async () => {
          await saveCloud(); // the cloud link opens the latest save
          return cloudUrl();
        };
        let mode = intent.mode === 'cloud' && hasCloud ? 'cloud' : lifetime ? 'lifetime' : 'cloud';
        let cloud = cloudUrl();
        if (mode === 'cloud') {
          if (!hasCloud) {
            say('This board is too large for a link: here is the .omniws file to share instead.', 'info');
            return run({ intent: 'exportws' });
          }
          cloud = await getCloud();
          if (!cloud) return 'not shared';
        }
        const url = mode === 'cloud' ? cloud : lifetime;
        let copied = false;
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {}
        window.dispatchEvent(new CustomEvent('omni:share', { detail: { lifetime, cloud, mode, tooLong, getCloud: hasCloud ? getCloud : null } }));
        say(`${mode === 'cloud' ? 'Cloud' : 'Lifetime'} share link ${copied ? 'copied' : 'ready'}: scan the QR code to open it on a phone.`, 'success');
        return url;
      }
      case 'restorews': {
        const prev = takeShareBackup();
        if (!prev) {
          say('There is no earlier workspace to bring back.', 'info');
          return 'nothing to restore';
        }
        dispatch({ type: 'importws', ws: prev });
        say('Your workspace from before the shared link is back.', 'success');
        return 'restored';
      }
      case 'export': {
        const f = intent.format;
        const focusKind = ctx.focus?.kind;
        if (f === 'ics' || (!f && focusKind === 'calendar')) return say(`Exported ${(await exporters()).exportCalendar(state.meetings.filter((m) => m.status !== 'pending'))}`, 'success') || 'exported ics';
        if (f === 'docx' || (!f && TEXT_APPS.has(focusKind))) {
          const w = TEXT_APPS.has(focusKind) ? ctx.focus : state.windows.find((x) => TEXT_APPS.has(x.kind));
          if (!w) return say('Open Docs or Notepad first.', 'error') || 'nothing to export';
          return say(`Exported ${(await exporters()).exportDoc(w)}`, 'success') || 'exported docx';
        }
        if (f === 'pptx' || (!f && focusKind === 'slides')) {
          const w = focusKind === 'slides' ? ctx.focus : state.windows.find((x) => x.kind === 'slides');
          if (!w) return say('Open Slides first.', 'error') || 'nothing to export';
          return say(`Exported ${(await exporters()).exportSlides(w)}`, 'success') || 'exported pptx';
        }
        if (focusKind === 'tasks' && (!f || f === 'xlsx')) return say(`Exported ${(await exporters()).exportTasks(state.tasks)}`, 'success') || 'exported tasks';
        if (f === 'xlsx' || (!f && focusKind === 'sheet')) {
          const w = focusKind === 'sheet' ? ctx.focus : state.windows.find((x) => x.kind === 'sheet') || { title: ctx.ds?.name || 'Sheet', props: { datasetId: ctx.datasetId } };
          return say(`Exported ${(await exporters()).exportSheet(w, state)}`, 'success') || 'exported xlsx';
        }
        if (!ctx.datasetId) return 'nothing to export';
        if (f === 'csv') {
          download(`${ctx.ds.name}.csv`, exportCSV(ctx.datasetId), 'text/csv');
          return 'exported csv';
        }
        const d = getDataset(ctx.datasetId);
        if (d.table) download(`${ctx.ds.name}.csv`, exportCSV(ctx.datasetId), 'text/csv');
        download(`${ctx.ds.name}.omni.json`, JSON.stringify(serializeDatasets([ctx.datasetId])[ctx.datasetId]), 'application/json');
        say('Exported the rules (.omni.json) and the decoded CSV.', 'success');
        return 'exported';
      }
      case 'compress':
        openOrFocus('import', { datasetId: ctx.datasetId }, 'Rules report');
        return 'rules report';
      case 'stat': {
        const r = needColumn(ctx, intent.column);
        if (r.error) {
          say(r.error, 'error');
          return r.error;
        }
        const { m, col, meta } = r;
        const from = intent.from ?? 0;
        const to = Math.min(m.length, intent.to ?? m.length);
        let v;
        switch (intent.op) {
          case 'sum':
            v = m.rangeSum(from, to);
            break;
          case 'mean':
            v = m.mean(from, to);
            break;
          case 'std':
            v = m.std(from, to);
            break;
          case 'variance':
            v = m.variance(from, to);
            break;
          case 'min':
            v = m.rangeMinMax(from, to)[0];
            break;
          case 'max':
            v = m.rangeMinMax(from, to)[1];
            break;
          case 'count':
            v = to - from;
            break;
          case 'median':
            v = m.median();
            break;
          case 'quantile':
            v = m.quantile(intent.q);
            break;
          case 'kth':
            v = m.kthSmallest(Math.min(m.length - 1, intent.k));
            break;
          case 'kthLargest':
            v = m.kthSmallest(Math.max(0, m.length - 1 - intent.k));
            break;
          default:
            v = NaN;
        }
        const label = intent.op === 'quantile' ? `p${Math.round(intent.q * 100)}` : OP_LABEL[intent.op] || intent.op;
        const range = intent.from !== undefined ? ` rows ${from + 1}–${to}` : '';
        const shown = meta.type === 'date' && ['min', 'max', 'median', 'quantile', 'kth', 'kthLargest'].includes(intent.op) ? new Date(v * 86400000).toISOString().slice(0, 10) : formatNumber(v);
        const msg = `${label}(${col})${range} = ${shown}  ·  ${m.numSegments} rule segment${m.numSegments === 1 ? '' : 's'}, closed form`;
        say(msg, 'result');
        return msg;
      }
      case 'describe':
      case 'histogram':
      case 'trend':
      case 'chart': {
        const r = needColumn(ctx, intent.column);
        if (r.error) {
          say(r.error, 'error');
          return r.error;
        }
        if (intent.intent === 'chart' || intent.intent === 'histogram') {
          openOrFocus('chart', { datasetId: ctx.datasetId, column: r.col, mode: intent.intent === 'histogram' ? 'hist' : 'line' }, `Chart · ${r.col}`);
          if (intent.intent === 'histogram') {
            const h = histogram(r.m, 10);
            const peak = h.counts.indexOf(Math.max(...h.counts));
            return `histogram(${r.col}): busiest bin ${formatNumber(h.edges[peak])}–${formatNumber(h.edges[peak + 1])}`;
          }
          return `chart ${r.col}`;
        }
        openOrFocus('analysis', { datasetId: ctx.datasetId, column: r.col }, `Analysis · ${r.col}`);
        if (intent.intent === 'trend') {
          const t = trend(r.m);
          const msg = `trend(${r.col}): slope ${formatNumber(t.slope)} per row, r² ${t.r2.toFixed(3)}`;
          say(msg, 'result');
          return msg;
        }
        return `analysis ${r.col}`;
      }
      case 'forecast': {
        const r = needColumn(ctx, intent.column);
        if (r.error) {
          say(r.error, 'error');
          return r.error;
        }
        const f = forecast(r.m, intent.n);
        openOrFocus('analysis', { datasetId: ctx.datasetId, column: r.col, forecast: intent.n }, `Analysis · ${r.col}`);
        const msg = `forecast(${r.col}, next ${intent.n}): ${f.values.slice(0, 5).map((x) => formatNumber(x)).join(', ')}${intent.n > 5 ? '…' : ''}  (${f.method})`;
        say(msg, 'result');
        return msg;
      }
      case 'correlate': {
        const a = needColumn(ctx, intent.a);
        const b = needColumn(ctx, intent.b);
        if (a.error || b.error) {
          say(a.error || b.error, 'error');
          return 'error';
        }
        const rr = correlation(a.m, b.m);
        const msg = `correlation(${a.col}, ${b.col}) = ${Number.isFinite(rr) ? rr.toFixed(4) : 'n/a'}`;
        say(msg, 'result');
        return msg;
      }
      case 'groupby': {
        if (!ctx.datasetId) return 'no data';
        const by = intent.by && columnMeta(ctx.datasetId, intent.by);
        if (!by || by.type !== 'category') {
          say('Group by needs a category column, e.g. "group revenue by region".', 'error');
          return 'error';
        }
        const v = needColumn(ctx, intent.column);
        if (v.error) {
          say(v.error, 'error');
          return v.error;
        }
        const g = groupBy(getColumn(ctx.datasetId, intent.by), v.m, by.dict);
        openOrFocus('analysis', { datasetId: ctx.datasetId, column: v.col, groupBy: intent.by }, `Analysis · ${v.col} by ${intent.by}`);
        const msg = `${v.col} by ${intent.by}: ${g.slice(0, 4).map((x) => `${x.key} ${formatNumber(x.sum)}`).join(' · ')}`;
        say(msg, 'result');
        return msg;
      }
      case 'find': {
        const r = needColumn(ctx, intent.column);
        if (r.error) {
          say(r.error, 'error');
          return r.error;
        }
        const idx = r.m.indexOf(intent.value);
        if (idx < 0) {
          say(`${intent.value} is not in ${r.col}.`, 'info');
          return 'not found';
        }
        openOrFocus('sheet', { datasetId: ctx.datasetId, column: r.col, scrollTo: idx, highlight: idx, nonce: Math.random() }, undefined);
        const msg = `${intent.value} first appears in ${r.col} at row ${(idx + 1).toLocaleString('en-US')}`;
        say(msg, 'result');
        return msg;
      }
      case 'dictate': {
        if (TEXT_APPS.has(ctx.focus?.kind)) {
          const text = `${ctx.focus.props.text || ''}${ctx.focus.props.text ? ' ' : ''}${intent.content}`;
          dispatch({ type: 'props', id: ctx.focus.id, props: { text } });
          return 'dictated';
        }
        say(`Didn't catch a command in "${intent.text}". Say "help" for examples.`, 'info');
        return 'unknown';
      }
      case 'cancel':
        return 'cancelled';
      default:
        return 'unknown';
    }
  }

  /** Parse and run text; logs both. Returns the result message. */
  /**
   * Parse and run. source: 'voice' | 'hands' | 'keyboard' | 'typed'. Voice may not move space
   * and hands may not ask questions: a crossed intent is refused with a hint (no overlap).
   */
  // the suggestions on screen after a sentence Omni could not settle (NAHM), and how many in a row
  let miss = { n: 0, at: 0, text: '', options: [] };
  const clearMiss = () => {
    if (!miss.options.length && !miss.n) return;
    miss = { n: 0, at: 0, text: '', options: [] };
    emit('omni:suggest', null);
  };

  /** Run suggestion i (0-2) of the last misunderstood sentence: by a click, or by "the second one". */
  async function pickSuggestion(i, source = 'keyboard') {
    const o = miss.options[i];
    if (!o) return { result: 'no suggestion', refused: true };
    if (!o.run) {
      const msg = `Say it with the details, like "${o.example}".`;
      say(msg, 'info');
      return { result: msg, refused: true };
    }
    return runText(o.run.text || o.example, source, o.run);
  }

  async function runText(text, source = 'keyboard', forced = null) {
    const ctx = activeContext(getState());
    const picked = !forced && miss.options.length && PICK.exec(String(text).trim().replace(/[.!?]+$/, ''));
    if (picked) return pickSuggestion(PICK_N[picked[1].toLowerCase()], source);
    let intent = forced || parseCommand(text, { columns: ctx.columns });
    const channel = source === 'typed' ? 'keyboard' : source;
    let result;
    try {
      // the exact rules read most sentences; the rest go to the NAHM context engine (neural intent
      // model + app context + working memory), which either reads them or asks which was meant
      if (!concrete(intent)) {
        const { m, engine } = await loadNahm();
        const d = engine.decide(text, appContext(getState(), { columns: ctx.columns }));
        if (d.source === 'clarify' || (d.source === 'model' && RISKY.has(d.intent.intent))) {
          // not sure: show the 3 likeliest readings to pick from, or the person says it another
          // way; after MAX_TRIES misses in a row, stop guessing and ask for simple phrases
          engine.noteOutcome({ refused: true });
          const n = Date.now() - miss.at < MISS_WINDOW ? miss.n + 1 : 1;
          if (n > MAX_TRIES) {
            // stop guessing: ask for short, plain-English phrases (with how they sound)
            const near = engine.suggest(text, appContext(getState(), { columns: ctx.columns }), 2).map((o) => ({ say: o.example }));
            result = "Sorry, I still didn't get that. Please use short, simple English phrases, like \"new note\" or \"open calendar\".";
            miss = { n: 0, at: 0, text: '', options: [] };
            emit('omni:suggest', null);
            emit('omni:simple', { text, tries: n - 1, phrases: [...near, ...SIMPLE_PHRASES.filter((p) => !near.some((q) => q.say === p.say))].slice(0, 6) });
            say(result, 'info');
            emit('omni:speak', { text: result });
            dispatch({ type: 'log', entry: { source, text, intent: 'simple', result, refused: true } });
            return { intent: d.intent, result, refused: true, simple: true };
          }
          const options = engine.suggest(text, appContext(getState(), { columns: ctx.columns }), 3);
          miss = { n, at: Date.now(), text, options, tries: [...(n > 1 ? miss.tries || [] : []), text] };
          emit('omni:suggest', { text, options, attempt: n, max: MAX_TRIES });
          const list = options.map((o, i) => `${i + 1}) "${o.label}"`).join(' ');
          result = options.length ? `Did you mean ${list}? Pick one, or say it another way (try ${n} of ${MAX_TRIES}).` : `Didn't catch a command in "${text}".`;
          say(result, 'info');
          dispatch({ type: 'log', entry: { source, text, intent: 'clarify', result, refused: true } });
          return { intent: d.intent, result, refused: true, clarify: options, attempt: n };
        }
        if (d.source !== 'rules' && concrete(d.intent)) intent = { ...d.intent, nahm: d.source };
      }
      const locked = gate(intent, FEATURES);
      if (locked) {
        say(locked, 'info');
        dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result: locked, refused: true } });
        return { intent, result: locked, refused: true };
      }
      const pk = intentPack(intent.intent);
      if (pk && !packOn(getState().settings, pk)) {
        result = `"${text}" is in the ${PACK_BY_ID[pk].label}. Say "add ${pk} pack" (or open it from the apps menu).`;
        say(result, 'info');
        dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result, refused: true } });
        return { intent, result, refused: true };
      }
      if (!allowedFor(intent.intent, channel) && !(channel === 'voice' && intent.intent === 'dictate')) {
        result = channel === 'voice' ? `"${text}" is for your hands or Ctrl+K: a lattice box locks and unlocks only by hand (its finger key), never by voice.` : `"${text}" needs voice or Ctrl+K: hands move space; asking and making need words.`;
        say(result, 'info');
        dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result, refused: true } });
        return { intent, result, refused: true };
      }
      result = await run({ ...intent, source: channel });
      if (concrete(intent)) clearMiss();
      // working memory for follow-ups ("make it 4 pm", "do that again"); loads the small engine module, not the model
      if (!intent.nahm && concrete(intent)) loadNahm().then(({ engine }) => engine.remember(intent), () => {});
    } catch (e) {
      console.error(e);
      result = `error: ${e.message}`;
      say(result, 'error');
    }
    const who = whoFor(source);
    dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result: String(result ?? ''), ...(who ? { who } : {}) } });
    return { intent, result };
  }

  /**
   * A spoken sentence. While a Voice mode conversation is live, what is said goes to that window
   * (it is talk for Omnistack, not commands); otherwise it runs as one command.
   */
  const runVoice = (text) => {
    const live = getState().windows.find((w) => w.kind === 'voicemode' && w.props.live && !w.minimized);
    if (live) {
      window.dispatchEvent(new CustomEvent('omni:voicemode-heard', { detail: { id: live.id, text } }));
      return Promise.resolve({ result: 'to voice mode' });
    }
    return runText(text, 'voice');
  };

  /** Space actions from the hands rail (already hands-owned, no parsing). */
  const hand = (intent) => run(intent).then((result) => {
    const who = whoFor('hands');
    dispatch({ type: 'log', entry: { source: 'hands', text: intent.label || intent.intent, intent: intent.intent, result: String(result ?? ''), ...(who ? { who } : {}) } });
    return result;
  });

  return { run, runText, pickSuggestion, suggestions: () => miss, runVoice, hand, loadDemo, centerWorld: () => viewCenter(getState()) };
}

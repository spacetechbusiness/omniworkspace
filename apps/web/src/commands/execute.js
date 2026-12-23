/**
 * One executor for every input: voice transcripts, the command palette, gesture shortcuts and the
 * assistant window all become intents (from @omni/hands-voice parseCommand) and land here.
 */
import { parseCommand, allowedFor, intentChannel, HAND_MODES } from '@omni/hands-voice';
import { trend, forecast, correlation, groupBy, histogram } from '@omni/multiomni';
import { addCSVAsync, addVirtual, getColumn, columnMeta, getDataset, formatNumber, exportCSV, serializeDatasets, formatBytes } from '../state/datasets.js';
import { salesCSV } from '../data/demo.js';
import { api, apiBase } from '../lib/api.js';
import { viewCenter, workspaceDoc } from '../state/store.jsx';
import { meetingFromIntent, findFreeSlot, resolveDay, agenda, addDays, formatTime, formatDay, startOfDay } from '../lib/calendar.js';
import { exportDoc, exportSheet, exportSlides, exportCalendar, exportTasks, download as saveFile } from '../lib/exporters.js';
import { omniwsText, OMNIWS_MIME } from '../lib/omniws.js';
import { lifetimeLink, shareBase, takeShareBackup, LINK_MAX } from '../lib/sharelink.js';
import { EDITION, FEATURES, gate } from '../features.js';
import { planJob, newJob } from '../lib/twin.js';
import { getKey } from '../ai/keys.js';

const TEXT_APPS = new Set(['note', 'doc', 'sticky']);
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
        const hasAI = FEATURES.ai && !!getKey(state.settings.ai?.provider || 'claude');
        for (const t of picked) dispatch({ type: 'twinJob', job: newJob(t, planJob(t, { columns: ctx.columns, hasAI })) });
        openOrFocus('twin', {}, undefined);
        const msg = `Assigned ${picked.length} task${picked.length === 1 ? '' : 's'} to ${state.twin.name} (${state.twin.mode === 'auto' ? 'completes on its own' : 'waits for your approval'}).`;
        say(msg, 'success');
        return msg;
      }
      case 'twinapprove':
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
        let props = ['sheet', 'chart', 'analysis'].includes(intent.kind) && ctx.datasetId ? { datasetId: ctx.datasetId, column: ctx.column } : {};
        if (intent.kind === 'sticky') props = { color: ['amber', 'cyan', 'violet', 'lime', 'rose'][state.windows.filter((w) => w.kind === 'sticky').length % 5], text: '' };
        if (intent.kind === 'slides') props = { title: 'Untitled deck', slides: [{ title: 'Untitled deck', subtitle: 'Made in Omni Workspace', body: '' }] };
        if (intent.kind === 'lattice') return run({ intent: 'lattice', name: null });
        if (intent.kind === 'ai') props = { componentId: state.aiComponents[0]?.id || null };
        if (['calendar', 'tasks', 'assistant', 'import', 'aistudio', 'twin', 'ar3d', 'templates', 'kaggle'].includes(intent.kind)) {
          openOrFocus(intent.kind, {}, undefined);
          return `opened ${intent.kind}`;
        }
        dispatch({ type: 'open', kind: intent.kind, props });
        return `opened ${intent.kind}`;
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
        const { meeting, clash } = meetingFromIntent(intent, state.meetings, Date.now(), uid('m'));
        dispatch({ type: 'meeting', meeting });
        openOrFocus('calendar', { focusDay: startOfDay(meeting.start) }, 'Calendar');
        const rep = meeting.every ? `, every ${meeting.every} × ${meeting.count} (one rule)` : '';
        const msg = `Scheduled "${meeting.title}" ${formatDay(meeting.start)} ${formatTime(meeting.start)} for ${meeting.minutes} min${rep}${clash.length ? ` — overlaps "${clash[0].title}"` : ''}`;
        say(msg, clash.length ? 'info' : 'success');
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
        openOrFocus('assistant', {}, 'Assistant');
        return 'help';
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
        if (f === 'ics' || (!f && focusKind === 'calendar')) return say(`Exported ${exportCalendar(state.meetings)}`, 'success') || 'exported ics';
        if (f === 'docx' || (!f && TEXT_APPS.has(focusKind))) {
          const w = TEXT_APPS.has(focusKind) ? ctx.focus : state.windows.find((x) => TEXT_APPS.has(x.kind));
          if (!w) return say('Open Docs or Notepad first.', 'error') || 'nothing to export';
          return say(`Exported ${exportDoc(w)}`, 'success') || 'exported docx';
        }
        if (f === 'pptx' || (!f && focusKind === 'slides')) {
          const w = focusKind === 'slides' ? ctx.focus : state.windows.find((x) => x.kind === 'slides');
          if (!w) return say('Open Slides first.', 'error') || 'nothing to export';
          return say(`Exported ${exportSlides(w)}`, 'success') || 'exported pptx';
        }
        if (focusKind === 'tasks' && (!f || f === 'xlsx')) return say(`Exported ${exportTasks(state.tasks)}`, 'success') || 'exported tasks';
        if (f === 'xlsx' || (!f && focusKind === 'sheet')) {
          const w = focusKind === 'sheet' ? ctx.focus : state.windows.find((x) => x.kind === 'sheet') || { title: ctx.ds?.name || 'Sheet', props: { datasetId: ctx.datasetId } };
          return say(`Exported ${exportSheet(w, state)}`, 'success') || 'exported xlsx';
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
  async function runText(text, source = 'keyboard') {
    const ctx = activeContext(getState());
    const intent = parseCommand(text, { columns: ctx.columns });
    const channel = source === 'typed' ? 'keyboard' : source;
    let result;
    try {
      const locked = gate(intent, FEATURES);
      if (locked) {
        say(locked, 'info');
        dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result: locked, refused: true } });
        return { intent, result: locked, refused: true };
      }
      if (!allowedFor(intent.intent, channel) && !(channel === 'voice' && intent.intent === 'dictate')) {
        result = intentChannel(intent.intent) === 'hands' ? `"${text}" is a space action: use your hands (rail, pinch) or Ctrl+K.` : `"${text}" needs voice or Ctrl+K: hands move space, voice gives meaning.`;
        say(result, 'info');
        dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result, refused: true } });
        return { intent, result, refused: true };
      }
      result = await run(intent);
    } catch (e) {
      console.error(e);
      result = `error: ${e.message}`;
      say(result, 'error');
    }
    dispatch({ type: 'log', entry: { source, text, intent: intent.intent, result: String(result ?? '') } });
    return { intent, result };
  }

  /** Space actions from the hands rail (already hands-owned, no parsing). */
  const hand = (intent) => run(intent).then((result) => {
    dispatch({ type: 'log', entry: { source: 'hands', text: intent.label || intent.intent, intent: intent.intent, result: String(result ?? '') } });
    return result;
  });

  return { run, runText, hand, loadDemo, centerWorld: () => viewCenter(getState()) };
}

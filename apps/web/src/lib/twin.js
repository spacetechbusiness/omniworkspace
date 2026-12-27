/**
 * Digital twin: a holographic "android" avatar made from the user's photo, which works through
 * assigned tasks while the user is away. Two policies:
 *
 *   approve  The twin plans and prepares; every action that changes the workspace waits until
 *            the user is back and approves it (by click, voice "approve all", or a thumbs-up).
 *   auto     The twin completes tasks on its own and reports when the user returns.
 *
 * Everything here is pure (testable in Node). The photo never leaves the device: only the
 * stylised hologram is kept, in this browser, outside the workspace document and exports.
 */
import { parseCommand } from '@omni/hands-voice';

export const TWIN_MODES = ['approve', 'auto'];
export const AVATAR_KEY = 'omni.twin.avatar.v1';

/** Intents that only read: the twin may run them without asking even in approve mode. */
const READ_ONLY = new Set(['stat', 'describe', 'agenda', 'freeslot', 'trend', 'correlate', 'find', 'help', 'twinstatus', 'histogram', 'forecast', 'groupby']);
const NOT_WORK = new Set(['none', 'unknown', 'aiautonomy', 'dictate', 'cancel', 'twinassign', 'twinapprove', 'twinmode', 'launch', 'dock', 'hands', 'voice', 'handsens', 'ar3dmode', 'ar3dexport', 'closeall', 'reset', 'clearink', 'cleartoasts', 'clearlog', 'layout', 'template', 'aidiagram', 'kaggle', 'restorews', 'dockside']);

export const mutates = (intent) => !READ_ONLY.has(intent);

/**
 * What the twin will do for a task: run it as an Omni command (when the title reads as one, e.g.
 * "schedule a meeting with Ana friday at 3"), hand it to the AI agent, or leave it for the person.
 */
export function planJob(task, { columns = [], hasAI = false } = {}) {
  const intent = parseCommand(task.title, { columns });
  if (!NOT_WORK.has(intent.intent) && intent.confidence >= 0.6) {
    return { kind: 'command', text: task.title, intent: intent.intent, mutates: mutates(intent.intent) };
  }
  if (hasAI) {
    return {
      kind: 'ai',
      prompt: `You are my digital twin working through my to-do list while I am away. Task: "${task.title}"${task.due ? ` (due ${new Date(task.due).toDateString()})` : ''}. Do it with the workspace tools (documents, notes, slides, calendar, data). Finish with one short line saying what you did.`,
      mutates: true,
    };
  }
  return { kind: 'manual', mutates: false };
}

/** A job is the twin's work on one task. */
export function newJob(task, plan, now = Date.now()) {
  return { id: `j${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, taskId: task.id, title: task.title, plan, status: 'queued', created: now, log: [], pending: null };
}

/**
 * Presence: the person is "here" when the page is visible and there was input in the last
 * minute or a hand/face was seen by the camera in the last ten seconds.
 */
export function isPresent({ visible = true, lastInput = 0, lastSeen = 0, now = Date.now(), idleMs = 60000 } = {}) {
  return visible && (now - lastInput < idleMs || now - lastSeen < 10000);
}

/** Should a queued job start now? The twin works while you are away, or anytime if allowed. */
export function shouldStart(job, { present, workWhilePresent = false }) {
  return job.status === 'queued' && (!present || workWhilePresent);
}

/**
 * Decide the next state of a command job. Pure: returns { status, pending?, run? }.
 * run: true means "execute the command now".
 */
export function commandStep(job, { mode }) {
  if (job.plan.kind !== 'command') throw new TypeError('not a command job');
  if (mode === 'auto' || !job.plan.mutates) return { status: 'working', run: true };
  return { status: 'awaiting', pending: { type: 'command', text: job.plan.text, intent: job.plan.intent } };
}

/** Summary the twin speaks or shows when the person comes back. */
export function welcomeBack(jobs, since) {
  const recent = jobs.filter((j) => (j.updated || j.created) >= since);
  const done = recent.filter((j) => j.status === 'done').length;
  const waiting = jobs.filter((j) => j.status === 'awaiting').length;
  const failed = recent.filter((j) => j.status === 'failed').length;
  if (!done && !waiting && !failed) return null;
  const parts = [];
  if (done) parts.push(`finished ${done} task${done === 1 ? '' : 's'}`);
  if (waiting) parts.push(`${waiting} ${waiting === 1 ? 'action needs' : 'actions need'} your approval`);
  if (failed) parts.push(`${failed} could not be done`);
  return `Welcome back. While you were away I ${parts.join(', ')}.`;
}

// ---------------------------------------------------------------- the hologram (pure pixels)

/**
 * Turn a photo into a holographic android avatar. img: {data, width, height} RGBA (ImageData).
 * Luminance is posterised into bands, Sobel edges become bright "circuit" lines, the result is
 * tinted teal with scanlines, and a soft oval mask fades the background. Returns new RGBA data.
 */
export function hologram(img, { levels = 5, tint = [64, 232, 255], scan = 3 } = {}) {
  const { width: W, height: H, data } = img;
  const lum = new Float32Array(W * H);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) lum[i] = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
  // contrast stretch (2nd..98th percentile)
  const sorted = Float32Array.from(lum).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)] || 1;
  const span = Math.max(1e-3, hi - lo);
  const out = new Uint8ClampedArray(W * H * 4);
  const cx = W / 2;
  const cy = H * 0.45;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const L = Math.min(1, Math.max(0, (lum[i] - lo) / span));
      const band = Math.round(L * (levels - 1)) / (levels - 1);
      let edge = 0;
      if (x > 0 && y > 0 && x < W - 1 && y < H - 1) {
        const a = (dx, dy) => lum[(y + dy) * W + x + dx];
        const gx = -a(-1, -1) - 2 * a(-1, 0) - a(-1, 1) + a(1, -1) + 2 * a(1, 0) + a(1, 1);
        const gy = -a(-1, -1) - 2 * a(0, -1) - a(1, -1) + a(-1, 1) + 2 * a(0, 1) + a(1, 1);
        edge = Math.min(1, Math.hypot(gx, gy) * 1.6);
      }
      const v = Math.min(1, 0.15 + band * 0.6 + edge * 0.7) * (y % scan === 0 ? 0.62 : 1);
      // oval mask around the face/upper body
      const r = ((x - cx) / (W * 0.48)) ** 2 + ((y - cy) / (H * 0.6)) ** 2;
      const alpha = r < 0.7 ? 1 : r > 1 ? 0 : 1 - (r - 0.7) / 0.3;
      const p = i * 4;
      out[p] = tint[0] * v + 40 * edge;
      out[p + 1] = tint[1] * v;
      out[p + 2] = tint[2] * v;
      out[p + 3] = 255 * alpha * (0.55 + 0.45 * v);
    }
  }
  return { width: W, height: H, data: out };
}

/** Short identity code for the avatar (FNV-1a over a coarse sample): "OMNI-7F3A-11C2". */
export function twinId(img) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ img.width;
  const step = Math.max(4, Math.floor(img.data.length / 4096) * 4);
  for (let p = 0; p < img.data.length; p += step) {
    h1 = Math.imul(h1 ^ img.data[p], 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ img.data[p + 1], 0x01000193) >>> 0;
  }
  const hex = (n) => n.toString(16).toUpperCase().padStart(8, '0');
  return `OMNI-${hex(h1).slice(0, 4)}-${hex(h2).slice(0, 4)}`;
}

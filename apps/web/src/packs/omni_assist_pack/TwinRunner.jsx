import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../../state/store.jsx';
import { isPresent, shouldStart, commandStep, welcomeBack } from '../../lib/twin.js';
import { getKey } from '../../ai/keys.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';

/** Presence shared with the twin window ('omni:presence' events). */
export const presence = { present: true, force: null, since: Date.now() };

/**
 * The twin's worker. Always mounted (not tied to its window), so the twin keeps working while
 * the person is away from the screen. One job at a time.
 */
export function TwinRunner({ executor }) {
  const { dispatch, getState } = useStore();
  const ref = useMemo(() => ({ get current() { return getState(); } }), [getState]); // latest, never a render behind
  const busy = useRef(false);
  const resolvers = useRef(new Map());
  const marks = useRef({ lastInput: Date.now(), lastSeen: 0, awaySince: null });

  // ---- presence: input, visibility, and the camera seeing a hand
  useEffect(() => {
    let lastMove = 0;
    const input = (e) => {
      if (e.type === 'pointermove' && e.timeStamp - lastMove < 1000) return;
      lastMove = e.timeStamp;
      if (e.isTrusted !== false) marks.current.lastInput = Date.now();
    };
    const seen = () => (marks.current.lastSeen = Date.now());
    const evs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
    for (const e of evs) window.addEventListener(e, input, { passive: true });
    window.addEventListener('omni:hand-frame', seen);
    const tick = () => {
      const now = Date.now();
      const p = presence.force ? presence.force === 'here' : isPresent({ visible: document.visibilityState === 'visible', lastInput: marks.current.lastInput, lastSeen: marks.current.lastSeen, now });
      if (p !== presence.present) {
        presence.present = p;
        presence.since = now;
        window.dispatchEvent(new CustomEvent('omni:presence', { detail: { present: p } }));
        if (!p) marks.current.awaySince = now;
        else if (marks.current.awaySince) {
          const msg = welcomeBack(ref.current.twin.jobs, marks.current.awaySince);
          marks.current.awaySince = null;
          if (msg) {
            dispatch({ type: 'toast', text: `${ref.current.twin.name}: ${msg}`, kind: 'success' });
            if (ref.current.twin.speak && 'speechSynthesis' in window) {
              try {
                speechSynthesis.speak(new SpeechSynthesisUtterance(msg));
              } catch {}
            }
          }
        }
      }
      pump();
    };
    const iv = setInterval(tick, 1000);
    const vis = () => tick();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(iv);
      for (const e of evs) window.removeEventListener(e, input);
      window.removeEventListener('omni:hand-frame', seen);
      document.removeEventListener('visibilitychange', vis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (job, patch, line) => dispatch({ type: 'twinJob', job: { ...job, ...patch }, log: line ? [{ t: Date.now(), text: line }] : undefined });
  const finishTask = (job) => {
    const t = ref.current.tasks.find((x) => x.id === job.taskId);
    if (t && !t.done) dispatch({ type: 'task', task: { id: t.id, done: true, doneAt: Date.now(), by: 'twin' } });
  };

  async function runCommand(job) {
    const r = await executor.runText(job.plan.text, 'keyboard');
    if (r.refused) return update(job, { status: 'failed', pending: null }, r.result);
    finishTask(job);
    update(job, { status: 'done', pending: null }, String(r.result ?? 'done'));
  }

  async function start(job) {
    const s = ref.current;
    const mode = s.twin.mode;
    if (job.plan.kind === 'manual') return update(job, { status: 'manual' }, 'This one needs you (no command matched and no AI key), so I left it on your list.');
    if (job.plan.kind === 'command') {
      const step = commandStep(job, { mode });
      if (step.run) {
        update(job, { status: 'working' }, `Running “${job.plan.text}”`);
        return runCommand(job);
      }
      return update(job, { status: 'awaiting', pending: step.pending }, `Prepared “${job.plan.text}”. Waiting for your approval.`);
    }
    // AI plan (the AI code loads only when a twin actually needs it)
    const provider = s.settings.ai?.provider || 'claude';
    const key = getKey(provider);
    if (!FEATURES.ai || !key) return update(job, { status: 'manual' }, 'No AI key, so I left this one for you.');
    const [{ runAgent }, { workspaceTools, pickTools, DEFAULT_SYSTEM }, { PROVIDERS }] = await Promise.all([import('../../ai/agent.js'), import('../../ai/tools.js'), import('../../ai/providers.js')]);
    update(job, { status: 'working' }, `Working with ${PROVIDERS[provider].label}`);
    try {
      const relay = FEATURES.relay && s.settings.ai?.relay ? apiBase(s.settings) : '';
      const tools = pickTools(workspaceTools({ getState: () => ref.current, dispatch, executor }), ['workspace', 'data', 'office', 'planner']);
      let summary = '';
      await runAgent({
        provider,
        key,
        relay,
        model: s.settings.ai?.models?.[provider] || PROVIDERS[provider].model,
        effort: s.settings.ai?.effort || 'medium',
        system: `${DEFAULT_SYSTEM}\nYou act as the user's digital twin while they are away.`,
        prompt: job.plan.prompt,
        tools,
        approve:
          mode === 'auto'
            ? null
            : (call) =>
                new Promise((resolve) => {
                  resolvers.current.set(job.id, resolve);
                  update(job, { status: 'awaiting', pending: { type: 'tool', name: call.name, input: call.input } }, `Wants to run ${call.name}`);
                }),
        onEvent: (e) => {
          if (e.type === 'text') summary = e.text;
          if (e.type === 'result') update(job, {}, `${e.isError ? 'Failed' : 'Did'}: ${e.output.slice(0, 160)}`);
        },
      });
      finishTask(job);
      update(job, { status: 'done', pending: null }, summary.slice(0, 300) || 'Done.');
    } catch (e) {
      update(job, { status: 'failed', pending: null }, e.message);
    }
  }

  function pump() {
    if (busy.current) return;
    const s = ref.current;
    const job = s.twin.jobs.find((j) => shouldStart(j, { present: presence.present, workWhilePresent: s.twin.workWhilePresent || j.now }));
    if (!job) return;
    busy.current = true;
    start(job).finally(() => {
      busy.current = false;
    });
  }

  // ---- approvals: buttons in the twin window, "approve all" by voice, thumbs-up by hand
  useEffect(() => {
    const onApprove = async (e) => {
      const { all, id, yes = true } = e.detail || {};
      const waiting = ref.current.twin.jobs.filter((j) => j.status === 'awaiting' && (!id || j.id === id));
      for (const job of all || id ? waiting : waiting.slice(0, 1)) {
        if (job.pending?.type === 'tool') {
          const r = resolvers.current.get(job.id);
          resolvers.current.delete(job.id);
          if (r) {
            update(job, { status: 'working', pending: null }, yes ? 'Approved' : 'Declined that step');
            r(yes);
          } else update(job, { status: 'queued', pending: null }, 'Restarting after a reload');
        } else if (job.pending?.type === 'command') {
          if (yes) {
            update(job, { status: 'working', pending: null }, 'Approved');
            await runCommand(job);
          } else update(job, { status: 'declined', pending: null }, 'Declined');
        }
      }
    };
    const onRun = () => {
      for (const j of ref.current.twin.jobs.filter((x) => x.status === 'queued')) dispatch({ type: 'twinJob', job: { ...j, now: true } });
      setTimeout(pump, 50);
    };
    window.addEventListener('omni:twin-approve', onApprove);
    window.addEventListener('omni:twin-run', onRun);
    return () => {
      window.removeEventListener('omni:twin-approve', onApprove);
      window.removeEventListener('omni:twin-run', onRun);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

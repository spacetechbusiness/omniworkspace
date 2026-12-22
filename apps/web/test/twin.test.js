import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '@omni/hands-voice';
import { planJob, newJob, commandStep, isPresent, shouldStart, welcomeBack, hologram, twinId } from '../src/lib/twin.js';

test('twin voice commands', () => {
  assert.deepEqual(parseCommand('open my twin').kind, 'twin');
  assert.equal(parseCommand('show my digital twin').intent, 'open');
  const a = parseCommand('assign send the report to my twin');
  assert.equal(a.intent, 'twinassign');
  assert.equal(a.match, 'send the report');
  assert.equal(parseCommand('give all tasks to my avatar').match, 'all');
  assert.equal(parseCommand('approve all').intent, 'twinapprove');
  assert.equal(parseCommand('approve all').all, true);
  assert.equal(parseCommand('approve the twin').intent, 'twinapprove');
  assert.equal(parseCommand('let my twin finish without approval').mode, 'auto');
  assert.equal(parseCommand('my twin should ask me first').mode, 'approve');
  assert.equal(parseCommand('twin status').intent, 'twinstatus');
});

test('twin plans: commands run as commands, other work goes to AI or stays with the person', () => {
  const cmd = planJob({ id: 't1', title: 'schedule a review with Ana friday at 3' });
  assert.equal(cmd.kind, 'command');
  assert.equal(cmd.intent, 'schedule');
  assert.equal(cmd.mutates, true);
  assert.equal(planJob({ id: 't2', title: 'agenda for tomorrow' }).mutates, false, 'reading the agenda changes nothing');
  assert.equal(planJob({ id: 't3', title: 'think about the hiring plan' }, { hasAI: true }).kind, 'ai');
  assert.equal(planJob({ id: 't3', title: 'think about the hiring plan' }, { hasAI: false }).kind, 'manual');

  const job = newJob({ id: 't1', title: 'schedule a review with Ana friday at 3' }, cmd, 1000);
  assert.equal(job.status, 'queued');
  assert.deepEqual(commandStep(job, { mode: 'auto' }), { status: 'working', run: true });
  const wait = commandStep(job, { mode: 'approve' });
  assert.equal(wait.status, 'awaiting');
  assert.equal(wait.pending.text, 'schedule a review with Ana friday at 3');
  // read-only commands never wait
  const ro = newJob({ id: 't2', title: 'agenda for tomorrow' }, planJob({ title: 'agenda for tomorrow' }));
  assert.equal(commandStep(ro, { mode: 'approve' }).run, true);
});

test('presence: works while you are away, welcome-back summary', () => {
  const now = 1_000_000;
  assert.equal(isPresent({ visible: true, lastInput: now - 5000, now }), true);
  assert.equal(isPresent({ visible: true, lastInput: now - 120000, now }), false);
  assert.equal(isPresent({ visible: true, lastInput: 0, lastSeen: now - 2000, now }), true, 'camera saw a hand');
  assert.equal(isPresent({ visible: false, lastInput: now, now }), false);
  const q = { status: 'queued' };
  assert.equal(shouldStart(q, { present: false }), true);
  assert.equal(shouldStart(q, { present: true }), false);
  assert.equal(shouldStart(q, { present: true, workWhilePresent: true }), true);
  const msg = welcomeBack([{ status: 'done', updated: now }, { status: 'done', updated: now }, { status: 'awaiting', updated: now }], now - 10);
  assert.equal(msg, 'Welcome back. While you were away I finished 2 tasks, 1 action needs your approval.');
  assert.equal(welcomeBack([], now), null);
});

test('hologram: android-style avatar from a photo; stable identity code', () => {
  const W = 48;
  const H = 60;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y * W + x) * 4;
    const face = (x - 24) ** 2 / 200 + (y - 26) ** 2 / 320 < 1;
    data[p] = face ? 210 : 40;
    data[p + 1] = face ? 170 : 60;
    data[p + 2] = face ? 150 : 90;
    data[p + 3] = 255;
  }
  const img = { width: W, height: H, data };
  const h = hologram(img);
  assert.equal(h.data.length, data.length);
  const at = (x, y) => Array.from(h.data.slice((y * W + x) * 4, (y * W + x) * 4 + 4));
  // teal tint: blue and green dominate red in the face
  const c = at(24, 27);
  assert.ok(c[1] > c[0] && c[2] > c[0], `tint ${c}`);
  // background corners fade out
  assert.equal(at(0, 0)[3], 0);
  assert.ok(at(24, 27)[3] > 120);
  // edges of the face glow brighter than the flat interior
  const edgeY = 26 - Math.round(Math.sqrt(320)) ;
  assert.ok(at(24, edgeY)[1] >= at(24, 27)[1] * 0.9);
  assert.match(twinId(img), /^OMNI-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(twinId(img), twinId({ ...img }));
  const other = { ...img, data: data.map((v, i) => (i % 4 === 0 ? 255 - v : v)) };
  assert.notEqual(twinId(other), twinId(img));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capabilitySummary, appGuide, needsPerson, AUTONOMY_NOTE } from '../src/ai/manual.js';
import { LESSONS } from '../src/learn/content.js';

test('the agents know every feature: one line per lesson, gestures, and their tools', () => {
  const s = capabilitySummary({ tools: [{ name: 'run_command' }, { name: 'app_guide' }] });
  for (const l of LESSONS) assert.ok(s.includes(`- ${l.id}: ${l.title}`), l.id);
  assert.match(s, /Hover the orb = Unfold the apps/);
  assert.doesNotMatch(s, /snap your fingers/i);
  assert.match(s, /Your tools: run_command, app_guide/);
  assert.ok(s.length < 9000, `short enough for every prompt (${s.length})`);
});

test('app_guide: a feature in full, the voice and gesture lists, and a miss that still helps', () => {
  assert.match(appGuide('calendar'), /^Calendar|Say:/m);
  assert.match(appGuide('sign talk'), /Sign talk/i);
  assert.match(appGuide('voice'), /autonomous mode on/);
  assert.match(appGuide('gestures'), /Pinch/);
  assert.match(appGuide(''), /^Features: start \(Getting started\)/);
  assert.match(appGuide('zzzz-nothing'), /No feature called/);
});

test('autonomy: the instructions say so; deleting and connecting still wait for the person', () => {
  assert.match(AUTONOMY_NOTE, /fully autonomous/);
  const run = { mutates: true };
  assert.equal(needsPerson({ input: { command: 'new document' } }, run), false);
  assert.equal(needsPerson({ input: { command: 'delete task 3' } }, run), true);
  assert.equal(needsPerson({ input: { command: 'reset' } }, run), true);
  assert.equal(needsPerson({ input: { url: 'https://x' } }, { consent: true }), true);
  assert.equal(needsPerson({ input: { query: 'remove' } }, { mutates: false }), false, 'reading is never held');
});

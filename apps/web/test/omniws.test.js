import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCSV, getColumn } from '../src/state/datasets.js';
import { buildOmniws, omniwsText, parseOmniws } from '../src/lib/omniws.js';
import { EDITIONS, gate, unlockedIn } from '../src/features.js';

test('.omniws round trip: windows, planner, AI components, datasets as rules; secrets never written', () => {
  const csv = 'day,units\n' + Array.from({ length: 500 }, (_, i) => `${i},${3 + 2 * i}`).join('\n');
  const meta = addCSV('ap', csv);
  const state = {
    windows: [{ id: 'w1', kind: 'doc', title: 'Docs', x: 0, y: 0, w: 600, h: 400, z: 3, props: { text: '# Hi', apiKey: 'sk-should-not-leak' } }],
    camera: { x: 10, y: 20, zoom: 0.5 },
    meetings: [{ id: 'm', title: 'Standup', start: 1, minutes: 15, every: 'week', count: 500 }],
    tasks: [{ id: 't', title: 'ship', done: false }],
    aiComponents: [{ id: 'c', name: 'Analyst', provider: 'claude', model: 'claude-opus-5-5', groups: ['data'] }],
    mcpServers: [{ id: 's', name: 'Docs', url: 'https://mcp.example/mcp', token: 'secret-token' }],
    settings: { theme: 'galaxy', apiUrl: '', handMode: 'zoom' },
    datasets: { [meta.id]: meta },
  };
  const text = omniwsText(state, { edition: 'client', now: new Date('2026-12-22T10:00:00Z') });
  assert.ok(!text.includes('sk-should-not-leak') && !text.includes('secret-token'), 'no keys or tokens in the file');
  assert.ok(!text.includes('\n3,'), 'no raw CSV rows');
  assert.ok(text.length < 4000, `rules, not cells: ${text.length} bytes`);
  const back = parseOmniws(text);
  assert.equal(back.windows[0].props.text, '# Hi');
  assert.deepEqual(back.camera, { x: 10, y: 20, zoom: 0.5 });
  assert.equal(back.meetings[0].count, 500);
  assert.equal(back.aiComponents[0].name, 'Analyst');
  assert.equal(back.mcpServers[0].url, 'https://mcp.example/mcp');
  assert.equal(back.settingsPatch.theme, 'galaxy');
  assert.equal(back.nextZ, 4);
  assert.equal(back.edition, 'client');
  const ds = Object.values(back.datasets)[0];
  assert.equal(ds.rows, 500);
  assert.equal(getColumn(ds.id, 'units').rangeSum(0, 500), 3 * 500 + 2 * (499 * 500) / 2, 'dataset restored from rules');
  assert.equal(buildOmniws(state).format, 'omniws');
});

test('.omniws import rejects bad files with readable errors and drops malformed parts', () => {
  assert.throws(() => parseOmniws('nope'), /Not a JSON file/);
  assert.throws(() => parseOmniws('{"format":"other"}'), /Not an .omniws/);
  assert.throws(() => parseOmniws('{"format":"omniws","version":99}'), /newer/);
  const r = parseOmniws({ format: 'omniws', version: 1, workspace: { windows: [{ id: 'a', kind: 'doc', x: 0, y: 0, w: 1, h: 1 }, { id: 'b' }, null], mcpServers: [{ url: 'javascript:alert(1)' }], camera: { x: 'bad' } } });
  assert.equal(r.windows.length, 1);
  assert.equal(r.mcpServers.length, 0);
  assert.deepEqual(r.camera, { x: 0, y: 0, zoom: 1 });
});

test('editions: lite locks AI and data but keeps camera hands and the AR twin; client has no cloud', () => {
  const lite = EDITIONS.lite;
  assert.equal(gate({ intent: 'hands', on: true }, lite), null);
  assert.equal(gate({ intent: 'open', kind: 'twin' }, lite), null);
  assert.equal(unlockedIn('hands'), 'Lite');
  assert.match(gate({ intent: 'ask', text: 'ask ai x' }, lite), /locked in the Lite edition \(unlocked in Client\)/);
  assert.match(gate({ intent: 'open', kind: 'chart' }, lite), /locked/);
  assert.equal(gate({ intent: 'open', kind: 'doc' }, lite), null);
  assert.match(gate({ intent: 'theme', theme: 'omniverse' }, lite), /locked/);
  assert.equal(gate({ intent: 'save' }, lite), null, 'save falls back to local + .omniws');
  assert.equal(gate({ intent: 'ask' }, EDITIONS.client), null);
  assert.equal(EDITIONS.client.cloud, false);
  assert.equal(unlockedIn('whiteboard'), 'Lite');
  assert.equal(unlockedIn('relay'), 'Server');
});

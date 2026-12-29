import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenReducer, cleanScreens, allWindows, whereAmI, savedScreens, DEFAULT_PAGES, DEFAULT_SCREENS } from '../src/state/screens.js';

const base = () => ({
  pages: DEFAULT_PAGES,
  screens: DEFAULT_SCREENS,
  screenId: 's1',
  windows: [{ id: 'a', kind: 'note', z: 1 }],
  camera: { x: 5, y: 6, zoom: 1.5 },
  viewport: { w: 1000, h: 800 },
  history: [{}],
  future: [],
});
const run = (s, ...acts) => acts.reduce((st, a) => screenReducer(st, a) || st, s);

test('screens: add a screen, it starts empty; going back brings the windows and the view back', () => {
  let s = run(base(), { type: 'screenAdd' });
  assert.equal(s.screens.length, 2);
  assert.deepEqual(s.windows, []);
  assert.equal(whereAmI(s).screen.name, 'Screen 2');
  assert.equal(s.history.length, 0, 'undo does not cross screens');
  assert.equal(allWindows(s).length, 1, 'the first screen keeps its window');
  s = run(s, { type: 'screenGo', id: 's1' });
  assert.deepEqual(s.windows.map((w) => w.id), ['a']);
  assert.deepEqual(s.camera, { x: 5, y: 6, zoom: 1.5 });
  assert.equal(s.nextZ, 2);
});

test('pages: add a page (with its first screen); rename; the breadcrumb follows', () => {
  let s = run(base(), { type: 'pageAdd', name: 'Research' });
  const w = whereAmI(s);
  assert.equal(w.page.name, 'Research');
  assert.equal(w.screen.name, 'Screen 1');
  assert.equal(w.pageIndex, 1);
  s = run(s, { type: 'screenAdd' }, { type: 'screenRename', name: 'Plans' }, { type: 'pageRename', name: 'Lab' });
  assert.equal(whereAmI(s).screen.name, 'Plans');
  assert.equal(whereAmI(s).page.name, 'Lab');
  assert.equal(whereAmI(s).pageScreens.length, 2);
});

test('removing a screen or a page never loses a window', () => {
  let s = run(base(), { type: 'screenAdd' });
  s = { ...s, windows: [{ id: 'b', kind: 'doc', z: 1 }] };
  s = run(s, { type: 'screenRemove' });
  assert.equal(s.screens.length, 1);
  assert.deepEqual(s.windows.map((w) => w.id).sort(), ['a', 'b']);
  assert.equal(run(s, { type: 'screenRemove' }).screens.length, 1, 'the last screen stays');

  let p = run(base(), { type: 'pageAdd' });
  p = { ...p, windows: [{ id: 'c', kind: 'sheet', z: 1 }] };
  p = run(p, { type: 'pageRemove' });
  assert.equal(p.pages.length, 1);
  assert.deepEqual(p.windows.map((w) => w.id).sort(), ['a', 'c']);
});

test('saved screens are checked; old workspaces get one page with one screen', () => {
  assert.deepEqual(cleanScreens({}), { pages: DEFAULT_PAGES, screens: DEFAULT_SCREENS, screenId: 's1' });
  const s = run(base(), { type: 'screenAdd' });
  const saved = JSON.parse(JSON.stringify({ pages: s.pages, screens: savedScreens(s), screenId: s.screenId }));
  const back = cleanScreens(saved);
  assert.equal(back.screens.length, 2);
  assert.equal(back.screenId, s.screenId);
  assert.equal(back.screens.find((x) => x.id === 's1').windows.length, 1, 'the other screen keeps its window');
  assert.equal(back.screens.find((x) => x.id === s.screenId).windows, undefined, 'the current screen loads from windows');
  assert.equal(cleanScreens({ pages: [{ id: 'p1' }], screens: [{ id: 'x', pageId: 'nope' }] }).screens, DEFAULT_SCREENS);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickCommand, sameCommand } from '../src/input/quickvoice.js';

test('fast voice: short whole commands run from live words; anything with content waits', () => {
  for (const s of ['punch it', 'engage', 'open notes', 'open calendar', 'close calendar', 'minimize notes', 'maximize calendar', 'full screen docs', 'show apps', 'hide apps', 'undo', 'redo', 'zoom in', 'fit all', 'next screen', 'previous screen', 'voice off', 'help']) {
    assert.ok(quickCommand(s), s);
  }
  for (const s of ['new document', 'new sticky note', 'add task buy milk', 'schedule a call', 'take a note', 'add new screen', 'add new page', 'open', 'close', 'go', '', 'please open the calendar for me right now']) {
    assert.equal(quickCommand(s), null, s);
  }
});

test('fast voice: the final words of the same command are not run twice; a different command is', () => {
  const early = quickCommand('open notes');
  assert.equal(sameCommand(early, 'open notes'), true);
  assert.equal(sameCommand(early, 'Open notes.'), true);
  assert.equal(sameCommand(early, 'open calendar'), false);
  assert.equal(sameCommand(quickCommand('zoom in'), 'zoom out'), false);
  assert.equal(sameCommand(quickCommand('punch it'), 'punch it now'), true);
});

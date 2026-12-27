import { test, expect } from '@playwright/test';
import { open, run, say, state, hands, hold, settled } from './helpers.js';

// The packs, voice to action, the meeting review, new gestures, learning, themes and the virtual
// lattice, on every device.

const W = (page) => page.viewportSize().width;
const H = (page) => page.viewportSize().height;

test('minimal app: core only (notepad, sticky, tasks, calendar); packs are added by voice, menu or by opening an app', async ({ page }) => {
  await open(page, { packs: 'none' });
  await page.getByTestId('orb').click();
  await expect(page.getByTestId('dock')).toHaveClass(/open/);
  for (const k of ['note', 'sticky', 'tasks', 'calendar']) await expect(page.getByTestId(`dock-${k}`)).toBeVisible();
  await expect(page.getByTestId('dock-doc')).toHaveCount(0);
  await expect(page.getByTestId('dock-group-office')).toHaveCount(0);
  await expect(page.getByTestId('pack-add-office')).toBeVisible();

  // a pack intent while the pack is off: refused with the way to add it
  const r = await say(page, 'load demo data');
  expect(r.refused).toBe(true);
  expect(r.result).toMatch(/Office pack/);

  await say(page, 'add office pack');
  await expect(page.getByTestId('dock-group-office')).toBeVisible();
  expect((await state(page)).settings.packs.office).toBe(true);
  await page.getByTestId('pack-add-ai').click();
  await expect(page.getByTestId('dock-group-ai')).toBeVisible();

  // opening an app of a pack that is off switches its pack on
  await say(page, 'open 3d');
  await expect(page.getByTestId('window-ar3d')).toBeVisible();
  expect((await state(page)).settings.packs.ar).toBe(true);

  // the packs dialog: toggles, minimal
  await say(page, 'show packs');
  await expect(page.getByTestId('packs-dialog')).toBeVisible();
  await page.getByTestId('pack-toggle-virtual').click();
  expect((await state(page)).settings.packs.virtual).toBe(true);
  await page.getByTestId('packs-minimal').click();
  const p = (await state(page)).settings.packs;
  expect(p.ar).toBe(true); // its window is still open
  expect(p.virtual).toBeUndefined();
  await page.getByTestId('packs-close').click();
});

test('launch screen: pick packs before punching it', async ({ page }) => {
  await open(page, { packs: 'none', launch: false });
  await page.getByTestId('pack-chip-assist').click();
  await expect(page.getByTestId('pack-chip-assist')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('punch-it').click();
  expect((await state(page)).settings.packs.assist).toBe(true);
});

test('a spoken meeting opens the calendar at once and waits for review: exact day, time, zone, the words heard', async ({ page }) => {
  await open(page);
  await say(page, 'schedule a meeting with Priya tomorrow at half past 3 IST');
  await expect(page.getByTestId('window-calendar')).toBeVisible();
  const review = page.getByTestId('cal-review');
  await expect(review).toBeVisible();
  await expect(review).toContainText('Priya');
  await expect(review).toContainText('half past 3');
  await expect(page.getByTestId('cal-review-zone')).toContainText('15:30 IST');
  let s = await state(page);
  expect(s.meetings).toHaveLength(1);
  expect(s.meetings[0].status).toBe('pending');
  const d = new Date(s.meetings[0].start);
  // 15:30 in India is 10:00 UTC
  expect(d.getUTCHours() * 60 + d.getUTCMinutes()).toBe(10 * 60);

  // approve by voice
  await say(page, 'approve meeting');
  await expect(review).toHaveCount(0);
  s = await state(page);
  expect(s.meetings[0].status).toBeUndefined();
  expect(s.meetings[0].approved).toBeTruthy();

  // edit before approving: change the time, then approve
  await say(page, 'book a call with Sam on friday at 9 am');
  await page.getByTestId('cal-edit').click();
  await page.locator('[data-testid=cal-form] input[type=time]').fill('11:15');
  await page.getByTestId('cal-save').click();
  s = await state(page);
  const sam = s.meetings.find((m) => m.title.includes('Sam'));
  expect(sam.status).toBeUndefined();
  expect(new Date(sam.start).getHours()).toBe(11);

  // discard
  await say(page, 'schedule a review in 2 hours');
  await page.getByTestId('cal-reject').click();
  expect((await state(page)).meetings.filter((m) => /Review/.test(m.title))).toHaveLength(0);

  // typed (keyboard) meetings are booked at once, no review
  await run(page, 'schedule standup tomorrow at 9');
  expect((await state(page)).meetings.find((m) => m.title === 'Standup').status).toBeUndefined();
});

test('voice to action: one long sentence becomes meeting + task + note, logged; "undo that" takes the batch back', async ({ page }) => {
  await open(page);
  await page.getByTestId('toggle-action').click();
  expect((await state(page)).settings.voiceAction).toBe(true);
  await say(page, 'okay so tomorrow I have a meeting with Priya at 3 about the budget, and I need to send the slides to John before that, also note that the vendor called');
  let s = await state(page);
  expect(s.meetings).toHaveLength(1);
  expect(s.meetings[0].with).toEqual(['Priya']);
  expect(s.tasks.map((t) => t.title)).toEqual(['send the slides to John before that']);
  const log = s.windows.find((w) => w.props.voiceLog);
  expect(log.title).toBe('Voice actions');
  expect(log.props.text).toContain('meeting: The budget');
  const note = s.windows.find((w) => w.kind === 'note' && !w.props.voiceLog);
  expect(note.props.text).toContain('the vendor called');
  await say(page, 'undo that');
  s = await state(page);
  expect(s.meetings).toHaveLength(0);
  expect(s.tasks).toHaveLength(0);
  await say(page, 'action mode off');
  expect((await state(page)).settings.voiceAction).toBe(false);
});

test('notes, sticky notes, timers and the time by voice', async ({ page }) => {
  await open(page);
  await say(page, 'take a note buy milk and eggs');
  await say(page, 'write in notes that the budget is approved');
  const n = (await state(page)).windows.filter((w) => w.kind === 'note');
  expect(n).toHaveLength(1);
  expect(n[0].props.text).toBe('• buy milk and eggs\n• the budget is approved');
  await say(page, 'sticky note saying call mom');
  expect((await state(page)).windows.find((w) => w.kind === 'sticky').props.text).toBe('call mom');
  await say(page, 'set a timer for 2 seconds');
  await expect(page.getByTestId('toast').filter({ hasText: 'time is up' })).toBeVisible({ timeout: 6000 });
  const t = await say(page, 'what time is it');
  expect(t.result).toMatch(/^It is \d\d:\d\d$/);
});

test('hand signs open the core apps, thumbs up approves, swipes move focus, a clap switches action mode', async ({ page }) => {
  await open(page);
  await run(page, 'hands on');
  const x = W(page) * 0.5;
  const y = H(page) * 0.55;
  await hands(page, hold('three', x, y, 24));
  await expect(page.getByTestId('window-tasks')).toBeVisible();
  await hands(page, [...hold('open', x, y, 4), ...hold('pinky', x, y, 24)]);
  await expect(page.getByTestId('window-calendar')).toBeVisible();
  await hands(page, [...hold('open', x, y, 4), ...hold('horns', x, y, 24)]);
  await expect(page.getByTestId('window-note')).toBeVisible();
  await hands(page, [...hold('open', x, y, 4), ...hold('peace', x, y, 24)]);
  await expect(page.getByTestId('window-sticky')).toBeVisible();

  // thumbs up approves the meeting waiting for review
  await say(page, 'schedule a call with Ana tomorrow at 4 pm');
  await hands(page, [...hold('open', x, y, 4), ...hold('thumbs-up', x, y, 24)]);
  expect((await state(page)).meetings[0].status).toBeUndefined();

  // swipe: a fast open hand across the camera moves focus
  const before = (await state(page)).focusId;
  const sweep = Array.from({ length: 10 }, (_, i) => ({ pose: 'open', x: W(page) * (0.25 + i * 0.06), y }));
  await hands(page, [...hold('open', W(page) * 0.25, y, 5), ...sweep]);
  expect((await state(page)).log.some((l) => /^swipe/.test(l.text))).toBe(true);
  expect((await state(page)).focusId).not.toBe(before);

  // clap: two open hands meet
  const clap = Array.from({ length: 10 }, (_, i) => [
    { pose: 'open', x: W(page) * (0.2 + i * 0.03), y },
    { pose: 'open', x: W(page) * (0.8 - i * 0.03), y },
  ]);
  await hands(page, clap);
  expect((await state(page)).settings.voiceAction).toBe(true);
});

test('learn: the assistant teaches every feature; the gesture guide; the tour', async ({ page }) => {
  await open(page);
  await say(page, 'learn about calendar');
  await expect(page.getByTestId('window-assistant')).toBeVisible();
  await expect(page.getByTestId('lesson')).toContainText('Calendar and meetings');
  await page.getByTestId('lesson-mind').click();
  await expect(page.getByTestId('lesson')).toContainText('Mind gym');
  await say(page, 'gesture guide');
  await expect(page.getByTestId('lesson')).toContainText('Hand gestures');
  await page.getByTestId('as-tab-hands').click();
  await expect(page.getByTestId('gesture-guide')).toContainText('Swipe');
  await say(page, 'start the tour');
  await expect(page.getByTestId('tour')).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByTestId('tour-next').click();
  await page.getByTestId('tour-next').click();
  await expect(page.getByTestId('tour')).toHaveCount(0);
});

test('mind gym: remember a sequence of hand signs, say how sure you are, see how well you know yourself', async ({ page }) => {
  await open(page);
  await say(page, 'mind gym');
  await expect(page.getByTestId('mind-gym')).toBeVisible();
  await page.getByTestId('gym-start').click();
  const seq = await page.getByTestId('gym-seq').locator('[data-sign]').evaluateAll((els) => els.map((e) => e.dataset.sign));
  expect(seq.length).toBe(3);
  await expect(page.getByTestId('gym-sure')).toBeVisible({ timeout: 8000 });
  await page.getByTestId('gym-sure-5').click();
  for (const s of seq) await page.getByTestId(`gym-sign-${s}`).click();
  await expect(page.getByTestId('gym-result')).toContainText('3 of 3 right');
  await expect(page.getByTestId('gym-calibration')).toContainText('100%');
  // calm: a feeling check before and after
  await page.getByTestId('gym-mode-calm').click();
  await page.getByTestId('gym-feel-before').locator('button').nth(1).click();
  await page.getByTestId('gym-start').click();
  await page.getByTestId('gym-calm-done').click();
  await page.getByTestId('gym-feel-after').locator('button').nth(3).click();
  await expect(page.getByTestId('gym-result')).toContainText('Calmer');
});

test('universe themes: black hole, aurora, nebula, deep field', async ({ page }) => {
  await open(page);
  for (const [say_, cls] of [
    ['black hole theme', 'theme-blackhole'],
    ['aurora theme', 'theme-aurora'],
    ['nebula theme', 'theme-nebula'],
    ['deep field theme', 'theme-deepfield'],
    ['cosmic web theme', 'theme-cosmicweb'],
  ]) {
    await say(page, say_);
    await expect(page.locator('html')).toHaveClass(new RegExp(cls));
  }
  await expect(page.locator('canvas.starfield')).toHaveCount(2);
});

test('virtual omni lattice: boxes first, values by formula, storage only where values landed, checked against plain adding', async ({ page }) => {
  await open(page);
  await say(page, 'open virtual lattice');
  await expect(page.getByTestId('vl-grid')).toBeVisible();
  await expect.poll(async () => Number((await page.getByTestId('vl-count').textContent()).replace(/\D/g, '')), { timeout: 10000 }).toBeGreaterThan(5);
  await expect(page.getByTestId('vl-check')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('vl-size')).toBeVisible();
});

test('holo companion: summoned by voice, flies to the window it is working on', async ({ page }) => {
  await open(page);
  await say(page, 'companion come here');
  const c = page.getByTestId('companion');
  await expect(c).toBeVisible();
  await say(page, 'new notepad');
  const id = (await state(page)).focusId;
  await expect(c).toHaveAttribute('data-target', id);
  await say(page, 'companion stay');
  await expect(c).toHaveAttribute('data-mode', 'stay');
  await say(page, 'hide companion');
  await expect(c).toHaveCount(0);
});

test('not sure what you meant: the 3 likeliest readings to pick from; after 3 misses, simple phrases with how they sound', async ({ page }) => {
  await open(page);
  // the rules read nothing; the NAHM model is unsure, so it asks instead of guessing
  // (two sticky readings, 53 % and 44 %: neither sure enough to run; the bar is 55 %)
  const r = await run(page, 'maybe a sticky thing');
  expect(r.refused).toBe(true);
  expect(r.clarify).toHaveLength(3);
  const bar = page.getByTestId('suggest');
  await expect(bar).toBeVisible();
  await expect(page.getByTestId('suggest-try')).toHaveText('try 1 of 3');
  await expect(bar.locator('.suggest-chip')).toHaveCount(3);
  // pick one: by tapping it
  await bar.locator('[data-intent$="sticky"]').first().click();
  await expect(page.getByTestId('window-sticky')).toBeVisible();
  await expect(bar).toHaveCount(0);

  // pick by voice: "the first one" (a focused note would take free speech as dictation)
  await run(page, 'new task list');
  await run(page, 'show me');
  const first = await bar.locator('.suggest-chip').first().getAttribute('data-intent');
  expect(first).toBeTruthy();
  const picked = await say(page, 'the first one');
  expect(picked.intent.intent).not.toBe('dictate');
  await expect(bar).toHaveCount(0);
  // (the pick may have been the app tour: close it)
  if (await page.getByTestId('tour').count()) await page.getByTestId('tour-skip').click();

  // three misses in a row, then Omni stops guessing and asks for simple English phrases
  for (const [i, t] of ['the thing with the stuff', 'that one with the numbers please', 'show me'].entries()) {
    const x = await run(page, t);
    expect(x.attempt).toBe(i + 1);
    await expect(page.getByTestId('suggest-try')).toHaveText(`try ${i + 1} of 3`);
  }
  const last = await run(page, 'the thing with the stuff');
  expect(last.simple).toBe(true);
  await expect(bar).toHaveCount(0);
  const card = page.getByTestId('simple-phrases');
  await expect(card).toBeVisible();
  await expect(card).toContainText('short, simple English phrases');
  await expect(card).toContainText('KAL-un-der');
  // a simple phrase runs when tapped
  await card.getByText('“new task”').click();
  await expect(page.getByTestId('window-tasks')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('working memory: "make it 4 pm" moves the meeting just set', async ({ page }) => {
  await open(page);
  await say(page, 'schedule a meeting with Ravi tomorrow at 2 pm');
  const r = await say(page, 'make it 4 pm');
  expect(r.intent.intent).toBe('reschedule');
  const m = (await state(page)).meetings[0];
  expect(new Date(m.start).getHours()).toBe(16);
  expect(m.status).toBe('pending');
});

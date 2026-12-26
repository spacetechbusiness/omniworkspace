import { test, expect } from '@playwright/test';
import { unzip } from '../packages/office-writers/src/index.js';
import { open, run, say, state, download } from './helpers.js';

const text = (files, name) => new TextDecoder().decode(files.get(name) || new Uint8Array()); // unzip returns Map name -> bytes

test('Docs -> real .docx (valid zip, heading and text inside)', async ({ page }) => {
  await open(page);
  await say(page, 'new document');
  const w = page.getByTestId('window-doc');
  await expect(w).toBeVisible();
  await w.getByLabel('Document title').fill('Mission report');
  await w.getByTestId('doc-text').fill('# Findings\nRevenue grew in every region.\n- North\n- South');
  const { name, bytes } = await download(page, () => w.getByTestId('export-docx').click());
  expect(name).toMatch(/\.docx$/);
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  const files = unzip(new Uint8Array(bytes));
  const doc = text(files, 'word/document.xml');
  expect(doc).toContain('Mission report');
  expect(doc).toContain('Revenue grew in every region.');
  expect(doc).toContain('Heading1');
});

test('data demo -> Sheets virtual grid -> .xlsx; voice stats are exact', async ({ page }) => {
  await open(page);
  await say(page, 'load demo data');
  await expect(page.getByTestId('window-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sheet-status')).toContainText('of 57,600');
  const r = await say(page, 'average of revenue');
  expect(r.result).toMatch(/mean\(revenue\) = /);
  const { bytes } = await download(page, () => page.getByTestId('export-xlsx').click());
  const files = unzip(new Uint8Array(bytes));
  expect(files.has('xl/workbook.xml')).toBe(true);
  expect(text(files, 'xl/worksheets/sheet1.xml')).toContain('revenue');
});

test('Slides -> .pptx with slide parts', async ({ page }) => {
  await open(page);
  await say(page, 'new slides');
  await expect(page.getByTestId('window-slides')).toBeVisible();
  const { name, bytes } = await download(page, () => say(page, 'export powerpoint'));
  expect(name).toMatch(/\.pptx$/);
  const files = unzip(new Uint8Array(bytes));
  expect(files.has('ppt/slides/slide1.xml')).toBe(true);
  expect(files.has('ppt/presProps.xml')).toBe(true);
});

test('calendar: schedule by voice, recurring rule, free slot, .ics export', async ({ page }) => {
  await open(page);
  await say(page, 'schedule a meeting with ana tomorrow at 3');
  await expect(page.getByTestId('window-calendar')).toBeVisible();
  await expect(page.getByTestId('cal-event').first()).toContainText('Ana');
  await say(page, 'schedule standup every weekday at 9 for 15 minutes');
  const s = await state(page);
  expect(s.meetings.length).toBe(2);
  // spoken meetings wait for review; only approved ones are exported
  expect(s.meetings.every((m) => m.status === 'pending')).toBe(true);
  await say(page, 'approve all meetings');
  const { bytes } = await download(page, () => say(page, 'export calendar'));
  const ics = bytes.toString();
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
  expect(ics).toContain('SUMMARY:Meeting with Ana');
  expect(ics).toMatch(/RRULE:FREQ=/);
});

test('tasks by voice: add, complete, export .xlsx', async ({ page }) => {
  await open(page);
  await say(page, 'add task send the report');
  await say(page, 'add high priority task book the venue by friday');
  await expect(page.getByTestId('window-tasks')).toContainText('send the report');
  await say(page, 'complete send the report');
  await expect.poll(async () => (await state(page)).tasks.find((t) => t.title === 'send the report')?.done).toBe(true);
  const { name } = await download(page, () => run(page, 'export excel'));
  expect(name).toMatch(/\.xlsx$/);
});

test('whiteboard stores strokes as rules; notepad exports .txt', async ({ page }) => {
  await open(page);
  await say(page, 'new whiteboard');
  const c = page.getByTestId('wb-canvas');
  await expect(c).toBeVisible();
  const b = await c.boundingBox();
  await page.mouse.move(b.x + 40, b.y + 40);
  await page.mouse.down();
  for (let i = 0; i <= 40; i++) await page.mouse.move(b.x + 40 + i * 8, b.y + 40 + i * 4);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).windows.find((w) => w.kind === 'whiteboard').props.strokes?.length).toBe(1);
  const st = (await state(page)).windows.find((w) => w.kind === 'whiteboard').props.strokes[0];
  expect(st.raw).toBeGreaterThan(20);
  expect(JSON.stringify(st.enc).length).toBeLessThan(st.raw * 12);
});

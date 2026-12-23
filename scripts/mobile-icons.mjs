#!/usr/bin/env node
// Render the app icon (apps/web/public/icon.svg) into the PNG sources @capacitor/assets turns into
// every Android and iPhone icon and splash size:  node scripts/mobile-icons.mjs apps/mobile/assets
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const grad = `<defs><radialGradient id="g" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#5cc8ff"/><stop offset="1" stop-color="#0a2a4a"/></radialGradient></defs>`;
const mark = (s = 1) => `<g transform="translate(256 256) scale(${s}) translate(-256 -256)">
  <circle cx="256" cy="256" r="150" fill="url(#g)"/>
  <circle cx="256" cy="256" r="196" fill="none" stroke="#5cc8ff" stroke-width="10" stroke-dasharray="28 18" opacity="0.8"/>
  <path d="M256 150 L348 256 L256 362 L164 256 Z" fill="none" stroke="#ffb347" stroke-width="14" stroke-linejoin="round"/></g>`;
const svg = (body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">${grad}${bg ? `<rect width="512" height="512" fill="${bg}"/>` : ''}${body}</svg>`;

const jobs = [
  ['icon-only.png', 1024, svg(mark(0.92), '#04060f')],
  ['icon-foreground.png', 1024, svg(mark(0.62), null)],
  ['icon-background.png', 1024, svg('', '#04060f')],
  ['splash.png', 2732, svg(mark(0.22), '#04060f')],
  ['splash-dark.png', 2732, svg(mark(0.22), '#04060f')],
];
const browser = await chromium.launch();
for (const [name, size, s] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
  await page.screenshot({ path: `${out}/${name}`, omitBackground: true });
  await page.close();
}
await browser.close();
console.log('wrote', jobs.map((j) => j[0]).join(', '));

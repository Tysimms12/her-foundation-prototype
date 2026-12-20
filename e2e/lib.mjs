import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import http from 'node:http';

export const PORT = 4173;
export const BASE = `http://127.0.0.1:${PORT}/`;
export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
export const NOW = '2027-01-11T14:00:00-05:00';
export const TZ = 'America/New_York';
export const url = (extra = '') => `${BASE}?store=memory&tz=${TZ}&now=${encodeURIComponent(NOW)}${extra}`;

export const DEVICES = {
  'iphone-portrait': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-landscape': { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

/** Start `vite preview` on the built files and return a stop function. Only stops the process it started. */
export async function startServer() {
  const child = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    const ok = await new Promise((res) => http.get(BASE, (r) => { r.resume(); res(r.statusCode === 200); }).on('error', () => res(false)));
    if (ok) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return () => child.kill('SIGTERM');
}

export async function launch() {
  return chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
}

export async function openPage(browser, deviceName, extraUrl = '', ctxOpts = {}) {
  const ctx = await browser.newContext({ ...DEVICES[deviceName], locale: 'en-US', timezoneId: TZ, serviceWorkers: 'allow', ...ctxOpts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url(extraUrl));
  await page.getByRole('main').waitFor();
  return { ctx, page, errors };
}

export const goTab = (page, name) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click({ timeout: 8000 });

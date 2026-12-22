// Screenshots of the Day page: default, and an overnight setup with sections open (Chrome, fictional data).
import fs from 'node:fs';
import { goTab, launch, openPage, startServer } from './lib.mjs';
const out = 'review/planner-shots';
fs.mkdirSync(out, { recursive: true });
const stop = await startServer();
const browser = await launch();
try {
  for (const device of ['ipad-portrait', 'iphone-portrait']) {
    const { ctx, page, errors } = await openPage(browser, device);
    await goTab(page, 'More');
    await page.getByLabel('My day starts at').fill('14:00');
    await page.getByLabel('I wake up at').fill('16:00');
    await page.getByLabel('I go to bed at').fill('08:00');
    await goTab(page, 'Day');
    for (const name of [/Unfinished tasks/, /Household checklist/, /Financial snapshot/]) await page.getByRole('region', { name }).getByRole('heading').click();
    await page.waitForTimeout(300);
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: page.viewportSize().width, height: Math.min(h, 4200) });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/${device}-Day-overnight.png` });
    if (errors.length) console.log(device, 'ERRORS', errors);
    await ctx.close();
  }
} finally { await browser.close(); stop(); }

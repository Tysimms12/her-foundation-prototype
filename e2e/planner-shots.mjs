// Screenshots of the planner pages (Chrome, fictional data).
import fs from 'node:fs';
import { goTab, launch, openPage, startServer } from './lib.mjs';
const out = 'review/planner-shots';
fs.mkdirSync(out, { recursive: true });
const stop = await startServer();
const browser = await launch();
const only = process.argv[2];
try {
  const jobs = [
    ['iphone-portrait', 'Home'], ['iphone-portrait', 'Month'], ['iphone-portrait', 'Week'], ['iphone-portrait', 'Day'],
    ['iphone-portrait', 'Journal'], ['iphone-portrait', 'Academy'], ['iphone-portrait', 'Tasks'], ['iphone-portrait', 'More'],
    ['ipad-landscape', 'Home'], ['ipad-landscape', 'Month'], ['ipad-landscape', 'Week'], ['ipad-landscape', 'Day'],
    ['ipad-landscape', 'Journal'], ['ipad-landscape', 'Academy'],
    ['ipad-portrait', 'Day'], ['ipad-portrait', 'Week'],
  ];
  for (const [device, tab] of jobs) {
    if (only && !`${device}-${tab}`.includes(only)) continue;
    const { ctx, page, errors } = await openPage(browser, device);
    await goTab(page, tab);
    await page.waitForTimeout(300);
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: page.viewportSize().width, height: Math.min(h, 3200) });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/${device}-${tab}.png` });
    if (errors.length) console.log(device, tab, 'ERRORS', errors);
    await ctx.close();
  }
} finally { await browser.close(); stop(); }

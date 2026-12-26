// Day page in other palettes (Chrome, fictional data).
import fs from 'node:fs';
import { goTab, launch, openPage, startServer } from './lib.mjs';
const out = 'review/planner-shots';
fs.mkdirSync(out, { recursive: true });
const stop = await startServer();
const browser = await launch();
try {
  for (const name of ['Royal Heritage', 'Emerald Empire', 'Soft Power', 'Sapphire Society']) {
    const { ctx, page, errors } = await openPage(browser, 'ipad-portrait');
    await goTab(page, 'More');
    await page.getByRole('radio', { name: new RegExp(name) }).first().check({ force: true });
    await goTab(page, 'Day');
    await page.setViewportSize({ width: page.viewportSize().width, height: 1300 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/ipad-portrait-Day-${name.replace(/ /g, '')}.png` });
    if (errors.length) console.log(name, errors);
    await ctx.close();
  }
} finally { await browser.close(); stop(); }

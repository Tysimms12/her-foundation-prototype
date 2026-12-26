// Moss & Gold personal theme through the real More screen (Chrome, fictional data).
import fs from 'node:fs';
import { goTab, launch, openPage, startServer } from './lib.mjs';
const out = 'review/planner-shots';
fs.mkdirSync(out, { recursive: true });
const stop = await startServer();
const browser = await launch();
try {
  for (const [dev, tabs] of [['ipad-portrait', ['Day', 'Week', 'Journal']], ['ipad-landscape', ['Month']], ['iphone-portrait', ['Day']]]) {
    const { ctx, page, errors } = await openPage(browser, dev);
    await goTab(page, 'More');
    await page.getByText('Custom colors (optional)').click();
    await page.getByRole('button', { name: 'Use Moss & Gold' }).click();
    for (const t of tabs) {
      await goTab(page, t);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${out}/${dev}-${t}-MossGold.png` });
    }
    if (errors.length) console.log(dev, errors);
    await ctx.close();
  }
} finally { await browser.close(); stop(); }

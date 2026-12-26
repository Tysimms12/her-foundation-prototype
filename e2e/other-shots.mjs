// Academy and Home with Moss & Gold (Chrome, fictional data).
import { goTab, launch, openPage, startServer } from './lib.mjs';
const stop = await startServer();
const browser = await launch();
try {
  const { ctx, page } = await openPage(browser, 'ipad-portrait');
  await goTab(page, 'More');
  await page.getByText('Custom colors (optional)').click();
  await page.getByRole('button', { name: 'Use Moss & Gold' }).click();
  for (const t of ['Academy', 'Home']) { await goTab(page, t); await page.waitForTimeout(250); await page.screenshot({ path: `review/planner-shots/ipad-portrait-${t}-MossGold.png` }); }
  await ctx.close();
} finally { await browser.close(); stop(); }

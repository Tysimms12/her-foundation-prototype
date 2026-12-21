import fs from 'node:fs';
import { goTab, launch, openPage, startServer } from './lib.mjs';
const out = 'review/planner-shots';
const stop = await startServer(); const browser = await launch();
try {
  for (const [palette, look] of [['Melanin Luxe', 'White'], ['Melanin Luxe', 'Dark'], ['Royal Heritage', 'Dark'], ['Emerald Empire', 'White']]) {
    const { ctx, page } = await openPage(browser, 'iphone-portrait');
    await goTab(page, 'More');
    await page.locator('label.swatch', { hasText: palette }).click();
    await page.locator('label.chip', { hasText: look }).click();
    await goTab(page, 'Day');
    await page.waitForTimeout(300);
    await page.setViewportSize({ width: 390, height: 1700 });
    await page.screenshot({ path: `${out}/look-${palette.split(' ')[0]}-${look}.png` });
    await ctx.close();
  }
} finally { await browser.close(); stop(); }

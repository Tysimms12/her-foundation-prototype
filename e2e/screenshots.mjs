// Captures phone and tablet screenshots of the built app with fictional data (Chrome, not Safari).
import fs from 'node:fs';
import { goTab, launch, openPage, startServer } from './lib.mjs';

const out = 'review/screenshots';
fs.mkdirSync(out, { recursive: true });
const stop = await startServer();
const browser = await launch();
try {
  const shots = [
    ['iphone-portrait', 'home', 'Home', {}],
    ['iphone-portrait', 'tasks', 'Tasks', {}],
    ['iphone-portrait', 'money-bill-priority', 'Money', {}],
    ['iphone-portrait', 'care-score', 'Care', {}],
    ['iphone-portrait', 'more-themes-backup', 'More', {}],
    ['iphone-portrait', 'today-recovery-mode', 'Home', { mode: 'Recovery' }],
    ['iphone-portrait', 'today-large-text-200', 'Home', { fontPct: 200 }],
    ['iphone-landscape', 'home', 'Home', {}],
    ['ipad-portrait', 'home', 'Home', {}],
    ['ipad-portrait', 'money-bill-priority', 'Money', {}],
    ['ipad-landscape', 'home', 'Home', {}],
    ['ipad-landscape', 'care-score', 'Care', {}],
    ['iphone-portrait', 'more-custom-colors-preview', 'More', { custom: '#FFD700' }],
  ];
  // All eight official themes, on phone and tablet.
  const themes = ['Melanin Luxe', 'Royal Heritage', 'Ancestral Earth', 'Soft Power', 'Emerald Empire', 'Crimson Queen', 'Black Excellence', 'Sapphire Society'];
  for (const [i, name] of themes.entries()) {
    shots.push(['iphone-portrait', `theme-${i + 1}-${name.toLowerCase().replace(/ /g, '-')}`, 'Home', { palette: name }]);
    shots.push(['iphone-portrait', `day-theme-${i + 1}-${name.toLowerCase().replace(/ /g, '-')}`, 'Day', { palette: name }]);
    shots.push(['ipad-landscape', `theme-${i + 1}-${name.toLowerCase().replace(/ /g, '-')}`, 'Home', { palette: name }]);
  }
  for (const look of ['White', 'Dark']) for (const p of ['Melanin Luxe', 'Royal Heritage', 'Emerald Empire', 'Sapphire Society']) shots.push(['iphone-portrait', `day-${look.toLowerCase()}-${p.toLowerCase().replace(/ /g, '-')}`, 'Day', { palette: p, look }]);
  for (const [device, name, tab, o] of shots) {
    const { ctx, page } = await openPage(browser, device);
    if (o.palette) { await goTab(page, 'More'); await page.locator('label.swatch', { hasText: o.palette }).click(); }
    if (o.look) { await goTab(page, 'More'); await page.locator('label.chip', { hasText: o.look }).click(); }
    if (o.custom) {
      await goTab(page, 'More');
      await page.getByText('Custom colors (optional)').click();
      await page.getByLabel(/Accent, six-digit hex/).fill(o.custom);
    }
    if (o.mode) await page.locator('header label.seg', { hasText: o.mode }).click();
    if (o.fontPct) await page.addStyleTag({ content: `html{font-size:${o.fontPct}% !important}` });
    await goTab(page, tab);
    await page.evaluate(() => window.scrollTo(0, 0));
    const file = `${out}/${device}-${name}.png`;
    if (tab === 'Home' || tab === 'More' || tab === 'Day') {
      // Grow the window to the page height so the fixed bottom navigation shows at the true bottom.
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: page.viewportSize().width, height: Math.min(h, 4000) });
    }
    await page.screenshot({ path: file });
    console.log('wrote', file);
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}

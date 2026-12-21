// Measures handwriting latency in Chrome with touch events (what a generic stylus produces). Not a Safari measurement.
import { goTab, launch, openPage, startServer } from './lib.mjs';
const stop = await startServer();
const browser = await launch();
try {
  const { ctx, page } = await openPage(browser, 'ipad-portrait');
  await goTab(page, 'More');
  await page.locator('input[type=file]').setInputFiles('/tmp/bench/backup.json');
  await page.getByText('Backup restored.').waitFor();
  await goTab(page, 'Day');
  await page.getByRole('radio', { name: 'Write' }).last().check({ force: true });
  const canvas = page.locator('canvas').last();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const cdp = await ctx.newCDPSession(page);
  await page.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(e.duration))).observe({ entryTypes: ['longtask'] }); });
  const at = (x, y) => ({ x: box.x + box.width * x, y: box.y + box.height * y });
  async function stroke(n, y0, timed) {
    const lat = [];
    const pts = Array.from({ length: n }, (_, i) => at(0.05 + 0.9 * (i / n), y0 + 0.04 * Math.sin(i / 5)));
    let t = performance.now();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
    for (const q of pts.slice(1)) {
      t = performance.now();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] });
      lat.push(performance.now() - t);
    }
    t = performance.now();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const end = performance.now() - t;
    return timed ? { lat, end } : null;
  }
  const rows = process.argv[2] ?? 'backup';
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.argv[3] ?? 4) });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__lt.length = 0; });
  const res = [];
  for (let i = 0; i < 5; i++) res.push(await stroke(200, 0.5 + i * 0.05, true));
  const all = res.flatMap((r) => r.lat).sort((a, b) => a - b);
  const ends = res.map((r) => r.end);
  const lt = await page.evaluate(() => window.__lt.slice());
  const pct = (p) => all[Math.min(all.length - 1, Math.floor(all.length * p))].toFixed(1);
  console.log(`existing strokes: from ${rows} (CPU slowed ${process.argv[3] ?? 4}x); move latency ms: median ${pct(0.5)}, p95 ${pct(0.95)}, max ${all[all.length - 1].toFixed(1)}; stroke-end ms: ${ends.map((e) => e.toFixed(0)).join(', ')}; long tasks: ${lt.length} (worst ${Math.max(0, ...lt).toFixed(0)} ms)`);
  await ctx.close();
} finally { await browser.close(); stop(); }

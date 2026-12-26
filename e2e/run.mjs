// Browser checks on the built app with fictional data. Chrome stands in for Safari here: it does NOT prove iOS/iPadOS behavior.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { DEVICES, goTab, launch, openPage, startServer, url, BASE, CHROME, TZ } from './lib.mjs';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const results = [];
const record = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + detail : ''}`);
};
const TABS = ['Home', 'Month', 'Week', 'Day', 'Journal', 'Academy', 'Tasks', 'Money', 'Care', 'More'];

async function layoutProblems(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
    for (const el of document.querySelectorAll('main *, header *, nav *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Strips that are meant to scroll sideways (section tabs, month tabs, day strip, habit grid) are fine.
      let scrolls = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && a.scrollWidth > a.clientWidth) { scrolls = true; break; }
      }
      if (scrolls) continue;
      if (r.right > vw + 1 || r.left < -1) { out.push(`${el.tagName}.${el.className} outside screen: ${(el.textContent || '').slice(0, 30)}`); if (out.length > 5) break; }
    }
    return out;
  });
}

async function touchProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const sel = 'button, select, summary, input:not([type=hidden]), a[href]';
    for (const el of document.querySelectorAll(sel)) {
      const target = el.matches('input[type=radio], input[type=checkbox]') ? el.closest('label') || el : el;
      const r = target.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.top < 0 || r.right < 0) continue;
      const cs = getComputedStyle(target);
      if (cs.visibility === 'hidden') continue;
      if (r.width < 43.5 || r.height < 43.5) out.push(`${el.tagName}[${el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24)}] ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return out;
  });
}

async function axeRun(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return {
      violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length, sample: v.nodes[0]?.html.slice(0, 120), help: v.help })),
      incomplete: r.incomplete.map((v) => ({ id: v.id, count: v.nodes.length })),
    };
  });
}

const stop = await startServer();
const browser = await launch();
try {
  const version = browser.version();
  console.log(`Browser: Chrome ${version} (${CHROME}). Not Safari/WebKit.\nServing ${BASE}\n`);

  // 1. Every screen on every form factor: layout, touch targets, axe.
  for (const device of Object.keys(DEVICES)) {
    const { ctx, page, errors } = await openPage(browser, device);
    for (const tab of TABS) {
      await goTab(page, tab);
      const label = `${device} / ${tab}`;
      const lp = await layoutProblems(page);
      record(`layout fits screen: ${label}`, lp.length === 0, lp.join('; '));
      const tp = await touchProblems(page);
      record(`touch targets >= 44px: ${label}`, tp.length === 0, tp.slice(0, 4).join('; '));
      const ax = await axeRun(page);
      const serious = ax.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      record(`axe no serious/critical: ${label}`, serious.length === 0, serious.map((v) => `${v.id}(${v.count}) ${v.sample}`).join(' | '));
      const minor = ax.violations.filter((v) => !['serious', 'critical'].includes(v.impact));
      if (minor.length) console.log(`      note: axe minor/moderate on ${label}: ${minor.map((v) => `${v.id}(${v.count})`).join(', ')}`);
      if (ax.incomplete.length) console.log(`      note: axe could not decide on ${label}: ${ax.incomplete.map((v) => `${v.id}(${v.count})`).join(', ')}`);
    }
    // bottom nav does not hide content: last card can scroll above the nav
    await goTab(page, 'Home');
    // Day page with every tap-to-open section and the Add menu open (axe, layout, touch targets).
    await goTab(page, 'Day');
    await page.evaluate(() => document.querySelectorAll('.shell details').forEach((d) => { d.open = true; }));
    {
      const label = `${device} / Day (sections open)`;
      const lp = await layoutProblems(page);
      record(`layout fits screen: ${label}`, lp.length === 0, lp.join('; '));
      const tp = await touchProblems(page);
      record(`touch targets >= 44px: ${label}`, tp.length === 0, tp.slice(0, 4).join('; '));
      const ax = await axeRun(page);
      const serious = ax.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      record(`axe no serious/critical: ${label}`, serious.length === 0, serious.map((v) => `${v.id}(${v.count}) ${v.sample}`).join(' | '));
    }
    const clear = await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      const nav = document.querySelector('nav.tabs').getBoundingClientRect();
      const last = [...document.querySelectorAll('main .card')].pop().getBoundingClientRect();
      // Phone: the section tabs are a strip along the bottom. Tablet: they run down the right edge, so content must stop left of them.
      return nav.width > window.innerWidth * 0.6 ? last.bottom <= nav.top + 1 : last.right <= nav.left + 1;
    });
    record(`last card clears the section tabs: ${device}`, clear);
    record(`no browser errors: ${device}`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }

  // 2. Large text (browser font-size scaling stands in for iOS Dynamic Type; the real setting is untested).
  for (const [pct, device] of [[150, 'iphone-portrait'], [200, 'iphone-portrait'], [300, 'iphone-portrait'], [200, 'ipad-portrait']]) {
    const { ctx, page } = await openPage(browser, device);
    await page.addStyleTag({ content: `html{font-size:${pct}% !important}` });
    for (const tab of TABS) {
      await goTab(page, tab);
      const lp = await layoutProblems(page);
      record(`large text ${pct}%: ${device} / ${tab}`, lp.length === 0, lp.join('; '));
    }
    await goTab(page, 'Home');
    const navOk = await page.evaluate(() => {
      const nav = document.querySelector('nav.tabs').getBoundingClientRect();
      return nav.width > window.innerWidth * 0.6 ? nav.height < window.innerHeight * 0.45 : nav.width < window.innerWidth * 0.4;
    });
    record(`large text ${pct}%: section tabs leave room for content: ${device}`, navOk);
    await ctx.close();
  }

  // 3. All eight palettes, rendered: axe color contrast on Today and More.
  {
    const { ctx, page } = await openPage(browser, 'iphone-portrait');
    await goTab(page, 'More');
    const names = await page.locator('input[name=palette]').evaluateAll((els) => els.map((e) => e.closest('label').textContent.trim()));
    for (const name of names) {
      await goTab(page, 'More');
      await page.locator('label.swatch', { hasText: name }).click({ timeout: 8000 });
      for (const look of ['White', 'Dark']) {
        await goTab(page, 'More');
        await page.locator('label.chip', { hasText: look }).click({ timeout: 8000 });
        for (const tab of ['More', 'Home', 'Day', 'Month', 'Journal']) {
          await goTab(page, tab);
          const ax = await axeRun(page);
          const contrast = ax.violations.filter((v) => v.id === 'color-contrast');
          record(`rendered contrast, ${name} / ${look} / ${tab}`, contrast.length === 0, contrast.map((v) => v.sample).join(' | '));
        }
      }
      await goTab(page, 'More');
      await page.locator('label.chip', { hasText: 'White' }).click({ timeout: 8000 });
    }
    await ctx.close();
  }

  // 4. Persistence and offline (real IndexedDB + service worker, fictional data). Fixed clock via ?now so the day does not change.
  {
    const ctx = await browser.newContext({ ...DEVICES['ipad-portrait'], locale: 'en-US', timezoneId: TZ, serviceWorkers: 'allow' });
    const page = await ctx.newPage();
    const real = `${BASE}?tz=${TZ}&now=${encodeURIComponent('2027-01-11T14:00:00-05:00')}`;
    await page.goto(real);
    await page.getByRole('main').waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await page.getByRole('main').waitFor();
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    record('service worker controls the page after first load', controlled);
    await page.getByRole('region', { name: 'Top three' }).getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Move down: Send the sample timesheet' }).click();
    await page.getByRole('button', { name: 'Done: Plan the week of meals' }).click();
    await page.waitForTimeout(400);
    await ctx.setOffline(true);
    await page.reload();
    await page.getByRole('main').waitFor();
    const order = await page.locator('[data-card=top3] ol li .grow').allInnerTexts();
    record('reload while offline still opens the app', order.length === 3);
    record('top-three order survives reload and offline', /clinic/.test(order[0]) && /timesheet/.test(order[1]), order.join(' > '));
    record('completed item survives reload', /done/.test(order[2]), order[2]);
    await page.getByRole('radio', { name: 'Recovery' }).check({ force: true });
    await page.waitForTimeout(300);
    await page.reload();
    await page.getByRole('main').waitFor();
    record('mode choice survives reload', await page.getByRole('radio', { name: 'Recovery' }).isChecked());
    const persisted = await page.evaluate(async () => ({ persisted: navigator.storage?.persisted ? await navigator.storage.persisted() : 'n/a' }));
    console.log(`      note: storage.persisted() in Chrome = ${persisted.persisted} (Safari behavior is untested)`);
    await ctx.setOffline(false);
    await ctx.close();
  }

  // 4a. Handwriting: any pointer (a generic stylus looks like a finger) draws in Write mode and the ink survives reload and offline.
  {
    const ctx = await browser.newContext({ ...DEVICES['ipad-portrait'], locale: 'en-US', timezoneId: TZ, serviceWorkers: 'allow' });
    const page = await ctx.newPage();
    await page.goto(`${BASE}?tz=${TZ}&now=${encodeURIComponent('2027-01-11T14:00:00-05:00')}`);
    await page.getByRole('main').waitFor();
    await goTab(page, 'Month');
    await page.getByRole('radio', { name: 'Write' }).first().check({ force: true });
    const canvas = page.locator('canvas').first();
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    // Touch-style pointer drag (what the generic stylus produces).
    const cdp = await ctx.newCDPSession(page);
    const pts = [[0.2, 0.3], [0.3, 0.35], [0.4, 0.3], [0.5, 0.4], [0.6, 0.35]].map(([x, y]) => ({ x: box.x + box.width * x, y: box.y + box.height * y }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
    for (const q of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [q] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(500);
    const hasInk = async () => {
      await goTab(page, 'Month');
      await page.getByRole('radio', { name: 'Write' }).first().check({ force: true });
      return page.getByRole('button', { name: 'Undo' }).first().isEnabled();
    };
    record('handwriting: a touch-style drag in Write mode makes a stroke (Undo becomes available)', await page.getByRole('button', { name: 'Undo' }).first().isEnabled());
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await page.getByRole('main').waitFor();
    record('handwriting: ink is still there after a reload', await hasInk());
    await ctx.setOffline(true);
    await page.reload();
    await page.getByRole('main').waitFor();
    record('handwriting: ink is still there after an offline reload', await hasInk());
    await ctx.setOffline(false);
    await ctx.close();
  }

  // 4b. Selected state is not color alone, and progress indicators are real elements.
  {
    const { ctx, page } = await openPage(browser, 'iphone-portrait');
    const mark = await page.evaluate(() => getComputedStyle(document.querySelector('header .seg.on'), '::before').content);
    record('selected mode shows a check mark, not just a color', /✓/.test(mark), mark);
    const progress = await page.locator('[data-card=top3] progress').count();
    record('top-three progress indicator is a labelled progress element', progress === 1);
    await goTab(page, 'More');
    const sw = await page.evaluate(() => getComputedStyle(document.querySelector('label.swatch.on'), '::after').content);
    record('selected palette shows a check mark', /✓/.test(sw), sw);
    await ctx.close();
  }

  // 4c. Moss & Gold (Ty's personal custom theme) and the soft-luxury details, rendered: layout, touch targets, axe color contrast.
  for (const device of ['ipad-portrait', 'iphone-portrait']) {
    const { ctx, page } = await openPage(browser, device);
    await goTab(page, 'More');
    await page.getByText('Custom colors (optional)').click();
    await page.getByRole('button', { name: 'Use Moss & Gold' }).click();
    for (const tab of ['Home', 'Day', 'Week', 'Month', 'Journal', 'Academy', 'More']) {
      await goTab(page, tab);
      const label = `Moss & Gold ${device} / ${tab}`;
      const lp = await layoutProblems(page);
      record(`layout fits screen: ${label}`, lp.length === 0, lp.join('; '));
      const tp = await touchProblems(page);
      record(`touch targets >= 44px: ${label}`, tp.length === 0, tp.slice(0, 4).join('; '));
      const ax = await axeRun(page);
      const serious = ax.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      record(`axe no serious/critical: ${label}`, serious.length === 0, serious.map((v) => `${v.id}(${v.count}) ${v.sample}`).join(' | '));
    }
    await ctx.close();
  }

  // 5. Keyboard: tab order reaches the nav, and a key press operates a control.
  {
    const { ctx, page } = await openPage(browser, 'ipad-landscape');
    await page.keyboard.press('Tab');
    const skipFocused = await page.evaluate(() => document.activeElement?.textContent === 'Skip to content');
    record('keyboard: first Tab stop is the skip link', skipFocused);
    await page.getByRole('region', { name: 'Top three' }).getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Move down: Send the sample timesheet' }).focus();
    await page.keyboard.press('Enter');
    const order = await page.locator('[data-card=top3] ol li .grow').allInnerTexts();
    record('keyboard: Enter reorders the top three', /clinic/.test(order[0]));
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}

const failed = results.filter((r) => !r.pass);
fs.mkdirSync('review', { recursive: true });
fs.writeFileSync('review/e2e-results.json', JSON.stringify({ browser: 'Chrome (not Safari/WebKit)', results }, null, 2));
console.log(`\n${results.length - failed.length} of ${results.length} browser checks passed.`);
if (failed.length) {
  console.log('Failed:');
  for (const f of failed) console.log(' -', f.name, '::', f.detail);
}
process.exit(failed.length ? 1 : 0);

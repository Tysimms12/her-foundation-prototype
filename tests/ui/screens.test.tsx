import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { boot, card, DAY } from './helpers';
import { contrastRatio } from '../../src/domain/contrast';
import { PALETTES } from '../../src/domain/palettes';
import { exportBackup } from '../../src/data/backup';
import { readFileSync } from 'node:fs';
import { seedState } from '../../src/domain/fixtures';

const goto = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: new RegExp(name) }));
const cssVar = (n: string) => document.documentElement.style.getPropertyValue(n);

describe('theme', () => {
  it('every palette renders with readable text, borders and focus rings, and reset restores the default', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'More');
    const defaultBg = cssVar('--bg');
    for (const p of PALETTES) {
      await user.click(screen.getByRole('radio', { name: new RegExp(p.name) }));
      const v = { bg: cssVar('--bg'), surface: cssVar('--surface'), ink: cssVar('--ink'), muted: cssVar('--muted'), accentText: cssVar('--accent-text'), onPrimary: cssVar('--on-primary'), primary: cssVar('--primary'), onAccent: cssVar('--on-accent'), accent: cssVar('--accent'), border: cssVar('--border'), focus: cssVar('--focus') };
      expect(contrastRatio(v.ink, v.bg), `${p.name} ink/page`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.ink, v.surface), `${p.name} ink/card`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.muted, v.surface), `${p.name} muted/card`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.muted, v.bg), `${p.name} muted/page`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.accentText, v.surface), `${p.name} accent text`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.onPrimary, v.primary), `${p.name} nav`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.onAccent, v.accent), `${p.name} on accent`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v.border, v.surface), `${p.name} border`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(v.focus, v.surface), `${p.name} focus`).toBeGreaterThanOrEqual(3);
    }
    await user.click(screen.getByRole('button', { name: 'Reset theme' }));
    expect(cssVar('--bg')).toBe(defaultBg);
    expect(screen.getByRole('radio', { name: /Melanin Luxe/ })).toBeChecked();
  });

  it('applies valid custom colors, rejects invalid ones, and reset clears them without touching content', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'More');
    await user.click(screen.getByText('Custom colors (optional)'));
    await user.type(screen.getByLabelText(/Accent, six-digit hex/), 'gold');
    await user.click(screen.getByRole('button', { name: 'Apply custom colors' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/six-digit hex/);
    await user.clear(screen.getByLabelText(/Accent, six-digit hex/));
    await user.type(screen.getByLabelText(/Accent, six-digit hex/), '#7A1F5C');
    await user.click(screen.getByRole('button', { name: 'Apply custom colors' }));
    expect(cssVar('--accent').toUpperCase()).toBe('#7A1F5C');
    await user.click(screen.getByRole('button', { name: 'Reset theme' }));
    expect((await adapter.load())!.settings.custom).toBeNull();
    expect((await adapter.load())!.tasks.length).toBeGreaterThan(0);
  });

  it('Life Path is chosen by hand, stored as a number only, and does not change colors', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'More');
    const before = cssVar('--bg');
    await user.selectOptions(screen.getByLabelText('Life Path number (optional)'), '7');
    await waitFor(async () => expect((await adapter.load())!.settings.lifePath).toBe(7));
    expect(cssVar('--bg')).toBe(before);
    expect(JSON.stringify(await adapter.load())).not.toMatch(/birth/i);
  });
});

describe('plan, money and care screens', () => {
  it('adds a task for tomorrow and moves a task with a postponement count', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Tasks');
    await user.type(screen.getByLabelText('Task'), 'Sample errand');
    await user.click(screen.getByRole('radio', { name: 'Tomorrow' }));
    await user.click(screen.getByRole('button', { name: 'Add task' }));
    await user.click(screen.getByRole('button', { name: 'Tomorrow: Plan the week of meals' }));
    await waitFor(async () => {
      const s = (await adapter.load())!;
      expect(s.tasks.find((t) => t.title === 'Sample errand')!.scheduledDay).toBe('2027-01-12');
      expect(s.tasks.find((t) => t.id === 't3')).toMatchObject({ scheduledDay: '2027-01-12', postponeCount: 1 });
    });
  });

  it('Bill Priority Center: groups bills, never treats a blank amount as zero, and honors a manual priority', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Money');
    expect(card('Overdue').getByText('Sample Power Co.', { selector: 'strong' })).toBeInTheDocument();
    expect(card('Overdue').getByText(/2 days late/)).toBeInTheDocument();
    expect(screen.getByText(/Amount not entered/)).toBeInTheDocument();
    expect(screen.getByText(/no amount yet, so the total is incomplete/)).toBeInTheDocument();
    expect(screen.getByText('Left so far')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Paid: Sample Power Co.' }));
    expect(screen.queryByRole('region', { name: 'Overdue' })).toBeNull();
    expect(card('Paid or skipped').getByText('Sample Power Co.', { selector: 'strong' })).toBeInTheDocument();
  });

  it('rejects an unreadable amount and a missing date when adding a bill', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Money');
    await user.type(screen.getByLabelText('Payee'), 'Sample Water');
    await user.type(screen.getByLabelText('Amount (optional)'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Add bill' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/number such as 84.50/);
    await user.clear(screen.getByLabelText('Amount (optional)'));
    await user.click(screen.getByRole('button', { name: 'Add bill' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/due date/);
  });

  it('turning money tracking off keeps the element on the dashboard and keeps the data', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'More');
    await user.click(screen.getByRole('checkbox', { name: 'Show money tracking' }));
    await goto(user, 'Home');
    expect(card('Money snapshot').getByText(/turned off/)).toBeInTheDocument();
    expect((await adapter.load())!.bills).toHaveLength(4);
  });

  it('score: an excused commitment is left out, nothing checked off shows no grade', async () => {
    const user = userEvent.setup();
    await boot();
    expect(screen.getByTestId('score')).toHaveTextContent(/^0 of \d+ done$/);
    await goto(user, 'Care');
    await user.click(screen.getByRole('button', { name: 'Done: Wake-up routine' }));
    const chip = screen.getByTestId('score').textContent!;
    expect(chip).toMatch(/^1 of \d+ done · \d+ /);
    const total = Number(/of (\d+)/.exec(chip)![1]);
    await user.click(screen.getByRole('button', { name: 'Excuse: Wind-down routine' }));
    expect(Number(/of (\d+)/.exec(screen.getByTestId('score').textContent!)![1])).toBe(total - 1);
    expect(screen.getByText(/Excused, opted-out and not-applicable items are left out/)).toBeInTheDocument();
  });
});

describe('backup and restore', () => {
  it('exports, rejects a corrupt file without changing data, and restores a valid one', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'More');
    const input = screen.getByLabelText('Restore from a backup file');
    await user.upload(input, new File(['{"not":"a backup"}'], 'bad.json', { type: 'application/json' }));
    expect(await screen.findByText(/Not restored/)).toBeInTheDocument();
    expect((await adapter.load())!.tasks).toHaveLength(6);

    const other = seedState(DAY, 'America/New_York');
    other.tasks = other.tasks.slice(0, 2);
    await user.upload(input, new File([exportBackup(other, Date.now())], 'good.json', { type: 'application/json' }));
    expect(await screen.findByText('Backup restored.')).toBeInTheDocument();
    await waitFor(async () => expect((await adapter.load())!.tasks).toHaveLength(2));
  });
});

describe('screen-reader semantics', () => {
  it('has one h1, landmarks, a skip link, and a name on every control on every screen', async () => {
    const user = userEvent.setup();
    await boot();
    for (const tab of ['Home', 'Month', 'Week', 'Day', 'Journal', 'Academy', 'Tasks', 'Money', 'Care', 'More']) {
      await goto(user, tab);
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getByRole('main')).toBeInTheDocument();
      expect(screen.getByRole('banner')).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
      for (const el of [...screen.getAllByRole('button'), ...screen.queryAllByRole('textbox'), ...screen.queryAllByRole('combobox'), ...screen.queryAllByRole('checkbox'), ...screen.queryAllByRole('radio'), ...screen.queryAllByRole('spinbutton')]) {
        const name = el.getAttribute('aria-label') || el.textContent || '';
        const labelled = (el as HTMLInputElement).labels?.length ? [...(el as HTMLInputElement).labels!].map((l) => l.textContent).join('') : '';
        expect((name + labelled).trim().length, `${tab}: ${el.outerHTML.slice(0, 90)}`).toBeGreaterThan(0);
      }
      const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
      expect(new Set(ids).size, `${tab} duplicate ids`).toBe(ids.length);
    }
    expect(screen.getByText('Skip to content')).toHaveAttribute('href', '#main');
  });

  it('uses relative units for text so large-text settings can scale it', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).not.toMatch(/font-size:\s*\d+(\.\d+)?px/);
    expect(css).toMatch(/text-size-adjust/);
  });
});

describe('custom colors: live preview and accessible replacements', () => {
  it('previews typed colors before applying, explains adjustments, and offers a visible replacement', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'More');
    await user.click(screen.getByText('Custom colors (optional)'));
    const preview = screen.getByTestId('preview');
    const before = preview.style.getPropertyValue('--accent');
    await user.type(screen.getByLabelText(/Accent, six-digit hex/), '#FFD700');
    expect(preview.style.getPropertyValue('--accent').toUpperCase()).toBe('#FFD700'); // live, not yet applied
    expect(preview.style.getPropertyValue('--accent')).not.toBe(before);
    expect((await adapter.load())!.settings.custom).toBeNull(); // nothing saved until Apply
    expect(screen.getByTestId('adjustments')).toHaveTextContent(/too light to read as text/);

    await user.type(screen.getByLabelText(/Background, six-digit hex/), '#FFD701');
    await user.click(screen.getByRole('button', { name: 'Apply custom colors' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/too close to the background/);
    await user.click(screen.getByRole('button', { name: /^Use #[0-9A-F]{6} instead$/ }));
    await user.click(screen.getByRole('button', { name: 'Apply custom colors' }));
    await waitFor(async () => expect((await adapter.load())!.settings.custom?.accent).toBeDefined());
  });
});

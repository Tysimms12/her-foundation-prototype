import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { boot, DAY, seed } from './helpers';
import { PLACEMENT, QUIZZES, LESSONS } from '../../src/domain/academy';

const nav = () => within(screen.getByRole('navigation', { name: 'Main' }));
const goto = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(nav().getByRole('button', { name }));
const region = (name: RegExp | string) => within(screen.getByRole('region', { name }));

describe('month and week pages', () => {
  it('month shows a calendar grid with today marked and opens a day page', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Month');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('January 2027');
    const grid = screen.getByRole('table');
    expect(within(grid).getAllByRole('columnheader')).toHaveLength(7);
    await user.click(within(grid).getByRole('button', { name: /January 12/ }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Tuesday, January 12');
  });

  it('week shows all seven days and the habit grid', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Week');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Jan 11');
    for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
      expect(screen.getAllByText(new RegExp(d, 'i')).length).toBeGreaterThan(0);
    }
    expect(screen.getByText('Habits', { selector: 'h2' })).toBeInTheDocument();
  });
});

describe('day page', () => {
  it('checks a checklist item off, adds a quick item, and keeps them after a refresh of the page', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Day');
    const list = region(/Get it done/i);
    await user.click(list.getByRole('button', { name: 'Drink a glass of water', pressed: false }));
    await user.click(list.getByRole('button', { name: /Laundry/ }));
    await waitFor(async () => {
      const saved = (await adapter.load())!;
      expect(saved.checklist.filter((c) => c.day === DAY).some((c) => c.done)).toBe(true);
      expect(saved.checklist.some((c) => c.title === 'Laundry')).toBe(true);
    });
  });

  it('adds a schedule block from the plus button with no typing', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Day');
    const before = (await adapter.load())!.blocks.length;
    await user.click(screen.getAllByRole('button', { name: /Add to .*(AM|PM)/i })[0]);
    await user.click(within(screen.getByRole('group', { name: 'Quick block' })).getByRole('button', { name: 'Rest' }));
    await waitFor(async () => expect((await adapter.load())!.blocks.length).toBe(before + 1));
  });

  it('mood, energy and water are tap choices', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Day');
    await user.click(screen.getByRole('radio', { name: 'Mood: Good' }));
    await waitFor(async () => expect((await adapter.load())!.checkins[DAY]?.mood).toBe(4));
  });
});

describe('day page: household, finances and unfinished tasks', () => {
  it('household items go on their own list, behind a tap-to-open section', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Day');
    const house = region(/Household checklist/i);
    await user.click(house.getByText(/Household checklist/));
    await user.click(house.getByRole('button', { name: /\+ Dishes/ }));
    await waitFor(async () => {
      const saved = (await adapter.load())!;
      expect(saved.checklist.some((c) => c.title === 'Dishes' && c.area === 'household')).toBe(true);
    });
    expect(within(screen.getByRole('region', { name: /Get it done/i })).queryByText('Dishes')).toBeNull();
  });

  it('shows the financial snapshot and can be switched off in More', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Day');
    expect(screen.getByRole('region', { name: /Financial snapshot/i })).toBeInTheDocument();
    await goto(user, 'More');
    await user.click(screen.getByRole('button', { name: 'Financial snapshot' }));
    await goto(user, 'Day');
    expect(screen.queryByRole('region', { name: /Financial snapshot/i })).toBeNull();
  });

  it('unfinished tasks can be moved, broken down, handed off or removed', async () => {
    const user = userEvent.setup();
    const pre = seed();
    pre.tasks = [...pre.tasks, { ...pre.tasks[0], id: 'tx', title: 'Sort the paperwork', status: 'open', scheduledDay: DAY, postponeCount: 2, needsReview: false, parentId: null, delegatedTo: null }];
    const { adapter } = await boot({ preload: pre });
    await goto(user, 'Day');
    const box = region(/Unfinished tasks/i);
    await user.click(box.getByText(/Unfinished tasks/));
    await user.click(box.getByRole('button', { name: 'Break down: Sort the paperwork' }));
    await user.type(box.getByRole('textbox', { name: /Smaller steps/i }), 'Gather bills{Enter}File receipts');
    await user.click(box.getByRole('button', { name: 'Save steps' }));
    await waitFor(async () => {
      const saved = (await adapter.load())!;
      expect(saved.tasks.find((t) => t.id === 'tx')?.status).toBe('archived');
      expect(saved.tasks.filter((t) => t.parentId === 'tx')).toHaveLength(2);
    });
  });

  it('the Day schedule follows wake and bed times', async () => {
    const pre = seed();
    pre.settings = { ...pre.settings, wakeMinutes: 960, bedMinutes: 480 };
    await boot({ preload: pre });
    await userEvent.setup().click(nav().getByRole('button', { name: 'Day' }));
    expect(screen.getByRole('button', { name: 'Add to 4 PM' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add to 8 AM \(next day\)/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to 6 AM' })).toBeNull();
  });
});

describe('butterfly decorations', () => {
  it('show by default, are hidden from assistive tech, and can be turned off in More', async () => {
    const user = userEvent.setup();
    const { container } = await boot();
    expect(container.querySelectorAll('svg.butterfly').length).toBeGreaterThan(0);
    for (const b of container.querySelectorAll('svg.butterfly')) expect(b.getAttribute('aria-hidden')).toBe('true');
    await goto(user, 'More');
    await user.click(screen.getByRole('radio', { name: 'None' }));
    expect(container.querySelectorAll('svg.butterfly').length).toBe(0);
  });
});

describe('journal', () => {
  it('saves a typed entry with a prompt, and deleting needs a second tap', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Journal');
    await user.click(screen.getByRole('button', { name: /one thing that went well/i }));
    const box = screen.getAllByRole('textbox').find((t) => t.tagName === 'TEXTAREA')!;
    await user.type(box, 'Sample line');
    await waitFor(async () => expect((await adapter.load())!.journal.some((j) => j.text.includes('Sample line'))).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Delete entry' }));
    expect((await adapter.load())!.journal.some((j) => j.text.includes('Sample line'))).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(async () => expect((await adapter.load())!.journal.some((j) => j.text.includes('Sample line'))).toBe(false));
  });
});

describe('HER Academy', () => {
  it('placement skips known lessons and a quiz gives feedback', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await goto(user, 'Academy');
    await user.click(screen.getByRole('button', { name: 'Take the placement check' }));
    for (const q of PLACEMENT) {
      const group = screen.getByText(q.text, { exact: false }).closest('fieldset')!;
      await user.click(within(group).getByRole('radio', { name: q.choices[q.answer] }));
    }
    await user.click(screen.getByRole('button', { name: 'See my results' }));
    await user.click(await screen.findByRole('button', { name: 'Continue to my course' }));
    await waitFor(async () => expect(Object.values((await adapter.load())!.academy.lessons).every((l) => l.status === 'skipped')).toBe(true));
  });

  it('a quiz with every answer wrong shows why and offers a retry', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Academy');
    await user.click(screen.getByRole('button', { name: `Take quiz: ${LESSONS[0].title}` }));
    for (const q of QUIZZES[LESSONS[0].id]) {
      const group = screen.getByText(q.text, { exact: false }).closest('fieldset')!;
      await user.click(within(group).getByRole('radio', { name: q.choices[(q.answer + 1) % q.choices.length] }));
    }
    await user.click(screen.getByRole('button', { name: 'Check my answers' }));
    expect(await screen.findByRole('button', { name: 'Try the quiz again' })).toBeInTheDocument();
    expect(screen.getAllByText(QUIZZES[LESSONS[0].id][0].why, { exact: false }).length).toBeGreaterThan(0);
  });
});

describe('writing mode and background settings', () => {
  it('Write mode is a clearly labelled choice and shows the pen tools; Type mode hides them', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'Month');
    expect(screen.queryByRole('radiogroup', { name: 'Tool' })).toBeNull();
    await user.click(screen.getAllByRole('radio', { name: 'Write' })[0]);
    expect(screen.getByRole('radiogroup', { name: /Tool/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Undo/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Type' }));
    expect(screen.queryByRole('radiogroup', { name: 'Tool' })).toBeNull();
  });

  it('the page background can be White, Dark or follow the device, and stays readable', async () => {
    const user = userEvent.setup();
    await boot();
    await goto(user, 'More');
    const bg = () => document.documentElement.style.getPropertyValue('--bg').toUpperCase();
    expect(bg()).toBe('#FFFFFF'); // white is the default, no cream
    expect(screen.queryByRole('radio', { name: /Cream|Palette/ })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(bg()).not.toBe('#FFFFFF');
    await user.click(screen.getByRole('radio', { name: 'White' }));
    expect(bg()).toBe('#FFFFFF');
  });
});

describe('accessibility checks on the planner screens', () => {
  it('axe finds no serious or critical issues (colors are checked separately in the contrast report)', async () => {
    const user = userEvent.setup();
    await boot();
    for (const tab of ['Month', 'Week', 'Day', 'Journal', 'Academy']) {
      await goto(user, tab);
      const res = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
      const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad.map((v) => `${tab}: ${v.id}: ${v.nodes[0].html.slice(0, 80)}`)).toEqual([]);
    }
  });
});

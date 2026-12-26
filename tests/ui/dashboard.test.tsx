import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { boot, card, seed, topThreeTitles, DAY, NOW } from './helpers';

describe('dashboard', () => {
  it('shows the six prominent elements and one-tap bottom navigation', async () => {
    await boot();
    for (const name of ['Agenda', 'Top three', 'Money snapshot', 'Wellness', 'Check-in', 'Brain dump']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent!.replace(/[^A-Za-z]/g, ''))).toEqual(['Home', 'Month', 'Week', 'Day', 'Journal', 'Academy', 'Tasks', 'Money', 'Care', 'More']);
    expect(within(nav).getByRole('button', { name: /Home/ })).toHaveAttribute('aria-current', 'page');
  });

  it('labels the data as sample data', async () => {
    await boot();
    expect(screen.getByText(/sample data, not real/i)).toBeInTheDocument();
  });

  it('shows the overnight shift on the day it starts, with its next-morning end', async () => {
    await boot();
    const agenda = card('Agenda');
    expect(agenda.getByText(/Sample Night Shift/)).toBeInTheDocument();
    expect(agenda.getByText(/ends the next morning/)).toBeInTheDocument();
  });

  it('keeps showing the previous HER day before the configured boundary (02:30)', async () => {
    await boot({ now: Date.parse('2027-01-12T02:30:00-05:00'), preload: seed(DAY) });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Monday, January 11');
    expect(card('Agenda').getByText(/Sample Night Shift/)).toBeInTheDocument();
  });

  it('starts the next HER day after the boundary (04:30)', async () => {
    await boot({ now: Date.parse('2027-01-12T04:30:00-05:00'), preload: seed(DAY) });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tuesday, January 12');
  });
});

describe('top three', () => {
  it('reorders and the order survives a reload', async () => {
    const user = userEvent.setup();
    const { adapter, unmount } = await boot();
    expect(topThreeTitles()).toEqual(['Send the sample timesheet', 'Call the sample clinic to move an appointment', 'Plan the week of meals']);
    await user.click(within(screen.getByRole('region', { name: 'Top three' })).getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Move down: Send the sample timesheet' }));
    expect(topThreeTitles()[1]).toBe('Send the sample timesheet');
    await waitFor(async () => expect((await adapter.load())!.topThree[DAY]).toEqual(['t2', 't1', 't3']));
    unmount();
    await boot({ adapter });
    expect(topThreeTitles()).toEqual(['Call the sample clinic to move an appointment', 'Send the sample timesheet', 'Plan the week of meals']);
  });

  it('disables moves at the ends and announces changes', async () => {
    const user = userEvent.setup();
    await boot();
    await user.click(within(screen.getByRole('region', { name: 'Top three' })).getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Move up: Send the sample timesheet' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move down: Plan the week of meals' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Move up: Plan the week of meals' }));
    expect(document.querySelector('.live')!.textContent).toMatch(/moved to position 2/);
  });

  it('removes an item, offers a replacement, and refuses a fourth item', async () => {
    const user = userEvent.setup();
    await boot();
    expect(screen.getByText(/top three is full/i)).toBeInTheDocument();
    await user.click(within(screen.getByRole('region', { name: 'Top three' })).getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove from top three: Plan the week of meals' }));
    expect(topThreeTitles()).toHaveLength(2);
    const picker = screen.getByLabelText('Add from today’s tasks');
    await user.selectOptions(picker, 'Plan the week of meals');
    expect(topThreeTitles()).toHaveLength(3);
  });

  it('completes and reopens an item', async () => {
    const user = userEvent.setup();
    await boot();
    await user.click(screen.getByRole('button', { name: 'Done: Send the sample timesheet' }));
    expect(card('Top three').getByText('(done)')).toBeInTheDocument();
    await user.click(card('Top three').getByRole('button', { name: 'Undo: Send the sample timesheet' }));
    expect(card('Top three').queryByText('(done)')).toBeNull();
  });
});

describe('modes', () => {
  it('Recovery hides non-urgent items without deleting them, and switching back restores them', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await user.click(screen.getByRole('radio', { name: 'Recovery' }));
    expect(topThreeTitles()).toEqual(['Send the sample timesheet', 'Call the sample clinic to move an appointment']);
    expect(card('Top three').getByText(/1 saved item is hidden in Recovery mode/)).toBeInTheDocument();
    expect(card('Agenda').queryByText(/Sample Night Shift/)).toBeNull();
    expect(card('Agenda').getByText(/Sample dentist/)).toBeInTheDocument();
    expect((await adapter.load())!.tasks.some((t) => t.id === 't3')).toBe(true);
    await user.click(screen.getByRole('radio', { name: 'Executive' }));
    expect(topThreeTitles()).toHaveLength(3);
    expect(card('Agenda').getByText(/Sample Night Shift/)).toBeInTheDocument();
  });

  it('Recovery collapses the brain dump, and shows nothing as a failure', async () => {
    const user = userEvent.setup();
    await boot();
    await user.click(screen.getByRole('radio', { name: 'Recovery' }));
    expect(card('Brain dump').getByText(/Open brain dump/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Care/ }));
    expect(screen.getAllByText(/Not applicable in this mode/, { selector: '.hint' }).length).toBeGreaterThan(0);
    expect(screen.getByTestId('score').textContent).toBe('Recovery day: not scored');
    expect(screen.getByTestId('score-detail')).toHaveTextContent(/Recovery days are not scored/);
  });
});

describe('wellness, check-in and brain dump', () => {
  it('saves wellness and check-in values', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await user.click(screen.getByRole('button', { name: 'More water' }));
    await user.click(screen.getByRole('button', { name: 'More meals' }));
    await user.type(screen.getByLabelText('Sleep, hours'), '7.5');
    await user.click(within(screen.getByRole('group', { name: /^Mood/ })).getByRole('radio', { name: '4' }));
    await waitFor(async () => {
      const s = (await adapter.load())!;
      expect(s.wellness[DAY]).toMatchObject({ waterGlasses: 3, meals: 2, sleepHours: 7.5 });
      expect(s.checkins[DAY]).toBeDefined();
    });
  });

  it('captures a thought and turns it into a task', async () => {
    const user = userEvent.setup();
    const { adapter } = await boot();
    await user.type(screen.getByLabelText('Capture a thought'), 'Buy sample stamps{enter}');
    expect(card('Brain dump').getByText('Buy sample stamps')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make task: Buy sample stamps' }));
    await waitFor(async () => expect((await adapter.load())!.tasks.some((t) => t.title === 'Buy sample stamps')).toBe(true));
  });
});

describe('rollover after missed days', () => {
  it('opens three days later without duplicating tasks or commitments', async () => {
    const preload = seed(DAY);
    const before = preload.tasks.length;
    const later = NOW + 3 * 24 * 3600 * 1000;
    const { adapter } = await boot({ preload, now: later });
    const s = (await adapter.load())!;
    expect(s.tasks).toHaveLength(before);
    const ids = s.instances.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(s.tasks.find((t) => t.id === 't1')).toMatchObject({ scheduledDay: '2027-01-14', postponeCount: 1 });
    expect(s.instances.filter((i) => i.day === '2027-01-14').length).toBeGreaterThan(0);
    expect(s.instances.filter((i) => i.day === '2027-01-12' || i.day === '2027-01-13')).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Thursday, January 14');
  });

  it('reopening on the same day changes nothing', async () => {
    const first = await boot();
    const snap = JSON.stringify(await first.adapter.load());
    first.unmount();
    await boot({ adapter: first.adapter });
    expect(JSON.stringify(await first.adapter.load())).toBe(snap);
  });
});


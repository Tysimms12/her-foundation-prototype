import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/ui/App';
import { StoreProvider } from '../../src/ui/store';
import { MemoryAdapter } from '../../src/data/storage';
import { SupabaseClient } from '../../src/sync/supabase';
import { FakeSupabase } from '../helpers/fakeSupabase';
import { NOW, TZ } from './helpers';

const KEY = 'sb_publishable_TEST';
const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

function bootDevice(fake: FakeSupabase | null) {
  const adapter = new MemoryAdapter();
  const client = fake ? new SupabaseClient({ url: 'https://proj.example.invalid', publishableKey: KEY }, { fetch: fake.fetch, now: () => fake.nowS * 1000, storage: store() }) : null;
  const view = render(
    <StoreProvider adapter={adapter} now={() => NOW} zone={TZ} sync={client}>
      <App initialTab="more" />
    </StoreProvider>,
  );
  return { adapter, view };
}

describe('Sync test panel', () => {
  it('is hidden when sync is not configured', async () => {
    bootDevice(null);
    await screen.findByRole('main');
    expect(screen.queryByRole('region', { name: 'Sync test (sample data)' })).toBeNull();
    expect(screen.getByText(/not turned on in this build/)).toBeTruthy();
  });

  it('signs in, syncs, shows a wrong-password message, and requires two steps to delete the cloud copy', async () => {
    const fake = new FakeSupabase(KEY);
    const uid = fake.addUser('owner@example.invalid', 'correct horse');
    const user = userEvent.setup();
    bootDevice(fake);
    const panel = await screen.findByRole('region', { name: 'Sync test (sample data)' });
    const p = within(panel);
    await user.type(p.getByLabelText('Email'), 'owner@example.invalid');
    await user.type(p.getByLabelText('Password'), 'wrong');
    await user.click(p.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(p.getByTestId('sync-message').textContent).toBeTruthy());
    expect(p.queryByText(/Signed in as/)).toBeNull();

    await user.clear(p.getByLabelText('Password'));
    await user.type(p.getByLabelText('Password'), 'correct horse');
    await user.click(p.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(p.getByText(/Signed in as owner@example.invalid/)).toBeTruthy());
    await waitFor(() => expect(p.getByTestId('sync-message').textContent).toMatch(/^Synced/));
    expect(fake.rowsOf(uid).length).toBeGreaterThan(0);

    await user.click(p.getByRole('button', { name: 'Delete my cloud copy' }));
    expect(fake.rowsOf(uid).length).toBeGreaterThan(0);
    await user.click(p.getByRole('button', { name: 'Yes, delete cloud copy' }));
    await waitFor(() => expect(fake.rowsOf(uid).length).toBe(0));
    await waitFor(() => expect(p.getByLabelText('Email')).toBeTruthy());
  });

  it('never shows the password after sign-in', async () => {
    const fake = new FakeSupabase(KEY);
    fake.addUser('owner@example.invalid', 'correct horse');
    const user = userEvent.setup();
    const { view } = bootDevice(fake);
    const p = within(await screen.findByRole('region', { name: 'Sync test (sample data)' }));
    await user.type(p.getByLabelText('Email'), 'owner@example.invalid');
    await user.type(p.getByLabelText('Password'), 'correct horse');
    await user.click(p.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(p.getByText(/Signed in as/)).toBeTruthy());
    expect(view.container.innerHTML).not.toContain('correct horse');
  });
});

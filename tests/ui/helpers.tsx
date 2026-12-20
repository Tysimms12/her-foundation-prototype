import { render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { StoreProvider } from '../../src/ui/store';
import { MemoryAdapter } from '../../src/data/storage';
import { seedState } from '../../src/domain/fixtures';
import type { AppState } from '../../src/domain/types';

export const TZ = 'America/New_York';
/** Monday, 14:00 New York time. */
export const NOW = Date.parse('2027-01-11T14:00:00-05:00');
export const DAY = '2027-01-11';

export async function boot(opts: { adapter?: MemoryAdapter; now?: number; preload?: AppState } = {}) {
  const adapter = opts.adapter ?? new MemoryAdapter();
  if (opts.preload) await adapter.save(opts.preload);
  const now = opts.now ?? NOW;
  const view = render(
    <StoreProvider adapter={adapter} now={() => now} zone={TZ}>
      <App />
    </StoreProvider>,
  );
  await screen.findByRole('main');
  return { adapter, ...view };
}

export const seed = (day = DAY) => seedState(day, TZ);
export const card = (name: string) => within(screen.getByRole('region', { name }));
export function topThreeTitles(): string[] {
  const list = screen.getByRole('region', { name: 'Top three' }).querySelector('ol');
  return list ? [...list.querySelectorAll('li')].map((li) => li.querySelector('.grow')!.textContent!.replace(/\s*\(.*?\)\s*$/, '').trim()) : [];
}

import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/quicksand/latin-300.css';
import '@fontsource/quicksand/latin-600.css';
import '@fontsource/quicksand/latin-700.css';
import '@fontsource/caveat/latin-600.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import '@fontsource/pinyon-script/latin-400.css';
import './ui/styles.css';
import './ui/planner.css';
import { App, type Tab } from './ui/App';
import { StoreProvider } from './ui/store';
import { IndexedDbAdapter, MemoryAdapter } from './data/storage';
import { SupabaseClient } from './sync/supabase';

// Only the public project address and the public (publishable) key are ever read here. Never a secret key.
const syncClient = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  ? new SupabaseClient({ url: import.meta.env.VITE_SUPABASE_URL, publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY })
  : null;

/**
 * Test hooks, active only in development or in a build made with VITE_TEST_HOOKS=1.
 * They affect this browser tab only:
 *   ?now=2027-01-11T09:00:00-05:00  pretend it is that moment
 *   ?store=memory                   do not touch IndexedDB (used for screenshots)
 *   ?tz=America/New_York            fixed time zone for the sample data
 *   ?tab=money                      open on a tab
 */
function Root() {
  const hooks = import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1';
  const params = useMemo(() => new URLSearchParams(hooks ? location.search : ''), [hooks]);
  const fixed = params.get('now') ? Date.parse(params.get('now')!) : NaN;
  const offset = Number.isFinite(fixed) ? fixed - Date.now() : 0;
  const now = useMemo(() => () => Date.now() + offset, [offset]);
  const adapter = useMemo(() => (params.get('store') === 'memory' ? new MemoryAdapter() : new IndexedDbAdapter()), [params]);
  const tab = (params.get('tab') as Tab | null) ?? 'today';
  return (
    <StoreProvider adapter={adapter} now={now} zone={params.get('tz') ?? undefined} sync={syncClient}>
      <App initialTab={tab} />
    </StoreProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}

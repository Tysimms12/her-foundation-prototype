import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { StorageAdapter, PersistenceStatus } from '../data/storage';
import { requestPersistence } from '../data/storage';
import { currentDay, normalizeState } from '../domain/state';
import { openDay } from '../domain/rollover';
import { seedState } from '../domain/fixtures';
import { resolveTheme, themeToCssVars, type Theme } from '../domain/theme';
import type { AppState } from '../domain/types';
import type { DayKey } from '../domain/time';
import type { SupabaseClient } from '../sync/supabase';
import { useSync, type SyncApi } from './useSync';

export type SaveStatus = 'loading' | 'saved' | 'saving' | 'error';

export interface Store {
  state: AppState;
  today: DayKey;
  nowTs: number;
  theme: Theme;
  saveStatus: SaveStatus;
  persistence: PersistenceStatus | 'unknown';
  adapterName: string;
  /** Apply a domain change. The function receives the latest state, today's HER day and the current time. */
  update: (fn: (s: AppState, ctx: { today: DayKey; nowTs: number }) => AppState) => void;
  replace: (s: AppState) => void;
  resetDemo: () => void;
  announce: (message: string) => void;
  message: string;
  uid: (prefix: string) => string;
  sync: SyncApi;
}

const Ctx = createContext<Store | null>(null);
export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function StoreProvider({ adapter, now, zone, sync: syncClient = null, children }: { adapter: StorageAdapter; now: () => number; zone?: string; sync?: SupabaseClient | null; children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [nowTs, setNowTs] = useState(() => now());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [persistence, setPersistence] = useState<PersistenceStatus | 'unknown'>('unknown');
  const [message, setMessage] = useState('');
  const counter = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const nowRef = useRef(now);
  nowRef.current = now;
  const stateRef = useRef<AppState | null>(null);
  stateRef.current = state;

  // Load once. A first run gets clearly labelled fictional sample data.
  useEffect(() => {
    let live = true;
    (async () => {
      let loaded: AppState | null = null;
      try {
        loaded = await adapter.load();
      } catch {
        loaded = null;
      }
      const t = nowRef.current();
      const base = loaded ?? seedState(currentDay({ settings: { timeZone: zone ?? localZone(), dayBoundaryMinutes: 240 } } as AppState, t), zone ?? localZone());
      const opened = openDay(normalizeState(base), currentDay(base, t), t);
      if (live) {
        setNowTs(t);
        setState(opened);
      }
      setPersistence(await requestPersistence());
    })();
    return () => {
      live = false;
    };
  }, [adapter, zone]);

  // Save after every change, one write at a time, in order.
  useEffect(() => {
    if (!state) return;
    setSaveStatus('saving');
    const snapshot = state;
    chain.current = chain.current
      .then(() => adapter.save(snapshot))
      .then(() => setSaveStatus((s) => (s === 'error' ? s : 'saved')))
      .catch(() => setSaveStatus('error'));
  }, [state, adapter]);

  // Keep the clock moving and roll the day over without a reload.
  useEffect(() => {
    const tick = () => {
      const t = nowRef.current();
      setNowTs(t);
      setState((prev) => {
        if (!prev) return prev;
        const day = currentDay(prev, t);
        if (prev.settings.lastRolloverDay === day) return prev;
        const next = openDay(prev, day, t);
        return next;
      });
    };
    const id = setInterval(tick, 30_000);
    const vis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('focus', tick);
    };
  }, []);

  const today = state ? currentDay(state, nowTs) : '';

  const update = useCallback<Store['update']>((fn) => {
    const t = nowRef.current();
    setNowTs(t);
    setState((prev) => (prev ? fn(prev, { today: currentDay(prev, t), nowTs: t }) : prev));
  }, []);
  const replace = useCallback((s: AppState) => {
    const t = nowRef.current();
    setState(openDay(s, currentDay(s, t), t));
  }, []);
  const resetDemo = useCallback(() => {
    const t = nowRef.current();
    const tz = zone ?? localZone();
    const base = seedState(currentDay({ settings: { timeZone: tz, dayBoundaryMinutes: 240 } } as AppState, t), tz);
    setState(openDay(base, currentDay(base, t), t));
  }, [zone]);
  const announce = useCallback((m: string) => setMessage(m), []);
  const uid = useCallback((prefix: string) => `${prefix}${now().toString(36)}${(counter.current++).toString(36)}`, [now]);

  const applyMerged = useCallback((s: AppState) => {
    stateRef.current = s;
    setState(s);
  }, []);
  const sync = useSync({ client: syncClient, adapter, ready: !!state, state, stateRef, applyMerged });

  const [deviceDark, setDeviceDark] = useState(() => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : false));
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setDeviceDark(q.matches);
    q.addEventListener?.('change', on);
    return () => q.removeEventListener?.('change', on);
  }, []);
  const theme = useMemo(
    () => resolveTheme(state?.settings.paletteId ?? 'melanin-luxe', state?.settings.custom ?? null, state?.settings.appearance ?? 'palette', deviceDark),
    [state?.settings.paletteId, state?.settings.custom, state?.settings.appearance, deviceDark],
  );

  useEffect(() => {
    const css = themeToCssVars(theme);
    for (const [k, v] of Object.entries(css)) document.documentElement.style.setProperty(k, v);
    document.documentElement.style.colorScheme = theme.dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
  }, [theme]);

  if (!state) return <p role="status" className="boot">Opening your day…</p>;

  const store: Store = { state, today, nowTs, theme, saveStatus, persistence, adapterName: adapter.name, update, replace, resetDemo, announce, message, uid, sync };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

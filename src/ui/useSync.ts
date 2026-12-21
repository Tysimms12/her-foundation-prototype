import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { StorageAdapter } from '../data/storage';
import { Replica } from '../sync/replica';
import { recordChange, stateFromReplica } from '../sync/docs';
import { SyncError, syncWithSupabase, type SupabaseClient } from '../sync/supabase';
import type { AppState } from '../domain/types';

export interface SyncApi {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  busy: boolean;
  message: string;
  lastSyncAt: number | null;
  /** Plain technical detail of the last failure, for the diagnostics line. */
  detail: string;
  deviceId: string;
  lastPulled: number;
  lastPushed: number;
  pending: number;
  conflicts: number;
  signIn: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  deleteCloudData: () => Promise<void>;
}

const AUX = 'replica';
const DEVICE_KEY = 'her-device-id';

function deviceId(): string {
  try {
    const have = localStorage.getItem(DEVICE_KEY);
    if (have) return have;
    const made = `dev-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

const FAILURE_TEXT: Record<string, string> = {
  offline: 'No connection. Your changes are saved on this device and will upload later.',
  'signed-out': 'Please sign in again.',
  denied: 'The sync service refused the request.',
  busy: 'Another device is changing the same data. Trying again soon.',
  server: 'The sync service had a problem. Your changes are safe on this device.',
};

/**
 * Connects the app state to the cloud copy. It keeps a replica of the planner (field stamps, unsent edits, cursor)
 * next to the app data, records every change into it, and syncs on sign-in, on return to the app, when the
 * connection comes back, shortly after edits, and every 15 seconds while open and visible.
 */
export function useSync(opts: {
  client: SupabaseClient | null;
  adapter: StorageAdapter;
  ready: boolean;
  state: AppState | null;
  stateRef: MutableRefObject<AppState | null>;
  applyMerged: (s: AppState) => void;
}): SyncApi {
  const { client, adapter, ready, state, stateRef, applyMerged } = opts;
  const replicaRef = useRef<Replica | null>(null);
  const revsRef = useRef<Map<string, number>>(new Map());
  const prevRef = useRef<AppState | null>(null);
  const userRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [pending, setPending] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [detail, setDetail] = useState('');
  const [lastPulled, setLastPulled] = useState(0);
  const [lastPushed, setLastPushed] = useState(0);
  const chain = useRef<Promise<void>>(Promise.resolve());

  const persist = useCallback(() => {
    const r = replicaRef.current;
    if (!r || !adapter.saveAux) return;
    const text = JSON.stringify({ userId: userRef.current, snapshot: r.snapshot(), revs: [...revsRef.current] });
    chain.current = chain.current.then(() => adapter.saveAux!(AUX, text)).catch(() => undefined);
  }, [adapter]);

  const record = useCallback(() => {
    const r = replicaRef.current;
    const s = stateRef.current;
    if (!r || !s) return;
    recordChange(r, prevRef.current, s);
    prevRef.current = s;
    setPending(r.pendingCount());
  }, [stateRef]);

  const enable = useCallback(async () => {
    if (!client?.session || !stateRef.current) return;
    userRef.current = client.session.userId;
    let replica: Replica | null = null;
    try {
      const raw = await adapter.loadAux?.(AUX);
      if (raw) {
        const saved = JSON.parse(raw) as { userId: string | null; snapshot: ReturnType<Replica['snapshot']>; revs?: [string, number][] };
        if (saved.userId === userRef.current) {
          replica = Replica.restore(saved.snapshot);
          revsRef.current = new Map(saved.revs ?? []);
        }
      }
    } catch {
      replica = null;
    }
    if (replica) prevRef.current = stateFromReplica(stateRef.current, replica);
    else {
      replica = new Replica(deviceId());
      revsRef.current = new Map();
      prevRef.current = null;
    }
    replicaRef.current = replica;
    setSignedIn(true);
    setEmail(client.session.email);
    record();
    persist();
  }, [client, adapter, stateRef, record, persist]);

  const syncNow = useCallback(async () => {
    const r = replicaRef.current;
    if (!client || !r || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      record();
      const result = await syncWithSupabase(r, client, revsRef.current);
      // Anything typed or drawn while the network call was running must go into the replica BEFORE the merge, or
      // rebuilding the app data from the replica would silently drop it.
      record();
      const merged = stateFromReplica(stateRef.current as AppState, r);
      prevRef.current = merged;
      applyMerged(merged);
      persist();
      setPending(r.pendingCount());
      setConflicts((c) => c + result.conflicts);
      setLastSyncAt(Date.now());
      setDetail('');
      setLastPulled(result.pulled);
      setLastPushed(result.pushed);
      setMessage(`Synced. Sent ${result.pushed}, received ${result.pulled}.${result.conflicts ? ` ${result.conflicts} edit(s) on two devices at once; the newest was kept.` : ''}`);
    } catch (e) {
      const kind = e instanceof SyncError ? e.kind : 'server';
      setMessage(FAILURE_TEXT[kind] ?? FAILURE_TEXT.server);
      setDetail(e instanceof SyncError ? e.detail || e.message : e instanceof Error ? `unexpected: ${e.message}` : 'unexpected error');
      if (kind === 'signed-out') setSignedIn(false);
      persist();
      setPending(r.pendingCount());
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [client, record, stateRef, applyMerged, persist]);

  // Pick up an existing sign-in when the app opens.
  useEffect(() => {
    if (ready && client?.session && !replicaRef.current) void enable().then(() => syncNow());
  }, [ready, client, enable, syncNow]);

  // Record every change, and upload soon after edits.
  useEffect(() => {
    if (!replicaRef.current || !state) return;
    record();
    persist();
    if (replicaRef.current.pendingCount() === 0) return;
    const t = setTimeout(() => void syncNow(), 3000);
    return () => clearTimeout(t);
  }, [state, record, persist, syncNow]);

  // Sync when the app comes back, the network returns, and every minute.
  useEffect(() => {
    if (!signedIn) return;
    const go = () => void syncNow();
    const vis = () => document.visibilityState === 'visible' && go();
    // While the app is open and visible, look for the other device's changes every 15 seconds (a small request).
    const id = setInterval(() => document.visibilityState === 'visible' && go(), 15_000);
    window.addEventListener('online', go);
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', go);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [signedIn, syncNow]);

  const signIn = useCallback(
    async (mail: string, password: string) => {
      if (!client) return false;
      setBusy(true);
      try {
        await client.signInWithPassword(mail.trim(), password);
      } catch (e) {
        setMessage(e instanceof SyncError && e.kind === 'offline' ? FAILURE_TEXT.offline : e instanceof SyncError ? e.message : FAILURE_TEXT.server);
        setDetail(e instanceof SyncError ? e.detail || e.message : 'unexpected error');
        setBusy(false);
        return false;
      }
      setBusy(false);
      await enable();
      await syncNow();
      return true;
    },
    [client, enable, syncNow],
  );

  const signOut = useCallback(async () => {
    await client?.signOut();
    replicaRef.current = null;
    prevRef.current = null;
    setSignedIn(false);
    setEmail(null);
    setMessage('Signed out. Your data stays on this device.');
  }, [client]);

  const deleteCloudData = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    try {
      await client.deleteAllMine();
      await adapter.clearAux?.(AUX);
      await client.signOut();
      replicaRef.current = null;
      prevRef.current = null;
      setSignedIn(false);
      setEmail(null);
      setMessage('Your cloud copy was deleted. Data on this device is unchanged.');
    } catch (e) {
      setMessage(e instanceof SyncError ? (FAILURE_TEXT[e.kind] ?? e.message) : FAILURE_TEXT.server);
    } finally {
      setBusy(false);
    }
  }, [client, adapter]);

  return { configured: !!client, signedIn, email, busy, message, lastSyncAt, detail, deviceId: deviceId(), lastPulled, lastPushed, pending, conflicts, signIn, signOut, syncNow, deleteCloudData };
}

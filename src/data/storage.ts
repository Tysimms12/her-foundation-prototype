import type { AppState } from '../domain/types';

/**
 * The only door between the app and wherever data is kept. The domain rules never import this.
 * Swapping the browser database for a sync provider means writing another adapter, not touching rules.
 */
export interface StorageAdapter {
  readonly name: string;
  load(): Promise<AppState | null>;
  save(state: AppState): Promise<void>;
  clear(): Promise<void>;
  /** Small named extras (such as the sync queue) kept next to the app data. Optional. */
  loadAux?(name: string): Promise<string | null>;
  saveAux?(name: string, text: string): Promise<void>;
  clearAux?(name: string): Promise<void>;
}

export class MemoryAdapter implements StorageAdapter {
  readonly name = 'memory';
  private data: string | null = null;
  async load() {
    return this.data ? (JSON.parse(this.data) as AppState) : null;
  }
  async save(state: AppState) {
    this.data = JSON.stringify(state);
  }
  async clear() {
    this.data = null;
  }
  private aux = new Map<string, string>();
  async loadAux(name: string) {
    return this.aux.get(name) ?? null;
  }
  async saveAux(name: string, text: string) {
    this.aux.set(name, text);
  }
  async clearAux(name: string) {
    this.aux.delete(name);
  }
}

const STORE = 'state';
const KEY = 'app';

function open(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Browser database. Data stays on this device, in this browser profile or installed app. */
export class IndexedDbAdapter implements StorageAdapter {
  readonly name = 'indexeddb';
  constructor(private readonly dbName = 'her-prototype') {}
  async load() {
    const db = await open(this.dbName);
    try {
      const value = await run<string | undefined>(db, 'readonly', (s) => s.get(KEY));
      return value ? (JSON.parse(value) as AppState) : null;
    } finally {
      db.close();
    }
  }
  async save(state: AppState) {
    const db = await open(this.dbName);
    try {
      await run(db, 'readwrite', (s) => s.put(JSON.stringify(state), KEY));
    } finally {
      db.close();
    }
  }
  async clear() {
    const db = await open(this.dbName);
    try {
      await run(db, 'readwrite', (s) => s.delete(KEY));
    } finally {
      db.close();
    }
  }
  async loadAux(name: string) {
    const db = await open(this.dbName);
    try {
      return (await run<string | undefined>(db, 'readonly', (s) => s.get(`aux:${name}`))) ?? null;
    } finally {
      db.close();
    }
  }
  async saveAux(name: string, text: string) {
    const db = await open(this.dbName);
    try {
      await run(db, 'readwrite', (s) => s.put(text, `aux:${name}`));
    } finally {
      db.close();
    }
  }
  async clearAux(name: string) {
    const db = await open(this.dbName);
    try {
      await run(db, 'readwrite', (s) => s.delete(`aux:${name}`));
    } finally {
      db.close();
    }
  }
}

export type PersistenceStatus = 'granted' | 'not-granted' | 'unsupported';

/**
 * Ask the browser to protect stored data from automatic cleanup. WebKit documents this call;
 * whether it is granted on a given iPad is decided by the browser and is untested here.
 */
export async function requestPersistence(): Promise<PersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return 'unsupported';
  try {
    if (await navigator.storage.persisted()) return 'granted';
    return (await navigator.storage.persist()) ? 'granted' : 'not-granted';
  } catch {
    return 'unsupported';
  }
}

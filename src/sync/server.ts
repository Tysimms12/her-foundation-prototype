import { keyOf, mergeDoc, type SyncDoc } from './replica';

/**
 * In-memory stand-in for a sync provider. It exists only so the client sync rules can be tested
 * (owner isolation, offline queues, conflicts, deletion, export). It is NOT a deployed service,
 * has no real authentication, and proves nothing about any vendor.
 */
interface OwnerStore {
  docs: Map<string, SyncDoc>;
  seq: number;
  log: { seq: number; key: string }[];
}

export class MockServer {
  private owners = new Map<string, OwnerStore>();
  private tokens = new Map<string, string>();
  private counter = 0;

  /** Pretend sign-in: returns an opaque token bound to one owner. */
  signIn(ownerId: string): string {
    const token = `mock-token-${++this.counter}-${ownerId}`;
    this.tokens.set(token, ownerId);
    if (!this.owners.has(ownerId)) this.owners.set(ownerId, { docs: new Map(), seq: 0, log: [] });
    return token;
  }

  signOut(token: string): void {
    this.tokens.delete(token);
  }

  private store(token: string): OwnerStore {
    const owner = this.tokens.get(token);
    const store = owner ? this.owners.get(owner) : undefined;
    if (!store) throw new Error('unauthorized');
    return store;
  }

  push(token: string, docs: SyncDoc[]): void {
    const s = this.store(token);
    for (const d of docs) {
      const key = keyOf(d.collection, d.id);
      const cur = s.docs.get(key);
      s.docs.set(key, cur ? mergeDoc(cur, d) : structuredClone(d));
      s.seq += 1;
      s.log.push({ seq: s.seq, key });
    }
  }

  pull(token: string, cursor: number): { docs: SyncDoc[]; cursor: number } {
    const s = this.store(token);
    const keys = [...new Set(s.log.filter((e) => e.seq > cursor).map((e) => e.key))];
    return { docs: keys.map((k) => structuredClone(s.docs.get(k) as SyncDoc)), cursor: s.seq };
  }

  /** Owner-initiated deletion: removes every stored document and the owner's tokens. */
  deleteAccountData(token: string): void {
    const owner = this.tokens.get(token);
    if (!owner) throw new Error('unauthorized');
    this.owners.delete(owner);
    for (const [t, o] of [...this.tokens]) if (o === owner) this.tokens.delete(t);
  }

  /** Raw document count, for tests of deletion. */
  countFor(ownerId: string): number {
    return this.owners.get(ownerId)?.docs.size ?? 0;
  }
}

export interface Network {
  online: boolean;
}

/** One sync round: pull, merge, push what the server lacks. Throws if offline; local edits stay queued. */
export function syncOnce(replica: import('./replica').Replica, server: MockServer, token: string, net: Network) {
  if (!net.online) throw new Error('offline');
  const pulled = server.pull(token, replica.cursor);
  const conflicts = replica.applyRemote(pulled.docs);
  const toPush = replica.pendingDocs();
  server.push(token, toPush);
  const touched = [...new Set([...pulled.docs, ...toPush].map((d) => keyOf(d.collection, d.id)))];
  replica.markSynced(touched);
  replica.cursor = pulled.cursor;
  return { conflicts, pushed: toPush.length, pulled: pulled.docs.length };
}

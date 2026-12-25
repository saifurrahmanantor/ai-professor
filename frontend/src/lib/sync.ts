'use client';
/** Copies changes between this device and the student's account. */
import * as store from './store';
import type { Item, Kind } from './types';

export interface WireItem { kind: Kind; id: string; data: Item['data']; updated_at: number; deleted: boolean }
export interface Remote { sync(cursor: number, changes: WireItem[]): Promise<{ changes: WireItem[]; cursor: number; more: boolean }> }
export type SyncState = 'off' | 'syncing' | 'saved' | 'error';

let remote: Remote | null = null, running = false, again = false, timer: ReturnType<typeof setTimeout> | undefined, state: SyncState = 'off';
const listeners = new Set<() => void>();
const show = (s: SyncState) => { if (s !== state) { state = s; listeners.forEach((f) => f()); } };
export const syncState = () => state;
export const onSyncState = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

const BATCH = 200, BYTES = 6_000_000;
/** First part of the waiting changes that fits in one request. */
export function batch(items: Item[]): Item[] {
  const out: Item[] = [];
  let size = 0;
  for (const i of items.slice(0, BATCH)) {
    size += JSON.stringify(i.data).length * 2;
    if (out.length && size > BYTES) break;
    out.push(i);
  }
  return out;
}

export async function syncNow(): Promise<void> {
  if (!remote) return;
  if (running) { again = true; return; }
  running = true; show('syncing');
  const r = remote, space = store.currentSpace();
  try {
    let cursor = (await store.getMeta<number>('cursor')) ?? 0;
    for (;;) {
      const out = batch(store.dirtyItems());
      const got = await r.sync(cursor, out.map((i) => ({ kind: i.kind, id: i.id, data: i.data, updated_at: i.updatedAt, deleted: !!i.deleted })));
      if (remote !== r || store.currentSpace() !== space) return; // signed out meanwhile
      store.markClean(out);
      store.merge(got.changes.map((c) => ({ kind: c.kind, id: c.id, data: c.data, updatedAt: c.updated_at, ...(c.deleted ? { deleted: true } : {}) })));
      cursor = got.cursor;
      await store.setMeta('cursor', cursor);
      if (!got.more && !store.dirtyItems().length) break;
    }
    show('saved');
  } catch { show('error'); } finally {
    running = false;
    if (again) { again = false; later(500); }
  }
}
function later(ms: number) { clearTimeout(timer); timer = setTimeout(() => void syncNow(), ms); }

export function startSync(r: Remote): () => void {
  remote = r;
  store.onChange(() => later(2500));
  const wake = () => { if (document.visibilityState === 'visible') later(300); else if (store.dirtyItems().length) void syncNow(); };
  const every = setInterval(() => { if (document.visibilityState === 'visible') void syncNow(); }, 60_000);
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake);
  void syncNow();
  return () => { remote = null; clearInterval(every); clearTimeout(timer); document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); store.onChange(() => {}); show('off'); };
}

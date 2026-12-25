'use client';
/**
 * The student's data, kept in memory for instant screens and in IndexedDB so it survives.
 * The app never waits for the network: lib/sync.ts copies changes to and from the account later.
 */
import { createStore, del, delMany, entries, get, set, setMany, type UseStore } from 'idb-keyval';
import { useCallback, useSyncExternalStore } from 'react';
import type { Item, Kind, Kinds } from './types';

type Row<K extends Kind> = { id: string; updatedAt: number } & Kinds[K];

const items = new Map<string, Item>();
const lists = new Map<Kind, unknown[]>();
const listeners = new Set<() => void>();
const key = (kind: Kind, id: string) => `${kind}/${id}`;

let space = '', idb: UseStore | null = null, ready = false, broken = false, channel: BroadcastChannel | null = null;
let onLocalChange: () => void = () => {};

function changed(kind: Kind) { lists.delete(kind); listeners.forEach((f) => f()); }

/**
 * A browser drops an IndexedDB write that is still under way when the page closes, so each change is
 * also noted in localStorage, which is instant, until IndexedDB confirms it. load() picks up what is left.
 */
const notePrefix = (name: string) => `ai-professor-pending/${name}/`;
function save(it: Item) {
  if (idb) {
    const k = key(it.kind, it.id), note = notePrefix(space) + k, text = JSON.stringify(it);
    try { if (text.length < 200_000) localStorage.setItem(note, text); } catch { /* full or blocked: IndexedDB still has it */ }
    set(k, it, idb).then(() => { try { if (localStorage.getItem(note) === text) localStorage.removeItem(note); } catch { /* nothing noted */ } }, () => { broken = true; });
  }
  try { channel?.postMessage(it); } catch { /* another tab will read it from disk */ }
}

function notes(name: string): string[] { try { return Object.keys(localStorage).filter((k) => k.startsWith(notePrefix(name))); } catch { return []; } }
/** One person's stored rows, with changes that a closing page left unfinished. */
async function load(name: string, db: UseStore): Promise<[IDBValidKey, unknown][]> {
  const rows = new Map(await entries(db));
  for (const note of notes(name)) {
    try {
      const k = note.slice(notePrefix(name).length), it = JSON.parse(localStorage.getItem(note)!) as Item, old = rows.get(k) as Item | undefined;
      if (!old || old.updatedAt < it.updatedAt) { await set(k, it, db); rows.set(k, it); }
      localStorage.removeItem(note);
    } catch { /* unreadable note, or another tab finished it first */ }
  }
  return [...rows];
}

/** Open one person's data. The space is their user id, or "guest". */
export async function openSpace(name: string): Promise<void> {
  if (space === name) return;
  space = name; ready = false; items.clear(); lists.clear();
  channel?.close(); channel = null;
  listeners.forEach((f) => f());
  let db: UseStore | null = null, rows: [IDBValidKey, unknown][] = [];
  try { db = createStore(`ai-professor-${name}`, 'items'); rows = await load(name, db); } catch { broken = true; db = null; }
  if (space !== name) return;
  idb = db;
  for (const [k, v] of rows) if (String(k).includes('/')) items.set(String(k), v as Item);
  try {
    channel = new BroadcastChannel(`ai-professor-${name}`);
    channel.onmessage = (e: MessageEvent<Item>) => { items.set(key(e.data.kind, e.data.id), e.data); changed(e.data.kind); };
  } catch { /* one tab only */ }
  ready = true; lists.clear();
  listeners.forEach((f) => f());
}
export const currentSpace = () => space;
export const isReady = () => ready;
/** True when this browser refuses to keep data, for example in some private windows. */
export const isTemporary = () => broken;
export const onChange = (f: () => void) => { onLocalChange = f; };

export function read<K extends Kind>(kind: K, id: string): Kinds[K] | undefined {
  const it = items.get(key(kind, id));
  return it && !it.deleted ? (it.data as Kinds[K]) : undefined;
}
export function list<K extends Kind>(kind: K): Row<K>[] {
  let l = lists.get(kind) as Row<K>[] | undefined;
  if (!l) {
    l = [];
    for (const it of items.values()) if (it.kind === kind && !it.deleted) l.push({ ...(it.data as Kinds[K]), id: it.id, updatedAt: it.updatedAt } as Row<K>);
    l.sort((a, b) => b.updatedAt - a.updatedAt);
    lists.set(kind, l);
  }
  return l;
}
function write(kind: Kind, id: string, data: Kinds[Kind], deleted: boolean) {
  const old = items.get(key(kind, id));
  const it: Item = { kind, id, data, updatedAt: Math.max(Date.now(), (old?.updatedAt ?? 0) + 1), dirty: true, ...(deleted ? { deleted } : {}) };
  items.set(key(kind, id), it);
  save(it); changed(kind); onLocalChange();
}
export function put<K extends Kind>(kind: K, id: string, data: Kinds[K]): void { write(kind, id, data, false); }
/** Change some fields of an existing item. Does nothing if it was deleted meanwhile. */
export function patch<K extends Kind>(kind: K, id: string, part: Partial<Kinds[K]> | ((d: Kinds[K]) => Partial<Kinds[K]>)): void {
  const d = read(kind, id);
  if (d) put(kind, id, { ...d, ...(typeof part === 'function' ? part(d) : part) });
}
export function remove(kind: Kind, id: string): void { if (items.has(key(kind, id))) write(kind, id, {} as Kinds[Kind], true); }

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const EMPTY: never[] = [];
export const useReady = () => useSyncExternalStore(subscribe, () => ready, () => false);
export function useList<K extends Kind>(kind: K): Row<K>[] { return useSyncExternalStore(subscribe, () => list(kind), () => EMPTY); }
export function useItem<K extends Kind>(kind: K, id: string | undefined): Kinds[K] | undefined {
  return useSyncExternalStore(subscribe, useCallback(() => (id ? read(kind, id) : undefined), [kind, id]), () => undefined);
}

// ---- used by sync ----
export const dirtyItems = (): Item[] => [...items.values()].filter((i) => i.dirty);
export function markClean(sent: Item[]): void {
  for (const s of sent) {
    const now = items.get(key(s.kind, s.id));
    if (now && now.updatedAt === s.updatedAt) { const it = { ...now }; delete it.dirty; items.set(key(s.kind, s.id), it); if (idb) set(key(s.kind, s.id), it, idb).catch(() => {}); }
  }
}
/** Take changes from the account. A local change that is newer stays and is sent later. */
export function merge(incoming: Item[]): void {
  const kinds = new Set<Kind>();
  for (const it of incoming) {
    const mine = items.get(key(it.kind, it.id));
    if (mine && mine.updatedAt >= it.updatedAt) continue;
    items.set(key(it.kind, it.id), it); save(it); kinds.add(it.kind);
  }
  kinds.forEach((k) => lists.delete(k));
  if (kinds.size) listeners.forEach((f) => f());
}
export const getMeta = async <T,>(k: string): Promise<T | undefined> => (idb ? get<T>(k, idb).catch(() => undefined) : undefined);
export const setMeta = async (k: string, v: unknown): Promise<void> => { if (idb) await set(k, v, idb).catch(() => {}); };

/** Move what someone made before signing in into their account's space. */
export async function adoptGuest(): Promise<number> {
  let guest: UseStore, rows: [IDBValidKey, unknown][];
  try { guest = createStore('ai-professor-guest', 'items'); rows = (await load('guest', guest)).filter(([k]) => String(k).includes('/')); } catch { return 0; }
  const live = rows.map(([, v]) => v as Item).filter((i) => !i.deleted && !items.has(key(i.kind, i.id)));
  for (const it of live) { const c = { ...it, dirty: true }; items.set(key(c.kind, c.id), c); }
  if (idb && live.length) await setMany(live.map((i) => [key(i.kind, i.id), { ...i, dirty: true }]), idb);
  await delMany(rows.map(([k]) => k), guest);
  lists.clear(); listeners.forEach((f) => f()); if (live.length) onLocalChange();
  return live.length;
}
/** Forget everything on this device. */
export async function wipeSpace(): Promise<void> {
  const db = idb;
  notes(space).forEach((k) => localStorage.removeItem(k));
  items.clear(); lists.clear(); listeners.forEach((f) => f());
  if (db) await delMany((await entries(db)).map(([k]) => k), db);
}

// ---- PDF files and their text, too large for the item store and never synced from here ----
let files: UseStore | null = null;
const memory = new Map<string, unknown>();
const fileDb = () => (files ??= createStore('ai-professor-files', 'files'));
export async function saveLocalFile(k: string, v: unknown): Promise<void> { memory.set(k, v); try { await set(k, v, fileDb()); } catch { broken = true; } }
export async function readLocalFile<T>(k: string): Promise<T | undefined> { if (memory.has(k)) return memory.get(k) as T; try { return await get<T>(k, fileDb()); } catch { return undefined; } }
export async function deleteLocalFile(k: string): Promise<void> { memory.delete(k); try { await del(k, fileDb()); } catch { /* nothing stored */ } }

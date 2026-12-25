'use client';
import { useSyncExternalStore } from 'react';
import { health } from './platform';

export interface ServerState { state: 'checking' | 'on' | 'off'; accounts: boolean }
let s: ServerState = { state: 'checking', accounts: false };
const listeners = new Set<() => void>();
/** Find out once what the backend offers, and ask again later while it is off (free hosts sleep). */
export function startServer(): void {
  const check = async (left: number) => {
    const h = await health();
    s = { state: h?.ai ? 'on' : 'off', accounts: !!h?.accounts };
    listeners.forEach((f) => f());
    if (!h && left) setTimeout(() => void check(left - 1), 20_000);
  };
  void check(6);
}
export const useServer = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => s, () => s);

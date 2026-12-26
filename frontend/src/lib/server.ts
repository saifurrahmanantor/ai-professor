'use client';
import { useSyncExternalStore } from 'react';
import { onGeminiKeyChange } from './gemini';
import { health } from './platform';

export interface ServerState { state: 'checking' | 'on' | 'off'; accounts: boolean }
let s: ServerState = { state: 'checking', accounts: false };
const listeners = new Set<() => void>();
let started = false;
/** Find out once what the backend offers, and ask again later while it is off (free hosts sleep). */
export function startServer(): void {
  if (started) return;
  started = true;
  const check = async (left: number) => {
    const h = await health();
    s = { state: h?.ai ? 'on' : 'off', accounts: !!h?.accounts };
    listeners.forEach((f) => f());
    if (!h && left) setTimeout(() => void check(left - 1), 20_000);
  };
  void check(6);
  // Saving or removing a free Gemini key in Settings switches the professor on or off at once.
  onGeminiKeyChange(() => void check(0));
}
export const useServer = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => s, () => s);

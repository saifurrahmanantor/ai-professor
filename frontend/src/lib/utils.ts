import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...c: ClassValue[]): string => twMerge(clsx(c));

/** Short random id, letters and digits only, so it can sit in a web address. */
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('');

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar date as YYYY-MM-DD. */
export const dayKey = (d: Date = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string): Date => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k: string, n: number): string => { const d = fromKey(k); d.setDate(d.getDate() + n); return dayKey(d); };
/** Whole days from a to b. */
export const daysBetween = (a: string, b: string): number => Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000);
/** Monday of the week holding this date. */
export const weekStart = (k: string): string => addDays(k, -((fromKey(k).getDay() + 6) % 7));

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const isAbort = (e: unknown): boolean => e instanceof Error && e.name === 'AbortError';

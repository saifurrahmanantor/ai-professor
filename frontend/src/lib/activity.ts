'use client';
/** Records what the student does: XP, counts, study time and evidence about topics. */
import { topicId } from './curriculum';
import { XP, learn } from './learning';
import { put, read } from './store';
import type { Activity, Day } from './types';
import { dayKey, newId } from './utils';

let device = '';
function deviceId(): string {
  if (device) return device;
  try { device = localStorage.getItem('aiprof:device') ?? ''; if (!device) { device = newId().slice(0, 8); localStorage.setItem('aiprof:device', device); } } catch { device = newId().slice(0, 8); }
  return device;
}
function today(change: (d: Day) => Day) {
  const date = dayKey(), id = `${date}_${deviceId()}`;
  put('day', id, change(read('day', id) ?? { date, seconds: 0, xp: 0, counts: {} }));
}
export function earn(a: Activity, n = 1): void { today((d) => ({ ...d, xp: d.xp + XP[a] * n, counts: { ...d.counts, [a]: (d.counts[a] ?? 0) + n } })); }
export function evidence(name: string, subject: string, score: number, weight = 1): void { const id = topicId(name); put('topic', id, learn(read('topic', id), name, subject, score, weight)); }

/** Count time only while the page is visible and was touched in the last three minutes. One XP per minute. */
export function trackTime(): () => void {
  let last = Date.now(), seconds = 0;
  const touch = () => { last = Date.now(); };
  const events = ['pointerdown', 'keydown', 'scroll', 'pointermove'] as const;
  events.forEach((e) => addEventListener(e, touch, { passive: true, capture: true }));
  const flush = () => { if (seconds < 60) return; const m = Math.floor(seconds / 60); seconds -= m * 60; today((d) => ({ ...d, seconds: d.seconds + m * 60, xp: d.xp + m })); };
  const timer = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - last < 180_000) { seconds += 10; flush(); } }, 10_000);
  return () => { clearInterval(timer); events.forEach((e) => removeEventListener(e, touch, { capture: true })); };
}

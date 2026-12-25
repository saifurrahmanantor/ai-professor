'use client';
/** Reminders while the app is open or in the background tab. Calendar export covers the time it is closed. */
import type { T } from './i18n';
import { byDate } from './learning';
import { profile } from './profile';
import { list } from './store';
import { dayKey } from './utils';

export const canNotify = () => typeof Notification !== 'undefined';
export async function askToNotify(): Promise<boolean> { return canNotify() && (Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted'); }

async function notify(title: string, body: string, tag: string) {
  if (!canNotify() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  // Android only shows notifications that come from a service worker.
  if (reg) await reg.showNotification(title, { body, tag, icon: '/icon-192.png' }); else new Notification(title, { body, tag });
}
export function startReminders(t: T['t']): () => void {
  const once = (k: string) => { try { if (localStorage.getItem(`aiprof:told:${k}`)) return false; localStorage.setItem(`aiprof:told:${k}`, '1'); } catch { /* may repeat */ } return true; };
  const check = () => {
    const now = new Date(), today = dayKey(now), minute = now.getHours() * 60 + now.getMinutes(), at = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
    for (const e of list('event')) if (e.date === today && !e.done && e.time && at(e.time) - minute <= 10 && at(e.time) - minute >= -5 && once(e.id)) void notify(e.title, t('Starts at {time}', { time: e.time }), e.id);
    const r = profile().remindAt;
    if (r && minute >= at(r) && minute < at(r) + 180 && !(byDate(list('day')).get(today)?.xp ?? 0) && once(`daily-${today}`)) void notify('AI Professor', t('You have not studied yet today. A few minutes keep your streak alive.'), 'daily');
  };
  check();
  const timer = setInterval(check, 30_000);
  return () => clearInterval(timer);
}

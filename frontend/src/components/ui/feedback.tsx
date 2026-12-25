'use client';
import { AnimatePresence, m } from 'framer-motion';
import { LoaderCircle, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useT } from '@/lib/i18n';

let toasts: { id: number; text: string }[] = [], next = 1;
const listeners = new Set<() => void>();
const NONE: typeof toasts = [];
/** A short message at the bottom of the screen. Pass text that is already translated. */
export function toast(text: string): void {
  const id = next++;
  toasts = [...toasts.slice(-2), { id, text }];
  listeners.forEach((f) => f());
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== id); listeners.forEach((f) => f()); }, 4200);
}
export function Toaster() {
  const all = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => toasts, () => NONE);
  return <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-[60] flex flex-col items-center gap-2 lg:bottom-6"><AnimatePresence>
    {all.map((x) => <m.div key={x.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-md rounded-2xl bg-foreground px-4 py-2.5 text-background shadow-lg">{x.text}</m.div>)}
  </AnimatePresence></div>;
}
export function Busy({ text }: { text: string }) {
  return <p role="status" className="flex items-center gap-2.5 text-muted"><LoaderCircle size={19} className="shrink-0 animate-spin text-primary" />{text}</p>;
}
/** Errors arrive in English from the server or the AI layer; known ones are translated. */
export function ErrorNote({ text, retry }: { text: string; retry?: () => void }) {
  const { t } = useT();
  if (!text) return null;
  return <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-input px-4 py-2.5 text-bad"><TriangleAlert size={19} className="shrink-0" /><span className="flex-1">{t(text)}</span>{retry && <button type="button" onClick={retry} className="min-h-9 font-medium underline underline-offset-4">{t('Try again')}</button>}</div>;
}
export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return <div className="glass flex flex-col items-center gap-3 px-6 py-12 text-center"><span className="grid size-16 place-items-center rounded-3xl bg-primary text-on-primary"><Icon size={30} strokeWidth={1.7} /></span><h2 className="text-xl">{title}</h2><div className="max-w-[46ch] text-muted">{children}</div></div>;
}

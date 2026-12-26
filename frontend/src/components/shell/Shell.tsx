'use client';
import { domMax, LazyMotion, m, MotionConfig } from 'framer-motion';
import { BookOpen, BrainCircuit, CalendarDays, ChartSpline, Cloud, CloudOff, FileText, FlaskConical, GraduationCap, House, Languages, Layers, LibraryBig, ListChecks, Menu as MenuIcon, MessageCircle, Mic, Moon, PencilRuler, Settings, Sun, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { trackTime } from '@/lib/activity';
import { AccountButton, useWho } from '@/lib/auth';
import { uploadTexts } from '@/lib/docs';
import { useT } from '@/lib/i18n';
import { Link, usePath } from '@/lib/nav';
import { isPreview, remote, serviceWorker, setUpPlatform } from '@/lib/platform';
import { profile, saveProfile, useProfile } from '@/lib/profile';
import { startReminders } from '@/lib/reminders';
import { startServer, useServer } from '@/lib/server';
import { adoptGuest, isTemporary, openSpace, useReady } from '@/lib/store';
import { onSyncState, startSync, syncState } from '@/lib/sync';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Dialog } from '../ui/dialog';
import { Button } from '../ui/button';
import { toast, Toaster } from '../ui/feedback';

export const NAV: { href: string; name: string; icon: LucideIcon; group: number }[] = [
  { href: '/', name: 'Home', icon: House, group: 0 }, { href: '/chat', name: 'Professor', icon: MessageCircle, group: 0 }, { href: '/voice', name: 'Voice', icon: Mic, group: 0 },
  { href: '/library', name: 'PDF library', icon: LibraryBig, group: 1 }, { href: '/homework', name: 'Homework', icon: PencilRuler, group: 1 }, { href: '/visualize', name: 'Visualize', icon: ChartSpline, group: 1 }, { href: '/research', name: 'Research', icon: FlaskConical, group: 1 },
  { href: '/quiz', name: 'Quizzes', icon: ListChecks, group: 2 }, { href: '/flashcards', name: 'Flashcards', icon: Layers, group: 2 }, { href: '/mindmaps', name: 'Mind maps', icon: BrainCircuit, group: 2 }, { href: '/notes', name: 'Notes', icon: FileText, group: 2 },
  { href: '/planner', name: 'Planner', icon: CalendarDays, group: 3 }, { href: '/progress', name: 'Progress', icon: TrendingUp, group: 3 }, { href: '/groups', name: 'Study groups', icon: Users, group: 3 }, { href: '/settings', name: 'Settings', icon: Settings, group: 3 },
];
const BOTTOM = ['/', '/chat', '/library', '/quiz'];

function NavLink({ item, onClick }: { item: (typeof NAV)[number]; onClick?: () => void }) {
  const path = usePath(), { t } = useT(), on = item.href === '/' ? path === '/' : path === item.href || path.startsWith(`${item.href}/`);
  return <Link href={item.href} onClick={onClick} aria-current={on ? 'page' : undefined} className={cn('flex h-11 items-center gap-3 rounded-2xl px-3.5 transition lg:h-10', on ? 'bg-primary font-medium text-on-primary' : 'text-muted hover:bg-input hover:text-foreground')}><item.icon size={20} strokeWidth={1.9} className="shrink-0" /><span className="truncate">{t(item.name)}</span></Link>;
}

function SyncMark() {
  const s = useSyncExternalStore(onSyncState, syncState, () => 'off' as const), { t } = useT();
  if (s === 'off') return null;
  const text = t(s === 'error' ? 'Not saved to your account yet. It is safe on this device.' : 'Saved to your account');
  return <button type="button" onClick={() => toast(text)} aria-label={text} className={cn('grid size-10 place-items-center rounded-full', s === 'error' ? 'text-bad' : 'text-muted', s === 'syncing' && 'animate-pulse')}>{s === 'error' ? <CloudOff size={19} /> : <Cloud size={19} />}</button>;
}

/** Opens the right person's data and keeps the background jobs running. */
function useBoot() {
  const who = useWho();
  useEffect(() => { setUpPlatform(); startServer(); if (serviceWorker && process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register(serviceWorker).catch(() => {}); return trackTime(); }, []);
  useEffect(() => {
    if (!who.ready) return;
    let stop: (() => void) | undefined, on = true;
    void openSpace(who.id ?? 'guest').then(async () => {
      if (!on) return;
      if (who.id) { await adoptGuest(); if (on) { stop = startSync(remote); setTimeout(() => void uploadTexts(), 4000); } }
      const p = profile();
      if (who.name && !p.name) saveProfile({ name: who.name });
    });
    return () => { on = false; stop?.(); };
  }, [who.ready, who.id, who.name]);
}

export function Shell({ children }: { children: ReactNode }) {
  useBoot();
  const ready = useReady(), path = usePath(), { t, lang } = useT(), { dark, toggle } = useTheme(), p = useProfile(), server = useServer(), [more, setMore] = useState(false);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => (ready ? startReminders(t) : undefined), [ready, t]);
  useEffect(() => { if (ready && isTemporary()) toast(t('This browser does not keep data. What you do here is lost when you close it.')); }, [ready, t]);
  const flip = () => saveProfile({ uiLang: lang === 'en' ? 'bn' : 'en', ...(lang === 'en' && p.language === 'English' ? { language: 'Bangla' } : lang === 'bn' && p.language === 'Bangla' ? { language: 'English' } : {}) });
  const tools = <><Button variant="ghost" size="sm" onClick={flip} aria-label={lang === 'en' ? 'বাংলায় দেখুন' : 'Switch to English'} className="px-2.5"><Languages />{lang === 'en' ? 'বাংলা' : 'English'}</Button><Button variant="ghost" size="iconSm" onClick={toggle} aria-label={t(dark ? 'Light mode' : 'Dark mode')}>{dark ? <Sun /> : <Moon />}</Button></>;
  return <LazyMotion features={domMax} strict><MotionConfig reducedMotion="user">
    <div className="fields" aria-hidden />
    <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary">{t('Skip to content')}</a>
    <div className="mx-auto flex max-w-[1500px] lg:gap-5 lg:px-5">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col py-5 lg:flex"><div className="glass flex min-h-0 flex-1 flex-col p-3">
        <Link href="/" className="mb-3 flex items-center gap-2.5 px-2 py-1.5 text-[21px] font-bold leading-none"><span className="grid size-9 place-items-center rounded-xl bg-primary text-on-primary"><GraduationCap size={21} /></span>AI Professor</Link>
        <nav aria-label={t('Main')} className="no-bar min-h-0 flex-1 space-y-0.5 overflow-y-auto">{NAV.map((x, i) => <div key={x.href} className={i && NAV[i - 1].group !== x.group ? 'mt-1.5 border-t border-border pt-1.5' : ''}><NavLink item={x} /></div>)}</nav>
        <div className="mt-2 flex items-center justify-between border-t border-border pt-2">{tools}<SyncMark /></div>
        <div className="mt-1 flex justify-center empty:hidden"><AccountButton label={t('Sign in')} /></div>
      </div></aside>
      <div className="flex-1">
        <header className="flex h-14 items-center justify-between px-4 lg:hidden"><Link href="/" className="flex items-center gap-2 text-[19px] font-bold"><span className="grid size-8 place-items-center rounded-xl bg-primary text-on-primary"><GraduationCap size={18} /></span>AI Professor</Link><div className="flex items-center"><SyncMark />{tools}<AccountButton label={t('Sign in')} /></div></header>
        <main id="content" className="px-4 pb-28 lg:px-0 lg:pb-8 lg:pt-5">
          {server.state === 'off' && !isPreview && <p className="glass mb-4 px-4 py-3">{t('The AI is not connected yet, so the professor cannot answer. Figures, flashcards, notes, the planner and progress work without it.')} <Link href="/settings" className="font-medium text-primary underline">{t('Connect a free Gemini key in Settings')}</Link></p>}
          {ready ? <m.div key={path} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: 'easeOut' }}>{children}</m.div> : <div className="grid h-[60dvh] place-items-center"><BookOpen className="animate-pulse text-primary" size={34} aria-label={t('Loading')} /></div>}
        </main>
      </div>
    </div>
    <nav aria-label={t('Main')} className="solid fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
      {NAV.filter((x) => BOTTOM.includes(x.href)).map((x) => { const on = x.href === '/' ? path === '/' : path.startsWith(x.href); return <Link key={x.href} href={x.href} aria-current={on ? 'page' : undefined} className={cn('flex h-16 flex-col items-center justify-center gap-0.5 text-[13px]', on ? 'font-semibold text-primary' : 'text-muted')}><x.icon size={22} strokeWidth={on ? 2.3 : 1.8} /><span className="max-w-full truncate px-0.5">{t(x.href === '/library' ? 'Library' : x.name)}</span></Link>; })}
      <button type="button" onClick={() => setMore(true)} className={cn('flex h-16 flex-col items-center justify-center gap-0.5 text-[13px]', BOTTOM.includes(`/${path.split('/')[1]}`) ? 'text-muted' : 'font-semibold text-primary')}><MenuIcon size={22} strokeWidth={1.8} />{t('More')}</button>
    </nav>
    <Dialog open={more} onOpenChange={setMore} title={t('More')}><div className="grid grid-cols-2 gap-1.5">{NAV.filter((x) => !BOTTOM.includes(x.href)).map((x) => <NavLink key={x.href} item={x} onClick={() => setMore(false)} />)}</div></Dialog>
    <Toaster />
  </MotionConfig></LazyMotion>;
}
export function PageTitle({ title, children, about }: { title: string; children?: ReactNode; about?: string }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[28px] sm:text-[32px]">{title}</h1>{about && <p className="mt-1 max-w-[62ch] text-muted">{about}</p>}</div><div className="flex flex-wrap items-center gap-2 empty:hidden">{children}</div></div>;
}

'use client';
import { ArrowUp, CalendarDays, ChartSpline, FileText, Flame, Layers, ListChecks, PencilRuler, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card, Progress, Textarea } from '@/components/ui/controls';
import { Button } from '@/components/ui/button';
import { send, startConversation } from '@/lib/chat';
import { topicName } from '@/lib/curriculum';
import { useT } from '@/lib/i18n';
import { byDate, level, streak, suggest, weekDays } from '@/lib/learning';
import { Link, useGo } from '@/lib/nav';
import { useProfile } from '@/lib/profile';
import { useList } from '@/lib/store';
import { dayKey, daysBetween } from '@/lib/utils';
import { MicButton, minutesText } from './shared';

export function Home() {
  const { t, n, lang, date } = useT(), go = useGo(), p = useProfile(), [q, setQ] = useState('');
  const days = useList('day'), topics = useList('topic'), events = useList('event'), decks = useList('deck'), talks = useList('conversation');
  const today = dayKey(), by = useMemo(() => byDate(days), [days]), now = by.get(today), st = streak(by, today), lv = level([...by.values()].reduce((s, d) => s + d.xp, 0));
  const next = useMemo(() => suggest(topics, events, today, Date.now(), p.field).slice(0, 4), [topics, events, today, p.field]);
  const due = decks.reduce((s, d) => s + d.cards.filter((c) => c.due <= today).length, 0);
  const coming = events.filter((e) => e.date >= today && !e.done).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 4), exam = coming.find((e) => e.type === 'exam');
  const ask = (text: string) => { if (!text.trim()) return; const id = startConversation(); send(id, text.trim()); go(`/chat/${id}`); };
  const teach = (name: string) => ask(t('Teach me {topic} from the start.', { topic: name }));
  const WHY = { exam: 'Exam soon', weak: 'Needs practice', fading: 'Time to review', next: 'You are ready for this', start: 'A good start' } as const;
  const hour = new Date().getHours(), hello = t(hour < 5 ? 'Studying late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
  return <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
    <div className="space-y-4">
      <Card className="p-6 sm:p-9">
        <h1 className="text-[32px] leading-tight sm:text-[44px]">{p.name ? `${hello}, ${p.name}` : hello}</h1>
        <p className="mb-5 mt-1 text-[19px] text-muted">{t('What would you like to understand today?')}</p>
        <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex items-end gap-1 rounded-[24px] border border-border bg-input p-2 focus-within:outline-2 focus-within:outline-primary">
          <Textarea id="home-ask" rows={2} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(q); } }} aria-label={t('Ask the professor')} placeholder={t('Ask anything, from a definition to a full proof…')} className="!resize-none !border-0 !bg-transparent !outline-none sm:text-[18px]" />
          <MicButton onText={(x) => setQ(x)} /><Button type="submit" size="icon" aria-label={t('Send')} disabled={!q.trim()}><ArrowUp /></Button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">{([['/library', FileText, 'Study a PDF'], ['/homework', PencilRuler, 'Help with homework'], ['/quiz', ListChecks, 'Test me'], ['/visualize', ChartSpline, 'See it move']] as const).map(([href, I, label]) => <Button key={href} asChild variant="outline"><Link href={href}><I />{t(label)}</Link></Button>)}</div>
      </Card>
      <Card><h2 className="mb-3 text-xl">{t('Study next')}</h2>
        <div className="grid gap-2 sm:grid-cols-2">{next.map((s) => <button key={s.id} type="button" onClick={() => teach(topicName(s.id, s.name, lang))} className="rounded-2xl bg-input p-4 text-start transition hover:brightness-95 dark:hover:brightness-125"><span className="block text-[18px] font-semibold">{topicName(s.id, s.name, lang)}</span><span className="text-muted">{t(WHY[s.why])}{s.detail ? `: ${s.detail}` : ''}</span></button>)}</div>
        {!next.length && <p className="text-muted">{t('You know everything on your list. Start a new subject by asking a question.')}</p>}
      </Card>
      {talks.length > 0 && <Card><h2 className="mb-2 text-xl">{t('Continue')}</h2><ul>{talks.filter((c) => c.messages.length).slice(0, 4).map((c) => <li key={c.id} className="border-t border-border first:border-0"><Link href={`/chat/${c.id}`} className="flex min-h-12 items-center py-2 hover:text-primary"><span className="truncate">{c.title}</span></Link></li>)}</ul></Card>}
    </div>
    <div className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
      <Card><div className="flex items-center justify-between"><p className="flex items-center gap-2 text-[22px] font-semibold"><Flame className={st.now ? 'text-primary' : 'text-muted'} fill={st.now ? 'currentColor' : 'none'} />{t(st.now === 1 ? '{n} day in a row' : '{n} days in a row', { n: st.now })}</p></div>
        <div className="my-4 grid grid-cols-7 gap-1.5 text-center text-[13px] text-muted">{weekDays(today).map((d) => { const s = by.get(d)?.seconds ?? 0, share = Math.min(1, s / 60 / p.dailyMinutes), on = (by.get(d)?.xp ?? 0) > 0; return <div key={d} title={minutesText(s, t)}><div className={`mx-auto mb-1 flex h-14 w-full items-end overflow-hidden rounded-lg bg-input ${d === today ? 'outline-2 outline-primary' : ''}`}><div className="w-full rounded-lg bg-primary" style={{ height: `${on ? Math.max(14, share * 100) : 0}%` }} /></div>{date(d, { weekday: 'narrow' })}</div>; })}</div>
        <p className="mb-1.5 flex justify-between"><span>{t('Today')}</span><span className="num">{minutesText(now?.seconds ?? 0, t)} / {n(p.dailyMinutes)}</span></p><Progress value={(now?.seconds ?? 0) / 60 / p.dailyMinutes} label={t("Today's study time")} />
        <p className="mb-1.5 mt-4 flex justify-between"><span className="flex items-center gap-1.5"><Zap size={17} />{t('Level {n}', { n: lv.n })}</span><span className="num">{n(lv.into)} / {n(lv.size)} XP</span></p><Progress value={lv.into / lv.size} label={t('Level {n}', { n: lv.n })} />
      </Card>
      <Card><h2 className="mb-3 text-xl">{t('Coming up')}</h2>
        {exam && <p className="mb-3 rounded-2xl bg-primary px-4 py-3 text-on-primary"><span className="num text-[28px] font-bold leading-none">{n(daysBetween(today, exam.date))}</span> {t(daysBetween(today, exam.date) === 1 ? 'day to {exam}' : 'days to {exam}', { exam: exam.title })}</p>}
        {due > 0 && <Link href="/flashcards" className="mb-1 flex min-h-11 items-center gap-3 hover:text-primary"><Layers size={19} className="text-primary" />{t(due === 1 ? '{n} flashcard to review' : '{n} flashcards to review', { n: due })}</Link>}
        {coming.filter((e) => e !== exam).map((e) => <Link key={e.id} href="/planner" className="flex min-h-11 items-center gap-3 hover:text-primary"><CalendarDays size={19} className="shrink-0 text-muted" /><span className="flex-1 truncate">{e.title}</span><span className="num shrink-0 text-muted">{e.date === today ? e.time || t('Today') : date(e.date, { day: 'numeric', month: 'short' })}</span></Link>)}
        {!coming.length && !due && <p className="text-muted">{t('Nothing planned.')} <Link href="/planner" className="text-secondary underline underline-offset-4">{t('Make a study plan')}</Link></p>}
      </Card>
    </div>
  </div>;
}

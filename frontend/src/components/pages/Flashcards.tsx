'use client';
import { m } from 'framer-motion';
import { ChevronLeft, Layers, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Input, NativeSelect, Textarea } from '@/components/ui/controls';
import { Busy, Empty, ErrorNote } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { earn } from '@/lib/activity';
import { askJson } from '@/lib/ai';
import { useT } from '@/lib/i18n';
import { newCard, review, type Rating } from '@/lib/learning';
import { Link, useGo } from '@/lib/nav';
import { parseSource, sourceMaterial, sourceTitle } from '@/lib/source';
import { patch, put, remove, useItem, useList } from '@/lib/store';
import { dayKey, newId } from '@/lib/utils';
import { SourcePicker, type Picked } from './SourcePicker';
import { useTask } from './shared';

export function Decks({ slug }: { slug?: string }) {
  const { t, n } = useT(), go = useGo(), decks = useList('deck'), [pick, setPick] = useState<Picked>(() => ({ source: parseSource(slug) ?? { kind: 'topic' }, topic: '' })), [count, setCount] = useState('12'), job = useTask(), today = dayKey();
  const make = () => job.run('Writing your cards…', async (signal) => {
    const material = await sourceMaterial(pick.source), r = await askJson('flashcards', { ask: `Write ${count} flashcards about: ${pick.topic.trim() || sourceTitle(pick.source)}`, material, signal }), id = newId();
    put('deck', id, { title: r.title, cards: r.cards.map((c) => newCard(newId(), c.front, c.back)), createdAt: Date.now() }); go(`/flashcards/${id}`);
  });
  const empty = () => { const id = newId(); put('deck', id, { title: pick.topic.trim() || t('My cards'), cards: [], createdAt: Date.now() }); go(`/flashcards/${id}`); };
  return <div><PageTitle title={t('Flashcards')} about={t('Cards come back just before you would forget them.')} /><div className="grid gap-4 lg:grid-cols-2">
    <Card className="space-y-5"><h2 className="text-xl">{t('New cards')}</h2><SourcePicker value={pick} onChange={setPick} topicLabel={t('Topic')} /><label className="block"><span className="mb-1.5 block font-medium">{t('How many')}</span><NativeSelect value={count} onChange={(e) => setCount(e.target.value)} options={['6', '12', '20', '30'].map((x) => [x, n(+x)] as const)} /></label>
      {job.busy ? <div className="flex items-center justify-between"><Busy text={t(job.busy)} /><Button variant="outline" onClick={job.cancel}>{t('Stop')}</Button></div> : <div className="flex flex-wrap gap-2"><Button disabled={pick.source.kind === 'topic' && !pick.topic.trim()} onClick={make}>{t('Write the cards')}</Button><Button variant="outline" onClick={empty}><Plus />{t('Write my own')}</Button></div>}<ErrorNote text={job.error} retry={make} /></Card>
    {decks.length ? <ul className="space-y-3">{decks.map((d) => { const due = d.cards.filter((c) => c.due <= today).length; return <li key={d.id} className="glass flex items-center gap-2 p-4"><Link href={`/flashcards/${d.id}`} className="flex-1 hover:text-primary"><span className="line-clamp-1 text-[18px] font-semibold">{d.title}</span><span className="text-muted">{t(d.cards.length === 1 ? '{n} card' : '{n} cards', { n: d.cards.length })}</span></Link>{due > 0 && <span className="num shrink-0 rounded-full bg-primary px-3 py-1 text-on-primary">{t('{n} due', { n: due })}</span>}<Button variant="ghost" size="iconSm" aria-label={t('Delete {name}', { name: d.title })} onClick={() => remove('deck', d.id)}><Trash2 /></Button></li>; })}</ul> : <Empty icon={Layers} title={t('No cards yet')}>{t('Let the professor write them from a topic or a PDF, or write your own.')}</Empty>}
  </div></div>;
}

export function DeckView({ id }: { id: string }) {
  const { t, date } = useT(), d = useItem('deck', id), [open, setOpen] = useState(false), [study, setStudy] = useState(true), [front, setFront] = useState(''), [back, setBack] = useState(''), today = dayKey();
  const due = d?.cards.filter((c) => c.due <= today) ?? [], card = due[0];
  const rate = (r: Rating) => {
    if (!card) return;
    // A forgotten card goes to the end of today's cards.
    patch('deck', id, (x) => { const c = review(x.cards.find((y) => y.id === card.id)!, r); return { cards: r === 0 ? [...x.cards.filter((y) => y.id !== c.id), c] : x.cards.map((y) => (y.id === c.id ? c : y)) }; });
    earn('card'); setOpen(false);
  };
  useEffect(() => {
    if (!study) return;
    const f = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,textarea,select,button,a')) return; if (e.key === ' ') { e.preventDefault(); setOpen(true); } else if (open && '1234'.includes(e.key)) rate((+e.key - 1) as Rating); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!d) return <Empty icon={Layers} title={t('These cards are not here')}><Link href="/flashcards" className="text-secondary underline">{t('Back to flashcards')}</Link></Empty>;
  const wait = (r: Rating) => { const k = review(card, r).interval; return k ? t(k === 1 ? '{n} day' : '{n} days', { n: k }) : t('soon'); };
  const next = [...d.cards].map((c) => c.due).filter((x) => x > today).sort()[0];
  return <div className="mx-auto max-w-3xl space-y-4"><Link href="/flashcards" className="inline-flex min-h-9 items-center gap-1 text-muted hover:text-foreground"><ChevronLeft size={18} />{t('Flashcards')}</Link>
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-[26px]">{d.title}</h1><Button variant="outline" size="sm" onClick={() => setStudy(!study)}>{t(study ? 'Edit cards' : 'Study')}</Button></div>
    {study ? card ? <><p className="text-muted">{t(due.length === 1 ? '{n} card left today' : '{n} cards left today', { n: due.length })}</p>
      <m.div key={card.id + card.reps + card.lapses} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }} className="glass flex min-h-72 flex-col justify-center gap-5 p-7"><Prose className="text-[22px]">{card.front}</Prose>{open && <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="border-t border-border pt-5"><Prose className="text-[20px]">{card.back}</Prose></m.div>}</m.div>
      {open ? <div className="grid grid-cols-4 gap-2">{(['Again', 'Hard', 'Good', 'Easy'] as const).map((l, r) => <button key={l} type="button" onClick={() => rate(r as Rating)} className={`rounded-2xl border border-border px-1 py-3 ${r === 2 ? 'bg-primary text-on-primary' : 'bg-card hover:bg-input'}`}><span className="block font-semibold">{t(l)}</span><span className={r === 2 ? 'text-[14px]' : 'text-[14px] text-muted'}>{wait(r as Rating)}</span></button>)}</div> : <Button className="h-14 w-full" onClick={() => setOpen(true)}>{t('Show the answer')}</Button>}</>
      : <Empty icon={Layers} title={d.cards.length ? t('Done for today') : t('This deck is empty')}>{next ? t('The next card is due on {date}.', { date: date(next) }) : t('Choose “Edit cards” to add some.')}</Empty>
      : <><Card className="space-y-3"><Textarea rows={2} value={front} onChange={(e) => setFront(e.target.value)} aria-label={t('Front')} placeholder={t('Front: the question')} /><Textarea rows={2} value={back} onChange={(e) => setBack(e.target.value)} aria-label={t('Back of the card')} placeholder={t('Back: the answer')} /><Button disabled={!front.trim() || !back.trim()} onClick={() => { patch('deck', id, { cards: [...d.cards, newCard(newId(), front.trim(), back.trim())] }); setFront(''); setBack(''); }}><Plus />{t('Add the card')}</Button></Card>
        <Input defaultValue={d.title} aria-label={t('Name')} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== d.title) patch('deck', id, { title: e.target.value.trim() }); }} />
        <ul className="space-y-2">{d.cards.map((c) => <li key={c.id} className="glass flex items-start gap-2 p-4"><div className="grid flex-1 gap-3 sm:grid-cols-2"><Prose>{c.front}</Prose><Prose className="text-muted">{c.back}</Prose></div><Button variant="ghost" size="iconSm" aria-label={t('Delete this card')} onClick={() => patch('deck', id, { cards: d.cards.filter((x) => x.id !== c.id) })}><Trash2 /></Button></li>)}</ul></>}
  </div>;
}

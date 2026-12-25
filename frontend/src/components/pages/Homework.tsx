'use client';
import { Camera, ChevronLeft, Eye, Lightbulb, MessageCircle, PencilRuler, Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from 'framer-motion';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Switch, Textarea } from '@/components/ui/controls';
import { Busy, Empty, ErrorNote, toast } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { earn, evidence } from '@/lib/activity';
import { askJson, askText } from '@/lib/ai';
import { startConversation } from '@/lib/chat';
import { useT } from '@/lib/i18n';
import { Link, useGo } from '@/lib/nav';
import { shrinkPhoto } from '@/lib/pdf';
import { patch, put, remove, useItem, useList } from '@/lib/store';
import { errorText, newId } from '@/lib/utils';
import { MicButton, useTask } from './shared';

function Photo({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT(), ref = useRef<HTMLInputElement>(null);
  return <><input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) shrinkPhoto(f).then(onChange, (x) => toast(t(errorText(x)))); e.target.value = ''; }} />{value ? <div className="relative w-fit"><img src={value} alt={t('Your photo')} className="max-h-64 rounded-2xl border border-border" /><Button size="iconSm" className="absolute right-2 top-2" aria-label={t('Remove')} onClick={() => onChange('')}><X /></Button></div> : <Button variant="outline" onClick={() => ref.current?.click()}><Camera />{t('Take or add a photo')}</Button>}</>;
}

export function Homework() {
  const { t, ago } = useT(), go = useGo(), all = useList('homework'), [text, setText] = useState(''), [photo, setPhoto] = useState(''), [hints, setHints] = useState(true), job = useTask();
  const solve = () => job.run('Working through the problem…', async (signal) => {
    const r = await askJson('homework', { ask: photo ? 'The problem is in the attached photo.' : 'Help me with this problem.', work: text, images: photo ? [photo] : [], signal });
    if (r.unclear && !r.steps.length) { job.setError(r.unclear); return; }
    const id = newId();
    put('homework', id, { problem: r.problem || text, ...(photo ? { image: photo } : {}), solution: r, hints: hints ? 1 : 3, steps: hints ? 0 : 1, showAnswer: false, createdAt: Date.now() });
    go(`/homework/${id}`);
  });
  return <div><PageTitle title={t('Homework')} about={t('Get a hint first, then one step at a time.')} /><div className="grid gap-4 lg:grid-cols-2"><Card className="space-y-4"><h2 className="text-xl">{t('Your problem')}</h2><div className="flex items-end gap-1"><Textarea id="problem" dir="auto" rows={5} value={text} onChange={(e) => setText(e.target.value)} aria-label={t('Your problem')} placeholder={t('Type the problem, or add a photo of it.')} /><MicButton onText={(x) => setText(x)} /></div><Photo value={photo} onChange={setPhoto} /><Switch label={t('Hints first')} hint={t('Try it yourself before you see the steps.')} checked={hints} onCheckedChange={setHints} />
    {job.busy ? <div className="flex items-center justify-between"><Busy text={t(job.busy)} /><Button variant="outline" onClick={job.cancel}>{t('Stop')}</Button></div> : <Button disabled={!text.trim() && !photo} onClick={solve}>{t('Help me solve it')}</Button>}<ErrorNote text={job.error} /></Card>
    {all.length ? <Card><h2 className="mb-2 text-xl">{t('Earlier problems')}</h2><ul>{all.map((h) => <li key={h.id} className="flex items-center gap-2 border-t border-border py-1 first:border-0"><Link href={`/homework/${h.id}`} className="min-h-12 flex-1 py-1 hover:text-primary"><span className="line-clamp-1 font-medium">{h.solution?.topic || h.problem}</span><span className="line-clamp-1 text-[15px] text-muted">{ago(h.createdAt)}, {h.problem.replace(/\$/g, '')}</span></Link><Button variant="ghost" size="iconSm" aria-label={t('Delete {name}', { name: h.solution?.topic ?? '' })} onClick={() => remove('homework', h.id)}><Trash2 /></Button></li>)}</ul></Card> : <Empty icon={PencilRuler} title={t('Learn from each problem')}>{t('You get three hints that go from gentle to clear. After that you open the solution step by step, with the reason for each step.')}</Empty>}</div></div>;
}

export function Problem({ id }: { id: string }) {
  const { t } = useT(), go = useGo(), h = useItem('homework', id), [mine, setMine] = useState(''), [photo, setPhoto] = useState(''), [live, setLive] = useState(''), check = useTask(), more = useTask();
  if (!h?.solution) return <Empty icon={PencilRuler} title={t('This problem is not here')}><Link href="/homework" className="text-secondary underline">{t('Back to homework')}</Link></Empty>;
  const s = h.solution, done = h.steps >= s.steps.length;
  const checkWork = () => check.run('Reading your work…', async (signal) => { setLive(''); const { text } = await askText('check_work', { ask: 'Check my work.', work: `Problem: ${h.problem}\n\nMy work:\n${mine}`, images: photo ? [photo] : [], signal, onText: setLive }); patch('homework', id, { feedback: text }); setLive(''); });
  const similar = () => more.run('Writing similar problems…', async (signal) => { const r = await askJson('similar', { ask: 'Write similar practice problems.', work: h.problem, signal }); patch('homework', id, { similar: r.problems }); });
  // How much help was needed is the evidence for the topic: none, hints, steps or the answer.
  const reveal = (part: Partial<typeof h>) => patch('homework', id, part);
  const finish = (score: number) => { reveal({ finished: true }); if (s.topic) evidence(s.topic, '', score); earn('homework'); toast(t('Added to your progress')); };
  const discuss = () => { const c = startConversation({ title: s.topic || t('Homework'), about: `The student is working on this problem:\n${h.problem}\n\nCorrect solution (do not reveal more than asked):\n${s.steps.map((x) => `${x.title}: ${x.work}`).join('\n')}\nAnswer: ${s.answer}` }); go(`/chat/${c}`); };
  return <div className="mx-auto max-w-3xl space-y-4"><Link href="/homework" className="inline-flex min-h-9 items-center gap-1 text-muted hover:text-foreground"><ChevronLeft size={18} />{t('Homework')}</Link>
    <Card className="space-y-3 p-6">{h.image && <img src={h.image} alt={t('Your photo')} className="max-h-72 rounded-2xl" />}<Prose className="text-[20px]">{h.problem}</Prose>{s.topic && <p className="text-muted">{s.topic}</p>}</Card>
    <Card><h2 className="mb-3 flex items-center gap-2 text-xl"><Lightbulb className="text-primary" />{t('Hints')}</h2><ol className="space-y-3">{s.hints.slice(0, h.hints).map((x, i) => <li key={i}><m.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><Prose className="rounded-2xl bg-input p-4">{x}</Prose></m.div></li>)}</ol>{h.hints < s.hints.length && <Button variant="outline" className="mt-3" onClick={() => reveal({ hints: h.hints + 1 })}>{t('Another hint')}</Button>}</Card>
    <Card className="space-y-3"><h2 className="text-xl">{t('Your attempt')}</h2><Textarea dir="auto" rows={4} value={mine} onChange={(e) => setMine(e.target.value)} aria-label={t('Your attempt')} placeholder={t('Write your work here, or add a photo of it.')} /><div className="flex flex-wrap items-center gap-2"><Photo value={photo} onChange={setPhoto} />{check.busy ? <Busy text={t(check.busy)} /> : <Button disabled={!mine.trim() && !photo} onClick={checkWork}>{t('Check my work')}</Button>}</div><ErrorNote text={check.error} retry={checkWork} />{(live || h.feedback) && <Prose live={!!live} className="rounded-2xl bg-input p-4">{live || h.feedback!}</Prose>}</Card>
    <Card><h2 className="mb-3 text-xl">{t('Solution')}</h2>{h.steps > 0 && <ol className="space-y-5">{s.steps.slice(0, h.steps).map((x, i) => <li key={i} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3"><span className="num grid size-9 place-items-center rounded-full bg-primary font-semibold text-on-primary">{i + 1}</span><m.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><h3 className="pt-1 text-[18px]">{x.title}</h3><Prose>{x.work}</Prose>{x.why && <Prose className="mt-1 text-muted">{x.why}</Prose>}</m.div></li>)}</ol>}
      {!done && <Button variant="outline" className="mt-4" onClick={() => reveal({ steps: h.steps + 1 })}><Eye />{t(h.steps ? 'Next step' : 'Show the first step')}</Button>}
      {done && !h.showAnswer && <Button className="mt-4" onClick={() => reveal({ showAnswer: true })}>{t('Show the answer')}</Button>}{h.showAnswer && <div className="mt-5 space-y-2 rounded-2xl bg-input p-4"><Prose className="text-[19px] font-medium">{s.answer}</Prose>{s.check && <Prose className="text-muted">{s.check}</Prose>}</div>}</Card>
    {!h.finished && <Card><h2 className="mb-3 text-xl">{t('How did it go?')}</h2><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => finish(1)}>{t('I solved it myself')}</Button><Button variant="outline" onClick={() => finish(0.6)}>{t('With some help')}</Button><Button variant="outline" onClick={() => finish(0.2)}>{t('I needed the solution')}</Button></div></Card>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={discuss}><MessageCircle />{t('Discuss it with the professor')}</Button>{!h.similar && !more.busy && <Button variant="outline" onClick={similar}>{t('Similar problems')}</Button>}{more.busy && <Busy text={t(more.busy)} />}</div><ErrorNote text={more.error} retry={similar} />
    {h.similar?.map((x, i) => <Card key={i}><Prose>{x.q}</Prose>{x.hint && <details className="mt-3"><summary className="min-h-9 text-secondary">{t('Hint')}</summary><Prose>{x.hint}</Prose></details>}<details className="mt-1"><summary className="min-h-9 text-secondary">{t('Answer')}</summary><Prose>{x.answer}</Prose></details></Card>)}
  </div>;
}

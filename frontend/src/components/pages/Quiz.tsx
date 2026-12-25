'use client';
import { Check, ListChecks, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Chip, Input, NativeSelect, Progress, Textarea } from '@/components/ui/controls';
import { Busy, Empty, ErrorNote } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { earn, evidence } from '@/lib/activity';
import { askJson } from '@/lib/ai';
import { topicName } from '@/lib/curriculum';
import { useT } from '@/lib/i18n';
import { isWeak, strength } from '@/lib/learning';
import { Link, useGo } from '@/lib/nav';
import { knownTopics } from '@/lib/profile';
import { gradeLocally, isWritten, shuffleOptions } from '@/lib/quiz';
import { parseSource, sourceMaterial, sourceTitle } from '@/lib/source';
import { patch, put, remove, useItem, useList } from '@/lib/store';
import type { Grade, Question, Quiz as QuizData } from '@/lib/types';
import { cn, newId } from '@/lib/utils';
import { SourcePicker, type Picked } from './SourcePicker';
import { MicButton, useTask } from './shared';

const TYPES: [Question['type'], string][] = [['mcq', 'Multiple choice'], ['truefalse', 'True or false'], ['numerical', 'Numerical'], ['short', 'Short answer'], ['long', 'Long answer']];

function Create({ slug }: { slug?: string }) {
  const { t, lang } = useT(), go = useGo(), topics = useList('topic'), [pick, setPick] = useState<Picked>(() => ({ source: parseSource(slug) ?? { kind: 'topic' }, topic: '' })), [types, setTypes] = useState<Question['type'][]>(['mcq', 'numerical', 'short']), [count, setCount] = useState('6'), [hard, setHard] = useState('mixed'), job = useTask();
  const weak = topics.filter((x) => isWeak(x)).sort((a, b) => strength(a) - strength(b)).slice(0, 5);
  const ready = types.length > 0 && (pick.source.kind !== 'topic' || !!pick.topic.trim());
  const make = () => job.run('Writing your quiz…', async (signal) => {
    const material = await sourceMaterial(pick.source), about = pick.topic.trim() || sourceTitle(pick.source);
    const r = await askJson('quiz', { ask: `Write a quiz with ${count} questions about: ${about}\nTypes to use: ${types.join(', ')}\nDifficulty: ${hard}\n${knownTopics()}`, material, signal });
    const questions = r.questions.filter((q) => types.includes(q.type)).map((q) => shuffleOptions(q));
    if (!questions.length) throw new Error('The answer came back in the wrong form. Try again.');
    const id = newId();
    put('quiz', id, { title: r.title, questions, answers: {}, grades: {}, finishedAt: 0, score: 0, seconds: 0, createdAt: Date.now() });
    go(`/quiz/${id}`);
  });
  return <Card className="space-y-5"><h2 className="text-xl">{t('New quiz')}</h2><SourcePicker value={pick} onChange={setPick} topicLabel={t('Topic')} />
    {weak.length > 0 && pick.source.kind === 'topic' && <div><p className="mb-2 font-medium">{t('Your weak topics')}</p><div className="flex flex-wrap gap-2">{weak.map((w) => <Chip key={w.id} onClick={() => setPick({ ...pick, topic: topicName(w.id, w.name, lang) })} on={pick.topic === topicName(w.id, w.name, lang)}>{topicName(w.id, w.name, lang)}</Chip>)}</div></div>}
    <div><p className="mb-2 font-medium">{t('Question types')}</p><div className="flex flex-wrap gap-2">{TYPES.map(([k, l]) => <Chip key={k} on={types.includes(k)} onClick={() => setTypes(types.includes(k) ? types.filter((x) => x !== k) : [...types, k])}>{t(l)}</Chip>)}</div></div>
    <div className="grid grid-cols-2 gap-3"><label><span className="mb-1.5 block font-medium">{t('Questions')}</span><NativeSelect value={count} onChange={(e) => setCount(e.target.value)} options={['3', '6', '10', '15'].map((x) => [x, t('{n}', { n: +x })] as const)} /></label><label><span className="mb-1.5 block font-medium">{t('Difficulty')}</span><NativeSelect value={hard} onChange={(e) => setHard(e.target.value)} options={[['easy', t('Easy')], ['mixed', t('Mixed')], ['hard', t('Hard')], ['exam level', t('Like an exam')]]} /></label></div>
    {job.busy ? <div className="flex items-center justify-between"><Busy text={t(job.busy)} /><Button variant="outline" onClick={job.cancel}>{t('Stop')}</Button></div> : <Button disabled={!ready} onClick={make}>{t('Write the quiz')}</Button>}<ErrorNote text={job.error} retry={make} /></Card>;
}

export function Quizzes({ slug }: { slug?: string }) {
  const { t, n, ago } = useT(), all = useList('quiz');
  return <div><PageTitle title={t('Quizzes')} about={t('Each answer teaches the app what you know, so it can suggest what to study next.')} /><div className="grid gap-4 lg:grid-cols-2"><Create key={slug} slug={slug} />
    {all.length ? <Card><h2 className="mb-2 text-xl">{t('Your quizzes')}</h2><ul>{all.map((q) => <li key={q.id} className="flex items-center gap-2 border-t border-border py-1 first:border-0"><Link href={`/quiz/${q.id}`} className="flex min-h-12 flex-1 items-center justify-between gap-3 hover:text-primary"><span><span className="line-clamp-1 font-medium">{q.title}</span><span className="text-[15px] text-muted">{ago(q.createdAt)}, {t(q.questions.length === 1 ? '{n} question' : '{n} questions', { n: q.questions.length })}</span></span><span className="num shrink-0 text-[19px] font-semibold">{q.finishedAt ? `${n(q.score * 100)}%` : <span className="text-[15px] font-normal text-muted">{t('Not finished')}</span>}</span></Link><Button variant="ghost" size="iconSm" aria-label={t('Delete {name}', { name: q.title })} onClick={() => remove('quiz', q.id)}><Trash2 /></Button></li>)}</ul></Card> : <Empty icon={ListChecks} title={t('No quizzes yet')}>{t('Choose a topic or one of your PDFs. Written answers are graded with feedback.')}</Empty>}</div></div>;
}

function Answer({ q, value, onChange, locked, grade }: { q: Question; value: string; onChange: (v: string) => void; locked: boolean; grade?: Grade }) {
  const { t } = useT();
  if (q.type === 'mcq' || q.type === 'truefalse') {
    const options = q.type === 'mcq' ? q.options.map((o, i) => [String(i), o] as const) : [['true', t('True')], ['false', t('False')]] as const, right = String(q.answer);
    return <div role="radiogroup" className={q.type === 'truefalse' ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>{options.map(([v, label]) => { const on = value === v, good = locked && v === right, bad = locked && on && v !== right; return <button key={v} type="button" role="radio" aria-checked={on} disabled={locked} onClick={() => onChange(v)} className={cn('flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-4 py-2 text-start transition', good ? 'border-good' : bad ? 'border-bad' : on ? 'border-primary bg-input' : 'border-border bg-card', !locked && 'hover:bg-input')}><span className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2', good ? 'border-good text-good' : bad ? 'border-bad text-bad' : on ? 'border-primary bg-primary text-on-primary' : 'border-border')}>{good ? <Check size={15} strokeWidth={3} /> : bad ? <X size={15} strokeWidth={3} /> : on ? <Check size={14} strokeWidth={3} /> : null}</span><Prose className="flex-1">{label}</Prose></button>; })}</div>;
  }
  if (q.type === 'numerical') return <div className="flex max-w-sm items-center gap-2"><Input dir="ltr" inputMode="text" value={value} disabled={locked} onChange={(e) => onChange(e.target.value)} aria-label={t('Your answer')} placeholder={t('A number, such as 0.5 or 1/2')} />{q.unit && <span>{q.unit}</span>}{locked && grade && (grade.score === 1 ? <Check className="shrink-0 text-good" aria-label={t('Right')} /> : <X className="shrink-0 text-bad" aria-label={t('Wrong')} />)}</div>;
  return <div className="flex items-end gap-1"><Textarea dir="auto" rows={q.type === 'long' ? 8 : 3} value={value} disabled={locked} onChange={(e) => onChange(e.target.value)} aria-label={t('Your answer')} placeholder={t('Write in your own words. You can use $…$ for mathematics.')} />{!locked && <MicButton onText={(x, done) => { if (done) onChange(value ? `${value} ${x}` : x); }} />}</div>;
}

export function TakeQuiz({ id }: { id: string }) {
  const { t, n, lang } = useT(), go = useGo(), q = useItem('quiz', id), [i, setI] = useState(0), [draft, setDraft] = useState<Record<number, string>>(q?.answers ?? {}), start = useRef(Date.now()), job = useTask();
  // Save answers as the student moves on, not on each key press.
  const latest = useRef(draft); useEffect(() => { latest.current = draft; });
  useEffect(() => () => { patch('quiz', id, (d) => (d.finishedAt ? {} : { answers: latest.current, seconds: d.seconds + Math.round((Date.now() - start.current) / 1000) })); }, [id]);
  if (!q) return <Empty icon={ListChecks} title={t('This quiz is not here')}><Link href="/quiz" className="text-secondary underline">{t('Back to quizzes')}</Link></Empty>;
  const finish = () => job.run('Grading your answers…', async (signal) => {
    const grades: Record<number, Grade> = {}, open: number[] = [];
    q.questions.forEach((x, k) => { const a = (draft[k] ?? '').trim(); if (isWritten(x) && a) open.push(k); else grades[k] = { score: isWritten(x) ? 0 : gradeLocally(x, a) }; });
    if (open.length) {
      const work = open.map((k) => { const x = q.questions[k] as Extract<Question, { rubric: string[] }>; return `Question ${k}: ${x.q}\nModel answer: ${x.answer}\nRubric: ${x.rubric.join('; ')}\nStudent's answer: ${draft[k]}`; }).join('\n\n---\n\n');
      const r = await askJson('grade', { ask: `Grade these answers. Use the question numbers ${open.join(', ')} as ids.`, work, signal });
      for (const g of r.grades) if (open.includes(g.id)) grades[g.id] = { score: g.score, feedback: g.feedback };
      if (open.some((k) => !grades[k])) throw new Error('Some answers were not graded. Try again.');
    }
    const score = q.questions.reduce((s, _, k) => s + grades[k].score, 0) / q.questions.length;
    patch('quiz', id, (d) => ({ answers: draft, grades, score, finishedAt: Date.now(), seconds: d.seconds + Math.round((Date.now() - start.current) / 1000) }));
    q.questions.forEach((x, k) => evidence(x.topic, '', grades[k].score));
    earn('quiz'); const right = q.questions.filter((_, k) => grades[k].score >= 0.8).length; if (right) earn('correct', right);
    scrollTo(0, 0);
  });
  if (q.finishedAt) return <Results q={q} again={() => { const k = newId(); put('quiz', k, { ...q, questions: q.questions.map((x) => shuffleOptions(x)), answers: {}, grades: {}, finishedAt: 0, score: 0, seconds: 0, createdAt: Date.now() }); go(`/quiz/${k}`); }} lang={lang} />;
  const x = q.questions[i], blank = q.questions.filter((_, k) => !(draft[k] ?? '').trim()).length, last = i === q.questions.length - 1;
  return <div className="mx-auto max-w-3xl space-y-4"><h1 className="text-[24px]">{q.title}</h1><div className="flex items-center gap-3"><Progress className="flex-1" value={(i + 1) / q.questions.length} label={t('Progress')} /><span className="num text-muted">{n(i + 1)} / {n(q.questions.length)}</span></div>
    <Card className="space-y-5 p-6"><Prose className="text-[19px]">{x.q}</Prose><Answer key={i} q={x} value={draft[i] ?? ''} onChange={(v) => setDraft({ ...draft, [i]: v })} locked={!!job.busy} /></Card>
    <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={!i || !!job.busy} onClick={() => setI(i - 1)}>{t('Back')}</Button>{last ? <Button disabled={!!job.busy} onClick={finish}>{t('Finish')}</Button> : <Button onClick={() => setI(i + 1)}>{t((draft[i] ?? '').trim() ? 'Next' : 'Skip for now')}</Button>}</div>
    {last && blank > 0 && !job.busy && <p className="text-muted">{t(blank === 1 ? '{n} question has no answer yet. It counts as zero.' : '{n} questions have no answer yet. They count as zero.', { n: blank })}</p>}
    {job.busy && <Busy text={t(job.busy)} />}<ErrorNote text={job.error} retry={finish} />
  </div>;
}

function Results({ q, again, lang }: { q: QuizData; again: () => void; lang: 'en' | 'bn' }) {
  const { t, n } = useT(), worst = [...new Set(q.questions.filter((_, k) => q.grades[k].score < 0.6).map((x) => x.topic))];
  return <div className="mx-auto max-w-3xl space-y-4"><Card className="flex flex-wrap items-center justify-between gap-5 p-6"><div><h1 className="text-[24px]">{q.title}</h1><p className="mt-1 text-muted">{worst.length ? t('Look again at: {topics}', { topics: worst.join(', ') }) : t('You know this well. Try a harder quiz or a new topic.')}</p></div><p className="num text-[60px] font-bold leading-none text-primary">{n(q.score * 100)}%</p><div className="flex w-full flex-wrap gap-2"><Button variant="outline" onClick={again}><RotateCcw />{t('Take it again')}</Button><Button asChild><Link href="/quiz"><Plus />{t('New quiz')}</Link></Button></div></Card>
    {q.questions.map((x, k) => { const g = q.grades[k]; return <Card key={k} className="space-y-4"><div className="flex items-start justify-between gap-4"><Prose className="flex-1 text-[18px]">{x.q}</Prose><span className={cn('num shrink-0 font-semibold', g.score >= 0.8 ? 'text-good' : g.score < 0.5 ? 'text-bad' : '')}>{n(g.score * 100)}%</span></div><Answer q={x} value={q.answers[k] ?? ''} onChange={() => {}} locked grade={g} />
      {g.feedback && <Prose className="rounded-2xl bg-input p-4">{g.feedback}</Prose>}
      {x.type === 'numerical' && <p>{t('Answer')}: <span className="num font-semibold">{x.answer} {x.unit}</span></p>}{isWritten(x) && <div><h3 className="mb-1 text-[16px]">{t('Model answer')}</h3><Prose>{x.answer}</Prose></div>}
      {x.explain && <div><h3 className="mb-1 text-[16px]">{t('Why')}</h3><Prose>{x.explain}</Prose></div>}<p className="text-[15px] text-muted" lang={lang}>{x.topic}</p></Card>; })}</div>;
}

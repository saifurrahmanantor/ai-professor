'use client';
import { ArrowUp, ChevronLeft, Copy, GraduationCap, LogOut, Share2, Trophy, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, Textarea } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { Busy, Empty, ErrorNote, toast } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { AccountButton, useWho } from '@/lib/auth';
import { copy } from '@/lib/clipboard';
import { useT } from '@/lib/i18n';
import { byDate, newCard } from '@/lib/learning';
import { Link, useGo } from '@/lib/nav';
import { api, isPreview } from '@/lib/platform';
import { useProfile } from '@/lib/profile';
import { S } from '@/lib/schemas';
import { list, put, useList } from '@/lib/store';
import { addDays, cn, dayKey, errorText, newId, weekStart } from '@/lib/utils';

interface Group { id: string; name: string; code: string; members: number }
interface Message { id: number; name: string; from_ai: boolean; body: string; mine: boolean | null; attachment: { kind: string; title: string; data: unknown } | null }
const post = (path: string, body: unknown, method = 'POST') => api(path, { method, body: JSON.stringify(body) });

export function Groups() {
  const { t } = useT(), who = useWho(), go = useGo(), p = useProfile(), [groups, setGroups] = useState<Group[] | null>(null), [error, setError] = useState(''), [name, setName] = useState(''), [code, setCode] = useState(''), [me, setMe] = useState('');
  const load = useCallback(() => { setError(''); api('/api/groups').then((r) => r.json()).then(setGroups, (e) => setError(errorText(e))); }, []);
  useEffect(() => { if (who.id) load(); }, [who.id, load]);
  useEffect(() => { setMe(p.name); }, [p.name]);
  if (!who.id || isPreview) return <div><PageTitle title={t('Study groups')} /><Empty icon={Users} title={t('Study with friends')}><p>{t('A group has a shared chat where anyone can call the professor, a weekly score board, and shared notes, cards and quizzes.')}</p><p className="mt-3">{t(isPreview ? 'Groups connect different people, so they start working when the app is online with accounts.' : who.canSignIn ? 'Sign in to create or join a group.' : 'Groups need accounts, which are not set up on this site yet.')}</p><div className="mt-4 flex justify-center"><AccountButton label={t('Sign in')} /></div></Empty></div>;
  const enter = (r: Promise<Response>) => { setError(''); r.then((x) => x.json()).then((g: Group) => go(`/groups/${g.id}`), (e) => setError(errorText(e))); };
  return <div><PageTitle title={t('Study groups')} /><div className="grid gap-4 lg:grid-cols-2"><div className="space-y-4"><Card><Field label={t('Your name in groups')}><Input value={me} onChange={(e) => setMe(e.target.value)} maxLength={60} /></Field></Card><Card className="space-y-3"><h2 className="text-xl">{t('Start a group')}</h2><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); enter(post('/api/groups', { name, member: me })); }}><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('Group name')} aria-label={t('Group name')} /><Button type="submit" disabled={!name.trim() || !me.trim()}>{t('Create')}</Button></form></Card><Card className="space-y-3"><h2 className="text-xl">{t('Join a group')}</h2><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); enter(post('/api/groups/join', { code, member: me })); }}><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('Group code')} aria-label={t('Group code')} className="uppercase" /><Button type="submit" variant="outline" disabled={code.trim().length < 4 || !me.trim()}>{t('Join')}</Button></form></Card><ErrorNote text={error} retry={load} /></div>
    <Card><h2 className="mb-2 text-xl">{t('Your groups')}</h2>{groups === null && !error ? <Busy text={t('Loading')} /> : groups?.length ? <ul>{groups.map((g) => <li key={g.id} className="border-t border-border first:border-0"><Link href={`/groups/${g.id}`} className="flex min-h-14 items-center justify-between hover:text-primary"><span className="font-medium">{g.name}</span><span className="text-muted">{t(g.members === 1 ? '{n} member' : '{n} members', { n: g.members })}</span></Link></li>)}</ul> : <p className="text-muted">{t('You are not in a group yet.')}</p>}</Card></div></div>;
}

export function GroupView({ id }: { id: string }) {
  const { t, n } = useT(), who = useWho(), go = useGo(), p = useProfile(), days = useList('day'), [group, setGroup] = useState<Group | null>(null), [messages, setMessages] = useState<Message[]>([]), [board, setBoard] = useState<{ name: string; xp: number; me: boolean }[]>([]), [text, setText] = useState(''), [error, setError] = useState(''), [share, setShare] = useState(false), [leave, setLeave] = useState(false), [waiting, setWaiting] = useState(false), last = useRef(0), box = useRef<HTMLDivElement>(null);
  const week = weekStart(dayKey()), xp = useMemo(() => { const b = byDate(days); return Array.from({ length: 7 }, (_, i) => b.get(addDays(week, i))?.xp ?? 0).reduce((a, x) => a + x, 0); }, [days, week]);
  const pull = useCallback(async () => {
    try {
      const r: { messages: Message[]; board: typeof board } = await (await api(`/api/groups/${id}?week=${week}&after=${last.current}`)).json();
      setBoard(r.board); setError('');
      const fresh = r.messages.filter((m) => m.id > last.current);
      if (fresh.length) { last.current = fresh[fresh.length - 1].id; setMessages((old) => [...old, ...fresh].slice(-300)); if (fresh.some((m) => m.from_ai)) setWaiting(false); setTimeout(() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }), 60); }
    } catch (e) { setError(errorText(e)); }
  }, [id, week]);
  useEffect(() => {
    if (!who.id || isPreview) return;
    api('/api/groups').then((r) => r.json()).then((l: Group[]) => setGroup(l.find((g) => g.id === id) ?? null), () => {});
    let on = true, timer: ReturnType<typeof setTimeout>;
    // One request at a time, so answers never overlap.
    const loop = async () => { if (document.visibilityState === 'visible') await pull(); if (on) timer = setTimeout(loop, 4000); };
    void loop();
    return () => { on = false; clearTimeout(timer); };
  }, [who.id, id, pull]);
  useEffect(() => { if (who.id) post(`/api/groups/${id}/score`, { xp, week, member: p.name || who.name || 'Student' }, 'PUT').catch(() => {}); }, [who.id, who.name, id, xp, week, p.name]);
  const send = async (ask: boolean, attachment?: Message['attachment'], body = text.trim()) => { if (!body) return; try { await post(`/api/groups/${id}/messages`, { body, ask, attachment: attachment ?? null, language: p.language }); setText(''); if (ask) setWaiting(true); await pull(); } catch (e) { toast(t(errorText(e))); } };
  const take = (a: NonNullable<Message['attachment']>) => {
    // Shared content comes from other people, so it is checked like an AI answer.
    const k = newId(), at = Date.now();
    try {
      if (a.kind === 'note') { put('note', k, { title: a.title, body: String((a.data as { body?: unknown }).body ?? ''), createdAt: at }); go(`/notes/${k}`); }
      else if (a.kind === 'deck') { const d = S.flashcards.parse(a.data); put('deck', k, { title: a.title, cards: d.cards.map((c) => newCard(newId(), c.front, c.back)), createdAt: at }); go(`/flashcards/${k}`); }
      else if (a.kind === 'quiz') { const d = S.quiz.parse(a.data); put('quiz', k, { title: a.title, questions: d.questions, answers: {}, grades: {}, finishedAt: 0, score: 0, seconds: 0, createdAt: at }); go(`/quiz/${k}`); }
    } catch { toast(t('This could not be opened.')); }
  };
  const things = [...list('quiz').map((q) => ({ kind: 'quiz', label: 'Quiz', title: q.title, data: { title: q.title, questions: q.questions } })), ...list('deck').map((d) => ({ kind: 'deck', label: 'Flashcards', title: d.title, data: { title: d.title, cards: d.cards.map(({ front, back }) => ({ front, back })) } })), ...list('note').map((x) => ({ kind: 'note', label: 'Note', title: x.title, data: { body: x.body } }))].slice(0, 60);
  if (!who.id || isPreview) return <Groups />;
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]"><section className="flex h-[calc(100dvh-10rem)] flex-col lg:h-[calc(100dvh-3.5rem)]"><div className="mb-2 flex items-center gap-2"><Button asChild variant="ghost" size="iconSm"><Link href="/groups" aria-label={t('Study groups')}><ChevronLeft /></Link></Button><h1 className="flex-1 truncate text-[22px]">{group?.name ?? ''}</h1>{group && <Button variant="outline" size="sm" className="num" onClick={async () => toast(t((await copy(group.code)) ? 'Code copied. Send it to your friends.' : 'Copying was refused by the browser'))}><Copy />{group.code}</Button>}<Button variant="ghost" size="iconSm" aria-label={t('Leave the group')} onClick={() => setLeave(true)}><LogOut /></Button></div>
    <div ref={box} className="glass min-h-0 flex-1 space-y-4 overflow-y-auto p-4">{messages.map((m) => <div key={m.id} className={cn('w-fit max-w-[90%]', m.mine && 'ms-auto')}><p className={cn('mb-0.5 text-[14px] text-muted', m.mine && 'text-end')}>{m.from_ai ? t('Professor') : m.name}</p>{m.from_ai ? <Prose>{m.body}</Prose> : <div dir="auto" className={cn('whitespace-pre-wrap rounded-[20px] px-4 py-2 [overflow-wrap:anywhere]', m.mine ? 'bg-primary text-on-primary' : 'bg-input')}>{m.body}{m.attachment && <Button variant="outline" size="sm" className={cn('mt-2 flex max-w-full', m.mine && 'text-foreground bg-popover')} onClick={() => take(m.attachment!)}><span className="truncate">{t('Open')}: {m.attachment.title}</span></Button>}</div>}</div>)}{waiting && <Busy text={t('The professor is thinking…')} />}{!messages.length && !error && <p className="text-muted">{t('Say hello, or ask the professor something together.')}</p>}<ErrorNote text={error} /></div>
    <form className="glass mt-2 flex items-end gap-1 !rounded-[26px] p-1.5" onSubmit={(e) => { e.preventDefault(); void send(false); }}><Button variant="ghost" size="icon" aria-label={t('Share')} onClick={() => setShare(true)}><Share2 /></Button><Textarea rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} aria-label={t('Message')} placeholder={t('Message the group')} className="!min-h-[44px] max-h-40 !resize-none !border-0 !bg-transparent !outline-none [field-sizing:content]" /><Button variant="outline" className="max-sm:size-11 max-sm:px-0" aria-label={t('Ask professor')} disabled={!text.trim()} onClick={() => send(true)}><GraduationCap /><span className="max-sm:hidden">{t('Ask professor')}</span></Button><Button type="submit" size="icon" aria-label={t('Send')} disabled={!text.trim()}><ArrowUp /></Button></form></section>
    <Card className="self-start"><h2 className="mb-3 flex items-center gap-2 text-xl"><Trophy size={20} className="text-primary" />{t('This week')}</h2><ol className="space-y-1">{board.map((b, i) => <li key={i} className={cn('flex min-h-10 items-center gap-3 rounded-xl px-3', b.me && 'bg-input font-semibold')}><span className="num w-5 text-muted">{n(i + 1)}</span><span className="flex-1 truncate">{b.name}</span><span className="num">{n(b.xp)} XP</span></li>)}</ol></Card>
    <Dialog open={share} onOpenChange={setShare} title={t('Share with the group')}>{things.length ? <ul>{things.map((x, i) => <li key={i}><button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-start hover:bg-input" onClick={() => { setShare(false); void send(false, { kind: x.kind, title: x.title, data: x.data }, t('I shared: {name}', { name: x.title })); }}><span className="truncate">{x.title}</span><span className="shrink-0 text-muted">{t(x.label)}</span></button></li>)}</ul> : <p className="text-muted">{t('Notes, cards and quizzes you make can be shared here.')}</p>}</Dialog>
    <Dialog open={leave} onOpenChange={setLeave} title={t('Leave this group?')}><p>{t('You can come back with the code while someone is still in the group.')}</p><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setLeave(false)}>{t('Stay')}</Button><Button onClick={() => api(`/api/groups/${id}/me`, { method: 'DELETE' }).then(() => go('/groups'), (e) => toast(t(errorText(e))))}>{t('Leave')}</Button></div></Dialog></div>;
}

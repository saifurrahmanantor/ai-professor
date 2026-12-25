'use client';
import { ArrowDown, ArrowUp, Copy, Download, EllipsisVertical, FilePlus2, History, ImagePlus, Layers, ListChecks, Pencil, Plus, RotateCcw, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { Menu, MenuItem } from '@/components/ui/dropdown-menu';
import { Busy, ErrorNote, toast } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { earn } from '@/lib/activity';
import { retry, send, stop, useLive } from '@/lib/chat';
import { copy } from '@/lib/clipboard';
import { useT } from '@/lib/i18n';
import { Link, useGo } from '@/lib/nav';
import { shrinkPhoto } from '@/lib/pdf';
import { canSpeak, saveFile, speak, stopSpeaking } from '@/lib/platform';
import { languageCode, LANGUAGES, saveProfile, useProfile } from '@/lib/profile';
import { speakable } from '@/lib/speakable';
import { patch, put, remove, useItem, useList } from '@/lib/store';
import type { ChatMessage, Conversation, Level } from '@/lib/types';
import { cn, errorText, newId } from '@/lib/utils';
import { MicButton } from './shared';

export const LEVELS: [Level, string][] = [['beginner', 'Beginner'], ['undergraduate', 'Undergraduate'], ['graduate', "Master's"], ['research', 'PhD and research']];

export function ListenButton({ text }: { text: string }) {
  const { t } = useT(), p = useProfile(), [on, setOn] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  if (!canSpeak()) return null;
  const go = () => { if (on) { stopSpeaking(); setOn(false); return; } setOn(true); const code = languageCode(p.language); speak(speakable(text, code), code, p.voiceRate).catch((e) => toast(t(errorText(e)))).finally(() => setOn(false)); };
  return <Button variant="ghost" size="iconSm" onClick={go} aria-label={t(on ? 'Stop reading' : 'Read aloud')}>{on ? <VolumeX /> : <Volume2 />}</Button>;
}

export function Thread({ id, init, onPage, starters, className }: { id: string; init?: Partial<Conversation>; onPage?: (n: number) => void; starters?: string[]; className?: string }) {
  const { t } = useT(), go = useGo(), c = useItem('conversation', id), live = useLive(id), [text, setText] = useState(''), [photos, setPhotos] = useState<string[]>([]), [edit, setEdit] = useState(-1);
  const box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), stick = useRef(true), [away, setAway] = useState(false);
  const messages = c?.messages ?? [];
  const down = (smooth = false) => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  useEffect(() => { if (stick.current) down(); }, [live.text, live.busy, messages.length]);
  const submit = (body = text) => {
    if ((!body.trim() && !photos.length) || live.busy) return;
    if (edit >= 0) retry(id, edit, body.trim()); else send(id, body.trim() || t('Look at this picture and help me with it.'), photos, init);
    setText(''); setPhotos([]); setEdit(-1); stick.current = true;
  };
  const addPhotos = async (files: Iterable<File>) => { try { const next = await Promise.all([...files].filter((f) => f.type.startsWith('image/')).slice(0, 4).map((f) => shrinkPhoto(f))); setPhotos((p) => [...p, ...next].slice(0, 4)); } catch (e) { toast(t(errorText(e))); } };
  const keep = (m: ChatMessage) => { const n = newId(); put('note', n, { title: c?.title || t('Note'), body: m.content, docId: c?.docId, createdAt: Date.now() }); earn('note'); toast(t('Saved to notes')); };
  const from = (path: string) => go(`${path}/new-chat-${id}`);
  return <div className={cn('flex min-h-0 flex-col', className)}>
    <div ref={box} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-2" onScroll={(e) => { const b = e.currentTarget, near = b.scrollHeight - b.scrollTop - b.clientHeight < 90; stick.current = near; setAway(!near); }}>
      <div className="mx-auto max-w-3xl space-y-5">
        {!messages.length && starters && <div className="space-y-2 pt-4">{starters.map((s) => <button key={s} type="button" onClick={() => submit(s)} className="block w-full rounded-2xl border border-border bg-card px-4 py-3 text-start hover:bg-input">{s}</button>)}</div>}
        {messages.map((m, i) => m.role === 'user' ? <div key={m.at + i} className="group flex flex-col items-end gap-1.5">
          {m.images?.map((src, k) => <img key={k} src={src} alt={t('Picture you sent')} className="max-h-64 max-w-[80%] rounded-2xl border border-border" />)}
          <div dir="auto" className="max-w-[88%] whitespace-pre-wrap rounded-[22px] rounded-ee-md bg-primary px-4 py-2.5 text-on-primary [overflow-wrap:anywhere]">{m.content}</div>
          {!live.busy && !m.images && <button type="button" onClick={() => { setEdit(i); setText(m.content); document.getElementById(`ask-${id}`)?.focus(); }} className="flex min-h-8 items-center gap-1.5 px-2 text-[14px] text-muted hover:text-foreground"><Pencil size={14} />{t('Edit')}</button>}
        </div> : <article key={m.at + i}><Prose onPage={onPage}>{m.content}</Prose>
          {m.cut && <p className="mt-2 text-muted">{t('This answer was cut off.')} <button type="button" className="text-secondary underline underline-offset-4" onClick={() => send(id, t('Please continue.'))}>{t('Continue')}</button></p>}
          <div className="-ml-2 mt-1 flex items-center"><ListenButton text={m.content} /><Button variant="ghost" size="iconSm" aria-label={t('Copy')} onClick={async () => toast(t((await copy(m.content)) ? 'Copied' : 'Copying was refused by the browser'))}><Copy /></Button>
            {i === messages.length - 1 && !live.busy && <Button variant="ghost" size="iconSm" aria-label={t('Answer again')} onClick={() => retry(id)}><RotateCcw /></Button>}
            <Menu trigger={<Button variant="ghost" size="iconSm" aria-label={t('More')}><EllipsisVertical /></Button>}><MenuItem onSelect={() => keep(m)}><FilePlus2 />{t('Save to notes')}</MenuItem><MenuItem onSelect={() => from('/quiz')}><ListChecks />{t('Quiz me on this')}</MenuItem><MenuItem onSelect={() => from('/flashcards')}><Layers />{t('Make flashcards')}</MenuItem></Menu></div>
        </article>)}
        {live.busy && (live.text ? <Prose live onPage={onPage}>{live.text}</Prose> : <Busy text={t(live.note || 'Thinking…')} />)}
        <ErrorNote text={live.error} retry={() => retry(id)} />
        {!live.busy && !live.error && messages[messages.length - 1]?.role === 'user' && <Button variant="outline" onClick={() => retry(id)}><RotateCcw />{t('Get the answer')}</Button>}
      </div>
    </div>
    <div className="relative mx-auto w-full max-w-3xl pt-2">
      {away && <Button variant="outline" size="iconSm" className="solid absolute -top-9 left-1/2 -translate-x-1/2" onClick={() => down(true)} aria-label={t('Go to the end')}><ArrowDown /></Button>}
      {edit >= 0 && <p className="mb-1 flex items-center gap-2 px-3 text-[15px] text-muted">{t('Editing replaces everything after this question.')}<button type="button" className="underline" onClick={() => { setEdit(-1); setText(''); }}>{t('Cancel')}</button></p>}
      {photos.length > 0 && <div className="mb-2 flex gap-2">{photos.map((src, i) => <div key={i} className="relative"><img src={src} alt={t('Picture to send')} className="size-16 rounded-xl object-cover" /><button type="button" aria-label={t('Remove')} onClick={() => setPhotos(photos.filter((_, k) => k !== i))} className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-foreground text-background"><X size={14} /></button></div>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void addPhotos(e.clipboardData.files); } }} className="glass flex items-end gap-0.5 !rounded-[26px] p-1.5 focus-within:outline-2 focus-within:outline-primary">
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files ?? []); e.target.value = ''; }} />
        <Button variant="ghost" size="icon" aria-label={t('Add a picture')} onClick={() => file.current?.click()}><ImagePlus /></Button>
        <Textarea id={`ask-${id}`} rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} aria-label={t('Your question')} placeholder={t('Ask a question…')} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(hover: hover)').matches) { e.preventDefault(); submit(); } }} className="!min-h-[44px] max-h-44 !resize-none !border-0 !bg-transparent !px-1.5 !py-2.5 !outline-none [field-sizing:content]" />
        <MicButton onText={(x) => setText(x)} disabled={live.busy} />
        {live.busy ? <Button size="icon" onClick={() => stop(id)} aria-label={t('Stop')}><Square fill="currentColor" /></Button> : <Button type="submit" size="icon" aria-label={t('Send')} disabled={!text.trim() && !photos.length}><ArrowUp /></Button>}
      </form>
    </div>
  </div>;
}

function TalkList({ current, onPick }: { current?: string; onPick?: () => void }) {
  const { t, ago } = useT(), all = useList('conversation'), docs = useList('doc'), [q, setQ] = useState('');
  const shown = useMemo(() => { const s = q.trim().toLowerCase(); return all.filter((c) => c.messages.length && (!s || c.title.toLowerCase().includes(s) || c.messages.some((m) => m.content.toLowerCase().includes(s)))); }, [all, q]);
  return <><Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search conversations')} aria-label={t('Search conversations')} />
    <ul className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto">{shown.map((c) => <li key={c.id}><Link href={c.docId && docs.some((d) => d.id === c.docId) ? `/library/${c.docId}` : `/chat/${c.id}`} onClick={onPick} aria-current={c.id === current ? 'page' : undefined} className={cn('block rounded-xl px-3 py-2', c.id === current ? 'bg-input font-medium' : 'hover:bg-input')}><span className="block truncate">{c.title}</span><span className="text-[14px] text-muted">{ago(c.updatedAt)}{c.docId ? ` · ${t('PDF')}` : ''}</span></Link></li>)}{!shown.length && <li className="p-3 text-muted">{t(q ? 'Nothing found.' : 'Your conversations appear here.')}</li>}</ul></>;
}

export function Chat({ id }: { id?: string }) {
  const { t } = useT(), go = useGo(), p = useProfile(), c = useItem('conversation', id), [list, setList] = useState(false), [name, setName] = useState<string | null>(null);
  // The new conversation is stored only when its first message is sent.
  const [fresh, setFresh] = useState(newId), now = c ? id! : fresh, talk = useItem('conversation', now), started = !!talk?.messages.length;
  useEffect(() => { if (id !== now && started) go(`/chat/${now}`, true); }, [id, now, started, go]);
  const save = () => { const md = `# ${talk!.title}\n\n${talk!.messages.map((m) => `**${m.role === 'user' ? t('You') : t('Professor')}**\n\n${m.content}`).join('\n\n---\n\n')}\n`; saveFile(`${talk!.title.replace(/[\\/:*?"<>|]/g, '')}.md`, new Blob([md], { type: 'text/markdown' })).catch((e) => toast(t(errorText(e)))); };
  return <div className="flex h-[calc(100dvh-9.5rem)] gap-4 lg:h-[calc(100dvh-2.5rem)]">
    <aside className="glass hidden w-64 shrink-0 flex-col p-3 xl:flex"><Button className="mb-3" onClick={() => { setFresh(newId()); go('/chat'); }}><Plus />{t('New conversation')}</Button><TalkList current={now} /></aside>
    <section className="flex flex-1 flex-col">
      <div className="flex items-center gap-1.5 pb-2"><Button variant="outline" size="iconSm" className="xl:hidden" aria-label={t('Conversations')} onClick={() => setList(true)}><History /></Button>
        <h1 className="flex-1 truncate text-[19px]">{talk?.title || t('New conversation')}</h1>
        <NativeSelect aria-label={t('Level')} className="!min-h-10 !w-auto max-w-36 !py-1" value={p.level} onChange={(e) => saveProfile({ level: e.target.value as Level })} options={LEVELS.map(([v, l]) => [v, t(l)] as const)} />
        <NativeSelect aria-label={t('Answer language')} className="!min-h-10 !w-auto max-w-32 !py-1 max-sm:hidden" value={p.language} onChange={(e) => saveProfile({ language: e.target.value })} options={LANGUAGES.map((l) => [l.name, l.native] as const)} />
        {started && <Menu trigger={<Button variant="ghost" size="iconSm" aria-label={t('More')}><EllipsisVertical /></Button>}><MenuItem onSelect={() => { setFresh(newId()); go('/chat'); }}><Plus />{t('New conversation')}</MenuItem><MenuItem onSelect={() => setName(talk!.title)}><Pencil />{t('Rename')}</MenuItem><MenuItem onSelect={save}><Download />{t('Download')}</MenuItem><MenuItem danger onSelect={() => { stop(now); remove('conversation', now); setFresh(newId()); go('/chat'); }}><Trash2 />{t('Delete')}</MenuItem></Menu>}
      </div>
      <Thread key={now} id={now} className="flex-1" starters={[t('Explain eigenvectors with a picture'), t('Why does the chain rule work?'), t('Give me the intuition behind the central limit theorem'), t('Prove that √2 is irrational, and let me try each step first')]} />
    </section>
    <Dialog open={list} onOpenChange={setList} title={t('Conversations')}><div className="flex max-h-[65dvh] flex-col"><TalkList current={now} onPick={() => setList(false)} /></div></Dialog>
    <Dialog open={name !== null} onOpenChange={() => setName(null)} title={t('Rename')}><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name?.trim()) patch('conversation', now, { title: name.trim() }); setName(null); }}><Input value={name ?? ''} onChange={(e) => setName(e.target.value)} aria-label={t('Name')} /><Button type="submit">{t('Save')}</Button></form></Dialog>
  </div>;
}

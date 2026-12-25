'use client';
import { BrainCircuit, ChevronLeft, Download, FileText, Layers, ListChecks, Plus, Printer, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/controls';
import { Empty, toast } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useT } from '@/lib/i18n';
import { Link, useGo } from '@/lib/nav';
import { exportPdf, saveFile } from '@/lib/platform';
import { patch, put, read, remove, useItem, useList } from '@/lib/store';
import { errorText, newId } from '@/lib/utils';

export function Notes() {
  const { t, ago } = useT(), go = useGo(), all = useList('note'), [q, setQ] = useState('');
  const shown = useMemo(() => { const s = q.trim().toLowerCase(); return s ? all.filter((x) => `${x.title} ${x.body}`.toLowerCase().includes(s)) : all; }, [all, q]);
  const add = () => { const id = newId(); put('note', id, { title: t('New note'), body: '', createdAt: Date.now() }); go(`/notes/${id}`); };
  return <div><PageTitle title={t('Notes')} about={t('Answers you saved, notes from PDFs and your own writing.')}><Button onClick={add}><Plus />{t('New note')}</Button></PageTitle>
    {all.length ? <><Input type="search" className="mb-4 max-w-md" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search notes')} aria-label={t('Search notes')} /><ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{shown.map((x) => <li key={x.id}><Link href={`/notes/${x.id}`} className="glass block h-full p-4 hover:text-primary"><span className="line-clamp-1 text-[18px] font-semibold">{x.title}</span><span className="line-clamp-3 text-muted">{x.body.replace(/```[\s\S]*?```/g, ' ').replace(/[#*$`>]/g, '').slice(0, 200)}</span><span className="mt-1 block text-[14px] text-muted">{ago(x.updatedAt)}</span></Link></li>)}</ul></> : <Empty icon={FileText} title={t('No notes yet')}>{t('Save an answer from a conversation, let the professor write notes from a PDF, or start your own.')}</Empty>}</div>;
}

export function NoteView({ id }: { id: string }) {
  const { t } = useT(), go = useGo(), d = useItem('note', id), [body, setBody] = useState(d?.body ?? ''), [title, setTitle] = useState(d?.title ?? ''), [tab, setTab] = useState(d?.body ? 'read' : 'write'), dirty = useRef(false), latest = useRef({ body, title });
  useEffect(() => { latest.current = { body, title }; });
  // Save shortly after typing stops, and when leaving.
  useEffect(() => { if (!dirty.current) return; const k = setTimeout(() => { patch('note', id, latest.current); dirty.current = false; }, 700); return () => clearTimeout(k); }, [body, title, id]);
  useEffect(() => () => { if (dirty.current && read('note', id)) patch('note', id, latest.current); }, [id]);
  if (!d) return <Empty icon={FileText} title={t('This note is not here')}><Link href="/notes" className="text-secondary underline">{t('Back to notes')}</Link></Empty>;
  const file = title.replace(/[\\/:*?"<>|]/g, '').trim() || 'note', fail = (e: unknown) => toast(t(errorText(e)));
  const print = () => { setTab('read'); setTimeout(() => exportPdf(file).catch(fail), 400); };
  return <div className="mx-auto max-w-4xl space-y-4"><Link href="/notes" className="inline-flex min-h-9 items-center gap-1 text-muted hover:text-foreground"><ChevronLeft size={18} />{t('Notes')}</Link>
    <Input value={title} onChange={(e) => { dirty.current = true; setTitle(e.target.value); }} aria-label={t('Title')} className="!text-[22px] font-semibold" />
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={print}><Printer />{t('Save as PDF')}</Button><Button variant="outline" size="sm" onClick={() => saveFile(`${file}.md`, new Blob([`# ${title}\n\n${body}`], { type: 'text/markdown' })).catch(fail)}><Download />Markdown</Button><Button variant="outline" size="sm" onClick={() => go(`/quiz/new-note-${id}`)}><ListChecks />{t('Quiz me on this')}</Button><Button variant="outline" size="sm" onClick={() => go(`/flashcards/new-note-${id}`)}><Layers />{t('Make flashcards')}</Button><Button variant="outline" size="sm" onClick={() => go(`/mindmaps/new-note-${id}`)}><BrainCircuit />{t('Make a mind map')}</Button><Button variant="danger" size="sm" onClick={() => { dirty.current = false; remove('note', id); go('/notes'); }}><Trash2 />{t('Delete')}</Button></div>
    <Tabs value={tab} onValueChange={setTab} items={[['read', t('Read')], ['write', t('Write')]]}><TabPanel value="read"><div className="glass solid p-6 sm:p-8"><div className="print-area" id="print-area"><h1 className="print-only">{title}</h1><Prose>{body || t('This note is empty.')}</Prose></div></div></TabPanel><TabPanel value="write"><Textarea dir="auto" rows={20} value={body} onChange={(e) => { dirty.current = true; setBody(e.target.value); }} aria-label={t('Note')} placeholder={t('Write in Markdown. Use $…$ for mathematics.')} className="font-mono !text-[15px]" /></TabPanel></Tabs></div>;
}

'use client';
import { ChevronLeft, ChevronRight, FilePlus2, FileUp, LibraryBig, Lightbulb, ListChecks, Layers, BrainCircuit, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Input, NativeSelect } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { Busy, Empty, ErrorNote, toast } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { earn } from '@/lib/activity';
import { askJson, askText } from '@/lib/ai';
import { copy } from '@/lib/clipboard';
import { addDocument, deleteDocument, docPages, hasFile } from '@/lib/docs';
import { useT } from '@/lib/i18n';
import { Link, useGo } from '@/lib/nav';
import { drawPage, pageImage } from '@/lib/pdf';
import { pageRange } from '@/lib/search';
import { patch, put, useItem, useList } from '@/lib/store';
import { clamp, errorText, newId } from '@/lib/utils';
import { Thread } from './Chat';
import { useTask } from './shared';

export function AddPdf({ paper = false, onAdded }: { paper?: boolean; onAdded?: (id: string) => void }) {
  const { t, n } = useT(), input = useRef<HTMLInputElement>(null), [step, setStep] = useState(''), [share, setShare] = useState(0), [error, setError] = useState(''), [over, setOver] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length || step) return;
    setError('');
    let last = '';
    for (const f of files) { try { last = await addDocument(f, paper, (s, k) => { setStep(s); setShare(k ?? 0); }); } catch (e) { setError(`${files.length > 1 ? `${f.name}: ` : ''}${t(errorText(e))}`); } }
    setStep(''); setShare(0);
    if (last) onAdded?.(last);
  };
  return <div className="mb-4 space-y-3"><input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
    <button type="button" disabled={!!step} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }} className={`glass flex w-full items-center justify-center gap-4 !border-2 !border-dashed p-6 text-start transition ${over ? '!border-primary' : ''}`}>
      {step ? <Busy text={`${t(step)}${share ? ` ${n(share * 100)}%` : ''}`} /> : <><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary text-on-primary"><FileUp /></span><span><span className="block text-[18px] font-semibold">{t(paper ? 'Add research papers' : 'Add a PDF')}</span><span className="text-muted">{t('Lecture slides, a book or a paper, up to 40 MB.')}</span></span></>}
    </button><ErrorNote text={error} /></div>;
}

export function Library() {
  const { t } = useT(), docs = useList('doc'), go = useGo(), [bye, setBye] = useState('');
  return <div><PageTitle title={t('PDF library')} about={t('Add your lecture slides and books, then ask about any page.')} /><AddPdf onAdded={(id) => go(`/library/${id}`)} />
    {docs.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{docs.map((d) => <li key={d.id} className="glass flex items-start gap-2 p-4"><Link href={`/library/${d.id}`} className="flex-1 hover:text-primary"><span className="line-clamp-2 text-[18px] font-semibold">{d.title}</span><span className="text-muted">{t('{n} pages', { n: d.pageCount })}{d.paper ? ` · ${t('Paper')}` : ''}</span></Link><Button variant="ghost" size="iconSm" aria-label={t('Delete {name}', { name: d.title })} onClick={() => setBye(d.id)}><Trash2 /></Button></li>)}</ul>
      : <Empty icon={LibraryBig} title={t('Your library is empty')}>{t('Add a PDF. You can then chat with it, get summaries and notes, and have hard paragraphs explained with page numbers.')}</Empty>}
    <Dialog open={!!bye} onOpenChange={() => setBye('')} title={t('Delete this document?')}><p>{t('Its text, summary and formulas are removed. Notes you saved stay.')}</p><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBye('')}>{t('Keep it')}</Button><Button onClick={() => { deleteDocument(bye); setBye(''); }}>{t('Delete')}</Button></div></Dialog>
    </div>;
}

function PageView({ id, page, setPage, count, title }: { id: string; page: number; setPage: (n: number) => void; count: number; title: string }) {
  const { t } = useT(), canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [zoom, setZoom] = useState(1), [file, setFile] = useState<boolean | null>(null), [asText, setAsText] = useState(false), [pages, setPages] = useState<string[] | null>(null), [error, setError] = useState(''), [picked, setPicked] = useState(''), [out, setOut] = useState(''), job = useTask();
  useEffect(() => { void hasFile(id).then(setFile); void docPages(id).then(setPages); }, [id]);
  const showText = asText || file === false;
  useEffect(() => {
    if (showText || !file || !canvas.current || !box.current) return;
    const c = new AbortController(), w = (box.current.clientWidth - 2) * zoom;
    canvas.current.style.width = `${w}px`;
    // Draw into a fresh canvas first, so fast paging never mixes two pages.
    const next = document.createElement('canvas');
    drawPage(id, page, next, w * Math.min(2, devicePixelRatio), c.signal).then(() => { const v = canvas.current; if (c.signal.aborted || !v) return; v.width = next.width; v.height = next.height; v.getContext('2d')!.drawImage(next, 0, 0); setError(''); }, (e) => { if (!c.signal.aborted) setError(errorText(e)); });
    return () => c.abort();
  }, [id, page, zoom, file, showText]);
  useEffect(() => { setOut(''); setPicked(''); job.cancel(); box.current?.scrollTo(0, 0); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  const explain = () => job.run('Reading the page…', async (signal) => {
    setOut('');
    const work = picked || `All of page ${page}`, images = file ? [await pageImage(id, page)] : [];
    const { text } = await askText('doc_explain', { ask: picked ? 'Explain this passage.' : `Explain page ${page} of "${title}".`, work, material: pages ? pageRange(pages, page - 1, page + 1) : '', images, signal, onText: setOut });
    setOut(text); earn('question');
  });
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-1.5"><Button variant="outline" size="iconSm" aria-label={t('Previous page')} disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft /></Button><label className="flex items-center gap-1.5"><span className="sr-only">{t('Page')}</span><Input type="number" className="num !min-h-9 !w-[72px] !py-1 text-center" min={1} max={count} value={page} onChange={(e) => { const v = parseInt(e.target.value); if (v) setPage(clamp(v, 1, count)); }} /><span className="num text-muted">/ {count}</span></label><Button variant="outline" size="iconSm" aria-label={t('Next page')} disabled={page >= count} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
      {!showText && <><Button variant="ghost" size="iconSm" aria-label={t('Smaller')} onClick={() => setZoom(Math.max(1, zoom - 0.35))}><ZoomOut /></Button><Button variant="ghost" size="iconSm" aria-label={t('Larger')} onClick={() => setZoom(Math.min(3, zoom + 0.35))}><ZoomIn /></Button></>}
      {file && <Button variant="ghost" size="sm" onClick={() => setAsText(!asText)}>{t(asText ? 'Show the page' : 'Select text')}</Button>}
      <Button size="sm" className="ms-auto" disabled={!!job.busy} onClick={explain}><Lightbulb />{t(picked ? 'Explain the selection' : 'Explain this page')}</Button></div>
    {(job.busy && !out) && <Busy text={t(job.busy)} />}<ErrorNote text={job.error} />{out && <Card><Prose live={!!job.busy}>{out}</Prose></Card>}
    <div ref={box} className="glass solid max-h-[72dvh] overflow-auto">{showText ? <div dir="auto" className="whitespace-pre-wrap p-5" onPointerUp={() => setPicked(getSelection()?.toString().trim().slice(0, 6000) ?? '')} onTouchEnd={() => setTimeout(() => setPicked(getSelection()?.toString().trim().slice(0, 6000) ?? ''), 300)}>{pages === null ? t('The text of this document is not on this device. Add the PDF again here.') : pages[page - 1] || t('This page has no text. It may be a picture.')}</div> : <canvas ref={canvas} role="img" aria-label={t('Page {n}', { n: page })} className="mx-auto block bg-white" />}</div><ErrorNote text={error} />
  </div>;
}

function Generated({ id }: { id: string }) {
  const { t } = useT(), d = useItem('doc', id)!, [part, setPart] = useState('all'), [kind, setKind] = useState<'summary' | 'notes'>('summary'), [out, setOut] = useState(''), job = useTask();
  const chapters = d.outline.filter((o) => o.level === 1), span = (): [number, number] => { if (part === 'all') return [1, d.pageCount]; const i = +part; return [chapters[i].page, Math.max(chapters[i].page, (chapters[i + 1]?.page ?? d.pageCount + 1) - 1)]; };
  const go = () => job.run('Reading the document…', async (signal) => {
    const pages = await docPages(id);
    if (!pages) throw new Error('The text of this document is not on this device. Add the PDF again here.');
    const [a, b] = span(), images = d.scanned ? await Promise.all([a, a + 1, a + 2, a + 3].filter((p) => p <= b).map((p) => pageImage(id, p))) : [];
    setOut('');
    const { text } = await askText(kind === 'summary' ? 'doc_summary' : 'notes', { ask: `${kind === 'summary' ? 'Summarize' : 'Write study notes for'} "${d.title}", pages ${a} to ${b}.${images.length ? ` Pages ${a} to ${a + images.length - 1} are attached as images.` : ''}`, material: pageRange(pages, a, b), images, signal, onText: setOut });
    setOut(text);
    if (kind === 'summary' && part === 'all') patch('doc', id, { summary: text });
  });
  const shown = out || (kind === 'summary' && part === 'all' ? d.summary : '') || '';
  return <div className="space-y-4"><div className="flex flex-wrap gap-2"><NativeSelect className="!w-auto flex-1" aria-label={t('What to write')} value={kind} onChange={(e) => { setKind(e.target.value as 'notes'); setOut(''); }} options={[['summary', t('Summary')], ['notes', t('Study notes')]]} />
    {chapters.length > 1 && <NativeSelect className="!w-auto max-w-full flex-1" aria-label={t('Chapter')} value={part} onChange={(e) => { setPart(e.target.value); setOut(''); }} options={[['all', t('The whole document')], ...chapters.map((c, i) => [String(i), c.title] as const)]} />}
    {job.busy ? <Button variant="outline" onClick={job.cancel}>{t('Stop')}</Button> : <Button onClick={go}>{t('Write it')}</Button>}</div>
    {d.pageCount > 60 && part === 'all' && <p className="text-muted">{t('This is a long document. Only the first part fits in one summary, so choose a chapter when you can.')}</p>}
    {job.busy && !out && <Busy text={t(job.busy)} />}<ErrorNote text={job.error} retry={go} />
    {shown && <Card><Prose live={!!job.busy}>{shown}</Prose>{!job.busy && <Button variant="outline" size="sm" className="mt-4" onClick={() => { put('note', newId(), { title: `${d.title}: ${t(kind === 'summary' ? 'Summary' : 'Study notes')}`, body: shown, docId: id, createdAt: Date.now() }); earn('note'); toast(t('Saved to notes')); }}><FilePlus2 />{t('Save to notes')}</Button>}</Card>}
  </div>;
}

function Formulas({ id, onPage }: { id: string; onPage: (n: number) => void }) {
  const { t } = useT(), d = useItem('doc', id)!, [from, setFrom] = useState(1), job = useTask();
  const go = () => job.run('Reading the formulas…', async (signal) => {
    const pages = await docPages(id), list = [0, 1, 2, 3].map((i) => from + i).filter((p) => p <= d.pageCount), images = (await hasFile(id)) ? await Promise.all(list.map((p) => pageImage(id, p))) : [];
    if (!pages && !images.length) throw new Error('The text of this document is not on this device. Add the PDF again here.');
    const r = await askJson('doc_formulas', { ask: `Pages ${list[0]} to ${list[list.length - 1]}.${images.length ? ' They are attached as images in this order.' : ''}`, material: pages ? pageRange(pages, list[0], list[list.length - 1]) : '', images, signal });
    if (!r.formulas.length) toast(t('No formulas found on these pages.'));
    const keep = (d.formulas ?? []).filter((f) => !list.includes(f.page));
    patch('doc', id, { formulas: [...keep, ...r.formulas.map((f) => ({ ...f, page: list.includes(f.page) ? f.page : list[0] }))].sort((a, b) => a.page - b.page) });
    setFrom(Math.min(d.pageCount, from + 4));
  });
  return <div className="space-y-4"><div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2">{t('Four pages from page')}<Input type="number" className="!w-20" min={1} max={d.pageCount} value={from} onChange={(e) => setFrom(clamp(parseInt(e.target.value) || 1, 1, d.pageCount))} /></label><Button disabled={!!job.busy} onClick={go}>{t('Find formulas')}</Button></div>
    {job.busy && <Busy text={t(job.busy)} />}<ErrorNote text={job.error} retry={go} />
    <ul className="space-y-3">{d.formulas?.map((f, i) => <li key={i} className="glass p-4"><div className="flex items-center justify-between gap-2"><h3 className="text-[17px]">{f.name}</h3><button type="button" className="num shrink-0 text-secondary underline underline-offset-4" onClick={() => onPage(f.page)}>{t('Page {n}', { n: f.page })}</button></div><Prose>{`$$${f.tex}$$\n\n${f.meaning}`}</Prose><button type="button" className="mt-1 min-h-9 text-muted underline underline-offset-4" onClick={async () => toast(t((await copy(f.tex)) ? 'Copied' : 'Copying was refused by the browser'))}>{t('Copy LaTeX')}</button></li>)}</ul></div>;
}

export function DocView({ id }: { id: string }) {
  const { t } = useT(), go = useGo(), d = useItem('doc', id), [tab, setTab] = useState('page'), [page, setPageRaw] = useState(1), [wide, setWide] = useState(false);
  const setPage = useCallback((n: number) => { setPageRaw(n); setTab('page'); }, []);
  useEffect(() => { const q = matchMedia('(min-width: 1280px)'), f = () => { setWide(q.matches); if (q.matches) setTab((x) => (x === 'chat' ? 'page' : x)); }; f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  if (!d) return <Empty icon={LibraryBig} title={t('This document is not here')}><Link href="/library" className="text-secondary underline">{t('Back to the library')}</Link></Empty>;
  const chat = <Thread id={`doc${id}`} init={{ docId: id, title: d.title }} onPage={setPage} className={wide ? 'glass sticky top-5 h-[calc(100dvh-2.5rem)] !p-3' : 'h-[calc(100dvh-20rem)] min-h-96'} starters={[t('What are the main ideas of this document?'), t('What should I know before reading it?'), t('Ask me questions about it to check that I understood')]} />;
  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_460px]"><div>
    <div className="mb-3"><Link href="/library" className="inline-flex min-h-9 items-center gap-1 text-muted hover:text-foreground"><ChevronLeft size={18} />{t('PDF library')}</Link><h1 className="text-[24px]">{d.title}</h1>
      <div className="no-bar scroll mt-2 flex gap-2">{([['/quiz', ListChecks, 'Quiz me on this'], ['/flashcards', Layers, 'Make flashcards'], ['/mindmaps', BrainCircuit, 'Make a mind map']] as const).map(([p, I, l]) => <Button key={p} variant="outline" size="sm" onClick={() => go(`${p}/new-doc-${id}`)}><I />{t(l)}</Button>)}</div></div>
    {d.scanned && <p className="glass mb-3 px-4 py-3">{t('This PDF is made of pictures, so its text cannot be searched. Open a page and choose “Explain this page”, or name a page in your question.')}</p>}
    <Tabs value={tab} onValueChange={setTab} items={[['page', t('Pages')], ...(wide ? [] : [['chat', t('Chat')] as [string, string]]), ['write', t('Summary')], ['formulas', t('Formulas')], ...(d.outline.length ? [['outline', t('Contents')] as [string, string]] : [])]}>
      <TabPanel value="page"><PageView id={id} page={page} setPage={setPageRaw} count={d.pageCount} title={d.title} /></TabPanel>{!wide && <TabPanel value="chat">{chat}</TabPanel>}<TabPanel value="write"><Generated id={id} /></TabPanel><TabPanel value="formulas"><Formulas id={id} onPage={setPage} /></TabPanel>
      <TabPanel value="outline"><ul className="glass p-3">{d.outline.map((o, i) => <li key={i}><button type="button" onClick={() => setPage(o.page)} className="flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 py-1 text-start hover:bg-input" style={{ paddingInlineStart: o.level * 16 - 4 }}><span>{o.title}</span><span className="num text-muted">{o.page}</span></button></li>)}</ul></TabPanel>
    </Tabs></div>{wide && <aside>{chat}</aside>}</div>;
}

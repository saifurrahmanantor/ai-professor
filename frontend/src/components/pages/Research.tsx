'use client';
import { Copy, Download, FilePlus2, FlaskConical, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, NativeSelect } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { Busy, Empty, ErrorNote, toast } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { earn } from '@/lib/activity';
import { askJson, askText } from '@/lib/ai';
import { citeKey, reference, toBibtex } from '@/lib/bibtex';
import { copy } from '@/lib/clipboard';
import { docPages, hasFile } from '@/lib/docs';
import { useT } from '@/lib/i18n';
import { Link } from '@/lib/nav';
import { pageImage } from '@/lib/pdf';
import { saveFile } from '@/lib/platform';
import { pageRange } from '@/lib/search';
import { list, patch, put, read, remove, useItem, useList } from '@/lib/store';
import type { Citation, Doc } from '@/lib/types';
import { cn, errorText, newId } from '@/lib/utils';
import { AddPdf } from './Library';
import { useTask } from './shared';

const TEXT_GONE = 'The text of this document is not on this device. Add the PDF again here.';
/** Pages that look full of equations, judged by symbols that survive text extraction. */
function mathPages(pages: string[]): number[] { return pages.map((p, i) => ({ n: i + 1, s: (p.match(/[=∑∫∂∇≤≥∈αβγθλμσπ∞√]|\(\d{1,2}\)\s*$/gmu) ?? []).length })).filter((x) => x.s > 3).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.n).sort((a, b) => a - b); }

export function Research() {
  const { t, ago } = useT(), papers = useList('doc').filter((d) => d.paper), reviews = useList('review'), [picked, setPicked] = useState<string[]>([]), [open, setOpen] = useState(''), [topic, setTopic] = useState(''), [live, setLive] = useState(''), [show, setShow] = useState(''), job = useTask();
  const chosen = picked.filter((id) => papers.some((p) => p.id === id)), toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const write = (type: 'review' | 'compare') => job.run(type === 'review' ? 'Writing the literature review…' : 'Comparing the papers…', async (signal) => {
    setLive(''); setShow('');
    const share = Math.floor(150_000 / chosen.length), parts = await Promise.all(chosen.map(async (id, i) => { const pages = await docPages(id); if (!pages) throw new Error(TEXT_GONE); return `=== Paper [${i + 1}]: ${read('doc', id)!.title} ===\n${pageRange(pages, 1, pages.length, share)}`; }));
    const { text } = await askText(type === 'review' ? 'literature_review' : 'paper_compare', { ask: `${type === 'review' ? 'Write a literature review' : 'Compare these papers'}${topic.trim() ? ` on: ${topic.trim()}` : ''}.`, material: parts.join('\n\n'), signal, onText: setLive });
    const refs = chosen.map((id, i) => `${i + 1}. ${reference(read('doc', id)?.citation, read('doc', id)?.title ?? '')}`).join('\n'), id = newId();
    put('review', id, { title: topic.trim() || t(type === 'review' ? 'Literature review' : 'Comparison of papers'), type, docIds: chosen, body: `${text}\n\n## ${t('References')}\n\n${refs}`, createdAt: Date.now() });
    setLive(''); setShow(id); earn('note');
  });
  const bib = (docs: (Doc & { id: string })[]) => { const keys = new Set<string>(); return docs.filter((d) => d.citation?.title).map((d) => toBibtex(d.citation!, citeKey(d.citation!, keys))).join('\n\n'); };
  const cited = papers.filter((d) => d.citation?.title && (!chosen.length || chosen.includes(d.id))), shown = useItem('review', show);
  return <div><PageTitle title={t('Research assistant')} about={t('It works only from papers you add, so it never invents a source.')}>{cited.length > 0 && <Button variant="outline" onClick={() => saveFile('references.bib', new Blob([`${bib(cited)}\n`], { type: 'text/plain' })).catch((e) => toast(t(errorText(e))))}><Download />BibTeX ({cited.length})</Button>}</PageTitle><AddPdf paper />
    {papers.length ? <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]"><ul className="space-y-3">{papers.map((d) => { const i = chosen.indexOf(d.id); return <li key={d.id} className={cn('glass flex items-start gap-3 p-4', i >= 0 && '!border-2 !border-primary')}><button type="button" role="checkbox" aria-checked={i >= 0} aria-label={t('Choose {name}', { name: d.title })} onClick={() => toggle(d.id)} className={cn('num grid size-9 shrink-0 place-items-center rounded-full border-2 font-semibold', i >= 0 ? 'border-primary bg-primary text-on-primary' : 'border-border')}>{i >= 0 ? i + 1 : ''}</button><div className="flex-1"><button type="button" onClick={() => setOpen(d.id)} className="text-start text-[18px] font-semibold hover:text-primary">{d.citation?.title || d.title}</button><p className="text-muted">{d.citation?.authors.length ? `${d.citation.authors.slice(0, 3).join('; ')}${d.citation.authors.length > 3 ? ' et al.' : ''}${d.citation.year ? `, ${d.citation.year}` : ''}` : t('{n} pages', { n: d.pageCount })}</p></div></li>; })}</ul>
      <Card className="space-y-4 self-start"><h2 className="text-xl">{t('Work with several papers')}</h2><p className="text-muted">{chosen.length < 2 ? t('Choose two to eight papers by their circles.') : t('{n} papers chosen', { n: chosen.length })}</p><Field label={t('Question or theme (optional)')}><Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('For example: uncertainty in neural networks')} /></Field><div className="flex flex-wrap gap-2"><Button disabled={chosen.length < 2 || chosen.length > 8 || !!job.busy} onClick={() => write('review')}>{t('Literature review')}</Button><Button variant="outline" disabled={chosen.length < 2 || chosen.length > 8 || !!job.busy} onClick={() => write('compare')}>{t('Compare')}</Button></div>{job.busy && <div className="flex items-center justify-between"><Busy text={t(job.busy)} /><Button variant="ghost" size="sm" onClick={job.cancel}>{t('Stop')}</Button></div>}<ErrorNote text={job.error} />
        {reviews.length > 0 && <ul>{reviews.map((r) => <li key={r.id} className="flex items-center border-t border-border"><button type="button" onClick={() => setShow(r.id)} className="min-h-12 flex-1 py-1 text-start hover:text-primary"><span className="line-clamp-1">{r.title}</span><span className="text-[14px] text-muted">{t(r.type === 'review' ? 'Review' : 'Comparison')}, {ago(r.createdAt)}</span></button><Button variant="ghost" size="iconSm" aria-label={t('Delete {name}', { name: r.title })} onClick={() => remove('review', r.id)}><Trash2 /></Button></li>)}</ul>}</Card></div>
      : <Empty icon={FlaskConical} title={t('Add your first paper')}>{t('You get a structured summary, its equations explained, and a BibTeX entry. With two or more papers you can compare them or write a literature review.')}</Empty>}
    {(live || shown) && <Card className="mt-4 p-6"><Prose live={!!live}>{live || shown!.body}</Prose>{shown && !live && <div className="mt-5 flex flex-wrap gap-2"><Button variant="outline" onClick={() => { put('note', newId(), { title: shown.title, body: shown.body, createdAt: Date.now() }); toast(t('Saved to notes')); }}><FilePlus2 />{t('Save to notes')}</Button><Button variant="ghost" onClick={() => setShow('')}>{t('Close')}</Button></div>}</Card>}
    {open && list('doc').some((d) => d.id === open) && <Paper id={open} close={() => setOpen('')} />}
  </div>;
}

const EMPTY_CITE: Citation = { type: 'article', title: '', authors: [], year: '', venue: '', volume: '', number: '', pages: '', publisher: '', doi: '', arxiv: '' };
function Paper({ id, close }: { id: string; close: () => void }) {
  const { t } = useT(), d = useItem('doc', id)!, [tab, setTab] = useState('summary'), [live, setLive] = useState(''), job = useTask();
  const write = (field: 'summary' | 'equations') => job.run('Reading the paper…', async (signal) => { setLive(''); const pages = await docPages(id); if (!pages) throw new Error(TEXT_GONE); const look = field === 'equations' && (await hasFile(id)) ? (d.scanned ? [1, 2, 3, 4].filter((p) => p <= d.pageCount) : mathPages(pages)) : [], images = await Promise.all(look.map((p) => pageImage(id, p))); const { text } = await askText(field === 'summary' ? 'paper_summary' : 'paper_equations', { ask: `Paper: ${d.title}.${look.length ? ` Attached images are pages ${look.join(', ')}.` : ''}`, material: pageRange(pages, 1, pages.length), images, signal, onText: setLive }); patch('doc', id, { [field]: text }); setLive(''); });
  const cite = () => job.run('Reading the first pages…', async (signal) => { const pages = await docPages(id); if (!pages) throw new Error(TEXT_GONE); const images = d.scanned && (await hasFile(id)) ? [await pageImage(id, 1)] : []; patch('doc', id, { citation: await askJson('citation', { ask: 'Extract the citation data.', material: pageRange(pages, 1, 2, 12_000), images, signal }) }); });
  const c = d.citation ?? EMPTY_CITE, set = (x: Partial<Citation>) => patch('doc', id, { citation: { ...c, ...x } }), body = (f: 'summary' | 'equations', label: string) => <>{(live || d[f]) && <Prose live={!!live}>{live || d[f]!}</Prose>}{!live && <Button className="mt-4" variant={d[f] ? 'outline' : 'default'} disabled={!!job.busy} onClick={() => write(f)}>{t(d[f] ? 'Write it again' : label)}</Button>}</>;
  return <Dialog open onOpenChange={close} title={c.title || d.title} className="sm:w-[min(860px,94vw)]"><Link href={`/library/${id}`} className="text-secondary underline underline-offset-4">{t('Open the PDF and chat with it')}</Link><Tabs value={tab} onValueChange={(v) => { setTab(v); }} items={[['summary', t('Summary')], ['equations', t('Equations')], ['cite', t('Citation')]]}><TabPanel value="summary">{body('summary', 'Summarize the paper')}</TabPanel><TabPanel value="equations">{body('equations', 'Explain the equations')}</TabPanel>
    <TabPanel value="cite" className="space-y-4"><div className="flex flex-wrap items-center gap-2"><Button disabled={!!job.busy} onClick={cite}>{t('Read it from the paper')}</Button><p className="flex-1 text-muted">{t('Check each field against the paper before you cite it.')}</p></div><div className="grid gap-3 sm:grid-cols-2"><Field label={t('Type')}><NativeSelect value={c.type} onChange={(e) => set({ type: e.target.value as Citation['type'] })} options={[['article', t('Journal article')], ['inproceedings', t('Conference paper')], ['book', t('Book')], ['misc', t('Preprint or other')]]} /></Field><Field label={t('Year')}><Input value={c.year} onChange={(e) => set({ year: e.target.value })} /></Field><div className="sm:col-span-2"><Field label={t('Title')}><Input value={c.title} onChange={(e) => set({ title: e.target.value })} /></Field></div><div className="sm:col-span-2"><Field label={t('Authors, separated by semicolons')}><Input key={c.authors.join()} defaultValue={c.authors.join('; ')} onBlur={(e) => set({ authors: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) })} placeholder="Family, Given; Family, Given" /></Field></div>
      {(['venue', 'volume', 'number', 'pages', 'publisher', 'doi', 'arxiv'] as const).map((k) => <Field key={k} label={t({ venue: 'Journal or conference', volume: 'Volume', number: 'Issue', pages: 'Pages', publisher: 'Publisher', doi: 'DOI', arxiv: 'arXiv number' }[k])}><Input value={c[k]} onChange={(e) => set({ [k]: e.target.value })} /></Field>)}</div>
      {c.title && <div><pre className="scroll rounded-2xl bg-input p-4 text-[14px]">{toBibtex(c)}</pre><Button variant="outline" size="sm" className="mt-2" onClick={async () => toast(t((await copy(toBibtex(c))) ? 'Copied' : 'Copying was refused by the browser'))}><Copy />{t('Copy BibTeX')}</Button></div>}</TabPanel></Tabs>{job.busy && !live && <Busy text={t(job.busy)} />}<ErrorNote text={job.error} /></Dialog>;
}

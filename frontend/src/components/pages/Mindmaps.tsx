'use client';
import { BrainCircuit, ChevronLeft, Download, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { Busy, Empty, ErrorNote, toast } from '@/components/ui/feedback';
import { askJson } from '@/lib/ai';
import { send, startConversation } from '@/lib/chat';
import { useT } from '@/lib/i18n';
import { layout, updateAt } from '@/lib/mindmap';
import { Link, useGo } from '@/lib/nav';
import { saveFile } from '@/lib/platform';
import { parseSource, sourceMaterial, sourceTitle } from '@/lib/source';
import { patch, put, remove, useItem, useList } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { errorText, newId } from '@/lib/utils';
import { SourcePicker, type Picked } from './SourcePicker';
import { useTask } from './shared';

export function Mindmaps({ slug }: { slug?: string }) {
  const { t, ago } = useT(), go = useGo(), all = useList('mindmap'), [pick, setPick] = useState<Picked>(() => ({ source: parseSource(slug) ?? { kind: 'topic' }, topic: '' })), job = useTask();
  const make = () => job.run('Drawing your map…', async (signal) => { const material = await sourceMaterial(pick.source), root = await askJson('mindmap', { ask: `Make a mind map of: ${pick.topic.trim() || sourceTitle(pick.source)}`, material, signal }), id = newId(); put('mindmap', id, { title: root.label, root, createdAt: Date.now() }); go(`/mindmaps/${id}`); });
  return <div><PageTitle title={t('Mind maps')} about={t('See how the ideas of a topic hang together.')} /><div className="grid gap-4 lg:grid-cols-2"><Card className="space-y-5"><h2 className="text-xl">{t('New mind map')}</h2><SourcePicker value={pick} onChange={setPick} topicLabel={t('Topic')} />{job.busy ? <div className="flex items-center justify-between"><Busy text={t(job.busy)} /><Button variant="outline" onClick={job.cancel}>{t('Stop')}</Button></div> : <div className="flex flex-wrap gap-2"><Button disabled={pick.source.kind === 'topic' && !pick.topic.trim()} onClick={make}>{t('Draw the map')}</Button><Button variant="outline" disabled={!pick.topic.trim()} onClick={() => { const id = newId(); put('mindmap', id, { title: pick.topic.trim(), root: { label: pick.topic.trim() }, createdAt: Date.now() }); go(`/mindmaps/${id}`); }}><Plus />{t('Draw my own')}</Button></div>}<ErrorNote text={job.error} retry={make} /></Card>
    {all.length ? <ul className="space-y-3">{all.map((x) => <li key={x.id} className="glass flex items-center gap-2 p-4"><Link href={`/mindmaps/${x.id}`} className="flex-1 hover:text-primary"><span className="line-clamp-1 text-[18px] font-semibold">{x.title}</span><span className="text-muted">{ago(x.createdAt)}</span></Link><Button variant="ghost" size="iconSm" aria-label={t('Delete {name}', { name: x.title })} onClick={() => remove('mindmap', x.id)}><Trash2 /></Button></li>)}</ul> : <Empty icon={BrainCircuit} title={t('No mind maps yet')}>{t('Turn a topic, a PDF or a conversation into a map you can fold, change and save as a picture.')}</Empty>}</div></div>;
}

export function MapView({ id }: { id: string }) {
  const { t } = useT(), go = useGo(), d = useItem('mindmap', id), { pal } = useTheme(), [folded, setFolded] = useState<Set<string>>(new Set()), [pick, setPick] = useState<string | null>(null), [label, setLabel] = useState(''), svg = useRef<SVGSVGElement>(null);
  const root = d?.root, L = useMemo(() => (root ? layout(root, folded) : null), [root, folded]);
  if (!d || !L) return <Empty icon={BrainCircuit} title={t('This map is not here')}><Link href="/mindmaps" className="text-secondary underline">{t('Back to mind maps')}</Link></Empty>;
  const node = L.nodes.find((x) => x.path === pick), change = (f: Parameters<typeof updateAt>[2]) => patch('mindmap', id, (x) => ({ root: updateAt(x.root, pick!, f) ?? x.root }));
  const save = async () => {
    // Draw the saved picture with system fonts and a solid ground, so it looks the same everywhere.
    const src = new XMLSerializer().serializeToString(svg.current!), img = new Image(), c = document.createElement('canvas');
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
    try { await img.decode(); c.width = L.w * 2; c.height = L.h * 2; const g = c.getContext('2d')!; g.fillStyle = pal.surface; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')); if (!b) throw new Error('The picture could not be made.'); await saveFile(`${d.title}.png`, b); } catch (e) { toast(t(errorText(e))); }
  };
  return <div className="space-y-4"><Link href="/mindmaps" className="inline-flex min-h-9 items-center gap-1 text-muted hover:text-foreground"><ChevronLeft size={18} />{t('Mind maps')}</Link><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-[26px]">{d.title}</h1><Button variant="outline" size="sm" onClick={save}><Download />{t('Save as picture')}</Button></div>
    <div className="glass solid max-h-[74dvh] overflow-auto p-2"><svg ref={svg} xmlns="http://www.w3.org/2000/svg" width={L.w} height={L.h} viewBox={`0 0 ${L.w} ${L.h}`} fontFamily="'Anek Latin Variable','Anek Bangla Variable','Noto Sans Bengali',sans-serif" className="mx-auto block">
      {L.nodes.filter((x) => x.from).map((x) => <path key={`l${x.path}`} d={`M${x.from![0]},${x.from![1]} C${(x.from![0] + x.x) / 2},${x.from![1]} ${(x.from![0] + x.x) / 2},${x.y} ${x.x},${x.y}`} fill="none" stroke={pal.series[x.branch % 8]} strokeWidth={Math.max(1.5, 4 - x.depth)} opacity={0.75} />)}
      {L.nodes.map((x) => <g key={x.path} role="button" tabIndex={0} aria-label={x.label} style={{ cursor: 'pointer' }} onClick={() => { setPick(x.path); setLabel(x.label); }} onKeyDown={(e) => { if (e.key === 'Enter') { setPick(x.path); setLabel(x.label); } }}><rect x={x.x} y={x.y - x.h / 2} width={x.w} height={x.h} rx={14} fill={x.depth === 0 ? pal.ink : pal.surface} stroke={x.depth === 0 ? pal.ink : pal.series[x.branch % 8]} strokeWidth={x.depth === 1 ? 2.5 : 1.5} />{x.lines.map((s, i) => <text key={i} x={x.x + 13} y={x.y + 5.5 + (i - (x.lines.length - 1) / 2) * 20} fontSize={x.depth === 0 ? 18 : 16} fontWeight={x.depth < 2 ? 600 : 400} fill={x.depth === 0 ? pal.surface : pal.ink}>{s}</text>)}{x.hidden > 0 && <text x={x.x + x.w + 6} y={x.y + 5} fontSize={14} fill={pal.soft}>+{x.hidden}</text>}</g>)}
    </svg></div><p className="text-muted">{t('Tap an idea to fold it, change it or ask about it.')}</p>
    <Dialog open={!!node} onOpenChange={() => setPick(null)} title={node?.label ?? ''}><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (label.trim()) change((x) => ({ ...x, label: label.trim() })); setPick(null); }}><Input value={label} onChange={(e) => setLabel(e.target.value)} aria-label={t('Name')} /><Button type="submit" variant="outline"><Pencil />{t('Rename')}</Button></form>
      <div className="flex flex-wrap gap-2"><Button onClick={() => { const c = startConversation(); send(c, t('Explain “{idea}” in the context of {topic}.', { idea: node!.label, topic: d.title })); go(`/chat/${c}`); }}><MessageCircle />{t('Explain it to me')}</Button><Button variant="outline" onClick={() => { change((x) => ({ ...x, children: [...(x.children ?? []), { label: t('New idea') }] })); setFolded((s) => { const n = new Set(s); n.delete(pick!); return n; }); setPick(null); }}><Plus />{t('Add an idea')}</Button>
        {node?.kids ? <Button variant="outline" onClick={() => { setFolded((s) => { const n = new Set(s); if (!n.delete(pick!)) n.add(pick!); return n; }); setPick(null); }}>{t(folded.has(pick!) ? 'Unfold' : 'Fold')}</Button> : null}{pick !== '0' && <Button variant="danger" onClick={() => { change(() => null); setPick(null); }}><Trash2 />{t('Delete')}</Button>}</div></Dialog></div>;
}

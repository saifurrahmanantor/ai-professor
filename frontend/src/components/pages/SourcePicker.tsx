'use client';
import { useMemo } from 'react';
import { Input, NativeSelect } from '@/components/ui/controls';
import { useT } from '@/lib/i18n';
import { sourceOptions, type Source } from '@/lib/source';
import { useItem } from '@/lib/store';
import { clamp } from '@/lib/utils';

export interface Picked { source: Source; topic: string }
export function SourcePicker({ value, onChange, topicLabel }: { value: Picked; onChange: (p: Picked) => void; topicLabel: string }) {
  const { t } = useT(), options = useMemo(sourceOptions, []), s = value.source, doc = useItem('doc', s.kind === 'doc' ? s.id : undefined);
  const KIND = { doc: 'PDF', chat: 'Conversation', note: 'Note' } as const;
  const page = (k: 'from' | 'to', v: string) => { if (s.kind !== 'topic') onChange({ ...value, source: { ...s, [k]: v ? clamp(parseInt(v) || 1, 1, doc!.pageCount) : undefined } }); };
  return <div className="space-y-4">
    {options.length > 0 && <label className="block"><span className="mb-1.5 block font-medium">{t('Based on')}</span><NativeSelect value={s.kind === 'topic' ? '' : `${s.kind}-${s.id}`} onChange={(e) => { const m = e.target.value.match(/^(\w+)-(.+)$/); onChange({ ...value, source: m ? { kind: m[1] as 'doc', id: m[2] } : { kind: 'topic' } }); }} options={[['', t('A topic I type')], ...options.map((o) => [o.value, `${t(KIND[o.kind])}: ${o.label}`] as const)]} /></label>}
    {doc && s.kind === 'doc' && <div className="flex items-center gap-2"><span className="shrink-0">{t('Pages')}</span><Input type="number" min={1} max={doc.pageCount} placeholder="1" aria-label={t('First page')} value={s.from ?? ''} onChange={(e) => page('from', e.target.value)} /><span>–</span><Input type="number" min={1} max={doc.pageCount} placeholder={String(doc.pageCount)} aria-label={t('Last page')} value={s.to ?? ''} onChange={(e) => page('to', e.target.value)} /></div>}
    <label className="block"><span className="mb-1.5 block font-medium">{s.kind === 'topic' ? topicLabel : t('Focus on (optional)')}</span><Input id="topic" value={value.topic} onChange={(e) => onChange({ ...value, topic: e.target.value })} placeholder={t('For example: eigenvalues of symmetric matrices')} /></label>
  </div>;
}

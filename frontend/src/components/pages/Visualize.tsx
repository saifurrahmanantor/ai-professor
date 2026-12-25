'use client';
import { Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Viz, VIZ_TOOLS } from '@/components/viz/Viz';
import { earn } from '@/lib/activity';
import { send, startConversation } from '@/lib/chat';
import { useT } from '@/lib/i18n';
import { Link, useGo } from '@/lib/nav';
import { cn } from '@/lib/utils';

export function Visualize({ tool }: { tool?: string }) {
  const { t } = useT(), go = useGo(), v = VIZ_TOOLS.find((x) => x.id === tool) ?? VIZ_TOOLS[0];
  useEffect(() => { const k = setTimeout(() => earn('figure'), 20_000); return () => clearTimeout(k); }, [v.id]);
  const ask = () => { const id = startConversation(); send(id, t('Explain the idea behind {topic}, with a figure I can change.', { topic: t(v.name) })); go(`/chat/${id}`); };
  return <div><PageTitle title={t('Visualize')}><Button variant="outline" onClick={ask}><Sparkles />{t('Explain this to me')}</Button></PageTitle>
    <nav aria-label={t('Figures')} className="no-bar scroll mb-4 flex gap-1.5">{VIZ_TOOLS.map((x) => <Link key={x.id} href={`/visualize/${x.id}`} aria-current={x === v ? 'page' : undefined} className={cn('flex h-11 shrink-0 items-center rounded-full border border-border px-4', x === v ? 'border-transparent bg-primary font-medium text-on-primary' : 'bg-card hover:bg-input')}>{t(x.name)}</Link>)}</nav>
    <Viz key={v.id} spec={v.start} /></div>;
}

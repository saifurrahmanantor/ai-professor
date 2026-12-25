'use client';
import { X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import type { ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** A dialog on large screens and a bottom sheet on phones. */
export function Dialog({ open, onOpenChange, title, children, className }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; className?: string }) {
  const { t } = useT();
  return <D.Root open={open} onOpenChange={onOpenChange}><D.Portal>
    <D.Overlay className="fixed inset-0 z-50 bg-black/45 data-[state=open]:animate-in" />
    <D.Content aria-describedby={undefined} className={cn('solid glass fixed z-50 flex flex-col gap-4 overflow-y-auto p-5 max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:rounded-b-none max-sm:pb-[max(20px,env(safe-area-inset-bottom))] sm:left-1/2 sm:top-1/2 sm:max-h-[88dvh] sm:w-[min(560px,92vw)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:p-6', className)}>
      <div className="flex items-start justify-between gap-3"><D.Title className="text-xl font-semibold">{title}</D.Title>
        <D.Close aria-label={t('Close')} className="-mr-2 -mt-1.5 grid size-10 shrink-0 place-items-center rounded-full text-muted hover:text-foreground"><X size={20} /></D.Close></div>
      {children}
    </D.Content></D.Portal></D.Root>;
}

'use client';
import { Tabs as R } from 'radix-ui';
import type { ReactNode } from 'react';

export function Tabs({ value, onValueChange, items, children }: { value: string; onValueChange: (v: string) => void; items: [string, string][]; children?: ReactNode }) {
  return <R.Root value={value} onValueChange={onValueChange}>
    <R.List className="scroll no-bar mb-4 flex gap-1 rounded-full border border-border bg-card p-1">
      {items.map(([v, label]) => <R.Trigger key={v} value={v} className="h-10 min-w-max flex-1 shrink-0 whitespace-nowrap rounded-full px-4 text-muted transition data-[state=active]:bg-primary data-[state=active]:font-medium data-[state=active]:text-on-primary">{label}</R.Trigger>)}
    </R.List>
    {children}
  </R.Root>;
}
export const TabPanel = R.Content;

'use client';
import { DropdownMenu as M } from 'radix-ui';
import type { ReactNode } from 'react';

export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return <M.Root><M.Trigger asChild>{trigger}</M.Trigger><M.Portal><M.Content align="end" sideOffset={6} collisionPadding={12} className="solid glass z-50 min-w-48 rounded-2xl p-1.5">{children}</M.Content></M.Portal></M.Root>;
}
export function MenuItem({ onSelect, children, danger, disabled }: { onSelect: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return <M.Item disabled={disabled} onSelect={onSelect} className={`flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-xl px-3 outline-none data-[disabled]:opacity-45 data-[highlighted]:bg-input [&_svg]:size-[18px] ${danger ? 'text-bad' : ''}`}>{children}</M.Item>;
}

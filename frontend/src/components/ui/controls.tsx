'use client';
import { Switch as Sw } from 'radix-ui';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const Input = ({ className, ...p }: ComponentProps<'input'>) => <input className={cn('field', className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<'textarea'>) => <textarea className={cn('field', className)} {...p} />;
export function NativeSelect({ options, className, ...p }: Omit<ComponentProps<'select'>, 'children'> & { options: (readonly [string, string])[] }) {
  return <select className={cn('field', className)} {...p}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-[15px] text-muted">{hint}</span>}</label>;
}
export function Switch({ checked, onCheckedChange, label, hint }: { checked: boolean; onCheckedChange: (v: boolean) => void; label: string; hint?: string }) {
  return <label className="flex cursor-pointer items-center justify-between gap-4"><span><span className="font-medium">{label}</span>{hint && <span className="block text-[15px] text-muted">{hint}</span>}</span>
    <Sw.Root checked={checked} onCheckedChange={onCheckedChange} className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-input transition data-[state=checked]:bg-primary"><Sw.Thumb className="block size-5 translate-x-1 rounded-full bg-muted transition data-[state=checked]:translate-x-[23px] data-[state=checked]:bg-on-primary" /></Sw.Root></label>;
}
export function Slider({ label, value, min, max, step, onChange, show }: { label: ReactNode; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: string }) {
  return <label className="block"><span className="flex justify-between gap-3"><span>{label}</span><span className="num font-medium">{show ?? String(+value.toFixed(3))}</span></span>
    <input type="range" min={min} max={max} step={step} value={value} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties} onChange={(e) => onChange(+e.target.value)} /></label>;
}
export function Progress({ value, label, className }: { value: number; label: string; className?: string }) {
  return <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} className={cn('h-2 overflow-hidden rounded-full bg-input', className)}><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} /></div>;
}
export const Card = ({ className, ...p }: ComponentProps<'section'>) => <section className={cn('glass p-5', className)} {...p} />;
export function Chip({ on, className, ...p }: ComponentProps<'button'> & { on?: boolean }) {
  return <button type="button" aria-pressed={on} className={cn('min-h-10 rounded-full border border-border px-4 py-1.5 text-start transition', on ? 'border-transparent bg-primary text-on-primary' : 'bg-card hover:bg-input', className)} {...p} />;
}

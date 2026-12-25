import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-[18px] [&_svg]:shrink-0',
  { variants: {
    variant: { default: 'bg-primary text-on-primary hover:opacity-90', outline: 'border border-border bg-card hover:bg-input', ghost: 'text-muted hover:bg-input hover:text-foreground', soft: 'bg-input text-foreground hover:brightness-95 dark:hover:brightness-125', danger: 'text-bad hover:bg-input' },
    size: { default: 'h-11 px-5', sm: 'h-9 px-3.5 text-[15px]', icon: 'size-11', iconSm: 'size-9' },
  }, defaultVariants: { variant: 'default', size: 'default' } });

export function Button({ className, variant, size, asChild, type = 'button', ...p }: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const C = asChild ? Slot.Root : 'button';
  return <C type={asChild ? undefined : type} className={cn(buttonVariants({ variant, size }), className)} {...p} />;
}

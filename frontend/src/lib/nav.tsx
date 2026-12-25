'use client';
/** Routing in one place, so the preview bundle can swap in a hash router. */
import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

export const Link = NextLink;
export const usePath = (): string => usePathname() ?? '/';
export function useGo(): (path: string, replace?: boolean) => void {
  const r = useRouter();
  return (p, replace) => (replace ? r.replace(p) : r.push(p));
}

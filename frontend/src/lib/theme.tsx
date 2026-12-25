'use client';
import { useSyncExternalStore } from 'react';

export interface Palette { dark: boolean; ink: string; soft: string; grid: string; axis: string; surface: string; series: string[]; seq: [number, string][] }
/** Chart colours, taken in order. The order was checked for colour-blind separation in both themes. */
const PALETTES: Record<'light' | 'dark', Palette> = {
  light: { dark: false, ink: '#2a1019', soft: '#6b4d57', grid: '#ecdfe2', axis: '#a88f97', surface: '#ffffff', series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], seq: [[0, '#e6f0fd'], [0.25, '#9dc8f7'], [0.5, '#519ced'], [0.75, '#2370cd'], [1, '#0e3d7e']] },
  dark: { dark: true, ink: '#fbeef1', soft: '#cbb0b8', grid: '#43293a', axis: '#8a6a78', surface: '#241019', series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'], seq: [[0, '#12406f'], [0.25, '#1b64be'], [0.5, '#338ced'], [0.75, '#84b9f3'], [1, '#e2effe']] },
};
const subscribe = (f: () => void) => { const mo = new MutationObserver(f); mo.observe(document.documentElement, { attributeFilter: ['data-theme'] }); return () => mo.disconnect(); };
export function useTheme(): { dark: boolean; pal: Palette; toggle: () => void } {
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === 'dark', () => false);
  return { dark, pal: PALETTES[dark ? 'dark' : 'light'], toggle: () => { const t = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('aiprof:theme', t); } catch { /* this visit only */ } } };
}

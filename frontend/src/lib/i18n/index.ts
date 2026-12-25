'use client';
/** Interface text. English strings are the keys; a language is one file that maps them. A test checks that none is missing. */
import { useMemo } from 'react';
import { useProfile } from '../profile';
import type { UiLang } from '../types';
import { fromKey } from '../utils';
import { bn } from './bn';

const DICT: Record<UiLang, Record<string, string>> = { en: {}, bn };
export type Vars = Record<string, string | number>;
export function translate(lang: UiLang, key: string, vars?: Vars): string {
  const s = DICT[lang][key] ?? key, f = new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en', { maximumFractionDigits: 1 });
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? (typeof vars[k] === 'number' ? f.format(vars[k]) : String(vars[k])) : m)) : s;
}
export function useT() {
  const lang = useProfile().uiLang;
  return useMemo(() => {
    const loc = lang === 'bn' ? 'bn-BD' : 'en-GB';
    return {
      lang, t: (key: string, vars?: Vars) => translate(lang, key, vars),
      n: (x: number, digits = 0) => new Intl.NumberFormat(loc, { maximumFractionDigits: digits }).format(x),
      date: (k: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(loc, { ...o, calendar: 'gregory' }).format(fromKey(k)),
      ago: (ms: number) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', calendar: 'gregory' }).format(ms),
    };
  }, [lang]);
}
export type T = ReturnType<typeof useT>;

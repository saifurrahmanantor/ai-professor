'use client';
import { list, patch, put, read, useItem } from './store';
import { isKnown, isWeak, strength } from './learning';
import { entry, topicName } from './curriculum';
import type { Profile } from './types';
import { dayKey } from './utils';

export const LANGUAGES: { name: string; native: string; code: string; rtl?: boolean }[] = [
  { name: 'English', native: 'English', code: 'en-US' }, { name: 'Bangla', native: 'বাংলা', code: 'bn-BD' }, { name: 'Arabic', native: 'العربية', code: 'ar-SA', rtl: true },
  { name: 'Hindi', native: 'हिन्दी', code: 'hi-IN' }, { name: 'Urdu', native: 'اردو', code: 'ur-PK', rtl: true }, { name: 'Spanish', native: 'Español', code: 'es-ES' }, { name: 'French', native: 'Français', code: 'fr-FR' },
  { name: 'German', native: 'Deutsch', code: 'de-DE' }, { name: 'Italian', native: 'Italiano', code: 'it-IT' }, { name: 'Portuguese', native: 'Português', code: 'pt-BR' }, { name: 'Turkish', native: 'Türkçe', code: 'tr-TR' },
  { name: 'Indonesian', native: 'Bahasa Indonesia', code: 'id-ID' }, { name: 'Chinese', native: '中文', code: 'zh-CN' }, { name: 'Japanese', native: '日本語', code: 'ja-JP' },
];
export const languageCode = (name: string): string => LANGUAGES.find((l) => l.name === name)?.code ?? 'en-US';

export const DEFAULT_PROFILE: Profile = { name: '', field: '', level: 'undergraduate', language: 'English', uiLang: 'en', notes: [], remember: true, dailyMinutes: 45, voiceRate: 1, remindAt: '' };
export const profile = (): Profile => ({ ...DEFAULT_PROFILE, ...read('profile', 'me') });
export function useProfile(): Profile { const p = useItem('profile', 'me'); return p ? { ...DEFAULT_PROFILE, ...p } : DEFAULT_PROFILE; }
export function saveProfile(part: Partial<Profile>): void { if (read('profile', 'me')) patch('profile', 'me', part); else put('profile', 'me', { ...DEFAULT_PROFILE, ...part }); }

/** What the professor is told about the student with each question. */
export function studentSummary(): string {
  const p = profile(), topics = list('topic'), today = dayKey(), say = (t: (typeof topics)[number]) => entry(t.id)?.en ?? t.name;
  const lines = [
    p.name && `Name: ${p.name}`, p.field && `Studies: ${p.field}`,
    ...(p.remember ? p.notes.map((n) => `- ${n}`) : []),
    `Weak topics: ${topics.filter((t) => isWeak(t)).sort((a, b) => strength(a) - strength(b)).slice(0, 8).map(say).join(', ') || 'none recorded'}`,
    `Knows well: ${topics.filter((t) => isKnown(t)).slice(0, 10).map(say).join(', ') || 'none recorded'}`,
    ...list('event').filter((e) => e.type === 'exam' && e.date >= today).slice(0, 3).map((e) => `Exam: ${e.title} on ${e.date}`),
    `Today: ${today}`,
  ];
  return lines.filter(Boolean).join('\n').slice(0, 6000);
}
/** Topic names the AI should reuse, so the same topic is not tracked twice under two names. */
export function knownTopics(): string {
  const lang = profile().language === 'Bangla' ? 'bn' : 'en';
  return `Known topics: ${list('topic').slice(0, 60).map((t) => topicName(t.id, t.name, lang)).join('; ') || 'none yet'}`;
}

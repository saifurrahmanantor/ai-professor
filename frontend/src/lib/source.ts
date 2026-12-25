'use client';
/** Where generated quizzes, cards and maps take their material from: a topic, a conversation, a document or a note. */
import { docPages } from './docs';
import { pageRange } from './search';
import { list, read } from './store';

export type Source = { kind: 'topic' } | { kind: 'chat' | 'doc' | 'note'; id: string; from?: number; to?: number };
/** Read "new-doc-abc" from an address. */
export function parseSource(slug?: string): Source | null {
  const m = slug?.match(/^new(?:-(chat|doc|note)-([a-z0-9]+))?$/);
  return m ? (m[1] ? { kind: m[1] as 'chat', id: m[2] } : { kind: 'topic' }) : null;
}
export const sourceTitle = (s: Source): string => (s.kind === 'topic' ? '' : (s.kind === 'chat' ? read('conversation', s.id) : read(s.kind, s.id))?.title ?? '');
export function sourceOptions(): { value: string; label: string; kind: 'chat' | 'doc' | 'note' }[] {
  return [...list('doc').map((d) => ({ value: `doc-${d.id}`, label: d.title, kind: 'doc' as const })), ...list('conversation').filter((c) => c.messages.length > 1).slice(0, 20).map((c) => ({ value: `chat-${c.id}`, label: c.title, kind: 'chat' as const })), ...list('note').slice(0, 30).map((d) => ({ value: `note-${d.id}`, label: d.title, kind: 'note' as const }))];
}
export async function sourceMaterial(s: Source): Promise<string> {
  if (s.kind === 'topic') return '';
  if (s.kind === 'note') return read('note', s.id)?.body ?? '';
  if (s.kind === 'chat') return (read('conversation', s.id)?.messages ?? []).map((m) => `${m.role === 'user' ? 'Student' : 'Professor'}: ${m.content}`).join('\n\n').slice(-60_000);
  const pages = await docPages(s.id);
  if (!pages) throw new Error('The text of this document is not on this device. Add the PDF again here.');
  return pageRange(pages, s.from ?? 1, s.to ?? pages.length, 90_000);
}

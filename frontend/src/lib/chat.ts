'use client';
/** Conversations. Answers keep streaming, and are saved, even when the student opens another page. */
import { useSyncExternalStore } from 'react';
import { earn, evidence } from './activity';
import { askJson, askText } from './ai';
import { docPages } from './docs';
import { pageImage } from './pdf';
import { knownTopics, profile, saveProfile } from './profile';
import { excerpt, namedPages } from './search';
import { patch, put, read } from './store';
import type { ChatMessage, Conversation } from './types';
import { errorText, isAbort, newId } from './utils';

interface Live { text: string; error: string; busy: boolean; note: string }
const live = new Map<string, Live>(), stops = new Map<string, AbortController>(), listeners = new Set<() => void>();
const IDLE: Live = { text: '', error: '', busy: false, note: '' };
const show = (id: string, l: Partial<Live>) => { live.set(id, { ...(live.get(id) ?? IDLE), ...l }); listeners.forEach((f) => f()); };
export const useLive = (id: string): Live => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => live.get(id) ?? IDLE, () => IDLE);
export const says = (role: ChatMessage['role'], content: string, more: Partial<ChatMessage> = {}): ChatMessage => ({ role, content, at: Date.now(), ...more });
export const stop = (id: string) => stops.get(id)?.abort();

export function startConversation(part: Partial<Conversation> = {}, id = newId()): string {
  put('conversation', id, { title: '', messages: [], remembered: 0, createdAt: Date.now(), ...part });
  return id;
}

/** The newest messages that fit, starting with one from the student. */
export function history(messages: ChatMessage[], limit = 50_000): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  let size = 0;
  for (const m of [...messages].reverse().slice(0, 30)) { size += m.content.length; if (size > limit) break; out.unshift({ role: m.role, content: m.content.slice(0, 39_000) }); }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
}

async function answer(id: string): Promise<void> {
  const c = read('conversation', id), last = c?.messages[c.messages.length - 1];
  if (!c || last?.role !== 'user' || live.get(id)?.busy) return;
  const ctl = new AbortController();
  stops.set(id, ctl);
  show(id, { text: '', error: '', busy: true, note: c.docId ? 'Reading the document…' : '' });
  let text = '';
  try {
    const past = history(c.messages.slice(0, -1));
    let material = c.about ?? '', images = last.images ?? [];
    if (c.docId) {
      const pages = await docPages(c.docId);
      if (!pages) throw new Error('The text of this document is not on this device. Add the PDF again here.');
      let query = last.content;
      if (pages.join('').length > 60_000) {
        // Search in the document's own language, whatever language the question is in.
        const sample = pages.find((p) => p.length > 300)?.slice(0, 1200) ?? '';
        const t = await askJson('search_terms', { ask: last.content, history: past.slice(-4), material: sample, signal: ctl.signal }).catch((e) => { if (isAbort(e)) throw e; return { terms: [] }; });
        query += ` ${t.terms.join(' ')}`;
      }
      material = `Document: ${read('doc', c.docId)?.title ?? ''} (${pages.length} pages)\n\n${excerpt(pages, query)}`;
      if (!images.length) images = (await Promise.all(namedPages(last.content, pages.length).slice(0, 2).map((p) => pageImage(c.docId!, p).catch(() => null)))).filter((x) => x !== null);
    }
    show(id, { note: '' });
    const r = await askText(c.docId ? 'doc_chat' : 'chat', { ask: last.content, history: past, material, images, signal: ctl.signal, onText: (t) => { text = t; show(id, { text: t }); } });
    text = r.text;
    patch('conversation', id, (d) => ({ messages: [...d.messages, says('assistant', text, r.cut ? { cut: true } : {})] }));
    earn('question');
    show(id, { busy: false, text: '', note: '' });
    void remember(id);
  } catch (e) {
    // Keep what already arrived, so stopping early loses nothing.
    if (text) patch('conversation', id, (d) => ({ messages: [...d.messages, says('assistant', text, { cut: true })] }));
    show(id, { busy: false, text: '', note: '', error: isAbort(e) ? '' : errorText(e) });
  } finally { stops.delete(id); }
}

export function send(id: string, content: string, images?: string[], init?: Partial<Conversation>): void {
  if (live.get(id)?.busy) return;
  if (!read('conversation', id)) startConversation(init, id);
  patch('conversation', id, (d) => ({
    title: d.title || content.replace(/\s+/g, ' ').slice(0, 60),
    messages: [...d.messages, says('user', content, images?.length ? { images } : {})],
  }));
  void answer(id);
}
/** Answer the last question again, or a changed version of an earlier one. */
export function retry(id: string, from?: number, content?: string): void {
  if (live.get(id)?.busy) return;
  patch('conversation', id, (d) => {
    let k = from ?? d.messages.length - 1;
    while (k >= 0 && d.messages[k].role !== 'user') k--;
    if (k < 0) return {};
    return { messages: [...d.messages.slice(0, k), { ...d.messages[k], ...(content ? { content } : {}) }], remembered: Math.min(d.remembered, k) };
  });
  void answer(id);
}

/** Every few exchanges, note down what helps to teach this student next time, and judge the topics covered. */
async function remember(id: string): Promise<void> {
  const c = read('conversation', id), p = profile();
  if (!c || !p.remember || c.messages.length - c.remembered < (c.remembered ? 6 : 4)) return;
  const fresh = c.messages.slice(c.remembered);
  patch('conversation', id, { remembered: c.messages.length });
  try {
    const r = await askJson('remember', { ask: `${knownTopics()}\n\nConversation:\n${fresh.map((m) => `${m.role === 'user' ? 'Student' : 'Professor'}: ${m.content.slice(0, 3000)}`).join('\n\n').slice(0, 30_000)}`, material: `Existing notes:\n${p.notes.join('\n') || 'none'}` });
    if (profile().remember && r.notes.length) saveProfile({ notes: r.notes.slice(0, 15).map((n) => n.slice(0, 200)) });
    for (const t of r.topics.slice(0, 6)) if (t.score !== null) evidence(t.name, t.subject, t.score, 0.6);
    if (c.remembered === 0 && r.title) patch('conversation', id, (d) => (d.title === c.title ? { title: r.title.slice(0, 80) } : {}));
  } catch { /* this only improves later answers; the conversation itself is safe */ }
}

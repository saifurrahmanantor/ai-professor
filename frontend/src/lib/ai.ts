'use client';
/** One way to ask the professor, for text and for checked data. The transport lives in lib/platform.ts. */
import { parseModelJson } from './json';
import { sendToAI, type AIBody } from './platform';
import { profile, studentSummary } from './profile';
import { S, type JsonTask } from './schemas';
import type { z } from 'zod';

export interface Ask { ask: string; history?: { role: 'user' | 'assistant'; content: string }[]; material?: string; work?: string; images?: string[]; signal?: AbortSignal; onText?: (full: string) => void }

function body(task: string, a: Ask): AIBody {
  const p = profile();
  return { task, messages: [...(a.history ?? []), { role: 'user', content: a.ask }], language: p.language, level: p.level, student: studentSummary(), material: a.material?.slice(0, 158_000) ?? '', work: a.work?.slice(0, 29_000) ?? '', images: a.images ?? [] };
}
export async function askText(task: string, a: Ask): Promise<{ text: string; cut: boolean }> {
  const r = await sendToAI(body(task, a), { signal: a.signal, onText: a.onText ?? (() => {}) });
  if (!r.text.trim()) throw new Error('The answer came back empty. Try again.');
  return r;
}
/** Ask for data. A malformed answer is asked for once more before giving up. */
export async function askJson<T extends JsonTask>(task: T, a: Ask): Promise<z.output<(typeof S)[T]>> {
  for (let attempt = 0; ; attempt++) {
    const { text } = await sendToAI(body(task, a), { signal: a.signal, onText: () => {} });
    try {
      const r = S[task].safeParse(parseModelJson(text));
      if (r.success) return r.data as z.output<(typeof S)[T]>;
    } catch { /* not JSON at all */ }
    if (attempt) throw new Error('The answer came back in the wrong form. Try again.');
  }
}

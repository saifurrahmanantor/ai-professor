'use client';
/**
 * The free professor: the student's own Google Gemini API key, kept only in this
 * browser's localStorage and sent only to Google. No key is ever in the code or
 * the repository, and there is no server and no cost: the key is from the free
 * tier of Google AI Studio (https://aistudio.google.com/apikey).
 */
import type { AIBody, AIOptions } from './platform';
import { instructions, lastMessage, taskOf } from './prompt';

const KEY = 'aiprof:gemini-key';
/** Alias that always points at Google's current Flash model, which has a free tier. */
export const GEMINI_MODEL = 'gemini-flash-latest';
/**
 * Free-tier models to try in order. The newest Flash is often overloaded
 * (Google answers 503 "high demand") and its free quota is the smallest, so
 * a busy or exhausted model falls through to the next one instead of failing.
 */
const MODELS = [GEMINI_MODEL, 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
const endpoint = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${model}`;

const listeners = new Set<() => void>();
const announce = () => listeners.forEach((f) => f());
export const onGeminiKeyChange = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function geminiKey(): string {
  try { return localStorage.getItem(KEY)?.trim() ?? ''; } catch { return ''; }
}
export const hasGeminiKey = (): boolean => geminiKey().length > 0;
export function saveGeminiKey(key: string): void {
  try { if (key.trim()) localStorage.setItem(KEY, key.trim()); else localStorage.removeItem(KEY); } catch { /* private mode: the key lasts for this visit only through the form */ }
  announce();
}
export const removeGeminiKey = (): void => saveGeminiKey('');

interface GeminiError { error?: { code?: number; message?: string; status?: string } }
/** Google's own words, minus anything key-shaped, so a failure can be reported exactly. */
const detail = (status: number, body: GeminiError): string => {
  const msg = (body.error?.message ?? '').replace(/AIza[\w-]+|AQ\.[\w-]+/g, '…').trim();
  return msg ? ` (Google said ${status}: ${msg.slice(0, 300)})` : ` (Google said ${status})`;
};
function friendly(status: number, body: GeminiError): Error {
  const msg = body.error?.message ?? '';
  if (status === 400 && /api key/i.test(msg)) return new Error('That Gemini key was not accepted. Check it in Settings, or make a new free key in Google AI Studio.' + detail(status, body));
  if (status === 401 || status === 403) return new Error('That Gemini key was not accepted. Check it in Settings, or make a new free key in Google AI Studio.' + detail(status, body));
  if (status === 429) return new Error('The free Gemini limit is used up for now. Wait a minute and try again; the daily free limit resets at midnight Pacific time.' + detail(status, body));
  if (status === 404) return new Error('The Gemini model was not found. The app may need an update.' + detail(status, body));
  if (status >= 500) return new Error('Gemini did not answer. Try again in a moment.' + detail(status, body));
  return new Error('The professor could not answer. Try again.' + detail(status, body));
}
/** Worth trying the next free model: busy, exhausted, or not offered to this key. */
const fallThrough = (status: number) => status === 404 || status === 429 || status >= 500;
async function call(key: string, path: string, payload: unknown, signal?: AbortSignal): Promise<Response> {
  let last: Error | null = null;
  for (const model of MODELS) {
    let r: Response;
    try {
      r = await fetch(endpoint(model) + path, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload) });
    } catch (e) {
      if ((e as Error).name === 'AbortError' || (e as Error).name === 'TimeoutError') throw e;
      if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('You are offline. Connect to the internet and try again.');
      last = new Error(`Gemini did not answer. Try again in a moment. (The browser could not reach Google: ${(e as Error).message})`);
      continue;
    }
    if (r.ok) return r;
    const body = await r.json().catch(() => ({})) as GeminiError;
    last = friendly(r.status, body);
    if (!fallThrough(r.status)) throw last;
  }
  throw last ?? new Error('Gemini did not answer. Try again in a moment.');
}

/** One tiny question, so Settings can say at once whether a pasted key works. */
export async function testGeminiKey(key: string): Promise<void> {
  const r = await call(key.trim(), ':generateContent', { contents: [{ role: 'user', parts: [{ text: 'reply with the single word: ready' }] }], generationConfig: { maxOutputTokens: 256 } }, AbortSignal.timeout(30_000));
  const j = await r.json().catch(() => null) as { candidates?: unknown[] } | null;
  if (!j?.candidates?.length) throw new Error('Gemini answered, but with nothing. Try the key again in a moment.');
}

interface Part { text?: string; thought?: boolean }
interface Chunk { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } }

export async function sendToGemini(body: AIBody, o: AIOptions): Promise<{ text: string; cut: boolean }> {
  const key = geminiKey();
  if (!key) throw new Error('The professor needs a free Gemini key. Add yours in Settings.');
  const task = taskOf(body.task);
  const images = body.images.map((s) => {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(s);
    return m ? { inlineData: { mimeType: m[1], data: m[2] } } : null;
  }).filter((x) => x !== null);
  const contents = [
    ...body.messages.slice(0, -1).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    { role: 'user', parts: [{ text: lastMessage(body) }, ...images] },
  ];
  const res = await call(key, ':streamGenerateContent?alt=sse', {
    systemInstruction: { parts: [{ text: instructions(body) }] },
    contents,
    // Thinking models spend output tokens on thinking first, so leave room for that.
    generationConfig: { maxOutputTokens: (task?.max ?? 4000) + 8000, ...(task?.json ? { responseMimeType: 'application/json' } : {}) },
  }, o.signal);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '', text = '', finish = '', blocked = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const events = (buf + value).split('\n\n');
    buf = events.pop() ?? '';
    for (const ev of events) {
      const line = ev.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      let chunk: Chunk;
      try { chunk = JSON.parse(line.slice(5)) as Chunk; } catch { continue; }
      if (chunk.promptFeedback?.blockReason) blocked = chunk.promptFeedback.blockReason;
      const c = chunk.candidates?.[0];
      if (c?.finishReason) finish = c.finishReason;
      const delta = (c?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
      if (delta) o.onText((text += delta));
    }
  }
  if (!text && blocked) throw new Error('Gemini would not answer that. Try asking in another way.');
  if (!text) throw new Error('The answer came back empty. Try again.');
  return { text, cut: finish !== '' && finish !== 'STOP' };
}

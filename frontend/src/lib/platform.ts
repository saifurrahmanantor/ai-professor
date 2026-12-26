'use client';
/**
 * Everything that depends on where the app runs: the AI, files, speech, accounts.
 * The preview bundle replaces this file with scripts/preview/platform.ts.
 */
import { hasGeminiKey, sendToGemini } from './gemini';
import type { Remote } from './sync';
import { speechParts } from './speakable';

export interface AIBody { task: string; messages: { role: 'user' | 'assistant'; content: string }[]; language: string; level: string; student: string; material: string; work: string; images: string[] }
export interface AIOptions { signal?: AbortSignal; onText: (full: string) => void }
export interface Health { ai: boolean; accounts: boolean; ai_needs_sign_in: boolean }

const API = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
export const isPreview: boolean = false;
/** Address of the offline helper, or empty where there is none. */
export const serviceWorker: string = '/sw.js';
/** Hook for platforms that need work at start. */
export const setUpPlatform = (): void => {};
export const pdfWorkerUrl = (): string => new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

let getToken: () => Promise<string | null> = async () => null;
export const setTokenSource = (f: () => Promise<string | null>) => { getToken = f; };

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  if (!API) throw new Error('The server is not connected yet.');
  const token = await getToken().catch(() => null);
  let r: Response;
  try {
    r = await fetch(API + path, { ...init, headers: { ...(typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error(navigator.onLine ? 'The server did not answer. Try again in a moment.' : 'You are offline. Connect to the internet and try again.');
  }
  if (!r.ok) {
    const detail = await r.json().then((j) => j.detail).catch(() => null);
    throw new Error(typeof detail === 'string' ? detail : `Something went wrong on the server (error ${r.status}).`);
  }
  return r;
}
export async function health(): Promise<Health | null> {
  if (!API) return hasGeminiKey() ? { ai: true, accounts: false, ai_needs_sign_in: false } : null;
  try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(8000) }); return r.ok ? await r.json() : null; } catch { return null; }
}

export async function sendToAI(body: AIBody, o: AIOptions): Promise<{ text: string; cut: boolean }> {
  // No backend (the free GitHub Pages site): the student's own free Gemini key answers.
  if (!API) return sendToGemini(body, o);
  const res = await api('/api/ai', { method: 'POST', body: JSON.stringify(body), signal: o.signal });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '', text = '', end = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const events = (buf + value).split('\n\n');
    buf = events.pop() ?? '';
    for (const ev of events) {
      if (!ev.startsWith('data: ')) continue;
      const m = JSON.parse(ev.slice(6)) as { delta?: string; error?: string; done?: string };
      if (m.error) throw new Error(m.error);
      if (m.done) end = m.done;
      if (m.delta) o.onText((text += m.delta));
    }
  }
  if (!end && !text) throw new Error('The connection was lost. Try again.');
  return { text, cut: end !== 'complete' };
}

/** Text of a PDF read by PyMuPDF, or null when there is no server and the browser must do it. */
export async function readPdfOnServer(file: File): Promise<{ title: string; pages: string[]; outline: { level: number; title: string; page: number }[] } | null> {
  if (!API || !(await health())) return null;
  const form = new FormData();
  form.append('file', file);
  return (await api('/api/pdf', { method: 'POST', body: form })).json();
}
export async function storeDocText(id: string, pages: string[]): Promise<boolean> {
  if (!API || !(await getToken().catch(() => null))) return false;
  await api(`/api/documents/${id}`, { method: 'PUT', body: JSON.stringify({ pages }) });
  return true;
}
export async function fetchDocText(id: string): Promise<string[] | null> {
  if (!API || !(await getToken().catch(() => null))) return null;
  try { return (await (await api(`/api/documents/${id}`)).json()).pages; } catch { return null; }
}
export const remote: Remote = { sync: async (cursor, changes) => (await api('/api/sync', { method: 'POST', body: JSON.stringify({ cursor, changes }) })).json() };

export async function saveFile(name: string, blob: Blob): Promise<void> {
  const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** The browser's own print dialog keeps text sharp and shapes Bangla and Arabic correctly. */
export async function exportPdf(title: string): Promise<void> {
  const old = document.title;
  document.title = title;
  await document.fonts.ready;
  print();
  document.title = old;
}

// ---- speech ----
export { canListen, listen, type Listening } from './listen';
let turn = 0;
export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;
async function voices(): Promise<SpeechSynthesisVoice[]> {
  const v = speechSynthesis.getVoices();
  if (v.length) return v;
  return new Promise((ok) => { const t = setTimeout(() => ok(speechSynthesis.getVoices()), 1500); speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); ok(speechSynthesis.getVoices()); }, { once: true }); });
}
/** Read text aloud. Resolves when finished or stopped. */
export async function speak(text: string, lang: string, rate: number): Promise<void> {
  if (!canSpeak()) throw new Error('This browser has no voices.');
  const mine = ++turn, base = lang.slice(0, 2);
  speechSynthesis.cancel();
  const all = await voices(), same = all.filter((v) => v.lang.toLowerCase().startsWith(base));
  if (all.length && !same.length) throw new Error('This device has no voice for this language. Install one in the system’s text-to-speech settings.');
  const voice = same.find((v) => v.lang.replace('_', '-') === lang) ?? same[0];
  // Chrome cuts long utterances, so read a sentence or two at a time.
  for (const part of speechParts(text)) {
    if (mine !== turn) return;
    await new Promise<void>((ok) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = lang; u.rate = rate; if (voice) u.voice = voice;
      u.onend = u.onerror = () => ok();
      speechSynthesis.speak(u);
    });
  }
}
export function stopSpeaking(): void { turn++; if (canSpeak()) speechSynthesis.cancel(); }

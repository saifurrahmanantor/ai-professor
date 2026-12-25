/**
 * Platform layer for the private preview, which runs in a sandboxed claude.ai page:
 * Claude answers instead of OpenAI, and files, voice and saved data go through that page's host.
 */
import type { AIBody, AIOptions, Health } from '../../src/lib/platform';
import type { Remote, WireItem } from '../../src/lib/sync';
import { speechParts } from '../../src/lib/speakable';
import * as mic from '../../src/lib/listen';
import { instructions, lastMessage } from './prompt';

export type { AIBody, AIOptions, Health } from '../../src/lib/platform';
export type { Listening } from '../../src/lib/listen';

/* eslint-disable @typescript-eslint/no-explicit-any */
const later = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
const use = async (n: string): Promise<any> => { try { return (await (window as any).claude?.use(n)) ?? null; } catch { return null; } };

export const isPreview = true;
export const serviceWorker = '';
export const setUpPlatform = (): void => {};
export const pdfWorkerUrl = (): string => new URL('pdf.worker.js', document.baseURI).href;
export const setTokenSource = (): void => {};

let table: any = null, micOff = false, talk: any = null;
export let userId: string | null = null;
/** Ask the host what this visit may use, before the first screen. */
export async function prepare(): Promise<void> {
  const account = async () => { const [db, user] = await Promise.all([use('db'), use('user')]), id = await user?.id(); if (db && id) { table = db.collection(`data/users/${id}`); userId = String(id).replace(/[^\w-]/g, '_'); } };
  const voice = async () => { talk = await use('tts'); };
  const listenState = async () => { const p = await use('permissions'); micOff = (await p?.state?.('speech')) === 'unavailable'; };
  await later(Promise.allSettled([account(), voice(), listenState()]), 4000);
}

export async function health(): Promise<Health | null> { return { ai: !!(await later(use('sample'), 15_000)), accounts: !!userId, ai_needs_sign_in: false }; }

const bytes = (s: string) => new TextEncoder().encode(s).length;
export async function sendToAI(body: AIBody, o: AIOptions): Promise<{ text: string; cut: boolean }> {
  const sample = await later(use('sample'), 15_000);
  if (!sample) throw new Error('The professor could not answer. Try again.');
  // The host takes 256 KiB of text at most, and Bangla needs three bytes a letter.
  let b = body;
  const rest = () => bytes(instructions(b) + b.work + b.messages.map((m) => m.content).join(''));
  while (rest() > 200_000 && b.messages.length > 1) b = { ...b, messages: b.messages.slice(2) };
  const room = 235_000 - rest();
  while (bytes(b.material) > room) b = { ...b, material: b.material.slice(0, Math.floor(b.material.length * 0.85)) };
  const input = [{ role: 'user', content: instructions(b) }, ...b.messages.slice(0, -1), { role: 'user', content: lastMessage(b) }];
  const images = b.images.map((s) => new Blob([Uint8Array.from(atob(s.split(',')[1]), (c) => c.charCodeAt(0))], { type: s.slice(5, s.indexOf(';')) }));
  try {
    const r = await sample(input, { signal: o.signal, cache: false, onText: ({ text }: any) => o.onText(text), ...(images.length ? { images } : {}) });
    return { text: r.text, cut: !!r.truncated };
  } catch (e: any) {
    if (o.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    throw new Error(e?.code === 'rate_limited' ? 'The AI service is at its limit right now. Try again later.' : e?.code === 'not_granted' ? 'The professor needs your permission to answer in this preview.' : 'The professor could not answer. Try again.');
  }
}

export const readPdfOnServer = async (): Promise<null> => null;
export const storeDocText = async (): Promise<boolean> => false;
export const fetchDocText = async (): Promise<null> => null;

/** One document per item. Items over the host's size limit, such as conversations with photos, stay on this device. */
const LIMIT = 240_000;
export const remote: Remote = {
  async sync(cursor, changes) {
    if (!table) throw new Error('No account here');
    const now = Date.now(), one = async (c: WireItem) => {
      const json = JSON.stringify(c.data);
      if (bytes(json) > LIMIT) return;
      const ref = table.doc(`${c.kind}_${c.id}`), old = await ref.get();
      if (old.exists && old.data().updated_at >= c.updated_at) return;
      await ref.set({ kind: c.kind, id: c.id, json, updated_at: c.updated_at, deleted: c.deleted, saved: now });
    };
    for (let i = 0; i < changes.length; i += 6) await Promise.all(changes.slice(i, i + 6).map(one));
    // Clocks differ between devices, so look back ten minutes; items already here are skipped.
    const got = await table.where('saved', '>', cursor - 600_000).get(), rows = got.docs.map((d: any) => d.data());
    return { changes: rows.map((r: any) => ({ kind: r.kind, id: r.id, data: JSON.parse(r.json), updated_at: r.updated_at, deleted: !!r.deleted })), cursor: Math.max(cursor, ...rows.map((r: any) => r.saved)), more: false };
  },
};
export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  if (path === '/api/account' && init.method === 'DELETE' && table) {
    const all = (await table.get()).docs;
    for (let i = 0; i < all.length; i += 6) await Promise.all(all.slice(i, i + 6).map((d: any) => table.doc(d.id).delete()));
    return new Response('{}');
  }
  throw new Error('The server is not connected yet.');
}

export async function saveFile(filename: string, data: Blob): Promise<void> {
  const d = await later(use('downloads'), 8000);
  if (!d) throw new Error('This preview cannot save files here.');
  try { await d.save({ filename, data }); } catch (e: any) { if (!/declin|cancel|denied/i.test(`${e?.code} ${e?.message}`)) throw new Error('This preview cannot save files here.'); }
}
/** Printing is blocked here, so draw the note and cut the picture into A4 pages between lines. */
export async function exportPdf(title: string): Promise<void> {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]), area = document.getElementById('print-area'), root = document.documentElement;
  if (!area) return;
  const theme = root.dataset.theme, old = area.getAttribute('style'), head = area.querySelector<HTMLElement>('.print-only');
  let pic: HTMLCanvasElement;
  try {
    root.dataset.theme = 'light';
    area.style.cssText = 'width:700px;background:#fff;color:#000'; area.classList.add('exporting'); if (head) head.style.display = 'block';
    await new Promise((r) => setTimeout(r, 120));
    const h = area.scrollHeight;
    pic = await toCanvas(area, { width: 700, height: h, backgroundColor: '#ffffff', pixelRatio: Math.min(2, 15_000 / h), skipAutoScale: true });
  } finally { area.classList.remove('exporting'); if (theme) root.dataset.theme = theme; if (old === null) area.removeAttribute('style'); else area.setAttribute('style', old); if (head) head.style.display = ''; }
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 178, k = pic.width / W, full = Math.floor(265 * k), g = pic.getContext('2d', { willReadFrequently: true })!;
  const blank = (y: number) => { const d = g.getImageData(0, y, pic.width, 1).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 240) return false; return true; };
  for (let y = 0, page = 0; y < pic.height; page++) {
    let end = Math.min(pic.height, y + full);
    if (end < pic.height) for (let c = end; c > y + full * 0.6; c--) if (blank(c)) { end = c; break; }
    const part = document.createElement('canvas'); part.width = pic.width; part.height = end - y;
    part.getContext('2d')!.drawImage(pic, 0, -y);
    if (page) pdf.addPage();
    pdf.addImage(part.toDataURL('image/jpeg', 0.9), 'JPEG', 16, 16, W, part.height / k);
    y = end;
  }
  await saveFile(`${title}.pdf`, pdf.output('blob'));
}

export const canListen = (): boolean => !micOff && mic.canListen();
export const listen = mic.listen;
export const canSpeak = (): boolean => !!talk;
export async function speak(text: string, lang: string, rate: number): Promise<void> {
  if (!talk) throw new Error('Voice is not available in this preview.');
  const lines: string[] = [];
  for (const s of speechParts(text)) { const l = lines[lines.length - 1]; if (l && l.length + s.length < 900) lines[lines.length - 1] = `${l} ${s}`; else lines.push(s); }
  try { await talk.speak(lines.map((x) => ({ text: x })), { language: lang.slice(0, 2), rate: Math.min(1.5, Math.max(0.7, rate)) }); } catch (e: any) { if (!/stop|replac|cancel|interrupt/i.test(`${e?.code} ${e?.message}`)) throw new Error('Voice is not available in this preview.'); }
}
export function stopSpeaking(): void { try { talk?.stop(); } catch { /* nothing was playing */ } }

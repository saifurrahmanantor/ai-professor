'use client';
/** Reading and drawing PDFs in the browser with PDF.js. The backend's PyMuPDF is used for text when it is there. */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { pdfWorkerUrl } from './platform';
import { readLocalFile } from './store';

let lib: Promise<typeof import('pdfjs-dist')> | null = null;
const load = () => (lib ??= import('pdfjs-dist').then((m) => { m.GlobalWorkerOptions.workerSrc = pdfWorkerUrl(); return m; }));

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const { getDocument } = await load();
  try { return await getDocument({ data: data.slice(0), isEvalSupported: false } as Parameters<typeof getDocument>[0]).promise; } catch (e) {
    throw new Error((e as Error).name === 'PasswordException' ? 'This PDF is locked with a password. Remove the password first.' : 'This file could not be read as a PDF.');
  }
}
export interface Extracted { title: string; pages: string[]; outline: { level: number; title: string; page: number }[] }

export async function extractInBrowser(data: ArrayBuffer, onPage: (n: number, of: number) => void): Promise<Extracted> {
  const doc = await openPdf(data);
  try {
    if (doc.numPages > 1500) throw new Error('This PDF has more than 1500 pages. Split it first.');
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), { items } = await page.getTextContent();
      let out = '', y: number | null = null, right = 0;
      for (const it of items) {
        if (!('str' in it)) continue;
        const [, , , h, x, ty] = it.transform as number[], size = Math.abs(h) || it.height || 10;
        if (y !== null && Math.abs(ty - y) > size * 0.6) out += Math.abs(ty - y) > size * 1.8 ? '\n\n' : '\n';
        else if (y !== null && x - right > size * 0.15 && !/\s$/.test(out)) out += ' ';
        out += it.str; y = ty; right = x + it.width;
      }
      pages.push(out.replace(/[ \t]+/g, ' ').replaceAll('\0', '').trim().slice(0, 20_000));
      page.cleanup();
      onPage(n, doc.numPages);
    }
    const outline: Extracted['outline'] = [];
    const walk = async (nodes: Awaited<ReturnType<PDFDocumentProxy['getOutline']>>, level: number): Promise<void> => {
      for (const o of nodes ?? []) {
        if (outline.length >= 400) return;
        const dest = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest;
        const page = dest?.[0] ? await doc.getPageIndex(dest[0]).then((i) => i + 1, () => 0) : 0;
        if (page) outline.push({ level, title: o.title.trim().slice(0, 200), page });
        if (level < 3) await walk(o.items, level + 1);
      }
    };
    await walk(await doc.getOutline(), 1);
    const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string } | undefined;
    return { title: (info?.Title ?? '').trim().slice(0, 300), pages, outline };
  } finally { void doc.loadingTask.destroy(); }
}

// Keep the last opened document, since pages are usually read one after another.
let open: { id: string; doc: Promise<PDFDocumentProxy> } | null = null;
async function fileOf(docId: string): Promise<PDFDocumentProxy> {
  if (open?.id !== docId) {
    const old = open, next = { id: docId, doc: (async () => { const f = await readLocalFile<Blob>(`${docId}/file`); if (!f) throw new Error('The PDF file is not on this device.'); return openPdf(await f.arrayBuffer()); })() };
    next.doc.catch(() => { if (open === next) open = null; });
    open = next;
    void old?.doc.then((d) => d.loadingTask.destroy()).catch(() => {});
  }
  return open!.doc;
}
export async function drawPage(docId: string, n: number, canvas: HTMLCanvasElement, width: number, signal?: AbortSignal): Promise<void> {
  const page = await (await fileOf(docId)).getPage(n);
  const base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: width / base.width });
  if (signal?.aborted) return;
  canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
  const task = page.render({ canvas, viewport });
  signal?.addEventListener('abort', () => task.cancel());
  await task.promise.catch((e: Error) => { if (e.name !== 'RenderingCancelledException') throw e; });
}
/** A page as a JPEG, so the AI can see formulas and scans that text extraction loses. */
export async function pageImage(docId: string, n: number): Promise<string> {
  const canvas = document.createElement('canvas');
  await drawPage(docId, n, canvas, 1300);
  return canvas.toDataURL('image/jpeg', 0.8);
}
/** Shrink a photo so it uploads fast and stays readable. */
export async function shrinkPhoto(file: Blob, max = 1500): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This picture could not be opened. Use a JPEG or PNG.'); });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return c.toDataURL('image/jpeg', 0.78);
}

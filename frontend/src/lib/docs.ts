'use client';
/** The student's documents: adding, reading and removing them. */
import { earn } from './activity';
import { extractInBrowser } from './pdf';
import { fetchDocText, readPdfOnServer, storeDocText } from './platform';
import { deleteLocalFile, list, patch, put, read, readLocalFile, remove, saveLocalFile } from './store';
import { newId } from './utils';

export async function addDocument(file: File, paper: boolean, onStep: (s: string, share?: number) => void): Promise<string> {
  if (file.size > 40_000_000) throw new Error('PDFs can be up to 40 MB.');
  const data = await file.arrayBuffer();
  if (!new TextDecoder('latin1').decode(data.slice(0, 1024)).includes('%PDF-')) throw new Error('This file could not be read as a PDF.');
  onStep('Reading the PDF…');
  const r = (await readPdfOnServer(file)) ?? (await extractInBrowser(data, (n, of) => onStep('Reading the PDF…', n / of)));
  const id = newId(), chars = r.pages.join('').length;
  await saveLocalFile(`${id}/pages`, r.pages);
  await saveLocalFile(`${id}/file`, new Blob([data], { type: 'application/pdf' }));
  const name = file.name.replace(/\.pdf$/i, '').replace(/_/g, ' ');
  // Many PDFs carry junk titles such as "Microsoft Word - ch1.docx".
  const title = r.title && r.title.length > 5 && !/microsoft|untitled|\.(docx?|tex|dvi|pptx?|indd|qxd)\b/i.test(r.title) ? r.title : name;
  put('doc', id, { title, pageCount: r.pages.length, outline: r.outline, paper, scanned: chars < r.pages.length * 60, uploaded: false, createdAt: Date.now() });
  earn('document');
  void uploadTexts();
  return id;
}
/** Text of every page: from this device, or from the account when the PDF was added elsewhere. */
export async function docPages(id: string): Promise<string[] | null> {
  const here = await readLocalFile<string[]>(`${id}/pages`);
  if (here) return here;
  const there = await fetchDocText(id);
  if (there) await saveLocalFile(`${id}/pages`, there);
  return there;
}
export const hasFile = async (id: string): Promise<boolean> => !!(await readLocalFile(`${id}/file`));

let uploading = false;
/** Send the text of documents the account does not have yet. */
export async function uploadTexts(): Promise<void> {
  if (uploading) return;
  uploading = true;
  try {
    for (const d of list('doc')) {
      if (d.uploaded) continue;
      const pages = await readLocalFile<string[]>(`${d.id}/pages`);
      if (pages && (await storeDocText(d.id, pages)) && read('doc', d.id)) patch('doc', d.id, { uploaded: true });
    }
  } catch { /* tried again at the next start */ } finally { uploading = false; }
}
export function deleteDocument(id: string): void {
  remove('doc', id);
  void deleteLocalFile(`${id}/pages`); void deleteLocalFile(`${id}/file`);
}

/** BibTeX entries from citation data. */
import type { Citation } from './types';

const SPECIAL: Record<string, string> = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '&': '\\&', '%': '\\%', '#': '\\#', _: '\\_', $: '\\$', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' };
const esc = (s: string) => s.replace(/[\\{}&%#_$~^]/g, (c) => SPECIAL[c]);
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9]/g, '');

export function citeKey(c: Citation, taken: Set<string> = new Set()): string {
  const family = plain((c.authors[0] ?? '').split(',')[0]) || 'paper', word = c.title.split(/\s+/).map(plain).find((w) => w.length > 3) ?? '';
  const base = `${family}${c.year}${word}`.toLowerCase();
  let k = base;
  for (let i = 0; taken.has(k); i++) k = base + String.fromCharCode(97 + (i % 26));
  taken.add(k);
  return k;
}
export function toBibtex(c: Citation, key = citeKey(c)): string {
  const where = { article: 'journal', inproceedings: 'booktitle', book: 'series', misc: 'howpublished' }[c.type];
  // Inner braces keep the capitals of the title.
  const f: [string, string][] = [['title', c.title && `{${esc(c.title)}}`], ['author', c.authors.map(esc).join(' and ')], ['year', c.year], [where, esc(c.venue)], ['volume', c.volume], ['number', c.number],
    ['pages', c.pages.replace(/(\d)\s*[-–—]+\s*(\d)/, '$1--$2')], ['publisher', esc(c.publisher)], ['doi', c.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')], ['eprint', c.arxiv.replace(/^arxiv:/i, '')], ['archivePrefix', c.arxiv && 'arXiv']];
  return `@${c.type}{${key},\n${f.filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
}
/** A readable reference line for the end of a review. */
export function reference(c: Citation | undefined, fallback: string): string {
  if (!c?.title) return fallback;
  const who = c.authors.length > 6 ? `${c.authors.slice(0, 6).join('; ')} et al.` : c.authors.join('; ');
  return [who, c.year && `(${c.year})`, `${c.title}.`, c.venue && `*${c.venue}*${c.volume && ` ${c.volume}`}${c.number && `(${c.number})`}${c.pages && `, ${c.pages}`}.`, c.doi && `doi:${c.doi}`, !c.doi && c.arxiv && `arXiv:${c.arxiv.replace(/^arxiv:/i, '')}`].filter(Boolean).join(' ');
}

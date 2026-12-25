/** Finding the right pages of a document: BM25 keyword ranking that works for any script. */
export interface Chunk { page: number; text: string }

const words = (s: string): string[] => (s.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map((w) => (/^[a-z]{5,}$/.test(w) ? w.replace(/(ations?|ing|ies|ed|es|s)$/, '') : w));

export function chunkPages(pages: string[], size = 1400): Chunk[] {
  const out: Chunk[] = [];
  pages.forEach((p, i) => {
    let cur = '';
    for (const para of p.split(/\n\s*\n|(?<=[.।?!])\s*\n/)) {
      if (cur && cur.length + para.length > size) { out.push({ page: i + 1, text: cur }); cur = ''; }
      cur += (cur ? '\n' : '') + para;
      while (cur.length > size * 1.5) { out.push({ page: i + 1, text: cur.slice(0, size) }); cur = cur.slice(size); }
    }
    if (cur.trim()) out.push({ page: i + 1, text: cur });
  });
  return out;
}

export function rank(chunks: Chunk[], query: string, k = 14): Chunk[] {
  const q = [...new Set(words(query))].filter((w) => w.length > 1);
  if (!q.length || !chunks.length) return [];
  const docs = chunks.map((c) => words(c.text)), avg = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const wanted = new Set(q), tf = docs.map((d) => { const m = new Map<string, number>(); for (const w of d) if (wanted.has(w)) m.set(w, (m.get(w) ?? 0) + 1); return m; });
  const df = new Map(q.map((w) => [w, tf.reduce((s, m) => s + +m.has(w), 0)]));
  return chunks.map((c, i) => {
    let score = 0;
    for (const w of q) { const f = tf[i].get(w); if (f) { const n = df.get(w)!; score += Math.log(1 + (chunks.length - n + 0.5) / (n + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * docs[i].length / avg)); } }
    return { c, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k).map((x) => x.c);
}

const LATIN = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
/** Pages named in a question, such as "page 12", "p. 3-5" or "পৃষ্ঠা ১২". */
export function namedPages(q: string, count: number): number[] {
  const out = new Set<number>();
  for (const m of LATIN(q).matchAll(/(?:\bpages?|\bpg?\.|পৃষ্ঠা(?:র|য়)?|পাতা|صفحة)\s*(\d+)(?:\s*[-–]\s*(\d+))?/gi)) for (let p = +m[1]; p <= Math.min(+(m[2] ?? m[1]), +m[1] + 9); p++) if (p >= 1 && p <= count) out.add(p);
  return [...out];
}

export const asMaterial = (chunks: Chunk[]): string => chunks.map((c) => `[p. ${c.page}]\n${c.text}`).join('\n\n');

/** The part of a document to show the AI: all of it when it is short, otherwise the best-matching pieces in reading order. */
export function excerpt(pages: string[], query: string, limit = 60_000): string {
  const whole = pages.map((text, i) => ({ page: i + 1, text })).filter((c) => c.text.trim());
  if (whole.reduce((s, c) => s + c.text.length + 12, 0) <= limit) return asMaterial(whole);
  const named = namedPages(query, pages.length).map((p) => ({ page: p, text: pages[p - 1] }));
  const picked: Chunk[] = [];
  let size = 0;
  for (const c of [...named, ...rank(chunkPages(pages), query, 24)]) {
    if (picked.some((p) => p.page === c.page && p.text.includes(c.text))) continue;
    if (size + c.text.length > Math.min(limit, 34_000)) break;
    picked.push(c); size += c.text.length;
  }
  if (!picked.length) return pageRange(pages, 1, pages.length, 12_000);
  return asMaterial(picked.sort((a, b) => a.page - b.page));
}

/** Pages from..to, cut at a length the AI can take. */
export function pageRange(pages: string[], from: number, to: number, limit = 120_000): string {
  let out = '';
  for (let p = Math.max(1, from); p <= Math.min(to, pages.length); p++) {
    const t = `[p. ${p}]\n${pages[p - 1].trim()}\n\n`;
    if (out.length + t.length > limit) return `${out}(The pages from ${p} on are left out because the text is too long.)`;
    out += t;
  }
  return out.trim();
}

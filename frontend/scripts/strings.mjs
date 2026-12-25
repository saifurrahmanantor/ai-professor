/** List the interface strings that a language file is missing: node scripts/strings.mjs */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const src = path.resolve(import.meta.dirname, '../src');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? (['test', 'i18n', 'app'].includes(f) ? [] : walk(p)) : f === 'curriculum.ts' ? [] : /\.tsx?$/.test(f) ? [p] : []; });
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/y;
const SKIP = new Set(['English', 'Bangla', 'Arabic', 'Hindi', 'Urdu', 'Spanish', 'French', 'German', 'Italian', 'Portuguese', 'Turkish', 'Indonesian', 'Chinese', 'Japanese', 'AI Professor', 'Google Calendar', 'Markdown', 'Español', 'Français', 'Deutsch', 'Italiano', 'Português', 'Türkçe', 'event', 'BibTeX']);
/** Not shown to anyone: requests to the AI, key names, technical words. */
const HIDDEN = /^(Help me with this problem\.|The problem is in|Check my work\.$|Write similar|Extract the|Explain this passage|Write a literature|Compare these|Exam: |Student|Enter|Escape|Content-Type|Bearer|AbortError|PasswordException|RenderingCancelled|BroadcastChannel|TEMPLATE|BEGIN|END|VERSION|PRODID|CALSCALE|ACTION|Family, Given|Anek|Noto|Augmented|Swap|Known topics|Existing notes|Pages? \d|Write study notes for|Bahasa)/;

export function strings() {
  const out = new Set();
  for (const f of walk(src)) {
    const s = readFileSync(f, 'utf8'), deep = /\/(math)\//.test(f);
    const spans = [];
    for (const m of s.matchAll(/(?<![\w.])t\(/g)) {
      let depth = 1, i = m.index + 2;
      while (depth && i < s.length) { if (s[i] === "'" || s[i] === '"') { LITERAL.lastIndex = i; const q = LITERAL.exec(s); if (q) { i += q[0].length; continue; } } if ('([{'.includes(s[i])) depth++; if (')]}'.includes(s[i])) depth--; i++; }
      spans.push([m.index, i]);
    }
    for (let i = 0; i < s.length; i++) {
      if (s.startsWith('//', i) && s[i - 1] !== ':') { i = s.indexOf('\n', i); if (i < 0) break; continue; }
      if (s.startsWith('/*', i)) { i = s.indexOf('*/', i) + 1; continue; }
      if (s[i] !== "'" && s[i] !== '"') continue;
      LITERAL.lastIndex = i;
      const q = LITERAL.exec(s);
      if (!q) continue;
      const at = i, text = (q[1] ?? q[2]).replace(/\\(.)/g, '$1'), before = s.slice(Math.max(0, at - 14), at);
      i += q[0].length - 1;
      const called = spans.some(([a, b]) => at > a && at < b) && !/[=!]==? ?$|\.type === ?$/.test(before);
      const shown = /^[A-Z{][^=;<>]*[a-z]/.test(text) && !/className=$/.test(before) && (!deep || /(name|label): $|P\('\w+', $/.test(s.slice(Math.max(0, at - 24), at)));
      if ((called && /^[a-z]{4,}( |$)/.test(text) && !/^(short|narrow|numeric|review|summary|exam|topic|weak|done|write|read)$/.test(text)) || (called && shown) || (shown && !/^(import|from) /.test(before.trim()))) if (!SKIP.has(text) && !HIDDEN.test(text) && !/^[A-Z][a-zA-Z]+$/.test(text) | called | /name: $|label: $|label$|: $|, $|\[$/.test(before)) out.add(text);
    }
  }
  return [...out].filter((x) => !SKIP.has(x) && !HIDDEN.test(x)).sort();
}
if (process.argv[1] === import.meta.filename) {
  const bn = readFileSync(path.join(src, 'lib/i18n/bn.ts'), 'utf8');
  for (const s of strings()) if (!bn.includes(`${JSON.stringify(s)}:`)) console.log(s);
}

/** Bundle the same screens into plain static files (dist-preview/), with a hash router and no server. */
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'dist-preview'), src = path.join(root, 'src'), mods = path.join(root, 'node_modules');
await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'fonts'), { recursive: true });

const swap = { platform: 'platform.ts', nav: 'nav.tsx', auth: 'auth.tsx' };
await build({
  entryPoints: { app: path.join(root, 'scripts/preview/main.tsx') }, outdir: out, bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', jsx: 'automatic',
  chunkNames: 'c-[hash]', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"', global: 'window' },
  plugins: [{ name: 'swap', setup(b) {
    b.onResolve({ filter: /^@\/|^\.\/(platform|nav|auth)$/ }, (a) => {
      const name = a.path.match(/^(?:@\/lib|\.)\/(platform|nav|auth)$/)?.[1];
      if (name && (a.path[0] === '@' || a.resolveDir === path.join(src, 'lib'))) return { path: path.join(root, 'scripts/preview', swap[name]) };
      return a.path[0] === '@' ? b.resolve(`./${a.path.slice(2)}`, { resolveDir: src, kind: a.kind }) : undefined;
    });
  } }],
});
await cp(path.join(mods, 'pdfjs-dist/build/pdf.worker.min.mjs'), path.join(out, 'pdf.worker.js'));

const css = path.join(src, 'app/globals.css');
const r = await postcss([tailwind({ optimize: true })]).process(await readFile(css, 'utf8'), { from: css, to: path.join(out, 'app.css') });
// Ship each used font file next to the stylesheet.
const dirs = ['katex/dist/fonts', '@fontsource-variable/anek-latin/files', '@fontsource-variable/anek-bangla/files'].map((d) => path.join(mods, d)), jobs = [];
const text = r.css.replace(/url\((['"]?)([^'")]+)\1\)\s*format\((['"]?)(woff2?-?\w*|truetype)\3\)/g, (_m, _q, u, _q2, f) => {
  const name = path.basename(u.split('?')[0]);
  if (!/woff2/.test(f) || /vietnamese|-extra-/.test(name)) return 'local("")';
  jobs.push((async () => { for (const d of dirs) try { await cp(path.join(d, name), path.join(out, 'fonts', name)); return; } catch { /* next folder */ } throw new Error(`font not found: ${name}`); })());
  return `url(fonts/${name}) format("woff2")`;
});
await Promise.all(jobs);
await writeFile(path.join(out, 'app.css'), text);
await writeFile(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>AI Professor</title>
<meta name="claude:search" content="A study app with an AI professor for university subjects. Ask questions, chat with PDFs, take graded quizzes, get homework hints, review flashcards, draw mind maps, explore interactive maths figures and plan study weeks, in English and Bangla. Glass cards over wine red and sky blue, in light and dark. Also known as an AI tutor or study companion.">
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content"><script>(d=>{let t;try{t=localStorage.getItem('aiprof:theme')}catch{}d.dataset.theme=t||d.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')})(document.documentElement)</script><link rel="stylesheet" href="app.css">
<style>#boot{position:fixed;inset:0;display:grid;place-items:center;font:18px system-ui}</style></head>
<body><div id="root"><p id="boot">AI Professor is loading…</p></div><script type="module" src="app.js"></script></body></html>
`);
console.log('dist-preview ready');

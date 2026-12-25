/**
 * Bundle the same screens into plain static files with a hash router.
 *   preview  dist-preview/, for a claude.ai page where Claude answers
 *   site     dist-site/, for GitHub Pages: guest use on one device, and the professor once NEXT_PUBLIC_API_URL names a backend
 */
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const kind = process.argv[2] === 'site' ? 'site' : 'preview', site = kind === 'site';
const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, `dist-${kind}`), src = path.join(root, 'src'), mods = path.join(root, 'node_modules');
await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'fonts'), { recursive: true });

const swap = { platform: `${kind}/platform.ts`, nav: 'preview/nav.tsx', auth: `${kind}/auth.tsx` };
await build({
  entryPoints: { app: path.join(root, `scripts/${kind}/main.tsx`) }, outdir: out, bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', jsx: 'automatic',
  chunkNames: 'c-[hash]', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_API_URL': JSON.stringify(process.env.NEXT_PUBLIC_API_URL ?? ''), global: 'window' },
  plugins: [{ name: 'swap', setup(b) {
    b.onResolve({ filter: /^@\/|^\.\/(platform|nav|auth)$/ }, (a) => {
      const name = a.path.match(/^(?:@\/lib|\.)\/(platform|nav|auth)$/)?.[1];
      if (name && (a.path[0] === '@' || a.resolveDir === path.join(src, 'lib'))) return { path: path.join(root, 'scripts', swap[name]) };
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
const about = 'A study app for university subjects: interactive maths figures, flashcards, notes, study plans and an AI professor, in English and Bangla.';
const head = site ? `<meta name="description" content="${about}"><meta property="og:title" content="AI Professor"><meta property="og:description" content="${about}"><meta name="theme-color" content="#a4133c"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="apple-icon.png">` : '';
if (site) {
  for (const f of ['sw.js', 'icon-192.png', 'icon-512.png', 'icon-maskable.png']) await copyFile(path.join(root, 'public', f), path.join(out, f));
  for (const f of ['icon.svg', 'apple-icon.png']) await copyFile(path.join(src, 'app', f), path.join(out, f));
  const icon = (f, s, purpose) => ({ src: f, sizes: `${s}x${s}`, type: 'image/png', ...(purpose ? { purpose } : {}) });
  await writeFile(path.join(out, 'manifest.webmanifest'), JSON.stringify({ name: 'AI Professor', short_name: 'Professor', description: about, start_url: './', id: './', display: 'standalone', background_color: '#f8eff1', theme_color: '#a4133c', categories: ['education'], icons: [icon('icon-192.png', 192), icon('icon-512.png', 512), icon('icon-maskable.png', 512, 'maskable')] }));
}
await writeFile(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>AI Professor</title>
<meta name="claude:search" content="A study app with an AI professor for university subjects. Ask questions, chat with PDFs, take graded quizzes, get homework hints, review flashcards, draw mind maps, explore interactive maths figures and plan study weeks, in English and Bangla. Glass cards over wine red and sky blue, in light and dark. Also known as an AI tutor or study companion.">
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content"><script>(d=>{let t;try{t=localStorage.getItem('aiprof:theme')}catch{}d.dataset.theme=t||d.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')})(document.documentElement)</script>${head}<link rel="stylesheet" href="app.css">
<style>#boot{position:fixed;inset:0;display:grid;place-items:center;font:18px system-ui}</style></head>
<body><div id="root"><p id="boot">AI Professor is loading…</p></div><script type="module" src="app.js"></script></body></html>
`);
console.log(`dist-${kind} ready`);

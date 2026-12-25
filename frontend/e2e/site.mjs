/** Tests the static site as GitHub Pages serves it, in a folder, or a live copy: node e2e/site.mjs [https://…/] */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = resolve(import.meta.dirname, '../dist-site'), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, r) => { const p = q.url.split('?')[0].replace(/^\/ai-professor\//, '/').replace(/\/$/, '/index.html'); try { if (!q.url.startsWith('/ai-professor/')) throw 0; const b = await readFile(join(dir, p)); r.writeHead(200, { 'Content-Type': TYPE[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(4700);
const base = process.argv[2] ?? 'http://localhost:4700/ai-professor/', browser = await chromium.launch(), PAGES = ['home', 'chat', 'voice', 'library', 'quiz', 'homework', 'visualize', 'research', 'flashcards', 'mindmaps', 'notes', 'planner', 'progress', 'groups', 'my-settings'];
// A tiny PDF, built here so the test needs no files.
const pdf = (() => { const o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>', '<</Length 50>>stream\nBT /F 18 Tf 30 200 Td (Limits and derivatives) Tj ET \nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']; let s = '%PDF-1.4\n'; const at = o.map((x, i) => { const n = s.length; s += `${i + 1} 0 obj${x}endobj\n`; return n; }), x = s.length; return Buffer.from(`${s}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, 'latin1'); })();

async function visit(name, options, bangla) {
  const c = await browser.newContext({ ...options, acceptDownloads: true, reducedMotion: 'reduce' }), p = await c.newPage(), errors = [];
  c.setDefaultTimeout(20_000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(base); await p.locator('main h1').first().waitFor();
  if (bangla) { await p.getByRole('button', { name: 'বাংলায় দেখুন' }).click(); await p.getByText('আজ কী বুঝতে চাও?').waitFor(); }
  for (const h of PAGES) { await p.evaluate((x) => { location.hash = x; }, h); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(150); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) throw new Error(`${h} is too wide`); if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, `site-${name}-${h}.png`) }); }
  if (!bangla) {
    const button = (n) => p.getByRole('button', { name: n, exact: true });
    await p.goto(`${base}#visualize`); await p.locator('.js-plotly-plot .main-svg').first().waitFor();
    await p.goto(`${base}#library`); await p.setInputFiles('input[accept*="pdf"]', { name: 'Notes.pdf', mimeType: 'application/pdf', buffer: pdf }); await p.waitForURL(/#library-/); await button('Select text').click(); await p.getByText('Limits and derivatives').first().waitFor();
    await p.goto(`${base}#flashcards`); await button('Write my own').click(); await button('Edit cards').click(); await p.getByLabel('Front', { exact: true }).fill('$1+1$?'); await p.getByLabel('Back of the card').fill('2'); await button('Add the card').click(); await button('Study').click(); await button('Show the answer').click();
    // A change that a closing page left unfinished is picked up next time.
    await p.evaluate(() => localStorage.setItem('ai-professor-pending/guest/note/left', JSON.stringify({ kind: 'note', id: 'left', data: { title: 'Left unfinished', body: 'x', createdAt: 1 }, updatedAt: Date.now() })));
    await p.goto(`${base}#notes`); await p.reload(); await p.getByText('Left unfinished').first().waitFor(); if (await p.evaluate(() => Object.keys(localStorage).some((k) => k.includes('pending')))) throw new Error('The note of an unfinished change stayed');
    // It must open again without a network, with the student's work still there.
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(800);
    await c.setOffline(true); await p.goto(`${base}#flashcards`); await p.reload(); await p.getByText('My cards').first().waitFor(); await c.setOffline(false);
  }
  const bad = errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
  if (bad.length) throw new Error(`Browser errors: ${[...new Set(bad)].slice(0, 4).join(' | ')}`);
  console.log(`ok    ${name}`); await c.close();
}
const runs = await Promise.allSettled([visit('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), visit('phone-bn', { viewport: { width: 390, height: 844 }, isMobile: true, colorScheme: 'dark' }, true), visit('desktop', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })]);
const failed = runs.filter((r) => r.status === 'rejected'); failed.forEach((f) => console.log(`FAIL  ${String(f.reason.message).split('\n').slice(0, 5).join('\n      ')}`));
await browser.close(); server.close(); process.exit(failed.length ? 1 : 0);

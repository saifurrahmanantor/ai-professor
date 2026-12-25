/** Tests dist-preview under the same restrictions as its host page, with a stand-in for the host's features. */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = resolve(import.meta.dirname, '../dist-preview'), shots = process.env.SHOTS, pdf = process.argv[2];
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const p = q.url === '/' ? '/index.html' : q.url.split('?')[0];
  try { const b = await readFile(join(dir, p)); r.writeHead(200, { 'Content-Type': TYPE[extname(p)] ?? 'application/octet-stream', 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self' blob:" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(4600);

const CHAT = 'The **slope** at a point.\n\n$$f\'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}$$\n\n```viz\n{"tool":"calculus","f":"x^2","a":1}\n```\n\nWhat is it at zero? [p. 2]';
const store = new Map(), prompts = [], files = [];
const host = {
  ask: (input, images) => { prompts.push({ input, images }); const first = input[0].content; return first.includes('Shape: ') ? (first.includes('"questions"') ? '{"title":"Check","questions":[{"type":"mcq","topic":"Limits","q":"$1+1$?","options":["2","3"],"answer":0,"explain":"Add."}]}' : '{"notes":[],"topics":[],"title":"Slopes","terms":[]}') : CHAT; },
  read: (k) => store.get(k) ?? null, write: (k, v) => { if (v === null) store.delete(k); else store.set(k, v); }, all: () => [...store], file: async (name, b64) => { files.push(name); if (shots) await writeFile(join(shots, name), Buffer.from(b64, 'base64')); },
};
const inject = () => {
  const snap = (k, v) => ({ id: k, exists: !!v, data: () => v ?? undefined });
  const query = (f) => ({ get: async () => ({ docs: (await window.hostAll()).filter(([, v]) => f(v)).map(([k, v]) => snap(k, v)) }) });
  const have = {
    sample: Object.assign(async (input, o = {}) => { const text = await window.hostAsk(input, (o.images ?? []).map((b) => b.size)); o.onText?.({ text: text.slice(0, 20), delta: '' }); await new Promise((r) => setTimeout(r, 60)); o.onText?.({ text, delta: '' }); return { text, truncated: false }; }, {}),
    tts: { speak: async () => {}, stop() {} }, user: { id: async () => 'viewer-1' },
    downloads: { save: async ({ filename, data }) => { const b = new Uint8Array(await data.arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); await window.hostFile(filename, btoa(s)); } },
    db: { collection: () => ({ doc: (k) => ({ get: async () => snap(k, await window.hostRead(k)), set: (v) => window.hostWrite(k, v), delete: () => window.hostWrite(k, null) }), where: (f, _o, v) => query((d) => d[f] > v), ...query(() => true) }) },
  };
  window.claude = { use: async (n) => have[n] ?? null };
  window.print = () => { throw new Error('print is blocked'); };
};
const browser = await chromium.launch(), errors = [];
const device = async (viewport, mobile) => {
  const c = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, baseURL: 'http://localhost:4600' });
  c.setDefaultTimeout(12_000);
  for (const [n, f] of Object.entries({ hostAsk: host.ask, hostRead: host.read, hostWrite: host.write, hostAll: host.all, hostFile: host.file })) await c.exposeFunction(n, f);
  await c.addInitScript(inject);
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return p;
};
let code = 0;
try {
  const p = await device({ width: 390, height: 844 }, true), button = (name) => p.getByRole('button', { name, exact: true }), sees = (t) => p.getByText(t).filter({ visible: true }).first().waitFor();
  await p.goto('/'); await sees('What would you like to understand today?');
  for (const h of ['chat', 'voice', 'library', 'quiz', 'homework', 'visualize', 'research', 'flashcards', 'mindmaps', 'notes', 'planner', 'progress', 'groups', 'my-settings']) { await p.evaluate((x) => { location.hash = x; }, h); await p.locator('main h1').first().waitFor(); await p.waitForTimeout(200); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) throw new Error(`${h} is too wide`); }
  await p.goto('/#chat'); await p.getByLabel('Your question').fill('What is a slope?'); await button('Send').click(); await button('Answer again').waitFor(); await p.locator('.js-plotly-plot .main-svg').first().waitFor();
  if (!/#chat-/.test(p.url())) throw new Error('no address for the conversation');
  if (!prompts[0].input[0].content.includes('Your task now')) throw new Error('instructions missing');
  await p.locator('article').getByRole('button', { name: 'More' }).click(); await p.getByRole('menuitem', { name: 'Save to notes' }).click();
  await p.goto('/#library'); await p.setInputFiles('input[accept*="pdf"]', pdf); await p.waitForURL(/#library-/); await p.waitForFunction(() => document.querySelector('canvas')?.width > 300); await button('Explain this page').click(); await sees('at a point');
  if (!prompts.at(-1).images[0]) throw new Error('the page picture was not sent');
  if (shots) await p.screenshot({ path: join(shots, 'preview-pdf.png') });
  await button('Quiz me on this').click(); await button('Write the quiz').click(); await sees('1 / 1');
  await p.goto('/#notes'); await p.locator('main a[href^="#notes-"]').first().click(); await button('Save as PDF').click(); await p.waitForTimeout(4000); if (!files.some((f) => f.endsWith('.pdf'))) throw new Error('no PDF was saved');
  const q = await device({ width: 1280, height: 800 }, false); await q.goto('/#chat'); await q.getByText('What is a slope?').first().waitFor().catch(async () => { await q.getByRole('link', { name: /Slopes/ }).first().waitFor(); });
  if (errors.length) throw new Error(`Browser errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
  console.log(`preview ok, ${store.size} items saved, files: ${files.join(', ')}`);
} catch (e) { code = 1; console.log(`FAIL ${String(e.message).split('\n').slice(0, 6).join('\n')}\n${errors.slice(0, 5).join('\n')}`); }
await browser.close(); server.close(); process.exit(code);

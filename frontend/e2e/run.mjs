/**
 * End-to-end tests against the production build, the real backend and a stand-in for OpenAI and Clerk.
 * Needs the backend's .venv with requirements-dev.txt and an empty PostgreSQL database:
 *   TEST_DATABASE_URL=postgresql://… npm run e2e
 * SHOTS=folder saves screenshots. KEEP=1 leaves the servers running and prints their addresses; pass them back in E2E_ENV to skip the builds.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const front = resolve(dirname(fileURLToPath(import.meta.url)), '..'), back = resolve(front, '../backend'), py = process.env.PYTHON ?? join(back, '.venv/bin/python');
const next = join(front, 'node_modules/next/dist/bin/next'), db = process.env.TEST_DATABASE_URL, children = [];
const start = (cmd, args, cwd, env = {}) => { const c = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] }); children.push(c); return c; };
const up = async (url) => { for (let i = 0; i < 150; i++) { try { if ((await fetch(url)).ok) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 200)); } throw new Error(`${url} did not start`); };
const build = (dir, env) => new Promise((ok, no) => { let log = ''; const c = spawn(process.execPath, [next, 'build'], { cwd: front, env: { ...process.env, NEXT_DIST_DIR: dir, NEXT_PUBLIC_API_URL: 'http://localhost:8000', ...env } }); children.push(c); c.stdout.on('data', (d) => (log += d)); c.stderr.on('data', (d) => (log += d)); c.on('exit', (code) => (code ? no(new Error(log)) : ok())); });

const pdf = join(tmpdir(), 'ai-professor-sample.pdf');
execFileSync(py, ['-c', `
import pymupdf, sys
d = pymupdf.open()
texts = ["Lecture 1. Limits\\nA limit describes the value a function approaches.\\nIt says nothing about the value at the point itself.", "Lecture 2. Derivatives\\nThe derivative of f at a is the slope of the tangent line.\\nIt is the limit of the difference quotient.", "Lecture 3. Integrals\\nThe integral of a rate of change gives the total change."]
for t in texts:
    p = d.new_page(); p.insert_text((72, 90), t, fontsize=15, lineheight=1.7)
d.set_toc([[1, "Limits", 1], [1, "Derivatives", 2], [1, "Integrals", 3]]); d.set_metadata({"title": "Calculus lectures"}); d.save(sys.argv[1])`, pdf]);

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { children.forEach((c) => c.kill()); process.exit(1); });
let env, code = 1;
try {
  if (process.env.E2E_ENV) env = JSON.parse(process.env.E2E_ENV);
  else {
    if (!db) throw new Error('Set TEST_DATABASE_URL to an empty PostgreSQL database.');
    execFileSync(py, ['-c', 'import asyncio, asyncpg, sys\nasync def go():\n    c = await asyncpg.connect(sys.argv[1])\n    await c.execute("drop schema public cascade; create schema public")\n    await c.execute(open(sys.argv[2]).read())\nasyncio.run(go())', db, resolve(front, '../supabase/migrations/0001_init.sql')]);
    start(py, ['-m', 'tests.stub', '9100'], back);
    await up('http://127.0.0.1:9100/.well-known/jwks.json');
    const token = async (who) => (await fetch(`http://127.0.0.1:9100/token/${who}`)).json(), [asha, badal] = await Promise.all([token('Asha'), token('Badal')]);
    start(py, ['-m', 'uvicorn', 'app.main:app', '--port', '8000', '--log-level', 'warning'], back, { OPENAI_API_KEY: 'test', OPENAI_BASE_URL: 'http://127.0.0.1:9100/v1', DATABASE_URL: db, CLERK_ISSUER: 'http://127.0.0.1:9100', ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:3001', AI_PER_MINUTE: '1000', AI_PER_DAY: '5000' });
    await Promise.all([build('.next-guest', {}), build('.next-user', { NEXT_PUBLIC_TEST_TOKEN: asha })]);
    start(process.execPath, [next, 'start', '-p', '3001'], front, { NEXT_DIST_DIR: '.next-guest' });
    start(process.execPath, [next, 'start', '-p', '3000'], front, { NEXT_DIST_DIR: '.next-user' });
    env = { guest: 'http://localhost:3001', user: 'http://localhost:3000', api: 'http://localhost:8000', badal };
    await Promise.all([up(env.guest), up(env.user), up(`${env.api}/health`)]);
  }
  if (process.env.KEEP) { console.log(JSON.stringify(env)); await new Promise(() => {}); }
  if (process.env.SHOTS) mkdirSync(process.env.SHOTS, { recursive: true });
  const { run } = await import('./tests.mjs');
  code = await run({ ...env, pdf, shots: process.env.SHOTS, only: process.argv[2] });
} catch (e) { console.error(e.message ?? e); } finally { children.forEach((c) => c.kill()); }
process.exit(code);

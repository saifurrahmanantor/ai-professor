import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, DESKTOP = { viewport: { width: 1440, height: 900 } };
const PAGES = ['', 'chat', 'voice', 'library', 'quiz', 'homework', 'visualize', 'research', 'flashcards', 'mindmaps', 'notes', 'planner', 'progress', 'groups', 'settings'];
const equal = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };

export async function run({ guest, user, api, badal, pdf, shots, only }) {
  const browser = await chromium.launch();
  /** Opens a fresh device. Any page error or console error fails the test. */
  const device = async (base, opts, theme = 'light') => {
    const ctx = await browser.newContext({ ...opts, baseURL: base, colorScheme: theme, acceptDownloads: true, reducedMotion: 'reduce' }), page = await ctx.newPage(), errors = [];
    ctx.setDefaultTimeout(12_000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const fits = async (where) => {
      const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, katex: document.querySelectorAll('.katex-error').length }));
      if (r.over > 1) throw new Error(`${where} is ${r.over}px wider than the screen`);
      if (r.katex) throw new Error(`${where} has ${r.katex} broken formulas`);
    };
    const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }); };
    const role = (r, name, exact = true) => page.getByRole(r, { name, exact });
    const press = (name) => role('button', name).click();
    const sees = (text) => page.getByText(text).filter({ visible: true }).first().waitFor();
    return { page, ctx, errors, fits, shot, role, press, sees, done: async () => { await ctx.close(); if (errors.length) throw new Error(`Browser errors: ${[...new Set(errors)].slice(0, 4).join(' | ')}`); } };
  };
  const addPdf = async (d, at = '/library') => { await d.page.goto(at); await d.page.setInputFiles('input[accept*="pdf"]', pdf); };

  const tests = {
    ...Object.fromEntries([['phone', PHONE, 'light', 'en'], ['phone', PHONE, 'dark', 'bn'], ['desktop', DESKTOP, 'dark', 'en'], ['desktop', DESKTOP, 'light', 'bn']].map(([size, o, theme, lang]) => [`every page, ${size} ${theme} ${lang}`, async () => {
      const d = await device(guest, o, theme);
      if (lang === 'bn') { await d.page.goto('/'); await d.press('বাংলায় দেখুন'); await d.sees('আজ কী বুঝতে চাও?'); }
      for (const p of PAGES) {
        await d.page.goto(`/${p}`); await d.page.locator('main h1').first().waitFor(); await d.page.waitForTimeout(250);
        if (p === 'visualize') await d.page.locator('.js-plotly-plot .main-svg').first().waitFor();
        await d.fits(`/${p}`); await d.shot(`${size}-${theme}-${lang}-${p || 'home'}`);
        if (lang === 'bn') { const left = await d.page.evaluate(() => [...document.querySelectorAll('main button, main h1, main h2, main p, main label > span')].filter((e) => !e.closest('.katex, .js-plotly-plot, select') && !e.children.length).map((e) => e.textContent.trim()).filter((s) => /^[A-Z][a-z]+ [a-z]/.test(s))); equal(left, [], `English text on /${p}`); }
      }
      await d.done();
    }])),
    'conversation with a figure, notes, editing and history': async () => {
      const d = await device(guest, PHONE), { page } = d;
      await page.goto('/chat');
      await page.getByLabel('Your question').fill('What is a derivative?'); await d.press('Send');
      await d.sees('Think of a speedometer'); await page.locator('.js-plotly-plot .main-svg').first().waitFor(); await page.locator('.katex-display').first().waitFor();
      await d.role('button', 'Answer again').waitFor(); await d.fits('chat'); await d.shot('flow-chat');
      if (!/\/chat\/.+/.test(page.url())) throw new Error('The address does not name the conversation');
      await page.locator('article').getByRole('button', { name: 'More' }).click(); await d.role('menuitem', 'Save to notes').click(); await d.sees('Saved to notes');
      await page.reload(); await d.sees('What is a derivative?');
      await d.press('Edit'); await page.getByLabel('Your question').fill('What is an integral?'); await d.press('Send');
      await d.role('button', 'Answer again').waitFor(); await d.sees('What is an integral?');
      equal(await page.locator('.bg-primary', { hasText: 'What is a derivative?' }).count(), 0, 'old question');
      await page.goto('/notes'); await page.locator('main a[href^="/notes/"]').first().click(); await d.sees('Think of a speedometer');
      await d.done();
    },
    'PDF: read, chat with page links, summary, formulas, quiz from it': async () => {
      const d = await device(guest, PHONE), { page } = d;
      await addPdf(d); await page.waitForURL(/library\/.+/); await d.sees('Calculus lectures');
      await page.waitForFunction(() => { const c = document.querySelector('canvas'); return c && c.width > 300 && c.getContext('2d').getImageData(0, 0, c.width, c.height / 3 | 0).data.some((v) => v < 60); });
      await d.fits('PDF'); await d.shot('flow-pdf');
      await d.press('Explain this page'); await d.sees('Think of a speedometer');
      await d.press('Select text'); await d.sees('A limit describes the value');
      await d.role('tab', 'Chat').click(); await page.getByLabel('Your question').fill('What is the derivative?'); await d.press('Send'); await d.role('button', 'Answer again').waitFor();
      await page.getByRole('button', { name: 'p. 2' }).first().click(); equal(await page.locator('main input[type=number]').first().inputValue(), '2', 'page after citation');
      await d.role('tab', 'Summary').click(); await d.press('Write it'); await d.press('Save to notes');
      await d.role('tab', 'Formulas').click(); await d.press('Find formulas'); await d.sees('The slope as a limit');
      await d.press('Quiz me on this'); await d.press('Write the quiz'); await page.waitForURL(/quiz\/(?!new)/); await d.done();
    },
    'quiz: answer, grade, weak topics': async () => {
      const d = await device(guest, PHONE), { page } = d;
      await page.goto('/quiz'); await page.getByPlaceholder(/eigenvalues/).fill('Calculus'); await d.press('True or false'); await d.press('Write the quiz'); await d.sees('1 / 4');
      await page.getByRole('radio').filter({ has: page.locator('.katex') }).nth(0).waitFor();
      const right = await page.getByRole('radio').evaluateAll((l) => l.findIndex((e) => e.querySelector('annotation')?.textContent === '3\\cos(3x)'));
      await page.getByRole('radio').nth(right).click(); await d.shot('flow-quiz'); await d.press('Next');
      await d.role('radio', 'True').click(); await d.press('Next');
      await page.getByLabel('Your answer').fill('1/3'); await d.press('Next');
      await page.getByLabel('Your answer').fill('What f comes near'); await d.press('Finish');
      await d.sees('Look again at: Continuity'); await d.sees('68%'); await d.fits('results'); await d.shot('flow-results');
      await page.goto('/progress'); await d.sees('Continuity'); await d.role('button', 'Calculus check: 68%').waitFor(); await d.fits('progress'); await d.shot('flow-progress'); await d.done();
    },
    'homework: hints, steps, answer, similar': async () => {
      const d = await device(guest, PHONE), { page } = d;
      await page.goto('/homework'); await page.getByLabel('Your problem').fill('Integrate x e^x'); await d.press('Help me solve it'); await d.sees('Which product rule');
      equal(await page.getByText('Choose the parts').count(), 0, 'solution hidden at first');
      await d.press('Another hint'); await d.press('Show the first step'); await d.sees('Choose the parts'); await d.press('Next step'); await d.press('Show the answer');
      await page.getByLabel('Your attempt').fill('u = x'); await d.press('Check my work'); await d.sees('Think of a speedometer');
      await d.press('Similar problems'); await page.locator('annotation', { hasText: 'x\\cos x' }).first().waitFor({ state: 'attached' }); await d.press('With some help'); await d.fits('homework'); await d.shot('flow-homework');
      await d.press('Discuss it with the professor'); await page.waitForURL(/chat\/.+/); await d.done();
    },
    'every figure draws and reacts': async () => {
      const d = await device(guest, DESKTOP), { page } = d;
      await page.goto('/visualize');
      const names = ['Calculus graphs', 'Matrix transformation', 'Fourier series', 'Probability distributions', '3D surfaces', 'Differential equations', 'Vector fields'];
      for (const [i, n] of names.entries()) {
        await page.getByText(n, { exact: true }).first().click(); await page.waitForTimeout(600);
        const plot = page.locator('.js-plotly-plot').first(); await plot.waitFor();
        await page.waitForFunction(() => { const p = document.querySelector('.js-plotly-plot'); return p?.data?.length > 0; });
        const before = await plot.evaluate((e) => JSON.stringify(e.data).length + JSON.stringify(e.data).slice(-4000));
        const slider = page.locator('main input[type=range]').first();
        if (await slider.count()) { await slider.focus(); for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); const after = await plot.evaluate((e) => JSON.stringify(e.data).length + JSON.stringify(e.data).slice(-4000)); if (before === after) throw new Error(`${n} did not react to its slider`); }
        await d.fits(n); await d.shot(`figure-${i + 1}`);
      }
      await d.done();
    },
    'cards, mind map, planner': async () => {
      const d = await device(guest, PHONE), { page } = d;
      await page.goto('/flashcards'); await page.getByPlaceholder(/eigenvalues/).fill('Derivatives'); await d.press('Write the cards'); await d.sees('2 cards left today');
      await d.press('Show the answer'); await d.shot('flow-cards'); await page.getByRole('button', { name: /^Good/ }).click(); await d.sees('1 card left today'); await d.press('Show the answer'); await page.getByRole('button', { name: /^Easy/ }).click(); await d.sees('Done for today');
      await page.goto('/mindmaps'); await page.getByPlaceholder(/eigenvalues/).fill('Derivatives'); await d.press('Draw the map'); await d.role('button', 'Rules').click(); await d.press('Fold'); equal(await page.getByRole('button', { name: 'Chain rule' }).count(), 0, 'folded');
      await d.fits('map'); await d.shot('flow-map'); const [png] = await Promise.all([page.waitForEvent('download'), d.press('Save as picture')]); equal(png.suggestedFilename(), 'Derivative.png', 'picture name');
      await page.goto('/planner'); await d.press('Make a study plan'); await page.getByPlaceholder(/real analysis/).fill('Calculus exam'); await d.press('Suggest topics'); await page.waitForFunction(() => document.querySelectorAll('[role=dialog] ul li').length === 2); await d.shot('flow-plan'); await d.press('Add to my planner'); await d.sees(/sessions added/); await d.fits('planner');
      const [ics] = await Promise.all([page.waitForEvent('download'), d.press('Add everything to my calendar')]); equal(ics.suggestedFilename(), 'ai-professor.ics', 'calendar'); await d.done();
    },
    'research: summary, citation, comparison': async () => {
      const d = await device(guest, DESKTOP), { page } = d;
      await addPdf(d, '/research'); if (!(await page.getByRole('dialog').isVisible())) await d.press('Calculus lectures');
      await d.press('Summarize the paper'); await d.sees('Think of a speedometer');
      await d.role('tab', 'Citation').click(); await d.press('Read it from the paper'); await d.sees('@article{rahman2020slopes'); await d.fits('paper'); await d.shot('flow-paper');
      await addPdf(d, '/research'); await page.waitForTimeout(1500); await page.goto('/research'); await page.waitForFunction(() => document.querySelectorAll('main [aria-pressed], main [role=checkbox], main input[type=checkbox]').length >= 2);
      for (const i of [0, 1]) await page.locator('main [aria-pressed], main [role=checkbox], main input[type=checkbox]').nth(i).click();
      await d.press('Compare'); await d.sees('Think of a speedometer'); await d.shot('flow-compare'); await d.done();
    },
    'signed in: two devices stay in step, groups work': async () => {
      const a = await device(user, PHONE), b = await device(user, DESKTOP);
      await a.page.goto('/notes'); await a.press('New note'); await a.page.waitForURL(/notes\/.+/); await a.page.locator('main input').first().fill('Shared from my phone'); await a.page.locator('main textarea').first().fill('$x^2$ is even'); await a.page.locator('main input').first().focus(); await a.page.waitForTimeout(4500);
      await b.page.goto('/notes'); await b.sees('Shared from my phone');
      await a.page.goto('/groups'); await a.page.getByLabel('Your name in groups').fill('Asha'); await a.page.getByLabel('Group name').fill('Calculus circle'); await a.press('Create'); await a.page.waitForURL(/groups\/.+/);
      const call = async (path, body) => (await fetch(api + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${badal}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json();
      const code = (await a.page.locator('main button.num').first().innerText()).trim();
      const g = await call('/api/groups/join', { code, member: 'Badal' }); equal(g.name, 'Calculus circle', 'joined group');
      await call(`/api/groups/${g.id}/messages`, { body: 'Hello from Badal' }); await a.sees('Hello from Badal');
      await a.page.getByLabel('Message', { exact: true }).fill('What is a derivative?'); await a.press('Ask professor'); await a.sees('Think of a speedometer'); await a.fits('group'); await a.shot('flow-group');
      await a.done(); await b.done();
    },
  };
  let failed = 0;
  const queue = Object.entries(tests).filter(([n]) => !only || n.includes(only));
  const worker = async () => { for (let t; (t = queue.shift());) { const at = Date.now(); try { await t[1](); console.log(`ok    ${t[0]} (${((Date.now() - at) / 1000).toFixed(0)} s)`); } catch (e) { failed++; console.log(`FAIL  ${t[0]}\n      ${String(e.message).split('\n').slice(0, 6).join('\n      ')}`); } } };
  await Promise.all([worker(), worker(), worker()]);
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  return failed ? 1 : 0;
}

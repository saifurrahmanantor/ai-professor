/** Checks on everything the AI returns as data, before the app uses it. */
import { z } from 'zod';
import type { MindNode, Question } from './types';

const text = z.string().trim();
const some = text.min(1);
const num = z.coerce.number().refine(Number.isFinite);
const loose = z.coerce.string().catch('');
const base = { topic: some.catch('General'), q: some, explain: text.catch('') };
const written = { ...base, answer: some, rubric: z.array(text).catch([]) };
const question = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mcq'), ...base, options: z.array(z.coerce.string()).min(2).max(6), answer: num }).refine((v) => Number.isInteger(v.answer) && v.answer >= 0 && v.answer < v.options.length),
  z.object({ type: z.literal('truefalse'), ...base, answer: z.boolean() }),
  z.object({ type: z.literal('numerical'), ...base, answer: num, tolerance: num.catch(0.01), unit: text.catch('') }),
  z.object({ type: z.literal('short'), ...written }), z.object({ type: z.literal('long'), ...written }),
]);
/** Keep the good entries of a list, and fail only when none is usable. */
const keep = <T extends z.ZodType>(one: T, max = 100) => z.array(z.unknown()).transform((a, ctx) => {
  const good = a.flatMap((x) => { const r = one.safeParse(x); return r.success ? [r.data as z.output<T>] : []; }).slice(0, max);
  if (!good.length) ctx.addIssue({ code: 'custom', message: 'empty' });
  return good;
});

const tidy = (n: { label: string; children?: unknown }, depth: number): MindNode => {
  const kids = Array.isArray(n.children) && depth < 4 ? n.children.flatMap((c) => { const r = z.object({ label: some, children: z.unknown().optional() }).safeParse(c); return r.success ? [tidy(r.data, depth + 1)] : []; }).slice(0, 10) : [];
  return kids.length ? { label: n.label.slice(0, 90), children: kids } : { label: n.label.slice(0, 90) };
};

export const S = {
  remember: z.object({ notes: z.array(text).catch([]), topics: z.array(z.object({ name: some, subject: text.catch(''), score: z.number().min(0).max(1).nullable().catch(null) })).catch([]), title: text.catch('') }),
  search_terms: z.object({ terms: z.array(text) }),
  doc_formulas: z.object({ formulas: z.array(z.object({ name: text.catch(''), tex: some, meaning: text.catch(''), page: num.catch(0) })) }),
  quiz: z.object({ title: some.catch('Quiz'), questions: keep(question, 30) }).transform((v) => v as { title: string; questions: Question[] }),
  grade: z.object({ grades: keep(z.object({ id: num, score: num.transform((x) => Math.min(1, Math.max(0, x))), feedback: text.catch('') })) }),
  homework: z.object({ unclear: text.catch(''), problem: text.catch(''), topic: text.catch(''), hints: z.array(text).catch([]), steps: z.array(z.object({ title: text.catch(''), work: text.catch(''), why: text.catch('') })).catch([]), answer: z.coerce.string().catch(''), check: text.catch('') })
    .refine((v) => v.unclear || (v.steps.length && v.answer)),
  similar: z.object({ problems: keep(z.object({ q: some, hint: text.catch(''), answer: z.coerce.string() }), 8) }),
  flashcards: z.object({ title: some.catch('Cards'), cards: keep(z.object({ front: some, back: some }), 60) }),
  mindmap: z.object({ label: some, children: z.array(z.unknown()).min(1) }).transform((v) => tidy(v, 0)),
  syllabus: z.object({ title: text.catch(''), topics: keep(z.object({ name: some, minutes: num.transform((m) => Math.min(600, Math.max(15, Math.round(m)))).catch(60), activity: text.catch('') }), 40) }),
  citation: z.object({ type: z.enum(['article', 'inproceedings', 'book', 'misc']).catch('misc'), title: text.catch(''), authors: z.array(text).catch([]), year: loose, venue: loose, volume: loose, number: loose, pages: loose, publisher: loose, doi: loose, arxiv: loose }),
};
export type JsonTask = keyof typeof S;

const src = z.string().min(1).max(300);
export const vizSpec = z.discriminatedUnion('tool', [
  z.object({ tool: z.literal('calculus'), f: src, a: num.optional(), b: num.optional() }),
  z.object({ tool: z.literal('matrix'), m: z.array(z.array(num).length(2)).length(2) }),
  z.object({ tool: z.literal('fourier'), wave: z.enum(['square', 'sawtooth', 'triangle', 'custom']), terms: num.optional(), f: src.optional() }),
  z.object({ tool: z.literal('distribution'), name: z.string(), params: z.array(num).optional() }),
  z.object({ tool: z.literal('surface'), f: src }),
  z.object({ tool: z.literal('ode'), f: src, y0: z.array(num).max(8).optional() }),
  z.object({ tool: z.literal('field'), p: src, q: src }),
]);
export type VizSpec = z.infer<typeof vizSpec>;

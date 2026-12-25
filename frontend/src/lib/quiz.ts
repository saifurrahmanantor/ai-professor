/** Grading that needs no AI. */
import { tryCompile } from './math/expr';
import type { Question } from './types';

export type Written = Extract<Question, { type: 'short' | 'long' }>;
export const isWritten = (q: Question): q is Written => q.type === 'short' || q.type === 'long';

/** Read a number the way students write it: 1/2, 2π, 3.5e-4, 1,000, ৩.৫, 0.5 m. */
export function readNumber(s: string, unit = ''): number | null {
  let x = s.trim().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/−/g, '-').replace(/^[a-zA-Z]\s*=\s*/, '').replace(/\$/g, '');
  if (unit && x.toLowerCase().endsWith(unit.toLowerCase())) x = x.slice(0, -unit.length).trim();
  if (/^-?\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(x)) x = x.replace(/,/g, ''); else if (/^-?\d+,\d+$/.test(x)) x = x.replace(',', '.');
  if (x.endsWith('%') && unit === '%') x = x.slice(0, -1);
  if (!x) return null;
  const r = tryCompile(x, []);
  if (!r.ok) return null;
  try { const v = r.value.fn(); return Number.isFinite(v) ? v : null; } catch { return null; }
}
export function gradeLocally(q: Question, answer: string): number {
  if (q.type === 'mcq') return +(answer !== '' && +answer === q.answer);
  if (q.type === 'truefalse') return +(answer === String(q.answer));
  if (q.type !== 'numerical') return 0;
  const v = readNumber(answer, q.unit), tol = Math.min(Math.max(q.tolerance, 0.001), 0.2);
  return +(v !== null && Math.abs(v - q.answer) <= tol * Math.max(Math.abs(q.answer), q.answer === 0 ? 1 : 0) + 1e-9);
}
/** Models often put the right option in the same place, so mix the options here. */
export function shuffleOptions(q: Question, rand: () => number = Math.random): Question {
  if (q.type !== 'mcq') return q;
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
}

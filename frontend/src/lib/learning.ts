/** How the app judges knowledge, spaces reviews, counts progress and plans time. Pure functions, all tested. */
import { SUBJECTS, TOPICS, entry, topicId } from './curriculum';
import type { Activity, Card, Day, PlanEvent, Quiz, Topic } from './types';
import { addDays, clamp, dayKey, daysBetween, fromKey, weekStart } from './utils';

// ---- mastery ----
/** Add one piece of evidence. Old evidence slowly loses weight, so recent work counts more. */
export function learn(t: Topic | undefined, name: string, subject: string, score: number, weight = 1, now = Date.now()): Topic {
  const old = t ?? { name, subject, a: 0, b: 0, seenAt: now, done: false };
  return { ...old, subject: old.subject || subject, a: old.a * 0.93 + score * weight, b: old.b * 0.93 + (1 - score) * weight, seenAt: now };
}
/** Estimated knowledge from 0 to 1: a cautious average that fades without practice, slower the more was practised. */
export function strength(t: Topic, now = Date.now()): number {
  const seen = t.a + t.b, days = Math.max(0, now - t.seenAt) / 86_400_000;
  return ((t.a + 0.5) / (seen + 1)) * (0.6 + 0.4 * 2 ** (-days / (10 * (1 + seen))));
}
export const isWeak = (t: Topic, now?: number) => t.a + t.b >= 0.9 && strength(t, now) < 0.6;
export const isKnown = (t: Topic, now?: number) => t.done || (t.a + t.b >= 2.5 && strength(t, now) >= 0.75);

export interface Suggestion { id: string; name: string; subject: string; why: 'exam' | 'weak' | 'fading' | 'next' | 'start'; detail?: string }
/** What to study next: exam topics, then weak and fading ones, then topics whose foundations are ready. */
export function suggest(topics: (Topic & { id: string })[], events: PlanEvent[], today = dayKey(), now = Date.now(), field = ''): Suggestion[] {
  const out = new Map<string, Suggestion>(), mine = new Map(topics.map((t) => [t.id, t]));
  const add = (s: Suggestion) => { if (!out.has(s.id)) out.set(s.id, s); };
  for (const e of events.filter((x) => x.type === 'exam' && !x.done && x.date >= today && daysBetween(today, x.date) <= 21).sort((a, b) => a.date.localeCompare(b.date))) {
    if (!e.topic) continue;
    const id = topicId(e.topic), t = mine.get(id);
    if (!t || !isKnown(t, now)) add({ id, name: e.topic, subject: t?.subject ?? '', why: 'exam', detail: e.title });
  }
  for (const t of topics.filter((x) => isWeak(x, now)).sort((a, b) => strength(a, now) - strength(b, now))) add({ id: t.id, name: t.name, subject: t.subject, why: t.a / (t.a + t.b) < 0.6 ? 'weak' : 'fading' });
  const known = (id: string) => { const t = mine.get(id); return !!t && isKnown(t, now); };
  const active = new Set(topics.map((t) => entry(t.id)?.subject.id).filter(Boolean));
  for (const s of SUBJECTS) if (field.toLowerCase().includes(s.en.toLowerCase()) || field.includes(s.bn)) active.add(s.id);
  for (const t of TOPICS) {
    if (!active.has(t.subject.id) || mine.has(t.id)) continue;
    // A prerequisite from a subject the student has not opened here does not block them.
    if (t.needs.every((n) => known(n) || !active.has(entry(n)!.subject.id))) add({ id: t.id, name: t.en, subject: t.subject.en, why: 'next' });
  }
  if (!out.size) for (const id of ['c.calc.limits', 'c.lin.systems', 'c.prob.basics', 'c.real.reals']) { const t = entry(id)!; if (!mine.has(id)) add({ id, name: t.en, subject: t.subject.en, why: 'start' }); }
  return [...out.values()];
}

// ---- flashcards: SM-2 with a short relearning step ----
export type Rating = 0 | 1 | 2 | 3; // again, hard, good, easy
export function review(c: Card, r: Rating, today = dayKey()): Card {
  if (r === 0) return { ...c, due: today, interval: 0, reps: 0, lapses: c.lapses + +(c.reps > 0), ease: Math.max(1.3, c.ease - 0.2) };
  const ease = Math.max(1.3, c.ease + [0, -0.15, 0, 0.15][r]);
  const interval = c.reps === 0 ? [0, 1, 1, 4][r] : c.reps === 1 ? [0, 2, 4, 7][r] : Math.max(c.interval + 1, Math.round(c.interval * (r === 1 ? 1.2 : ease * (r === 3 ? 1.3 : 1))));
  return { ...c, ease, interval: Math.min(interval, 365), reps: c.reps + 1, due: addDays(today, Math.min(interval, 365)) };
}
export const newCard = (id: string, front: string, back: string, today = dayKey()): Card => ({ id, front, back, due: today, interval: 0, ease: 2.5, reps: 0, lapses: 0 });

// ---- progress ----
export const XP: Record<Activity, number> = { question: 5, quiz: 20, correct: 10, card: 2, homework: 15, note: 5, document: 10, figure: 3 };
/** One total per date. Each device keeps its own rows, so two devices never overwrite each other. */
export function byDate(days: Day[]): Map<string, Day> {
  const m = new Map<string, Day>();
  for (const d of days) {
    const o = m.get(d.date) ?? { date: d.date, seconds: 0, xp: 0, counts: {} }, counts = { ...o.counts };
    for (const [k, v] of Object.entries(d.counts)) counts[k as Activity] = (counts[k as Activity] ?? 0) + v;
    m.set(d.date, { date: d.date, seconds: o.seconds + d.seconds, xp: o.xp + d.xp, counts });
  }
  return m;
}
export function streak(days: Map<string, Day>, today = dayKey()): { now: number; best: number } {
  const on = (k: string) => (days.get(k)?.xp ?? 0) > 0;
  let now = 0;
  for (let k = on(today) ? today : addDays(today, -1); on(k); k = addDays(k, -1)) now++;
  let best = 0, run = 0, prev = '';
  for (const k of [...days.keys()].filter(on).sort()) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return { now, best };
}
/** Level n starts at 50·n·(n−1) XP: 0, 100, 300, 600, 1000 and so on. */
export function level(xp: number): { n: number; into: number; size: number } {
  const n = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 50)) / 2);
  return { n, into: xp - 50 * n * (n - 1), size: 100 * n };
}
export interface Totals { xp: number; seconds: number; counts: Partial<Record<Activity, number>>; best: number; known: number; perfect: number }
export function totals(days: Map<string, Day>, topics: Topic[], quizzes: Quiz[], today?: string): Totals {
  const t: Totals = { xp: 0, seconds: 0, counts: {}, best: streak(days, today).best, known: topics.filter((x) => isKnown(x)).length, perfect: quizzes.filter((q) => q.finishedAt && q.score === 1 && q.questions.length >= 5).length };
  for (const d of days.values()) { t.xp += d.xp; t.seconds += d.seconds; for (const [k, v] of Object.entries(d.counts)) t.counts[k as Activity] = (t.counts[k as Activity] ?? 0) + v; }
  return t;
}
export const BADGES: { id: string; name: string; how: string; at: number; value: (t: Totals) => number }[] = [
  { id: 'curious', name: 'Curious mind', how: 'Ask 10 questions', at: 10, value: (t) => t.counts.question ?? 0 },
  { id: 'socratic', name: 'Socratic', how: 'Ask 100 questions', at: 100, value: (t) => t.counts.question ?? 0 },
  { id: 'tested', name: 'Tested', how: 'Finish 5 quizzes', at: 5, value: (t) => t.counts.quiz ?? 0 },
  { id: 'perfect', name: 'Full marks', how: 'Score 100% on a quiz of 5 or more questions', at: 1, value: (t) => t.perfect },
  { id: 'week', name: 'Steady week', how: 'Study 7 days in a row', at: 7, value: (t) => t.best },
  { id: 'month', name: 'Steady month', how: 'Study 30 days in a row', at: 30, value: (t) => t.best },
  { id: 'hours', name: 'Ten hours', how: 'Study for 10 hours', at: 36_000, value: (t) => t.seconds },
  { id: 'memory', name: 'Long memory', how: 'Review 200 flashcards', at: 200, value: (t) => t.counts.card ?? 0 },
  { id: 'solver', name: 'Problem solver', how: 'Work through 10 homework problems', at: 10, value: (t) => t.counts.homework ?? 0 },
  { id: 'scholar', name: 'Scholar', how: 'Master 10 topics', at: 10, value: (t) => t.known },
];
export const weekDays = (today = dayKey()): string[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i));

// ---- study plan ----
export interface PlanInput { topics: { name: string; minutes: number; activity?: string }[]; from: string; until: string; weekdays: number[]; minutesPerDay: number; time: string; planId: string }
/**
 * Spread topics over the free days in the given order, in sessions of at most 50 minutes with a 10 minute
 * break, and keep about one day in six at the end for revision. If the work does not fit, every topic is
 * shortened by the same factor and the factor is returned.
 */
export function makePlan(p: PlanInput): { events: PlanEvent[]; factor: number } {
  const days: string[] = [];
  for (let k = p.from; k <= p.until && days.length < 370; k = addDays(k, 1)) if (p.weekdays.includes(fromKey(k).getDay())) days.push(k);
  if (!days.length || !p.topics.length) return { events: [], factor: 1 };
  const revise = days.length >= 5 ? Math.max(1, Math.round(days.length / 6)) : 0, work = days.slice(0, days.length - revise);
  const need = p.topics.reduce((s, t) => s + t.minutes, 0), have = work.length * p.minutesPerDay, factor = Math.min(1, have / need);
  const events: PlanEvent[] = [], [h, m] = p.time.split(':').map(Number);
  const place = (date: string, offset: number, e: Pick<PlanEvent, 'title' | 'topic' | 'note' | 'minutes'>) => {
    const at = clamp(h * 60 + m + offset, 0, 23 * 60 + 59);
    events.push({ ...e, type: 'study', date, time: `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`, planId: p.planId });
  };
  // Without time pressure, spread the topics evenly instead of crowding the first days.
  const perDay = Math.min(p.minutesPerDay, Math.max(25, Math.ceil((need * factor) / work.length / 5) * 5));
  let d = 0, used = 0, wall = 0;
  for (const t of p.topics) {
    let left = Math.max(10, Math.round((t.minutes * factor) / 5) * 5);
    while (left > 0 && d < work.length) {
      const room = perDay - used;
      if (room < 10) { d++; used = 0; wall = 0; continue; }
      const n = Math.min(left, 50, room);
      const last = events[events.length - 1];
      if (last && last.date === work[d] && last.topic === t.name && last.minutes + n <= 50) last.minutes += n;
      else { place(work[d], wall, { title: t.name, topic: t.name, note: t.activity, minutes: n }); }
      used += n; wall += n + 10; left -= n;
    }
  }
  const back = days.slice(days.length - revise);
  back.forEach((date, i) => { const names = p.topics.filter((_, j) => j % back.length === i % back.length).slice(0, 4).map((t) => t.name); place(date, 0, { title: `Revision: ${names.join(', ') || p.topics[0].name}`, topic: names[0], minutes: Math.min(p.minutesPerDay, 90) }); });
  return { events, factor };
}

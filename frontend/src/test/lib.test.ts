import { describe, expect, it } from 'vitest';
import { citeKey, toBibtex } from '@/lib/bibtex';
import { googleLink, toIcs } from '@/lib/calendar';
import { SUBJECTS, TOPICS, topicId } from '@/lib/curriculum';
import { bn } from '@/lib/i18n/bn';
import { parseModelJson } from '@/lib/json';
import { byDate, isKnown, isWeak, learn, level, makePlan, newCard, review, strength, streak, suggest } from '@/lib/learning';
import { prepare } from '@/lib/markdown';
import { layout, updateAt } from '@/lib/mindmap';
import { gradeLocally, readNumber, shuffleOptions } from '@/lib/quiz';
import { S, vizSpec } from '@/lib/schemas';
import { excerpt, namedPages, pageRange } from '@/lib/search';
import { speakable, speechParts } from '@/lib/speakable';
import type { PlanEvent, Topic } from '@/lib/types';
import { addDays, dayKey, weekStart } from '@/lib/utils';
// @ts-expect-error plain script
import { strings } from '../../scripts/strings.mjs';

const DAY = 86_400_000, NOW = new Date(2026, 11, 26, 10).getTime();

describe('model JSON', () => {
  it('keeps LaTeX written with one backslash', () => {
    const r = parseModelJson('Here: {"q":"$\\frac{1}{2} \\theta \\nabla f \\neq \\beta \\rho \\times$","n":"a\\nb"}') as { q: string; n: string };
    expect(r.q).toBe('$\\frac{1}{2} \\theta \\nabla f \\neq \\beta \\rho \\times$');
    expect(r.n).toBe('a\nb');
  });
  it('leaves correct escapes alone', () => {
    const v = { q: '$\\frac{a}{b}$ "x" \n next \t tab \\\\ বাংলা', u: 'é' };
    expect(parseModelJson('```json\n' + JSON.stringify(v) + '\n```')).toEqual(v);
    expect(parseModelJson('{"a":"\\u0995 \\underline{x}"}')).toEqual({ a: 'ক \\underline{x}' });
  });
  it('repairs raw line breaks and trailing commas', () => expect(parseModelJson('{"a":"x\ny","b":[1,2,],}')).toEqual({ a: 'x\ny', b: [1, 2] }));
});

describe('schemas', () => {
  it('drops broken questions and keeps the rest', () => {
    const r = S.quiz.parse({ title: 'T', questions: [{ type: 'mcq', topic: 'a', q: 'x', options: ['1', '2'], answer: 5, explain: '' }, { type: 'truefalse', topic: 'a', q: 'y', answer: true, explain: '' }, { type: 'numerical', q: 'z', answer: '2.5' }] });
    expect(r.questions.map((q) => q.type)).toEqual(['truefalse', 'numerical']);
    expect(S.quiz.safeParse({ title: 'T', questions: [] }).success).toBe(false);
  });
  it('checks figures', () => {
    expect(vizSpec.safeParse({ tool: 'matrix', m: [[1, 2], [3, 4]] }).success).toBe(true);
    expect(vizSpec.safeParse({ tool: 'matrix', m: [[1, 2]] }).success).toBe(false);
  });
  it('limits mind maps', () => expect(S.mindmap.parse({ label: 'a', children: [{ label: 'b', children: [{ label: '' }, { label: 'c' }] }] })).toEqual({ label: 'a', children: [{ label: 'b', children: [{ label: 'c' }] }] }));
});

describe('markdown', () => {
  it('puts display maths on its own lines', () => {
    expect(prepare('So $$x=1$$ holds.')).toBe('So\n\n$$\nx=1\n$$\nholds.');
    expect(prepare('\\[a\\] and \\(b\\)')).toBe('$$\na\n$$\nand $b$');
  });
  it('keeps list indents and table cells', () => {
    expect(prepare('1. Step $$x$$\n2. Next')).toBe('1. Step\n\n   $$\n   x\n   $$\n\n2. Next');
    expect(prepare('| $$x$$ | b |')).toBe('| $x$ | b |');
  });
  it('holds back unfinished maths and links pages', () => {
    expect(prepare('Now $$\\frac{1', false, true)).toBe('Now ');
    expect(prepare('See [p. 12] and [p. 3-5].', true)).toBe('See [p. 12](#page-12) and [p. 3-5](#page-3).');
  });
});

describe('grading', () => {
  it('reads numbers as students write them', () => {
    for (const [s, v] of [['1/2', 0.5], ['2π', 2 * Math.PI], ['1,000', 1000], ['3,5', 3.5], ['৩.৫', 3.5], ['x = -4', -4], ['2e-3', 0.002], ['sqrt(2)', Math.SQRT2], ['−7', -7]] as const) expect(readNumber(s), s).toBeCloseTo(v, 9);
    expect(readNumber('5 m', 'm')).toBe(5);
    expect(readNumber('abc')).toBeNull(); expect(readNumber('')).toBeNull();
  });
  it('uses the tolerance', () => {
    const q = { type: 'numerical', topic: '', q: '', explain: '', answer: 0.3333, tolerance: 0.01, unit: '' } as const;
    expect([gradeLocally(q, '1/3'), gradeLocally(q, '0.35'), gradeLocally({ ...q, answer: 0 }, '0'), gradeLocally({ ...q, answer: 0 }, '0.5')]).toEqual([1, 0, 1, 0]);
  });
  it('shuffles without losing the right option', () => {
    const q = { type: 'mcq', topic: '', q: '', explain: '', options: ['a', 'b', 'c', 'd'], answer: 2 } as const;
    for (let i = 0; i < 20; i++) { const s = shuffleOptions({ ...q, options: [...q.options] }); expect(s.type === 'mcq' && s.options[s.answer]).toBe('c'); }
  });
});

describe('learning', () => {
  const run = (scores: number[], at = NOW) => scores.reduce<Topic | undefined>((t, s) => learn(t, 'X', 'S', s, 1, at), undefined)!;
  it('finds weak and known topics', () => {
    expect(isWeak(run([0, 0.3]), NOW)).toBe(true);
    expect(isKnown(run([1, 1, 1, 1]), NOW)).toBe(true);
    expect(isKnown(run([1]), NOW)).toBe(false);
    expect(isWeak(run([0, 0, 1, 1, 1, 1, 1]), NOW)).toBe(false);
  });
  it('fades without practice', () => { const t = run([1, 1, 1]); expect(strength(t, NOW + 90 * DAY)).toBeLessThan(strength(t, NOW) - 0.15); });
  it('suggests exams, then weak topics, then what is ready', () => {
    const topics = [{ ...run([1, 1, 1, 1]), name: 'Limits', id: 'c.calc.limits' }, { ...run([0, 0]), name: 'Determinants', id: 'c.lin.det' }];
    const exam: PlanEvent = { title: 'Midterm', type: 'exam', date: '2026-12-30', time: '', minutes: 0, topic: 'Taylor series' };
    const s = suggest(topics, [exam], '2026-12-26', NOW);
    expect(s.slice(0, 2).map((x) => [x.id, x.why])).toEqual([['c.calc.taylor', 'exam'], ['c.lin.det', 'weak']]);
    expect(s.find((x) => x.id === 'c.calc.derivative')?.why).toBe('next');
    expect(s.some((x) => x.id === 'c.calc.chain')).toBe(false);
    expect(suggest([], [], '2026-12-26', NOW)[0].why).toBe('start');
  });
  it('spaces cards', () => {
    let c = newCard('a', 'f', 'b', '2026-12-26');
    const gaps = [2, 2, 2, 2].map(() => { c = review(c, 2, c.due); return c.interval; });
    expect(gaps).toEqual([1, 4, 10, 25]);
    expect(review(c, 0, '2027-02-04')).toMatchObject({ interval: 0, reps: 0, lapses: 1, due: '2027-02-04' });
  });
  it('counts streaks over two devices', () => {
    const d = byDate([['2026-12-24', 5], ['2026-12-25', 0], ['2026-12-25', 9], ['2026-12-20', 5]].map(([date, xp]) => ({ date: date as string, seconds: 60, xp: xp as number, counts: { card: 1 } })));
    expect(d.get('2026-12-25')).toMatchObject({ xp: 9, seconds: 120, counts: { card: 2 } });
    expect(streak(d, '2026-12-26')).toEqual({ now: 2, best: 2 });
    expect(streak(d, '2026-12-27').now).toBe(0);
  });
  it('levels up', () => expect([0, 99, 100, 299, 300].map((x) => level(x).n)).toEqual([1, 1, 2, 2, 3]));
});

describe('study plan', () => {
  const base = { from: '2026-12-26', until: '2027-01-08', weekdays: [0, 1, 2, 3, 4, 6], minutesPerDay: 90, time: '18:00', planId: 'p' };
  it('fits every topic in order and ends with revision', () => {
    const { events, factor } = makePlan({ ...base, topics: [{ name: 'A', minutes: 120 }, { name: 'B', minutes: 60 }] });
    expect(factor).toBe(1);
    const sum = (n: string) => events.filter((e) => e.title === n).reduce((s, e) => s + e.minutes, 0);
    expect([sum('A'), sum('B')]).toEqual([120, 60]);
    expect(events.every((e) => new Date(`${e.date}T12:00`).getDay() !== 5 && e.date <= base.until)).toBe(true);
    expect(events[events.length - 1].title).toMatch(/^Revision/);
    expect(events.findIndex((e) => e.title === 'B')).toBeGreaterThan(events.findIndex((e) => e.title === 'A'));
  });
  it('shrinks work that does not fit and never exceeds a day', () => {
    const { events, factor } = makePlan({ ...base, topics: Array.from({ length: 20 }, (_, i) => ({ name: `T${i}`, minutes: 120 })) });
    expect(factor).toBeLessThan(0.5);
    const day = new Map<string, number>();
    for (const e of events) day.set(e.date, (day.get(e.date) ?? 0) + e.minutes);
    expect(Math.max(...day.values())).toBeLessThanOrEqual(90);
    expect(new Set(events.filter((e) => !e.title.startsWith('Revision')).map((e) => e.title)).size).toBeGreaterThanOrEqual(19);
  });
  it('handles empty input', () => expect(makePlan({ ...base, weekdays: [], topics: [{ name: 'A', minutes: 60 }] }).events).toEqual([]));
});

describe('search', () => {
  const pages = Array.from({ length: 80 }, (_, i) => (i === 41 ? 'The Banach fixed point theorem says that a contraction has one fixed point.' : `Filler text about other matters number ${i}. `.repeat(40)));
  it('finds the right page of a long document', () => { const e = excerpt(pages, 'contractions and fixed points'); expect(e).toContain('[p. 42]'); expect(e.length).toBeLessThan(60_000); });
  it('understands named pages in three scripts', () => expect([namedPages('explain page 12', 80), namedPages('পৃষ্ঠা ১২ বুঝাও', 80), namedPages('p. 3-5', 80), namedPages('page 900', 80)]).toEqual([[12], [12], [3, 4, 5], []]));
  it('says where a cut was made', () => expect(pageRange(pages, 1, 80, 4000)).toMatch(/pages from \d+ on are left out/));
});

describe('speech', () => {
  it('reads maths in words', () => {
    expect(speakable('So $x^2 = \\frac{1}{2}$ [p. 3]', 'en-US')).toBe('So x squared equals 1 over 2');
    expect(speakable('**মান** $x^2 = 4$', 'bn-BD')).toBe('মান x স্কয়ার সমান 4');
    expect(speakable('A\n```viz\n{"tool":"x"}\n```\nB', 'en-US')).not.toContain('tool');
  });
  it('cuts long text at sentences', () => { const p = speechParts('One sentence here. '.repeat(40)); expect(Math.max(...p.map((x) => x.length))).toBeLessThanOrEqual(200); expect(p.join(' ').length).toBeGreaterThan(700); expect(speechParts('Pi is 3.14 here.')).toEqual(['Pi is 3.14 here.']); });
});

describe('files', () => {
  const e = { id: 'a', title: 'Exam, part 1; অধ্যায় ৩ '.repeat(4).trim(), type: 'study' as const, date: '2026-12-31', time: '23:30', minutes: 60 };
  it('writes valid calendars', () => {
    const ics = toIcs([e, { ...e, id: 'b', type: 'exam', time: '' }], new Date(0));
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics).toContain('DTSTART:20261231T233000\r\nDTEND:20270101T003000');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101');
    expect(ics.replace(/\r\n /g, '')).toContain('Exam\\, part 1\\; অধ্যায় ৩');
    expect(googleLink(e)).toContain('20261231T233000%2F20270101T003000');
  });
  it('writes BibTeX', () => {
    const c = { type: 'article' as const, title: 'Bayes & Beyond', authors: ['Müller, A.', 'Lee, B.'], year: '2020', venue: 'J. Tests', volume: '3', number: '', pages: '1-9', publisher: '', doi: 'https://doi.org/10.1/x_y', arxiv: '' };
    expect(toBibtex(c)).toBe('@article{muller2020bayes,\n  title = {{Bayes \\& Beyond}},\n  author = {Müller, A. and Lee, B.},\n  year = {2020},\n  journal = {J. Tests},\n  volume = {3},\n  pages = {1--9},\n  doi = {10.1/x_y}\n}');
    const taken = new Set<string>(); expect([citeKey(c, taken), citeKey(c, taken)]).toEqual(['muller2020bayes', 'muller2020bayesa']);
  });
});

describe('topics and maps', () => {
  it('has a sound topic map', () => { const ids = new Set(TOPICS.map((t) => t.id)); expect(ids.size).toBe(SUBJECTS.reduce((s, x) => s + x.topics.length, 0)); for (const t of TOPICS) for (const n of t.needs) expect(ids.has(n), `${t.id} needs ${n}`).toBe(true); });
  it('matches names across languages and spelling', () => { expect(topicId('the Chain Rule')).toBe('c.calc.chain'); expect(topicId('অন্তরজ')).toBe('c.calc.derivative'); expect(topicId('Limit')).toBe('c.calc.limits'); expect(topicId('Knot theory')).toBe(topicId('knot  theory')); });
  it('lays out maps without overlap', () => {
    const l = layout({ label: 'Root', children: [{ label: 'A very long label that must wrap over lines', children: [{ label: 'x' }, { label: 'y' }] }, { label: 'B' }] }, new Set());
    for (const a of l.nodes) for (const b of l.nodes) if (a !== b && a.x === b.x) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual((a.h + b.h) / 2);
    expect(updateAt({ label: 'r', children: [{ label: 'a' }] }, '0.0', () => null)).toEqual({ label: 'r' });
  });
});

describe('dates', () => { it('works in local time', () => { expect(weekStart('2026-12-27')).toBe('2026-12-21'); expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'); }); });

describe('Bangla', () => {
  it('covers every interface string', () => expect((strings() as string[]).filter((s) => !(s in bn))).toEqual([]));
  it('keeps every placeholder', () => { for (const [k, v] of Object.entries(bn)) expect((v.match(/\{\w+\}/g) ?? []).sort(), k).toEqual((k.match(/\{\w+\}/g) ?? []).sort()); });
});

/** A small map of university topics and what each one builds on. It powers "what to study next" without any AI. */
import type { UiLang } from './types';

export interface Subject { id: string; en: string; bn: string; topics: [id: string, en: string, bn: string, needs?: string][] }
export const SUBJECTS: Subject[] = [
  { id: 'calc', en: 'Calculus', bn: 'ক্যালকুলাস', topics: [
    ['limits', 'Limits', 'সীমা'], ['continuity', 'Continuity', 'অবিচ্ছিন্নতা', 'limits'], ['derivative', 'Derivatives', 'অন্তরজ', 'limits'], ['chain', 'Chain rule', 'চেইন রুল', 'derivative'],
    ['optim', 'Optimization', 'সর্বোচ্চ ও সর্বনিম্ন মান', 'chain'], ['integral', 'Definite integral', 'নির্দিষ্ট যোগজ', 'derivative'], ['parts', 'Integration techniques', 'যোগজীকরণের কৌশল', 'integral chain'], ['taylor', 'Taylor series', 'টেইলর ধারা', 'chain'], ['partial', 'Partial derivatives', 'আংশিক অন্তরজ', 'chain'], ['multiple', 'Multiple integrals', 'বহু যোগজ', 'parts partial'], ['vectorcalc', 'Vector calculus', 'ভেক্টর ক্যালকুলাস', 'multiple']] },
  { id: 'lin', en: 'Linear algebra', bn: 'রৈখিক বীজগণিত', topics: [
    ['systems', 'Linear systems', 'রৈখিক সমীকরণ জোট'], ['matrices', 'Matrix algebra', 'ম্যাট্রিক্স বীজগণিত', 'systems'], ['det', 'Determinants', 'নির্ণায়ক', 'matrices'], ['spaces', 'Vector spaces', 'ভেক্টর জগৎ', 'matrices'], ['basis', 'Basis and dimension', 'ভিত্তি ও মাত্রা', 'spaces'],
    ['maps', 'Linear transformations', 'রৈখিক রূপান্তর', 'basis'], ['eigen', 'Eigenvalues and eigenvectors', 'আইগেনভ্যালু ও আইগেনভেক্টর', 'det maps'], ['ortho', 'Orthogonality and projection', 'লম্বতা ও অভিক্ষেপ', 'basis'], ['svd', 'Singular value decomposition', 'সিঙ্গুলার ভ্যালু ডিকম্পোজিশন', 'eigen ortho']] },
  { id: 'ode', en: 'Differential equations', bn: 'অন্তরক সমীকরণ', topics: [
    ['first', 'First-order equations', 'প্রথম ক্রমের সমীকরণ', 'calc.parts'], ['second', 'Second-order linear equations', 'দ্বিতীয় ক্রমের রৈখিক সমীকরণ', 'first'], ['laplace', 'Laplace transform', 'লাপ্লাস রূপান্তর', 'second'], ['odesys', 'Systems and phase plane', 'সমীকরণ জোট ও দশা তল', 'second lin.eigen'], ['fourier', 'Fourier series', 'ফুরিয়ার ধারা', 'calc.parts'], ['pde', 'Heat and wave equations', 'তাপ ও তরঙ্গ সমীকরণ', 'fourier second calc.partial']] },
  { id: 'prob', en: 'Probability and statistics', bn: 'সম্ভাবনা ও পরিসংখ্যান', topics: [
    ['basics', 'Probability basics', 'সম্ভাবনার মূল ধারণা'], ['cond', 'Conditional probability and Bayes', 'শর্তাধীন সম্ভাবনা ও বেইজ', 'basics'], ['rv', 'Random variables', 'দৈব চলক', 'cond'], ['dist', 'Common distributions', 'পরিচিত নিবেশন', 'rv calc.integral'], ['expect', 'Expectation and variance', 'প্রত্যাশিত মান ও ভেদাঙ্ক', 'rv'], ['clt', 'Central limit theorem', 'কেন্দ্রীয় সীমা উপপাদ্য', 'dist expect'], ['estimate', 'Estimation and confidence intervals', 'প্রাক্কলন ও আস্থা ব্যবধি', 'clt'], ['tests', 'Hypothesis testing', 'অনুকল্প যাচাই', 'estimate'], ['regress', 'Linear regression', 'রৈখিক নির্ভরণ', 'estimate lin.ortho'], ['bayes', 'Bayesian inference', 'বেইজীয় অনুমান', 'dist']] },
  { id: 'real', en: 'Real analysis', bn: 'বাস্তব বিশ্লেষণ', topics: [
    ['reals', 'Real numbers and supremum', 'বাস্তব সংখ্যা ও সুপ্রিমাম'], ['seq', 'Sequences', 'অনুক্রম', 'reals'], ['series', 'Infinite series', 'অসীম ধারা', 'seq'], ['epsilon', 'Epsilon-delta continuity', 'এপসাইলন-ডেল্টা অবিচ্ছিন্নতা', 'seq'], ['mvt', 'Mean value theorem', 'গড় মান উপপাদ্য', 'epsilon'], ['riemann', 'Riemann integral', 'রিমান যোগজ', 'epsilon'], ['uniform', 'Uniform convergence', 'সুষম অভিসৃতি', 'series epsilon'], ['metric', 'Metric spaces', 'মেট্রিক জগৎ', 'epsilon']] },
  { id: 'num', en: 'Numerical methods', bn: 'সংখ্যাত্মক পদ্ধতি', topics: [
    ['error', 'Floating point and error', 'ত্রুটি বিশ্লেষণ'], ['roots', 'Root finding', 'মূল নির্ণয়', 'error calc.derivative'], ['interp', 'Interpolation', 'ইন্টারপোলেশন', 'error'], ['quad', 'Numerical integration', 'সংখ্যাত্মক যোগজীকরণ', 'interp calc.integral'], ['linsolve', 'Solving linear systems', 'রৈখিক জোট সমাধান', 'error lin.matrices'], ['rk', 'Runge-Kutta methods', 'রুঙ্গে-কুটা পদ্ধতি', 'quad ode.first'], ['fdm', 'Finite differences', 'সসীম অন্তর পদ্ধতি', 'linsolve ode.pde']] },
  { id: 'ml', en: 'Machine learning', bn: 'মেশিন লার্নিং', topics: [
    ['setup', 'Supervised learning', 'তত্ত্বাবধানে শিখন', 'prob.expect'], ['gd', 'Gradient descent', 'গ্রেডিয়েন্ট ডিসেন্ট', 'setup calc.partial'], ['logreg', 'Logistic regression', 'লজিস্টিক রিগ্রেশন', 'gd'], ['bias', 'Overfitting and regularization', 'ওভারফিটিং ও রেগুলারাইজেশন', 'setup'], ['nn', 'Neural networks', 'নিউরাল নেটওয়ার্ক', 'logreg'], ['backprop', 'Backpropagation', 'ব্যাকপ্রোপাগেশন', 'nn calc.chain'], ['uncert', 'Uncertainty estimation', 'অনিশ্চয়তা প্রাক্কলন', 'backprop prob.bayes'], ['pinn', 'Physics-informed neural networks', 'ফিজিক্স-ইনফর্মড নিউরাল নেটওয়ার্ক', 'backprop ode.pde']] },
  { id: 'phys', en: 'Physics', bn: 'পদার্থবিজ্ঞান', topics: [
    ['kin', 'Kinematics', 'গতিবিদ্যা'], ['newton', "Newton's laws", 'নিউটনের সূত্র', 'kin'], ['energy', 'Work and energy', 'কাজ ও শক্তি', 'newton'], ['osc', 'Oscillations', 'স্পন্দন', 'energy'], ['thermo', 'Laws of thermodynamics', 'তাপগতিবিদ্যার সূত্র', 'energy'], ['em', 'Electric and magnetic fields', 'তড়িৎ ও চৌম্বক ক্ষেত্র', 'energy'], ['quantum', 'Quantum mechanics basics', 'কোয়ান্টাম বলবিদ্যার ভিত্তি', 'osc lin.eigen']] },
];

export interface Entry { id: string; en: string; bn: string; subject: Subject; needs: string[] }
export const TOPICS: Entry[] = SUBJECTS.flatMap((subject) => subject.topics.map(([id, en, bn, needs]) => ({ id: `c.${subject.id}.${id}`, en, bn, subject, needs: (needs ?? '').split(' ').filter(Boolean).map((n) => (n.includes('.') ? `c.${n}` : `c.${subject.id}.${n}`)) })));
const byId = new Map(TOPICS.map((t) => [t.id, t]));
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const single = (s: string) => norm(s).replace(/^the /, '').replace(/([a-z]{3,})s\b/g, '$1');
const byName = new Map(TOPICS.flatMap((t) => [[single(t.en), t], [single(t.bn), t]] as const));
export const entry = (id: string) => byId.get(id);

/** 53-bit string hash (cyrb53), used as a stable id for topics outside the map. */
function hash(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of s) { const c = ch.codePointAt(0)!; a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** The same topic gets the same id whatever its capitals, plural or language. */
export const topicId = (name: string): string => byName.get(single(name))?.id ?? `t.${hash(single(name))}`;
export const topicName = (id: string, stored: string, lang: UiLang): string => byId.get(id)?.[lang] ?? stored;

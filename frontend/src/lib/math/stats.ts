/** Distributions, descriptive statistics and regression. */
import { erf, lnGamma } from './expr';
import { inverse, matmul, matvec, transpose, type Mat } from './linalg';

/** Deterministic PRNG (mulberry32), so a shared link reproduces the same sample. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

function bisect(cdf: (x: number) => number, p: number, lo: number, hi: number): number {
  for (let i = 0; i < 200 && hi - lo > 1e-13 * Math.max(1, Math.abs(lo)); i++) { const m = (lo + hi) / 2; if (cdf(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
export const normInv = (p: number) => (p <= 0 ? -Infinity : p >= 1 ? Infinity : bisect(normCdf, p, -40, 40));

/** Regularised incomplete beta I_x(a, b), Lentz continued fraction. */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - betaInc(1 - x, b, a);
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) / a;
  const tiny = 1e-300;
  let c = 1, d = 1 / Math.max(tiny, 1 - ((a + b) * x) / (a + 1)), h = d;
  for (let m = 1; m < 400; m++) {
    for (const num of [(m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)), (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 + num * d; if (Math.abs(d) < tiny) d = tiny; d = 1 / d;
      c = 1 + num / c; if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
    }
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return front * h;
}

/** Regularised lower incomplete gamma P(a, x). */
export function gammaInc(a: number, x: number): number {
  if (x <= 0) return 0;
  const pre = Math.exp(-x + a * Math.log(x) - lnGamma(a));
  if (x < a + 1) {
    let s = 1 / a, t = s;
    for (let n = 1; n < 1000; n++) { t *= x / (a + n); s += t; if (t < s * 1e-16) break; }
    return s * pre;
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a); b += 2;
    d = 1 / (an * d + b); c = b + an / c; h *= d * c;
    if (Math.abs(d * c - 1) < 1e-16) break;
  }
  return 1 - pre * h;
}

export const tCdf = (t: number, df: number) => { const p = 0.5 * betaInc(df / (df + t * t), df / 2, 0.5); return t > 0 ? 1 - p : p; };
export const tInv = (p: number, df: number) => bisect((t) => tCdf(t, df), p, -1e4, 1e4);

export interface Param { key: string; label: string; tex: string; min: number; max: number; step: number; value: number }
export interface Distribution {
  name: string; discrete: boolean; params: Param[]; formula: string;
  pdf(x: number, p: number[]): number; cdf(x: number, p: number[]): number;
  mean(p: number[]): number; variance(p: number[]): number; support(p: number[]): [number, number]; about: string;
}
const P = (key: string, label: string, tex: string, min: number, max: number, step: number, value: number): Param => ({ key, label, tex, min, max, step, value });
const lnC = (n: number, k: number) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1);

export const DISTRIBUTIONS: Record<string, Distribution> = {
  normal: {
    name: 'Normal', discrete: false, params: [P('mu', 'Mean', '\\mu', -5, 5, 0.1, 0), P('sigma', 'Standard deviation', '\\sigma', 0.2, 5, 0.1, 1)],
    formula: 'f(x)=\\frac{1}{\\sigma\\sqrt{2\\pi}}\\,e^{-\\frac{(x-\\mu)^2}{2\\sigma^2}}',
    pdf: (x, [m, s]) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI)), cdf: (x, [m, s]) => normCdf((x - m) / s),
    mean: ([m]) => m, variance: ([, s]) => s * s, support: ([m, s]) => [m - 4.5 * s, m + 4.5 * s],
    about: 'Sums of many small independent effects tend to this bell shape. About 68% of the probability lies within one standard deviation of the mean, and 95% within 1.96.',
  },
  binomial: {
    name: 'Binomial', discrete: true, params: [P('n', 'Trials', 'n', 1, 100, 1, 20), P('p', 'Success probability', 'p', 0, 1, 0.01, 0.4)],
    formula: 'P(X=k)=\\binom{n}{k}p^k(1-p)^{n-k}',
    pdf: (k, [n, p]) => (k < 0 || k > n || !Number.isInteger(k) ? 0 : p === 0 ? +(k === 0) : p === 1 ? +(k === n) : Math.exp(lnC(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p))),
    cdf: (x, [n, p]) => { const k = Math.floor(x); return k < 0 ? 0 : k >= n ? 1 : betaInc(1 - p, n - k, k + 1); },
    mean: ([n, p]) => n * p, variance: ([n, p]) => n * p * (1 - p), support: ([n]) => [0, n],
    about: 'Counts the successes in n independent trials that share the same success probability p.',
  },
  poisson: {
    name: 'Poisson', discrete: true, params: [P('lambda', 'Rate', '\\lambda', 0.1, 40, 0.1, 4)],
    formula: 'P(X=k)=\\frac{\\lambda^k e^{-\\lambda}}{k!}',
    pdf: (k, [l]) => (k < 0 || !Number.isInteger(k) ? 0 : Math.exp(k * Math.log(l) - l - lnGamma(k + 1))),
    cdf: (x, [l]) => (x < 0 ? 0 : 1 - gammaInc(Math.floor(x) + 1, l)),
    mean: ([l]) => l, variance: ([l]) => l, support: ([l]) => [0, Math.ceil(l + 5 * Math.sqrt(l) + 3)],
    about: 'Counts rare independent events in a fixed interval. Its mean and variance are equal, and it is the limit of the binomial when n grows and np stays fixed.',
  },
  exponential: {
    name: 'Exponential', discrete: false, params: [P('lambda', 'Rate', '\\lambda', 0.1, 5, 0.1, 1)],
    formula: 'f(x)=\\lambda e^{-\\lambda x},\\quad x\\ge 0',
    pdf: (x, [l]) => (x < 0 ? 0 : l * Math.exp(-l * x)), cdf: (x, [l]) => (x < 0 ? 0 : 1 - Math.exp(-l * x)),
    mean: ([l]) => 1 / l, variance: ([l]) => 1 / (l * l), support: ([l]) => [0, 7 / l],
    about: 'The waiting time between Poisson events. It has no memory: having waited already does not change how much longer you should expect to wait.',
  },
  uniform: {
    name: 'Uniform', discrete: false, params: [P('a', 'Lower end', 'a', -5, 4, 0.1, 0), P('w', 'Width', 'w', 0.1, 10, 0.1, 2)],
    formula: 'f(x)=\\frac{1}{w},\\quad a\\le x\\le a+w',
    pdf: (x, [a, w]) => (x < a || x > a + w ? 0 : 1 / w), cdf: (x, [a, w]) => Math.max(0, Math.min(1, (x - a) / w)),
    mean: ([a, w]) => a + w / 2, variance: ([, w]) => (w * w) / 12, support: ([a, w]) => [a - w * 0.2, a + w * 1.2],
    about: 'Every value in the interval is equally likely.',
  },
  t: {
    name: 'Student t', discrete: false, params: [P('nu', 'Degrees of freedom', '\\nu', 1, 60, 1, 4)],
    formula: 'f(t)=\\frac{\\Gamma(\\frac{\\nu+1}{2})}{\\sqrt{\\nu\\pi}\\,\\Gamma(\\frac{\\nu}{2})}\\left(1+\\frac{t^2}{\\nu}\\right)^{-\\frac{\\nu+1}{2}}',
    pdf: (t, [v]) => Math.exp(lnGamma((v + 1) / 2) - lnGamma(v / 2) - 0.5 * Math.log(v * Math.PI) - ((v + 1) / 2) * Math.log(1 + (t * t) / v)), cdf: (t, [v]) => tCdf(t, v),
    mean: ([v]) => (v > 1 ? 0 : NaN), variance: ([v]) => (v > 2 ? v / (v - 2) : v > 1 ? Infinity : NaN), support: () => [-6, 6],
    about: 'Replaces the normal when the standard deviation is estimated from a small sample. The heavier tails shrink to the normal as the degrees of freedom grow.',
  },
  chi2: {
    name: 'Chi-squared', discrete: false, params: [P('k', 'Degrees of freedom', 'k', 1, 40, 1, 5)],
    formula: 'f(x)=\\frac{x^{k/2-1}e^{-x/2}}{2^{k/2}\\Gamma(k/2)}',
    pdf: (x, [k]) => (x <= 0 ? 0 : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.LN2 - lnGamma(k / 2))), cdf: (x, [k]) => gammaInc(k / 2, x / 2),
    mean: ([k]) => k, variance: ([k]) => 2 * k, support: ([k]) => [0, k + 5 * Math.sqrt(2 * k) + 2],
    about: 'The sum of k squared standard normals. It is used in goodness-of-fit tests and for confidence intervals on a variance.',
  },
  gamma: {
    name: 'Gamma', discrete: false, params: [P('k', 'Shape', 'k', 0.5, 15, 0.1, 3), P('theta', 'Scale', '\\theta', 0.1, 4, 0.1, 1)],
    formula: 'f(x)=\\frac{x^{k-1}e^{-x/\\theta}}{\\Gamma(k)\\,\\theta^k}',
    pdf: (x, [k, t]) => (x <= 0 ? 0 : Math.exp((k - 1) * Math.log(x) - x / t - lnGamma(k) - k * Math.log(t))), cdf: (x, [k, t]) => gammaInc(k, x / t),
    mean: ([k, t]) => k * t, variance: ([k, t]) => k * t * t, support: ([k, t]) => [0, k * t + 6 * Math.sqrt(k) * t],
    about: 'The waiting time until the k-th Poisson event. Exponential and chi-squared are special cases.',
  },
  beta: {
    name: 'Beta', discrete: false, params: [P('a', 'Alpha', '\\alpha', 0.2, 20, 0.1, 2), P('b', 'Beta', '\\beta', 0.2, 20, 0.1, 5)],
    formula: 'f(x)=\\frac{x^{\\alpha-1}(1-x)^{\\beta-1}}{B(\\alpha,\\beta)}',
    pdf: (x, [a, b]) => (x <= 0 || x >= 1 ? 0 : Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + (a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x))), cdf: (x, [a, b]) => betaInc(x, a, b),
    mean: ([a, b]) => a / (a + b), variance: ([a, b]) => (a * b) / ((a + b) ** 2 * (a + b + 1)), support: () => [0, 1],
    about: 'A flexible distribution on the interval from 0 to 1, often used in Bayesian work for an unknown probability.',
  },
};

export const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
export const variance = (a: number[]) => { const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1); };
export const sd = (a: number[]) => Math.sqrt(variance(a));
/** Linear-interpolation quantile (type 7, the default in R and NumPy). */
export function quantile(a: number[], q: number): number {
  const s = [...a].sort((x, y) => x - y), h = (s.length - 1) * q, i = Math.floor(h);
  return s[i] + (h - i) * ((s[i + 1] ?? s[i]) - s[i]);
}
export function correlation(x: number[], y: number[]): number {
  const mx = mean(x), my = mean(y);
  let a = 0, b = 0, c = 0;
  x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; });
  return a / Math.sqrt(b * c);
}
function ranks(a: number[]): number[] {
  const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = new Array<number>(a.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j < idx.length && idx[j][0] === idx[i][0]) j++; for (let k = i; k < j; k++) r[idx[k][1]] = (i + j + 1) / 2; i = j; }
  return r;
}
export const spearman = (x: number[], y: number[]) => correlation(ranks(x), ranks(y));

export interface PolyFit { coef: number[]; r2: number; se: number; predict: (x: number) => number; band: (x: number, level: number) => number; df: number; coefSe: number[] }
/** Least-squares polynomial (degree 1 is the straight line) with a confidence band for the mean response. */
export function polyfit(x: number[], y: number[], degree: number): PolyFit | null {
  const n = x.length, k = degree + 1;
  if (n <= k) return null;
  // Centre and scale so that high degrees stay well conditioned.
  const c = mean(x), s = Math.max(...x.map((v) => Math.abs(v - c))) || 1;
  const row = (v: number) => Array.from({ length: k }, (_, j) => ((v - c) / s) ** j);
  const X: Mat = x.map(row), Xt = transpose(X);
  const inv = inverse(matmul(Xt, X));
  if (!inv) return null;
  const b = matvec(inv, matvec(Xt, y));
  const predict = (v: number) => row(v).reduce((q, t, j) => q + t * b[j], 0);
  const my = mean(y), sse = y.reduce((q, v, i) => q + (v - predict(x[i])) ** 2, 0), sst = y.reduce((q, v) => q + (v - my) ** 2, 0);
  const se = Math.sqrt(sse / (n - k));
  // Expand Σ b_j ((x-c)/s)^j into ordinary powers of x.
  const T: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let j = 0; j < k; j++) for (let i = 0; i <= j; i++) T[i][j] = (Math.exp(lnC(j, i)) * (-c) ** (j - i)) / s ** j;
  const cov = matmul(matmul(T, inv), transpose(T));
  return {
    coef: matvec(T, b), r2: 1 - sse / sst, se, predict, df: n - k, coefSe: cov.map((r, i) => se * Math.sqrt(Math.max(0, r[i]))),
    band: (v, level) => { const r = row(v); return tInv(1 - (1 - level) / 2, n - k) * se * Math.sqrt(r.reduce((q, t, i) => q + t * matvec(inv, r)[i], 0)); },
  };
}

/** Levenberg-Marquardt for y ≈ f(x; params). */
export function curveFit(f: (x: number, p: number[]) => number, x: number[], y: number[], p0: number[]) {
  let p = [...p0], lambda = 1e-3;
  const sse = (q: number[]) => x.reduce((s, v, i) => s + (y[i] - f(v, q)) ** 2, 0);
  let cur = sse(p), it = 0;
  if (!Number.isFinite(cur)) return null;
  const jac = (q: number[]): Mat => x.map((v) => q.map((pj, j) => {
    const h = 1e-6 * Math.max(1, Math.abs(pj)), a = [...q], b = [...q]; a[j] += h; b[j] -= h;
    return (f(v, a) - f(v, b)) / (2 * h);
  }));
  for (; it < 300; it++) {
    const J = jac(p), Jt = transpose(J), JtJ = matmul(Jt, J), g = matvec(Jt, y.map((v, i) => v - f(x[i], p)));
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const inv = inverse(JtJ.map((r, i) => r.map((v, j) => (i === j ? v + lambda * (v || 1) : v))));
      const next = inv && p.map((v, i) => v + matvec(inv, g)[i]);
      const val = next ? sse(next) : NaN;
      if (next && val <= cur) { const done = cur - val < 1e-13 * (1 + cur); p = next; cur = val; lambda = Math.max(1e-12, lambda / 5); improved = !done; break; }
      lambda *= 4;
    }
    if (!improved) break;
  }
  const df = x.length - p.length, my = mean(y), sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
  const J = jac(p), inv = inverse(matmul(transpose(J), J));
  const s2 = df > 0 ? cur / df : NaN;
  return { params: p, sse: cur, r2: 1 - cur / sst, iterations: it + 1, se: p.map((_, i) => (inv ? Math.sqrt(s2 * inv[i][i]) : NaN)), df };
}

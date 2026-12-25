/** Root finding, quadrature and ODE integrators. Every method returns its full history so it can be drawn. */
import { numDeriv, type Fn } from './expr';

export interface RootStep { n: number; x: number; fx: number; a?: number; b?: number; slope?: number; err: number }
export interface RootResult { steps: RootStep[]; root: number | null; message: string }

export function newton(f: Fn, df: Fn, x0: number, tol = 1e-10, max = 50): RootResult {
  const steps: RootStep[] = [];
  let x = x0;
  for (let n = 0; n <= max; n++) {
    const fx = f(x), slope = df(x);
    const next = x - fx / slope;
    steps.push({ n, x, fx, slope, err: Math.abs(next - x) });
    if (!Number.isFinite(fx)) return { steps, root: null, message: `f is undefined at x = ${x.toPrecision(5)}` };
    if (Math.abs(fx) < tol) return { steps, root: x, message: `Converged in ${n} step${n === 1 ? '' : 's'}` };
    if (!Number.isFinite(next) || Math.abs(slope) < 1e-14) return { steps, root: null, message: 'The tangent is horizontal, so the next step does not exist' };
    x = next;
  }
  return { steps, root: null, message: `No convergence in ${max} steps. Try another starting point` };
}

export function bisection(f: Fn, a: number, b: number, tol = 1e-10, max = 60): RootResult {
  const steps: RootStep[] = [];
  let fa = f(a);
  const fb = f(b);
  if (fa === 0) return { steps, root: a, message: 'The left end is already a root' };
  if (fb === 0) return { steps, root: b, message: 'The right end is already a root' };
  if (!(fa * fb < 0)) return { steps, root: null, message: 'f(a) and f(b) must have opposite signs' };
  for (let n = 0; n < max; n++) {
    const m = (a + b) / 2, fm = f(m);
    steps.push({ n, x: m, fx: fm, a, b, err: (b - a) / 2 });
    if (fm === 0 || (b - a) / 2 < tol) return { steps, root: m, message: `Converged in ${n + 1} steps` };
    if (fa * fm < 0) b = m; else { a = m; fa = fm; }
  }
  return { steps, root: (a + b) / 2, message: `Stopped after ${max} steps` };
}

export function secant(f: Fn, x0: number, x1: number, tol = 1e-10, max = 60): RootResult {
  const steps: RootStep[] = [];
  let a = x0, b = x1;
  for (let n = 0; n < max; n++) {
    const fa = f(a), fb = f(b);
    const next = b - (fb * (b - a)) / (fb - fa);
    steps.push({ n, x: b, fx: fb, a, b, err: Math.abs(next - b) });
    if (Math.abs(fb) < tol) return { steps, root: b, message: `Converged in ${n} steps` };
    if (!Number.isFinite(next)) return { steps, root: null, message: 'The secant line is horizontal' };
    a = b; b = next;
  }
  return { steps, root: null, message: `No convergence in ${max} steps` };
}

/** Adaptive Simpson quadrature; returns NaN if the integrand is not finite on the interval. */
export function integrate(f: Fn, a: number, b: number, eps = 1e-10): number {
  if (a === b) return 0;
  const simp = (fa: number, fm: number, fb: number, h: number) => (h / 6) * (fa + 4 * fm + fb);
  const rec = (l: number, r: number, fl: number, fm: number, fr: number, whole: number, tol: number, depth: number): number => {
    const m = (l + r) / 2, lm = f((l + m) / 2), rm = f((m + r) / 2);
    const L = simp(fl, lm, fm, m - l), R = simp(fm, rm, fr, r - m);
    const d = L + R - whole;
    if (depth <= 0 || Math.abs(d) < 15 * tol) return L + R + d / 15;
    return rec(l, m, fl, lm, fm, L, tol / 2, depth - 1) + rec(m, r, fm, rm, fr, R, tol / 2, depth - 1);
  };
  // Split first so a periodic integrand cannot fool the error estimate.
  const N = 16, h = (b - a) / N;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const l = a + i * h, r = l + h, fl = f(l), fm = f((l + r) / 2), fr = f(r);
    s += rec(l, r, fl, fm, fr, simp(fl, fm, fr, h), eps / N, 14);
  }
  return s;
}

export type RiemannRule = 'left' | 'right' | 'midpoint' | 'trapezoid' | 'simpson';
export function riemann(f: Fn, a: number, b: number, n: number, rule: RiemannRule): number {
  const h = (b - a) / n;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const l = a + i * h, r = l + h;
    if (rule === 'left') s += f(l) * h;
    else if (rule === 'right') s += f(r) * h;
    else if (rule === 'midpoint') s += f((l + r) / 2) * h;
    else if (rule === 'trapezoid') s += ((f(l) + f(r)) / 2) * h;
    else s += ((f(l) + 4 * f((l + r) / 2) + f(r)) / 6) * h;
  }
  return s;
}

/* ------------------------------------------------------------ ODEs */

export type Sys = (t: number, y: number[]) => number[];
export type Method = 'euler' | 'heun' | 'midpoint' | 'rk4';
export const METHOD_NAMES: Record<Method, string> = { euler: 'Euler', heun: 'Heun', midpoint: 'Midpoint', rk4: 'Runge-Kutta 4' };
export const METHOD_ORDER: Record<Method, number> = { euler: 1, heun: 2, midpoint: 2, rk4: 4 };

const add = (y: number[], k: number[], s: number) => y.map((v, i) => v + s * k[i]);

export function odeStep(f: Sys, t: number, y: number[], h: number, m: Method): number[] {
  const k1 = f(t, y);
  if (m === 'euler') return add(y, k1, h);
  if (m === 'heun') {
    const k2 = f(t + h, add(y, k1, h));
    return y.map((v, i) => v + (h / 2) * (k1[i] + k2[i]));
  }
  const k2 = f(t + h / 2, add(y, k1, h / 2));
  if (m === 'midpoint') return add(y, k2, h);
  const k3 = f(t + h / 2, add(y, k2, h / 2));
  const k4 = f(t + h, add(y, k3, h));
  return y.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export interface Trajectory { t: number[]; y: number[][] }

/** Fixed-step integration. Stops early if the solution leaves |y| < bound. */
export function solveFixed(f: Sys, t0: number, y0: number[], t1: number, h: number, m: Method, bound = 1e6): Trajectory {
  const dir = Math.sign(t1 - t0) || 1;
  const n = Math.min(20000, Math.max(1, Math.round(Math.abs(t1 - t0) / h)));
  const step = (dir * Math.abs(t1 - t0)) / n;
  const out: Trajectory = { t: [t0], y: [y0] };
  let y = y0;
  for (let i = 0; i < n; i++) {
    y = odeStep(f, t0 + i * step, y, step, m);
    if (y.some((v) => !Number.isFinite(v) || Math.abs(v) > bound)) break;
    out.t.push(t0 + (i + 1) * step);
    out.y.push(y);
  }
  return out;
}

/** Adaptive Dormand-Prince 5(4). Used as the reference solution. */
export function solveAdaptive(f: Sys, t0: number, y0: number[], t1: number, tol = 1e-8, bound = 1e6, maxStep = Infinity): Trajectory {
  const A = [[1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
  const C = [1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
  const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];
  const out: Trajectory = { t: [t0], y: [y0] };
  const dir = Math.sign(t1 - t0) || 1;
  let t = t0, y = y0, h = Math.min(maxStep, Math.abs(t1 - t0) / 100), k1 = f(t, y);
  for (let it = 0; it < 50000 && (t1 - t) * dir > 1e-12; it++) {
    h = Math.min(h, Math.abs(t1 - t), maxStep);
    const k = [k1];
    let yn = y;
    for (let s = 0; s < 6; s++) {
      yn = y.map((v, i) => v + dir * h * A[s].reduce((acc, a, j) => acc + a * k[j][i], 0));
      k.push(f(t + dir * C[s] * h, yn));
    }
    const err = Math.sqrt(y.reduce((acc, v, i) => {
      const e = h * E.reduce((q, c, j) => q + c * k[j][i], 0);
      return acc + (e / (tol * (1 + Math.max(Math.abs(v), Math.abs(yn[i]))))) ** 2;
    }, 0) / y.length);
    if (!Number.isFinite(err)) { h /= 4; if (h < 1e-10) break; continue; }
    if (err <= 1) {
      t += dir * h; y = yn; k1 = k[6];
      out.t.push(t); out.y.push(y);
      if (y.some((v) => Math.abs(v) > bound)) break;
    }
    h *= Math.min(5, Math.max(0.2, 0.9 * Math.pow(err || 1e-10, -0.2)));
    if (h < 1e-12) break;
  }
  return out;
}

/** Linear interpolation in a trajectory. */
export function sampleAt(tr: Trajectory, t: number, comp = 0): number {
  const { t: T, y } = tr;
  const rev = T[T.length - 1] < T[0];
  let lo = 0, hi = T.length - 1;
  if (rev ? t < T[hi] - 1e-9 : t > T[hi] + 1e-9) return NaN;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rev ? T[m] >= t : T[m] <= t) lo = m; else hi = m; }
  if (hi === lo) return y[lo][comp];
  const s = (t - T[lo]) / (T[hi] - T[lo]);
  return y[lo][comp] + s * (y[hi][comp] - y[lo][comp]);
}

export interface Equilibrium { x: number; y: number; tr: number; det: number; kind: string; J: number[][] }

/** Search a grid of Newton starts for equilibria of a planar system and classify each by its Jacobian. */
export function equilibria(f: Fn, g: Fn, box: [number, number, number, number]): Equilibrium[] {
  const [x0, x1, y0, y1] = box;
  const found: Equilibrium[] = [];
  const jac = (x: number, y: number) => [
    [numDeriv((s) => f(s, y), x), numDeriv((s) => f(x, s), y)],
    [numDeriv((s) => g(s, y), x), numDeriv((s) => g(x, s), y)],
  ];
  const N = 12;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    let x = x0 + ((x1 - x0) * i) / N, y = y0 + ((y1 - y0) * j) / N;
    for (let it = 0; it < 30; it++) {
      const F = f(x, y), G = g(x, y), J = jac(x, y);
      const d = J[0][0] * J[1][1] - J[0][1] * J[1][0];
      if (!Number.isFinite(F + G + d) || Math.abs(d) < 1e-12) break;
      x -= (F * J[1][1] - G * J[0][1]) / d;
      y -= (G * J[0][0] - F * J[1][0]) / d;
    }
    const okRes = Math.hypot(f(x, y), g(x, y)) < 1e-8;
    const inside = x >= x0 - 1e-9 && x <= x1 + 1e-9 && y >= y0 - 1e-9 && y <= y1 + 1e-9;
    const scale = Math.max(x1 - x0, y1 - y0);
    if (!okRes || !inside || found.some((e) => Math.hypot(e.x - x, e.y - y) < 1e-4 * scale)) continue;
    const J = jac(x, y);
    const tr = J[0][0] + J[1][1], det = J[0][0] * J[1][1] - J[0][1] * J[1][0], disc = tr * tr - 4 * det;
    const z = 1e-6;
    const kind = Math.abs(det) < z ? 'degenerate' : det < 0 ? 'saddle'
      : Math.abs(tr) < z ? 'centre (linearised)' : `${tr < 0 ? 'stable' : 'unstable'} ${disc < -z ? 'spiral' : 'node'}`;
    found.push({ x: Math.abs(x) < 1e-9 ? 0 : x, y: Math.abs(y) < 1e-9 ? 0 : y, tr, det, kind, J });
    if (found.length > 24) return found;
  }
  return found;
}

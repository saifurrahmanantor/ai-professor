/**
 * Expression engine.
 *
 * Text is parsed by math.js, then the syntax tree is compiled to nested closures.
 * Compared with math.js `evaluate` this is far faster for dense sampling, it never
 * touches `eval`/`new Function` (so it runs under a strict CSP), and only the
 * functions listed in FUNCTIONS can ever be called by user input.
 */
import { parse, derivative as mjDerivative, simplify as mjSimplify, type MathNode } from 'mathjs';

export type Fn = (...args: number[]) => number;

export interface Compiled {
  /** Evaluate with positional arguments, in the order of `vars`. */
  fn: Fn;
  node: MathNode;
  vars: string[];
}

/** Lanczos approximation of ln Γ(x), x > 0. */
export function lnGamma(x: number): number {
  const c = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  const z = x - 1;
  let a = 0.99999999999980993;
  const t = z + 7.5;
  for (let i = 0; i < 8; i++) a += c[i] / (z + i + 1);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

export function gamma(x: number): number {
  if (Number.isInteger(x)) {
    if (x <= 0) return NaN;
    if (x < 171) {
      let r = 1;
      for (let i = 2; i < x; i++) r *= i;
      return r;
    }
  }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  return Math.exp(lnGamma(x));
}

export function erf(x: number): number {
  // Series for small |x|, continued fraction for the tail: ~1e-15 throughout.
  const a = Math.abs(x);
  if (a < 2.5) {
    let term = a;
    let sum = a;
    for (let n = 1; n < 80; n++) {
      term *= -(a * a) / n;
      const add = term / (2 * n + 1);
      sum += add;
      if (Math.abs(add) < 1e-17) break;
    }
    return Math.sign(x) * ((2 / Math.sqrt(Math.PI)) * sum);
  }
  if (a > 6) return Math.sign(x);
  let f = a;
  for (let k = 60; k > 0; k--) f = a + k / 2 / f;
  return Math.sign(x) * (1 - Math.exp(-a * a) / (Math.sqrt(Math.PI) * f));
}

export const FUNCTIONS: Record<string, Fn> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x), cot: (x) => 1 / Math.tan(x),
  asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  exp: Math.exp, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sign: Math.sign,
  ln: Math.log,
  log: (x, b) => (b === undefined ? Math.log(x) : Math.log(x) / Math.log(b)),
  log10: Math.log10, log2: Math.log2,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, fract: (x) => x - Math.floor(x),
  min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
  mod: (a, b) => a - b * Math.floor(a / b),
  hypot: (...a) => Math.hypot(...a),
  pow: (a, b) => Math.pow(a, b),
  nthRoot: (x, n = 2) => (x < 0 && n % 2 !== 0 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n)),
  gamma, factorial: (x) => gamma(x + 1), erf,
  sinc: (x) => (x === 0 ? 1 : Math.sin(x) / x),
  step: (x) => (x >= 0 ? 1 : 0),
  /** piecewise(cond1, value1, cond2, value2, ..., otherwise) */
  piecewise: (...a) => {
    let i = 0;
    for (; i + 1 < a.length; i += 2) if (a[i]) return a[i + 1];
    return i < a.length ? a[i] : NaN;
  },
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI, PI: Math.PI, tau: 2 * Math.PI, e: Math.E, E: Math.E,
  phi: (1 + Math.sqrt(5)) / 2, Infinity: Infinity, true: 1, false: 0,
};

const BINARY: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b,
  '^': Math.pow, '%': (a, b) => a - b * Math.floor(a / b),
  '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b),
  '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b),
  and: (a, b) => +(!!a && !!b), or: (a, b) => +(!!a || !!b),
};

/** The parts of the math.js node classes this file reads. */
interface N {
  type: string; op: string; args: N[]; fn: { name?: string }; name: string; value: unknown;
  content: N; condition: N; trueExpr: N; falseExpr: N; conditionals: string[]; params: N[];
}
type Env = number[];
type Ev = (e: Env) => number;

function build(node: N, vars: string[]): Ev {
  switch (node.type) {
    case 'ConstantNode': {
      const v = Number(node.value);
      return () => v;
    }
    case 'ParenthesisNode':
      return build(node.content, vars);
    case 'SymbolNode': {
      const i = vars.indexOf(node.name);
      if (i >= 0) return (e) => e[i];
      if (Object.hasOwn(CONSTANTS, node.name)) {
        const c = CONSTANTS[node.name];
        return () => c;
      }
      throw new Error(`Unknown symbol "${node.name}"`);
    }
    case 'OperatorNode': {
      const a = build(node.args[0], vars);
      if (node.args.length === 1) {
        if (node.op === '-') return (e) => -a(e);
        if (node.op === '+') return a;
        if (node.op === '!') return (e) => gamma(a(e) + 1);
        if (node.op === 'not') return (e) => +!a(e);
        throw new Error(`Unsupported operator "${node.op}"`);
      }
      if (node.op === '^' && node.args[1].type === 'ConstantNode') {
        const p = Number(node.args[1].value);
        if (p === 2) return (e) => { const v = a(e); return v * v; };
        if (p === 3) return (e) => { const v = a(e); return v * v * v; };
      }
      const f = Object.hasOwn(BINARY, node.op) ? BINARY[node.op] : undefined;
      if (!f) throw new Error(`Unsupported operator "${node.op}"`);
      let acc = a;
      for (let k = 1; k < node.args.length; k++) {
        const l = acc;
        const r = build(node.args[k], vars);
        acc = (e) => f(l(e), r(e));
      }
      return acc;
    }
    case 'RelationalNode': {
      const ops: Record<string, string> = { smaller: '<', larger: '>', smallerEq: '<=', largerEq: '>=', equal: '==', unequal: '!=' };
      const ps = node.params.map((p) => build(p, vars));
      const fs = node.conditionals.map((c) => BINARY[ops[c]]);
      return (e) => {
        const v = ps.map((p) => p(e));
        return +fs.every((f, i) => f(v[i], v[i + 1]));
      };
    }
    case 'ConditionalNode': {
      const c = build(node.condition, vars), t = build(node.trueExpr, vars), f = build(node.falseExpr, vars);
      return (e) => (c(e) ? t(e) : f(e));
    }
    case 'FunctionNode': {
      const name = node.fn.name ?? '';
      const f = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
      if (!f) {
        throw new Error(`Unknown function "${name}"`);
      }
      const as = node.args.map((n) => build(n, vars));
      if (as.length === 0) throw new Error(`${name}() needs an argument`);
      if (as.length === 1) { const a = as[0]; return (e) => f(a(e)); }
      if (as.length === 2) { const [a, b] = as; return (e) => f(a(e), b(e)); }
      return (e) => f(...as.map((a) => a(e)));
    }
    default:
      throw new Error(`Unsupported syntax (${node.type.replace('Node', '').toLowerCase()})`);
  }
}

/**
 * Accept a few friendly notations before parsing:
 * `{x < 0: -x, x >= 0: x^2}` and `{x<0: -x, x^2}` become piecewise(...),
 * and unicode ×, ÷, −, π, ≤, ≥, √ are mapped to ASCII.
 */
export function normalize(src: string): string {
  let s = src.trim()
    .replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, ' pi ')
    .replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/√/g, 'sqrt').replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/\*\*/g, '^').replace(/θ/g, 'theta').replace(/\|([^|]+)\|/g, 'abs($1)');
  s = s.replace(/\{([^{}]*)\}/g, (_, body: string) => {
    const parts: string[] = [];
    let depth = 0, cur = '';
    for (const ch of body) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if ((ch === ',' || ch === ':' || ch === ';') && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    if (cur.trim()) parts.push(cur);
    return `piecewise(${parts.join(',')})`;
  });
  // "x(x+1)^2" is a product, but math.js would read it as a call to a function named x.
  s = s.replace(/(?<![A-Za-z_])([A-Za-z]|pi|theta|tau|phi)\s*\(/g, '($1)(');
  return s;
}

export function parseExpr(src: string): MathNode {
  const s = normalize(src);
  if (!s) throw new Error('Type an expression');
  if (s.length > 600) throw new Error('Expression is too long');
  try {
    return parse(s);
  } catch (e) {
    throw new Error((e as Error).message.replace(/\(char (\d+)\)/, '(at character $1)'));
  }
}

const cache = new Map<string, Compiled>();

/** Compile text into a fast numeric function. Throws an Error with a readable message. */
export function compile(src: string, vars: string[] = ['x']): Compiled {
  const key = `${vars.join()}|${src}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const node = parseExpr(src);
  const ev = build(node as unknown as N, vars);
  const out: Compiled = { node, vars, fn: (...a) => ev(a) };
  if (cache.size > 400) cache.clear();
  cache.set(key, out);
  return out;
}

export function tryCompile(src: string, vars: string[] = ['x']): { ok: true; value: Compiled } | { ok: false; error: string } {
  try {
    return { ok: true, value: compile(src, vars) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** `F(x,y) = G(x,y)` becomes F − G. A bare expression is taken as "= 0". */
export function compileEquation(src: string, vars = ['x', 'y']): Compiled {
  const s = normalize(src);
  const m = s.match(/^(.*?[^<>=!])=(?!=)(.*)$/);
  return compile(m ? `(${m[1]}) - (${m[2]})` : s, vars);
}

/** Symbols in the text that are neither variables, constants nor functions, i.e. parameters. */
export function freeSymbols(src: string, vars: string[]): string[] {
  const out = new Set<string>();
  for (const side of normalize(src).split(/(?<![<>=!])=(?!=)/)) {
    if (!side.trim()) continue;
    try {
      parse(side).traverse((n: MathNode, _p: string, parent: MathNode | null) => {
        const s = n as unknown as N;
        if (s.type !== 'SymbolNode') return;
        const isCallee = (parent as unknown as N | null)?.type === 'FunctionNode' && (parent as unknown as { fn: unknown }).fn === n;
        if (isCallee && Object.hasOwn(FUNCTIONS, s.name)) return;
        if (!vars.includes(s.name) && !Object.hasOwn(CONSTANTS, s.name)) out.add(s.name);
      });
    } catch { /* reported by compile */ }
  }
  return [...out];
}

/* ---------------------------------------------------------------- TeX */

const TEX_NAMES: Record<string, string> = { theta: '\\theta', pi: '\\pi', tau: '\\tau', phi: '\\varphi', Infinity: '\\infty', alpha: '\\alpha', beta: '\\beta', lambda: '\\lambda', mu: '\\mu', sigma: '\\sigma', omega: '\\omega' };

export function nodeToTex(node: MathNode): string {
  return node.toTex({
    parenthesis: 'auto',
    implicit: 'hide',
    handler: (n: MathNode, opt: object): string | undefined => {
      const s = n as unknown as N & { toTex(o: object): string };
      const kid = (k: N) => (k as unknown as MathNode).toTex(opt);
      if (s.type === 'SymbolNode' && TEX_NAMES[s.name]) return TEX_NAMES[s.name];
      if (s.type === 'SymbolNode' && s.name.length === 1) return s.name;
      if (s.type !== 'FunctionNode') return undefined;
      const name = s.fn.name ?? '';
      const a = s.args;
      if (name === 'piecewise') {
        const rows: string[] = [];
        let i = 0;
        for (; i + 1 < a.length; i += 2) rows.push(`${kid(a[i + 1])} & ${kid(a[i])}`);
        if (i < a.length) rows.push(`${kid(a[i])} & \\text{otherwise}`);
        return `\\begin{cases}${rows.join('\\\\')}\\end{cases}`;
      }
      if (name === 'abs') return `\\left|${kid(a[0])}\\right|`;
      if (name === 'cbrt') return `\\sqrt[3]{${kid(a[0])}}`;
      if (name === 'exp') return `e^{${kid(a[0])}}`;
      if ((name === 'ln' || name === 'log') && a.length === 1) return `\\ln\\left(${kid(a[0])}\\right)`;
      return undefined;
    },
  } as object).replace(/\\cdot(?=[a-zA-Z])/g, '\\cdot '); // math.js can glue the dot to a letter
}

export function toTex(src: string): string {
  try {
    const sides = normalize(src).split(/(?<![<>=!])=(?!=)/);
    return sides.map((s) => nodeToTex(parse(s))).join(' = ');
  } catch {
    return `\\text{${src.replace(/[\\{}$&#%_^~]/g, ' ')}}`;
  }
}

/* -------------------------------------------------------- derivatives */

// math.js spells natural log "log" and has no arc* aliases.
const forCas = (src: string) =>
  normalize(src).replace(/\bln\b/g, 'log').replace(/\barc(sin|cos|tan)\b/g, 'a$1').replace(/\btau\b/g, '(2*pi)');

/** Symbolic derivative as text, or null when math.js cannot differentiate it. */
export function derivativeText(src: string, v = 'x', order = 1): string | null {
  try {
    let node = parse(forCas(src));
    for (let i = 0; i < order; i++) node = mjDerivative(node, v);
    const s = mjSimplify(node).toString();
    compile(s, [v]);
    return s;
  } catch {
    return null;
  }
}

/** Central difference with Richardson extrapolation; error O(h^4). */
export function numDeriv(f: Fn, x: number, h = 1e-3 * Math.max(1, Math.abs(x))): number {
  const d = (k: number) => (f(x + k) - f(x - k)) / (2 * k);
  return (4 * d(h / 2) - d(h)) / 3;
}

/** f' as a function: symbolic when possible, numeric otherwise. */
export function derivativeFn(src: string, v = 'x'): { fn: Fn; text: string | null } {
  const text = derivativeText(src, v);
  if (text) return { fn: compile(text, [v]).fn, text };
  const f = compile(src, [v]).fn;
  return { fn: (x) => numDeriv(f, x), text: null };
}

/* -------------------------------------------------- Taylor arithmetic */

type Ser = number[];
const zeros = (n: number): Ser => new Array(n + 1).fill(0);
const mul = (a: Ser, b: Ser): Ser => a.map((_, k) => { let s = 0; for (let i = 0; i <= k; i++) s += a[i] * b[k - i]; return s; });
const div = (a: Ser, b: Ser): Ser => {
  const q = zeros(a.length - 1);
  for (let k = 0; k < a.length; k++) { let s = a[k]; for (let i = 0; i < k; i++) s -= q[i] * b[k - i]; q[k] = s / b[0]; }
  return q;
};
const expS = (a: Ser): Ser => {
  const r = zeros(a.length - 1); r[0] = Math.exp(a[0]);
  for (let k = 1; k < a.length; k++) { let s = 0; for (let i = 1; i <= k; i++) s += i * a[i] * r[k - i]; r[k] = s / k; }
  return r;
};
const logS = (a: Ser): Ser => {
  const r = zeros(a.length - 1); r[0] = Math.log(a[0]);
  for (let k = 1; k < a.length; k++) { let s = k * a[k]; for (let i = 1; i < k; i++) s -= i * r[i] * a[k - i]; r[k] = s / (k * a[0]); }
  return r;
};
/** Paired recurrence. sign = -1 gives (sin, cos); +1 gives (sinh, cosh). */
const sincos = (a: Ser, sign: number): [Ser, Ser] => {
  const s = zeros(a.length - 1), c = zeros(a.length - 1);
  s[0] = sign < 0 ? Math.sin(a[0]) : Math.sinh(a[0]);
  c[0] = sign < 0 ? Math.cos(a[0]) : Math.cosh(a[0]);
  for (let k = 1; k < a.length; k++) {
    let x = 0, y = 0;
    for (let i = 1; i <= k; i++) { x += i * a[i] * c[k - i]; y += i * a[i] * s[k - i]; }
    s[k] = x / k; c[k] = (sign * y) / k;
  }
  return [s, c];
};
const powS = (a: Ser, p: number): Ser => {
  if (Number.isInteger(p) && p >= 0) {
    let r = zeros(a.length - 1); r[0] = 1;
    for (let i = 0; i < p; i++) r = mul(r, a);
    return r;
  }
  const r = zeros(a.length - 1); r[0] = Math.pow(a[0], p);
  for (let k = 1; k < a.length; k++) { let s = 0; for (let i = 1; i <= k; i++) s += (p * i - (k - i)) * a[i] * r[k - i]; r[k] = s / (k * a[0]); }
  return r;
};
/** Integrate g·a' and add the constant: used for the inverse functions. */
const integ = (g: Ser, a: Ser, c0: number): Ser => {
  const da = a.map((_, k) => (k + 1 < a.length ? (k + 1) * a[k + 1] : 0));
  const p = mul(g, da);
  return a.map((_, k) => (k === 0 ? c0 : p[k - 1] / k));
};
const one = (a: Ser): Ser => a.map((_, k) => (k === 0 ? 1 : 0));
const lin = (a: Ser, b: Ser, s: number): Ser => a.map((v, i) => v + s * b[i]);

function series(n: N, v: string, a: number, N0: number): Ser {
  const S = (k: N) => series(k, v, a, N0);
  const con = (c: number) => { const z = zeros(N0); z[0] = c; return z; };
  switch (n.type) {
    case 'ConstantNode': return con(Number(n.value));
    case 'ParenthesisNode': return S(n.content);
    case 'SymbolNode': {
      if (n.name === v) { const z = con(a); if (N0 > 0) z[1] = 1; return z; }
      if (Object.hasOwn(CONSTANTS, n.name)) return con(CONSTANTS[n.name]);
      throw new Error(`Unknown symbol "${n.name}"`);
    }
    case 'OperatorNode': {
      const x = S(n.args[0]);
      if (n.args.length === 1) { if (n.op === '-') return x.map((t) => -t); if (n.op === '+') return x; break; }
      const y = S(n.args[1]);
      switch (n.op) {
        case '+': return lin(x, y, 1);
        case '-': return lin(x, y, -1);
        case '*': return mul(x, y);
        case '/': return div(x, y);
        case '^': return y.slice(1).every((t) => t === 0) ? powS(x, y[0]) : expS(mul(y, logS(x)));
      }
      break;
    }
    case 'FunctionNode': {
      const x = S(n.args[0]);
      const sq = mul(x, x);
      switch (n.fn.name) {
        case 'exp': return expS(x);
        case 'ln': case 'log': if (n.args.length === 1) return logS(x); break;
        case 'log10': return logS(x).map((t) => t / Math.LN10);
        case 'log2': return logS(x).map((t) => t / Math.LN2);
        case 'sin': return sincos(x, -1)[0];
        case 'cos': return sincos(x, -1)[1];
        case 'tan': { const [s, c] = sincos(x, -1); return div(s, c); }
        case 'sec': return div(one(x), sincos(x, -1)[1]);
        case 'csc': return div(one(x), sincos(x, -1)[0]);
        case 'cot': { const [s, c] = sincos(x, -1); return div(c, s); }
        case 'sinh': return sincos(x, 1)[0];
        case 'cosh': return sincos(x, 1)[1];
        case 'tanh': { const [s, c] = sincos(x, 1); return div(s, c); }
        case 'sqrt': return powS(x, 0.5);
        case 'cbrt': { const r = powS(x[0] < 0 ? x.map((t) => -t) : x, 1 / 3); return x[0] < 0 ? r.map((t) => -t) : r; }
        case 'pow': { const p = S(n.args[1]); return powS(x, p[0]); }
        case 'atan': case 'arctan': return integ(div(one(x), lin(one(x), sq, 1)), x, Math.atan(x[0]));
        case 'asin': case 'arcsin': return integ(powS(lin(one(x), sq, -1), -0.5), x, Math.asin(x[0]));
        case 'acos': case 'arccos': return integ(powS(lin(one(x), sq, -1), -0.5).map((t) => -t), x, Math.acos(x[0]));
        case 'atanh': return integ(div(one(x), lin(one(x), sq, -1)), x, Math.atanh(x[0]));
        case 'asinh': return integ(powS(lin(one(x), sq, 1), -0.5), x, Math.asinh(x[0]));
        case 'erf': return integ(expS(sq.map((t) => -t)).map((t) => (2 / Math.sqrt(Math.PI)) * t), x, erf(x[0]));
      }
    }
  }
  throw new Error('No Taylor rule for part of this expression');
}

/**
 * Taylor coefficients c_k with f(x) ≈ Σ c_k (x-a)^k, computed exactly (to rounding)
 * by power-series arithmetic on the syntax tree rather than by finite differences.
 */
export function taylorCoefficients(src: string, a: number, order: number, v = 'x'): number[] {
  // One spare term keeps the integrated (inverse-function) series exact at the end.
  const c = series(parseExpr(src) as unknown as N, v, a, order + 1).slice(0, order + 1);
  if (c.some((t) => !Number.isFinite(t))) throw new Error(`Not analytic at ${v} = ${a}`);
  return c;
}

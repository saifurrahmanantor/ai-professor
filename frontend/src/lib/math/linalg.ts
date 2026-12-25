/** Small dense linear algebra, written for clarity and for showing intermediate steps. */
export type Mat = number[][];
export type Vec = number[];

export const identity = (n: number): Mat => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
export const transpose = (A: Mat): Mat => A[0].map((_, j) => A.map((r) => r[j]));
export const matmul = (A: Mat, B: Mat): Mat => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
export const matvec = (A: Mat, v: Vec): Vec => A.map((r) => r.reduce((s, a, i) => s + a * v[i], 0));
export const dot = (a: Vec, b: Vec): number => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = (a: Vec): number => Math.hypot(...a);
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const copy = (A: Mat): Mat => A.map((r) => [...r]);
const clean = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

export interface ElimStep { text: string; M: Mat; pivot?: [number, number] }

/** Gaussian elimination with partial pivoting on [A|b], then back substitution. */
export function gaussian(A: Mat, b: Vec): { steps: ElimStep[]; x: Vec | null; message: string } {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  const steps: ElimStep[] = [{ text: 'Augmented matrix [A | b]', M: copy(M) }];
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (Math.abs(M[p][k]) < 1e-12) continue;
    if (p !== k) {
      [M[p], M[k]] = [M[k], M[p]];
      steps.push({ text: `Swap R${k + 1} and R${p + 1} to bring the largest pivot up`, M: copy(M), pivot: [k, k] });
    }
    for (let i = k + 1; i < n; i++) {
      const m = M[i][k] / M[k][k];
      if (Math.abs(m) < 1e-14) continue;
      for (let j = k; j <= n; j++) M[i][j] = clean(M[i][j] - m * M[k][j]);
      steps.push({ text: `R${i + 1} ← R${i + 1} ${m < 0 ? '+' : '−'} ${fmt(Math.abs(m))} R${k + 1}`, M: copy(M), pivot: [k, k] });
    }
  }
  for (let i = 0; i < n; i++) if (Math.abs(M[i][i]) < 1e-12) {
    const bad = M.some((r) => r.slice(0, n).every((v) => Math.abs(v) < 1e-12) && Math.abs(r[n]) > 1e-12);
    return { steps, x: null, message: bad ? 'Inconsistent: a row reads 0 = nonzero, so there is no solution' : 'A is singular, so there is no unique solution' };
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = clean(s / M[i][i]);
    steps.push({ text: `Back substitution: x${i + 1} = ${fmt(x[i])}`, M: copy(M), pivot: [i, i] });
  }
  return { steps, x, message: 'Unique solution' };
}

/** PA = LU with partial pivoting. */
export function lu(A: Mat): { P: Mat; L: Mat; U: Mat; steps: ElimStep[]; singular: boolean; swaps: number } {
  const n = A.length, U = copy(A), L = identity(n);
  let P = identity(n), singular = false, swaps = 0;
  const steps: ElimStep[] = [{ text: 'Start with U = A, L = I', M: copy(U) }];
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(U[i][k]) > Math.abs(U[p][k])) p = i;
    if (Math.abs(U[p][k]) < 1e-12) { singular = true; continue; }
    if (p !== k) {
      [U[p], U[k]] = [U[k], U[p]];
      P = copy(P); [P[p], P[k]] = [P[k], P[p]];
      for (let j = 0; j < k; j++) [L[p][j], L[k][j]] = [L[k][j], L[p][j]];
      swaps++;
      steps.push({ text: `Swap rows ${k + 1} and ${p + 1}, recorded in P`, M: copy(U), pivot: [k, k] });
    }
    for (let i = k + 1; i < n; i++) {
      L[i][k] = U[i][k] / U[k][k];
      for (let j = k; j < n; j++) U[i][j] = clean(U[i][j] - L[i][k] * U[k][j]);
      steps.push({ text: `Store multiplier l${i + 1}${k + 1} = ${fmt(L[i][k])} and clear the entry`, M: copy(U), pivot: [k, k] });
    }
  }
  return { P, L, U, steps, singular, swaps };
}

export function det(A: Mat): number {
  const { U, singular, swaps } = lu(A);
  return singular ? 0 : U.reduce((s, r, i) => s * r[i], swaps % 2 ? -1 : 1);
}

export function inverse(A: Mat): Mat | null {
  const n = A.length;
  const cols = identity(n).map((e) => gaussian(A, e).x);
  return cols.some((c) => !c) ? null : transpose(cols as Mat);
}

/** Modified Gram-Schmidt: the geometric version of A = QR. */
export function qr(A: Mat): { Q: Mat; R: Mat; steps: string[]; deficient: boolean } {
  const n = A[0].length, cols = transpose(A).map((c) => [...c]);
  const Q: Mat = [], R = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const steps: string[] = [];
  let deficient = false;
  for (let j = 0; j < n; j++) {
    let v = cols[j];
    for (let i = 0; i < j; i++) {
      R[i][j] = dot(Q[i], v);
      v = v.map((t, k) => t - R[i][j] * Q[i][k]);
      steps.push(`Subtract the part of a${j + 1} along q${i + 1}: r${i + 1}${j + 1} = ${fmt(R[i][j])}`);
    }
    R[j][j] = norm(v);
    if (R[j][j] < 1e-10) { deficient = true; R[j][j] = 0; Q.push(v.map(() => 0)); steps.push(`a${j + 1} depends on the earlier columns`); continue; }
    Q.push(v.map((t) => t / R[j][j]));
    steps.push(`Normalise what is left: r${j + 1}${j + 1} = ${fmt(R[j][j])}`);
  }
  return { Q: transpose(Q), R, steps, deficient };
}

export interface Eig2 { real: boolean; l1: number; l2: number; im: number; v1: Vec; v2: Vec; defective: boolean }

/** Eigen-decomposition of a real 2×2 matrix. */
export function eig2(A: Mat): Eig2 {
  const [[a, b], [c, d]] = A;
  const tr = a + d, dt = a * d - b * c, disc = (tr * tr) / 4 - dt;
  const scale = Math.max(1, a * a + b * b + c * c + d * d);
  if (disc < -1e-13 * scale) return { real: false, l1: tr / 2, l2: tr / 2, im: Math.sqrt(-disc), v1: [], v2: [], defective: false };
  const r = Math.sqrt(Math.max(0, disc)), l1 = tr / 2 + r, l2 = tr / 2 - r;
  const vec = (l: number): Vec => {
    const p = [b, l - a], q = [l - d, c];
    const v = norm(p) > norm(q) ? p : q;
    const m = norm(v);
    return m < 1e-9 ? [] : v.map((t) => t / m);
  };
  let v1 = vec(l1), v2 = vec(l2), defective = false;
  if (!v1.length) { v1 = [1, 0]; v2 = [0, 1]; } // A = λI
  else if (r < 1e-7 * Math.sqrt(scale)) defective = true;
  return { real: true, l1, l2, im: 0, v1, v2, defective };
}

/** Jacobi rotations for a symmetric matrix. Eigenvalues descending; eigenvectors are columns of V. */
export function eigSym(S: Mat): { values: Vec; V: Mat } {
  const n = S.length, A = copy(S), V = identity(n);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.hypot(th, 1)), c = 1 / Math.hypot(t, 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  const idx = A.map((_, i) => i).sort((i, j) => A[j][j] - A[i][i]);
  return { values: idx.map((i) => A[i][i]), V: V.map((r) => idx.map((i) => r[i])) };
}

/** Real eigenvalues of a 3×3 matrix (characteristic cubic) with a null vector for each. */
export function realEig3(A: Mat): { value: number; vector: Vec }[] {
  const t = A[0][0] + A[1][1] + A[2][2];
  const m = A[0][0] * A[1][1] - A[0][1] * A[1][0] + A[0][0] * A[2][2] - A[0][2] * A[2][0] + A[1][1] * A[2][2] - A[1][2] * A[2][1];
  const d = det(A);
  // λ³ − tλ² + mλ − d = 0, depressed with λ = u + t/3
  const p = m - (t * t) / 3, q = (-2 * t ** 3) / 27 + (t * m) / 3 - d;
  const D = (q / 2) ** 2 + (p / 3) ** 3;
  let roots: number[];
  if (D > 1e-10) { const s = Math.sqrt(D); roots = [Math.cbrt(-q / 2 + s) + Math.cbrt(-q / 2 - s)]; }
  else {
    const r = Math.sqrt(Math.max(0, -p / 3));
    const ph = r < 1e-9 ? 0 : Math.acos(Math.max(-1, Math.min(1, -q / (2 * r ** 3))));
    roots = [0, 1, 2].map((k) => 2 * r * Math.cos((ph - 2 * Math.PI * k) / 3));
  }
  const out: { value: number; vector: Vec }[] = [];
  for (const u of roots) {
    const l = u + t / 3;
    if (out.some((o) => Math.abs(o.value - l) < 1e-5)) continue;
    const B = A.map((r, i) => r.map((v, j) => v - (i === j ? l : 0)));
    const cs = [cross(B[0], B[1]), cross(B[0], B[2]), cross(B[1], B[2])].sort((a, b) => norm(b) - norm(a));
    let v = cs[0];
    if (norm(v) < 1e-7) {
      const row = B.find((r) => norm(r) > 1e-7);
      v = row ? cross(row, Math.abs(row[0]) < Math.abs(row[1]) ? [1, 0, 0] : [0, 1, 0]) : [1, 0, 0];
    }
    const k = norm(v);
    out.push({ value: l, vector: v.map((s) => s / k) });
  }
  return out;
}

/** SVD of a 2×2 matrix, with U and V as proper bases (V a rotation, signs carried by U). */
export function svd2(A: Mat): { U: Mat; S: Vec; V: Mat } {
  const { values, V } = eigSym(matmul(transpose(A), A));
  if (V[0][0] * V[1][1] - V[0][1] * V[1][0] < 0) { V[0][1] *= -1; V[1][1] *= -1; }
  if (V[0][0] < 0) for (const r of V) { r[0] *= -1; r[1] *= -1; }
  const S = values.map((v) => Math.sqrt(Math.max(0, v)));
  const col = (j: number) => matvec(A, [V[0][j], V[1][j]]);
  let u1 = col(0), u2 = col(1);
  u1 = S[0] > 1e-12 ? u1.map((v) => v / S[0]) : [1, 0];
  u2 = S[1] > 1e-9 * Math.max(1, S[0]) ? u2.map((v) => v / S[1]) : [-u1[1], u1[0]];
  return { U: [[u1[0], u2[0]], [u1[1], u2[1]]], S, V };
}

export function fmt(x: number, d = 4): string {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'undefined' : x > 0 ? '∞' : '−∞';
  if (x === 0 || Math.abs(x) < 1e-12) return '0';
  const a = Math.abs(x);
  const s = a >= 1e6 || a < 1e-4 ? x.toExponential(Math.min(d, 3)).replace('e+', 'e') : String(+x.toFixed(a >= 100 ? 2 : d));
  return s.replace('-', '−');
}

/** Number for LaTeX. */
export const ftex = (x: number, d = 3): string => {
  const s = fmt(x, d).replace(/−/g, '-');
  const m = s.match(/^(.*)e(.*)$/);
  return m ? `${m[1]}\\times 10^{${m[2]}}` : s === '∞' ? '\\infty' : s === '-∞' ? '-\\infty' : s === 'undefined' ? '\\text{undefined}' : s;
};
export const matTex = (A: Mat, d = 3): string => `\\begin{pmatrix}${A.map((r) => r.map((v) => ftex(v, d)).join(' & ')).join(' \\\\ ')}\\end{pmatrix}`;
export const vecTex = (v: Vec, d = 3): string => matTex(v.map((x) => [x]), d);

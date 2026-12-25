import type { Fn } from './expr';

export interface Curve { x: (number | null)[]; y: (number | null)[] }

/**
 * Sample y = f(x). Where consecutive samples jump by a large part of the visible height the
 * interval is bisected; if the jump survives, it is a real break and a gap is inserted, so
 * tan(x), 1/x and floor(x) are never joined by false vertical lines.
 */
export function sampleFunction(f: Fn, a: number, b: number, n = 1000, ySpan = 20): Curve {
  const x: (number | null)[] = [], y: (number | null)[] = [];
  let px = a, py = f(a);
  const put = (u: number | null, v: number | null) => { x.push(u); y.push(v); };
  put(px, Number.isFinite(py) ? py : null);
  for (let i = 1; i <= n; i++) {
    const cx = a + ((b - a) * i) / n, cy = f(cx);
    const jump = Math.abs(cy - py);
    if (Number.isFinite(jump) && jump > ySpan * 0.08) {
      let l = px, r = cx, fl = py, fr = cy;
      for (let k = 0; k < 28; k++) {
        const m = (l + r) / 2, fm = f(m);
        if (!Number.isFinite(fm)) { fl = -Infinity; break; }
        if (Math.abs(fm - fl) > Math.abs(fr - fm)) { r = m; fr = fm; } else { l = m; fl = fm; }
      }
      if (!Number.isFinite(fl) || Math.abs(fr - fl) > jump * 0.3) {
        if (Number.isFinite(fl)) put(l, fl);
        put(null, null);
        if (Number.isFinite(fl)) put(r, fr);
      }
    } else if (Number.isFinite(cy) !== Number.isFinite(py)) {
      // Walk to the edge of the domain so sqrt(x) really starts at 0.
      let l = px, r = cx;
      for (let k = 0; k < 40; k++) { const m = (l + r) / 2; if (Number.isFinite(f(m)) === Number.isFinite(py)) l = m; else r = m; }
      const e = Number.isFinite(py) ? l : r;
      put(e, f(e));
    }
    put(cx, Number.isFinite(cy) ? cy : null);
    px = cx; py = cy;
  }
  return { x, y };
}

/** Zero set of F(x, y) by marching squares, chained into polylines separated by gaps. */
export function implicitCurve(F: Fn, [x0, x1]: [number, number], [y0, y1]: [number, number], n = 160): Curve {
  const dx = (x1 - x0) / n, dy = (y1 - y0) / n, W = n + 1;
  // A tiny offset keeps grid nodes off the curve, where F = 0 exactly would confuse the case table.
  const ox = x0 - dx * 1.7e-5, oy = y0 - dy * 2.3e-5;
  const v = new Float64Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) v[j * W + i] = F(ox + i * dx, oy + j * dy);
  const pts = new Map<number, [number, number]>(), adj = new Map<number, number[]>();
  // Edge ids: horizontal edge from node k is 2k, vertical is 2k+1.
  const cross = (id: number, i: number, j: number, vert: boolean) => {
    if (!pts.has(id)) {
      const a = v[j * W + i], b = vert ? v[(j + 1) * W + i] : v[j * W + i + 1];
      let lo = 0, hi = 1, t = a / (a - b);
      const at = (s: number) => F(ox + (i + (vert ? 0 : s)) * dx, oy + (j + (vert ? s : 0)) * dy);
      for (let k = 0; k < 5; k++) { const m = at(t); if (m === 0 || !Number.isFinite(m)) break; if (m > 0 === a > 0) lo = t; else hi = t; t = (lo + hi) / 2; }
      // Reject poles: a sign change where |F| blows up is not a root.
      const m = Math.abs(at(t));
      if (!Number.isFinite(m) || m > 2 * Math.max(Math.abs(a), Math.abs(b))) return false;
      pts.set(id, [ox + (i + (vert ? 0 : t)) * dx, oy + (j + (vert ? t : 0)) * dy]);
    }
    return true;
  };
  const link = (a: number, b: number) => { (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * W + i, a = v[k], b = v[k + 1], c = v[k + W + 1], d = v[k + W];
    if (!Number.isFinite(a + b + c + d)) continue;
    const e: number[] = [];
    if (a > 0 !== b > 0 && cross(2 * k, i, j, false)) e.push(2 * k);
    if (b > 0 !== c > 0 && cross(2 * (k + 1) + 1, i + 1, j, true)) e.push(2 * (k + 1) + 1);
    if (d > 0 !== c > 0 && cross(2 * (k + W), i, j + 1, false)) e.push(2 * (k + W));
    if (a > 0 !== d > 0 && cross(2 * k + 1, i, j, true)) e.push(2 * k + 1);
    if (e.length === 2) link(e[0], e[1]);
    else if (e.length === 4) { // saddle cell: decide by the centre value
      const m = F(ox + (i + 0.5) * dx, oy + (j + 0.5) * dy);
      if (m > 0 === a > 0) { link(e[0], e[1]); link(e[2], e[3]); } else { link(e[0], e[3]); link(e[1], e[2]); }
    }
  }
  const out: Curve = { x: [], y: [] }, seen = new Set<number>();
  const walk = (s: number) => {
    let cur: number | undefined = s;
    const start = s;
    let prev = -1;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      const p: [number, number] = pts.get(cur)!;
      out.x.push(p[0]); out.y.push(p[1]);
      const nb: number[] = adj.get(cur)!;
      const nxt: number | undefined = nb.find((q) => !seen.has(q));
      if (nxt === undefined && nb.includes(start) && prev !== start && start !== cur) { const q = pts.get(start)!; out.x.push(q[0]); out.y.push(q[1]); }
      prev = cur; cur = nxt;
    }
    out.x.push(null); out.y.push(null);
  };
  for (const [id, nb] of adj) if (nb.length === 1 && !seen.has(id)) walk(id);
  for (const id of adj.keys()) if (!seen.has(id)) walk(id);
  return out;
}

export const linspace = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

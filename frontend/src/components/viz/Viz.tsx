'use client';
/** The interactive figures. The same components serve the Visualize page and figures inside the professor's answers. */
import { useMemo, useState } from 'react';
import { NativeSelect, Slider } from '@/components/ui/controls';
import { useT } from '@/lib/i18n';
import { numDeriv } from '@/lib/math/expr';
import { eig2 } from '@/lib/math/linalg';
import { integrate, solveAdaptive } from '@/lib/math/numeric';
import { linspace, sampleFunction } from '@/lib/math/sampling';
import { DISTRIBUTIONS } from '@/lib/math/stats';
import type { VizSpec } from '@/lib/schemas';
import { useTheme } from '@/lib/theme';
import { clamp } from '@/lib/utils';
import { Fact, FormulaField, PlayButton, Stage, useClock, useFormula } from './parts';
import { Plot, type Trace } from './Plot';

type P<K extends VizSpec['tool']> = { spec: Extract<VizSpec, { tool: K }>; compact?: boolean };
const f3 = (x: number) => (Number.isFinite(x) ? String(+x.toFixed(3)).replace('-', '−') : '–');
/** A visible range that ignores spikes near poles. */
function span(ys: (number | null)[], pad = 0.12): [number, number] {
  const v = ys.filter((y): y is number => y !== null && Number.isFinite(y)).sort((a, b) => a - b);
  if (!v.length) return [-5, 5];
  let lo = v[Math.floor(v.length * 0.03)], hi = v[Math.ceil(v.length * 0.97) - 1];
  const full = v[v.length - 1] - v[0];
  if (full < 6 * (hi - lo)) { lo = v[0]; hi = v[v.length - 1]; }
  const d = (hi - lo || 2) * pad;
  return [lo - d, hi + d];
}

function Calculus({ spec, compact }: P<'calculus'>) {
  const { t } = useT(), { pal } = useTheme(), f = useFormula(spec.f, ['x']);
  const lo = Math.min(spec.a ?? 0, spec.b ?? 2), hi = Math.max(spec.a ?? 0, spec.b ?? 2), mid = (lo + hi) / 2, half = Math.max(4, (hi - lo) * 1.2);
  const [mode, setMode] = useState<'tangent' | 'area'>('tangent'), [x, setX] = useState(spec.a ?? 1), [a, setA] = useState(lo), [b, setB] = useState(hi), [n, setN] = useState(8);
  const range: [number, number] = [mid - half, mid + half], [r0, r1] = range;
  const curve = useMemo(() => sampleFunction(f.fn, r0, r1, 600), [f.fn, r0, r1]);
  const deriv = useMemo(() => sampleFunction((u) => numDeriv(f.fn, u), r0, r1, 400), [f.fn, r0, r1]);
  const slope = numDeriv(f.fn, x), y = f.fn(x), area = useMemo(() => integrate(f.fn, a, b, 1e-7), [f.fn, a, b]);
  const h = (b - a) / n, sum = Array.from({ length: n }, (_, i) => f.fn(a + (i + 0.5) * h) * h).reduce((s, v) => s + v, 0);
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    const d: Trace[] = [{ ...curve, type: 'scatter', mode: 'lines', name: 'f(x)', line: { color: pal.series[0], width: 3 }, connectgaps: false }];
    if (mode === 'tangent') {
      d.push({ ...deriv, type: 'scatter', mode: 'lines', name: 'f′(x)', line: { color: pal.series[1], width: 2, dash: 'dot' } });
      if (Number.isFinite(y) && Number.isFinite(slope)) d.push({ x: [r0, r1], y: [y + slope * (r0 - x), y + slope * (r1 - x)], type: 'scatter', mode: 'lines', name: t('tangent'), line: { color: pal.series[2], width: 2 } }, { x: [x], y: [y], type: 'scatter', mode: 'markers', showlegend: false, marker: { size: 13, color: pal.series[2], line: { color: pal.surface, width: 2 } } });
    } else {
      d.unshift({ type: 'bar', x: Array.from({ length: n }, (_, i) => a + (i + 0.5) * h), y: Array.from({ length: n }, (_, i) => f.fn(a + (i + 0.5) * h)), width: h, name: t('rectangles'), marker: { color: pal.series[2], opacity: 0.4, line: { color: pal.series[2], width: 1 } } });
    }
    return [d, { showlegend: true, xaxis: { range: [r0, r1] }, yaxis: { range: span([...curve.y, ...(mode === 'area' ? [0] : [])]) }, bargap: 0 }];
  }, [curve, deriv, mode, x, y, slope, a, h, n, f.fn, pal, r0, r1, t]);
  return <Stage compact={compact} side={<>
    <FormulaField label="f(x) =" f={f} examples={compact ? undefined : ['x^3-3*x', 'sin(x)', 'exp(-x^2)', '1/x', 'x*ln(x)']} />
    <NativeSelect aria-label={t('What to show')} value={mode} onChange={(e) => setMode(e.target.value as 'area')} options={[['tangent', t('Derivative and tangent')], ['area', t('Integral as area')]]} />
    {mode === 'tangent' ? <><Slider label="x" value={clamp(x, r0, r1)} min={r0} max={r1} step={0.01} onChange={setX} /><Fact>f({f3(x)}) = {f3(y)}, f′({f3(x)}) = {f3(slope)}</Fact></>
      : <><Slider label="a" value={a} min={r0} max={r1} step={0.05} onChange={(v) => setA(Math.min(v, b - 0.05))} /><Slider label="b" value={b} min={r0} max={r1} step={0.05} onChange={(v) => setB(Math.max(v, a + 0.05))} /><Slider label={t('Rectangles')} value={n} min={1} max={80} step={1} onChange={setN} /><Fact>{t('Exact area')}: {f3(area)}. {t('Rectangles')}: {f3(sum)}</Fact></>}
  </>}><Plot data={data} layout={layout} label={`f(x) = ${f.text}`} onPick={mode === 'tangent' ? (u) => setX(clamp(u, r0, r1)) : undefined} /></Stage>;
}

function Matrix({ spec, compact }: P<'matrix'>) {
  const { t } = useT(), { pal } = useTheme(), [m, setM] = useState(spec.m), c = useClock(1.8);
  const e = useMemo(() => eig2(m), [m]), det = m[0][0] * m[1][1] - m[0][1] * m[1][0];
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    const s = c.t * c.t * (3 - 2 * c.t), M = [[1 + s * (m[0][0] - 1), s * m[0][1]], [s * m[1][0], 1 + s * (m[1][1] - 1)]];
    const at = (x: number, y: number) => [M[0][0] * x + M[0][1] * y, M[1][0] * x + M[1][1] * y];
    const gx: (number | null)[] = [], gy: (number | null)[] = [];
    for (let k = -8; k <= 8; k++) for (const [p, q] of [[at(k, -8), at(k, 8)], [at(-8, k), at(8, k)]]) { gx.push(p[0], q[0], null); gy.push(p[1], q[1], null); }
    const sq = [at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], arrow = (v: number[], color: string, name: string): Trace => ({ x: [0, v[0]], y: [0, v[1]], type: 'scatter', mode: 'lines+markers', name, line: { color, width: 4 }, marker: { size: [0, 13], symbol: 'arrow', angleref: 'previous', color } });
    const d: Trace[] = [{ x: gx, y: gy, type: 'scatter', mode: 'lines', hoverinfo: 'skip', showlegend: false, line: { color: pal.axis, width: 1 }, opacity: 0.6 }, { x: sq.map((p) => p[0]), y: sq.map((p) => p[1]), type: 'scatter', mode: 'lines', fill: 'toself', name: t('unit square'), line: { color: pal.series[3], width: 2 }, opacity: 0.55 }];
    if (e.real) for (const [i, v] of (e.defective ? [e.v1] : [e.v1, e.v2]).entries()) d.push({ x: [-v[0] * 12, v[0] * 12], y: [-v[1] * 12, v[1] * 12], type: 'scatter', mode: 'lines', name: `${t('eigenvector')} λ=${f3(i ? e.l2 : e.l1)}`, line: { color: pal.series[4], width: 2, dash: 'dash' } });
    d.push(arrow(at(1, 0), pal.series[0], 'i'), arrow(at(0, 1), pal.series[1], 'j'));
    return [d, { showlegend: true, xaxis: { range: [-5, 5], showgrid: false }, yaxis: { range: [-4, 4], showgrid: false, scaleanchor: 'x' } }];
  }, [m, c.t, e, pal, t]);
  return <Stage compact={compact} side={<>
    <div className="flex items-center gap-3"><PlayButton c={c} /><div className="grid flex-1 grid-cols-2 gap-2" dir="ltr">{[0, 1].flatMap((i) => [0, 1].map((j) => <input key={`${i}${j}`} type="number" step={0.5} aria-label={`${t('Row')} ${i + 1}, ${t('column')} ${j + 1}`} className="field num text-center" value={m[i][j]} onChange={(ev) => { const v = parseFloat(ev.target.value); setM(m.map((r, a) => r.map((x, b) => (a === i && b === j ? (Number.isFinite(v) ? clamp(v, -99, 99) : 0) : x)))); }} />))}</div></div>
    {!compact && <div className="flex flex-wrap gap-1.5">{([['Rotation', [[0.707, -0.707], [0.707, 0.707]]], ['Shear', [[1, 1], [0, 1]]], ['Stretch', [[2, 0], [0, 0.5]]], ['Reflection', [[0, 1], [1, 0]]], ['Projection', [[1, 0], [0, 0]]]] as [string, number[][]][]).map(([k, v]) => <button key={k} type="button" className="min-h-10 rounded-full bg-input px-3.5" onClick={() => setM(v)}>{t(k)}</button>)}</div>}
    <Fact>det = {f3(det)}. {e.real ? `λ = ${f3(e.l1)}, ${f3(e.l2)}` : `λ = ${f3(e.l1)} ± ${f3(Math.abs(e.im))}i`}</Fact>
    {!compact && <p className="text-muted">{t('The determinant is the area of the moved unit square. Vectors on a dashed line keep their direction.')}</p>}
  </>}><Plot data={data} layout={layout} label={t('Matrix transformation')} /></Stage>;
}

const WAVES: Record<string, (x: number) => number> = { square: (x) => Math.sign(Math.sin(x)), sawtooth: (x) => { const u = (((x + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return u / Math.PI - 1; }, triangle: (x) => (2 / Math.PI) * Math.asin(Math.sin(x)) };
function Fourier({ spec, compact }: P<'fourier'>) {
  const { t } = useT(), { pal } = useTheme(), [wave, setWave] = useState<string>(spec.wave === 'custom' && !spec.f ? 'square' : spec.wave), [n, setN] = useState(clamp(Math.round(spec.terms ?? 5), 1, 60)), f = useFormula(spec.f ?? 'x^2', ['x']);
  const fn = useMemo(() => (wave === 'custom' ? (x: number) => f.fn((((x + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) : WAVES[wave]), [wave, f.fn]);
  // Coefficients by the midpoint rule over one period.
  const co = useMemo(() => { const K = 4000, dx = (2 * Math.PI) / K, a = new Float64Array(61), b = new Float64Array(61); for (let i = 0; i < K; i++) { const x = -Math.PI + (i + 0.5) * dx, y = fn(x) || 0; for (let k = 0; k <= 60; k++) { a[k] += (y * Math.cos(k * x) * dx) / Math.PI; b[k] += (y * Math.sin(k * x) * dx) / Math.PI; } } return { a, b }; }, [fn]);
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    const xs = linspace(-2 * Math.PI, 2 * Math.PI, 1200), term = (k: number, x: number) => co.a[k] * Math.cos(k * x) + co.b[k] * Math.sin(k * x), sum = xs.map((x) => { let s = co.a[0] / 2; for (let k = 1; k <= n; k++) s += term(k, x); return s; }), wanted = sampleFunction(fn, -2 * Math.PI, 2 * Math.PI, 1200, 2);
    return [[{ ...wanted, type: 'scatter', mode: 'lines', name: t('function'), line: { color: pal.axis, width: 2.5 } }, { x: xs, y: xs.map((x) => term(n, x)), type: 'scatter', mode: 'lines', name: t('last term'), line: { color: pal.series[1], width: 1.5, dash: 'dot' } }, { x: xs, y: sum, type: 'scatter', mode: 'lines', name: t('partial sum'), line: { color: pal.series[0], width: 3 } }], { showlegend: true, xaxis: { range: [-2 * Math.PI, 2 * Math.PI], tickvals: [-6.2832, -3.1416, 0, 3.1416, 6.2832], ticktext: ['−2π', '−π', '0', 'π', '2π'] }, yaxis: { range: span([...sum, ...wanted.y]) } }];
  }, [co, fn, n, pal, t]);
  return <Stage compact={compact} side={<>
    <NativeSelect aria-label={t('Wave')} value={wave} onChange={(e) => setWave(e.target.value)} options={[['square', t('Square wave')], ['sawtooth', t('Sawtooth wave')], ['triangle', t('Triangle wave')], ['custom', t('Your own function on [−π, π]')]]} />
    {wave === 'custom' && <FormulaField label="f(x) =" f={f} examples={['x^2', 'abs(x)', 'exp(x)', 'x^3']} />}
    <Slider label={t('Terms')} value={n} min={1} max={60} step={1} onChange={setN} />
    <Fact>a{'₀'}/2 = {f3(co.a[0] / 2)}, a<sub>{n}</sub> = {f3(co.a[n])}, b<sub>{n}</sub> = {f3(co.b[n])}</Fact>
    {!compact && <p className="text-muted">{t('Near a jump the sum overshoots by about 9% however many terms you add. This is the Gibbs phenomenon.')}</p>}
  </>}><Plot data={data} layout={layout} label={t('Fourier series')} /></Stage>;
}

function Dist({ spec, compact }: P<'distribution'>) {
  const { t } = useT(), { pal } = useTheme(), first = spec.name in DISTRIBUTIONS ? spec.name : 'normal';
  const [name, setName] = useState(first), D = DISTRIBUTIONS[name], fit = (d: typeof D, v?: number[]) => d.params.map((p, i) => clamp(v?.[i] ?? p.value, p.min, p.max));
  const [ps, setPs] = useState(() => fit(D, spec.params)), [cut, setCut] = useState<[number, number]>([0.25, 0.75]);
  const [s0, s1] = D.support(ps), snap = (u: number) => { const x = s0 + u * (s1 - s0); return D.discrete ? Math.round(x) : x; }, a = snap(cut[0]), b = snap(cut[1]);
  const prob = D.discrete ? D.cdf(b, ps) - D.cdf(a - 1, ps) : D.cdf(b, ps) - D.cdf(a, ps);
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    if (D.discrete) { const xs = Array.from({ length: Math.round(s1 - s0) + 1 }, (_, i) => s0 + i); return [[{ type: 'bar', x: xs, y: xs.map((x) => D.pdf(x, ps)), marker: { color: xs.map((x) => (x >= a && x <= b ? pal.series[0] : pal.axis)) } }], { bargap: 0.25, xaxis: {}, yaxis: { rangemode: 'tozero' } }]; }
    const xs = linspace(s0, s1, 500), ys = xs.map((x) => { const y = D.pdf(x, ps); return Number.isFinite(y) ? Math.min(y, 50) : null; }), inside = linspace(a, b, 200);
    return [[{ x: inside, y: inside.map((x) => Math.min(D.pdf(x, ps), 50)), type: 'scatter', mode: 'lines', fill: 'tozeroy', line: { width: 0 }, fillcolor: `${pal.series[0]}66`, hoverinfo: 'skip' }, { x: xs, y: ys, type: 'scatter', mode: 'lines', line: { color: pal.series[0], width: 3 } }], { xaxis: { range: [s0, s1] }, yaxis: { range: [0, span(ys)[1]] } }];
  }, [D, ps, s0, s1, a, b, pal]);
  return <Stage compact={compact} side={<>
    <NativeSelect aria-label={t('Distribution')} value={name} onChange={(e) => { setName(e.target.value); setPs(fit(DISTRIBUTIONS[e.target.value])); }} options={Object.entries(DISTRIBUTIONS).map(([k, d]) => [k, t(d.name)] as const)} />
    {D.params.map((p, i) => <Slider key={name + p.key} label={t(p.label)} value={ps[i]} min={p.min} max={p.max} step={p.step} onChange={(v) => setPs(ps.map((q, j) => (j === i ? v : q)))} />)}
    <Slider label={t('From')} value={cut[0]} min={0} max={1} step={0.005} show={f3(a)} onChange={(v) => setCut([Math.min(v, cut[1]), cut[1]])} /><Slider label={t('To')} value={cut[1]} min={0} max={1} step={0.005} show={f3(b)} onChange={(v) => setCut([cut[0], Math.max(v, cut[0])])} />
    <Fact>P({f3(a)} ≤ X ≤ {f3(b)}) = {prob.toFixed(4)}<br />{t('Mean')} {f3(D.mean(ps))}, {t('variance')} {f3(D.variance(ps))}</Fact>
  </>}><Plot data={data} layout={layout} label={t(D.name)} /></Stage>;
}

function Surface({ spec, compact }: P<'surface'>) {
  const { t } = useT(), { pal } = useTheme(), f = useFormula(spec.f, ['x', 'y']), [r, setR] = useState(3);
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    const g = linspace(-r, r, 61), z = g.map((y) => g.map((x) => { const v = f.fn(x, y); return Number.isFinite(v) ? v : null; })), [lo, hi] = span(z.flat(), 0.02);
    return [[{ type: 'surface', x: g, y: g, z, cmin: lo, cmax: hi, colorscale: pal.seq, showscale: false, contours: { z: { show: true, usecolormap: true, project: { z: true } } } }], { scene: { xaxis: { title: { text: 'x' } }, yaxis: { title: { text: 'y' } }, zaxis: { title: { text: 'z' }, range: [lo, hi] } } }];
  }, [f.fn, r, pal]);
  return <Stage compact={compact} side={<><FormulaField label="z =" f={f} examples={compact ? undefined : ['x^2-y^2', 'sin(x)*cos(y)', 'exp(-x^2-y^2)', 'x*y', 'sin(sqrt(x^2+y^2))']} /><Slider label={t('Range')} value={r} min={0.5} max={12} step={0.5} show={`±${r}`} onChange={setR} />{!compact && <p className="text-muted">{t('Drag to turn the surface. The curves on the floor are its level curves.')}</p>}</>}><Plot data={data} layout={layout} label={`z = ${f.text}`} /></Stage>;
}

function Ode({ spec, compact }: P<'ode'>) {
  const { t } = useT(), { pal } = useTheme(), f = useFormula(spec.f, ['t', 'y']), [starts, setStarts] = useState<[number, number][]>(() => (spec.y0 ?? [1]).map((y) => [0, y])), [T, setT] = useState(6);
  const y0 = spec.y0 ?? [1], top = Math.max(3, ...y0.map((v) => Math.abs(v) * 1.6)), low = y0.every((v) => v >= 0) ? -top * 0.35 : -top;
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    const sx: (number | null)[] = [], sy: (number | null)[] = [], N = 24, M = 16, w = T / N, h = (top - low) / M;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const x = i * w, y = low + j * h, k = f.fn(x, y); if (!Number.isFinite(k)) continue; const u = 1 / Math.hypot(1 / w, k / h) * 0.38; sx.push(x - u, x + u, null); sy.push(y - u * k, y + u * k, null); }
    const d: Trace[] = [{ x: sx, y: sy, type: 'scatter', mode: 'lines', line: { color: pal.axis, width: 1.4 }, hoverinfo: 'skip' }];
    starts.forEach(([t0, v], i) => {
      const go = (end: number) => solveAdaptive((x, y) => [f.fn(x, y[0])], t0, [v], end, 1e-7, top * 20, T / 150), r = go(T), l = t0 > 0 ? go(0) : null, color = pal.series[i % 8];
      const xs = [...(l ? [...l.t].reverse() : []), ...r.t], ys = [...(l ? l.y.map((q) => q[0]).reverse() : []), ...r.y.map((q) => q[0])];
      d.push({ x: xs, y: ys, type: 'scatter', mode: 'lines', line: { color, width: 3 }, name: `y(${f3(t0)}) = ${f3(v)}` }, { x: [t0], y: [v], type: 'scatter', mode: 'markers', marker: { color, size: 10, line: { color: pal.surface, width: 2 } }, hoverinfo: 'skip' });
    });
    return [d, { xaxis: { range: [0, T], title: { text: 't' } }, yaxis: { range: [low, top] } }];
  }, [f.fn, starts, T, top, low, pal]);
  return <Stage compact={compact} side={<><FormulaField label="y′ =" f={f} examples={compact ? undefined : ['y*(1-y)', 't-y', 'sin(t)*y', '-2*y+cos(t)', 'y^2-t']} /><Slider label={t('Time span')} value={T} min={1} max={30} step={1} onChange={setT} /><div className="flex items-center justify-between gap-3"><p className="text-muted">{t('Tap the plot to add a solution through that point.')}</p><button type="button" className="min-h-10 shrink-0 rounded-full bg-input px-4" onClick={() => setStarts([])}>{t('Clear')}</button></div></>}><Plot data={data} layout={layout} label={`y' = ${f.text}`} onPick={(x, y) => setStarts((s) => [...s.slice(-11), [clamp(x, 0, T), y]])} /></Stage>;
}

function VField({ spec, compact }: P<'field'>) {
  const { t } = useT(), { pal } = useTheme(), p = useFormula(spec.p, ['x', 'y']), q = useFormula(spec.q, ['x', 'y']), [at, setAt] = useState<[number, number]>([1, 0.5]), R = 3;
  const div = numDeriv((x) => p.fn(x, at[1]), at[0]) + numDeriv((y) => q.fn(at[0], y), at[1]), curl = numDeriv((x) => q.fn(x, at[1]), at[0]) - numDeriv((y) => p.fn(at[0], y), at[1]);
  const [data, layout] = useMemo((): [Trace[], Trace] => {
    const N = 15, cell = (2 * R) / N, pts: { x: number; y: number; u: number; v: number; s: number }[] = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = -R + (i + 0.5) * cell, y = -R + (j + 0.5) * cell, u = p.fn(x, y), v = q.fn(x, y), s = Math.hypot(u, v); if (Number.isFinite(s)) pts.push({ x, y, u, v, s }); }
    const max = pts.map((k) => k.s).sort((a, b) => a - b)[Math.floor(pts.length * 0.95)] || 1, bins = 5, d: Trace[] = [];
    // Five length classes, one trace each, so colour can follow speed.
    for (let b = 0; b < bins; b++) {
      const X: (number | null)[] = [], Y: (number | null)[] = [], S: number[] = [];
      for (const k of pts) { if (!k.s || Math.min(bins - 1, Math.floor((k.s / max) * bins)) !== b) continue; const l = (0.35 + 0.55 * Math.min(1, k.s / max)) * cell / 2 / k.s; X.push(k.x - k.u * l, k.x + k.u * l, null); Y.push(k.y - k.v * l, k.y + k.v * l, null); S.push(0, 8, 0); }
      d.push({ x: X, y: Y, type: 'scatter', mode: 'lines+markers', hoverinfo: 'skip', line: { color: pal.seq[pal.dark ? b : Math.min(4, b + 1)][1], width: 1.8 }, marker: { symbol: 'arrow', angleref: 'previous', size: S, color: pal.seq[pal.dark ? b : Math.min(4, b + 1)][1] } });
    }
    const flow = (end: number) => solveAdaptive((_, y) => [p.fn(y[0], y[1]), q.fn(y[0], y[1])], 0, [...at], end, 1e-6, 12, 0.08), l = flow(-12), r = flow(12), path = [...l.y.slice(1).reverse(), ...r.y];
    d.push({ x: path.map((k) => k[0]), y: path.map((k) => k[1]), type: 'scatter', mode: 'lines', line: { color: pal.series[1], width: 3 }, hoverinfo: 'skip' }, { x: [at[0]], y: [at[1]], type: 'scatter', mode: 'markers', marker: { size: 12, color: pal.series[1], line: { color: pal.surface, width: 2 } }, hoverinfo: 'skip' });
    return [d, { xaxis: { range: [-R * 1.4, R * 1.4] }, yaxis: { range: [-R, R], scaleanchor: 'x' } }];
  }, [p.fn, q.fn, at, pal]);
  return <Stage compact={compact} side={<><FormulaField label="P =" f={p} /><FormulaField label="Q =" f={q} />{!compact && <div className="flex flex-wrap gap-1.5">{[['Rotation', '-y', 'x'], ['Source', 'x', 'y'], ['Saddle', 'x', '-y'], ['Pendulum', 'y', '-sin(x)'], ['Spiral', '-y-0.3*x', 'x-0.3*y']].map(([k, a, b]) => <button key={k} type="button" className="min-h-10 rounded-full bg-input px-3.5" onClick={() => { p.setText(a); q.setText(b); }}>{t(k)}</button>)}</div>}<Fact>({f3(at[0])}, {f3(at[1])}): div = {f3(div)}, curl = {f3(curl)}</Fact><p className="text-muted">{t('Tap the plot to drop a particle and follow the field.')}</p></>}><Plot data={data} layout={layout} label={`(${p.text}, ${q.text})`} onPick={(x, y) => setAt([x, y])} /></Stage>;
}

export const VIZ_TOOLS: { id: VizSpec['tool']; name: string; start: VizSpec }[] = [
  { id: 'calculus', name: 'Calculus graphs', start: { tool: 'calculus', f: 'x^3-3*x', a: 0, b: 2 } }, { id: 'matrix', name: 'Matrix transformation', start: { tool: 'matrix', m: [[2, 1], [1, 2]] } },
  { id: 'fourier', name: 'Fourier series', start: { tool: 'fourier', wave: 'square', terms: 5 } }, { id: 'distribution', name: 'Probability distributions', start: { tool: 'distribution', name: 'normal' } },
  { id: 'surface', name: '3D surfaces', start: { tool: 'surface', f: 'sin(x)*cos(y)' } }, { id: 'ode', name: 'Differential equations', start: { tool: 'ode', f: 'y*(1-y)', y0: [0.1, 1.8] } }, { id: 'field', name: 'Vector fields', start: { tool: 'field', p: 'y', q: '-sin(x)' } },
];
export function Viz({ spec, compact }: { spec: VizSpec; compact?: boolean }) {
  switch (spec.tool) {
    case 'calculus': return <Calculus spec={spec} compact={compact} />;
    case 'matrix': return <Matrix spec={spec} compact={compact} />;
    case 'fourier': return <Fourier spec={spec} compact={compact} />;
    case 'distribution': return <Dist spec={spec} compact={compact} />;
    case 'surface': return <Surface spec={spec} compact={compact} />;
    case 'ode': return <Ode spec={spec} compact={compact} />;
    case 'field': return <VField spec={spec} compact={compact} />;
  }
}

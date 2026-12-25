'use client';
/** Themed Plotly wrapper: loaded only when a figure appears, updated in place, resized with its box. */
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { useTheme, type Palette } from '@/lib/theme';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Trace = Record<string, any>;
let lib: Promise<any> | null = null;
const load = () => (lib ??= import('plotly.js-dist-min').then((m: any) => m.default ?? m, (e) => { lib = null; throw e; }));
const FONT = '"Anek Latin Variable", "Anek Bangla Variable", sans-serif';

function themed(layout: Trace, pal: Palette): Trace {
  const axis = (a: Trace = {}) => ({ gridcolor: pal.grid, zerolinecolor: pal.axis, zerolinewidth: 1.4, linecolor: pal.axis, automargin: true, tickfont: { color: pal.soft, size: 12 }, ...a });
  const out: Trace = {
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { family: FONT, color: pal.ink, size: 13 }, colorway: pal.series, margin: { l: 36, r: 10, t: 8, b: 30 },
    dragmode: 'pan', hovermode: 'closest', showlegend: false, uirevision: 'keep', hoverlabel: { bgcolor: pal.surface, bordercolor: pal.axis, font: { family: FONT, color: pal.ink } },
    ...layout, legend: { orientation: 'h', x: 0, y: 1, yanchor: 'bottom', bgcolor: 'rgba(0,0,0,0)', font: { color: pal.ink }, ...layout.legend },
    xaxis: axis(layout.xaxis), yaxis: axis(layout.yaxis),
  };
  if (layout.scene) {
    const s = (a: Trace = {}) => ({ gridcolor: pal.grid, zerolinecolor: pal.axis, showbackground: false, color: pal.soft, ...a });
    out.scene = { camera: { eye: { x: 1.5, y: -1.6, z: 1.05 } }, aspectmode: 'cube', ...layout.scene, xaxis: s(layout.scene.xaxis), yaxis: s(layout.scene.yaxis), zaxis: s(layout.scene.zaxis) };
    out.margin = { l: 0, r: 0, t: 0, b: 0 }; out.dragmode = 'turntable';
  }
  return out;
}

export function Plot({ data, layout, label, onPick }: { data: Trace[]; layout: Trace; label: string; onPick?: (x: number, y: number) => void }) {
  const { pal } = useTheme(), { t } = useT();
  const box = useRef<HTMLDivElement>(null), P = useRef<any>(null), pick = useRef(onPick);
  const [ready, setReady] = useState(false), [fail, setFail] = useState(false);
  useEffect(() => { pick.current = onPick; });
  useEffect(() => {
    let on = true;
    load().then((p) => { if (on) { P.current = p; setReady(true); } }, () => { if (on) setFail(true); });
    return () => { on = false; };
  }, []);
  useEffect(() => {
    const el = box.current as any;
    if (!ready || !el) return;
    const first = !el._fullLayout;
    P.current.react(el, data, themed(layout, pal), { displaylogo: false, displayModeBar: false, scrollZoom: false, doubleClick: 'reset' }).then(() => {
      if (first) el.addEventListener('click', (e: MouseEvent) => {
        const f = el._fullLayout;
        if (!pick.current || !f?.xaxis?._length) return;
        const r = el.getBoundingClientRect(), x = f.xaxis.p2d(e.clientX - r.left - f.xaxis._offset), y = f.yaxis.p2d(e.clientY - r.top - f.yaxis._offset);
        if (Number.isFinite(x) && Number.isFinite(y)) pick.current(x, y);
      });
    }).catch(() => setFail(true));
  }, [ready, data, layout, pal]);
  useEffect(() => {
    const el = box.current, p = P.current;
    if (!ready || !el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if ((el as any)._fullLayout && el.offsetWidth) p.Plots.resize(el); }); });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); p.purge(el); };
  }, [ready]);
  return <div className="relative h-full w-full" role="img" aria-label={label}>
    <div ref={box} className="h-full w-full" />
    {(!ready || fail) && <p className="absolute inset-0 grid place-items-center p-4 text-center text-muted">{t(fail ? 'The chart did not load. Check your connection and reload.' : 'Loading the chart…')}</p>}
  </div>;
}

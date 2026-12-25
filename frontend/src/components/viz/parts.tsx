'use client';
import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';
import { tryCompile, type Fn } from '@/lib/math/expr';

/** A formula field that keeps the last valid function while the student types. */
export function useFormula(initial: string, vars: string[]) {
  const [text, setText] = useState(initial), key = vars.join();
  const r = useMemo(() => tryCompile(text, key.split(',')), [text, key]);
  const last = useRef<Fn>(() => NaN);
  const fn = r.ok ? r.value.fn : null;
  useEffect(() => { if (fn) last.current = fn; }, [fn]);
  return { text, setText, fn: fn ?? last.current, error: r.ok ? '' : r.error };
}
export function FormulaField({ label, f, examples }: { label: string; f: ReturnType<typeof useFormula>; examples?: string[] }) {
  const { t } = useT();
  return <div><label className="flex items-center gap-2"><span className="num shrink-0 font-medium">{label}</span>
    <input className="field font-mono !text-[16px]" dir="ltr" value={f.text} onChange={(e) => f.setText(e.target.value)} spellCheck={false} autoCapitalize="off" aria-invalid={!!f.error} /></label>
    {f.error && <p className="mt-1 text-[15px] text-bad">{t('Check this formula')}: {f.error}</p>}
    {examples && <div className="no-bar scroll mt-2 flex gap-1.5">{examples.map((x) => <button key={x} type="button" onClick={() => f.setText(x)} className="shrink-0 rounded-full bg-input px-3 py-1.5 font-mono text-[14px]">{x}</button>)}</div>}
  </div>;
}
/** An animation clock from 0 to 1 that rests for viewers who prefer less motion. */
export function useClock(seconds: number, start = 1): { t: number; on: boolean; toggle: () => void; set: (t: number) => void } {
  const [t, setT] = useState(start), [on, setOn] = useState(false), now = useRef(start);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now();
    const tick = (ms: number) => {
      now.current = Math.min(1, now.current + Math.min(100, ms - last) / 1000 / seconds); last = ms; setT(now.current);
      if (now.current < 1) raf = requestAnimationFrame(tick); else setOn(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, seconds]);
  return { t, on, toggle: () => { if (!on && now.current >= 1) now.current = 0; setOn(!on); }, set: (x) => { now.current = x; setT(x); } };
}
export function PlayButton({ c }: { c: ReturnType<typeof useClock> }) {
  const { t } = useT();
  return <Button size="icon" onClick={c.toggle} aria-label={t(c.on ? 'Pause' : 'Play')}>{c.on ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</Button>;
}
export function Stage({ children, compact, side }: { children: ReactNode; compact?: boolean; side: ReactNode }) {
  return <div className={compact ? 'space-y-3' : 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]'}><div className={compact ? 'h-72 sm:h-80' : 'glass h-[min(58dvh,560px)] p-2'}>{children}</div><div className={compact ? 'no-print space-y-3' : 'no-print glass space-y-4 self-start p-5'}>{side}</div></div>;
}
export const Fact = ({ children }: { children: ReactNode }) => <p className="num rounded-2xl bg-input px-4 py-2.5">{children}</p>;

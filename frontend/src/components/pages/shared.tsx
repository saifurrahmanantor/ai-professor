'use client';
import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/feedback';
import { useT } from '@/lib/i18n';
import { canListen, listen, type Listening } from '@/lib/platform';
import { languageCode, useProfile } from '@/lib/profile';
import { errorText, isAbort } from '@/lib/utils';

/** Microphone button that types what it hears. */
export function MicButton({ onText, disabled }: { onText: (t: string, done: boolean) => void; disabled?: boolean }) {
  const { t } = useT(), p = useProfile(), [on, setOn] = useState(false), [can, setCan] = useState(false), l = useRef<Listening | null>(null);
  useEffect(() => { setCan(canListen()); return () => l.current?.stop(); }, []);
  if (!can) return null;
  const start = () => { setOn(true); l.current = listen(languageCode(p.language), { text: (x) => onText(x, false), end: (x, err) => { setOn(false); if (err) toast(t(err)); if (x) onText(x, true); } }); };
  return <Button variant={on ? 'default' : 'ghost'} size="icon" disabled={disabled} onClick={() => (on ? l.current?.stop() : start())} aria-label={t(on ? 'Stop listening' : 'Speak')}>{on ? <Square fill="currentColor" /> : <Mic />}</Button>;
}

/** Run one request at a time, with a busy flag, an error text and cancel on leaving the page. */
export function useTask() {
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);
  const run = async (label: string, job: (signal: AbortSignal) => Promise<void>) => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c; setBusy(label); setError('');
    try { await job(c.signal); } catch (e) { if (!isAbort(e) && ctl.current === c) setError(errorText(e)); } finally { if (ctl.current === c) { ctl.current = null; setBusy(''); } }
  };
  return { busy, error, run, setError, cancel: () => ctl.current?.abort() };
}
export const minutesText = (seconds: number, t: (k: string, v?: Record<string, number>) => string): string => { const m = Math.round(seconds / 60); return m < 60 ? t('{m} min', { m }) : t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 }); };

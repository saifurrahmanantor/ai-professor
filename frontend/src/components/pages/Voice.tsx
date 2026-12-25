'use client';
import { m } from 'framer-motion';
import { Mic, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Input, NativeSelect, Slider, Switch } from '@/components/ui/controls';
import { ErrorNote } from '@/components/ui/feedback';
import { Prose } from '@/components/ui/prose';
import { earn } from '@/lib/activity';
import { askText } from '@/lib/ai';
import { history, says, startConversation } from '@/lib/chat';
import { useT } from '@/lib/i18n';
import { Link } from '@/lib/nav';
import { canListen, canSpeak, listen, speak, stopSpeaking, type Listening } from '@/lib/platform';
import { languageCode, LANGUAGES, saveProfile, useProfile } from '@/lib/profile';
import { speakable } from '@/lib/speakable';
import { patch, read, useItem } from '@/lib/store';
import { cn, errorText, isAbort } from '@/lib/utils';

type State = 'idle' | 'listening' | 'thinking' | 'speaking';
export function Voice() {
  const { t } = useT(), p = useProfile(), [state, setState] = useState<State>('idle'), [heard, setHeard] = useState(''), [error, setError] = useState(''), [hands, setHands] = useState(true), [typed, setTyped] = useState(''), [can, setCan] = useState(true);
  const [id, setId] = useState(''), c = useItem('conversation', id), mic = useRef<Listening | null>(null), ctl = useRef<AbortController | null>(null), run = useRef(0), code = languageCode(p.language);
  const settings = useRef({ hands, rate: p.voiceRate, code });
  useEffect(() => { settings.current = { hands, rate: p.voiceRate, code }; });
  const halt = useCallback(() => { run.current++; mic.current?.stop(); ctl.current?.abort(); stopSpeaking(); setState('idle'); setHeard(''); }, []);
  useEffect(() => { setCan(canListen()); return halt; }, [halt]);
  const answer = async (question: string) => {
    const mine = ++run.current, talk = id || startConversation({ title: question.slice(0, 60) });
    setId(talk); setHeard(''); setError(''); setState('thinking');
    ctl.current = new AbortController();
    try {
      const past = history(read('conversation', talk)?.messages ?? [], 16_000);
      patch('conversation', talk, (d) => ({ messages: [...d.messages, says('user', question)] }));
      const { text } = await askText('voice', { ask: question, history: past, signal: ctl.current.signal });
      patch('conversation', talk, (d) => ({ messages: [...d.messages, says('assistant', text)] }));
      earn('question');
      if (mine !== run.current) return;
      setState('speaking');
      const s = settings.current;
      if (canSpeak()) await speak(speakable(text, s.code), s.code, s.rate);
      if (mine !== run.current) return;
      setState('idle');
      if (settings.current.hands && canListen()) hear();
    } catch (e) { if (mine === run.current) { setState('idle'); if (!isAbort(e)) setError(errorText(e)); } }
  };
  const hear = () => {
    const mine = ++run.current;
    stopSpeaking(); setError(''); setHeard(''); setState('listening');
    mic.current = listen(settings.current.code, { text: setHeard, end: (x, err) => { if (mine !== run.current) return; if (x) void answer(x); else { setState('idle'); if (err) setError(err); } } });
  };
  const last = c?.messages.slice(-6) ?? [], label = { idle: 'Tap and speak', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking. Tap to stop.' }[state];
  return <div><PageTitle title={t('Voice professor')} about={t('Ask out loud and hear the answer.')} />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="flex min-h-[56dvh] flex-col items-center justify-between gap-6 p-6">
        <div className="w-full max-w-2xl space-y-4">{last.map((x, i) => x.role === 'user' ? <p key={i} dir="auto" className="ms-auto w-fit max-w-[85%] rounded-[20px] bg-primary px-4 py-2 text-on-primary">{x.content}</p> : <Prose key={i} className="text-[19px]">{x.content}</Prose>)}{heard && <p dir="auto" className="text-center text-[22px]">{heard}</p>}<ErrorNote text={error} /></div>
        <div className="flex flex-col items-center gap-4">
          {can && <button type="button" aria-label={t(label)} onClick={() => (state === 'idle' ? hear() : state === 'listening' ? mic.current?.stop() : halt())} className="relative grid size-28 place-items-center rounded-full bg-primary text-on-primary shadow-xl">
            {(state === 'listening' || state === 'speaking') && <span aria-hidden className="absolute inset-0 rounded-full bg-primary [animation:pulse-ring_1.5s_ease-out_infinite]" />}
            <m.span className="relative" animate={{ scale: state === 'thinking' ? [1, 0.85, 1] : 1 }} transition={{ repeat: state === 'thinking' ? Infinity : 0, duration: 1.1 }}>{state === 'idle' || state === 'listening' ? <Mic size={42} /> : <Square size={34} fill="currentColor" />}</m.span></button>}
          <p aria-live="polite" className={cn('text-[18px]', state === 'idle' && 'text-muted')}>{can ? t(label) : t('This browser cannot listen. Type your question and the professor will read the answer aloud.')}</p>
          <form className="flex w-full max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { void answer(typed.trim()); setTyped(''); } }}><Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('Or type here')} aria-label={t('Your question')} /><Button type="submit" variant="outline" disabled={!typed.trim() || state === 'thinking'}>{t('Ask')}</Button></form>
        </div>
      </Card>
      <Card className="space-y-5 self-start"><label className="block"><span className="mb-1.5 block font-medium">{t('Language')}</span><NativeSelect value={p.language} onChange={(e) => saveProfile({ language: e.target.value })} options={LANGUAGES.map((l) => [l.name, l.native] as const)} /></label>
        <Slider label={t('Speaking speed')} value={p.voiceRate} min={0.6} max={1.6} step={0.1} show={`${p.voiceRate.toFixed(1)}×`} onChange={(v) => saveProfile({ voiceRate: v })} />
        <Switch label={t('Keep the conversation going')} hint={t('Listen again after each answer.')} checked={hands} onCheckedChange={setHands} />
        {c && c.messages.length > 0 && <Button asChild variant="outline" className="w-full"><Link href={`/chat/${id}`}>{t('Continue in writing')}</Link></Button>}
        <p className="text-muted">{t('The voices come from your device. Bangla needs a Bangla voice installed.')}</p></Card>
    </div></div>;
}

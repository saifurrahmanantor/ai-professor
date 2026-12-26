'use client';
import { Download, KeyRound, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageTitle } from '@/components/shell/Shell';
import { Button } from '@/components/ui/button';
import { Card, Chip, Field, Input, NativeSelect, Slider, Switch } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { toast } from '@/components/ui/feedback';
import { useWho } from '@/lib/auth';
import { geminiKey, onGeminiKeyChange, removeGeminiKey, saveGeminiKey, testGeminiKey } from '@/lib/gemini';
import { useT } from '@/lib/i18n';
import { api, saveFile } from '@/lib/platform';
import { LANGUAGES, saveProfile, useProfile } from '@/lib/profile';
import { deleteLocalFile, list, wipeSpace } from '@/lib/store';
import type { Kind, Level } from '@/lib/types';
import { dayKey, errorText } from '@/lib/utils';
import { LEVELS } from './Chat';

const KINDS: Kind[] = ['profile', 'conversation', 'note', 'deck', 'quiz', 'topic', 'day', 'event', 'goal', 'mindmap', 'doc', 'homework', 'review'];

/** The free professor: your own Google Gemini key, stored only in this browser. */
function GeminiCard() {
  const { t } = useT(), [saved, setSaved] = useState(false), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  useEffect(() => { const read = () => setSaved(geminiKey().length > 0); read(); return onGeminiKeyChange(read); }, []);
  const connect = async () => {
    const key = draft.trim();
    if (!key) return;
    setBusy(true); setNote('');
    try { await testGeminiKey(key); saveGeminiKey(key); setDraft(''); setNote(t('Connected. The professor can answer now.')); }
    catch (e) { setNote(t(errorText(e))); }
    finally { setBusy(false); }
  };
  return <Card className="space-y-4"><h2 className="flex items-center gap-2 text-xl"><KeyRound size={20} />{t('Free AI professor (Gemini)')}</h2>
    <p className="text-muted">{t('This site has no server, so the professor answers with your own free Google Gemini key. It costs nothing and needs no card. The key is stored only in this browser and is sent only to Google.')}</p>
    <ol className="list-decimal space-y-1 ps-5 text-muted">
      <li>{t('Open Google AI Studio and sign in with your Google account.')} <a className="font-medium text-primary underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a></li>
      <li>{t('Choose “Create API key” and copy the key.')}</li>
      <li>{t('Paste it below and choose “Connect”.')}</li>
    </ol>
    {saved
      ? <div className="flex flex-wrap items-center gap-2"><span className="rounded-2xl bg-input px-4 py-2 font-medium">{t('A Gemini key is saved in this browser.')}</span><Button variant="outline" onClick={() => { removeGeminiKey(); setNote(t('The key was removed from this browser.')); }}>{t('Remove key')}</Button></div>
      : <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void connect(); }}><Input className="min-w-56 flex-1" type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('Paste your free Gemini API key')} aria-label={t('Paste your free Gemini API key')} /><Button type="submit" disabled={busy || !draft.trim()}>{busy ? t('Checking…') : t('Connect')}</Button></form>}
    {note && <p role="status">{note}</p>}
    <p className="text-muted">{t('The free tier has daily and per-minute limits. If the professor says the limit is used up, wait a little, or come back tomorrow. On the free tier Google may use your questions to improve its products, so do not paste secrets.')}</p></Card>;
}
export function Settings() {
  const { t } = useT(), p = useProfile(), who = useWho(), [bye, setBye] = useState(false), [note, setNote] = useState('');
  const save = () => saveFile(`ai-professor-${dayKey()}.json`, new Blob([JSON.stringify(Object.fromEntries(KINDS.map((k) => [k, list(k)])), null, 1)], { type: 'application/json' })).catch((e) => toast(t(errorText(e))));
  const wipe = async () => { try { if (who.id) await api('/api/account', { method: 'DELETE' }); for (const d of list('doc')) { await deleteLocalFile(`${d.id}/pages`); await deleteLocalFile(`${d.id}/file`); } await wipeSpace(); setBye(false); toast(t('Everything was deleted.')); } catch (e) { toast(t(errorText(e))); } };
  return <div className="mx-auto max-w-3xl"><PageTitle title={t('Settings')} /><div className="space-y-4">
    <GeminiCard />
    <Card className="space-y-4"><h2 className="text-xl">{t('About you')}</h2><div className="grid gap-4 sm:grid-cols-2"><Field label={t('Name')}><Input key={`n${p.name}`} defaultValue={p.name} maxLength={60} onBlur={(e) => saveProfile({ name: e.target.value.trim() })} /></Field><Field label={t('What you study')}><Input key={`f${p.field}`} defaultValue={p.field} maxLength={160} placeholder={t('For example: applied mathematics, 3rd year')} onBlur={(e) => saveProfile({ field: e.target.value.trim() })} /></Field></div>
      <div><p className="mb-2 font-medium">{t('Explain things for this level')}</p><div className="flex flex-wrap gap-2">{LEVELS.map(([v, l]) => <Chip key={v} on={p.level === v} onClick={() => saveProfile({ level: v as Level })}>{t(l)}</Chip>)}</div></div></Card>
    <Card className="space-y-4"><h2 className="text-xl">{t('Languages')}</h2><div className="grid gap-4 sm:grid-cols-2"><Field label={t('The app')}><NativeSelect value={p.uiLang} onChange={(e) => saveProfile({ uiLang: e.target.value as 'en' })} options={[['en', 'English'], ['bn', 'বাংলা']]} /></Field><Field label={t('The professor answers in')}><NativeSelect value={p.language} onChange={(e) => saveProfile({ language: e.target.value })} options={LANGUAGES.map((l) => [l.name, l.native] as const)} /></Field></div><Slider label={t('Speaking speed')} value={p.voiceRate} min={0.6} max={1.6} step={0.1} show={`${p.voiceRate.toFixed(1)}×`} onChange={(v) => saveProfile({ voiceRate: v })} /></Card>
    <Card><Slider label={t('Daily study goal')} value={p.dailyMinutes} min={10} max={300} step={5} show={t('{m} min', { m: p.dailyMinutes })} onChange={(v) => saveProfile({ dailyMinutes: v })} /></Card>
    <Card className="space-y-4"><Switch label={t('Remember what helps me learn')} hint={t('After a few exchanges the professor notes what you study, what was hard and how you like explanations.')} checked={p.remember} onCheckedChange={(v) => saveProfile({ remember: v })} />
      {p.remember && <><ul className="space-y-1.5">{p.notes.map((x, i) => <li key={x} className="flex items-center gap-2 rounded-2xl bg-input py-1 pe-1 ps-4"><span className="flex-1 py-1">{x}</span><Button variant="ghost" size="iconSm" aria-label={t('Forget this')} onClick={() => saveProfile({ notes: p.notes.filter((_, k) => k !== i) })}><X /></Button></li>)}</ul><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) saveProfile({ notes: [...p.notes, note.trim().slice(0, 200)].slice(-15) }); setNote(''); }}><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Add something the professor should know')} aria-label={t('Add something the professor should know')} /><Button type="submit" variant="outline">{t('Add')}</Button></form></>}</Card>
    <Card className="space-y-3"><h2 className="text-xl">{t('Your data')}</h2><p className="text-muted">{t(who.id ? 'Your data is on this device and in your account. PDF files stay on the device where you added them.' : 'Your data is only in this browser. PDF files never leave this device, but their text and page pictures are sent to the AI when you ask about them.')}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={save}><Download />{t('Download my data')}</Button><Button variant="danger" onClick={() => setBye(true)}><Trash2 />{t('Delete everything')}</Button></div></Card></div>
    <Dialog open={bye} onOpenChange={setBye} title={t('Delete everything?')}><p>{t('Conversations, notes, quizzes, documents and progress are deleted for good. This cannot be undone.')}</p><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBye(false)}>{t('Keep it')}</Button><Button onClick={wipe}>{t('Delete everything')}</Button></div></Dialog></div>;
}

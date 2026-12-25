'use client';
/** Speech to text with the browser's own recogniser. */
interface Recognition { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
type Win = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
export const canListen = (): boolean => typeof window !== 'undefined' && !!((window as Win).SpeechRecognition ?? (window as Win).webkitSpeechRecognition);
export interface Listening { stop: () => void }
/** Turn one spoken turn into text. Ends by itself after a pause. */
export function listen(lang: string, on: { text: (t: string) => void; end: (t: string, error: string) => void }): Listening {
  const R = (window as Win).SpeechRecognition ?? (window as Win).webkitSpeechRecognition;
  if (!R) { on.end('', 'This browser cannot listen. Use Chrome, Edge or Safari, or type instead.'); return { stop() {} }; }
  const r = new R();
  let heard = '', error = '';
  r.lang = lang; r.interimResults = true; r.continuous = false;
  // Rebuild from all results: some Android versions repeat earlier words in each event.
  r.onresult = (e) => { heard = Array.from(e.results, (x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); on.text(heard); };
  r.onerror = (e) => { error = { 'not-allowed': 'Microphone access was refused. Allow it in the browser settings, or type instead.', 'service-not-allowed': 'Voice input is not available here. Type instead.', 'audio-capture': 'No microphone was found.', network: 'Voice input needs an internet connection.', 'language-not-supported': 'This browser cannot understand speech in that language.' }[e.error] ?? ''; };
  r.onend = () => on.end(heard, error);
  try { r.start(); } catch { on.end('', 'Voice input could not start. Try again.'); }
  return { stop: () => r.stop() };
}


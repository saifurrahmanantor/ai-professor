/** Calendar files (RFC 5545) and Google Calendar links. Times are the student's local, floating times. */
import type { PlanEvent } from './types';
import { addDays } from './utils';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines may hold at most 75 bytes; longer ones continue after a space. Never cut a character in half. */
function fold(line: string): string {
  const enc = new TextEncoder();
  let out = '', size = 0;
  for (const ch of line) { const n = enc.encode(ch).length; if (size + n > 74) { out += '\r\n '; size = 1; } out += ch; size += n; }
  return out;
}
const compact = (d: string) => d.replace(/-/g, '');
function span(e: PlanEvent): [string, string] {
  if (e.type !== 'study' && !e.time) return [compact(e.date), compact(addDays(e.date, 1))];
  const [h, m] = (e.time || '09:00').split(':').map(Number), end = h * 60 + m + (e.minutes || 60);
  const f = (d: string, t: number) => `${compact(d)}T${String(Math.floor(t / 60)).padStart(2, '0')}${String(t % 60).padStart(2, '0')}00`;
  return [f(e.date, h * 60 + m), f(end >= 1440 ? addDays(e.date, 1) : e.date, end % 1440)];
}
export function toIcs(events: (PlanEvent & { id: string })[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AI Professor//Study planner//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    const [a, b] = span(e), v = a.includes('T') ? '' : ';VALUE=DATE';
    lines.push('BEGIN:VEVENT', `UID:${e.id}@ai-professor`, `DTSTAMP:${stamp}`, `DTSTART${v}:${a}`, `DTEND${v}:${b}`, `SUMMARY:${esc(e.title)}`);
    if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
    for (const before of e.type === 'study' ? ['-PT10M'] : ['-P1D', '-P3D']) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${before}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
export const googleLink = (e: PlanEvent): string => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: span(e).join('/'), details: e.note ?? '' })}`;

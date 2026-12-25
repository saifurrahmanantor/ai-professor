/** The same prompt text as backend/app/ai.py. Both are tested against backend/tests/prompt_cases.json. */
import P from '../../../backend/app/prompts.json';
import type { AIBody } from '../../src/lib/platform';

type Task = { system: string; json?: boolean; shape?: string; figures?: boolean };
const tasks = P.tasks as Record<string, Task>, levels = P.levels as Record<string, string>, languages = P.languages as Record<string, string>;

export function instructions(b: AIBody): string {
  const t = tasks[b.task], parts = [P.persona, `Your task now: ${t.system}`];
  if (t.figures) parts.push(P.viz);
  parts.push(levels[b.level], P.language.replaceAll('{language}', b.language));
  if (languages[b.language]) parts.push(languages[b.language]);
  if (t.json) parts.push(`${P.json}\nShape: ${t.shape}`);
  if (b.student) parts.push(`<student>\n${b.student}\n</student>`);
  return parts.join('\n\n');
}
export function lastMessage(b: AIBody): string {
  const out = `${b.material ? `<material>\n${b.material}\n</material>\n\n` : ''}${b.work ? `<work>\n${b.work}\n</work>\n\n` : ''}${b.messages[b.messages.length - 1].content}`;
  return tasks[b.task].json ? `${out}\n\nReply as JSON.` : out;
}

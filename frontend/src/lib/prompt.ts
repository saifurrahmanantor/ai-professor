/** The same prompt text as backend/app/ai.py. Both are tested against backend/tests/prompt_cases.json.
 * prompts.json here is a copy of backend/app/prompts.json so the static site can build prompts
 * in the browser; the prompt test fails if the two drift apart. */
import P from './prompts.json';
import type { AIBody } from './platform';

export type Task = { system: string; json?: boolean; shape?: string; figures?: boolean; max?: number };
const tasks = P.tasks as Record<string, Task>, levels = P.levels as Record<string, string>, languages = P.languages as Record<string, string>;

export const taskOf = (name: string): Task | undefined => tasks[name];

export function instructions(b: AIBody): string {
  const t = tasks[b.task], parts = [P.persona, `Your task now: ${t.system}`];
  if (t.figures) parts.push(P.viz);
  parts.push(levels[b.level], P.language.replace(/\{language\}/g, b.language));
  if (languages[b.language]) parts.push(languages[b.language]);
  if (t.json) parts.push(`${P.json}\nShape: ${t.shape}`);
  if (b.student) parts.push(`<student>\n${b.student}\n</student>`);
  return parts.join('\n\n');
}
export function lastMessage(b: AIBody): string {
  const out = `${b.material ? `<material>\n${b.material}\n</material>\n\n` : ''}${b.work ? `<work>\n${b.work}\n</work>\n\n` : ''}${b.messages[b.messages.length - 1].content}`;
  return tasks[b.task].json ? `${out}\n\nReply as JSON.` : out;
}

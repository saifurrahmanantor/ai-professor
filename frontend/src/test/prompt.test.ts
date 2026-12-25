import { expect, it } from 'vitest';
import cases from '../../../backend/tests/prompt_cases.json';
import { instructions, lastMessage } from '../../scripts/preview/prompt';
import type { AIBody } from '@/lib/platform';

it('builds the same prompts as the backend', () => {
  expect(cases.length).toBeGreaterThan(15);
  for (const c of cases) { expect(instructions(c.request as AIBody)).toBe(c.instructions); expect(lastMessage(c.request as AIBody)).toBe(c.last); }
});

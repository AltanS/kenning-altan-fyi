/** What the judges said, one JSON line for every transcript. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';

export const JUDGES = ['anthropic/claude-opus-5.6', 'openai/gpt-6.2-sol'];

export const verdictSchema = z.strictObject({
  /** "model|way|record key". A planted transcript starts with "planted|". */
  ref: z.string(),
  set: z.enum(['single', 'talks']),
  lang: z.enum(LANGS),
  /** The turns that were judged, by their number from 1, and those of them that are not fine. */
  judged: z.array(z.number()),
  flagged: z.array(z.strictObject({ turn: z.number(), verdict: z.enum(['odd', 'wrong']), note: z.string() })),
  goOn: z.number().optional(),
  level: z.number().optional(),
});
export type Verdict = z.infer<typeof verdictSchema>;

export const judgedPath = (out: string, set: string, judge: string) =>
  join(out, 'judged', `${set}__${judge.replaceAll('/', '_')}.jsonl`);

export const readVerdicts = (path: string): Verdict[] =>
  existsSync(path) ?
    readFileSync(path, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => verdictSchema.parse(JSON.parse(line)))
  : [];

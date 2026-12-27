/** The answers of after-talk.ts as single texts, and what the blind judges said about each of them. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { sha256 } from '../ai-gates/hash';
import type { AfterRecord } from './after-records';

/** One suggestion, or one answer to "could mine be right too?". */
export interface AfterText {
  /** It holds a hash of the lines, so a verdict never stands for a text that another run wrote in its place. */
  ref: string;
  model: string;
  move: AfterRecord['move'];
  lang: AfterRecord['lang'];
  /** What the learner wrote, and what the program made of it, as a judge reads it. */
  lines: string[];
}

function linesOf(record: AfterRecord): string[][] {
  if (record.move === 'corrections') return record.shown.map(({ said, better, note }) => ['said: ' + said, 'better: ' + better, 'why: ' + (note ?? '-')]);
  if (record.shown === null) return [];
  const { couldBeRight, note } = record.shown;
  return [['known: ' + record.right, 'answer: ' + record.typed, 'decision: ' + (couldBeRight ? 'could be right too' : 'not right'), 'why: ' + note]];
}

export function textsOf(record: AfterRecord): AfterText[] {
  const { model, move, lang, id } = record;
  return linesOf(record).map((lines, at) => ({ ref: [model, move, lang, id, at, sha256(lines.join('\n')).slice(0, 12)].join('|'), model, move, lang, lines }));
}

export const PARTS = ['better', 'decision', 'why'] as const;

const afterVerdictSchema = z.strictObject({
  ref: z.string(),
  lang: z.enum(LANGS),
  flagged: z.array(z.strictObject({ part: z.enum(PARTS), verdict: z.enum(['odd', 'wrong']), note: z.string() })),
});
export type AfterVerdict = z.infer<typeof afterVerdictSchema>;

const pathOf = (dir: string, judge: string): string => join(dir, 'judged', `after__${judge.replaceAll('/', '_')}.jsonl`);

export function readAfterVerdicts(dir: string, judge: string): AfterVerdict[] {
  const path = pathOf(dir, judge);
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => afterVerdictSchema.parse(JSON.parse(line)));
}

export function addAfterVerdicts(opts: { dir: string; judge: string; verdicts: readonly AfterVerdict[] }): void {
  mkdirSync(join(opts.dir, 'judged'), { recursive: true });
  appendFileSync(pathOf(opts.dir, opts.judge), opts.verdicts.map((verdict) => `${JSON.stringify(verdict)}\n`).join(''));
}

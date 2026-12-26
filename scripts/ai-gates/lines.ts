/**
 * One line of run-<tier>.jsonl per answer. A run that stopped goes on: a line counts again only while the prompt
 * and the items it was made with are the current ones.
 */
import { appendFileSync, existsSync, readFileSync, truncateSync } from 'node:fs';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { isCurrent, type Hashes } from './hash';
import { FEATURES } from './items';

const lang = z.enum(LANGS);

export const turnSchema = z.strictObject({
  says: z.string(),
  line: z.string().nullable(),
  aside: z.enum(['language-question', 'off-scene']).nullable(),
  ended: z.boolean(),
  /** The raw texts of the model for this turn. */
  by: z.array(z.string()),
  ms: z.number(),
});

export const runLineSchema = z.strictObject({
  tier: z.enum(['c', 'd']),
  modelId: z.string(),
  feature: z.enum(FEATURES),
  target: lang,
  source: lang.nullable(),
  itemId: z.string(),
  promptHash: z.string(),
  itemsHash: z.string(),
  /** What the learner sees. null: refused, or for a talk the turns hold it. */
  shown: z.string().nullable(),
  failure: z.string().nullable(),
  raw: z.array(z.string()),
  tokens: z.number(),
  ms: z.number(),
  startedAt: z.string(),
  turns: z.array(turnSchema).optional(),
});

export type RunLine = z.infer<typeof runLineSchema>;
export type RunTurn = z.infer<typeof turnSchema>;

export function lineKey(line: Pick<RunLine, 'tier' | 'modelId' | 'feature' | 'target' | 'source' | 'itemId'>): string {
  return [line.tier, line.modelId, line.feature, line.target, line.source ?? '-', line.itemId].join('|');
}

/** The last line of each item wins, a later run has replaced the earlier one. */
export function latestLines(lines: readonly RunLine[]): RunLine[] {
  return [...new Map(lines.map((line) => [lineKey(line), line])).values()];
}

/** A half written last line, left by a killed run, is not a line. */
export function parseRunLines(text: string): RunLine[] {
  const complete = text.slice(0, text.lastIndexOf('\n') + 1);
  return complete
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => runLineSchema.parse(JSON.parse(line)));
}

export function readRunLines(path: string): RunLine[] {
  return latestLines(parseRunLines(readFileSync(path, 'utf8')));
}

/** Cuts the half written line away, so the next one does not stick to it. */
export function openRunFile(path: string): RunLine[] {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8');
  truncateSync(path, Buffer.byteLength(text.slice(0, text.lastIndexOf('\n') + 1)));
  return latestLines(parseRunLines(text));
}

export function appendRunLine(path: string, line: RunLine): void {
  appendFileSync(path, `${JSON.stringify(runLineSchema.parse(line))}\n`);
}

/** The keys of the answers that are there and still hold. */
export function doneKeys(lines: readonly RunLine[], hashes: Hashes): ReadonlySet<string> {
  return new Set(lines.filter((line) => isCurrent(line, hashes)).map(lineKey));
}

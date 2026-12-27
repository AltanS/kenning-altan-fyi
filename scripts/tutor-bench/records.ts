/** The records of a bench folder, one JSON line each. A run that stopped goes on where it was. */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { FEATURES } from '../ai-gates/items';
import { rawSchema } from '../ai-gates/page/protocol';
import type { BenchRecord } from './drive';
import { WAYS } from './ways';

const lang = z.enum(LANGS);
const turnSchema = z.strictObject({
  says: z.string(),
  line: z.string().nullable(),
  aside: z.enum(['language-question', 'off-scene']).nullable(),
  ended: z.boolean(),
  ms: z.number(),
  raw: z.array(rawSchema),
});
const recordSchema = z.strictObject({
  model: z.string(),
  way: z.enum(WAYS),
  set: z.enum(['single', 'talks']),
  feature: z.enum(FEATURES),
  target: lang,
  source: lang.nullable(),
  itemId: z.string(),
  shown: z.string().nullable(),
  failure: z.string().nullable(),
  turns: z.array(turnSchema).optional(),
  raw: z.array(rawSchema),
  askHash: z.string().optional(),
  itemsHash: z.string().optional(),
});

/** Another way of asking, or other items, is another question. */
const madeKey = (row: Pick<BenchRecord, 'askHash' | 'itemsHash'>) =>
  [row.askHash ?? '-', row.itemsHash ?? '-'].join('|');

export const recordKey = (row: Pick<BenchRecord, 'set' | 'feature' | 'target' | 'source' | 'itemId'>) =>
  [row.set, row.feature, row.target, row.source ?? '-', row.itemId].join('|');

type RecordName = Parameters<typeof recordKey>[0] & Parameters<typeof madeKey>[0];

const fileOf = (dir: string, model: string, way: string) =>
  join(dir, 'runs', `${model.replaceAll('/', '_')}__${way}.jsonl`);

export function readRecords(path: string): BenchRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => recordSchema.parse(JSON.parse(line)));
}

export function allRecords(dir: string): BenchRecord[] {
  const runs = join(dir, 'runs');
  return readdirSync(runs)
    .filter((name) => name.endsWith('.jsonl'))
    .toSorted()
    .flatMap((name) => readRecords(join(runs, name)));
}

export function openRecords(dir: string, model: string, way: string) {
  mkdirSync(join(dir, 'runs'), { recursive: true });
  const path = fileOf(dir, model, way);
  const nameOf = (row: RecordName) => recordKey(row) + '|' + madeKey(row);
  const done = new Set(readRecords(path).map(nameOf));
  return {
    has: (row: RecordName) => done.has(nameOf(row)),
    add(row: BenchRecord) {
      done.add(nameOf(row));
      appendFileSync(path, `${JSON.stringify(row)}\n`);
    },
  };
}

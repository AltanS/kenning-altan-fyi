/** What the models answered in the two moves behind a talk, one JSON line for each question. */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';

const head = {
  model: z.string(),
  lang: z.enum(LANGS),
  id: z.string(),
  askHash: z.string(),
  itemsHash: z.string(),
  state: z.enum(['ok', 'refused', 'problem', 'not-offered', 'no-model']),
  failure: z.string().nullable(),
};

const afterRecordSchema = z.discriminatedUnion('move', [
  z.strictObject({
    ...head,
    move: z.literal('corrections'),
    shown: z.array(z.strictObject({ said: z.string(), better: z.string(), note: z.string().nullable() })),
  }),
  z.strictObject({
    ...head,
    move: z.literal('second-look'),
    typed: z.string(),
    right: z.string(),
    shown: z.strictObject({ couldBeRight: z.boolean(), note: z.string() }).nullable(),
  }),
]);
export type AfterRecord = z.infer<typeof afterRecordSchema>;

const folderOf = (dir: string): string => join(dir, 'after');

const keyOf = ({ move, lang, id }: AfterRecord): string => `${move}|${lang}|${id}`;

function readFile(path: string): AfterRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => afterRecordSchema.parse(JSON.parse(line)));
}

export function readAfterRecords(dir: string): AfterRecord[] {
  const folder = folderOf(dir);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .toSorted()
    .flatMap((name) => readFile(join(folder, name)));
}

export function openAfterRecords(dir: string, model: string) {
  mkdirSync(folderOf(dir), { recursive: true });
  const path = join(folderOf(dir), `${model.replaceAll('/', '_')}.jsonl`);
  const done = new Set(readFile(path).map(keyOf));
  return {
    has: (key: string) => done.has(key),
    add(record: AfterRecord) {
      done.add(keyOf(record));
      appendFileSync(path, `${JSON.stringify(record)}\n`);
    },
  };
}

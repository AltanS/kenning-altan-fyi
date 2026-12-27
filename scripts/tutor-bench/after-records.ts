/** What the models answered in the two moves behind a talk, one JSON line for each question. */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { hashOfStyle } from '../ai-gates/hash';
import { learnerLinesHash } from './learner-lines';
import { styleOfModel } from './models';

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

type RecordName = Pick<AfterRecord, 'move' | 'lang' | 'id' | 'askHash' | 'itemsHash'>;

/** Another way of asking, or other items, is another question. */
const keyOf = ({ move, lang, id, askHash, itemsHash }: RecordName): string =>
  [move, lang, id, askHash, itemsHash].join('|');

function readFile(path: string): AfterRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => afterRecordSchema.parse(JSON.parse(line)));
}

function allAfterRecords(dir: string): AfterRecord[] {
  const folder = folderOf(dir);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .toSorted()
    .flatMap((name) => readFile(join(folder, name)));
}

/** The answers of the way of asking and the items of today. The older ones stay in the folder. */
export function readAfterRecords(dir: string): AfterRecord[] {
  const known = new Map<string, string>();
  const hashOf = ({ model, move }: AfterRecord): string => {
    const key = model + '|' + move;
    const hash = known.get(key) ?? hashOfStyle({ move, style: styleOfModel(move, model) });
    known.set(key, hash);
    return hash;
  };
  const items = new Map(LANGS.map((lang) => [lang, learnerLinesHash(lang)]));
  return allAfterRecords(dir).filter(
    (record) => record.askHash === hashOf(record) && record.itemsHash === items.get(record.lang),
  );
}

export function openAfterRecords(dir: string, model: string) {
  mkdirSync(folderOf(dir), { recursive: true });
  const path = join(folderOf(dir), `${model.replaceAll('/', '_')}.jsonl`);
  const done = new Set(readFile(path).map(keyOf));
  return {
    has: (name: RecordName) => done.has(keyOf(name)),
    add(record: AfterRecord) {
      done.add(keyOf(record));
      appendFileSync(path, `${JSON.stringify(record)}\n`);
    },
  };
}

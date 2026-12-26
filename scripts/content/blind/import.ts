/**
 * A solver's answers, run through the one checker. A refused answer is a missing key or a wrong solver,
 * and an author decides which. No answer is ever copied into a key.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';

import type { Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { courseForms } from '../checks/unit-rules';
import { checkItem } from '../engine';
import type { Corpus } from '../load';
import { recordPath, targetOwners, type Owner } from './owners';
import { freshEntry, isDecided, itemHash, type BlindRecord } from './record';

const MAX_ANSWERS = 3;

const exportSchema = z.object({ items: z.record(z.string(), z.string()) });
const answersSchema = z.array(z.strictObject({ id: z.string(), answers: z.array(z.string()).max(MAX_ANSWERS) }));

export interface Refusal {
  item: string;
  answer: string;
  isDecided: boolean;
}

export interface Imported {
  /** Per unit or scene that had answers. */
  owners: { owner: Owner; record: BlindRecord; refused: Refusal[] }[];
  answered: number;
  /** Exported items without an answer, and items edited since the export. Neither is recorded. */
  missing: string[];
  changed: string[];
}

interface AnswerFolder {
  /** Item id to the hash it was exported with. */
  hashes: Map<string, string>;
  answers: Map<string, string[]>;
}

/** The answers files of a folder, and the export they answer: in the same folder or the one above. */
function readFolder(folder: string): AnswerFolder {
  const exportFile = [folder, dirname(folder)].map((place) => join(place, 'export.json')).find((file) => existsSync(file));
  if (exportFile === undefined) throw new Error(`no export.json in ${folder} or above it, keep the answers in a folder of the export`);
  const hashes = new Map(Object.entries(exportSchema.parse(JSON.parse(readFileSync(exportFile, 'utf8'))).items));
  const answers = new Map<string, string[]>();
  const names = readdirSync(folder).filter((name) => name.endsWith('.json') && name !== 'export.json' && !name.startsWith('tasks-'));
  for (const name of names.toSorted()) {
    // Models like to wrap JSON in a code fence.
    const text = readFileSync(join(folder, name), 'utf8').replace(/^\s*```(?:json)?|```\s*$/gu, '');
    for (const entry of answersSchema.parse(JSON.parse(text))) {
      if (!hashes.has(entry.id)) throw new Error(`${name}: ${entry.id} is not an exercise of this export`);
      if (answers.has(entry.id)) throw new Error(`${name}: ${entry.id} is answered twice`);
      answers.set(entry.id, entry.answers);
    }
  }
  return { hashes, answers };
}

interface Judged {
  item: ExerciseItem;
  answers: readonly string[];
  lang: Lang;
  knownForms: ReadonlySet<string>;
}

/** The answers that count against the item. No answer at all counts as one empty answer. */
export function refusedAnswers({ item, answers, lang, knownForms }: Judged): string[] {
  if (answers.length === 0) return [''];
  const context = { lang, knownForms, nudged: true };
  const judged = [...new Set(answers)].map((answer) => ({ answer, result: checkItem(item, answer, context) }));
  const refused = judged.filter(({ result }) => result.kind !== 'verdict' || result.verdict.kind !== 'correct');
  if (item.type !== 'choose') return refused.map((entry) => entry.answer);
  // The solver saw no options, the learner sees only these: a free answer that is no option cannot be
  // chosen. What counts is an option that the solver takes for right, or a key it never found.
  const options = refused.filter(({ result }) => result.kind === 'verdict' && result.verdict.kind === 'miss' && result.verdict.errorTag !== null);
  if (options.length > 0 || refused.length < judged.length) return options.map((entry) => entry.answer);
  return [judged[0]?.answer ?? ''];
}

export function importAnswers(corpus: Corpus, folder: string, solver: string): Imported {
  if (!/^[^/\s]+\/\S+$/u.test(solver)) throw new Error('--solver must read "family/model", for example "google/gemma-4-e4b"');
  const { hashes, answers } = readFolder(folder);
  const units = corpus.units.map((loaded) => loaded.value);
  const result: Imported = { owners: [], answered: 0, missing: [], changed: [] };
  for (const owner of targetOwners(corpus)) {
    const knownForms = courseForms(units, owner.lang);
    const before = corpus.records.get(owner.id);
    const items = new Map(Object.entries(before?.items ?? {}));
    const refused: Refusal[] = [];
    let count = 0;
    for (const item of owner.items) {
      const hash = hashes.get(item.id);
      if (hash === undefined) continue;
      const given = answers.get(item.id);
      if (given === undefined) {
        result.missing.push(item.id);
        continue;
      }
      if (hash !== itemHash(item, owner.lang)) {
        result.changed.push(item.id);
        continue;
      }
      const wrong = refusedAnswers({ item, answers: given, lang: owner.lang, knownForms });
      items.set(item.id, { hash, solvers: { ...freshEntry(before, item, owner.lang)?.solvers, [solver]: wrong } });
      const decisions = corpus.decisions.get(owner.id) ?? [];
      refused.push(...wrong.map((answer) => ({ item: item.id, answer, isDecided: isDecided(decisions, item.id, answer, owner.lang) })));
      count += 1;
    }
    if (count === 0) continue;
    result.answered += count;
    // Items that left the unit leave the record.
    const kept = owner.items.flatMap((item) => {
      const entry = items.get(item.id);
      return entry === undefined ? [] : [[item.id, entry] as const];
    });
    result.owners.push({ owner, record: { items: Object.fromEntries(kept) }, refused });
  }
  return result;
}

export function writeRecords({ owners }: Imported): void {
  for (const { owner, record } of owners) writeFileSync(recordPath(owner), `${JSON.stringify(record, null, 1)}\n`);
}

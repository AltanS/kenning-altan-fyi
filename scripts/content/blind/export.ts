/**
 * Tasks for a solver without an API: what the learner sees and nothing of the key, no wrong answers,
 * no tags, one gloss language per item. The export keeps the hash of each item beside them.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { LANGS, type Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import type { Corpus } from '../load';
import { SOLVER_INSTRUCTION } from './instruction';
import { targetOwners, type Owner } from './owners';
import { familyCount, FAMILIES_NEEDED, freshEntry, itemHash } from './record';

export const ITEMS_PER_FILE = 60;

export interface SolverTask {
  id: string;
  type: ExerciseItem['type'];
  meaningLanguage: Lang;
  meaning: string;
  /** In a scene: what the partner said just before, without it "Ja, ___ ist sehr gut." has no answer. */
  before?: string;
  sentence?: string;
  hint?: string;
  word?: string;
  form?: string;
  chips?: string[];
}

export function solverTask(item: ExerciseItem, meaningLanguage: Lang): SolverTask {
  const base = { id: item.id, type: item.type, meaningLanguage, meaning: item.gloss[meaningLanguage] ?? '' };
  if (item.type === 'gap' || item.type === 'choose') return { ...base, sentence: item.sentence, hint: item.cue };
  if (item.type === 'form') return { ...base, word: item.lemma, form: item.slot };
  if (item.type === 'order') return { ...base, chips: item.tokens.toSorted() };
  return base;
}

/** Task id to the partner's line of its turn. */
function partnerLines(corpus: Corpus): Map<string, string> {
  return new Map(corpus.scenes.flatMap(({ value }) => value.turns.map((turn) => [turn.task.id, turn.partner] as const)));
}

/** Items that two families have not solved as they are now. */
function openItems(corpus: Corpus, owner: Owner, all: boolean): ExerciseItem[] {
  if (all) return owner.items;
  return owner.items.filter((item) => {
    const entry = freshEntry(corpus.records.get(owner.id), item, owner.lang);
    return entry === null || familyCount(Object.keys(entry.solvers)) < FAMILIES_NEEDED;
  });
}

export interface ExportOptions {
  out: string;
  /** Also the items whose record still holds. */
  all?: boolean;
  /** Only the units and scenes of one language. */
  only?: Lang;
}

/** Returns the number of exercises per task file. */
export function exportTasks(corpus: Corpus, { out, all = false, only }: ExportOptions): Map<string, number> {
  // Old answers beside new tasks would be read as answers to them.
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`${out} is not empty, export into a new folder`);
  const hashes = new Map<string, string>();
  const files = new Map<string, { courseLanguage: Lang; exercises: SolverTask[] }>();
  const before = partnerLines(corpus);
  const owners = targetOwners(corpus).toSorted((a, b) => (a.id < b.id ? -1 : 1));
  for (const lang of LANGS.filter((candidate) => only === undefined || candidate === only)) {
    const glossLangs = LANGS.filter((other) => other !== lang);
    const tasks = owners.filter((owner) => owner.lang === lang).flatMap((owner) =>
      openItems(corpus, owner, all).map((item) => {
        if (hashes.has(item.id)) throw new Error(`item id ${item.id} is used twice`);
        // The language follows the place in the unit, so a second export asks the same way.
        const glossLang = glossLangs[owner.items.indexOf(item) % glossLangs.length] ?? 'en';
        hashes.set(item.id, itemHash(item, lang));
        return Object.assign(solverTask(item, glossLang), { before: before.get(item.id) });
      }),
    );
    for (let start = 0; start < tasks.length; start += ITEMS_PER_FILE) {
      const name = `tasks-${lang}-${String(start / ITEMS_PER_FILE + 1).padStart(3, '0')}.json`;
      files.set(name, { courseLanguage: lang, exercises: tasks.slice(start, start + ITEMS_PER_FILE) });
    }
  }
  if (files.size === 0) return new Map();
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'INSTRUCTION.md'), SOLVER_INSTRUCTION);
  writeFileSync(join(out, 'export.json'), `${JSON.stringify({ items: Object.fromEntries(hashes) }, null, 1)}\n`);
  for (const [name, content] of files) writeFileSync(join(out, name), `${JSON.stringify(content, null, 1)}\n`);
  return new Map([...files].map(([name, content]) => [name, content.exercises.length]));
}

/**
 * Brings the courses of the trial runs (`try.ts` and its copies) into the stored form, so that the screens have
 * real courses to show. It calls no model. Usage:
 *   node --import tsx scripts/own-course/from-trial.ts <out folder> <trial.json...>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';

import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { buildCourse, itemFaults, mistakeId, newItemId, toOwnDialogue, toOwnItem, toOwnPart, withCleanIds } from '#app/lib/own-course/assemble';
import { itemDraft, partDraft, planDraft, type ItemDraft } from '#app/lib/own-course/draft';
import type { OwnPart, Writer } from '#app/lib/own-course/format';
import { joinWriters, writerOf } from '#app/lib/own-course/writers';

const [out = '', ...files] = process.argv.slice(2);
if (out === '' || files.length === 0) throw new Error('see the usage at the top of the file');

/** What an older trial did not write. */
const oldItem = z.preprocess((value) => Object.assign({ before: null, other: [] }, value), itemDraft);
const trialSchema = z.object({
  wish: z.object({ lang: z.enum(LANGS), explainIn: z.enum(EXPLAIN_LANGS) }),
  plan: planDraft.pick({ title: true, goal: true, name: true, level: true, assumes: true }).strip().extend({ notHere: z.string().default('') }),
  parts: z.array(
    partDraft.pick({ rule: true, mistakes: true, words: true, dialogue: true }).strip().extend({
      items: z.record(z.string(), oldItem),
      first: z.array(z.unknown()),
      log: z.array(z.object({ id: z.string(), ruling: z.string() })),
    }),
  ).optional(),
  plannedParts: z.array(z.unknown()).optional(),
  calls: z.array(z.object({ step: z.string(), model: z.string() })),
});
const titles = z.object({ plan: z.object({ parts: z.array(z.object({ title: z.string(), goal: z.string() })) }) });

/** The trials knew no third kind of option, so a "choose" keeps none. */
function trimmed(item: ItemDraft): ItemDraft {
  return withCleanIds(item.type === 'choose' ? { ...item, other: [] } : item);
}

mkdirSync(out, { recursive: true });
for (const [number, file] of files.entries()) {
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8').normalize('NFC'));
  const trial = trialSchema.parse(raw);
  if (trial.parts === undefined) continue;
  const planned = titles.parse(raw).plan.parts;
  const name = basename(file, '.json');
  const courseId = newItemId(name).padEnd(16, String(number % 10));
  const parts: OwnPart[] = [];
  const counts = { solvedBlind: 0, changed: 0, dropped: 0, keptAgainst: 0 };
  for (const [index, draft] of trial.parts.entries()) {
    const mistakes = draft.mistakes.map((mistake) => mistakeId(mistake.id));
    const items = Object.entries(draft.items).flatMap(([place, item]) => {
      const clean = trimmed(item);
      const faults = itemFaults({ id: place, item: clean, wish: trial.wish, mistakes });
      if (faults.length > 0) console.log(name, place, 'left out:', faults[0]);
      return faults.length === 0 ? [{ place, stored: toOwnItem(newItemId(`${courseId}:${place}`), clean) }] : [];
    });
    const plannedPart = planned[index];
    const part = toOwnPart({
      number: index + 1,
      title: plannedPart?.title ?? '',
      goal: plannedPart?.goal ?? '',
      draft: { ...draft, items: [] },
      items: items.map((entry) => entry.stored),
    });
    if (part === null) {
      console.log(name, `part ${index + 1} cannot be stored`);
      continue;
    }
    const ruled = (ruling: string): Set<string> => new Set(draft.log.filter((entry) => entry.ruling === ruling).map((entry) => entry.id));
    const kept = ruled('keep');
    const replaced = ruled('replace');
    counts.solvedBlind += items.filter(({ place }) => !kept.has(place)).length;
    counts.changed += items.filter(({ place }) => replaced.has(place)).length;
    counts.keptAgainst += items.filter(({ place }) => kept.has(place)).length;
    counts.dropped += Math.max(0, draft.first.length - part.items.length);
    parts.push(part);
  }
  const writersOf = (isSolver: boolean): Writer[] =>
    trial.calls.filter((call) => call.step.startsWith('solve') === isSolver).map(({ model }) => writerOf({ provider: 'openrouter', model }));
  const advanced = joinWriters(writersOf(false));
  if (advanced === null) throw new Error(`${name} does not say which model wrote it.`);
  const course = buildCourse({
    courseId,
    day: '2026-12-26',
    wish: trial.wish,
    head: { ...trial.plan, tags: [], rough: false },
    parts,
    dialogue: trial.parts.map((part) => toOwnDialogue(part.dialogue)).findLast((dialogue) => dialogue !== null) ?? null,
    madeBy: { advanced, fast: joinWriters(writersOf(true)), how: 'run', promptVersion: 1 },
    checked: { ...counts, checks: ['code', 'solved'], unfinished: [] },
  });
  if (course === null) {
    console.log(name, 'does not fit the file');
    continue;
  }
  writeFileSync(join(out, `${name}.json`), JSON.stringify(course));
  console.log(name, 'ok', course.parts.map((part) => part.items.length).join(' '), `${JSON.stringify(course).length} bytes`);
}

/**
 * What the blind solve recorded, and whether it still holds. One record file beside each unit or scene,
 * "<id>.blind.json", with a hash per item: an edit after the solve makes that item's record stale.
 * An author's decisions about refused answers are in "<id>.decisions.json".
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';

import type { Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { normalise } from '../engine';
import { canonicalJson } from '../pack/canonical';

/** Two models of different families, SPEC 9. */
export const FAMILIES_NEEDED = 2;

export const recordSchema = z.strictObject({
  /** Per item: what was solved, and per "family/model" the answers the checker refused. */
  items: z.record(z.string(), z.strictObject({ hash: z.string(), solvers: z.record(z.string(), z.array(z.string())) })),
});
export type BlindRecord = z.infer<typeof recordSchema>;

export const decisionsSchema = z.array(
  z.strictObject({ item: z.string().min(1), answer: z.string(), reason: z.string().trim().min(1).regex(/^[^\n]*$/u, 'one line') }),
);
export type Decision = z.infer<typeof decisionsSchema>[number];

/** Without `why`: no solver sees that sentence and no answer is judged by it, so a better wording keeps the solve. */
export function itemHash({ why: _why, ...item }: ExerciseItem, lang: Lang): string {
  return createHash('sha256').update(canonicalJson({ lang, item })).digest('hex').slice(0, 16);
}

export function familyOf(solver: string): string {
  return solver.split('/')[0] ?? solver;
}

export function familyCount(solvers: readonly string[]): number {
  return new Set(solvers.map(familyOf)).size;
}

/** The record of one item, when it is about the item as it is now. */
export function freshEntry(record: BlindRecord | undefined, item: ExerciseItem, lang: Lang): BlindRecord['items'][string] | null {
  const entry = record?.items[item.id];
  return entry !== undefined && entry.hash === itemHash(item, lang) ? entry : null;
}

export function isDecided(decisions: readonly Decision[], item: string, answer: string, lang: Lang): boolean {
  return decisions.some((decision) => decision.item === item && normalise(decision.answer, lang) === normalise(answer, lang));
}

export interface SolveState {
  record: BlindRecord | undefined;
  decisions: readonly Decision[];
  items: readonly ExerciseItem[];
  lang: Lang;
}

/** Why a unit or scene does not count as solved, or null when it does. */
export function unsolved({ record, decisions, items, lang }: SolveState): string | null {
  if (record === undefined) return 'no blind solve recorded';
  let stale = 0;
  let single = 0;
  let open = 0;
  for (const item of items) {
    const entry = freshEntry(record, item, lang);
    if (entry === null) {
      stale += 1;
      continue;
    }
    if (familyCount(Object.keys(entry.solvers)) < FAMILIES_NEEDED) single += 1;
    open += new Set(Object.values(entry.solvers).flat().filter((answer) => !isDecided(decisions, item.id, answer, lang))).size;
  }
  const reasons = [
    stale > 0 ? `${stale} items changed or new since the solve` : '',
    single > 0 ? `${single} items solved by fewer than ${FAMILIES_NEEDED} model families` : '',
    open > 0 ? `${open} refused answers without a decision` : '',
  ].filter(Boolean);
  return reasons.length === 0 ? null : reasons.join(', ');
}

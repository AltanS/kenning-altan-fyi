/** The units and scenes of a corpus with their items, as the blind solve records them. */
import { dirname, join } from 'node:path';

import type { Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { placedItems } from '../items';
import type { Corpus } from '../load';
import { unsolved } from './record';

export interface Owner {
  id: string;
  file: string;
  lang: Lang;
  items: ExerciseItem[];
}

export function targetOwners(corpus: Corpus): Owner[] {
  const owners = new Map<string, Owner>();
  for (const { owner, file, lang, item, isTarget } of placedItems(corpus)) {
    if (!isTarget) continue;
    const found = owners.get(owner) ?? { id: owner, file, lang, items: [] };
    found.items.push(item);
    owners.set(owner, found);
  }
  return [...owners.values()];
}

export function recordPath(owner: Owner): string {
  return join(dirname(owner.file), `${owner.id}.blind.json`);
}

export function unsolvedReason(corpus: Corpus, owner: Owner): string | null {
  return unsolved({ record: corpus.records.get(owner.id), decisions: corpus.decisions.get(owner.id) ?? [], items: owner.items, lang: owner.lang });
}

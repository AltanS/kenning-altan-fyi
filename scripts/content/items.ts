/** Unit items and scene tasks as one list, so every check treats them alike. */
import type { Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { expand } from './engine';
import type { Corpus } from './load';

export interface PlacedItem {
  file: string;
  lang: Lang;
  /** Unit or scene id. */
  owner: string;
  item: ExerciseItem;
  isTarget: boolean;
}

export function placedItems(corpus: Corpus): PlacedItem[] {
  const fromUnits = corpus.units.flatMap(({ file, value, isTarget }) =>
    value.items.map((item) => ({ file, lang: value.lang, owner: value.id, item, isTarget })),
  );
  const fromScenes = corpus.scenes.flatMap(({ file, value, isTarget }) =>
    value.turns.map((turn) => ({ file, lang: value.lang, owner: value.id, item: turn.task, isTarget })),
  );
  return [...fromUnits, ...fromScenes];
}

export function keysOf(item: ExerciseItem, lang: Lang): string[] {
  return item.accepted.flatMap((pattern) => expand(pattern, lang));
}

/** Every full right sentence of an item. A form item has no sentence, its keys are single forms. */
export function rightSentences(item: ExerciseItem, lang: Lang): string[] {
  const keys = keysOf(item, lang);
  if (item.type !== 'gap' && item.type !== 'choose') return keys;
  return keys.map((key) => item.sentence.replace('___', key));
}

/** "Ankara'ya gidiyorum." gives Ankara'ya and gidiyorum. Digits are not words. */
export function wordsOf(text: string): string[] {
  return text.replaceAll('___', ' ').match(/\p{L}+(?:['’]\p{L}+)*/gu) ?? [];
}

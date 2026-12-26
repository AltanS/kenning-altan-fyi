/** German, English and Spanish form items: the key must be the form in the word list's table. */
import { plain, type Lang } from '#app/lib/lang';
import { normalise } from '../engine';
import { keysOf, type PlacedItem } from '../items';
import type { Corpus } from '../load';
import { collector, type Finding } from '../report';

export function formItemsNeedingTable(items: readonly PlacedItem[]): PlacedItem[] {
  return items.filter((placed) => placed.isTarget && placed.lang !== 'tr' && placed.item.type === 'form');
}

export function checkFormTables(corpus: Corpus, items: readonly PlacedItem[], into: Finding[]): void {
  const words = corpus.concepts.flatMap((list) => list.value);
  for (const { file, item, lang } of formItemsNeedingTable(items)) {
    if (item.type !== 'form') continue;
    const say = collector('forms', file, into);
    const expected = words
      .filter((concept) => concept.words[lang].lemma === item.lemma)
      .flatMap((concept) => concept.words[lang].forms[item.slot] ?? []);
    if (expected.length === 0) {
      say(item.id, `the word list has no ${item.slot} form of ${item.lemma}`);
      continue;
    }
    const isInKey = (key: string, form: string): boolean => contains(key, plain(form), lang);
    if (!keysOf(item, lang).every((key) => expected.some((form) => isInKey(key, form)))) {
      say(item.id, `the key is not ${expected.map(plain).join(' or ')}, the ${item.slot} form of ${item.lemma}`);
    }
  }
}

/** The key may carry an article or a pronoun around the form: "einen Bruder". */
function contains(key: string, form: string, lang: Lang): boolean {
  return ` ${normalise(key, lang)} `.includes(` ${normalise(form, lang)} `);
}

/** German, English and Spanish form items: the key must be the form in the word list's table. */
import type { Concept } from '#app/lib/dictionary/contracts';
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
      .filter((concept) => bare(concept.words[lang].lemma, lang) === bare(item.lemma, lang))
      .flatMap((concept) => tableForms(concept, lang, item.slot));
    if (expected.length === 0) {
      say(item.id, `the word list has no ${item.slot} form of ${item.lemma}`);
      continue;
    }
    // "she's" holds "is" too. Only "is" is written like that.
    const isShortIs = (key: string, form: string): boolean => lang === 'en' && plain(form) === 'is' && key.endsWith("'s");
    const isInKey = (key: string, form: string): boolean => contains(key, plain(form), lang) || isShortIs(key, form);
    if (!keysOf(item, lang).every((key) => expected.some((form) => isInKey(key, form)))) {
      say(item.id, `the key is not ${expected.map(plain).join(' or ')}, the ${item.slot} form of ${item.lemma}`);
    }
  }
}

/** "der Bruder" and "Bruder" are one German lemma. */
function bare(lemma: string, lang: Lang): string {
  return lang === 'de' ? lemma.replace(/^(?:der|die|das) /u, '') : lemma;
}

/** The word list writes a German accusative or dative singular only where it differs from the lemma. */
function tableForms(concept: Concept, lang: Lang, slot: string): string[] {
  const word = concept.words[lang];
  const listed = word.forms[slot];
  if (listed !== undefined) return [listed];
  const isUnchanged = lang === 'de' && concept.pos === 'noun' && (slot === 'acc.sg' || slot === 'dat.sg');
  return isUnchanged ? [bare(word.lemma, lang)] : [];
}

/** The key may carry an article or a pronoun around the form: "einen Bruder". */
function contains(key: string, form: string, lang: Lang): boolean {
  return ` ${normalise(key, lang)} `.includes(` ${normalise(form, lang)} `);
}

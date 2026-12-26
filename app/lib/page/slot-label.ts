/**
 * What a form is, in words. The slot ids of the word list ('dat.sg', 'yor.1sg') never reach the reader.
 *
 * A noun form has its own line of copy per language, because "-e" in Turkish and "dem" in German need other
 * words. A verb form is a person and a time: the person is a word of the language itself, so it is not translated.
 */
import type { Lang } from '#app/lib/lang';

const PERSONS = {
  de: new Map(Object.entries({ ich: 'ich', du: 'du', er: 'er, sie, es', wir: 'wir', ihr: 'ihr', sie: 'sie, Sie' })),
  es: new Map(
    Object.entries({
      yo: 'yo',
      tu: 'tú',
      el: 'él, ella, usted',
      nosotros: 'nosotros',
      vosotros: 'vosotros',
      ellos: 'ellos, ustedes',
    }),
  ),
  tr: new Map(Object.entries({ '1sg': 'ben', '2sg': 'sen', '3sg': 'o', '1pl': 'biz', '2pl': 'siz', '3pl': 'onlar' })),
  en: new Map(Object.entries({ she: 'he, she, it' })),
} satisfies Record<Lang, Map<string, string>>;

/** Slots with a line of copy: `word:slot.<lang>.<slot, dots as underscores>`. */
const NAMED = {
  tr: ['pl', 'acc.sg', 'dat.sg', 'loc.sg', 'abl.sg', 'gen.sg', 'poss.1sg', 'poss.2sg', 'poss.3sg', 'inf'],
  de: ['pl', 'acc.sg', 'dat.sg', 'dat.pl', 'part'],
  es: ['pl', 'f', 'f.pl', 'acc.sg', 'dat.sg', 'part', 'ger', 'short'],
  en: ['pl', 'acc.sg', 'ing', 'past', 'part', 'comp', 'sup'],
} satisfies Record<Lang, string[]>;

/** Verb tables: `word:tense.<lang>.<tense>` with the person. */
const TENSES = { tr: ['yor', 'neg.yor', 'past'], de: ['pres'], es: ['pres', 'indef'], en: ['pres'] } satisfies Record<
  Lang,
  string[]
>;

export interface SlotLabel {
  key: string;
  person?: string;
}

function keyOf(slot: string): string {
  return slot.replaceAll('.', '_');
}

/** null for a slot this version has no words for. The note then shows the form without a label. */
export function slotLabel(lang: Lang, slot: string): SlotLabel | null {
  if (NAMED[lang].includes(slot)) return { key: `slot.${lang}.${keyOf(slot)}` };
  const tense = TENSES[lang].find((candidate) => slot.startsWith(`${candidate}.`));
  if (tense === undefined) return null;
  const person = PERSONS[lang].get(slot.slice(tense.length + 1));
  return person === undefined ? null : { key: `tense.${lang}.${keyOf(tense)}`, person };
}

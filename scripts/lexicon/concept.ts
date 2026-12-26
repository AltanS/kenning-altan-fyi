/** Turns an inventory row and an entry into a concept of the word list (content/SPEC.md, section 6). */
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import { englishAdjective, englishNoun, englishVerb } from './english.ts';
import type { Forms } from './forms.ts';
import { germanNoun, germanPluralNoun, germanVerb } from './german.ts';
import { ink } from './ink.ts';
import { type Entry, hintOf, type InventoryRow, type Lemma, parseLemma, type WordNotes } from './source.ts';
import { spanishAdjective, spanishNoun, spanishVerb } from './spanish.ts';
import { turkishNoun, turkishVerb } from './turkish.ts';

export const NO_FORM = '-';

function nounForms(lang: Lang, word: Lemma, notes: WordNotes, id: string): Forms {
  if (lang === 'tr') {
    const forms = turkishNoun(word.lemma);
    return word.isPluralOnly ? { ...forms, pl: word.lemma } : forms;
  }
  if (lang === 'de') {
    if (word.isPluralOnly) return germanPluralNoun(word.lemma);
    const plural = notes.slots['pl'];
    if (plural === undefined) throw new Error(id + ': a German noun needs its plural by hand, or "pl -"');
    return germanNoun(word.lemma, plural === NO_FORM ? null : plural);
  }
  if (word.isPluralOnly) return { pl: word.lemma };
  return lang === 'en' ? englishNoun(word.lemma) : spanishNoun(word.lemma);
}

const VERB_FORMS = {
  en: englishVerb,
  de: (lemma: string) => germanVerb(lemma).forms,
  es: spanishVerb,
  tr: turkishVerb,
} satisfies Record<Lang, (lemma: string) => Forms>;

function ruleForms(lang: Lang, row: InventoryRow, word: Lemma, notes: WordNotes): Forms {
  if (row.pos === 'noun') return nounForms(lang, word, notes, row.id);
  if (row.pos === 'verb' || notes.isVerb) return VERB_FORMS[lang](word.lemma);
  if (row.pos !== 'adj') return {};
  if (lang === 'en') return englishAdjective(word.lemma);
  return lang === 'es' ? spanishAdjective(word.lemma) : {};
}

/** Forms by rule first, then the forms by hand on top. "pl -" takes the plural away and makes the noun uncountable. */
function wordForms(lang: Lang, row: InventoryRow, word: Lemma, notes: WordNotes): Forms {
  const byHand = Object.entries(notes.slots).map(([slot, form]) => [slot, form === NO_FORM ? NO_FORM : ink(word.lemma, form)]);
  const all: Forms = { ...ruleForms(lang, row, word, notes), ...Object.fromEntries(byHand) };
  const dropped = notes.slots['pl'] === NO_FORM ? ['pl', 'dat.pl'] : [];
  return Object.fromEntries(Object.entries(all).filter(([slot, form]) => form !== NO_FORM && !dropped.includes(slot)));
}

function buildWord(lang: Lang, row: InventoryRow, entry: Entry): Word {
  const notes = entry.notes[lang];
  const lemma = parseLemma(row[lang], lang, row.pos === 'noun');
  const word: Word = { lemma: lemma.lemma, forms: {} };
  if (lemma.article !== undefined) word.article = lemma.article;
  if (lemma.gender !== undefined) word.gender = lemma.gender;
  if (notes.also.length > 0) word.also = notes.also;
  if (notes.near.length > 0) word.near = notes.near;
  if (notes.var.length > 0) word.variants = notes.var;
  if (notes.slots['pl'] === NO_FORM) word.uncountable = true;
  word.forms = wordForms(lang, row, lemma, notes);
  if (lang !== 'de' || (row.pos !== 'verb' && !notes.isVerb)) return word;
  const { aux, sep } = germanVerb(lemma.lemma);
  return sep === undefined ? { ...word, aux } : { ...word, aux, sep };
}

const STARRED = /\*([^*]+)\*/u;

interface PerLang<Value> {
  en: Value;
  de: Value;
  es: Value;
  tr: Value;
}

function each<Value>(make: (lang: Lang) => Value): PerLang<Value> {
  return { en: make('en'), de: make('de'), es: make('es'), tr: make('tr') };
}

export function buildConcept(row: InventoryRow, entry: Entry): Concept {
  for (const lang of LANGS) {
    if (entry.example[lang].split('*').length !== 3) throw new Error(row.id + ' ' + lang + ': the example needs one word between two stars');
  }
  const concept: Concept = {
    id: row.id,
    topic: row.topic,
    band: row.band,
    pos: row.pos,
    words: each((lang) => buildWord(lang, row, entry)),
    example: each((lang) => entry.example[lang].replaceAll('*', '')),
    exampleForm: each((lang) => STARRED.exec(entry.example[lang])?.[1] ?? ''),
  };
  const hint = hintOf(row);
  if (hint !== undefined) concept.hint = hint;
  if (Object.keys(entry.langNotes).length > 0) concept.notes = entry.langNotes;
  return concept;
}

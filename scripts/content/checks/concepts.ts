/** The word list rules of SPEC 6 that need no tool: ids, the example and its form, and the forms each word needs. */
import { LANGS, plain, type Lang } from '#app/lib/lang';
import type { Concept, PartOfSpeech } from '#app/lib/dictionary/contracts';
import type { Corpus } from '../load';
import { collector, type Finding, type Say } from '../report';
import { wordsOf } from '../items';

const MAX_EXAMPLE_WORDS = 8;
/** A noun that nobody counts needs none of these. */
const PLURAL_SLOTS = new Set(['pl', 'dat.pl']);
const PERSONS = ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'];

/** A slot prefix that needs all six persons. The names of the persons are the language's own, so they are counted. */
interface Needed {
  slots?: string[];
  persons?: string[];
}

const NEEDED = {
  en: { noun: { slots: ['pl'] }, verb: { slots: ['pres.she', 'ing', 'past', 'part'] } },
  de: { noun: { slots: ['pl', 'dat.pl'] }, verb: { slots: ['part'], persons: ['pres'] } },
  es: { noun: { slots: ['pl'] }, verb: { slots: ['part', 'ger'], persons: ['pres', 'indef'] }, adj: { slots: ['f', 'pl', 'f.pl'] } },
  tr: {
    noun: { slots: ['pl', 'acc.sg', 'dat.sg', 'loc.sg', 'abl.sg', 'gen.sg', 'poss.1sg', 'poss.2sg', 'poss.3sg'] },
    verb: { slots: [...PERSONS.flatMap((person) => [`yor.${person}`, `past.${person}`]), 'neg.yor.3sg', 'inf'] },
  },
} satisfies Record<Lang, Partial<Record<PartOfSpeech, Needed>>>;

export function checkConcepts(corpus: Corpus, into: Finding[]): void {
  const seen = new Set<string>();
  for (const { file, value, isTarget } of corpus.concepts) {
    const say = collector('schema', file, into);
    for (const concept of value) {
      if (isTarget && seen.has(concept.id)) say(concept.id, 'concept id used twice: give one of them its own sense, as in "key.lock"');
      seen.add(concept.id);
      if (!isTarget) continue;
      for (const lang of LANGS) {
        checkExample(concept, lang, say);
        checkNeededForms(concept, lang, say);
      }
    }
  }
}

function checkExample(concept: Concept, lang: Lang, say: Say): void {
  const sentence = concept.example[lang];
  const form = concept.exampleForm[lang];
  const length = wordsOf(sentence).length;
  if (length > MAX_EXAMPLE_WORDS) say(concept.id, `the ${lang} example has ${length} words, shorten it to ${MAX_EXAMPLE_WORDS}`);
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const count = sentence.match(new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, 'gu'))?.length ?? 0;
  if (count === 1) return;
  say(concept.id, `exampleForm.${lang} "${form}" stands ${count} times in "${sentence}": it must be there exactly once, as written`);
}

function checkNeededForms(concept: Concept, lang: Lang, say: Say): void {
  const perPos: Partial<Record<PartOfSpeech, Needed>> = NEEDED[lang];
  const needed = perPos[concept.pos];
  if (needed === undefined) return;
  const slots = Object.keys(concept.words[lang].forms);
  const isCounted = concept.words[lang].uncountable !== true;
  const wanted = (needed.slots ?? []).filter((slot) => isCounted || !PLURAL_SLOTS.has(slot) || concept.pos !== 'noun');
  const missing = wanted.filter((slot) => !slots.includes(slot));
  if (missing.length > 0) say(concept.id, `words.${lang}.forms of this ${concept.pos} lacks: ${missing.join(', ')}`);
  for (const prefix of needed.persons ?? []) {
    const count = slots.filter((slot) => slot.startsWith(`${prefix}.`)).length;
    if (count < PERSONS.length) say(concept.id, `words.${lang}.forms needs ${PERSONS.length} "${prefix}." forms, has ${count}`);
  }
  for (const [slot, form] of Object.entries(concept.words[lang].forms)) {
    if (plain(form).trim() === '') say(concept.id, `words.${lang}.forms.${slot} is empty`);
  }
}

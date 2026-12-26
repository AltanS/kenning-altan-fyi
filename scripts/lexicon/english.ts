/** English forms by rule. Irregular verbs, plurals and comparatives are in exceptions/english.ts. */
import { EN_COMPARATIVES, EN_DOUBLED, EN_PLURALS, EN_VERBS } from './exceptions/english.ts';
import { firstWord, type Forms, lastWord } from './forms.ts';
import { ink } from './ink.ts';

const HISSING = /(?:s|x|z|ch|sh)$/u;
const CONSONANT_Y = /[^aeiou]y$/u;
/** stop, plan, get: one short vowel and one consonant. w, x and y never double. */
const SHORT_WORD = /^[^aeiou]*[aeiou][^aeiouwxy]$/u;

function plural(word: string): string {
  if (HISSING.test(word)) return word + 'es';
  return CONSONANT_Y.test(word) ? word.slice(0, -1) + 'ies' : word + 's';
}

export function englishNoun(lemma: string): Forms {
  const { before, word } = lastWord(lemma);
  return { pl: before + ink(word, EN_PLURALS.get(word) ?? plural(word)) };
}

function thirdPerson(verb: string): string {
  return verb.endsWith('o') ? verb + 'es' : plural(verb);
}

function doubled(verb: string): string {
  return SHORT_WORD.test(verb) || EN_DOUBLED.has(verb) ? verb + (verb.at(-1) ?? '') : verb;
}

function ingForm(verb: string): string {
  if (verb.endsWith('ie')) return verb.slice(0, -2) + 'ying';
  // be keeps its e: being.
  return /[aeiou].*[^e]e$/u.test(verb) ? verb.slice(0, -1) + 'ing' : doubled(verb) + 'ing';
}

function regularPast(verb: string): string {
  if (verb.endsWith('e')) return verb + 'd';
  return CONSONANT_Y.test(verb) ? verb.slice(0, -1) + 'ied' : doubled(verb) + 'ed';
}

/** In a phrase (get up, look at) the first word changes, and "your" goes with the person: she brushes her teeth. */
export function englishVerb(lemma: string): Forms {
  const { word, after } = firstWord(lemma);
  const irregular = EN_VERBS.get(lemma) ?? EN_VERBS.get(word);
  const regular = regularPast(word);
  const show = (form: string): string => ink(word, form) + after;
  return {
    'pres.she': ink(word, irregular?.she ?? thirdPerson(word)) + after.replace(/ your\b/u, ' her'),
    ing: show(irregular?.ing ?? ingForm(word)),
    past: show(irregular?.past ?? regular),
    part: show(irregular?.part ?? regular),
  };
}

/** Only irregular comparatives have a form. */
export function englishAdjective(lemma: string): Forms {
  const irregular = EN_COMPARATIVES.get(lemma);
  return irregular === undefined ? {} : { comp: irregular.comp, sup: irregular.sup };
}

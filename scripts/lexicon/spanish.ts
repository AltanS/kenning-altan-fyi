/**
 * Spanish forms by rule: endings, spelling changes (busqué, cojo), the plural and its accents.
 * Vowel changes and irregular verbs are in exceptions/spanish.ts.
 */
import { ES_ADJECTIVES, ES_PLURALS, ES_VERBS, ES_VOWEL_CHANGE, type SpanishVerb } from './exceptions/spanish.ts';
import { firstWord, type Forms, zipForms } from './forms.ts';
import { ending, ink, inked } from './ink.ts';

const PERSONS = ['yo', 'tu', 'el', 'nosotros', 'vosotros', 'ellos'] as const;
const PRESENT = PERSONS.map((person) => 'pres.' + person);
const PAST = PERSONS.map((person) => 'indef.' + person);
const REFLEXIVE = ['me', 'te', 'se', 'nos', 'os', 'se'];

const PLAIN = new Map(Object.entries({ á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }));

function withoutAccent(text: string): string {
  return text.replace(/[áéíóú]/gu, (letter) => PLAIN.get(letter) ?? letter);
}

function plural(word: string): string {
  const known = ES_PLURALS.get(word);
  if (known !== undefined) return known;
  if (/[aeioué]$|[áó]$/u.test(word)) return word + 's';
  if (word.endsWith('z')) return word.slice(0, -1) + 'ces';
  // lunes, paraguas: two syllables or more, no accent on the last one, nothing changes.
  if (/[aeiou].*[aeiou]s$/u.test(word) && !/[áéíóú]s$/u.test(word)) return word;
  // estación, autobús: the accent goes when a syllable is added.
  return (/[áéíóú][ns]$/u.test(word) ? withoutAccent(word) : word) + 'es';
}

/** fines de semana, correos electrónicos: every word before "de" takes the plural. */
export function spanishNoun(lemma: string): Forms {
  const at = lemma.search(/ del? /u);
  const head = at === -1 ? lemma : lemma.slice(0, at);
  const words = head.split(' ').map((word) => ink(word, plural(word)));
  return { pl: words.join(' ') + lemma.slice(head.length) };
}

export function spanishAdjective(lemma: string): Forms {
  const known = ES_ADJECTIVES.get(lemma);
  if (known !== undefined) return zipForms(['f', 'pl', 'f.pl'], known);
  if (lemma.endsWith('o')) {
    const stem = lemma.slice(0, -1);
    return { f: ending(stem, 'a'), pl: ending(stem, 'os'), 'f.pl': ending(stem, 'as') };
  }
  const many = ink(lemma, plural(lemma));
  if (/[dt]or$/u.test(lemma)) return { f: ending(lemma, 'a'), pl: many, 'f.pl': ending(lemma, 'as') };
  return { f: lemma, pl: many, 'f.pl': many };
}

const ENDINGS = new Map(
  Object.entries({
    ar: { pres: 'o as a amos áis an', past: 'é aste ó amos asteis aron', part: 'ado', ger: 'ando' },
    er: { pres: 'o es e emos éis en', past: 'í iste ió imos isteis ieron', part: 'ido', ger: 'iendo' },
    ir: { pres: 'o es e imos ís en', past: 'í iste ió imos isteis ieron', part: 'ido', ger: 'iendo' },
  }),
);
/** The vowel change hits the persons with the stress on the stem, not nosotros and vosotros. */
const STRESSED = [true, true, true, false, false, true];
const THIRD = [false, false, true, false, false, true];

function changeVowel(stem: string, change: string): string {
  const [from = '', to = ''] = change.split('>');
  const at = stem.lastIndexOf(from);
  return stem.slice(0, at) + to + stem.slice(at + from.length);
}

/** busco, busqué. pago, pagué. empiezo, empecé. cojo, coges. */
function spell(stem: string, suffix: string, kind: string): string {
  const isFront = /^[eéií]/u.test(suffix);
  if (kind === 'ar' && isFront) {
    if (stem.endsWith('c')) return stem.slice(0, -1) + 'qu' + suffix;
    if (stem.endsWith('g')) return stem + 'u' + suffix;
    if (stem.endsWith('z')) return stem.slice(0, -1) + 'c' + suffix;
  }
  if (kind !== 'ar' && !isFront && stem.endsWith('g')) return stem.slice(0, -1) + 'j' + suffix;
  return stem + suffix;
}

function regular(infinitive: string): Record<'pres' | 'indef', string[]> & Record<'part' | 'ger', string> {
  const kind = infinitive.slice(-2).replace('í', 'i');
  const endings = ENDINGS.get(kind);
  if (endings === undefined) throw new Error('Not a Spanish infinitive: ' + infinitive);
  const stem = infinitive.slice(0, -2);
  const change = ES_VOWEL_CHANGE.get(infinitive);
  const strong = change === undefined ? stem : changeVowel(stem, change);
  // dormir, durmió. sentir, sintió. Only verbs in -ir.
  const weak = change === undefined || kind !== 'ir' ? stem : changeVowel(stem, change.startsWith('o') ? 'o>u' : 'e>i');
  return {
    pres: endings.pres.split(' ').map((suffix, index) => spell(STRESSED[index] === true ? strong : stem, suffix, kind)),
    indef: endings.past.split(' ').map((suffix, index) => spell(THIRD[index] === true ? weak : stem, suffix, kind)),
    part: stem + endings.part,
    ger: weak + endings.ger,
  };
}

const IS_PLURAL = [false, false, false, true, true, true];

/** estar sentado: the participle goes with the person, estamos sentados. "estar de pie" has nothing that changes. */
function agreeing(after: string, index: number): string {
  return IS_PLURAL[index] === true && /^ [^ ]+do$/u.test(after) ? ending(after, 's') : after;
}

/** In a phrase (ver la televisión) only the first word changes, and a participle after estar. */
export function spanishVerb(lemma: string): Forms {
  const { word, after } = firstWord(lemma);
  const isReflexive = word.endsWith('se');
  const infinitive = isReflexive ? word.slice(0, -2) : word;
  const known: SpanishVerb = ES_VERBS.get(infinitive) ?? {};
  const rule = regular(infinitive);
  const stem = infinitive.slice(0, -2);
  const pres = known.pres?.split(' ') ?? rule.pres;
  const indef = known.indef?.split(' ') ?? rule.indef;
  const show = (form: string, index: number): string => (isReflexive ? inked(REFLEXIVE[index] ?? '') + ' ' : '') + ink(stem, form) + (infinitive === 'estar' ? agreeing(after, index) : after);
  if (pres.length !== PRESENT.length || indef.length !== PAST.length) throw new Error('Six persons expected: ' + lemma);
  const gerund = known.ger ?? rule.ger;
  return {
    ...Object.fromEntries(PRESENT.map((slot, index) => [slot, show(index === 0 ? (known.yo ?? pres[index] ?? '') : (pres[index] ?? ''), index)])),
    ...Object.fromEntries(PAST.map((slot, index) => [slot, show(indef[index] ?? '', index)])),
    part: ink(stem, known.part ?? rule.part) + after,
    ger: (isReflexive ? ink(stem, gerund.replace(/ando$/u, 'ándo').replace(/endo$/u, 'éndo') + 'se') : ink(stem, gerund)) + after,
  };
}

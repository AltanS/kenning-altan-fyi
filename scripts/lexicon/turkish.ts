/**
 * Turkish forms by rule: vowel harmony, soft consonants, buffer letters and compounds.
 * What the rules cannot know (kâğıt and kâğıdı, burun and burnu, saat and saati) is in exceptions/turkish.ts.
 */
import type { Marked } from '#app/lib/lang';
import { TR_NOUNS, TR_VERBS, type TurkishYorStem } from './exceptions/turkish.ts';
import { type Forms, lastWord } from './forms.ts';
import { ending, joinInk } from './ink.ts';

const VOWELS = 'aeıioöuüâîû';
const VOICELESS = 'fstkçşhp';

interface Harmony {
  /** e or a */
  low: string;
  /** i, ı, ü or u */
  high: string;
}

const HARMONY = new Map(
  Object.entries<Harmony>({
    a: { low: 'a', high: 'ı' },
    â: { low: 'a', high: 'ı' },
    ı: { low: 'a', high: 'ı' },
    o: { low: 'a', high: 'u' },
    u: { low: 'a', high: 'u' },
    û: { low: 'a', high: 'u' },
    e: { low: 'e', high: 'i' },
    i: { low: 'e', high: 'i' },
    î: { low: 'e', high: 'i' },
    ö: { low: 'e', high: 'ü' },
    ü: { low: 'e', high: 'ü' },
  }),
);
/** saat, kalp, gol: a back vowel in the word, front vowels in the endings. */
const FRONTED = new Map(
  Object.entries<Harmony>({
    a: { low: 'e', high: 'i' },
    o: { low: 'e', high: 'ü' },
    u: { low: 'e', high: 'ü' },
  }),
);

function vowelsOf(word: string): string[] {
  return [...word].filter((letter) => VOWELS.includes(letter));
}

function harmonyOf(word: string, isFront: boolean): Harmony {
  const vowel = vowelsOf(word).at(-1) ?? '';
  const harmony = (isFront ? FRONTED.get(vowel) : undefined) ?? HARMONY.get(vowel);
  if (harmony === undefined) throw new Error('No vowel in "' + word + '"');
  return harmony;
}

function endsInVowel(word: string): boolean {
  return VOWELS.includes(word.at(-1) ?? ' ');
}

/** d becomes t after f, s, t, k, ç, ş, h, p. */
function dental(word: string): string {
  return VOICELESS.includes(word.at(-1) ?? ' ') ? 't' : 'd';
}

const SOFT = new Map(Object.entries({ p: 'b', ç: 'c', k: 'ğ' }));

/** kitap, kitab-. Only words with two vowels or more. One syllable keeps its letter (top, topu) unless the table says otherwise. */
export function softStem(word: string): string {
  if (vowelsOf(word).length < 2) return word;
  if (word.endsWith('nk')) return word.slice(0, -1) + 'g';
  const last = SOFT.get(word.at(-1) ?? '');
  return last === undefined ? word : word.slice(0, -1) + last;
}

/** Forms of a plain noun. In a phrase (erkek kardeş) only the last word changes. */
function plainNoun(lemma: string): Forms {
  const { before, word } = lastWord(lemma);
  const rule = TR_NOUNS.get(lemma) ?? TR_NOUNS.get(word) ?? {};
  const { low, high } = harmonyOf(word, rule.isFront === true);
  const d = dental(word);
  const shared = {
    pl: ending(lemma, 'l' + low + 'r'),
    'loc.sg': ending(lemma, d + low),
    'abl.sg': ending(lemma, d + low + 'n'),
  };
  if (endsInVowel(word) && rule.stem === undefined) {
    return {
      ...shared,
      'acc.sg': ending(lemma, 'y' + high),
      'dat.sg': ending(lemma, 'y' + low),
      'gen.sg': ending(lemma, 'n' + high + 'n'),
      'poss.1sg': ending(lemma, 'm'),
      'poss.2sg': ending(lemma, 'n'),
      'poss.3sg': ending(lemma, 's' + high),
    };
  }
  const stem = before + (rule.stem ?? (rule.isHard === true ? word : softStem(word)));
  return {
    ...shared,
    'acc.sg': ending(stem, high),
    'dat.sg': ending(stem, low),
    'gen.sg': ending(stem, high + 'n'),
    'poss.1sg': ending(stem, high + 'm'),
    'poss.2sg': ending(stem, high + 'n'),
    'poss.3sg': ending(stem, high),
  };
}

/**
 * otobüs durağı, yatak odası: the second word already carries "its". `base` is the phrase without that ending.
 * Case endings follow with n (odasını), the plural goes inside (odaları), and "my" replaces "its" (odam).
 */
function compoundNoun(lemma: string, base: string): Forms {
  const inner = plainNoun(base);
  const { low, high } = harmonyOf(lemma, false);
  const plural = harmonyOf(inner['pl'] ?? base, false);
  return {
    pl: joinInk(inner['pl'] ?? '', '|' + plural.high + '|'),
    'acc.sg': ending(lemma, 'n' + high),
    'dat.sg': ending(lemma, 'n' + low),
    'loc.sg': ending(lemma, 'nd' + low),
    'abl.sg': ending(lemma, 'nd' + low + 'n'),
    'gen.sg': ending(lemma, 'n' + high + 'n'),
    'poss.1sg': inner['poss.1sg'] ?? '',
    'poss.2sg': inner['poss.2sg'] ?? '',
    'poss.3sg': lemma,
  };
}

/**
 * "sığır eti" with the rule of a plain noun gives "sığır etiler". So a phrase that ends like a compound must be in
 * the table: with its base, or with an empty rule when its last word only looks like one.
 */
export function turkishNoun(lemma: string): Forms {
  if (/ .*[ıiuü]$/u.test(lemma) && !TR_NOUNS.has(lemma)) throw new Error('"' + lemma + '" ends like a compound, add its base to exceptions/turkish.ts');
  const base = TR_NOUNS.get(lemma)?.base;
  return base === undefined ? plainNoun(lemma) : compoundNoun(lemma, base);
}

/** The stem before -yor: gel-i, bekle to bekl-i, söyle to söyl-ü, git to gid-i, oku stays oku. */
function yorStem(stem: string): TurkishYorStem {
  const irregular = TR_VERBS.get(stem);
  if (irregular !== undefined) return irregular;
  const last = stem.at(-1) ?? '';
  if (!endsInVowel(stem)) return { stem, vowel: harmonyOf(stem, false).high };
  if (last !== 'a' && last !== 'e') return { stem: stem.slice(0, -1), vowel: last };
  const cut = stem.slice(0, -1);
  return { stem: cut, vowel: harmonyOf(cut, false).high };
}

/**
 * dişlerini fırçalamak: the ending says whose teeth, so it goes with the person, dişlerimi fırçalıyorum. Only a thing
 * in the plural (-lerini) is one that belongs to the person. "tadını çıkarmak" is the taste of something else.
 */
function ownThing(before: string, person: string): Marked {
  const [, plural] = /^(.+l[ae]r)[ıi]n[ıi] $/u.exec(before) ?? [];
  if (plural === undefined) return before;
  const { high } = harmonyOf(plural, false);
  const owner = new Map(Object.entries({ '1sg': 'm', '1pl': 'm' + high + 'z', '2pl': 'n' + high + 'z' })).get(person) ?? 'n';
  return ending(plural, high + owner + high) + ' ';
}

const YOR = { '1sg': 'um', '2sg': 'sun', '3sg': '', '1pl': 'uz', '2pl': 'sunuz', '3pl': 'lar' };

/** A verb lemma ends in -mek or -mak. In a phrase (yardım etmek) only the last word changes. */
export function turkishVerb(lemma: string): Forms {
  const { before, word } = lastWord(lemma);
  if (!/m[ae]k$/u.test(word)) throw new Error('Not a Turkish infinitive: ' + lemma);
  const stem = word.slice(0, -3);
  const yor = yorStem(stem);
  const { low, high } = harmonyOf(stem, false);
  const past = dental(stem) + high;
  const PAST = { '1sg': 'm', '2sg': 'n', '3sg': '', '1pl': 'k', '2pl': 'n' + high + 'z', '3pl': 'l' + low + 'r' };
  return {
    ...Object.fromEntries(Object.entries(YOR).map(([person, suffix]) => ['yor.' + person, ownThing(before, person) + ending(yor.stem, yor.vowel + 'yor' + suffix)])),
    'neg.yor.3sg': before + ending(stem, 'm' + high + 'yor'),
    ...Object.fromEntries(Object.entries(PAST).map(([person, suffix]) => ['past.' + person, ownThing(before, person) + ending(stem, past + suffix)])),
    inf: before + ending(stem, word.slice(-3)),
  };
}

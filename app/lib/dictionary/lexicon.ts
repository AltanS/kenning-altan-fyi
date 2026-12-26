/**
 * The word list, made searchable. One index per language, built when that language is first asked for.
 *
 * Words are found as they are written, and only then without their accents: "kir" (dirt) must not answer
 * for "kır" (countryside), but a reader without a Turkish keyboard still finds "çocuk" with "cocuk".
 * Forms are found as they are written and in no other way: an ending that is nearly right is a guess.
 * A phrase is found by its whole text: with the free differences of the answer check, and only then with its
 * marks missing. No two phrases of the phrasebook are the same without them, a test reads them all.
 */
import type { Concept, LexiconPack, Phrase, Word } from '#app/lib/dictionary/contracts';
import { foldForSearch, lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import { LANGS, plain, type Lang, type Marked } from '#app/lib/lang';
import { baseLetters, normalise, readings, unmarked } from '#app/lib/tutor/check/normalise';

export interface ListWord {
  concept: Concept;
  word: Word;
  /** The word that was found, as the list writes it: the lemma, or the other word for the same thing. */
  headword: string;
}

export interface ListForm {
  concept: Concept;
  word: Word;
  slot: string;
  marked: Marked;
}

export interface Lexicon {
  version: string;
  concept(id: string): Concept | null;
  words(text: string, lang: Lang): ListWord[];
  /** The rows of the form tables that read exactly like this. */
  forms(text: string, lang: Lang): ListForm[];
  /** The phrase that is said like this in this language, shown or not. null for every other text. */
  phrase(text: string, lang: Lang): Phrase | null;
  /** The languages in which the text is a phrase. Those that write it exactly like this, if there are any. */
  phraseLangs(text: string): Lang[];
  /** How many words of the text are headwords, per language. For telling the languages apart. */
  hits(text: string): Partial<Record<Lang, number>>;
}

interface LanguageIndex {
  exact: Map<string, ListWord[]>;
  folded: Map<string, ListWord[]>;
}

/** Longer texts name their language without help from the list. */
const HIT_WORDS = 12;

const OUTER_MARKS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** "  Guten Morgen! " and "guten morgen" are one key. Case follows the language: Turkish I is ı. */
export function listKey(text: string, lang: Lang): string {
  return lowerCaseFor(text.normalize('NFC').replaceAll(OUTER_MARKS, '').replaceAll(/\s+/gu, ' '), lang);
}

function add<T>(index: Map<string, T[]>, key: string, value: T): void {
  const found = index.get(key);
  if (found === undefined) {
    index.set(key, [value]);
    return;
  }
  found.push(value);
}

/** Every way the list writes one word, with the headword it stands for. */
function spellings(word: Word, concept: Concept, lang: Lang): { text: string; headword: string }[] {
  const { lemma, article, also = [], variants = [] } = word;
  const all = [
    { text: lemma, headword: lemma },
    ...variants.map((text) => ({ text, headword: lemma })),
    ...also.map((text) => ({ text, headword: text })),
  ];
  if (article !== undefined) all.push({ text: `${article} ${lemma}`, headword: lemma });
  if (lang === 'en' && concept.pos === 'verb') all.push({ text: `to ${lemma}`, headword: lemma });
  return all;
}

function indexWords(concepts: readonly Concept[], lang: Lang): LanguageIndex {
  const exact = new Map<string, ListWord[]>();
  const folded = new Map<string, ListWord[]>();
  for (const concept of concepts) {
    const word = concept.words[lang];
    for (const { text, headword } of spellings(word, concept, lang)) {
      const key = listKey(text, lang);
      add(exact, key, { concept, word, headword });
      add(folded, foldForSearch(key, lang), { concept, word, headword });
    }
  }
  return { exact, folded };
}

function indexForms(concepts: readonly Concept[], lang: Lang): Map<string, ListForm[]> {
  const forms = new Map<string, ListForm[]>();
  for (const concept of concepts) {
    const word = concept.words[lang];
    for (const [slot, marked] of Object.entries(word.forms)) {
      add(forms, listKey(plain(marked), lang), { concept, word, slot, marked });
    }
  }
  return forms;
}

interface PhraseIndex {
  exact: Map<string, Phrase>;
  /** Without marks. Each text stays with its phrase, because a mark can be missing and must not be another one. */
  bare: Map<string, { text: string; phrase: Phrase }[]>;
}

/** The text without the marks of its letters, its hyphens and its apostrophes: "Hesabı" and "hesabi" are one key. */
function bareText(text: string, lang: Lang): string {
  // English has no marked letter of its own, but it borrows some, and no English keyboard has the ü of "Türkiye".
  const own = lang === 'en' ? text.normalize('NFD').replaceAll(/\p{M}/gu, '') : text;
  return unmarked(baseLetters(own, lang), lang);
}

/** Two phrases can share a text. The one that shows it wins over the one that only knows it, then the first. */
function indexPhrases(phrases: readonly Phrase[], lang: Lang): PhraseIndex {
  const shown = phrases.flatMap((phrase) => phrase.texts[lang].map(({ text }) => ({ text, phrase })));
  const known = phrases.flatMap((phrase) => (phrase.also?.[lang] ?? []).map((text) => ({ text, phrase })));
  const all = [...shown, ...known];
  const exact = new Map(all.map(({ text, phrase }) => [normalise(text, lang), phrase] as const).toReversed());
  const bare: PhraseIndex['bare'] = new Map();
  for (const entry of all) add(bare, bareText(entry.text, lang), entry);
  return { exact, bare };
}

function lettersOf(text: string, lang: Lang): string[] {
  return [...lowerCaseFor(text.normalize('NFC'), lang)].filter((letter) => /[\p{L}\p{N}]/u.test(letter));
}

/**
 * A keyboard without the marks leaves them out. It does not write other ones: "llegó tarde" (they were late)
 * must not find "llego tarde" (I am going to be late).
 */
function onlyMissesMarks(typed: string, written: string, lang: Lang): boolean {
  const has = lettersOf(typed, lang);
  const wants = lettersOf(written, lang);
  const isBare = (letter: string): boolean => letter === bareText(letter, lang);
  if (has.length !== wants.length) return has.every(isBare);
  return has.every((letter, at) => letter === wants[at] || letter === bareText(wants[at] ?? '', lang));
}

/** One value per language, made at the first question. */
function perLanguage<T>(make: (lang: Lang) => T): (lang: Lang) => T {
  const made = new Map<Lang, T>();
  return (lang) => {
    const found = made.get(lang);
    if (found !== undefined) return found;
    const fresh = make(lang);
    made.set(lang, fresh);
    return fresh;
  };
}

/** The word was found by its other name: "bitte" for "gern geschehen". */
function isOtherName({ headword, word }: ListWord): boolean {
  return headword !== word.lemma;
}

/**
 * "bitte" is "please" before it is "you're welcome" or "here you are": a word that is called like this comes before
 * one that only can be, and a common word before a rare one.
 */
function likelyFirst(found: readonly ListWord[]): ListWord[] {
  return found.toSorted((a, b) => Number(isOtherName(a)) - Number(isOtherName(b)) || a.concept.band - b.concept.band);
}

/** "Essen" is the noun and "essen" the verb: the word with the same capitals comes first. */
function sameCaseFirst(found: readonly ListWord[], text: string): ListWord[] {
  const written = text.normalize('NFC').replaceAll(OUTER_MARKS, '');
  return found.toSorted((a, b) => Number(b.headword === written) - Number(a.headword === written));
}

export function createLexicon(pack: LexiconPack): Lexicon {
  const { concepts, phrases, version } = pack;
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const wordsOf = perLanguage((lang) => indexWords(concepts, lang));
  const formsOf = perLanguage((lang) => indexForms(concepts, lang));
  const phrasesOf = perLanguage((lang) => indexPhrases(phrases, lang));

  function words(text: string, lang: Lang): ListWord[] {
    const key = listKey(text, lang);
    if (key === '') return [];
    const { exact, folded } = wordsOf(lang);
    const found = exact.get(key) ?? folded.get(foldForSearch(key, lang)) ?? [];
    return sameCaseFirst(likelyFirst(found), text);
  }

  function exactPhrase(text: string, lang: Lang): Phrase | null {
    const { exact } = phrasesOf(lang);
    for (const key of readings(text, lang)) {
      const found = exact.get(key);
      if (found !== undefined && key !== '') return found;
    }
    return null;
  }

  function barePhrase(text: string, lang: Lang): Phrase | null {
    const { bare } = phrasesOf(lang);
    // Only Turkish reads a capital I in two ways. The others keep their umlauts here, which a reading spells out.
    for (const typed of lang === 'tr' ? readings(text, lang) : [text]) {
      const key = bareText(typed, lang);
      const found = bare.get(key)?.find((entry) => onlyMissesMarks(typed, entry.text, lang));
      if (found !== undefined && key !== '') return found.phrase;
    }
    return null;
  }

  return {
    version,
    concept: (id) => byId.get(id) ?? null,
    words,
    forms(text, lang) {
      const key = listKey(text, lang);
      // The dictionary form has no ending to explain, also where a table repeats it.
      const found = (formsOf(lang).get(key) ?? []).filter((form) => listKey(form.word.lemma, lang) !== key);
      return found.toSorted((a, b) => a.concept.band - b.concept.band);
    },
    phrase: (text, lang) => exactPhrase(text, lang) ?? barePhrase(text, lang),
    phraseLangs(text) {
      const exact = LANGS.filter((lang) => exactPhrase(text, lang) !== null);
      return exact.length > 0 ? exact : LANGS.filter((lang) => barePhrase(text, lang) !== null);
    },
    hits(text) {
      const tokens = text.split(/\s+/u).slice(0, HIT_WORDS);
      const whole = (lang: Lang): number => (tokens.length > 1 ? words(text, lang).length : 0);
      const count = (lang: Lang): number =>
        tokens.filter((token) => wordsOf(lang).exact.has(listKey(token, lang)) && listKey(token, lang) !== '').length;
      return Object.fromEntries(LANGS.map((lang) => [lang, count(lang) + Math.min(1, whole(lang))]));
    },
  };
}

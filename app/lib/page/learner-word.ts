/**
 * The word a lookup teaches: in the language the reader studies, with one meaning in the other language.
 *
 * It can stand on either side of the arrow. Who looks up "bill" to say it in Turkish learns "hesap".
 */
import type { ListSense, WordAnswer, WordLayer } from '#app/lib/dictionary/contracts';
import { listKey, type Lexicon } from '#app/lib/dictionary/lexicon';
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import { glossOf } from '#app/lib/dictionary/lookup';
import type { Lang } from '#app/lib/lang';
import type { LearnerItem } from '#app/lib/store/ports';

export type LearnerWord = Pick<
  LearnerItem,
  'lang' | 'lemma' | 'glossLang' | 'gloss' | 'glossSource' | 'conceptId' | 'local'
>;

export function layerOf<S extends WordLayer['source']>(
  answer: WordAnswer,
  source: S,
): Extract<WordLayer, { source: S }> | null {
  return answer.layers.find((layer): layer is Extract<WordLayer, { source: S }> => layer.source === source) ?? null;
}

/** "das Schloss": a noun stands with its article where the language has one. */
export function headOf({ lemma, article }: { lemma: string; article: string | null }): string {
  return article === null ? lemma : `${article} ${lemma}`;
}

/** The meanings of the word list, over all its layers, in the order the screen shows them. */
export function listMeanings(answer: WordAnswer) {
  return answer.layers.flatMap((layer) =>
    layer.source === 'list' ?
      layer.senses.map((sense) => ({ ...sense, lemma: layer.lemma, pos: layer.pos, article: layer.article }))
    : [],
  );
}

export type ListMeaning = ReturnType<typeof listMeanings>[number];

/** A translation as the card draws it: one word in large letters, and the other words for the same thing after it. */
export interface ShownWord {
  text: string;
  others: readonly string[];
}

export interface ShownWordInput extends Pick<WordAnswer, 'into'> {
  studied: Lang;
  lexicon: Lexicon | null;
}

/**
 * The gloss of a meaning, taken apart. The list says where a word ends: "one moment, please" is one. Its article
 * comes along for who learns the language, and nobody else needs it.
 */
export function shownWord(
  { conceptId, gloss }: Pick<ListSense, 'conceptId' | 'gloss'>,
  { into, studied, lexicon }: ShownWordInput,
): ShownWord {
  const word = lexicon?.concept(conceptId)?.words[into];
  if (word === undefined) return { text: gloss, others: [] };
  const { lemma, article = null, also = [] } = word;
  return { text: headOf({ lemma, article: studied === into ? article : null }), others: also };
}

/** What the reader's own file and the engine add to the word list. A word that stands above already is not said again. */
export function addedLayers(answer: WordAnswer) {
  const { into } = answer;
  const said = new Set(
    listMeanings(answer).flatMap(({ gloss }) => gloss.split(', ').map((word) => listKey(word, into))),
  );
  const own = layerOf(answer, 'device');
  const translations = own?.translations.filter((word) => !said.has(listKey(word, into))) ?? [];
  const device = own === null || translations.length === 0 ? null : { ...own, translations };
  for (const word of translations) said.add(listKey(word, into));
  const engine = layerOf(answer, 'guess');
  const guess = engine === null || said.has(listKey(engine.text, into)) ? null : engine;
  return { device, guess };
}

/** The capital at the start of a sentence is not part of the word. In German it can be, so there it stays. */
export function withoutSentenceCapital(word: string, { lang, isFirst }: { lang: Lang; isFirst: boolean }): string {
  if (!isFirst || lang === 'de') return word;
  const [first = '', ...rest] = Array.from(word);
  return lowerCaseFor(first, lang) + rest.join('');
}

export interface LearnerWordInput {
  answer: WordAnswer;
  /** The language the reader studies: one of the two of the answer. */
  studied: Lang;
  /** The meaning the reader picked, else the first one counts. */
  conceptId: string | null;
  lexicon: Lexicon | null;
  /** True when the word opens its sentence. */
  isFirst?: boolean;
}

/** null when the lookup gives nothing to learn. */
export function learnerWord({
  answer,
  studied,
  conceptId,
  lexicon,
  isFirst = false,
}: LearnerWordInput): LearnerWord | null {
  const { surface, lang, into } = answer;
  const meanings = listMeanings(answer);
  const meaning = meanings.find((candidate) => candidate.conceptId === conceptId) ?? meanings[0];

  if (studied === into) {
    // Only the word list may name the word to learn. An engine that translates INTO the learned language can be wrong.
    const concept = meaning === undefined ? null : (lexicon?.concept(meaning.conceptId) ?? null);
    if (concept === null) return null;
    return {
      lang: into,
      lemma: concept.words[into].lemma,
      glossLang: lang,
      gloss: glossOf({ concept }, lang),
      glossSource: 'list',
      conceptId: concept.id,
    };
  }

  if (meaning !== undefined) {
    return {
      lang,
      lemma: meaning.lemma,
      glossLang: into,
      gloss: meaning.gloss,
      glossSource: 'list',
      conceptId: meaning.conceptId,
    };
  }
  const device = layerOf(answer, 'device');
  if (device !== null) {
    // Text of the reader's own file stays on this device: only `local` is never sent.
    return {
      lang,
      lemma: device.headword,
      glossLang: into,
      gloss: '',
      glossSource: 'device',
      conceptId: null,
      local: { gloss: device.translations.join(', ') },
    };
  }
  const guess = layerOf(answer, 'guess');
  if (guess === null) return null;
  return {
    lang,
    lemma: withoutSentenceCapital(surface, { lang, isFirst }),
    glossLang: into,
    gloss: guess.text,
    glossSource: 'guess',
    conceptId: null,
  };
}

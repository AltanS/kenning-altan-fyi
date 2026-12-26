/**
 * Looks one word up in everything this device has: the word list, the reader's own dictionary file, and
 * the translation engine. The answers stand beside each other with their source, they are never merged.
 */
import type {
  Concept,
  FormMatch,
  LangNote,
  ListSense,
  LookUpWord,
  WordLayer,
  WordQuery,
} from '#app/lib/dictionary/contracts';
import type { Lexicon, ListForm, ListWord } from '#app/lib/dictionary/lexicon';
import { markedParts, plain, type Lang } from '#app/lib/lang';
import { groupBy } from '#app/lib/page/group-by';

export type DeviceAnswer = Omit<Extract<WordLayer, { source: 'device' }>, 'source'>;
export type GuessAnswer = Omit<Extract<WordLayer, { source: 'guess' }>, 'source'>;
type ListLayer = Extract<WordLayer, { source: 'list' }>;

/** Each source answers null when it knows nothing. None of them rejects. */
export interface LookUpSources {
  lexicon: () => Promise<Lexicon | null>;
  device: (query: WordQuery) => Promise<DeviceAnswer | null>;
  /** `isAlone`: nothing else knows the word, so the guess holds nothing back and gets more time. */
  guess: (query: WordQuery, isAlone: boolean) => Promise<GuessAnswer | null>;
  /** The course unit that teaches a form slot. */
  unitOfSlot: (lang: Lang, slot: string) => Promise<string | null>;
  /** The language of the app. A hint tells two meanings apart, so it must be in the one language every reader reads. */
  hintLang: () => Lang;
}

/** "die Schlösser", "las casas": as it is said, so the article comes along where the language has one. */
export function pluralOf({ word }: Pick<ListWord, 'word'>, lang: Lang): string | null {
  const marked = word.forms.pl;
  if (marked === undefined) return null;
  const text = plain(marked);
  if (lang === 'de') return `die ${text}`;
  if (lang === 'es') return `${word.gender === 'f' ? 'las' : 'los'} ${text}`;
  return text;
}

/** The word itself and the other words for the same thing. */
export function glossOf(found: Pick<ListWord, 'concept'>, into: Lang): string {
  const { lemma, also = [] } = found.concept.words[into];
  return [lemma, ...also].join(', ');
}

/** What the list says about the word in these languages, and in no other: who learns German reads nothing about Turkish. */
export function notesOf(
  { notes }: Pick<Concept, 'notes'>,
  { about, readIn }: { about: readonly Lang[]; readIn: Lang },
): LangNote[] {
  return about.flatMap((lang) => {
    const text = notes?.[lang]?.[readIn];
    return text === undefined ? [] : [{ lang, text }];
  });
}

interface ShownQuery extends WordQuery {
  hintLang: Lang;
}

function senseOf({ concept }: ListWord, { lang, into, hintLang }: ShownQuery): ListSense {
  const sense: ListSense = {
    conceptId: concept.id,
    gloss: glossOf({ concept }, into),
    hint: concept.hint?.[hintLang] ?? null,
    example: { target: concept.example[lang], gloss: concept.example[into] },
  };
  const notes = notesOf(concept, { about: [lang, into], readIn: hintLang });
  if (notes.length > 0) sense.notes = notes;
  return sense;
}

/** One layer per word: "Essen" the noun and "essen" the verb are two, the two meanings of "Schloss" are one. */
function listLayers(found: readonly ListWord[], query: ShownQuery): ListLayer[] {
  const groups = groupBy(found, ({ headword, concept }) => `${concept.pos} ${headword}`);
  return [...groups.values()].flatMap((group) => {
    const [first] = group;
    if (first === undefined) return [];
    const { headword, word, concept } = first;
    // What the list says about the form belongs to its lemma, not to the other word for the same thing.
    const isLemma = headword === word.lemma;
    const senses = new Map(group.map((entry) => [entry.concept.id, senseOf(entry, query)]));
    return [
      {
        source: 'list' as const,
        lemma: headword,
        pos: concept.pos,
        article: isLemma ? (word.article ?? null) : null,
        plural: isLemma ? pluralOf(first, query.lang) : null,
        senses: [...senses.values()],
      },
    ];
  });
}

async function formMatches(
  forms: readonly ListForm[],
  query: WordQuery,
  unitOfSlot: LookUpSources['unitOfSlot'],
): Promise<FormMatch[]> {
  // "Schloss" is two concepts with one table. One row of it is one form.
  const distinct = new Map(forms.map((form) => [`${form.word.lemma} ${form.slot}`, form]));
  return Promise.all(
    [...distinct.values()].map(async ({ word, slot, marked }) => ({
      lemma: word.lemma,
      parts: markedParts(marked),
      slot,
      unitId: await unitOfSlot(query.lang, slot),
    })),
  );
}

export function createLookUpWord({ lexicon, device, guess, unitOfSlot, hintLang }: LookUpSources): LookUpWord {
  return async (query) => {
    const { surface, lang, into } = query;
    const [list, ownFile] = await Promise.all([lexicon(), device(query)]);
    const words = list?.words(surface, lang) ?? [];
    const forms = list?.forms(surface, lang) ?? [];
    const inflected = forms.map((form): ListWord => ({
      concept: form.concept,
      word: form.word,
      headword: form.word.lemma,
    }));
    const layers: WordLayer[] = listLayers([...words, ...inflected], { ...query, hintLang: hintLang() });
    // The reader's file holds dictionary forms, so "okula" is asked again as "okul".
    const lemma = inflected[0]?.headword;
    const own = ownFile ?? (lemma === undefined ? null : await device({ ...query, surface: lemma }));
    if (own !== null) layers.push({ source: 'device', ...own });
    const engine = await guess(query, layers.length === 0);
    if (engine !== null) layers.push({ source: 'guess', ...engine });
    return { surface, lang, into, layers, forms: await formMatches(forms, query, unitOfSlot) };
  };
}

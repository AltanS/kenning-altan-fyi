/**
 * A second translation beside the one of the engine, for every pair of the four languages. Where the row has room for
 * facts, the model also gets what the word list says about the words, and three worked examples. Without them a small
 * model made one in four translations into Turkish wrong, most of them by a word or a form that the list knows.
 */
import type { ChatMessage } from '#app/lib/ai/contracts';
import { LETTERS_PER_TOKEN } from '#app/lib/ai/tutor/contracts';
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { pairKey, plain, type Lang, type PairKey } from '#app/lib/lang';
import { lineTokens } from '#app/lib/page/tokens';
import { LANGUAGE_NAMES, type Prompt } from './move';

const MEANING = 'Keep the meaning exactly, including negation, who does what, time and quantities.';
const IDIOMS =
  'Translate idioms and fixed phrases with the natural equivalent in the target language, never word for word.';

const TURKISH_GERMAN =
  'Keep the register: German du is Turkish sen. German Sie (formal you) and ihr (several people) are Turkish siz. Turkish sen is German du. Turkish siz is German Sie when one person is addressed politely, and ihr when several friends are addressed.';
const REGISTER = 'Keep the register: informal stays informal (du, tú, sen), polite stays polite (Sie, usted, siz).';

/** The pairs where the blind test found its own rule for "you". */
const OWN_REGISTER: ReadonlySet<PairKey> = new Set<PairKey>(['de-tr', 'tr-de']);

/** An owner, a need, and a question with a time: the sentences that lose their endings on the way into Turkish. */
const EXAMPLES: readonly Readonly<Record<Lang, string>>[] = [
  {
    en: 'My neighbour has an old car.',
    de: 'Mein Nachbar hat ein altes Auto.',
    es: 'Mi vecino tiene un coche viejo.',
    tr: 'Komşumun eski bir arabası var.',
  },
  {
    en: 'We need a big table.',
    de: 'Wir brauchen einen großen Tisch.',
    es: 'Necesitamos una mesa grande.',
    tr: 'Büyük bir masaya ihtiyacımız var.',
  },
  {
    en: 'Are you coming at seven?',
    de: 'Kommst du um sieben?',
    es: '¿Vienes a las siete?',
    tr: 'Saat yedide geliyor musun?',
  },
];

/**
 * The forms that nobody can build from the dictionary form alone: "kulağı" from "kulak", "aß" from "essen". No "my" form:
 * with "köpeğim" in the list, "the dog" became "my dog".
 */
const SHOWN_FORMS = {
  de: ['pl', 'pres.er', 'part'],
  en: ['past'],
  es: ['f', 'pl', 'pres.el', 'indef.el'],
  tr: ['gen.sg', 'acc.sg', 'dat.sg', 'yor.3sg', 'past.3sg'],
} as const satisfies Record<Lang, readonly string[]>;

/** "que te mejores" is one entry of the list. */
const LONGEST_ENTRY = 4;
/** "saat" is the hour and the clock. The model picks. */
const MOST_MEANINGS = 2;

export interface TranslationFacts {
  /** One line for each word that the list knows: "ear = kulak (kulağın, kulağı, kulağa)". */
  words: readonly string[];
  /** The same for each worked example, so that they show what the lines are for. */
  inExamples: readonly (readonly string[])[];
}

interface LookUp {
  from: Lang;
  to: Lang;
  lexicon: Lexicon;
}

function inTarget({ lemma, article, forms }: Word, to: Lang): string {
  const name = article === undefined ? lemma : article + ' ' + lemma;
  const others = SHOWN_FORMS[to].flatMap((slot) => forms[slot] ?? []).map(plain);
  const shown = [...new Set(others)].filter((form) => form !== lemma);
  return shown.length === 0 ? name : name + ' (' + shown.join(', ') + ')';
}

function meaningsOf(piece: string, { from, lexicon }: LookUp): Concept[] {
  const found = [...lexicon.words(piece, from), ...lexicon.forms(piece, from)].map(({ concept }) => concept);
  const content = found.filter(({ pos }) => pos !== 'function');
  return [...new Map(content.map((concept) => [concept.id, concept])).values()].slice(0, MOST_MEANINGS);
}

interface Entry {
  line: string;
  length: number;
  /** 3 is the rarest third of the list. */
  band: number;
}

/** The longest entry of the list that begins at this word. */
function entryAt(words: readonly string[], at: number, look: LookUp): Entry | null {
  for (let length = Math.min(LONGEST_ENTRY, words.length - at); length > 0; length -= 1) {
    const piece = words.slice(at, at + length).join(' ');
    const [first, ...others] = piece.length < 2 ? [] : meaningsOf(piece, look);
    if (first === undefined) continue;
    const meanings = [first, ...others].map(({ words: inLangs }) => inTarget(inLangs[look.to], look.to));
    return { line: piece + ' = ' + [...new Set(meanings)].join(' or '), length, band: first.band };
  }
  return null;
}

function wordLines(text: string, mostTokens: number, look: LookUp): string[] {
  const words = lineTokens(text).map(({ word }) => word);
  const entries: Entry[] = [];
  for (let at = 0; at < words.length;) {
    const entry = entryAt(words, at, look);
    if (entry !== null) entries.push(entry);
    at += entry?.length ?? 1;
  }
  // A long text has more words than room. The rare ones are those that a small model does not know.
  const kept = new Set<string>();
  let letters = 0;
  for (const { line } of entries.toSorted((a, b) => b.band - a.band)) {
    if (letters + line.length > mostTokens * LETTERS_PER_TOKEN) break;
    if (!kept.has(line)) letters += line.length;
    kept.add(line);
  }
  return [...new Set(entries.map(({ line }) => line))].filter((line) => kept.has(line));
}

export interface FactsInput extends Omit<LookUp, 'lexicon'> {
  text: string;
  /** null while the word list is not on this device: the examples stand alone then. */
  lexicon: Lexicon | null;
  mostTokens: number;
}

export function translationFacts({ text, from, to, lexicon, mostTokens }: FactsInput): TranslationFacts {
  if (lexicon === null) return { words: [], inExamples: EXAMPLES.map(() => []) };
  const linesOf = (piece: string): string[] => wordLines(piece, mostTokens, { from, to, lexicon });
  return { words: linesOf(text), inExamples: EXAMPLES.map((example) => linesOf(example[from])) };
}

export interface TranslationInput {
  text: string;
  from: Lang;
  to: Lang;
  /** null: a bigger model, which does better by itself. */
  facts: TranslationFacts | null;
}

export function secondTranslation({ text, from, to, facts }: TranslationInput): Prompt {
  const source = LANGUAGE_NAMES[from];
  const target = LANGUAGE_NAMES[to];
  const register = OWN_REGISTER.has(pairKey(from, to)) ? TURKISH_GERMAN : REGISTER;
  const question = (piece: string, words: readonly string[]): string =>
    [
      `Translate from ${source} to ${target}. Reply with the translation only.`,
      ...(words.length === 0 ? [] : ['From the dictionary: ' + words.join('; ')]),
      piece,
    ].join('\n\n');
  const shown = (facts?.inExamples ?? []).flatMap((words, at): ChatMessage[] => {
    const example = EXAMPLES[at];
    if (example === undefined) return [];
    return [
      { role: 'user', content: question(example[from], words) },
      { role: 'assistant', content: example[to] },
    ];
  });
  return {
    system: `You are a professional translator between ${source} and ${target}. ${MEANING} ${register} ${IDIOMS}`,
    messages: [...shown, { role: 'user', content: question(text, facts?.words ?? []) }],
  };
}

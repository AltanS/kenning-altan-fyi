/** What the partner knows, and which of those sentences a text is about. */
import type { LineKind } from '#app/lib/ai/features/talk/question';
import type { TalkCard, TalkState } from '#app/lib/ai/features/talk/state';
import { keyOf, tellingWords, wordsOf } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer } from '#app/lib/tutor/types';

/** The learner has said something, and the partner has to answer. */
export interface Moment {
  card: TalkCard;
  /** With the last line of the learner in it, and without the answer to it. */
  state: TalkState;
  learner: string;
  /** What that line settled. */
  fresh: TalkAnswer[];
  kind: LineKind;
}

/** The facts of the card, the longer list, and the prices. */
export function knownOf(card: TalkCard): string[] {
  const prices = card.matters.flatMap((matter) => matter.answers.flatMap((answer) => answer.price ?? []));
  return [...card.facts, ...(card.knows ?? []), ...prices];
}

const SHORTEST_START = { de: 4, en: 4, es: 4, tr: 3 } satisfies Record<Lang, number>;

/** Words that tell things apart, one of them the start of the other: "Hund" and "Hunde", "çay" and "çayı". */
export function common(a: string, b: string, lang: Lang): number {
  const other = [...tellingWords(b, lang)];
  const isSame = (x: string, y: string) =>
    x === y || (Math.min(x.length, y.length) >= SHORTEST_START[lang] && (x.startsWith(y) || y.startsWith(x)));
  return [...tellingWords(a, lang)].filter((word) => other.some((known) => isSame(word, known))).length;
}

/** "The film starts at eight" and "My bus comes at quarter to eight" have only the hour in common. */
const DAY_OR_HOUR =
  /(?<!\p{L})(heute|morgen|today|tomorrow|hoy|mañana|bugün|yarın|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|two|three|four|five|six|seven|eight|nine|ten|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|(?:dört|beş|altı|yedi|sekiz|dokuz)(?:[yns]?[aeiıuü]|[dt][ae]n?)?)(?!\p{L})/giu;

/** How much of a fact a text speaks about. */
export function shared(fact: string, text: string, lang: Lang): number {
  return common(fact, text.replace(DAY_OR_HOUR, ' '), lang);
}

export function most(facts: readonly string[], text: string, lang: Lang): number {
  return Math.max(0, ...facts.map((fact) => shared(fact, text, lang)));
}

const SHORT_WORDS = 2;

/** "I'm afraid I don't know." and the same with "that" are one sentence. */
export function isUnknown(sentence: string, { lang, unknown }: TalkCard): boolean {
  const said = keyOf(sentence, lang);
  const written = keyOf(unknown, lang);
  if (said === written) return true;
  return wordsOf(sentence, lang).length > SHORT_WORDS && (written.startsWith(said) || said.startsWith(written));
}

/** The one fact that shares most words with a text. null: none does, or two do equally. */
export function closest(opts: { facts: readonly string[]; text: string; lang: Lang }): {
  fact: string;
  words: number;
} | null {
  const { facts, text, lang } = opts;
  const scored = facts.map((fact) => ({ fact, words: shared(fact, text, lang) })).toSorted((a, b) => b.words - a.words);
  const [first, second] = scored;
  if (first === undefined || first.words === 0) return null;
  const isTie = second !== undefined && second.words === first.words;
  return isTie && keyOf(first.fact, lang) !== keyOf(second.fact, lang) ? null : first;
}

/** Whether a fact may come up although nobody asked: the line says no "no" and names a thing of the fact. */
export function touches(fact: string, { learner, kind, card }: Moment): boolean {
  return kind !== 'refusal' && shared(fact, learner, card.lang) > 0;
}

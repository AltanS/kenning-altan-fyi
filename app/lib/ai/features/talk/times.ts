/** How often each ordered thing counts for the sum. Where code cannot tell, it says so, and no total is added up. */
import type { TalkLine } from '#app/lib/ai/contracts';
import { isMeant } from '#app/lib/ai/features/talk/meant';
import { asksForSomething, asksHowItIs } from '#app/lib/ai/features/talk/question';
import {
  FOR,
  JOINERS,
  MORE,
  NIGHTS,
  numberOf,
  PEOPLE,
  thingWords,
  UNITS,
  VAGUE,
} from '#app/lib/ai/features/talk/sum-words';
import { hasNegation, keyOf, sentencesOf, wordsOf } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer } from '#app/lib/tutor/types';

interface Count {
  times: number;
  /** A number was said, not only the thing. */
  isSaid: boolean;
}

interface Order {
  answers: readonly TalkAnswer[];
  lines: readonly TalkLine[];
  lang: Lang;
}

interface Mention {
  answer: TalkAnswer;
  number: number | undefined;
}

/** How far before a thing its number may stand. */
const REACH = 3;

/** The number in front of a place in the sentence: 2 for "zwei Kilo Äpfel". */
function numberBefore(words: readonly string[], at: number, lang: Lang): number | undefined {
  for (let index = at - 1; index >= Math.max(0, at - REACH); index -= 1) {
    if (JOINERS.has(words[index])) return undefined;
    const number = numberOf(words[index], lang);
    if (number !== undefined) return number;
  }
  return undefined;
}

/** The number of nights or people that the learner has named. null: none, or two that differ. */
function namedCount(lines: readonly string[], unit: RegExp, lang: Lang): number | null {
  const found = new Set(
    lines.flatMap((line) => {
      const words = wordsOf(line, lang);
      return words.flatMap((word, at) => (unit.test(word) && at > 0 ? (numberOf(words[at - 1], lang) ?? []) : []));
    }),
  );
  const [only] = found;
  return found.size === 1 && only !== undefined ? only : null;
}

/** "Un té" is too short to be found as a word. One sentence with the author's phrase and no other number is one. */
function shortNamed(answer: TalkAnswer, { lines, lang }: Order): Count | undefined {
  const holding = lines
    .filter((line) => line.who === 'learner')
    .flatMap((line) => sentencesOf(line.text, lang))
    .filter(
      (sentence) =>
        !asksForSomething(sentence, lang) && answer.phrases.some((phrase) => isMeant({ phrase, text: sentence, lang })),
    );
  const [only] = holding;
  if (only === undefined || holding.length !== 1 || VAGUE[lang].test(keyOf(only, lang))) return undefined;
  const hasNumber = wordsOf(only, lang).some((word) => (numberOf(word, lang) ?? 1) > 1);
  return hasNumber ? undefined : { times: 1, isSaid: false };
}

/** The one answer that a word names, by the start of the word: "Äpfel" for "ein kilo äpfel". */
function ownerOf(word: string, things: ReadonlyMap<TalkAnswer, Set<string>>): TalkAnswer | undefined {
  const key = word.slice(0, 5);
  const forms = [key, key.replace(/s$/, ''), key.replace(/es$/, '')];
  const owners = [...things].filter(([, own]) => forms.some((form) => own.has(form)));
  return owners.length === 1 ? owners[0]?.[0] : undefined;
}

/** "für drei Personen", "for two". */
function peopleIn(words: readonly string[], lang: Lang): number | undefined {
  const counts = words.flatMap((word, at) => {
    const number = numberOf(word, lang);
    if (number === undefined || number <= 1) return [];
    const next = words[at + 1] ?? '';
    const isFor = FOR[lang].test(words[at - 1] ?? '') && (next === '' || JOINERS.has(next));
    return PEOPLE[lang].test(next) || isFor ? [number] : [];
  });
  return counts[0];
}

/** Adds what one sentence orders to the counts. false: code cannot tell how many. */
function isCounted(opts: {
  mentions: readonly Mention[];
  people: number | undefined;
  isMore: boolean;
  counts: Map<string, Count>;
}): boolean {
  const { mentions, people, isMore, counts } = opts;
  const seen = new Set<string>();
  for (const { answer, number } of mentions) {
    if (seen.has(answer.id)) continue;
    seen.add(answer.id);
    // "Kaffee für drei Personen" says how many, "einen Kaffee für drei Personen" could mean both.
    if (people !== undefined && answer.per === undefined && number === 1) return false;
    const said = number ?? (answer.per === undefined ? people : undefined);
    const before = counts.get(answer.id);
    if (before === undefined) {
      counts.set(answer.id, { times: said ?? 1, isSaid: said !== undefined });
      continue;
    }
    if (said === undefined) continue;
    if (isMore) {
      counts.set(answer.id, { times: before.times + said, isSaid: true });
      continue;
    }
    if (before.isSaid && before.times !== said) return false;
    counts.set(answer.id, { times: said, isSaid: true });
  }
  return true;
}

/** The counts after all lines, in their order. null: one of them leaves it open. */
function countOrders({ answers, lines, lang }: Order): Map<string, Count> | null {
  const things = new Map(answers.map((answer) => [answer, thingWords(answer, lang)]));
  const counts = new Map<string, Count>();
  // What was named last, so that "Zwei Kilo, bitte." has a thing.
  let last: ReadonlySet<string> = new Set();
  const sentences = lines.flatMap(({ who, text }) => sentencesOf(text, lang).map((sentence) => ({ who, sentence })));
  for (const { who, sentence } of sentences) {
    const words = wordsOf(sentence, lang);
    const named = words.flatMap((word, at) => {
      const answer = ownerOf(word, things);
      return answer === undefined ? [] : [{ answer, at }];
    });
    const ids = new Set(named.map(({ answer }) => answer.id));
    if (who === 'partner' || asksForSomething(sentence, lang) || asksHowItIs(sentence, lang)) {
      if (named.length > 0) last = ids;
      continue;
    }
    const key = keyOf(sentence, lang);
    const isNumbered = words.some(
      (word, at) => numberOf(word, lang) !== undefined && UNITS[lang].test(words[at + 1] ?? ''),
    );
    if (named.length > 0 && (hasNegation(sentence, lang) || VAGUE[lang].test(key))) return null;
    const isPointing = named.length === 0 && isNumbered;
    if (isPointing && (last.size > 1 || VAGUE[lang].test(key))) return null;
    // "Zwei Kilo, bitte." means the thing that was named last.
    const pointed = isPointing && last.size === 1 ? answers.filter((answer) => last.has(answer.id)) : [];
    const [firstNumber] = words.flatMap((word) => numberOf(word, lang) ?? []);
    const mentions =
      named.length > 0 ?
        named.map(({ answer, at }) => ({ answer, number: numberBefore(words, at, lang) }))
      : pointed.map((answer) => ({ answer, number: firstNumber }));
    const isMore = MORE[lang].test(key);
    if (!isCounted({ mentions, people: peopleIn(words, lang), isMore, counts })) return null;
    if (named.length > 0) last = ids;
  }
  return counts;
}

/** By the id of the answer. null: how often is not sure. */
export function timesOf(order: Order): Map<string, number> | null {
  const { answers, lines, lang } = order;
  const counts = countOrders(order);
  if (counts === null) return null;
  const said = lines.filter((line) => line.who === 'learner').map((line) => line.text);
  const units = { night: namedCount(said, NIGHTS[lang], lang), person: namedCount(said, PEOPLE[lang], lang) };
  const times = new Map<string, number>();
  for (const answer of answers) {
    const counted = counts.get(answer.id) ?? shortNamed(answer, order);
    // Ordered in words that code does not know, "I take it": it cannot tell how many.
    if (answer.per === undefined && counted === undefined) return null;
    let count = answer.per === undefined ? (counted?.times ?? 1) : 1;
    for (const unit of answer.per ?? []) {
      const number = units[unit];
      if (number === null) return null;
      count *= number;
    }
    times.set(answer.id, count);
  }
  return times;
}

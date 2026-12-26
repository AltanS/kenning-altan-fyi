/**
 * The first pass over the statements of the model. A sentence that repeats, adds up money or promises a thing that
 * the card does not have is cut. Of the rest, those stay that answer the learner.
 */
import type { GuardFailure } from '#app/lib/ai/contracts';
import { isUnknown } from '#app/lib/ai/features/talk/facts';
import { promisesUnknown } from '#app/lib/ai/features/talk/promise';
import { asksForSomething, asksHowYouAre, hasQuestion, isQuestion } from '#app/lib/ai/features/talk/question';
import {
  askedIn,
  learnerLines,
  mayAsk,
  partnerLines,
  settledAnswers,
  type TalkCard,
  type TalkState,
} from '#app/lib/ai/features/talk/state';
import { isOpener, keyOf, saysYesOrNo, sentencesOf, sharedWords, wordsOf } from '#app/lib/ai/features/talk/words';
import { talkLine } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';

/**
 * 'settled': it offers what the learner has already answered, or has heard before. 'not-on-card': it promises or tells a thing that the card does not have. 'unasked': a fact, or "I do not know",
 * that nobody asked for. 'other-fact': another fact fits the question better, or it says the opposite of the fact.
 */
export type TalkFailure = GuardFailure | 'settled' | 'not-on-card' | 'unasked' | 'other-fact';
export type CheckedLine = { ok: true; text: string } | { ok: false; failure: TalkFailure };

const MAX_SENTENCES = 2;
/** "Im Hof." may come back, a whole sentence may not. */
const SHORT_WORDS = 2;

/** The model must not add up, so only code says a sum. In the letters of `keyOf`. */
const SUM = {
  de: /\b(zusammen|insgesamt|das macht|macht das|das sind|das waren)\b/,
  en: /\b(total|altogether|together|that will be|that is|that s|will be|would be|comes? to)\b/,
  es: /\b(en total|todo junto|son|serian|seria|es todo)\b/,
  tr: /\b(toplam|hepsi|toplami|tutar|tutuyor|ediyor|borcunuz)\b/,
} satisfies Record<Lang, RegExp>;

/** These words are about a sum even without a number: "Toplam kaç lira istersiniz?" */
const TOTAL = /\b(insgesamt|altogether|in total|en total|toplam\w*)\b/;

function cardText(card: TalkCard): string {
  const { facts, lines, total, unknown, opening, close, matters } = card;
  const sayings = matters.flatMap((matter) =>
    matter.answers.flatMap((answer) => [answer.say, answer.price, answer.note]),
  );
  return [...facts, ...lines, total, unknown, opening, close, ...sayings].join(' ');
}

const MONEY = /\b(euros?|cent|centimos?|pounds?|pence|lira\w*)\b/;
/** Two or more. In the letters of `keyOf`. */
const SEVERAL = {
  de: /\b([2-9]|\d{2,}|zwei|drei|vier|funf|sechs|sieben|acht|neun|zehn)\b/,
  en: /\b([2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten)\b/,
  es: /\b([2-9]|\d{2,}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/,
  tr: /\b([2-9]|\d{2,}|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)\b/,
} satisfies Record<Lang, RegExp>;

interface Said {
  card: TalkCard;
  /** With the last line of the learner in it, and without the line that is checked. */
  state: TalkState;
  /** The last line of the learner. */
  learner: string;
}

function isWrongSum(sentence: string, { card, state }: Said): boolean {
  const key = keyOf(sentence, card.lang);
  // "That will be 3 pounds 20." for the two coffees of an earlier line.
  const several = learnerLines(state).some((line) => SEVERAL[card.lang].test(keyOf(line, card.lang)));
  if (several && MONEY.test(key) && SUM[card.lang].test(key)) return true;
  if (!TOTAL.test(key) && !(/\d/.test(sentence) && SUM[card.lang].test(key))) return false;
  return settledAnswers(state).filter((answer) => answer.price !== undefined).length > 1;
}

function isRepeat(sentence: string, { card, state, learner }: Said): boolean {
  const { lang } = card;
  if (isUnknown(sentence, card)) return false;
  // A fact may be said again to somebody who asks for it.
  if (wordsOf(sentence, lang).length <= SHORT_WORDS || hasQuestion(learner, lang)) return false;
  const key = keyOf(sentence, lang);
  return partnerLines(state).some((line) => sentencesOf(line, lang).some((earlier) => keyOf(earlier, lang) === key));
}

/** "Hier ist ein Stück zum Probieren." is the author's own reply, so only a repeat stops it. */
function isSaying(sentence: string, { card, state }: Said): boolean {
  const { lang } = card;
  const key = keyOf(sentence, lang);
  const sayings = settledAnswers(state).flatMap((answer) => sentencesOf(answer.say ?? '', lang));
  return sayings.some((saying) => keyOf(saying, lang) === key);
}

/** "Half past four is still free." to somebody who has just taken it, or who has heard the offer and spoke of a fever. */
function offersAgain(sentence: string, { card, state, learner }: Said): boolean {
  if (hasQuestion(learner, card.lang)) return false;
  return askedIn(card, sentence).some((matter) => !mayAsk(state, matter));
}

function failureOf(sentence: string, moment: Said): TalkFailure | null {
  if (isSaying(sentence, moment)) return isRepeat(sentence, moment) ? 'repeat' : null;
  const { card, learner } = moment;
  if (offersAgain(sentence, moment)) return 'settled';
  if (promisesUnknown({ sentence, learner, known: cardText(card), lang: card.lang })) return 'not-on-card';
  if (isWrongSum(sentence, moment)) return 'new-number';
  if (isRepeat(sentence, moment)) return 'repeat';
  return null;
}

/**
 * Which statements stay. Somebody who asks gets the answer and not a second fact, and no "How interesting!" about
 * the partner's own answer. The answer is what shares a word with the question, else the first known fact.
 */
function statementsToKeep(statements: string[], { card, learner }: Said): string[] {
  const { lang, facts } = card;
  const asked = sentencesOf(learner, lang).filter((said) => isQuestion(said, lang) && !asksHowYouAre(said, lang));
  if (asked.length === 0) return statements.slice(0, MAX_SENTENCES);
  // A fact beside it would only sound like the answer.
  const unknown = statements.find((statement) => isUnknown(statement, card));
  if (unknown !== undefined) return [unknown];
  const answers = statements.filter(
    (statement, index) => (index === 0 && saysYesOrNo(statement, lang)) || sharedWords(statement, learner, lang) > 0,
  );
  const fact = statements.find((statement) => facts.some((known) => sharedWords(statement, known, lang) > 0));
  // "Nice to meet you, Omar. I am Sofia.": the first shares the name with the learner's line, the second answers.
  const greets = answers.length === 1 && !facts.some((known) => sharedWords(answers[0], known, lang) > 0);
  if (greets && fact !== undefined && !saysYesOrNo(answers[0], lang)) return [answers[0], fact];
  if (answers.length > 0) return answers.slice(0, MAX_SENTENCES);
  return [fact ?? statements[0]].filter((statement) => statement !== undefined);
}

const TITLE = {
  de: /,?\s+(?:Herr|Frau)\s+(\p{Lu}[\p{L}-]*)(?=\s*[.,!?])/gu,
  en: /,?\s+(?:Mr|Mrs|Ms|Miss)\.?\s+(\p{Lu}[\p{L}-]*)(?=\s*[.,!?])/gu,
  es: /,?\s+(?:señor|señora|Sr\.|Sra\.|don|doña)\s+(\p{Lu}[\p{L}-]*)(?=\s*[.,!?])/gu,
  tr: /,?\s+(\p{Lu}[\p{L}-]*)\s+(?:Bey|Hanım)(?=\s*[.,!?])/gu,
} satisfies Record<Lang, RegExp>;

/** "Danke, Herr Kowalski." The learner gave a name, and the model cannot know who carries it. */
function withoutTitle(text: string, { card, state }: Said): string {
  const said = learnerLines(state).join(' ');
  return text.replace(TITLE[card.lang], (match, name: string) =>
    said.includes(name) && !said.includes(match.replace(/^,?\s+/u, '')) ? '' : match,
  );
}

/** `statements`: the sentences of the model that ask nothing. */
export function checkStatements(statements: string, moment: Said): CheckedLine {
  const { card, state, learner } = moment;
  const { lang } = card;
  const base = talkLine({
    text: withoutTitle(statements, moment),
    lang,
    card: cardText(card),
    said: learnerLines(state),
  });
  if (!base.ok) return base;

  const failures: TalkFailure[] = [];
  const good = sentencesOf(base.text, lang).filter((sentence) => {
    const failure = failureOf(sentence, moment);
    if (failure !== null) failures.push(failure);
    return failure === null;
  });
  const told = good.filter((sentence) => !isOpener(sentence, lang));
  const kept = new Set(statementsToKeep(told, moment));
  const firstOfKept = good.findIndex((sentence) => kept.has(sentence));
  const opener = good
    .slice(0, firstOfKept === -1 ? undefined : firstOfKept)
    .find((sentence) => isOpener(sentence, lang));

  const isAnswered = kept.size > 0 || (opener !== undefined && !asksForSomething(learner, lang));
  if (!isAnswered) return { ok: false, failure: failures[0] ?? 'empty' };
  return { ok: true, text: [opener, ...good.filter((sentence) => kept.has(sentence))].filter(Boolean).join(' ') };
}

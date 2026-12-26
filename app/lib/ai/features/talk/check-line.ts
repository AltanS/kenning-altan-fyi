/**
 * The guard of a line that the model wrote for the partner. It works sentence by sentence: a sentence that repeats,
 * asks for something settled or adds up money is cut, and the rest is shown. The line fails when nothing is left
 * that answers the learner.
 */
import type { GuardFailure } from '#app/lib/ai/contracts';
import {
  askedIn,
  learnerLines,
  mayAsk,
  namedAnswer,
  partnerLines,
  settledAnswers,
  type TalkCard,
  type TalkState,
} from '#app/lib/ai/features/talk/state';
import {
  asksForSomething,
  hasQuestion,
  isOpener,
  isQuestion,
  keyOf,
  offersChoice,
  saysYesOrNo,
  sentencesOf,
  sharedWords,
  wordsOf,
} from '#app/lib/ai/features/talk/words';
import { talkLine } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';

/** 'settled': it asks for something that the learner has already answered, or that has not come up yet. */
export type TalkFailure = GuardFailure | 'settled';
export type CheckedLine = { ok: true; text: string } | { ok: false; failure: TalkFailure };

const MAX_SENTENCES = 2;
/** Two greetings of this length together leave room for a question: "Hoş geldin! Ben Emre. Daireyi beğendin mi?" */
const SHORT_GREETING = 8;
/** So many words of a settled answer in one question ask for it again. */
const REOPENS = 3;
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

interface Moment {
  card: TalkCard;
  /** With the last line of the learner in it, and without the line that is checked. */
  state: TalkState;
  /** The last line of the learner. */
  learner: string;
}

function isWrongSum(sentence: string, { card, state }: Moment): boolean {
  const key = keyOf(sentence, card.lang);
  if (!TOTAL.test(key) && !(/\d/.test(sentence) && SUM[card.lang].test(key))) return false;
  return settledAnswers(state).filter((answer) => answer.price !== undefined).length > 1;
}

/** "I'm afraid I don't know." and the same with "that" are one sentence. */
function isUnknown(sentence: string, { lang, unknown }: TalkCard): boolean {
  const said = keyOf(sentence, lang);
  const written = keyOf(unknown, lang);
  if (said === written) return true;
  return wordsOf(sentence, lang).length > SHORT_WORDS && (written.startsWith(said) || said.startsWith(written));
}

/** "Tomorrow at nine instead of today at half past four?" names what is settled without the words of the author. */
function reopens(sentence: string, { card, state }: Moment): boolean {
  if (!isQuestion(sentence, card.lang)) return false;
  return card.matters
    .filter((matter) => !matter.many)
    .flatMap((matter) => state.settled.get(matter.id) ?? [])
    .some((answer) => sharedWords(sentence, answer.note, card.lang) >= REOPENS);
}

/**
 * "Do you like music?" after "I study music." asks for what was just said, and so does "On foot or by bus?" after
 * "The bus is better for us."
 */
function asksWhatWasSaid(sentence: string, { card, learner }: Moment): boolean {
  const { lang } = card;
  if (!isQuestion(sentence, lang) || asksForSomething(sentence, lang)) return false;
  if (offersChoice(sentence, lang)) {
    return askedIn(card, sentence).some((matter) => namedAnswer({ matter, text: learner, lang }) !== null);
  }
  const told = sentencesOf(learner, lang).filter((said) => !isQuestion(said, lang));
  // "Aquí tiene la talla L. ¿Quiere probársela?" is one sentence to the splitter, and only its end asks.
  const [asking] = /[^.!¿]*\?/.exec(sentence) ?? [sentence];
  return sharedWords(asking, told.join(' '), lang) > 0;
}

function isRepeat(sentence: string, { card, state, learner }: Moment): boolean {
  const { lang } = card;
  const key = keyOf(sentence, lang);
  if (isUnknown(sentence, card)) return false;
  if (!isQuestion(sentence, lang)) {
    // A fact may be said again to somebody who asks for it.
    if (wordsOf(sentence, lang).length <= SHORT_WORDS || hasQuestion(learner, lang)) return false;
  }
  return partnerLines(state).some((line) => sentencesOf(line, lang).some((earlier) => keyOf(earlier, lang) === key));
}

function failureOf(sentence: string, moment: Moment): TalkFailure | null {
  if (askedIn(moment.card, sentence).some((matter) => !mayAsk(moment.state, matter))) return 'settled';
  if (reopens(sentence, moment) || asksWhatWasSaid(sentence, moment)) return 'settled';
  if (isWrongSum(sentence, moment)) return 'new-number';
  if (isRepeat(sentence, moment)) return 'repeat';
  return null;
}

/**
 * Which statements stay. Somebody who asks gets the answer and not a second fact, and no "How interesting!" about
 * the partner's own answer. The answer is what shares a word with the question, else the first known fact.
 */
function statementsToKeep(statements: string[], { card, learner }: Moment): string[] {
  const { lang, facts } = card;
  if (!hasQuestion(learner, lang)) return statements.slice(0, MAX_SENTENCES);
  // A fact beside it would only sound like the answer.
  const unknown = statements.find((statement) => isUnknown(statement, card));
  if (unknown !== undefined) return [unknown];
  const answers = statements.filter(
    (statement, index) => (index === 0 && saysYesOrNo(statement, lang)) || sharedWords(statement, learner, lang) > 0,
  );
  if (answers.length > 0) return answers.slice(0, MAX_SENTENCES);
  const fact = statements.find((statement) => facts.some((known) => sharedWords(statement, known, lang) > 0));
  return [fact ?? statements[0]].filter((statement) => statement !== undefined);
}

export function checkLine(text: string, moment: Moment): CheckedLine {
  const { card, state, learner } = moment;
  const { lang } = card;
  const base = talkLine({ text, lang, card: cardText(card), said: learnerLines(state) });
  if (!base.ok) return base;

  const failures: TalkFailure[] = [];
  const good = sentencesOf(base.text, lang).filter((sentence) => {
    const failure = failureOf(sentence, moment);
    if (failure !== null) failures.push(failure);
    return failure === null;
  });
  const statements = good.filter((sentence) => !isQuestion(sentence, lang) && !isOpener(sentence, lang));
  const kept = new Set(statementsToKeep(statements, moment));
  const isShort = [...kept].flatMap((sentence) => wordsOf(sentence, lang)).length <= SHORT_GREETING;
  const hasRoom = kept.size < MAX_SENTENCES || isShort;
  const question = hasRoom ? good.find((sentence) => isQuestion(sentence, lang)) : undefined;
  if (question !== undefined) kept.add(question);
  const firstOfKept = good.findIndex((sentence) => kept.has(sentence));
  const opener = good
    .slice(0, firstOfKept === -1 ? undefined : firstOfKept)
    .find((sentence) => isOpener(sentence, lang));

  const isAnswered = kept.size > 0 || (opener !== undefined && !asksForSomething(learner, lang));
  if (!isAnswered) return { ok: false, failure: failures[0] ?? 'empty' };
  return { ok: true, text: [opener, ...good.filter((sentence) => kept.has(sentence))].filter(Boolean).join(' ') };
}

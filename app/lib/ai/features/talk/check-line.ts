/**
 * The guard of a line that the model wrote for the partner. It works sentence by sentence: a sentence that repeats,
 * asks for something settled or adds up money is cut, and the rest is shown. The line fails when nothing is left
 * that answers the learner.
 */
import type { GuardFailure } from '#app/lib/ai/contracts';
import { namedAnswer } from '#app/lib/ai/features/talk/loose-answer';
import {
  askedIn,
  learnerLines,
  mayAsk,
  partnerLines,
  settledAnswers,
  type TalkCard,
  type TalkState,
} from '#app/lib/ai/features/talk/state';
import {
  asksForNod,
  asksForSomething,
  asksHowYouAre,
  hasNegation,
  hasQuestion,
  isOpener,
  isQuestion,
  keyOf,
  namesUnknownThing,
  offersChoice,
  saysYesOrNo,
  sentencesOf,
  sharedWords,
  wordsOf,
} from '#app/lib/ai/features/talk/words';
import { talkLine } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';

/**
 * 'settled': it asks for something that the learner has already answered, or that has not come up yet.
 * 'not-on-card': it asks something that the author did not write, or promises a thing that the card does not have.
 */
export type TalkFailure = GuardFailure | 'settled' | 'not-on-card';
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

const MONEY = /\b(euros?|cent|centimos?|pounds?|pence|lira\w*)\b/;
/** Two or more. In the letters of `keyOf`. */
const SEVERAL = {
  de: /\b([2-9]|\d{2,}|zwei|drei|vier|funf|sechs|sieben|acht|neun|zehn)\b/,
  en: /\b([2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten)\b/,
  es: /\b([2-9]|\d{2,}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/,
  tr: /\b([2-9]|\d{2,}|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)\b/,
} satisfies Record<Lang, RegExp>;

interface Moment {
  card: TalkCard;
  /** With the last line of the learner in it, and without the line that is checked. */
  state: TalkState;
  /** The last line of the learner. */
  learner: string;
}

function isWrongSum(sentence: string, { card, state }: Moment): boolean {
  const key = keyOf(sentence, card.lang);
  // "That will be 3 pounds 20." for the two coffees of an earlier line.
  const several = learnerLines(state).some((line) => SEVERAL[card.lang].test(keyOf(line, card.lang)));
  if (several && MONEY.test(key) && SUM[card.lang].test(key)) return true;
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

/**
 * The model likes to end on a question of its own: "Do you like volleyball?", "Shall I tell you the price?". Two
 * judges found more than half of these out of place, and few of the author's.
 */
function isInvented(sentence: string, card: TalkCard): boolean {
  const { lang } = card;
  if (!isQuestion(sentence, lang) || askedIn(card, sentence).length > 0) return false;
  if (asksHowYouAre(sentence, lang) || asksForNod(sentence, lang)) return false;
  const key = keyOf(sentence, lang);
  return !card.lines.some((line) => sentencesOf(line, lang).some((written) => keyOf(written, lang) === key));
}

/**
 * "Yes, there is a lift." to somebody who asks for one, on a card without a lift. The model says yes to most of these.
 * A free table is no invention, and "No strawberries today" sends nobody the wrong way.
 */
const FREE = /\b(frei|free|libres?|bos)\b/;

function promisesUnknown(sentence: string, { card, learner }: Moment): boolean {
  const { lang } = card;
  if (isQuestion(sentence, lang) || hasNegation(sentence, lang) || FREE.test(keyOf(sentence, lang))) return false;
  const known = cardText(card);
  return sentencesOf(learner, lang).some(
    (question) => isQuestion(question, lang) && namesUnknownThing({ question, answer: sentence, known, lang }),
  );
}

/** "Hier ist ein Stück zum Probieren." names the matter and asks nothing: it is the author's reply. */
function isSaying(sentence: string, { card, state }: Moment): boolean {
  const { lang } = card;
  const key = keyOf(sentence, lang);
  const sayings = settledAnswers(state).flatMap((answer) => sentencesOf(answer.say ?? '', lang));
  return sayings.some((saying) => keyOf(saying, lang) === key);
}

function failureOf(sentence: string, moment: Moment): TalkFailure | null {
  if (isSaying(sentence, moment)) return isRepeat(sentence, moment) ? 'repeat' : null;
  const { card, state, learner } = moment;
  // "Ja, ich kann die Karten kaufen." answers "Kaufst du die Karten?" and offers nothing.
  const answers =
    !isQuestion(sentence, card.lang) && saysYesOrNo(sentence, card.lang) && hasQuestion(learner, card.lang);
  if (!answers && askedIn(card, sentence).some((matter) => !mayAsk(state, matter))) return 'settled';
  if (reopens(sentence, moment) || asksWhatWasSaid(sentence, moment)) return 'settled';
  if (isInvented(sentence, card) || promisesUnknown(sentence, moment)) return 'not-on-card';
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

/** "Es una comedia, ¿te apetece ir?" is an answer and a question of its own. Spanish marks where the second starts. */
function withoutTail(text: string): string {
  return text.replace(/,\s+¿(\p{Ll})/gu, (_match, first: string) => `. ¿${first.toUpperCase()}`);
}

const TITLE = {
  de: /,?\s+(?:Herr|Frau)\s+(\p{Lu}[\p{L}-]*)(?=\s*[.,!?])/gu,
  en: /,?\s+(?:Mr|Mrs|Ms|Miss)\.?\s+(\p{Lu}[\p{L}-]*)(?=\s*[.,!?])/gu,
  es: /,?\s+(?:señor|señora|don|doña)\s+(\p{Lu}[\p{L}-]*)(?=\s*[.,!?])/gu,
  tr: /,?\s+(\p{Lu}[\p{L}-]*)\s+(?:Bey|Hanım)(?=\s*[.,!?])/gu,
} satisfies Record<Lang, RegExp>;

/** "Danke, Herr Kowalski." The learner gave a name, and the model cannot know who carries it. */
function withoutTitle(text: string, { card, state }: Moment): string {
  const said = learnerLines(state).join(' ');
  return text.replace(TITLE[card.lang], (match, name: string) =>
    said.includes(name) && !said.includes(match.replace(/^,?\s+/u, '')) ? '' : match,
  );
}

export function checkLine(text: string, moment: Moment): CheckedLine {
  const { card, state, learner } = moment;
  const { lang } = card;
  const base = talkLine({
    text: withoutTitle(withoutTail(text), moment),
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

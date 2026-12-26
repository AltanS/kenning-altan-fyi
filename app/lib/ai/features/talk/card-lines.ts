/** The lines that the author wrote for the partner: which of them fit now, and which one stands in for the model. */
import { askedIn, mayAsk, partnerLines, type TalkCard, type TalkState } from '#app/lib/ai/features/talk/state';
import { hasQuestion, keyOf, sentencesOf, sharedWords, wordsOf } from '#app/lib/ai/features/talk/words';
import type { TalkAnswer } from '#app/lib/tutor/types';

/** More would only make the prompt longer. */
const MAX_LINES = 3;

export interface LineMoment {
  /** With the last line of the learner in it. */
  state: TalkState;
  learner: string;
  /** What that line settled. */
  fresh: TalkAnswer[];
}

function isUsed({ card, state, line }: { card: TalkCard; state: TalkState; line: string }): boolean {
  const said = new Set(
    partnerLines(state).flatMap((text) => sentencesOf(text, card.lang).map((sentence) => keyOf(sentence, card.lang))),
  );
  return sentencesOf(line, card.lang).some((sentence) => said.has(keyOf(sentence, card.lang)));
}

function freshSayings({ state, fresh }: LineMoment, card: TalkCard): string[] {
  return fresh.flatMap((answer) => answer.say ?? []).filter((line) => !isUsed({ card, state, line }));
}

/** "Ja, bitte." is too short to say that it is about something else. */
const REMARK_WORDS = 3;
/** "The tomatoes are good today" and "I am tired today" have only the day in common. */
const TODAY = /heute|today|hoy|bugün/giu;

/**
 * "Ich bin heute sehr müde." asks nothing, settles nothing and shares no word with the scene. With the lines of the
 * card in front of it the model reads one of them out, so a remark gets none.
 */
export function isRemark(card: TalkCard, { learner, fresh }: LineMoment): boolean {
  const { lang, facts, lines, opening, matters } = card;
  if (fresh.length > 0 || hasQuestion(learner, lang)) return false;
  if (wordsOf(learner, lang).length < REMARK_WORDS) return false;
  const asks = matters.flatMap((matter) => matter.asks);
  const phrases = matters.flatMap((matter) => matter.answers.flatMap((answer) => answer.phrases));
  return (
    sharedWords(learner.replace(TODAY, ' '), [...facts, ...lines, opening, ...asks, ...phrases].join(' '), lang) === 0
  );
}

/** The line for what was just settled first, then the unused lines that ask for nothing settled. */
export function linesThatFit(card: TalkCard, moment: LineMoment): string[] {
  const { state, learner } = moment;
  const asked = hasQuestion(learner, card.lang);
  const open = card.lines.filter((line) => {
    if (isUsed({ card, state, line })) return false;
    if (askedIn(card, line).some((matter) => !mayAsk(state, matter))) return false;
    // Who asks gets an answer, not the next question of the script.
    return !asked || sharedWords(line, learner, card.lang) > 0;
  });
  return [...freshSayings(moment, card), ...open].slice(0, MAX_LINES);
}

/** Stands in when the guards stopped the model twice. null: the card has nothing left to say. */
export function fallbackLine(card: TalkCard, moment: LineMoment): string | null {
  const [saying] = freshSayings(moment, card);
  if (saying !== undefined) return saying;
  if (hasQuestion(moment.learner, card.lang)) {
    const byFit = card.facts
      .map((fact) => ({ fact, shared: sharedWords(fact, moment.learner, card.lang) }))
      .toSorted((a, b) => b.shared - a.shared);
    return byFit[0] !== undefined && byFit[0].shared > 0 ? byFit[0].fact : card.unknown;
  }
  return linesThatFit(card, moment)[0] ?? null;
}

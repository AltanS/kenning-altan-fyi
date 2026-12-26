/**
 * What the partner says around the model: the author's own reply, what stands in when the guards stop the model, and
 * the next question of the scene.
 */
import { closest, knownOf, most, shared, touches, type Moment } from '#app/lib/ai/features/talk/facts';
import { isQuestion, questionsIn } from '#app/lib/ai/features/talk/question';
import { askedIn, mayAsk, partnerLines, type TalkState } from '#app/lib/ai/features/talk/state';
import { VAGUE } from '#app/lib/ai/features/talk/sum-words';
import { timesOf } from '#app/lib/ai/features/talk/times';
import { keyOf, sentencesOf, startsWithThanks, wordsOf } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer } from '#app/lib/tutor/types';

const ONE = /\b(ein\w*|one|a|un|una|bir)\b/i;

function wasSaid(line: string, state: TalkState, lang: Lang): boolean {
  const said = new Set(
    partnerLines(state).flatMap((text) => sentencesOf(text, lang).map((sentence) => keyOf(sentence, lang))),
  );
  return sentencesOf(line, lang).some((sentence) => said.has(keyOf(sentence, lang)));
}

/** "Einen Tee. Wo ist die Toilette?" asks for something that the reply to the tea does not answer. */
function asksElse(answer: TalkAnswer, learner: string, lang: Lang): boolean {
  const sentences = sentencesOf(learner, lang);
  const asked = sentences.filter((sentence) => isQuestion(sentence, lang));
  if (asked.length === 0 || sentences.length === asked.length) return false;
  return most(answer.phrases, asked.join(' '), lang) === 0;
}

/** "Gern, ein Kaffee." does not fit "Drei Kaffee, bitte." and not "Ein paar Kaffee." */
function isWrongCount(answer: TalkAnswer, say: string, { card, learner }: Moment): boolean {
  if (answer.price === undefined || answer.per !== undefined || !ONE.test(say)) return false;
  if (VAGUE[card.lang].test(keyOf(learner, card.lang))) return true;
  const times = timesOf({ answers: [answer], lines: [{ who: 'learner', text: learner }], lang: card.lang });
  return times !== null && times.get(answer.id) !== 1;
}

/** The author's own reply, word for word. null: the line needs more than one, so the model answers. */
export function writtenReply(moment: Moment): string | null {
  const { card, state, learner, fresh } = moment;
  const { lang } = card;
  const [answer] = fresh;
  if (answer === undefined || fresh.length !== 1 || answer.say === undefined) return null;
  if (wasSaid(answer.say, state, lang) || asksElse(answer, learner, lang)) return null;
  return isWrongCount(answer, answer.say, moment) ? null : answer.say;
}

/** true for a line that asks nothing and names no thing of any fact, so the model only reacts to it. */
export function needsNote(moment: Moment): boolean {
  return moment.kind !== 'question' && !knownOf(moment.card).some((fact) => touches(fact, moment));
}

const NEAR_FACTS = 3;

/** For the second try: what the card says about the thing in question. */
export function nearFacts({ card, learner }: Moment): string[] {
  const { lang } = card;
  const asks = questionsIn(learner, lang);
  const facts = knownOf(card);
  const best = most(facts, asks, lang);
  if (best === 0) return [];
  return facts.filter((fact) => shared(fact, asks, lang) === best).slice(0, NEAR_FACTS);
}

const NEUTRAL = {
  de: ['Ach so.', 'Alles klar.'],
  en: ['I see.', 'All right.'],
  es: ['Entiendo.', 'De acuerdo.'],
  tr: ['Anladım.', 'Tamam.'],
} satisfies Record<Lang, [string, string]>;

/** When the guards stopped the model twice: a fact that fits the question, or a word that fits everything. */
export function fallbackLine({ card, state, learner, kind }: Moment): string {
  const { lang } = card;
  if (kind === 'question') {
    const found = closest({ facts: knownOf(card), text: questionsIn(learner, lang), lang });
    return found !== null && found.words > 1 ? found.fact : card.unknown;
  }
  const last = partnerLines(state).at(-1) ?? '';
  return NEUTRAL[lang].find((line) => !last.startsWith(line)) ?? NEUTRAL[lang][0];
}

/** "Noch etwas?" In the letters of `keyOf`. */
const ENDS = {
  de: /\b(noch etwas|noch einen wunsch)\b/,
  en: /\b(anything|something) else\b/,
  es: /\b(algo mas|otra cosa)\b/,
  tr: /\bbaska bir (sey|arzu|istek)/,
} satisfies Record<Lang, RegExp>;

const MAX_WORDS = 16;

/** The learner has just said "nothing else" to the question for more. */
function hasEnded({ card, fresh }: Moment): boolean {
  return card.matters.some(
    (matter) =>
      matter.asks.some((ask) => ENDS[card.lang].test(keyOf(ask, card.lang))) &&
      matter.answers.some((answer) => fresh.includes(answer)),
  );
}

/** The next open question of the scene. Only somebody who has just settled something hears one. */
export function nextQuestion(moment: Moment, line: string): string | null {
  const { card, state, learner, fresh } = moment;
  const { lang } = card;
  if (fresh.length === 0 || line.includes('?') || wordsOf(line, lang).length > MAX_WORDS) return null;
  if (sentencesOf(learner, lang).some((sentence) => startsWithThanks(sentence, lang)) || hasEnded(moment)) return null;
  const questions = card.lines.flatMap((text) => sentencesOf(text, lang)).filter((sentence) => sentence.includes('?'));
  const next = questions.find((sentence) => {
    const matters = askedIn(card, sentence);
    return matters.length > 0 && matters.every((matter) => mayAsk(state, matter));
  });
  return next ?? null;
}

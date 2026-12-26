/**
 * The guard of a line that the model wrote for the partner. The questions of the scene come from the card, so every
 * question of the model is cut. What is left has to fit the facts and what the learner asked.
 */
import { common, isUnknown, knownOf, most, shared, touches, type Moment } from '#app/lib/ai/features/talk/facts';
import { isQuestion, questionsIn } from '#app/lib/ai/features/talk/question';
import { checkStatements, type CheckedLine, type TalkFailure } from '#app/lib/ai/features/talk/statements';
import { hasNegation, isOpener, saysYesOrNo, sentencesOf } from '#app/lib/ai/features/talk/words';

export type { CheckedLine, TalkFailure } from '#app/lib/ai/features/talk/statements';

export interface Checking extends Moment {
  /** The second try, after which only the fallback is left. */
  isLastTry?: boolean;
}

interface Context {
  moment: Checking;
  /** The facts of the card, the longer list, and the prices. */
  facts: string[];
  /** The questions of the learner's line. */
  asks: string;
  /** How many words of the question the best fact shares. */
  best: number;
}

/** "I do not know" is only an answer, and only when no fact fits the question. */
function unknownFailure({ moment, best }: Context): TalkFailure | null {
  if (moment.kind !== 'question') return 'unasked';
  return best > (moment.isLastTry ? 1 : 0) ? 'other-fact' : null;
}

/** A sentence that takes no fact may not invent one in the answer to a question. */
function looseFailure(sentence: string, { moment, facts }: Context): TalkFailure | null {
  const { kind, learner, card } = moment;
  const { lang } = card;
  if (kind !== 'question' || saysYesOrNo(sentence, lang)) return null;
  if (most(facts, sentence, lang) > 0 || common(sentence, learner, lang) > 0) return null;
  return 'not-on-card';
}

/** "Do you like music?" gets no opening hours, and "Ich mag keinen Kuchen." gets no price. */
function isUnasked(sentence: string, used: readonly string[], { moment }: Context): boolean {
  const { kind, learner, card } = moment;
  if (kind === 'question') return false;
  if (kind === 'refusal') return true;
  return !used.some((fact) => touches(fact, moment)) && common(sentence, learner, card.lang) === 0;
}

function sentenceFailure(sentence: string, context: Context): TalkFailure | null {
  const { moment, facts, asks, best } = context;
  const { lang } = moment.card;
  if (isUnknown(sentence, moment.card)) return unknownFailure(context);
  const used = facts
    .filter((fact) => common(sentence, fact, lang) > 1)
    .toSorted((a, b) => common(sentence, b, lang) - common(sentence, a, lang));
  const [first] = used;
  if (first === undefined) return looseFailure(sentence, context);
  if (isUnasked(sentence, used, context)) return 'unasked';

  const top = used.filter((fact) => common(sentence, fact, lang) === common(sentence, first, lang));
  const isNo = hasNegation(sentence, lang);
  // "Ja, wir haben Hafermilch." to a fact that says there is none.
  if (top.every((fact) => hasNegation(fact, lang) !== isNo)) return 'other-fact';
  if (moment.kind !== 'question' || best <= 1) return null;
  const fit = Math.max(common(sentence, asks, lang), ...top.map((fact) => shared(fact, asks, lang)));
  return fit < best ? 'other-fact' : null;
}

/** "Es una comedia, ¿te apetece ir?" is an answer and a question of its own. Spanish marks where the second starts. */
function withoutTail(text: string): string {
  return text.replace(/,\s+¿(\p{Ll})/gu, (_match, first: string) => `. ¿${first.toUpperCase()}`);
}

export function checkReply(text: string, moment: Checking): CheckedLine {
  const { card, state, learner } = moment;
  const { lang } = card;
  const statements = sentencesOf(withoutTail(text), lang)
    .filter((sentence) => !isQuestion(sentence, lang))
    .join(' ');
  if (statements === '') return { ok: false, failure: 'empty' };
  // "Bienvenido/a" is for a form, not for a mouth.
  if (/\p{L}\/\p{L}/u.test(statements)) return { ok: false, failure: 'markup' };
  const facts = knownOf(card);
  const base = checkStatements(statements, { card: { ...card, facts }, state, learner });
  if (!base.ok) return base;

  const asks = questionsIn(learner, lang);
  const context: Context = { moment, facts, asks, best: most(facts, asks, lang) };
  for (const sentence of sentencesOf(base.text, lang)) {
    if (isOpener(sentence, lang)) continue;
    const failure = sentenceFailure(sentence, context);
    if (failure !== null) return { ok: false, failure };
  }
  return base;
}

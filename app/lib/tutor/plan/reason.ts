import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { OWN_SENTENCES, type ReasonFacts, type ReasonOf, type Step, type StepReason } from '#app/lib/tutor/types';

function makeReason(step: Extract<Step, { kind: 'exercise' }>): StepReason {
  if (unitIdOfKey(step.itemKey) !== OWN_SENTENCES) return { kind: 'make', from: 'unit' };
  return { kind: 'make', from: step.exerciseId.startsWith('bank:') ? 'sentence-bank' : 'own-sentence' };
}

function exerciseReason(step: Extract<Step, { kind: 'exercise' }>, { card }: ReasonFacts): StepReason {
  if (step.why === 'production') return makeReason(step);
  const unitId = unitIdOfKey(step.itemKey);
  if (step.why === 'weak-spot') return { kind: 'weak-spot', unitId };
  if (step.why === 'due' && card?.lastRating === 'again') return { kind: 'missed', day: card.lastDay };
  return { kind: 'rule', unitId, isNew: step.why === 'new' };
}

/** Why a step is in the plan, from facts only. */
export const reasonOf: ReasonOf = (step, facts) => {
  if (step.kind === 'exercise') return exerciseReason(step, facts);
  if (step.kind === 'rule') return { kind: 'rule', unitId: unitIdOfKey(step.itemKey), isNew: step.form === 'full' };
  const { card, origin, lookups } = facts;
  if (card?.lastRating === 'again') return { kind: 'missed', day: card.lastDay };
  return origin === null ? { kind: 'due' } : { kind: 'origin', origin, lookups };
};

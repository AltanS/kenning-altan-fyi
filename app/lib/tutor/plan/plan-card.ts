import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { partOf, type PlanCard, type PlanLine, type PlanPart, type SessionPlan, type Step, type StepReason, type DayState } from '#app/lib/tutor/types';

/** Two reasons are one line of copy when kind, unit and origin agree. */
function reasonGroup(reason: StepReason): string {
  if (reason.kind === 'origin') return `origin ${reason.origin.kind}`;
  if (reason.kind === 'rule' || reason.kind === 'weak-spot') return `${reason.kind} ${reason.unitId}`;
  return reason.kind;
}

/** Most frequent first, each group once. */
function rankReasons(reasons: readonly StepReason[]): StepReason[] {
  const groups = new Map<string, { reason: StepReason; count: number }>();
  for (const reason of reasons) {
    const key = reasonGroup(reason);
    const group = groups.get(key) ?? { reason, count: 0 };
    groups.set(key, { ...group, count: group.count + 1 });
  }
  return [...groups.values()].toSorted((a, b) => b.count - a.count).map((group) => group.reason);
}

/** The card of a new rule, or an exercise of it when the learner has read the card already. */
const isOfNewUnit = (step: Step): boolean => (step.kind === 'rule' && step.form === 'full') || (step.kind === 'exercise' && step.why === 'new');

export function planLines(plan: SessionPlan, reasons: readonly StepReason[]): PlanCard['parts'] {
  const line = (part: PlanPart): PlanLine => {
    const own = reasons.filter((_, index) => {
      const step = plan.steps[index];
      return step !== undefined && partOf(step) === part;
    });
    const newUnit = part === 'new' ? plan.steps.find(isOfNewUnit) : undefined;
    return { steps: own.length, reasons: rankReasons(own), unitId: newUnit === undefined ? null : unitIdOfKey(newUnit.itemKey) };
  };
  return { 'bring-back': line('bring-back'), new: line('new'), make: line('make') };
}

export function dayState({ hasAnswers, isFinishedToday, answeredToday, steps }: { hasAnswers: boolean; isFinishedToday: boolean; answeredToday: boolean; steps: number }): DayState {
  if (!hasAnswers) return 'first';
  if (isFinishedToday) return 'done';
  if (steps === 0) return 'quiet';
  return answeredToday ? 'started' : 'ready';
}

export function minutesOf(plan: SessionPlan): number {
  return Math.ceil(plan.seconds / 60);
}

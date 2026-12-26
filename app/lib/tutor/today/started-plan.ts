/**
 * The plan the learner started today, so that neither "Stop here" nor a reload begins it again.
 *
 * A word that was met and a rule that was read leave no event, so the log cannot tell how far a session came. The
 * session writes down what is left after every line. It lies in the database of the account, is not synced and is in
 * no export: another device plans from the log, as it always did.
 */
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import type { LanguageProfile } from '#app/lib/store/ports';
import type { Mode, Step } from '#app/lib/tutor/types';

/** Types and not interfaces, because only a type fits the JSON values of the store. */
export type StartedStep = {
  step: Step;
  /** A second try after a miss. It is recorded, and the schedule ignores it. */
  isRepeat: boolean;
  /** The word that a sentence of OWN_SENTENCES is recorded against. null for every other step. */
  wordKey: string | null;
};

export type StartedPlan = {
  /** The learning day. On another day the plan is made new. */
  day: number;
  lang: Lang;
  /** The settings it was made for, see settingsOf(). */
  settings: string;
  mode: Mode;
  /** How many lines are behind the learner. */
  done: number;
  /** What is still to come, in order. Empty once the plan is through. */
  rest: StartedStep[];
};

const itemKey = z.string().min(1);

const StepSchema: z.ZodType<Step> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('review-word'), itemKey }),
  z.object({ kind: z.literal('exercise'), itemKey, exerciseId: z.string(), why: z.enum(['due', 'new', 'weak-spot', 'production']) }),
  z.object({ kind: z.literal('rule'), itemKey, form: z.enum(['full', 'recap']) }),
  z.object({ kind: z.literal('meet-word'), itemKey }),
  z.object({ kind: z.literal('first-recall'), itemKey }),
]);

export const StartedPlanSchema: z.ZodType<StartedPlan> = z.object({
  day: z.number().int(),
  lang: z.enum(LANGS),
  settings: z.string(),
  mode: z.enum(['first', 'normal', 'return']),
  done: z.number().int().min(0),
  rest: z.array(z.object({ step: StepSchema, isRepeat: z.boolean(), wordKey: z.string().nullable() })),
});

/** What the learner chose about the plan. With another choice they want another plan, so the started one ends. */
export function settingsOf(profile: Pick<LanguageProfile, 'source' | 'size' | 'startUnit'> | null): string {
  return profile === null ? '' : [profile.source, profile.size, profile.startUnit ?? ''].join(' ');
}

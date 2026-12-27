/**
 * What is ready tomorrow. The plan of tomorrow says it, with its new words, as it does for "Comes back tomorrow" on a
 * word (app/lib/page/practice-mark.ts). Making a plan writes nothing.
 */
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { DAY_MS, type Today } from '#app/lib/tutor/types';
import { countPlan, type WordsAndRules } from '../text/count-text';

export async function readTomorrow(
  { planToday }: Pick<Planner, 'planToday'>,
  { today, now }: { today: Today; now: number },
): Promise<WordsAndRules> {
  const { steps } = (await planToday(now + DAY_MS)).full;
  // What today still asks is not for tomorrow. After a day that is done, "A few more" is an extra and takes nothing.
  const left = new Set(today.card.state === 'done' ? [] : today.full.steps.map((step) => step.itemKey));
  return countPlan({ steps: steps.filter((step) => !left.has(step.itemKey)) });
}

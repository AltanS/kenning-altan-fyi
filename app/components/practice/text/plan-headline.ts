/**
 * How much waits today, in one line: "5 words and 1 rule", "about 4 minutes". The plan says it, and so does the strip
 * on the translate page. Both ask here, so that they always say the same.
 */
import type { TFunction } from 'i18next';

import { langOfKey } from '#app/lib/tutor/plan/item-key';
import { partOf, type Today } from '#app/lib/tutor/types';
import { countSteps, countText } from './count-text';
import { languageName } from './language-name';

export interface PlanHeadline {
  title: string;
  minutes: string;
}

export interface PlanHeadlineInput {
  /** A plan with steps. */
  today: Pick<Today, 'card' | 'full'>;
  uiLanguage: string;
  t: TFunction<'practice'>;
}

/** The sentence at the end is only named when it is all that is left. */
function titleOf({ today, uiLanguage, t }: PlanHeadlineInput): string {
  const { steps } = today.full;
  const counts = countSteps(steps.filter((step) => partOf(step) !== 'make'));
  const lang = langOfKey(steps[0]?.itemKey ?? '');
  const isOnlySentence = counts.words + counts.rules === 0;
  return isOnlySentence && lang !== null ?
      t('oneSentence', { language: languageName(lang, uiLanguage) })
    : countText(counts, t);
}

export function planHeadline(input: PlanHeadlineInput): PlanHeadline {
  return { title: titleOf(input), minutes: input.t('minutes', { count: input.today.card.minutes }) };
}

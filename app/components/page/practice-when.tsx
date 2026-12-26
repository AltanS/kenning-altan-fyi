import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import type { PracticeState } from '#app/lib/page/practice-mark';

/** When a word comes back, in words. The card, Saved, the note in a sentence and the toast all say it with these. */
export function whenText(now: PracticeState, t: TFunction<'word'>): string {
  if (now.state === 'out') return t('leftOut');
  if (now.state === 'waiting') return t('waiting');
  if (now.inDays === 0) return t('inPracticeToday');
  return now.inDays === 1 ? t('comesBack') : t('comesBackIn', { days: now.inDays });
}

export function isInPracticeToday(now: PracticeState): boolean {
  return now.state === 'in' && now.inDays === 0;
}

/** The same words on the screen. What waits in the practice of today is also the way there. */
export function PracticeWhen({ now }: { now: PracticeState }) {
  const { t } = useTranslation('word');
  if (!isInPracticeToday(now)) return whenText(now, t);
  return (
    <Link
      to="/practice"
      // The line stays as low as the others, and a thumb gets 44 px of it.
      className="relative rounded-sm underline underline-offset-4 outline-none after:absolute after:-inset-x-1 after:top-1/2 after:h-11 after:-translate-y-1/2 hover:no-underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {whenText(now, t)}
    </Link>
  );
}

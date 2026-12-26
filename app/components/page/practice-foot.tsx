import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/page/text-button';
import { useAttempt } from '#app/components/page/use-attempt';
import type { LearnerWord } from '#app/lib/page/learner-word';
import { leaveOut, practiceState, takeBack } from '#app/lib/page/practice-mark';
import { learnerItemId } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

/** "Comes back tomorrow, Leave it out". Nothing at all for a word that is not in practice: the line must be true. */
export function PracticeFoot({ word, className }: { word: LearnerWord; className?: string }) {
  const { t } = useTranslation('word');
  const store = useStore();
  const attempt = useAttempt();
  const [isWriting, setIsWriting] = useState(false);
  const id = learnerItemId(word);
  const practice = useLive(
    useCallback(async () => {
      const row = await store.rows.items.get(id);
      return row === null ? null : { row, now: await practiceState(store, row, Date.now()) };
    }, [store, id]),
    null,
  );
  if (practice === null) return null;

  const { row, now } = practice;
  const change = async (): Promise<void> => {
    setIsWriting(true);
    await (now.state === 'out' ? takeBack : leaveOut)(store, row, Date.now()).finally(() => setIsWriting(false));
  };
  const when = (): string => {
    if (now.state === 'out') return t('leftOut');
    if (now.inDays === 0) return t('comesBackToday');
    return now.inDays === 1 ? t('comesBack') : t('comesBackIn', { days: now.inDays });
  };

  return (
    <div className={cn('mt-3 flex flex-wrap items-center gap-x-3 border-t pt-1 text-sm', className)}>
      <output>{when()}</output>
      <TextButton disabled={isWriting} onClick={() => attempt('leave-out', change)}>
        {t(now.state === 'out' ? 'takeIn' : 'leaveOut')}
      </TextButton>
    </div>
  );
}

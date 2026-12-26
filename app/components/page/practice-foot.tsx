import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/page/text-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { usePracticeStates } from '#app/components/page/use-practice-states';
import type { LearnerWord } from '#app/lib/page/learner-word';
import { leaveOut, takeBack } from '#app/lib/page/practice-mark';
import { learnerItemId } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

/** "Comes back tomorrow, Leave it out". Nothing at all for a word that is not in practice: the line must be true. */
export function PracticeFoot({ word, className }: { word: LearnerWord; className?: string }) {
  const { t } = useTranslation('word');
  const store = useStore();
  const attempt = useAttempt();
  const [isWriting, setIsWriting] = useState(false);
  const id = learnerItemId(word);
  const practice = usePracticeStates([id])?.get(id);
  if (practice === undefined) return null;

  const { row, now } = practice;
  const isOut = now?.state === 'out';
  const change = async (): Promise<void> => {
    setIsWriting(true);
    await (isOut ? takeBack : leaveOut)(store, row, Date.now()).finally(() => setIsWriting(false));
  };
  const when = (): string => {
    if (now === null) return '';
    if (now.state === 'out') return t('leftOut');
    if (now.state === 'waiting') return t('waiting');
    if (now.inDays === 0) return t('comesBackToday');
    return now.inDays === 1 ? t('comesBack') : t('comesBackIn', { days: now.inDays });
  };

  return (
    <div
      className={cn(
        'mt-3 flex flex-wrap items-center gap-x-3 border-t pt-1 text-sm',
        now === null && '*:invisible',
        className,
      )}
    >
      <output>{when()}</output>
      <TextButton disabled={isWriting} onClick={() => attempt('leave-out', change)}>
        {t(isOut ? 'takeIn' : 'leaveOut')}
      </TextButton>
    </div>
  );
}

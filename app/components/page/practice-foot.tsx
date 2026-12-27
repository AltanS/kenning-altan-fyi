import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PracticeWhen } from '#app/components/page/practice-when';
import { TextButton } from '#app/components/page/text-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { usePracticeStates } from '#app/components/page/use-practice-states';
import type { LearnerWord } from '#app/lib/page/learner-word';
import { leaveOut, takeBack } from '#app/lib/page/practice-mark';
import { learnerItemId } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

/** "In today's practice, Leave it out". Nothing at all for a word that is not in practice: the line must be true. */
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
  return (
    <div
      className={cn(
        'mt-3 flex flex-wrap items-center gap-x-3 border-t pt-1 text-sm',
        now === null && '*:invisible',
        className,
      )}
    >
      <output>{now !== null && <PracticeWhen now={now} />}</output>
      <TextButton disabled={isWriting} onClick={() => attempt('leave-out', change)}>
        {t(isOut ? 'takeIn' : 'leaveOut')}
      </TextButton>
    </div>
  );
}

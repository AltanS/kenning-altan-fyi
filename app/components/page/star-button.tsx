import { Star } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { IconButton } from '#app/components/page/icon-button';
import { isInPracticeToday, whenText } from '#app/components/page/practice-when';
import { useAttempt } from '#app/components/page/use-attempt';
import type { LearnerWord } from '#app/lib/page/learner-word';
import { practiceOf } from '#app/lib/page/practice-mark';
import { toggleStar, type WordContext } from '#app/lib/page/record';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';
import { favoriteId, learnerItemId } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface StarButtonProps {
  word: LearnerWord;
  entryId: string | null;
  context: WordContext | null;
}

/** Keeps a word in Saved, and puts it first in the queue for practice. */
export function StarButton({ word, entryId, context }: StarButtonProps) {
  const { t } = useTranslation(['word', 'common']);
  const store = useStore();
  const { planToday } = usePageServices();
  const navigate = useNavigate();
  const attempt = useAttempt();
  const id = favoriteId({ lemma: word.lemma, from: word.lang, to: word.glossLang });
  const isSaved = useLive(
    useCallback(async () => (await store.rows.favorites.get(id)) !== null, [store, id]),
    false,
  );

  const toggle = async (): Promise<void> => {
    if ((await toggleStar(store, { word, entryId, context, now: Date.now() })) === 'unstarred') {
      toast(t('unsavedToast'));
      return;
    }
    // The star is kept by now. A plan that fails only leaves the second line of the toast away.
    const when = await practiceOf(store, { id: learnerItemId(word), planToday, now: Date.now() }).catch(
      (cause: Error) => {
        reportError(cause, { operation: 'practice-states' });
        return null;
      },
    );
    const toPractice = { label: t('common:nav.practice'), onClick: () => void navigate('/practice') };
    toast(t('savedToast'), {
      description: when === null ? undefined : whenText(when, t),
      action: when !== null && isInPracticeToday(when) ? toPractice : undefined,
    });
  };

  return (
    <IconButton
      aria-pressed={isSaved}
      aria-label={t(isSaved ? 'saved' : 'save', { word: word.lemma })}
      onClick={() => attempt('star', toggle)}
      className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
    >
      <Star className={isSaved ? 'size-4.5 fill-current' : 'size-4.5'} aria-hidden="true" />
    </IconButton>
  );
}

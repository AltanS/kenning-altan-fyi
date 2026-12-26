import { Star } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { IconButton } from '#app/components/page/icon-button';
import { useAttempt } from '#app/components/page/use-attempt';
import type { LearnerWord } from '#app/lib/page/learner-word';
import { toggleStar, type WordContext } from '#app/lib/page/record';
import { favoriteId } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface StarButtonProps {
  word: LearnerWord;
  entryId: string | null;
  context: WordContext | null;
}

/** Keeps a word in Saved, and puts it first in the queue for practice. */
export function StarButton({ word, entryId, context }: StarButtonProps) {
  const { t } = useTranslation('word');
  const store = useStore();
  const attempt = useAttempt();
  const id = favoriteId({ lemma: word.lemma, from: word.lang, to: word.glossLang });
  const isSaved = useLive(
    useCallback(async () => (await store.rows.favorites.get(id)) !== null, [store, id]),
    false,
  );

  const toggle = async (): Promise<void> => {
    const now = await toggleStar(store, { word, entryId, context, now: Date.now() });
    toast(t(now === 'starred' ? 'savedToast' : 'unsavedToast'));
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

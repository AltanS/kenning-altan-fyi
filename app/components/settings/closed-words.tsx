import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#app/components/ui/alert-dialog';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import type { ClosedWords } from '#app/lib/sync/client/closed-words';
import { NeverSent } from './only-here';

/** One line, when this browser keeps words of an account that is signed out (app/lib/sync/client/closed-words.ts). */
export function ClosedWordsRow({ words, isAnother = false }: { words: ClosedWords; isAnother?: boolean }) {
  const [areHere, setAreHere] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    async function read(): Promise<void> {
      try {
        const found = await words.areHere();
        if (isCurrent) setAreHere(found);
      } catch (cause) {
        reportError(cause, { operation: 'find-closed-words' });
      }
    }
    void read();
    return () => {
      isCurrent = false;
    };
  }, [words]);

  async function remove(): Promise<void> {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await words.remove();
      setAreHere(false);
    } catch (cause) {
      reportError(cause, { operation: 'delete-closed-words' });
      setHasFailed(true);
    }
    setIsBusy(false);
  }

  if (!areHere) return null;
  return (
    <ClosedWordsView
      isAnother={isAnother}
      hasFailed={hasFailed}
      isBusy={isBusy}
      countUnsent={() => countOrZero(words)}
      onRemove={() => void remove()}
    />
  );
}

/** The dialog opens without a number too. It says in any case that what an account does not have is lost. */
async function countOrZero(words: Pick<ClosedWords, 'unsentCount'>): Promise<number> {
  try {
    return await words.unsentCount();
  } catch (cause) {
    reportError(cause, { operation: 'count-closed-words' });
    return 0;
  }
}

const nothingUnsent = (): Promise<number> => Promise.resolve(0);

export interface ClosedWordsViewProps {
  /** The page shows words of a signed-out account too, and these are not the ones that are meant. */
  isAnother?: boolean;
  hasFailed: boolean;
  isBusy: boolean;
  /** Asked right before the dialog opens, because another tab can still write there. */
  countUnsent?: () => Promise<number>;
  onRemove: () => void;
}

export function ClosedWordsView({
  isAnother = false,
  hasFailed,
  isBusy,
  countUnsent = nothingUnsent,
  onRemove,
}: ClosedWordsViewProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [unsent, setUnsent] = useState(0);

  async function handleOpen(next: boolean): Promise<void> {
    if (next) setUnsent(await countUnsent());
    setOpen(next);
  }

  return (
    <div className="mt-4 border-y py-3">
      <p className="text-sm">{isAnother ? t('settings:otherClosedWords') : t('closedWords.here')}</p>
      {hasFailed && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {t('closedWords.failed')}
        </p>
      )}
      <AlertDialog open={open} onOpenChange={(next) => void handleOpen(next)}>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="ghost" className="mt-2 min-h-11" disabled={isBusy}>
            {t('closedWords.remove')}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('closedWords.removeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('closedWords.removeBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <NeverSent count={unsent} />
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">{t('common.cancel')}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              onClick={() => {
                setOpen(false);
                onRemove();
              }}
            >
              {t('closedWords.remove')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

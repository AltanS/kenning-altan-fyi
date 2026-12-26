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

/** One line, when this browser keeps words of an account that is signed out (app/lib/sync/client/closed-words.ts). */
export function ClosedWordsRow({ words }: { words: ClosedWords }) {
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

  return areHere ? <ClosedWordsView hasFailed={hasFailed} isBusy={isBusy} onRemove={() => void remove()} /> : null;
}

export interface ClosedWordsViewProps {
  hasFailed: boolean;
  isBusy: boolean;
  onRemove: () => void;
}

export function ClosedWordsView({ hasFailed, isBusy, onRemove }: ClosedWordsViewProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 border-y py-3">
      <p className="text-sm">{t('closedWords.here')}</p>
      {hasFailed && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {t('closedWords.failed')}
        </p>
      )}
      <AlertDialog open={open} onOpenChange={setOpen}>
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

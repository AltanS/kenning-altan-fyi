import { useState } from 'react';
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
import { deleteWordsHere } from '#app/lib/sync/client/keep-data-without-account';
import { countOnlyHere, NOTHING_ONLY_HERE, type OnlyHere } from '#app/lib/sync/client/only-here';
import { NeverSent, RefusedRows } from './only-here';

export interface SignedOutWordsProps {
  /** Whose words this page shows. That account is signed out. */
  userId: number;
  /** Has to load the page again. */
  onDeleted: () => void;
  /** Rejects when the words are still there. */
  remove?: (words: { userId: number; mayLose: number }) => Promise<void>;
}

/** The words that the last account left open here. The same offer as in the question before a sign-out. */
export function SignedOutWords({ userId, onDeleted, remove = deleteWordsHere }: SignedOutWordsProps) {
  const { t } = useTranslation('settings');
  const [open, setOpen] = useState(false);
  const [onlyHere, setOnlyHere] = useState(NOTHING_ONLY_HERE);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function handleOpen(next: boolean): Promise<void> {
    // The number comes first, because the button in the dialog agrees to it.
    if (next) setOnlyHere(await countOnlyHere());
    setHasFailed(false);
    setOpen(next);
  }

  async function handleDelete(): Promise<void> {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await remove({ userId, mayLose: onlyHere.unsent });
      onDeleted();
    } catch (cause) {
      reportError(cause, { operation: 'delete-signed-out-words' });
      // Another tab can have written something since.
      setOnlyHere(await countOnlyHere());
      setHasFailed(true);
      setIsBusy(false);
    }
  }

  return (
    <div className="mt-4 border-y py-3">
      <p className="text-sm">{t('openWords')}</p>
      <AlertDialog open={open} onOpenChange={(next) => void handleOpen(next)}>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="ghost" className="mt-2 min-h-11">
            {t('openWordsRemove')}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('openWordsRemoveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('openWordsRemoveBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <SignedOutLosses onlyHere={onlyHere} />
          {hasFailed && (
            <p role="alert" className="text-sm text-destructive">
              {t('openWordsFailed')}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={isBusy}>
              {t('common:common.cancel')}
            </AlertDialogCancel>
            <Button type="button" variant="destructive" className="min-h-11" pending={isBusy} onClick={() => void handleDelete()}>
              {t('openWordsRemove')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** What is lost for good, because the account does not have it. */
export function SignedOutLosses({ onlyHere }: { onlyHere: OnlyHere }) {
  return (
    <div className="flex flex-col gap-2 empty:hidden">
      <NeverSent count={onlyHere.unsent} />
      <RefusedRows refused={onlyHere.refused} />
    </div>
  );
}

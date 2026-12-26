import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { countsPhrase } from '#app/components/reader-counts-text';
import { sayNoPlace } from '#app/components/say-no-place';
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
import { addUp } from '#app/hooks/use-left-over';
import { reportError } from '#app/lib/report-error';
import type { LeftOver } from '#app/lib/store/account-databases';
import type { LeftOverWords } from '#app/lib/sync/client/left-over-words';

export interface LeftOverRowProps {
  /** At least one. */
  found: readonly LeftOver[];
  words: Pick<LeftOverWords, 'add' | 'remove' | 'show'>;
  /** Who is signed in. null: nobody. Then the words can be shown, and there is no account to add them to. */
  userId: number | null;
}

/** The words that are in no account (app/lib/store/left-over.ts). Here for as long as they are on the device. */
export function LeftOverRow({ found, words, userId }: LeftOverRowProps) {
  const { t, i18n } = useTranslation();
  const { t: tSettings } = useTranslation('settings');
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const { what, count } = countsPhrase({ counts: addUp(found), t: tSettings, language: i18n.language });
  const closed = found.filter(({ isOpen }) => !isOpen);
  const [first] = closed;

  async function run(work: () => Promise<void>): Promise<void> {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await work();
    } catch (cause) {
      reportError(cause, { operation: 'left-over' });
      setHasFailed(true);
    }
    setIsBusy(false);
  }

  return (
    <div className="mt-4 border-y py-3">
      <p className="text-sm">{count > 0 ? t('leftOver.here', { what, count }) : t('leftOver.hereOther')}</p>
      {hasFailed && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {t('leftOver.failed')}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {userId !== null && first !== undefined && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            pending={isBusy}
            onClick={() => void run(async () => sayNoPlace(await words.add({ names: closed.map(({ name }) => name), userId }), t))}
          >
            {t('leftOver.addHere', { count })}
          </Button>
        )}
        {userId === null && first !== undefined && (
          <Button type="button" variant="outline" className="min-h-11" disabled={isBusy} onClick={() => void run(async () => words.show(first.name))}>
            {t('leftOver.show', { count })}
          </Button>
        )}
        <RemoveButton count={count} isBusy={isBusy} onRemove={() => void run(() => words.remove(found.map(({ name }) => name)))} />
      </div>
    </div>
  );
}

/** It cannot be undone, so it takes a second step. */
function RemoveButton({ count, isBusy, onRemove }: { count: number; isBusy: boolean; onRemove: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="min-h-11" disabled={isBusy}>
          {t('leftOver.remove', { count })}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('leftOver.removeTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('leftOver.removeBody')}</AlertDialogDescription>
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
            {t('leftOver.remove', { count })}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

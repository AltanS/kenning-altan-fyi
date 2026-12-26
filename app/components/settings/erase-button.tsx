import { Trash2 } from 'lucide-react';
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
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { useStore } from '#app/lib/store/use-live';

/** Erase cannot be undone, so it takes a second, separate step that says what goes and what is not yet safe. */
export function EraseButton({ onErased }: { onErased: () => void }) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const [open, setOpen] = useState(false);
  /** Changes that are not in the account. null when there is no account to hold them. */
  const [unsent, setUnsent] = useState<number | null>(null);
  const [isErasing, setIsErasing] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function handleOpen(next: boolean): Promise<void> {
    setOpen(next);
    setHasFailed(false);
    if (!next) return;
    const owner = await store.device.owner();
    setUnsent(owner === null ? null : await store.device.unsentCount());
  }

  async function handleErase(): Promise<void> {
    setIsErasing(true);
    try {
      await store.device.erase();
      // The migration ignores older rows of the old database from here on.
      globalThis.localStorage?.setItem(STORAGE_KEYS.erasedAt, String(Date.now()));
      onErased();
    } catch (cause) {
      reportError(cause, { operation: 'erase-device' });
      setHasFailed(true);
      setIsErasing(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => void handleOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="min-h-11">
          <Trash2 aria-hidden="true" />
          {t('erase')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('eraseTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('eraseBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        {unsent !== null && unsent > 0 && <p className="text-sm font-semibold">{t('eraseUnsent', { count: unsent })}</p>}
        {hasFailed && (
          <p role="alert" className="text-sm text-destructive">
            {t('eraseFailed')}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={isErasing}>
            {t('common:common.cancel')}
          </AlertDialogCancel>
          <Button type="button" variant="destructive" className="min-h-11" pending={isErasing} onClick={() => void handleErase()}>
            {t('eraseConfirm')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

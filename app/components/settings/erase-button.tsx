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
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { StoreError } from '#app/lib/store/store-error';
import { useStore } from '#app/lib/store/use-live';

/** Erase cannot be undone, so it takes a second, separate step that says what goes and what is not yet safe. */
export function EraseButton({ onErased }: { onErased: () => void }) {
  const { t } = useTranslation('settings');
  const store = useStore();
  /** Erase then signs out too, and the reader has to know it before. */
  const isSignedIn = useSignedInHint() !== null;
  const [open, setOpen] = useState(false);
  /** Changes that are not in the account. null when there is no account to hold them. */
  const [unsent, setUnsent] = useState<number | null>(null);
  const [isErasing, setIsErasing] = useState(false);
  /** 'blocked': another tab holds the store. The store then erases nothing. */
  const [failure, setFailure] = useState<'blocked' | 'other' | null>(null);

  async function handleOpen(next: boolean): Promise<void> {
    setOpen(next);
    setFailure(null);
    if (!next) return;
    const owner = await store.device.owner();
    setUnsent(owner === null ? null : await store.device.unsentCount());
  }

  async function handleErase(): Promise<void> {
    setIsErasing(true);
    setFailure(null);
    try {
      await store.device.erase();
      onErased();
    } catch (cause) {
      reportError(cause, { operation: 'erase-device' });
      setFailure(cause instanceof StoreError && cause.kind === 'erase-blocked' ? 'blocked' : 'other');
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
          <AlertDialogDescription>{isSignedIn ? t('eraseBodySignedIn') : t('eraseBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        {unsent !== null && unsent > 0 && <p className="text-sm font-semibold">{t('eraseUnsent', { count: unsent })}</p>}
        {failure !== null && (
          <p role="alert" className="text-sm text-destructive">
            {failure === 'blocked' ? t('eraseBlocked') : t('eraseFailed')}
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

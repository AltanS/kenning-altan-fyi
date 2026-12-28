import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { countsPhrase } from '#app/components/reader-counts-text';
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
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import { reportError } from '#app/lib/report-error';
import type { Device } from '#app/lib/store/ports';
import type { ReaderCounts } from '#app/lib/store/reader-counts';
import { StoreError } from '#app/lib/store/store-error';
import { useStore } from '#app/lib/store/use-live';
import { RefusedRows, type Refused } from './only-here';

/** What is lost for good when this device is erased. */
interface Losses {
  /** Changes that are not in the account. 0 when there is no account to hold them. */
  unsent: number;
  refused: Refused;
  others: { count: number; unsent: number };
}

async function readLosses(device: Device): Promise<Losses> {
  const [owner, unsent, refused, others] = await Promise.all([device.owner(), device.unsentCount(), device.refusedCount(), device.otherAccounts()]);
  if (owner === null) return { unsent: 0, refused: { tooLong: 0, unreadable: 0 }, others };
  return { unsent, refused, others };
}

/** One line for each kind of loss. Exported for its test. */
export function LossLines({ losses, leftOver }: { losses: Losses; leftOver: ReaderCounts | null }) {
  const { t, i18n } = useTranslation('settings');
  const others = leftOver === null ? null : countsPhrase({ counts: leftOver, t, language: i18n.language });
  return (
    <div className="flex flex-col gap-2 text-sm font-semibold empty:hidden">
      {losses.unsent > 0 && <p>{t('eraseUnsent', { count: losses.unsent })}</p>}
      <RefusedRows refused={losses.refused} />
      {losses.others.count > 0 && <p>{t('eraseOthers', { count: losses.others.count })}</p>}
      {losses.others.unsent > 0 && <p>{t('eraseOthersUnsent', { count: losses.others.unsent })}</p>}
      {others !== null && others.count > 0 && <p>{t('eraseLeftOver', { what: others.what, count: others.count })}</p>}
    </div>
  );
}

export interface EraseButtonProps {
  onErased: () => void;
  /** What is on this device, in no account, and not on the page. */
  leftOver?: ReaderCounts | null;
}

/** Erase cannot be undone, so it takes a second, separate step that says what goes and what is not yet safe. */
export function EraseButton({ onErased, leftOver = null }: EraseButtonProps) {
  const { t } = useTranslation('settings');
  const store = useStore();
  /** Erase then signs out too, and the reader has to know it before. */
  const isSignedIn = useEffectiveUserId() !== null;
  const [open, setOpen] = useState(false);
  const [losses, setLosses] = useState<Losses | null>(null);
  const [isErasing, setIsErasing] = useState(false);
  /** 'blocked': another tab holds the store. The store then erases nothing. */
  const [failure, setFailure] = useState<'blocked' | 'other' | null>(null);

  async function handleOpen(next: boolean): Promise<void> {
    setOpen(next);
    setFailure(null);
    if (!next) return;
    try {
      setLosses(await readLosses(store.device));
    } catch (cause) {
      // A store that cannot count can still be erased. That is one reason to do it.
      reportError(cause, { operation: 'count-unsent' });
    }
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
        <Button type="button" variant="ghost" className="-ml-3 min-h-11">
          <Trash2 aria-hidden="true" />
          {t('erase')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('eraseTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{isSignedIn ? t('eraseBodySignedIn') : t('eraseBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        {losses !== null && <LossLines losses={losses} leftOver={leftOver} />}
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

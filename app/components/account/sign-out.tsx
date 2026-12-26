/**
 * The question before a sign-out. The account menu, Settings and /account all ask it.
 *
 * THE WORDS STAY UNLESS THE READER SAYS OTHERWISE, and on a browser that others use they may not want that. So
 * the dialog offers to delete them here, and the box is off at first.
 *
 * WHAT IS ONLY HERE TAKES A SECOND YES. A change that the account does not have is lost with the words. The
 * dialog says how many there are, and the sign-out deletes no more than that number (app/routes/sign-out.tsx).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation, useSubmit } from 'react-router';

import { NeverSent, RefusedRows } from '#app/components/settings/only-here';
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
import { countOnlyHere, NOTHING_ONLY_HERE, type OnlyHere } from '#app/lib/sync/client/only-here';
import { ChoiceBox } from './choice-box';

const SIGN_OUT_PATH = '/sign-out';
/** The second tap of a double tap on "Sign out" must not be the second yes. */
const TAPS_APART_MS = 600;

export interface SignOutDialogProps {
  /** Who is signed in, and so whose words the reader may delete. */
  userId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes when the dialog closes, for a caller whose control is gone by then. */
  onCloseAutoFocus?: (event: Event) => void;
}

/** For a caller that opens it itself. */
export function SignOutDialog({ userId, open, onOpenChange, onCloseAutoFocus }: SignOutDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <SignOutQuestion userId={userId} onDone={() => onOpenChange(false)} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface SignOutButtonProps {
  userId: number;
  variant: 'ghost' | 'outline';
  className: string;
}

export function SignOutButton({ userId, variant, className }: SignOutButtonProps) {
  const { t } = useTranslation('settings');
  const [open, setOpen] = useState(false);
  const isSigningOut = useNavigation().formAction?.endsWith(SIGN_OUT_PATH) === true;
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant={variant} className={className} pending={isSigningOut}>
          {isSigningOut ? t('common:account.signingOut') : t('signOut')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <SignOutQuestion userId={userId} onDone={() => setOpen(false)} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Whether the reader still has to be asked before the words go. */
export function needsSecondYes({ alsoDelete, unsent }: { alsoDelete: boolean; unsent: number }): boolean {
  return alsoDelete && unsent > 0;
}

/** Lives as long as the dialog is open, so each time it starts with the box off. */
function SignOutQuestion({ userId, onDone }: { userId: number; onDone: () => void }) {
  const { t } = useTranslation('settings');
  const submit = useSubmit();
  const [alsoDelete, setAlsoDelete] = useState(false);
  const [onlyHere, setOnlyHere] = useState(NOTHING_ONLY_HERE);
  const [isSecond, setIsSecond] = useState(false);
  const [isCounting, setIsCounting] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    async function count(): Promise<void> {
      const counted = await countOnlyHere();
      if (isCurrent) setOnlyHere(counted);
    }
    void count();
    return () => {
      isCurrent = false;
    };
  }, []);

  function signOut(mayLose: number): void {
    onDone();
    void submit({ words: alsoDelete ? 'delete' : 'keep', userId, mayLose }, { method: 'post', action: SIGN_OUT_PATH });
  }

  async function handleFirst(): Promise<void> {
    setIsCounting(true);
    // Again, because a sync may have sent them since the dialog opened.
    const counted = await countOnlyHere();
    if (!needsSecondYes({ alsoDelete, unsent: counted.unsent })) return signOut(counted.unsent);
    setOnlyHere(counted);
    setIsSecond(true);
  }

  if (isSecond) return <SecondQuestion onlyHere={onlyHere} onYes={() => signOut(onlyHere.unsent)} />;
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('signOutTitle')}</AlertDialogTitle>
        <AlertDialogDescription>{alsoDelete ? t('signOutBodyDelete') : t('signOutBody')}</AlertDialogDescription>
      </AlertDialogHeader>
      <SignOutChoice alsoDelete={alsoDelete} onlyHere={onlyHere} onChange={setAlsoDelete} />
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11">{t('common:common.cancel')}</AlertDialogCancel>
        <Button type="button" className="min-h-11" disabled={isCounting} onClick={() => void handleFirst()}>
          {t('signOut')}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

export interface SignOutChoiceProps {
  alsoDelete: boolean;
  onlyHere: OnlyHere;
  onChange: (alsoDelete: boolean) => void;
}

/** The box, and what becomes of the changes that are not in the account. */
export function SignOutChoice({ alsoDelete, onlyHere, onChange }: SignOutChoiceProps) {
  const { t } = useTranslation('settings');
  const { unsent, refused } = onlyHere;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ChoiceBox label={t('signOutDelete')} hint={t('signOutDeleteHint')} isChecked={alsoDelete} onChange={onChange} />
      <output className="flex flex-col gap-1 empty:hidden">
        {alsoDelete && <NeverSent count={unsent} />}
        {!alsoDelete && unsent > 0 && <p>{t('signOutUnsent', { count: unsent })}</p>}
        <RefusedRows refused={refused} />
      </output>
    </div>
  );
}

function SecondQuestion({ onlyHere, onYes }: { onlyHere: OnlyHere; onYes: () => void }) {
  const { t } = useTranslation('settings');
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), TAPS_APART_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('signOutSureTitle')}</AlertDialogTitle>
        <AlertDialogDescription>{t('neverSent', { count: onlyHere.unsent })}</AlertDialogDescription>
      </AlertDialogHeader>
      <RefusedRows refused={onlyHere.refused} />
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11">{t('common:common.cancel')}</AlertDialogCancel>
        <Button type="button" variant="destructive" className="min-h-11" disabled={!isReady} onClick={onYes}>
          {t('signOutSureYes')}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

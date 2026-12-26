import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSubmit } from 'react-router';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#app/components/ui/alert-dialog';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';

/** Signs out at once when everything is in the account. With changes not sent yet, it asks first. */
export function SignOutButton() {
  const { t } = useTranslation('settings');
  const store = useStore();
  const submit = useSubmit();
  const [unsent, setUnsent] = useState(0);
  const [open, setOpen] = useState(false);

  function signOut(): void {
    setOpen(false);
    void submit(null, { method: 'post', action: '/sign-out' });
  }

  async function handleClick(): Promise<void> {
    // A store that cannot count must not keep a reader signed in.
    const count = await store.device.unsentCount().catch((cause: unknown) => {
      reportError(cause, { operation: 'count-unsent' });
      return 0;
    });
    if (count === 0) return signOut();
    setUnsent(count);
    setOpen(true);
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button type="button" variant="ghost" className="min-h-11" onClick={() => void handleClick()}>
        {t('signOut')}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('signOutTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('signOutUnsent', { count: unsent })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">{t('common:common.cancel')}</AlertDialogCancel>
          <Button type="button" className="min-h-11" onClick={signOut}>
            {t('signOutAnyway')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

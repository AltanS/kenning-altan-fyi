/**
 * One row at the top of the app shell: the account was deleted on another device, and the words here stay.
 *
 * Without it the reader would only see "Sign in" where their account was. It looks like the ribbon of an ended
 * session. That one goes when the reader signs in again, and here nobody can. So this one has a way to close it,
 * and it does not come back.
 */
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { Info } from 'lucide-react';

import { Link } from '#app/components/link';
import { RIBBON_CLASSES } from '#app/components/sync-paused-ribbon';
import { Button, buttonVariants } from '#app/components/ui/button';
import { matchesPattern } from '#app/lib/shell/contract';
import { forgetAccountGone, isAccountGoneUntold, subscribeAccountGone } from '#app/lib/sync/client/gone-account';
import { cn } from '#app/lib/utils';

const SETTINGS = '/settings';

export function AccountGoneNoticeView({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const isInSettings = matchesPattern({ pattern: SETTINGS, pathname });
  return (
    <output className={cn(RIBBON_CLASSES, 'flex-wrap py-1.5')}>
      <Info className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60">{t('accountGone.body')}</span>
      {!isInSettings && (
        <Link to={`${SETTINGS}#data`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-11 shrink-0 sm:h-7')}>
          {t('accountGone.settings')}
        </Link>
      )}
      <Button type="button" size="sm" variant="outline" className="h-11 shrink-0 sm:h-7" onClick={onClose}>
        {t('common.close')}
      </Button>
    </output>
  );
}

const onServer = (): boolean => false;

export function AccountGoneNotice() {
  const isShown = useSyncExternalStore(subscribeAccountGone, isAccountGoneUntold, onServer);
  if (!isShown) return null;
  return <AccountGoneNoticeView onClose={forgetAccountGone} />;
}

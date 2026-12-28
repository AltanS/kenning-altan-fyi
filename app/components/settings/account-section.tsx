import { useTranslation } from 'react-i18next';

import { SignOutButton } from '#app/components/account/sign-out';
import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useEffectiveUserId, useReaderState, type ReaderState } from '#app/hooks/use-effective-user-id';
import { useMe } from '#app/hooks/use-me';
import type { SignUpMode } from '#app/lib/shell/contract';
import { SettingsGroup, SettingsSection } from './row';

/**
 * The way in for a reader without an account. "Create an account" stands here only when the server says that anybody
 * may. While it is by invitation the page behind it is closed, so this says it before the tap.
 */
export function AccountDoor({ signUp }: { signUp: SignUpMode | null }) {
  const { t } = useTranslation('settings');
  const isOpen = signUp === 'open';
  return (
    <>
      {signUp === 'invite' && <p className="mt-2 text-sm">{t('accountInvite')}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {isOpen && (
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/sign-up">{t('accountUp')}</Link>
          </Button>
        )}
        <Button asChild variant={isOpen ? 'ghost' : 'outline'} className="min-h-11">
          <Link to="/sign-in">{t('accountIn')}</Link>
        </Button>
      </div>
    </>
  );
}

const BODY = { 'signed-in': 'signedInBody', 'signed-out': 'signedOutBody', guest: 'accountBody' } as const satisfies Record<ReaderState, string>;

/** Who is signed in, and what that means for the words. */
export function AccountState({ reader }: { reader: ReaderState }) {
  const { t } = useTranslation('settings');
  return <p className="max-w-[60ch] text-sm">{t(BODY[reader])}</p>;
}

/** What it says only decides what is shown: the server checks every request itself. */
export function AccountSection() {
  const { t } = useTranslation('settings');
  const userId = useEffectiveUserId();
  const reader = useReaderState();
  const { signUp } = useMe();

  return (
    <SettingsSection id="account" title={t('account')}>
      <SettingsGroup>
        <div className="py-4">
          <AccountState reader={reader} />
          {userId === null ? (
            <AccountDoor signUp={signUp} />
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="outline" className="min-h-11">
                <Link to="/account">{t('manageAccount')}</Link>
              </Button>
              <SignOutButton userId={userId} variant="ghost" className="min-h-11" />
            </div>
          )}
        </div>
      </SettingsGroup>
    </SettingsSection>
  );
}

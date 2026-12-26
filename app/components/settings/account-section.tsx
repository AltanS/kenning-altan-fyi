import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useMe } from '#app/hooks/use-me';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import type { SignUpMode } from '#app/lib/shell/contract';
import { SettingsSection } from './row';
import { SignOutButton } from './sign-out-button';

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

/** The hint only decides what is shown: the server checks every request itself. */
export function AccountSection() {
  const { t } = useTranslation('settings');
  const hint = useSignedInHint();
  const { signUp } = useMe();

  return (
    <SettingsSection id="account" title={t('account')}>
      <p className="mt-2 text-sm">{hint === null ? t('accountBody') : t('signedInBody')}</p>
      {hint === null ? (
        <AccountDoor signUp={signUp} />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/account">{t('manageAccount')}</Link>
          </Button>
          <SignOutButton />
        </div>
      )}
      {hint !== null && <p className="mt-2 text-sm text-muted-foreground">{t('common:account.signOutBody')}</p>}
    </SettingsSection>
  );
}

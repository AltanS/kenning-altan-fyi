import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { SettingsSection } from './row';
import { SignOutButton } from './sign-out-button';

/** The door to an account. The hint only decides what is shown: the server checks every request itself. */
export function AccountSection() {
  const { t } = useTranslation('settings');
  const hint = useSignedInHint();

  return (
    <SettingsSection id="account" title={t('account')}>
      <p className="mt-2 text-sm">{hint === null ? t('accountBody') : t('signedInBody')}</p>
      {hint === null ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/sign-up">{t('accountUp')}</Link>
          </Button>
          <Button asChild variant="ghost" className="min-h-11">
            <Link to="/sign-in">{t('accountIn')}</Link>
          </Button>
        </div>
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

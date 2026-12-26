/**
 * One sentence on the sign-in page: the words on this device go to the account. Only when there are any, and
 * only when that is what happens (`hasGuestWords`). The first render draws nothing, like that of the server.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDeviceAccount } from '#app/hooks/use-signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { hasGuestWords } from '#app/lib/store/account-databases';
import { OPEN_DATABASE } from '#app/lib/store/app-device';

export function GuestWordsNotice() {
  const { t } = useTranslation('settings');
  const deviceAccount = useDeviceAccount();
  const [areHere, setAreHere] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    async function look(): Promise<void> {
      try {
        const found = await hasGuestWords(OPEN_DATABASE);
        if (isCurrent) setAreHere(found);
      } catch (cause) {
        reportError(cause, { operation: 'find-guest-words' });
      }
    }
    void look();
    return () => {
      isCurrent = false;
    };
  }, []);

  if (!areHere || deviceAccount !== null) return null;
  return <p className="text-sm text-muted-foreground">{t('guestWords')}</p>;
}

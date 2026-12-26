/**
 * One sentence on the account doors: the lists on this device are still here.
 *
 * WHY IT EXISTS. A reader who signed out, or whose session ended, lands on
 * `/sign-in` or `/welcome`, and a sign-in screen with nothing else on it reads
 * like a wall: are my lists gone? They are not. Neither of the two removes
 * anything, only Erase does, and after an Erase this notice is absent.
 *
 * IT READS THE DEVICE ACCOUNT, which is display-only (`signed-in-hint.ts`). It
 * claims nothing that could be wrong in a way that matters: if it is stale, the
 * sentence is a harmless reassurance on a screen that asks the reader to sign in
 * either way.
 *
 * HYDRATION. `useDeviceAccount` takes a server snapshot of `null`, so the server
 * render and the first client render both draw nothing, and the sentence
 * appears right after hydration.
 */
import { useTranslation } from 'react-i18next';

import { useDeviceAccount } from '#app/hooks/use-signed-in-hint';

export function DeviceDataKeptNotice() {
  const { t } = useTranslation();
  if (useDeviceAccount() === null) return null;

  return <p className="text-sm text-muted-foreground">{t('account.deviceDataKept')}</p>;
}

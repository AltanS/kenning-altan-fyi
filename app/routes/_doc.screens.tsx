/**
 * The app's chrome around the pages that a server still writes: the account, the
 * sources, and the old screens under `_app.gated` until each one has lost its
 * loader and moves to `_app`.
 *
 * To the reader they look like every other screen, so they keep the sidebar, the
 * tabs and the ribbons, and the device stays in step with the account here too.
 */
import { Outlet } from 'react-router';

import AppWrapper from '#app/components/app-wrapper';
import { useAccountSync } from '#app/hooks/use-account-sync';
import { useHintConfirmation } from '#app/hooks/use-hint-confirmation';

export default function ServerScreensLayout() {
  useHintConfirmation();
  useAccountSync();
  return (
    <AppWrapper>
      <Outlet />
    </AppWrapper>
  );
}

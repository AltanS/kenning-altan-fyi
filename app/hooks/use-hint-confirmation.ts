/**
 * Hands what the server says about the reader to the device: whose words this page shows, and whether the
 * session is over (`settle-reader.ts`).
 *
 * The first account takes over what a guest wrote here, and the reader hears how much that was. The
 * SAME account goes on with them. For a DIFFERENT one the page loads again, on that account's own database.
 *
 * Both layouts with the app's chrome call it, so signing in on the way to a
 * server page counts too. It has a file of its own because a server page must
 * not load the app layout for one effect.
 */
import { useEffect } from 'react';

import { countsPhrase } from '#app/components/reader-counts-text';
import i18n from '#app/i18n/i18n';
import { reportError } from '#app/lib/report-error';
import { withToast } from '#app/lib/shell/late-toast';
import type { Remains } from '#app/lib/store/left-over';
import { settleReader } from '#app/lib/sync/client/settle-reader';
import { useMe } from './use-me';

const READING_MS = 8000;

export function useHintConfirmation(): void {
  const me = useMe();
  const isKnown = me.status === 'known';
  const userId = isKnown ? (me.user?.id ?? null) : null;
  const goneUserId = isKnown ? (me.goneUserId ?? null) : null;

  useEffect(() => {
    settleReader({ isKnown, userId, goneUserId, onTakenOver: sayTakenOver }).catch((cause: unknown) =>
      reportError(cause, { operation: 'settle-reader' }),
    );
  }, [isKnown, userId, goneUserId]);
}

function sayTakenOver(remains: Remains): void {
  const { what, count } = countsPhrase({ counts: remains, t: i18n.getFixedT(null, 'settings'), language: i18n.language });
  const text = count > 0 ? i18n.t('settings:takenOver', { what, count }) : i18n.t('settings:takenOverOther');
  withToast((toast) => toast(text, { duration: READING_MS }));
}

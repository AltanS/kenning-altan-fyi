import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { reportError } from '#app/lib/report-error';
import { withToast } from '#app/lib/shell/late-toast';

/** Runs a write from a tap. A write that fails is reported, and the reader is told that nothing was kept. */
export function useAttempt(): (operation: string, work: () => Promise<void>) => void {
  const { t } = useTranslation('states');
  return useCallback(
    (operation, work) => {
      const run = async (): Promise<void> => {
        try {
          await work();
        } catch (cause) {
          reportError(cause, { operation });
          withToast((toast) => toast.error(t('notSaved')));
        }
      };
      void run();
    },
    [t],
  );
}

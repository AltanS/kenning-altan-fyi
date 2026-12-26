import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { reportError } from '#app/lib/report-error';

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
          toast.error(t('notSaved'));
        }
      };
      void run();
    },
    [t],
  );
}

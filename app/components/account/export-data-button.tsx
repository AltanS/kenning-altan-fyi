/**
 * A copy of everything on this device, as a file.
 *
 * The file is built in the browser from the store of this device, and handed to the reader. The server is not
 * asked. What goes into it is decided by `app/lib/store/backup.ts`.
 *
 * It works for a signed-out reader too. The data belongs to the device, so no account decides whether the
 * reader may have a copy.
 *
 * CLIENT ONLY. Every import here is browser-safe, and nothing from a `.server` module is reachable from
 * this file.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';

import { Button } from '#app/components/ui/button';
import { exportFile, hasAnythingToExport } from '#app/lib/store/device-files';

/**
 * The export card.
 *
 * `hasAnythingToExport` is an IndexedDB read, so it cannot run during the server
 * render and its answer is not known on the first paint. `null` is that third
 * state and it is deliberately not collapsed into `false`: showing "there is
 * nothing to export" to somebody who has data, for the frame before the store
 * answers, would be a lie the user has no reason to doubt.
 */
export function ExportDataButton() {
  const { t } = useTranslation();
  const [hasData, setHasData] = useState<boolean | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let isMounted = true;
    // A store that cannot be opened is reported as empty rather than thrown:
    // the card is a side feature of the account screen, and it must not be
    // able to take the page down with it.
    const check = async (): Promise<void> => {
      try {
        const found = await hasAnythingToExport();
        if (isMounted) setHasData(found);
      } catch {
        if (isMounted) setHasData(false);
      }
    };
    void check();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleExport = async (): Promise<void> => {
    setIsExporting(true);
    try {
      await exportFile();
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="rounded-xl border bg-card p-6">
      <h2 className="font-display text-base font-semibold">{t('account.exportTitle')}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{t('account.exportBody')}</p>
      {hasData === false && <p className="mt-4 text-sm text-muted-foreground">{t('account.exportEmpty')}</p>}
      <Button type="button" className="mt-4" disabled={hasData !== true || isExporting} onClick={handleExport}>
        {isExporting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {t('account.exportButton')}
      </Button>
    </div>
  );
}

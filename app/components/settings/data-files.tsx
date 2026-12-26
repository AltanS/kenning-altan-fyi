import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runWrite } from '#app/components/notebook/undo-toast';
import { Button } from '#app/components/ui/button';

/** What an import did. The counts of the store, in the words of the reader. */
export interface ImportResult {
  added: number;
  /** Rows that were newer on this device, and stayed. */
  newerHere: number;
  /** Rows of the file that nobody can read. */
  unreadable: number;
}

/** Export and import of everything on the device, as the store offers them. */
export interface DeviceFiles {
  exportFile: () => Promise<void>;
  importFile: (file: File) => Promise<ImportResult>;
}

/** Stays on the page and is no toast, because the reader may want to read the numbers twice. */
export function ImportOutcome({ result }: { result: ImportResult }) {
  const { t } = useTranslation('settings');
  const { added, newerHere, unreadable } = result;
  return (
    <output className="flex basis-full flex-col gap-1 text-sm">
      {added > 0 && <span>{t('importAdded', { count: added })}</span>}
      {newerHere > 0 && <span>{t('importNewerHere', { count: newerHere })}</span>}
      {unreadable > 0 && <span>{t('importUnreadable', { count: unreadable })}</span>}
      {added + newerHere + unreadable === 0 && <span>{t('importNothingNew')}</span>}
    </output>
  );
}

/** The two rows of the design. With `files` null they are shown and cannot be used, with one line that says so. */
export function DataFileButtons({ files }: { files: DeviceFiles | null }) {
  const { t } = useTranslation('settings');
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [imported, setImported] = useState<ImportResult | null>(null);

  async function run(work: () => Promise<void>): Promise<void> {
    setIsBusy(true);
    setImported(null);
    await runWrite(work, t('writeFailed'));
    setIsBusy(false);
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" disabled={files === null || isBusy} onClick={() => files !== null && void run(files.exportFile)}>
        {t('export')}
      </Button>
      <Button type="button" variant="outline" className="min-h-11" disabled={files === null || isBusy} onClick={() => inputRef.current?.click()}>
        {t('import')}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          // Cleared, so that the same file can be chosen again after a failure.
          event.target.value = '';
          if (file !== undefined && files !== null) void run(async () => setImported(await files.importFile(file)));
        }}
      />
      {imported !== null && <ImportOutcome result={imported} />}
      {files === null && <p className="basis-full text-sm text-muted-foreground">{t('filesNotReady')}</p>}
    </>
  );
}

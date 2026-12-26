import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runWrite } from '#app/components/notebook/undo-toast';
import { Button } from '#app/components/ui/button';

/** Export and import of everything on the device, as the store offers them. */
export interface DeviceFiles {
  exportFile: () => Promise<void>;
  importFile: (file: File) => Promise<void>;
}

/** The two rows of the design. With `files` null they are shown and cannot be used, with one line that says so. */
export function DataFileButtons({ files }: { files: DeviceFiles | null }) {
  const { t } = useTranslation('settings');
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function run(work: () => Promise<void>): Promise<void> {
    setIsBusy(true);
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
          if (file !== undefined && files !== null) void run(() => files.importFile(file));
        }}
      />
      {files === null && <p className="basis-full text-sm text-muted-foreground">{t('filesNotReady')}</p>}
    </>
  );
}

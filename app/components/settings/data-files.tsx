import { useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { runWrite } from '#app/components/notebook/undo-toast';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { BackupError } from '#app/lib/store/backup';
import type { ReaderCounts } from '#app/lib/store/reader-counts';
import type { ImportResult } from '#app/lib/store/restore';

/** Export and import of everything on the device, as the store offers them. */
export interface DeviceFiles {
  exportFile: () => Promise<void>;
  importFile: (file: File) => Promise<ImportResult>;
}

/** "2 words, 1 list". Empty when there is nothing to count. */
function countsText({ words, lists, notes, courses, answers }: ReaderCounts, t: TFunction<'settings'>): string {
  const parts = [
    { count: words, text: t('countWords', { count: words }) },
    { count: lists, text: t('countLists', { count: lists }) },
    { count: notes, text: t('countNotes', { count: notes }) },
    { count: courses, text: t('countCourses', { count: courses }) },
    { count: answers, text: t('countAnswers', { count: answers }) },
  ];
  return parts.flatMap(({ count, text }) => (count > 0 ? [text] : [])).join(', ');
}

/** Stays on the page and is no toast, because the reader may want to read the numbers twice. */
export function ImportOutcome({ result }: { result: ImportResult }) {
  const { t } = useTranslation('settings');
  const { newerHere, noPlace, unreadable } = result;
  const added = countsText(result.added, t);
  const here = countsText(result.here, t);
  return (
    <output className="flex basis-full flex-col gap-1 text-sm">
      <span>{added === '' ? t('importNothingNew') : t('importAdded', { what: added })}</span>
      {here !== '' && <span>{t('importHere', { what: here })}</span>}
      {newerHere > 0 && <span>{t('importNewerHere', { count: newerHere })}</span>}
      {noPlace > 0 && <span>{t('importNoPlace', { count: noPlace })}</span>}
      {unreadable > 0 && <span>{t('importUnreadable', { count: unreadable })}</span>}
    </output>
  );
}

const FAILURE_KEYS = { 'not-ours': 'importNotOurs', newer: 'importNewer', other: 'importFailed' } as const;
export type ImportFailure = keyof typeof FAILURE_KEYS;

/** Each sentence says that nothing was changed. The store takes a file as a whole or not at all. */
export function ImportFailed({ failure }: { failure: ImportFailure }) {
  const { t } = useTranslation('settings');
  return (
    <p role="alert" className="basis-full text-sm text-destructive">
      {t(FAILURE_KEYS[failure])}
    </p>
  );
}

/** A wrong file is no fault of the app, so nobody hears of it but the reader. */
export function failureOf(cause: unknown): ImportFailure {
  if (cause instanceof BackupError) return cause.kind;
  reportError(cause, { operation: 'import-file' });
  return 'other';
}

/** The two rows of the design. With `files` null they are shown and cannot be used, with one line that says so. */
export function DataFileButtons({ files }: { files: DeviceFiles | null }) {
  const { t } = useTranslation('settings');
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [imported, setImported] = useState<ImportResult | null>(null);
  const [failure, setFailure] = useState<ImportFailure | null>(null);

  async function run(work: () => Promise<void>): Promise<void> {
    setIsBusy(true);
    setImported(null);
    setFailure(null);
    await work();
    setIsBusy(false);
  }

  async function bringIn(file: File, importFile: DeviceFiles['importFile']): Promise<void> {
    try {
      setImported(await importFile(file));
    } catch (cause) {
      setFailure(failureOf(cause));
    }
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" disabled={files === null || isBusy} onClick={() => files !== null && void run(() => runWrite(files.exportFile, t('writeFailed')))}>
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
          if (file !== undefined && files !== null) void run(() => bringIn(file, files.importFile));
        }}
      />
      {imported !== null && <ImportOutcome result={imported} />}
      {failure !== null && <ImportFailed failure={failure} />}
      {files === null && <p className="basis-full text-sm text-muted-foreground">{t('filesNotReady')}</p>}
    </>
  );
}

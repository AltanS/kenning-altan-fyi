/** Export and import as a file that the reader keeps. What is in it is decided by backup.ts. */
import { appDevice } from './app-device';
import { isEmptyBackup, parseBackup, readBackup, type BackupSource } from './backup';
import type { DeviceStore } from './dexie-store';
import type { ImportResult } from './restore';

export interface ExportOptions {
  source?: BackupSource;
  now?: () => number;
  save?: (file: { name: string; text: string }) => void;
}

/** False on a device that holds nothing yet. */
export async function hasAnythingToExport(source: BackupSource = appDevice): Promise<boolean> {
  return !isEmptyBackup(await readBackup({ source, now: Date.now }));
}

export async function exportFile({ source = appDevice, now = Date.now, save = download }: ExportOptions = {}): Promise<void> {
  const file = await readBackup({ source, now });
  // The day is enough: nobody exports twice a second, and a time of day reads as noise.
  save({ name: `kenning-${file.exportedAt.slice(0, 'YYYY-MM-DD'.length)}.json`, text: JSON.stringify(file) });
  // Only now, so that an export that failed does not count as one.
  await source.store.kv.set('lastExportAt', now());
}

/** Adds the file to what is here, also a file of the old build. Of two versions of a row the newer one stays. */
export async function importFile(file: Blob, target: Pick<DeviceStore, 'importBackup'> = appDevice): Promise<ImportResult> {
  return target.importBackup(parseBackup(await file.text()));
}

/** The old database as it is, for a reader whose words did not come over. */
export async function saveOldWords({ source = appDevice, save = download }: { source?: Pick<DeviceStore, 'oldWords'>; save?: ExportOptions['save'] } = {}): Promise<void> {
  const text = await source.oldWords.dump();
  if (text === null) throw new Error('There is no old database any more.');
  save({ name: 'kenning-earlier-words.json', text });
}

/** The two for Settings, which takes them as `files`. */
export const deviceFiles = {
  exportFile: () => exportFile(),
  importFile: (file: File) => importFile(file),
};

function download({ name, text }: { name: string; text: string }): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
  } finally {
    // The browser holds the file by itself from the click on.
    URL.revokeObjectURL(url);
  }
}

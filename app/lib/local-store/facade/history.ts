/**
 * The old build kept its searches on the device only, and `MigrateLocalHistory` sent them to a table of the
 * server and then emptied the log. The log now syncs by itself. Handing it over again would delete it, on
 * every device. So this log looks empty to that component, and there is nothing to clear.
 */
import type { LocalHistoryEntry } from '../schema';

export async function listHistory(): Promise<LocalHistoryEntry[]> {
  return [];
}

export async function clearHistory(): Promise<void> {
  return;
}

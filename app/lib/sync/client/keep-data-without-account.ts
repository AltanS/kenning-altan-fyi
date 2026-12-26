/**
 * What becomes of the words on this device when their account is gone. The reader deleted it, here or on
 * another device. Call this only when the server has said so.
 *
 * By default the words stay. They are left over then: they belong to nobody, and no account takes them over
 * by itself (app/lib/store/left-over.ts). When the reader wants them gone too, only the database of this
 * account is emptied. Other accounts on this device keep theirs.
 */
import { clearSignedInHint, readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { emptyDatabaseOf, findDatabaseOf, letGoOf } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { noteOwner, readDatabases, writeDatabases } from '#app/lib/store/databases';
import { deleteOldDatabases } from '#app/lib/store/migrate-legacy';
import { STORE_NAME, type Device } from '#app/lib/store/ports';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';

export interface GoneAccount {
  userId: number;
  device?: Pick<Device, 'owner' | 'isLeftOver'>;
  /** The database of this page. */
  open?: string;
}

/** Changes nothing when this device holds nothing of the account, so it may run again. */
export function keepDataWithoutAccount(account: GoneAccount): Promise<void> {
  return endAccount({ ...account, end: letGoOf });
}

/** Throws when the browser does not delete. The words are still there then. */
export function deleteDataOfAccount(account: GoneAccount): Promise<void> {
  return endAccount({ ...account, end: emptyForGood });
}

async function endAccount({ userId, device = appDevice.store.device, open = OPEN_DATABASE, end }: GoneAccount & { end: (name: string) => Promise<void> }): Promise<void> {
  clearSyncSession();
  await withSyncLock(async () => {
    const name = (await isOf({ userId, device })) ? open : await findDatabaseOf({ userId, except: open });
    if (name === null) return;
    await end(name);
    noteOwner({ name, userId: null });
  });
  if (readDeviceAccount()?.userId === userId) clearSignedInHint();
}

async function isOf({ userId, device }: Required<Pick<GoneAccount, 'userId' | 'device'>>): Promise<boolean> {
  const owner = await device.owner();
  if (owner !== null) return owner === userId;
  // An account whose first sync never came stands only in the hint.
  return readDeviceAccount()?.userId === userId && !(await device.isLeftOver());
}

/**
 * Empties a database. The words of the old build belong to the first one, so they go with it, and the time
 * keeps an old tab from bringing them back, as after an Erase (erase-device.ts).
 */
export async function emptyForGood(name: string): Promise<void> {
  const isFirst = name === STORE_NAME;
  if (isFirst) localStorage.setItem(STORAGE_KEYS.erasedAt, String(Date.now()));
  await emptyDatabaseOf(name);
  // Not awaited. An old tab can hold them for days, and the next page tries again.
  if (isFirst) void deleteOldDatabases();
}

/**
 * Shows the words that are left over in another database, for a reader without an account. The page has to
 * load again after it. False when the browser does not keep which database to open.
 */
export function openLeftOver(name: string): boolean {
  if (!writeDatabases({ ...readDatabases(), open: name })) return false;
  // The words that this device shows from now on are nobody's.
  clearSignedInHint();
  return true;
}

/**
 * What becomes of the words on this device when their account is gone. The reader deleted it, here or on
 * another device. Call this only when the server has said so.
 *
 * By default the words stay. They are left over then: they belong to nobody, and no account takes them over
 * by itself (app/lib/store/left-over.ts). When the reader wants them gone too, only the database of this
 * account is emptied. Other accounts on this device keep theirs.
 *
 * A reader who only signs out can want them gone as well (deleteWordsHere). That account lives on.
 */
import { clearSignedInHint, readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { countUnsent, emptyDatabaseOf, findDatabaseOf, inside, letGoOf, makeNobodysDatabase } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { isAccountDatabase, LEFT_OVER_DATABASE, noteOwner, readDatabases, writeDatabases } from '#app/lib/store/databases';
import { eraseCopiedRows } from '#app/lib/store/migrate-legacy';
import { STORE_NAME, type Device } from '#app/lib/store/ports';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';

export interface GoneAccount {
  userId: number;
  device?: Pick<Device, 'owner' | 'isLeftOver'>;
  /** The database of this page. */
  open?: string;
}

/**
 * Changes nothing when this device holds nothing of the account, so it may run again. True when the words were
 * the account's until now.
 */
export function keepDataWithoutAccount(account: GoneAccount): Promise<boolean> {
  return endAccount({ ...account, end: letGoOf });
}

/** Throws when the browser does not delete. The words are still there then. */
export async function deleteDataOfAccount(account: GoneAccount): Promise<void> {
  await endAccount({ ...account, end: emptyForGood });
}

export interface WordsHere extends GoneAccount {
  /** How many changes that no server has the reader agreed to lose. */
  mayLose: number;
}

/**
 * Deletes the words of an account that goes on elsewhere, from this browser only. The page has to load again
 * after it. Throws when the browser does not delete, and when more would be lost than the reader knows of. The
 * words are still there then.
 */
export async function deleteWordsHere({ mayLose, open = OPEN_DATABASE, ...account }: WordsHere): Promise<void> {
  await endAccount({
    ...account,
    open,
    end: async (name) => {
      const unsent = await inside(name, countUnsent);
      if (unsent > mayLose) throw new Error(`${unsent} changes are only here, and the reader knows of ${mayLose}.`);
      await emptyForGood(name);
      // The name of the database holds the id, and this account can come back. So the next reader gets another one.
      if (name === open && isAccountDatabase(open)) writeDatabases({ ...readDatabases(), open: await makeNobodysDatabase() });
    },
  });
}

/** False when this device holds nothing of the account. */
async function endAccount({ userId, device = appDevice.store.device, open = OPEN_DATABASE, end }: GoneAccount & { end: (name: string) => Promise<void> }): Promise<boolean> {
  clearSyncSession();
  const isHere = await withSyncLock(async () => {
    const name = (await isOf({ userId, device })) ? open : await findDatabaseOf({ userId, except: open });
    if (name === null) return false;
    await end(name);
    noteOwner({ name, userId: null });
    return true;
  });
  if (readDeviceAccount()?.userId === userId) clearSignedInHint();
  return isHere;
}

async function isOf({ userId, device }: Required<Pick<GoneAccount, 'userId' | 'device'>>): Promise<boolean> {
  const owner = await device.owner();
  if (owner !== null) return owner === userId;
  // An account whose first sync never came stands only in the hint.
  return readDeviceAccount()?.userId === userId && !(await device.isLeftOver());
}

/**
 * Empties a database. Two of them hold words of the old build, so what was copied goes from the old database
 * too. What an old tab wrote since the last copy is left over then, and the reader is asked about it.
 */
export async function emptyForGood(name: string, copyOldWords = () => appDevice.oldWords.copyAgain()): Promise<void> {
  const holdsOldWords = name === STORE_NAME || name === LEFT_OVER_DATABASE;
  if (holdsOldWords) await eraseCopiedRows(STORE_NAME);
  await emptyDatabaseOf(name);
  if (!holdsOldWords) return;
  try {
    await copyOldWords();
  } catch (cause) {
    // The words that the reader sees are gone. The next start takes the old ones out.
    reportError(cause, { scope: 'store-old-database' });
  }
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

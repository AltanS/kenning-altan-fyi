/**
 * Opens the database of the account that the server names. Each account has its own (app/lib/store/databases.ts).
 *
 * Words that belong to nobody go to the first account that signs in here. Words of another account stay where
 * they are, closed and complete, until their owner comes back. So nothing that one reader wrote can reach the
 * account of another one.
 *
 * A page has one database for its whole life. Another account therefore means another page.
 */
import { confirmSignedInHint, readDeviceAccount, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { findDatabaseOf, makeDatabaseFor } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { noteOwner, readDatabases, writeDatabases } from '#app/lib/store/databases';
import type { Device } from '#app/lib/store/ports';
import { withSyncLock } from './lock';

export interface OpenAccountOptions {
  userId: number;
  device?: Pick<Device, 'owner' | 'adopt'>;
  /** The database of this page. */
  open?: string;
  loadAgain?: () => void;
}

/**
 * 'here': this page shows the words of the account. 'moved': the page loads again and shows them then.
 * 'stuck': the browser does not keep which database to open. The page stays as it is, and nothing syncs.
 */
export type OpenAccountOutcome = 'here' | 'moved' | 'stuck';

export async function openAccount({
  userId,
  device = appDevice.store.device,
  open = OPEN_DATABASE,
  loadAgain = () => globalThis.location.reload(),
}: OpenAccountOptions): Promise<OpenAccountOutcome> {
  // At once, in every tab: when the hint names somebody else, no sync starts until this is settled.
  confirmSignedInHint(userId);
  return withSyncLock(async () => {
    const owner = await device.owner();
    // An account whose first sync never came stands only in the hint.
    const holder = owner ?? readDeviceAccount()?.userId ?? userId;
    const own = owner === userId ? open : await findDatabaseOf({ userId, except: open });

    if (own === open || (holder === userId && own === null)) {
      await device.adopt(userId);
      noteOwner({ name: open, userId });
      replaceSignedInHint(userId);
      return 'here';
    }

    if (owner === null && holder !== userId) await device.adopt(holder);
    const name = own ?? (await makeDatabaseFor(userId));
    const { owners } = readDatabases();
    const known = holder === userId ? owners : { ...owners, [open]: holder };
    if (!writeDatabases({ open: name, owners: { ...known, [name]: userId } })) {
      reportError(new Error('The browser did not keep the name of the database.'), { operation: 'open-account' });
      return 'stuck';
    }
    replaceSignedInHint(userId);
    loadAgain();
    return 'moved';
  });
}

/**
 * Opens the database of the account that the server names. Each account has its own (app/lib/store/databases.ts).
 *
 * What a guest wrote goes to the first account that signs in here. Words of another account stay where
 * they are, closed and complete, until their owner comes back. So nothing that one reader wrote can reach the
 * account of another one. The same holds for words that are left over from an account that is gone: they stay,
 * and the reader is asked (app/components/left-over-notice.tsx).
 *
 * A page has one database for its whole life. Another account therefore means another page.
 */
import { confirmSignedInHint, readDeviceAccount, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { findDatabaseOf, inside, makeDatabaseFor } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { noteOwner, readDatabases, writeDatabases } from '#app/lib/store/databases';
import { readRemains, type Remains } from '#app/lib/store/left-over';
import type { Device } from '#app/lib/store/ports';
import { withSyncLock } from './lock';

type AccountDevice = Pick<Device, 'owner' | 'adopt' | 'detach' | 'isLeftOver'>;

export interface OpenAccountOptions {
  userId: number;
  device?: AccountDevice;
  /** The database of this page. */
  open?: string;
  loadAgain?: () => void;
  /** Hears what a guest wrote here, once, when it now belongs to the account. */
  onTakenOver?: (words: Remains) => void;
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
  onTakenOver = () => undefined,
}: OpenAccountOptions): Promise<OpenAccountOutcome> {
  // At once, in every tab: when the hint names somebody else, no sync starts until this is settled.
  confirmSignedInHint(userId);
  return withSyncLock(async () => {
    const owner = await device.owner();
    const isLeftOver = owner === null && (await device.isLeftOver());
    // An account whose first sync never came stands only in the hint. After the line above it names the
    // reader too when a guest was here.
    const holder = isLeftOver ? null : (owner ?? readDeviceAccount()?.userId ?? userId);
    const own = owner === userId ? open : await findDatabaseOf({ userId, except: open });

    if (own === open || (holder === userId && own === null)) {
      const guest = owner === null ? await inside(open, readRemains) : null;
      await device.adopt(userId);
      noteOwner({ name: open, userId });
      replaceSignedInHint(userId);
      if (guest !== null && !guest.isEmpty) onTakenOver(guest);
      return 'here';
    }

    const closed = owner ?? (await nameOwner({ device, holder, userId }));
    const name = own ?? (await makeDatabaseFor(userId));
    const { owners } = readDatabases();
    if (!writeDatabases({ open: name, owners: { ...owners, [open]: closed, [name]: userId } })) {
      reportError(new Error('The browser did not keep the name of the database.'), { operation: 'open-account' });
      return 'stuck';
    }
    replaceSignedInHint(userId);
    loadAgain();
    return 'moved';
  });
}

interface NameOwner {
  device: AccountDevice;
  /** null: nobody, the words are left over already. */
  holder: number | null;
  userId: number;
}

/**
 * The database of this page is about to be closed, and says itself whose it is from then on. The hint will
 * name somebody else.
 */
async function nameOwner({ device, holder, userId }: NameOwner): Promise<number | null> {
  if (holder === null) return null;
  if (holder !== userId) {
    await device.adopt(holder);
    return holder;
  }
  // A guest wrote here, and the account has words of its own already. The reader is asked about these.
  await device.detach();
  return null;
}

/**
 * What the ribbon's "Erase it" does, when somebody signed in on a device that holds the data of another
 * account. It is the same Erase as in Settings. After it the device belongs to the account signed in.
 */
import { StoreError } from '#app/lib/store/store-error';
import { eraseDevice, type EraseOptions } from './client/erase-device';

export type EraseOutcome = 'erased' | 'blocked';

export interface EraseOtherAccountOptions {
  /** The account whose data the device holds now. */
  oldUserId: number;
  /** The account signed in now. */
  newUserId: number;
  wipe?: EraseOptions['wipe'];
}

/** 'blocked' when another tab still holds the data. Then nothing has changed. */
export async function eraseOtherAccountData({ newUserId, wipe }: EraseOtherAccountOptions): Promise<EraseOutcome> {
  try {
    await eraseDevice({ nextUserId: newUserId, wipe });
    return 'erased';
  } catch (cause) {
    if (cause instanceof StoreError && cause.kind === 'erase-blocked') return 'blocked';
    throw cause;
  }
}

/** The changes on this page that no server has. A dialog says them before the words are deleted. */
import { reportError } from '#app/lib/report-error';
import { appDevice } from '#app/lib/store/app-device';
import type { Device } from '#app/lib/store/ports';

export interface OnlyHere {
  /** With the refused ones. */
  unsent: number;
  refused: Awaited<ReturnType<Device['refusedCount']>>;
}

export const NOTHING_ONLY_HERE: OnlyHere = { unsent: 0, refused: { tooLong: 0, unreadable: 0 } };

/**
 * Never fails. A store that cannot count must not keep a reader signed in, and with a number that is too low
 * the words stay (keep-data-without-account.ts).
 */
export async function countOnlyHere(device: Pick<Device, 'unsentCount' | 'refusedCount'> = appDevice.store.device): Promise<OnlyHere> {
  try {
    const [unsent, refused] = await Promise.all([device.unsentCount(), device.refusedCount()]);
    return { unsent, refused };
  } catch (cause) {
    reportError(cause, { operation: 'count-unsent' });
    return NOTHING_ONLY_HERE;
  }
}

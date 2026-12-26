/**
 * After the reader deleted the account. The rows stay and belong to nobody, until somebody signs up or in
 * on this device. Call it only when the server has said that the account is gone.
 */
import { clearSignedInHint } from '#app/lib/auth/signed-in-hint';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { noteOwner } from '#app/lib/store/databases';
import type { Device } from '#app/lib/store/ports';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';

export async function keepDataWithoutAccount(device: Device = appDevice.store.device): Promise<void> {
  clearSyncSession();
  await withSyncLock(() => device.detach());
  noteOwner({ name: OPEN_DATABASE, userId: null });
  clearSignedInHint();
}

/**
 * `/sign-out`. A POST: a GET that signs somebody out is an address that any image tag can call.
 *
 * SIGNING OUT DELETES NOTHING. The words stay on this device, for the account they belong to. Only Erase
 * removes them (app/lib/sync/client/erase-device.ts). The old build wiped the device here after one last
 * sync, and lost whatever that sync had not carried up.
 *
 * So the last sync below is a courtesy to the reader's other devices. It gets a few seconds, and nothing
 * depends on how it ends.
 *
 * IT WORKS WITHOUT A NETWORK. This device is signed out at once. The cookie goes with the next answer of the
 * server, and until then nothing syncs (app/lib/sync/client/owed-sign-out.ts).
 */
import { redirect } from 'react-router';

import type { Route } from './+types/sign-out';
import { syncNow } from '#app/components/account/sync-client';
import { forgetMaker } from '#app/lib/own-course/client';
import { reportError } from '#app/lib/report-error';
import { signOutOrOwe } from '#app/lib/sync/client/owed-sign-out';
import { isSyncFailed } from '#app/lib/sync/client/sync-failed';
import { pauseSync } from '#app/lib/sync/session-pause';
import { destroyUserSession } from '#app/services/session.server';

/** Nobody should wait for the network to be let go. */
const LAST_SYNC_MS = 3000;
/** The request goes on after that. When it fails, the next page tries again. */
const SIGN_OUT_MS = 1500;

/** A GET is not a sign-out. Nothing here changes anything. */
export function loader(): Response {
  return redirect('/');
}

export async function action({ request }: Route.ActionArgs): Promise<Response> {
  return redirect('/', { headers: { 'Set-Cookie': await destroyUserSession(request) } });
}

export async function clientAction(): Promise<Response> {
  await Promise.race([sendLastEdits(), after(LAST_SYNC_MS)]);
  // Ends the sync above too, when it is still on its way.
  await pauseSync('signed-out');
  // The one thing that sign-out does delete: the key to the reader's model account.
  await forgetKey();
  // It posts to `action` above by itself, because `serverAction` fails without a network.
  await Promise.race([signOutOrOwe(), after(SIGN_OUT_MS)]);
  return redirect('/');
}

function after(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function forgetKey(): Promise<void> {
  try {
    await forgetMaker();
  } catch (cause) {
    reportError(cause, { operation: 'sign-out', step: 'forget-model-key' });
  }
}

async function sendLastEdits(): Promise<void> {
  try {
    await syncNow();
  } catch (cause) {
    // No network, an ended session, a full account: the rows stay unsent and go out after the next sign-in.
    if (!isSyncFailed(cause)) reportError(cause, { operation: 'sign-out', step: 'last-sync' });
  }
}

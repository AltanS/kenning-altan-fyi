/**
 * `/sign-out`. A POST: a GET that signs somebody out is an address that any image tag can call.
 *
 * SIGNING OUT DELETES NOTHING UNASKED. The words stay on this device, for the account they belong to. The old
 * build wiped the device here after one last sync, and lost whatever that sync had not carried up.
 *
 * So the last sync below is a courtesy to the reader's other devices. It gets a few seconds, and nothing
 * depends on how it ends.
 *
 * WHO CHOSE "ALSO DELETE MY WORDS" (app/components/account/sign-out.tsx) said how many changes may be lost with
 * them. When there are more after the last sync, the words stay, and Settings offers the delete again.
 *
 * IT WORKS WITHOUT A NETWORK. This device is signed out at once. The cookie goes with the next answer of the
 * server, and until then nothing syncs (app/lib/sync/client/owed-sign-out.ts).
 */
import { redirect, redirectDocument } from 'react-router';
import { z } from 'zod';

import type { Route } from './+types/sign-out';
import { syncNow } from '#app/components/account/sync-client';
import { stopGates } from '#app/lib/ai/model/gate-link';
import { stopMaker } from '#app/lib/own-course/client';
import { reportError } from '#app/lib/report-error';
import { sayFarewell, type Farewell } from '#app/lib/shell/farewell';
import { readDocumentInfo } from '#app/lib/shell/read-document-info';
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { forgetAllKeys } from '#app/lib/store/key-store';
import { deleteWordsHere } from '#app/lib/sync/client/keep-data-without-account';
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

/** What the dialog sends when the words go too. Everything else is a sign-out that deletes nothing. */
const deletionSchema = z.object({
  words: z.literal('delete'),
  /** Whose words. The page can show those of somebody else for a moment. */
  userId: z.coerce.number().int().positive(),
  mayLose: z.coerce.number().int().nonnegative(),
});
type Deletion = z.infer<typeof deletionSchema>;

export async function clientAction(args?: Pick<Route.ClientActionArgs, 'request'>): Promise<Response> {
  const form = args === undefined ? null : await args.request.formData();
  const deletion = deletionSchema.safeParse(form === null ? null : Object.fromEntries(form));
  await Promise.race([sendLastEdits(), after(LAST_SYNC_MS)]);
  // Ends the sync above too, when it is still on its way.
  await pauseSync('signed-out');
  // The one thing that sign-out does delete: the keys to the models of the reader.
  await forgetKeys();
  // Before the server hears of it, so that a lost network holds nothing back.
  const farewell = deletion.success ? await deleteWords(deletion.data) : 'signed-out';
  // It posts to `action` above by itself, because `serverAction` fails without a network.
  await Promise.race([signOutOrOwe(), after(SIGN_OUT_MS)]);
  // A new document, because this one can still hold the words in its memory. And from /account every way into the
  // app is one, where the router would drop the section (`world-guard.ts`).
  const isNewDocument = farewell === 'signed-out-words-deleted' || readDocumentInfo(document.documentElement).world === 'server';
  sayFarewell({ farewell, isNewDocument });
  const to = farewell === 'signed-out-words-still-here' ? '/settings#data' : '/';
  return isNewDocument ? redirectDocument(to) : redirect(to);
}

async function deleteWords({ userId, mayLose }: Deletion): Promise<Farewell> {
  try {
    await deleteWordsHere({ userId, mayLose });
    return 'signed-out-words-deleted';
  } catch (cause) {
    reportError(cause, { operation: 'sign-out', step: 'delete-words' });
    return 'signed-out-words-still-here';
  }
}

function after(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The course that is being made stops first, then the gates: one that still ran could write its key back. */
async function forgetKeys(): Promise<void> {
  stopMaker();
  stopGates();
  try {
    await forgetAllKeys(OPEN_DATABASE);
  } catch (cause) {
    reportError(cause, { operation: 'sign-out', step: 'forget-model-keys' });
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

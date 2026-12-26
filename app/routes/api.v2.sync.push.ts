/**
 * `POST /api/v2/sync/push`: a device sends the rows it changed.
 *
 * The checks around it are in `app/middleware/sync/serve.ts`, the check of each
 * row is in `push-body.ts` beside it, and the writing is in
 * `app/models/sync-rows.server.ts`. A bad row never fails the batch, it comes
 * back in `rejected`. NOTHING HERE IS LOGGED, because the body is what a person
 * typed.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { SYNC_LIMITS, type EpochChanged, type PushAnswer } from '#app/lib/sync/wire';
import { checkRows, parseEnvelope } from '#app/middleware/sync/push-body';
import { readJsonBody } from '#app/middleware/sync/read-json';
import { serveSync, syncJson, type SyncCaller } from '#app/middleware/sync/serve';
import { pushRows } from '#app/models/sync-rows.server';
import { getRawDb } from '#drizzle/db';

/** Here only so that a GET gets the JSON refusal, with the sync header, instead of a page. */
export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return servePush(request);
}

export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return servePush(request);
}

function servePush(request: Request): Promise<Response> {
  return serveSync({ request, method: 'POST', answer: (caller) => push(request, caller) });
}

async function push(request: Request, { userId }: SyncCaller): Promise<Response> {
  const body = await readJsonBody({ request, maxBytes: SYNC_LIMITS.pushBytes });
  if (body.state === 'too-large') return syncJson({ error: 'body-too-large' }, { status: 413 });
  if (body.state === 'not-json') return syncJson({ error: 'invalid-body' }, { status: 400 });

  const envelope = parseEnvelope(body.json);
  if (envelope === null) return syncJson({ error: 'invalid-body' }, { status: 400 });
  // The same answer as for too many bytes, because the client's cure is the same: half the batch.
  if (envelope.rows.length > SYNC_LIMITS.pushRows) return syncJson({ error: 'body-too-large' }, { status: 413 });

  const { accepted, rejected } = checkRows(envelope.rows);
  const outcome = await pushRows(getRawDb(), { userId, epoch: envelope.epoch, rows: accepted });
  switch (outcome.state) {
    case 'epoch-changed':
      return syncJson({ error: 'epoch-changed', epoch: outcome.epoch } satisfies EpochChanged, { status: 409 });
    case 'account-full':
      return syncJson({ error: 'account-full' }, { status: 413 });
    case 'applied': {
      const { epoch, before, after } = outcome;
      return syncJson({ epoch, before, after, rejected } satisfies PushAnswer);
    }
  }
}

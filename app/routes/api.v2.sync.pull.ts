/**
 * `GET /api/v2/sync/pull?since=&epoch=&limit=`: the rows a device has not seen.
 *
 * It never writes, not even the account row of a new reader: that insert would
 * wait for a first push that is still open. `epoch` is left out by a device that
 * has never synced.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { z } from 'zod';

import { SYNC_LIMITS, type EpochChanged, type PullQuery } from '#app/lib/sync/wire';
import { serveSync, syncJson, type SyncCaller } from '#app/middleware/sync/serve';
import { pullRows } from '#app/models/sync-rows.server';
import { getRawDb } from '#drizzle/db';

const wholeNumber = z.string().regex(/^\d+$/).transform(Number).pipe(z.int());

const querySchema = z.object({
  since: wholeNumber,
  // Absent and empty both mean "no copy known yet".
  epoch: z.union([z.uuid(), z.literal('').transform(() => null)]).nullable(),
  limit: wholeNumber
    .pipe(z.int().min(1))
    .transform((limit) => Math.min(limit, SYNC_LIMITS.pullRows))
    .nullable()
    .transform((limit) => limit ?? SYNC_LIMITS.pullRows),
}) satisfies z.ZodType<PullQuery>;

export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return servePull(request);
}

/** Here only so that a POST gets the JSON refusal, with the sync header, instead of a page. */
export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return servePull(request);
}

function servePull(request: Request): Promise<Response> {
  return serveSync({ request, method: 'GET', answer: (caller) => pull(request, caller) });
}

async function pull(request: Request, { userId }: SyncCaller): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const query = querySchema.safeParse({
    since: searchParams.get('since'),
    epoch: searchParams.get('epoch'),
    limit: searchParams.get('limit'),
  });
  if (!query.success) return syncJson({ error: 'invalid-query' }, { status: 400 });

  const outcome = await pullRows(getRawDb(), { userId, ...query.data, maxBytes: SYNC_LIMITS.pullBytes });
  if (outcome.state === 'page') return syncJson(outcome.page);
  return syncJson({ error: 'epoch-changed', epoch: outcome.epoch } satisfies EpochChanged, { status: 409 });
}

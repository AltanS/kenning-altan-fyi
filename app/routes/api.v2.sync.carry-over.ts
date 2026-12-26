/**
 * `POST /api/v2/sync/carry-over`: copies the lookups, questions and rooms that
 * the old server tables hold into the reader's synced rows. It works once per
 * account, and a second call answers `already`. The body is not read.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { serveSync, syncJson } from '#app/middleware/sync/serve';
import { carryOver } from '#app/models/sync-rows.server';
import { getRawDb } from '#drizzle/db';

/** Here only so that a GET gets the JSON refusal, with the sync header, instead of a page. */
export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return serveCarryOver(request);
}

export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return serveCarryOver(request);
}

function serveCarryOver(request: Request): Promise<Response> {
  return serveSync({
    request,
    method: 'POST',
    answer: async ({ userId }) => syncJson(await carryOver(getRawDb(), userId)),
  });
}

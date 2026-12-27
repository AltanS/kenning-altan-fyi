import type { JsonObject } from '#app/lib/json';

const ENDED_MESSAGE = 'This service has ended, because Kenning now works on your device.';

/**
 * The answer of every address of the old app that has ended.
 *
 * IT IS RETURNED, NEVER THROWN. A thrown one replaces the whole old screen with an
 * error page, and what the reader typed is gone. And the status is an error, so
 * that React Router in that tab does not load the page again.
 */
export function endedAnswer({ fields, status = 410 }: { fields: JsonObject; status?: 404 | 410 }): Response {
  return Response.json(
    { ...fields, error: ENDED_MESSAGE, code: String(status) },
    // A browser may keep a 410 on its own. The old version is the way back, so nothing may stick.
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

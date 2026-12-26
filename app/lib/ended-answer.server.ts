import type { JsonObject } from '#app/lib/json';

/**
 * The answer of every address where a reader used to start a language model on
 * our server, or to send it a text or a recording.
 *
 * NOTHING OF THE REQUEST IS READ: no session, no text, no recording. So nothing is
 * stored, nothing is counted, and nothing can reach a provider.
 *
 * A TAB THAT WAS OPEN BEFORE THE CHANGE STILL ASKS HERE. Each route adds the
 * fields that tab reads for "it did not work", so the old screen says so in its
 * own words and keeps what the reader has. Two things follow from that:
 *   - The answer is RETURNED, never thrown. A thrown one replaces the whole old
 *     screen with an error page, and what the reader typed is gone.
 *   - The status is an error, so React Router does not load the page again.
 */
export const ENDED_MESSAGE = 'This service has ended, because Kenning now works on your device.';

export function endedAnswer(fieldsForOldTabs: JsonObject = {}): Response {
  return Response.json(
    { ...fieldsForOldTabs, error: ENDED_MESSAGE, code: '410' },
    // A browser may keep a 410 on its own. The old image is the way back, so nothing may stick.
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  );
}

/** What the old translation and explanation panes show as a failed run, with their button to try again. */
export function endedRunAnswer(): Response {
  return endedAnswer({ state: 'failed', canRetry: true });
}

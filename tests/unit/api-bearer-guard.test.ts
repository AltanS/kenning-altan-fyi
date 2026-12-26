/**
 * The bearer guard must let a recording of an old tab through.
 *
 * `app/lib/api-middleware.server.ts` answers 401 to every `/api/v1/*` request
 * without an `Authorization: Bearer` header, before the router runs. The caller of
 * `/api/v1/transcribe` is a browser, which has no key. On 2026-09-02 a stage check
 * found the guard refusing every recording while the tests of the route were
 * green, because they never pass through Express. The route has ended since, and
 * its 410 must get past the guard for the same reason.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { requiresBearerToken } from '#app/lib/api-middleware.server';
import { TRANSCRIBE_PATH } from '#app/lib/voice/limits';

describe('the api/v1 bearer guard', () => {
  it('does not ask a recording for a token it cannot have', () => {
    assert.equal(requiresBearerToken(TRANSCRIBE_PATH), false);
  });

  it('still demands a token everywhere else under /api/v1/', () => {
    assert.equal(requiresBearerToken('/api/v1/translate'), true, 'the guard must still hold for API clients');
    assert.equal(requiresBearerToken('/api/v1/api-keys'), true);
    assert.equal(requiresBearerToken('/api/v1/admin/db/tables'), true);
  });

  it('leaves the session-authenticated routes alone, as it did before', () => {
    assert.equal(requiresBearerToken('/api/v1/auth/login'), false);
    assert.equal(requiresBearerToken('/api/v1/sync/blob'), false);
  });
});

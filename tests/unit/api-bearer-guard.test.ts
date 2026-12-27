/** Which `/api/v1/*` requests the guard in front of the router refuses for want of a key. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { requiresBearerToken } from '#app/lib/api-middleware.server';
import { ENDED_ROUTES } from '#app/lib/ended-routes';

describe('the api/v1 bearer guard', () => {
  it('lets everybody hear that an address has ended, with a key or without', () => {
    const ended = ENDED_ROUTES.map(({ path }) => path).filter((path) => path.startsWith('/api/v1/'));
    assert.ok(ended.includes('/api/v1/transcribe'), 'the browser of an old tab has no key to send');
    assert.deepEqual(ended.filter(requiresBearerToken), []);
  });

  it('asks for a key everywhere else under /api/v1/', () => {
    for (const path of ['/api/v1/api-keys', '/api/v1/admin/db/tables', '/api/v1/translate/more', '/api/v1/new']) {
      assert.equal(requiresBearerToken(path), true, path);
    }
  });

  it('leaves the synced document to the session, and every other address alone', () => {
    for (const path of ['/api/v1/sync/blob', '/api/v2/sync/push', '/practice']) assert.equal(requiresBearerToken(path), false, path);
  });
});

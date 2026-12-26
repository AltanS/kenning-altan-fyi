/** What the endpoints without a session do around their own work. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cacheableJson, freshJson, servePublic } from '#app/middleware/serve-public';

const URL_OF_LIST = 'https://kenning.test/api/v2/courses?lang=tr';

function ask(headers: Record<string, string> = {}, body = { courses: ['one'] }): Response {
  return cacheableJson({ request: new Request(URL_OF_LIST, { headers }), body });
}

async function answer(): Promise<Response> {
  return freshJson({ ok: true });
}

describe('an answer that every cache may keep', () => {
  it('is the same for a reader with a session', async () => {
    const [plain, signedIn] = [ask(), ask({ Cookie: '_session=somebody' })];
    assert.deepEqual([...signedIn.headers], [...plain.headers]);
    assert.equal(await signedIn.text(), await plain.text());
    assert.match(plain.headers.get('Cache-Control') ?? '', /^public, max-age=\d+$/);
  });

  it('comes without a body for whoever has it already', async () => {
    const tag = ask().headers.get('ETag') ?? '';
    for (const known of [tag, tag.replace('W/', ''), `"other", ${tag}`]) {
      const again = ask({ 'If-None-Match': known });
      assert.deepEqual([again.status, await again.text(), again.headers.get('ETag')], [304, '', tag]);
    }
    assert.equal(ask({ 'If-None-Match': tag }, { courses: ['two'] }).status, 200);
  });
});

describe('servePublic', () => {
  it('answers another method and a failure in JSON, without the reason, and nobody keeps it', async () => {
    const wrong = await servePublic({ request: new Request(URL_OF_LIST, { method: 'POST' }), method: 'GET', answer });
    assert.deepEqual([wrong.status, wrong.headers.get('Allow'), wrong.headers.get('Cache-Control')], [405, 'GET', 'no-store']);
    assert.equal((await servePublic({ request: new Request(URL_OF_LIST, { method: 'HEAD' }), method: 'GET', answer })).status, 200);

    const broken = await servePublic({ request: new Request(URL_OF_LIST), method: 'GET', answer: () => Promise.reject(new Error('secret')) });
    assert.deepEqual([broken.status, await broken.json(), broken.headers.get('Cache-Control')], [500, { error: 'server-error' }, 'no-store']);
  });
});

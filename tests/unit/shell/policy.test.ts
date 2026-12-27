/**
 * The two policies, and where analytics is allowed.
 *
 * A policy is one long string that nobody reads again. What must hold is short:
 * the shell runs exactly its own inline scripts and talks to nobody but us, a
 * server page runs what carries its nonce, and the tracker's host is named only
 * when the page is counted.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { MAKER_POLICY } from '#app/lib/ai/model/gate-rpc';
import { assetPolicy, documentPolicy, shellPolicy, WORKER_POLICY } from '#app/lib/shell/policy';

const ANALYTICS = 'https://matomo.sprqvntrs.com';

/** The sources of each directive. */
function parse(policy: string): Map<string, string[]> {
  return new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

describe('the policy of the shell', () => {
  const policy = parse(shellPolicy(["'sha256-one='", "'sha256-two='"]));

  it('runs our files, WebAssembly and the listed inline scripts, and nothing else', () => {
    assert.deepEqual(policy.get('script-src'), ["'self'", "'wasm-unsafe-eval'", "'sha256-one='", "'sha256-two='"]);
  });

  it('talks to our own server only', () => {
    assert.deepEqual(policy.get('connect-src'), ["'self'"]);
    assert.deepEqual(policy.get('default-src'), ["'self'"]);
    assert.ok(!shellPolicy([]).includes('http'), 'the shell policy names another host');
  });

  it('lets a worker start from our files and from a blob', () => {
    assert.deepEqual(policy.get('worker-src'), ["'self'", 'blob:']);
  });

  it('frames our own documents only, which is the door to a model at home', () => {
    assert.deepEqual(policy.get('frame-src'), ["'self'"]);
  });

  it('cannot be framed, rebased or made to post elsewhere', () => {
    assert.deepEqual(policy.get('frame-ancestors'), ["'none'"]);
    assert.deepEqual(policy.get('base-uri'), ["'none'"]);
    assert.deepEqual(policy.get('form-action'), ["'self'"]);
    assert.deepEqual(policy.get('object-src'), ["'none'"]);
  });
});

describe('the policy of the built files', () => {
  it('gives the maker, and no other file, no network at all', () => {
    assert.equal(assetPolicy('/x/build/client/assets/own-course-maker.worker-Ab_1-x.js'), MAKER_POLICY);
    for (const other of ['packs.worker-abc.js', 'my-own-course-maker.worker-abc.js', 'own-course-maker-abc.js']) {
      assert.equal(assetPolicy(`/x/assets/${other}`), WORKER_POLICY);
    }
    assert.equal(MAKER_POLICY, "default-src 'none'; script-src 'self'");
    assert.match(WORKER_POLICY, /connect-src 'self'/u);
  });
});

describe('the policy of a server page', () => {
  it('runs what carries the nonce of this response', () => {
    const scripts = parse(documentPolicy({ nonce: 'abc123', isAnalyticsEnabled: false })).get('script-src');
    assert.ok(scripts?.includes("'nonce-abc123'"));
    assert.ok(!scripts?.includes("'unsafe-inline'"), 'unsafe-inline would make the nonce worthless');
  });

  it('names the tracker only on a page that is counted', () => {
    const counted = parse(documentPolicy({ nonce: 'n', isAnalyticsEnabled: true }));
    for (const directive of ['script-src', 'connect-src', 'img-src']) {
      assert.ok(counted.get(directive)?.includes(ANALYTICS), `${directive} does not allow the tracker`);
    }
    assert.ok(!documentPolicy({ nonce: 'n', isAnalyticsEnabled: false }).includes(ANALYTICS));
  });
});

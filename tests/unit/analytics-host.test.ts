/**
 * Which host reports visits, a decision of M175/03 that a screenshot cannot check.
 *
 * The Matomo site id belongs to one host. A stage rehearsal and a laptop run the
 * same production build, so a `NODE_ENV` check would count every stage click as
 * real use. The gate is a pure function over the Host header.
 *
 * The privacy assertion at the end is the coupling nobody else holds: the policy
 * page renders "this instance measures visits with Matomo" only because a
 * constant says so, and a tag removed without flipping it back leaves the
 * document lying in the safer direction. A test is the only thing that notices.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ANALYTICS_HOST, isAnalyticsHost } from '#app/lib/analytics-host';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

function readAppFile(relativePath: string): string {
  return readFileSync(new URL(relativePath, `file://${REPO_ROOT}`), 'utf8');
}

describe('the analytics host gate', () => {
  it('reports visits from the production host', () => {
    assert.equal(isAnalyticsHost('kenning.altan.fyi'), true);
    assert.equal(ANALYTICS_HOST, 'kenning.altan.fyi');
  });

  it('ignores the case and the port a client happens to send', () => {
    assert.equal(isAnalyticsHost('Kenning.Altan.FYI'), true);
    assert.equal(isAnalyticsHost('kenning.altan.fyi:443'), true);
  });

  it('reads the first entry of a forwarded proxy chain', () => {
    assert.equal(isAnalyticsHost('kenning.altan.fyi, 10.0.0.4'), true);
  });

  for (const host of ['stage.kenning.altan.fyi', 'localhost:3000', 'localhost', '127.0.0.1', 'altan.fyi', '']) {
    it(`renders no tag for ${host === '' ? 'an empty host' : host}`, () => {
      assert.equal(isAnalyticsHost(host), false);
    });
  }

  it('renders no tag when there is no host header at all', () => {
    assert.equal(isAnalyticsHost(null), false);
  });

  it('is not a suffix match, which would let any subdomain in', () => {
    assert.equal(isAnalyticsHost('evil-kenning.altan.fyi'), false);
    assert.equal(isAnalyticsHost('kenning.altan.fyi.example.com'), false);
  });
});

describe('the privacy policy and the tag agree', () => {
  const root = readAppFile('app/root.tsx');
  const privacy = readAppFile('app/routes/legal/privacy.tsx');
  const matomo = readAppFile('app/components/site/matomo.tsx');

  it('renders the tag from the root document, gated on the host', () => {
    assert.match(root, /isAnalyticsEnabled && <Matomo nonce=\{info\.nonce\} \/>/);
    assert.match(matomo, /setSiteId', '19'/);
  });

  it('never lets the tracker see the query string, which carries the search', () => {
    // The privacy page states Matomo is never told what was searched for, and that
    // it gets the address without the part after the question mark. An old link
    // is `/?q=<word>`, and a mailed link has its token there.
    assert.match(matomo, /setCustomUrl.*location\.pathname/);
    assert.doesNotMatch(matomo, /location\.href/);
  });

  it('says so on the privacy page, because the tag exists', () => {
    assert.match(privacy, /const ANALYTICS_ENABLED = true;/);
    assert.match(privacy, /s5BodyMatomo/);
  });
});

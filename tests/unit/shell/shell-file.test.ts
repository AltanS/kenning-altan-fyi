/**
 * `build/shell.json`, the one file that ties the document, the policy header
 * and the service worker together.
 *
 * A hash that misses one inline script is a page that does not start once the
 * policy is enforced, and a stamp that stays the same over a change is a device
 * that never gets it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { isAppPath } from '#app/lib/shell/contract';
import { describeShell, shellFileSchema } from '#app/lib/shell/shell-file';

const HTML =
  '<!DOCTYPE html><html><head><script>one()</script><script type="module" src="/assets/a.js"></script></head>' +
  '<body><script async="">two(\n1)</script><script>one()</script></body></html>';
const FILES = ['/assets/b.js', '/assets/a.js'];

const sourceOf = (script: string): string => `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

describe('describeShell', () => {
  const shell = describeShell({ html: HTML, files: FILES });

  it('writes what the server reads', () => {
    assert.deepEqual(shellFileSchema.parse(JSON.parse(JSON.stringify(shell))), shell);
  });

  it('hashes every inline script once, and no script that is a file', () => {
    assert.deepEqual(shell.scriptHashes, [sourceOf('one()'), sourceOf('two(\n1)')]);
  });

  it('carries the digest of the document', () => {
    assert.equal(shell.sha256, createHash('sha256').update(HTML).digest('hex'));
  });

  it('changes its stamp with the document and with the files, and not with their order', () => {
    const { stamp } = shell;
    assert.equal(describeShell({ html: HTML, files: FILES.toReversed() }).stamp, stamp);
    assert.notEqual(describeShell({ html: `${HTML} `, files: FILES }).stamp, stamp);
    assert.notEqual(describeShell({ html: HTML, files: ['/assets/a.js'] }).stamp, stamp);
  });

  it('matches the same addresses as the contract', () => {
    const pattern = new RegExp(shell.appPaths);
    const paths = ['/', '/practice', '/lists/abc', '/practice/talk/cafe', '/account', '/lists/a/b', '/api/me', '/sw.js'];
    for (const path of paths) assert.equal(pattern.test(path), isAppPath(path), path);
  });

  it('refuses a file that is not the document', () => {
    assert.throws(() => describeShell({ html: '<html></html>', files: FILES }), /no inline script/);
  });
});

/**
 * The facts of a build in the head script of its document: the file with the texts
 * per language, and the name of the build for the rescue.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { HEAD_SCRIPT } from '#app/lib/shell/head-script';
import { documentFacts, fillDocument } from '../../../scripts/document-facts';

const FILES = ['/assets/app-1.js', '/assets/app-1.css', '/assets/en.app-1.js', '/assets/en.app-1.css', '/assets/de.app-2.js', '/assets/en.legal-3.js'];

describe('documentFacts', () => {
  it('names the file with the texts of the app, per language', () => {
    assert.deepEqual(documentFacts(FILES).texts, { en: '/assets/en.app-1.js', de: '/assets/de.app-2.js' });
  });

  it('gives a build a new name when one script is another, and not for a picture or an order', () => {
    const { version } = documentFacts(FILES);
    assert.equal(documentFacts([...FILES.toReversed(), '/icons/a.png']).version, version);
    assert.notEqual(documentFacts([...FILES, '/assets/late-9.js']).version, version);
  });

  it('refuses a build where a language has no such file, or two', () => {
    assert.throws(() => documentFacts(FILES.filter((file) => file !== '/assets/de.app-2.js')), /"de" texts of the app, found 0/);
    assert.throws(() => documentFacts([...FILES, '/assets/en.app-9.js']), /"en" texts of the app, found 2/);
  });
});

describe('fillDocument', () => {
  it('writes the facts into the real head script, which stays a script', () => {
    const filled = fillDocument({ html: HEAD_SCRIPT, files: FILES });
    assert.ok(filled.includes('/assets/de.app-2.js'));
    assert.ok(!filled.includes('__DOCUMENT_FACTS__'));
    assert.doesNotThrow(() => new Function(filled));
  });

  it('fails the build when the place is missing or there twice', () => {
    assert.throws(() => fillDocument({ html: '<html></html>', files: FILES }), /exactly once, found 0/);
    assert.throws(() => fillDocument({ html: HEAD_SCRIPT + HEAD_SCRIPT, files: FILES }), /exactly once, found 2/);
  });
});

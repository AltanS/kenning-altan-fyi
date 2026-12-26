/** The review page holds what a reader must judge, and escapes it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadCorpus } from '../../../scripts/content/load.ts';
import { reviewPage } from '../../../scripts/content/review/page.ts';
import { readUnit, writeTree } from './harness.ts';

describe('the review page', () => {
  it('shows every item with its meanings, keys, wrong answers with their message, and the questions', () => {
    const unit = readUnit('tr');
    const page = reviewPage(loadCorpus(writeTree(unit)), { lang: 'tr', questions: 'Is <b> right here?' });
    for (const item of unit.items) assert.ok(page.includes(`data-key="${item.id}"`), item.id);
    const [first] = unit.items;
    assert.ok(first?.gloss.en && page.includes(first.gloss.en.replaceAll('"', '&quot;')));
    assert.ok(page.includes('Named wrong answers'));
    assert.ok(page.includes('Is &lt;b&gt; right here?'), 'text is escaped');
    assert.match(page, /data-mark="not right"/u);
    assert.doesNotMatch(page, /<script src|<link /u, 'one file, no server');
  });

  it('refuses a language with nothing in it', () => {
    assert.throws(() => reviewPage(loadCorpus(writeTree(readUnit('tr'))), { lang: 'es', questions: null }), /nothing in Spanish/u);
  });
});

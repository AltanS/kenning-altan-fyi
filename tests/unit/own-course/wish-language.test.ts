/** The language of a new course follows the one that is learned, until somebody chooses another one. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isLearning, langChoice, wishFrom } from '#app/components/own-course/wish';
import type { WishDraft } from '#app/lib/own-course/wish-draft';

const draft: Omit<WishDraft, 'lang'> = { request: 'the gossip tense', explainIn: null, level: null, size: null, isPasting: false };

describe('the language of a new course', () => {
  it('goes along with the sidebar while nobody chose one', () => {
    const open = { ...draft, lang: null };
    assert.equal(wishFrom(open, { lang: 'tr', explainIn: 'en' }).lang, 'tr');
    assert.equal(wishFrom(open, { lang: 'es', explainIn: 'en' }).lang, 'es');
    assert.ok(isLearning(open, 'es'));
  });

  it('stays as it was chosen', () => {
    const chosen = { ...draft, lang: langChoice('es', 'tr') };
    assert.equal(wishFrom(chosen, { lang: 'tr', explainIn: 'en' }).lang, 'es');
    assert.ok(!isLearning(chosen, 'tr'));
  });

  it('follows again once the language that is learned is chosen', () => {
    assert.equal(langChoice('tr', 'tr'), null);
  });

  it('claims to follow nothing for somebody who has no language yet', () => {
    assert.ok(!isLearning({ lang: null }, null));
  });
});

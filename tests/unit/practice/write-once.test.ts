/** "Write it once" after a miss: Enter is always answered. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';

import { WriteOnceNote } from '#app/components/practice/session/write-once';
import { checkWritten } from '#app/components/practice/session/written-once';
import { i18n } from './helpers';

const check = (typed: string, right = 'kuşlar') => checkWritten({ typed, right, lang: 'tr' });

function said(typed: string, right?: string): string {
  const note = createElement(WriteOnceNote, { result: check(typed, right), lang: 'tr' });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, note));
}

describe('the word that is written once', () => {
  it('is right with any case and without the full stop, but not without its marks', () => {
    for (const typed of ['kuşlar', ' Kuşlar ', 'KUŞLAR', 'kuşlar.']) assert.deepEqual(check(typed), { kind: 'right' });
    assert.equal(check('kuslar')?.kind, 'differs');
  });

  it('marks the letters that are different', () => {
    assert.deepEqual(check('kuslar'), { kind: 'differs', given: 'kuslar', right: 'ku|ş|lar' });
    assert.deepEqual(check('Gunaydin', 'günaydın'), { kind: 'differs', given: 'Gunaydin', right: 'g|ü|nayd|ı|n' });
    assert.deepEqual(check('kitplar', 'kitaplar'), { kind: 'differs', given: 'kitplar', right: 'kit|a|plar' });
    assert.deepEqual(check('saat', 'saaat'), { kind: 'differs', given: 'saat', right: 'saa|a|t' });
    assert.deepEqual(check('kuş'), { kind: 'differs', given: 'kuş', right: 'kuş|lar|' });
    assert.deepEqual(check('evde'), { kind: 'differs', given: 'evde', right: '|kuşlar|' });
  });

  it('marks the whole word when another one was written, also when the two share a letter', () => {
    assert.deepEqual(check('okular', 'harfler'), { kind: 'differs', given: 'okular', right: '|harfler|' });
  });

  it('marks the whole word when only too much was written', () => {
    assert.deepEqual(check('kuşlarr'), { kind: 'differs', given: 'kuşlarr', right: '|kuşlar|' });
  });

  it('marks the word that is different in a sentence', () => {
    assert.deepEqual(check('Ben evde gidiyorum.', 'Ben eve gidiyorum.'), {
      kind: 'differs',
      given: 'Ben evde gidiyorum.',
      right: 'Ben |eve| gidiyorum.',
    });
  });

  it('says nothing about an empty field', () => {
    assert.equal(check('  '), null);
    assert.equal(said(''), 'Optional: write it once more, and it is easier to remember.');
  });
});

describe('what the learner reads after Enter', () => {
  it('is that the word is right', () => {
    assert.match(said('kuşlar'), /Right\. That is how it is written\./u);
  });

  it('is their word, and the right one with the difference in ink', () => {
    const html = said('kuslar');
    assert.match(html, /You wrote <span lang="tr"[^>]*>kuslar<\/span>\./u);
    assert.match(html, /ku<b [^>]*>ş<\/b>lar/u);
  });
});

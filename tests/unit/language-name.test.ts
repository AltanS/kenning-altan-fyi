/** Every served language has a name of its own, and a name in the language of the reader. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { LANGUAGE_CHOICES, languageName, nativeName } from '#app/lib/dictionary/languages';
import { LANGS } from '#app/lib/lang';

describe('the name of a language', () => {
  it('is never its code', () => {
    for (const lang of LANGS) {
      for (const name of [nativeName(lang), languageName(lang, 'en'), languageName(lang, 'de')]) {
        assert.notEqual(name, lang);
        assert.notEqual(name.trim(), '');
      }
    }
  });

  it('is in that language itself in the language bar, which lists each one once', () => {
    assert.deepEqual(LANGUAGE_CHOICES.map(({ lang }) => lang), [...LANGS]);
    assert.deepEqual(LANGUAGE_CHOICES.map(({ name }) => name), ['English', 'Deutsch', 'Türkçe', 'Español']);
  });

  it('is what the reader calls it everywhere else', () => {
    assert.deepEqual([languageName('tr', 'en'), languageName('tr', 'de')], ['Turkish', 'Türkisch']);
  });
});

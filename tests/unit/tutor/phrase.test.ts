import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Lang } from '#app/lib/lang';
import { phraseOccurs } from '#app/lib/tutor/check/phrase';

const occurs = (lang: Lang, phrase: string, text: string): boolean => phraseOccurs({ phrase, text, lang });

describe('a phrase in a line of a scene', () => {
  it('may stand anywhere, whatever the case and the marks are', () => {
    assert.ok(occurs('de', 'auf wiedersehen', 'Danke! Auf Wiedersehen.'));
    assert.ok(occurs('de', 'tschüss', 'Tschuess, Lena!'));
    assert.ok(occurs('en', 'i am from *', "Hi, I'm from Spain."));
    assert.ok(!occurs('de', 'auf wiedersehen', 'Wiedersehen macht Freude'));
  });

  it('takes one word or more for a star on its own', () => {
    assert.ok(occurs('de', 'ich möchte * kuchen', 'Ich möchte ein Stück Kuchen, bitte.'));
    assert.ok(!occurs('de', 'ich möchte *', 'Ich möchte.'));
    assert.ok(!occurs('de', 'ich nehme * kuchen', 'Haben Sie Kuchen?'));
  });

  it('takes any ending for a star at the end of a word', () => {
    for (const line of ['İki çay, lütfen.', 'İki çayı alabilir miyim?', 'iki cay lutfen']) assert.ok(occurs('tr', 'iki çay*', line), line);
    assert.ok(occurs('es', 'un café*', 'Un cafe, por favor.'));
    assert.ok(!occurs('tr', 'iki çay*', 'İki su lütfen.'));
    assert.ok(occurs('tr', 'kaç kişi*', 'Merhaba, kaç kişisiniz?'));
  });

  it('keeps a word apart from a longer one without a star', () => {
    assert.ok(!occurs('de', 'bar', 'Die Barzahlung geht nicht.'));
  });

  it('finds nothing for an empty phrase or an empty line', () => {
    assert.ok(!occurs('de', '', 'Hallo'));
    assert.ok(!occurs('de', '*', ''));
  });
});

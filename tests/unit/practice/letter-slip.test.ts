/** A word that the learner knew and spelled with another letter: which letter it is, and when it is no spelling at all. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { letterSlip, type LetterSlip } from '#app/components/practice/session/letter-slip';
import type { Lang } from '#app/lib/lang';
import { toKnownForms } from '#app/lib/tutor/check/normalise';

interface Asked {
  lang?: Lang;
  /** The dictionary form that the exercise prints. */
  base?: string;
  /** Dictionary forms of the word list. */
  listed?: string[];
  known?: string[];
}

function slip(
  typed: string,
  right: string,
  { lang = 'tr', base, listed = [], known = [] }: Asked = {},
): LetterSlip | null {
  return letterSlip({
    typed,
    right,
    lang,
    base: base ?? null,
    isBaseForm: (word) => listed.includes(word),
    knownForms: toKnownForms(known, lang),
  });
}

describe('one letter that is another one', () => {
  it('is named and marked in the right word', () => {
    assert.deepEqual(slip('büyuk', 'Büyük', { base: 'büyük' }), {
      right: 'Büy|ü|k',
      letters: [{ right: 'ü', given: 'u' }],
    });
    assert.deepEqual(slip('heise', 'heiße', { lang: 'de', base: 'heißen' }), {
      right: 'hei|ß|e',
      letters: [{ right: 'ß', given: 's' }],
    });
    assert.deepEqual(slip('manana', 'mañana', { lang: 'es', base: 'mañana' })?.letters, [{ right: 'ñ', given: 'n' }]);
  });

  it('is found in every letter that Turkish has and other keyboards do not', () => {
    const pairs = [
      ['kız', 'kiz', 'ı', 'i'],
      ['kuş', 'kus', 'ş', 's'],
      ['çanta', 'canta', 'ç', 'c'],
      ['yağmur', 'yagmur', 'ğ', 'g'],
      ['göz', 'goz', 'ö', 'o'],
      ['gün', 'gun', 'ü', 'u'],
    ] as const;
    for (const [right, typed, wanted, given] of pairs)
      assert.deepEqual(slip(typed, right, { base: right })?.letters, [{ right: wanted, given }], right);
  });

  it('is named for each letter, when more than one mark was left off', () => {
    assert.deepEqual(slip('çopcü', 'çöpçü', { base: 'çöpçü' }), {
      right: 'ç|ö|p|ç|ü',
      letters: [
        { right: 'ö', given: 'o' },
        { right: 'ç', given: 'c' },
      ],
    });
  });

  it('does not count upper case, and leaves the full stop out of the mark', () => {
    assert.deepEqual(slip('Ögrenci', 'öğrenci.', { base: 'öğrenci' }), {
      right: 'ö|ğ|renci.',
      letters: [{ right: 'ğ', given: 'g' }],
    });
  });
});

describe('a letter that is missing, too many or in the wrong place', () => {
  it('is named', () => {
    assert.deepEqual(slip('anhtarlar', 'anahtarlar', { base: 'anahtar' }), {
      right: 'an|a|htarlar',
      letters: [{ right: 'a', given: '' }],
    });
    assert.deepEqual(slip('kitapplar', 'kitaplar', { base: 'kitap' }), {
      right: 'kitaplar',
      letters: [{ right: '', given: 'p' }],
    });
    assert.deepEqual(slip('Speigel', 'Spiegel', { lang: 'de', base: 'Spiegel' }), {
      right: 'Sp|ie|gel',
      letters: [{ right: 'ie', given: 'ei' }],
    });
  });

  it('is found in the one word of a sentence that is different', () => {
    assert.deepEqual(slip('Yeni ögretmenler burada', 'Yeni öğretmenler burada.'), {
      right: 'Yeni ö|ğ|retmenler burada.',
      letters: [{ right: 'ğ', given: 'g' }],
    });
    assert.deepEqual(slip('¿Quen es Marta?', '¿Quién es Marta?', { lang: 'es' })?.right, '¿Qu|ié|n es Marta?');
  });
});

describe('it is not the spelling', () => {
  it('when the ending is another one, because then the rule is the lesson', () => {
    assert.equal(slip('kitaplir', 'kitaplar', { base: 'kitap' }), null);
    assert.equal(slip('gülu', 'gülü', { base: 'gül' }), null);
    assert.equal(slip('kitapı', 'kitabı', { base: 'kitap' }), null);
    assert.equal(slip('ess', 'es', { lang: 'es', base: 'ser' }), null);
  });

  it('when nobody knows where the ending begins and the last two letters are different', () => {
    assert.equal(slip('Çocuklar burade', 'Çocuklar burada.'), null);
    assert.deepEqual(slip('büyuk', 'büyük', { listed: ['büyük'] })?.letters, [{ right: 'ü', given: 'u' }]);
  });

  it('when another word was written', () => {
    assert.equal(slip('küçük', 'büyük', { base: 'büyük' }), null);
    assert.equal(slip('kışlar', 'kuşlar', { base: 'kuş', known: ['kışlar'] }), null);
    assert.equal(slip('masa', 'kasa', { base: 'kasa', known: ['masa'] }), null);
  });

  it('when words are missing or more than one is different', () => {
    assert.equal(slip('büyuk evler', 'büyük evler pahalı', { base: 'büyük' }), null);
    assert.equal(slip('buyük evlar', 'büyük evler', { base: 'büyük' }), null);
    assert.equal(slip('', 'büyük', { base: 'büyük' }), null);
  });
});

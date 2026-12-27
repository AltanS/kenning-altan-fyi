/**
 * What code suspects in the forms of a language. Two promises: it finds the faults that models really made, and it says
 * next to nothing about sentences that people wrote. The second one is held against the sentences of this repository.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import { formCheck, namesIn, type FormCheckInput } from '#app/lib/own-course/forms/form-check';
import { knownWords } from '#app/lib/own-course/forms/known-words';
import { conceptSchema } from '../../../content/schema';

const CONTENT = resolve(import.meta.dirname, '../../../content');
const read = (...path: string[]): string => readFileSync(resolve(CONTENT, ...path), 'utf8');
const concepts = readdirSync(resolve(CONTENT, 'lexicon/concepts')).flatMap((name) => z.array(conceptSchema).parse(JSON.parse(read('lexicon/concepts', name))));

function checkIn(lang: Lang, own: Partial<FormCheckInput> = {}) {
  const doubtsIn = formCheck({ lang, listed: knownWords(concepts, lang), lemmas: [], barred: [], names: new Set(), ...own });
  return (text: string): string[] => doubtsIn(text).map(({ word, right }) => `${word} > ${right}`);
}

/** Each text with what code says to it. Nothing after the arrow: it is right. */
function says(check: (text: string) => string[], table: readonly [text: string, ...doubts: string[]][]): void {
  assert.deepEqual(table.map(([text]) => [text, ...check(text)]), table);
}

describe('the endings of Turkish', () => {
  it('follow the vowel before them', () => {
    says(checkIn('tr'), [
      ['Yüzabilir misin?', 'Yüzabilir > Yüzebilir'],
      ['koşebiliyorum', 'koşebiliyorum > koşabiliyorum'],
      ['Okulde bekliyor.', 'Okulde > Okulda'],
      ['gidecakmiş', 'gidecakmiş > gidecekmiş'],
      ['Kitaplerimiz evda.', 'Kitaplerimiz > Kitaplarımız', 'evda > evde'],
      ['Yüzebilirim, koşabilirim, okulda, evde, kitaplarımız.'],
    ]);
  });

  it('begin with t or d, and with a letter between two vowels', () => {
    says(checkIn('tr'), [
      ['parkda', 'parkda > parkta'],
      ['gelmişdi', 'gelmişdi > gelmişti'],
      ['okuabiliyor', 'okuabiliyor > okuyabiliyor'],
      ['başlaacak', 'başlaacak > başlayacak'],
      ['arabasıda', 'arabasıda > arabasında'],
      ['parkta gelmişti okuyabiliyor başlayacak arabasında arabaya'],
    ]);
  });

  it('soften the end of some words before a vowel', () => {
    says(checkIn('tr'), [
      ['gitebilirim', 'gitebilirim > gidebilirim'],
      ['kitapı', 'kitapı > kitabı'],
      ['gidebilirim, kitabı, kitapta, eti, ediyor, saati'],
    ]);
  });

  it('close the vowel before -yor', () => {
    says(checkIn('tr'), [['Bu akşam gelemeyorum.', 'gelemeyorum > gelemiyorum'], ['Bu akşam gelemiyorum.']]);
  });

  it('follow what is heard in a loan word of the list and in a name', () => {
    says(checkIn('tr'), [
      ['saatler, kontroller, alkoller'],
      ['Saatlar', 'Saatlar > Saatler'],
      ["Berlin'da, İstanbul'de", "Berlin'da > Berlin'de", "İstanbul'de > İstanbul'da"],
      ["Berlin'de, İstanbul'da, Londra'dan"],
    ]);
  });

  it('are looked at in words that only the part itself shows', () => {
    const word = 'zıpladı, zıplade';
    says(checkIn('tr'), [[word]]);
    says(checkIn('tr', { lemmas: ['zıplamak'] }), [['zıpladi', 'zıpladi > zıpladı']]);
    says(checkIn('tr', { barred: ['Zıpla|dı|m.'] }), [['zıpladi', 'zıpladi > zıpladı']]);
  });

  it('say nothing alone, and nothing about a name that looks like a word', () => {
    says(checkIn('tr'), [['-ebil, -abil, -de']]);
    const names = namesIn('"Peki Anna nasıl?"');
    says(checkIn('tr', { names }), [['Anna ne yapıyor?']]);
  });
});

describe('the question particle of Turkish', () => {
  it('follows the word before it', () => {
    says(checkIn('tr'), [['Gelebilir mısın?', 'Gelebilir mısın > Gelebilir misin'], ['Ben da geliyorum.', 'Ben da > Ben de'], ['Yeni müdür geldi mi?']]);
  });

  it('stands before "to be" and before the person, as in every grammar', () => {
    says(checkIn('tr'), [
      ['Burak evdeymiş mi?', 'evdeymiş mi > evde miymiş'],
      ["Ankara'daymış mı?", "Ankara'daymış mı > Ankara'da mıymış"],
      ['Hastaymış mı?', 'Hastaymış mı > Hasta mıymış'],
      ['Bunu tutabilirsin mi?', 'tutabilirsin mi > tutabilir misin'],
      ['Geliyordu mu?', 'Geliyordu mu > Geliyor muydu'],
      ['Gidebiliyormuydun?', 'Gidebiliyormuydun > Gidebiliyor muydun'],
      ['Evde miymiş? Geldi mi? Gelmiş mi? Koydu mu? İstemiş mi? Gelebilir misin?'],
    ]);
  });

  it('stands there once', () => {
    says(checkIn('tr'), [['Binebilir misin misin?', 'misin misin > misin']]);
  });
});

describe('the articles of the word list', () => {
  it('are held against German, with every case that an article can have', () => {
    says(checkIn('de'), [
      ['Der Auto ist neu.', 'Der Auto > das Auto'],
      ['Ich komme mit dem Frau.', 'dem Frau > die Frau'],
      ['Wir gehen zur Bahnhof.', 'zur Bahnhof > der Bahnhof'],
      ['Er sitzt in der Küche und hilft den Kindern beim Essen.'],
      ['Der Mann, der Auto fährt. Ist das Zucker? Ich bin beim Kunden.'],
    ]);
  });

  it('are held against Spanish, with "el agua" and with nouns of two genders', () => {
    says(checkIn('es'), [
      ['La agua está fría.', 'La agua > el agua'],
      ['Tengo una problema.', 'una problema > el problema'],
      ['los manos', 'los manos > la mano'],
      ['El agua, las aguas, la estudiante y el estudiante, el día.'],
    ]);
  });
});

describe('a capital in the middle of a sentence', () => {
  it('is suspected on a small word, and in Turkish on a verb', () => {
    says(checkIn('tr'), [
      ['Hayır, Ben kalamam.', 'Ben > ben'],
      ['Gitar Çalabiliyorum.', 'Çalabiliyorum > çalabiliyorum'],
      ['Ben Yaşar, sen Güler. "Gel" dedi. Ben Deniz Bey ile geldim.'],
    ]);
    says(checkIn('en'), [['Yes, She works here.', 'She > she'], ['Yes, I know Rose and Will.']]);
    says(checkIn('de'), [['Heute Wir gehen.', 'Wir > wir'], ['Haben Sie Ihr Buch? Ja. Wir gehen.']]);
  });
});

describe('sentences that people wrote', () => {
  const sentences = (lang: Lang): string[] => [
    ...read('sentences', `${lang}.jsonl`).trim().split('\n').map((line) => z.object({ text: z.string() }).parse(JSON.parse(line)).text),
    ...concepts.map(({ example }) => example[lang]),
  ];

  for (const lang of LANGS) {
    it(`get next to no finding in ${lang}`, () => {
      const all = sentences(lang);
      const check = checkIn(lang, { names: namesIn(all.join('\n')) });
      const found = all.flatMap((text) => check(text));

      assert.ok(all.length > 4000);
      assert.ok(found.length <= all.length / 1000, `${found.length} of ${all.length}: ${found.join(', ')}`);
    });
  }
});

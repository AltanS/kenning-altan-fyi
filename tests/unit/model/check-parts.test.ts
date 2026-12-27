import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { hasMisleadingPart } from '#app/lib/ai/features/explain-sentence/check-parts';
import { LANGS, type Lang } from '#app/lib/lang';
import { z } from 'zod';

/** Sentences of content/ai-tests and lines of a device run, unless a comment says otherwise. */
type Row = readonly [pair: `${Lang}-${Lang}`, sentence: string, translation: string, lines: string];

function isRefused([pair, sentence, translation, lines]: Row): boolean {
  const [lang, translationLang] = pair.split('-').map((code) => z.enum(LANGS).parse(code));
  return hasMisleadingPart({ lines: lines.replaceAll(' / ', '\n'), sentence, translation, lang, translationLang });
}

interface Table {
  rule: string;
  refused: Row[];
  accepted: Row[];
}

const TABLES: Table[] = [
  {
    rule: 'a negation on one side of a part only',
    refused: [
      [
        'de-tr',
        'Auf dem Tisch ist kein Löffel.',
        'Masada kaşık yok.',
        'Auf dem Tisch = Masada / ist = yok / kein Löffel = kaşık',
      ],
    ],
    accepted: [
      [
        'de-tr',
        'In diesem Zimmer ist kein Licht.',
        'Bu odada ışık yok.',
        'In diesem Zimmer = Bu odada / ist kein Licht = ışık yok',
      ],
      // Written for the test: one sentence has no negation, so the translation is free.
      ['es-en', 'De nada.', "You're welcome.", "De = You're / nada = welcome"],
      // Written for the test: "gitmem lazım" is "I have to go".
      [
        'tr-en',
        'Gitmem lazım, yoksa otobüs beni beklemez.',
        "I have to go, or the bus won't wait for me.",
        "Gitmem lazım = I have to go / yoksa = or / otobüs = the bus / beni = for me / beklemez = won't wait",
      ],
    ],
  },
  {
    rule: 'a word with a meaning left over on one side',
    refused: [
      [
        'de-en',
        'Gestern bin ich spät aufgestanden.',
        'Yesterday I got up late.',
        'Gestern = Yesterday / bin ich ... aufgestanden = I got up late',
      ],
    ],
    accepted: [
      [
        'de-en',
        'Der Bahnhof ist nicht weit von hier.',
        'The station is not far from here.',
        'Der Bahnhof = The station / ist nicht weit = is not far / von hier = from here',
      ],
    ],
  },
  {
    rule: 'an auxiliary matched to a Turkish word inside a clause',
    refused: [
      ['de-tr', 'Welche Farbe hat dein Auto?', 'Araban ne renk?', 'Welche Farbe = ne renk / hat dein Auto = Araban'],
    ],
    accepted: [['de-tr', 'Wer ist an der Tür?', 'Kapıda kim var?', 'Wer ist = kim var / an der Tür = Kapıda']],
  },
  {
    rule: 'a form of "to be" or a "from" that only one side of a part shows',
    refused: [
      [
        'en-de',
        'There is no rice at home.',
        'Zu Hause ist kein Reis.',
        'There is no rice = kein Reis / at home = Zu Hause ist',
      ],
      [
        'en-de',
        'Which country are you from?',
        'Aus welchem Land kommst du?',
        'Which country = Aus welchem Land / are you from = kommst du',
      ],
    ],
    accepted: [
      // Written for the test.
      [
        'en-de',
        'There is no rice at home.',
        'Zu Hause ist kein Reis.',
        'There is no rice = ist kein Reis / at home = Zu Hause',
      ],
      // Written for the test: German has no "to be" here.
      [
        'en-de',
        'It is raining and I am tired.',
        'Es regnet und ich bin müde.',
        'It is raining = Es regnet / and = und / I am tired = ich bin müde',
      ],
    ],
  },
  {
    rule: 'a subject pronoun at Turkish words that hold no person',
    refused: [
      [
        'en-tr',
        'He often forgets my name.',
        'İsmimi sık sık unutuyor.',
        'He often = sık sık / forgets = unutuyor / my name = ismimi',
      ],
    ],
    accepted: [
      // Written for the test.
      [
        'en-tr',
        'He often forgets my name.',
        'İsmimi sık sık unutuyor.',
        'often = sık sık / He forgets = unutuyor / my name = İsmimi',
      ],
      ['en-tr', 'I think he is right.', 'Bence o haklı.', 'I think = Bence / he is right = o haklı'],
    ],
  },
  {
    rule: 'a dative pronoun as a subject pronoun',
    refused: [
      [
        'tr-en',
        'Bana bıçak ve çatal lazım.',
        'I need a knife and a fork.',
        'Bana = I / bıçak = a knife / ve = and / çatal = a fork',
      ],
    ],
    accepted: [
      [
        'tr-en',
        'Bana bıçak ve çatal lazım.',
        'I need a knife and a fork.',
        'Bana ... lazım = I need / bıçak = a knife / ve = and / çatal = a fork',
      ],
    ],
  },
  {
    rule: 'a locative as a subject with var',
    refused: [
      [
        'tr-de',
        'Bir yılda on iki ay var.',
        'Ein Jahr hat zwölf Monate.',
        'Bir yılda = Ein Jahr / on iki ay = zwölf Monate / var = hat',
      ],
    ],
    accepted: [
      // "an" is a preposition in German.
      ['tr-de', 'Kapıda kim var?', 'Wer ist an der Tür?', 'kim var = Wer ist / Kapıda = an der Tür'],
      [
        'en-tr',
        'Is there any milk in the fridge?',
        'Buzdolabında süt var mı?',
        'Is there any milk = süt var mı / in the fridge = Buzdolabında',
      ],
    ],
  },
  {
    rule: 'a genitive as a subject with var',
    refused: [
      [
        'tr-de',
        'Köpeğin beyaz bir kulağı var.',
        'Der Hund hat ein weißes Ohr.',
        'Köpeğin = Der Hund / beyaz bir kulağı = ein weißes Ohr / var = hat',
      ],
    ],
    accepted: [
      ['tr-en', 'Bugün zamanım yok.', "I don't have time today.", "zamanım yok = I don't have time / Bugün = today"],
    ],
  },
];

describe('hasMisleadingPart', () => {
  for (const { rule, refused, accepted } of TABLES) {
    it(`refuses ${rule}`, () => {
      for (const row of refused) assert.equal(isRefused(row), true, row[3]);
    });
    it(`accepts what is close to ${rule}`, () => {
      for (const row of accepted) assert.equal(isRefused(row), false, row[3]);
    });
  }
});

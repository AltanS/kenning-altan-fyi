import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { amountIn, sumLine } from '#app/lib/ai/features/talk/sum';
import type { TalkLine } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer, TalkUnit } from '#app/lib/tutor/types';

function answer(id: string, phrases: string[], price: string, per?: TalkUnit[]): TalkAnswer {
  const made: TalkAnswer = { id, phrases, note: '.', price };
  if (per !== undefined) made.per = per;
  return made;
}

const CARDS = {
  de: {
    t: answer('t', ['ein kilo tomaten', 'kilo tomaten'], 'Ein Kilo Tomaten kostet 3 Euro.'),
    a: answer('a', ['ein kilo äpfel'], 'Ein Kilo Äpfel kostet 2 Euro 50.'),
    k: answer('k', ['einen kaffee', 'kaffee bitte'], 'Ein Kaffee kostet 2 Euro 90.'),
    d: answer('d', ['ein doppelzimmer'], 'Ein Doppelzimmer kostet 98 Euro pro Nacht.', ['night']),
    f: answer('f', ['mit frühstück'], 'Das Frühstück kostet 12 Euro.', ['night', 'person']),
    p: answer('p', ['eine postkarte'], 'Eine Postkarte kostet 1 Pound.'),
  },
  en: {
    t: answer('t', ['kilo of tomatoes'], 'A kilo of tomatoes is 3 pounds.'),
    k: answer('k', ['a coffee', 'coffee please'], 'A coffee is 3 pounds 20.'),
    e: answer('e', ['a postcard'], 'A postcard is 1 euro.'),
  },
  es: {
    t: answer('t', ['un kilo de tomates'], 'Un kilo de tomates cuesta 2 euros.'),
    k: answer('k', ['un café'], 'Un café cuesta 1 euro 60.'),
    e: answer('e', ['una postal'], 'Una postal cuesta 1 euro.'),
  },
  tr: {
    t: answer('t', ['bir kilo domates*'], 'Bir kilo domates 40 lira.'),
    k: answer('k', ['bir kahve*'], 'Bir kahve 90 lira.'),
  },
} satisfies Record<Lang, Record<string, TalkAnswer>>;

function cardAnswers(lang: Lang, ids: string): TalkAnswer[] {
  return [...ids].map((id) => {
    const found = new Map(Object.entries(CARDS[lang])).get(id);
    assert.ok(found, `no answer ${id}`);
    return found;
  });
}

/** A line that starts with "- " is one of the partner. */
function linesOf(talk: string[]): TalkLine[] {
  return talk.map((text) => ({
    who: text.startsWith('- ') ? 'partner' : 'learner',
    text: text.replace(/^- /, ''),
  }));
}

interface Case {
  lang: Lang;
  ids: string;
  talk: string[];
  sum: string;
}

const CASES: Case[] = [
  {
    lang: 'de',
    ids: 'ta',
    talk: ['Ich nehme zwei Kilo Äpfel und ein Kilo Tomaten.'],
    sum: 'Das macht zusammen 8 Euro.',
  },
  {
    lang: 'de',
    ids: 't',
    talk: ['Ich möchte Tomaten.', '- Gern.', 'Drei Kilo, bitte.'],
    sum: 'Das macht zusammen 9 Euro.',
  },
  { lang: 'de', ids: 'k', talk: ['Kaffee für drei Personen, bitte.'], sum: 'Das macht zusammen 8 Euro 70.' },
  {
    lang: 'de',
    ids: 'k',
    talk: ['Einen Kaffee, bitte.', '- Gern.', 'Noch einen Kaffee, bitte.'],
    sum: 'Das macht zusammen 5 Euro 80.',
  },
  { lang: 'de', ids: 'k', talk: ['Ein paar Kaffee.'], sum: 'Ein Kaffee kostet 2 Euro 90.' },
  { lang: 'de', ids: 't', talk: ['Ein halbes Kilo Tomaten.'], sum: 'Ein Kilo Tomaten kostet 3 Euro.' },
  {
    lang: 'de',
    ids: 'df',
    talk: ['Ein Doppelzimmer für zwei Nächte. Wir sind zwei Personen.', 'Ja, mit Frühstück.'],
    sum: 'Das macht zusammen 244 Euro.',
  },
  {
    lang: 'de',
    ids: 'df',
    talk: ['Ein Doppelzimmer, bitte.', 'Ja, mit Frühstück.'],
    sum: 'Ein Doppelzimmer kostet 98 Euro pro Nacht. Das Frühstück kostet 12 Euro.',
  },
  {
    lang: 'de',
    ids: 'tk',
    talk: ['Zwei Kaffee, bitte.', 'Was kosten drei Kilo Tomaten?', 'Ein Kilo Tomaten.'],
    sum: 'Das macht zusammen 8 Euro 80.',
  },
  {
    lang: 'en',
    ids: 'tk',
    talk: ['Two kilos of tomatoes and a coffee, please.'],
    sum: 'That is 9 pounds 20 altogether.',
  },
  {
    lang: 'en',
    ids: 'k',
    talk: ['Two big coffees, please.', 'And one more coffee.'],
    sum: 'That is 9 pounds 60 altogether.',
  },
  { lang: 'es', ids: 'tk', talk: ['Dos cafés y tres kilos de tomates.'], sum: 'En total son 9 euros 20.' },
  { lang: 'tr', ids: 'tk', talk: ['İki kahve ve üç kilo domates lütfen.'], sum: 'Hepsi 300 lira.' },
  { lang: 'tr', ids: 'k', talk: ['Bir kahve lütfen.', 'Bir kahve daha.'], sum: 'Hepsi 180 lira.' },
  // One euro is not "euros".
  { lang: 'es', ids: 'e', talk: ['Una postal, por favor.'], sum: 'En total son 1 euro.' },
  { lang: 'en', ids: 'e', talk: ['A postcard, please.'], sum: 'That is 1 euro altogether.' },
  // Two currencies cannot be added.
  {
    lang: 'de',
    ids: 'kp',
    talk: ['Einen Kaffee und eine Postkarte, bitte.'],
    sum: 'Ein Kaffee kostet 2 Euro 90. Eine Postkarte kostet 1 Pound.',
  },
];

describe('the sum that code says', () => {
  for (const { lang, ids, talk, sum } of CASES) {
    it(`${talk.join(' ')} (${lang})`, () => {
      assert.equal(sumLine({ answers: cardAnswers(lang, ids), lines: linesOf(talk), lang }), sum);
    });
  }

  it('gives the single prices and no total for an ordered thing that no phrase settled', () => {
    const sum = sumLine({
      answers: cardAnswers('de', 'k'),
      all: cardAnswers('de', 'kt'),
      lines: linesOf(['Einen Kaffee, bitte.', 'Mein Bruder nimmt Tomaten.']),
      lang: 'de',
    });
    assert.equal(sum, 'Ein Kaffee kostet 2 Euro 90. Ein Kilo Tomaten kostet 3 Euro.');
  });

  it('is nothing when nothing with a price is settled', () => {
    assert.equal(sumLine({ answers: [{ id: 'c', phrases: ['mit karte'], note: '.' }], lines: [], lang: 'de' }), null);
  });

  it('reads one amount in a price sentence, and none where there are two', () => {
    assert.deepEqual(amountIn('Ein Brot kostet 3 Euro 20.'), { cents: 320, unit: 'euro' });
    assert.deepEqual(amountIn('A tea is 2.50 pounds.'), { cents: 250, unit: 'pound' });
    assert.equal(amountIn('Ein Brötchen kostet 40 Euro, zwei kosten 80 Euro.'), null);
  });
});

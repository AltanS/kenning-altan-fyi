import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Senses } from '#app/components/page/word-layers';
import type { WordAnswer, WordQuery } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { createLookUpWord } from '#app/lib/dictionary/lookup';
import type { Lang } from '#app/lib/lang';
import { concept, fakeServices, LEXICON } from './fixtures';

const lexicon = createLexicon(LEXICON);
const sources = (answer: WordAnswer): string[] => answer.layers.map((layer) => layer.source);

const ownFile = {
  'tr-en hesap': { headword: 'hesap', translations: ['bill', 'account'], attribution: 'WikDict, CC BY-SA 4.0' },
  'tr-en okul': { headword: 'okul', translations: ['school'], attribution: 'WikDict, CC BY-SA 4.0' },
};

describe('the word list', () => {
  it('finds a word whatever its capitals, by the rules of its language', () => {
    assert.equal(lexicon.words('IŞIK', 'tr')[0]?.concept.id, 'light');
    assert.equal(lexicon.words('Kır', 'tr')[0]?.concept.id, 'countryside');
    assert.equal(lexicon.words('TOMATE', 'de')[0]?.concept.id, 'tomato');
  });

  it('prefers the word as it is written, and takes the one without accents only when there is no other', () => {
    assert.deepEqual(
      lexicon.words('kir', 'tr').map((word) => word.concept.id),
      ['dirt'],
    );
    assert.deepEqual(
      lexicon.words('lutfen', 'tr').map((word) => word.concept.id),
      ['please'],
    );
  });

  it('finds a word with its article, with a mark at the end, and by the other word for the same thing', () => {
    assert.equal(lexicon.words('das Schloss', 'de').length, 2);
    assert.equal(lexicon.words('Guten Morgen!', 'de')[0]?.concept.id, 'good-morning');
    assert.equal(lexicon.words('Fahrstuhl', 'de')[0]?.headword, 'Fahrstuhl');
  });

  it('finds a form only as it is written, never without its accents', () => {
    assert.deepEqual(
      lexicon.forms('durağa', 'tr').map((form) => form.slot),
      ['dat.sg'],
    );
    assert.deepEqual(lexicon.forms('duraga', 'tr'), []);
  });

  it('counts headwords per language, for telling the languages apart', () => {
    const hits = lexicon.hits('en yakın durak nerede');
    assert.equal(hits.tr, 4);
    assert.equal(hits.de, 0);
  });
});

async function hintIn(app: Lang, query: WordQuery): Promise<string | null | undefined> {
  const { lookUp } = fakeServices({ appLang: () => app, script: { status: { state: 'unavailable' } } });
  const [layer] = (await lookUp(query)).layers;
  return layer?.source === 'list' ? layer.senses[0]?.hint : undefined;
}

const HAVE = concept({
  id: 'have',
  pos: 'function',
  words: { en: 'have', de: 'haben', tr: 'var', es: 'tener' },
  notes: {
    tr: {
      en: 'In Turkish {var} and an ending: {evim var}',
      de: 'Im Türkischen {var} und eine Endung: {evim var}',
      tr: 'Türkçede {var} ve bir ek: {evim var}',
      es: 'En turco, {var} y una terminación: {evim var}',
    },
  },
});

/** The meanings of the word as the card draws them, for a reader of the app in `app`. */
async function cardOf(app: Lang, query: WordQuery): Promise<string> {
  const { lookUp } = fakeServices({
    appLang: () => app,
    lexiconPack: async () => ({ ...LEXICON, concepts: [HAVE] }),
    script: { status: { state: 'unavailable' } },
  });
  const [layer] = (await lookUp(query)).layers;
  assert.ok(layer?.source === 'list');
  const { lang, into } = query;
  return renderToStaticMarkup(createElement(Senses, { senses: layer.senses, lang, into }));
}

describe('a note about one language', () => {
  it('is on the card when the word is in that language, or its meaning is, in the language of the app', async () => {
    const said = /In Turkish <b lang="tr"[^>]*>var<\/b> and an ending: <b lang="tr"[^>]*>evim var<\/b>/;
    assert.match(await cardOf('en', { surface: 'var', lang: 'tr', into: 'es' }), said);
    assert.match(await cardOf('en', { surface: 'haben', lang: 'de', into: 'tr' }), said);
    assert.match(await cardOf('de', { surface: 'var', lang: 'tr', into: 'es' }), /Im Türkischen/);
  });

  it('is not there for a reader of two other languages', async () => {
    const card = await cardOf('en', { surface: 'haben', lang: 'de', into: 'es' });
    assert.match(card, /tener/);
    assert.doesNotMatch(card, /Turkish|evim/);
  });
});

describe('looking a word up', () => {
  it('gives the layers in the order list, own file, guess, and keeps them apart', async () => {
    const { lookUp } = fakeServices({
      ownFile,
      script: { status: { state: 'ready' }, translate: () => ({ text: 'Account' }) },
    });
    const answer = await lookUp({ surface: 'Hesap', lang: 'tr', into: 'en' });
    assert.deepEqual(sources(answer), ['list', 'device', 'guess']);
    assert.deepEqual(answer.layers[1], { source: 'device', ...ownFile['tr-en hesap'] });
    assert.deepEqual(answer.layers[2], { source: 'guess', text: 'Account', engine: 'bergamot' });
  });

  it('gives the hint in the language of the app, whatever the two languages are', async () => {
    assert.equal(await hintIn('en', { surface: 'bill', lang: 'en', into: 'tr' }), 'what you pay');
    assert.equal(await hintIn('de', { surface: 'cuenta', lang: 'es', into: 'tr' }), 'was du bezahlst');
  });

  it('gives the guess more time only when nothing else knows the word', async () => {
    const asked: [string, boolean][] = [];
    const lookUp = createLookUpWord({
      lexicon: async () => lexicon,
      device: async () => null,
      guess: async ({ surface }, isAlone) => {
        asked.push([surface, isAlone]);
        return null;
      },
      unitOfSlot: async () => null,
      hintLang: () => 'en',
    });
    await lookUp({ surface: 'hesabı', lang: 'tr', into: 'en' });
    await lookUp({ surface: 'alabilir', lang: 'tr', into: 'en' });
    assert.deepEqual(asked, [
      ['hesabı', false],
      ['alabilir', true],
    ]);
  });

  it('puts the two meanings of one word into one layer', async () => {
    const { lookUp } = fakeServices({ script: { status: { state: 'unavailable' } } });
    const answer = await lookUp({ surface: 'Schloss', lang: 'de', into: 'en' });
    const [layer] = answer.layers;
    assert.equal(answer.layers.length, 1);
    assert.ok(layer?.source === 'list');
    assert.equal(layer.article, 'das');
    assert.equal(layer.plural, 'die Schlösser');
    assert.deepEqual(
      layer.senses.map((sense) => sense.gloss),
      ['castle, palace', 'lock'],
    );
  });

  it('puts the noun and the verb with one spelling into two layers, the one with the same capitals first', async () => {
    const { lookUp } = fakeServices({ script: { status: { state: 'unavailable' } } });
    const lemmas = async (surface: string): Promise<string[]> => {
      const { layers } = await lookUp({ surface, lang: 'de', into: 'en' });
      return layers.flatMap((layer) => (layer.source === 'list' ? [layer.lemma] : []));
    };
    assert.deepEqual(await lemmas('Essen'), ['Essen', 'essen']);
    assert.deepEqual(await lemmas('essen'), ['essen', 'Essen']);
  });

  it('shows how a form is built and which unit teaches it', async () => {
    const { lookUp } = fakeServices();
    const answer = await lookUp({ surface: 'Hesabı', lang: 'tr', into: 'en' });
    assert.deepEqual(answer.forms, [
      {
        lemma: 'hesap',
        slot: 'acc.sg',
        unitId: 'tr.a1.04',
        parts: [
          { text: 'hesab', inked: false },
          { text: 'ı', inked: true },
        ],
      },
    ]);
  });

  it('gives both readings of a form that can be two', async () => {
    const { lookUp } = fakeServices();
    const answer = await lookUp({ surface: 'anahtarı', lang: 'tr', into: 'en' });
    assert.deepEqual(
      answer.forms.map(({ slot, unitId }) => [slot, unitId]),
      [
        ['acc.sg', 'tr.a1.04'],
        ['poss.3sg', null],
      ],
    );
  });

  it('says nothing about a form that is not in the table', async () => {
    const { lookUp } = fakeServices({
      script: { status: { state: 'ready' }, translate: () => ({ text: 'can take' }) },
    });
    const answer = await lookUp({ surface: 'alabilir', lang: 'tr', into: 'en' });
    assert.deepEqual(answer.forms, []);
    assert.deepEqual(sources(answer), ['guess']);
  });

  it('asks the own file for the dictionary form when it does not know the form', async () => {
    const { lookUp } = fakeServices({ ownFile, script: { status: { state: 'unavailable' } } });
    const answer = await lookUp({ surface: 'hesabı', lang: 'tr', into: 'en' });
    assert.deepEqual(sources(answer), ['list', 'device']);
  });

  it('never starts a download for a guess', async () => {
    const { lookUp, translator } = fakeServices({ script: { status: { state: 'needs-download', bytes: 20_000_000 } } });
    const answer = await lookUp({ surface: 'okula', lang: 'tr', into: 'en' });
    assert.deepEqual(answer.layers, []);
    assert.deepEqual(translator.calls, []);
  });

  it('still answers from the list when another source fails', async () => {
    const { lookUp } = fakeServices({
      deviceEntry: async () => {
        throw new Error('the file is broken');
      },
      script: { status: { state: 'ready' }, translate: () => new Error('the engine is broken') },
    });
    const answer = await lookUp({ surface: 'domates', lang: 'tr', into: 'de' });
    assert.deepEqual(sources(answer), ['list']);
  });

  it('asks for the word list again when it was not on the device at first', async () => {
    const answers = [null, LEXICON];
    const { lookUp } = fakeServices({
      lexiconPack: async () => answers.shift() ?? null,
      script: { status: { state: 'unavailable' } },
    });
    assert.deepEqual(sources(await lookUp({ surface: 'durak', lang: 'tr', into: 'en' })), []);
    assert.deepEqual(sources(await lookUp({ surface: 'durak', lang: 'tr', into: 'en' })), ['list']);
  });
});

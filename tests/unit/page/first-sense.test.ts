/** Which meaning of a word stands first, and that no word is said twice in one card. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LexiconPack, WordAnswer } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { addedLayers, learnerWord, listMeanings } from '#app/lib/page/learner-word';
import { byItsSentence } from '#app/lib/page/sense-in-sentence';
import { waitWords } from '#app/lib/page/wait-words';
import { concept, fakeServices } from './fixtures';

/** In the order of the shipped files, where the rare meaning of "bitte" comes first. */
const PACK: LexiconPack = {
  schema: 1,
  version: 'test',
  phrases: [],
  concepts: [
    concept({
      id: 'here-you-are',
      band: 2,
      pos: 'phrase',
      words: {
        en: { lemma: 'here you are', also: ['here you go'] },
        de: { lemma: 'bitte schön', also: ['bitte'] },
        tr: 'buyurun',
        es: 'aquí tiene',
      },
    }),
    concept({
      id: 'you-are-welcome',
      pos: 'phrase',
      words: {
        en: "you're welcome",
        de: { lemma: 'gern geschehen', also: ['bitte'] },
        tr: 'rica ederim',
        es: 'de nada',
      },
    }),
    concept({ id: 'please', pos: 'adv', words: { en: 'please', de: 'bitte', tr: 'lütfen', es: 'por favor' } }),
    concept({ id: 'cold.illness', band: 2, words: { en: 'cold', de: 'Erkältung', tr: 'nezle', es: 'resfriado' } }),
    concept({ id: 'cold', pos: 'adj', words: { en: 'cold', de: 'kalt', tr: 'soğuk', es: 'frío' } }),
    concept({ id: 'ill', pos: 'adj', words: { en: 'ill', de: 'schlecht', tr: 'hasta', es: 'enfermo' } }),
    concept({
      id: 'child',
      words: { en: { lemma: 'child', forms: { pl: 'child|ren|' } }, de: 'Kleine', tr: 'çocuk', es: 'niño' },
    }),
    concept({ id: 'bad', band: 2, pos: 'adj', words: { en: 'bad', de: 'schlecht', tr: 'kötü', es: 'malo' } }),
    concept({ id: 'small', pos: 'adj', words: { en: 'small', de: 'Kleine', tr: 'küçük', es: 'pequeño' } }),
  ],
};
const lexicon = createLexicon(PACK);

const guess = (text: string) =>
  fakeServices({ lexiconPack: async () => PACK, script: { status: { state: 'ready' }, translate: () => ({ text }) } });
const { lookUp } = guess('...');
const first = (answer: WordAnswer): string | undefined => listMeanings(answer)[0]?.conceptId;

async function inSentence(surface: string, translation: string | null, into: Lang = 'en'): Promise<string | undefined> {
  return first(byItsSentence(await lookUp({ surface, lang: 'de', into }), { translation, lexicon }));
}

describe('the first meaning', () => {
  it('is the word that is called like this, before one that only can be', async () => {
    const answer = await lookUp({ surface: 'bitte', lang: 'de', into: 'en' });
    assert.deepEqual(
      listMeanings(answer).map((meaning) => meaning.conceptId),
      ['please', 'you-are-welcome', 'here-you-are'],
    );
    assert.equal(learnerWord({ answer, studied: 'de', conceptId: null, lexicon })?.gloss, 'please');
  });

  it('is the common word before the rare one', async () => {
    assert.equal(first(await lookUp({ surface: 'cold', lang: 'en', into: 'de' })), 'cold');
  });

  it('is the one shown while a translation is on its way', () => {
    const request = { text: 'Ein Glas, bitte.', from: 'de', to: 'en', kind: 'sentence', written: null } as const;
    assert.deepEqual(
      waitWords(lexicon, { ...request, needsEngine: true }).map(({ answer }) => answer),
      ['please'],
    );
  });
});

describe('a word in its sentence', () => {
  it('has the meaning that the translation says', async () => {
    assert.equal(await inSentence('bitte', 'Here you are, your coffee.'), 'here-you-are');
    assert.equal(await inSentence('Bitte', 'You’re welcome.'), 'you-are-welcome');
    assert.equal(await inSentence('bitte', 'Buyurun, kahveniz.', 'tr'), 'here-you-are');
  });

  it('keeps the first meaning when the translation says it too, says nothing, or is not there', async () => {
    assert.equal(await inSentence('bitte', 'Here you are, and a glass of water, please.'), 'please');
    assert.equal(await inSentence('bitte', 'Can you help me?'), 'please');
    assert.equal(await inSentence('bitte', null), 'please');
  });

  it('is found by whole words, and by the forms of the other language', async () => {
    assert.equal(await inSentence('schlecht', 'The milk will go bad.'), 'bad');
    assert.equal(await inSentence('Kleine', 'The children are asleep.'), 'child');
    assert.equal(await inSentence('Kleine', 'It is too small.'), 'small');
  });

  it('is what goes into practice', async () => {
    const looked = await lookUp({ surface: 'bitte', lang: 'de', into: 'en' });
    const answer = byItsSentence(looked, { translation: 'Here you are.', lexicon });
    assert.equal(learnerWord({ answer, studied: 'de', conceptId: null, lexicon })?.conceptId, 'here-you-are');
  });
});

describe('one word in one card', () => {
  const ownFile = { 'de-en kalt': { headword: 'kalt', translations: ['Cold', 'chilly'], attribution: 'WikDict' } };

  it('is not said again by the engine, whatever its capitals', async () => {
    const said = await guess('Cold').lookUp({ surface: 'kalt', lang: 'de', into: 'en' });
    assert.equal(addedLayers(said).guess, null);
    const other = await guess('Chilly').lookUp({ surface: 'kalt', lang: 'de', into: 'en' });
    assert.equal(addedLayers(other).guess?.text, 'Chilly');
  });

  it('is not said again by the file of the reader, and what the file adds stays', async () => {
    const services = fakeServices({
      lexiconPack: async () => PACK,
      ownFile,
      script: { status: { state: 'ready' }, translate: () => ({ text: 'chilly' }) },
    });
    const { device, guess: engine } = addedLayers(await services.lookUp({ surface: 'kalt', lang: 'de', into: 'en' }));
    assert.deepEqual([device?.translations, engine], [['chilly'], null]);
  });

  it('follows the letters of its language', async () => {
    const services = fakeServices({
      lexiconPack: async () => PACK,
      script: { status: { state: 'ready' }, translate: () => ({ text: 'BUYURUN' }) },
    });
    const answer = await services.lookUp({ surface: 'bitte schön', lang: 'de', into: 'tr' });
    assert.equal(addedLayers(answer).guess, null);
  });
});

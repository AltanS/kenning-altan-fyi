/** The card of a looked-up word: what stands first, and which word each button acts on. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstance } from 'i18next';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router';

import { TutorServicesContext } from '#app/components/model/tutor-services';
import { WordCard } from '#app/components/page/word-card';
import type { LexiconPack, WordLayer } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import type { DeviceAnswer } from '#app/lib/dictionary/lookup';
import type { Lang } from '#app/lib/lang';
import { learnerWord } from '#app/lib/page/learner-word';
import { PageServicesProvider } from '#app/lib/page/services';
import { StoreProvider } from '#app/lib/store/use-live';
import common from '#app/locales/en/common.json';
import tutor from '#app/locales/en/tutor.json';
import translate from '#app/locales/en/translate.json';
import word from '#app/locales/en/word.json';
import { smallTutor } from '../model/small-tutor';
import { concept, fakeServices, MONDAY, pageStore } from './fixtures';

const PACK: LexiconPack = {
  schema: 1,
  version: 'test',
  phrases: [],
  concepts: [
    concept({
      id: 'station',
      words: {
        en: { lemma: 'station', also: ['train station'], forms: { pl: 'station|s|' } },
        de: { lemma: 'Bahnhof', article: 'der', gender: 'm' },
        tr: { lemma: 'istasyon', also: ['gar'], forms: { pl: 'istasyon|lar|' } },
        es: 'estación',
      },
    }),
    concept({ id: 'lamp', words: { en: 'light', de: 'Licht', tr: 'ışık', es: 'luz' } }),
    concept({ id: 'weight', pos: 'adj', words: { en: 'light', de: 'leicht', tr: 'hafif', es: 'ligero' } }),
    concept({ id: 'face', words: { en: 'face', de: 'Gesicht', tr: 'yüz', es: 'cara' } }),
    concept({ id: 'skin', words: { en: 'surface', de: 'Oberfläche', tr: 'yüz', es: 'superficie' } }),
    concept({
      id: 'moment',
      pos: 'phrase',
      words: { en: 'one moment, please', de: 'einen Moment, bitte', tr: 'bir dakika', es: 'un momento' },
    }),
  ],
};
const lexicon = createLexicon(PACK);

interface Asked {
  surface: string;
  lang: Lang;
  into: Lang;
  studied?: Lang;
  guess?: string;
  device?: DeviceAnswer;
}

/** The card as somebody reads it from top to bottom: its texts, and each button as [its name]. */
async function card({ surface, lang, into, studied = 'tr', guess, device }: Asked): Promise<string> {
  const services = fakeServices({ lexiconPack: async () => PACK });
  const found = await services.lookUp({ surface, lang, into });
  const added: WordLayer[] = device === undefined ? [] : [{ source: 'device', ...device }];
  const layers = found.layers.map((layer) =>
    layer.source === 'guess' && guess !== undefined ? { ...layer, text: guess } : layer,
  );
  const answer = { ...found, layers: [...added, ...layers] };
  const learnt = learnerWord({ answer, studied, conceptId: null, lexicon });
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { common, translate, tutor, word } },
    interpolation: { escapeValue: false },
  });
  const drawn = createElement(WordCard, { answer, lexicon, word: learnt, entryId: 'e1', studied });
  const withTutor = createElement(TutorServicesContext, { value: smallTutor().services }, drawn);
  const inServices = createElement(PageServicesProvider, { value: services }, withTutor);
  const inStore = createElement(StoreProvider, { value: pageStore({ now: MONDAY }) }, inServices);
  const page = createElement(MemoryRouter, null, createElement(I18nextProvider, { i18n }, inStore));
  return renderToStaticMarkup(page)
    .replaceAll(/<button[^>]*aria-label="([^"]*)"[^>]*>/g, ' [$1] ')
    .replaceAll(/<input[^>]*type="radio"[^>]*>/g, (radio) => (radio.includes('checked') ? ' (x) ' : ' ( ) '))
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .replaceAll(' ,', ',')
    .trim();
}

describe('the answer to one word', () => {
  it('starts with the translation, and its star, sound and copy name it', async () => {
    assert.match(
      await card({ surface: 'station', lang: 'en', into: 'tr' }),
      /^istasyon \[Save istasyon\] \[Listen to istasyon\] \[Copy istasyon\] gar station, noun, plural stations /,
    );
  });

  it('keeps star and sound at the Turkish word when that is the typed one', async () => {
    assert.match(
      await card({ surface: 'istasyon', lang: 'tr', into: 'en' }),
      /^station \[Copy station\] train station istasyon, noun, plural istasyonlar \[Save istasyon\] \[Listen to istasyon\] /,
    );
  });

  it('shows the article to who learns the language, and to nobody else', async () => {
    assert.match(await card({ surface: 'station', lang: 'en', into: 'de', studied: 'de' }), /^der Bahnhof \[/);
    assert.match(await card({ surface: 'istasyon', lang: 'tr', into: 'de', studied: 'tr' }), /^Bahnhof \[/);
  });

  it('does not take a text with a comma apart', async () => {
    const text = await card({ surface: 'bir dakika', lang: 'tr', into: 'en' });
    assert.match(text, /^one moment, please \[Copy one moment, please\] bir dakika, /);
  });
});

describe('the way to a question', () => {
  it('stands last, also under a word that is not in the list', async () => {
    assert.match(await card({ surface: 'station', lang: 'en', into: 'tr' }), / Ask about this word$/);
    assert.match(await card({ surface: 'zzz', lang: 'tr', into: 'en', guess: 'x' }), / Ask about this word$/);
  });
});

describe('a word with several meanings', () => {
  it('has the buttons at the marked one, when each meaning is another Turkish word', async () => {
    const text = await card({ surface: 'light', lang: 'en', into: 'tr' });
    assert.match(text, /^\(x\) ışık \[Save ışık\] \[Listen to ışık\] \[Copy ışık\] light, noun/);
    assert.match(text, /\( \) hafif light, adjective/);
    assert.match(text, /Mark the meaning that you want to practise\./);
  });

  it('has star and sound once, when all meanings belong to one Turkish word', async () => {
    const text = await card({ surface: 'yüz', lang: 'tr', into: 'en' });
    assert.match(text, /^\(x\) face \[Copy face\] .*\( \) surface .*yüz, noun \[Save yüz\] \[Listen to yüz\]/);
    assert.equal(text.split('[Save').length, 2);
  });
});

describe('a word that is not in the list', () => {
  it('starts with the guess, and says at once that it can be wrong', async () => {
    const text = await card({ surface: 'skyscraper', lang: 'en', into: 'tr', guess: 'gökdelen' });
    assert.match(text, /^gökdelen \[Listen to gökdelen\] \[Copy gökdelen\] Machine guess .*can be wrong/);
    assert.match(text, /skyscraper is not in the word list yet/);
  });

  it('has star and sound at the typed Turkish word', async () => {
    const text = await card({ surface: 'gökdelen', lang: 'tr', into: 'en', guess: 'skyscraper' });
    assert.match(text, /^skyscraper \[Copy skyscraper\] /);
    assert.match(text, /gökdelen is not in the word list yet\. \[Save gökdelen\] \[Listen to gökdelen\]/);
  });

  it("starts with the reader's own file when that knows it", async () => {
    const device = { headword: 'gökdelen', translations: ['skyscraper', 'tower block'], attribution: 'WikDict' };
    const text = await card({ surface: 'gökdelen', lang: 'tr', into: 'en', device, guess: 'sky hole' });
    assert.match(text, /^skyscraper \[Copy skyscraper\] tower block WikDict/);
    assert.match(text, /sky hole Machine guess/);
  });
});

/** Who wrote the word list and the phrasebook. Nobody has read them yet, so the mark must not sound as if somebody had. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';

import { OwnSource } from '#app/components/page/source-mark';
import de from '#app/locales/de/word.json';
import en from '#app/locales/en/word.json';

function mark(lng: 'en' | 'de', isPhrase: boolean): string {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({ lng, resources: { en: { word: en }, de: { word: de } } });
  const html = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(OwnSource, { isPhrase })));
  return html.replaceAll(/<[^>]+>/g, ' ');
}

describe('the mark of what Kenning brings itself', () => {
  it('says beside every such answer that an AI wrote it, without a tap', () => {
    for (const isPhrase of [false, true]) {
      assert.match(mark('en', isPhrase), /Written by an AI, checked by programs and other AIs/);
      assert.match(mark('de', isPhrase), /Von einer KI geschrieben, von Programmen und anderen KIs geprüft/);
    }
  });
});

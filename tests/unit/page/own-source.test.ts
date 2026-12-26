/**
 * Who wrote the word list and the phrasebook. Nobody has read them yet, so the mark must not sound as if somebody had.
 * The sentence is one tap away, in the mark itself, and the pages that a reader can always open say it in full.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { createInstance } from 'i18next';

import { OwnSource } from '#app/components/page/source-mark';
import deCommon from '#app/locales/de/common.json';
import deLegal from '#app/locales/de/legal.json';
import de from '#app/locales/de/word.json';
import enCommon from '#app/locales/en/common.json';
import enLegal from '#app/locales/en/legal.json';
import en from '#app/locales/en/word.json';

function mark(lng: 'en' | 'de', isPhrase: boolean): string {
  const i18n = createInstance();
  const resources = { en: { word: en, common: enCommon }, de: { word: de, common: deCommon } };
  void i18n.use(initReactI18next).init({ lng, resources });
  const drawn = createElement(I18nextProvider, { i18n }, createElement(OwnSource, { isPhrase }));
  return renderToStaticMarkup(createElement(MemoryRouter, null, drawn));
}

const textOf = (html: string): string => html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');

const SAID = {
  en: /Written by an AI, checked by programs and other AIs/,
  de: /Von einer KI geschrieben, von Programmen und anderen KIs geprüft/,
} as const;

describe('the mark of what Kenning brings itself', () => {
  it('opens with one tap or key, and then says that an AI wrote it, with the way to Sources', () => {
    for (const lng of ['en', 'de'] as const) {
      for (const isPhrase of [false, true]) {
        const [closed = '', opened = ''] = mark(lng, isPhrase).split('</summary>');
        assert.match(closed, /^<details(?![^>]* open)[^>]*><summary/);
        assert.doesNotMatch(textOf(closed), SAID[lng]);
        assert.match(textOf(opened), SAID[lng]);
        assert.match(opened, /<a [^>]*href="\/attribution#content"/);
      }
    }
  });

  it('tells who cannot see it what a tap is for', () => {
    assert.match(textOf(mark('en', false).split('</summary>')[0] ?? ''), /Word list , Who wrote this\?/);
    assert.match(textOf(mark('en', true).split('</summary>')[0] ?? ''), /Phrasebook , Who wrote this\?/);
  });
});

describe('the pages that say it in full', () => {
  it('are the Sources page and the terms, in both languages', () => {
    assert.match(enLegal.sources.content.body, /\bAI\b/);
    assert.match(deLegal.sources.content.body, /\bKI\b/);
    assert.match(enLegal.terms.s4Body, /\bAI\b/);
    assert.match(deLegal.terms.s4Body, /\bKI\b/);
  });
});

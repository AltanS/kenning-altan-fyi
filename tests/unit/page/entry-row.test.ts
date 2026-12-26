/** What a reader sees on the page without a tap: a closed line, a text with line breaks, a refusal. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstance } from 'i18next';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { EntryRow } from '#app/components/page/entry-row';
import { RunView } from '#app/components/page/run-view';
import { StudyLine } from '#app/components/page/study-line';
import { ListLayer } from '#app/components/page/word-layers';
import deNotebook from '#app/locales/de/notebook.json';
import deTranslate from '#app/locales/de/translate.json';
import deWord from '#app/locales/de/word.json';
import enNotebook from '#app/locales/en/notebook.json';
import enStates from '#app/locales/en/states.json';
import enTranslate from '#app/locales/en/translate.json';
import enWord from '#app/locales/en/word.json';
import type { EntryRow as Entry } from '#app/lib/store/ports';
import { StoreProvider } from '#app/lib/store/use-live';
import { pageStore } from './fixtures';

function drawn(lng: 'en' | 'de', element: ReactElement): string {
  const i18n = createInstance();
  const resources = {
    en: { notebook: enNotebook, states: enStates, translate: enTranslate, word: enWord },
    de: { notebook: deNotebook, translate: deTranslate, word: deWord },
  };
  void i18n.use(initReactI18next).init({ lng, resources });
  const inStore = createElement(StoreProvider, { value: pageStore({ now: 0 }) }, element);
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, inStore));
}

function textOf(lng: 'en' | 'de', element: ReactElement): string {
  return drawn(lng, element)
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/\s+/g, ' ');
}

const entry: Entry = {
  id: 'h1',
  day: '2026-12-26',
  at: 0,
  query: 'Schlüssel',
  from: 'de',
  to: 'en',
  headwordId: null,
  translation: 'key',
};

const nothing = (): void => undefined;

function closedRow(note: string | null, isCovered = false): string {
  const day = { otherDay: null, today: '2026-12-26' };
  return textOf('en', createElement(EntryRow, { entry, note, ...day, ui: 'en', active: null, isCovered }));
}

describe('a closed line', () => {
  it('shows the note of the reader', () => {
    assert.match(closedRow('Anna has the second one'), /key Your note: Anna has the second one/);
    assert.doesNotMatch(closedRow(null), /Your note/);
  });

  it('covers the note with the translation, because it often holds the meaning', () => {
    assert.doesNotMatch(closedRow('it means key', true), /key/);
  });
});

describe('a text with line breaks', () => {
  it('keeps them between the words that can be tapped, an empty line included', () => {
    const line = { text: 'Eins zwei.\n\nDrei\n- vier', lang: 'de', into: 'en', gloss: null, entryId: null } as const;
    const words = drawn('en', createElement(StudyLine, line)).split('<fieldset')[1] ?? '';
    assert.match(words, /whitespace-pre-line/);
    const text = words.replace(/^[^>]*>/, '').replaceAll(/<[^>]+>/g, '');
    assert.equal(text.replaceAll(/ *\n/g, '\n').trim(), 'Eins zwei.\n\nDrei\n- vier');
  });
});

describe('a text in a language that Kenning does not have', () => {
  it('gets a sentence where the answer would stand, and not an empty screen', () => {
    const view = {
      ui: 'en',
      active: null,
      hasTapped: false,
      onAgain: nothing,
      onCancel: nothing,
      onImprove: nothing,
    } as const;
    const text = textOf('en', createElement(RunView, { state: { step: 'unknown-language' }, ...view }));
    assert.match(text, /Kenning does not know this language/);
  });
});

describe('the plural of a word', () => {
  it('is named in the language of the app', () => {
    const layer = { source: 'list', lemma: 'Regenschirm', pos: 'noun', article: 'der', senses: [] } as const;
    const answer = { surface: 'Regenschirm', lang: 'de', into: 'en', layers: [], forms: [] } as const;
    const plural = (lng: 'en' | 'de'): string =>
      textOf(
        lng,
        createElement(ListLayer, {
          layer: { ...layer, senses: [], plural: 'die Regenschirme' },
          answer: { ...answer, layers: [], forms: [] },
          isFirst: true,
        }),
      );
    assert.match(plural('en'), /plural die Regenschirme/);
    assert.match(plural('de'), /Plural die Regenschirme/);
  });
});

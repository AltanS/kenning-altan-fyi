/**
 * What the app says about words that are only on this device: after an import, in Settings, before an Erase,
 * and when the words of the old app could not be read. In both languages of the screens.
 */
import { createElement, type ReactElement } from 'react';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';

import { NoteForm } from '#app/components/notebook/note-form';
import { OldWordsNotice, OldWordsNoticeView } from '#app/components/old-words-notice';
import { ImportOutcome } from '#app/components/settings/data-files';
import { RefusedRows } from '#app/components/settings/only-here';
import { NOTE_CHARS } from '#app/lib/store/note-limit';
import deCommon from '#app/locales/de/common.json';
import deNotebook from '#app/locales/de/notebook.json';
import deSettings from '#app/locales/de/settings.json';
import enCommon from '#app/locales/en/common.json';
import enNotebook from '#app/locales/en/notebook.json';
import enSettings from '#app/locales/en/settings.json';

const resources = {
  en: { common: enCommon, notebook: enNotebook, settings: enSettings },
  de: { common: deCommon, notebook: deNotebook, settings: deSettings },
};

function markup(element: ReactElement, lng: 'en' | 'de' = 'en'): string {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({ lng, resources, defaultNS: 'common', interpolation: { escapeValue: false } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));
}

function sentences(element: ReactElement, lng: 'en' | 'de' = 'en'): string[] {
  return markup(element, lng).split(/<[^>]*>/).filter((text) => text.trim() !== '');
}

describe('after an import', () => {
  const result = { added: 1, newerHere: 12, unreadable: 2 };

  it('says what came in, what was newer here, and what nobody could read', () => {
    assert.deepEqual(sentences(createElement(ImportOutcome, { result })), [
      '1 row was added.',
      '12 rows were newer here and stayed.',
      '2 rows could not be read and were left out.',
    ]);
    assert.equal(sentences(createElement(ImportOutcome, { result }), 'de').length, 3);
  });

  it('says so when the file brought nothing new, and nothing about zeros', () => {
    const nothing = { added: 0, newerHere: 0, unreadable: 0 };
    assert.deepEqual(sentences(createElement(ImportOutcome, { result: nothing })), ['Everything in this file is already here.']);
  });
});

describe('rows that the server does not take', () => {
  it('are counted by the reason, and nothing stands there when there are none', () => {
    const [tooLong, unreadable] = sentences(createElement(RefusedRows, { refused: { tooLong: 2, unreadable: 1 } }));
    assert.match(tooLong ?? '', /^2 entries are too long/);
    assert.match(unreadable ?? '', /^1 entry could not be read/);
    assert.equal(markup(createElement(RefusedRows, { refused: { tooLong: 0, unreadable: 0 } })), '');
  });
});

describe('the words of the old app that could not be read', () => {
  const props = { hasFailedAgain: false, isBusy: false, onTryAgain: () => undefined, onSave: () => undefined };

  it('are announced calmly, with two ways out', () => {
    assert.deepEqual(sentences(createElement(OldWordsNoticeView, props)), [
      'Your earlier words could not be read. They are still on this device. ',
      'Try again',
      'Save as a file',
    ]);
    assert.ok(markup(createElement(OldWordsNoticeView, props)).startsWith('<output'));
    assert.equal(sentences(createElement(OldWordsNoticeView, props), 'de').length, 3);
  });

  it('says when the second try did not work either', () => {
    assert.match(markup(createElement(OldWordsNoticeView, { ...props, hasFailedAgain: true })), /did not work this time either/);
  });

  it('are not mentioned when all is well', () => {
    assert.equal(markup(createElement(OldWordsNotice)), '');
  });
});

function form(initial: string): ReactElement {
  return createElement(NoteForm, { word: 'Haus', initial, onSubmit: () => undefined, onCancel: () => undefined });
}

describe('the form of a note', () => {
  it('counts down before the note is full, and is quiet before that', () => {
    assert.match(markup(form('a'.repeat(NOTE_CHARS - 1))), /1 character left/);
    assert.match(markup(form('a'.repeat(NOTE_CHARS - 1)), 'de'), /Noch 1 Zeichen/);
    assert.doesNotMatch(markup(form('short')), /left/);
  });

  it('says how much is too much', () => {
    assert.match(markup(form('a'.repeat(NOTE_CHARS + 5))), /5 characters too many/);
  });
});

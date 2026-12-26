/**
 * What the app says about words that are only on this device: after an import, in Settings, before an Erase,
 * when the words of the old app could not be read, and when there are words that are in no account. In both
 * languages of the screens.
 */
import { createElement, type ReactElement } from 'react';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';

import { NoteForm } from '#app/components/notebook/note-form';
import { LeftOverNotice, LeftOverNoticeView } from '#app/components/left-over-notice';
import { OldWordsNotice, OldWordsNoticeView } from '#app/components/old-words-notice';
import { ClosedWordsRow, ClosedWordsView } from '#app/components/settings/closed-words';
import { failureOf, ImportFailed, ImportOutcome } from '#app/components/settings/data-files';
import { LeftOverRow } from '#app/components/settings/left-over-words';
import { DeviceCounts } from '#app/components/settings/data-section';
import { RefusedRows } from '#app/components/settings/only-here';
import { BackupError } from '#app/lib/store/backup';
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
  const none = { words: 0, lists: 0, notes: 0, courses: 0, answers: 0 };
  const nothing = { added: none, here: none, newerHere: 0, noPlace: 0, unreadable: 0 };
  const said = (result: Partial<typeof nothing>, lng?: 'en' | 'de') => sentences(createElement(ImportOutcome, { result: { ...nothing, ...result } }), lng);

  it('says what came in and what was here already, each number with the right word, and nothing about zeros', () => {
    const result = { added: { words: 12, lists: 1, notes: 1, courses: 2, answers: 40 }, here: { ...none, words: 1, lists: 2 } };
    assert.deepEqual(said(result), ['Added: 12 words, 1 list, 1 note, 2 courses, 40 practice answers.', 'Already here: 1 word, 2 lists.']);
    assert.deepEqual(said(result, 'de'), ['Dazugekommen: 12 Wörter, 1 Liste, 1 Notiz, 2 Kurse, 40 Antworten beim Üben.', 'Schon hier: 1 Wort, 2 Listen.']);
  });

  it('says what did not come in, and why', () => {
    assert.deepEqual(said({ added: { ...none, words: 1 }, newerHere: 12, noPlace: 1, unreadable: 2 }), [
      'Added: 1 word.',
      '12 entries were newer here and stayed as they are.',
      '1 lookup did not fit and was left out. Your own lookups are all still here.',
      '2 entries could not be read and were left out.',
    ]);
  });

  it('says so when the file brought nothing new', () => {
    assert.deepEqual(said({ here: { ...none, words: 3 } }), ['There were no new words, lists, notes or answers in this file.', 'Already here: 3 words.']);
  });

  it('says what is wrong with a file, and that nothing was changed', () => {
    const failed = (cause: Error, lng?: 'en' | 'de') => markup(createElement(ImportFailed, { failure: failureOf(cause) }), lng);
    const wrong = new BackupError({ kind: 'not-ours', message: 'x' });
    assert.match(failed(wrong), /role="alert".*This file is not a Kenning export, or it is damaged\. Nothing was changed\./);
    assert.match(failed(wrong, 'de'), /ist kein Export von Kenning, oder sie ist beschädigt\. Es wurde nichts geändert\./);
    assert.match(failed(new BackupError({ kind: 'newer', message: 'x' })), /newer version of Kenning.*Nothing was changed/);
  });

  it('keeps a fault of the app apart from a wrong file', (context) => {
    const errors = context.mock.method(console, 'error', () => undefined);
    assert.equal(failureOf(new BackupError({ kind: 'not-ours', message: 'x' })), 'not-ours');
    assert.equal(errors.mock.callCount(), 0, 'nobody is told about a wrong file but the reader');
    assert.equal(failureOf(new Error('the disk is full')), 'other');
    assert.equal(errors.mock.callCount(), 1);
  });
});

describe('what is on this device', () => {
  it('is counted with the right word for one and for many', () => {
    const none = { lookups: 2, saved: 1, notes: 1, courses: 0, answers: 0 };
    const counts = createElement(DeviceCounts, none);
    assert.equal(markup(counts), '2 lookups, 1 saved word, 1 note, 0 practice answers');
    assert.equal(markup(counts, 'de'), '2 nachgeschlagene Einträge, 1 gespeichertes Wort, 1 Notiz, 0 Antworten beim Üben');
    // A course is named only when there is one. Most readers never make one.
    assert.equal(markup(createElement(DeviceCounts, { ...none, courses: 1 }), 'de'), '2 nachgeschlagene Einträge, 1 gespeichertes Wort, 1 Notiz, 1 Kurs, 0 Antworten beim Üben');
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

const nothing = () => undefined;

describe('words that are in no account', () => {
  const notice = { words: 14, hasFailed: false, isBusy: false, onAdd: nothing, onLeave: nothing };

  it('are one question with two answers', () => {
    assert.deepEqual(sentences(createElement(LeftOverNoticeView, notice)), [
      '14 words on this device are not in an account. Add them to this account? ',
      'Add them',
      'Leave them',
    ]);
    assert.deepEqual(sentences(createElement(LeftOverNoticeView, notice), 'de'), [
      '14 Wörter auf diesem Gerät gehören zu keinem Konto. In dieses Konto übernehmen? ',
      'Übernehmen',
      'Nicht übernehmen',
    ]);
    assert.deepEqual(sentences(createElement(LeftOverNoticeView, { ...notice, words: 1 })), [
      '1 word on this device is not in an account. Add it to this account? ',
      'Add it',
      'Leave it',
    ]);
  });

  it('have no number when there is no word, only a note or a list', () => {
    assert.match(markup(createElement(LeftOverNoticeView, { ...notice, words: 0 })), /Some entries on this device/);
  });

  it('are still there when it did not work, and the question says so', () => {
    assert.match(markup(createElement(LeftOverNoticeView, { ...notice, hasFailed: true })), /did not work\. Everything is still here/);
  });

  it('are not asked about when nobody is signed in', () => {
    assert.equal(markup(createElement(LeftOverNotice)), '');
  });

  const words = { add: async () => ({ noPlace: 0 }), remove: async () => undefined, show: nothing };
  const closed = { name: 'kenning', words: 2, isEmpty: false, leftBy: [9], isOpen: false };
  const row = (props: { userId: number | null; isOpen?: boolean }) =>
    sentences(createElement(LeftOverRow, { found: [{ ...closed, isOpen: props.isOpen ?? false }], words, userId: props.userId }));

  it('stay in Settings, where an account can take them and a reader without one can see them', () => {
    const here = '2 words on this device are not in an account.';
    assert.deepEqual(row({ userId: 9 }), [here, 'Add them to this account', 'Delete them']);
    assert.deepEqual(row({ userId: null }), [here, 'Show them', 'Delete them']);
    assert.deepEqual(row({ userId: null, isOpen: true }), [here, 'Delete them'], 'the page shows them already');
  });
});

describe('words of an account that is signed out', () => {
  const view = createElement(ClosedWordsView, { hasFailed: false, isBusy: false, onRemove: nothing });

  it('are one line and one button, with no name, no number and nothing of what they are', () => {
    assert.deepEqual(sentences(view), [
      'This browser still keeps words of an account that is signed out. Sign in with it to see them.',
      'Delete them from this browser',
    ]);
    assert.deepEqual(sentences(view, 'de'), [
      'In diesem Browser liegen noch Wörter von einem Konto, das abgemeldet ist. Melde dich damit an, um sie zu sehen.',
      'Aus diesem Browser löschen',
    ]);
  });

  it('are not mentioned before somebody has looked', () => {
    const words = { areHere: async () => true, unsentCount: async () => 0, remove: async () => undefined };
    assert.equal(markup(createElement(ClosedWordsRow, { words })), '');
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

/**
 * What Settings and the question before a sign-out say about the words, for a reader who is signed in, one who
 * is signed out, and one without an account. In both languages of the screens.
 */
import { createElement, type ReactElement } from 'react';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';

import { SignOutChoice } from '#app/components/account/sign-out';
import { AccountState } from '#app/components/settings/account-section';
import { ClosedWordsView } from '#app/components/settings/closed-words';
import { WhereWordsGo } from '#app/components/settings/data-section';
import { NeverSent } from '#app/components/settings/only-here';
import { SignedOutLosses, SignedOutWords } from '#app/components/settings/signed-out-words';
import { readerStateOf } from '#app/hooks/use-effective-user-id';
import { NOTHING_ONLY_HERE } from '#app/lib/sync/client/only-here';
import deCommon from '#app/locales/de/common.json';
import deSettings from '#app/locales/de/settings.json';
import enCommon from '#app/locales/en/common.json';
import enSettings from '#app/locales/en/settings.json';

const resources = { en: { common: enCommon, settings: enSettings }, de: { common: deCommon, settings: deSettings } };

function markup(element: ReactElement, lng: 'en' | 'de' = 'en'): string {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({ lng, resources, defaultNS: 'common', interpolation: { escapeValue: false } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));
}

function sentences(element: ReactElement, lng: 'en' | 'de' = 'en'): string[] {
  return markup(element, lng).split(/<[^>]*>/).filter((text) => text.trim() !== '');
}

const nothing = (): void => undefined;

describe('who the reader is', () => {
  it('is signed in, signed out of the account whose words are here, or a guest', () => {
    assert.equal(readerStateOf({ userId: 4, deviceUserId: 4 }), 'signed-in');
    assert.equal(readerStateOf({ userId: null, deviceUserId: 4 }), 'signed-out');
    assert.equal(readerStateOf({ userId: null, deviceUserId: null }), 'guest');
  });
});

describe('Settings', () => {
  const said = (reader: 'signed-in' | 'signed-out' | 'guest', lng?: 'en' | 'de') => [
    ...sentences(createElement(AccountState, { reader }), lng),
    ...sentences(createElement(WhereWordsGo, { reader }), lng),
  ];

  it('says "signed in" and "copied to your account" only to a reader who is signed in', () => {
    assert.match(said('signed-in').join(' '), /You are signed in.*also copied to your account/);
    for (const reader of ['signed-out', 'guest'] as const) {
      assert.doesNotMatch(said(reader).join(' '), /You are signed in|also copied to your account/);
      assert.doesNotMatch(said(reader, 'de').join(' '), /Du bist angemeldet|auch in dein Konto kopiert/);
    }
  });

  it('says that new words stay here after a sign-out, until the next sign-in', () => {
    assert.match(said('signed-out')[0] ?? '', /You are signed out\. New words stay on this device until you sign in again\./);
    assert.match(said('signed-out', 'de')[0] ?? '', /Du bist abgemeldet\. Neue Wörter bleiben auf diesem Gerät/);
  });

  it('names the words that are still open, and offers to delete them', () => {
    const row = createElement(SignedOutWords, { userId: 4, onDeleted: nothing });
    assert.deepEqual(sentences(row), [
      'What you see here belongs to an account that is signed out. Everyone who uses this browser can see it.',
      'Delete it from this browser',
    ]);
    assert.equal(sentences(row, 'de').length, 2);
  });

  it('says before the delete how many changes would be lost', () => {
    const unsent = createElement(SignedOutLosses, { onlyHere: { ...NOTHING_ONLY_HERE, unsent: 2 } });
    assert.deepEqual(sentences(unsent), ['2 changes were never sent. Nobody can get them back.']);
    assert.deepEqual(sentences(createElement(SignedOutLosses, { onlyHere: NOTHING_ONLY_HERE })), []);
  });

  it('does not mix up the words on the page with those of another account', () => {
    const view = createElement(ClosedWordsView, { isAnother: true, hasFailed: false, isBusy: false, onRemove: nothing });
    assert.match(sentences(view)[0] ?? '', /words of another account\. You do not see them here/);
    assert.match(sentences(view, 'de')[0] ?? '', /Wörter von einem anderen Konto\. Du siehst sie hier nicht/);
  });
});

describe('the number before words are deleted for good', () => {
  const said = (count: number, lng?: 'en' | 'de') => sentences(createElement(NeverSent, { count }), lng);

  it('is not there for 0, and has the right words for 1 and for many', () => {
    assert.deepEqual([said(0), said(0, 'de')], [[], []]);
    assert.deepEqual(said(1), ['1 change was never sent. Nobody can get it back.']);
    assert.deepEqual(said(12), ['12 changes were never sent. Nobody can get them back.']);
    assert.deepEqual(said(1, 'de'), ['1 Änderung wurde nie gesendet. Niemand kann sie wiederherstellen.']);
    assert.deepEqual(said(12, 'de'), ['12 Änderungen wurden nie gesendet. Niemand kann sie wiederherstellen.']);
  });
});

describe('the question before a sign-out', () => {
  const choice = (alsoDelete: boolean, unsent = 0) =>
    createElement(SignOutChoice, { alsoDelete, onlyHere: { ...NOTHING_ONLY_HERE, unsent }, onChange: nothing });

  it('has a box that says for whom it is', () => {
    assert.deepEqual(sentences(choice(false)), ['Also delete my words from this browser', 'When other people use this browser.']);
    assert.match(markup(choice(false)), /<label[^>]*>.*type="checkbox"/);
    assert.doesNotMatch(markup(choice(false)), /checked=""/);
  });

  it('says that changes that were not sent stay here, or that they are lost with the words', () => {
    assert.equal(sentences(choice(false, 1)).at(-1), '1 change has not been sent to your account yet. It stays on this device.');
    assert.equal(sentences(choice(true, 1)).at(-1), '1 change was never sent. Nobody can get it back.');
    assert.equal(sentences(choice(true, 3), 'de').at(-1), '3 Änderungen wurden nie gesendet. Niemand kann sie wiederherstellen.');
    assert.equal(sentences(choice(true, 0)).at(-1), 'When other people use this browser.', 'and nothing when all is sent');
  });
});

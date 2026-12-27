/** The first lines of a page with nothing on it. They must be true for who reads them. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstance } from 'i18next';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { FirstHeading } from '#app/components/page/first-visit';
import de from '#app/locales/de/translate.json';
import en from '#app/locales/en/translate.json';

function heading(lng: 'en' | 'de', isSignedIn: boolean): string {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({ lng, resources: { en: { translate: en }, de: { translate: de } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(FirstHeading, { isSignedIn })));
}

describe('the first lines of an empty page', () => {
  it('promise a guest that nothing leaves the device', () => {
    assert.match(heading('en', false), /You need no account\. Without one, nothing you type leaves this device\./);
    assert.match(heading('de', false), /Du brauchst kein Konto\. Ohne Konto verlässt nichts/);
  });

  it('do not promise it to a reader who is signed in, and name the account instead', () => {
    assert.doesNotMatch(heading('en', true), /no account|leaves this device/);
    assert.match(heading('en', true), /You are signed in\..* account/);
    assert.doesNotMatch(heading('de', true), /kein Konto|dieses Gerät/);
    assert.match(heading('de', true), /Du bist angemeldet\..* Konto/);
  });
});

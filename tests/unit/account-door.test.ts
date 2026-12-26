/** The way to an account in Settings. The page is a static file, so it cannot know by itself whether sign-up is open. */
import { createElement } from 'react';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { createInstance } from 'i18next';

import { AccountDoor } from '#app/components/settings/account-section';
import type { SignUpMode } from '#app/lib/shell/contract';
import de from '#app/locales/de/settings.json';
import en from '#app/locales/en/settings.json';

function door(signUp: SignUpMode | null, lng: 'en' | 'de' = 'en'): string {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    lng,
    resources: { en: { settings: en }, de: { settings: de } },
    interpolation: { escapeValue: false },
  });
  const link = createElement(MemoryRouter, null, createElement(AccountDoor, { signUp }));
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, link));
}

const addresses = (html: string): string[] => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1] ?? '');

describe('the way to an account', () => {
  it('leads to sign-up only when the server says that it is open', () => {
    assert.deepEqual(addresses(door('open')), ['/sign-up', '/sign-in']);
    assert.deepEqual(addresses(door('invite')), ['/sign-in']);
    assert.deepEqual(addresses(door(null)), ['/sign-in'], 'no network, or a server of the build before');
  });

  it('says that an invitation is needed, in both languages, and only when it is', () => {
    assert.ok(door('invite').includes(en.accountInvite));
    assert.ok(door('invite', 'de').includes(de.accountInvite));
    for (const mode of ['open', null] as const) assert.ok(!door(mode).includes(en.accountInvite));
  });
});

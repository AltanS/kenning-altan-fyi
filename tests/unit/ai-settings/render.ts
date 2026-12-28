/** The AI section as text, in English when nothing else is said, and without a browser. A dialog and an effect do not run here. */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';

import { CATALOGS } from '#app/i18n/catalogs';

type AppLanguage = 'en' | 'de';

function i18nOf(language: AppLanguage) {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    lng: language,
    defaultNS: 'common',
    resources: { [language]: CATALOGS[language] },
    interpolation: { escapeValue: false },
  });
  return i18n;
}

const I18N = { en: i18nOf('en'), de: i18nOf('de') };

export const render = (element: ReactElement, language: AppLanguage = 'en'): string =>
  renderToStaticMarkup(createElement(I18nextProvider, { i18n: I18N[language] }, element));

const plain = (html: string): string =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replaceAll(/\s+/gu, ' ')
    .trim();

export const textOf = plain;

/** The words on the buttons and on the links that look like one, in their order. */
export function buttonsOf(html: string): string[] {
  return [...html.matchAll(/<(button|a)\b[^>]*>(.*?)<\/\1>/gsu)].map(([, , inner = '']) => plain(inner));
}

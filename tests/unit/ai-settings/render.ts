/** The AI section as text, in English and without a browser. A dialog and an effect do not run here. */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';

import { CATALOGS } from '#app/i18n/catalogs';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: 'en',
  defaultNS: 'common',
  resources: { en: CATALOGS.en },
  interpolation: { escapeValue: false },
});

export const render = (element: ReactElement): string => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));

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

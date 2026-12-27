/** Draws a part of a screen as a server would, with the English copy of the app. There is no DOM library here. */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { createInstance } from 'i18next';

import { CATALOGS, NAMESPACES } from '#app/i18n/catalogs';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: 'en',
  ns: [...NAMESPACES],
  defaultNS: 'common',
  resources: { en: CATALOGS.en },
  interpolation: { escapeValue: false },
});

/** The markup. */
export function draw(element: ReactElement): string {
  const Page = createRoutesStub([{ path: '/', Component: () => element }]);
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(Page)));
}

const ENTITIES = new Map([
  ['&#x27;', "'"],
  ['&quot;', '"'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&amp;', '&'],
]);

/** What a reader sees, with one space between two parts. */
export function said(element: ReactElement): string {
  return draw(element)
    .replaceAll(/<\/(?:p|li|div|button|a|output|label)>/g, ' ')
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(/&#x27;|&quot;|&lt;|&gt;|&amp;/g, (entity) => ENTITIES.get(entity) ?? entity)
    .replaceAll(/\s+/g, ' ')
    .trim();
}

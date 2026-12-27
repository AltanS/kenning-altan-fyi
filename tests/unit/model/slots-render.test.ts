/** The slots on the server, and the inner views with fixed props. There is no DOM library here. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { createInstance } from 'i18next';

import { ModelOfferSlot } from '#app/components/model/model-offer-slot';
import { ModelOfferView } from '#app/components/model/model-offer-view';
import enExplain from '#app/locales/en/explain.json';
import enSettings from '#app/locales/en/settings.json';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: 'en',
  resources: { en: { explain: enExplain, settings: enSettings } },
  interpolation: { escapeValue: false },
});

const render = (element: ReactElement) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));

describe('a slot on the server', () => {
  it('draws nothing before it knows that the feature is open', () => {
    assert.equal(render(createElement(ModelOfferSlot)), '');
  });
});

describe('the offer line', () => {
  it('offers with the size and a link to the settings', () => {
    const Stub = createRoutesStub([
      { path: '/', Component: () => createElement(ModelOfferView, { size: '4.22 GB', onRefuse: () => {} }) },
    ]);
    const markup = render(createElement(Stub));
    assert.ok(markup.includes('4.22 GB'));
    assert.ok(markup.includes('href="/settings#ai"'));
  });
});
